from apps.activity.services import log_activity
from apps.notifications.utils import notify_admins


class ActivityLoggingMixin:
    """
    Drop this into any ModelViewSet to get automatic activity logging on
    create/update/partial_update/destroy, plus a helper for logging
    custom @action endpoints (approve/reject/verify/etc).

    When an OPERATOR performs any logged write action, admins are also
    notified automatically unless `notify=False` or
    `notify_admins_on_operator_action = False`.
    """

    activity_target_model = None
    activity_action_map = {}
    notify_admins_on_operator_action = True
    notify_admins_category = "GENERAL"
    notify_admins_link = ""

    def _describe(self, instance):
        return str(instance)

    def _log(self, action_key, instance, extra_metadata=None, notify=True):
        action_type = self.activity_action_map.get(action_key)
        if not action_type:
            return

        description = (
            f"{action_key.replace('_', ' ').title()} "
            f"{self.activity_target_model}: {self._describe(instance)}"
        )

        log_activity(
            actor=self.request.user,
            action_type=action_type,
            description=description,
            target_model=self.activity_target_model,
            target_id=getattr(instance, "pk", None),
            target_description=self._describe(instance),
            metadata=extra_metadata or {},
            request=self.request,
        )

        if (
            notify
            and self.notify_admins_on_operator_action
            and getattr(self.request.user, "role", None) == "OPERATOR"
            and action_key in ("create", "update", "partial_update", "destroy")
        ):
            verb = {
                "create": "created",
                "update": "updated",
                "partial_update": "updated",
                "destroy": "deleted",
            }[action_key]
            notify_admins(
                actor=self.request.user,
                category=self.notify_admins_category,
                title=f"{self.activity_target_model} {verb}",
                message=f"{self.request.user.username} {verb} {self.activity_target_model}: {self._describe(instance)}",
                link=self.notify_admins_link,
            )

    def perform_create(self, serializer):
        instance = serializer.save()
        self._log("create", instance)

    def perform_update(self, serializer):
        before = {
            f: getattr(serializer.instance, f, None)
            for f in getattr(self, "activity_watched_fields", [])
        }
        instance = serializer.save()
        after = {
            f: getattr(instance, f, None)
            for f in getattr(self, "activity_watched_fields", [])
        }
        changed = {
            f: {"from": str(before[f]), "to": str(after[f])}
            for f in before
            if before[f] != after[f]
        }
        self._log(
            "partial_update" if self.request.method == "PATCH" else "update",
            instance,
            extra_metadata={"changed_fields": changed} if changed else None,
        )

    def perform_destroy(self, instance):
        self._log("destroy", instance)
        instance.delete()

    def log_custom_action(self, action_key, instance, extra_metadata=None):
        """Call from inside a custom @action, e.g. approve()/reject()."""
        self._log(action_key, instance, extra_metadata)