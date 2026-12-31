from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.academics.models import SchoolClass
from apps.fees.models import (
    FeeCategoryGroup,
    FeeHead,
    FeeSession,
    FeeSettings,
    MonthlyFeeRecord,
    PaymentAdjustment,
    SimplePayment,
    StudentFeeAssignment,
)
from apps.fees.services.fee_calculation_service import FeeCalculationService
from apps.students.models import Student


class FeeSourceOfTruthTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="fee-admin",
            password="password",
            role="ADMIN",
        )
        self.operator = get_user_model().objects.create_user(
            username="fee-operator",
            password="password",
            role="OPERATOR",
        )
        self.school_class = SchoolClass.objects.create(name="Class 2")
        self.session = FeeSession.objects.create(
            session_label="2026-2027",
            is_active=True,
            start_date=date(2026, 4, 1),
            end_date=date(2027, 3, 31),
        )
        self.student = Student.objects.create(
            admission_no="TEST001",
            first_name="Test",
            last_name="Student",
            school_class=self.school_class,
            roll_number=1,
            father_name="Father",
            mother_name="Mother",
            boarding_type="day_scholar",
        )
        self.assignment = StudentFeeAssignment.objects.create(
            student=self.student,
            session=self.session,
            boarding_type="day_scholar",
            fee_heads=[
                {"id": 1, "label": "Monthly Tuition", "frequency": "monthly", "amount": 1800, "is_active": True},
                {"id": 2, "label": "Annual Fee", "frequency": "yearly", "amount": 9000, "is_active": True},
                {"id": 3, "label": "Registration", "frequency": "one_time", "amount": 300, "is_active": True},
            ],
            uniform_selection={
                "gender": "boys",
                "items": [
                    {"id": 10, "name": "Full Shirt", "price": 500, "selected": True},
                    {"id": 11, "name": "Tie", "price": 150, "selected": False},
                ],
            },
            transportation_fee=Decimal("1000.00"),
            last_modified_by=self.user,
        )
        FeeSettings.objects.create(fee_due_day=10, late_fee_per_day=Decimal("10.00"))

    def test_assignment_is_authoritative_and_uses_decimal(self):
        self.student.monthly_fee = Decimal("99999.00")
        self.student.cab_fee = Decimal("99999.00")
        self.student.annual_fee = Decimal("99999.00")

        self.assertEqual(FeeCalculationService.get_monthly_fee(self.student, self.session), Decimal("2800.00"))
        self.assertEqual(FeeCalculationService.get_monthly_tuition(self.student, self.session), Decimal("1800.00"))
        self.assertEqual(FeeCalculationService.get_annual_fee(self.student, self.session), Decimal("9000.00"))
        self.assertEqual(FeeCalculationService.get_one_time_fee(self.student, self.session), Decimal("300.00"))
        self.assertEqual(FeeCalculationService.get_transport_fee(self.student, self.session), Decimal("1000.00"))
        self.assertEqual(FeeCalculationService.get_uniform_fee(self.student, self.session), Decimal("500.00"))

    def test_breakdown_contains_selected_uniform_and_totals(self):
        breakdown = FeeCalculationService.get_fee_breakdown(self.student, self.session)
        self.assertEqual(breakdown["monthly_total"], Decimal("2800.00"))
        self.assertEqual(breakdown["uniform_total"], Decimal("500.00"))
        self.assertEqual(breakdown["one_time_total"], Decimal("300.00"))
        self.assertEqual(breakdown["annual_total"], Decimal("9000.00"))
        self.assertEqual(breakdown["uniform"][0]["name"], "Full Shirt")
        self.assertEqual(breakdown["uniform"][0]["amount"], Decimal("500.00"))

    def test_monthly_session_generation_is_idempotent(self):
        first = MonthlyFeeRecord.generate_for_student_session(self.student, self.session)
        second = MonthlyFeeRecord.generate_for_student_session(self.student, self.session)

        self.assertEqual(len(first), 12)
        self.assertEqual(len(second), 12)
        self.assertEqual(MonthlyFeeRecord.objects.filter(student=self.student).count(), 12)
        self.assertEqual(
            MonthlyFeeRecord.objects.get(student=self.student, year=2026, month=8).expected_amount,
            Decimal("2800.00"),
        )
        self.assertEqual(
            MonthlyFeeRecord.objects.get(student=self.student, year=2027, month=3).expected_amount,
            Decimal("2800.00"),
        )

    def test_pending_payment_does_not_count_as_paid(self):
        # Exact Phase 3 case: ₹1,800 expected, ₹500 approved, ₹1,300 pending.
        self.assignment.fee_heads = [
            {"id": 1, "label": "Monthly Tuition", "frequency": "monthly", "amount": 1800, "is_active": True},
        ]
        self.assignment.transportation_fee = None
        self.assignment.save()
        record, _ = MonthlyFeeRecord.generate_for_student(self.student, 2026, 8, self.session)
        approved = SimplePayment.objects.create(
            student=self.student,
            monthly_fee_record=record,
            payment_type="MONTHLY",
            amount=Decimal("500.00"),
            received_by=self.operator,
            status="APPROVED",
            payment_date=date(2026, 8, 5),
            receipt_number="REC-TEST-001",
        )
        SimplePayment.objects.create(
            student=self.student,
            monthly_fee_record=record,
            payment_type="MONTHLY",
            amount=Decimal("1300.00"),
            received_by=self.operator,
            status="PENDING",
            payment_date=date(2026, 8, 6),
            receipt_number="REC-TEST-002",
        )

        record.recalculate()
        self.assertEqual(FeeCalculationService.calculate_student_approved_paid(self.student), Decimal("500.00"))
        self.assertEqual(FeeCalculationService.calculate_student_pending(self.student), Decimal("1300.00"))
        self.assertEqual(record.amount_paid, Decimal("500.00"))
        self.assertEqual(record.balance, Decimal("1300.00"))
        self.assertEqual(record.status, "PARTIAL")
        self.assertEqual(approved.status, "APPROVED")

        pending = SimplePayment.objects.get(receipt_number="REC-TEST-002")
        pending.status = "APPROVED"
        pending.save(update_fields=["status", "updated_at"])
        record.recalculate()
        self.assertEqual(record.amount_paid, Decimal("1800.00"))
        self.assertEqual(record.balance, Decimal("0.00"))
        self.assertEqual(record.status, "PAID")
        self.assertEqual(FeeCalculationService.calculate_student_pending(self.student), Decimal("0.00"))

    def test_annual_payment_is_included_in_student_approved_total(self):
        SimplePayment.objects.create(
            student=self.student,
            payment_type="ANNUAL",
            amount=Decimal("9000.00"),
            received_by=self.operator,
            status="APPROVED",
            payment_date=date(2026, 8, 5),
            receipt_number="REC-TEST-003",
        )
        self.assertEqual(FeeCalculationService.calculate_student_approved_paid(self.student), Decimal("9000.00"))
        self.assertEqual(FeeCalculationService.calculate_student_approved_annual_paid(self.student), Decimal("9000.00"))

    def test_adjustment_rebuilds_monthly_paid_from_history(self):
        record, _ = MonthlyFeeRecord.generate_for_student(self.student, 2026, 8, self.session)
        payment = SimplePayment.objects.create(
            student=self.student,
            monthly_fee_record=record,
            payment_type="MONTHLY",
            amount=Decimal("500.00"),
            received_by=self.operator,
            status="APPROVED",
            payment_date=date(2026, 8, 5),
            receipt_number="REC-TEST-004",
        )
        PaymentAdjustment.objects.create(
            original_payment=payment,
            adjustment_amount=Decimal("-100.00"),
            reason="Refund correction",
            created_by=self.user,
        )
        record.recalculate()
        self.assertEqual(record.amount_paid, Decimal("400.00"))


    def test_paid_month_snapshot_is_not_rewritten_after_assignment_change(self):
        record, _ = MonthlyFeeRecord.generate_for_student(self.student, 2026, 8, self.session)
        payment = SimplePayment.objects.create(
            student=self.student,
            monthly_fee_record=record,
            payment_type="MONTHLY",
            amount=Decimal("500.00"),
            received_by=self.operator,
            status="APPROVED",
            payment_date=date(2026, 8, 5),
            receipt_number="REC-TEST-006",
        )
        record.recalculate()
        self.assignment.fee_heads[0]["amount"] = 2000
        self.assignment.save()

        record_again, created = MonthlyFeeRecord.generate_for_student(self.student, 2026, 8, self.session)
        self.assertFalse(created)
        self.assertEqual(record_again.expected_amount, Decimal("2800.00"))
        self.assertEqual(record_again.amount_paid, Decimal("500.00"))
        self.assertEqual(payment.status, "APPROVED")

    def test_zero_snapshot_created_after_assignment_is_repaired_only_when_untouched(self):
        record = MonthlyFeeRecord.objects.create(
            student=self.student,
            year=2026,
            month=8,
            expected_amount=Decimal("0.00"),
            amount_paid=Decimal("0.00"),
            balance=Decimal("0.00"),
        )
        # The row is created after the assignment, matching the corruption
        # pattern found in the bundled database.
        refreshed, created = MonthlyFeeRecord.generate_for_student(self.student, 2026, 8, self.session)
        self.assertFalse(created)
        self.assertEqual(refreshed.expected_amount, Decimal("2800.00"))
        self.assertEqual(refreshed.balance, Decimal("2800.00"))

    def test_hostel_and_day_scholar_breakdown(self):
        self.assignment.boarding_type = "hostel"
        self.assignment.fee_heads = [
            {"id": 1, "label": "Tuition", "frequency": "monthly", "amount": 1800, "is_active": True},
            {"id": 2, "label": "Hostel/Accommodation", "frequency": "monthly", "amount": 5000, "is_active": True},
            {"id": 3, "label": "Fooding/Boarding", "frequency": "monthly", "amount": 5000, "is_active": True},
            {"id": 4, "label": "Electricity/Water/Maint.", "frequency": "monthly", "amount": 500, "is_active": True},
        ]
        self.assignment.transportation_fee = None
        self.assignment.save()
        self.assertEqual(FeeCalculationService.get_monthly_fee(self.student, self.session), Decimal("12300.00"))
        self.assertEqual(FeeCalculationService.get_hostel_fee(self.student, self.session), Decimal("10000.00"))

        self.assignment.boarding_type = "day_scholar"
        self.assignment.save()
        self.assertEqual(FeeCalculationService.get_hostel_fee(self.student, self.session), Decimal("0.00"))

    def test_late_fee_snapshot_is_not_live(self):
        payment = SimplePayment.objects.create(
            student=self.student,
            payment_type="MONTHLY",
            amount=Decimal("1800.00"),
            received_by=self.operator,
            status="APPROVED",
            payment_date=date(2026, 8, 12),
            receipt_number="REC-TEST-005",
            late_fee_days=2,
            late_fee_charged=Decimal("20.00"),
        )
        FeeSettings.objects.filter(pk=1).update(late_fee_per_day=Decimal("100.00"))
        payment.refresh_from_db()
        self.assertEqual(payment.late_fee_days, 2)
        self.assertEqual(payment.late_fee_charged, Decimal("20.00"))

    def test_fee_sheet_save_approve_lock_and_edit_request(self):
        from rest_framework.test import APIClient

        client = APIClient()
        client.force_authenticate(user=self.operator)
        res = client.post(
            "/api/v1/fees/ledger/sheet-save/",
            {
                "entries": [
                    {
                        "student_id": str(self.student.id),
                        "fee_type": "CAB",
                        "amount": "800.00",
                        "payment_method": "cash",
                    },
                    {
                        "student_id": str(self.student.id),
                        "fee_type": "MONTHLY",
                        "year": 2026,
                        "month": 5,
                        "amount": "1800.00",
                        "payment_method": "upi",
                    },
                ]
            },
            format="json",
        )
        self.assertEqual(res.status_code, 200, res.data)
        self.assertEqual(res.data["saved"], 2)

        cab_payment = SimplePayment.objects.get(student=self.student, payment_type="CAB")
        self.assertEqual(cab_payment.status, "PENDING")

        # Admin approves -> locked
        client.force_authenticate(user=self.user)
        app = client.post(f"/api/v1/fees/simple-payments/{cab_payment.id}/approve/")
        self.assertEqual(app.status_code, 200)
        cab_payment.refresh_from_db()
        self.assertTrue(cab_payment.is_locked)

        # Operator requests edit access
        client.force_authenticate(user=self.operator)
        req = client.post(
            "/api/v1/fees/edit-requests/",
            {"payment": str(cab_payment.id), "reason": "Wrong cab amount entered"},
            format="json",
        )
        self.assertEqual(req.status_code, 201)

        # Admin approves edit request -> payment unlocked back to PENDING
        client.force_authenticate(user=self.user)
        req_app = client.post(f"/api/v1/fees/edit-requests/{req.data['id']}/approve/")
        self.assertEqual(req_app.status_code, 200)
        cab_payment.refresh_from_db()
        self.assertEqual(cab_payment.status, "PENDING")
        self.assertFalse(cab_payment.is_locked)
