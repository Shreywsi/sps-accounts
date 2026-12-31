from decimal import Decimal

from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from django_filters.rest_framework import DjangoFilterBackend
from django.db import transaction
from django.utils import timezone
import cloudinary.uploader
import logging

from apps.fees.models.simple_payment import SimplePayment
from apps.fees.models.monthly_fee_record import MonthlyFeeRecord
from apps.fees.serializers.simple_payment_serializer import SimplePaymentSerializer
from apps.students.permissions import IsAdminOrOperator, IsAdminRole
from apps.activity.services import log_activity
from apps.fees.services.fee_calculation_service import FeeCalculationService
from apps.notifications.utils import notify_admins

logger = logging.getLogger(__name__)


class SimplePaymentViewSet(viewsets.ModelViewSet):
    queryset = SimplePayment.objects.select_related('student', 'monthly_fee_record').all()
    serializer_class = SimplePaymentSerializer
    permission_classes = [IsAuthenticated]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["student", "payment_type", "status", "payment_date", "monthly_fee_record"]

    def get_queryset(self):
        try:
            return super().get_queryset()
        except Exception as e:
            logger.exception("Error in get_queryset for SimplePayment")
            return SimplePayment.objects.all()

    def get_permissions(self):
        if self.action in ["approve", "reject", "undo_approve"]:
            return [IsAdminRole()]
        return [IsAdminOrOperator()]

    @transaction.atomic
    def perform_create(self, serializer):
        """
        Wrapped in a DB transaction and, for MONTHLY payments, guarded by
        a row lock on the MonthlyFeeRecord.

        Why the lock is needed: the serializer's `validate()` already
        checks `amount <= record.balance`, but that check reads the
        record *before* the transaction commits. If two requests for the
        same MonthlyFeeRecord arrive at (almost) the same instant, both
        can pass that check against the same stale balance and both
        create a PENDING payment - e.g. two ₹5,000 payments against a
        ₹5,000 outstanding balance. Locking the row here with
        select_for_update() serializes concurrent submissions for the
        same ledger row: the second request blocks until the first
        commits, then re-reads the row (with its now-updated pending
        total) before deciding whether to allow the second payment.

        This does not change amount_paid - only APPROVED payments do
        that (see `approve` below). It only prevents two PENDING
        payments from *jointly* covering more than the outstanding
        approved balance.
        """
        record = serializer.validated_data.get("monthly_fee_record")
        payment_type = serializer.validated_data.get("payment_type", "MONTHLY")
        amount = Decimal(str(serializer.validated_data.get("amount")))

        if payment_type == "MONTHLY" and record is not None:
            # Lock this ledger row for the duration of the transaction.
            record = MonthlyFeeRecord.objects.select_for_update().get(pk=record.pk)

            outstanding = record.expected_amount - record.amount_paid

            if outstanding <= 0:
                raise ValidationError(
                    {"amount": "This month's fee is already fully paid."}
                )

            pending_total = sum(
                (p.amount for p in record.payments.filter(status="PENDING")),
                Decimal("0.00"),
            )

            if pending_total + amount > outstanding:
                raise ValidationError(
                    {
                        "amount": (
                            f"Amount (₹{amount}) plus pending payments (₹{pending_total}) "
                            f"exceeds the outstanding balance (₹{outstanding}) for {record.month}/{record.year}."
                        )
                    }
                )

        # Generate receipt number server-side - operators never get to
        # choose it, so it can't be duplicated or spoofed to look like an
        # existing receipt.
        import uuid
        receipt_number = f"REC-{uuid.uuid4().hex[:8].upper()}"

        payment = serializer.save(receipt_number=receipt_number, received_by=self.request.user)

        # Snapshot the late fee (days late + amount, at the rate in effect
        # right now) permanently onto the payment record. This is computed
        # once, here, rather than left as a live property so that editing
        # the student's late_fee_per_day later can't rewrite the charge on
        # an already-recorded receipt.
        payment.late_fee_days = payment.days_late
        payment.late_fee_charged = payment.late_fee_amount
        payment.save(update_fields=["late_fee_days", "late_fee_charged"])

        log_activity(
            actor=self.request.user,
            action_type="CREATE_PAYMENT",
            description=f"Payment recorded: {payment.payment_type} - {payment.amount} for {payment.student.admission_no}",
            target_model="SimplePayment",
            target_id=payment.id,
            target_description=str(payment),
            request=self.request,
        )

        if self.request.user.role == "OPERATOR":
            notify_admins(
                actor=self.request.user,
                category="PAYMENT",
                title="New fee payment recorded",
                message=(
                    f"{self.request.user.username} recorded ₹{payment.amount} "
                    f"({payment.payment_type}) for {payment.student.first_name} {payment.student.last_name}."
                ),
                link="/admin/fee-review",
            )

    def perform_update(self, serializer):
        payment = self.get_object()
        # Approved payments are the permanent financial record. If it was
        # entered wrong, that's what PaymentAdjustment is for - never a
        # silent edit that would make the audit trail lie.
        if payment.is_locked:
            raise PermissionDenied(
                "Approved payments can't be edited. Create a payment adjustment instead."
            )
        updated = serializer.save()
        if self.request.user.role == "OPERATOR":
            notify_admins(
                actor=self.request.user,
                category="PAYMENT",
                title="Pending fee payment updated",
                message=f"{self.request.user.username} updated payment {updated.receipt_number} (₹{updated.amount}).",
                link="/admin/fee-review",
            )

    def perform_destroy(self, instance):
        if instance.is_locked:
            raise PermissionDenied("Approved payments can't be deleted.")

        if instance.receipt:
            try:
                cloudinary.uploader.destroy(
                    instance.receipt.public_id,
                    invalidate=True,
                    resource_type=instance.receipt.resource_type,
                    type=instance.receipt.type,
                )
            except Exception:
                logger.exception("Failed to delete receipt from Cloudinary")

        log_activity(
            actor=self.request.user,
            action_type="DELETE_PAYMENT",
            description=f"Payment deleted: {instance.receipt_number} - {instance.amount}",
            target_model="SimplePayment",
            target_id=instance.id,
            target_description=str(instance),
            request=self.request,
        )

        if self.request.user.role == "OPERATOR":
            notify_admins(
                actor=self.request.user,
                category="PAYMENT",
                title="Pending fee payment deleted",
                message=f"{self.request.user.username} deleted payment {instance.receipt_number} (₹{instance.amount}).",
                link="/admin/fee-review",
            )

        instance.delete()

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def approve(self, request, pk=None):
        # Lock the payment row itself first so two concurrent approve
        # calls against the *same payment* can't both proceed (the second
        # blocks here until the first commits, then sees status
        # already == "APPROVED" below).
        payment = SimplePayment.objects.select_for_update().get(pk=self.get_object().pk)

        if payment.status == "APPROVED":
            return Response({"message": "Payment already approved"})

        if payment.status == "REJECTED":
            raise ValidationError("Can't approve a payment that has already been rejected.")

        # Separation of duties:
        # The person who recorded a payment cannot approve it.
        if payment.received_by_id == request.user.id:
            raise PermissionDenied(
                "You can't approve a payment you recorded yourself."
            )

        # ---------------------------------------------------------
        # Validate the monthly ledger BEFORE changing payment status.
        # Lock the MonthlyFeeRecord row too: this is what prevents two
        # different PENDING payments for the same month from both being
        # approved concurrently and jointly overshooting expected_amount
        # (each approve() call re-reads amount_paid only after acquiring
        # the lock, so the second call sees the first call's update).
        # ---------------------------------------------------------
        record = None
        if payment.monthly_fee_record_id:
            record = MonthlyFeeRecord.objects.select_for_update().get(
                pk=payment.monthly_fee_record_id
            )

        if payment.payment_type == "MONTHLY":
            if not record:
                raise ValidationError(
                    {
                        "monthly_fee_record": (
                            "A monthly payment must be linked to a monthly fee record."
                        )
                    }
                )

            outstanding = record.expected_amount - record.amount_paid

            if outstanding <= 0:
                raise ValidationError(
                    {
                        "amount": (
                            f"This month's fee is already fully paid. "
                            f"Expected ₹{record.expected_amount}, "
                            f"already paid ₹{record.amount_paid}."
                        )
                    }
                )

            payment_amount = Decimal(str(payment.amount))

            if payment_amount > outstanding:
                raise ValidationError(
                    {
                        "amount": (
                            f"Payment of ₹{payment.amount} exceeds the "
                            f"remaining monthly balance of ₹{outstanding}."
                        )
                    }
                )

        # ---------------------------------------------------------
        # Approve payment
        # ---------------------------------------------------------
        payment.status = "APPROVED"
        payment.reviewed_by = request.user
        payment.reviewed_at = timezone.now()
        payment.save(
            update_fields=[
                "status",
                "reviewed_by",
                "reviewed_at",
                "updated_at",
            ]
        )

        student = payment.student

        # Keep the legacy Student cache synchronized, but never use it as
        # the source of truth. The authoritative total is the aggregate of
        # APPROVED SimplePayment rows, including annual/cab/additional/other
        # payments. Pending and rejected payments are excluded.
        FeeCalculationService.sync_student_payment_cache(student)
        student.update_fee_status()

        student.save(
            update_fields=[
                "total_fee_paid",
                "last_payment_date",
                "fee_status",
                "annual_fee_paid",
                "updated_at",
            ]
        )

        # ---------------------------------------------------------
        # Update monthly ledger only after successful approval
        # ---------------------------------------------------------
        if record is not None:
            record.amount_paid += Decimal(str(payment.amount))
            record.recalculate()

        log_activity(
            actor=request.user,
            action_type="APPROVE_PAYMENT",
            description=(
                f"Payment approved: "
                f"{payment.receipt_number} - {payment.amount}"
            ),
            target_model="SimplePayment",
            target_id=payment.id,
            target_description=str(payment),
            request=request,
        )

        return Response(
            {"message": "Payment approved successfully"}
        )

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def reject(self, request, pk=None):
        payment = SimplePayment.objects.select_for_update().get(pk=self.get_object().pk)

        if payment.is_locked:
            raise ValidationError("Can't reject a payment that's already been approved.")

        reason = request.data.get("reason", "").strip()
        if not reason:
            raise ValidationError({"reason": "A rejection reason is required."})

        payment.status = "REJECTED"
        payment.rejection_reason = reason
        payment.reviewed_by = request.user
        payment.reviewed_at = timezone.now()
        payment.save()

        # Rejected payments never touched amount_paid in the first place
        # (that only happens on approve), so there's nothing to undo on
        # the MonthlyFeeRecord here - it simply never counted.
        from apps.notifications.utils import notify_operators

        if payment.received_by_id:
            notify_operators(
                actor=request.user,
                recipient=payment.received_by,
                category="PAYMENT",
                title="Payment questioned / rejected",
                message=(
                    f"{request.user.username} flagged {payment.receipt_number} "
                    f"(₹{payment.amount}): {reason}"
                ),
                link="/operator/fee-sheet",
            )

        log_activity(
            actor=request.user,
            action_type="REJECT_PAYMENT",
            description=f"Payment rejected: {payment.receipt_number} - {payment.amount}. Reason: {reason}",
            target_model="SimplePayment",
            target_id=payment.id,
            target_description=str(payment),
            metadata={"rejection_reason": reason},
            request=request,
        )

        return Response({"message": "Payment rejected successfully"})

    @action(detail=True, methods=["post"], url_path="undo-approve")
    @transaction.atomic
    def undo_approve(self, request, pk=None):
        payment = SimplePayment.objects.select_for_update().get(pk=self.get_object().pk)

        if payment.status != "APPROVED":
            raise ValidationError("Only approved payments can be undone.")

        payment.status = "PENDING"
        payment.reviewed_by = None
        payment.reviewed_at = None
        payment.save(update_fields=["status", "reviewed_by", "reviewed_at"])

        if payment.monthly_fee_record_id:
            record = MonthlyFeeRecord.objects.select_for_update().get(
                pk=payment.monthly_fee_record_id
            )
            record.recalculate()

        FeeCalculationService.sync_student_payment_cache(payment.student)
        payment.student.save(
            update_fields=["total_fee_paid", "annual_fee_paid", "last_payment_date"]
        )

        log_activity(
            actor=request.user,
            action_type="OTHER",
            description=f"Undid approval for payment: {payment.receipt_number} - {payment.amount}",
            target_model="SimplePayment",
            target_id=payment.id,
            target_description=str(payment),
            request=request,
        )

        return Response({"message": "Payment approval undone. Entry is now pending."})