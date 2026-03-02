from datetime import datetime, timedelta

from django.db.models import Q
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import resolve_request_organization
from .models import Lead, MaintenanceRequest, WorkOrder
from .permissions import IsLandlordOrFSOrgAdmin
from .serializers import ScheduleItemSerializer


MAX_WINDOW_DAYS = 120
DEFAULT_WINDOW_DAYS = 60
DEFAULT_PAGE_SIZE = 120
MAX_PAGE_SIZE = 250
ALLOWED_TYPES = {"tour", "work_order", "maintenance_request"}


def _parse_datetime(raw, *, is_end_of_day=False):
    if isinstance(raw, datetime):
        parsed = raw
    else:
        if raw in (None, ""):
            return None
        normalized = str(raw).strip().replace("Z", "+00:00")
        try:
            parsed = datetime.fromisoformat(normalized)
        except (TypeError, ValueError):
            try:
                parsed = datetime.strptime(normalized, "%Y-%m-%d")
            except (TypeError, ValueError):
                return None
        if (
            parsed
            and parsed.time() == datetime.min.time()
            and is_end_of_day
        ):
            parsed = datetime(
                parsed.year,
                parsed.month,
                parsed.day,
                23,
                59,
                59,
                999999,
                tzinfo=parsed.tzinfo,
            )

    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed)
    return parsed


def _to_iso(value):
    if not value:
        return None
    if timezone.is_naive(value):
        value = timezone.make_aware(value)
    return timezone.localtime(value).isoformat()


def _parse_csv_query_values(raw_values):
    values = []
    for raw in raw_values:
        if not raw:
            continue
        values.extend(
            [
                entry.strip().lower()
                for entry in str(raw).split(",")
                if entry and entry.strip()
            ]
        )
    return values


def _dedupe(values):
    normalized = []
    seen = set()
    for value in values:
        clean = str(value).strip().lower()
        if not clean or clean in seen:
            continue
        seen.add(clean)
        normalized.append(clean)
    return normalized


def _clamp_positive_int(raw, default, minimum=1, maximum=None):
    try:
        value = int(raw)
    except (TypeError, ValueError):
        return default
    if value < minimum:
        value = minimum
    if maximum is not None and value > maximum:
        value = maximum
    return value


def _map_tour_to_schedule_item(lead):
    if not lead.tour_date:
        return None

    contact_name = (lead.full_name or "").strip()
    if lead.assigned_to_id:
        assignee_name = (
            f"{lead.assigned_to.first_name} {lead.assigned_to.last_name}".strip()
            or lead.assigned_to.username
        )
    else:
        assignee_name = ""

    return {
        "id": f"tour:{lead.id}",
        "kind": "tour",
        "source_id": lead.id,
        "title": f"Tour - {contact_name or 'Prospective Tenant'}",
        "start_at": _to_iso(lead.tour_date),
        "end_at": None,
        "status": lead.stage,
        "priority": lead.priority,
        "property_id": lead.property_id,
        "property_name": lead.property.name if lead.property else None,
        "assignee_name": assignee_name,
        "vendor_name": None,
        "notes": lead.tour_notes or lead.notes or "",
        "contact_name": contact_name or None,
        "unit": lead.unit.unit_number if lead.unit else None,
        "action_urls": {
            "detail": f"/api/leads/{lead.id}/",
            "update": f"/api/leads/{lead.id}/schedule_tour/",
            "complete": f"/api/leads/{lead.id}/complete_tour/",
        },
    }


def _map_work_order_to_schedule_item(work_order):
    if not work_order.scheduled_date:
        return None

    if work_order.assigned_to_id:
        assignee_name = (
            f"{work_order.assigned_to.first_name} {work_order.assigned_to.last_name}".strip()
            or work_order.assigned_to.username
        )
    else:
        assignee_name = ""

    return {
        "id": f"work_order:{work_order.id}",
        "kind": "work_order",
        "source_id": work_order.id,
        "title": work_order.title or f"Work Order #{work_order.id}",
        "start_at": _to_iso(work_order.scheduled_date),
        "end_at": _to_iso(work_order.scheduled_end),
        "status": work_order.status,
        "priority": work_order.priority,
        "property_id": work_order.property_id,
        "property_name": work_order.property.name if work_order.property else None,
        "assignee_name": assignee_name,
        "vendor_name": work_order.vendor.name if work_order.vendor else None,
        "notes": work_order.description or "",
        "contact_name": None,
        "unit": work_order.unit.unit_number if work_order.unit else None,
        "action_urls": {
            "detail": f"/api/work-orders/{work_order.id}/",
            "update": f"/api/work-orders/{work_order.id}/",
            "complete": f"/api/work-orders/{work_order.id}/complete/",
        },
    }


