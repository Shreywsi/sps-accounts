from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.books.models import BookClass, BookEditRequest, BookSetEntry

User = get_user_model()


class BooksWorkflowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="books-admin",
            password="StrongPassword123!",
            role="ADMIN",
            account_status="APPROVED",
        )
        self.operator = User.objects.create_user(
            username="books-operator",
            password="StrongPassword123!",
            role="OPERATOR",
            account_status="APPROVED",
        )

    def test_books_seed_nursery_to_10_and_approval_lock_and_edit_request(self):
        self.client.force_authenticate(user=self.operator)
        res = self.client.get("/api/v1/books/classes/")
        self.assertEqual(res.status_code, 200)
        names = [c["name"] for c in res.data]
        self.assertIn("Nursery", names)
        self.assertIn("Class 1", names)
        self.assertIn("Class 10", names)
        self.assertEqual(len(names), 11)

        class1 = BookClass.objects.get(name="Class 1")
        hindi_entry = BookSetEntry.objects.get(
            book_class=class1, language_set=BookSetEntry.LanguageSet.HINDI
        )

        # Operator enters quantity and cost_per_set
        upd = self.client.patch(
            f"/api/v1/books/entries/{hindi_entry.id}/",
            {"quantity": 40, "cost_per_set": "350.00"},
            format="json",
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(Decimal(upd.data["total_amount"]), Decimal("14000.00"))
        self.assertEqual(upd.data["status"], "PENDING")

        # Operator cannot approve
        self.assertEqual(
            self.client.post(f"/api/v1/books/entries/{hindi_entry.id}/approve/").status_code,
            403,
        )

        # Admin approves
        self.client.force_authenticate(user=self.admin)
        app = self.client.post(f"/api/v1/books/entries/{hindi_entry.id}/approve/")
        self.assertEqual(app.status_code, 200)
        self.assertEqual(app.data["status"], "APPROVED")

        # Approved entry is locked even for admin/operator direct edits
        locked_edit = self.client.patch(
            f"/api/v1/books/entries/{hindi_entry.id}/",
            {"quantity": 50},
            format="json",
        )
        self.assertEqual(locked_edit.status_code, 403)

        # Operator requests a change
        self.client.force_authenticate(user=self.operator)
        req_res = self.client.post(
            "/api/v1/books/edit-requests/",
            {"entry": str(hindi_entry.id), "reason": "Supplier revised set cost"},
            format="json",
        )
        self.assertEqual(req_res.status_code, 201)

        # Admin approves change request -> entry unlocks back to PENDING
        self.client.force_authenticate(user=self.admin)
        req_app = self.client.post(
            f"/api/v1/books/edit-requests/{req_res.data['id']}/approve/"
        )
        self.assertEqual(req_app.status_code, 200)

        # Operator can now update the unlocked entry
        self.client.force_authenticate(user=self.operator)
        upd2 = self.client.patch(
            f"/api/v1/books/entries/{hindi_entry.id}/",
            {"quantity": 45, "cost_per_set": "360.00"},
            format="json",
        )
        self.assertEqual(upd2.status_code, 200)
        self.assertEqual(Decimal(upd2.data["total_amount"]), Decimal("16200.00"))
