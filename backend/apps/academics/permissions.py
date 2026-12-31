from rest_framework.permissions import BasePermission


class IsAdminOrReadOnly(BasePermission):
    """
    Allow read access to authenticated users.
    Allow write access only to ADMIN users.
    """

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False

        if request.method in ["GET", "HEAD", "OPTIONS"]:
            return True

        return request.user.role == "ADMIN"