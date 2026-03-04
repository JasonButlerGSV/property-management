from datetime import date, datetime, timedelta
from decimal import Decimal
import hashlib
import json
import logging
import os

logger = logging.getLogger(__name__)
import random
import uuid

from django.conf import settings
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import IntegrityError, transaction as db_transaction
from django.db.models import Q, Sum, Count
from django.http import HttpResponse
from xml.sax.saxutils import escape
from django.utils.text import slugify
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt
from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import (
    OrganizationQuerySetMixin,
    check_plan_limits,
    count_staff_users_for_organization,
    resolve_request_organization,
)
from .models import (
    AccountingCategory,
    AIUsageLog,
    AgentProfile,
    AgentChannelDefinition,
    BlogPost,
    CustomSkill,
    Lease,
    Organization,
    OrganizationInvitation,
    Payment,
    Property,
    Tenant,
    Unit,
    UserProfile,
    Vendor,
    VendorInvitation,
)
from .permissions import (
    IsLandlord,
    IsManagerOrAbove,
    IsNotReadOnly,
    IsOrgAdmin,
)
from .serializers import (
    OrganizationSerializer,
    OrganizationInvitationSerializer,
    UserSummarySerializer,
    BlogPostListSerializer,
    BlogPostDetailSerializer,
    AgentProfileSerializer,
    AgentChannelDefinitionSerializer,
    CustomSkillSerializer,
)
from .utils import (
    seed_default_templates,
    seed_chart_of_accounts,
)
from .email_utils import (
    generate_verification_token,
    send_verification_email,
    send_welcome_email,
)
from .skills_catalog import get_skills_catalog
from .accounting_views import (
    ensure_default_categories,
    _ensure_chart_of_accounts,
)
from .document_views import (
    _ensure_default_document_templates,
)

SITEMAP_BASE_URL = "https://www.onyx-pm.com"


def _url_for(path):
    return f"{SITEMAP_BASE_URL}{path}"


def _sitemap_entry(path, changefreq, priority):
    return {
        "path": path,
        "changefreq": changefreq,
        "priority": priority,
    }


def sitemap_xml_view(request):
    urls = [
        _sitemap_entry("/", "weekly", "1.0"),
        _sitemap_entry("/browse-listings", "daily", "0.9"),
        _sitemap_entry("/login", "monthly", "0.3"),
        _sitemap_entry("/register", "monthly", "0.3"),
    ]

    listing_qs = (
        Unit.objects.filter(is_listed=True)
        .exclude(listing_slug__isnull=True)
        .exclude(listing_slug__exact="")
        .values_list("listing_slug", flat=True)
    )
    urls.extend(_sitemap_entry(f"/listing/{slug}", "weekly", "0.8") for slug in listing_qs)

    url_nodes = []
    for url in urls:
        url_nodes.append(
            "<url>"
            f"<loc>{escape(_url_for(url['path']))}</loc>"
            f"<changefreq>{url['changefreq']}</changefreq>"
            f"<priority>{url['priority']}</priority>"
            "</url>"
        )

    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="https://www.sitemaps.org/schemas/sitemap/0.9">'
        + "".join(url_nodes)
        + "</urlset>"
    )
    return HttpResponse(xml, content_type="application/xml")



def _normalize_plan_interval(raw_interval):
    interval = (raw_interval or "").strip().lower()
    if interval not in {Organization.INTERVAL_MONTHLY, Organization.INTERVAL_YEARLY}:
        return Organization.INTERVAL_MONTHLY
    return interval


def _resolve_plan_and_interval_from_price_id(price_id):
    normalized_price_id = (price_id or "").strip()
    if not normalized_price_id:
        return None, None

    for plan_key in (Organization.PLAN_PRO, Organization.PLAN_ENTERPRISE):
        config = PLAN_CONFIG.get(plan_key, {})
        monthly_id = (config.get("stripe_monthly_price_id") or "").strip()
        yearly_id = (config.get("stripe_yearly_price_id") or "").strip()
        if normalized_price_id and normalized_price_id == monthly_id:
            return plan_key, Organization.INTERVAL_MONTHLY
        if normalized_price_id and normalized_price_id == yearly_id:
            return plan_key, Organization.INTERVAL_YEARLY
    return None, None


def _next_ai_token_reset_date(reference_date=None):
    base_date = reference_date or timezone.localdate()
    if base_date.month == 12:
        return date(base_date.year + 1, 1, 1)
    return date(base_date.year, base_date.month + 1, 1)


def _apply_plan_details(organization, plan_key, interval=None, reset_ai_usage=False):
    normalized_plan = str(plan_key or "").strip().lower()
    if normalized_plan not in PLAN_CONFIG:
        normalized_plan = Organization.PLAN_BASIC
    config = PLAN_CONFIG[normalized_plan]

    organization.plan = normalized_plan
    organization.plan_interval = _normalize_plan_interval(interval or organization.plan_interval)
    organization.max_units = int(config.get("max_units") or 0)
    organization.max_staff_users = int(config.get("max_staff_users") or 0)
    organization.ai_token_budget = int(config.get("ai_token_budget") or 0)

    if reset_ai_usage:
        organization.ai_tokens_used = 0
        organization.ai_token_reset_date = _next_ai_token_reset_date()
    elif not organization.ai_token_reset_date:
        organization.ai_token_reset_date = _next_ai_token_reset_date()


def _resolve_organization_for_billing_event(
    subscription_id=None,
    customer_id=None,
    client_reference_id=None,
):
    if client_reference_id:
        org_id = _coerce_int(client_reference_id)
        if org_id:
            organization = Organization.objects.filter(id=org_id).first()
            if organization:
                return organization

    if subscription_id:
        organization = Organization.objects.filter(
            stripe_subscription_id=str(subscription_id).strip()
        ).first()
        if organization:
            return organization

    if customer_id:
        return Organization.objects.filter(stripe_customer_id=str(customer_id).strip()).first()

    return None



