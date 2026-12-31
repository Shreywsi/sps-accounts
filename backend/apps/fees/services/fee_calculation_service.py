"""Authoritative fee calculations for the assignment/ledger architecture.

New fee calculations must start from StudentFeeAssignment.  Student's old
fee columns remain for backwards compatibility, but this service deliberately
does not read them when calculating an assigned fee.
"""

from decimal import Decimal, InvalidOperation

from django.db.models import Sum

from apps.fees.models import FeeSession, StudentFeeAssignment

ZERO = Decimal("0.00")


class FeeCalculationService:
    """Single source of truth for assigned-fee calculations."""

    @staticmethod
    def _decimal(value):
        if value in (None, ""):
            return ZERO
        try:
            return Decimal(str(value))
        except (InvalidOperation, TypeError, ValueError):
            return ZERO

    @staticmethod
    def get_session_for_month(year, month):
        from datetime import date

        record_date = date(year, month, 1)
        return (
            FeeSession.objects.filter(start_date__lte=record_date, end_date__gte=record_date).first()
            or FeeSession.objects.filter(is_active=True).first()
        )

    @staticmethod
    def _resolve_session(session=None):
        if session is not None:
            if isinstance(session, FeeSession):
                return session
            return FeeSession.objects.get(pk=session)

        return (
            FeeSession.objects.filter(is_active=True).first()
            or FeeSession.objects.order_by("-start_date", "-id").first()
        )

    @classmethod
    def get_student_fee_assignment(cls, student, session=None):
        """Return the student's assignment for the requested fee session."""
        resolved_session = cls._resolve_session(session)
        if resolved_session is None:
            return None

        return (
            StudentFeeAssignment.objects
            .filter(student=student, session=resolved_session)
            .first()
        )

    @classmethod
    def _heads(cls, assignment):
        if not assignment or not isinstance(assignment.fee_heads, list):
            return []
        return [h for h in assignment.fee_heads if isinstance(h, dict) and h.get("is_active", True)]

    @classmethod
    def _is_hostel_head(cls, head):
        label = (head.get("label") or "").lower()
        return any(term in label for term in ("hostel", "accommodation", "boarding"))

    @classmethod
    def _heads_for_frequency(cls, assignment, frequency):
        heads = [h for h in cls._heads(assignment) if h.get("frequency") == frequency]
        if assignment and assignment.boarding_type == "day_scholar":
            heads = [h for h in heads if not cls._is_hostel_head(h)]
        return heads

    @classmethod
    def _head_rows(cls, heads):
        return [
            {
                "name": head.get("label") or "Unnamed fee",
                "amount": cls._decimal(head.get("amount")),
                "fee_head_id": head.get("id"),
                "frequency": head.get("frequency"),
            }
            for head in heads
        ]

    @classmethod
    def get_monthly_tuition(cls, student, session=None):
        """Monthly fee-head total, excluding separately stored transport."""
        assignment = cls.get_student_fee_assignment(student, session)
        if not assignment:
            return ZERO
        return sum(
            (cls._decimal(h.get("amount")) for h in cls._heads_for_frequency(assignment, "monthly")),
            ZERO,
        )

    @classmethod
    def get_monthly_fee(cls, student, session=None):
        """Total monthly recurring amount, including assignment transport."""
        return cls.get_monthly_tuition(student, session) + cls.get_transport_fee(student, session)

    @classmethod
    def get_annual_fee(cls, student, session=None):
        assignment = cls.get_student_fee_assignment(student, session)
        if not assignment:
            return ZERO
        return sum(
            (cls._decimal(h.get("amount")) for h in cls._heads_for_frequency(assignment, "yearly")),
            ZERO,
        )

    @classmethod
    def get_one_time_fee(cls, student, session=None):
        assignment = cls.get_student_fee_assignment(student, session)
        if not assignment:
            return ZERO
        return sum(
            (cls._decimal(h.get("amount")) for h in cls._heads_for_frequency(assignment, "one_time")),
            ZERO,
        )

    @classmethod
    def get_uniform_fee(cls, student, session=None):
        assignment = cls.get_student_fee_assignment(student, session)
        if not assignment or not isinstance(assignment.uniform_selection, dict):
            return ZERO

        total = ZERO
        for item in assignment.uniform_selection.get("items", []):
            if not isinstance(item, dict) or not item.get("selected", False):
                continue
            total += cls._decimal(item.get("price"))
        return total

    @classmethod
    def get_transport_fee(cls, student, session=None):
        assignment = cls.get_student_fee_assignment(student, session)
        if not assignment:
            return ZERO
        return cls._decimal(assignment.transportation_fee)

    @classmethod
    def get_cab_fee(cls, student, session=None):
        """Return per-student override if set, otherwise school-wide default_cab_fee (₹1500)."""
        from apps.fees.models.fee_settings import FeeSettings

        assignment = cls.get_student_fee_assignment(student, session)
        if assignment and assignment.transportation_fee is not None:
            return cls._decimal(assignment.transportation_fee)
        return cls._decimal(FeeSettings.get_solo().default_cab_fee)

    @classmethod
    def get_hostel_fee(cls, student, session=None):
        """Return recurring hostel/boarding fee heads for hostel students."""
        assignment = cls.get_student_fee_assignment(student, session)
        if not assignment or assignment.boarding_type != "hostel":
            return ZERO

        total = ZERO
        for head in cls._heads_for_frequency(assignment, "monthly"):
            label = (head.get("label") or "").lower()
            if cls._is_hostel_head(head):
                total += cls._decimal(head.get("amount"))
        return total

    @classmethod
    def get_fee_breakdown(cls, student, session=None):
        """Return the authoritative assignment as a reusable fee breakdown."""
        assignment = cls.get_student_fee_assignment(student, session)
        resolved_session = assignment.session if assignment else cls._resolve_session(session)

        monthly_heads = cls._head_rows(cls._heads_for_frequency(assignment, "monthly")) if assignment else []
        annual_heads = cls._head_rows(cls._heads_for_frequency(assignment, "yearly")) if assignment else []
        one_time_heads = cls._head_rows(cls._heads_for_frequency(assignment, "one_time")) if assignment else []

        uniform_items = []
        if assignment and isinstance(assignment.uniform_selection, dict):
            for item in assignment.uniform_selection.get("items", []):
                if not isinstance(item, dict) or not item.get("selected", False):
                    continue
                uniform_items.append({
                    "name": item.get("name") or "Uniform item",
                    "amount": cls._decimal(item.get("price")),
                    "uniform_item_id": item.get("id"),
                })

        transport = cls.get_transport_fee(student, resolved_session) if assignment else ZERO
        monthly_total = sum((row["amount"] for row in monthly_heads), ZERO) + transport
        annual_total = sum((row["amount"] for row in annual_heads), ZERO)
        one_time_total = sum((row["amount"] for row in one_time_heads), ZERO)
        uniform_total = sum((row["amount"] for row in uniform_items), ZERO)
        hostel_total = cls.get_hostel_fee(student, resolved_session) if assignment else ZERO

        return {
            "student": student.id,
            "academic_session": resolved_session.session_label if resolved_session else None,
            "assignment_id": assignment.id if assignment else None,
            "boarding_type": assignment.boarding_type if assignment else None,
            "monthly": monthly_heads,
            "annual": annual_heads,
            "one_time": one_time_heads,
            "uniform": uniform_items,
            "transport": transport,
            "hostel": hostel_total,
            "monthly_total": monthly_total,
            "annual_total": annual_total,
            "one_time_total": one_time_total,
            "uniform_total": uniform_total,
            "total_package": monthly_total + annual_total + one_time_total + uniform_total,
        }

    @staticmethod
    def calculate_student_approved_paid(student):
        """Approved SimplePayment total plus PaymentAdjustments, excluding pending/rejected."""
        from apps.fees.models import PaymentAdjustment, SimplePayment

        approved = (
            SimplePayment.objects
            .filter(student=student, status="APPROVED")
            .aggregate(total=Sum("amount"))["total"]
            or ZERO
        )
        adjustments = (
            PaymentAdjustment.objects
            .filter(original_payment__student=student, original_payment__status="APPROVED")
            .aggregate(total=Sum("adjustment_amount"))["total"]
            or ZERO
        )
        return approved + adjustments


    @classmethod
    def sync_student_payment_cache(cls, student):
        """Synchronize legacy Student payment-cache fields from SimplePayment + PaymentAdjustment."""
        from apps.fees.models import PaymentAdjustment, SimplePayment
        from django.db.models import Max

        approved = SimplePayment.objects.filter(student=student, status="APPROVED")
        raw_total = approved.aggregate(total=Sum("amount"))["total"] or ZERO
        total_adjustments = (
            PaymentAdjustment.objects
            .filter(original_payment__student=student, original_payment__status="APPROVED")
            .aggregate(total=Sum("adjustment_amount"))["total"]
            or ZERO
        )
        total_paid = raw_total + total_adjustments

        raw_annual = approved.filter(payment_type="ANNUAL").aggregate(total=Sum("amount"))["total"] or ZERO
        annual_adjustments = (
            PaymentAdjustment.objects
            .filter(
                original_payment__student=student,
                original_payment__status="APPROVED",
                original_payment__payment_type="ANNUAL",
            )
            .aggregate(total=Sum("adjustment_amount"))["total"]
            or ZERO
        )
        annual_paid = raw_annual + annual_adjustments
        last_payment_date = approved.aggregate(last_date=Max("payment_date"))["last_date"]
        annual_expected = cls.get_annual_fee(student)

        student.total_fee_paid = total_paid
        student.annual_fee_paid = bool(annual_paid > ZERO and (annual_expected == ZERO or annual_paid >= annual_expected))
        student.last_payment_date = last_payment_date
        return total_paid, annual_paid, last_payment_date

    @staticmethod
    def calculate_student_approved_annual_paid(student):
        from apps.fees.models import PaymentAdjustment, SimplePayment

        raw_annual = (
            SimplePayment.objects
            .filter(student=student, status="APPROVED", payment_type="ANNUAL")
            .aggregate(total=Sum("amount"))["total"]
            or ZERO
        )
        annual_adjustments = (
            PaymentAdjustment.objects
            .filter(
                original_payment__student=student,
                original_payment__status="APPROVED",
                original_payment__payment_type="ANNUAL",
            )
            .aggregate(total=Sum("adjustment_amount"))["total"]
            or ZERO
        )
        return raw_annual + annual_adjustments

    @staticmethod
    def calculate_student_pending(student):
        from apps.fees.models import SimplePayment

        return (
            SimplePayment.objects
            .filter(student=student, status="PENDING")
            .aggregate(total=Sum("amount"))["total"]
            or ZERO
        )

    @staticmethod
    def calculate_monthly_paid(record):
        """Net ledger effect: approved payments plus their adjustments."""
        from apps.fees.models import PaymentAdjustment

        approved = (
            record.payments
            .filter(status="APPROVED")
            .aggregate(total=Sum("amount"))["total"]
            or ZERO
        )
        adjustments = (
            PaymentAdjustment.objects
            .filter(original_payment__monthly_fee_record=record)
            .aggregate(total=Sum("adjustment_amount"))["total"]
            or ZERO
        )
        return approved + adjustments
