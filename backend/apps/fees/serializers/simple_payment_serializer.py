from decimal import Decimal

from rest_framework import serializers
from apps.fees.models.simple_payment import SimplePayment
from apps.students.serializers.student import StudentSerializer


class SimplePaymentSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student.first_name", read_only=True, allow_null=True)
    student_admission_no = serializers.CharField(source="student.admission_no", read_only=True, allow_null=True)
    received_by_name = serializers.CharField(source="received_by.username", read_only=True, allow_null=True)
    is_late = serializers.SerializerMethodField()
    is_locked = serializers.BooleanField(read_only=True)
    # For persisted payments, the snapshotted charge is the financial truth.
    # The live model property remains available to payment-entry previews.
    late_fee_amount = serializers.SerializerMethodField()
    academic_session = serializers.SerializerMethodField()
    fee_component = serializers.SerializerMethodField()
    fee_head_names = serializers.SerializerMethodField()
    month = serializers.SerializerMethodField()
    year = serializers.SerializerMethodField()
    base_amount = serializers.SerializerMethodField()

    def get_is_late(self, obj):
        try:
            return obj.is_late
        except:
            return False

    def get_late_fee_amount(self, obj):
        return obj.late_fee_charged

    def _breakdown(self, obj):
        from apps.fees.services.fee_calculation_service import FeeCalculationService
        session = obj.monthly_fee_record and self._session_for_record(obj.monthly_fee_record)
        return FeeCalculationService.get_fee_breakdown(obj.student, session)

    @staticmethod
    def _session_for_record(record):
        from datetime import date
        from apps.fees.models import FeeSession

        record_date = date(record.year, record.month, 1)
        return (
            FeeSession.objects.filter(start_date__lte=record_date, end_date__gte=record_date).first()
            or FeeSession.objects.filter(is_active=True).first()
        )

    def get_academic_session(self, obj):
        if obj.monthly_fee_record_id:
            session = self._session_for_record(obj.monthly_fee_record)
            return session.session_label if session else None
        from apps.fees.models import FeeSession
        session = FeeSession.objects.filter(is_active=True).first()
        return session.session_label if session else None

    def get_fee_component(self, obj):
        if obj.payment_type == "ADDITIONAL" and obj.additional_fee_name:
            return obj.additional_fee_name
        return dict(obj.PAYMENT_TYPES).get(obj.payment_type, obj.payment_type)

    def get_fee_head_names(self, obj):
        breakdown = self._breakdown(obj)
        if obj.payment_type == "MONTHLY":
            return [row["name"] for row in breakdown["monthly"]]
        if obj.payment_type == "ANNUAL":
            return [row["name"] for row in breakdown["annual"]]
        if obj.payment_type == "CAB":
            return ["Transportation"] if breakdown["transport"] else []
        if obj.payment_type == "ADDITIONAL" and obj.additional_fee_name:
            return [obj.additional_fee_name]
        return []

    def get_month(self, obj):
        return obj.monthly_fee_record.month if obj.monthly_fee_record_id else None

    def get_year(self, obj):
        return obj.monthly_fee_record.year if obj.monthly_fee_record_id else None

    def get_base_amount(self, obj):
        return max(Decimal(str(obj.amount)) - Decimal(str(obj.late_fee_charged or 0)), Decimal("0.00"))

    class Meta:
        model = SimplePayment
        fields = [
            "id",
            "student",
            "student_name",
            "student_admission_no",
            "monthly_fee_record",
            "payment_type",
            "amount",
            "payment_method",
            "receipt",
            "receipt_number",
            "transaction_reference",
            "additional_fee_name",
            "notes",
            "status",
            "rejection_reason",
            "received_by",
            "received_by_name",
            "reviewed_by",
            "reviewed_at",
            "payment_date",
            "is_late",
            "is_locked",
            "late_fee_amount",
            "late_fee_days",
            "late_fee_charged",
            "academic_session",
            "fee_component",
            "fee_head_names",
            "month",
            "year",
            "base_amount",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "receipt_number",
            "received_by",
            "reviewed_by",
            "reviewed_at",
            "status",
            "rejection_reason",
            "created_at",
            "updated_at",
            "is_late",
            "is_locked",
            "late_fee_amount",
            "late_fee_days",
            "late_fee_charged",
        ]

    def validate(self, attrs):
        amount = attrs.get("amount")
        if not amount or amount <= 0:
            raise serializers.ValidationError({"amount": "Amount must be greater than 0"})

        record = attrs.get("monthly_fee_record")
        payment_type = attrs.get("payment_type", "MONTHLY")

        # A MONTHLY payment has to say which month it's for, or it can
        # never move that month's MonthlyFeeRecord out of PENDING once
        # approved - the ledger would silently stay out of sync with what
        # was actually collected. ANNUAL/CAB/ADDITIONAL/OTHER payments
        # aren't tied to a specific month, so they're unaffected.
        if payment_type == "MONTHLY" and record is None:
            raise serializers.ValidationError(
                {"monthly_fee_record": "A monthly payment must be linked to a ledger month."}
            )

        if record is not None:
            try:
                # Operators can't record an amount that would overshoot what's
                # actually owed for that month - this is the server-side check
                # that keeps the ledger trustworthy even if the UI has a bug.
                if amount > record.balance:
                    raise serializers.ValidationError(
                        {
                            "amount": (
                                f"Amount ({amount}) exceeds the outstanding balance "
                                f"({record.balance}) for {record.month}/{record.year}"
                            )
                        }
                    )
                student = attrs.get("student") or getattr(self.instance, "student", None)
                if student and record.student_id != student.id:
                    raise serializers.ValidationError(
                        {"monthly_fee_record": "This ledger row belongs to a different student"}
                    )
            except serializers.ValidationError:
                raise
            except Exception as e:
                # Log but don't fail on ledger validation errors
                pass

        return attrs