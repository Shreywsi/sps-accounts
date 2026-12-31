from decimal import Decimal
import uuid

from django.db import transaction
from django.utils import timezone

from apps.fees.models import Payment, StudentFee


class PaymentService:

    @staticmethod
    def generate_receipt_number():
        today = timezone.now().strftime("%Y%m%d")
        return f"RCPT-{today}-{uuid.uuid4().hex[:8].upper()}"

    @staticmethod
    @transaction.atomic
    def collect_payment(
        *,
        student_fee,
        amount,
        payment_method,
        received_by,
        transaction_reference="",
        remarks="",
    ):
        amount = Decimal(str(amount))

        if amount <= 0:
            raise ValueError("Amount must be greater than zero.")

        student_fee = StudentFee.objects.select_for_update().get(pk=student_fee.pk)

        if amount > student_fee.balance:
            raise ValueError("Payment exceeds outstanding balance.")

        payment = Payment.objects.create(
            student_fee=student_fee,
            receipt_number=PaymentService.generate_receipt_number(),
            amount=amount,
            payment_method=payment_method,
            received_by=received_by,
            transaction_reference=transaction_reference,
            remarks=remarks,
            status="SUCCESS",
        )

        student_fee.amount_paid += amount
        student_fee.save()

        return payment