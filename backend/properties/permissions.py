from rest_framework.permissions import BasePermission

from .mixins import resolve_request_organization
from .models import UserProfile


class IsAdmin(BasePermission):
    def has_permission(self, request, view):
        profile = getattr(request.user, "profile", None)
        return bool(
            request.user
            and request.user.is_authenticated
            and profile
            and profile.role == UserProfile.ROLE_ADMIN
        )


class IsVendor(BasePermission):
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        profile = getattr(request.user, "profile", None)
        return profile is not None and profile.role == UserProfile.ROLE_STAFF


class IsLandlord(IsAdmin):
    """Backward-compatible alias for IsAdmin."""
    pass


class IsOwner(BasePermission):
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        profile = getattr(request.user, "profile", None)
        return profile is not None and profile.role == UserProfile.ROLE_OWNER


class IsLandlordOrOwner(BasePermission):
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        profile = getattr(request.user, "profile", None)
        if profile is None:
            return False
        return profile.role in {
            UserProfile.ROLE_ADMIN,
            UserProfile.ROLE_OWNER,
            UserProfile.ROLE_LANDLORD,
            "landlord",
        }


class IsLandlordOrStaff(BasePermission):
    """Allow access to landlord or staff role users."""

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False

        profile = getattr(request.user, "profile", None)
        if profile is None:
            return False

        return profile.role in ("landlord", "staff", "admin")


class IsLandlordOrFSOrgAdmin(BasePermission):
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False

        profile = getattr(request.user, "profile", None)
        if not profile:
            return False

        if profile.role == UserProfile.ROLE_ADMIN:
            return True

        if profile.role != UserProfile.ROLE_STAFF or not profile.is_org_admin:
            return False

        organization = resolve_request_organization(request)
        return bool(
            profile.organization_id is not None
            and organization
            and profile.organization_id == organization.id
        )


class IsTenant(BasePermission):
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        profile = getattr(request.user, "profile", None)
        if not profile:
            return False
        return profile.role == "tenant"


class IsOrgAdmin(BasePermission):
    def has_permission(self, request, view):
        profile = getattr(request.user, "profile", None)
        organization = resolve_request_organization(request)
        return bool(
            request.user
            and request.user.is_authenticated
            and profile
            and organization
            and profile.is_org_admin
            and profile.organization_id == organization.id
        )

    def has_object_permission(self, request, view, obj):
        profile = getattr(request.user, "profile", None)
        if not profile:
            return False
        organization = resolve_request_organization(request)
        obj_org = getattr(obj, "organization", None)
        obj_org_id = getattr(obj_org, "id", None)
        return bool(
            profile.is_org_admin
            and organization
            and profile.organization_id == organization.id
            and (obj_org_id is None or obj_org_id == organization.id)
        )
