from rest_framework.routers import DefaultRouter

from apps.books.views import BookClassViewSet, BookEditRequestViewSet, BookSetEntryViewSet

router = DefaultRouter()
router.register("classes", BookClassViewSet, basename="book-class")
router.register("entries", BookSetEntryViewSet, basename="book-entry")
router.register("edit-requests", BookEditRequestViewSet, basename="book-edit-request")

urlpatterns = router.urls
