from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q
import uuid

from apps.fees.models import MonthlyFeeRecord
from apps.fees.services.fee_calculation_service import FeeCalculationService
from apps.students.models import Student


class Command(BaseCommand):
    help = (
        "Repair monthly ledger snapshots that were created with a zero expected "
        "amount before StudentFeeAssignment became authoritative. Only rows with "
        "no payment history are eligible."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--student",
            help="Student UUID or admission number",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        student_filter = options.get("student")
        students = Student.objects.filter(is_active=True)

        if student_filter:
            query = Q(admission_no=student_filter)

            try:
                student_uuid = uuid.UUID(student_filter)
                query |= Q(id=student_uuid)
            except ValueError:
                pass

            students = students.filter(query).distinct()

            if not students.exists():
                raise CommandError("Student not found")

        repaired = 0

        for student in students:
            records = (
                MonthlyFeeRecord.objects.filter(
                    student=student,
                    expected_amount=0,
                    amount_paid=0,
                )
                .prefetch_related("payments")
                .order_by("year", "month")
            )

            for record in records:
                # Never modify a ledger snapshot that has payment history.
                if record.payments.exists():
                    continue

                # A repair is only safe when the assignment existed before
                # the bad ledger row was generated. This prevents rewriting
                # an old zero-fee month simply because a new assignment was
                # added later.
                session = FeeCalculationService.get_session_for_month(
                    record.year,
                    record.month,
                )

                assignment = FeeCalculationService.get_student_fee_assignment(
                    student,
                    session,
                )

                if not assignment:
                    continue

                if assignment.created_at > record.created_at:
                    continue

                expected = FeeCalculationService.get_monthly_fee(
                    student,
                    assignment.session,
                )

                if expected <= 0:
                    continue

                repaired += 1

                self.stdout.write(
                    f"{student.admission_no} "
                    f"{record.year}-{record.month:02d}: "
                    f"0.00 -> {expected}"
                )

                if not options["dry_run"]:
                    record.expected_amount = expected
                    record.recalculate()

        action = "would repair" if options["dry_run"] else "repaired"

        self.stdout.write(
            self.style.SUCCESS(
                f"{action.capitalize()} "
                f"{repaired} monthly ledger row(s)."
            )
        )

