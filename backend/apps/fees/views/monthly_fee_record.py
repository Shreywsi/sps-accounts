from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError
from django_filters.rest_framework import DjangoFilterBackend

from apps.fees.models.monthly_fee_record import MonthlyFeeRecord
from apps.fees.serializers.monthly_fee_record import MonthlyFeeRecordSerializer
from apps.students.models import Student
from apps.students.permissions import IsAdminOrOperator, IsAdminRole


class MonthlyFeeRecordViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Read-only: rows here only ever change through SimplePayment approval
    or a PaymentAdjustment, never a direct edit. `generate` is the one
    write path, and it only creates missing rows - it never overwrites one
    that already has payment history.
    """

    queryset = MonthlyFeeRecord.objects.select_related("student").prefetch_related("payments")
    serializer_class = MonthlyFeeRecordSerializer
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["student", "year", "month", "status"]

    def get_permissions(self):
        if self.action == "generate":
            return [IsAdminRole()]
        # get_or_create is used by the live fee-collection flow (an
        # operator collecting a payment for a month that doesn't have a
        # ledger row yet), so it needs the same access as reading the
        # ledger - not admin-only like the bulk `generate` action above.
        return [IsAdminOrOperator()]

    @action(detail=False, methods=["post"])
    def get_or_create(self, request):
        """
        Return the MonthlyFeeRecord for (student, year, month), creating
        it first if it doesn't exist yet.

        This is the single month equivalent of `generate` above, reusing
        the same underlying MonthlyFeeRecord.generate_for_student - it
        does not introduce a second fee-generation mechanism. It exists
        so the fee-collection screen never has to fail just because
        nobody ran `generate` for this student/year yet, without
        operators needing the admin-only bulk `generate` action.

        Idempotent and safe to call repeatedly: get_or_create underneath
        never overwrites amount_paid/status on a row that already has
        payment history (see MonthlyFeeRecord.generate_for_student).
        """
        student_id = request.data.get("student")
        year = request.data.get("year")
        month = request.data.get("month")

        if not student_id or not year or not month:
            raise ValidationError({"detail": "student, year and month are required"})

        try:
            year = int(year)
            month = int(month)
        except (TypeError, ValueError):
            raise ValidationError({"detail": "year and month must be numbers"})

        if month < 1 or month > 12:
            raise ValidationError({"month": "Must be between 1 and 12"})

        try:
            student = Student.objects.get(pk=student_id)
        except Student.DoesNotExist:
            raise ValidationError({"student": "No such student"})

        record, created = MonthlyFeeRecord.generate_for_student(student, year, month)

        serializer = self.get_serializer(record)
        return Response(serializer.data, status=201 if created else 200)

    @action(detail=False, methods=["post"])
    def generate(self, request):
        """Create the 12 monthly ledger rows for a student for a given
        academic year. Safe to call repeatedly - existing months are left
        untouched (see MonthlyFeeRecord.generate_for_student)."""
        student_id = request.data.get("student")
        year = request.data.get("year")

        if not student_id or not year:
            raise ValidationError({"detail": "student and year are required"})

        try:
            student = Student.objects.get(pk=student_id)
        except Student.DoesNotExist:
            raise ValidationError({"student": "No such student"})

        created_months = []
        for month in range(1, 13):
            record, created = MonthlyFeeRecord.generate_for_student(student, int(year), month)
            if created:
                created_months.append(month)

        return Response(
            {
                "message": f"Generated {len(created_months)} new ledger row(s)",
                "created_months": created_months,
            }
        )