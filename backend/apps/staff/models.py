import uuid

from cloudinary.models import CloudinaryField
from django.conf import settings
from django.db import models


class StaffCategory(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )
    name = models.CharField(max_length=100, unique=True)
    description = models.CharField(max_length=255, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "Staff categories"

    def __str__(self):
        return self.name


class Employee(models.Model):
    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )
    photo = CloudinaryField(
        "image",
        folder="school-accounts/staff",
        null=True,
        blank=True,
    )
    name = models.CharField(max_length=150)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=20, blank=True)
    designation = models.CharField(max_length=120, blank=True)
    category = models.ForeignKey(
        StaffCategory,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="employees",
    )
    monthly_salary = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0,
    )
    joining_date = models.DateField(null=True, blank=True)
    address = models.TextField(blank=True)
    bank_account_no = models.CharField(max_length=64, blank=True)
    ifsc_code = models.CharField(max_length=32, blank=True)
    notes = models.TextField(blank=True)
    extra_details = models.JSONField(
        default=list,
        blank=True,
        help_text="Flexible list of {label, value} objects added by admin",
    )
    is_active = models.BooleanField(default=True)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="employee_profile",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_employees",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name
