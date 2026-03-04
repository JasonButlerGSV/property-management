from collections import defaultdict
from datetime import date
from decimal import Decimal

from django.db.models import Count, DecimalField, ExpressionWrapper, F, IntegerField, Q, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import resolve_request_organization
from .models import AccountingCategory, Document, JournalEntry, JournalEntryLine, Lease, Payment, Property, Transaction, Unit
from .permissions import IsLandlordOrOwner
from .serializers import DocumentSerializer, OwnerStatementSerializer
from .accounting_views import _build_owner_statement_queryset, _build_pnl_report_data, _coerce_int, _parse_date_value, _to_float


def _property_address(property_obj):
    parts = [property_obj.address_line1]
    if property_obj.address_line2:
        parts.append(property_obj.address_line2)
    city_state_zip = " ".join(
        part
        for part in [
            f"{property_obj.city}, {property_obj.state}".strip(", ").strip(),
            property_obj.zip_code,
        ]
        if part
    ).strip()
    if city_state_zip:
        parts.append(city_state_zip)
    return ", ".join(part for part in parts if part)


def _to_percentage(numerator, denominator):
    if not denominator:
        return 0.0
    return round((float(numerator) / float(denominator)) * 100.0, 1)


def _active_lease_queryset(organization, as_of=None):
    as_of = as_of or timezone.now().date()
    return Lease.objects.filter(
        organization=organization,
        is_active=True,
        start_date__lte=as_of,
        end_date__gte=as_of,
    )


