import json
import logging

import cloudinary.uploader
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.filters import SearchFilter
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from apps.staff.models import Employee, StaffCategory
from apps.staff.serializers import EmployeeSerializer, StaffCategorySerializer
from apps.students.permissions import IsAdminRole

logger = logging.getLogger(__name__)

DEFAULT_CATEGORIES = [
    ("Teaching Staff", "Teachers and academic faculty"),
    ("Non-Teaching Staff", "Office, accounts, library, and support staff"),
    ("Workers", "Maintenance, cleaning, transport, and security workers"),
]


def _ensure_default_categories():
    if not StaffCategory.objects.exists():
        for name, desc in DEFAULT_CATEGORIES:
            StaffCategory.objects.get_or_create(name=name, defaults={"description": desc})


def _prepare_employee_data(request):
    data = request.data
    if hasattr(data, "dict"):
        data = data.dict()
    else:
        data = dict(data)

    raw_extra = data.get("extra_details")
    if isinstance(raw_extra, str):
        try:
            data["extra_details"] = json.loads(raw_extra)
        except (TypeError, ValueError):
            data["extra_details"] = []

    # Normalize empty string for nullable date/FK fields on multipart forms
    if data.get("joining_date") == "":
        data["joining_date"] = None
    if data.get("category") == "":
        data["category"] = None

    return data


class StaffCategoryViewSet(viewsets.ModelViewSet):
    queryset = StaffCategory.objects.all()
    serializer_class = StaffCategorySerializer
    permission_classes = [IsAdminRole]

    def list(self, request, *args, **kwargs):
        _ensure_default_categories()
        return super().list(request, *args, **kwargs)


class EmployeeViewSet(viewsets.ModelViewSet):
    queryset = Employee.objects.select_related("category", "created_by").all()
    serializer_class = EmployeeSerializer
    permission_classes = [IsAdminRole]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filter_backends = [DjangoFilterBackend, SearchFilter]
    filterset_fields = ["category", "is_active"]
    search_fields = ["name", "email", "phone", "designation"]

    def create(self, request, *args, **kwargs):
        data = _prepare_employee_data(request)
        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        serializer.save(created_by=request.user)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        employee = self.get_object()
        data = _prepare_employee_data(request)

        remove_photo = str(data.pop("remove_photo", "")).lower() == "true"
        old_photo = employee.photo if remove_photo and "photo" not in data else None
        if remove_photo and "photo" not in data:
            data["photo"] = None

        serializer = self.get_serializer(employee, data=data, partial=partial)
        serializer.is_valid(raise_exception=True)
        serializer.save()

        if old_photo:
            try:
                cloudinary.uploader.destroy(
                    old_photo.public_id,
                    invalidate=True,
                    resource_type=old_photo.resource_type,
                    type=old_photo.type,
                )
            except Exception:
                logger.exception("Failed to delete old employee photo from Cloudinary")

        return Response(serializer.data)

    def destroy(self, request, *args, **kwargs):
        employee = self.get_object()
        if employee.user_id:
            u = employee.user
            u.account_status = "REJECTED"
            u.is_active = False
            u.save(update_fields=["account_status", "is_active", "updated_at"])
            for token in OutstandingToken.objects.filter(user=u):
                BlacklistedToken.objects.get_or_create(token=token)
        if employee.photo:
            try:
                cloudinary.uploader.destroy(
                    employee.photo.public_id,
                    invalidate=True,
                    resource_type=employee.photo.resource_type,
                    type=employee.photo.type,
                )
            except Exception:
                logger.exception("Failed to delete employee photo from Cloudinary")
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=["post"], url_path="revoke-access")
    def revoke_access(self, request, pk=None):
        employee = self.get_object()
        if not employee.user_id:
            return Response(
                {"error": "This employee does not have a linked operator login."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        u = employee.user
        u.account_status = "REJECTED"
        u.is_active = False
        u.save(update_fields=["account_status", "is_active", "updated_at"])
        for token in OutstandingToken.objects.filter(user=u):
            BlacklistedToken.objects.get_or_create(token=token)

        employee.is_active = False
        employee.save(update_fields=["is_active", "updated_at"])

        return Response(EmployeeSerializer(employee).data)
