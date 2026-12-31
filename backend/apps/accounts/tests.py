from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.test import TestCase
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from rest_framework.test import APIClient

from apps.academics.models import SchoolClass
from apps.fees.models import FeeSession, MonthlyFeeRecord, SimplePayment
from apps.notifications.models import Notification
from apps.students.models import Student
from apps.transactions.models import Transaction, TransactionCategory

User = get_user_model()


class SecurityRegressionTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="sec-admin",
            email="secadmin@example.com",
            password="StrongPassword123!",
            role="ADMIN",
            account_status="APPROVED",
        )
        self.operator = User.objects.create_user(
            username="sec-operator",
            email="secop@example.com",
            password="StrongPassword123!",
            role="OPERATOR",
            account_status="APPROVED",
        )

    def test_forgot_and_reset_password_allow_any_and_validate_password(self):
        res = self.client.post(
            "/api/v1/auth/forgot-password/",
            {"email": "nonexistent@example.com"},
            format="json",
        )
        self.assertEqual(res.status_code, 200)

        uid = urlsafe_base64_encode(force_bytes(self.operator.pk))
        token = default_token_generator.make_token(self.operator)
        weak_res = self.client.post(
            "/api/v1/auth/reset-password/",
            {"uid": uid, "token": token, "new_password": "123"},
            format="json",
        )
        self.assertEqual(weak_res.status_code, 400)

    def test_operator_cannot_approve_or_reject_transaction(self):
        category = TransactionCategory.objects.create(
            name="Stationery", created_by=self.admin
        )
        txn = Transaction.objects.create(
            transaction_type=Transaction.Status.SUBMITTED
            if hasattr(Transaction.Status, "EXPENSE")
            else "EXPENSE",
            category=category,
            transaction_date=date.today(),
            payment_mode="CASH",
            narration="Test expense",
            total_amount=Decimal("100.00"),
            created_by=self.operator,
            status=Transaction.Status.SUBMITTED,
        )
        self.client.force_authenticate(user=self.operator)
        res_approve = self.client.patch(f"/api/v1/transactions/{txn.id}/approve/")
        res_reject = self.client.patch(f"/api/v1/transactions/{txn.id}/reject/")
        self.assertEqual(res_approve.status_code, 403)
        self.assertEqual(res_reject.status_code, 403)

    def test_operator_cannot_self_verify_student(self):
        school_class = SchoolClass.objects.create(name="Class 1")
        self.client.force_authenticate(user=self.operator)
        res = self.client.post(
            "/api/v1/students/",
            {
                "admission_no": "SEC-001",
                "first_name": "Alice",
                "last_name": "Smith",
                "school_class": school_class.id,
                "roll_number": 1,
                "father_name": "Bob",
                "mother_name": "Carol",
                "verification_status": "VERIFIED",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201)
        student = Student.objects.get(admission_no="SEC-001")
        self.assertNotEqual(student.verification_status, "VERIFIED")

    def test_simple_payment_pending_cap_and_rejected_cannot_approve(self):
        school_class = SchoolClass.objects.create(name="Class 3")
        session = FeeSession.objects.create(
            session_label="2026-2027",
            is_active=True,
            start_date=date(2026, 4, 1),
            end_date=date(2027, 3, 31),
        )
        student = Student.objects.create(
            admission_no="SEC-002",
            first_name="Bob",
            last_name="Jones",
            school_class=school_class,
            roll_number=2,
            father_name="Dad",
            mother_name="Mom",
        )
        record = MonthlyFeeRecord.objects.create(
            student=student,
            year=2026,
            month=12,
            expected_amount=Decimal("1000.00"),
            amount_paid=Decimal("0.00"),
            balance=Decimal("1000.00"),
            due_date=date(2026, 12, 10),
        )

        self.client.force_authenticate(user=self.operator)
        res1 = self.client.post(
            "/api/v1/fees/simple-payments/",
            {
                "student": student.id,
                "monthly_fee_record": record.id,
                "amount": "600.00",
                "payment_type": "MONTHLY",
                "payment_method": "cash",
                "payment_date": "2026-12-05",
            },
            format="json",
        )
        self.assertEqual(res1.status_code, 201, res1.data)

        # Second pending payment that pushes pending_total + amount > 1000 must fail
        res2 = self.client.post(
            "/api/v1/fees/simple-payments/",
            {
                "student": student.id,
                "monthly_fee_record": record.id,
                "amount": "500.00",
                "payment_type": "MONTHLY",
                "payment_method": "cash",
                "payment_date": "2026-12-05",
            },
            format="json",
        )
        self.assertEqual(res2.status_code, 400)

        # Reject the first payment, then ensure admin cannot approve it
        payment = SimplePayment.objects.get(id=res1.data["id"])
        self.client.force_authenticate(user=self.admin)
        rej = self.client.post(
            f"/api/v1/fees/simple-payments/{payment.id}/reject/",
            {"reason": "Invalid receipt"},
            format="json",
        )
        self.assertEqual(rej.status_code, 200)

        app = self.client.post(f"/api/v1/fees/simple-payments/{payment.id}/approve/")
        self.assertEqual(app.status_code, 400)

    def test_messaging_disabled_and_operator_actions_notify_admin(self):
        self.client.force_authenticate(user=self.operator)
        msg_res = self.client.get("/api/v1/messages/")
        self.assertEqual(msg_res.status_code, 404)

        school_class = SchoolClass.objects.create(name="Class 4")
        stu_res = self.client.post(
            "/api/v1/students/",
            {
                "admission_no": "NOTIF-001",
                "first_name": "Neha",
                "last_name": "Verma",
                "school_class": school_class.id,
                "roll_number": 5,
                "father_name": "Raj",
                "mother_name": "Sita",
            },
            format="json",
        )
        self.assertEqual(stu_res.status_code, 201)

        category = TransactionCategory.objects.create(
            name="Transport", created_by=self.admin
        )
        txn_res = self.client.post(
            "/api/v1/transactions/",
            {
                "transaction_type": "EXPENSE",
                "category": category.id,
                "transaction_date": date.today().isoformat(),
                "payment_mode": "CASH",
                "narration": "Bus fuel",
                "items": [{"title": "Diesel", "amount": "500.00"}],
            },
            format="json",
        )
        self.assertEqual(txn_res.status_code, 201, txn_res.data)

        self.client.force_authenticate(user=self.admin)
        notif_res = self.client.get("/api/v1/notifications/")
        self.assertEqual(notif_res.status_code, 200)
        titles = [n["title"] for n in notif_res.data]
        self.assertIn("New student added", titles)
        self.assertIn("Transaction created", titles)
        self.assertTrue(
            Notification.objects.filter(recipient_role="ADMIN").count() >= 2
        )
