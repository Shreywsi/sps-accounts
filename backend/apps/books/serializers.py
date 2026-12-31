from rest_framework import serializers

from apps.books.models import BookClass, BookEditRequest, BookSetEntry


class BookSetEntrySerializer(serializers.ModelSerializer):
    book_class_name = serializers.CharField(source="book_class.name", read_only=True)
    language_set_label = serializers.CharField(source="get_language_set_display", read_only=True)
    updated_by_name = serializers.CharField(source="updated_by.username", read_only=True, allow_null=True)
    approved_by_name = serializers.CharField(source="approved_by.username", read_only=True, allow_null=True)
    has_pending_edit_request = serializers.SerializerMethodField()

    class Meta:
        model = BookSetEntry
        fields = [
            "id",
            "book_class",
            "book_class_name",
            "language_set",
            "language_set_label",
            "quantity",
            "cost_per_set",
            "total_amount",
            "notes",
            "status",
            "rejection_reason",
            "updated_by_name",
            "approved_by_name",
            "approved_at",
            "has_pending_edit_request",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "total_amount",
            "status",
            "rejection_reason",
            "updated_by_name",
            "approved_by_name",
            "approved_at",
            "has_pending_edit_request",
            "created_at",
            "updated_at",
        ]

    def get_has_pending_edit_request(self, obj):
        return obj.edit_requests.filter(status=BookEditRequest.Status.PENDING).exists()

    def validate_cost_per_set(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError("Cost per set cannot be negative.")
        return value


class BookClassSerializer(serializers.ModelSerializer):
    set_entries = BookSetEntrySerializer(many=True, read_only=True)

    class Meta:
        model = BookClass
        fields = ["id", "name", "display_order", "set_entries", "created_at"]
        read_only_fields = ["id", "set_entries", "created_at"]


class BookEditRequestSerializer(serializers.ModelSerializer):
    requested_by_name = serializers.CharField(source="requested_by.username", read_only=True)
    reviewed_by_name = serializers.CharField(source="reviewed_by.username", read_only=True, allow_null=True)
    entry_label = serializers.CharField(source="entry.__str__", read_only=True)
    book_class_name = serializers.CharField(source="entry.book_class.name", read_only=True)
    language_set = serializers.CharField(source="entry.language_set", read_only=True)

    class Meta:
        model = BookEditRequest
        fields = [
            "id",
            "entry",
            "entry_label",
            "book_class_name",
            "language_set",
            "requested_by_name",
            "reason",
            "status",
            "reviewed_by_name",
            "reviewed_at",
            "review_note",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "entry_label",
            "book_class_name",
            "language_set",
            "requested_by_name",
            "status",
            "reviewed_by_name",
            "reviewed_at",
            "review_note",
            "created_at",
        ]

    def validate_reason(self, value):
        if not value or not value.strip():
            raise serializers.ValidationError("A reason for the change request is required.")
        return value.strip()
