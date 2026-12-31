import uuid
from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class BookClass(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=80, unique=True)
    display_order = models.PositiveIntegerField(default=100)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["display_order", "name"]
        verbose_name_plural = "Book classes"

    def __str__(self):
        return self.name


class BookSetEntry(models.Model):
    class LanguageSet(models.TextChoices):
        HINDI = "HINDI", "Hindi Set"
        BENGALI = "BENGALI", "Bengali Set"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending Approval"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    book_class = models.ForeignKey(
        BookClass,
        on_delete=models.CASCADE,
        related_name="set_entries",
    )
    language_set = models.CharField(max_length=16, choices=LanguageSet.choices)
    quantity = models.PositiveIntegerField(default=0)
    cost_per_set = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    total_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    notes = models.TextField(blank=True)

    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.PENDING,
    )
    rejection_reason = models.TextField(blank=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="book_entries_updated",
    )
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="book_entries_approved",
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["book_class__display_order", "language_set"]
        constraints = [
            models.UniqueConstraint(
                fields=["book_class", "language_set"],
                name="unique_book_class_language_set",
            )
        ]

    def save(self, *args, **kwargs):
        allow_unlock = kwargs.pop("allow_unlock", False)
        if not self._state.adding and not allow_unlock:
            prev_status = (
                BookSetEntry.objects.filter(pk=self.pk)
                .values_list("status", flat=True)
                .first()
            )
            if prev_status == self.Status.APPROVED:
                raise ValidationError(
                    "Approved book entries are locked and can only be edited after an approved change request."
                )

        qty = int(self.quantity or 0)
        cost = Decimal(str(self.cost_per_set or "0.00"))
        self.total_amount = (Decimal(qty) * cost).quantize(Decimal("0.01"))
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.book_class.name} - {self.get_language_set_display()}"


class BookEditRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    entry = models.ForeignKey(
        BookSetEntry,
        on_delete=models.CASCADE,
        related_name="edit_requests",
    )
    requested_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="book_edit_requests",
    )
    reason = models.TextField()
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.PENDING,
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="book_edit_reviews",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Change request for {self.entry} ({self.status})"