class OrganizationDetailView(APIView):
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_permissions(self):
        if self.request.method in {"GET", "HEAD", "OPTIONS"}:
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsOrgAdmin(), IsNotReadOnly()]

    def get(self, request):
        profile = getattr(request.user, "profile", None)
        organization = getattr(profile, "organization", None)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(OrganizationSerializer(organization).data)

    def patch(self, request):
        profile = getattr(request.user, "profile", None)
        organization = getattr(profile, "organization", None)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_404_NOT_FOUND,
            )
        serializer = OrganizationSerializer(
            organization,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class OrganizationInviteView(APIView):
    permission_classes = [IsAuthenticated, IsOrgAdmin]

    def post(self, request):
        profile = getattr(request.user, "profile", None)
        organization = getattr(profile, "organization", None)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        email = (request.data.get("email") or "").strip().lower()
        requested_role = (request.data.get("role") or UserProfile.ROLE_TENANT).strip().lower()
        role_aliases = {
            "landlord": UserProfile.ROLE_ADMIN,
            UserProfile.ROLE_OWNER: UserProfile.ROLE_MANAGER,
            UserProfile.ROLE_STAFF: UserProfile.ROLE_VENDOR,
        }
        role = role_aliases.get(requested_role, requested_role)
        tenant_id = request.data.get("tenant_id")
        allowed_roles = {choice for choice, _label in UserProfile.ROLE_CHOICES}

        errors = {}
        if not email:
            errors["email"] = "Email is required."
        if role not in allowed_roles:
            errors["role"] = (
                "Role must be admin, manager, accountant, maintenance, readonly, tenant, or vendor."
            )
        if errors:
            return Response(errors, status=status.HTTP_400_BAD_REQUEST)

        if role not in {UserProfile.ROLE_TENANT, UserProfile.ROLE_VENDOR}:
            limits = check_plan_limits(organization, additional_staff_users=1)
            if limits.get("staff_error"):
                return Response(
                    {
                        "error": limits["staff_error"],
                        "upgrade_required": True,
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

        tenant = None
        if tenant_id:
            try:
                tenant = Tenant.objects.get(id=tenant_id, organization=organization)
            except Tenant.DoesNotExist:
                return Response(
                    {"tenant_id": "Tenant not found in your organization."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        if OrganizationInvitation.objects.filter(
            organization=organization,
            email=email,
            status=OrganizationInvitation.STATUS_PENDING,
        ).exists():
            return Response(
                {"email": "An invitation is already pending for this email."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        invitation = OrganizationInvitation.objects.create(
            organization=organization,
            email=email,
            role=role,
            invited_by=request.user,
            tenant=tenant,
        )
        return Response(
            OrganizationInvitationSerializer(invitation).data,
            status=status.HTTP_201_CREATED,
        )


class OrganizationMembersView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile = getattr(request.user, "profile", None)
        organization = getattr(profile, "organization", None)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_404_NOT_FOUND,
            )

        members = UserProfile.objects.filter(organization=organization).select_related(
            "user", "tenant"
        )
        payload = [
            {
                "id": member.user.id,
                "username": member.user.username,
                "first_name": member.user.first_name,
                "last_name": member.user.last_name,
                "email": member.user.email,
                "role": member.role,
                "tenant_id": member.tenant_id,
                "is_org_admin": member.is_org_admin,
            }
            for member in members
        ]
        return Response(payload)



class OrganizationUsersView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile = getattr(request.user, "profile", None)
        organization = getattr(profile, "organization", None)
        if not organization:
            return Response(
                {"users": [], "tenants": []},
                status=status.HTTP_200_OK,
            )
        users = (
            User.objects.filter(profile__organization=organization)
            .select_related("profile")
            .order_by("first_name", "last_name", "username")
        )
        user_payload = [
            {
                "id": user.id,
                "name": (f"{user.first_name} {user.last_name}".strip() or user.username),
                "email": user.email,
                "type": "user",
            }
            for user in users
        ]
        tenants = Tenant.objects.filter(organization=organization).order_by(
            "first_name", "last_name"
        )
        tenant_payload = [
            {
                "id": tenant.id,
                "name": f"{tenant.first_name} {tenant.last_name}".strip(),
                "email": tenant.email,
                "type": "tenant",
            }
            for tenant in tenants
        ]
        return Response({"users": user_payload, "tenants": tenant_payload})


class OrganizationInvitationsView(APIView):
    permission_classes = [IsAuthenticated, IsOrgAdmin]

    def get(self, request):
        profile = getattr(request.user, "profile", None)
        organization = getattr(profile, "organization", None)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_404_NOT_FOUND,
            )
        queryset = OrganizationInvitation.objects.filter(organization=organization).order_by(
            "-created_at"
        )
        return Response(OrganizationInvitationSerializer(queryset, many=True).data)


class PlansView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response(PLAN_CONFIG, status=status.HTTP_200_OK)


class CreateCheckoutSessionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_404_NOT_FOUND,
            )

        plan = str((request.data or {}).get("plan") or "").strip().lower()
        raw_interval = str((request.data or {}).get("interval") or "").strip().lower()
        interval = raw_interval or Organization.INTERVAL_MONTHLY
        if plan not in {Organization.PLAN_PRO, Organization.PLAN_ENTERPRISE}:
            return Response(
                {"plan": "plan must be either 'pro' or 'enterprise'."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if interval not in {Organization.INTERVAL_MONTHLY, Organization.INTERVAL_YEARLY}:
            return Response(
                {"interval": "interval must be either 'monthly' or 'yearly'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        plan_cfg = PLAN_CONFIG.get(plan, {})
        price_key = "stripe_monthly_price_id" if interval == Organization.INTERVAL_MONTHLY else "stripe_yearly_price_id"
        price_id = str(plan_cfg.get(price_key) or "").strip()
        if not price_id:
            return Response(
                {"detail": f"Stripe price is not configured for {plan} ({interval})."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            import stripe
        except ImportError:
            return Response(
                {"detail": "Stripe dependency is not installed."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        stripe.api_key = settings.STRIPE_SECRET_KEY
        staff_count = count_staff_users_for_organization(organization)
        quantity = max(staff_count, 1)
        frontend_base = (settings.FRONTEND_URL or "http://localhost:3000").rstrip("/")
        success_url = f"{frontend_base}/settings?billing=success"
        cancel_url = f"{frontend_base}/settings?billing=cancelled"

        metadata = {
            "organization_id": str(organization.id),
            "plan": plan,
            "interval": interval,
        }
        checkout_kwargs = {
            "mode": "subscription",
            "line_items": [{"price": price_id, "quantity": quantity}],
            "success_url": success_url,
            "cancel_url": cancel_url,
            "client_reference_id": str(organization.id),
            "metadata": metadata,
            "subscription_data": {"metadata": metadata},
        }
        if organization.stripe_customer_id:
            checkout_kwargs["customer"] = organization.stripe_customer_id
        elif request.user.email:
            checkout_kwargs["customer_email"] = request.user.email

        try:
            session = stripe.checkout.Session.create(**checkout_kwargs)
        except stripe.error.StripeError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response({"checkout_url": session.url}, status=status.HTTP_200_OK)


class CreateCustomerPortalView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_404_NOT_FOUND,
            )
        if not organization.stripe_customer_id:
            return Response(
                {"detail": "No Stripe customer is configured for this organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            import stripe
        except ImportError:
            return Response(
                {"detail": "Stripe dependency is not installed."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        stripe.api_key = settings.STRIPE_SECRET_KEY
        return_url = (
            f"{(settings.FRONTEND_URL or 'http://localhost:3000').rstrip('/')}"
            "/settings?tab=billing"
        )
        try:
            session = stripe.billing_portal.Session.create(
                customer=organization.stripe_customer_id,
                return_url=return_url,
            )
        except stripe.error.StripeError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response({"portal_url": session.url}, status=status.HTTP_200_OK)


@method_decorator(csrf_exempt, name="dispatch")
class StripeWebhookView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        try:
            import stripe
        except ImportError:
            return Response({"received": True}, status=status.HTTP_200_OK)

        stripe.api_key = settings.STRIPE_SECRET_KEY
        webhook_secret = (os.environ.get("STRIPE_WEBHOOK_SECRET") or "").strip()
        payload = request.body
        signature = request.META.get("HTTP_STRIPE_SIGNATURE", "")

        if not webhook_secret:
            logger.warning("Stripe webhook secret is not configured.")
            return Response({"received": True}, status=status.HTTP_200_OK)

        try:
            event = stripe.Webhook.construct_event(payload, signature, webhook_secret)
        except (ValueError, stripe.error.SignatureVerificationError):
            logger.warning("Invalid Stripe webhook payload/signature.")
            return Response({"received": True}, status=status.HTTP_200_OK)

        event_id = str(event.get("id") or "").strip()
        event_type = str(event.get("type") or "").strip()
        data_object = event.get("data", {}).get("object", {}) or {}

        def _first_price_id(subscription_obj):
            items = subscription_obj.get("items", {}) if hasattr(subscription_obj, "get") else {}
            data = items.get("data", []) if isinstance(items, dict) else []
            if not data:
                return ""
            first_item = data[0] if isinstance(data[0], dict) else {}
            price = first_item.get("price", {}) if isinstance(first_item, dict) else {}
            if isinstance(price, dict):
                return str(price.get("id") or "").strip()
            return ""

        try:
            if event_type == "checkout.session.completed":
                subscription_id = str(data_object.get("subscription") or "").strip()
                customer_id = str(data_object.get("customer") or "").strip()
                client_reference_id = data_object.get("client_reference_id")
                metadata = data_object.get("metadata", {}) if isinstance(data_object, dict) else {}
                plan = str((metadata or {}).get("plan") or "").strip().lower()
                raw_interval = str((metadata or {}).get("interval") or "").strip().lower()
                interval = (
                    raw_interval
                    if raw_interval in {Organization.INTERVAL_MONTHLY, Organization.INTERVAL_YEARLY}
                    else ""
                )
                subscription_status = ""

                if subscription_id:
                    try:
                        subscription_obj = stripe.Subscription.retrieve(subscription_id)
                        subscription_status = str(subscription_obj.get("status") or "").strip()
                        subscription_metadata = subscription_obj.get("metadata", {})
                        if not plan:
                            plan = str((subscription_metadata or {}).get("plan") or "").strip().lower()
                        if not interval:
                            metadata_interval = str((subscription_metadata or {}).get("interval") or "").strip().lower()
                            if metadata_interval in {
                                Organization.INTERVAL_MONTHLY,
                                Organization.INTERVAL_YEARLY,
                            }:
                                interval = metadata_interval
                        if not plan or not interval:
                            resolved_plan, resolved_interval = _resolve_plan_and_interval_from_price_id(
                                _first_price_id(subscription_obj)
                            )
                            if resolved_plan:
                                plan = resolved_plan
                            if resolved_interval:
                                interval = resolved_interval
                    except stripe.error.StripeError:
                        logger.exception(
                            "Failed to retrieve subscription during checkout completion. subscription=%s",
                            subscription_id,
                        )

                organization = _resolve_organization_for_billing_event(
                    subscription_id=subscription_id,
                    customer_id=customer_id,
                    client_reference_id=client_reference_id,
                )
                if organization:
                    if plan in {Organization.PLAN_PRO, Organization.PLAN_ENTERPRISE}:
                        _apply_plan_details(
                            organization,
                            plan_key=plan,
                            interval=interval or Organization.INTERVAL_MONTHLY,
                            reset_ai_usage=True,
                        )
                    if subscription_id:
                        organization.stripe_subscription_id = subscription_id
                    if customer_id:
                        organization.stripe_customer_id = customer_id
                    organization.stripe_subscription_status = (
                        subscription_status
                        or str(data_object.get("payment_status") or "").strip()
                        or "active"
                    )
                    organization.save(
                        update_fields=[
                            "plan",
                            "plan_interval",
                            "max_units",
                            "max_staff_users",
                            "stripe_subscription_id",
                            "stripe_customer_id",
                            "stripe_subscription_status",
                            "ai_token_budget",
                            "ai_tokens_used",
                            "ai_token_reset_date",
                            "updated_at",
                        ]
                    )

            elif event_type == "customer.subscription.updated":
                subscription_id = str(data_object.get("id") or "").strip()
                customer_id = str(data_object.get("customer") or "").strip()
                status_value = str(data_object.get("status") or "").strip()
                metadata = data_object.get("metadata", {}) if isinstance(data_object, dict) else {}
                plan = str((metadata or {}).get("plan") or "").strip().lower()
                interval = str((metadata or {}).get("interval") or "").strip().lower()

                resolved_plan, resolved_interval = _resolve_plan_and_interval_from_price_id(
                    _first_price_id(data_object)
                )
                if not plan and resolved_plan:
                    plan = resolved_plan
                if not interval and resolved_interval:
                    interval = resolved_interval

                organization = _resolve_organization_for_billing_event(
                    subscription_id=subscription_id,
                    customer_id=customer_id,
                )
                if organization:
                    if plan in PLAN_CONFIG:
                        _apply_plan_details(
                            organization,
                            plan_key=plan,
                            interval=interval or organization.plan_interval,
                            reset_ai_usage=False,
                        )
                    if subscription_id:
                        organization.stripe_subscription_id = subscription_id
                    if customer_id:
                        organization.stripe_customer_id = customer_id
                    if status_value:
                        organization.stripe_subscription_status = status_value
                    organization.save(
                        update_fields=[
                            "plan",
                            "plan_interval",
                            "max_units",
                            "max_staff_users",
                            "stripe_subscription_id",
                            "stripe_customer_id",
                            "stripe_subscription_status",
                            "ai_token_budget",
                            "ai_token_reset_date",
                            "updated_at",
                        ]
                    )

            elif event_type == "customer.subscription.deleted":
                subscription_id = str(data_object.get("id") or "").strip()
                customer_id = str(data_object.get("customer") or "").strip()
                status_value = str(data_object.get("status") or "").strip() or "canceled"
                organization = _resolve_organization_for_billing_event(
                    subscription_id=subscription_id,
                    customer_id=customer_id,
                )
                if organization:
                    _apply_plan_details(
                        organization,
                        plan_key=Organization.PLAN_BASIC,
                        interval=Organization.INTERVAL_MONTHLY,
                        reset_ai_usage=True,
                    )
                    organization.stripe_subscription_id = ""
                    if customer_id:
                        organization.stripe_customer_id = customer_id
                    organization.stripe_subscription_status = status_value
                    organization.save(
                        update_fields=[
                            "plan",
                            "plan_interval",
                            "max_units",
                            "max_staff_users",
                            "stripe_subscription_id",
                            "stripe_customer_id",
                            "stripe_subscription_status",
                            "ai_token_budget",
                            "ai_tokens_used",
                            "ai_token_reset_date",
                            "updated_at",
                        ]
                    )

            elif event_type == "invoice.payment_failed":
                subscription_id = str(data_object.get("subscription") or "").strip()
                customer_id = str(data_object.get("customer") or "").strip()
                organization = _resolve_organization_for_billing_event(
                    subscription_id=subscription_id,
                    customer_id=customer_id,
                )
                if organization:
                    if subscription_id:
                        organization.stripe_subscription_id = subscription_id
                    if customer_id:
                        organization.stripe_customer_id = customer_id
                    organization.stripe_subscription_status = "past_due"
                    organization.save(
                        update_fields=[
                            "stripe_subscription_id",
                            "stripe_customer_id",
                            "stripe_subscription_status",
                            "updated_at",
                        ]
                    )
            elif event_type == "payment_intent.succeeded":
                payment_intent_id = str(data_object.get("id") or "").strip()
                if not payment_intent_id:
                    logger.warning(
                        "payment_intent.succeeded missing payment_intent_id for event_id=%s.",
                        event_id,
                    )
                else:
                    payment = Payment.objects.filter(
                        stripe_payment_intent_id=payment_intent_id
                    ).first()
                    if not payment:
                        metadata = data_object.get("metadata", {}) if isinstance(data_object, dict) else {}
                        metadata_payment_intent_id = str(
                            (metadata or {}).get("payment_intent_id")
                            or (metadata or {}).get("stripe_payment_intent_id")
                            or (metadata or {}).get("payment_intent")
                            or ""
                        ).strip()
                        if metadata_payment_intent_id:
                            payment = Payment.objects.filter(
                                stripe_payment_intent_id=metadata_payment_intent_id
                            ).first()
                    if not payment:
                        logger.warning(
                            "No payment found for payment_intent.succeeded event_id=%s payment_intent_id=%s",
                            event_id,
                            payment_intent_id,
                        )
                    elif payment.status != Payment.STATUS_COMPLETED:
                        payment.status = Payment.STATUS_COMPLETED
                        payment.save(update_fields=["status"])
                        post_payment(payment, skip_if_posted=True)
            elif event_type == "payment_intent.payment_failed":
                payment_intent_id = str(data_object.get("id") or "").strip()
                if not payment_intent_id:
                    logger.warning(
                        "payment_intent.payment_failed missing payment_intent_id for event_id=%s.",
                        event_id,
                    )
                else:
                    payment = Payment.objects.filter(
                        stripe_payment_intent_id=payment_intent_id
                    ).first()
                    if not payment:
                        metadata = data_object.get("metadata", {}) if isinstance(data_object, dict) else {}
                        metadata_payment_intent_id = str(
                            (metadata or {}).get("payment_intent_id")
                            or (metadata or {}).get("stripe_payment_intent_id")
                            or (metadata or {}).get("payment_intent")
                            or ""
                        ).strip()
                        if metadata_payment_intent_id:
                            payment = Payment.objects.filter(
                                stripe_payment_intent_id=metadata_payment_intent_id
                            ).first()
                    if not payment:
                        logger.warning(
                            "No payment found for payment_intent.payment_failed event_id=%s payment_intent_id=%s",
                            event_id,
                            payment_intent_id,
                        )
                    else:
                        payment.status = Payment.STATUS_FAILED
                        payment.save(update_fields=["status"])
        except Exception:
            logger.exception("Stripe webhook processing failed for event=%s", event_type)

        return Response({"received": True}, status=status.HTTP_200_OK)



class BlogPostListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        queryset = BlogPost.objects.filter(is_published=True).order_by("-published_at")

        category = request.query_params.get("category")
        search = request.query_params.get("search")

        if category:
            queryset = queryset.filter(category=category)
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search) | Q(content__icontains=search)
            )

        serializer = BlogPostListSerializer(queryset, many=True)
        return Response(serializer.data)


class BlogPostDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        post = BlogPost.objects.filter(is_published=True, slug=slug).first()
        if not post:
            return Response(
                {"detail": "Blog post not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(BlogPostDetailSerializer(post).data)



class MeView(APIView):
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get(self, request):
        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        organization = profile.organization
        organization_payload = None
        vendor_payload = None
        resolved_role = str(profile.role or "").strip().lower() or UserProfile.ROLE_ADMIN

        if resolved_role == "landlord":
            resolved_role = UserProfile.ROLE_ADMIN
        elif resolved_role == UserProfile.ROLE_OWNER:
            resolved_role = UserProfile.ROLE_MANAGER

        vendor_record = None
        try:
            vendor_record = request.user.vendor_profile
        except Vendor.DoesNotExist:
            vendor_record = None

        if resolved_role in {UserProfile.ROLE_VENDOR, UserProfile.ROLE_STAFF}:
            if vendor_record:
                resolved_role = UserProfile.ROLE_VENDOR
                vendor_payload = {
                    "id": vendor_record.id,
                    "name": vendor_record.name,
                    "contact_name": vendor_record.contact_name,
                    "email": vendor_record.email,
                    "phone": vendor_record.phone,
                    "address": vendor_record.address,
                    "category": vendor_record.category,
                    "vendor_name": vendor_record.name,
                }
            else:
                resolved_role = UserProfile.ROLE_MANAGER

        has_completed_onboarding = bool(organization and organization.onboarding_completed)

        if organization:
            organization_payload = {
                "id": organization.id,
                "name": organization.name,
                "slug": organization.slug,
                "plan": organization.plan,
                "plan_interval": organization.plan_interval,
                "max_units": organization.max_units,
                "max_staff_users": organization.max_staff_users,
                "ai_token_budget": organization.ai_token_budget,
                "ai_tokens_used": organization.ai_tokens_used,
                "ai_token_reset_date": organization.ai_token_reset_date,
                "vertical": organization.vertical,
                "stripe_connect_account_id": organization.stripe_connect_account_id,
                "stripe_connect_onboarding_complete": organization.stripe_connect_onboarding_complete,
                "stripe_customer_id": organization.stripe_customer_id,
                "stripe_subscription_id": organization.stripe_subscription_id,
                "stripe_subscription_status": organization.stripe_subscription_status,
                "stripe_payment_method_id": organization.stripe_payment_method_id,
                "stripe_payment_method_last4": organization.stripe_payment_method_last4,
                "stripe_payment_method_brand": organization.stripe_payment_method_brand,
                "absorb_payment_fees": organization.absorb_payment_fees,
                "convenience_fee_percentage": str(organization.convenience_fee_percentage),
                "convenience_fee_flat": str(organization.convenience_fee_flat),
                "screening_fee_amount": str(organization.screening_fee_amount),
                "onboarding_completed": organization.onboarding_completed,
                "default_from_name": organization.default_from_name,
                "default_from_email": organization.default_from_email,
                "default_reply_to_email": organization.default_reply_to_email,
            }

        return Response(
            {
                "id": request.user.id,
                "username": request.user.username,
                "email": request.user.email,
                "first_name": request.user.first_name,
                "last_name": request.user.last_name,
                "role": resolved_role,
                "email_verified": profile.email_verified,
                "tenant_id": profile.tenant_id,
                "is_org_admin": profile.is_org_admin,
                "has_completed_onboarding": bool(has_completed_onboarding),
                "organization": organization_payload,
                "vendor_profile": vendor_payload,
            }
        )


class CustomTokenObtainPairView(TokenObtainPairView):
    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        try:
            serializer.is_valid(raise_exception=True)
        except Exception:
            raise

        user = serializer.user
        profile = getattr(user, "profile", None)
        if profile and not profile.email_verified:
            return Response(
                {
                    "detail": "Please verify your email before logging in.",
                    "code": "email_not_verified",
                    "email": user.email,
                    "needs_verification": True,
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        return super().post(request, *args, **kwargs)




def _normalize_vendor_category(raw_category):
    choices = {code: label for code, label in Vendor.VENDOR_CATEGORY_CHOICES}
    if isinstance(raw_category, (list, tuple, set)):
        raw_category = next((item for item in raw_category if item), "")

    category_value = (str(raw_category or "").strip() if raw_category is not None else "")
    if not category_value:
        return Vendor.VENDOR_CATEGORY_CHOICES[0][0] if getattr(Vendor, "VENDOR_CATEGORY_CHOICES", None) else "other"

    if category_value in choices:
        return category_value

    normalized = category_value.lower().strip().replace(" ", "_").replace("-", "_")
    if normalized in choices:
        return normalized

    for code, label in Vendor.VENDOR_CATEGORY_CHOICES:
        if normalized == str(label).lower().replace(" ", "_").replace("-", "_"):
            return code

    return Vendor.VENDOR_CATEGORY_CHOICES[-1][0]


def _coerce_bool(value):
    if value is None:
        return False
    if isinstance(value, bool):
        return value
    if isinstance(value, int):
        return bool(value)
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "t", "yes", "on"}
    return bool(value)


def _normalize_property_types(raw_property_types):
    values = []
    if isinstance(raw_property_types, (list, tuple, set)):
        values = list(raw_property_types)
    elif isinstance(raw_property_types, str):
        text = raw_property_types.strip()
        if not text:
            return []
        if text.startswith("["):
            try:
                parsed = json.loads(text)
                if isinstance(parsed, list):
                    values = parsed
                else:
                    values = [segment.strip() for segment in text.split(",")]
            except (TypeError, ValueError, json.JSONDecodeError):
                values = [segment.strip() for segment in text.split(",")]
        else:
            values = [segment.strip() for segment in text.split(",")]

    normalized = []
    seen = set()
    for value in values:
        item = str(value or "").strip()
        if not item or item in seen:
            continue
        normalized.append(item)
        seen.add(item)
    return normalized


class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        username = (request.data.get("username") or "").strip()
        email = (request.data.get("email") or "").strip()
        password = request.data.get("password") or ""
        first_name = (request.data.get("first_name") or "").strip()
        last_name = (request.data.get("last_name") or "").strip()
        raw_role = (request.data.get("role") or UserProfile.ROLE_ADMIN).strip().lower()
        role_aliases = {
            "landlord": UserProfile.ROLE_ADMIN,
            UserProfile.ROLE_OWNER: UserProfile.ROLE_MANAGER,
            UserProfile.ROLE_STAFF: UserProfile.ROLE_VENDOR,
        }
        role = role_aliases.get(raw_role, raw_role)
        company_name = (request.data.get("company_name") or "").strip()
        phone = (request.data.get("phone") or "").strip()
        property_count_range = (request.data.get("property_count_range") or "").strip()
        property_types = _normalize_property_types(request.data.get("property_types"))
        referral_source = (request.data.get("referral_source") or "").strip()
        tenant_id = request.data.get("tenant_id")
        vendor_invite = (request.data.get("vendor_invite") or request.data.get("invite") or request.data.get("invite_token") or "").strip()

        errors = {}
        if not username:
            errors["username"] = "Username is required."
        if not email:
            errors["email"] = "Email is required."
        if not password:
            errors["password"] = "Password is required."
        if role not in {
            UserProfile.ROLE_ADMIN,
            UserProfile.ROLE_TENANT,
            UserProfile.ROLE_VENDOR,
        }:
            errors["role"] = "Role must be admin, tenant, or vendor."
        if errors:
            return Response(errors, status=status.HTTP_400_BAD_REQUEST)

        logger.info("Register request received for username=%s role=%s", username, role)

        invitation = None
        vendor_organization = None

        if role == UserProfile.ROLE_VENDOR:
            if vendor_invite:
                invitation = VendorInvitation.objects.filter(token=vendor_invite).first()
                if not invitation:
                    errors["vendor_invite"] = "Invalid vendor invite token."
                elif invitation.expires_at and invitation.expires_at < timezone.now():
                    invitation = None
                    errors["vendor_invite"] = "Vendor invite token has expired."
                elif invitation.status == VendorInvitation.STATUS_ACCEPTED:
                    errors["vendor_invite"] = "Vendor invite token has already been used."
                else:
                    vendor_organization = invitation.organization

        if errors:
            return Response(errors, status=status.HTTP_400_BAD_REQUEST)

        logger.info("Register request received for username=%s role=%s", username, role)

        tenant = None
        if role == UserProfile.ROLE_TENANT and tenant_id:
            try:
                tenant = Tenant.objects.get(id=tenant_id)
            except Tenant.DoesNotExist:
                return Response(
                    {"tenant_id": "Tenant not found."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        if User.objects.filter(username=username).exists():
            return Response(
                {"username": "Username already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if User.objects.filter(email=email).exists():
            return Response(
                {"email": "Email already exists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        owner_label = first_name.strip() or last_name.strip() or username
        business_name = request.data.get("name") or request.data.get("business_name") or ""
        vendor_category = _normalize_vendor_category(
            request.data.get("category") or request.data.get("service_categories")
        )
        vendor_phone = phone
        org_name = company_name or f"{owner_label}'s Properties"

        try:
            with db_transaction.atomic():
                user = User.objects.create_user(
                    username=username,
                    email=email,
                    password=password,
                    first_name=first_name,
                    last_name=last_name,
                )
                profile, _ = UserProfile.objects.get_or_create(user=user)
                profile.role = role
                profile.tenant = tenant
                profile.is_org_admin = role == UserProfile.ROLE_ADMIN
                profile.email_verified = False
                profile.email_verification_token = generate_verification_token()
                profile.email_verification_sent_at = timezone.now()
                profile.phone = phone
                profile.referral_source = referral_source

                if role == UserProfile.ROLE_ADMIN:
                    organization = Organization.objects.filter(owner=user).first()
                    if not organization:
                        organization = Organization.objects.create(
                            name=org_name,
                            owner=user,
                            property_count_range=property_count_range,
                            property_types=property_types,
                        )
                        logger.info(
                            "Created organization '%s' for new landlord user id=%s",
                            organization.name,
                            user.id,
                        )
                    else:
                        organization_update_fields = []
                        if organization.owner_id != user.id:
                            organization.owner = user
                            organization_update_fields.append("owner")
                        if company_name and organization.name != company_name:
                            organization.name = company_name
                            organization_update_fields.append("name")
                        if (
                            property_count_range
                            and organization.property_count_range != property_count_range
                        ):
                            organization.property_count_range = property_count_range
                            organization_update_fields.append("property_count_range")
                        if property_types and organization.property_types != property_types:
                            organization.property_types = property_types
                            organization_update_fields.append("property_types")
                        if organization_update_fields:
                            organization.save(
                                update_fields=[*organization_update_fields, "updated_at"]
                            )
                    profile.organization = organization
                else:
                    profile.organization = None

                profile.save(
                    update_fields=[
                        "role",
                        "tenant",
                        "is_org_admin",
                        "organization",
                        "phone",
                        "referral_source",
                        "email_verified",
                        "email_verification_token",
                        "email_verification_sent_at",
                        "updated_at",
                    ]
                )

                if role == UserProfile.ROLE_VENDOR:
                    vendor_name = (
                        (request.data.get("name") or request.data.get("business_name") or "").strip()
                        or f"{user.first_name} {user.last_name}".strip()
                        or user.username
                    )
                    is_1099_eligible = _coerce_bool(request.data.get("is_1099_eligible"))
                    vendor_payload = {
                        "user": user,
                        "name": vendor_name,
                        "contact_name": (request.data.get("contact_name") or "").strip(),
                        "email": (request.data.get("vendor_email") or user.email).strip(),
                        "phone": vendor_phone,
                        "address": (request.data.get("address") or "").strip(),
                        "category": vendor_category,
                        "tax_id": (request.data.get("tax_id") or request.data.get("taxId") or "").strip(),
                        "is_1099_eligible": is_1099_eligible,
                        "notes": (request.data.get("notes") or "").strip(),
                    }
                    if vendor_organization:
                        vendor_payload["organization"] = vendor_organization
                    vendor = Vendor.objects.create(
                        **vendor_payload,
                    )
                    if invitation:
                        invitation.vendor = vendor
                        invitation.status = VendorInvitation.STATUS_ACCEPTED
                        invitation.save(update_fields=["vendor", "status"])

                logger.info(
                    "Attempting to send verification email for user=%s",
                    user.id,
                )
                sent = send_verification_email(
                    user=user,
                    token=profile.email_verification_token,
                )
                logger.info(
                    "Verification email send result for user=%s: %s",
                    user.id,
                    sent,
                )
                if not sent:
                    raise RuntimeError("verification_email_send_failed")
            logger.info(
                "Registered user id=%s role=%s org=%s",
                user.id,
                profile.role,
                profile.organization_id,
            )
        except RuntimeError:
            logger.exception("Failed to send verification email for user=%s", username)
            return Response(
                {
                    "detail": "Unable to send verification email. Please try again.",
                    "code": "verification_email_send_failed",
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        except IntegrityError:
            logger.exception("Failed to register user=%s", username)
            return Response(
                {"detail": "Unable to create user with provided details."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        organization_payload = None
        if profile.organization_id:
            organization_payload = {
                "id": profile.organization.id,
                "name": profile.organization.name,
                "slug": profile.organization.slug,
                "plan": profile.organization.plan,
                "plan_interval": profile.organization.plan_interval,
                "max_units": profile.organization.max_units,
                "max_staff_users": profile.organization.max_staff_users,
                "ai_token_budget": profile.organization.ai_token_budget,
                "ai_tokens_used": profile.organization.ai_tokens_used,
                "ai_token_reset_date": profile.organization.ai_token_reset_date,
                "default_from_name": profile.organization.default_from_name,
                "default_from_email": profile.organization.default_from_email,
                "default_reply_to_email": profile.organization.default_reply_to_email,
            }

        return Response(
            {
                "message": "Account created. Please check your email to verify your account.",
                "needs_verification": True,
                "email": user.email,
                "organization": organization_payload,
            },
            status=status.HTTP_201_CREATED,
        )


class VerifyEmailView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request, token):
        profile = UserProfile.objects.filter(email_verification_token=token).first()
        if not profile:
            return Response(
                {"message": "Invalid verification link."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not profile.email_verification_sent_at:
            return Response(
                {"message": "Invalid or expired verification link."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        token_expiration = profile.email_verification_sent_at + timedelta(hours=24)
        if timezone.now() > token_expiration:
            return Response(
                {"message": "Verification link has expired. Please request a new one."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        profile.email_verified = True
        profile.email_verification_token = ""
        profile.email_verification_sent_at = None
        profile.save(update_fields=["email_verified", "email_verification_token", "email_verification_sent_at"])
        try:
            send_welcome_email(profile.user)
        except Exception:
            logger.exception("Failed to send welcome email after verification for user=%s", profile.user_id)

        return Response(
            {"message": "Email verified successfully. You can now log in.", "verified": True}
        )


class ResendVerificationView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        email = (request.data.get("email") or "").strip().lower()
        if not email:
            return Response(
                {"email": "Email is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = User.objects.filter(email__iexact=email).first()
        if not user:
            return Response(
                {"message": "If that email exists, we sent a verification email."},
                status=status.HTTP_200_OK,
            )

        profile, _ = UserProfile.objects.get_or_create(user=user)
        if profile.email_verified:
            return Response({"message": "Email already verified"})

        if profile.email_verification_sent_at and (
            timezone.now() - profile.email_verification_sent_at
        ) < timedelta(minutes=2):
            return Response(
                {"message": "Please wait before requesting another verification email."},
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        profile.email_verification_token = generate_verification_token()
        profile.email_verification_sent_at = timezone.now()
        profile.save(update_fields=["email_verification_token", "email_verification_sent_at"])
        logger.info("Attempting to resend verification email for user=%s", user.id)
        sent = send_verification_email(user=user, token=profile.email_verification_token)
        logger.info("Resend verification email result for user=%s: %s", user.id, sent)
        if not sent:
            logger.warning("Failed to resend verification email for user=%s", user.id)
            return Response(
                {
                    "message": "Unable to send verification email. Please try again.",
                    "code": "verification_email_send_failed",
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response({"message": "Verification email sent"})


class AgentProfileViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = AgentProfile.objects.all()
    serializer_class = AgentProfileSerializer
    permission_classes = [IsManagerOrAbove]

    def perform_create(self, serializer):
        organization = getattr(self.request, "organization", None) or resolve_request_organization(
            self.request
        )
        if not organization:
            raise PermissionDenied("Organization context is required.")
        created_by = self.request.user if self.request.user.is_authenticated else None
        serializer.save(organization=organization, created_by=created_by)

    def destroy(self, request, *args, **kwargs):
        return super().destroy(request, *args, **kwargs)


class CustomSkillViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = CustomSkill.objects.all()
    serializer_class = CustomSkillSerializer
    permission_classes = [IsLandlord]

    def perform_create(self, serializer):
        organization = getattr(self.request, "organization", None) or resolve_request_organization(
            self.request
        )
        if not organization:
            raise PermissionDenied("Organization context is required.")
        created_by = self.request.user if self.request.user.is_authenticated else None
        name = serializer.validated_data.get("name", "")
        key = slugify(name) or "custom-skill"
        serializer.save(organization=organization, created_by=created_by, key=key)




class SkillsLibraryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        payload = get_skills_catalog()
        organization = resolve_request_organization(request)
        if organization:
            definitions = AgentChannelDefinition.objects.filter(
                organization=organization
            ).order_by("sort_order", "label", "id")
            payload["channel_definitions"] = AgentChannelDefinitionSerializer(definitions, many=True).data
        else:
            payload["channel_definitions"] = []
        return Response(payload)


class AIUsageSummaryView(APIView):
    permission_classes = [IsLandlord]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        today = timezone.localdate()
        month_start = today.replace(day=1)
        if month_start.month == 12:
            next_month_start = date(month_start.year + 1, 1, 1)
        else:
            next_month_start = date(month_start.year, month_start.month + 1, 1)
        month_start_dt = datetime.combine(month_start, datetime.min.time())
        next_month_start_dt = datetime.combine(next_month_start, datetime.min.time())
        if timezone.is_naive(month_start_dt):
            month_start_dt = timezone.make_aware(month_start_dt)
            next_month_start_dt = timezone.make_aware(next_month_start_dt)

        base_qs = AIUsageLog.objects.filter(
            organization=organization,
            created_at__gte=month_start_dt,
            created_at__lt=next_month_start_dt,
        )

        month_totals = base_qs.aggregate(
            total_tokens=Sum("total_tokens"),
            estimated_cost_usd=Sum("estimated_cost_usd"),
            chat_count=Count("id", filter=Q(feature=AIUsageLog.FEATURE_CHAT)),
            scan_enhance_count=Count(
                "id", filter=Q(feature=AIUsageLog.FEATURE_SCAN_ENHANCE)
            ),
        )
        total_tokens = int(month_totals.get("total_tokens") or 0)
        estimated_cost = month_totals.get("estimated_cost_usd") or Decimal("0")

        daily_rows = (
            base_qs.annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(tokens=Sum("total_tokens"), cost=Sum("estimated_cost_usd"))
            .order_by("day")
        )
        daily_breakdown = [
            {
                "date": row["day"].isoformat(),
                "tokens": int(row.get("tokens") or 0),
                "cost": float(round((row.get("cost") or Decimal("0")), 6)),
            }
            for row in daily_rows
            if row.get("day") is not None
        ]

        by_provider = {
            "anthropic": {"tokens": 0, "cost": 0.0},
            "openai": {"tokens": 0, "cost": 0.0},
        }
        provider_rows = base_qs.values("provider").annotate(
            tokens=Sum("total_tokens"),
            cost=Sum("estimated_cost_usd"),
        )
        for row in provider_rows:
            provider = row.get("provider")
            if not provider:
                continue
            if provider not in by_provider:
                by_provider[provider] = {"tokens": 0, "cost": 0.0}
            by_provider[provider]["tokens"] = int(row.get("tokens") or 0)
            by_provider[provider]["cost"] = float(round((row.get("cost") or Decimal("0")), 6))

        response_payload = {
            "current_month": {
                "total_tokens": total_tokens,
                "estimated_cost_usd": float(round(estimated_cost, 6)),
                "chat_count": int(month_totals.get("chat_count") or 0),
                "scan_enhance_count": int(month_totals.get("scan_enhance_count") or 0),
            },
            "daily_breakdown": daily_breakdown,
            "by_provider": by_provider,
        }
        return Response(response_payload, status=status.HTTP_200_OK)







