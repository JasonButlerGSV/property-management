from calendar import monthrange
from datetime import date, datetime, timedelta
from collections import defaultdict
import csv
from decimal import Decimal
from typing import Dict, Iterable
import io
import json
import logging
import os
import random
import uuid
import hashlib

from django.conf import settings
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction as db_transaction
from django.db.models import (
    Case,
    Count,
    DecimalField,
    Exists,
    ExpressionWrapper,
    F,
    IntegerField,
    Max,
    OuterRef,
    Q,
    Sum,
    Value,
    When,
)
from django.db.models.functions import Coalesce, TruncDate, TruncMonth
from django.http import FileResponse, HttpResponse, QueryDict
from xml.sax.saxutils import escape
from django.utils.text import slugify
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt
from rest_framework_simplejwt.views import TokenObtainPairView
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError, NotFound
from rest_framework.generics import GenericAPIView
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import (
    OrganizationQuerySetMixin,
    check_plan_limits,
    count_staff_users_for_organization,
    resolve_request_organization,
)
from .accounting_periods import PeriodLockedError, close_period, ensure_period_open
from .payment_posting import post_payment
from .models import (
    Budget,
    BudgetLine,
    AccountingCategory,
    Lead,
    LeadActivity,
    BankAccount,
    ImportedTransaction,
    ClassificationRule,
    BankReconciliation,
    ReconciliationMatch,
    TransactionImport,
    Document,
    DocumentTemplate,
    Expense,
    Lease,
    LateFeeRule,
    ManagementFeeRule,
    MaintenanceRequest,
    Message,
    Notification,
    Organization,
    OrganizationInvitation,
    OwnerStatement,
    OwnerDistribution,
    Payment,
    Property,
    BlogPost,
    RentalApplication,
    RentLedgerEntry,
    SecurityDepositLedger,
    ScreeningRequest,
    Tenant,
    Transaction,
    JournalEntry,
    JournalEntryLine,
    JournalEntryTemplate,
    AccountingPeriod,
    RecurringTransaction,
    Unit,
    Vendor,
    VendorInvitation,
    UserProfile,
    WorkOrder,
    AgentProfile,
    AIUsageLog,
    CustomSkill,
    LeaseEscalationRule,
    LeaseRentHistory,
    ListingPhoto,
    PropertyPhoto,
    SecurityDepositDisposition,
)
from .permissions import (
    CanAccessAccounting,
    IsLandlord,
    IsMaintenanceStaff,
    IsManagerOrAbove,
    IsNotReadOnly,
    IsOrgAdmin,
    IsTenant,
)
from .rent_charges import generate_rent_charges_for_organization
from .lease_escalations import apply_escalation, evaluate_due_escalations, preview_escalation_schedule
from .serializers import (
    AccountingCategorySerializer,
    BudgetSerializer,
    DocumentSerializer,
    DocumentTemplateSerializer,
    ExpenseSerializer,
    LeaseSerializer,
    LateFeeRuleSerializer,
    ManagementFeeRuleSerializer,
    MaintenanceRequestSerializer,
    MessageSerializer,
    NotificationSerializer,
    OrganizationInvitationSerializer,
    OrganizationSerializer,
    OwnerStatementSerializer,
    OwnerDistributionSerializer,
    PaymentSerializer,
    PropertySerializer,
    RentLedgerEntrySerializer,
    TransactionSerializer,
    UserSummarySerializer,
    ListingPhotoSerializer,
    PropertyPhotoSerializer,
    PublicUnitListingSerializer,
    RentalApplicationSerializer,
    RentalApplicationPublicSerializer,
    ScreeningRequestSerializer,
    TenantConsentSerializer,
    TenantSerializer,
    UnitSerializer,
    JournalEntrySerializer,
    JournalEntryLineSerializer,
    JournalEntryTemplateSerializer,
    BankAccountSerializer,
    BankReconciliationSerializer,
    ReconciliationDetailSerializer,
    ReconciliationMatchSerializer,
    LeaseEscalationRuleSerializer,
    LeaseRentHistorySerializer,
    AccountingPeriodSerializer,
    RecurringTransactionSerializer,
    BlogPostListSerializer,
    BlogPostDetailSerializer,
    TransactionImportSerializer,
    ImportedTransactionSerializer,
    CSVColumnMappingSerializer,
    ClassificationRuleSerializer,
    AgentProfileSerializer,
    CustomSkillSerializer,
    LeadDetailSerializer,
    SecurityDepositDispositionSerializer,
)
from .signals import recalculate_lease_balances
from .utils import (
    extract_template_placeholders,
    generate_lease_document,
    _build_lease_context,
    render_document_template_content,
    render_template_html_to_pdf,
    _normalize_html_document_content,
    seed_default_templates,
    seed_chart_of_accounts,
    apply_classification_rules,
    auto_match_reconciliation,
    run_all_due_recurring,
    run_recurring_transaction,
)
from .emails import (
    send_application_received,
    send_application_status_update,
    send_lease_fully_executed,
    send_lease_signing_request,
    send_lease_signed_confirmation,
    send_maintenance_request_submitted,
    send_screening_consent_request,
)
from .email_utils import (
    generate_verification_token,
    send_bulk_tenant_message,
    send_lease_welcome_email,
    send_maintenance_update_email,
    send_verification_email,
    send_welcome_email,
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


def ensure_default_categories(organization):
    # Deprecated legacy helper. Kept as a no-op for compatibility while
    # chart-of-accounts seeding is handled by seed_chart_of_accounts().
    return


def resolve_accounting_category(organization, name, category_type):
    queryset = AccountingCategory.objects.filter(
        name=name,
        category_type=category_type,
        organization__isnull=True,
    )
    if organization:
        organization_override = AccountingCategory.objects.filter(
            name=name,
            category_type=category_type,
            organization=organization,
        ).first()
        if organization_override:
            return organization_override
    return queryset.first() or AccountingCategory.objects.create(
        name=name,
        category_type=category_type,
        organization=None,
        is_system=True,
        tax_deductible=category_type == AccountingCategory.TYPE_EXPENSE,
        description="System accounting category",
    )


def _month_range_bounds(target):
    month_start = date(target.year, target.month, 1)
    if target.month == 12:
        next_month = date(target.year + 1, 1, 1)
    else:
        next_month = date(target.year, target.month + 1, 1)
    return month_start, next_month - timedelta(days=1)


def _parse_date_value(value):
    if value is None:
        return None
    if isinstance(value, date):
        return value
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        return None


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


def _month_labels(start_date, end_date):
    months = []
    cursor = date(start_date.year, start_date.month, 1)
    end_marker = date(end_date.year, end_date.month, 1)
    while cursor <= end_marker:
        months.append((cursor.strftime("%Y-%m"), cursor.strftime("%b %Y")))
        if cursor.month == 12:
            cursor = date(cursor.year + 1, 1, 1)
        else:
            cursor = date(cursor.year, cursor.month + 1, 1)
    return months


def _to_float(value):
    if value is None:
        return 0.0
    return float(value)


def _coerce_int(value, default=None):
    if value in (None, ""):
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _month_start(target_date):
    return date(target_date.year, target_date.month, 1)


def _month_end(target_date):
    if target_date.month == 12:
        return date(target_date.year + 1, 1, 1) - timedelta(days=1)
    return date(target_date.year, target_date.month + 1, 1) - timedelta(days=1)


def _month_range(start_date, end_date):
    months = []
    cursor = _month_start(start_date)
    final = _month_start(end_date)
    while cursor <= final:
        months.append(cursor)
        cursor = _month_start(date(cursor.year + 1, 1, 1) if cursor.month == 12 else date(cursor.year, cursor.month + 1, 1))
    return months


def _resolve_reporting_category(organization, category_name, category_type):
    if not organization:
        return AccountingCategory.objects.filter(
            name=category_name,
            category_type=category_type,
            organization__isnull=True,
        ).first()
    category = AccountingCategory.objects.filter(
        organization=organization, name=category_name, category_type=category_type
    ).first()
    if category:
        return category
    category = AccountingCategory.objects.filter(
        name=category_name,
        category_type=category_type,
        organization__isnull=True,
    ).first()
    if category:
        return category
    return AccountingCategory.objects.create(
        organization=organization if organization else None,
        name=category_name,
        category_type=category_type,
        is_system=False,
        tax_deductible=category_type == AccountingCategory.TYPE_EXPENSE,
    )


def _latest_lease_balances(org, lease_ids):
    if not lease_ids:
        return {}
    latest_ids = (
        RentLedgerEntry.objects.filter(
            organization=org, lease_id__in=lease_ids
        )
        .values("lease_id")
        .annotate(last_id=Max("id"))
        .values_list("lease_id", "last_id")
    )
    balance_map = {}
    latest_lookup = {lease_id: entry_id for lease_id, entry_id in latest_ids}
    if not latest_lookup:
        return balance_map
    balances = RentLedgerEntry.objects.filter(id__in=latest_lookup.values()).values_list(
        "lease_id", "balance"
    )
    for lease_id, balance in balances:
        balance_map[lease_id] = balance
    return balance_map


def _to_decimal(value):
    if value in (None, ""):
        return Decimal("0.00")
    try:
        return Decimal(str(value))
    except (TypeError, ValueError, ArithmeticError):
        return Decimal("0.00")


def _ensure_chart_of_accounts(organization):
    if not organization:
        return
    try:
        seed_chart_of_accounts(organization)
    except Exception:
        logger = logging.getLogger(__name__)
        logger.exception(
            "Failed to seed default chart of accounts for organization=%s", organization.id
        )


_TEMPLATE_TYPE_TO_DOCUMENT_TYPE = {
    DocumentTemplate.TYPE_MOVE_IN_CHECKLIST: Document.TYPE_INSPECTION_REPORT,
    DocumentTemplate.TYPE_NOTICE_TO_VACATE: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_RENT_INCREASE_NOTICE: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_LATE_RENT_NOTICE: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_LEASE_VIOLATION_NOTICE: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_MAINTENANCE_ENTRY_NOTICE: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_WELCOME_LETTER: Document.TYPE_OTHER,
    DocumentTemplate.TYPE_SECURITY_DEPOSIT_RETURN: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_PET_AGREEMENT: Document.TYPE_LEASE_AGREEMENT,
    DocumentTemplate.TYPE_CUSTOM: Document.TYPE_OTHER,
}


def _ensure_default_document_templates(organization):
    if not organization:
        return
    try:
        seed_default_templates(organization)
    except Exception:
        logger.exception(
            "Failed to seed default document templates for organization=%s",
            organization.id,
        )


def _template_document_type(template_type):
    return _TEMPLATE_TYPE_TO_DOCUMENT_TYPE.get(template_type, Document.TYPE_OTHER)


def _format_money(value):
    if value in (None, ""):
        return ""
    try:
        return f"${Decimal(str(value)):,.2f}"
    except (ArithmeticError, TypeError, ValueError):
        return str(value)


def _to_decimal_or_none(value):
    if value in (None, ""):
        return None
    normalized = str(value).replace("$", "").replace(",", "").replace("%", "").strip()
    if not normalized:
        return None
    try:
        return Decimal(normalized)
    except (ArithmeticError, TypeError, ValueError):
        return None


def _build_property_address(property_obj):
    if not property_obj:
        return ""
    parts = [
        property_obj.address_line1 or "",
        property_obj.address_line2 or "",
    ]
    city_state_zip = ", ".join(
        [part for part in [property_obj.city, property_obj.state, property_obj.zip_code] if part]
    ).strip()
    if city_state_zip:
        parts.append(city_state_zip)
    return ", ".join([part for part in parts if part]).strip()


def _resolve_landlord_name(request, organization):
    user = getattr(request, "user", None)
    if user and user.is_authenticated:
        full_name = f"{user.first_name or ''} {user.last_name or ''}".strip()
        if full_name:
            return full_name
        if user.username:
            return user.username

    owner = getattr(organization, "owner", None)
    if owner:
        owner_name = f"{owner.first_name or ''} {owner.last_name or ''}".strip()
        if owner_name:
            return owner_name
        if owner.username:
            return owner.username
    return "Property Manager"


def _build_template_context(request, organization, lease=None, tenant=None, extra_fields=None):
    unit = None
    property_obj = None
    if lease:
        unit = lease.unit
        property_obj = lease.unit.property if lease.unit else None
        tenant = tenant or lease.tenant

    tenant_first_name = getattr(tenant, "first_name", "") if tenant else ""
    tenant_last_name = getattr(tenant, "last_name", "") if tenant else ""
    tenant_name = f"{tenant_first_name} {tenant_last_name}".strip()
    tenant_name = tenant_name or "Tenant"

    landlord_email = ""
    if getattr(request, "user", None) and request.user.is_authenticated:
        landlord_email = request.user.email or ""
    if not landlord_email:
        owner = getattr(organization, "owner", None)
        landlord_email = getattr(owner, "email", "") if owner else ""

    current_rent = getattr(lease, "monthly_rent", None)
    security_deposit = getattr(lease, "security_deposit", None)

    context = {
        "organization_name": organization.name if organization else "",
        "landlord_name": _resolve_landlord_name(request, organization),
        "landlord_email": landlord_email,
        "landlord_phone": "",
        "tenant_name": tenant_name,
        "tenant_first_name": tenant_first_name,
        "tenant_last_name": tenant_last_name,
        "tenant_email": getattr(tenant, "email", "") if tenant else "",
        "tenant_phone": getattr(tenant, "phone", "") if tenant else "",
        "property_name": getattr(property_obj, "name", "") if property_obj else "",
        "property_address": _build_property_address(property_obj),
        "unit_number": getattr(unit, "unit_number", "") if unit else "",
        "lease_start_date": str(lease.start_date) if lease and lease.start_date else "",
        "lease_end_date": str(lease.end_date) if lease and lease.end_date else "",
        "current_rent": _format_money(current_rent),
        "new_rent": "",
        "change_amount": "",
        "change_percent": "",
        "security_deposit": _format_money(security_deposit),
        "amount_due": _format_money(current_rent),
        "rent_due_day": "1",
        "date": timezone.localdate().isoformat(),
        "document_title": "",
        "body_text": "",
        "additional_notes": "",
        "reason": "",
        "deductions": "",
        "deposit_return_amount": "",
        "deposit_notes": "",
    }

    merged_extras = {}
    if isinstance(extra_fields, dict):
        merged_extras = {str(key): value for key, value in extra_fields.items()}
        for key, value in merged_extras.items():
            context[key] = "" if value is None else str(value)

    current_rent_decimal = _to_decimal_or_none(current_rent)
    new_rent_decimal = _to_decimal_or_none(merged_extras.get("new_rent"))
    if new_rent_decimal is not None:
        context["new_rent"] = _format_money(new_rent_decimal)

    if current_rent_decimal is not None and new_rent_decimal is not None:
        delta = new_rent_decimal - current_rent_decimal
        context["change_amount"] = _format_money(delta)
        if current_rent_decimal != Decimal("0"):
            percent = (delta / current_rent_decimal) * Decimal("100")
            context["change_percent"] = f"{percent.quantize(Decimal('0.01'))}"

    return {str(key): "" if value is None else str(value) for key, value in context.items()}


def _resolve_chart_account(
    organization,
    account_id=None,
    account_code=None,
    account_name=None,
    fallback_code=None,
):
    if organization is None:
        return None

    candidates = []
    if account_id:
        try:
            candidates.append(("id", int(account_id)))
        except (TypeError, ValueError):
            pass
    if account_code:
        candidates.append(("code", str(account_code).strip()))
    if account_name:
        candidates.append(("name", str(account_name).strip()))
    if fallback_code:
        candidates.append(("code", str(fallback_code).strip()))

    if account_code is not None and account_code not in ("", "0"):
        candidates.append(("code", str(account_code).strip()))

    for key, value in candidates:
        if not value:
            continue
        if key == "id":
            acct = AccountingCategory.objects.filter(
                organization=organization, id=value, is_active=True
            ).first()
            if acct:
                return acct
        elif key == "code":
            acct = AccountingCategory.objects.filter(
                Q(organization=organization) | Q(organization__isnull=True),
                account_code=value,
                is_active=True,
            ).first()
            if acct:
                return acct
        elif key == "name":
            acct = AccountingCategory.objects.filter(
                Q(organization=organization) | Q(organization__isnull=True),
                name=value,
                is_active=True,
            ).first()
            if acct:
                return acct
    return None


def _validate_account_can_post(account):
    if account.is_system and account.parent_account_id is None and account.is_header is False:
        # Allow system leaf accounts (e.g. seeded accounts).
        return True
    if account.is_header:
        raise ValidationError("Cannot post to a header account.")
    if not account.is_active:
        raise ValidationError("Cannot post to an inactive account.")


def _period_is_locked(organization, entry_date):
    return AccountingPeriod.objects.filter(
        organization=organization,
        is_locked=True,
        period_start__lte=entry_date,
        period_end__gte=entry_date,
    ).exists()


def _normalize_journal_lines(lines):
    total_debit = Decimal("0.00")
    total_credit = Decimal("0.00")

    for line in lines:
        if not isinstance(line, dict):
            raise ValidationError("Each journal line must be an object.")
        debit = _to_decimal(line.get("debit_amount"))
        credit = _to_decimal(line.get("credit_amount"))
        if debit > 0 and credit > 0:
            raise ValidationError("Each line cannot have both debit and credit.")
        if debit <= 0 and credit <= 0:
            raise ValidationError("Each line must have either debit or credit amount.")
        account = line.get("account")
        if account is None:
            raise ValidationError("Each line requires an account.")
        if not hasattr(account, "id"):
            account = _resolve_chart_account(
                None if line.get("organization") is None else line["organization"],
                account_id=account,
            )
        if account is None:
            raise ValidationError("Invalid account in journal line.")
        _validate_account_can_post(account)
        total_debit += debit
        total_credit += credit

    if total_debit != total_credit:
        raise ValidationError("Journal entry must be balanced (total debits must equal total credits).")
    return total_debit, total_credit


def _posted_line_queryset(
    organization,
    property_id=None,
    account_id=None,
    date_from=None,
    date_to=None,
):
    queryset = JournalEntryLine.objects.filter(
        journal_entry__organization=organization,
        journal_entry__status=JournalEntry.STATUS_POSTED,
    ).select_related("journal_entry", "account", "property", "unit", "tenant", "lease")

    if property_id:
        property_id = _coerce_int(property_id)
    if property_id:
        queryset = queryset.filter(
            Q(property_id=property_id) | Q(journal_entry__property_id=property_id)
        )
    if account_id:
        queryset = queryset.filter(account_id=account_id)
    if date_from:
        queryset = queryset.filter(journal_entry__entry_date__gte=date_from)
    if date_to:
        queryset = queryset.filter(journal_entry__entry_date__lte=date_to)
    return queryset


_BUDGET_MONTH_FIELDS = (
    (1, "jan"),
    (2, "feb"),
    (3, "mar"),
    (4, "apr"),
    (5, "may"),
    (6, "jun"),
    (7, "jul"),
    (8, "aug"),
    (9, "sep"),
    (10, "oct"),
    (11, "nov"),
    (12, "dec"),
)
from .security_deposits import prepare_disposition
from .owner_distributions import compute_distributable, create_distribution, post_distribution, cancel_distribution


def _budget_month_indices(budget_year, date_from=None, date_to=None):
    year_start = date(budget_year, 1, 1)
    year_end = date(budget_year, 12, 31)

    start = date_from or year_start
    end = date_to or year_end
    start = max(start, year_start)
    end = min(end, year_end)

    if end < start:
        return set()

    indices = set()
    cursor = date(start.year, start.month, 1)
    while cursor <= end:
        indices.add(cursor.month)
        if cursor.month == 12:
            cursor = date(cursor.year + 1, 1, 1)
        else:
            cursor = date(cursor.year, cursor.month + 1, 1)
    return indices


def _budget_line_month_total(line, month_indices):
    if not month_indices:
        return Decimal("0.00")

    total = Decimal("0.00")
    for month, field_name in _BUDGET_MONTH_FIELDS:
        if month not in month_indices:
            continue
        total += getattr(line, field_name) or Decimal("0.00")
    return total


def _account_running_balance(lines):
    balance = Decimal("0.00")
    rows = []
    for line in lines:
        account = line.account
        debit = line.debit_amount or Decimal("0.00")
        credit = line.credit_amount or Decimal("0.00")
        if account.normal_balance == AccountingCategory.NORMAL_BALANCE_CREDIT:
            balance += (credit - debit)
        else:
            balance += (debit - credit)
        rows.append(
            {
                "line_id": line.id,
                "entry_id": line.journal_entry_id,
                "entry_date": str(line.journal_entry.entry_date),
                "memo": line.journal_entry.memo,
                "account_id": account.id,
                "account_name": account.name,
                "account_code": account.account_code,
                "debit_amount": _to_float(debit),
                "credit_amount": _to_float(credit),
                "balance": _to_float(balance),
                "property_id": line.property_id,
                "property_name": line.property.name if line.property else None,
                "unit_name": line.unit.unit_number if line.unit else None,
                "tenant_id": line.tenant_id,
                "lease_id": line.lease_id,
            }
        )
    return rows, balance


def _build_pnl_report_data(organization, date_from=None, date_to=None, property_id=None):
    date_from = date_from or date(timezone.now().year, 1, 1)
    date_to = date_to or timezone.now().date()
    lines = _posted_line_queryset(
        organization,
        property_id=property_id,
        date_from=date_from,
        date_to=date_to,
    )
    income_account_types = [AccountingCategory.TYPE_INCOME, AccountingCategory.ACCOUNT_TYPE_REVENUE]
    expense_account_types = [AccountingCategory.ACCOUNT_TYPE_EXPENSE]
    income_amount_expr = ExpressionWrapper(
        F("credit_amount") - F("debit_amount"),
        output_field=DecimalField(max_digits=14, decimal_places=2),
    )
    expense_amount_expr = ExpressionWrapper(
        F("debit_amount") - F("credit_amount"),
        output_field=DecimalField(max_digits=14, decimal_places=2),
    )
    decimal_zero = Value(Decimal("0.00"), output_field=DecimalField(max_digits=14, decimal_places=2))

    income_lines = (
        lines.filter(account__account_type__in=income_account_types)
        .values("account__name")
        .annotate(total=Coalesce(Sum(income_amount_expr), decimal_zero))
        .order_by("account__name")
    )
    expense_lines = (
        lines.filter(account__account_type__in=expense_account_types)
        .values("account__name")
        .annotate(total=Coalesce(Sum(expense_amount_expr), decimal_zero))
        .order_by("account__name")
    )

    total_income = (
        lines.filter(account__account_type__in=income_account_types).aggregate(
            total=Coalesce(Sum(income_amount_expr), decimal_zero)
        )["total"]
        or Decimal("0.00")
    )
    total_expenses = (
        lines.filter(account__account_type__in=expense_account_types).aggregate(
            total=Coalesce(Sum(expense_amount_expr), decimal_zero)
        )["total"]
        or Decimal("0.00")
    )

    return {
        "property_id": property_id,
        "date_from": str(date_from),
        "date_to": str(date_to),
        "income": [
            {"category": row["account__name"] or "Uncategorized", "total": _to_float(row["total"])} for row in income_lines
        ],
        "expenses": [
            {"category": row["account__name"] or "Uncategorized", "total": _to_float(row["total"])} for row in expense_lines
        ],
        "total_income": _to_float(total_income),
        "total_expenses": _to_float(total_expenses),
        "noi": _to_float(total_income - total_expenses),
        "total_income_current_month": _to_float(total_income),
        "total_expenses_current_month": _to_float(total_expenses),
        "noi_current_month": _to_float(total_income - total_expenses),
        "net_income": _to_float(total_income - total_expenses),
    }


def _to_decimal_change_pct(current, compare):
    if compare == Decimal("0.00"):
        return Decimal("0.00")
    return ((current - compare) / compare * Decimal("100.00")).quantize(Decimal("0.01"))


def _build_comparative_category_variance(current_rows, compare_rows):
    current_map = {row["category"]: _to_decimal(row["total"]) for row in current_rows}
    compare_map = {row["category"]: _to_decimal(row["total"]) for row in compare_rows}
    categories = sorted(set(current_map.keys()) | set(compare_map.keys()))
    rows = []
    for category in categories:
        current = current_map.get(category, Decimal("0.00"))
        compare = compare_map.get(category, Decimal("0.00"))
        change = current - compare
        rows.append(
            {
                "category": category,
                "current": _to_float(current),
                "compare": _to_float(compare),
                "change": _to_float(change),
                "change_pct": _to_float(_to_decimal_change_pct(current, compare)),
            }
        )
    return rows


def _build_balance_sheet_report_data(organization, as_of=None, property_id=None):
    as_of = as_of or timezone.now().date()
    decimal_zero = Value(Decimal("0.00"), output_field=DecimalField(max_digits=14, decimal_places=2))
    lines = _posted_line_queryset(organization, property_id=property_id, date_to=as_of)

    by_account_type = defaultdict(lambda: [])
    account_rows = (
        lines.values(
            "account_id",
            "account__account_code",
            "account__name",
            "account__account_type",
            "account__normal_balance",
        )
        .annotate(
            debit_total=Coalesce(Sum("debit_amount"), decimal_zero),
            credit_total=Coalesce(Sum("credit_amount"), decimal_zero),
        )
        .order_by("account__account_code")
    )

    for row in account_rows:
        debit_total = row["debit_total"] or Decimal("0.00")
        credit_total = row["credit_total"] or Decimal("0.00")
        amount = debit_total - credit_total
        if row["account__normal_balance"] == AccountingCategory.NORMAL_BALANCE_CREDIT:
            amount = -amount
        by_account_type[row["account__account_type"]].append(
            {
                "account_id": row["account_id"],
                "account_code": row["account__account_code"],
                "name": row["account__name"],
                "balance": _to_float(amount),
            }
        )

    income_account_types = [AccountingCategory.TYPE_INCOME, AccountingCategory.ACCOUNT_TYPE_REVENUE]
    expense_account_types = [AccountingCategory.ACCOUNT_TYPE_EXPENSE]
    revenue_total = (
        lines.filter(account__account_type__in=income_account_types)
        .aggregate(total=Coalesce(Sum("credit_amount"), decimal_zero))["total"]
    )
    expense_total = (
        lines.filter(account__account_type__in=expense_account_types)
        .aggregate(total=Coalesce(Sum("debit_amount"), decimal_zero))["total"]
    )
    retained_earnings = (revenue_total or Decimal("0.00")) - (expense_total or Decimal("0.00"))

    assets = by_account_type.get(AccountingCategory.ACCOUNT_TYPE_ASSET, [])
    liabilities = by_account_type.get(AccountingCategory.ACCOUNT_TYPE_LIABILITY, [])
    equity = by_account_type.get(AccountingCategory.ACCOUNT_TYPE_EQUITY, [])
    equity_total = sum(Decimal(str(row["balance"])) for row in equity)
    total_assets = sum(Decimal(str(row["balance"])) for row in assets)
    total_liabilities = sum(Decimal(str(row["balance"])) for row in liabilities)
    total_equity = equity_total + retained_earnings

    return {
        "as_of": str(as_of),
        "property_id": property_id,
        "assets": assets,
        "liabilities": liabilities,
        "equity": equity + [{"account_id": "retained_earnings", "account_code": "RE", "name": "Retained Earnings", "balance": _to_float(retained_earnings)}],
        "totals": {
            "total_assets": _to_float(total_assets),
            "total_liabilities": _to_float(total_liabilities),
            "total_equity": _to_float(total_equity),
            "retained_earnings": _to_float(retained_earnings),
        },
        "verification": {
            "is_balanced": total_assets == (total_liabilities + total_equity),
        },
    }


def _build_trial_balance_report_data(organization, as_of=None, property_id=None):
    as_of = as_of or timezone.now().date()
    lines = _posted_line_queryset(organization, property_id=property_id, date_to=as_of)
    rows = lines.values(
        "account_id",
        "account__account_code",
        "account__name",
        "account__account_type",
    ).annotate(
        debit_total=Coalesce(Sum("debit_amount"), Value(Decimal("0.00"))),
        credit_total=Coalesce(Sum("credit_amount"), Value(Decimal("0.00"))),
    )

    payload = []
    total_debits = Decimal("0.00")
    total_credits = Decimal("0.00")
    for row in rows:
        debit_total = row["debit_total"] or Decimal("0.00")
        credit_total = row["credit_total"] or Decimal("0.00")
        total_debits += debit_total
        total_credits += credit_total
        payload.append(
            {
                "account_id": row["account_id"],
                "account_code": row["account__account_code"],
                "account_name": row["account__name"],
                "account_type": row["account__account_type"],
                "debit_total": _to_float(debit_total),
                "credit_total": _to_float(credit_total),
                "net_balance": _to_float(debit_total - credit_total),
            }
        )

    return {
        "as_of": str(as_of),
        "property_id": property_id,
        "rows": payload,
        "totals": {
            "total_debit": _to_float(total_debits),
            "total_credit": _to_float(total_credits),
            "is_balanced": total_debits == total_credits,
        },
    }


def _build_general_ledger_report_data(organization, date_from=None, date_to=None, property_id=None, account_id=None):
    account_id = _coerce_int(account_id)
    lines = _posted_line_queryset(organization, property_id=property_id, date_from=date_from, date_to=date_to).order_by(
        "journal_entry__entry_date", "journal_entry_id", "id"
    )
    if account_id:
        account = AccountingCategory.objects.filter(id=account_id, is_active=True).first()
        if not account:
            return None
        account_lines = lines.filter(account_id=account_id)
        rows, balance = _account_running_balance(account_lines)
        return {
            "account": {
                "id": account.id,
                "name": account.name,
                "account_code": account.account_code,
            },
            "rows": rows,
            "ending_balance": _to_float(balance),
        }

    grouped = {}
    for line in lines.select_related("account"):
        grouped.setdefault(line.account_id, []).append(line)

    report = []
    for account_id_key, account_lines in grouped.items():
        account = account_lines[0].account
        rows, balance = _account_running_balance(account_lines)
        report.append(
            {
                "account": {
                    "id": account.id,
                    "name": account.name,
                    "account_code": account.account_code,
                },
                "rows": rows,
                "ending_balance": _to_float(balance),
            }
        )
    report.sort(key=lambda row: row["account"]["account_code"] or str(row["account"]["id"]))
    return {"rows": report}


def _build_rent_roll_report_data(organization, property_id=None, month_start=None):
    property_id = _coerce_int(property_id)
    rent_income_category = _resolve_reporting_category(
        organization,
        "Rent Income",
        AccountingCategory.TYPE_INCOME,
    )
    now = timezone.now().date()
    if not month_start:
        month_start = date(now.year, now.month, 1)
    month_end = _month_end(month_start)

    leases = Lease.objects.filter(organization=organization, is_active=True).select_related(
        "tenant", "unit", "unit__property"
    )
    if property_id:
        leases = leases.filter(unit__property_id=property_id)
    leases = list(leases)
    lease_ids = [lease.id for lease in leases]

    charge_amount_by_lease = {}
    payment_amount_by_lease = {}
    if lease_ids:
        charge_lookup = Q(lease_id__in=lease_ids) | Q(
            lease__isnull=True,
            journal_entry__source_id__in=lease_ids,
        )
        charge_amount_by_lease = dict(
            JournalEntryLine.objects.filter(
                journal_entry__organization=organization,
                journal_entry__status=JournalEntry.STATUS_POSTED,
                journal_entry__source_type="rent_charge",
                journal_entry__entry_date__gte=month_start,
                journal_entry__entry_date__lte=month_end,
                debit_amount__gt=0,
            )
            .filter(charge_lookup)
            .annotate(
                lease_key=Case(
                    When(lease_id__isnull=False, then=F("lease_id")),
                    default=F("journal_entry__source_id"),
                    output_field=IntegerField(),
                )
            )
            .values("lease_key")
            .annotate(total=Sum("debit_amount"))
            .values_list("lease_key", "total")
        )
        payment_amount_by_lease = dict(
            Payment.objects.filter(
                organization=organization,
                status=Payment.STATUS_COMPLETED,
                lease_id__in=lease_ids,
                payment_date__gte=month_start,
                payment_date__lte=month_end,
            )
            .values("lease_id")
            .annotate(total=Sum("amount"))
            .values_list("lease_id", "total")
        )

    rows = []
    total_expected_rent = Decimal("0.00")
    total_collected = Decimal("0.00")
    total_outstanding = Decimal("0.00")
    total_month_charges_generated = Decimal("0.00")
    total_month_payments_received = Decimal("0.00")
    total_month_charge_outstanding = Decimal("0.00")

    for lease in leases:
        monthly_rent = lease.monthly_rent or Decimal("0.00")
        total_expected_rent += monthly_rent

        collected_this_month = (
            Transaction.objects.filter(
                organization=organization,
                lease=lease,
                transaction_type=Transaction.TYPE_INCOME,
                category=rent_income_category,
                date__gte=month_start,
                date__lte=month_end,
            ).aggregate(total=Sum("amount"))["total"]
            or Decimal("0.00")
        )
        collected_total = (
            Transaction.objects.filter(
                organization=organization,
                lease=lease,
                transaction_type=Transaction.TYPE_INCOME,
                category=rent_income_category,
            ).aggregate(total=Sum("amount"))["total"]
            or Decimal("0.00")
        )
        total_collected += collected_this_month
        balance_due = max(Decimal("0.00"), monthly_rent - collected_this_month)
        total_outstanding += balance_due

        current_month_charge = _to_decimal(charge_amount_by_lease.get(lease.id))
        current_month_payment = _to_decimal(payment_amount_by_lease.get(lease.id))
        charge_generated = current_month_charge > Decimal("0.00")
        charge_paid = charge_generated and current_month_payment >= current_month_charge
        charge_outstanding = max(
            Decimal("0.00"),
            current_month_charge - current_month_payment,
        )
        total_month_charges_generated += current_month_charge
        total_month_payments_received += current_month_payment
        total_month_charge_outstanding += charge_outstanding

        last_payment = (
            Transaction.objects.filter(
                organization=organization,
                lease=lease,
                transaction_type=Transaction.TYPE_INCOME,
                category=rent_income_category,
            )
            .order_by("-date", "-id")
            .first()
        )
        last_payment_date = last_payment.date if last_payment else None
        days_since_last = (now - last_payment_date).days if last_payment_date else None
        if balance_due <= Decimal("0.00"):
            status_label = "current"
        elif days_since_last is not None and days_since_last >= 30:
            status_label = "delinquent"
        else:
            status_label = "overdue"

        rows.append(
            {
                "lease_id": lease.id,
                "tenant_name": f"{lease.tenant.first_name} {lease.tenant.last_name}".strip(),
                "property_id": lease.unit.property.id if lease.unit and lease.unit.property else None,
                "unit_id": lease.unit.id if lease.unit else None,
                "property_name": lease.unit.property.name if lease.unit and lease.unit.property else "",
                "unit_number": lease.unit.unit_number if lease.unit else "",
                "unit_name": lease.unit.unit_number if lease.unit else "",
                "property": lease.unit.property.name if lease.unit and lease.unit.property else "",
                "unit": lease.unit.unit_number if lease.unit else "",
                "monthly_rent": _to_float(monthly_rent),
                "last_payment_date": str(last_payment_date) if last_payment_date else None,
                "days_since_last_payment": days_since_last,
                "balance_due": _to_float(balance_due),
                "status": status_label,
                "collected_total": _to_float(collected_total),
                "charge_generated": charge_generated,
                "charge_paid": charge_paid,
                "charge_amount": _to_float(current_month_charge),
                "payments_received_this_month": _to_float(current_month_payment),
                "outstanding_balance": _to_float(charge_outstanding),
            }
        )

    collection_rate = (
        (float(total_collected) / float(total_expected_rent) * 100.0)
        if total_expected_rent > 0
        else 0.0
    )

    return {
        "rows": rows,
        "summary": {
            "total_expected_rent": float(total_expected_rent),
            "total_collected": float(total_collected),
            "total_outstanding": float(total_outstanding),
            "collection_rate": collection_rate,
            "month": month_start.strftime("%Y-%m"),
            "month_charges_generated": float(total_month_charges_generated),
            "month_payments_received": float(total_month_payments_received),
            "month_charge_outstanding": float(total_month_charge_outstanding),
        },
    }


def _empty_aging_summary():
    return {
        "total_current": 0.0,
        "total_1_30": 0.0,
        "total_31_60": 0.0,
        "total_61_90": 0.0,
        "total_91_plus": 0.0,
        "total_outstanding": 0.0,
        "tenant_count": 0,
        "delinquent_count": 0,
    }


def _build_ar_aging_report_data(
    organization, as_of=None, property_id=None, include_charges=False
):
    """Build AR aging report data using charge-level FIFO allocation."""
    as_of = as_of or timezone.localdate()
    property_id = _coerce_int(property_id)

    charge_types = [RentLedgerEntry.TYPE_CHARGE, RentLedgerEntry.TYPE_LATE_FEE]
    reduce_types = [
        RentLedgerEntry.TYPE_PAYMENT,
        RentLedgerEntry.TYPE_CREDIT,
        RentLedgerEntry.TYPE_ADJUSTMENT,
    ]

    lease_ids_with_charges = set(
        RentLedgerEntry.objects.filter(
            organization=organization,
            entry_type__in=charge_types,
            date__lte=as_of,
        )
        .values_list("lease_id", flat=True)
        .distinct()
    )

    leases_qs = Lease.objects.filter(id__in=lease_ids_with_charges).select_related(
        "tenant", "unit", "unit__property"
    )
    if property_id:
        leases_qs = leases_qs.filter(unit__property_id=property_id)

    leases = list(leases_qs)
    if not leases:
        return {
            "as_of": str(as_of),
            "property_id": property_id,
            "include_charges": bool(include_charges),
            "bucket_method": "charge_date",
            "rows": [],
            "summary": _empty_aging_summary(),
        }

    lease_ids = [lease.id for lease in leases]
    ledger_entries = list(
        RentLedgerEntry.objects.filter(
            organization=organization,
            lease_id__in=lease_ids,
            date__lte=as_of,
        ).order_by("date", "id")
    )

    entries_by_lease = defaultdict(list)
    for entry in ledger_entries:
        entries_by_lease[entry.lease_id].append(entry)

    last_payment_dates = dict(
        Payment.objects.filter(
            organization=organization,
            lease_id__in=lease_ids,
            status=Payment.STATUS_COMPLETED,
            payment_date__lte=as_of,
        )
        .values("lease_id")
        .annotate(last_date=Max("payment_date"))
        .values_list("lease_id", "last_date")
    )

    rows = []
    summary_current = Decimal("0.00")
    summary_1_30 = Decimal("0.00")
    summary_31_60 = Decimal("0.00")
    summary_61_90 = Decimal("0.00")
    summary_91_plus = Decimal("0.00")
    delinquent_count = 0

    for lease in leases:
        entries = entries_by_lease.get(lease.id, [])
        charges = []
        reduction_pool = Decimal("0.00")

        for entry in entries:
            amt = _to_decimal(entry.amount)
            if entry.entry_type in charge_types:
                charges.append(
                    {
                        "entry_id": entry.id,
                        "date": entry.date,
                        "description": entry.description or "",
                        "amount": abs(amt),
                        "remaining": abs(amt),
                        "entry_type": entry.entry_type,
                    }
                )
            elif entry.entry_type in reduce_types:
                reduction_pool += abs(amt)

        pool = reduction_pool
        for charge in charges:
            if pool <= Decimal("0.00"):
                break
            applied = min(pool, charge["remaining"])
            charge["remaining"] -= applied
            pool -= applied

        lease_current = Decimal("0.00")
        lease_1_30 = Decimal("0.00")
        lease_31_60 = Decimal("0.00")
        lease_61_90 = Decimal("0.00")
        lease_91_plus = Decimal("0.00")
        charge_details = []

        for charge in charges:
            outstanding = charge["remaining"]
            if outstanding <= Decimal("0.00"):
                continue

            days_overdue = (as_of - charge["date"]).days
            if days_overdue <= 0:
                bucket = "current"
                lease_current += outstanding
            elif days_overdue <= 30:
                bucket = "1_30"
                lease_1_30 += outstanding
            elif days_overdue <= 60:
                bucket = "31_60"
                lease_31_60 += outstanding
            elif days_overdue <= 90:
                bucket = "61_90"
                lease_61_90 += outstanding
            else:
                bucket = "91_plus"
                lease_91_plus += outstanding

            if include_charges:
                charge_details.append(
                    {
                        "entry_id": charge["entry_id"],
                        "date": str(charge["date"]),
                        "description": charge["description"],
                        "entry_type": charge["entry_type"],
                        "amount": _to_float(charge["amount"]),
                        "paid": _to_float(charge["amount"] - outstanding),
                        "outstanding": _to_float(outstanding),
                        "days_overdue": days_overdue,
                        "bucket": bucket,
                    }
                )

        total_outstanding = (
            lease_current
            + lease_1_30
            + lease_31_60
            + lease_61_90
            + lease_91_plus
        )

        if total_outstanding <= Decimal("0.00"):
            continue

        past_due = lease_1_30 + lease_31_60 + lease_61_90 + lease_91_plus
        if past_due > Decimal("0.00"):
            delinquent_count += 1

        summary_current += lease_current
        summary_1_30 += lease_1_30
        summary_31_60 += lease_31_60
        summary_61_90 += lease_61_90
        summary_91_plus += lease_91_plus

        rows.append(
            {
                "lease_id": lease.id,
                "tenant_id": lease.tenant_id,
                "tenant_name": (
                    f"{lease.tenant.first_name} {lease.tenant.last_name}".strip()
                    if lease.tenant
                    else ""
                ),
                "property_id": lease.unit.property.id if lease.unit and lease.unit.property else None,
                "property_name": lease.unit.property.name if lease.unit and lease.unit.property else "",
                "unit_id": lease.unit.id if lease.unit else None,
                "unit_number": lease.unit.unit_number if lease.unit else "",
                "lease_active": lease.is_active,
                "current": _to_float(lease_current),
                "days_1_30": _to_float(lease_1_30),
                "days_31_60": _to_float(lease_31_60),
                "days_61_90": _to_float(lease_61_90),
                "days_91_plus": _to_float(lease_91_plus),
                "total_outstanding": _to_float(total_outstanding),
                "last_payment_date": (
                    str(last_payment_dates[lease.id]) if lease.id in last_payment_dates else None
                ),
                "charges": charge_details if include_charges else [],
            }
        )

    total_all = (
        summary_current
        + summary_1_30
        + summary_31_60
        + summary_61_90
        + summary_91_plus
    )

    return {
        "as_of": str(as_of),
        "property_id": property_id,
        "include_charges": bool(include_charges),
        "bucket_method": "charge_date",
        "rows": rows,
        "summary": {
            "total_current": _to_float(summary_current),
            "total_1_30": _to_float(summary_1_30),
            "total_31_60": _to_float(summary_31_60),
            "total_61_90": _to_float(summary_61_90),
            "total_91_plus": _to_float(summary_91_plus),
            "total_outstanding": _to_float(total_all),
            "tenant_count": len(rows),
            "delinquent_count": delinquent_count,
        },
    }


def _build_tax_report_data(organization, year=None, property_id=None):
    year = int(year or timezone.now().year)
    start = date(year, 1, 1)
    end = date(year, 12, 31)

    income_account_types = [AccountingCategory.TYPE_INCOME, AccountingCategory.ACCOUNT_TYPE_REVENUE]
    expense_account_types = [AccountingCategory.ACCOUNT_TYPE_EXPENSE]
    schedule_e_lines = (
        "line_3_rents_received",
        "line_5_advertising",
        "line_6_auto_travel",
        "line_7_cleaning_maintenance",
        "line_9_insurance",
        "line_10_legal_professional",
        "line_11_management_fees",
        "line_13_mortgage_interest",
        "line_14_repairs",
        "line_16_taxes",
        "line_17_utilities",
        "line_19_other",
    )
    schedule_e_by_tax_category = {
        "rental_income": "line_3_rents_received",
        "other_income": "line_19_other",
        "advertising": "line_5_advertising",
        "travel": "line_6_auto_travel",
        "legal_professional": "line_10_legal_professional",
        "professional_fees": "line_10_legal_professional",
        "management_fees": "line_11_management_fees",
        "mortgage_interest": "line_13_mortgage_interest",
        "repairs": "line_14_repairs",
        "taxes": "line_16_taxes",
        "utilities": "line_17_utilities",
    }
    schedule_e_by_account_name = {
        "rental income": "line_3_rents_received",
        "late fee income": "line_3_rents_received",
        "management fee income": "line_11_management_fees",
        "application fee income": "line_19_other",
        "other income": "line_19_other",
        "advertising": "line_5_advertising",
        "travel": "line_6_auto_travel",
        "cleaning": "line_7_cleaning_maintenance",
        "janitorial": "line_7_cleaning_maintenance",
        "insurance": "line_9_insurance",
        "legal": "line_10_legal_professional",
        "professional fees": "line_10_legal_professional",
        "management fees": "line_11_management_fees",
        "mortgage interest": "line_13_mortgage_interest",
        "repairs & maintenance": "line_14_repairs",
        "repairs": "line_14_repairs",
        "property taxes": "line_16_taxes",
        "taxes": "line_16_taxes",
        "utilities": "line_17_utilities",
    }

    def _normalize_schedule_e_value(value):
        return " ".join(str(value or "").strip().lower().split())

    def _normalize_schedule_e_key(row):
        tax_category = (row.account.tax_category or "").strip().lower()
        if tax_category:
            return schedule_e_by_tax_category.get(tax_category, "line_19_other")

        account_name = _normalize_schedule_e_value(row.account.name)
        return schedule_e_by_account_name.get(account_name, "line_19_other")

    def _build_property_label_property(property_obj):
        if not property_obj:
            return "", ""
        city_state_zip = ", ".join(
            [part for part in [property_obj.city, property_obj.state, property_obj.zip_code] if part]
        ).strip()
        address = ", ".join(
            [part for part in [property_obj.address_line1, property_obj.address_line2, city_state_zip] if part]
        ).strip()
        return property_obj.name or "", address

    lines = _posted_line_queryset(organization, property_id=property_id, date_from=start, date_to=end)

    line_items = []
    property_breakdowns = {}
    deductible_total = Decimal("0.00")
    schedule_e_totals = {key: Decimal("0.00") for key in schedule_e_lines}
    total_income = Decimal("0.00")
    total_expenses = Decimal("0.00")

    for line in lines.select_related("journal_entry", "account", "property").filter(
        account__account_type__in=income_account_types + expense_account_types
    ).order_by("journal_entry__entry_date"):
        account_type = line.account.account_type
        if account_type in income_account_types:
            amount = _to_decimal(line.credit_amount) - _to_decimal(line.debit_amount)
        elif account_type in expense_account_types:
            amount = _to_decimal(line.debit_amount) - _to_decimal(line.credit_amount)
        else:
            amount = Decimal("0.00")

        if amount == Decimal("0.00"):
            continue

        taxable_category = line.account.tax_category or "Uncategorized"
        property_obj = line.property
        property_id_value = property_obj.id if property_obj else None
        property_name, property_address = _build_property_label_property(property_obj)
        if property_id_value not in property_breakdowns:
            property_breakdowns[property_id_value] = {
                "property_id": property_id_value,
                "property_name": property_name,
                "address": property_address,
                "total_income": Decimal("0.00"),
                "total_expenses": Decimal("0.00"),
                "schedule_e_lines": {key: Decimal("0.00") for key in schedule_e_lines},
            }

        tax_line_key = _normalize_schedule_e_key(line)
        if account_type in income_account_types:
            total_income += amount
            property_breakdowns[property_id_value]["total_income"] += amount
        elif account_type in expense_account_types:
            total_expenses += amount
            property_breakdowns[property_id_value]["total_expenses"] += amount
            if line.account.tax_deductible:
                deductible_total += _to_decimal(amount)

        property_breakdowns[property_id_value]["schedule_e_lines"][tax_line_key] += amount
        schedule_e_totals[tax_line_key] += amount

        line_items.append(
            {
                "date": str(line.journal_entry.entry_date),
                "description": line.description or "",
                "amount": _to_float(amount),
                "vendor": line.vendor,
                "property_id": property_id_value,
                "property": property_name or None,
                "category": taxable_category,
                "tax_deductible": bool(line.account.tax_deductible),
                "account_type": account_type,
            }
        )

    category_totals = defaultdict(Decimal)
    for row in line_items:
        row_category = row["category"] or "Uncategorized"
        if row["account_type"] == "expense":
            category_totals[row_category] += _to_decimal(row["amount"])
        if row["account_type"] == "expense" and row["tax_deductible"]:
            deductible_total += _to_decimal(row["amount"])
    properties_payload = []
    for property_payload in property_breakdowns.values():
        property_payload["net_income"] = _to_float(
            property_payload["total_income"] - property_payload["total_expenses"]
        )
        property_payload["total_income"] = _to_float(property_payload["total_income"])
        property_payload["total_expenses"] = _to_float(property_payload["total_expenses"])
        property_payload["schedule_e_lines"] = {
            key: _to_float(value) for key, value in property_payload["schedule_e_lines"].items()
        }
        properties_payload.append(property_payload)
    properties_payload = sorted(properties_payload, key=lambda item: str(item["property_name"]).lower())
    expenses_by_category = [
        {"category": category, "total": _to_float(total)} for category, total in sorted(category_totals.items())
    ]
    return {
        "year": year,
        "property_id": property_id,
        "line_items": line_items,
        "expenses_by_category": expenses_by_category,
        "by_tax_category": expenses_by_category,
        "total_income": _to_float(total_income),
        "net_income": _to_float(total_income - total_expenses),
        "properties": properties_payload,
        "schedule_e": {key: _to_float(value) for key, value in schedule_e_totals.items()},
        "total_deductible": _to_float(deductible_total),
        "total_expenses": _to_float(total_expenses),
    }


def _build_owner_statement_queryset(organization, date_from=None, date_to=None, property_id=None):
    property_id = _coerce_int(property_id)
    queryset = OwnerStatement.objects.filter(organization=organization).select_related("property", "generated_by")
    if property_id:
        queryset = queryset.filter(property_id=property_id)
    if date_from:
        queryset = queryset.filter(period_start__gte=date_from)
    if date_to:
        queryset = queryset.filter(period_end__lte=date_to)
    return queryset


def _create_posted_journal_entry(
    organization,
    entry_date,
    memo,
    lines,
    user=None,
    source_type="manual",
    source_id=None,
    status=JournalEntry.STATUS_DRAFT,
    is_adjusting=False,
    auto_post=False,
):
    if not lines:
        raise ValidationError("Journal entry lines are required.")
    ensure_period_open(organization, entry_date)

    resolved_lines = []
    total_debit = Decimal("0.00")
    total_credit = Decimal("0.00")
    journal_entry_property_id = None

    for line in lines:
        account = _resolve_chart_account(
            organization,
            account_id=line.get("account_id"),
            account_code=line.get("account_code"),
            account_name=line.get("account_name"),
        )
        if not account:
            raise ValidationError("One or more journal lines reference unknown accounts.")
        _validate_account_can_post(account)
        debit = _to_decimal(line.get("debit_amount"))
        credit = _to_decimal(line.get("credit_amount"))
        if debit > 0 and credit > 0:
            raise ValidationError("Journal lines cannot contain both debit and credit values.")
        if debit <= 0 and credit <= 0:
            raise ValidationError("Each journal line must contain debit or credit.")

        total_debit += debit
        total_credit += credit
        line_property_id = _coerce_int(line.get("property_id"))
        resolved_lines.append(
            {
                "account": account,
                "debit_amount": debit,
                "credit_amount": credit,
                "description": line.get("description", ""),
                "property_id": line_property_id,
                "unit_id": line.get("unit_id"),
                "tenant_id": line.get("tenant_id"),
                "lease_id": line.get("lease_id"),
                "vendor": line.get("vendor", ""),
                "reference": line.get("reference", ""),
            }
        )
        if line_property_id and not journal_entry_property_id:
            journal_entry_property_id = line_property_id

    if total_debit != total_credit:
        raise ValidationError("Journal entry must be balanced.")

    with db_transaction.atomic():
        journal_entry = JournalEntry.objects.create(
            organization=organization,
            entry_date=entry_date,
            memo=memo[:500] if memo else "",
            status=status,
            source_type=source_type,
            source_id=source_id,
            property_id=journal_entry_property_id,
            is_adjusting=is_adjusting,
            created_by=user,
        )
        if status == JournalEntry.STATUS_POSTED:
            journal_entry.posted_at = timezone.now()
            journal_entry.save(update_fields=["posted_at"])

        lines_to_create = [
            JournalEntryLine(
                journal_entry=journal_entry,
                organization=organization,
                account=line["account"],
                debit_amount=line["debit_amount"],
                credit_amount=line["credit_amount"],
                description=line["description"],
                property_id=line["property_id"],
                unit_id=line["unit_id"],
                tenant_id=line["tenant_id"],
                lease_id=line["lease_id"],
                vendor=line["vendor"],
                reference=line["reference"],
            )
            for line in resolved_lines
        ]
        JournalEntryLine.objects.bulk_create(lines_to_create)

        if auto_post and journal_entry.status == JournalEntry.STATUS_DRAFT:
            journal_entry.status = JournalEntry.STATUS_POSTED
            journal_entry.posted_at = timezone.now()
            journal_entry.save(update_fields=["status", "posted_at"])

    return journal_entry


def _legacy_account_from_category(organization, category):
    if not category:
        return None

    org_account = AccountingCategory.objects.filter(
        organization=organization,
        name=category.name,
        is_active=True,
    ).first()
    if org_account:
        return org_account

    global_account = AccountingCategory.objects.filter(
        name=category.name,
        is_active=True,
        organization__isnull=True,
    ).first()
    if global_account:
        return global_account

    return None


def _cash_account_for_organization(organization):
    return (
        _resolve_chart_account(organization, account_code="1020")
        or _resolve_chart_account(organization, account_code="1010")
    )


def _get_owner_draws_account(organization):
    if not organization:
        return None

    _ensure_chart_of_accounts(organization)

    draws_account = AccountingCategory.objects.filter(
        organization=organization,
        account_code="3020",
    ).first()
    if draws_account:
        updates = {}
        if draws_account.name != "Owner's Draws":
            draws_account.name = "Owner's Draws"
            updates["name"] = "Owner's Draws"
        if draws_account.account_type != AccountingCategory.ACCOUNT_TYPE_EQUITY:
            draws_account.account_type = AccountingCategory.ACCOUNT_TYPE_EQUITY
            updates["account_type"] = AccountingCategory.ACCOUNT_TYPE_EQUITY
        if draws_account.normal_balance != AccountingCategory.NORMAL_BALANCE_CREDIT:
            draws_account.normal_balance = AccountingCategory.NORMAL_BALANCE_CREDIT
            updates["normal_balance"] = AccountingCategory.NORMAL_BALANCE_CREDIT
        if not draws_account.is_active:
            draws_account.is_active = True
            updates["is_active"] = True
        if updates:
            draws_account.save(update_fields=list(updates.keys()))
        return draws_account

    parent_account = _resolve_chart_account(organization, account_code="3000")
    return AccountingCategory.objects.create(
        organization=organization,
        account_code="3020",
        name="Owner's Draws",
        account_type=AccountingCategory.ACCOUNT_TYPE_EQUITY,
        normal_balance=AccountingCategory.NORMAL_BALANCE_CREDIT,
        parent_account=parent_account,
        tax_deductible=False,
    )


def _transaction_to_journal_entry(transaction_obj):
    account = _legacy_account_from_category(transaction_obj.organization, transaction_obj.category)
    if not account:
        return None

    cash_account = _cash_account_for_organization(transaction_obj.organization)
    if not cash_account:
        return None

    if transaction_obj.transaction_type == Transaction.TYPE_INCOME:
        lines = [
            {
                "account_id": cash_account.id,
                "debit_amount": transaction_obj.amount,
                "credit_amount": "0.00",
                "property_id": transaction_obj.property_id,
            },
            {
                "account_id": account.id,
                "debit_amount": "0.00",
                "credit_amount": transaction_obj.amount,
                "property_id": transaction_obj.property_id,
            },
        ]
    else:
        lines = [
            {
                "account_id": account.id,
                "debit_amount": transaction_obj.amount,
                "credit_amount": "0.00",
                "property_id": transaction_obj.property_id,
            },
            {
                "account_id": cash_account.id,
                "debit_amount": "0.00",
                "credit_amount": transaction_obj.amount,
                "property_id": transaction_obj.property_id,
            },
        ]

    return _create_posted_journal_entry(
        organization=transaction_obj.organization,
        entry_date=transaction_obj.date,
        memo=transaction_obj.description or "Transaction sync",
        lines=lines,
        user=transaction_obj.created_by,
        source_type="manual",
        source_id=transaction_obj.id,
        status=JournalEntry.STATUS_POSTED,
    )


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


class EnterpriseAccountingRequiredMixin:
    class EnterpriseUpgradeRequired(APIException):
        status_code = status.HTTP_403_FORBIDDEN
        default_code = "upgrade_required"
        default_detail = {
            "error": "Full accounting suite requires Enterprise plan. Upgrade in Settings.",
            "upgrade_required": True,
        }

        def __init__(self, detail=None, code=None):
            self.detail = detail or self.default_detail

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        organization = resolve_request_organization(request)
        if not organization:
            return
        if organization.plan != Organization.PLAN_ENTERPRISE:
            raise self.EnterpriseUpgradeRequired()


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


class SeedDefaultTemplatesView(APIView):
    permission_classes = [IsAuthenticated, IsOrgAdmin]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization found."}, status=status.HTTP_400_BAD_REQUEST)

        created_ids = seed_default_templates(organization)
        return Response(
            {
                "detail": f"Seeded {len(created_ids)} new default templates.",
                "created_count": len(created_ids),
            },
            status=status.HTTP_200_OK,
        )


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


class PublicListingsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        queryset = (
            Unit.objects.select_related("property")
            .filter(is_listed=True)
            .order_by("-created_at")
        )

        params = request.query_params
        min_rent = params.get("min_rent")
        max_rent = params.get("max_rent")
        bedrooms = params.get("bedrooms")
        city = params.get("city")

        if min_rent:
            queryset = queryset.filter(rent_amount__gte=min_rent)
        if max_rent:
            queryset = queryset.filter(rent_amount__lte=max_rent)
        if bedrooms:
            queryset = queryset.filter(bedrooms=bedrooms)
        if city:
            queryset = queryset.filter(property__city__icontains=city)

        serializer = PublicUnitListingSerializer(queryset, many=True)
        return Response(serializer.data)


class PublicListingDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        unit = (
            Unit.objects.select_related("property")
            .filter(is_listed=True, listing_slug=slug)
            .first()
        )
        if not unit:
            return Response(
                {"detail": "Listing not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(PublicUnitListingSerializer(unit).data)


class PublicListingApplicationView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, slug):
        unit = (
            Unit.objects.select_related("property")
            .filter(is_listed=True, listing_slug=slug)
            .first()
        )
        if not unit:
            return Response(
                {"detail": "Listing not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        payload = request.data.copy()
        if hasattr(payload, "dict"):
            payload = payload.dict()

        payload.pop("unit", None)
        payload.pop("unit_id", None)
        payload.pop("tenant", None)
        payload["listing_slug"] = slug
        serializer = RentalApplicationPublicSerializer(data=payload)
        serializer.is_valid(raise_exception=True)

        references = serializer.validated_data.get("references", [])
        if not isinstance(references, list):
            return Response(
                {"references": "References must be a list."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(references) > 3:
            return Response(
                {"references": "A maximum of 3 references is allowed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        for index, entry in enumerate(references):
            if not isinstance(entry, dict):
                return Response(
                    {
                        "references": f"Reference #{index + 1} must be an object with name, phone, and relationship.",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if not entry.get("name") or not entry.get("phone") or not entry.get("relationship"):
                return Response(
                    {
                        "references": f"Reference #{index + 1} requires name, phone, and relationship.",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

        application = RentalApplication.objects.create(
            unit=unit,
            organization=unit.organization,
            listing_slug=slug,
            status=RentalApplication.STATUS_SUBMITTED,
            first_name=serializer.validated_data["first_name"],
            last_name=serializer.validated_data["last_name"],
            email=serializer.validated_data["email"],
            phone=serializer.validated_data["phone"],
            date_of_birth=serializer.validated_data["date_of_birth"],
            ssn_last4=(serializer.validated_data.get("ssn_last4") or "").strip(),
            current_address=serializer.validated_data["current_address"],
            current_city=serializer.validated_data["current_city"],
            current_state=serializer.validated_data["current_state"],
            current_zip=serializer.validated_data["current_zip"],
            current_landlord_name=serializer.validated_data.get("current_landlord_name") or "",
            current_landlord_phone=serializer.validated_data.get("current_landlord_phone") or "",
            current_rent=serializer.validated_data.get("current_rent"),
            reason_for_moving=serializer.validated_data.get("reason_for_moving") or "",
            employer_name=serializer.validated_data.get("employer_name") or "",
            employer_phone=serializer.validated_data.get("employer_phone") or "",
            job_title=serializer.validated_data.get("job_title") or "",
            monthly_income=serializer.validated_data.get("monthly_income"),
            employment_length=serializer.validated_data.get("employment_length") or "",
            num_occupants=serializer.validated_data.get("num_occupants") or 1,
            has_pets=bool(serializer.validated_data.get("has_pets")),
            pet_description=serializer.validated_data.get("pet_description") or "",
            has_been_evicted=bool(serializer.validated_data.get("has_been_evicted")),
            has_criminal_history=bool(serializer.validated_data.get("has_criminal_history")),
            additional_notes=serializer.validated_data.get("additional_notes") or "",
            references=references,
            consent_background_check=bool(serializer.validated_data["consent_background_check"]),
            consent_credit_check=bool(serializer.validated_data["consent_credit_check"]),
            electronic_signature=serializer.validated_data["electronic_signature"],
            signature_date=timezone.now(),
        )
        try:
            send_application_received(
                applicant_email=application.email,
                applicant_name=f"{application.first_name} {application.last_name}".strip(),
                property_name=unit.property.name if unit.property else "",
                unit_number=unit.unit_number,
            )
        except Exception:
            logger.exception("Failed to send application received email for application=%s", application.id)

        return Response(
            {
                "application_id": application.id,
                "reference_number": f"RA-{application.id:06d}",
                "status": application.status,
                "message": "Application submitted successfully.",
            },
            status=status.HTTP_201_CREATED,
        )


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


class RentalApplicationViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = RentalApplication.objects.select_related("unit", "reviewed_by")
    serializer_class = RentalApplicationSerializer
    permission_classes = [IsLandlord]
    http_method_names = ["get", "patch", "head", "options", "post"]

    def get_queryset(self):
        queryset = super().get_queryset()
        status_filter = self.request.query_params.get("status")
        unit_id = self.request.query_params.get("unit")
        ordering = self.request.query_params.get("ordering")
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        if unit_id:
            queryset = queryset.filter(unit_id=unit_id)
        if ordering in {"created_at", "-created_at", "unit_id", "-unit_id"}:
            queryset = queryset.order_by(ordering)
        return queryset

    def partial_update(self, request, *args, **kwargs):
        application = self.get_object()
        old_status = application.status
        status_value = request.data.get("status")
        if status_value and status_value not in {
            RentalApplication.STATUS_SUBMITTED,
            RentalApplication.STATUS_UNDER_REVIEW,
            RentalApplication.STATUS_APPROVED,
            RentalApplication.STATUS_DENIED,
            RentalApplication.STATUS_WITHDRAWN,
        }:
            return Response(
                {"status": "Invalid status value."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        update_fields = []
        if status_value is not None:
            application.status = status_value
            update_fields.append("status")
        if "review_notes" in request.data:
            application.review_notes = (request.data.get("review_notes") or "").strip()
            update_fields.append("review_notes")
        if update_fields:
            application.reviewed_by = request.user
            update_fields.append("reviewed_by")
            application.updated_at = timezone.now()
            update_fields.append("updated_at")
            application.save(update_fields=update_fields)

        if status_value and status_value != old_status:
            unit = application.unit
            property_name = unit.property.name if unit and unit.property else "your property"
            unit_number = unit.unit_number if unit else "N/A"
            try:
                send_application_status_update(
                    applicant_email=application.email,
                    applicant_name=f"{application.first_name} {application.last_name}".strip(),
                    property_name=f"{property_name} Unit {unit_number}",
                    status=status_value,
                )
            except Exception:
                logger.exception(
                    "Failed to send status update email for application=%s",
                    application.id,
                )

        serializer = self.get_serializer(application)
        return Response(serializer.data)

    @action(detail=True, methods=["post"], url_path="approve")
    def approve(self, request, pk=None):
        application = self.get_object()
        tenant = Tenant.objects.filter(
            email__iexact=application.email,
            organization=application.organization,
        ).first()
        if not tenant:
            tenant = Tenant.objects.create(
                organization=application.organization,
                first_name=application.first_name,
                last_name=application.last_name,
                email=application.email,
                phone=application.phone,
                date_of_birth=application.date_of_birth,
            )

        application.status = RentalApplication.STATUS_APPROVED
        application.reviewed_by = request.user
        application.review_notes = (request.data.get("review_notes") or application.review_notes or "").strip()
        application.save(update_fields=["status", "reviewed_by", "review_notes", "updated_at"])
        try:
            unit = application.unit
            property_name = unit.property.name if unit and unit.property else ""
            unit_number = unit.unit_number if unit else ""
            send_application_status_update(
                applicant_email=application.email,
                applicant_name=f"{application.first_name} {application.last_name}".strip(),
                property_name=f"{property_name} Unit {unit_number}" if property_name else unit_number,
                status=application.status,
            )
        except Exception:
            logger.exception("Failed to send application status email for application=%s", application.id)

        screening = ScreeningRequest.objects.create(
            tenant=tenant,
            requested_by=request.user,
            organization=application.organization,
            status=ScreeningRequest.STATUS_PENDING,
            consent_status=ScreeningRequest.CONSENT_PENDING,
            tenant_email=application.email,
        )

        return Response(
            {
                "detail": "Application approved.",
                "application": RentalApplicationSerializer(application).data,
                "tenant_id": tenant.id,
                "screening_id": screening.id,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="run-screening")
    def run_screening(self, request, pk=None):
        application = self.get_object()
        if application.status not in {
            RentalApplication.STATUS_APPROVED,
            RentalApplication.STATUS_SUBMITTED,
            RentalApplication.STATUS_UNDER_REVIEW,
        }:
            return Response(
                {"detail": "Only submitted, under review, or approved applications can run screening."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        tenant = Tenant.objects.filter(
            email__iexact=application.email,
            organization=application.organization,
        ).first()
        if not tenant:
            tenant = Tenant.objects.create(
                organization=application.organization,
                first_name=application.first_name,
                last_name=application.last_name,
                email=application.email,
                phone=application.phone,
                date_of_birth=application.date_of_birth,
            )

        existing = ScreeningRequest.objects.filter(application=application).first()
        if existing:
            if application.status == "submitted":
                application.status = "under_review"
                application.save(update_fields=["status"])
            return Response(
                {
                    "detail": "Screening already exists for this application.",
                    "screening_id": existing.id,
                    "screening": ScreeningRequestSerializer(existing).data,
                    "application": RentalApplicationSerializer(application).data,
                },
                status=status.HTTP_200_OK,
            )

        screening = ScreeningRequest.objects.create(
            tenant=tenant,
            requested_by=request.user,
            organization=application.organization,
            application=application,
            consent_token=uuid.uuid4().hex,
            status=ScreeningRequest.STATUS_PENDING,
            consent_status=ScreeningRequest.CONSENT_PENDING,
            tenant_email=application.email,
        )
        if application.status == "submitted":
            application.status = "under_review"
            application.save(update_fields=["status"])
        return Response(
            {
                "detail": "Screening created.",
                "screening_id": screening.id,
                "screening": ScreeningRequestSerializer(screening).data,
                "application": RentalApplicationSerializer(application).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], url_path="deny")
    def deny(self, request, pk=None):
        application = self.get_object()
        application.status = RentalApplication.STATUS_DENIED
        application.reviewed_by = request.user
        application.review_notes = (request.data.get("review_notes") or application.review_notes or "").strip()
        application.save(update_fields=["status", "reviewed_by", "review_notes", "updated_at"])
        try:
            unit = application.unit
            property_name = unit.property.name if unit and unit.property else ""
            unit_number = unit.unit_number if unit else ""
            send_application_status_update(
                applicant_email=application.email,
                applicant_name=f"{application.first_name} {application.last_name}".strip(),
                property_name=f"{property_name} Unit {unit_number}" if property_name else unit_number,
                status=application.status,
            )
        except Exception:
            logger.exception("Failed to send application status email for application=%s", application.id)
        return Response(
            {
                "detail": "Application denied.",
                "application": RentalApplicationSerializer(application).data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="create-lease")
    def create_lease(self, request, pk=None):
        application = self.get_object()
        if application.status != RentalApplication.STATUS_APPROVED:
            return Response(
                {"detail": "Only approved applications can create a lease."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        tenant = Tenant.objects.filter(
            email__iexact=application.email,
            organization=application.organization,
        ).first()
        if not tenant:
            tenant = Tenant.objects.create(
                organization=application.organization,
                first_name=application.first_name,
                last_name=application.last_name,
                email=application.email,
                phone=application.phone,
                date_of_birth=application.date_of_birth,
            )

        existing_lease = Lease.objects.filter(application=application).first()
        if existing_lease:
            return Response(
                {
                    "detail": "A lease already exists for this application.",
                    "lease": LeaseSerializer(existing_lease).data,
                },
                status=status.HTTP_200_OK,
            )

        today = date.today()
        start_month = today.month + 1
        start_year = today.year
        if start_month == 13:
            start_month = 1
            start_year += 1
        start_date = date(start_year, start_month, 1)
        end_date = date(start_year + 1, start_month, 1)

        deposit = (
            application.unit.rent_amount
            if application.unit and application.unit.rent_amount is not None
            else None
        )

        lease = Lease.objects.create(
            unit=application.unit,
            tenant=tenant,
            organization=application.organization,
            application=application,
            start_date=start_date,
            end_date=end_date,
            monthly_rent=application.unit.rent_amount,
            security_deposit=deposit,
            is_active=True,
            signature_status=Lease.SIGNATURE_DRAFT,
        )

        application.status = "lease_created"
        updated_fields = ["status"]
        if hasattr(application, "lease_id"):
            application.lease_id = lease.id
            updated_fields.append("lease_id")
        application.save(update_fields=updated_fields)

        return Response(
            {"detail": "Lease created.", "lease": LeaseSerializer(lease).data},
            status=status.HTTP_201_CREATED,
        )


class PropertyViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Property.objects.all()
    serializer_class = PropertySerializer

    def _coerce_property_payload(self, payload):
        if isinstance(payload, QueryDict):
            normalized = payload.dict()
        elif isinstance(payload, dict):
            normalized = dict(payload)
        else:
            normalized = dict(payload or {})

        provided_type = normalized.get("property_type")
        if provided_type is None:
            provided_type = normalized.get("type")
        normalized_type = _normalize_property_type(provided_type)
        if normalized_type:
            normalized["property_type"] = normalized_type
            normalized.pop("type", None)

        return normalized

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsManagerOrAbove(), IsNotReadOnly()]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=self._coerce_property_payload(request.data))
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if organization:
            limits = check_plan_limits(organization)
            if limits.get("unit_error"):
                raise ValidationError(
                    {
                        "error": limits["unit_error"],
                        "upgrade_required": True,
                    }
                )
        return super().perform_create(serializer)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(
            instance,
            data=self._coerce_property_payload(request.data),
            partial=partial,
        )
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        return Response(serializer.data)

    def partial_update(self, request, *args, **kwargs):
        kwargs["partial"] = True
        return self.update(request, *args, **kwargs)

class UnitViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Unit.objects.all()
    serializer_class = UnitSerializer

    def get_queryset(self):
        queryset = super().get_queryset().select_related("property")
        property_id = self.request.query_params.get("property_id")
        is_listed = self.request.query_params.get("is_listed")
        if property_id:
            queryset = queryset.filter(property_id=property_id)
        if is_listed is not None:
            normalized = str(is_listed).strip().lower()
            if normalized in {"1", "true", "yes", "y"}:
                queryset = queryset.filter(is_listed=True)
            elif normalized in {"0", "false", "no", "n"}:
                queryset = queryset.filter(is_listed=False)
        return queryset

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsManagerOrAbove(), IsNotReadOnly()]

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if organization:
            limits = check_plan_limits(organization, additional_units=1)
            if limits.get("unit_error"):
                raise ValidationError(
                    {
                        "error": limits["unit_error"],
                        "upgrade_required": True,
                    }
                )
        return super().perform_create(serializer)


class TenantViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Tenant.objects.all()
    serializer_class = TenantSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        profile = getattr(self.request.user, "profile", None)
        if profile and profile.role == UserProfile.ROLE_TENANT:
            if profile.tenant_id:
                queryset = queryset.filter(id=profile.tenant_id)
            else:
                queryset = queryset.none()
        return queryset

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsManagerOrAbove(), IsNotReadOnly()]


class ListingPhotoViewSet(viewsets.ModelViewSet):
    serializer_class = ListingPhotoSerializer
    parser_classes = [MultiPartParser, FormParser]
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        org = resolve_request_organization(self.request)
        if not org:
            return ListingPhoto.objects.none()
        qs = ListingPhoto.objects.filter(organization=org)
        unit_id = self.request.query_params.get("unit")
        if unit_id:
            qs = qs.filter(unit_id=unit_id)
        return qs

    def perform_create(self, serializer):
        org = resolve_request_organization(self.request)
        serializer.save(organization=org)

    def perform_destroy(self, instance):
        if instance.image:
            instance.image.delete(save=False)
        instance.delete()


class PropertyPhotoViewSet(viewsets.ModelViewSet):
    serializer_class = PropertyPhotoSerializer
    parser_classes = [MultiPartParser, FormParser]
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        org = resolve_request_organization(self.request)
        if not org:
            return PropertyPhoto.objects.none()
        qs = PropertyPhoto.objects.filter(organization=org)
        property_id = self.request.query_params.get("property")
        if property_id:
            qs = qs.filter(property_id=property_id)
        return qs

    def perform_create(self, serializer):
        org = resolve_request_organization(self.request)
        serializer.save(organization=org)

    def perform_destroy(self, instance):
        if instance.image:
            instance.image.delete(save=False)
        instance.delete()


class LeaseViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Lease.objects.select_related(
        "tenant",
        "unit",
        "unit__property",
        "organization",
        "lease_document",
    ).all()
    serializer_class = LeaseSerializer

    def get_permissions(self):
        if self.action in {"list", "retrieve", "download_document"}:
            return [IsAuthenticated()]
        if self.action in {"request_renewal", "accept_renewal", "decline_renewal"}:
            return [IsAuthenticated(), IsTenant(), IsNotReadOnly()]
        return [IsAuthenticated(), IsManagerOrAbove(), IsNotReadOnly()]

    def get_queryset(self):
        queryset = super().get_queryset()
        profile = getattr(self.request.user, "profile", None)
        if profile and profile.role == UserProfile.ROLE_TENANT:
            if profile.tenant_id:
                queryset = queryset.filter(tenant_id=profile.tenant_id)
            else:
                queryset = queryset.none()
        return queryset

    @staticmethod
    def _add_months(source_date, months):
        month_index = source_date.month - 1 + months
        year = source_date.year + (month_index // 12)
        month = (month_index % 12) + 1
        day = min(source_date.day, monthrange(year, month)[1])
        return date(year, month, day)

    @staticmethod
    def _tenant_user_for_lease(lease):
        profile = (
            UserProfile.objects.select_related("user")
            .filter(tenant_id=lease.tenant_id, role=UserProfile.ROLE_TENANT)
            .first()
        )
        return profile.user if profile else None

    @staticmethod
    def _landlord_users_for_organization(organization):
        if not organization:
            return User.objects.none()
        return User.objects.filter(
            profile__organization=organization,
            profile__role__in=[UserProfile.ROLE_ADMIN, UserProfile.ROLE_MANAGER],
        ).distinct()

    @staticmethod
    def _notify_user(user, organization, title, message, link):
        if not user:
            return
        Notification.objects.create(
            recipient=user,
            organization=organization,
            title=title,
            message=message,
            notification_type=Notification.TYPE_GENERAL,
            link=link or "",
        )

    @staticmethod
    def _send_email(subject, message, recipients):
        recipient_list = [email for email in (recipients or []) if email]
        if not recipient_list:
            return
        try:
            send_mail(
                subject=subject,
                message=message,
                from_email=getattr(settings, "DEFAULT_FROM_EMAIL", None),
                recipient_list=recipient_list,
                fail_silently=False,
            )
        except Exception:
            logger.exception("Failed sending renewal email. subject=%s recipients=%s", subject, recipient_list)

    @staticmethod
    def _assert_tenant_owns_lease(request, lease):
        profile = getattr(request.user, "profile", None)
        if not profile or profile.role != UserProfile.ROLE_TENANT:
            raise PermissionDenied("Only tenant users can perform this action.")
        if not profile.tenant_id or profile.tenant_id != lease.tenant_id:
            raise PermissionDenied("You do not have access to this lease.")

    def _resolve_lease(self):
        return self.get_object()

    @action(
        detail=True,
        methods=["get"],
        url_path="document/download",
        permission_classes=[IsAuthenticated],
    )
    def download_document(self, request, pk=None):
        lease = self._resolve_lease()
        user_profile = getattr(request.user, "profile", None)
        if user_profile and user_profile.role == UserProfile.ROLE_TENANT:
            if not user_profile.tenant_id or lease.tenant_id != user_profile.tenant_id:
                raise PermissionDenied("You do not have access to this lease document.")

        if not lease.lease_document_id or not lease.lease_document:
            return Response(
                {"detail": "No lease document is available for this lease."},
                status=status.HTTP_404_NOT_FOUND,
            )

        document = lease.lease_document
        if not document.file:
            return Response(
                {"detail": "Lease document file is missing."},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            file_handle = document.file.open("rb")
        except Exception:
            return Response(
                {"detail": "Unable to read lease document file."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return FileResponse(
            file_handle,
            as_attachment=True,
            filename=document.file.name.rsplit("/", 1)[-1] or f"lease_{lease.id}.html",
        )

    @staticmethod
    def _build_lease_summary(lease):
        content = ""
        if lease.lease_document and lease.lease_document.file:
            try:
                lease.lease_document.file.seek(0)
                content = LeaseViewSet._document_content_to_text(lease.lease_document.file.read())
            except Exception:
                content = ""
        if not content:
            content = LeaseViewSet._document_content_to_text(generate_lease_document(lease))
        return content

    @staticmethod
    def _document_content_to_text(content):
        if content is None:
            return ""
        if isinstance(content, (bytes, bytearray)):
            raw_content = bytes(content)
            if raw_content.startswith(b"%PDF-"):
                return "<p>This lease was generated as a PDF document. Please use the Download/Print option to view the full lease.</p>"
            try:
                return raw_content.decode("utf-8")
            except UnicodeDecodeError:
                return raw_content.decode("cp1252", errors="replace")
        return str(content)

    @staticmethod
    def _document_storage_payload(content):
        if isinstance(content, (bytes, bytearray)):
            return bytes(content), ".pdf", "pdf"
        normalized_content = LeaseViewSet._document_content_to_text(content)
        return normalized_content.encode("utf-8"), ".html", "html"

    @action(
        detail=True,
        methods=["post"],
        url_path="move-out",
        permission_classes=[CanAccessAccounting, IsManagerOrAbove],
    )
    def move_out(self, request, pk=None):
        lease = self._resolve_lease()
        move_out_raw = request.data.get("move_out_date")
        move_out_date = _parse_date_value(move_out_raw)
        if move_out_date is None:
            return Response(
                {"detail": "A valid move_out_date is required. Use YYYY-MM-DD."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            deadline_days = int(request.data.get("deadline_days", 30))
        except (TypeError, ValueError):
            return Response(
                {"deadline_days": "deadline_days must be an integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if deadline_days < 0:
            return Response(
                {"deadline_days": "deadline_days must be zero or greater."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing = SecurityDepositDisposition.objects.filter(
            lease=lease,
            organization=lease.organization,
            status__in=[
                SecurityDepositDisposition.STATUS_DRAFT,
                SecurityDepositDisposition.STATUS_PENDING_APPROVAL,
            ],
        ).order_by("-id").first()
        if existing:
            return Response(
                SecurityDepositDispositionSerializer(existing).data,
                status=status.HTTP_200_OK,
            )

        try:
            disposition = prepare_disposition(
                lease=lease,
                move_out_date=move_out_date,
                deadline_days=deadline_days,
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        serializer = SecurityDepositDispositionSerializer(disposition)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="generate-document")
    def generate_document(self, request, pk=None):
        lease = self._resolve_lease()
        template_id = request.data.get("template_id")
        if template_id:
            try:
                template = DocumentTemplate.objects.get(id=template_id, organization=lease.organization)
            except DocumentTemplate.DoesNotExist:
                return Response({"detail": "Template not found."}, status=status.HTTP_404_NOT_FOUND)
            raw_content = render_document_template_content(
                template.content,
                _build_lease_context(lease),
            )
            raw_content = _normalize_html_document_content(raw_content)
        else:
            raw_content = generate_lease_document(lease)
        # Normalize to str — template may return bytes in various encodings
        content = LeaseViewSet._document_content_to_text(raw_content)
        if not isinstance(content, str):
            content = str(content or "")
        document_bytes = content.encode("utf-8")
        file_ext = ".html"
        file_type = "html"

        if lease.lease_document_id:
            document = lease.lease_document
            document.file.save(
                f"lease_{lease.id}{file_ext}",
                ContentFile(document_bytes),
                save=True,
            )
            document.name = f"Lease Agreement - Lease {lease.id}"
            document.file_size = len(document_bytes)
            document.file_type = file_type
            document.save(update_fields=["name", "file_size", "file_type", "updated_at"])
        else:
            document = Document.objects.create(
                name=f"Lease Agreement - Lease {lease.id}",
                file=ContentFile(document_bytes, name=f"lease_{lease.id}{file_ext}"),
                organization=lease.organization,
                document_type=Document.TYPE_LEASE_AGREEMENT,
                uploaded_by=request.user,
                property=lease.unit.property,
                unit=lease.unit,
                tenant=lease.tenant,
                lease=lease,
                description=f"Generated lease agreement for tenant {lease.tenant}",
                file_size=len(document_bytes),
                file_type=file_type,
            )
            lease.lease_document = document

        lease.signature_status = Lease.SIGNATURE_DRAFT
        lease.save(update_fields=["lease_document", "signature_status", "updated_at"])
        return Response(
            {
                "detail": "Lease document generated.",
                "lease": LeaseSerializer(lease).data,
                "content": content,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["get"], url_path="preview-document")
    def preview_document(self, request, pk=None):
        lease = self._resolve_lease()
        doc = lease.lease_document

        if not doc:
            return Response({"detail": "No document generated yet."}, status=status.HTTP_404_NOT_FOUND)

        content = getattr(doc, "content", "") or ""
        if not content and doc.file:
            try:
                doc.file.seek(0)
                content = self._document_content_to_text(doc.file.read())
            except Exception:
                content = ""
            finally:
                try:
                    doc.file.close()
                except Exception:
                    pass

        if not content:
            return Response({"detail": "Document content is empty."}, status=status.HTTP_404_NOT_FOUND)

        response = HttpResponse(content, content_type="text/html; charset=UTF-8")
        response["Content-Disposition"] = f'inline; filename="lease_{lease.id}_preview.html"'
        return response

    @action(detail=True, methods=["post"], url_path="send-for-signing")
    def send_for_signing(self, request, pk=None):
        lease = self._resolve_lease()

        if not lease.lease_document_id:
            return Response(
                {"detail": "Generate a lease document before sending for signing."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        signing_token = lease.signing_token
        if not signing_token:
            signing_token = uuid.uuid4().hex
            while Lease.objects.filter(signing_token=signing_token).exclude(pk=lease.pk).exists():
                signing_token = uuid.uuid4().hex
            lease.signing_token = signing_token

        lease.signature_status = Lease.SIGNATURE_SENT
        lease.save(update_fields=["signing_token", "signature_status", "updated_at"])

        property_obj = lease.unit.property if lease.unit else None
        property_name = property_obj.name if property_obj else ""
        tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else ""
        signing_link = f"/lease/sign/{lease.signing_token}"
        try:
            send_lease_signing_request(
                tenant_email=(lease.tenant.email if lease.tenant else ""),
                tenant_name=tenant_name,
                property_name=property_name,
                landlord_name=(lease.organization.name if lease.organization else request.user.get_full_name() or request.user.username),
                signing_link=signing_link,
            )
        except Exception:
            logger.exception("Failed to send lease signing request for lease=%s", lease.id)

        return Response(
            {
                "detail": "Lease sent for signing.",
                "signing_token": lease.signing_token,
                "signing_link": signing_link,
                "lease": LeaseSerializer(lease).data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="landlord-sign")
    def landlord_sign(self, request, pk=None):
        lease = self._resolve_lease()
        signature = (request.data.get("signature") or "").strip()
        if not signature:
            return Response(
                {"detail": "Signature is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not lease.tenant_signature:
            return Response(
                {"detail": "Tenant must sign first."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if lease.signature_status != Lease.SIGNATURE_TENANT_SIGNED:
            lease.signature_status = Lease.SIGNATURE_TENANT_SIGNED

        lease.landlord_signature = signature
        lease.landlord_signed_date = timezone.now()
        lease.signature_status = Lease.SIGNATURE_SIGNED
        lease.save(
            update_fields=[
                "landlord_signature",
                "landlord_signed_date",
                "signature_status",
                "updated_at",
            ]
        )
        try:
            if lease.signature_status == Lease.SIGNATURE_SIGNED:
                tenant_email = lease.tenant.email if lease.tenant else None
                tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else ""
                property_name = lease.unit.property.name if lease.unit and lease.unit.property else ""
                landlord_email = request.user.email or (lease.organization.owner.email if lease.organization and lease.organization.owner else None)
                landlord_name = lease.organization.name if lease.organization else (request.user.get_full_name() or request.user.username)
                send_lease_fully_executed(
                    tenant_email=tenant_email,
                    tenant_name=tenant_name,
                    property_name=property_name,
                    landlord_email=landlord_email,
                    landlord_name=landlord_name,
                )
        except Exception:
            logger.exception("Failed to send fully executed lease emails for lease=%s", lease.id)
        try:
            send_lease_welcome_email(tenant=lease.tenant, lease=lease)
        except Exception:
            logger.exception("Failed to send lease welcome email for lease=%s", lease.id)
        return Response(
            {
                "detail": "Landlord signature saved.",
                "signature_status": lease.signature_status,
                "landlord_signature": lease.landlord_signature,
                "landlord_signed_date": lease.landlord_signed_date.isoformat(),
                "lease": LeaseSerializer(lease).data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="request-renewal")
    def request_renewal(self, request, pk=None):
        lease = self._resolve_lease()
        self._assert_tenant_owns_lease(request, lease)

        if not lease.is_active:
            return Response({"detail": "Renewal can only be requested for active leases."}, status=status.HTTP_400_BAD_REQUEST)

        days_remaining = (lease.end_date - timezone.localdate()).days if lease.end_date else None
        if days_remaining is None or days_remaining < 0 or days_remaining > 90:
            return Response(
                {"detail": "Renewal requests are only available within 90 days of lease end."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if lease.renewal_status not in {Lease.RENEWAL_NONE, Lease.RENEWAL_ELIGIBLE, Lease.RENEWAL_DECLINED}:
            return Response(
                {"detail": "A renewal request is already in progress for this lease."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        lease.renewal_status = Lease.RENEWAL_REQUESTED
        lease.renewal_requested_at = timezone.now()
        lease.save(update_fields=["renewal_status", "renewal_requested_at", "updated_at"])

        unit_number = lease.unit.unit_number if lease.unit else ""
        property_name = lease.unit.property.name if lease.unit and lease.unit.property else "Property"
        tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else "Tenant"
        message = f"Tenant {tenant_name} requested lease renewal for Unit {unit_number}."
        for landlord_user in self._landlord_users_for_organization(lease.organization):
            self._notify_user(
                user=landlord_user,
                organization=lease.organization,
                title="Lease renewal requested",
                message=message,
                link="/leases",
            )

        self._send_email(
            subject=f"Renewal request for Unit {unit_number}",
            message=(
                f"{tenant_name} requested a lease renewal for {property_name} Unit {unit_number}. "
                "Review the lease list to send a renewal offer."
            ),
            recipients=[user.email for user in self._landlord_users_for_organization(lease.organization)],
        )

        return Response(LeaseSerializer(lease).data, status=status.HTTP_200_OK)


    @action(detail=True, methods=["post"], url_path="offer-renewal")
    def offer_renewal(self, request, pk=None):
        lease = self._resolve_lease()

        try:
            renewal_rent = Decimal(str(request.data.get("renewal_rent")))
        except Exception:
            return Response({"renewal_rent": "A valid renewal_rent is required."}, status=status.HTTP_400_BAD_REQUEST)
        if renewal_rent <= 0:
            return Response({"renewal_rent": "renewal_rent must be greater than 0."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            renewal_term_months = int(request.data.get("renewal_term_months"))
        except Exception:
            return Response(
                {"renewal_term_months": "A valid renewal_term_months is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if renewal_term_months <= 0:
            return Response(
                {"renewal_term_months": "renewal_term_months must be greater than 0."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        renewal_notes = (request.data.get("renewal_notes") or "").strip()
        lease.renewal_status = Lease.RENEWAL_OFFERED
        lease.renewal_rent = renewal_rent
        lease.renewal_term_months = renewal_term_months
        lease.renewal_notes = renewal_notes
        lease.renewal_offered_at = timezone.now()
        lease.save(
            update_fields=[
                "renewal_status",
                "renewal_rent",
                "renewal_term_months",
                "renewal_notes",
                "renewal_offered_at",
                "updated_at",
            ]
        )

        tenant_user = self._tenant_user_for_lease(lease)
        unit_number = lease.unit.unit_number if lease.unit else ""
        property_name = lease.unit.property.name if lease.unit and lease.unit.property else "your property"
        self._notify_user(
            user=tenant_user,
            organization=lease.organization,
            title="Lease renewal offer received",
            message=f"Your landlord has sent a renewal offer for Unit {unit_number}.",
            link="/my-lease",
        )
        if tenant_user and tenant_user.email:
            self._send_email(
                subject=f"Renewal offer for {property_name} Unit {unit_number}",
                message=(
                    f"You received a renewal offer.\n\n"
                    f"New rent: ${renewal_rent:.2f}\n"
                    f"Term: {renewal_term_months} month(s)\n"
                    f"Notes: {renewal_notes or 'N/A'}\n\n"
                    "Sign in to your tenant portal to accept or decline."
                ),
                recipients=[tenant_user.email],
            )

        return Response(LeaseSerializer(lease).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="accept-renewal")
    def accept_renewal(self, request, pk=None):
        lease = self._resolve_lease()
        self._assert_tenant_owns_lease(request, lease)

        if lease.renewal_status != Lease.RENEWAL_OFFERED:
            return Response(
                {"detail": "This lease does not have an active renewal offer."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not lease.renewal_rent or not lease.renewal_term_months:
            return Response(
                {"detail": "Renewal terms are incomplete for this lease."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        new_start_date = lease.end_date + timedelta(days=1)
        new_end_date = self._add_months(new_start_date, int(lease.renewal_term_months))

        with db_transaction.atomic():
            new_lease = Lease.objects.create(
                unit=lease.unit,
                tenant=lease.tenant,
                organization=lease.organization,
                start_date=new_start_date,
                end_date=new_end_date,
                monthly_rent=lease.renewal_rent,
                security_deposit=lease.security_deposit,
                signature_status=Lease.SIGNATURE_DRAFT,
                is_active=False,
                parent_lease=lease,
            )
            lease.renewal_status = Lease.RENEWAL_RENEWED
            lease.save(update_fields=["renewal_status", "updated_at"])

        tenant_user = self._tenant_user_for_lease(lease)
        tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else "Tenant"
        unit_number = lease.unit.unit_number if lease.unit else ""
        property_name = lease.unit.property.name if lease.unit and lease.unit.property else "Property"
        for landlord_user in self._landlord_users_for_organization(lease.organization):
            self._notify_user(
                user=landlord_user,
                organization=lease.organization,
                title="Renewal offer accepted",
                message=f"{tenant_name} accepted the renewal offer for Unit {unit_number}.",
                link=f"/leases/{new_lease.id}/edit",
            )
            if landlord_user.email:
                self._send_email(
                    subject=f"Renewal accepted for {property_name} Unit {unit_number}",
                    message=f"{tenant_name} accepted the renewal offer. A new lease draft (ID {new_lease.id}) was created.",
                    recipients=[landlord_user.email],
                )

        self._notify_user(
            user=tenant_user,
            organization=lease.organization,
            title="Renewal accepted",
            message=f"Your renewal was accepted and a new lease draft was created for Unit {unit_number}.",
            link="/my-lease",
        )

        return Response(LeaseSerializer(new_lease).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="decline-renewal")
    def decline_renewal(self, request, pk=None):
        lease = self._resolve_lease()
        self._assert_tenant_owns_lease(request, lease)

        lease.renewal_status = Lease.RENEWAL_DECLINED
        lease.save(update_fields=["renewal_status", "updated_at"])

        tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else "Tenant"
        unit_number = lease.unit.unit_number if lease.unit else ""
        for landlord_user in self._landlord_users_for_organization(lease.organization):
            self._notify_user(
                user=landlord_user,
                organization=lease.organization,
                title="Renewal declined",
                message=f"{tenant_name} declined the renewal offer for Unit {unit_number}.",
                link="/leases",
            )

        return Response(LeaseSerializer(lease).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["get"], url_path="rent-history")
    def rent_history(self, request, pk=None):
        lease = self._resolve_lease()
        history = lease.rent_change_history.all().order_by("-effective_date", "-applied_at")
        serializer = LeaseRentHistorySerializer(history, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class LeaseEscalationRuleViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = LeaseEscalationRule.objects.select_related("lease", "organization").all()
    serializer_class = LeaseEscalationRuleSerializer
    permission_classes = [IsAuthenticated, IsManagerOrAbove, IsNotReadOnly]

    def _resolve_parent_lease(self):
        org = resolve_request_organization(self.request)
        lease_id = self.kwargs.get("lease_pk")
        if not lease_id:
            raise NotFound("Missing lease_id in request path.")
        if not org:
            raise NotFound("Unable to resolve organization context.")

        try:
            return Lease.objects.get(pk=int(lease_id), organization=org)
        except (TypeError, ValueError, Lease.DoesNotExist):
            raise NotFound("Lease not found.")

    def get_queryset(self):
        org = resolve_request_organization(self.request)
        if not org:
            return LeaseEscalationRule.objects.none()

        queryset = LeaseEscalationRule.objects.filter(organization=org).select_related(
            "lease", "organization"
        )
        lease_id = self.kwargs.get("lease_pk")
        if lease_id:
            queryset = queryset.filter(lease_id=lease_id)
        return queryset

    def perform_create(self, serializer):
        lease = self._resolve_parent_lease()
        serializer.save(lease=lease, organization=lease.organization)

    @action(detail=True, methods=["post"], url_path="preview")
    def preview(self, request, pk=None):
        rule = self.get_object()
        try:
            periods = int(request.data.get("periods", 12))
        except (TypeError, ValueError):
            return Response({"periods": "periods must be an integer."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            schedule = preview_escalation_schedule(rule, periods=periods)
        except Exception as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response({"rule_id": rule.id, "schedule": schedule}, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="apply")
    def apply(self, request, pk=None):
        rule = self.get_object()
        try:
            history = apply_escalation(rule, applied_by=request.user)
        except Exception as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(LeaseRentHistorySerializer(history).data, status=status.HTTP_200_OK)


class LeaseSigningPublicView(APIView):
    permission_classes = [AllowAny]

    @staticmethod
    def _normalize_lease_content(content):
        if content is None:
            return ""
        if isinstance(content, (bytes, bytearray)):
            raw_content = bytes(content)
            if raw_content.startswith(b"%PDF-"):
                return (
                    "<p>This lease was generated as a PDF document. Please download or print to review the full lease terms.</p>"
                )
            try:
                return raw_content.decode("utf-8")
            except UnicodeDecodeError:
                return raw_content.decode("cp1252", errors="replace")
        return content

    @staticmethod
    def _lease_content(lease):
        if lease.lease_document and lease.lease_document.file:
            try:
                lease.lease_document.file.seek(0)
                content = lease.lease_document.file.read()
                if isinstance(content, (bytes, bytearray)) and bytes(content).startswith(b"%PDF-"):
                    return LeaseSigningPublicView._normalize_lease_content(generate_lease_document(lease))
                return LeaseSigningPublicView._normalize_lease_content(content)
            except Exception:
                pass
        return LeaseSigningPublicView._normalize_lease_content(generate_lease_document(lease))

    @staticmethod
    def _build_payload(lease, content):
        property_obj = lease.unit.property if lease.unit else None
        address_parts = []
        if property_obj:
            if property_obj.address_line1:
                address_parts.append(property_obj.address_line1)
            if property_obj.address_line2:
                address_parts.append(property_obj.address_line2)
            if property_obj.city or property_obj.state or property_obj.zip_code:
                address_parts.append(
                    f"{property_obj.city}, {property_obj.state} {property_obj.zip_code}".strip()
                )
        document_url = ""
        document_file_type = None
        document_name = ""
        try:
            document = lease.lease_document
            if document and document.file:
                try:
                    document_url = document.file.url
                except Exception:
                    document_url = ""
                document_file_type = document.file_type
                document_name = document.file.name.rsplit("/", 1)[-1]
        except Exception:
            pass

        if (
            (not document_file_type or document_file_type == "pdf")
            and isinstance(content, str)
            and content.strip()
            and (content.lstrip().startswith("<") or content.lstrip().startswith("This lease"))
        ):
            document_file_type = "html"
        elif (
            (not document_file_type or document_file_type == "pdf")
            and isinstance(content, (bytes, bytearray))
            and bytes(content).lstrip().startswith(b"<")
        ):
            document_file_type = "html"

        return {
            "id": lease.id,
            "signature_status": lease.signature_status,
            "start_date": lease.start_date,
            "end_date": lease.end_date,
            "monthly_rent": str(lease.monthly_rent),
            "security_deposit": str(lease.security_deposit),
            "tenant_signature": lease.tenant_signature,
            "tenant_signed_date": lease.tenant_signed_date,
            "landlord_signature": lease.landlord_signature,
            "landlord_signed_date": lease.landlord_signed_date,
            "property_name": property_obj.name if property_obj else "",
            "property_address": ", ".join([part.strip() for part in address_parts if part and part.strip()]),
            "unit_number": lease.unit.unit_number if lease.unit else "",
            "landlord_name": lease.organization.name if lease.organization else "Property Management",
            "tenant_name": f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else "",
            "document_url": document_url,
            "lease_document_url": document_url,
            "document_file_type": document_file_type,
            "document_name": document_name,
            "content": content,
            "signing_token": lease.signing_token,
            "updated_at": lease.updated_at,
        }

    def get(self, request, token):
        lease = (
            Lease.objects.select_related("tenant", "unit__property", "application", "lease_document", "organization")
            .filter(signing_token=token)
            .first()
        )
        if not lease:
            return Response({"detail": "Lease signing link not found."}, status=status.HTTP_404_NOT_FOUND)

        payload = self._build_payload(lease, self._lease_content(lease))
        return Response(payload, status=status.HTTP_200_OK)

    def post(self, request, token):
        lease = (
            Lease.objects.select_related("tenant", "unit__property", "application", "lease_document", "organization")
            .filter(signing_token=token)
            .first()
        )
        if not lease:
            return Response({"detail": "Lease signing link not found."}, status=status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        agreed = payload.get("agreed")
        if isinstance(agreed, str):
            agreed = agreed.lower() in {"true", "1", "yes", "y"}
        if agreed is None:
            return Response({"agreed": "agreed is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(agreed, bool):
            return Response({"agreed": "agreed must be a boolean."}, status=status.HTTP_400_BAD_REQUEST)

        if lease.signature_status == Lease.SIGNATURE_SIGNED:
            payload = self._build_payload(lease, self._lease_content(lease))
            return Response(
                {
                    "detail": "This lease has already been signed.",
                    **payload,
                },
                status=status.HTTP_200_OK,
            )

        signature = (payload.get("signature") or "").strip()
        if agreed and not signature:
            return Response({"signature": "Signature is required when agreeing."}, status=status.HTTP_400_BAD_REQUEST)

        previous_signature_status = lease.signature_status
        if agreed:
            lease.tenant_signature = signature
            lease.tenant_signed_date = timezone.now()
            lease.signature_status = Lease.SIGNATURE_TENANT_SIGNED
            if lease.landlord_signature and lease.signature_status != Lease.SIGNATURE_DECLINED:
                lease.signature_status = Lease.SIGNATURE_SIGNED
        else:
            lease.signature_status = Lease.SIGNATURE_DECLINED
            lease.tenant_signature = signature
            lease.tenant_signed_date = timezone.now()

        lease.save(update_fields=["tenant_signature", "tenant_signed_date", "signature_status", "updated_at"])
        try:
            tenant_name = (
                f"{lease.tenant.first_name} {lease.tenant.last_name}".strip()
                if lease.tenant
                else ""
            )
            property_name = (
                lease.unit.property.name
                if lease.unit and lease.unit.property
                else ""
            )
            if agreed:
                send_lease_signed_confirmation(
                    tenant_email=lease.tenant.email if lease.tenant else "",
                    tenant_name=tenant_name,
                    property_name=property_name,
                )
            if agreed and lease.landlord_signature and lease.signature_status == Lease.SIGNATURE_SIGNED:
                send_lease_fully_executed(
                    tenant_email=lease.tenant.email if lease.tenant else "",
                    tenant_name=tenant_name,
                    property_name=property_name,
                    landlord_email=(
                        lease.application and lease.application.reviewed_by.email
                        if lease.application and lease.application.reviewed_by
                        else lease.organization.owner.email
                        if lease.organization and lease.organization.owner
                        else None
                    ),
                    landlord_name=(
                        lease.organization.name
                        if lease.organization
                        else "Property Management"
                    ),
                )
        except Exception:
            logger.exception("Failed to send lease notification after tenant signature for lease=%s", lease.id)
        try:
            if (
                previous_signature_status != Lease.SIGNATURE_SIGNED
                and lease.signature_status == Lease.SIGNATURE_SIGNED
            ):
                send_lease_welcome_email(tenant=lease.tenant, lease=lease)
        except Exception:
            logger.exception("Failed to send lease welcome email for lease=%s", lease.id)
        payload = self._build_payload(lease, self._lease_content(lease))
        payload["detail"] = "Tenant signature recorded."
        return Response(payload, status=status.HTTP_200_OK)


class LeaseSigningPublicDocumentView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, token):
        lease = (
            Lease.objects.select_related("tenant", "unit__property", "lease_document", "organization")
            .filter(signing_token=token)
            .first()
        )
        if not lease:
            return Response({"detail": "Lease signing link not found."}, status=status.HTTP_404_NOT_FOUND)

        document = lease.lease_document
        if not document or not document.file:
            return Response({"detail": "No document available."}, status=status.HTTP_404_NOT_FOUND)

        file_name = document.file.name.rsplit("/", 1)[-1]
        try:
            document.file.seek(0)
            document_file_content = document.file.read()
        except Exception:
            return Response({"detail": "No document available."}, status=status.HTTP_404_NOT_FOUND)
        finally:
            try:
                document.file.close()
            except Exception:
                pass

        raw_content = bytes(document_file_content) if isinstance(document_file_content, (bytes, bytearray)) else b""
        is_pdf_data = raw_content.startswith(b"%PDF-")
        normalized_content = LeaseSigningPublicView._normalize_lease_content(document_file_content)
        normalized_trimmed = normalized_content.strip().lower() if isinstance(normalized_content, str) else ""
        is_html_like = normalized_trimmed.startswith("<!doctype") or normalized_trimmed.startswith("<html")

        if is_pdf_data and (document.file_type == "pdf" or not is_html_like) and (not file_name or file_name.lower().endswith(".pdf")):
            document_file = document.file.open("rb")
            response = FileResponse(document_file, as_attachment=False)
            response["Content-Disposition"] = f'inline; filename="{file_name or f"lease_{lease.id}.pdf"}"'
            response["Content-Type"] = "application/pdf"
            return response

        html_content = normalized_content
        if not html_content or (document.file_type != "html" and not is_html_like):
            html_content = LeaseSigningPublicView._normalize_lease_content(generate_lease_document(lease))
        if not html_content:
            return Response({"detail": "No document available."}, status=status.HTTP_404_NOT_FOUND)

        if not isinstance(html_content, str):
            html_content = str(html_content or "")

        html_trimmed = html_content.strip()
        if html_trimmed:
            lower_content = html_trimmed.lower()
            if not lower_content.startswith("<!doctype") and not lower_content.startswith("<html"):
                html_content = (
                    "<!DOCTYPE html>\n"
                    "<html><head><meta charset=\"UTF-8\"><title>Lease Agreement</title></head>"
                    f"<body>{html_content}</body></html>"
                )

        download_filename = f"lease_{lease.id}.html"
        response = HttpResponse(html_content, content_type="text/html; charset=UTF-8")
        response["Content-Disposition"] = f'inline; filename="{download_filename}"'
        return response



class PaymentViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Payment.objects.select_related("lease", "lease__tenant", "lease__unit")
    serializer_class = PaymentSerializer

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsManagerOrAbove(), IsNotReadOnly()]

    def get_queryset(self):
        queryset = super().get_queryset()
        profile = getattr(self.request.user, "profile", None)
        if profile and profile.role == UserProfile.ROLE_TENANT:
            if profile.tenant_id:
                queryset = queryset.filter(lease__tenant_id=profile.tenant_id)
            else:
                queryset = queryset.none()
        return queryset

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if organization is not None:
            instance = serializer.save(organization=organization)
        else:
            instance = serializer.save()
        if instance.status == Payment.STATUS_COMPLETED:
            post_payment(instance, skip_if_posted=True)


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
        if self.action in {"update", "partial_update", "assign", "destroy"}:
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
                    from_email=getattr(settings, "DEFAULT_FROM_EMAIL", None),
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


class ScreeningRequestViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = ScreeningRequest.objects.select_related("tenant", "requested_by")
    serializer_class = ScreeningRequestSerializer
    http_method_names = ["get", "post", "head", "options", "patch", "put"]

    def get_permissions(self):
        landlord_only_actions = {
            "create",
            "update",
            "partial_update",
            "destroy",
            "run_screening",
            "send_consent",
        }
        if self.action in landlord_only_actions:
            return [IsLandlord()]
        return [IsAuthenticated()]

    def get_queryset(self):
        queryset = super().get_queryset()
        profile = getattr(self.request.user, "profile", None)
        if profile and profile.role == UserProfile.ROLE_TENANT:
            if not profile.tenant_id:
                return queryset.none()
            return queryset.filter(tenant_id=profile.tenant_id)
        return queryset

    def create(self, request, *args, **kwargs):
        organization = resolve_request_organization(self.request)
        if not organization:
            if request.user.is_authenticated:
                logger.warning(
                    "Creating screening request without organization context. user=%s",
                    request.user.id,
                )
                organization = None
            else:
                return Response(
                    {"detail": "No organization assigned to this user."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        tenant_id = request.data.get("tenant")
        if not tenant_id:
            return Response(
                {"tenant": "Tenant is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            tenant = Tenant.objects.get(
                id=tenant_id,
                organization=organization,
            )
        except Tenant.DoesNotExist:
            return Response(
                {"tenant": "Tenant not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        consent_token = uuid.uuid4().hex
        while ScreeningRequest.objects.filter(consent_token=consent_token).exists():
            consent_token = uuid.uuid4().hex

        screening = ScreeningRequest.objects.create(
            tenant=tenant,
            requested_by=request.user,
            organization=organization,
            status=ScreeningRequest.STATUS_PENDING,
            consent_status=ScreeningRequest.CONSENT_PENDING,
            consent_token=consent_token,
            tenant_email=(request.data.get("tenant_email") or tenant.email or "").strip(),
            notes=(request.data.get("notes") or "").strip(),
        )
        return Response(self.get_serializer(screening).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="send-consent")
    def send_consent(self, request, pk=None):
        screening = self.get_object()
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_403_FORBIDDEN,
            )
        token = screening.consent_token
        if not token:
            token = uuid.uuid4().hex
            while ScreeningRequest.objects.filter(consent_token=token).exists():
                token = uuid.uuid4().hex
            screening.consent_token = token
            screening.save(update_fields=["consent_token", "updated_at"])

        link = f"/screening/consent/{token}"
        property_name = ""
        if screening.tenant and screening.tenant.id:
            latest_lease = (
                Lease.objects.filter(
                    tenant=screening.tenant, is_active=True, organization=organization
                )
                .select_related("unit__property")
                .order_by("-start_date", "-created_at")
                .first()
            )
            if latest_lease and latest_lease.unit and latest_lease.unit.property:
                property_name = latest_lease.unit.property.name
        if not property_name and screening.tenant:
            property_name = f"Tenant {screening.tenant.first_name} {screening.tenant.last_name}".strip()

        try:
            send_screening_consent_request(
                tenant_email=screening.tenant_email or screening.tenant.email,
                tenant_name=f"{screening.tenant.first_name} {screening.tenant.last_name}".strip(),
                property_name=property_name,
                landlord_name=(
                    request.user.get_full_name() or request.user.username
                ),
                consent_link=link,
            )
        except Exception:
            logger.exception("Failed to send screening consent email for screening=%s", screening.id)
        print(f"Screening consent link for request #{screening.id}: {link}")
        return Response(
            {"consent_link": link, "consent_token": token},
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="run-screening")
    def run_screening(self, request, pk=None):
        screening = self.get_object()
        if screening.consent_status != ScreeningRequest.CONSENT_CONSENTED:
            return Response(
                {"detail": "Tenant consent is required before running screening."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        screening.status = ScreeningRequest.STATUS_PROCESSING
        screening.save(update_fields=["status", "updated_at"])

        credit_score = random.randint(550, 800)
        if credit_score >= 740:
            credit_rating = ScreeningRequest.CREDIT_RATING_EXCELLENT
        elif credit_score >= 670:
            credit_rating = ScreeningRequest.CREDIT_RATING_GOOD
        elif credit_score >= 580:
            credit_rating = ScreeningRequest.CREDIT_RATING_FAIR
        else:
            credit_rating = ScreeningRequest.CREDIT_RATING_POOR

        background_check = random.choices(
            [
                ScreeningRequest.BACKGROUND_CLEAR,
                ScreeningRequest.BACKGROUND_REVIEW_NEEDED,
                ScreeningRequest.BACKGROUND_FLAGGED,
            ],
            weights=[0.7, 0.2, 0.1],
            k=1,
        )[0]
        eviction_history = random.choices(
            [
                ScreeningRequest.EVICTION_NONE_FOUND,
                ScreeningRequest.EVICTION_RECORDS_FOUND,
            ],
            weights=[0.84, 0.16],
            k=1,
        )[0]
        income_verified = random.choices([True, False], weights=[0.88, 0.12], k=1)[0]
        monthly_income = Decimal(random.randint(2800, 12500))

        if (
            credit_score > 670
            and background_check == ScreeningRequest.BACKGROUND_CLEAR
            and eviction_history == ScreeningRequest.EVICTION_NONE_FOUND
        ):
            recommendation = ScreeningRequest.RECOMMENDATION_APPROVED
        elif (
            credit_score < 580
            or eviction_history == ScreeningRequest.EVICTION_RECORDS_FOUND
        ):
            recommendation = ScreeningRequest.RECOMMENDATION_DENIED
        else:
            recommendation = ScreeningRequest.RECOMMENDATION_CONDITIONAL

        screening.status = ScreeningRequest.STATUS_COMPLETED
        screening.credit_score = credit_score
        screening.credit_rating = credit_rating
        screening.background_check = background_check
        screening.eviction_history = eviction_history
        screening.income_verified = income_verified
        screening.monthly_income = monthly_income
        screening.recommendation = recommendation
        screening.notes = (
            "Automated screening simulation completed. "
            f"Recommendation: {recommendation.replace('_', ' ')}."
        )
        screening.report_data = {
            "provider": "mock_screening_engine",
            "run_timestamp": timezone.now().isoformat(),
            "credit_score": credit_score,
            "credit_rating": credit_rating,
            "background_check": background_check,
            "eviction_history": eviction_history,
            "income_verified": income_verified,
            "monthly_income": str(monthly_income),
            "recommendation": recommendation,
        }
        screening.save()
        return Response(self.get_serializer(screening).data)


class ScreeningConsentPublicView(APIView):
    permission_classes = [AllowAny]

    def _landlord_name(self, screening):
        return screening.requested_by.get_full_name() or screening.requested_by.username

    def _property_name(self, screening):
        latest_lease = (
            Lease.objects.filter(tenant=screening.tenant, is_active=True)
            .select_related("unit__property")
            .order_by("-start_date", "-created_at")
            .first()
        )
        if latest_lease and latest_lease.unit and latest_lease.unit.property:
            return latest_lease.unit.property.name
        return ""

    def get(self, request, token):
        screening = ScreeningRequest.objects.filter(
            consent_token=token,
            consent_status=ScreeningRequest.CONSENT_PENDING,
        ).select_related("tenant", "requested_by").first()

        if not screening:
            return Response(
                {"detail": "Consent link not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(
            {
                "screening_id": screening.id,
                "tenant_name": f"{screening.tenant.first_name} {screening.tenant.last_name}".strip(),
                "property_name": self._property_name(screening),
                "landlord_name": self._landlord_name(screening),
                "consent_status": screening.consent_status,
            }
        )

    def post(self, request, token):
        screening = ScreeningRequest.objects.filter(
            consent_token=token,
            consent_status=ScreeningRequest.CONSENT_PENDING,
        ).select_related("tenant", "requested_by").first()

        if not screening:
            return Response(
                {"detail": "Consent link not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        consent = request.data.get("consent")
        if consent is None:
            return Response(
                {"consent": "consent is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if isinstance(consent, str):
            consent = consent.lower() in {"true", "1", "yes", "y"}
        if not isinstance(consent, bool):
            return Response(
                {"consent": "consent must be a boolean."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if consent:
            serializer = TenantConsentSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            screening.tenant_ssn_last4 = serializer.validated_data.get("ssn_last4")
            screening.tenant_dob = serializer.validated_data.get("date_of_birth")
            screening.consent_status = ScreeningRequest.CONSENT_CONSENTED
        else:
            screening.consent_status = ScreeningRequest.CONSENT_DECLINED
            screening.tenant_ssn_last4 = None
            screening.tenant_dob = None

        screening.consent_date = timezone.now()
        screening.save(
            update_fields=[
                "tenant_ssn_last4",
                "tenant_dob",
                "consent_status",
                "consent_date",
                "updated_at",
            ]
        )
        return Response(
            {
                "screening_id": screening.id,
                "consent_status": screening.consent_status,
                "consent_date": screening.consent_date,
            },
            status=status.HTTP_200_OK,
        )


class LeadSendEmailView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk=None):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_404_NOT_FOUND,
            )

        lead = Lead.objects.filter(pk=pk, organization=organization).first()
        if not lead:
            return Response(
                {"detail": "Lead not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        subject = (request.data.get("subject") or "").strip()
        body = (request.data.get("body") or "").strip()
        if not subject or not body:
            return Response(
                {"error": "Subject and body are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not lead.email:
            return Response(
                {"error": "Lead has no email address."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = request.user
        from_name = (f"{user.first_name} {user.last_name}".strip() or user.username)
        organization_name = organization.name if organization else ""
        from_email = (
            settings.DEFAULT_FROM_EMAIL
            or getattr(settings, "EMAIL_HOST_USER", "")
            or "noreply@onyx-pm.com"
        )

        html_body = (
            '<div style="font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, sans-serif; '
            'max-width: 600px; margin: 0 auto;">'
            f"<div style=\"padding: 20px;\">{body.replace(chr(10), '<br>')}</div>"
            '<div style="padding: 15px 20px; border-top: 1px solid #e5e7eb; color: #6b7280; '
            f'font-size: 13px;"><p style="margin: 0;">{from_name}</p>'
            + (f'<p style="margin: 4px 0 0;">{organization_name}</p>' if organization_name else "")
            + "</div></div>"
        )

        now = timezone.now()
        try:
            send_mail(
                subject=subject,
                message=body,
                from_email=from_email,
                recipient_list=[lead.email],
                html_message=html_body,
                fail_silently=False,
            )
        except Exception as exc:
            return Response(
                {"error": f"Failed to send email: {exc}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        LeadActivity.objects.create(
            lead=lead,
            activity_type=LeadActivity.ACTIVITY_TYPE_EMAIL_SENT,
            description=f"Email sent: {subject}",
            subject=subject,
            body=body,
            created_by=request.user,
        )

        lead.last_activity_at = now
        lead.last_contacted_at = now
        lead.updated_at = now
        lead.save(update_fields=["last_activity_at", "last_contacted_at", "updated_at"])

        return Response(LeadDetailSerializer(lead).data, status=status.HTTP_200_OK)


class DocumentViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Document.objects.select_related(
        "uploaded_by", "property", "unit", "tenant", "lease"
    )
    serializer_class = DocumentSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        if not queryset:
            return queryset

        profile = getattr(self.request.user, "profile", None)
        if profile and profile.role == UserProfile.ROLE_TENANT:
            tenant_id = profile.tenant_id
            lease_ids = []
            if tenant_id:
                lease_ids = list(
                    Lease.objects.filter(
                        tenant_id=tenant_id,
                        organization=resolve_request_organization(self.request),
                    ).values_list("id", flat=True)
                )
            queryset = queryset.filter(
                Q(tenant_id=tenant_id) | Q(lease_id__in=lease_ids)
            )

        params = self.request.query_params
        property_id = params.get("property_id")
        unit_id = params.get("unit_id")
        tenant_id = params.get("tenant_id")
        lease_id = params.get("lease_id")
        document_type = params.get("document_type")
        is_template = params.get("is_template")

        if property_id:
            queryset = queryset.filter(property_id=property_id)
        if unit_id:
            queryset = queryset.filter(unit_id=unit_id)
        if tenant_id:
            queryset = queryset.filter(tenant_id=tenant_id)
        if lease_id:
            queryset = queryset.filter(lease_id=lease_id)
        if document_type:
            queryset = queryset.filter(document_type=document_type)
        if is_template is not None:
            normalized = str(is_template).lower()
            if normalized in {"true", "1", "yes"}:
                queryset = queryset.filter(is_template=True)
            elif normalized in {"false", "0", "no"}:
                queryset = queryset.filter(is_template=False)
        return queryset

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy"}:
            return [IsLandlord()]
        return [IsAuthenticated()]

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("You must belong to an organization to create records.")
        serializer.save(organization=organization)

    @action(detail=True, methods=["get"], url_path="download")
    def download(self, request, pk=None):
        document = self.get_object()
        file_handle = document.file.open("rb")
        return FileResponse(
            file_handle,
            as_attachment=True,
            filename=document.file.name.rsplit("/", 1)[-1],
        )


class DocumentTemplateViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = DocumentTemplate.objects.all()
    serializer_class = DocumentTemplateSerializer
    permission_classes = [IsLandlord]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        _ensure_default_document_templates(organization)
        queryset = super().get_queryset()
        template_type = self.request.query_params.get("template_type")
        if template_type:
            queryset = queryset.filter(template_type=template_type)
        return queryset.order_by("name", "id")

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("You must belong to an organization to create records.")
        serializer.save(organization=organization, is_default=False)


class GenerateFromTemplateView(APIView):
    permission_classes = [IsLandlord]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        _ensure_default_document_templates(organization)

        template_id = _coerce_int(request.data.get("template_id"))
        if not template_id:
            return Response(
                {"template_id": "template_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        template = DocumentTemplate.objects.filter(
            organization=organization,
            id=template_id,
        ).first()
        if not template:
            return Response({"detail": "Template not found."}, status=status.HTTP_404_NOT_FOUND)

        lease = None
        lease_id = _coerce_int(request.data.get("lease_id"))
        if lease_id:
            lease = (
                Lease.objects.select_related("tenant", "unit", "unit__property")
                .filter(id=lease_id, organization=organization)
                .first()
            )
            if not lease:
                return Response({"lease_id": "Lease not found."}, status=status.HTTP_400_BAD_REQUEST)

        tenant = None
        tenant_id = _coerce_int(request.data.get("tenant_id"))
        if tenant_id:
            tenant = Tenant.objects.filter(id=tenant_id, organization=organization).first()
            if not tenant:
                return Response({"tenant_id": "Tenant not found."}, status=status.HTTP_400_BAD_REQUEST)

        if lease and tenant and lease.tenant_id != tenant.id:
            return Response(
                {"tenant_id": "tenant_id does not match the selected lease."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if lease and not tenant:
            tenant = lease.tenant

        if not lease and tenant:
            lease = (
                Lease.objects.select_related("tenant", "unit", "unit__property")
                .filter(organization=organization, tenant=tenant)
                .order_by("-start_date", "-id")
                .first()
            )

        extra_fields = request.data.get("extra_fields") or {}
        if not isinstance(extra_fields, dict):
            return Response(
                {"extra_fields": "extra_fields must be an object/map."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        output_format = str(request.data.get("output_format") or "pdf").strip().lower()
        if output_format not in {"pdf", "html"}:
            return Response(
                {"output_format": "output_format must be either 'pdf' or 'html'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        context = _build_template_context(
            request=request,
            organization=organization,
            lease=lease,
            tenant=tenant,
            extra_fields=extra_fields,
        )
        rendered_html = render_document_template_content(template.content, context)

        safe_name = slugify(template.name) or "document-template"
        date_stamp = timezone.localdate().isoformat()
        filename = f"{safe_name}-{date_stamp}"
        if output_format == "pdf":
            binary_content = render_template_html_to_pdf(rendered_html, title=template.name)
            file_name = f"{filename}.pdf"
            file_type = "pdf"
        else:
            binary_content = rendered_html.encode("utf-8")
            file_name = f"{filename}.html"
            file_type = "html"

        document = Document.objects.create(
            name=f"{template.name} - {context.get('tenant_name') or 'Generated'}",
            file=ContentFile(binary_content, name=file_name),
            organization=organization,
            document_type=_template_document_type(template.template_type),
            description=f"Generated from template '{template.name}'",
            uploaded_by=request.user,
            property=lease.unit.property if lease and lease.unit else None,
            unit=lease.unit if lease else None,
            tenant=tenant,
            lease=lease,
            file_size=len(binary_content),
            file_type=file_type,
        )

        file_url = ""
        if document.file:
            try:
                file_url = request.build_absolute_uri(document.file.url)
            except Exception:
                file_url = document.file.url

        unresolved_fields = [
            field_name
            for field_name in extract_template_placeholders(template.content)
            if not context.get(field_name)
        ]

        return Response(
            {
                "detail": "Document generated successfully.",
                "template_id": template.id,
                "output_format": output_format,
                "document_id": document.id,
                "document_name": document.name,
                "document_url": file_url,
                "download_url": request.build_absolute_uri(
                    f"/api/documents/{document.id}/download/"
                ),
                "rendered_html": rendered_html if output_format == "html" else "",
                "unresolved_fields": unresolved_fields,
            },
            status=status.HTTP_201_CREATED,
        )


class AccountingCategoryViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ModelViewSet,
):
    queryset = AccountingCategory.objects.all()
    serializer_class = AccountingCategorySerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        _ensure_chart_of_accounts(organization)
        if not organization:
            return AccountingCategory.objects.none()
        return AccountingCategory.objects.filter(
            Q(organization__isnull=True) | Q(organization=organization)
        )

    def list(self, request, *args, **kwargs):
        queryset = self.get_queryset()
        queryset = queryset.annotate(
            _account_code_is_missing=Case(
                When(Q(account_code__isnull=True) | Q(account_code=""), then=Value(1)),
                default=Value(0),
                output_field=IntegerField(),
            )
        ).order_by("_account_code_is_missing", "account_code", "name")
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("You must belong to an organization.")
        serializer.save(organization=organization, is_system=False)

    def perform_update(self, serializer):
        instance = serializer.instance
        if instance and instance.is_system:
            raise PermissionDenied("System categories cannot be edited.")
        serializer.save()

    def perform_destroy(self, instance):
        if instance.is_system:
            raise PermissionDenied("System categories cannot be deleted.")
        instance.delete()

    @action(detail=True, methods=["get"])
    def ledger(self, request, pk=None):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        account = self.get_object()
        date_from = _parse_date_value(request.query_params.get("date_from"))
        date_to = _parse_date_value(request.query_params.get("date_to"))
        property_id = _coerce_int(request.query_params.get("property_id"))

        lines = _posted_line_queryset(
            organization=organization,
            account_id=account.id,
            property_id=property_id,
            date_from=date_from,
            date_to=date_to,
        ).order_by("journal_entry__entry_date", "journal_entry_id")
        rows, balance = _account_running_balance(lines)
        return Response(
            {
                "account": {
                    "id": account.id,
                    "name": account.name,
                    "account_code": account.account_code,
                },
                "entries": rows,
                "ending_balance": balance,
            }
        )


class TransactionViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ModelViewSet,
):
    queryset = Transaction.objects.select_related(
        "category",
        "property",
        "unit",
        "tenant",
        "lease",
        "payment",
        "created_by",
    )
    serializer_class = TransactionSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        queryset = super().get_queryset()
        params = self.request.query_params
        property_id = params.get("property")
        if property_id:
            queryset = queryset.filter(property_id=property_id)
        unit_id = params.get("unit")
        if unit_id:
            queryset = queryset.filter(unit_id=unit_id)
        tenant_id = params.get("tenant")
        if tenant_id:
            queryset = queryset.filter(tenant_id=tenant_id)
        category_id = params.get("category")
        if category_id:
            queryset = queryset.filter(category_id=category_id)
        transaction_type = params.get("transaction_type")
        if transaction_type:
            queryset = queryset.filter(transaction_type=transaction_type)
        date_from = params.get("date_from")
        if date_from:
            queryset = queryset.filter(date__gte=date_from)
        date_to = params.get("date_to")
        if date_to:
            queryset = queryset.filter(date__lte=date_to)
        return queryset

    def create(self, request, *args, **kwargs):
        organization = resolve_request_organization(request)
        if not organization:
            raise PermissionDenied("You must belong to an organization.")

        payload = request.data
        is_bulk = isinstance(payload, list)
        serializer = self.get_serializer(data=payload, many=is_bulk)
        serializer.is_valid(raise_exception=True)

        if is_bulk:
            rows = []
            created_txn_ids = []
            for row in serializer.validated_data:
                transaction_row = Transaction(
                    organization=organization,
                    created_by=request.user,
                    category=row.get("category"),
                    transaction_type=row.get("transaction_type"),
                    amount=row.get("amount"),
                    date=row.get("date"),
                    description=row.get("description"),
                    property=row.get("property"),
                    unit=row.get("unit"),
                    tenant=row.get("tenant"),
                    lease=row.get("lease"),
                    payment=row.get("payment"),
                    is_recurring=row.get("is_recurring", False),
                    recurring_frequency=row.get("recurring_frequency"),
                    vendor=row.get("vendor", ""),
                    reference_number=row.get("reference_number", ""),
                    receipt_document=row.get("receipt_document"),
                    notes=row.get("notes", ""),
                )
                rows.append(transaction_row)

            objs = Transaction.objects.bulk_create(rows)
            for obj in objs:
                created_txn_ids.append(obj.id)
                try:
                    journal_entry = _transaction_to_journal_entry(obj)
                    if journal_entry:
                        obj.journal_entry = journal_entry
                        obj.save(update_fields=["journal_entry"])
                except ValidationError:
                    logger.info("Skipping journal sync for transaction=%s", obj.id)
            response = self.get_serializer(
                Transaction.objects.filter(id__in=created_txn_ids), many=True
            )
            return Response(response.data, status=status.HTTP_201_CREATED)

        instance = serializer.save(organization=organization, created_by=request.user)
        try:
            journal_entry = _transaction_to_journal_entry(instance)
            if journal_entry:
                instance.journal_entry = journal_entry
                instance.save(update_fields=["journal_entry"])
        except ValidationError:
            logger.info("Skipping journal sync for transaction=%s", instance.id)
        return Response(
            self.get_serializer(instance).data,
            status=status.HTTP_201_CREATED,
        )


class JournalEntryViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ModelViewSet,
):
    queryset = JournalEntry.objects.select_related("organization", "created_by")
    serializer_class = JournalEntrySerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        queryset = JournalEntry.objects.filter(organization=resolve_request_organization(self.request)).order_by(
            "-entry_date", "-created_at"
        )
        params = self.request.query_params
        status_filter = params.get("status")
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        date_from = _parse_date_value(params.get("date_from"))
        if date_from:
            queryset = queryset.filter(entry_date__gte=date_from)
        date_to = _parse_date_value(params.get("date_to"))
        if date_to:
            queryset = queryset.filter(entry_date__lte=date_to)
        source_type = params.get("source_type")
        if source_type:
            queryset = queryset.filter(source_type=source_type)
        property_id = params.get("property_id")
        if property_id:
            property_id = _coerce_int(property_id)
            if property_id:
                queryset = queryset.filter(
                    Q(lines__property_id=property_id) | Q(property_id=property_id)
                ).distinct()
        return queryset.prefetch_related("lines", "lines__account", "lines__property", "lines__unit", "lines__tenant", "lines__lease")

    def create(self, request, *args, **kwargs):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        payload = self.get_serializer(data=request.data)
        payload.is_valid(raise_exception=True)

        lines_input = request.data.get("lines") if isinstance(request.data, dict) else []
        if not isinstance(lines_input, list) or not lines_input:
            return Response({"lines": "At least one line is required."}, status=status.HTTP_400_BAD_REQUEST)

        entry_date = _parse_date_value(payload.validated_data.get("entry_date"))
        if not entry_date:
            return Response({"entry_date": "Invalid date."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            ensure_period_open(organization, entry_date)
        except PeriodLockedError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        normalized_lines = []
        for line in lines_input:
            normalized_lines.append(
                {
                    "account_id": line.get("account") or line.get("account_id"),
                    "debit_amount": line.get("debit_amount", "0.00"),
                    "credit_amount": line.get("credit_amount", "0.00"),
                    "description": line.get("description", ""),
                    "property_id": line.get("property") or line.get("property_id"),
                    "unit_id": line.get("unit") or line.get("unit_id"),
                    "tenant_id": line.get("tenant") or line.get("tenant_id"),
                    "lease_id": line.get("lease") or line.get("lease_id"),
                    "vendor": line.get("vendor", ""),
                    "reference": line.get("reference", ""),
                }
            )

        try:
            journal_entry = _create_posted_journal_entry(
                organization=organization,
                entry_date=entry_date,
                memo=(request.data.get("memo") or "").strip(),
                lines=normalized_lines,
                user=request.user,
                source_type=(request.data.get("source_type") or JournalEntry.STATUS_DRAFT).strip() or "manual",
                source_id=_coerce_int(request.data.get("source_id")),
                status=request.data.get("status", JournalEntry.STATUS_DRAFT),
            )
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            JournalEntrySerializer(journal_entry).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], url_path="post")
    def post_entry(self, request, pk=None):
        journal_entry = self.get_object()
        if journal_entry.status == JournalEntry.STATUS_POSTED:
            return Response(
                {"detail": "Entry already posted."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if journal_entry.status == JournalEntry.STATUS_VOIDED:
            return Response(
                {"detail": "Cannot post a voided entry."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            ensure_period_open(journal_entry.organization, journal_entry.entry_date)
        except PeriodLockedError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        lines = JournalEntryLine.objects.filter(journal_entry=journal_entry)
        for line in lines:
            _validate_account_can_post(line.account)
        debit_total = lines.aggregate(total=Sum("debit_amount"))["total"] or Decimal("0.00")
        credit_total = lines.aggregate(total=Sum("credit_amount"))["total"] or Decimal("0.00")
        if debit_total != credit_total:
            return Response(
                {"detail": "Journal entry is not balanced."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        journal_entry.status = JournalEntry.STATUS_POSTED
        journal_entry.posted_at = timezone.now()
        journal_entry.save(update_fields=["status", "posted_at"])
        return Response(JournalEntrySerializer(journal_entry).data)

    @action(detail=True, methods=["post"], url_path="reverse")
    def reverse_entry(self, request, pk=None):
        source_entry = self.get_object()
        if source_entry.status != JournalEntry.STATUS_POSTED:
            return Response(
                {"detail": "Only posted entries can be reversed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            ensure_period_open(source_entry.organization, source_entry.entry_date)
        except PeriodLockedError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        reversed_lines = []
        for line in source_entry.lines.all():
            reversed_lines.append(
                {
                    "account_id": line.account_id,
                    "debit_amount": line.credit_amount,
                    "credit_amount": line.debit_amount,
                    "description": f"Reversal for line {line.id}",
                    "property_id": line.property_id,
                    "unit_id": line.unit_id,
                    "tenant_id": line.tenant_id,
                    "lease_id": line.lease_id,
                    "vendor": line.vendor,
                    "reference": line.reference,
                }
            )

        reversal = _create_posted_journal_entry(
            organization=source_entry.organization,
            entry_date=date.today(),
            memo=f"Reversal of entry #{source_entry.id}",
            lines=reversed_lines,
            user=request.user,
            source_type="manual",
            source_id=source_entry.id,
            status=JournalEntry.STATUS_POSTED,
        )
        source_entry.status = JournalEntry.STATUS_REVERSED
        source_entry.reversed_by = reversal
        source_entry.save(update_fields=["status", "reversed_by"])
        return Response(JournalEntrySerializer(reversal).data, status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        instance = self.get_object()
        target_entry_date = serializer.validated_data.get("entry_date", instance.entry_date)
        try:
            ensure_period_open(instance.organization, instance.entry_date)
            ensure_period_open(instance.organization, target_entry_date)
        except PeriodLockedError as exc:
            raise ValidationError(str(exc))
        return super().perform_update(serializer)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        try:
            ensure_period_open(instance.organization, instance.entry_date)
        except PeriodLockedError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=["post"], url_path="void")
    def void_entry(self, request, pk=None):
        journal_entry = self.get_object()
        if journal_entry.status != JournalEntry.STATUS_DRAFT:
            return Response(
                {"detail": "Only draft entries can be voided."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        journal_entry.status = JournalEntry.STATUS_VOIDED
        journal_entry.save(update_fields=["status"])
        return Response(JournalEntrySerializer(journal_entry).data)


class JournalEntryTemplateViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ModelViewSet,
):
    queryset = JournalEntryTemplate.objects.all()
    serializer_class = JournalEntryTemplateSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        if not organization:
            return JournalEntryTemplate.objects.none()
        return JournalEntryTemplate.objects.filter(organization=organization).order_by("-updated_at")

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("No organization assigned.")
        serializer.save(organization=organization, created_by=self.request.user)


class RecordDistributionView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        amount = _to_decimal(request.data.get("amount"))
        if amount <= 0:
            return Response({"amount": "Amount must be greater than zero."}, status=status.HTTP_400_BAD_REQUEST)

        event_date = _parse_date_value(request.data.get("date")) or date.today()
        if not event_date:
            event_date = date.today()
        property_id = _coerce_int(request.data.get("property_id"))
        description = (request.data.get("description") or "").strip()

        draws_account = _get_owner_draws_account(organization)
        if not draws_account:
            return Response({"detail": "Unable to resolve owner draws account."}, status=status.HTTP_400_BAD_REQUEST)

        cash_account = _cash_account_for_organization(organization)
        if not cash_account:
            return Response({"detail": "Unable to resolve cash account."}, status=status.HTTP_400_BAD_REQUEST)

        with db_transaction.atomic():
            journal = _create_posted_journal_entry(
                organization=organization,
                entry_date=event_date,
                memo=description or "Owner Distribution",
                lines=[
                    {
                        "account_id": draws_account.id,
                        "debit_amount": amount,
                        "credit_amount": Decimal("0.00"),
                        "property_id": property_id,
                    },
                    {
                        "account_id": cash_account.id,
                        "debit_amount": Decimal("0.00"),
                        "credit_amount": amount,
                        "property_id": property_id,
                    },
                ],
                user=request.user,
                source_type="manual",
                status=JournalEntry.STATUS_POSTED,
            )

            Transaction.objects.create(
                organization=organization,
                transaction_type=Transaction.TYPE_EXPENSE,
                category=draws_account,
                amount=amount,
                date=event_date,
                description=description or f"Owner Distribution {amount}",
                property_id=property_id,
                created_by=request.user,
                journal_entry=journal,
            )

        return Response(JournalEntrySerializer(journal).data, status=status.HTTP_201_CREATED)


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
            status=ImportedTransaction.STATUS_BOOKED,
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
            if (
                existing_recon_match.match_type == ReconciliationMatch.MATCH_TYPE_EXCLUDED
                and existing_recon_match.journal_entry_line_id is None
            ):
                existing_recon_match.journal_entry_line = book_line
                existing_recon_match.match_type = ReconciliationMatch.MATCH_TYPE_MANUAL
                existing_recon_match.save(update_fields=["journal_entry_line", "match_type"])
                if imported_tx.status != ImportedTransaction.STATUS_MATCHED:
                    imported_tx.status = ImportedTransaction.STATUS_MATCHED
                    imported_tx.save(update_fields=["status"])
                return Response(ReconciliationMatchSerializer(existing_recon_match).data)
            if (
                existing_recon_match.journal_entry_line_id == book_line.id
                and existing_recon_match.match_type == ReconciliationMatch.MATCH_TYPE_MANUAL
            ):
                return Response(ReconciliationMatchSerializer(existing_recon_match).data)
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
            return Response({"detail": "Imported transaction already matched in this reconciliation."}, status=status.HTTP_400_BAD_REQUEST)

        if ReconciliationMatch.objects.select_for_update().filter(imported_transaction_id=imported_transaction_id).exclude(
            reconciliation_id=reconciliation.id
        ).exists():
            return Response({"detail": "Imported transaction already matched in another reconciliation."}, status=status.HTTP_400_BAD_REQUEST)

        imported_tx = ImportedTransaction.objects.select_for_update().filter(
            id=imported_transaction_id,
            organization=organization,
            status=ImportedTransaction.STATUS_BOOKED,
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


class RecordIncomeView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        amount = _to_decimal(request.data.get("amount"))
        if amount <= 0:
            return Response({"amount": "Amount must be greater than zero."}, status=status.HTTP_400_BAD_REQUEST)

        revenue_account_id = request.data.get("revenue_account_id")
        deposit_to_account_id = request.data.get("deposit_to_account_id")
        if not revenue_account_id:
            return Response({"revenue_account_id": "Required."}, status=status.HTTP_400_BAD_REQUEST)

        event_date = _parse_date_value(request.data.get("date")) or date.today()
        property_id = _coerce_int(request.data.get("property_id"))
        description = (request.data.get("description") or "").strip()

        revenue_account = _resolve_chart_account(
            organization,
            account_id=revenue_account_id,
        )
        if not revenue_account or revenue_account.account_type != AccountingCategory.ACCOUNT_TYPE_REVENUE:
            return Response({"revenue_account_id": "Invalid revenue account."}, status=status.HTTP_400_BAD_REQUEST)

        if not deposit_to_account_id:
            deposit_to_account_id = "1020"
        deposit_account = _resolve_chart_account(
            organization,
            account_id=deposit_to_account_id,
            account_code=deposit_to_account_id,
        )
        if not deposit_account:
            return Response({"deposit_to_account_id": "Invalid deposit account."}, status=status.HTTP_400_BAD_REQUEST)

        with db_transaction.atomic():
            journal = _create_posted_journal_entry(
                organization=organization,
                entry_date=event_date,
                memo=description or "Income",
                lines=[
                    {"account_id": deposit_account.id, "debit_amount": amount, "credit_amount": Decimal("0.00"), "property_id": property_id},
                    {"account_id": revenue_account.id, "debit_amount": Decimal("0.00"), "credit_amount": amount, "property_id": property_id},
                ],
                user=request.user,
                source_type="manual",
                status=JournalEntry.STATUS_POSTED,
            )

            transaction_obj = Transaction.objects.create(
                organization=organization,
                transaction_type=Transaction.TYPE_INCOME,
                category=revenue_account,
                amount=amount,
                date=event_date,
                description=description or f"Manual income {amount}",
                property_id=property_id,
                created_by=request.user,
                journal_entry=journal,
            )

        return Response(
            {
                "journal_entry": JournalEntrySerializer(journal).data,
                "transaction": TransactionSerializer(transaction_obj).data,
            },
            status=status.HTTP_201_CREATED,
        )


class RecordExpenseView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        amount = _to_decimal(request.data.get("amount"))
        if amount <= 0:
            return Response({"amount": "Amount must be greater than zero."}, status=status.HTTP_400_BAD_REQUEST)

        expense_account_id = request.data.get("expense_account_id")
        paid_from_account_id = request.data.get("paid_from_account_id") or "1020"
        if not expense_account_id:
            return Response({"expense_account_id": "Required."}, status=status.HTTP_400_BAD_REQUEST)

        event_date = _parse_date_value(request.data.get("date")) or date.today()
        property_id = _coerce_int(request.data.get("property_id"))
        description = (request.data.get("description") or "").strip()
        vendor = (request.data.get("vendor") or "").strip()

        expense_account = _resolve_chart_account(
            organization,
            account_id=expense_account_id,
        )
        if not expense_account or expense_account.account_type != AccountingCategory.ACCOUNT_TYPE_EXPENSE:
            return Response({"expense_account_id": "Invalid expense account."}, status=status.HTTP_400_BAD_REQUEST)

        paid_from_account = _resolve_chart_account(
            organization,
            account_id=paid_from_account_id,
            account_code=paid_from_account_id,
        )
        if not paid_from_account:
            return Response({"paid_from_account_id": "Invalid paid-from account."}, status=status.HTTP_400_BAD_REQUEST)

        with db_transaction.atomic():
            journal = _create_posted_journal_entry(
                organization=organization,
                entry_date=event_date,
                memo=description or "Expense",
                lines=[
                    {"account_id": expense_account.id, "debit_amount": amount, "credit_amount": Decimal("0.00"), "property_id": property_id},
                    {"account_id": paid_from_account.id, "debit_amount": Decimal("0.00"), "credit_amount": amount, "property_id": property_id},
                ],
                user=request.user,
                source_type="manual",
                status=JournalEntry.STATUS_POSTED,
            )
            transaction_obj = Transaction.objects.create(
                organization=organization,
                transaction_type=Transaction.TYPE_EXPENSE,
                category=expense_account,
                amount=amount,
                date=event_date,
                description=description or f"Manual expense {amount}",
                property_id=property_id,
                vendor=vendor,
                created_by=request.user,
                journal_entry=journal,
            )

        return Response(
            {
                "journal_entry": JournalEntrySerializer(journal).data,
                "transaction": TransactionSerializer(transaction_obj).data,
            },
            status=status.HTTP_201_CREATED,
        )


class RecordTransferView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        amount = _to_decimal(request.data.get("amount"))
        if amount <= 0:
            return Response({"amount": "Amount must be greater than zero."}, status=status.HTTP_400_BAD_REQUEST)

        from_account_id = request.data.get("from_account_id")
        to_account_id = request.data.get("to_account_id")
        if not from_account_id or not to_account_id:
            return Response(
                {"detail": "Both from_account_id and to_account_id are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if str(from_account_id) == str(to_account_id):
            return Response({"detail": "From and to accounts must be different."}, status=status.HTTP_400_BAD_REQUEST)

        event_date = _parse_date_value(request.data.get("date")) or date.today()
        description = (request.data.get("description") or "").strip()

        from_account = _resolve_chart_account(organization, account_id=from_account_id)
        to_account = _resolve_chart_account(organization, account_id=to_account_id)
        if not from_account or not to_account:
            return Response({"detail": "Invalid account(s)."}, status=status.HTTP_400_BAD_REQUEST)

        journal = _create_posted_journal_entry(
            organization=organization,
            entry_date=event_date,
            memo=description or "Transfer",
            lines=[
                {"account_id": from_account.id, "debit_amount": Decimal("0.00"), "credit_amount": amount},
                {"account_id": to_account.id, "debit_amount": amount, "credit_amount": Decimal("0.00")},
            ],
            user=request.user,
            source_type="transfer",
            status=JournalEntry.STATUS_POSTED,
        )

        return Response(JournalEntrySerializer(journal).data, status=status.HTTP_201_CREATED)


class ReportingTrialBalanceView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        as_of = _parse_date_value(request.query_params.get("as_of")) or timezone.now().date()
        property_id = _coerce_int(request.query_params.get("property_id"))
        payload = _build_trial_balance_report_data(
            organization=organization,
            as_of=as_of,
            property_id=property_id,
        )
        return Response(payload)


class ReportingBalanceSheetView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        as_of = _parse_date_value(request.query_params.get("as_of")) or timezone.now().date()
        property_id = _coerce_int(request.query_params.get("property_id"))
        payload = _build_balance_sheet_report_data(
            organization=organization,
            as_of=as_of,
            property_id=property_id,
        )
        return Response(payload)


class ReportingGeneralLedgerView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        account_id = _coerce_int(request.query_params.get("account_id"))
        property_id = _coerce_int(request.query_params.get("property_id"))
        date_from = _parse_date_value(request.query_params.get("date_from"))
        date_to = _parse_date_value(request.query_params.get("date_to"))
        payload = _build_general_ledger_report_data(
            organization=organization,
            date_from=date_from,
            date_to=date_to,
            property_id=property_id,
            account_id=account_id,
        )
        if account_id and payload is None:
            return Response({"detail": "Account not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(payload)


class AccountingPeriodViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ModelViewSet,
):
    queryset = AccountingPeriod.objects.all()
    serializer_class = AccountingPeriodSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        if not organization:
            return AccountingPeriod.objects.none()
        return AccountingPeriod.objects.filter(organization=organization).order_by("-created_at")

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("No organization assigned.")
        serializer.save(organization=organization)

    @action(detail=True, methods=["post"], url_path="lock", permission_classes=[IsOrgAdmin])
    def lock(self, request, pk=None):
        period = self.get_object()
        result = close_period(
            organization=period.organization,
            period=period,
            requested_by=request.user,
        )
        payload = self.get_serializer(period).data
        payload["close_warning"] = result["warning"]
        payload["close_is_balanced"] = result["is_balanced"]
        payload["close_delta"] = str(result["delta"])
        return Response(payload)

    @action(detail=True, methods=["post"], url_path="unlock", permission_classes=[IsOrgAdmin])
    def unlock(self, request, pk=None):
        period = self.get_object()
        period.is_locked = False
        period.locked_by = None
        period.locked_at = None
        period.save(update_fields=["is_locked", "locked_by", "locked_at"])
        return Response(self.get_serializer(period).data)


class BudgetViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Budget.objects.all()
    serializer_class = BudgetSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        if not organization:
            return Budget.objects.none()
        queryset = Budget.objects.filter(organization=organization).select_related(
            "organization",
            "created_by",
            "property",
        ).prefetch_related("lines", "lines__account")
        return queryset.order_by("-created_at")

    def _coerce_bool(self, value, default=True):
        if value is None:
            return default
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            return value.strip().lower() in {"1", "true", "yes", "on"}
        return bool(value)

    def _line_has_budget_amount(self, line):
        return any(
            (line.jan or Decimal("0.00")) != Decimal("0.00")
            or (line.feb or Decimal("0.00")) != Decimal("0.00")
            or (line.mar or Decimal("0.00")) != Decimal("0.00")
            or (line.apr or Decimal("0.00")) != Decimal("0.00")
            or (line.may or Decimal("0.00")) != Decimal("0.00")
            or (line.jun or Decimal("0.00")) != Decimal("0.00")
            or (line.jul or Decimal("0.00")) != Decimal("0.00")
            or (line.aug or Decimal("0.00")) != Decimal("0.00")
            or (line.sep or Decimal("0.00")) != Decimal("0.00")
            or (line.oct or Decimal("0.00")) != Decimal("0.00")
            or (line.nov or Decimal("0.00")) != Decimal("0.00")
            or (line.dec or Decimal("0.00")) != Decimal("0.00")
        )

    def perform_update(self, serializer):
        budget = self.get_object()
        if budget.status == Budget.STATUS_LOCKED:
            raise ValidationError("Cannot modify a locked budget.")
        return super().perform_update(serializer)

    def perform_destroy(self, instance):
        if instance.status == Budget.STATUS_LOCKED:
            raise ValidationError("Cannot modify a locked budget.")
        return super().perform_destroy(instance)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        budget = self.get_object()
        budget.status = Budget.STATUS_APPROVED
        budget.save(update_fields=["status"])
        return Response(self.get_serializer(budget).data)

    @action(detail=True, methods=["post"])
    def lock(self, request, pk=None):
        budget = self.get_object()
        budget.status = Budget.STATUS_LOCKED
        budget.save(update_fields=["status"])
        return Response(self.get_serializer(budget).data)

    @action(detail=True, methods=["post"])
    def clone(self, request, pk=None):
        include_zero_lines = self._coerce_bool(request.data.get("include_zero_lines"), default=True)
        budget = self.get_object()
        clone_budget = Budget.objects.create(
            organization=budget.organization,
            name=budget.name,
            fiscal_year=budget.fiscal_year + 1,
            property=budget.property,
            is_active=budget.is_active,
            status=Budget.STATUS_DRAFT,
            created_by=budget.created_by,
        )

        clone_lines = []
        for line in budget.lines.all():
            if not include_zero_lines and not self._line_has_budget_amount(line):
                continue
            clone_lines.append(
                BudgetLine(
                    budget=clone_budget,
                    account_id=line.account_id,
                    jan=line.jan,
                    feb=line.feb,
                    mar=line.mar,
                    apr=line.apr,
                    may=line.may,
                    jun=line.jun,
                    jul=line.jul,
                    aug=line.aug,
                    sep=line.sep,
                    oct=line.oct,
                    nov=line.nov,
                    dec=line.dec,
                    notes=line.notes,
                )
            )

        if clone_lines:
            BudgetLine.objects.bulk_create(clone_lines)
        return Response(self.get_serializer(clone_budget).data, status=status.HTTP_201_CREATED)


class BudgetVsActualView(APIView):
    permission_classes = [CanAccessAccounting]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        budget_id = _coerce_int(request.query_params.get("budget_id"))
        if not budget_id:
            return Response({"detail": "budget_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        budget = Budget.objects.filter(id=budget_id, organization=organization).prefetch_related(
            "lines",
            "lines__account",
        ).first()
        if not budget:
            return Response({"detail": "Budget not found."}, status=status.HTTP_404_NOT_FOUND)

        property_id = _coerce_int(request.query_params.get("property_id"))
        if budget.property_id:
            if property_id and property_id != budget.property_id:
                return Response(
                    {"detail": "Property filter does not match this budget property."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            property_id = budget.property_id

        date_from = _parse_date_value(request.query_params.get("date_from"))
        date_to = _parse_date_value(request.query_params.get("date_to"))
        if date_from and date_to and date_to < date_from:
            return Response(
                {"detail": "date_to must be greater than or equal to date_from."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        month_indices = _budget_month_indices(
            budget.fiscal_year,
            date_from=date_from,
            date_to=date_to,
        )

        report_start = date_from or date(budget.fiscal_year, 1, 1)
        report_end = date_to or date(budget.fiscal_year, 12, 31)
        report_start = max(report_start, date(budget.fiscal_year, 1, 1))
        report_end = min(report_end, date(budget.fiscal_year, 12, 31))

        rows = []
        total_budget = Decimal("0.00")
        total_actual = Decimal("0.00")
        total_variance = Decimal("0.00")

        for line in budget.lines.select_related("account").order_by("account__account_code", "account__name"):
            budget_amount = _budget_line_month_total(line, month_indices)
            line_totals = _posted_line_queryset(
                organization=organization,
                account_id=line.account_id,
                property_id=property_id,
                date_from=report_start,
                date_to=report_end,
            ).annotate(
                month=TruncMonth("journal_entry__entry_date"),
            )

            line_total = line_totals.aggregate(total_debits=Sum("debit_amount"), total_credits=Sum("credit_amount"))
            debits = line_total.get("total_debits") or Decimal("0.00")
            credits = line_total.get("total_credits") or Decimal("0.00")
            if line.account.normal_balance == AccountingCategory.NORMAL_BALANCE_CREDIT:
                actual_amount = credits - debits
            else:
                actual_amount = debits - credits

            monthly = {}
            monthly_totals = {}
            for entry in line_totals.values("month").annotate(
                total_debits=Sum("debit_amount"),
                total_credits=Sum("credit_amount"),
            ):
                entry_month = entry["month"]
                if not entry_month:
                    continue
                month_idx = entry_month.month
                entry_debits = entry["total_debits"] or Decimal("0.00")
                entry_credits = entry["total_credits"] or Decimal("0.00")
                if line.account.normal_balance == AccountingCategory.NORMAL_BALANCE_CREDIT:
                    monthly_totals[month_idx] = entry_credits - entry_debits
                else:
                    monthly_totals[month_idx] = entry_debits - entry_credits

            variance = budget_amount - actual_amount
            variance_pct = Decimal("0.00")
            if budget_amount != Decimal("0.00"):
                variance_pct = (variance / budget_amount) * Decimal("100")

            for month, field_name in _BUDGET_MONTH_FIELDS:
                budget_for_month = (
                    (getattr(line, field_name) or Decimal("0.00"))
                    if month in month_indices
                    else Decimal("0.00")
                )
                actual_for_month = monthly_totals.get(month, Decimal("0.00"))
                variance_for_month = budget_for_month - actual_for_month
                variance_pct_for_month = Decimal("0.00")
                if budget_for_month != Decimal("0.00"):
                    variance_pct_for_month = (variance_for_month / budget_for_month) * Decimal("100")
                monthly[field_name] = {
                    "budget": _to_float(budget_for_month),
                    "actual": _to_float(actual_for_month),
                    "variance": _to_float(variance_for_month),
                    "variance_pct": _to_float(variance_pct_for_month),
                }

            rows.append(
                {
                    "account_code": line.account.account_code,
                    "account_name": line.account.name,
                    "budget_amount": _to_float(budget_amount),
                    "actual_amount": _to_float(actual_amount),
                    "variance": _to_float(variance),
                    "variance_pct": _to_float(variance_pct),
                    "monthly": monthly,
                }
            )

            total_budget += budget_amount
            total_actual += actual_amount
            total_variance += variance

        return Response(
            {
                "budget_name": budget.name,
                "period": {
                    "from": str(report_start),
                    "to": str(report_end),
                },
                "rows": rows,
                "totals": {
                    "total_budget": _to_float(total_budget),
                    "total_actual": _to_float(total_actual),
                    "total_variance": _to_float(total_variance),
                },
            }
        )


class RecurringTransactionViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ModelViewSet,
):
    queryset = RecurringTransaction.objects.all()
    serializer_class = RecurringTransactionSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        if not organization:
            return RecurringTransaction.objects.none()
        return RecurringTransaction.objects.filter(organization=organization).order_by("-created_at")

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("No organization assigned.")
        serializer.save(organization=organization, created_by=self.request.user)

    def _preview_journal(self, recurring_txn):
        if recurring_txn.end_date and recurring_txn.end_date < recurring_txn.next_run_date:
            raise ValidationError("Recurring transaction schedule has ended.")
        if not recurring_txn.is_active:
            raise ValidationError("Recurring transaction is not active.")
        if not recurring_txn.next_run_date:
            raise ValidationError("Recurring transaction is missing a next run date.")
        if not recurring_txn.debit_account_id:
            raise ValidationError("Recurring transaction is missing a debit account.")
        if not recurring_txn.credit_account_id:
            raise ValidationError("Recurring transaction is missing a credit account.")

        amount = Decimal(str(recurring_txn.amount or 0))
        if amount <= 0:
            raise ValidationError("Recurring transaction amount must be greater than 0.")

        if _is_period_locked(recurring_txn.organization, recurring_txn.next_run_date):
            raise ValidationError("Cannot create recurring journal entry in a locked accounting period.")

        memo = (recurring_txn.description or recurring_txn.name).strip() or "Recurring transaction"
        payload = {
            "id": None,
            "organization": recurring_txn.organization_id,
            "property": recurring_txn.property_id,
            "property_name": recurring_txn.property.name if recurring_txn.property_id else None,
            "entry_date": recurring_txn.next_run_date,
            "memo": memo[:500],
            "status": JournalEntry.STATUS_POSTED,
            "source_type": "recurring",
            "source_id": recurring_txn.id,
            "is_adjusting": False,
            "created_by": None,
            "posted_at": timezone.now().isoformat(),
            "created_at": None,
            "updated_at": None,
            "lines": [
                {
                    "id": None,
                    "journal_entry": None,
                    "account": recurring_txn.debit_account_id,
                    "debit_amount": amount,
                    "credit_amount": Decimal("0.00"),
                    "description": "",
                    "property": recurring_txn.property_id,
                    "property_name": recurring_txn.property.name if recurring_txn.property_id else None,
                    "unit": None,
                    "tenant": None,
                    "lease": None,
                    "vendor": "",
                    "reference": "",
                },
                {
                    "id": None,
                    "journal_entry": None,
                    "account": recurring_txn.credit_account_id,
                    "debit_amount": Decimal("0.00"),
                    "credit_amount": amount,
                    "description": "",
                    "property": recurring_txn.property_id,
                    "property_name": recurring_txn.property.name if recurring_txn.property_id else None,
                    "unit": None,
                    "tenant": None,
                    "lease": None,
                    "vendor": "",
                    "reference": "",
                },
            ],
            "total_debits": amount,
            "total_credits": amount,
            "is_balanced": True,
        }
        return payload

    @action(detail=True, methods=["post"], url_path="run")
    def run(self, request, pk=None):
        recurring = self.get_object()
        try:
            if not recurring.is_active:
                return Response(
                    {"detail": "Recurring transaction is not active."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not recurring.next_run_date:
                return Response(
                    {"detail": "Recurring transaction is missing a next run date."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            journal_entry = run_recurring_transaction(recurring)
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(JournalEntrySerializer(journal_entry).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="preview")
    def preview(self, request, pk=None):
        recurring = self.get_object()
        try:
            preview_payload = self._preview_journal(recurring)
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(preview_payload, status=status.HTTP_200_OK)

    @action(detail=False, methods=["post"], url_path="run-all")
    def run_all(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        created_count = run_all_due_recurring(organization)
        return Response({"created": created_count})

class AccountingDashboardView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        today = timezone.now().date()
        month_start = date(today.year, today.month, 1)
        ytd_start = date(today.year, 1, 1)
        property_id = _coerce_int(request.query_params.get("property_id"))
        posted_lines = _posted_line_queryset(organization, property_id=property_id)
        income_account_types = [AccountingCategory.TYPE_INCOME, AccountingCategory.ACCOUNT_TYPE_REVENUE]
        expense_account_types = [AccountingCategory.ACCOUNT_TYPE_EXPENSE]
        decimal_zero = Value(Decimal("0.00"), output_field=DecimalField(max_digits=14, decimal_places=2))
        income_amount_expr = ExpressionWrapper(
            F("credit_amount") - F("debit_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )
        expense_amount_expr = ExpressionWrapper(
            F("debit_amount") - F("credit_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )
        payable_amount_expr = ExpressionWrapper(
            F("credit_amount") - F("debit_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )

        month_lines = posted_lines.filter(journal_entry__entry_date__gte=month_start, journal_entry__entry_date__lte=today)
        ytd_lines = posted_lines.filter(journal_entry__entry_date__gte=ytd_start, journal_entry__entry_date__lte=today)

        total_income_current = (
            month_lines.filter(account__account_type__in=income_account_types).aggregate(
                total=Coalesce(Sum(income_amount_expr), decimal_zero)
            )["total"]
            or Decimal("0.00")
        )
        total_expenses_current = (
            month_lines.filter(account__account_type__in=expense_account_types).aggregate(
                total=Coalesce(Sum(expense_amount_expr), decimal_zero)
            )["total"]
            or Decimal("0.00")
        )
        total_income_ytd = (
            ytd_lines.filter(account__account_type__in=income_account_types).aggregate(
                total=Coalesce(Sum(income_amount_expr), decimal_zero)
            )["total"]
            or Decimal("0.00")
        )
        total_expenses_ytd = (
            ytd_lines.filter(account__account_type__in=expense_account_types).aggregate(
                total=Coalesce(Sum(expense_amount_expr), decimal_zero)
            )["total"]
            or Decimal("0.00")
        )
        payable_current_month = (
            month_lines.filter(account__account_code="2010").aggregate(
                total=Coalesce(Sum(payable_amount_expr), decimal_zero)
            )["total"]
            or Decimal("0.00")
        )

        paid_this_month = (
            month_lines.filter(account__account_code="4100").aggregate(
                total=Coalesce(Sum(income_amount_expr), decimal_zero)
            )["total"]
            or Decimal("0.00")
        )
        expected_monthly_rent = (
            Lease.objects.filter(organization=organization, is_active=True).aggregate(
                total=Sum("monthly_rent")
            )["total"]
            or Decimal("0.00")
        )
        rent_collection_rate = (
            (paid_this_month / expected_monthly_rent * Decimal("100"))
            if expected_monthly_rent > 0
            else Decimal("0.00")
        )

        total_units = Unit.objects.filter(organization=organization).count() or 0
        occupied_units = (
            Lease.objects.filter(organization=organization, is_active=True)
            .values("unit_id")
            .distinct()
            .count()
        )
        occupancy_rate = (
            (Decimal(occupied_units) / Decimal(total_units) * Decimal("100"))
            if total_units > 0
            else Decimal("0.00")
        )

        outstanding_balances = Decimal("0.00")
        for lease in Lease.objects.filter(organization=organization, is_active=True):
            lease_payment = (
                month_lines.filter(
                    lease_id=lease.id,
                )
                .filter(account__account_code="4100")
                .aggregate(total=Coalesce(Sum(income_amount_expr), decimal_zero))["total"]
                or Decimal("0.00")
            )
            outstanding_balances += max(Decimal("0.00"), lease.monthly_rent - lease_payment)

        trend_start = month_start
        for _ in range(5):
            trend_start = date(trend_start.year - 1, 12, 1) if trend_start.month == 1 else date(trend_start.year, trend_start.month - 1, 1)
        trend_base_lines = posted_lines.filter(journal_entry__entry_date__gte=trend_start, journal_entry__entry_date__lte=today)
        trend_income_totals = {
            row["month"].strftime("%Y-%m"): row["total"]
            for row in trend_base_lines.filter(account__account_type__in=income_account_types)
            .annotate(month=TruncMonth("journal_entry__entry_date"))
            .values("month")
            .annotate(total=Coalesce(Sum(income_amount_expr), decimal_zero))
            .order_by("month")
        }
        trend_expense_totals = {
            row["month"].strftime("%Y-%m"): row["total"]
            for row in trend_base_lines.filter(account__account_type__in=expense_account_types)
            .annotate(month=TruncMonth("journal_entry__entry_date"))
            .values("month")
            .annotate(total=Coalesce(Sum(expense_amount_expr), decimal_zero))
            .order_by("month")
        }
        trend = []
        for month_key, month_label in _month_labels(trend_start, today):
            month_income = trend_income_totals.get(month_key, Decimal("0.00"))
            month_expenses = trend_expense_totals.get(month_key, Decimal("0.00"))
            trend.append(
                {
                    "month": month_label,
                    "income": _to_float(month_income),
                    "expenses": _to_float(month_expenses),
                }
            )

        top_expense_categories = (
            month_lines.filter(account__account_type__in=expense_account_types)
            .values("account__name")
            .annotate(total=Coalesce(Sum(expense_amount_expr), decimal_zero))
            .order_by("-total")[:5]
        )

        recent_entries = (
            JournalEntry.objects.filter(organization=organization, status=JournalEntry.STATUS_POSTED)
            .order_by("-entry_date", "-id")
            .distinct()
            .annotate(
                total_debit=Coalesce(
                    Sum("lines__debit_amount"),
                    Value(Decimal("0.00"), output_field=DecimalField(max_digits=14, decimal_places=2)),
                ),
                total_credit=Coalesce(
                    Sum("lines__credit_amount"),
                    Value(Decimal("0.00"), output_field=DecimalField(max_digits=14, decimal_places=2)),
                ),
            )
        )
        if property_id:
            recent_entries = recent_entries.filter(Q(property_id=property_id) | Q(lines__property_id=property_id))
        recent_entries = recent_entries.order_by("-entry_date", "-id").distinct()[:10]

        running_balance_expr = Case(
            When(
                account__normal_balance=AccountingCategory.NORMAL_BALANCE_CREDIT,
                then=F("credit_amount") - F("debit_amount"),
            ),
            default=F("debit_amount") - F("credit_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )
        account_balance_rows = (
            posted_lines.values(
                "account_id",
                "account__account_code",
                "account__name",
                "account__account_type",
            )
            .annotate(total=Coalesce(Sum(running_balance_expr), decimal_zero))
            .order_by("account__account_code")
        )

        return Response(
            {
                "total_income_current_month": _to_float(total_income_current),
                "total_expenses_current_month": _to_float(total_expenses_current),
                "noi_current_month": _to_float(total_income_current - total_expenses_current),
                "total_income_ytd": _to_float(total_income_ytd),
                "total_expenses_ytd": _to_float(total_expenses_ytd),
                "noi_ytd": _to_float(total_income_ytd - total_expenses_ytd),
                "payable_current_month": _to_float(payable_current_month),
                "monthly_trend": trend,
                "top_expense_categories": [
                    {"category": row["account__name"] or "Uncategorized", "total": _to_float(row["total"])}
                    for row in top_expense_categories
                ],
                "occupancy_rate": float(occupancy_rate),
                "rent_collection_rate": float(rent_collection_rate),
                "outstanding_balances": _to_float(outstanding_balances),
                "recent_transactions": [
                    {
                        "id": entry.id,
                        "date": str(entry.entry_date),
                        "memo": entry.memo,
                        "amount": _to_float(entry.total_debit if entry.total_debit >= entry.total_credit else entry.total_credit),
                        "status": entry.status,
                    }
                    for entry in recent_entries
                ],
                "account_balances": [
                    {
                        "account_id": row["account_id"],
                        "account_code": row["account__account_code"],
                        "account_name": row["account__name"],
                        "account_type": row["account__account_type"],
                        "balance": _to_float(row["total"]),
                    }
                    for row in account_balance_rows
                ],
            }
        )


class AccountingPnLView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        property_id = _coerce_int(request.query_params.get("property_id"))
        date_from = _parse_date_value(request.query_params.get("date_from")) or date(
            timezone.now().year,
            1,
            1,
        )
        date_to = _parse_date_value(request.query_params.get("date_to")) or timezone.now().date()
        payload = _build_pnl_report_data(
            organization=organization,
            date_from=date_from,
            date_to=date_to,
            property_id=property_id,
        )
        return Response(payload)


class PnLComparativeView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        property_id = _coerce_int(request.query_params.get("property_id"))
        current_period = _build_pnl_report_data(
            organization=organization,
            date_from=_parse_date_value(request.query_params.get("date_from")),
            date_to=_parse_date_value(request.query_params.get("date_to")),
            property_id=property_id,
        )
        compare_period = _build_pnl_report_data(
            organization=organization,
            date_from=_parse_date_value(request.query_params.get("compare_date_from")),
            date_to=_parse_date_value(request.query_params.get("compare_date_to")),
            property_id=property_id,
        )

        current_net = _to_decimal(current_period.get("net_income"))
        compare_net = _to_decimal(compare_period.get("net_income"))
        variance = {
            "income": _build_comparative_category_variance(
                current_period["income"], compare_period["income"]
            ),
            "expenses": _build_comparative_category_variance(
                current_period["expenses"], compare_period["expenses"]
            ),
            "net_income_change": _to_float(current_net - compare_net),
            "net_income_change_pct": _to_float(_to_decimal_change_pct(current_net, compare_net)),
        }

        return Response(
            {
                "current_period": current_period,
                "compare_period": compare_period,
                "variance": variance,
            }
        )

class AccountingCashflowView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        today = timezone.now().date()
        date_from = _parse_date_value(request.query_params.get("date_from"))
        date_to = _parse_date_value(request.query_params.get("date_to"))
        start = date_from or date(today.year - 1, today.month, 1)
        end = date_to or today
        income_account_types = [AccountingCategory.TYPE_INCOME, AccountingCategory.ACCOUNT_TYPE_REVENUE]
        expense_account_types = [AccountingCategory.ACCOUNT_TYPE_EXPENSE]
        decimal_zero = Value(Decimal("0.00"), output_field=DecimalField(max_digits=14, decimal_places=2))
        income_amount_expr = ExpressionWrapper(
            F("credit_amount") - F("debit_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )
        expense_amount_expr = ExpressionWrapper(
            F("debit_amount") - F("credit_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )

        property_id = _coerce_int(request.query_params.get("property_id"))
        queryset = _posted_line_queryset(organization, property_id=property_id, date_from=start, date_to=end)
        if property_id:
            queryset = queryset.filter(property_id=property_id)

        cashflow = []
        for month_key, month_label in _month_labels(start, end):
            year_value, month_value = month_key.split("-", 1)
            bucket_start = date(int(year_value), int(month_value), 1)
            bucket_end = _month_end(bucket_start)
            bucket = queryset.filter(journal_entry__entry_date__gte=bucket_start, journal_entry__entry_date__lte=bucket_end)
            income = (
                bucket.filter(account__account_type__in=income_account_types).aggregate(
                    total=Coalesce(Sum(income_amount_expr), decimal_zero)
                )["total"]
                or Decimal("0.00")
            )
            expense = (
                bucket.filter(account__account_type__in=expense_account_types).aggregate(
                    total=Coalesce(Sum(expense_amount_expr), decimal_zero)
                )["total"]
                or Decimal("0.00")
            )
            cashflow.append(
                {
                    "month": month_label,
                    "income": _to_float(income),
                    "expense": _to_float(expense),
                    "net": _to_float(income - expense),
                }
            )

        return Response({"cashflow": cashflow})


class AccountingRentRollView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        month_param = request.query_params.get("month")
        month_start = None
        if month_param:
            try:
                parsed = datetime.strptime(str(month_param), "%Y-%m")
                month_start = date(parsed.year, parsed.month, 1)
            except (TypeError, ValueError):
                month_start = None
        payload = _build_rent_roll_report_data(
            organization=organization,
            property_id=request.query_params.get("property_id"),
            month_start=month_start,
        )
        return Response(payload)


class AccountingARAgingView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        as_of = _parse_date_value(request.query_params.get("as_of")) or timezone.localdate()
        property_id = _coerce_int(request.query_params.get("property_id"))
        include_charges = request.query_params.get("include_charges", "").lower() in (
            "true",
            "1",
            "yes",
        )
        payload = _build_ar_aging_report_data(
            organization=organization,
            as_of=as_of,
            property_id=property_id,
            include_charges=include_charges,
        )
        return Response(payload)


class AccountingTaxReportView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        property_id = _coerce_int(request.query_params.get("property_id"))
        try:
            year = int(request.query_params.get("year") or timezone.now().year)
        except ValueError:
            year = timezone.now().year

        payload = _build_tax_report_data(
            organization=organization,
            year=year,
            property_id=property_id,
        )
        return Response(payload)


class Vendor1099SummaryView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]
    pagination_class = None

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            tax_year = int(request.query_params.get("tax_year") or timezone.now().year)
        except (TypeError, ValueError):
            tax_year = timezone.now().year

        threshold = Decimal("600.00")
        start_date = date(tax_year, 1, 1)
        end_date = date(tax_year, 12, 31)

        decimal_zero = Value(Decimal("0.00"), output_field=DecimalField(max_digits=14, decimal_places=2))
        paid_amount_expr = ExpressionWrapper(
            F("debit_amount") + F("credit_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )

        def _normalize_vendor_name(value):
            return " ".join(str(value or "").strip().lower().split())

        eligible_vendors = {}
        for vendor in Vendor.objects.filter(
            organization=organization,
            is_1099_eligible=True,
        ):
            normalized_vendor_name = _normalize_vendor_name(vendor.name)
            if not normalized_vendor_name:
                continue
            eligible_vendors.setdefault(normalized_vendor_name, vendor)

        vendor_totals = defaultdict(
            lambda: {
                "total_paid": Decimal("0.00"),
                "payment_count": 0,
                "vendor_record": None,
            }
        )
        base_lines = JournalEntryLine.objects.filter(
            journal_entry__organization=organization,
            journal_entry__status=JournalEntry.STATUS_POSTED,
            journal_entry__source_type="bill_payment",
            journal_entry__entry_date__gte=start_date,
            journal_entry__entry_date__lte=end_date,
        ).exclude(vendor="").exclude(vendor__isnull=True)

        for row in base_lines.values("vendor").annotate(
            total_paid=Coalesce(Sum(paid_amount_expr), decimal_zero),
            payment_count=Count("id"),
        ):
            raw_vendor_name = row.get("vendor")
            normalized_vendor_name = _normalize_vendor_name(raw_vendor_name)
            vendor_record = eligible_vendors.get(normalized_vendor_name)
            if not vendor_record:
                continue

            bucket = vendor_totals[vendor_record.id]
            bucket["vendor_record"] = vendor_record
            bucket["total_paid"] += _to_decimal(row["total_paid"])
            bucket["payment_count"] += int(row["payment_count"])

        vendor_rows = []
        total_1099_vendors = 0
        total_1099_amount = Decimal("0.00")

        for _, bucket in sorted(
            vendor_totals.items(),
            key=lambda item: (item[1]["vendor_record"].name.lower() if item[1]["vendor_record"] else ""),
        ):
            vendor_record = bucket["vendor_record"]
            if not vendor_record:
                continue

            vendor_name = vendor_record.name.strip()
            total_paid = bucket["total_paid"]
            payment_count = bucket["payment_count"]
            requires_1099 = total_paid >= threshold

            if requires_1099:
                total_1099_vendors += 1
                total_1099_amount += total_paid

            vendor_rows.append(
                {
                    "vendor_id": vendor_record.id if vendor_record else None,
                    "vendor_name": vendor_name,
                    "total_paid": _to_float(total_paid),
                    "requires_1099": bool(requires_1099),
                    "payment_count": payment_count,
                    "is_1099_eligible": bool(vendor_record.is_1099_eligible),
                    "tax_id": (vendor_record.tax_id or "").strip(),
                    "vendor_address": (vendor_record.address or "").strip(),
                }
            )

        return Response(
            {
                "tax_year": tax_year,
                "year": tax_year,
                "threshold": _to_float(threshold),
                "vendors": vendor_rows,
                "total_1099_vendors": total_1099_vendors,
                "total_1099_amount": _to_float(total_1099_amount),
                "total_vendors_over_threshold": total_1099_vendors,
            }
        )


class OwnerStatementViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ReadOnlyModelViewSet,
):
    queryset = OwnerStatement.objects.select_related("property", "generated_by")
    serializer_class = OwnerStatementSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        if not organization:
            return OwnerStatement.objects.none()

        property_id = _coerce_int(self.request.query_params.get("property_id"))
        date_from = _parse_date_value(self.request.query_params.get("date_from"))
        date_to = _parse_date_value(self.request.query_params.get("date_to"))

        return _build_owner_statement_queryset(
            organization=organization,
            date_from=date_from,
            date_to=date_to,
            property_id=property_id,
        )


class OwnerDistributionViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ModelViewSet,
):
    queryset = OwnerDistribution.objects.select_related("property", "organization", "journal_entry")
    serializer_class = OwnerDistributionSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        if not organization:
            return OwnerDistribution.objects.none()

        property_id = _coerce_int(self.request.query_params.get("property_id"))
        status_filter = self.request.query_params.get("status")

        queryset = OwnerDistribution.objects.filter(organization=organization).select_related(
            "property",
            "organization",
            "journal_entry",
        )
        if property_id:
            queryset = queryset.filter(property_id=property_id)
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        return queryset.order_by("-created_at")

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["organization"] = resolve_request_organization(self.request)
        return context

    def list(self, request, *args, **kwargs):
        organization = resolve_request_organization(request)
        queryset = self.filter_queryset(self.get_queryset())
        serializer = self.get_serializer(queryset, many=True)

        ytd_total_query = OwnerDistribution.objects.filter(
            organization=organization,
            status=OwnerDistribution.STATUS_PAID,
            paid_date__isnull=False,
            paid_date__gte=date(date.today().year, 1, 1),
        )
        property_id = _coerce_int(request.query_params.get("property_id"))
        if property_id:
            ytd_total_query = ytd_total_query.filter(property_id=property_id)

        ytd_total = ytd_total_query.aggregate(total=Sum("distribution_amount")).get("total") or Decimal("0.00")

        return Response(
            {
                "distributions": serializer.data,
                "ytd_paid_total": _to_float(ytd_total),
            }
        )

    def create(self, request, *args, **kwargs):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        property_obj = serializer.validated_data.get("property")
        if not property_obj or property_obj.organization_id != organization.id:
            return Response({"property": "Property not found."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            distribution = create_distribution(
                organization=organization,
                property=property_obj,
                period_start=serializer.validated_data.get("period_start"),
                period_end=serializer.validated_data.get("period_end"),
                amount=serializer.validated_data.get("distribution_amount"),
                method=serializer.validated_data.get("method", OwnerDistribution.METHOD_CHECK),
            )
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(OwnerDistributionSerializer(distribution).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"], url_path="preview")
    def preview(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        property_id = _coerce_int(request.data.get("property_id"))
        period_start = _parse_date_value(request.data.get("period_start"))
        period_end = _parse_date_value(request.data.get("period_end"))

        if not property_id or not period_start or not period_end:
            return Response(
                {"detail": "property_id, period_start, and period_end are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if period_end < period_start:
            return Response(
                {"detail": "period_end must be on or after period_start."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            property_obj = Property.objects.get(id=property_id, organization=organization)
        except Property.DoesNotExist:
            return Response({"property": "Property not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            return Response(compute_distributable(
                organization=organization,
                property=property_obj,
                period_start=period_start,
                period_end=period_end,
            ))
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=["post"], url_path="post")
    def post_distribution(self, request, pk=None):
        distribution = self.get_object()
        posting_date = _parse_date_value(request.data.get("posting_date"))
        if request.data.get("posting_date") and not posting_date:
            return Response({"posting_date": "posting_date must be in YYYY-MM-DD format."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            distribution = post_distribution(distribution=distribution, posting_date=posting_date)
        except (ValidationError, PeriodLockedError) as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(self.get_serializer(distribution).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel_distribution(self, request, pk=None):
        distribution = self.get_object()
        try:
            distribution = cancel_distribution(distribution=distribution)
        except (ValidationError, PeriodLockedError) as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(self.get_serializer(distribution).data, status=status.HTTP_200_OK)


class GenerateOwnerStatementView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        property_id = request.data.get("property_id")
        period_start = self._parse_date(request.data.get("period_start"))
        period_end = self._parse_date(request.data.get("period_end"))
        if not property_id or not period_start or not period_end:
            return Response(
                {"detail": "property_id, period_start, and period_end are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if period_end < period_start:
            return Response(
                {"detail": "period_end must be on or after period_start."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            property_obj = Property.objects.get(id=property_id, organization=organization)
        except Property.DoesNotExist:
            return Response({"property_id": "Property not found."}, status=status.HTTP_404_NOT_FOUND)

        lines = _posted_line_queryset(
            organization=organization,
            property_id=property_obj.id,
            date_from=period_start,
            date_to=period_end,
        )
        income_account_types = [AccountingCategory.TYPE_INCOME, AccountingCategory.ACCOUNT_TYPE_REVENUE]
        expense_account_types = [AccountingCategory.ACCOUNT_TYPE_EXPENSE]
        decimal_zero = Value(Decimal("0.00"), output_field=DecimalField(max_digits=14, decimal_places=2))
        income_amount_expr = ExpressionWrapper(
            F("credit_amount") - F("debit_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )
        expense_amount_expr = ExpressionWrapper(
            F("debit_amount") - F("credit_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )

        income_by_category = (
            lines.filter(account__account_type__in=income_account_types)
            .values("account__name")
            .annotate(total=Coalesce(Sum(income_amount_expr), decimal_zero))
            .order_by("account__name")
        )
        expense_by_category = (
            lines.filter(account__account_type__in=expense_account_types)
            .values("account__name")
            .annotate(total=Coalesce(Sum(expense_amount_expr), decimal_zero))
            .order_by("account__name")
        )

        total_income = (
            lines.filter(account__account_type__in=income_account_types).aggregate(
                total=Coalesce(Sum(income_amount_expr), decimal_zero)
            )["total"]
            or Decimal("0.00")
        )
        total_expenses = (
            lines.filter(account__account_type__in=expense_account_types).aggregate(
                total=Coalesce(Sum(expense_amount_expr), decimal_zero)
            )["total"]
            or Decimal("0.00")
        )
        management_fee_total = (
            lines.filter(
                account__account_type__in=expense_account_types,
                journal_entry__source_type="management_fee",
            ).aggregate(total=Coalesce(Sum(expense_amount_expr), decimal_zero))["total"]
            or Decimal("0.00")
        )
        expense_rows = [
            {"category": row["account__name"], "total": _to_float(row["total"])} for row in expense_by_category
        ]
        if (
            management_fee_total > Decimal("0.00")
            and not any(str(row.get("category")).strip().lower() == "management fees" for row in expense_rows)
        ):
            expense_rows.append({"category": "Management Fees", "total": _to_float(management_fee_total)})
        expense_rows = sorted(expense_rows, key=lambda row: str(row.get("category") or ""))

        statement = OwnerStatement.objects.create(
            organization=organization,
            property=property_obj,
            period_start=period_start,
            period_end=period_end,
            total_income=total_income,
            total_expenses=total_expenses,
            net_income=total_income - total_expenses,
            generated_by=request.user,
            data={
                "income_by_category": [
                    {"category": row["account__name"], "total": _to_float(row["total"])}
                    for row in income_by_category
                ],
                "expenses_by_category": expense_rows,
            },
        )
        return Response(OwnerStatementSerializer(statement).data, status=status.HTTP_201_CREATED)

    def _parse_date(self, value):
        if not value:
            return None
        try:
            return date.fromisoformat(value)
        except ValueError:
            return None

class ExpenseViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Expense.objects.select_related("property", "unit", "receipt", "created_by")
    serializer_class = ExpenseSerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        queryset = super().get_queryset()
        params = self.request.query_params
        property_id = params.get("property_id")
        category = params.get("category")
        date_from = params.get("date_from")
        date_to = params.get("date_to")
        if property_id:
            queryset = queryset.filter(property_id=property_id)
        if category:
            queryset = queryset.filter(category=category)
        if date_from:
            queryset = queryset.filter(date__gte=date_from)
        if date_to:
            queryset = queryset.filter(date__lte=date_to)
        return queryset

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            if self.request.user.is_authenticated:
                logger.warning(
                    "Creating expense without organization context. user=%s",
                    self.request.user.id,
                )
                serializer.save(created_by=self.request.user)
                return
            raise PermissionDenied("You must belong to an organization to create records.")
        serializer.save(created_by=self.request.user, organization=organization)


class RentLedgerEntryViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ReadOnlyModelViewSet,
):
    queryset = RentLedgerEntry.objects.select_related("lease", "payment")
    serializer_class = RentLedgerEntrySerializer
    permission_classes = [CanAccessAccounting]

    def get_queryset(self):
        queryset = super().get_queryset()
        profile = getattr(self.request.user, "profile", None)
        if profile and profile.role == UserProfile.ROLE_TENANT:
            if profile.tenant_id:
                queryset = queryset.filter(lease__tenant_id=profile.tenant_id)
            else:
                queryset = queryset.none()
        lease_id = self.request.query_params.get("lease_id")
        if lease_id:
            try:
                queryset = queryset.filter(lease_id=int(lease_id))
            except (TypeError, ValueError):
                return queryset.none()
        date_from_raw = self.request.query_params.get("date_from")
        if date_from_raw:
            date_from = _parse_date_value(date_from_raw)
            if date_from is None:
                return queryset.none()
            queryset = queryset.filter(date__gte=date_from)
        date_to_raw = self.request.query_params.get("date_to")
        if date_to_raw:
            date_to = _parse_date_value(date_to_raw)
            if date_to is None:
                return queryset.none()
            queryset = queryset.filter(date__lte=date_to)
        return queryset.order_by("date", "id")

    @staticmethod
    def _build_lease_ledger_summary(queryset):
        summary = {
            "total_charges": Decimal("0.00"),
            "total_payments": Decimal("0.00"),
            "total_late_fees": Decimal("0.00"),
            "total_credits": Decimal("0.00"),
            "total_adjustments": Decimal("0.00"),
            "current_balance": Decimal("0.00"),
            "deposit_held": Decimal("0.00"),
        }

        for row in queryset.values("entry_type", "amount"):
            amount = _to_decimal(row.get("amount"))
            entry_type = row.get("entry_type")
            if entry_type == RentLedgerEntry.TYPE_CHARGE:
                summary["total_charges"] += abs(amount)
            elif entry_type == RentLedgerEntry.TYPE_PAYMENT:
                summary["total_payments"] += abs(amount)
            elif entry_type == RentLedgerEntry.TYPE_LATE_FEE:
                summary["total_late_fees"] += abs(amount)
            elif entry_type == RentLedgerEntry.TYPE_CREDIT:
                summary["total_credits"] += abs(amount)
            elif entry_type == RentLedgerEntry.TYPE_ADJUSTMENT:
                summary["total_adjustments"] += abs(amount)

        latest_entry = queryset.order_by("date", "id").last()
        if latest_entry:
            summary["current_balance"] = _to_decimal(latest_entry.balance)
        return summary

    def _build_deposit_payload(self, lease_id, date_from=None, date_to=None):
        payload = {
            "entries": [],
            "balance": Decimal("0.00"),
        }

        if not lease_id:
            return payload

        organization = resolve_request_organization(self.request)
        if not organization:
            return payload

        queryset = SecurityDepositLedger.objects.filter(
            organization=organization,
            lease_id=lease_id,
        ).order_by("date", "created_at", "id")
        if date_from:
            queryset = queryset.filter(date__gte=date_from)
        if date_to:
            queryset = queryset.filter(date__lte=date_to)

        entries = list(queryset)
        if not entries:
            return payload

        payload["entries"] = [
            {
                "id": entry.id,
                "date": entry.date,
                "entry_type": entry.entry_type,
                "description": entry.description,
                "amount": entry.amount,
                "balance": entry.balance,
            }
            for entry in entries
        ]
        payload["balance"] = _to_decimal(entries[-1].balance)
        return payload

    def list(self, request, *args, **kwargs):
        include_summary = _coerce_bool(request.query_params.get("include_summary"))
        include_deposit = _coerce_bool(request.query_params.get("include_deposit"))

        if not include_summary and not include_deposit:
            return super().list(request, *args, **kwargs)

        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            response = self.get_paginated_response(serializer.data)
            payload = dict(response.data)
        else:
            serializer = self.get_serializer(queryset, many=True)
            payload = {"results": serializer.data}

        date_from_raw = request.query_params.get("date_from")
        date_to_raw = request.query_params.get("date_to")
        date_from = _parse_date_value(date_from_raw)
        date_to = _parse_date_value(date_to_raw)
        is_invalid_date_filter = (bool(date_from_raw) and date_from is None) or (bool(date_to_raw) and date_to is None)
        lease_id = request.query_params.get("lease_id")
        if lease_id:
            try:
                lease_id = int(lease_id)
            except (TypeError, ValueError):
                lease_id = None

        if include_summary:
            summary = self._build_lease_ledger_summary(queryset)
            if is_invalid_date_filter:
                summary["deposit_held"] = Decimal("0.00")
            else:
                deposit_payload = self._build_deposit_payload(lease_id, date_from, date_to)
                summary["deposit_held"] = deposit_payload["balance"]
            payload["summary"] = summary

        if include_deposit:
            if is_invalid_date_filter:
                payload["deposit_entries"] = []
            else:
                payload["deposit_entries"] = self._build_deposit_payload(
                    lease_id,
                    date_from,
                    date_to,
                )["entries"]

        return Response(payload)


class LateFeeRuleViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ModelViewSet,
):
    queryset = LateFeeRule.objects.all()
    serializer_class = LateFeeRuleSerializer
    permission_classes = [CanAccessAccounting]


MANAGEMENT_FEE_EXPENSE_ACCOUNT_CANDIDATES = (
    ("5500", "Management Fees"),
)
MANAGEMENT_FEE_INCOME_ACCOUNT_CANDIDATES = (
    ("4210", "Management Fee Income"),
    ("4200", "Late Fee Income"),
)


def _parse_management_fee_month(month_value):
    if not month_value:
        raise ValidationError("month is required in YYYY-MM format.")
    try:
        parsed = datetime.strptime(str(month_value), "%Y-%m")
    except (TypeError, ValueError):
        raise ValidationError("month must be in YYYY-MM format.")
    return date(parsed.year, parsed.month, 1)


def _resolve_management_fee_account(organization, candidates):
    for account_code, account_name in candidates:
        account = _resolve_chart_account(
            organization,
            account_code=account_code,
            account_name=account_name,
        )
        if account:
            return account
    return None


def _decimal_map_rows(rows, key_field):
    result = {}
    for row in rows:
        result[row[key_field]] = _to_decimal(row.get("total"))
    return result


def _calculate_management_fee_amount(rule, base_amount):
    base_amount = _to_decimal(base_amount)
    if base_amount <= 0:
        return Decimal("0.00")

    rate = _to_decimal(rule.rate)
    if rule.fee_type == ManagementFeeRule.TYPE_FLAT:
        fee_amount = rate
    elif rule.fee_type in {ManagementFeeRule.TYPE_PERCENT_COLLECTED, ManagementFeeRule.TYPE_PERCENT_GROSS}:
        fee_amount = (base_amount * rate) / Decimal("100")
    else:
        raise ValidationError(f"Unsupported management fee type: {rule.fee_type}")

    minimum_fee = _to_decimal(rule.minimum_fee)
    if minimum_fee > Decimal("0.00") and fee_amount < minimum_fee:
        fee_amount = minimum_fee

    return fee_amount.quantize(Decimal("0.01"))


def calculate_management_fees(
    organization,
    month=None,
    dry_run=False,
    property_id=None,
    user=None,
):
    month_start = _parse_management_fee_month(month)
    month_end = _month_end(month_start)
    property_id = _coerce_int(property_id)

    ensure_period_open(organization, month_start)

    _ensure_chart_of_accounts(organization)
    expense_account = _resolve_management_fee_account(
        organization,
        MANAGEMENT_FEE_EXPENSE_ACCOUNT_CANDIDATES,
    )
    income_account = _resolve_management_fee_account(
        organization,
        MANAGEMENT_FEE_INCOME_ACCOUNT_CANDIDATES,
    )
    if not expense_account or not income_account:
        raise ValidationError(
            "Required accounts not found. Ensure Management Fees (5500) and "
            "Management Fee Income (4210 or 4200) accounts exist."
        )

    rules_query = ManagementFeeRule.objects.filter(
        organization=organization, is_active=True
    )
    if property_id:
        rules_query = rules_query.filter(property_id=property_id)
    rules_query = rules_query.filter(
        Q(effective_start_date__isnull=True) | Q(effective_start_date__lte=month_start),
        Q(effective_end_date__isnull=True) | Q(effective_end_date__gte=month_start),
    ).select_related("property")
    rules = list(rules_query)

    if not rules:
        return {
            "month": month_start.strftime("%Y-%m"),
            "dry_run": bool(dry_run),
            "applied": 0,
            "skipped": 0,
            "total_fees": "0.00",
            "details": [],
        }

    property_ids = [rule.property_id for rule in rules]
    collected_by_property = _decimal_map_rows(
        Payment.objects.filter(
            organization=organization,
            status=Payment.STATUS_COMPLETED,
            payment_date__gte=month_start,
            payment_date__lte=month_end,
            lease__unit__property_id__in=property_ids,
        )
        .values("lease__unit__property_id")
        .annotate(total=Sum("amount"))
        .values("lease__unit__property_id", "total"),
        "lease__unit__property_id",
    )
    gross_by_property = {}
    rent_charge_lines = JournalEntryLine.objects.filter(
        journal_entry__organization=organization,
        journal_entry__source_type="rent_charge",
        journal_entry__entry_date__gte=month_start,
        journal_entry__entry_date__lte=month_end,
        property_id__in=property_ids,
    ).filter(Q(account__account_code="4100") | Q(account__name="Rental Income"))
    rent_charge_totals = rent_charge_lines.values("property_id").annotate(
        credit_total=Coalesce(Sum("credit_amount"), Value(Decimal("0.00"))),
        debit_total=Coalesce(Sum("debit_amount"), Value(Decimal("0.00"))),
    )
    for row in rent_charge_totals:
        gross_by_property[row["property_id"]] = (
            _to_decimal(row["credit_total"]) - _to_decimal(row["debit_total"])
        )

    existing_entry_rule_ids = set(
        JournalEntry.objects.filter(
            organization=organization,
            source_type="management_fee",
            status=JournalEntry.STATUS_POSTED,
            entry_date__year=month_start.year,
            entry_date__month=month_start.month,
            source_id__isnull=False,
        ).values_list("source_id", flat=True)
    )

    month_label = month_start.strftime("%Y-%m")
    applied = 0
    skipped = 0
    total_fees = Decimal("0.00")
    details = []

    for rule in rules:
        property_name = rule.property.name if rule.property else "Unknown Property"
        fee_detail = {
            "rule_id": rule.id,
            "property_id": rule.property_id,
            "property": property_name,
            "month": month_label,
            "fee_type": rule.fee_type,
            "rate": f"{_to_decimal(rule.rate):.2f}",
            "minimum_fee": f"{(_to_decimal(rule.minimum_fee) if rule.minimum_fee is not None else Decimal('0.00')).quantize(Decimal('0.01')):.2f}",
        }

        if (
            rule.effective_start_date
            and month_start < rule.effective_start_date
        ):
            skipped += 1
            fee_detail["status"] = "skipped_not_active"
            details.append(fee_detail)
            continue
        if rule.effective_end_date and month_start > rule.effective_end_date:
            skipped += 1
            fee_detail["status"] = "skipped_expired"
            details.append(fee_detail)
            continue

        if rule.fee_type == ManagementFeeRule.TYPE_PERCENT_COLLECTED:
            base_amount = collected_by_property.get(rule.property_id, Decimal("0.00"))
        elif rule.fee_type == ManagementFeeRule.TYPE_PERCENT_GROSS:
            base_amount = gross_by_property.get(rule.property_id, Decimal("0.00"))
        elif rule.fee_type == ManagementFeeRule.TYPE_FLAT:
            base_amount = rule.rate
        else:
            skipped += 1
            fee_detail["status"] = "skipped_invalid_type"
            details.append(fee_detail)
            continue

        fee_detail["base_amount"] = f"{_to_decimal(base_amount):.2f}"
        if rule.id in existing_entry_rule_ids:
            skipped += 1
            fee_detail["status"] = "skipped_already_generated"
            fee_detail["fee_amount"] = "0.00"
            details.append(fee_detail)
            continue

        fee_amount = _calculate_management_fee_amount(rule, base_amount)
        fee_detail["fee_amount"] = f"{fee_amount:.2f}"
        if fee_amount <= Decimal("0.00"):
            skipped += 1
            fee_detail["status"] = "skipped_zero_fee"
            details.append(fee_detail)
            continue

        fee_detail["status"] = "would_apply" if dry_run else "applied"
        if not dry_run:
            memo = (
                f"Management fee - {property_name} - {month_label} "
                f"(rule {rule.id}, type {rule.fee_type})"
            )
            entry = _create_posted_journal_entry(
                organization=organization,
                entry_date=month_start,
                memo=memo[:500],
                lines=[
                    {
                        "account_id": expense_account.id,
                        "debit_amount": fee_amount,
                        "credit_amount": Decimal("0.00"),
                        "description": memo[:300],
                        "property_id": rule.property_id,
                    },
                    {
                        "account_id": income_account.id,
                        "debit_amount": Decimal("0.00"),
                        "credit_amount": fee_amount,
                        "description": memo[:300],
                        "property_id": rule.property_id,
                    },
                ],
                user=user,
                source_type="management_fee",
                source_id=rule.id,
                status=JournalEntry.STATUS_POSTED,
            )
            fee_detail["journal_entry_id"] = entry.id

        applied += 1
        total_fees += fee_amount
        details.append(fee_detail)

    return {
        "month": month_label,
        "dry_run": bool(dry_run),
        "applied": applied,
        "skipped": skipped,
        "total_fees": f"{total_fees:.2f}",
        "details": details,
    }


class ManagementFeeRuleViewSet(
    EnterpriseAccountingRequiredMixin,
    OrganizationQuerySetMixin,
    viewsets.ModelViewSet,
):
    queryset = ManagementFeeRule.objects.all()
    serializer_class = ManagementFeeRuleSerializer
    permission_classes = [CanAccessAccounting]


class ManagementFeeGenerateView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        payload = request.data or {}
        month = payload.get("month")
        property_id = payload.get("property_id")
        dry_run = _coerce_bool(payload.get("dry_run", False))
        try:
            result = calculate_management_fees(
                organization=organization,
                month=month,
                dry_run=dry_run,
                property_id=property_id,
                user=request.user,
            )
        except (DjangoValidationError, ValidationError) as exc:
            detail = getattr(exc, "detail", None) or getattr(exc, "message", None) or str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)
        return Response(result, status=status.HTTP_200_OK)


class ManagementFeeHistoryView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    @staticmethod
    def _parse_optional_date(value, field_name):
        if value is None or str(value).strip() == "":
            return None
        parsed = _parse_date_value(value)
        if not parsed:
            raise ValidationError({field_name: f"{field_name} must be in YYYY-MM-DD format."})
        return parsed

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        params = request.query_params
        month = params.get("month")
        property_id = _coerce_int(params.get("property_id"))
        rule_id = _coerce_int(params.get("rule_id"))
        status_filter = (params.get("status") or "").strip().lower()
        date_from = self._parse_optional_date(params.get("date_from"), "date_from")
        date_to = self._parse_optional_date(params.get("date_to"), "date_to")
        if date_from and date_to and date_from > date_to:
            return Response({"detail": "date_from must be before or equal to date_to."}, status=status.HTTP_400_BAD_REQUEST)
        if status_filter and status_filter not in {
            JournalEntry.STATUS_DRAFT,
            JournalEntry.STATUS_POSTED,
            JournalEntry.STATUS_REVERSED,
            JournalEntry.STATUS_VOIDED,
        }:
            return Response({"detail": "status must be one of: draft, posted, reversed, voided."}, status=status.HTTP_400_BAD_REQUEST)

        queryset = JournalEntry.objects.filter(
            organization=organization,
            source_type="management_fee",
        ).select_related("property")

        if property_id:
            queryset = queryset.filter(property_id=property_id)
        if rule_id:
            queryset = queryset.filter(source_id=rule_id)
        if status_filter:
            queryset = queryset.filter(status=status_filter)

        month_label = None
        if month:
            try:
                month_start = _parse_management_fee_month(month)
            except ValidationError as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
            month_end = _month_end(month_start)
            queryset = queryset.filter(entry_date__gte=month_start, entry_date__lte=month_end)
            month_label = month_start.strftime("%Y-%m")
        else:
            if date_from:
                queryset = queryset.filter(entry_date__gte=date_from)
            if date_to:
                queryset = queryset.filter(entry_date__lte=date_to)

        queryset = queryset.prefetch_related("lines").order_by("-entry_date", "-id")

        details = []
        total_fees = Decimal("0.00")
        for entry in queryset:
            lines = list(entry.lines.all())
            fee_amount = sum(_to_decimal(line.debit_amount) for line in lines)
            if fee_amount <= Decimal("0.00"):
                fee_amount = sum(_to_decimal(line.credit_amount) for line in lines)

            fee_amount = fee_amount.quantize(Decimal("0.01"))
            total_fees += fee_amount
            details.append(
                {
                    "journal_entry_id": entry.id,
                    "rule_id": entry.source_id,
                    "property_id": entry.property_id,
                    "property": entry.property.name if entry.property else None,
                    "entry_date": entry.entry_date.isoformat(),
                    "month": entry.entry_date.strftime("%Y-%m"),
                    "status": entry.status,
                    "fee_amount": f"{fee_amount:.2f}",
                    "memo": entry.memo,
                }
            )

        return Response(
            {
                "month": month_label,
                "property_id": property_id,
                "rule_id": rule_id,
                "status": status_filter,
                "date_from": date_from.isoformat() if date_from else None,
                "date_to": date_to.isoformat() if date_to else None,
                "total_entries": len(details),
                "total_fees": f"{total_fees:.2f}",
                "entries": details,
            },
            status=status.HTTP_200_OK,
        )


class GenerateChargesView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        month = payload.get("month")
        dry_run = _coerce_bool(payload.get("dry_run", False))
        try:
            result = generate_rent_charges_for_organization(
                organization=organization,
                month=month,
                dry_run=dry_run,
                user=request.user,
            )
        except (DjangoValidationError, ValidationError) as exc:
            detail = getattr(exc, "detail", None) or getattr(exc, "message", None) or str(exc)
            return Response({"detail": detail}, status=status.HTTP_400_BAD_REQUEST)
        return Response(result, status=status.HTTP_200_OK)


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
                if send_bulk_tenant_message(tenant=tenant, subject=subject, message=message):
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


class BulkLateFeeView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    @staticmethod
    def _parse_month(month_value):
        if not month_value:
            raise ValidationError({"month": "month is required in YYYY-MM format."})
        try:
            parsed = datetime.strptime(str(month_value), "%Y-%m")
        except (TypeError, ValueError):
            raise ValidationError({"month": "month must be in YYYY-MM format."})
        return date(parsed.year, parsed.month, 1)

    @staticmethod
    def _coerce_bool(value):
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            return value.strip().lower() in {"1", "true", "yes", "y"}
        return bool(value)

    @staticmethod
    def _calculate_late_fee_amount(rule, lease):
        if rule.fee_type == LateFeeRule.TYPE_FLAT:
            amount = _to_decimal(rule.amount)
        else:
            amount = (_to_decimal(lease.monthly_rent) * _to_decimal(rule.amount)) / Decimal("100")
            if rule.max_fee is not None:
                amount = min(amount, _to_decimal(rule.max_fee))
        return amount.quantize(Decimal("0.01"))

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        month_start = self._parse_month(payload.get("month"))
        month_label = month_start.strftime("%Y-%m")
        month_end = _month_end(month_start)
        dry_run = self._coerce_bool(payload.get("dry_run", False))

        rule = (
            LateFeeRule.objects.filter(organization=organization, is_active=True)
            .order_by("-created_at")
            .first()
        )
        if not rule:
            return Response(
                {"detail": "No active late fee rule found."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        _ensure_chart_of_accounts(organization)
        ar_account = _resolve_chart_account(
            organization,
            account_code="1100",
            account_name="Accounts Receivable",
        )
        late_fee_income_account = _resolve_chart_account(
            organization,
            account_code="4200",
            account_name="Late Fee Income",
        )
        if not ar_account or not late_fee_income_account:
            return Response(
                {
                    "detail": "Required accounts not found. Ensure Accounts Receivable (1100) and Late Fee Income (4200) exist."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        leases = list(
            Lease.objects.filter(
                organization=organization,
                is_active=True,
            ).select_related("tenant", "unit", "unit__property")
        )
        if not leases:
            return Response(
                {
                    "applied": 0,
                    "skipped_paid": 0,
                    "total_fees": "0.00",
                    "details": [],
                    "dry_run": dry_run,
                },
                status=status.HTTP_200_OK,
            )

        lease_ids = [lease.id for lease in leases]
        paid_by_lease = dict(
            Payment.objects.filter(
                organization=organization,
                status=Payment.STATUS_COMPLETED,
                lease_id__in=lease_ids,
                payment_date__gte=month_start,
                payment_date__lte=month_end,
            )
            .values("lease_id")
            .annotate(total=Sum("amount"))
            .values_list("lease_id", "total")
        )
        existing_entries_by_lease = set(
            JournalEntry.objects.filter(
                organization=organization,
                source_type="late_fee",
                entry_date__year=month_start.year,
                entry_date__month=month_start.month,
                source_id__isnull=False,
            ).values_list("source_id", flat=True)
        )

        today = timezone.localdate()
        applied = 0
        skipped_paid = 0
        total_fees = Decimal("0.00")
        details = []

        for lease in leases:
            property_name = (
                lease.unit.property.name
                if lease.unit and lease.unit.property
                else "Unknown Property"
            )
            unit_number = lease.unit.unit_number if lease.unit else ""
            tenant_name = (
                f"{lease.tenant.first_name} {lease.tenant.last_name}".strip()
                if lease.tenant
                else ""
            )
            paid_amount = _to_decimal(paid_by_lease.get(lease.id))

            detail = {
                "lease_id": lease.id,
                "tenant_id": lease.tenant_id,
                "tenant_name": tenant_name,
                "property": property_name,
                "unit": unit_number,
                "month": month_label,
                "paid": f"{paid_amount:.2f}",
                "rent": f"{_to_decimal(lease.monthly_rent):.2f}",
            }

            if paid_amount >= _to_decimal(lease.monthly_rent):
                skipped_paid += 1
                detail["status"] = "skipped_paid"
                details.append(detail)
                continue

            due_day = min(lease.start_date.day, 28)
            due_date = date(month_start.year, month_start.month, due_day)
            overdue_date = due_date + timedelta(days=rule.grace_period_days)
            if today <= overdue_date:
                detail["status"] = "skipped_grace_period"
                detail["due_date"] = due_date.isoformat()
                detail["grace_until"] = overdue_date.isoformat()
                details.append(detail)
                continue

            if lease.id in existing_entries_by_lease:
                detail["status"] = "skipped_already_applied"
                details.append(detail)
                continue

            fee_amount = self._calculate_late_fee_amount(rule, lease)
            if fee_amount <= Decimal("0.00"):
                detail["status"] = "skipped_zero_fee"
                details.append(detail)
                continue

            memo = f"Late fee - {property_name} {unit_number} - {month_label}".strip()
            detail["fee_amount"] = f"{fee_amount:.2f}"
            detail["status"] = "would_apply" if dry_run else "applied"

            if not dry_run:
                with db_transaction.atomic():
                    entry = JournalEntry.objects.create(
                        organization=organization,
                        entry_date=today,
                        memo=memo[:500],
                        status=JournalEntry.STATUS_POSTED,
                        source_type="late_fee",
                        source_id=lease.id,
                        property=lease.unit.property if lease.unit and lease.unit.property else None,
                        created_by=request.user,
                        posted_at=timezone.now(),
                    )
                    JournalEntryLine.objects.bulk_create(
                        [
                            JournalEntryLine(
                                journal_entry=entry,
                                organization=organization,
                                account=ar_account,
                                debit_amount=fee_amount,
                                credit_amount=Decimal("0.00"),
                                description=memo[:300],
                                property=lease.unit.property if lease.unit and lease.unit.property else None,
                                unit=lease.unit if lease.unit else None,
                                tenant=lease.tenant if lease.tenant else None,
                                lease=lease,
                            ),
                            JournalEntryLine(
                                journal_entry=entry,
                                organization=organization,
                                account=late_fee_income_account,
                                debit_amount=Decimal("0.00"),
                                credit_amount=fee_amount,
                                description=memo[:300],
                                property=lease.unit.property if lease.unit and lease.unit.property else None,
                                unit=lease.unit if lease.unit else None,
                                tenant=lease.tenant if lease.tenant else None,
                                lease=lease,
                            ),
                        ]
                    )
                detail["journal_entry_id"] = entry.id

            applied += 1
            total_fees += fee_amount
            details.append(detail)

        return Response(
            {
                "applied": applied,
                "skipped_paid": skipped_paid,
                "total_fees": f"{total_fees:.2f}",
                "details": details,
                "dry_run": dry_run,
            },
            status=status.HTTP_200_OK,
        )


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
                    )
            except Exception:
                logger.exception(
                    "Failed bulk maintenance update email for request=%s",
                    maintenance_request.id,
                )

        return Response({"updated": updated}, status=status.HTTP_200_OK)


class BulkLeaseActionView(APIView):
    permission_classes = [IsLandlord]
    ACTION_SEND_RENEWAL_NOTICE = "send_renewal_notice"
    ACTION_GENERATE_DOCUMENTS = "generate_documents"
    ALLOWED_ACTIONS = {ACTION_SEND_RENEWAL_NOTICE, ACTION_GENERATE_DOCUMENTS}

    @staticmethod
    def _normalize_ids(value):
        if not isinstance(value, list) or not value:
            raise ValidationError({"lease_ids": "lease_ids must be a non-empty list."})
        normalized = []
        for item in value:
            try:
                normalized.append(int(item))
            except (TypeError, ValueError):
                raise ValidationError({"lease_ids": "lease_ids must contain valid integer IDs."})
        return normalized

    def _generate_document(self, lease, user):
        raw_content = generate_lease_document(lease)
        encoded, file_ext, file_type = LeaseViewSet._document_storage_payload(raw_content)

        if lease.lease_document_id:
            document = lease.lease_document
            document.file.save(
                f"lease_{lease.id}{file_ext}",
                ContentFile(encoded),
                save=True,
            )
            document.name = f"Lease Agreement - Lease {lease.id}"
            document.file_size = len(encoded)
            document.file_type = file_type
            document.save(update_fields=["name", "file_size", "file_type", "updated_at"])
        else:
            document = Document.objects.create(
                name=f"Lease Agreement - Lease {lease.id}",
                file=ContentFile(encoded, name=f"lease_{lease.id}{file_ext}"),
                organization=lease.organization,
                document_type=Document.TYPE_LEASE_AGREEMENT,
                uploaded_by=user,
                property=lease.unit.property if lease.unit else None,
                unit=lease.unit if lease.unit else None,
                tenant=lease.tenant if lease.tenant else None,
                lease=lease,
                description=(
                    f"Generated lease agreement for tenant {lease.tenant}"
                    if lease.tenant
                    else "Generated lease agreement"
                ),
                file_size=len(encoded),
                file_type=file_type,
            )
            lease.lease_document = document

        lease.signature_status = Lease.SIGNATURE_DRAFT
        lease.save(update_fields=["lease_document", "signature_status", "updated_at"])

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        lease_ids = self._normalize_ids(payload.get("lease_ids"))
        action_name = (payload.get("action") or "").strip()
        if action_name not in self.ALLOWED_ACTIONS:
            raise ValidationError(
                {"action": "action must be one of: send_renewal_notice, generate_documents."}
            )

        leases = Lease.objects.filter(
            organization=organization,
            id__in=lease_ids,
        ).select_related("tenant", "unit", "unit__property")

        succeeded = 0
        failed = 0
        skipped_no_email = 0
        details = []

        for lease in leases:
            try:
                if action_name == self.ACTION_SEND_RENEWAL_NOTICE:
                    if not lease.tenant or not (lease.tenant.email or "").strip():
                        skipped_no_email += 1
                        details.append({"lease_id": lease.id, "status": "skipped_no_email"})
                        continue

                    property_name = (
                        lease.unit.property.name
                        if lease.unit and lease.unit.property
                        else "your property"
                    )
                    unit_number = lease.unit.unit_number if lease.unit else ""
                    renewal_subject = f"Lease Renewal Notice - {property_name} {unit_number}".strip()
                    renewal_message = (
                        f"Hello {lease.tenant.first_name or 'Tenant'},\n\n"
                        "This is a reminder that your lease is approaching renewal.\n"
                        f"Current lease end date: {lease.end_date}\n\n"
                        "Please contact management to discuss renewal options."
                    )
                    if send_bulk_tenant_message(
                        tenant=lease.tenant,
                        subject=renewal_subject,
                        message=renewal_message,
                    ):
                        succeeded += 1
                        details.append({"lease_id": lease.id, "status": "sent"})
                    else:
                        failed += 1
                        details.append({"lease_id": lease.id, "status": "failed"})
                    continue

                self._generate_document(lease=lease, user=request.user)
                succeeded += 1
                details.append({"lease_id": lease.id, "status": "generated"})
            except Exception:
                logger.exception(
                    "Failed bulk lease action '%s' for lease=%s",
                    action_name,
                    lease.id,
                )
                failed += 1
                details.append({"lease_id": lease.id, "status": "failed"})

        return Response(
            {
                "action": action_name,
                "processed": leases.count(),
                "succeeded": succeeded,
                "failed": failed,
                "skipped_no_email": skipped_no_email,
                "details": details,
            },
            status=status.HTTP_200_OK,
        )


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


PRIMITIVE_SKILLS = [
    {
        "id": "send_message",
        "name": "Send Message",
        "description": "Send an in-app message to a tenant or team member.",
        "category": "Communication",
        "type": "primitive",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "Chat",
    },
    {
        "id": "email_send",
        "name": "Send Email",
        "description": "Send an email using a template with dynamic variables.",
        "category": "Communication",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Email",
    },
    {
        "id": "create_notification",
        "name": "Create Notification",
        "description": "Create an in-app notification for a user.",
        "category": "Communication",
        "type": "primitive",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "Notifications",
    },
    {
        "id": "send_notice",
        "name": "Send Notice",
        "description": "Generate and send notices for tenant updates and compliance events.",
        "category": "Communication",
        "type": "primitive",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "Gavel",
    },
    {
        "id": "email_tenants",
        "name": "Email Tenants",
        "description": "Send bulk email to selected tenants.",
        "category": "Communication",
        "type": "primitive",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "Email",
    },
    {
        "id": "reason",
        "name": "Reason",
        "description": "Run multi-step reasoning over provided context.",
        "category": "Reasoning",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "AutoAwesome",
    },
    {
        "id": "summarize",
        "name": "Summarize",
        "description": "Condense information into a concise summary.",
        "category": "Reasoning",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Summarize",
    },
    {
        "id": "generate_document",
        "name": "Generate Document",
        "description": "Create a document from a template with dynamic data (leases, notices, letters).",
        "category": "Document",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "NoteAdd",
    },
    {
        "id": "extract_data",
        "name": "Extract Data",
        "description": "Parse and extract data from uploaded files.",
        "category": "Data",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Description",
    },
    {
        "id": "classify",
        "name": "Classify",
        "description": "Assign a category or label to input data.",
        "category": "Reasoning",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Category",
    },
    {
        "id": "query_records",
        "name": "Query Records",
        "description": "Look up and filter records across available models.",
        "category": "Data",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Storage",
    },
    {
        "id": "calculate",
        "name": "Calculate",
        "description": "Run arithmetic and formula calculations.",
        "category": "Data",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Functions",
    },
]

ERP_SKILLS = [
    {
        "id": "record_payment",
        "name": "Record Payment",
        "description": "Record a rent payment for a tenant lease account.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Receipt",
    },
    {
        "id": "apply_late_fee",
        "name": "Apply Late Fee",
        "description": "Apply a late fee to a lease.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Warning",
    },
    {
        "id": "generate_rent_charges",
        "name": "Generate Rent Charges",
        "description": "Generate monthly rent charges for all active leases.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Receipt",
    },
    {
        "id": "get_revenue_summary",
        "name": "Get Revenue Summary",
        "description": "Get summary of current or selected-period revenue.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Analytics",
    },
    {
        "id": "expense_categorizer",
        "name": "Expense Categorizer",
        "description": "Suggest category for expense and transaction items.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": True,
        "icon": "AccountTree",
    },
    {
        "id": "reconciliation_helper",
        "name": "Reconciliation Helper",
        "description": "Assist with reconciliation of bank and ledger flows.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "RequestQuote",
    },
    {
        "id": "owner_report_narrator",
        "name": "Owner Report Narrator",
        "description": "Narrate owner reporting insights from accounting data.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "AutoStories",
    },
    {
        "id": "collection_drafter",
        "name": "Collection Drafter",
        "description": "Draft collection-focused communication drafts.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "MarkEmailRead",
    },
    {
        "id": "payment_risk_predictor",
        "name": "Payment Risk Predictor",
        "description": "Predict payment risk for delinquent tenants.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "WarningAmber",
    },
    {
        "id": "assign_vendor",
        "name": "Assign Vendor",
        "description": "Assign a vendor to a maintenance request.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "Build",
    },
    {
        "id": "create_journal_entry",
        "name": "Create Journal Entry",
        "description": "Create a balanced double-entry journal entry.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Receipt",
    },
    {
        "id": "update_maintenance_status",
        "name": "Update Maintenance Status",
        "description": "Update the status of a maintenance request.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "Build",
    },
    {
        "id": "update_maintenance_priority",
        "name": "Update Maintenance Priority",
        "description": "Update the priority of a maintenance request.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "Build",
    },
    {
        "id": "create_work_order",
        "name": "Create Work Order",
        "description": "Create a work order from a maintenance request and assign a vendor.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "Checklist",
    },
    {
        "id": "send_rent_reminder_bulk",
        "name": "Send Rent Reminders",
        "description": "Send payment reminders to all tenants with outstanding balances.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "MarkEmailRead",
    },
    {
        "id": "work_order_triage",
        "name": "Work Order Triage",
        "description": "Triages maintenance requests for priority and dispatch.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Checklist",
    },
    {
        "id": "schedule_optimizer",
        "name": "Schedule Optimizer",
        "description": "Optimize maintenance and operations schedules.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Build",
    },
    {
        "id": "document_expiry_check",
        "name": "Document Expiry Check",
        "description": "Detect when operational documents are nearing expiry.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "EventBusy",
    },
    {
        "id": "lead_scoring",
        "name": "Lead Scoring",
        "description": "Score leads by conversion likelihood.",
        "category": "Sales",
        "type": "erp",
        "channels": ["sales"],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Score",
    },
    {
        "id": "pipeline_insights",
        "name": "Pipeline Insights",
        "description": "Surface insights for the current leasing pipeline.",
        "category": "Sales",
        "type": "erp",
        "channels": ["sales"],
        "status": "active",
        "requires_ai": False,
        "icon": "Leaderboard",
    },
    {
        "id": "followup_scheduler",
        "name": "Follow-up Scheduler",
        "description": "Create follow-up tasks tied to lead lifecycle events.",
        "category": "Sales",
        "type": "erp",
        "channels": ["sales"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "CalendarMonth",
    },
    {
        "id": "campaign_analytics",
        "name": "Campaign Analytics",
        "description": "Review campaign metrics and performance signals.",
        "category": "Marketing",
        "type": "erp",
        "channels": ["marketing"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Campaign",
    },
    {
        "id": "audience_segmentation",
        "name": "Audience Segmentation",
        "description": "Segment contact audiences for messaging or campaigns.",
        "category": "Marketing",
        "type": "erp",
        "channels": ["marketing"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "CompareArrows",
    },
    {
        "id": "draft_campaign",
        "name": "Draft Campaign",
        "description": "Draft campaign copy for listings and outreach.",
        "category": "Marketing",
        "type": "erp",
        "channels": ["marketing"],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "AutoFixHigh",
    },
    {
        "id": "compliance_monitor",
        "name": "Compliance Monitor",
        "description": "Monitor ongoing compliance requirements and statuses.",
        "category": "HR",
        "type": "erp",
        "channels": ["hr"],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "HowToReg",
    },
]

INDUSTRY_SKILLS = [
    {
        "id": "approve_application",
        "name": "Approve Application",
        "description": "Review and approve rental applications with recommendation context.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": True,
        "icon": "HowToReg",
    },
    {
        "id": "send_renewal_offer",
        "name": "Send Renewal Offer",
        "description": "Generate and send renewal offer messaging to qualifying tenants.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": True,
        "icon": "EventRepeat",
    },
    {
        "id": "lease_renewal_scanner",
        "name": "Lease Renewal Scanner",
        "description": "Scan leases and renewals for upcoming expiration windows.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Description",
    },
    {
        "id": "screening_workflow",
        "name": "Screening Workflow",
        "description": "Automate tenant screening steps from application intake to approval queue.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "AutoFixHigh",
    },
    {
        "id": "vacancy_alert",
        "name": "Vacancy Alert",
        "description": "Monitor vacancy events and flag renewals, marketing and re-rental action.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Leaderboard",
    },
    {
        "id": "maintenance_prioritizer",
        "name": "Maintenance Prioritizer",
        "description": "Use AI to automatically assess and prioritize maintenance requests based on severity and impact.",
        "category": "Maintenance",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Checklist",
    },
    {
        "id": "property_inspection",
        "name": "Property Inspection",
        "description": "Create inspection summaries and action items from notes or photos.",
        "category": "Maintenance",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Checklist",
    },
    {
        "id": "get_property_summary",
        "name": "Get Property Summary",
        "description": "Summarize key metrics and status for a property portfolio.",
        "category": "Portfolio",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": True,
        "icon": "Storage",
    },
    {
        "id": "get_vacancy_rate",
        "name": "Get Vacancy Rate",
        "description": "Return occupancy and vacancy rate insights from unit status.",
        "category": "Portfolio",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "TrendingUp",
    },
    {
        "id": "get_overdue_tenants",
        "name": "Get Overdue Tenants",
        "description": "List tenants with outstanding balances and delinquency patterns.",
        "category": "Collections",
        "type": "industry",
        "channels": ["finance"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Warning",
    },
    {
        "id": "late_payment_detector",
        "name": "Late Payment Detector",
        "description": "Detect late payment behavior and identify at-risk accounts.",
        "category": "Collections",
        "type": "industry",
        "channels": ["finance"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "WarningAmber",
    },
    {
        "id": "rent_roll_reconciliation",
        "name": "Rent Roll Reconciliation",
        "description": "Review and reconcile rent roll against payment history.",
        "category": "Accounting",
        "type": "industry",
        "channels": ["finance"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "RequestQuote",
    },
    {
        "id": "listing_optimizer",
        "name": "Listing Optimizer",
        "description": "Improve listing quality and conversion signals for current inventory.",
        "category": "Listings",
        "type": "industry",
        "channels": ["marketing"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Campaign",
    },
    {
        "id": "create_listing",
        "name": "Create Listing",
        "description": "Create a public listing for a vacant unit.",
        "category": "Listings",
        "type": "industry",
        "channels": ["marketing"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Campaign",
    },
    {
        "id": "create_listings_bulk",
        "name": "Create Listings (Bulk)",
        "description": "Bulk-create listings for all vacant unlisted units.",
        "category": "Listings",
        "type": "industry",
        "channels": ["marketing"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Campaign",
    },
    {
        "id": "send_screening_consent",
        "name": "Send Screening Consent",
        "description": "Send screening consent email to a tenant for background check.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "HowToReg",
    },
    {
        "id": "send_screening_consent_bulk",
        "name": "Send Screening Consent (Bulk)",
        "description": "Send screening consent to all approved applicants who need screening.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "HowToReg",
    },
    {
        "id": "send_lease_document",
        "name": "Send Lease Document",
        "description": "Generate a lease document and send it to the tenant for signing.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Description",
    },
    {
        "id": "flag_for_review",
        "name": "Flag for Review",
        "description": "Flag an item for manual landlord review via notification.",
        "category": "Operations",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Flag",
    },
    {
        "id": "syndication_monitor",
        "name": "Syndication Monitor",
        "description": "Track syndication postings and engagement across platforms.",
        "category": "Listings",
        "type": "industry",
        "channels": ["marketing"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "CompareArrows",
    },
    {
        "id": "lease_compliance_audit",
        "name": "Lease Compliance Audit",
        "description": "Run lease compliance checks and audits on active lease obligations.",
        "category": "Compliance",
        "type": "industry",
        "channels": ["hr"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "HowToReg",
    },
]

CHANNEL_SKILL_MAP = {
    "marketing": [
        "campaign_analytics",
        "audience_segmentation",
        "draft_campaign",
        "listing_optimizer",
        "syndication_monitor",
        "create_listing",
        "create_listings_bulk",
    ],
    "sales": [
        "lead_scoring",
        "pipeline_insights",
        "followup_scheduler",
        "lease_renewal_scanner",
        "approve_application",
        "send_renewal_offer",
        "screening_workflow",
        "vacancy_alert",
        "send_screening_consent",
        "send_screening_consent_bulk",
        "send_lease_document",
    ],
    "operations": [
        "work_order_triage",
        "assign_vendor",
        "schedule_optimizer",
        "document_expiry_check",
        "maintenance_prioritizer",
        "property_inspection",
        "get_property_summary",
        "get_vacancy_rate",
        "update_maintenance_status",
        "update_maintenance_priority",
        "create_work_order",
        "flag_for_review",
    ],
    "finance": [
        "record_payment",
        "expense_categorizer",
        "get_revenue_summary",
        "apply_late_fee",
        "generate_rent_charges",
        "reconciliation_helper",
        "owner_report_narrator",
        "collection_drafter",
        "payment_risk_predictor",
        "get_overdue_tenants",
        "late_payment_detector",
        "rent_roll_reconciliation",
        "create_journal_entry",
        "send_rent_reminder_bulk",
    ],
    "hr": [
        "compliance_monitor",
        "lease_compliance_audit",
    ],
    "itsm": [],
}

CHANNELS = [
    {"value": "marketing", "label": "Marketing", "icon": "Campaign", "color": "#ec4899"},
    {"value": "sales", "label": "Sales", "icon": "Handshake", "color": "#3b82f6"},
    {"value": "operations", "label": "Operations", "icon": "Build", "color": "#10b981"},
    {"value": "finance", "label": "Finance", "icon": "AccountBalance", "color": "#8b5cf6"},
    {"value": "hr", "label": "HR", "icon": "HowToReg", "color": "#f43f5e"},
    {"value": "itsm", "label": "ITSM", "icon": "Handyman", "color": "#f59e0b"},
]


class SkillsLibraryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        all_skills = PRIMITIVE_SKILLS + ERP_SKILLS + INDUSTRY_SKILLS
        channel_skill_map = CHANNEL_SKILL_MAP

        return Response(
            {
                "primitives": PRIMITIVE_SKILLS,
                "erp_skills": ERP_SKILLS,
                "industry_skills": INDUSTRY_SKILLS,
                "channel_skill_map": channel_skill_map,
                "channels": CHANNELS,
            }
        )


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