def _map_maintenance_request_to_schedule_item(request_obj):
    if not request_obj.scheduled_date:
        return None

    assignee_name = ""
    if request_obj.assigned_vendor_id:
        assignee_name = (
            f"{getattr(request_obj.assigned_vendor, 'name', '')}".strip()
            or getattr(request_obj.assigned_vendor, "contact_name", "").strip()
            or "Vendor"
        )
    tenant_name = (
        f"{request_obj.tenant.first_name} {request_obj.tenant.last_name}".strip()
        if request_obj.tenant
        else ""
    )

    property_name = None
    if request_obj.unit and request_obj.unit.property_id:
        property_name = request_obj.unit.property.name

    return {
        "id": f"maintenance_request:{request_obj.id}",
        "kind": "maintenance_request",
        "source_id": request_obj.id,
        "title": request_obj.title or f"Maintenance Request #{request_obj.id}",
        "start_at": _to_iso(
            timezone.make_aware(datetime.combine(request_obj.scheduled_date, datetime.min.time()))
        ),
        "end_at": None,
        "status": request_obj.status,
        "priority": request_obj.priority,
        "property_id": request_obj.unit.property_id if request_obj.unit else None,
        "property_name": property_name,
        "assignee_name": assignee_name,
        "vendor_name": request_obj.assigned_vendor.name if request_obj.assigned_vendor else None,
        "notes": request_obj.description or "",
        "contact_name": tenant_name or None,
        "unit": request_obj.unit.unit_number if request_obj.unit else None,
        "action_urls": {
            "detail": f"/api/maintenance-requests/{request_obj.id}/",
            "update": f"/api/maintenance-requests/{request_obj.id}/",
            "complete": f"/api/maintenance-requests/{request_obj.id}/complete/",
        },
    }


