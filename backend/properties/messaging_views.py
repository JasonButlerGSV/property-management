import logging

logger = logging.getLogger(__name__)

from django.conf import settings
from django.contrib.auth.models import User
from django.core.mail import send_mail
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import (
    OrganizationQuerySetMixin,
    resolve_request_organization,
)
from .models import (
    Lease,
    Message,
    Notification,
    Organization,
    Tenant,
    UserProfile,
)
from .permissions import (
    IsLandlord,
    IsManagerOrAbove,
)
from .serializers import (
    MessageSerializer,
    NotificationSerializer,
)
from .email_utils import (
    send_bulk_tenant_message,
)


class NotificationViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Notification.objects.select_related("recipient")
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "patch", "delete", "head", "options"]

    def get_queryset(self):
        queryset = super().get_queryset()
        return queryset.filter(recipient=self.request.user)

    def partial_update(self, request, *args, **kwargs):
        notification = self.get_object()
        notification.is_read = bool(request.data.get("is_read", True))
        notification.save(update_fields=["is_read"])
        return Response(self.get_serializer(notification).data)

    @action(detail=False, methods=["patch"], url_path="mark-all-read")
    def mark_all_read(self, request):
        updated_count = self.get_queryset().filter(is_read=False).update(is_read=True)
        return Response({"updated": updated_count})

    @action(detail=False, methods=["get"], url_path="unread-count")
    def unread_count(self, request):
        count = self.get_queryset().filter(is_read=False).count()
        return Response({"unread_count": count})


class MessageViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Message.objects.select_related(
        "sender", "recipient", "recipient_tenant", "parent"
    )
    serializer_class = MessageSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action == "list":
            queryset = queryset.annotate(
                recipient_tenant_has_account=Exists(
                    UserProfile.objects.filter(tenant=OuterRef("recipient_tenant_id"))
                )
            )
        profile = getattr(self.request.user, "profile", None)
        tenant_id = getattr(profile, "tenant_id", None)

        if self.action == "list":
            if profile and profile.role == UserProfile.ROLE_TENANT and tenant_id:
                queryset = queryset.filter(
                    Q(recipient=self.request.user) | Q(recipient_tenant_id=tenant_id)
                )
            else:
                queryset = queryset.filter(recipient=self.request.user)
        else:
            queryset = queryset.filter(
                Q(sender=self.request.user)
                | Q(recipient=self.request.user)
                | Q(recipient_tenant_id=tenant_id)
            )
        return queryset.order_by("-created_at")

    def create(self, request, *args, **kwargs):
        organization = resolve_request_organization(self.request)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_403_FORBIDDEN,
            )

        recipient_user_id = request.data.get("recipient")
        recipient_tenant_id = request.data.get("recipient_tenant")
        subject = (request.data.get("subject") or "").strip()
        body = (request.data.get("body") or "").strip()

        if (not recipient_user_id and not recipient_tenant_id) or (
            recipient_user_id and recipient_tenant_id
        ):
            return Response(
                {
                    "recipient": "Specify exactly one of 'recipient' or 'recipient_tenant'."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not subject:
            return Response(
                {"subject": "Subject is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not body:
            return Response(
                {"body": "Message body is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        message_kwargs = {
            "sender": request.user,
            "subject": subject,
            "body": body,
            "organization": organization,
        }

        if recipient_tenant_id:
            try:
                recipient_tenant = Tenant.objects.get(
                    id=recipient_tenant_id, organization=organization
                )
            except Tenant.DoesNotExist:
                return Response(
                    {"recipient_tenant": "Recipient tenant not found in your organization."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            message_kwargs["recipient_tenant"] = recipient_tenant
        else:
            try:
                recipient = User.objects.get(id=recipient_user_id)
            except User.DoesNotExist:
                return Response(
                    {"recipient": "Recipient not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            if recipient.id == request.user.id:
                return Response(
                    {"recipient": "You cannot message yourself."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            recipient_profile = getattr(recipient, "profile", None)
            if not recipient_profile or recipient_profile.organization_id != organization.id:
                return Response(
                    {"recipient": "Recipient must be in your organization."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            message_kwargs["recipient"] = recipient

        message = Message.objects.create(**message_kwargs)
        return Response(self.get_serializer(message).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["get"], url_path="sent")
    def sent(self, request):
        queryset = Message.objects.filter(
            sender=request.user,
            organization=resolve_request_organization(request),
        ).select_related("sender", "recipient", "recipient_tenant", "parent")
        return Response(self.get_serializer(queryset, many=True).data)

    @action(detail=False, methods=["get"], url_path="users")
    def users(self, request):
        organization = resolve_request_organization(self.request)
        if not organization:
            return Response({"users": [], "tenants": []})
        users = (
            User.objects.filter(profile__organization=organization)
            .select_related("profile")
            .order_by("first_name", "last_name", "username")
        )
        tenants = Tenant.objects.filter(organization=organization).order_by(
            "first_name", "last_name"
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

    @action(detail=True, methods=["patch"], url_path="mark-read")
    def mark_read(self, request, pk=None):
        message = self.get_object()
        message.is_read = True
        message.save(update_fields=["is_read"])
        return Response(self.get_serializer(message).data)

    @action(detail=True, methods=["post"], url_path="reply")
    def reply(self, request, pk=None):
        original = self.get_object()
        organization = resolve_request_organization(self.request)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_403_FORBIDDEN,
            )

        body = (request.data.get("body") or "").strip()
        subject = (
            request.data.get("subject") or f"Re: {original.subject}"
        ).strip()
        if not body:
            return Response(
                {"body": "Reply body is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        profile = getattr(request.user, "profile", None)
        tenant_id = getattr(profile, "tenant_id", None)

        recipient_user_id = None
        recipient_tenant_id = None
        if request.user.id == original.sender_id:
            if original.recipient_id is not None:
                recipient_user_id = original.recipient_id
            elif original.recipient_tenant_id is not None:
                recipient_tenant_id = original.recipient_tenant_id
            else:
                return Response(
                    {"detail": "Original message is missing a valid recipient."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        elif (
            original.recipient_id == request.user.id
            or (tenant_id and original.recipient_tenant_id == tenant_id)
        ):
            recipient_user_id = original.sender_id
        else:
            return Response(
                {"detail": "You can only reply to messages that you sent or received."},
                status=status.HTTP_403_FORBIDDEN,
            )

        reply_kwargs = {
            "sender": request.user,
            "subject": subject,
            "body": body,
            "parent": original.parent or original,
            "organization": organization,
        }

        if recipient_tenant_id:
            reply_kwargs["recipient_tenant_id"] = recipient_tenant_id
            reply_kwargs["recipient"] = None
        else:
            reply_kwargs["recipient"] = User.objects.get(id=recipient_user_id)
            reply_kwargs["recipient_tenant"] = None

        reply_message = Message.objects.create(**reply_kwargs)
        return Response(
            self.get_serializer(reply_message).data,
            status=status.HTTP_201_CREATED,
        )



class BulkEmailTenantsView(APIView):
    permission_classes = [IsLandlord]

    FILTER_ALL_ACTIVE = "all_active"
    FILTER_OVERDUE = "overdue"
    FILTER_EXPIRING_SOON = "expiring_soon"
    ALLOWED_FILTERS = {
        FILTER_ALL_ACTIVE,
        FILTER_OVERDUE,
        FILTER_EXPIRING_SOON,
    }

    @staticmethod
    def _normalize_tenant_ids(value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise ValidationError({"tenant_ids": "tenant_ids must be a list of tenant IDs."})
        normalized = []
        for tenant_id in value:
            try:
                normalized.append(int(tenant_id))
            except (TypeError, ValueError):
                raise ValidationError({"tenant_ids": "tenant_ids must contain valid integer IDs."})
        return normalized

    def _resolve_tenants(self, organization, tenant_ids, filter_value):
        base_queryset = Tenant.objects.filter(organization=organization)

        if tenant_ids:
            return base_queryset.filter(id__in=tenant_ids).distinct()

        if filter_value not in self.ALLOWED_FILTERS:
            raise ValidationError(
                {
                    "filter": (
                        "filter must be one of: "
                        "all_active, overdue, expiring_soon."
                    )
                }
            )

        if filter_value == self.FILTER_ALL_ACTIVE:
            return base_queryset.filter(
                leases__organization=organization,
                leases__is_active=True,
            ).distinct()

        if filter_value == self.FILTER_EXPIRING_SOON:
            today = timezone.localdate()
            horizon = today + timedelta(days=30)
            return base_queryset.filter(
                leases__organization=organization,
                leases__is_active=True,
                leases__end_date__gte=today,
                leases__end_date__lte=horizon,
            ).distinct()

        # overdue
        active_leases = list(
            Lease.objects.filter(
                organization=organization,
                is_active=True,
            ).values("id", "tenant_id")
        )
        if not active_leases:
            return base_queryset.none()

        lease_ids = [item["id"] for item in active_leases]
        latest_balances = _latest_lease_balances(organization, lease_ids)
        overdue_tenant_ids = {
            item["tenant_id"]
            for item in active_leases
            if _to_decimal(latest_balances.get(item["id"])) > Decimal("0.00")
        }
        if not overdue_tenant_ids:
            return base_queryset.none()
        return base_queryset.filter(id__in=list(overdue_tenant_ids)).distinct()

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        subject = (payload.get("subject") or "").strip()
        message = (payload.get("message") or "").strip()
        if not subject:
            raise ValidationError({"subject": "subject is required."})
        if not message:
            raise ValidationError({"message": "message is required."})

        tenant_ids = self._normalize_tenant_ids(payload.get("tenant_ids"))
        filter_value = (payload.get("filter") or "").strip().lower()
        if not tenant_ids and not filter_value:
            raise ValidationError({"detail": "Provide tenant_ids or filter."})

        tenants = self._resolve_tenants(organization, tenant_ids, filter_value)

        sent = 0
        failed = 0
        skipped_no_email = 0
        for tenant in tenants:
            if not (tenant.email or "").strip():
                skipped_no_email += 1
                continue
            try:
                if send_bulk_tenant_message(
                    tenant=tenant,
                    subject=subject,
                    message=message,
                    organization=organization,
                ):
                    sent += 1
                else:
                    failed += 1
            except Exception:
                logger.exception("Failed bulk tenant email for tenant=%s", tenant.id)
                failed += 1

        return Response(
            {
                "sent": sent,
                "failed": failed,
                "skipped_no_email": skipped_no_email,
            },
            status=status.HTTP_200_OK,
        )



