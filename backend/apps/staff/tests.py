from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from apps.staff.models import Employee, StaffCategory

User = get_user_model()


class StaffSalaryAdminOnlyTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="staff-admin",
            password="StrongPassword123!",
            role="ADMIN",
            account_status="APPROVED",
        )
        self.operator = User.objects.create_user(
            username="staff-operator",
            password="StrongPassword123!",
            role="OPERATOR",
            account_status="APPROVED",
        )

    def test_operator_cannot_access_staff_endpoints(self):
        self.client.force_authenticate(user=self.operator)
        self.assertEqual(self.client.get("/api/v1/staff/employees/").status_code, 403)
        self.assertEqual(self.client.get("/api/v1/staff/categories/").status_code, 403)
        self.assertEqual(
            self.client.post("/api/v1/staff/employees/", {"name": "Blocked"}, format="json").status_code,
            403,
        )

    def test_admin_can_crud_categories_employees_and_filter(self):
        self.client.force_authenticate(user=self.admin)
        cat_res = self.client.get("/api/v1/staff/categories/")
        self.assertEqual(cat_res.status_code, 200)
        names = [c["name"] for c in cat_res.data]
        self.assertIn("Non-Teaching Staff", names)
        self.assertIn("Workers", names)

        non_teaching = StaffCategory.objects.get(name="Non-Teaching Staff")
        workers = StaffCategory.objects.get(name="Workers")

        emp1 = self.client.post(
            "/api/v1/staff/employees/",
            {
                "name": "Ramesh Kumar",
                "email": "ramesh@school.com",
                "designation": "Clerk",
                "category": str(non_teaching.id),
                "monthly_salary": "18000.00",
                "extra_details": [{"label": "Aadhaar", "value": "XXXX-1234"}],
            },
            format="json",
        )
        self.assertEqual(emp1.status_code, 201, emp1.data)

        emp2 = self.client.post(
            "/api/v1/staff/employees/",
            {
                "name": "Suresh",
                "category": str(workers.id),
                "monthly_salary": "12000.00",
            },
            format="json",
        )
        self.assertEqual(emp2.status_code, 201)

        filtered = self.client.get(f"/api/v1/staff/employees/?category={non_teaching.id}")
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual(len(filtered.data), 1)
        self.assertEqual(filtered.data[0]["name"], "Ramesh Kumar")

        del_res = self.client.delete(f"/api/v1/staff/employees/{emp2.data['id']}/")
        self.assertEqual(del_res.status_code, 204)
        self.assertEqual(Employee.objects.count(), 1)

    def test_approve_operator_adds_employee_and_revoke_access_disables_login(self):
        pending_op = User.objects.create_user(
            username="new-acc",
            first_name="Anita",
            last_name="Sharma",
            email="anita@school.com",
            password="StrongPassword123!",
            role="OPERATOR",
            account_status="PENDING",
        )
        self.client.force_authenticate(user=self.admin)
        cat_res = self.client.get("/api/v1/staff/categories/")
        non_teaching = StaffCategory.objects.get(name="Non-Teaching Staff")

        app_res = self.client.post(
            f"/api/v1/auth/users/{pending_op.id}/approve/",
            {"category": str(non_teaching.id), "designation": "Accountant"},
            format="json",
        )
        self.assertEqual(app_res.status_code, 200)

        emp = Employee.objects.get(user=pending_op)
        self.assertEqual(emp.name, "Anita Sharma")
        self.assertEqual(emp.category_id, non_teaching.id)
        self.assertEqual(emp.designation, "Accountant")

        rev_res = self.client.post(f"/api/v1/staff/employees/{emp.id}/revoke-access/")
        self.assertEqual(rev_res.status_code, 200)
        pending_op.refresh_from_db()
        self.assertFalse(pending_op.is_active)
        self.assertEqual(pending_op.account_status, "REJECTED")
