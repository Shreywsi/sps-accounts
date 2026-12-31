from rest_framework import serializers

from apps.staff.models import Employee, StaffCategory


class StaffCategorySerializer(serializers.ModelSerializer):
    employee_count = serializers.IntegerField(source="employees.count", read_only=True)

    class Meta:
        model = StaffCategory
        fields = ["id", "name", "description", "is_active", "employee_count", "created_at"]
        read_only_fields = ["id", "employee_count", "created_at"]


class EmployeeSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True, allow_null=True)
    photo_url = serializers.SerializerMethodField()
    user_id = serializers.UUIDField(source="user.id", read_only=True, allow_null=True)
    username = serializers.CharField(source="user.username", read_only=True, allow_null=True)
    user_account_status = serializers.CharField(source="user.account_status", read_only=True, allow_null=True)
    has_operator_access = serializers.SerializerMethodField()

    class Meta:
        model = Employee
        fields = [
            "id",
            "user_id",
            "username",
            "user_account_status",
            "has_operator_access",
            "photo",
            "photo_url",
            "name",
            "email",
            "phone",
            "designation",
            "category",
            "category_name",
            "monthly_salary",
            "joining_date",
            "address",
            "bank_account_no",
            "ifsc_code",
            "notes",
            "extra_details",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "user_id",
            "username",
            "user_account_status",
            "has_operator_access",
            "photo_url",
            "category_name",
            "created_at",
            "updated_at",
        ]

    def get_photo_url(self, obj):
        return obj.photo.url if obj.photo else None

    def get_has_operator_access(self, obj):
        return bool(
            obj.user_id
            and obj.user.is_active
            and obj.user.account_status == "APPROVED"
        )

    def validate_monthly_salary(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError("Monthly salary cannot be negative.")
        return value

    def validate_extra_details(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError("extra_details must be a list of {label, value} items.")
        cleaned = []
        for item in value:
            if not isinstance(item, dict):
                raise serializers.ValidationError("Each extra detail must be an object.")
            label = str(item.get("label", "")).strip()
            val = str(item.get("value", "")).strip()
            if label:
                cleaned.append({"label": label, "value": val})
        return cleaned