def _journal_totals_by_property(organization, property_ids, date_from=None, date_to=None, account_type=None):
    queryset = JournalEntryLine.objects.filter(
        journal_entry__organization=organization,
        journal_entry__status=JournalEntry.STATUS_POSTED,
    ).annotate(
        resolved_property_id=Coalesce("property_id", "journal_entry__property_id", output_field=IntegerField())
    )
    queryset = queryset.exclude(resolved_property_id__isnull=True)
    if property_ids:
        queryset = queryset.filter(resolved_property_id__in=property_ids)
    if date_from:
        queryset = queryset.filter(journal_entry__entry_date__gte=date_from)
    if date_to:
        queryset = queryset.filter(journal_entry__entry_date__lte=date_to)
    if account_type:
        queryset = queryset.filter(account__account_type=account_type)

    if account_type == AccountingCategory.ACCOUNT_TYPE_REVENUE:
        amount_expr = ExpressionWrapper(
            F("credit_amount") - F("debit_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )
    else:
        amount_expr = ExpressionWrapper(
            F("debit_amount") - F("credit_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )

    rows = queryset.values("resolved_property_id").annotate(
        total=Coalesce(
            Sum(amount_expr),
            Value(Decimal("0.00"), output_field=DecimalField(max_digits=14, decimal_places=2)),
        )
    )
    return {
        row["resolved_property_id"]: (row["total"] or Decimal("0.00"))
        for row in rows
    }


def _transaction_totals_by_property(organization, property_ids, date_from=None, date_to=None, transaction_type=None):
    queryset = Transaction.objects.filter(
        organization=organization,
        property_id__isnull=False,
    )
    if property_ids:
        queryset = queryset.filter(property_id__in=property_ids)
    if date_from:
        queryset = queryset.filter(date__gte=date_from)
    if date_to:
        queryset = queryset.filter(date__lte=date_to)
    if transaction_type:
        queryset = queryset.filter(transaction_type=transaction_type)

    rows = queryset.values("property_id").annotate(
        total=Coalesce(
            Sum("amount"),
            Value(Decimal("0.00"), output_field=DecimalField(max_digits=14, decimal_places=2)),
        )
    )
    return {row["property_id"]: (row["total"] or Decimal("0.00")) for row in rows}


def _payment_totals_by_property(organization, property_ids, date_from=None, date_to=None):
    queryset = Payment.objects.filter(
        lease__organization=organization,
        lease__unit__property_id__isnull=False,
        status=Payment.STATUS_COMPLETED,
    )
    if property_ids:
        queryset = queryset.filter(lease__unit__property_id__in=property_ids)
    if date_from:
        queryset = queryset.filter(payment_date__gte=date_from)
    if date_to:
        queryset = queryset.filter(payment_date__lte=date_to)

    rows = queryset.values("lease__unit__property_id").annotate(
        total=Coalesce(
            Sum("amount"),
            Value(Decimal("0.00"), output_field=DecimalField(max_digits=14, decimal_places=2)),
        )
    )
    return {
        row["lease__unit__property_id"]: (row["total"] or Decimal("0.00"))
        for row in rows
    }


def _resolve_metric(property_id, primary_map, secondary_map=None, tertiary_map=None):
    if property_id in primary_map:
        return primary_map[property_id] or Decimal("0.00")
    if secondary_map and property_id in secondary_map:
        return secondary_map[property_id] or Decimal("0.00")
    if tertiary_map and property_id in tertiary_map:
        return tertiary_map[property_id] or Decimal("0.00")
    return Decimal("0.00")


class OwnerDashboardView(APIView):
    permission_classes = [IsAuthenticated, IsLandlordOrOwner]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        today = timezone.now().date()
        month_start = date(today.year, today.month, 1)
        ytd_start = date(today.year, 1, 1)

        properties = list(
            Property.objects.filter(organization=organization).order_by("name", "id")
        )
        property_ids = [property_obj.id for property_obj in properties]

        total_units_map = {
            row["property_id"]: row["total"]
            for row in Unit.objects.filter(organization=organization)
            .values("property_id")
            .annotate(total=Count("id"))
        }
        occupied_units_map = {
            row["unit__property_id"]: row["total"]
            for row in _active_lease_queryset(organization, as_of=today)
            .values("unit__property_id")
            .annotate(total=Count("unit_id", distinct=True))
        }

        journal_monthly_revenue = _journal_totals_by_property(
            organization=organization,
            property_ids=property_ids,
            date_from=month_start,
            date_to=today,
            account_type=AccountingCategory.ACCOUNT_TYPE_REVENUE,
        )
        journal_ytd_revenue = _journal_totals_by_property(
            organization=organization,
            property_ids=property_ids,
            date_from=ytd_start,
            date_to=today,
            account_type=AccountingCategory.ACCOUNT_TYPE_REVENUE,
        )
        journal_ytd_expenses = _journal_totals_by_property(
            organization=organization,
            property_ids=property_ids,
            date_from=ytd_start,
            date_to=today,
            account_type=AccountingCategory.ACCOUNT_TYPE_EXPENSE,
        )

        tx_monthly_revenue = _transaction_totals_by_property(
            organization=organization,
            property_ids=property_ids,
            date_from=month_start,
            date_to=today,
            transaction_type=Transaction.TYPE_INCOME,
        )
        tx_ytd_revenue = _transaction_totals_by_property(
            organization=organization,
            property_ids=property_ids,
            date_from=ytd_start,
            date_to=today,
            transaction_type=Transaction.TYPE_INCOME,
        )
        tx_ytd_expenses = _transaction_totals_by_property(
            organization=organization,
            property_ids=property_ids,
            date_from=ytd_start,
            date_to=today,
            transaction_type=Transaction.TYPE_EXPENSE,
        )

        payment_monthly_revenue = _payment_totals_by_property(
            organization=organization,
            property_ids=property_ids,
            date_from=month_start,
            date_to=today,
        )
        payment_ytd_revenue = _payment_totals_by_property(
            organization=organization,
            property_ids=property_ids,
            date_from=ytd_start,
            date_to=today,
        )

        rows = []
        total_units = 0
        occupied_units = 0
        total_monthly_revenue = Decimal("0.00")
        total_ytd_net_income = Decimal("0.00")

        for property_obj in properties:
            property_total_units = int(total_units_map.get(property_obj.id, 0) or 0)
            property_occupied_units = int(occupied_units_map.get(property_obj.id, 0) or 0)
            property_vacant_units = max(property_total_units - property_occupied_units, 0)

            monthly_revenue = _resolve_metric(
                property_obj.id,
                journal_monthly_revenue,
                tx_monthly_revenue,
                payment_monthly_revenue,
            )
            ytd_revenue = _resolve_metric(
                property_obj.id,
                journal_ytd_revenue,
                tx_ytd_revenue,
                payment_ytd_revenue,
            )
            ytd_expenses = _resolve_metric(
                property_obj.id,
                journal_ytd_expenses,
                tx_ytd_expenses,
            )
            ytd_net_income = ytd_revenue - ytd_expenses

            total_units += property_total_units
            occupied_units += property_occupied_units
            total_monthly_revenue += monthly_revenue
            total_ytd_net_income += ytd_net_income

            rows.append(
                {
                    "id": property_obj.id,
                    "name": property_obj.name,
                    "address": _property_address(property_obj),
                    "total_units": property_total_units,
                    "occupied_units": property_occupied_units,
                    "vacancy_rate": _to_percentage(property_vacant_units, property_total_units),
                    "monthly_revenue": _to_float(monthly_revenue),
                    "ytd_revenue": _to_float(ytd_revenue),
                    "ytd_expenses": _to_float(ytd_expenses),
                    "ytd_net_income": _to_float(ytd_net_income),
                }
            )

        overall_vacancy_rate = _to_percentage(max(total_units - occupied_units, 0), total_units)
        payload = {
            "properties": rows,
            "portfolio_summary": {
                "total_properties": len(rows),
                "total_units": total_units,
                "occupied_units": occupied_units,
                "overall_vacancy_rate": overall_vacancy_rate,
                "total_monthly_revenue": _to_float(total_monthly_revenue),
                "ytd_net_income": _to_float(total_ytd_net_income),
            },
        }
        return Response(payload)


class OwnerPropertiesView(APIView):
    permission_classes = [IsAuthenticated, IsLandlordOrOwner]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        today = timezone.now().date()
        properties = list(Property.objects.filter(organization=organization).order_by("name", "id"))

        unit_queryset = Unit.objects.filter(organization=organization).order_by("property_id", "unit_number", "id")
        units_by_property = defaultdict(list)
        for unit in unit_queryset:
            units_by_property[unit.property_id].append(unit)

        active_lease_by_unit = {}
        active_lease_queryset = (
            _active_lease_queryset(organization, as_of=today)
            .select_related("tenant", "unit")
            .order_by("unit_id", "-start_date", "-id")
        )
        for lease in active_lease_queryset:
            if lease.unit_id not in active_lease_by_unit:
                active_lease_by_unit[lease.unit_id] = lease

        rows = []
        total_units = 0
        occupied_units = 0

        for property_obj in properties:
            property_units = units_by_property.get(property_obj.id, [])
            units_payload = []
            property_occupied = 0

            for unit in property_units:
                lease = active_lease_by_unit.get(unit.id)
                tenant_name = "Vacant"
                rent_amount = unit.rent_amount or Decimal("0.00")
                lease_start = None
                lease_end = None
                if lease:
                    property_occupied += 1
                    rent_amount = lease.monthly_rent or rent_amount
                    lease_start = str(lease.start_date) if lease.start_date else None
                    lease_end = str(lease.end_date) if lease.end_date else None
                    if lease.tenant:
                        tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() or "Occupied"
                    else:
                        tenant_name = "Occupied"

                units_payload.append(
                    {
                        "id": unit.id,
                        "number": unit.unit_number,
                        "tenant_name": tenant_name,
                        "rent_amount": _to_float(rent_amount),
                        "lease_start": lease_start,
                        "lease_end": lease_end,
                    }
                )

            property_total = len(property_units)
            property_vacancy_rate = _to_percentage(max(property_total - property_occupied, 0), property_total)
            total_units += property_total
            occupied_units += property_occupied

            rows.append(
                {
                    "id": property_obj.id,
                    "name": property_obj.name,
                    "address": _property_address(property_obj),
                    "total_units": property_total,
                    "occupied_units": property_occupied,
                    "vacancy_rate": property_vacancy_rate,
                    "units": units_payload,
                }
            )

        return Response(
            {
                "properties": rows,
                "portfolio_summary": {
                    "total_properties": len(rows),
                    "total_units": total_units,
                    "occupied_units": occupied_units,
                    "overall_vacancy_rate": _to_percentage(max(total_units - occupied_units, 0), total_units),
                },
            }
        )


class OwnerFinancialsView(APIView):
    permission_classes = [IsAuthenticated, IsLandlordOrOwner]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        property_id = _coerce_int(request.query_params.get("property_id"))
        date_from = _parse_date_value(request.query_params.get("date_from")) or date(timezone.now().year, 1, 1)
        date_to = _parse_date_value(request.query_params.get("date_to")) or timezone.now().date()

        if date_to < date_from:
            return Response(
                {"detail": "date_to must be on or after date_from."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        properties = Property.objects.filter(organization=organization).order_by("name", "id")
        if property_id:
            properties = properties.filter(id=property_id)
            if not properties.exists():
                return Response({"property_id": "Property not found."}, status=status.HTTP_404_NOT_FOUND)

        summary_payload = _build_pnl_report_data(
            organization=organization,
            date_from=date_from,
            date_to=date_to,
            property_id=property_id,
        )
        properties_payload = []
        for property_obj in properties:
            property_payload = _build_pnl_report_data(
                organization=organization,
                date_from=date_from,
                date_to=date_to,
                property_id=property_obj.id,
            )
            property_payload["property_name"] = property_obj.name
            properties_payload.append(property_payload)

        return Response(
            {
                "date_from": str(date_from),
                "date_to": str(date_to),
                "property_id": property_id,
                "summary": summary_payload,
                "properties": properties_payload,
            }
        )


class OwnerStatementsView(APIView):
    permission_classes = [IsAuthenticated, IsLandlordOrOwner]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        property_id = _coerce_int(request.query_params.get("property_id"))
        date_from = _parse_date_value(request.query_params.get("date_from"))
        date_to = _parse_date_value(request.query_params.get("date_to"))

        queryset = _build_owner_statement_queryset(
            organization=organization,
            date_from=date_from,
            date_to=date_to,
            property_id=property_id,
        ).order_by("-period_end", "-generated_at", "-id")
        payload = OwnerStatementSerializer(queryset, many=True).data
        return Response({"statements": payload})


class OwnerDocumentsView(APIView):
    permission_classes = [IsAuthenticated, IsLandlordOrOwner]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        property_id = _coerce_int(request.query_params.get("property_id"))
        document_type = request.query_params.get("document_type")

        queryset = Document.objects.filter(
            organization=organization,
            is_template=False,
        ).select_related(
            "uploaded_by",
            "property",
            "unit",
            "tenant",
            "lease",
            "lease__unit",
            "lease__unit__property",
        )
        queryset = queryset.filter(
            Q(property__organization=organization)
            | Q(unit__property__organization=organization)
            | Q(lease__unit__property__organization=organization)
        ).distinct()

        if property_id:
            queryset = queryset.filter(
                Q(property_id=property_id)
                | Q(unit__property_id=property_id)
                | Q(lease__unit__property_id=property_id)
            )
        if document_type:
            queryset = queryset.filter(document_type=document_type)

        payload = DocumentSerializer(queryset.order_by("-created_at"), many=True, context={"request": request}).data
        return Response({"documents": payload})
