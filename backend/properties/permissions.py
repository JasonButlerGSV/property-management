from django.core.exceptions import ObjectDoesNotExist
from rest_framework.permissions import SAFE_METHODS, BasePermission

from .mixins import resolve_request_organization
from .models import Organization, UserProfile


def _authenticated_profile(request):
    user = getattr(request, "user", None)
    if not user or not user.is_authenticated:
        return None
    return getattr(user, "profile", None)


def _profile_has_vendor_link(profile):
    user = getattr(profile, "user", None)
    if not user:
        return False
    try:
        return bool(getattr(user, "vendor_profile", None))
    except ObjectDoesNotExist:
        return False


def _normalized_role(profile):
    role = str(getattr(profile, "role", "") or "").strip().lower()
    if role == "landlord":
        return UserProfile.ROLE_ADMIN
    if role == UserProfile.ROLE_OWNER:
        return UserProfile.ROLE_MANAGER
    if role == UserProfile.ROLE_STAFF:
        return UserProfile.ROLE_VENDOR if _profile_has_vendor_link(profile) else UserProfile.ROLE_MANAGER
    return role


def _has_role(request, roles, *, allow_readonly_get=False):
    profile = _authenticated_profile(request)
    if not profile:
        return False
    normalized_role = _normalized_role(profile)
    if (
        allow_readonly_get
        and request.method in SAFE_METHODS
        and normalized_role == UserProfile.ROLE_READONLY
    ):
        return True
    return normalized_role in set(roles)


class IsAdmin(BasePermission):
    def has_permission(self, request, view):
        return _has_role(request, {UserProfile.ROLE_ADMIN})


class IsVendor(BasePermission):
    def has_permission(self, request, view):
        return _has_role(request, {UserProfile.ROLE_VENDOR})


class IsLandlord(BasePermission):
    """Backward-compatible alias for manager-or-above with readonly GET support."""

    def has_permission(self, request, view):
        return _has_role(
            request,
            {UserProfile.ROLE_ADMIN, UserProfile.ROLE_MANAGER},
            allow_readonly_get=True,
        )


class IsOwner(BasePermission):
    def has_permission(self, request, view):
        return _has_role(request, {UserProfile.ROLE_MANAGER})


class IsLandlordOrOwner(BasePermission):
    def has_permission(self, request, view):
        return _has_role(
            request,
            {UserProfile.ROLE_ADMIN, UserProfile.ROLE_MANAGER},
            allow_readonly_get=True,
        )


class IsLandlordOrStaff(BasePermission):
    """Allow access to internal staff with readonly GET support."""

    def has_permission(self, request, view):
        return _has_role(
            request,
            {
                UserProfile.ROLE_ADMIN,
                UserProfile.ROLE_MANAGER,
                UserProfile.ROLE_ACCOUNTANT,
                UserProfile.ROLE_MAINTENANCE,
            },
            allow_readonly_get=True,
        )


class IsLandlordOrFSOrgAdmin(BasePermission):
    def has_permission(self, request, view):
        profile = _authenticated_profile(request)
        if not profile:
            return False

        normalized_role = _normalized_role(profile)
        if request.method in SAFE_METHODS and normalized_role == UserProfile.ROLE_READONLY:
            return True
        if normalized_role in {UserProfile.ROLE_ADMIN, UserProfile.ROLE_MANAGER}:
            return True
        if not profile.is_org_admin:
            return False

        organization = resolve_request_organization(request)
        return bool(
            profile.organization_id is not None
            and organization
            and profile.organization_id == organization.id
        )


class IsTenant(BasePermission):
    def has_permission(self, request, view):
        return _has_role(request, {UserProfile.ROLE_TENANT})


class IsOrgAdmin(BasePermission):
    def has_permission(self, request, view):
        profile = _authenticated_profile(request)
        organization = resolve_request_organization(request)
        return bool(
            profile
            and organization
            and _normalized_role(profile) == UserProfile.ROLE_ADMIN
            and profile.is_org_admin
            and profile.organization_id == organization.id
        )

    def has_object_permission(self, request, view, obj):
        profile = _authenticated_profile(request)
        if not profile:
            return False
        organization = resolve_request_organization(request)
        obj_org = getattr(obj, "organization", None)
        obj_org_id = getattr(obj_org, "id", None)
        return bool(
            _normalized_role(profile) == UserProfile.ROLE_ADMIN
            and profile.is_org_admin
            and organization
            and profile.organization_id == organization.id
            and (obj_org_id is None or obj_org_id == organization.id)
        )


class IsManagerOrAbove(BasePermission):
    def has_permission(self, request, view):
        return _has_role(
            request,
            {UserProfile.ROLE_ADMIN, UserProfile.ROLE_MANAGER},
        )


class IsAccountantOrAbove(BasePermission):
    def has_permission(self, request, view):
        return _has_role(
            request,
            {
                UserProfile.ROLE_ADMIN,
                UserProfile.ROLE_MANAGER,
                UserProfile.ROLE_ACCOUNTANT,
            },
        )


class IsMaintenanceStaff(BasePermission):
    def has_permission(self, request, view):
        return _has_role(
            request,
            {
                UserProfile.ROLE_ADMIN,
                UserProfile.ROLE_MANAGER,
                UserProfile.ROLE_MAINTENANCE,
            },
        )


class IsNotReadOnly(BasePermission):
    def has_permission(self, request, view):
        profile = _authenticated_profile(request)
        if not profile:
            return False
        return _normalized_role(profile) != UserProfile.ROLE_READONLY


class CanAccessAccounting(BasePermission):
    def has_permission(self, request, view):
        profile = _authenticated_profile(request)
        if not profile:
            return False
        normalized_role = _normalized_role(profile)
        if normalized_role not in {UserProfile.ROLE_ADMIN, UserProfile.ROLE_ACCOUNTANT}:
            return False

        organization = resolve_request_organization(request)
        if not organization or profile.organization_id != organization.id:
            return False

        return str(getattr(organization, "plan", "") or "").strip().lower() == Organization.PLAN_ENTERPRISE
