from rest_framework import serializers

from apps.notifications.models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(
        source="actor.username",
        read_only=True,
    )

    class Meta:
        model = Notification
        fields = "__all__"
        read_only_fields = (
            "recipient",
            "recipient_role",
            "actor",
            "category",
            "title",
            "message",
            "link",
            "created_at",
        )