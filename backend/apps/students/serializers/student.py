from rest_framework import serializers

from apps.students.models import Student, CustomFieldDefinition, StudentCustomFieldValue


class StudentCustomFieldValueSerializer(serializers.ModelSerializer):
    field_id = serializers.PrimaryKeyRelatedField(
        source="field",
        queryset=CustomFieldDefinition.objects.all(),
    )
    field_name = serializers.CharField(source="field.name", read_only=True)

    class Meta:
        model = StudentCustomFieldValue
        fields = ["field_id", "field_name", "value"]


class StudentSerializer(serializers.ModelSerializer):

    full_name = serializers.SerializerMethodField()

    school_class_name = serializers.CharField(
        source="school_class.name",
        read_only=True,
    )

    section_name = serializers.CharField(
        source="academic_section.name",
        read_only=True,
    )

    custom_values = StudentCustomFieldValueSerializer(
        many=True,
        required=False,
    )

    total_monthly_fee = serializers.DecimalField(read_only=True, max_digits=10, decimal_places=2)
    total_annual_fee = serializers.DecimalField(read_only=True, max_digits=10, decimal_places=2)
    fee_balance = serializers.DecimalField(read_only=True, max_digits=12, decimal_places=2)
    payment_progress = serializers.DecimalField(read_only=True, max_digits=5, decimal_places=2)
    late_fee_due = serializers.DecimalField(read_only=True, max_digits=10, decimal_places=2)

    class Meta:
        model = Student
        fields = "__all__"
        read_only_fields = [
            "full_name",
            "school_class_name",
            "section_name",
            "total_monthly_fee",
            "total_annual_fee",
            # Fee due day / late fee per day are now school-wide policy,
            # set once in Fee Settings (next to Class Mappings) rather
            # than edited per student - see apps.fees.models.FeeSettings.
            "fee_due_day",
            "late_fee_per_day",
            "total_fee_paid",
            "annual_fee_paid",
            "last_payment_date",
            "verification_status",
            "rejection_reason",
            "verified_by",
            "verified_at",
            "total_fee_due",
            "fee_status",
        ]

    def get_full_name(self, obj):
        return f"{obj.first_name} {obj.last_name}".strip()

    def to_representation(self, instance):
        # Financial totals are derived from the approved SimplePayment ledger
        # for every API response. The Student columns remain as compatibility
        # caches for older code, but a stale cache can never leak to the UI.
        from apps.fees.services.fee_calculation_service import FeeCalculationService
        data = super().to_representation(instance)
        approved_total = FeeCalculationService.calculate_student_approved_paid(instance)
        annual_paid = FeeCalculationService.calculate_student_approved_annual_paid(instance)
        annual_expected = FeeCalculationService.get_annual_fee(instance)
        data["total_fee_paid"] = approved_total
        data["approved_total_paid"] = approved_total
        data["pending_total"] = FeeCalculationService.calculate_student_pending(instance)
        data["approved_annual_paid"] = annual_paid
        data["annual_outstanding"] = max(annual_expected - annual_paid, 0)
        data["annual_fee_paid"] = bool(annual_paid > 0 and (annual_expected == 0 or annual_paid >= annual_expected))

        # For the student-facing balance/status, prefer the current monthly
        # ledger snapshot. This avoids comparing an all-types payment total
        # (which now includes annual/cab/additional payments) with a monthly
        # due amount. If no current ledger row exists, expose the authoritative
        # assigned monthly amount as the due value without inventing payment
        # history.
        from datetime import date
        from apps.fees.models import MonthlyFeeRecord
        current_record = MonthlyFeeRecord.objects.filter(
            student=instance, year=date.today().year, month=date.today().month
        ).first()
        if current_record:
            data["total_fee_due"] = current_record.expected_amount
            data["fee_balance"] = max(current_record.balance, 0)
            data["fee_status"] = current_record.status if current_record.status != "OVERDUE" else "UNPAID"
            if current_record.expected_amount > 0:
                data["payment_progress"] = min(
                    (current_record.amount_paid / current_record.expected_amount) * 100, 100
                )
            else:
                data["payment_progress"] = 0
        else:
            from apps.fees.services.fee_calculation_service import FeeCalculationService
            monthly_due = FeeCalculationService.get_monthly_fee(instance)
            data["total_fee_due"] = monthly_due
            data["fee_balance"] = monthly_due
            data["fee_status"] = "UNPAID" if monthly_due > 0 else "UNPAID"
            data["payment_progress"] = 0

        data["photo"] = instance.photo.url if instance.photo else None
        return data

    def validate(self, data):
        school_class = data.get(
            "school_class",
            self.instance.school_class if self.instance else None,
        )
        academic_section = data.get(
            "academic_section",
            self.instance.academic_section if self.instance else None,
        )

        if school_class and academic_section:
            if academic_section.school_class != school_class:
                raise serializers.ValidationError(
                    {
                        "academic_section": (
                            "This section does not belong to the selected class."
                        )
                    }
                )

        return data

    def create(self, validated_data):
        custom_values_data = validated_data.pop("custom_values", [])
        student = Student.objects.create(**validated_data)
        self._save_custom_values(student, custom_values_data)
        return student

    def update(self, instance, validated_data):
        custom_values_data = validated_data.pop("custom_values", None)
        instance = super().update(instance, validated_data)
        if custom_values_data is not None:
            self._save_custom_values(instance, custom_values_data)
        return instance

    def _save_custom_values(self, student, custom_values_data):
        for item in custom_values_data:
            value = item.get("value", "")
            if value == "":
                # An explicitly empty value means "remove this field for
                # this student" (e.g. they cleared it or hit the clear
                # button), not "save an empty string".
                StudentCustomFieldValue.objects.filter(
                    student=student, field=item["field"]
                ).delete()
            else:
                StudentCustomFieldValue.objects.update_or_create(
                    student=student,
                    field=item["field"],
                    defaults={"value": value},
                )