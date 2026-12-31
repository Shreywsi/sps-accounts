from django.urls import path
from rest_framework.routers import DefaultRouter
from apps.fees.views.simple_payment import SimplePaymentViewSet
from apps.fees.views.financial_dashboard import FinancialDashboardAPIView
from apps.fees.views.monthly_fee_record import MonthlyFeeRecordViewSet
from apps.fees.views.payment_adjustment import PaymentAdjustmentViewSet
from apps.fees.views.fee_sheet_extras import (
    FeeEditRequestViewSet,
    FeeReceiptAttachmentViewSet,
)

# This is the file actually included from config/urls.py as
# apps.fees.simple_urls - a previous, near-identical copy of this file
# lived at apps/fees/views/simple_urls.py and registered "ledger"/
# "adjustments" there instead. That copy was never imported anywhere, so
# those two routes silently 404'd. Removed the duplicate; ledger and
# adjustments are registered here now, alongside simple-payments/dashboard.
router = DefaultRouter()
router.register("simple-payments", SimplePaymentViewSet, basename="simple-payments")
router.register("ledger", MonthlyFeeRecordViewSet, basename="ledger")
router.register("adjustments", PaymentAdjustmentViewSet, basename="adjustments")
router.register("receipts", FeeReceiptAttachmentViewSet, basename="fee-receipts")
router.register("edit-requests", FeeEditRequestViewSet, basename="fee-edit-requests")

urlpatterns = [
    path("dashboard/", FinancialDashboardAPIView.as_view(), name="financial-dashboard"),
]

urlpatterns += router.urls