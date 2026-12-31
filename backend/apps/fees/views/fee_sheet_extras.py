import logging

import cloudinary.uploader
from django.db import transaction
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from apps.fees.models import FeeEditRequest, FeeReceiptAttachment
from apps.fees.services.fee_calculation_service import FeeCalculationService
from apps.notifications.utils import notify_admins, notify_operators
from apps.students.permissions import IsAdminOrOperator, IsAdminRole

logger = logging.getLogger(__name__)


class FeeReceiptAttachmentSerializer(serializers.ModelSerializer):
    file_url = serializers.SerializerMethodField()
    uploaded_by_name = serializers.CharField(
        source="uploaded_by.username", read_only=True, allow_null=True
    )

    class Meta:
        model = FeeReceiptAttachment
        fields = [
            "id",
            "student",
            "file",
            "file_url",
            "label",
            "uploaded_by_name",
            "created_at",
        ]
        read_only_fields = ["id", "file_url", "uploaded_by_name", "created_at"]

    def get_file_url(self, obj):
        return obj.file.url if obj.file else None


class FeeEditRequestSerializer(serializers.ModelSerializer):
    requested_by_name = serializers.CharField(
        source="requested_by.username", read_only=True
    )
    reviewed_by_name = serializers.CharField(
        source="reviewed_by.username", read_only=True, allow_null=True
    )
    student_name = serializers.SerializerMethodField()
    payment_type = serializers.CharField(source="payment.payment_type", read_only=True)
    payment_amount = serializers.DecimalField(
        source="payment.amount", max_digits=10, decimal_places=2, read_only=True
    )
    receipt_number = serializers.CharField(
        source="payment.receipt_number", read_only=True
    )

    class Meta:
        model = FeeEditRequest
        fields = [
            "id",
            "payment",
            "student_name",
            "payment_type",
            "payment_amount",
            "receipt_number",
            "requested_by_name",
            "reason",
            "status",
            "reviewed_by_name",
            "reviewed_at",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "student_name",
            "payment_type",
            "payment_amount",
            "receipt_number",
            "requested_by_name",
            "status",
            "reviewed_by_name",
            "reviewed_at",
            "created_at",
        ]

    def get_student_name(self, obj):
        s = obj.payment.student
        return f"{s.first_name} {s.last_name}".strip()

    def validate_reason(self, value):
        if not value or not value.strip():
            raise serializers.ValidationError("A reason is required.")
        return value.strip()


class FeeReceiptAttachmentViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    queryset = FeeReceiptAttachment.objects.select_related("student", "uploaded_by").all()
    serializer_class = FeeReceiptAttachmentSerializer
    permission_classes = [IsAdminOrOperator]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filterset_fields = ["student"]

    def perform_create(self, serializer):
        att = serializer.save(uploaded_by=self.request.user)
        if self.request.user.role == "OPERATOR":
            notify_admins(
                actor=self.request.user,
                category="PAYMENT",
                title="Receipt attached",
                message=(
                    f"{self.request.user.username} attached a receipt "
                    f"({att.label or 'Receipt'}) for {att.student.first_name} {att.student.last_name}."
                ),
                link="/fee-sheet",
            )

    def perform_destroy(self, instance):
        if instance.file:
            try:
                cloudinary.uploader.destroy(
                    instance.file.public_id,
                    invalidate=True,
                    resource_type=getattr(instance.file, "resource_type", "image"),
                )
            except Exception:
                logger.exception("Failed to delete receipt attachment from Cloudinary")
        instance.delete()


class FeeEditRequestViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    viewsets.GenericViewSet,
):
    queryset = FeeEditRequest.objects.select_related(
        "payment", "payment__student", "requested_by", "reviewed_by"
    ).all()
    serializer_class = FeeEditRequestSerializer
    filterset_fields = ["status", "payment"]

    def get_permissions(self):
        if self.action in ["approve", "reject"]:
            return [IsAdminRole()]
        return [IsAdminOrOperator()]

    def perform_create(self, serializer):
        payment = serializer.validated_data["payment"]
        if payment.status != "APPROVED":
            raise ValidationError("Only approved payments require an edit access request.")
        if FeeEditRequest.objects.filter(
            payment=payment, status=FeeEditRequest.Status.PENDING
        ).exists():
            raise ValidationError("An edit request is already pending for this payment.")
        req = serializer.save(requested_by=self.request.user)
        if self.request.user.role == "OPERATOR":
            notify_admins(
                actor=self.request.user,
                category="PAYMENT",
                title="Fee edit access requested",
                message=(
                    f"{self.request.user.username} requested to edit "
                    f"{payment.receipt_number} ({payment.student.first_name}): {req.reason}"
                ),
                link="/fee-sheet",
            )

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def approve(self, request, pk=None):
        req = FeeEditRequest.objects.select_for_update().get(pk=self.get_object().pk)
        if req.status != FeeEditRequest.Status.PENDING:
            return Response(
                {"error": "This request has already been reviewed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        req.status = FeeEditRequest.Status.APPROVED
        req.reviewed_by = request.user
        req.reviewed_at = timezone.now()
        req.save()

        payment = req.payment
        payment.status = "PENDING"
        payment.reviewed_by = None
        payment.reviewed_at = None
        payment.save(update_fields=["status", "reviewed_by", "reviewed_at"])

        if payment.monthly_fee_record_id:
            payment.monthly_fee_record.recalculate()
        FeeCalculationService.sync_student_payment_cache(payment.student)
        payment.student.save(
            update_fields=["total_fee_paid", "annual_fee_paid", "last_payment_date"]
        )

        notify_operators(
            actor=request.user,
            recipient=req.requested_by,
            category="PAYMENT",
            title="Fee edit access approved",
            message=f"Your edit request for {payment.receipt_number} was approved. You can now edit it in the Fee Sheet.",
            link="/operator/fee-sheet",
        )
        return Response(FeeEditRequestSerializer(req).data)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def reject(self, request, pk=None):
        req = FeeEditRequest.objects.select_for_update().get(pk=self.get_object().pk)
        if req.status != FeeEditRequest.Status.PENDING:
            return Response(
                {"error": "This request has already been reviewed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        req.status = FeeEditRequest.Status.REJECTED
        req.reviewed_by = request.user
        req.reviewed_at = timezone.now()
        req.save()

        notify_operators(
            actor=request.user,
            recipient=req.requested_by,
            category="PAYMENT",
            title="Fee edit access rejected",
            message=f"Your edit request for {req.payment.receipt_number} was rejected.",
            link="/operator/fee-sheet",
        )
        return Response(FeeEditRequestSerializer(req).data)
