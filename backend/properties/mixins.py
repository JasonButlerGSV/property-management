import logging
from rest_framework.exceptions import PermissionDenied

from .models import Unit, UserProfile

logger = logging.getLogger(__name__)


def resolve_request_organization(request):
    """Resolve organization from request context.

    `OrganizationMiddleware` runs before DRF authentication, so JWT-authenticated
    requests can arrive with `request.user` populated as anonymous at middleware
    time. In that case, we fall back to `request.user.profile.organization` once
    DRF has set the authenticated user.
    """

    organization = getattr(request, "organization", None)
    if organization:
        return organization

    user = getattr(request, "user", None)
    if not user or not user.is_authenticated:
        return None

    profile = getattr(user, "profile", None)
    return getattr(profile, "organization", None)


def count_staff_users_for_organization(organization):
    if not organization:
        return 0
    return (
        UserProfile.objects.filter(organization=organization)
        .exclude(role=UserProfile.ROLE_TENANT)
        .exclude(role=UserProfile.ROLE_VENDOR)
        .exclude(user__vendor_profile__isnull=False)
        .count()
    )


def check_plan_limits(
    organization,
    additional_units=0,
    additional_staff_users=0,
):
    if not organization:
        return {}

    result = {}
    try:
        additional_units = max(int(additional_units or 0), 0)
    except (TypeError, ValueError):
        additional_units = 0

    try:
        additional_staff_users = max(int(additional_staff_users or 0), 0)
    except (TypeError, ValueError):
        additional_staff_users = 0

    current_units = Unit.objects.filter(organization=organization).count()
    max_units = int(getattr(organization, "max_units", 0) or 0)
    if max_units > 0 and current_units + additional_units > max_units:
        result["unit_error"] = (
            f"Plan limit reached: up to {max_units} units are allowed on your current plan."
        )

    staff_users = count_staff_users_for_organization(organization)
    max_staff_users = int(getattr(organization, "max_staff_users", 0) or 0)
    if max_staff_users > 0 and staff_users + additional_staff_users > max_staff_users:
        result["staff_error"] = (
            f"Plan limit reached: up to {max_staff_users} staff users are allowed on your current plan."
        )

    ai_token_budget = int(getattr(organization, "ai_token_budget", 0) or 0)
    ai_tokens_used = int(getattr(organization, "ai_tokens_used", 0) or 0)
    if ai_token_budget > 0 and ai_tokens_used > ai_token_budget:
        result["ai_warning"] = (
            "AI token budget exceeded for this billing period. "
            "Usage is still allowed and overages may apply."
        )

    return result


class OrganizationQuerySetMixin:
    """Scope querysets and create mutations to the authenticated user's organization."""

    def get_queryset(self):
        queryset = super().get_queryset()
        organization = resolve_request_organization(self.request)
        if not organization:
            return queryset.none()
        return queryset.filter(organization=organization)

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            if self.request.user and self.request.user.is_authenticated:
                logger.warning(
                    "Creating %s without organization context. User=%s",
                    self.__class__.__name__,
                    getattr(self.request.user, "id", None),
                )
                serializer.save()
                return
            raise PermissionDenied("Authentication credentials were not provided.")
        serializer.save(organization=organization)
