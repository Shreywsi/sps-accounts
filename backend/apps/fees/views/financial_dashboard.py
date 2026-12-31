from datetime import datetime, timedelta
from decimal import Decimal

from django.db.models import Sum
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.expenses.models.expense import Expense
from apps.fees.models import MonthlyFeeRecord, PaymentAdjustment, SimplePayment
from apps.students.models import Student
from apps.transactions.models import Transaction


class FinancialDashboardAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if request.user.role not in ["ADMIN", "OPERATOR"]:
            return Response(
                {"error": "Only admins and operators can view financial dashboard"},
                status=403,
            )

        time_filter = request.query_params.get("time_filter", "month")
        start_date = request.query_params.get("start_date")
        end_date = request.query_params.get("end_date")
        today = timezone.localdate()

        if start_date and end_date:
            try:
                start_date = datetime.strptime(start_date, "%Y-%m-%d").date()
                end_date = datetime.strptime(end_date, "%Y-%m-%d").date()
            except ValueError:
                return Response(
                    {"error": "Invalid date format. Use YYYY-MM-DD."},
                    status=400,
                )
        elif time_filter == "today":
            start_date = end_date = today
        elif time_filter == "week":
            start_date = today - timedelta(days=7)
            end_date = today
        elif time_filter == "year":
            start_date = today.replace(month=1, day=1)
            end_date = today
        else:
            time_filter = "month"
            start_date = today.replace(day=1)
            end_date = today

        # -------------------------------------------------------------
        # Fee source of truth
        # -------------------------------------------------------------
        approved_queryset = SimplePayment.objects.filter(
            status="APPROVED",
            payment_date__gte=start_date,
            payment_date__lte=end_date,
        )
        pending_queryset = SimplePayment.objects.filter(status="PENDING")
        rejected_queryset = SimplePayment.objects.filter(status="REJECTED")

        raw_collected = approved_queryset.aggregate(total=Sum("amount"))["total"] or Decimal("0.00")
        adjustments_total = (
            PaymentAdjustment.objects.filter(
                original_payment__status="APPROVED",
                created_at__date__gte=start_date,
                created_at__date__lte=end_date,
            ).aggregate(total=Sum("adjustment_amount"))["total"]
            or Decimal("0.00")
        )
        total_collected = raw_collected + adjustments_total
        pending_amount = pending_queryset.aggregate(total=Sum("amount"))["total"] or Decimal("0.00")
        rejected_amount = rejected_queryset.aggregate(total=Sum("amount"))["total"] or Decimal("0.00")

        # Monthly assignment/ledger figures are calculated from the ledger,
        # never from legacy StudentFee/Payment rows. This keeps the dashboard
        # aligned with the same snapshots used by student fee pages.
        ledger_queryset = MonthlyFeeRecord.objects.filter(
            due_date__gte=start_date,
            due_date__lte=end_date,
        )
        total_assigned = ledger_queryset.aggregate(total=Sum("expected_amount"))["total"] or Decimal("0.00")
        total_due = ledger_queryset.aggregate(total=Sum("balance"))["total"] or Decimal("0.00")
        pending_students = ledger_queryset.filter(balance__gt=0).values("student_id").distinct().count()

        late_fees_collected = approved_queryset.aggregate(
            total=Sum("late_fee_charged")
        )["total"] or Decimal("0.00")
        late_payments_count = approved_queryset.filter(late_fee_days__gt=0).count()

        payment_breakdown = approved_queryset.values("payment_type").annotate(
            total=Sum("amount")
        ).order_by("-total")

        expenses_queryset = Expense.objects.filter(
            expense_date__gte=start_date,
            expense_date__lte=end_date,
        )
        monthly_expenses = expenses_queryset.aggregate(total=Sum("amount"))["total"] or Decimal("0.00")
        net_income = total_collected - monthly_expenses

        pending_payments = pending_queryset.count()
        my_pending_payments = pending_queryset.filter(received_by=request.user).count()
        rejected_payments = rejected_queryset.count() if request.user.role == "ADMIN" else 0

        total_students = Student.objects.filter(is_active=True).count()

        recent_payments = list(
            approved_queryset.select_related("student")
            .order_by("-payment_date", "-created_at")[:5]
            .values(
                "receipt_number",
                "amount",
                "payment_date",
                "payment_type",
                "student__first_name",
                "student__last_name",
                "student__admission_no",
            )
        )

        # General income/expense transaction widgets remain on the separate
        # Transaction ledger. They are not used for fee collection totals.
        week_start = today - timedelta(days=today.weekday())
        month_start = today.replace(day=1)
        approved_transactions = Transaction.objects.filter(status=Transaction.Status.APPROVED)

        def total_for(start, transaction_type):
            return (
                approved_transactions.filter(
                    transaction_date__gte=start,
                    transaction_type=transaction_type,
                ).aggregate(total=Sum("total_amount"))["total"]
                or Decimal("0.00")
            )

        director_summary = None
        if request.user.role == "ADMIN":
            from django.contrib.auth import get_user_model
            from apps.activity.models import ActivityLog
            from apps.books.models import BookEditRequest, BookSetEntry
            from apps.events.models import Event
            from apps.staff.models import Employee

            User = get_user_model()
            cash_collected = (
                approved_queryset.filter(payment_method="cash").aggregate(
                    total=Sum("amount")
                )["total"]
                or Decimal("0.00")
            )
            digital_collected = total_collected - cash_collected

            operators = User.objects.filter(role="OPERATOR", is_active=True).order_by("username")
            accountant_summary = []
            for op in operators:
                op_payments = SimplePayment.objects.filter(received_by=op)
                op_approved = op_payments.filter(
                    status="APPROVED",
                    payment_date__gte=start_date,
                    payment_date__lte=end_date,
                )
                accountant_summary.append({
                    "id": str(op.id),
                    "username": op.username,
                    "approved_count": op_approved.count(),
                    "approved_total": float(
                        op_approved.aggregate(total=Sum("amount"))["total"] or Decimal("0.00")
                    ),
                    "pending_count": op_payments.filter(status="PENDING").count(),
                    "rejected_count": op_payments.filter(status="REJECTED").count(),
                })

            active_staff = Employee.objects.filter(is_active=True)
            monthly_payroll = (
                active_staff.aggregate(total=Sum("monthly_salary"))["total"]
                or Decimal("0.00")
            )
            books_total_value = (
                BookSetEntry.objects.aggregate(total=Sum("total_amount"))["total"]
                or Decimal("0.00")
            )
            recent_activities = list(
                ActivityLog.objects.select_related("actor")
                .order_by("-timestamp")[:6]
                .values(
                    "id",
                    "action_type",
                    "description",
                    "actor__username",
                    "actor_role",
                    "timestamp",
                )
            )

            director_summary = {
                "cash_collected": float(cash_collected),
                "digital_collected": float(digital_collected),
                "pending_events": Event.objects.filter(status=Event.Status.SUBMITTED).count(),
                "pending_transactions": Transaction.objects.filter(
                    status=Transaction.Status.SUBMITTED
                ).count(),
                "pending_book_entries": BookSetEntry.objects.filter(
                    status=BookSetEntry.Status.PENDING
                ).count(),
                "pending_book_requests": BookEditRequest.objects.filter(
                    status=BookEditRequest.Status.PENDING
                ).count(),
                "pending_users": User.objects.filter(account_status="PENDING").count(),
                "staff_count": active_staff.count(),
                "monthly_payroll": float(monthly_payroll),
                "books_total_value": float(books_total_value),
                "accountant_summary": accountant_summary,
                "recent_activities": recent_activities,
            }

        return Response({
            "monthly_income": float(total_collected),
            "monthly_expenses": float(monthly_expenses),
            "net_income": float(net_income),
            "pending_payments": pending_payments,
            "my_pending_payments": my_pending_payments,
            "rejected_payments": rejected_payments,
            "pending_amount": float(pending_amount),
            "rejected_amount": float(rejected_amount),
            "payment_breakdown": [
                {"payment_type": item["payment_type"], "total": float(item["total"])}
                for item in payment_breakdown
            ],
            "time_filter": time_filter,
            "start_date": start_date.strftime("%Y-%m-%d"),
            "end_date": end_date.strftime("%Y-%m-%d"),
            "user_role": request.user.role,
            "total_students": total_students,
            "total_assigned": float(total_assigned),
            "total_collected": float(total_collected),
            "total_due": float(total_due),
            "pending_students": pending_students,
            "late_fees_collected": float(late_fees_collected),
            "late_payments_count": late_payments_count,
            "recent_payments": recent_payments,
            "week_received": float(total_for(week_start, "INCOME")),
            "week_spent": float(total_for(week_start, "EXPENSE")),
            "month_received": float(total_for(month_start, "INCOME")),
            "month_spent": float(total_for(month_start, "EXPENSE")),
            "director_summary": director_summary,
        })
