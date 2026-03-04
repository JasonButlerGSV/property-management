from datetime import date, datetime, timedelta
from collections import defaultdict
import csv
from decimal import Decimal, ROUND_HALF_UP
import hashlib
import io
import json
import logging

from django.conf import settings
from django.db import transaction as db_transaction
from django.db.models import Q, Sum, F, Case, When, Value, DecimalField, Max
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError, NotFound
from rest_framework.generics import GenericAPIView
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import (
    OrganizationQuerySetMixin,
    resolve_request_organization,
)
from .accounting_periods import ensure_period_open
from .models import (
    AccountingCategory,
    BankAccount,
    ImportedTransaction,
    ClassificationRule,
    BankReconciliation,
    ReconciliationMatch,
    TransactionImport,
    Lease,
    MaintenanceRequest,
    Organization,
    Payment,
    Property,
    RentLedgerEntry,
    Tenant,
    Transaction,
    JournalEntry,
    JournalEntryLine,
    Unit,
    Vendor,
)
from .permissions import (
    CanAccessAccounting,
    IsManagerOrAbove,
)
from .serializers import (
    AccountingCategorySerializer,
    TransactionSerializer,
    JournalEntrySerializer,
    JournalEntryLineSerializer,
    BankAccountSerializer,
    BankReconciliationSerializer,
    ReconciliationDetailSerializer,
    ReconciliationMatchSerializer,
    TransactionImportSerializer,
    ImportedTransactionSerializer,
    CSVColumnMappingSerializer,
    ClassificationRuleSerializer,
)
from .utils import (
    apply_classification_rules,
    auto_match_reconciliation,
)
from .accounting_views import (
    EnterpriseAccountingRequiredMixin,
    _resolve_chart_account,
    _create_posted_journal_entry,
    _validate_account_can_post,
    _period_is_locked,
    _normalize_journal_lines,
    _posted_line_queryset,
    _to_decimal,
    _format_money,
    _parse_date_value,
    _coerce_int,
)

try:
    from plaid import ApiClient, Configuration, Environment
    from plaid.api import plaid_api
    from plaid.model.accounts_get_request import AccountsGetRequest
    from plaid.model.country_code import CountryCode
    from plaid.model.institutions_get_by_id_request import InstitutionsGetByIdRequest
    from plaid.model.item_get_request import ItemGetRequest
    from plaid.model.item_public_token_exchange_request import ItemPublicTokenExchangeRequest
    from plaid.model.link_token_create_request import LinkTokenCreateRequest
    from plaid.model.link_token_create_request_user import LinkTokenCreateRequestUser
    from plaid.model.products import Products
    from plaid.model.transactions_get_request import TransactionsGetRequest
    from plaid.model.transactions_get_request_options import TransactionsGetRequestOptions
except ImportError:
    ApiClient = None
    Configuration = None
    Environment = None
    plaid_api = None
    AccountsGetRequest = None
    CountryCode = None
    InstitutionsGetByIdRequest = None
    ItemGetRequest = None
    ItemPublicTokenExchangeRequest = None
    LinkTokenCreateRequest = None
    LinkTokenCreateRequestUser = None
    Products = None
    TransactionsGetRequest = None
    TransactionsGetRequestOptions = None


def _parse_csv_date(value):
    if value is None:
        return None
    if isinstance(value, date):
        return value
    normalized = str(value).strip()
    if not normalized:
        return None
    normalized = normalized.lstrip("\ufeff")

    try:
        return date.fromisoformat(normalized)
    except ValueError:
        pass

    parse_formats = [
        "%Y-%m-%d",
        "%m/%d/%Y",
        "%m/%d/%y",
        "%m-%d-%Y",
        "%m-%d-%y",
        "%Y/%m/%d",
    ]
    for fmt in parse_formats:
        try:
            return datetime.strptime(normalized, fmt).date()
        except (TypeError, ValueError):
            pass
    try:
        from dateutil import parser as _dateutil_parser  # type: ignore

        return _dateutil_parser.parse(normalized).date()
    except Exception:
        return None


def _parse_amount_value(value):
    if value is None:
        return None
    raw = str(value).strip()
    if not raw:
        return None

    raw = raw.strip()
    if not raw:
        return None

    negative = raw.startswith("(") and raw.endswith(")")
    if negative:
        raw = raw[1:-1].strip()
    raw = raw.replace("$", "").replace(",", "").strip()
    if not raw:
        return None
    try:
        amount = Decimal(raw)
    except (ArithmeticError, ValueError):
        return None
    if negative:
        amount = -amount
    return amount


def _parse_csv_bytes(raw_bytes):
    if raw_bytes is None:
        return ""
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            text = raw_bytes.decode(encoding)
            return text.lstrip("\ufeff")
        except (UnicodeDecodeError, AttributeError):
            continue
    return raw_bytes.decode("utf-8", errors="ignore").lstrip("\ufeff")


CSV_IMPORT_TYPE_PROPERTIES = "properties"
CSV_IMPORT_TYPE_TENANTS = "tenants"
CSV_IMPORT_TYPE_LEASES = "leases"
CSV_IMPORT_TYPE_PAYMENTS = "payments"
CSV_IMPORT_TYPES = {
    CSV_IMPORT_TYPE_PROPERTIES,
    CSV_IMPORT_TYPE_TENANTS,
    CSV_IMPORT_TYPE_LEASES,
    CSV_IMPORT_TYPE_PAYMENTS,
}

CSV_IMPORT_FIELDS = {
    CSV_IMPORT_TYPE_PROPERTIES: ["name", "address", "city", "state", "zip", "type"],
    CSV_IMPORT_TYPE_TENANTS: ["first_name", "last_name", "email", "phone", "unit"],
    CSV_IMPORT_TYPE_LEASES: ["tenant", "unit", "start_date", "end_date", "rent_amount"],
    CSV_IMPORT_TYPE_PAYMENTS: ["tenant", "amount", "date", "status"],
}

CSV_IMPORT_FIELD_ALIASES = {
    CSV_IMPORT_TYPE_PROPERTIES: {
        "name": ["name", "property_name", "property"],
        "address": ["address", "address_line1", "street", "street_address"],
        "city": ["city"],
        "state": ["state", "province"],
        "zip": ["zip", "zip_code", "zipcode", "postal_code", "postalcode"],
        "type": ["type", "property_type"],
    },
    CSV_IMPORT_TYPE_TENANTS: {
        "first_name": ["first_name", "firstname", "first"],
        "last_name": ["last_name", "lastname", "last"],
        "email": ["email", "tenant_email"],
        "phone": ["phone", "phone_number", "mobile"],
        "unit": ["unit", "unit_number", "unitnumber"],
    },
    CSV_IMPORT_TYPE_LEASES: {
        "tenant": ["tenant", "tenant_email", "email"],
        "unit": ["unit", "unit_number", "unitnumber"],
        "start_date": ["start_date", "start", "lease_start", "lease_start_date"],
        "end_date": ["end_date", "end", "lease_end", "lease_end_date"],
        "rent_amount": ["rent_amount", "monthly_rent", "rent", "amount"],
    },
    CSV_IMPORT_TYPE_PAYMENTS: {
        "tenant": ["tenant", "tenant_email", "email"],
        "amount": ["amount", "payment_amount"],
        "date": ["date", "payment_date"],
        "status": ["status", "payment_status"],
    },
}


def _normalize_csv_key(value):
    text = str(value or "").strip().lstrip("\ufeff").lower()
    return "".join(ch for ch in text if ch.isalnum())


def _iter_csv_rows(upload_file):
    raw_text = _parse_csv_bytes(upload_file.read())
    if not raw_text:
        return [], []
    reader = csv.reader(io.StringIO(raw_text))
    rows = list(reader)
    if not rows:
        return [], []

    headers = [str(header or "").strip().lstrip("\ufeff") for header in rows[0]]
    if not any(headers):
        return [], []

    data_rows = []
    for row in rows[1:]:
        normalized = [str(cell or "").strip() for cell in row]
        if not any(normalized):
            continue
        data_rows.append(normalized)
    return headers, data_rows


def _row_to_header_mapping(headers, row):
    padded = list(row) + ([""] * max(0, len(headers) - len(row)))
    mapping = {}
    for idx, header in enumerate(headers):
        mapping[header] = padded[idx] if idx < len(padded) else ""
    return mapping


def _parse_column_mapping_payload(raw_mapping):
    if isinstance(raw_mapping, dict):
        payload = raw_mapping
    else:
        raw = str(raw_mapping or "").strip()
        if not raw:
            return {}
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            return {}
        if not isinstance(payload, dict):
            return {}

    cleaned = {}
    for csv_column, model_field in payload.items():
        csv_name = str(csv_column or "").strip().lstrip("\ufeff")
        field_name = str(model_field or "").strip()
        if csv_name and field_name:
            cleaned[csv_name] = field_name
    return cleaned


def _resolve_csv_mapping(import_type, headers, column_mapping):
    expected_fields = CSV_IMPORT_FIELDS[import_type]
    aliases = CSV_IMPORT_FIELD_ALIASES.get(import_type, {})
    normalized_headers = {_normalize_csv_key(header): header for header in headers}
    resolved = {}

    # Preferred payload format: { "<csv_column>": "<model_field>" }
    for csv_column, model_field in column_mapping.items():
        if model_field in expected_fields and csv_column in headers:
            resolved[model_field] = csv_column

    # Backward-compatible fallback: { "<model_field>": "<csv_column>" }
    for model_field, csv_column in column_mapping.items():
        if model_field in expected_fields and csv_column in headers and model_field not in resolved:
            resolved[model_field] = csv_column

    for field in expected_fields:
        if field in resolved:
            continue
        if field in headers:
            resolved[field] = field
            continue

        normalized_field = _normalize_csv_key(field)
        if normalized_field in normalized_headers:
            resolved[field] = normalized_headers[normalized_field]
            continue

        for alias in aliases.get(field, []):
            alias_key = _normalize_csv_key(alias)
            if alias_key in normalized_headers:
                resolved[field] = normalized_headers[alias_key]
                break

    return resolved


def _resolve_unit_by_number(organization, unit_number):
    raw_value = str(unit_number or "").strip()
    if not raw_value:
        raise ValueError("Unit is required.")
    matches = list(
        Unit.objects.filter(organization=organization, unit_number__iexact=raw_value)
        .select_related("property")
        .order_by("id")[:2]
    )
    if not matches:
        raise ValueError("Unit not found.")
    if len(matches) > 1:
        raise ValueError("Multiple units found for unit number.")
    return matches[0]


def _resolve_tenant_by_email(organization, email):
    raw_value = str(email or "").strip().lower()
    if not raw_value:
        raise ValueError("Tenant email is required.")
    matches = list(
        Tenant.objects.filter(organization=organization, email__iexact=raw_value)
        .order_by("id")[:2]
    )
    if not matches:
        raise ValueError("Tenant not found.")
    if len(matches) > 1:
        raise ValueError("Multiple tenants found for email.")
    return matches[0]


