from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import PermissionDenied, ValidationError
from django_filters.rest_framework import DjangoFilterBackend
from django.db import transaction

from apps.fees.models.monthly_fee_record import MonthlyFeeRecord
from apps.fees.serializers.monthly_fee_record import MonthlyFeeRecordSerializer
from apps.students.models import Student
from apps.students.permissions import IsAdminOrOperator, IsAdminRole


class MonthlyFeeRecordViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Read-only: rows here only ever change through SimplePayment approval
    or a PaymentAdjustment, never a direct edit. `generate` is the one
    write path, and it only creates missing rows - it never overwrites one
    that already has payment history.
    """

    queryset = MonthlyFeeRecord.objects.select_related("student").prefetch_related("payments")
    serializer_class = MonthlyFeeRecordSerializer
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["student", "year", "month", "status"]

    def get_permissions(self):
        if self.action == "generate":
            return [IsAdminRole()]
        # get_or_create is used by the live fee-collection flow (an
        # operator collecting a payment for a month that doesn't have a
        # ledger row yet), so it needs the same access as reading the
        # ledger - not admin-only like the bulk `generate` action above.
        return [IsAdminOrOperator()]

    @action(detail=False, methods=["post"])
    def get_or_create(self, request):
        """
        Return the MonthlyFeeRecord for (student, year, month), creating
        it first if it doesn't exist yet.

        This is the single month equivalent of `generate` above, reusing
        the same underlying MonthlyFeeRecord.generate_for_student - it
        does not introduce a second fee-generation mechanism. It exists
        so the fee-collection screen never has to fail just because
        nobody ran `generate` for this student/year yet, without
        operators needing the admin-only bulk `generate` action.

        Idempotent and safe to call repeatedly: get_or_create underneath
        never overwrites amount_paid/status on a row that already has
        payment history (see MonthlyFeeRecord.generate_for_student).
        """
        student_id = request.data.get("student")
        year = request.data.get("year")
        month = request.data.get("month")

        if not student_id or not year or not month:
            raise ValidationError({"detail": "student, year and month are required"})

        try:
            year = int(year)
            month = int(month)
        except (TypeError, ValueError):
            raise ValidationError({"detail": "year and month must be numbers"})

        if month < 1 or month > 12:
            raise ValidationError({"month": "Must be between 1 and 12"})

        try:
            student = Student.objects.get(pk=student_id)
        except Student.DoesNotExist:
            raise ValidationError({"student": "No such student"})

        try:
            record, created = MonthlyFeeRecord.generate_for_student(student, year, month)
        except ValueError as exc:
            raise ValidationError({"detail": str(exc)})

        serializer = self.get_serializer(record)
        return Response(serializer.data, status=201 if created else 200)

    @action(detail=False, methods=["post"])
    def generate(self, request):
        """Create the 12 monthly ledger rows for a student for a given
        academic year. Safe to call repeatedly - existing months are left
        untouched (see MonthlyFeeRecord.generate_for_student)."""
        student_id = request.data.get("student")
        year = request.data.get("year")

        if not student_id or not year:
            raise ValidationError({"detail": "student and year are required"})

        try:
            student = Student.objects.get(pk=student_id)
        except Student.DoesNotExist:
            raise ValidationError({"student": "No such student"})

        from apps.fees.models import FeeSession

        session_id = request.data.get("session")
        session = None
        if session_id:
            try:
                session = FeeSession.objects.get(pk=session_id)
            except FeeSession.DoesNotExist:
                raise ValidationError({"session": "No such fee session"})
        else:
            session = FeeSession.objects.filter(is_active=True).first()

        try:
            requested_year = int(year)
            if session and session.start_date and session.end_date and requested_year == session.start_date.year:
                with transaction.atomic():
                    results = MonthlyFeeRecord.generate_for_student_session(student, session)
                created_months = [record.month for record, created in results if created]
                generated = [(record.year, record.month) for record, created in results]
            else:
                created_months = []
                generated = []
                with transaction.atomic():
                    for month in range(1, 13):
                        record, created = MonthlyFeeRecord.generate_for_student(
                            student, requested_year, month, session=session
                        )
                        generated.append((record.year, record.month))
                        if created:
                            created_months.append(month)
        except ValueError as exc:
            raise ValidationError({"detail": str(exc)})

        return Response(
            {
                "message": f"Generated {len(created_months)} new ledger row(s)",
                "created_months": created_months,
                "generated_months": generated,
                "academic_session": session.session_label if session else None,
            }
        )

    @action(detail=False, methods=["get"], url_path="class-overview")
    def class_overview(self, request):
        """
        Class-wise student fee & monthly dues overview for the UI.
        Shows each student's month-by-month paid/unpaid status, accrued late
        fees on unpaid past-due months, and annual/admission (one-time) dues.
        """
        import calendar
        from datetime import date
        from decimal import Decimal
        from django.db.models import Sum
        from apps.fees.models import FeeSession, FeeSettings, PaymentAdjustment, SimplePayment
        from apps.fees.services.fee_calculation_service import FeeCalculationService

        today = date.today()
        fee_settings = FeeSettings.get_solo()
        due_day = fee_settings.fee_due_day or 10
        late_per_day = Decimal(str(fee_settings.late_fee_per_day or 0))

        session = FeeSession.objects.filter(is_active=True).first()
        if session and session.start_date and session.end_date:
            # Build ordered (year, month) list from session start to end
            months_list = []
            y, m = session.start_date.year, session.start_date.month
            while (y, m) <= (session.end_date.year, session.end_date.month):
                months_list.append((y, m))
                m += 1
                if m > 12:
                    m = 1
                    y += 1
        else:
            start_year = today.year if today.month >= 4 else today.year - 1
            months_list = [(start_year, m) for m in range(4, 13)] + [
                (start_year + 1, m) for m in range(1, 4)
            ]

        students_qs = (
            Student.objects.filter(is_active=True)
            .select_related("school_class", "academic_section")
            .order_by("school_class__name", "roll_number", "first_name")
        )
        class_id = request.query_params.get("class_id")
        if class_id and class_id != "ALL":
            students_qs = students_qs.filter(school_class_id=class_id)

        students = list(students_qs)
        student_ids = [s.id for s in students]

        records = MonthlyFeeRecord.objects.filter(student_id__in=student_ids)
        record_map = {(r.student_id, r.year, r.month): r for r in records}

        pending_by_rec = {
            row["monthly_fee_record_id"]: row["total"] or Decimal("0.00")
            for row in SimplePayment.objects.filter(
                student_id__in=student_ids,
                status="PENDING",
                monthly_fee_record_id__isnull=False,
            )
            .values("monthly_fee_record_id")
            .annotate(total=Sum("amount"))
        }

        results = []
        for student in students:
            breakdown = FeeCalculationService.get_fee_breakdown(student, session)
            default_monthly = Decimal(str(breakdown["monthly_total"]))
            annual_expected = Decimal(str(breakdown["annual_total"]))
            one_time_expected = Decimal(str(breakdown["one_time_total"]))
            cab_expected = FeeCalculationService.get_cab_fee(student, session)

            # Approved annual, registration/one-time, and cab payments + adjustments
            approved_payments = SimplePayment.objects.filter(
                student=student, status="APPROVED"
            )
            annual_paid = (
                approved_payments.filter(payment_type="ANNUAL").aggregate(
                    total=Sum("amount")
                )["total"]
                or Decimal("0.00")
            ) + (
                PaymentAdjustment.objects.filter(
                    original_payment__student=student,
                    original_payment__status="APPROVED",
                    original_payment__payment_type="ANNUAL",
                ).aggregate(total=Sum("adjustment_amount"))["total"]
                or Decimal("0.00")
            )
            # Registration / admission / one-time fees
            one_time_paid = (
                approved_payments.filter(
                    payment_type__in=["ADDITIONAL", "ONE_TIME"]
                ).aggregate(total=Sum("amount"))["total"]
                or Decimal("0.00")
            )
            # Cab / transportation fee
            cab_paid = (
                approved_payments.filter(payment_type="CAB").aggregate(
                    total=Sum("amount")
                )["total"]
                or Decimal("0.00")
            ) + (
                PaymentAdjustment.objects.filter(
                    original_payment__student=student,
                    original_payment__status="APPROVED",
                    original_payment__payment_type="CAB",
                ).aggregate(total=Sum("adjustment_amount"))["total"]
                or Decimal("0.00")
            )

            annual_due = max(annual_expected - annual_paid, Decimal("0.00"))
            one_time_due = max(one_time_expected - one_time_paid, Decimal("0.00"))
            cab_due = max(cab_expected - cab_paid, Decimal("0.00"))

            def _fee_status(expected_amt, paid_amt, due_amt):
                if expected_amt <= 0 and paid_amt <= 0:
                    return "N/A"
                if due_amt <= 0:
                    return "PAID"
                if paid_amt > 0:
                    return "PARTIAL"
                return "UNPAID"

            annual_status = _fee_status(annual_expected, annual_paid, annual_due)
            registration_status = _fee_status(one_time_expected, one_time_paid, one_time_due)
            cab_status = _fee_status(cab_expected, cab_paid, cab_due)

            months_data = []
            total_monthly_due = Decimal("0.00")
            total_late_fee = Decimal("0.00")

            for yr, mo in months_list:
                rec = record_map.get((student.id, yr, mo))
                expected = rec.expected_amount if rec else default_monthly
                paid = rec.amount_paid if rec else Decimal("0.00")
                pending = pending_by_rec.get(rec.id, Decimal("0.00")) if rec else Decimal("0.00")
                base_due = max(expected - paid, Decimal("0.00"))

                last_day = calendar.monthrange(yr, mo)[1]
                due_dt = date(yr, mo, min(due_day, last_day))
                is_past_due = today > due_dt

                days_late = (today - due_dt).days if (base_due > 0 and is_past_due) else 0
                late_fee = (
                    (Decimal(days_late) * late_per_day).quantize(Decimal("0.01"))
                    if days_late > 0
                    else Decimal("0.00")
                )

                if expected <= 0:
                    m_status = "NO_FEE"
                elif base_due <= 0:
                    m_status = "PAID"
                elif paid > 0:
                    m_status = "OVERDUE" if is_past_due else "PARTIAL"
                elif is_past_due:
                    m_status = "OVERDUE"
                else:
                    m_status = "UPCOMING"

                # Count toward current due if past due or current month
                if base_due > 0 and (is_past_due or (yr, mo) == (today.year, today.month)):
                    total_monthly_due += base_due
                    total_late_fee += late_fee

                months_data.append({
                    "year": yr,
                    "month": mo,
                    "month_name": calendar.month_name[mo],
                    "short_name": calendar.month_abbr[mo],
                    "expected_amount": float(expected),
                    "amount_paid": float(paid),
                    "pending_amount": float(pending),
                    "base_due": float(base_due),
                    "due_date": due_dt.isoformat(),
                    "days_late": days_late,
                    "late_fee": float(late_fee),
                    "total_needed": float(base_due + late_fee),
                    "status": m_status,
                })

            total_due = total_monthly_due + total_late_fee + annual_due + one_time_due + cab_due

            # Pending & latest payment IDs for Annual / Registration / Cab
            student_payments = list(
                SimplePayment.objects.filter(student=student).order_by("-created_at")
            )

            def _type_meta(types_tuple):
                pending_list = [
                    p for p in student_payments if p.payment_type in types_tuple and p.status == "PENDING"
                ]
                approved_list = [
                    p for p in student_payments if p.payment_type in types_tuple and p.status == "APPROVED"
                ]
                rejected_list = [
                    p for p in student_payments if p.payment_type in types_tuple and p.status == "REJECTED"
                ]
                all_for_type = [p for p in student_payments if p.payment_type in types_tuple]
                latest = all_for_type[0] if all_for_type else None
                active_p = pending_list[0] if pending_list else (approved_list[0] if approved_list else latest)
                return {
                    "pending_amount": float(sum((p.amount for p in pending_list), Decimal("0.00"))),
                    "pending_payment_id": str(pending_list[0].id) if pending_list else None,
                    "approved_payment_id": str(approved_list[0].id) if approved_list else None,
                    "payment_method": active_p.payment_method if active_p else "cash",
                    "rejected_amount": float(latest.amount) if (latest and latest.status == "REJECTED") else 0.0,
                    "rejection_reason": latest.rejection_reason if (latest and latest.status == "REJECTED") else "",
                }

            annual_meta = _type_meta(("ANNUAL",))
            reg_meta = _type_meta(("ADDITIONAL", "ONE_TIME"))
            cab_meta = _type_meta(("CAB",))

            for m_item in months_data:
                rec = record_map.get((student.id, m_item["year"], m_item["month"]))
                m_item["record_id"] = rec.id if rec else None
                rec_id = rec.id if rec else -1
                m_all = [
                    p for p in student_payments
                    if p.monthly_fee_record_id == rec_id
                ]
                m_pending = [p for p in m_all if p.status == "PENDING"]
                m_approved = [p for p in m_all if p.status == "APPROVED"]
                m_latest = m_all[0] if m_all else None
                m_item["pending_payment_id"] = str(m_pending[0].id) if m_pending else None
                m_item["approved_payment_id"] = str(m_approved[0].id) if m_approved else None
                active_m = m_pending[0] if m_pending else (m_approved[0] if m_approved else m_latest)
                m_item["payment_method"] = active_m.payment_method if active_m else "cash"
                m_item["rejected_amount"] = float(m_latest.amount) if (m_latest and m_latest.status == "REJECTED") else 0.0
                m_item["rejection_reason"] = m_latest.rejection_reason if (m_latest and m_latest.status == "REJECTED") else ""

            from apps.fees.models import FeeReceiptAttachment
            receipts_count = FeeReceiptAttachment.objects.filter(student=student).count()

            results.append({
                "id": str(student.id),
                "admission_no": student.admission_no,
                "full_name": f"{student.first_name} {student.last_name}".strip(),
                "roll_number": student.roll_number,
                "school_class": student.school_class_id,
                "school_class_name": student.school_class.name if student.school_class else "Unassigned",
                "section_name": student.academic_section.name if student.academic_section else "",
                "photo": student.photo.url if student.photo else None,
                "is_active": student.is_active,
                "receipts_count": receipts_count,
                "monthly_fee": float(default_monthly),
                "annual_expected": float(annual_expected),
                "annual_paid": float(annual_paid),
                "annual_due": float(annual_due),
                "annual_status": annual_status,
                "annual_pending": annual_meta["pending_amount"],
                "annual_pending_id": annual_meta["pending_payment_id"],
                "annual_approved_id": annual_meta["approved_payment_id"],
                "annual_method": annual_meta["payment_method"],
                "annual_rejected_amount": annual_meta["rejected_amount"],
                "annual_rejection_reason": annual_meta["rejection_reason"],
                "one_time_expected": float(one_time_expected),
                "one_time_paid": float(one_time_paid),
                "one_time_due": float(one_time_due),
                "registration_status": registration_status,
                "registration_pending": reg_meta["pending_amount"],
                "registration_pending_id": reg_meta["pending_payment_id"],
                "registration_approved_id": reg_meta["approved_payment_id"],
                "registration_method": reg_meta["payment_method"],
                "registration_rejected_amount": reg_meta["rejected_amount"],
                "registration_rejection_reason": reg_meta["rejection_reason"],
                "cab_expected": float(cab_expected),
                "cab_paid": float(cab_paid),
                "cab_due": float(cab_due),
                "cab_status": cab_status,
                "cab_pending": cab_meta["pending_amount"],
                "cab_pending_id": cab_meta["pending_payment_id"],
                "cab_approved_id": cab_meta["approved_payment_id"],
                "cab_method": cab_meta["payment_method"],
                "cab_rejected_amount": cab_meta["rejected_amount"],
                "cab_rejection_reason": cab_meta["rejection_reason"],
                "total_monthly_due": float(total_monthly_due),
                "total_late_fee": float(total_late_fee),
                "total_due": float(total_due),
                "months": months_data,
            })

        return Response({
            "session_label": session.session_label if session else None,
            "fee_due_day": due_day,
            "late_fee_per_day": float(late_per_day),
            "default_cab_fee": float(fee_settings.default_cab_fee or 1500),
            "students": results,
        })

    @action(detail=False, methods=["post"], url_path="sheet-save")
    @transaction.atomic
    def sheet_save(self, request):
        """
        Save one or more cell edits from the Excel-like Student Fee Sheet.
        Only accountants (operators) enter amounts; admins review and approve/question.
        """
        if request.user.role == "ADMIN":
            raise PermissionDenied(
                "Admins review and approve fee entries rather than entering amounts."
            )

        import uuid
        from datetime import date
        from decimal import Decimal
        from apps.fees.models import SimplePayment
        from apps.notifications.utils import notify_admins

        entries = request.data.get("entries", [])
        if not isinstance(entries, list) or not entries:
            raise ValidationError({"entries": "Provide a non-empty list of cell entries."})

        saved_count = 0
        for item in entries:
            student_id = item.get("student_id")
            fee_type = item.get("fee_type")  # ANNUAL | REGISTRATION | CAB | MONTHLY
            amount = Decimal(str(item.get("amount") or "0"))
            payment_method = item.get("payment_method") or "cash"

            if amount < 0:
                raise ValidationError({"amount": "Amount cannot be negative."})

            student = Student.objects.get(pk=student_id)
            record = None
            p_type = fee_type
            extra_label = ""

            if fee_type == "REGISTRATION":
                p_type = "ADDITIONAL"
                extra_label = "Registration Fee"
            elif fee_type == "MONTHLY":
                year = int(item.get("year"))
                month = int(item.get("month"))
                record, _ = MonthlyFeeRecord.generate_for_student(student, year, month)
                record = MonthlyFeeRecord.objects.select_for_update().get(pk=record.pk)

            # Check if an existing PENDING payment exists for this cell
            qs = SimplePayment.objects.filter(
                student=student,
                payment_type=p_type,
                status="PENDING",
            )
            if p_type == "MONTHLY":
                qs = qs.filter(monthly_fee_record=record)
            existing_pending = qs.order_by("-created_at").first()

            if amount == 0:
                if existing_pending:
                    existing_pending.delete()
                    saved_count += 1
                continue

            if existing_pending:
                existing_pending.amount = amount
                existing_pending.payment_method = payment_method
                existing_pending.save(update_fields=["amount", "payment_method"])
            else:
                SimplePayment.objects.create(
                    student=student,
                    monthly_fee_record=record,
                    payment_type=p_type,
                    additional_fee_name=extra_label,
                    amount=amount,
                    payment_method=payment_method,
                    payment_date=date.today(),
                    receipt_number=f"REC-{uuid.uuid4().hex[:8].upper()}",
                    received_by=request.user,
                    status="PENDING",
                )
            saved_count += 1

        if request.user.role == "OPERATOR" and saved_count > 0:
            notify_admins(
                actor=request.user,
                category="PAYMENT",
                title="Fee sheet entries submitted",
                message=f"{request.user.username} submitted {saved_count} fee sheet entry/entries for approval.",
                link="/fee-sheet",
            )

        return Response({"saved": saved_count})
