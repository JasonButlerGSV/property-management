from datetime import date
from decimal import Decimal

from django.core.exceptions import ValidationError as DjangoValidationError

from rest_framework import status
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from .mixins import OrganizationQuerySetMixin, resolve_request_organization
from .accounting_periods import PeriodLockedError
from .models import Lease, SecurityDepositDisposition, SecurityDepositLedger
from .permissions import CanAccessAccounting, IsManagerOrAbove
from .serializers import (
    SecurityDepositDispositionLineSerializer,
    SecurityDepositDispositionSerializer,
    SecurityDepositLedgerSerializer,
    SecurityDepositReceiveSerializer,
    SecurityDepositReturnSerializer,
)
from .security_deposits import (
    check_overdue_dispositions,
    finalize_disposition,
    receive_security_deposit,
    return_security_deposit,
)
from .accounting_views import EnterpriseAccountingRequiredMixin, _parse_date_value
from .serializers import JournalEntrySerializer


class SecurityDepositLedgerViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ReadOnlyModelViewSet,
):
    queryset = SecurityDepositLedger.objects.select_related(
        "lease",
        "lease__tenant",
        "lease__unit",
        "lease__unit__property",
        "journal_entry",
        "created_by",
    )
    serializer_class = SecurityDepositLedgerSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        queryset = super().get_queryset()
        params = self.request.query_params
        lease_id = params.get("lease_id")
        property_id = params.get("property_id")
        entry_type = params.get("entry_type")
        date_from = params.get("from")
        date_to = params.get("to")

        if lease_id:
            try:
                queryset = queryset.filter(lease_id=int(lease_id))
            except (TypeError, ValueError):
                queryset = queryset.none()
        if property_id:
            try:
                queryset = queryset.filter(lease__unit__property_id=int(property_id))
            except (TypeError, ValueError):
                queryset = queryset.none()
        if entry_type:
            queryset = queryset.filter(entry_type=entry_type)
        if date_from:
            parsed_date_from = _parse_date_value(date_from)
            if parsed_date_from is None:
                return queryset.none()
            queryset = queryset.filter(date__gte=parsed_date_from)
        if date_to:
            parsed_date_to = _parse_date_value(date_to)
            if parsed_date_to is None:
                return queryset.none()
            queryset = queryset.filter(date__lte=parsed_date_to)
        return queryset.order_by("-date", "-created_at", "-id")

    @action(detail=False, methods=["post"], url_path="receive")
    def receive(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            raise PermissionDenied("No organization assigned.")
        serializer = SecurityDepositReceiveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = serializer.validated_data

        lease_id = payload["lease_id"]
        try:
            lease = organization.leases.get(id=lease_id)
        except Lease.DoesNotExist:
            return Response({"detail": "Invalid lease_id."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            result = receive_security_deposit(
                organization=organization,
                lease=lease,
                amount=payload["amount"],
                entry_date=payload["entry_date"],
                source_id=payload["source_id"],
                user=request.user,
                source_type=payload.get("source_type") or "security_deposit_receipt",
                description=payload.get("description", ""),
            )
        except DjangoValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "ledger_entries": SecurityDepositLedgerSerializer(result["ledger_entries"], many=True).data,
                "journal_entry": JournalEntrySerializer(result["journal_entry"]).data,
                "running_balance": result["running_balance"],
            },
            status=status.HTTP_201_CREATED if not result.get("already_exists") else status.HTTP_200_OK,
        )

    @action(detail=False, methods=["post"], url_path="return")
    def return_(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            raise PermissionDenied("No organization assigned.")
        serializer = SecurityDepositReturnSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payload = serializer.validated_data

        lease_id = payload["lease_id"]
        try:
            lease = organization.leases.get(id=lease_id)
        except Lease.DoesNotExist:
            return Response({"detail": "Invalid lease_id."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            result = return_security_deposit(
                organization=organization,
                lease=lease,
                return_amount=payload["return_amount"],
                rent_deduction=payload.get("rent_deduction", 0),
                damage_deduction=payload.get("damage_deduction", 0),
                other_deduction=payload.get("other_deduction", 0),
                entry_date=payload["entry_date"],
                source_id=payload["source_id"],
                user=request.user,
                source_type=payload.get("source_type") or "security_deposit_return",
                description=payload.get("description", ""),
            )
        except DjangoValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "journal_entry": JournalEntrySerializer(result["journal_entry"]).data,
                "ledger_entries": SecurityDepositLedgerSerializer(result["ledger_entries"], many=True).data,
                "running_balance": result["running_balance"],
            },
            status=status.HTTP_201_CREATED if not result.get("already_exists") else status.HTTP_200_OK,
        )

    @action(detail=False, methods=["get"], url_path="summary")
    def summary(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        as_of_raw = request.query_params.get("as_of")
        as_of = _parse_date_value(as_of_raw) if as_of_raw else date.today()
        if as_of_raw and as_of is None:
            return Response({"detail": "Invalid as_of date. Use YYYY-MM-DD."}, status=status.HTTP_400_BAD_REQUEST)

        entries = (
            SecurityDepositLedger.objects.filter(organization=organization, date__lte=as_of)
            .select_related("lease", "lease__tenant", "lease__unit", "lease__unit__property")
            .order_by("lease_id", "date", "id")
        )

        latest_by_lease = {}
        for entry in entries:
            latest_by_lease[entry.lease_id] = entry

        rows = []
        total_held = Decimal("0.00")
        positive_lease_count = 0
        for lease_entry in latest_by_lease.values():
            balance = lease_entry.balance
            if balance > 0:
                positive_lease_count += 1
                total_held += balance
            tenant = getattr(lease_entry.lease, "tenant", None)
            unit = getattr(lease_entry.lease, "unit", None)
            rows.append(
                {
                    "lease_id": lease_entry.lease_id,
                    "tenant_name": (f"{tenant.first_name} {tenant.last_name}".strip()) if tenant else "",
                    "property_name": unit.property.name if unit and unit.property_id else "",
                    "unit_number": unit.unit_number if unit else "",
                    "balance": lease_entry.balance,
                    "as_of": str(as_of),
                    "ledger_entry_id": lease_entry.id,
                }
            )

        return Response(
            {
                "as_of": str(as_of),
                "rows": rows,
                "summary": {
                    "lease_count": len(latest_by_lease),
                    "total_held": total_held,
                    "positive_lease_count": positive_lease_count,
                },
            },
            status=status.HTTP_200_OK,
        )


class SecurityDepositDispositionViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ReadOnlyModelViewSet,
):
    queryset = (
        SecurityDepositDisposition.objects.select_related(
            "lease",
            "lease__tenant",
            "lease__unit",
            "lease__unit__property",
            "organization",
            "journal_entry",
        )
        .prefetch_related("lines")
        .all()
    )
    serializer_class = SecurityDepositDispositionSerializer
    permission_classes = [CanAccessAccounting, IsManagerOrAbove]

    def get_queryset(self):
        queryset = super().get_queryset()
        organization = resolve_request_organization(self.request)
        if not organization:
            return queryset.none()
        return queryset.filter(organization=organization)

    @action(detail=False, methods=["get"], url_path="overdue")
    def overdue(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        dispositions = check_overdue_dispositions(organization)
        serializer = self.get_serializer(dispositions, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="add-deduction")
    def add_deduction(self, request, pk=None):
        disposition = self.get_object()
        if disposition.status not in {SecurityDepositDisposition.STATUS_DRAFT, SecurityDepositDisposition.STATUS_PENDING_APPROVAL}:
            return Response(
                {"detail": "Cannot add deductions unless disposition is in draft or pending approval."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = SecurityDepositDispositionLineSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(disposition=disposition)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="finalize")
    def finalize(self, request, pk=None):
        disposition = self.get_object()
        posting_date_raw = request.data.get("posting_date")
        posting_date = _parse_date_value(posting_date_raw) if posting_date_raw else None
        if posting_date_raw is not None and posting_date is None:
            return Response({"detail": "Invalid posting_date. Use YYYY-MM-DD."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            updated_disposition = finalize_disposition(disposition, posting_date=posting_date)
        except PeriodLockedError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except DjangoValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        serializer = self.get_serializer(updated_disposition)
        return Response(serializer.data, status=status.HTTP_200_OK)
