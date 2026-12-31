from decimal import Decimal

from django.db import models
from django.utils import timezone

from apps.students.models import Student


class MonthlyFeeRecord(models.Model):
    """
    One row per student per calendar month. This is the ledger admins
    actually read the financial status off of. `expected_amount` is a
    snapshot taken at generation time (student.total_monthly_fee at that
    moment) so that changing a student's fee later doesn't rewrite history
    for months that already passed.

    SimplePayment rows point at a MonthlyFeeRecord; approving a payment is
    the only thing allowed to move amount_paid/balance/status on this model
    (see SimplePaymentViewSet.approve and PaymentAdjustment for corrections
    after approval).
    """

    STATUS_CHOICES = [
        ("PENDING", "Pending"),
        ("PARTIAL", "Partial"),
        ("PAID", "Paid"),
        ("OVERDUE", "Overdue"),
    ]

    student = models.ForeignKey(
        Student,
        on_delete=models.CASCADE,
        related_name="monthly_fee_records",
    )

    year = models.PositiveIntegerField()

    month = models.PositiveSmallIntegerField(
        help_text="1-12",
    )

    expected_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        help_text="Snapshot of the student's monthly fee when this record was generated",
    )

    amount_paid = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
    )

    balance = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
    )

    due_date = models.DateField(null=True, blank=True)

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="PENDING",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("student", "year", "month")
        ordering = ["-year", "-month"]

    def __str__(self):
        return f"{self.student.admission_no} - {self.year}-{self.month:02d}"

    def recalculate(self, save=True):
        """Rebuild the ledger paid amount from approved payment history.

        Pending/rejected payments never affect amount_paid. PaymentAdjustment
        is included as a correction to the approved payment history. This
        makes the stored ledger value a cache of the financial source of truth
        rather than a manually maintained counter.
        """
        from apps.fees.services.fee_calculation_service import FeeCalculationService

        self.amount_paid = FeeCalculationService.calculate_monthly_paid(self)
        self.balance = self.expected_amount - self.amount_paid

        if self.balance <= 0:
            self.status = "PAID"
        elif self.amount_paid > 0:
            self.status = "PARTIAL"
        elif self.due_date and timezone.localdate() > self.due_date:
            self.status = "OVERDUE"
        else:
            self.status = "PENDING"

        if save:
            self.save(
    update_fields=[
        "expected_amount",
        "amount_paid",
        "balance",
        "status",
        "updated_at",
    ]
)
    @classmethod
    def generate_for_student(cls, student, year, month, session=None):
        """Idempotently create one monthly snapshot from StudentFeeAssignment."""
        from apps.fees.services.fee_calculation_service import FeeCalculationService

        resolved_session = session or FeeCalculationService.get_session_for_month(year, month)
        assignment = FeeCalculationService.get_student_fee_assignment(student, resolved_session)
        if assignment is None:
            raise ValueError(
                "No fee assignment exists for this student and fee session. "
                "Create the StudentFeeAssignment before generating the monthly ledger."
            )

        record, created = cls.objects.get_or_create(
            student=student,
            year=year,
            month=month,
            defaults={
                "expected_amount": FeeCalculationService.get_monthly_fee(student, assignment.session),
                "due_date": cls._due_date_for(student, year, month),
            },
        )
        if created:
            record.recalculate()
        elif (
            record.expected_amount == Decimal("0.00")
            and record.amount_paid == Decimal("0.00")
            and not record.payments.exists()
            and assignment.created_at <= record.created_at
            and assignment.last_modified_at <= record.created_at
        ):
            # Repair rows produced by the old Student.total_monthly_fee path.
            # This is deliberately narrow: only an untouched zero snapshot
            # with no payment history is eligible, so a genuine historical
            # snapshot or a row whose assignment changed later is preserved.
            record.expected_amount = FeeCalculationService.get_monthly_fee(
                student, assignment.session
            )
            if record.expected_amount > Decimal("0.00"):
                record.recalculate()
        return record, created

    @classmethod
    def generate_for_student_session(cls, student, session):
        """Generate the complete 12-month ledger for a fee session."""
        if not session.start_date or not session.end_date:
            raise ValueError("Fee session must have start_date and end_date to generate a ledger.")

        current = session.start_date.replace(day=1)
        end = session.end_date.replace(day=1)
        results = []
        while current <= end:
            results.append(cls.generate_for_student(student, current.year, current.month, session=session))
            if current.month == 12:
                current = current.replace(year=current.year + 1, month=1)
            else:
                current = current.replace(month=current.month + 1)

        if len(results) != 12:
            raise ValueError("A fee session ledger must cover exactly 12 months.")
        return results

    @staticmethod
    def _due_date_for(student, year, month):
        import calendar

        from apps.fees.models.fee_settings import FeeSettings

        # The due day is school-wide policy (Fee Settings, next to Class
        # Mappings), not a per-student value.
        day = FeeSettings.get_solo().fee_due_day or 10
        last_day = calendar.monthrange(year, month)[1]
        day = min(day, last_day)
        return timezone.datetime(year, month, day).date()