class ScheduleItemsView(APIView):
    permission_classes = [IsAuthenticated, IsLandlordOrFSOrgAdmin]

    def _get_queryset_for_tours(self, organization, search_terms, status_filter, priority_filter, property_ids):
        queryset = Lead.objects.filter(organization=organization).filter(
            tour_date__isnull=False
        )

        if property_ids:
            queryset = queryset.filter(property_id__in=property_ids)

        if status_filter:
            queryset = queryset.filter(stage__in=status_filter)
        if priority_filter:
            queryset = queryset.filter(priority__in=priority_filter)
        if search_terms:
            conditions = Q()
            for value in search_terms:
                term = value.strip()
                if not term:
                    continue
                pattern = f"%{term}%"
                conditions |= Q(first_name__icontains=term) | Q(last_name__icontains=term)
                conditions |= Q(email__icontains=term) | Q(phone__icontains=term)
                conditions |= Q(tour_notes__icontains=term) | Q(notes__icontains=term)
                conditions |= Q(property__name__icontains=term)
                conditions |= Q(unit__unit_number__icontains=term)
            if conditions:
                queryset = queryset.filter(conditions)
        return queryset

    def _get_queryset_for_maintenance_requests(
        self, organization, search_terms, status_filter, priority_filter, property_ids
    ):
        queryset = MaintenanceRequest.objects.filter(organization=organization).filter(
            scheduled_date__isnull=False
        )

        if property_ids:
            queryset = queryset.filter(unit__property_id__in=property_ids)

        if status_filter:
            queryset = queryset.filter(status__in=status_filter)
        if priority_filter:
            queryset = queryset.filter(priority__in=priority_filter)
        if search_terms:
            conditions = Q()
            for value in search_terms:
                term = value.strip()
                if not term:
                    continue
                pattern = f"%{term}%"
                conditions |= Q(title__icontains=term)
                conditions |= Q(description__icontains=term)
                conditions |= Q(category__icontains=term)
                conditions |= Q(status__icontains=term)
                conditions |= Q(unit__unit_number__icontains=term)
                conditions |= Q(unit__property__name__icontains=term)
                conditions |= Q(tenant__first_name__icontains=term)
                conditions |= Q(tenant__last_name__icontains=term)
            if conditions:
                queryset = queryset.filter(conditions)
        return queryset

    def _get_queryset_for_work_orders(
        self, organization, search_terms, status_filter, priority_filter, property_ids
    ):
        queryset = WorkOrder.objects.filter(organization=organization).filter(
            scheduled_date__isnull=False
        )

        if property_ids:
            queryset = queryset.filter(property_id__in=property_ids)

        if status_filter:
            queryset = queryset.filter(status__in=status_filter)
        if priority_filter:
            queryset = queryset.filter(priority__in=priority_filter)
        if search_terms:
            conditions = Q()
            for value in search_terms:
                term = value.strip()
                if not term:
                    continue
                conditions |= Q(title__icontains=term)
                conditions |= Q(description__icontains=term)
                conditions |= Q(property__name__icontains=term)
                conditions |= Q(unit__unit_number__icontains=term)
                conditions |= Q(vendor__name__icontains=term)
                conditions |= Q(maintenance_request__title__icontains=term)
            if conditions:
                queryset = queryset.filter(conditions)
        return queryset

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {
                    "count": 0,
                    "page": 1,
                    "page_size": _clamp_positive_int(
                        request.query_params.get("page_size"), DEFAULT_PAGE_SIZE, maximum=MAX_PAGE_SIZE
                    ),
                    "results": [],
                }
            )

        start_raw = request.query_params.get("start")
        end_raw = request.query_params.get("end")
        types_raw = request.query_params.getlist("types")
        status_raw = request.query_params.getlist("status")
        priority_raw = request.query_params.getlist("priority")
        property_raw = request.query_params.getlist("property_id")
        search_raw = request.query_params.get("search")
        page_raw = request.query_params.get("page", 1)
        page_size_raw = request.query_params.get("page_size", DEFAULT_PAGE_SIZE)
        page = _clamp_positive_int(page_raw, 1, minimum=1)
        page_size = _clamp_positive_int(page_size_raw, DEFAULT_PAGE_SIZE, minimum=1, maximum=MAX_PAGE_SIZE)

        selected_types = {
            value for value in _parse_csv_query_values(types_raw) if value in ALLOWED_TYPES
        }
        if not selected_types:
            selected_types = {"tour", "work_order", "maintenance_request"}

        status_filter = _dedupe(_parse_csv_query_values(status_raw))
        priority_filter = _dedupe(_parse_csv_query_values(priority_raw))

        property_ids = []
        for value in property_raw:
            for entry in str(value).split(","):
                try:
                    property_id = int(entry.strip())
                except (TypeError, ValueError):
                    continue
                if property_id > 0:
                    property_ids.append(property_id)
        property_ids = [
            int(value)
            for value in _dedupe(property_ids)
            if str(value).strip().isdigit()
        ]

        search_terms = [
            term.strip()
            for term in (search_raw or "").split(" ")
            if term and term.strip()
        ]

        start_at = _parse_datetime(start_raw, is_end_of_day=False)
        if not start_at:
            start_at = timezone.localtime(timezone.now()) - timedelta(days=DEFAULT_WINDOW_DAYS)
        end_at = _parse_datetime(end_raw, is_end_of_day=True)
        if not end_at:
            end_at = start_at + timedelta(days=DEFAULT_WINDOW_DAYS)

        if end_at < start_at:
            return Response(
                {
                    "detail": "Invalid date range: end must be after start.",
                    "count": 0,
                    "page": page,
                    "page_size": page_size,
                    "results": [],
                },
                status=400,
            )

        max_range_end = start_at + timedelta(days=MAX_WINDOW_DAYS)
        if end_at > max_range_end:
            end_at = max_range_end

        items = []
        if "tour" in selected_types:
            tours = self._get_queryset_for_tours(
                organization=organization,
                search_terms=search_terms,
                status_filter=status_filter,
                priority_filter=priority_filter,
                property_ids=property_ids,
            )
            tours = tours.filter(tour_date__gte=start_at, tour_date__lte=end_at).select_related(
                "property",
                "unit",
                "assigned_to",
                "tenant",
            )
            for lead in tours:
                payload = _map_tour_to_schedule_item(lead)
                if payload:
                    items.append(payload)

        if "work_order" in selected_types:
            work_orders = self._get_queryset_for_work_orders(
                organization=organization,
                search_terms=search_terms,
                status_filter=status_filter,
                priority_filter=priority_filter,
                property_ids=property_ids,
            )
            work_orders = work_orders.filter(
                scheduled_date__gte=start_at,
                scheduled_date__lte=end_at,
            ).select_related("property", "unit", "vendor", "assigned_to", "maintenance_request")
            for work_order in work_orders:
                payload = _map_work_order_to_schedule_item(work_order)
                if payload:
                    items.append(payload)

        if "maintenance_request" in selected_types:
            maintenance_requests = self._get_queryset_for_maintenance_requests(
                organization=organization,
                search_terms=search_terms,
                status_filter=status_filter,
                priority_filter=priority_filter,
                property_ids=property_ids,
            )
            start_day = start_at.date()
            end_day = end_at.date()
            maintenance_requests = maintenance_requests.filter(
                scheduled_date__gte=start_day,
                scheduled_date__lte=end_day,
            ).select_related("unit", "unit__property", "tenant", "assigned_vendor")
            for request_obj in maintenance_requests:
                payload = _map_maintenance_request_to_schedule_item(request_obj)
                if payload:
                    items.append(payload)

        items.sort(key=lambda item: (item.get("start_at") or "", item.get("id") or ""))
        total = len(items)
        if total:
            total_pages = max(1, (total + page_size - 1) // page_size)
            page = min(max(page, 1), total_pages)
            start_index = (page - 1) * page_size
            end_index = start_index + page_size
            results = ScheduleItemSerializer(
                items[start_index:end_index],
                many=True,
            ).data
        else:
            page = 1
            start_index = 0
            end_index = 0
            results = []

        return Response(
            {
                "count": total,
                "page": page,
                "page_size": page_size,
                "next": page + 1 if end_index < total else None,
                "previous": page - 1 if page > 1 else None,
                "results": results,
            }
        )
