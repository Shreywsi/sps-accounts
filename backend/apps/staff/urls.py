from rest_framework.routers import DefaultRouter

from apps.staff.views import EmployeeViewSet, StaffCategoryViewSet

router = DefaultRouter()
router.register("categories", StaffCategoryViewSet, basename="staff-category")
router.register("employees", EmployeeViewSet, basename="employee")

urlpatterns = router.urls
