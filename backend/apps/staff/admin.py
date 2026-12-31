from django.contrib import admin

from apps.staff.models import Employee, StaffCategory


@admin.register(StaffCategory)
class StaffCategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "is_active", "created_at")


@admin.register(Employee)
class EmployeeAdmin(admin.ModelAdmin):
    list_display = ("name", "designation", "category", "monthly_salary", "is_active")
    list_filter = ("category", "is_active")
    search_fields = ("name", "email", "phone", "designation")
