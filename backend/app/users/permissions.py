from rest_framework.permissions import BasePermission, SAFE_METHODS

from django.contrib.auth import get_user_model
from .models import UserProfile

User = get_user_model()

class IsSuperUser(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.is_superuser
        )

class CanViewUsers(BasePermission):
    def has_permission(self, request, view):
        return (
            request.user 
            and request.user.is_authenticated
        )

class CanChangeUsers(BasePermission):
    def has_permission(self, request, view):
        permission = (f"{User._meta.app_label}.change_{User._meta.model_name}")

        return (
            request.user.is_authenticated
            and request.user.is_staff
            and request.user.has_perm(permission)
        )

class CanManageSensors(BasePermission):
    ALLOWED_ROLES = [
        UserProfile.Role.ACADEMIC_EMPLOYEE,
        UserProfile.Role.ADMINISTRATIVE_WORKER,
    ]

    def has_permission(self, request, view):
        user = request.user

        if not user or not user.is_authenticated:
            return False

        if request.method in SAFE_METHODS:
            return True

        try:
            return user.profile.role in self.ALLOWED_ROLES
        except UserProfile.DoesNotExist:
            return False