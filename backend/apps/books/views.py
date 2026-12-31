from django.db import transaction
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.books.models import BookClass, BookEditRequest, BookSetEntry
from apps.books.serializers import (
    BookClassSerializer,
    BookEditRequestSerializer,
    BookSetEntrySerializer,
)
from apps.notifications.utils import notify_admins, notify_operators
from apps.students.permissions import IsAdminOrOperator, IsAdminRole

DEFAULT_BOOK_CLASSES = [
    ("Nursery", 0),
    ("Class 1", 1),
    ("Class 2", 2),
    ("Class 3", 3),
    ("Class 4", 4),
    ("Class 5", 5),
    ("Class 6", 6),
    ("Class 7", 7),
    ("Class 8", 8),
    ("Class 9", 9),
    ("Class 10", 10),
]


def _ensure_default_book_classes():
    if not BookClass.objects.exists():
        for name, order in DEFAULT_BOOK_CLASSES:
            bc, _ = BookClass.objects.get_or_create(
                name=name, defaults={"display_order": order}
            )
            for lang in (BookSetEntry.LanguageSet.HINDI, BookSetEntry.LanguageSet.BENGALI):
                BookSetEntry.objects.get_or_create(book_class=bc, language_set=lang)


class BookClassViewSet(viewsets.ModelViewSet):
    queryset = BookClass.objects.prefetch_related("set_entries").all()
    serializer_class = BookClassSerializer
    permission_classes = [IsAdminOrOperator]

    def list(self, request, *args, **kwargs):
        _ensure_default_book_classes()
        return super().list(request, *args, **kwargs)

    def perform_create(self, serializer):
        order = serializer.validated_data.get("display_order")
        if order is None:
            order = BookClass.objects.count() + 1
        bc = serializer.save(display_order=order)
        for lang in (BookSetEntry.LanguageSet.HINDI, BookSetEntry.LanguageSet.BENGALI):
            BookSetEntry.objects.get_or_create(book_class=bc, language_set=lang)
        if self.request.user.role == "OPERATOR":
            notify_admins(
                actor=self.request.user,
                category="GENERAL",
                title="Book class added",
                message=f"{self.request.user.username} added class '{bc.name}' in Books.",
                link="/books",
            )

    def perform_destroy(self, instance):
        name = instance.name
        if self.request.user.role == "OPERATOR":
            notify_admins(
                actor=self.request.user,
                category="GENERAL",
                title="Book class removed",
                message=f"{self.request.user.username} removed class '{name}' from Books.",
                link="/books",
            )
        instance.delete()


class BookSetEntryViewSet(viewsets.ModelViewSet):
    queryset = BookSetEntry.objects.select_related("book_class", "updated_by", "approved_by").all()
    serializer_class = BookSetEntrySerializer
    filterset_fields = ["book_class", "language_set", "status"]

    def get_permissions(self):
        if self.action in ["approve", "reject"]:
            return [IsAdminRole()]
        return [IsAdminOrOperator()]

    def perform_create(self, serializer):
        entry = serializer.save(
            updated_by=self.request.user,
            status=BookSetEntry.Status.PENDING,
        )
        if self.request.user.role == "OPERATOR":
            notify_admins(
                actor=self.request.user,
                category="GENERAL",
                title="Book set entry updated",
                message=(
                    f"{self.request.user.username} entered {entry}: "
                    f"{entry.quantity} sets × ₹{entry.cost_per_set} = ₹{entry.total_amount}."
                ),
                link="/books",
            )

    def perform_update(self, serializer):
        entry = self.get_object()
        if entry.status == BookSetEntry.Status.APPROVED:
            raise PermissionDenied(
                "This book entry is approved and locked. Submit a change request to edit it."
            )
        updated = serializer.save(
            updated_by=self.request.user,
            status=BookSetEntry.Status.PENDING,
            rejection_reason="",
        )
        if self.request.user.role == "OPERATOR":
            notify_admins(
                actor=self.request.user,
                category="GENERAL",
                title="Book set entry updated",
                message=(
                    f"{self.request.user.username} updated {updated}: "
                    f"{updated.quantity} sets × ₹{updated.cost_per_set} = ₹{updated.total_amount}."
                ),
                link="/books",
            )

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def approve(self, request, pk=None):
        entry = BookSetEntry.objects.select_for_update().get(pk=self.get_object().pk)
        if entry.status == BookSetEntry.Status.APPROVED:
            return Response(BookSetEntrySerializer(entry).data)
        entry.status = BookSetEntry.Status.APPROVED
        entry.approved_by = request.user
        entry.approved_at = timezone.now()
        entry.rejection_reason = ""
        entry.save()

        if entry.updated_by_id:
            notify_operators(
                actor=request.user,
                recipient=entry.updated_by,
                category="GENERAL",
                title="Book entry approved",
                message=f"{entry} was approved by {request.user.username}.",
                link="/operator/books",
            )
        return Response(BookSetEntrySerializer(entry).data)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def reject(self, request, pk=None):
        entry = BookSetEntry.objects.select_for_update().get(pk=self.get_object().pk)
        if entry.status == BookSetEntry.Status.APPROVED:
            raise ValidationError("Cannot reject an already approved book entry.")
        reason = (request.data.get("reason") or "").strip()
        if not reason:
            raise ValidationError({"reason": "A rejection reason is required."})
        entry.status = BookSetEntry.Status.REJECTED
        entry.rejection_reason = reason
        entry.save()

        if entry.updated_by_id:
            notify_operators(
                actor=request.user,
                recipient=entry.updated_by,
                category="GENERAL",
                title="Book entry rejected",
                message=f"{entry} was rejected: {reason}",
                link="/operator/books",
            )
        return Response(BookSetEntrySerializer(entry).data)


class BookEditRequestViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    queryset = BookEditRequest.objects.select_related(
        "entry", "entry__book_class", "requested_by", "reviewed_by"
    ).all()
    serializer_class = BookEditRequestSerializer
    filterset_fields = ["status", "entry"]

    def get_permissions(self):
        if self.action in ["approve", "reject"]:
            return [IsAdminRole()]
        return [IsAdminOrOperator()]

    def perform_create(self, serializer):
        entry = serializer.validated_data["entry"]
        if entry.status != BookSetEntry.Status.APPROVED:
            raise ValidationError("Only approved book entries require a change request.")
        if BookEditRequest.objects.filter(
            entry=entry, status=BookEditRequest.Status.PENDING
        ).exists():
            raise ValidationError("A change request is already pending for this entry.")
        req = serializer.save(requested_by=self.request.user)
        if self.request.user.role == "OPERATOR":
            notify_admins(
                actor=self.request.user,
                category="GENERAL",
                title="Book change request",
                message=f"{self.request.user.username} requested to edit {entry}: {req.reason}",
                link="/books",
            )

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def approve(self, request, pk=None):
        req = BookEditRequest.objects.select_for_update().get(pk=self.get_object().pk)
        if req.status != BookEditRequest.Status.PENDING:
            return Response(
                {"error": "This change request has already been reviewed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        req.status = BookEditRequest.Status.APPROVED
        req.reviewed_by = request.user
        req.reviewed_at = timezone.now()
        req.review_note = (request.data.get("review_note") or "").strip()
        req.save()

        entry = BookSetEntry.objects.select_for_update().get(pk=req.entry_id)
        entry.status = BookSetEntry.Status.PENDING
        entry.approved_by = None
        entry.approved_at = None
        entry.save(allow_unlock=True)

        notify_operators(
            actor=request.user,
            recipient=req.requested_by,
            category="GENERAL",
            title="Book change request approved",
            message=f"Your change request for {entry} was approved. You can now edit it.",
            link="/operator/books",
        )
        return Response(BookEditRequestSerializer(req).data)

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def reject(self, request, pk=None):
        req = BookEditRequest.objects.select_for_update().get(pk=self.get_object().pk)
        if req.status != BookEditRequest.Status.PENDING:
            return Response(
                {"error": "This change request has already been reviewed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        req.status = BookEditRequest.Status.REJECTED
        req.reviewed_by = request.user
        req.reviewed_at = timezone.now()
        req.review_note = (request.data.get("review_note") or "").strip()
        req.save()

        notify_operators(
            actor=request.user,
            recipient=req.requested_by,
            category="GENERAL",
            title="Book change request rejected",
            message=f"Your change request for {req.entry} was rejected.",
            link="/operator/books",
        )
        return Response(BookEditRequestSerializer(req).data)
