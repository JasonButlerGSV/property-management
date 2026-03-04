from datetime import datetime
import json
import logging

from django.conf import settings
from django.contrib.auth.models import User
from django.core.mail import send_mail
from django.db.models import Q
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import (
    OrganizationQuerySetMixin,
    resolve_request_organization,
)
from .models import (
    MaintenanceRequest,
    Notification,
    Property,
    Tenant,
    Unit,
    UserProfile,
    WorkOrder,
)
from .permissions import (
    IsLandlord,
    IsMaintenanceStaff,
    IsManagerOrAbove,
    IsTenant,
)
from .serializers import (
    MaintenanceRequestSerializer,
)
from .emails import (
    send_maintenance_request_submitted,
)
from .email_utils import (
    send_maintenance_update_email,
)


def _append_maintenance_timeline(instance, status=None, note=None):
    if not isinstance(getattr(instance, "timeline", None), list):
        timeline = []
    else:
        timeline = list(instance.timeline)
    if not status and not note:
        return

    timeline.append(
        {
            "status": (status or "").strip(),
            "note": note or "",
            "created_at": timezone.now().isoformat(),
            "actor": "system",
        }
    )
    instance.timeline = timeline


DEFAULT_ACCOUNTING_CATEGORIES = [
    ("Rent Income", AccountingCategory.TYPE_INCOME, True),
    ("Late Fees", AccountingCategory.TYPE_EXPENSE, True),
    ("Application Fees", AccountingCategory.TYPE_INCOME, True),
    ("Other Income", AccountingCategory.TYPE_INCOME, True),
    ("Repairs & Maintenance", AccountingCategory.TYPE_EXPENSE, True),
    ("Insurance", AccountingCategory.TYPE_EXPENSE, True),
    ("Property Tax", AccountingCategory.TYPE_EXPENSE, True),
    ("Utilities", AccountingCategory.TYPE_EXPENSE, True),
    ("Landscaping", AccountingCategory.TYPE_EXPENSE, True),
    ("Management Fees", AccountingCategory.TYPE_EXPENSE, True),
    ("Legal & Professional", AccountingCategory.TYPE_EXPENSE, True),
    ("Advertising", AccountingCategory.TYPE_EXPENSE, True),
    ("Supplies", AccountingCategory.TYPE_EXPENSE, True),
    ("Capital Improvements", AccountingCategory.TYPE_EXPENSE, True),
    ("Mortgage Interest", AccountingCategory.TYPE_EXPENSE, True),
    ("HOA Fees", AccountingCategory.TYPE_EXPENSE, True),
    ("Pest Control", AccountingCategory.TYPE_EXPENSE, True),
    ("Cleaning", AccountingCategory.TYPE_EXPENSE, True),
    ("Other Expense", AccountingCategory.TYPE_EXPENSE, True),
]



class MaintenanceRequestViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = MaintenanceRequest.objects.select_related(
        "unit",
        "tenant",
        "assigned_vendor",
    ).prefetch_related("work_orders", "work_orders__vendor")
    serializer_class = MaintenanceRequestSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        profile = getattr(self.request.user, "profile", None)
        if profile and profile.role == UserProfile.ROLE_TENANT:
            if profile.tenant_id:
                queryset = queryset.filter(tenant_id=profile.tenant_id)
            else:
                queryset = queryset.none()

        status_filter = self.request.query_params.get("status")
        unit_id = self.request.query_params.get("unit_id")
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        if unit_id:
            queryset = queryset.filter(unit_id=unit_id)
        return queryset

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated()]
        if self.action == "create":
            return [IsAuthenticated(), IsNotReadOnly()]
        if self.action in {"update", "partial_update", "assign", "complete", "destroy"}:
            return [IsAuthenticated(), IsMaintenanceStaff(), IsNotReadOnly()]
        return [IsAuthenticated()]

    def perform_create(self, serializer):
        profile = getattr(self.request.user, "profile", None)
        organization = resolve_request_organization(self.request)
        if not organization:
            if self.request.user.is_authenticated:
                logger.warning(
                    "Creating maintenance request without organization context. user=%s",
                    getattr(self.request.user, "id", None),
                )
                organization = None
            else:
                raise PermissionDenied("You must belong to an organization to create records.")
        if profile and profile.role == UserProfile.ROLE_TENANT:
            if not profile.tenant_id:
                raise ValidationError(
                    {"tenant": "Tenant users must be linked to a tenant record."}
                )
            instance = serializer.save(
                tenant_id=profile.tenant_id, organization=organization
            )
        else:
            instance = serializer.save(organization=organization)
        if instance and isinstance(instance.status, str):
            _append_maintenance_timeline(
                instance,
                status=instance.status,
                note="Request submitted",
            )
            instance.save(update_fields=["timeline", "updated_at"])

        if instance:
            try:
                property_obj = instance.unit.property if instance.unit else None
                property_name = property_obj.name if property_obj else ""
                unit_number = instance.unit.unit_number if instance.unit else ""
                landlord = organization.owner if organization else None
                tenant_name = (
                    f"{instance.tenant.first_name} {instance.tenant.last_name}".strip()
                    if instance.tenant
                    else ""
                )
                if landlord and landlord.email:
                    send_maintenance_request_submitted(
                        landlord_email=landlord.email,
                        landlord_name=landlord.get_full_name() or landlord.username,
                        tenant_name=tenant_name,
                        property_name=property_name,
                        unit_number=unit_number,
                        request_title=instance.title,
                    )
            except Exception:
                logger.exception(
                    "Failed to send maintenance request submitted email for request=%s",
                    instance.id if instance else None,
                )

    def perform_update(self, serializer):
        instance = self.get_object()
        old_status = instance.status
        updated_instance = serializer.save()
        if old_status != updated_instance.status:
            _append_maintenance_timeline(
                updated_instance,
                status=updated_instance.status,
                note=f"Status updated from {old_status} to {updated_instance.status}",
            )
            updated_instance.save(update_fields=["timeline", "updated_at"])
            try:
                if updated_instance.tenant and updated_instance.tenant.email:
                    send_maintenance_update_email(
                        tenant=updated_instance.tenant,
                        maintenance_request=updated_instance,
                        new_status=updated_instance.status,
                        organization=updated_instance.organization,
                    )
            except Exception:
                logger.exception(
                    "Failed to send maintenance status update email for request=%s",
                    updated_instance.id,
                )

    @action(detail=True, methods=["post"], url_path="assign")
    def assign(self, request, pk=None):
        maintenance_request = self.get_object()
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_404_NOT_FOUND,
            )

        vendor_id = request.data.get("vendor_id") or request.data.get("vendor")
        if not vendor_id:
            return Response(
                {"vendor_id": "vendor_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            vendor = Vendor.objects.get(id=vendor_id, organization=organization)
        except Vendor.DoesNotExist:
            return Response(
                {"vendor_id": "Vendor not found in your organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        scheduled_date_raw = request.data.get("scheduled_date")
        scheduled_date_value = None
        scheduled_datetime = None
        if scheduled_date_raw:
            try:
                scheduled_date_value = date.fromisoformat(str(scheduled_date_raw).strip())
                scheduled_datetime = datetime.combine(scheduled_date_value, datetime.min.time())
                if timezone.is_naive(scheduled_datetime):
                    scheduled_datetime = timezone.make_aware(scheduled_datetime)
            except (TypeError, ValueError):
                return Response(
                    {"scheduled_date": "scheduled_date must be in YYYY-MM-DD format."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        estimated_cost_raw = request.data.get("estimated_cost")
        estimated_cost_value = None
        if estimated_cost_raw not in (None, ""):
            try:
                estimated_cost_value = Decimal(str(estimated_cost_raw))
            except Exception:
                return Response(
                    {"estimated_cost": "estimated_cost must be a valid number."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if estimated_cost_value < 0:
                return Response(
                    {"estimated_cost": "estimated_cost cannot be negative."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        priority = (
            request.data.get("priority")
            or maintenance_request.priority
            or WorkOrder.PRIORITY_MEDIUM
        )
        allowed_priorities = {choice[0] for choice in WorkOrder.PRIORITY_CHOICES}
        if priority not in allowed_priorities:
            priority = WorkOrder.PRIORITY_MEDIUM

        work_order = WorkOrder.objects.create(
            organization=organization,
            maintenance_request=maintenance_request,
            vendor=vendor,
            title=(request.data.get("title") or maintenance_request.title).strip() or maintenance_request.title,
            description=(request.data.get("description") or maintenance_request.description).strip(),
            status=WorkOrder.STATUS_ASSIGNED,
            priority=priority,
            scheduled_date=scheduled_datetime,
            estimated_cost=estimated_cost_value,
            property=maintenance_request.unit.property if maintenance_request.unit_id else None,
            unit=maintenance_request.unit if maintenance_request.unit_id else None,
        )

        previous_status = maintenance_request.status
        update_fields = ["assigned_vendor", "status", "updated_at"]
        maintenance_request.assigned_vendor = vendor
        maintenance_request.status = MaintenanceRequest.STATUS_IN_PROGRESS
        if scheduled_date_value:
            maintenance_request.scheduled_date = scheduled_date_value
            update_fields.append("scheduled_date")
        if estimated_cost_value is not None:
            maintenance_request.estimated_cost = estimated_cost_value
            update_fields.append("estimated_cost")
        if previous_status != maintenance_request.status:
            _append_maintenance_timeline(
                maintenance_request,
                status=maintenance_request.status,
                note=f"Vendor assigned: {vendor.name}",
            )
            update_fields.append("timeline")
        maintenance_request.save(update_fields=list(dict.fromkeys(update_fields)))

        if vendor.email:
            property_name = maintenance_request.unit.property.name if maintenance_request.unit_id else "Property"
            unit_number = maintenance_request.unit.unit_number if maintenance_request.unit_id else "N/A"
            schedule_label = scheduled_date_value.isoformat() if scheduled_date_value else "Not scheduled"
            cost_label = f"${estimated_cost_value}" if estimated_cost_value is not None else "Not provided"
            try:
                    send_mail(
                        subject=f"New Work Order Assigned: {maintenance_request.title}",
                        message=(
                            "You have been assigned a new work order.\n\n"
                            f"Request: {maintenance_request.title}\n"
                            f"Property: {property_name}\n"
                            f"Unit: {unit_number}\n"
                            f"Scheduled Date: {schedule_label}\n"
                            f"Estimated Cost: {cost_label}\n"
                            f"Details: {maintenance_request.description}\n"
                        ),
                        from_email=get_org_sender_from_identity(
                            organization,
                            fallback=getattr(settings, "DEFAULT_FROM_EMAIL", None),
                        ),
                        recipient_list=[vendor.email],
                        fail_silently=True,
                    )
            except Exception:
                logger.exception("Failed to send work-order assignment email to vendor=%s", vendor.id)

        tenant_profiles = UserProfile.objects.filter(
            tenant_id=maintenance_request.tenant_id
        ).select_related("user")
        for profile in tenant_profiles:
            if not profile.user_id:
                continue
            Notification.objects.create(
                recipient=profile.user,
                organization=organization,
                title="Vendor Assigned",
                message="A vendor has been assigned to your request.",
                notification_type=Notification.TYPE_MAINTENANCE_UPDATE,
                link=f"/maintenance/{maintenance_request.id}",
            )

        return Response(
            {
                "maintenance_request": MaintenanceRequestSerializer(maintenance_request).data,
                "work_order": {
                    "id": work_order.id,
                    "status": work_order.status,
                    "vendor_name": vendor.name,
                },
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="complete")
    def complete(self, request, pk=None):
        maintenance_request = self.get_object()
        if maintenance_request.status == maintenance_request.STATUS_COMPLETED:
            return Response(
                {"detail": "Request is already marked as completed."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        previous_status = maintenance_request.status
        maintenance_request.status = maintenance_request.STATUS_COMPLETED
        maintenance_request.completed_date = timezone.localdate()
        update_fields = ["status", "completed_date", "updated_at"]
        maintenance_request.save(update_fields=update_fields)
        _append_maintenance_timeline(
            maintenance_request,
            status=maintenance_request.status,
            note=f"Status updated from {previous_status} to {maintenance_request.status}",
        )
        maintenance_request.save(update_fields=update_fields + ["timeline"])
        return Response(MaintenanceRequestSerializer(maintenance_request).data)


class BulkMaintenanceUpdateView(APIView):
    permission_classes = [IsAuthenticated, IsMaintenanceStaff, IsNotReadOnly]
    ALLOWED_STATUSES = {
        MaintenanceRequest.STATUS_IN_PROGRESS,
        MaintenanceRequest.STATUS_COMPLETED,
        MaintenanceRequest.STATUS_ACKNOWLEDGED,
    }

    @staticmethod
    def _status_label(value):
        return str(value or "").replace("_", " ").strip().title()

    @staticmethod
    def _normalize_ids(value):
        if not isinstance(value, list) or not value:
            raise ValidationError({"request_ids": "request_ids must be a non-empty list."})
        normalized = []
        for item in value:
            try:
                normalized.append(int(item))
            except (TypeError, ValueError):
                raise ValidationError({"request_ids": "request_ids must contain valid integer IDs."})
        return normalized

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        request_ids = self._normalize_ids(payload.get("request_ids"))
        next_status = (payload.get("status") or "").strip().lower()
        if next_status not in self.ALLOWED_STATUSES:
            raise ValidationError(
                {
                    "status": "status must be one of: in_progress, completed, acknowledged."
                }
            )

        requests_qs = MaintenanceRequest.objects.filter(
            organization=organization,
            id__in=request_ids,
        ).select_related("tenant", "unit", "unit__property")

        updated = 0
        for maintenance_request in requests_qs:
            previous_status = maintenance_request.status
            if previous_status == next_status:
                continue

            maintenance_request.status = next_status
            _append_maintenance_timeline(
                maintenance_request,
                status=next_status,
                note=f"Bulk status updated from {previous_status} to {next_status}",
            )
            maintenance_request.save(update_fields=["status", "timeline", "updated_at"])
            updated += 1

            tenant_profiles = UserProfile.objects.filter(
                tenant_id=maintenance_request.tenant_id,
                organization=organization,
            ).select_related("user")
            for profile in tenant_profiles:
                Notification.objects.create(
                    recipient=profile.user,
                    organization=organization,
                    title="Maintenance request updated",
                    message=(
                        f"{maintenance_request.title} is now "
                        f"{self._status_label(next_status)}."
                    ),
                    notification_type=Notification.TYPE_MAINTENANCE_UPDATE,
                    link=f"/maintenance/{maintenance_request.id}",
                )

            try:
                if maintenance_request.tenant and maintenance_request.tenant.email:
                    send_maintenance_update_email(
                        tenant=maintenance_request.tenant,
                        maintenance_request=maintenance_request,
                        new_status=next_status,
                        organization=organization,
                    )
            except Exception:
                logger.exception(
                    "Failed bulk maintenance update email for request=%s",
                    maintenance_request.id,
                )

        return Response({"updated": updated}, status=status.HTTP_200_OK)



