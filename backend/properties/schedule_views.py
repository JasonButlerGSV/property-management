from datetime import datetime, timedelta

from django.db.models import Q
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import resolve_request_organization
from .models import Lead, WorkOrder
from .permissions import IsLandlordOrFSOrgAdmin


MAX_WINDOW_DAYS = 120
DEFAULT_WINDOW_DAYS = 60
DEFAULT_PAGE_SIZE = 120
MAX_PAGE_SIZE = 250


def _parse_datetime(raw):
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

        selected_types = {value for value in _parse_csv_query_values(types_raw)}
        if not selected_types:
            selected_types = {"tour", "work_order"}

        status_filter = _parse_csv_query_values(status_raw) or []
        priority_filter = _parse_csv_query_values(priority_raw) or []

        property_ids = []
        for value in property_raw:
            for entry in str(value).split(","):
                try:
                    property_id = int(entry.strip())
                except (TypeError, ValueError):
                    continue
                if property_id > 0:
                    property_ids.append(property_id)

        search_terms = [
            term.strip()
            for term in (search_raw or "").split(" ")
            if term and term.strip()
        ]

        start_at = _parse_datetime(start_raw)
        if not start_at:
            start_at = timezone.localtime(timezone.now()) - timedelta(days=DEFAULT_WINDOW_DAYS)
        end_at = _parse_datetime(end_raw)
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

        items.sort(key=lambda item: item.get("start_at") or "")
        total = len(items)
        page = max(page, 1)
        start_index = (page - 1) * page_size
        end_index = start_index + page_size
        page_items = items[start_index:end_index]

        return Response(
            {
                "count": total,
                "page": page,
                "page_size": page_size,
                "next": page + 1 if end_index < total else None,
                "previous": page - 1 if page > 1 else None,
                "results": page_items,
            }
        )
