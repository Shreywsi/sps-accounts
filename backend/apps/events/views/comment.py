from rest_framework import viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated

from apps.events.models import EventComment
from apps.events.permissions import can_edit_event
from apps.events.serializers import EventCommentSerializer
from apps.notifications.utils import notify


class EventCommentViewSet(viewsets.ModelViewSet):
    """
    Review comments. Filter by ?event=<id> (general + all entry
    comments for that folder) or ?event=<id>&entry=<id>.
    Both roles can post — admin verifying, operator clarifying.
    """

    serializer_class = EventCommentSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ["event", "entry"]

    def get_queryset(self):
        qs = EventComment.objects.select_related("author", "entry", "event")
        user = self.request.user
        if user.role != "ADMIN":
            qs = qs.filter(event__created_by=user)
        return qs

    def perform_create(self, serializer):
        event = serializer.validated_data["event"]
        if self.request.user.role != "ADMIN" and event.created_by_id != self.request.user.id:
            raise PermissionDenied("You can only comment on your own events.")
        comment = serializer.save(author=self.request.user)

        # Notify "the other side" of the conversation.
        if self.request.user.role == "ADMIN":
            notify(
                recipient=event.created_by,
                actor=self.request.user,
                category="GENERAL",
                title="New comment on your event",
                message=f"{self.request.user.username} commented on '{event.name}'.",
                link="/operator/events",
            )
        else:
            notify(
                recipient_role="ADMIN",
                actor=self.request.user,
                category="GENERAL",
                title="New comment on an event",
                message=f"{self.request.user.username} commented on '{event.name}'.",
                link="/admin/events",
            )

    def perform_update(self, serializer):
        comment = self.get_object()
        if self.request.user.role != "ADMIN" and (
            comment.author_id != self.request.user.id
            or not can_edit_event(self.request.user, comment.event)
        ):
            raise PermissionDenied("You cannot edit this comment.")
        serializer.save()

    def perform_destroy(self, instance):
        if self.request.user.role != "ADMIN" and (
            instance.author_id != self.request.user.id
            or not can_edit_event(self.request.user, instance.event)
        ):
            raise PermissionDenied("You cannot delete this comment.")
        instance.delete()