def _normalize_property_type(value):
    normalized = str(value or "").strip().lower().replace("-", "_").replace(" ", "_")
    if normalized in {"residential", "res", "residential_property", "house", "single_family", "single-family", "singlefamily"}:
        return Property.PROPERTY_TYPE_SINGLE_FAMILY
    if normalized in {
        "commercial",
        "comm",
        "commercial_property",
        "office",
        "retail",
        "business",
        Property.PROPERTY_TYPE_COMMERCIAL,
    }:
        return Property.PROPERTY_TYPE_COMMERCIAL
    if normalized in {Property.PROPERTY_TYPE_SINGLE_FAMILY, "single", "detached", "rowhouse"}:
        return Property.PROPERTY_TYPE_SINGLE_FAMILY
    if normalized in {Property.PROPERTY_TYPE_MULTIFAMILY, "multi_family", "multifamily", "multi-family", "apartment"}:
        return Property.PROPERTY_TYPE_MULTIFAMILY
    if normalized in {Property.PROPERTY_TYPE_MIXED_USE, "mixed_use", "mixed_use_property", "mixed", "mixed-use"}:
        return Property.PROPERTY_TYPE_MIXED_USE
    if normalized in {Property.PROPERTY_TYPE_INDUSTRIAL, "industrial", "warehouse", "industrial_property"}:
        return Property.PROPERTY_TYPE_INDUSTRIAL
    if normalized in {Property.PROPERTY_TYPE_SELF_STORAGE, "self_storage", "selfstorage", "storage"}:
        return Property.PROPERTY_TYPE_SELF_STORAGE
    if normalized in {Property.PROPERTY_TYPE_SHORT_TERM_RENTAL, "short_term_rental", "short-term-rental", "shortterm", "airbnb"}:
        return Property.PROPERTY_TYPE_SHORT_TERM_RENTAL
    if normalized in {Property.PROPERTY_TYPE_HOA_CONDO, "hoa_condo", "hoa", "hoa_condominium"}:
        return Property.PROPERTY_TYPE_HOA_CONDO
    return None


def _normalize_payment_status(value):
    normalized = str(value or "").strip().lower().replace("-", "_").replace(" ", "_")
    if normalized in {Payment.STATUS_PENDING, "processing", "in_progress"}:
        return Payment.STATUS_PENDING
    if normalized in {Payment.STATUS_COMPLETED, "paid", "succeeded", "success"}:
        return Payment.STATUS_COMPLETED
    if normalized in {Payment.STATUS_FAILED, "declined", "error"}:
        return Payment.STATUS_FAILED
    if normalized in {Payment.STATUS_REFUNDED, "refund"}:
        return Payment.STATUS_REFUNDED
    return None


def _create_import_record(import_type, organization, values):
    if import_type == CSV_IMPORT_TYPE_PROPERTIES:
        property_type = _normalize_property_type(values.get("type"))
        if not property_type:
            raise ValueError("Invalid property type.")

        name = str(values.get("name") or "").strip()
        address = str(values.get("address") or "").strip()
        city = str(values.get("city") or "").strip()
        state = str(values.get("state") or "").strip()
        zip_code = str(values.get("zip") or "").strip()
        if not all([name, address, city, state, zip_code]):
            raise ValueError("Missing required property fields.")

        Property.objects.create(
            organization=organization,
            name=name,
            address_line1=address,
            city=city,
            state=state,
            zip_code=zip_code,
            property_type=property_type,
        )
        return

    if import_type == CSV_IMPORT_TYPE_TENANTS:
        unit_number = values.get("unit")
        _resolve_unit_by_number(organization, unit_number)

        first_name = str(values.get("first_name") or "").strip()
        last_name = str(values.get("last_name") or "").strip()
        email = str(values.get("email") or "").strip().lower()
        phone = str(values.get("phone") or "").strip()
        if not all([first_name, last_name, email, phone]):
            raise ValueError("Missing required tenant fields.")

        Tenant.objects.create(
            organization=organization,
            first_name=first_name,
            last_name=last_name,
            email=email,
            phone=phone,
        )
        return

    if import_type == CSV_IMPORT_TYPE_LEASES:
        tenant = _resolve_tenant_by_email(organization, values.get("tenant"))
        unit = _resolve_unit_by_number(organization, values.get("unit"))
        start_date = _parse_csv_date(values.get("start_date"))
        end_date = _parse_csv_date(values.get("end_date"))
        rent_amount = _parse_amount_value(values.get("rent_amount"))
        if not start_date or not end_date:
            raise ValueError("Invalid lease start/end date.")
        if end_date < start_date:
            raise ValueError("Lease end date cannot be before start date.")
        if rent_amount is None or rent_amount < 0:
            raise ValueError("Invalid rent amount.")

        Lease.objects.create(
            organization=organization,
            tenant=tenant,
            unit=unit,
            start_date=start_date,
            end_date=end_date,
            monthly_rent=rent_amount.quantize(Decimal("0.01")),
            security_deposit=Decimal("0.00"),
        )
        return

    if import_type == CSV_IMPORT_TYPE_PAYMENTS:
        tenant = _resolve_tenant_by_email(organization, values.get("tenant"))
        amount = _parse_amount_value(values.get("amount"))
        payment_date = _parse_csv_date(values.get("date"))
        payment_status = _normalize_payment_status(values.get("status"))
        if amount is None:
            raise ValueError("Invalid payment amount.")
        if not payment_date:
            raise ValueError("Invalid payment date.")
        if not payment_status:
            raise ValueError("Invalid payment status.")

        lease = (
            Lease.objects.filter(organization=organization, tenant=tenant, is_active=True)
            .order_by("-start_date", "-id")
            .first()
        ) or (
            Lease.objects.filter(organization=organization, tenant=tenant)
            .order_by("-start_date", "-id")
            .first()
        )
        if not lease:
            raise ValueError("Active lease not found for tenant.")

        Payment.objects.create(
            organization=organization,
            lease=lease,
            amount=amount.quantize(Decimal("0.01")),
            payment_date=payment_date,
            payment_method=Payment.PAYMENT_METHOD_BANK_TRANSFER,
            status=payment_status,
            notes="Imported via CSV",
        )
        return

    raise ValueError("Unsupported import type.")



class _ImportPagination(PageNumberPagination):
    page_size = 100


def _normalize_mapping_row(row):
    return {
        str(k or "").strip().lstrip("\ufeff"): ("" if v is None else str(v).strip())
        for k, v in (row or {}).items()
    }


def _load_import_rows(transaction_import):
    mapping_payload = (
        transaction_import.column_mapping if isinstance(transaction_import.column_mapping, dict) else {}
    )
    rows = mapping_payload.get("rows")
    return rows if isinstance(rows, list) else []


logger = logging.getLogger(__name__)

PLAN_CONFIG = {
    "basic": {
        "name": "Basic",
        "price_monthly": 0,
        "price_yearly": 0,
        "per_user": False,
        "max_units": 10,
        "max_staff_users": 3,
        "max_agents": 6,
        "ai_token_budget": 0,
        "ai_unlimited": True,
        "ai_overage_rate": 0,
        "includes_accounting": False,
        "features": [
            "Payment processing with convenience fees",
            "Tenant screening ($35/check)",
            "Unlimited AI chat & scanning",
            "Up to 10 units",
            "Up to 3 staff users",
            "6 default agent channels",
        ],
    },
    "pro": {
        "name": "Pro",
        "price_monthly": 49,
        "price_yearly": 470,
        "per_user": True,
        "max_units": 99999,
        "max_staff_users": 99999,
        "max_agents": 99999,
        "ai_token_budget": 500000,
        "ai_unlimited": False,
        "ai_overage_rate": 0.01,
        "includes_accounting": False,
        "stripe_monthly_price_id": os.environ.get("STRIPE_PRO_MONTHLY_PRICE_ID", ""),
        "stripe_yearly_price_id": os.environ.get("STRIPE_PRO_YEARLY_PRICE_ID", ""),
        "features": [
            "Everything in Basic",
            "Unlimited units",
            "Unlimited staff users (billed per user)",
            "Unlimited custom agent channels",
            "500K AI tokens/mo included",
            "$0.01/1K token overage",
            "Full operations suite",
        ],
    },
    "enterprise": {
        "name": "Enterprise",
        "price_monthly": 99,
        "price_yearly": 950,
        "per_user": True,
        "max_units": 99999,
        "max_staff_users": 99999,
        "max_agents": 99999,
        "ai_token_budget": 2000000,
        "ai_unlimited": False,
        "ai_overage_rate": 0.008,
        "includes_accounting": True,
        "stripe_monthly_price_id": os.environ.get("STRIPE_ENT_MONTHLY_PRICE_ID", ""),
        "stripe_yearly_price_id": os.environ.get("STRIPE_ENT_YEARLY_PRICE_ID", ""),
        "features": [
            "Everything in Pro",
            (
                "Full accounting suite (double-entry, P&L, balance sheet, owner statements)"
            ),
            "2M AI tokens/mo included",
            "$0.008/1K token overage",
            "Data export",
            "Priority support",
        ],
    },
}



class TransactionImportViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = TransactionImport.objects.all()
    serializer_class = TransactionImportSerializer
    permission_classes = [CanAccessAccounting]
    pagination_class = _ImportPagination

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        if not organization:
            return TransactionImport.objects.none()
        return TransactionImport.objects.filter(organization=organization).order_by("-uploaded_at")

    def create(self, request, *args, **kwargs):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        upload_file = request.FILES.get("file")
        if not upload_file:
            return Response({"file": "A CSV file is required."}, status=status.HTTP_400_BAD_REQUEST)

        filename = getattr(upload_file, "name", "import.csv")
        if not str(filename).lower().endswith(".csv"):
            return Response({"file": "Only CSV files are supported."}, status=status.HTTP_400_BAD_REQUEST)

        raw_text = _parse_csv_bytes(upload_file.read())
        if not raw_text:
            return Response({"file": "Unable to read CSV file."}, status=status.HTTP_400_BAD_REQUEST)

        reader = csv.DictReader(io.StringIO(raw_text))
        if not reader.fieldnames:
            return Response({"file": "CSV must contain a header row."}, status=status.HTTP_400_BAD_REQUEST)

        headers = [str(h or "").strip().lstrip("\ufeff") for h in reader.fieldnames]
        imported_rows = []
        for row in reader:
            normalized = _normalize_mapping_row(row)
            if any(v for v in normalized.values()):
                imported_rows.append(normalized)

        import_record = TransactionImport.objects.create(
            organization=organization,
            uploaded_by=request.user,
            filename=filename,
            status=TransactionImport.STATUS_PENDING,
            row_count=len(imported_rows),
            column_mapping={"headers": headers, "rows": imported_rows},
        )

        return Response(
            {
                "import": TransactionImportSerializer(import_record).data,
                "detected_headers": headers,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], url_path="confirm-mapping")
    def confirm_mapping(self, request, pk=None):
        instance = self.get_object()
        mapping_serializer = CSVColumnMappingSerializer(data=request.data)
        mapping_serializer.is_valid(raise_exception=True)

        mapping = mapping_serializer.validated_data
        organization = instance.organization

        rows = _load_import_rows(instance)
        if not rows:
            return Response({"detail": "No import rows found."}, status=status.HTTP_400_BAD_REQUEST)

        date_col = mapping["date_column"]
        description_col = mapping["description_column"]
        amount_col = mapping["amount_column"]
        reference_col = mapping.get("reference_column") or ""

        created_count = 0
        duplicate_count = 0
        skipped_count = 0
        auto_classified_count = 0
        auto_classified_ids = []

        with db_transaction.atomic():
            ImportedTransaction.objects.filter(transaction_import=instance).delete()

            for raw_row in rows:
                raw_date = raw_row.get(date_col)
                raw_description = (raw_row.get(description_col) or "").strip()
                raw_amount = raw_row.get(amount_col)
                raw_reference = (
                    (raw_row.get(reference_col) or "").strip() if reference_col else ""
                )

                parsed_date = _parse_csv_date(raw_date)
                parsed_amount = _parse_amount_value(raw_amount)
                if not raw_description:
                    logger.info(
                        "Import row skipped for import_id=%s: reason=missing_description date=%r amount=%r desc=%r",
                        instance.id,
                        raw_date,
                        raw_amount,
                        raw_description,
                    )
                    skipped_count += 1
                    continue

                if parsed_date is None:
                    logger.info(
                        "Import row skipped for import_id=%s: reason=invalid_date date=%r amount=%r desc=%r",
                        instance.id,
                        raw_date,
                        raw_amount,
                        raw_description,
                    )
                    skipped_count += 1
                    continue

                if parsed_amount is None:
                    logger.info(
                        "Import row skipped for import_id=%s: reason=invalid_amount date=%r amount=%r desc=%r",
                        instance.id,
                        raw_date,
                        raw_amount,
                        raw_description,
                    )
                    skipped_count += 1
                    continue

                logger.debug(
                    "Import row parsed for import_id=%s: date=%r amount=%r desc=%r",
                    instance.id,
                    raw_date,
                    raw_amount,
                    raw_description,
                )

                txn_hash = TransactionImport.compute_hash(
                    organization.id,
                    parsed_date,
                    parsed_amount,
                    raw_description,
                )
                duplicate = ImportedTransaction.objects.filter(
                    organization=organization,
                    transaction_hash=txn_hash,
                ).exists()
                if duplicate:
                    duplicate_count += 1

                ImportedTransaction.objects.create(
                    transaction_import=instance,
                    organization=organization,
                    date=parsed_date,
                    description=raw_description,
                    amount=parsed_amount,
                    reference=raw_reference,
                    status=ImportedTransaction.STATUS_PENDING,
                    is_duplicate=duplicate,
                    transaction_hash=txn_hash,
                )
                created_count += 1

            auto_classified_count, auto_classified_ids = apply_classification_rules(
                organization,
                ImportedTransaction.objects.filter(transaction_import=instance),
            )
            instance.status = TransactionImport.STATUS_MAPPED
            instance.column_mapping = {
                **(instance.column_mapping if isinstance(instance.column_mapping, dict) else {}),
                "confirmed_mapping": {
                    "date_column": date_col,
                    "description_column": description_col,
                    "amount_column": amount_col,
                    "reference_column": reference_col,
                },
                "auto_classified_ids": auto_classified_ids,
            }
            instance.row_count = created_count
            instance.save(update_fields=["status", "column_mapping", "row_count"])

        return Response(
            {
                "import": TransactionImportSerializer(instance).data,
                "parsed": created_count,
                "created": created_count,
                "skipped": skipped_count,
                "duplicates": duplicate_count,
                "auto_classified": auto_classified_count,
                "auto_classified_ids": auto_classified_ids,
                "status": instance.status,
            },
            status=status.HTTP_201_CREATED,
        )

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        transactions = ImportedTransaction.objects.filter(
            transaction_import=instance
        ).order_by("id")
        serializer = self.get_serializer(instance)

        if self.paginator:
            page = self.paginator.paginate_queryset(transactions, request)
            tx_data = ImportedTransactionSerializer(page, many=True).data
            pagination = self.paginator.get_paginated_response(tx_data).data
            pagination["import"] = serializer.data
            pagination["transactions"] = tx_data
            return Response(pagination)

        return Response(
            {
                "import": serializer.data,
                "transactions": ImportedTransactionSerializer(transactions, many=True).data,
            }
        )

    @action(detail=True, methods=["post"], url_path="book")
    def book(self, request, pk=None):
        instance = self.get_object()
        organization = instance.organization

        rows = ImportedTransaction.objects.filter(
            transaction_import=instance,
            status=ImportedTransaction.STATUS_APPROVED,
            journal_entry__isnull=True,
        ).select_related("category")
        if not rows.exists():
            return Response({"detail": "No approved rows to book."}, status=status.HTTP_400_BAD_REQUEST)

        cash_account = _cash_account_for_organization(organization)
        if not cash_account:
            return Response({"detail": "Cash account not configured."}, status=status.HTTP_400_BAD_REQUEST)

        booked = 0
        skipped = 0
        total = Decimal("0.00")
        skipped_rows = []

        with db_transaction.atomic():
            for row in rows:
                amount = row.amount
                if amount is None or amount == 0:
                    skipped += 1
                    skipped_rows.append(row.id)
                    continue
                if not row.category or row.category.is_header or not row.category.is_active:
                    skipped += 1
                    skipped_rows.append(row.id)
                    continue

                if amount > 0:
                    lines = [
                        {
                            "account_id": cash_account.id,
                            "debit_amount": amount,
                            "credit_amount": Decimal("0.00"),
                            "reference": row.reference,
                        },
                        {
                            "account_id": row.category.id,
                            "debit_amount": Decimal("0.00"),
                            "credit_amount": amount,
                            "reference": row.reference,
                        },
                    ]
                else:
                    abs_amount = abs(amount)
                    lines = [
                        {
                            "account_id": row.category.id,
                            "debit_amount": abs_amount,
                            "credit_amount": Decimal("0.00"),
                            "reference": row.reference,
                        },
                        {
                            "account_id": cash_account.id,
                            "debit_amount": Decimal("0.00"),
                            "credit_amount": abs_amount,
                            "reference": row.reference,
                        },
                    ]

                try:
                    journal_entry = _create_posted_journal_entry(
                        organization=organization,
                        entry_date=row.date,
                        memo=f"Import #{instance.id} row #{row.id}",
                        lines=lines,
                        user=request.user,
                        source_type="import",
                        source_id=row.id,
                        status=JournalEntry.STATUS_POSTED,
                    )
                except ValidationError:
                    skipped += 1
                    skipped_rows.append(row.id)
                    continue

                row.status = ImportedTransaction.STATUS_BOOKED
                row.journal_entry = journal_entry
                row.save(update_fields=["status", "journal_entry"])
                booked += 1
                total += row.amount

            instance.status = TransactionImport.STATUS_COMPLETED
            instance.save(update_fields=["status"])

        return Response(
            {
                "booked": booked,
                "total": _to_float(total),
                "skipped": skipped,
                "skipped_rows": skipped_rows,
            }
        )


class ImportedTransactionViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = ImportedTransaction.objects.all()
    serializer_class = ImportedTransactionSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        queryset = ImportedTransaction.objects.filter(transaction_import__organization=organization)
        if self.action == "list":
            import_id = self.request.query_params.get("import_id")
            if not import_id:
                return queryset.none()
            queryset = queryset.filter(transaction_import_id=import_id)
        return queryset.order_by("-id")

    def partial_update(self, request, *args, **kwargs):
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @action(detail=False, methods=["post"], url_path="bulk-approve")
    def bulk_approve(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        ids = request.data.get("ids")
        category_id = request.data.get("category")
        if not ids or not isinstance(ids, list):
            return Response({"ids": "A list of transaction ids is required."}, status=status.HTTP_400_BAD_REQUEST)

        queryset = ImportedTransaction.objects.filter(
            id__in=ids,
            transaction_import__organization=organization,
        )

        category = None
        if category_id not in (None, "", 0, "0"):
            category = _resolve_chart_account(organization, account_id=category_id)
            if not category or category.is_header:
                return Response({"category": "Invalid category."}, status=status.HTTP_400_BAD_REQUEST)

        approved_count = 0
        with db_transaction.atomic():
            for row in queryset:
                if category and not row.category_id:
                    row.category = category
                row.status = ImportedTransaction.STATUS_APPROVED
                row.save(update_fields=["category", "status"])
                approved_count += 1

        return Response({"approved": approved_count})


class BankReconciliationViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = BankReconciliation.objects.all()
    serializer_class = BankReconciliationSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        if not organization:
            return BankReconciliation.objects.none()
        return BankReconciliation.objects.filter(organization=organization).order_by("-created_at")

    def _bank_account_for_reconciliation(self, reconciliation):
        if not reconciliation.account_id:
            return None
        return reconciliation.account

    def _unmatched_bank_transactions(self, reconciliation):
        account = self._bank_account_for_reconciliation(reconciliation)
        if not account:
            return ImportedTransaction.objects.none()
        matched_ids = set(
            reconciliation.matches.exclude(imported_transaction_id__isnull=True).values_list(
                "imported_transaction_id", flat=True
            )
        )
        return (
            ImportedTransaction.objects.filter(
                organization=reconciliation.organization,
                status=ImportedTransaction.STATUS_BOOKED,
                date__gte=reconciliation.start_date,
                date__lte=reconciliation.end_date,
                journal_entry__lines__account=account,
            )
            .exclude(id__in=matched_ids)
            .distinct()
            .order_by("date", "id")
        )

    def _unmatched_book_entries(self, reconciliation):
        account = self._bank_account_for_reconciliation(reconciliation)
        if not account:
            return JournalEntryLine.objects.none()
        matched_ids = set(
            reconciliation.matches.exclude(journal_entry_line_id__isnull=True).values_list(
                "journal_entry_line_id", flat=True
            )
        )
        return (
            JournalEntryLine.objects.filter(
                organization=reconciliation.organization,
                account=account,
                journal_entry__status=JournalEntry.STATUS_POSTED,
                journal_entry__entry_date__gte=reconciliation.start_date,
                journal_entry__entry_date__lte=reconciliation.end_date,
            )
            .exclude(id__in=matched_ids)
            .order_by("journal_entry__entry_date", "id")
        )

    def _book_balance(self, reconciliation):
        lines = (
            JournalEntryLine.objects.filter(
                organization=reconciliation.organization,
                account=reconciliation.account,
                journal_entry__status=JournalEntry.STATUS_POSTED,
                journal_entry__entry_date__lte=reconciliation.end_date,
            )
            .aggregate(total_debits=Sum("debit_amount"), total_credits=Sum("credit_amount"))
        )
        debits = Decimal(lines["total_debits"] or 0)
        credits = Decimal(lines["total_credits"] or 0)
        if reconciliation.account.normal_balance == AccountingCategory.NORMAL_BALANCE_CREDIT:
            return credits - debits
        return debits - credits

    def _difference(self, reconciliation):
        return Decimal(reconciliation.statement_ending_balance) - self._book_balance(reconciliation)

    def _reconciliation_for_update(self, reconciliation_id):
        try:
            return self.get_queryset().select_for_update().get(pk=reconciliation_id)
        except BankReconciliation.DoesNotExist:
            raise NotFound("Reconciliation not found.")

    def _set_reconciliation_note(self, reconciliation, message):
        if not message:
            return
        message = str(message).strip()
        if not message:
            return
        if getattr(self.request, "user", None) and getattr(self.request.user, "username", None):
            message = f"{message} (by {self.request.user.username})"
        existing = (reconciliation.notes or "").strip()
        reconciliation.notes = message if not existing else f"{existing}\n{message}"
        reconciliation.save(update_fields=["notes"])

    def _reconciliation_summary_payload(self, reconciliation):
        unmatched_bank_count = self._unmatched_bank_transactions(reconciliation).count()
        unmatched_book_count = self._unmatched_book_entries(reconciliation).count()
        book_balance = self._book_balance(reconciliation)
        difference = self._difference(reconciliation)
        return {
            "matched_count": reconciliation.matches.count(),
            "unmatched_bank_count": unmatched_bank_count,
            "unmatched_book_count": unmatched_book_count,
            "book_balance": float(book_balance),
            "difference": float(difference),
        }

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("No organization assigned.")
        serializer.save(organization=organization, created_by=self.request.user)

    def create(self, request, *args, **kwargs):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        account = serializer.validated_data.get("account")
        if not account:
            return Response({"account": "This field is required."}, status=status.HTTP_400_BAD_REQUEST)
        if account.organization_id != organization.id:
            return Response({"account": "Invalid account for this organization."}, status=status.HTTP_400_BAD_REQUEST)
        if account.is_header:
            return Response({"account": "Header accounts cannot be reconciled."}, status=status.HTTP_400_BAD_REQUEST)
        if not account.account_type:
            return Response(
                {"account": "Account type is required for reconciliation."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if account.account_type.lower() != "asset":
            return Response(
                {"account": "Only asset accounts can be reconciled."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        start_date = serializer.validated_data.get("start_date")
        end_date = serializer.validated_data.get("end_date")
        if start_date and end_date and end_date < start_date:
            return Response(
                {"end_date": "End date must be greater than or equal to start date."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        overlap_exists = BankReconciliation.objects.filter(
            organization=organization,
            account=account,
            status=BankReconciliation.STATUS_IN_PROGRESS,
            start_date__lte=end_date,
            end_date__gte=start_date,
        ).exists()
        if overlap_exists:
            return Response(
                {"detail": "An open reconciliation already exists for this account in the selected date range."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        with db_transaction.atomic():
            reconciliation = serializer.save(
                organization=organization,
                created_by=request.user,
            )
            self._set_reconciliation_note(
                reconciliation,
                "Reconciliation started",
            )
            auto_matched = auto_match_reconciliation(reconciliation)
            if auto_matched:
                self._set_reconciliation_note(
                    reconciliation,
                    f"Auto-match completed: {auto_matched} transaction(s).",
                )

        data = BankReconciliationSerializer(reconciliation, context={"request": request}).data
        data["auto_matched"] = auto_matched
        data.update(self._reconciliation_summary_payload(reconciliation))
        return Response(data, status=status.HTTP_201_CREATED)

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        serializer = ReconciliationDetailSerializer(
            instance,
            context={
                "request": request,
                "unmatched_bank_qs": self._unmatched_bank_transactions(instance),
                "unmatched_book_qs": self._unmatched_book_entries(instance),
            },
        )
        return Response(serializer.data)

    @action(detail=True, methods=["post"], url_path="complete")
    def complete(self, request, pk=None):
        with db_transaction.atomic():
            reconciliation = self._reconciliation_for_update(pk)
            if reconciliation.status == BankReconciliation.STATUS_COMPLETED:
                return Response(BankReconciliationSerializer(reconciliation, context={"request": request}).data)
            difference = self._difference(reconciliation)
            if difference != 0:
                return Response(
                    {
                        "detail": "Reconciliation cannot be completed because the account is out of balance.",
                        "difference": float(difference),
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            reconciliation.status = BankReconciliation.STATUS_COMPLETED
            reconciliation.completed_at = timezone.now()
            reconciliation.save(update_fields=["status", "completed_at"])
            self._set_reconciliation_note(
                reconciliation,
                "Reconciliation completed successfully.",
            )
            data = BankReconciliationSerializer(reconciliation, context={"request": request}).data
            data.update(self._reconciliation_summary_payload(reconciliation))
            return Response(data)

    @action(detail=True, methods=["post"], url_path="finish")
    def finish(self, request, pk=None):
        return self.complete(request, pk)

    @action(detail=True, methods=["post"], url_path="close")
    def close(self, request, pk=None):
        return self.complete(request, pk)

    @action(detail=True, methods=["post"], url_path="match")
    def match(self, request, pk=None):
        return self.add_match(request, pk)

    @action(detail=True, methods=["post"], url_path="auto-match")
    def auto_match(self, request, pk=None):
        with db_transaction.atomic():
            reconciliation = self._reconciliation_for_update(pk)
            if reconciliation.status == BankReconciliation.STATUS_COMPLETED:
                return Response({"detail": "Reconciliation is already completed."}, status=status.HTTP_400_BAD_REQUEST)
            auto_matched = auto_match_reconciliation(reconciliation)
            if auto_matched:
                self._set_reconciliation_note(
                    reconciliation,
                    f"Auto-match completed: {auto_matched} transaction(s).",
                )
            payload = {"auto_matched": auto_matched}
            payload.update(self._reconciliation_summary_payload(reconciliation))
            return Response(payload)

    @action(detail=True, methods=["post"], url_path="add-match")
    def add_match(self, request, pk=None):
        reconciliation = self._reconciliation_for_update(pk)
        if reconciliation.status == BankReconciliation.STATUS_COMPLETED:
            return Response({"detail": "Reconciliation is already completed."}, status=status.HTTP_400_BAD_REQUEST)

        organization = reconciliation.organization
        account = reconciliation.account
        imported_transaction_id = (
            request.data.get("imported_transaction_id") or request.data.get("bank_txn_id")
        )
        journal_entry_line_id = request.data.get("journal_entry_line_id") or request.data.get("journal_entry_id")
        if not imported_transaction_id or not journal_entry_line_id:
            return Response(
                {"detail": "Both imported_transaction_id and journal_entry_line_id are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        imported_tx = ImportedTransaction.objects.select_for_update().filter(
            id=imported_transaction_id,
            organization=organization,
            status__in=[
                ImportedTransaction.STATUS_BOOKED,
                ImportedTransaction.STATUS_MATCHED,
                ImportedTransaction.STATUS_EXCLUDED,
            ],
            journal_entry__lines__account=account,
            date__gte=reconciliation.start_date,
            date__lte=reconciliation.end_date,
        ).distinct().first()
        if not imported_tx:
            return Response({"detail": "Imported transaction not found for this reconciliation."}, status=status.HTTP_404_NOT_FOUND)

        book_line = JournalEntryLine.objects.select_for_update().filter(
            id=journal_entry_line_id,
            organization=organization,
            account=account,
            journal_entry__status=JournalEntry.STATUS_POSTED,
            journal_entry__entry_date__gte=reconciliation.start_date,
            journal_entry__entry_date__lte=reconciliation.end_date,
        ).first()
        if not book_line:
            return Response({"detail": "Journal entry line not found for this reconciliation."}, status=status.HTTP_404_NOT_FOUND)

        if ReconciliationMatch.objects.select_for_update().filter(imported_transaction=imported_tx).exclude(
            reconciliation_id=reconciliation.id
        ).exists():
            return Response({"detail": "Imported transaction already matched in another reconciliation."}, status=status.HTTP_400_BAD_REQUEST)
        existing_recon_match = ReconciliationMatch.objects.select_for_update().filter(
            reconciliation=reconciliation,
            imported_transaction=imported_tx,
        ).first()
        if existing_recon_match:
            previous_match_type = existing_recon_match.match_type
            if existing_recon_match.journal_entry_line_id is None or existing_recon_match.journal_entry_line_id == book_line.id:
                if previous_match_type == ReconciliationMatch.MATCH_TYPE_MANUAL:
                    return Response(
                        ReconciliationMatchSerializer(existing_recon_match).data,
                        status=status.HTTP_200_OK,
                    )
                existing_recon_match.journal_entry_line = book_line
                existing_recon_match.match_type = ReconciliationMatch.MATCH_TYPE_MANUAL
                existing_recon_match.save(update_fields=["journal_entry_line", "match_type"])
                if imported_tx.status != ImportedTransaction.STATUS_MATCHED:
                    imported_tx.status = ImportedTransaction.STATUS_MATCHED
                    imported_tx.save(update_fields=["status"])
                status_code = (
                    status.HTTP_201_CREATED
                    if previous_match_type != ReconciliationMatch.MATCH_TYPE_MANUAL
                    else status.HTTP_200_OK
                )
                return Response(
                    ReconciliationMatchSerializer(existing_recon_match).data,
                    status=status_code,
                )
            return Response({"detail": "Imported transaction already matched in this reconciliation."}, status=status.HTTP_400_BAD_REQUEST)
        if ReconciliationMatch.objects.select_for_update().filter(journal_entry_line=book_line).exclude(
            reconciliation_id=reconciliation.id
        ).exists():
            return Response({"detail": "Journal entry line already matched in another reconciliation."}, status=status.HTTP_400_BAD_REQUEST)
        if ReconciliationMatch.objects.filter(
            reconciliation=reconciliation,
            journal_entry_line=book_line,
        ).exists():
            return Response({"detail": "Journal entry line already matched in this reconciliation."}, status=status.HTTP_400_BAD_REQUEST)

        match, created = ReconciliationMatch.objects.select_for_update().get_or_create(
            reconciliation=reconciliation,
            imported_transaction=imported_tx,
            defaults={
                "journal_entry_line": book_line,
                "match_type": ReconciliationMatch.MATCH_TYPE_MANUAL,
            },
        )
        if not created or match.journal_entry_line_id != book_line.id or match.match_type != ReconciliationMatch.MATCH_TYPE_MANUAL:
            match.match_type = ReconciliationMatch.MATCH_TYPE_MANUAL
            match.journal_entry_line = book_line
            match.save(update_fields=["match_type", "journal_entry_line"])

        if imported_tx.status != ImportedTransaction.STATUS_MATCHED:
            imported_tx.status = ImportedTransaction.STATUS_MATCHED
            imported_tx.save(update_fields=["status"])
            self._set_reconciliation_note(
                reconciliation,
                f"Manually matched imported transaction {imported_tx.id} to book line {book_line.id}.",
            )

        payload = ReconciliationMatchSerializer(match).data
        status_code = status.HTTP_200_OK if not created else status.HTTP_201_CREATED
        return Response(payload, status=status_code)

    @action(detail=True, methods=["post"], url_path="unmatch")
    def unmatch(self, request, pk=None):
        return self.remove_match(request, pk)

    @action(detail=True, methods=["post"], url_path="remove-match")
    def remove_match(self, request, pk=None):
        reconciliation = self._reconciliation_for_update(pk)
        if reconciliation.status == BankReconciliation.STATUS_COMPLETED:
            return Response({"detail": "Reconciliation is already completed."}, status=status.HTTP_400_BAD_REQUEST)
        match_id = request.data.get("match_id")
        if not match_id:
            return Response({"match_id": "Required."}, status=status.HTTP_400_BAD_REQUEST)

        match = ReconciliationMatch.objects.select_for_update().filter(
            id=match_id,
            reconciliation=reconciliation,
        ).first()
        if not match:
            return Response({"detail": "Match not found."}, status=status.HTTP_404_NOT_FOUND)

        imported_tx = match.imported_transaction
        match.delete()

        if imported_tx:
            remaining = ReconciliationMatch.objects.filter(imported_transaction=imported_tx).exists()
            if not remaining and imported_tx.status == ImportedTransaction.STATUS_MATCHED:
                imported_tx.status = ImportedTransaction.STATUS_BOOKED
                imported_tx.save(update_fields=["status"])
            elif not remaining and imported_tx.status == ImportedTransaction.STATUS_EXCLUDED:
                imported_tx.status = ImportedTransaction.STATUS_BOOKED
                imported_tx.save(update_fields=["status"])
            self._set_reconciliation_note(
                reconciliation,
                f"Transaction {imported_tx.id} unmatched from reconciliation.",
            )
        return Response({"removed": match_id})

    @action(detail=True, methods=["post"], url_path="exclude")
    def exclude(self, request, pk=None):
        reconciliation = self._reconciliation_for_update(pk)
        if reconciliation.status == BankReconciliation.STATUS_COMPLETED:
            return Response({"detail": "Reconciliation is already completed."}, status=status.HTTP_400_BAD_REQUEST)
        organization = reconciliation.organization
        account = reconciliation.account
        imported_transaction_id = request.data.get("imported_transaction_id")
        if not imported_transaction_id:
            return Response(
                {"imported_transaction_id": "Required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing_match = ReconciliationMatch.objects.select_for_update().filter(
            reconciliation=reconciliation,
            imported_transaction=imported_transaction_id,
        ).first()
        if existing_match:
            if existing_match.match_type == ReconciliationMatch.MATCH_TYPE_EXCLUDED:
                return Response(ReconciliationMatchSerializer(existing_match).data, status=status.HTTP_200_OK)
            existing_match.journal_entry_line = None
            existing_match.match_type = ReconciliationMatch.MATCH_TYPE_EXCLUDED
            existing_match.save(update_fields=["journal_entry_line", "match_type"])
            if existing_match.imported_transaction and existing_match.imported_transaction.status != ImportedTransaction.STATUS_EXCLUDED:
                existing_match.imported_transaction.status = ImportedTransaction.STATUS_EXCLUDED
                existing_match.imported_transaction.save(update_fields=["status"])
            self._set_reconciliation_note(
                reconciliation,
                f"Excluded imported transaction {existing_match.imported_transaction_id}.",
            )
            return Response(ReconciliationMatchSerializer(existing_match).data, status=status.HTTP_201_CREATED)

        if ReconciliationMatch.objects.select_for_update().filter(imported_transaction_id=imported_transaction_id).exclude(
            reconciliation_id=reconciliation.id
        ).exists():
            return Response({"detail": "Imported transaction already matched in another reconciliation."}, status=status.HTTP_400_BAD_REQUEST)

        imported_tx = ImportedTransaction.objects.select_for_update().filter(
            id=imported_transaction_id,
            organization=organization,
            status__in=[
                ImportedTransaction.STATUS_BOOKED,
                ImportedTransaction.STATUS_MATCHED,
            ],
            journal_entry__lines__account=account,
            date__gte=reconciliation.start_date,
            date__lte=reconciliation.end_date,
        ).distinct().first()
        if not imported_tx:
            return Response(
                {"detail": "Imported transaction not found for this reconciliation."},
                status=status.HTTP_404_NOT_FOUND,
            )

        match, created = ReconciliationMatch.objects.get_or_create(
            reconciliation=reconciliation,
            imported_transaction=imported_tx,
            defaults={"match_type": ReconciliationMatch.MATCH_TYPE_EXCLUDED},
        )
        if not created:
            match.journal_entry_line = None
            match.match_type = ReconciliationMatch.MATCH_TYPE_EXCLUDED
            match.save(update_fields=["journal_entry_line", "match_type"])

        if imported_tx.status != ImportedTransaction.STATUS_EXCLUDED:
            imported_tx.status = ImportedTransaction.STATUS_EXCLUDED
            imported_tx.save(update_fields=["status"])

        status_code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        if status_code == status.HTTP_201_CREATED:
            self._set_reconciliation_note(
                reconciliation,
                f"Excluded imported transaction {imported_tx.id}.",
            )

        return Response(ReconciliationMatchSerializer(match).data, status=status_code)


class ClassificationRuleViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = ClassificationRule.objects.all()
    serializer_class = ClassificationRuleSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        if not organization:
            return ClassificationRule.objects.none()
        return ClassificationRule.objects.filter(organization=organization).order_by("-priority", "match_value")

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("No organization assigned.")
        serializer.save(organization=organization)

    @action(detail=False, methods=["post"], url_path="create-from-transaction")
    def create_from_transaction(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        imported_transaction_id = request.data.get("imported_transaction_id")
        if not imported_transaction_id:
            return Response({"imported_transaction_id": "Required."}, status=status.HTTP_400_BAD_REQUEST)

        imported_transaction = ImportedTransaction.objects.filter(
            id=imported_transaction_id,
            organization=organization,
        ).first()
        if not imported_transaction:
            return Response({"detail": "Imported transaction not found."}, status=status.HTTP_404_NOT_FOUND)
        if not imported_transaction.category_id:
            return Response(
                {"detail": "Imported transaction must have a category to create a rule."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payload = {
            "match_field": ClassificationRule.MATCH_FIELD_DESCRIPTION,
            "match_type": ClassificationRule.MATCH_TYPE_CONTAINS,
            "match_value": (imported_transaction.description or "").strip(),
            "category": imported_transaction.category_id,
            "property_link": imported_transaction.property_link_id or None,
            "priority": _coerce_int(request.data.get("priority"), 0),
            "is_active": request.data.get("is_active", True),
        }
        serializer = self.get_serializer(data=payload)
        serializer.is_valid(raise_exception=True)
        serializer.save(organization=organization)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"], url_path="test")
    def test_rules(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        description = (request.data.get("description") or "").strip()
        reference = (request.data.get("reference") or "").strip()
        if not description and not reference:
            return Response({"detail": "Either description or reference is required."}, status=status.HTTP_400_BAD_REQUEST)

        rules = self.get_queryset().filter(is_active=True)
        for rule in rules:
            target = reference if rule.match_field == ClassificationRule.MATCH_FIELD_REFERENCE else description
            target = (target or "").strip().lower()
            pattern = (rule.match_value or "").strip().lower()
            if not pattern:
                continue

            if rule.match_type == ClassificationRule.MATCH_TYPE_STARTS_WITH:
                matched = target.startswith(pattern)
            elif rule.match_type == ClassificationRule.MATCH_TYPE_EXACT:
                matched = target == pattern
            else:
                matched = pattern in target

            if matched:
                return Response({"matched": True, "rule": self.get_serializer(rule).data})

        return Response({"matched": False, "rule": None}, status=status.HTTP_200_OK)


def _normalize_csv_header(value):
    return str(value or "").strip().lower().replace(" ", "").replace("_", "").replace("-", "")


def _detect_banking_csv_columns(headers):
    normalized = [(header, _normalize_csv_header(header)) for header in headers]

    def _find(exact=None, contains=None):
        exact = exact or set()
        contains = contains or []
        for raw, key in normalized:
            if key in exact:
                return raw
        for raw, key in normalized:
            if any(fragment in key for fragment in contains):
                return raw
        return ""

    date_column = _find(
        exact={
            "date",
            "postingdate",
            "postdate",
            "posteddate",
            "transactiondate",
        },
        contains=["date"],
    )
    description_column = _find(
        exact={
            "description",
            "details",
            "memo",
            "transactiondescription",
            "merchant",
            "payee",
            "name",
        },
        contains=["description", "memo", "detail", "merchant", "payee"],
    )
    amount_column = _find(
        exact={
            "amount",
            "transactionamount",
            "amountusd",
            "value",
        },
        contains=["amount", "value", "total"],
    )
    debit_column = _find(
        exact={"debit", "debits", "withdrawal", "withdrawals", "payment", "debitamount"},
        contains=["debit", "withdrawal"],
    )
    credit_column = _find(
        exact={"credit", "credits", "deposit", "deposits", "creditamount"},
        contains=["credit", "deposit"],
    )

    return {
        "date_column": date_column,
        "description_column": description_column,
        "amount_column": amount_column,
        "debit_column": debit_column,
        "credit_column": credit_column,
    }


def _bank_txn_hash(txn_date, description, amount):
    payload = f"{txn_date}{description}{amount}"
    return hashlib.sha256(payload.encode()).hexdigest()


def _plaid_not_configured_response():
    return Response(
        {
            "error": "plaid_not_configured",
            "message": "Plaid integration is not configured. Contact your administrator.",
        },
        status=status.HTTP_503_SERVICE_UNAVAILABLE,
    )


def _plaid_is_ready():
    return bool(
        settings.PLAID_CLIENT_ID
        and settings.PLAID_SECRET
        and plaid_api
        and ApiClient
        and Configuration
        and Environment
    )


def _plaid_host():
    env = (settings.PLAID_ENV or "sandbox").strip().lower()
    if env == "production":
        return Environment.Production
    if env == "development" and hasattr(Environment, "Development"):
        return Environment.Development
    return Environment.Sandbox


def get_plaid_client():
    config = Configuration(
        host=_plaid_host(),
        api_key={
            "clientId": settings.PLAID_CLIENT_ID,
            "secret": settings.PLAID_SECRET,
        },
    )
    api_client = ApiClient(config)
    return plaid_api.PlaidApi(api_client)


def _plaid_to_dict(payload):
    if payload is None:
        return {}
    if isinstance(payload, dict):
        return payload
    if hasattr(payload, "to_dict"):
        try:
            return payload.to_dict()
        except Exception:
            return {}
    return {}


def _plaid_error_message(exc):
    raw_body = getattr(exc, "body", None)
    if isinstance(raw_body, str) and raw_body.strip():
        return raw_body.strip()
    if isinstance(raw_body, dict):
        return (
            raw_body.get("error_message")
            or raw_body.get("display_message")
            or raw_body.get("message")
            or str(exc)
        )
    return str(exc) or "Plaid request failed."


def _decimal_or_zero(value):
    try:
        if value is None:
            return Decimal("0.00")
        return Decimal(str(value)).quantize(Decimal("0.01"))
    except (ArithmeticError, ValueError):
        return Decimal("0.00")


def _map_plaid_account_type(plaid_type, plaid_subtype):
    type_value = str(plaid_type or "").strip().lower()
    subtype_value = str(plaid_subtype or "").strip().lower()
    if type_value == "depository":
        if subtype_value == "savings":
            return BankAccount.TYPE_SAVINGS
        return BankAccount.TYPE_CHECKING
    if type_value == "credit":
        return BankAccount.TYPE_CREDIT_CARD
    if type_value == "loan":
        return BankAccount.TYPE_LOAN
    return BankAccount.TYPE_CHECKING


def _resolve_institution_name(client, access_token, fallback_name="Connected Bank"):
    fallback = str(fallback_name or "").strip() or "Connected Bank"
    try:
        item_response = client.item_get(ItemGetRequest(access_token=access_token))
        item_payload = _plaid_to_dict(item_response)
        item_data = item_payload.get("item") if isinstance(item_payload, dict) else {}
        institution_id = str((item_data or {}).get("institution_id") or "").strip()
        if not institution_id:
            return fallback
        institution_response = client.institutions_get_by_id(
            InstitutionsGetByIdRequest(
                institution_id=institution_id,
                country_codes=[CountryCode("US")],
            )
        )
        institution_payload = _plaid_to_dict(institution_response)
        institution_data = institution_payload.get("institution") if isinstance(institution_payload, dict) else {}
        institution_name = str((institution_data or {}).get("name") or "").strip()
        return institution_name or fallback
    except Exception:
        return fallback


def _category_allowed_for_organization(category, organization):
    if not category or not organization:
        return False
    return category.organization_id in (None, organization.id)


def _classification_rule_matches(rule, imported_transaction):
    target = imported_transaction.description or ""
    if getattr(rule, "match_field", ClassificationRule.MATCH_FIELD_DESCRIPTION) == ClassificationRule.MATCH_FIELD_REFERENCE:
        target = imported_transaction.reference or ""
    target = str(target).strip().lower()
    pattern = str(rule.pattern or rule.match_value or "").strip().lower()
    if not target or not pattern:
        return False

    if rule.match_type == ClassificationRule.MATCH_TYPE_STARTS_WITH:
        return target.startswith(pattern)
    if rule.match_type == ClassificationRule.MATCH_TYPE_EXACT:
        return target == pattern
    return pattern in target


class BankAccountListCreateView(OrganizationQuerySetMixin, GenericAPIView):
    queryset = BankAccount.objects.select_related("accounting_category")
    serializer_class = BankAccountSerializer
    permission_classes = [CanAccessAccounting]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)
        serializer = self.get_serializer(self.get_queryset().order_by("institution_name", "name", "id"), many=True)
        return Response(serializer.data)

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        category = serializer.validated_data.get("accounting_category")
        if category and not _category_allowed_for_organization(category, organization):
            return Response(
                {"accounting_category": "Invalid account for this organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        account = serializer.save(organization=organization)
        return Response(self.get_serializer(account).data, status=status.HTTP_201_CREATED)


class BankAccountDetailView(OrganizationQuerySetMixin, GenericAPIView):
    queryset = BankAccount.objects.select_related("accounting_category")
    serializer_class = BankAccountSerializer
    permission_classes = [CanAccessAccounting]

    def _get_instance(self, pk):
        return self.get_queryset().filter(pk=pk).first()

    def patch(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        instance = self._get_instance(pk)
        if not instance:
            return Response({"detail": "Bank account not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        category = serializer.validated_data.get("accounting_category")
        if category and not _category_allowed_for_organization(category, organization):
            return Response(
                {"accounting_category": "Invalid account for this organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer.save()
        return Response(serializer.data)

    def delete(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        instance = self._get_instance(pk)
        if not instance:
            return Response({"detail": "Bank account not found."}, status=status.HTTP_404_NOT_FOUND)
        instance.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PlaidCreateLinkTokenView(APIView):
    permission_classes = [CanAccessAccounting]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        if not _plaid_is_ready():
            return _plaid_not_configured_response()

        try:
            client = get_plaid_client()
            response = client.link_token_create(
                LinkTokenCreateRequest(
                    user=LinkTokenCreateRequestUser(client_user_id=str(request.user.id)),
                    client_name="Onyx Property Management",
                    products=[Products("transactions")],
                    country_codes=[CountryCode("US")],
                    language="en",
                )
            )
            payload = _plaid_to_dict(response)
            link_token = str(payload.get("link_token") or "").strip()
            if not link_token and hasattr(response, "link_token"):
                link_token = str(getattr(response, "link_token", "") or "").strip()
            if not link_token:
                return Response(
                    {"detail": "Unable to create a Plaid link token."},
                    status=status.HTTP_502_BAD_GATEWAY,
                )
            return Response({"link_token": link_token})
        except Exception as exc:
            logger.exception("Plaid link token creation failed")
            return Response(
                {"detail": f"Unable to create Plaid link token: {_plaid_error_message(exc)}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )


class PlaidExchangeTokenView(APIView):
    permission_classes = [CanAccessAccounting]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        if not _plaid_is_ready():
            return _plaid_not_configured_response()

        public_token = str(request.data.get("public_token") or "").strip()
        if not public_token:
            return Response({"public_token": "This field is required."}, status=status.HTTP_400_BAD_REQUEST)

        fallback_institution = str(request.data.get("institution_name") or "").strip() or "Connected Bank"

        try:
            client = get_plaid_client()
            exchange_response = client.item_public_token_exchange(
                ItemPublicTokenExchangeRequest(public_token=public_token)
            )
            exchange_payload = _plaid_to_dict(exchange_response)
            access_token = str(exchange_payload.get("access_token") or "").strip()
            item_id = str(exchange_payload.get("item_id") or "").strip()
            if not access_token:
                return Response(
                    {"detail": "Unable to exchange Plaid public token."},
                    status=status.HTTP_502_BAD_GATEWAY,
                )

            accounts_response = client.accounts_get(AccountsGetRequest(access_token=access_token))
            accounts_payload = _plaid_to_dict(accounts_response)
            accounts_data = accounts_payload.get("accounts") if isinstance(accounts_payload, dict) else []
            if not isinstance(accounts_data, list):
                accounts_data = []

            institution_name = _resolve_institution_name(
                client=client,
                access_token=access_token,
                fallback_name=fallback_institution,
            )

            synced_accounts = []
            created_count = 0
            synced_at = timezone.now()

            with db_transaction.atomic():
                for account_data in accounts_data:
                    if not isinstance(account_data, dict):
                        continue
                    plaid_account_id = str(account_data.get("account_id") or "").strip()
                    if not plaid_account_id:
                        continue

                    balances = account_data.get("balances") if isinstance(account_data.get("balances"), dict) else {}
                    current_balance = _decimal_or_zero((balances or {}).get("current"))
                    account_name = str(
                        account_data.get("name") or account_data.get("official_name") or "Connected Account"
                    ).strip()[:200]
                    account_type = _map_plaid_account_type(
                        plaid_type=account_data.get("type"),
                        plaid_subtype=account_data.get("subtype"),
                    )
                    bank_account, created = BankAccount.objects.update_or_create(
                        organization=organization,
                        plaid_account_id=plaid_account_id,
                        defaults={
                            "name": account_name or "Connected Account",
                            "institution_name": institution_name[:200],
                            "account_type": account_type,
                            "mask": str(account_data.get("mask") or "").strip()[:10],
                            "current_balance": current_balance,
                            "plaid_access_token": access_token,
                            "plaid_item_id": item_id[:200],
                            "is_connected": True,
                            "last_synced": synced_at,
                        },
                    )
                    synced_accounts.append(bank_account)
                    if created:
                        created_count += 1

            return Response(
                {
                    "accounts_created": created_count,
                    "accounts": BankAccountSerializer(synced_accounts, many=True).data,
                },
                status=status.HTTP_201_CREATED,
            )
        except Exception as exc:
            logger.exception("Plaid token exchange failed")
            return Response(
                {"detail": f"Unable to connect Plaid account: {_plaid_error_message(exc)}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )


class BankAccountSyncView(OrganizationQuerySetMixin, GenericAPIView):
    queryset = BankAccount.objects.all()
    permission_classes = [CanAccessAccounting]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)
        bank_account = self.get_queryset().filter(pk=pk).first()
        if not bank_account:
            return Response({"detail": "Bank account not found."}, status=status.HTTP_404_NOT_FOUND)

        if not bank_account.plaid_access_token:
            return Response(
                {
                    "status": "plaid_not_configured",
                    "message": (
                        "Bank sync will be available once Plaid is connected. "
                        "Use CSV import in the meantime."
                    ),
                }
            )

        if not _plaid_is_ready():
            return _plaid_not_configured_response()

        imported_count = 0
        skipped_duplicates = 0
        today = date.today()
        start_date = today - timedelta(days=30)

        try:
            client = get_plaid_client()
            existing_hashes = set(
                ImportedTransaction.objects.filter(organization=organization)
                .exclude(transaction_hash__isnull=True)
                .exclude(transaction_hash__exact="")
                .values_list("transaction_hash", flat=True)
            )

            offset = 0
            total_transactions = 1
            while offset < total_transactions:
                request_options = {"count": 100, "offset": offset}
                if bank_account.plaid_account_id:
                    request_options["account_ids"] = [bank_account.plaid_account_id]
                response = client.transactions_get(
                    TransactionsGetRequest(
                        access_token=bank_account.plaid_access_token,
                        start_date=start_date,
                        end_date=today,
                        options=TransactionsGetRequestOptions(**request_options),
                    )
                )
                payload = _plaid_to_dict(response)
                transactions = payload.get("transactions") if isinstance(payload, dict) else []
                if not isinstance(transactions, list):
                    transactions = []
                total_transactions = int(payload.get("total_transactions") or len(transactions))
                batch_count = len(transactions)
                if batch_count == 0:
                    break
                offset += batch_count

                for tx_data in transactions:
                    if not isinstance(tx_data, dict):
                        continue
                    txn_date = _parse_date_value(tx_data.get("authorized_date")) or _parse_date_value(
                        tx_data.get("date")
                    )
                    description = str(
                        tx_data.get("name") or tx_data.get("merchant_name") or "Plaid transaction"
                    ).strip()
                    amount = _decimal_or_zero(tx_data.get("amount"))
                    if not txn_date or not description:
                        continue

                    txn_hash = _bank_txn_hash(txn_date, description, amount)
                    if txn_hash in existing_hashes:
                        skipped_duplicates += 1
                        continue

                    existing_hashes.add(txn_hash)
                    ImportedTransaction.objects.create(
                        organization=organization,
                        transaction_import=None,
                        bank_account=bank_account,
                        date=txn_date,
                        description=description[:500],
                        amount=amount,
                        reference=str(tx_data.get("transaction_id") or "").strip()[:100],
                        status=ImportedTransaction.STATUS_PENDING,
                        transaction_hash=txn_hash,
                        source="plaid",
                        raw_data=tx_data,
                        is_duplicate=False,
                    )
                    imported_count += 1

            updated_balance = bank_account.current_balance
            account_response = client.accounts_get(AccountsGetRequest(access_token=bank_account.plaid_access_token))
            account_payload = _plaid_to_dict(account_response)
            plaid_accounts = account_payload.get("accounts") if isinstance(account_payload, dict) else []
            if isinstance(plaid_accounts, list):
                for plaid_account in plaid_accounts:
                    if not isinstance(plaid_account, dict):
                        continue
                    if bank_account.plaid_account_id and plaid_account.get("account_id") != bank_account.plaid_account_id:
                        continue
                    balances = (
                        plaid_account.get("balances") if isinstance(plaid_account.get("balances"), dict) else {}
                    )
                    updated_balance = _decimal_or_zero((balances or {}).get("current"))
                    break

            bank_account.current_balance = updated_balance
            bank_account.last_synced = timezone.now()
            bank_account.is_connected = True
            bank_account.save(update_fields=["current_balance", "last_synced", "is_connected", "updated_at"])

            return Response(
                {
                    "imported": imported_count,
                    "skipped_duplicates": skipped_duplicates,
                    "new_balance": float(updated_balance),
                    "message": f"Imported {imported_count} transactions.",
                }
            )
        except Exception as exc:
            logger.exception("Plaid sync failed for bank account=%s", bank_account.id)
            return Response(
                {"detail": f"Unable to sync account with Plaid: {_plaid_error_message(exc)}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )


class ImportedTransactionListCreateView(OrganizationQuerySetMixin, GenericAPIView):
    queryset = ImportedTransaction.objects.select_related(
        "bank_account",
        "category",
        "journal_entry",
        "property_link",
    )
    serializer_class = ImportedTransactionSerializer
    permission_classes = [CanAccessAccounting]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        queryset = self.get_queryset()
        bank_account_id = _coerce_int(request.query_params.get("bank_account"))
        status_filter = (request.query_params.get("status") or "").strip()
        date_from = _parse_date_value(request.query_params.get("date_from"))
        date_to = _parse_date_value(request.query_params.get("date_to"))

        if bank_account_id:
            queryset = queryset.filter(bank_account_id=bank_account_id)
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        if date_from:
            queryset = queryset.filter(date__gte=date_from)
        if date_to:
            queryset = queryset.filter(date__lte=date_to)

        serializer = self.get_serializer(queryset.order_by("-date", "-id"), many=True)
        return Response(serializer.data)

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        bank_account = serializer.validated_data.get("bank_account")
        if not bank_account:
            return Response({"bank_account": "This field is required."}, status=status.HTTP_400_BAD_REQUEST)
        if bank_account.organization_id != organization.id:
            return Response(
                {"bank_account": "Invalid bank account for this organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        category = serializer.validated_data.get("category")
        if category and not _category_allowed_for_organization(category, organization):
            return Response(
                {"category": "Invalid category for this organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        description = (serializer.validated_data.get("description") or "").strip()
        if not description:
            return Response({"description": "This field is required."}, status=status.HTTP_400_BAD_REQUEST)

        txn_date = serializer.validated_data.get("date")
        amount = serializer.validated_data.get("amount")
        txn_hash = _bank_txn_hash(txn_date, description, amount)
        duplicate = ImportedTransaction.objects.filter(
            organization=organization,
            transaction_hash=txn_hash,
        ).exists()

        transaction_row = serializer.save(
            organization=organization,
            transaction_import=None,
            description=description,
            status=ImportedTransaction.STATUS_PENDING,
            source=serializer.validated_data.get("source") or "manual",
            raw_data=serializer.validated_data.get("raw_data") or {},
            transaction_hash=txn_hash,
            is_duplicate=duplicate,
        )
        return Response(self.get_serializer(transaction_row).data, status=status.HTTP_201_CREATED)


class ImportedTransactionDetailView(OrganizationQuerySetMixin, GenericAPIView):
    queryset = ImportedTransaction.objects.select_related(
        "bank_account",
        "category",
        "journal_entry",
        "property_link",
    )
    serializer_class = ImportedTransactionSerializer
    permission_classes = [CanAccessAccounting]

    def _get_instance(self, pk):
        return self.get_queryset().filter(pk=pk).first()

    def patch(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        instance = self._get_instance(pk)
        if not instance:
            return Response({"detail": "Imported transaction not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)

        bank_account = serializer.validated_data.get("bank_account")
        if bank_account and bank_account.organization_id != organization.id:
            return Response(
                {"bank_account": "Invalid bank account for this organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        category = serializer.validated_data.get("category")
        if category and not _category_allowed_for_organization(category, organization):
            return Response(
                {"category": "Invalid category for this organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        updated = serializer.save()
        if "category" in request.data and "status" not in request.data and updated.category_id:
            updated.status = ImportedTransaction.STATUS_CATEGORIZED
            updated.save(update_fields=["status"])
        return Response(self.get_serializer(updated).data)


class CategorizeTransactionView(OrganizationQuerySetMixin, GenericAPIView):
    queryset = ImportedTransaction.objects.select_related("bank_account", "category", "journal_entry")
    serializer_class = ImportedTransactionSerializer
    permission_classes = [CanAccessAccounting]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        imported_transaction = self.get_queryset().filter(pk=pk).first()
        if not imported_transaction:
            return Response({"detail": "Imported transaction not found."}, status=status.HTTP_404_NOT_FOUND)

        category_id = _coerce_int(request.data.get("category_id"))
        if not category_id:
            return Response({"category_id": "This field is required."}, status=status.HTTP_400_BAD_REQUEST)

        category = _resolve_chart_account(organization, account_id=category_id)
        if not category or not _category_allowed_for_organization(category, organization):
            return Response({"category_id": "Invalid category."}, status=status.HTTP_400_BAD_REQUEST)
        if category.is_header or not category.is_active:
            return Response({"category_id": "Category must be an active posting account."}, status=status.HTTP_400_BAD_REQUEST)

        create_journal_entry = _coerce_bool(request.data.get("create_journal_entry"))
        update_fields = ["category", "status"]
        imported_transaction.category = category
        imported_transaction.status = ImportedTransaction.STATUS_CATEGORIZED

        if create_journal_entry:
            bank_chart_account = None
            if imported_transaction.bank_account_id and imported_transaction.bank_account.accounting_category_id:
                bank_chart_account = imported_transaction.bank_account.accounting_category
            if not bank_chart_account:
                bank_chart_account = _cash_account_for_organization(organization)
            if not bank_chart_account:
                return Response(
                    {"detail": "No cash/bank chart account is configured for this organization."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            raw_amount = imported_transaction.amount or Decimal("0.00")
            if raw_amount == 0:
                return Response(
                    {"detail": "Cannot create a journal entry for a zero amount transaction."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            amount = abs(raw_amount)
            if raw_amount > 0:
                lines = [
                    {
                        "account_id": bank_chart_account.id,
                        "debit_amount": amount,
                        "credit_amount": Decimal("0.00"),
                        "reference": imported_transaction.reference,
                    },
                    {
                        "account_id": category.id,
                        "debit_amount": Decimal("0.00"),
                        "credit_amount": amount,
                        "reference": imported_transaction.reference,
                    },
                ]
            else:
                lines = [
                    {
                        "account_id": category.id,
                        "debit_amount": amount,
                        "credit_amount": Decimal("0.00"),
                        "reference": imported_transaction.reference,
                    },
                    {
                        "account_id": bank_chart_account.id,
                        "debit_amount": Decimal("0.00"),
                        "credit_amount": amount,
                        "reference": imported_transaction.reference,
                    },
                ]

            journal_entry = _create_posted_journal_entry(
                organization=organization,
                entry_date=imported_transaction.date,
                memo=imported_transaction.description or f"Imported transaction #{imported_transaction.id}",
                lines=lines,
                user=request.user,
                source_type="bank_import",
                source_id=imported_transaction.id,
                status=JournalEntry.STATUS_POSTED,
            )
            imported_transaction.journal_entry = journal_entry
            imported_transaction.status = ImportedTransaction.STATUS_MATCHED
            update_fields.append("journal_entry")

        imported_transaction.save(update_fields=update_fields)
        return Response(self.get_serializer(imported_transaction).data)


class ExcludeTransactionView(OrganizationQuerySetMixin, GenericAPIView):
    queryset = ImportedTransaction.objects.all()
    serializer_class = ImportedTransactionSerializer
    permission_classes = [CanAccessAccounting]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        imported_transaction = self.get_queryset().filter(pk=pk).first()
        if not imported_transaction:
            return Response({"detail": "Imported transaction not found."}, status=status.HTTP_404_NOT_FOUND)

        imported_transaction.status = ImportedTransaction.STATUS_EXCLUDED
        imported_transaction.save(update_fields=["status"])
        return Response(self.get_serializer(imported_transaction).data)


class BulkCategorizeView(OrganizationQuerySetMixin, GenericAPIView):
    queryset = ImportedTransaction.objects.all()
    serializer_class = ImportedTransactionSerializer
    permission_classes = [CanAccessAccounting]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        transaction_ids = request.data.get("transaction_ids")
        category_id = _coerce_int(request.data.get("category_id"))
        if not isinstance(transaction_ids, list) or not transaction_ids:
            return Response(
                {"transaction_ids": "A non-empty list of transaction IDs is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not category_id:
            return Response({"category_id": "This field is required."}, status=status.HTTP_400_BAD_REQUEST)

        category = _resolve_chart_account(organization, account_id=category_id)
        if not category or not _category_allowed_for_organization(category, organization):
            return Response({"category_id": "Invalid category."}, status=status.HTTP_400_BAD_REQUEST)
        if category.is_header or not category.is_active:
            return Response(
                {"category_id": "Category must be an active posting account."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        queryset = self.get_queryset().filter(id__in=transaction_ids)
        categorized = 0
        with db_transaction.atomic():
            for row in queryset:
                row.category = category
                row.status = ImportedTransaction.STATUS_CATEGORIZED
                row.save(update_fields=["category", "status"])
                categorized += 1
        return Response({"categorized": categorized})


class CSVImportView(APIView):
    permission_classes = [IsAuthenticated, IsOrgAdmin]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        upload_file = request.FILES.get("file")
        if not upload_file:
            return Response({"file": "A CSV file is required."}, status=status.HTTP_400_BAD_REQUEST)

        import_type = str(request.data.get("import_type") or "").strip().lower()
        if import_type not in CSV_IMPORT_TYPES:
            return Response(
                {"import_type": f"Must be one of: {', '.join(sorted(CSV_IMPORT_TYPES))}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        headers, rows = _iter_csv_rows(upload_file)
        if not headers:
            return Response({"file": "CSV must include a header row."}, status=status.HTTP_400_BAD_REQUEST)

        preview_rows = []
        for row in rows[:5]:
            preview_rows.append([row[idx] if idx < len(headers) else "" for idx in range(len(headers))])

        return Response(
            {
                "headers": headers,
                "preview_rows": preview_rows,
                "total_rows": len(rows),
            }
        )


class CSVImportConfirmView(APIView):
    permission_classes = [IsAuthenticated, IsOrgAdmin]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        upload_file = request.FILES.get("file")
        if not upload_file:
            return Response({"file": "A CSV file is required."}, status=status.HTTP_400_BAD_REQUEST)

        import_type = str(request.data.get("import_type") or "").strip().lower()
        if import_type not in CSV_IMPORT_TYPES:
            return Response(
                {"import_type": f"Must be one of: {', '.join(sorted(CSV_IMPORT_TYPES))}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        headers, rows = _iter_csv_rows(upload_file)
        if not headers:
            return Response({"file": "CSV must include a header row."}, status=status.HTTP_400_BAD_REQUEST)
        if not rows:
            return Response({"detail": "CSV contains no data rows."}, status=status.HTTP_400_BAD_REQUEST)

        raw_mapping = request.data.get("column_mapping")
        column_mapping = _parse_column_mapping_payload(raw_mapping)
        if not column_mapping:
            return Response(
                {"column_mapping": "A valid JSON object mapping CSV columns to fields is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        expected_fields = CSV_IMPORT_FIELDS[import_type]
        resolved_mapping = _resolve_csv_mapping(import_type, headers, column_mapping)
        missing_fields = [field for field in expected_fields if field not in resolved_mapping]
        if missing_fields:
            return Response(
                {
                    "column_mapping": "Missing mappings for required fields.",
                    "missing_fields": missing_fields,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        imported = 0
        skipped = 0
        errors = []

        with db_transaction.atomic():
            for idx, row in enumerate(rows, start=2):
                row_by_header = _row_to_header_mapping(headers, row)
                mapped_values = {}
                for field_name, csv_header in resolved_mapping.items():
                    mapped_values[field_name] = str(row_by_header.get(csv_header) or "").strip()

                try:
                    _create_import_record(import_type, organization, mapped_values)
                    imported += 1
                except Exception as exc:
                    skipped += 1
                    errors.append({"row": idx, "error": str(exc)})

        return Response(
            {
                "imported": imported,
                "skipped": skipped,
                "errors": errors,
            }
        )


class BankingCSVImportView(APIView):
    permission_classes = [CanAccessAccounting]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        upload_file = request.FILES.get("file")
        if not upload_file:
            return Response({"file": "A CSV file is required."}, status=status.HTTP_400_BAD_REQUEST)

        raw_text = _parse_csv_bytes(upload_file.read())
        if not raw_text:
            return Response({"file": "Unable to read CSV file."}, status=status.HTTP_400_BAD_REQUEST)

        reader = csv.DictReader(io.StringIO(raw_text))
        if not reader.fieldnames:
            return Response({"file": "CSV must include a header row."}, status=status.HTTP_400_BAD_REQUEST)

        headers = [str(header or "").strip().lstrip("\ufeff") for header in reader.fieldnames]
        detected = _detect_banking_csv_columns(headers)

        requested_date_col = str(request.data.get("date_column") or "").strip()
        requested_desc_col = str(request.data.get("description_column") or "").strip()
        requested_amount_col = str(request.data.get("amount_column") or "").strip()
        date_column = requested_date_col if requested_date_col in headers else detected["date_column"]
        description_column = requested_desc_col if requested_desc_col in headers else detected["description_column"]
        amount_column = requested_amount_col if requested_amount_col in headers else detected["amount_column"]
        debit_column = detected["debit_column"]
        credit_column = detected["credit_column"]

        if not date_column or not description_column:
            return Response(
                {
                    "detail": "Could not detect required columns for date and description.",
                    "detected_columns": detected,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        has_single_amount = bool(amount_column)
        has_split_amount = bool(debit_column and credit_column)
        if not has_single_amount and not has_split_amount:
            return Response(
                {
                    "detail": "Could not detect an amount column.",
                    "detected_columns": detected,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        bank_account_id = _coerce_int(request.data.get("bank_account_id") or request.data.get("bank_account"))
        bank_account = None
        if bank_account_id:
            bank_account = BankAccount.objects.filter(
                id=bank_account_id,
                organization=organization,
            ).first()
            if not bank_account:
                return Response(
                    {"bank_account_id": "Invalid bank account for this organization."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        existing_hashes = set(
            ImportedTransaction.objects.filter(organization=organization)
            .exclude(transaction_hash__isnull=True)
            .exclude(transaction_hash__exact="")
            .values_list("transaction_hash", flat=True)
        )

        imported_objects = []
        imported_count = 0
        skipped_duplicates = 0

        for row in reader:
            normalized_row = _normalize_mapping_row(row)
            parsed_date = _parse_csv_date(normalized_row.get(date_column))
            description = str(normalized_row.get(description_column) or "").strip()
            if not parsed_date or not description:
                continue

            if has_single_amount:
                parsed_amount = _parse_amount_value(normalized_row.get(amount_column))
            else:
                debit_amount = _parse_amount_value(normalized_row.get(debit_column)) or Decimal("0.00")
                credit_amount = _parse_amount_value(normalized_row.get(credit_column)) or Decimal("0.00")
                if debit_amount == 0 and credit_amount == 0:
                    parsed_amount = None
                else:
                    parsed_amount = credit_amount - debit_amount

            if parsed_amount is None:
                continue

            txn_hash = _bank_txn_hash(parsed_date, description, parsed_amount)
            if txn_hash in existing_hashes:
                skipped_duplicates += 1
                continue

            existing_hashes.add(txn_hash)
            imported_objects.append(
                ImportedTransaction(
                    organization=organization,
                    transaction_import=None,
                    bank_account=bank_account,
                    date=parsed_date,
                    description=description[:500],
                    amount=parsed_amount,
                    status=ImportedTransaction.STATUS_PENDING,
                    transaction_hash=txn_hash,
                    source="csv",
                    raw_data=normalized_row,
                    is_duplicate=False,
                )
            )
            imported_count += 1

        if imported_objects:
            ImportedTransaction.objects.bulk_create(imported_objects)

        return Response(
            {
                "imported": imported_count,
                "skipped_duplicates": skipped_duplicates,
                "detected_columns": {
                    "date_column": date_column,
                    "description_column": description_column,
                    "amount_column": amount_column,
                    "debit_column": debit_column,
                    "credit_column": credit_column,
                },
            },
            status=status.HTTP_201_CREATED,
        )


class ClassificationRuleListCreateView(OrganizationQuerySetMixin, GenericAPIView):
    queryset = ClassificationRule.objects.select_related("category", "property_link")
    serializer_class = ClassificationRuleSerializer
    permission_classes = [CanAccessAccounting]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)
        serializer = self.get_serializer(self.get_queryset().order_by("-priority", "id"), many=True)
        return Response(serializer.data)

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        category = serializer.validated_data.get("category")
        if category and not _category_allowed_for_organization(category, organization):
            return Response({"category": "Invalid category for this organization."}, status=status.HTTP_400_BAD_REQUEST)

        property_link = serializer.validated_data.get("property_link")
        if property_link and property_link.organization_id != organization.id:
            return Response(
                {"property_link": "Invalid property for this organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        rule = serializer.save(organization=organization)
        return Response(self.get_serializer(rule).data, status=status.HTTP_201_CREATED)


class ClassificationRuleDetailView(OrganizationQuerySetMixin, GenericAPIView):
    queryset = ClassificationRule.objects.select_related("category", "property_link")
    serializer_class = ClassificationRuleSerializer
    permission_classes = [CanAccessAccounting]

    def _get_instance(self, pk):
        return self.get_queryset().filter(pk=pk).first()

    def patch(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        instance = self._get_instance(pk)
        if not instance:
            return Response({"detail": "Rule not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)

        category = serializer.validated_data.get("category")
        if category and not _category_allowed_for_organization(category, organization):
            return Response({"category": "Invalid category for this organization."}, status=status.HTTP_400_BAD_REQUEST)

        property_link = serializer.validated_data.get("property_link")
        if property_link and property_link.organization_id != organization.id:
            return Response(
                {"property_link": "Invalid property for this organization."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer.save()
        return Response(serializer.data)

    def delete(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        instance = self._get_instance(pk)
        if not instance:
            return Response({"detail": "Rule not found."}, status=status.HTTP_404_NOT_FOUND)
        instance.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AutoClassifyView(APIView):
    permission_classes = [CanAccessAccounting]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        rules = list(
            ClassificationRule.objects.filter(
                organization=organization,
                is_active=True,
            )
            .select_related("category", "property_link")
            .order_by("-priority", "id")
        )
        pending_transactions = list(
            ImportedTransaction.objects.filter(
                organization=organization,
                status=ImportedTransaction.STATUS_PENDING,
            ).select_related("category", "property_link")
        )
        if not rules or not pending_transactions:
            remaining = ImportedTransaction.objects.filter(
                organization=organization,
                status=ImportedTransaction.STATUS_PENDING,
            ).count()
            return Response({"classified": 0, "remaining": remaining})

        classified = 0
        usage_map = defaultdict(int)
        with db_transaction.atomic():
            for imported_transaction in pending_transactions:
                if imported_transaction.category_id:
                    continue
                for rule in rules:
                    if not _classification_rule_matches(rule, imported_transaction):
                        continue

                    imported_transaction.category = rule.category
                    imported_transaction.status = ImportedTransaction.STATUS_CATEGORIZED
                    update_fields = ["category", "status"]
                    if rule.property_link_id:
                        imported_transaction.property_link = rule.property_link
                        update_fields.append("property_link")
                    imported_transaction.save(update_fields=update_fields)

                    usage_map[rule.id] += 1
                    classified += 1
                    break

            if usage_map:
                for rule in rules:
                    increment = usage_map.get(rule.id)
                    if not increment:
                        continue
                    rule.times_used = (rule.times_used or 0) + increment
                    rule.save(update_fields=["times_used"])

        remaining = ImportedTransaction.objects.filter(
            organization=organization,
            status=ImportedTransaction.STATUS_PENDING,
        ).count()
        return Response({"classified": classified, "remaining": remaining})



