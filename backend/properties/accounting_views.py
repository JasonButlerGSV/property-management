from calendar import monthrange
from datetime import date, datetime, timedelta
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP
import json
import logging

from django.conf import settings
from django.contrib.auth.models import User
from django.db import transaction as db_transaction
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
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError, NotFound
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import (
    OrganizationQuerySetMixin,
    check_plan_limits,
    resolve_request_organization,
)
from .accounting_periods import PeriodLockedError, close_period, ensure_period_open
from .models import (
    Budget,
    BudgetLine,
    AccountingCategory,
    BankAccount,
    ImportedTransaction,
    BankReconciliation,
    ReconciliationMatch,
    Expense,
    Lease,
    LateFeeRule,
    ManagementFeeRule,
    MaintenanceRequest,
    Organization,
    OwnerStatement,
    OwnerDistribution,
    Payment,
    Property,
    RentLedgerEntry,
    SecurityDepositLedger,
    Tenant,
    Transaction,
    JournalEntry,
    JournalEntryLine,
    JournalEntryTemplate,
    AccountingPeriod,
    RecurringTransaction,
    Unit,
    Vendor,
    UserProfile,
    LeaseEscalationRule,
    LeaseRentHistory,
)
from .permissions import (
    CanAccessAccounting,
    IsLandlord,
    IsManagerOrAbove,
    IsNotReadOnly,
    IsOrgAdmin,
)
from .rent_charges import generate_rent_charges_for_organization
from .serializers import (
    AccountingCategorySerializer,
    BudgetSerializer,
    ExpenseSerializer,
    LeaseSerializer,
    LateFeeRuleSerializer,
    ManagementFeeRuleSerializer,
    OwnerStatementSerializer,
    OwnerDistributionSerializer,
    RentLedgerEntrySerializer,
    TransactionSerializer,
    JournalEntrySerializer,
    JournalEntryLineSerializer,
    JournalEntryTemplateSerializer,
    BankReconciliationSerializer,
    ReconciliationDetailSerializer,
    ReconciliationMatchSerializer,
    LeaseEscalationRuleSerializer,
    LeaseRentHistorySerializer,
    AccountingPeriodSerializer,
    RecurringTransactionSerializer,
)
from .signals import recalculate_lease_balances
from .utils import (
    seed_chart_of_accounts,
    apply_classification_rules,
    auto_match_reconciliation,
    run_all_due_recurring,
    run_recurring_transaction,
)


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
        .values(
            "account_id",
            "account__account_code",
            "account__name",
            "account__account_type",
            "account__pnl_section",
            "account__pnl_sort_order",
            "account__include_in_noi",
        )
        .annotate(total=Coalesce(Sum(income_amount_expr), decimal_zero))
        .order_by("account__pnl_sort_order", "account__account_code", "account__name")
    )
    expense_lines = (
        lines.filter(account__account_type__in=expense_account_types)
        .values(
            "account_id",
            "account__account_code",
            "account__name",
            "account__account_type",
            "account__pnl_section",
            "account__pnl_sort_order",
            "account__include_in_noi",
        )
        .annotate(total=Coalesce(Sum(expense_amount_expr), decimal_zero))
        .order_by("account__pnl_sort_order", "account__account_code", "account__name")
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

    section_labels = {
        AccountingCategory.PNL_SECTION_REVENUE: "Revenue",
        AccountingCategory.PNL_SECTION_OPERATING_EXPENSE: "Operating Expenses",
        AccountingCategory.PNL_SECTION_NON_OPERATING_INCOME: "Other Income",
        AccountingCategory.PNL_SECTION_NON_OPERATING_EXPENSE: "Other Expenses",
    }
    section_order = [
        AccountingCategory.PNL_SECTION_REVENUE,
        AccountingCategory.PNL_SECTION_OPERATING_EXPENSE,
        AccountingCategory.PNL_SECTION_NON_OPERATING_INCOME,
        AccountingCategory.PNL_SECTION_NON_OPERATING_EXPENSE,
    ]
    statement_rows_by_section = {key: [] for key in section_order}
    statement_subtotals = {key: Decimal("0.00") for key in section_order}

    def _resolve_statement_section(row):
        account_type = row.get("account__account_type")
        configured_section = row.get("account__pnl_section")
        if AccountingCategory.is_valid_pnl_section_for_account_type(account_type, configured_section):
            return configured_section
        mapping_defaults = AccountingCategory.default_pnl_mapping(
            account_type=account_type,
            account_code=row.get("account__account_code"),
            account_name=row.get("account__name"),
        )
        return mapping_defaults["pnl_section"]

    def _add_statement_rows(source_rows):
        for row in source_rows:
            section = _resolve_statement_section(row)
            if section not in statement_rows_by_section:
                continue
            amount_raw = _to_decimal(row.get("total"))
            account_type = str(row.get("account__account_type") or "").strip().lower()
            amount_signed = (
                amount_raw * Decimal("-1")
                if account_type == AccountingCategory.ACCOUNT_TYPE_EXPENSE
                else amount_raw
            )
            amount_display = abs(amount_raw)
            include_in_noi = bool(row.get("account__include_in_noi"))
            statement_subtotals[section] += amount_signed
            statement_rows_by_section[section].append(
                {
                    "account_id": row.get("account_id"),
                    "account_code": row.get("account__account_code") or "",
                    "account_name": row.get("account__name") or "Uncategorized",
                    "amount_signed": _to_float(amount_signed),
                    "amount_display": _to_float(amount_display),
                    "include_in_noi": include_in_noi,
                    "pnl_section": section,
                    "pnl_sort_order": int(row.get("account__pnl_sort_order") or 0),
                }
            )

    _add_statement_rows(income_lines)
    _add_statement_rows(expense_lines)

    revenue_rows = statement_rows_by_section[AccountingCategory.PNL_SECTION_REVENUE]
    operating_expense_rows = statement_rows_by_section[AccountingCategory.PNL_SECTION_OPERATING_EXPENSE]
    non_operating_income_rows = statement_rows_by_section[AccountingCategory.PNL_SECTION_NON_OPERATING_INCOME]
    non_operating_expense_rows = statement_rows_by_section[AccountingCategory.PNL_SECTION_NON_OPERATING_EXPENSE]
    noi_total = sum(
        (
            _to_decimal(row["amount_signed"])
            for row in revenue_rows + operating_expense_rows + non_operating_income_rows + non_operating_expense_rows
            if row.get("include_in_noi")
        ),
        Decimal("0.00"),
    )

    statement_sections = [
        {
            "section": section,
            "label": section_labels[section],
            "rows": statement_rows_by_section[section],
            "subtotal_signed": _to_float(statement_subtotals[section]),
            "subtotal_display": _to_float(abs(statement_subtotals[section])),
        }
        for section in section_order
    ]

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
        "statement": {
            "period": {
                "date_from": str(date_from),
                "date_to": str(date_to),
                "property_id": property_id,
            },
            "basis": "accrual",
            "sections": statement_sections,
            "totals": {
                "gross_revenue": _to_float(abs(statement_subtotals[AccountingCategory.PNL_SECTION_REVENUE])),
                "total_operating_expenses": _to_float(
                    abs(statement_subtotals[AccountingCategory.PNL_SECTION_OPERATING_EXPENSE])
                ),
                "noi": _to_float(noi_total),
                "total_other_income": _to_float(
                    abs(statement_subtotals[AccountingCategory.PNL_SECTION_NON_OPERATING_INCOME])
                ),
                "total_other_expenses": _to_float(
                    abs(statement_subtotals[AccountingCategory.PNL_SECTION_NON_OPERATING_EXPENSE])
                ),
                "total_income": _to_float(total_income),
                "total_expenses": _to_float(total_expenses),
                "net_income": _to_float(total_income - total_expenses),
            },
        },
    }


def _resolve_latest_accrual_activity_period(organization, property_id=None):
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

    base_lines = _posted_line_queryset(organization, property_id=property_id)
    income_month_totals = {
        row["month"]: row["total"] or Decimal("0.00")
        for row in (
            base_lines.filter(account__account_type__in=income_account_types)
            .annotate(month=TruncMonth("journal_entry__entry_date"))
            .values("month")
            .annotate(total=Coalesce(Sum(income_amount_expr), decimal_zero))
            .order_by("-month")
        )
    }
    expense_month_totals = {
        row["month"]: row["total"] or Decimal("0.00")
        for row in (
            base_lines.filter(account__account_type__in=expense_account_types)
            .annotate(month=TruncMonth("journal_entry__entry_date"))
            .values("month")
            .annotate(total=Coalesce(Sum(expense_amount_expr), decimal_zero))
            .order_by("-month")
        )
    }
    month_starts = sorted(
        set(income_month_totals.keys()) | set(expense_month_totals.keys()),
        reverse=True,
    )
    for month_start in month_starts:
        income_total = income_month_totals.get(month_start, Decimal("0.00")) or Decimal("0.00")
        expense_total = expense_month_totals.get(month_start, Decimal("0.00")) or Decimal("0.00")
        if income_total == Decimal("0.00") and expense_total == Decimal("0.00"):
            continue
        return {
            "start": month_start,
            "end": _month_end(month_start),
            "income": income_total,
            "expenses": expense_total,
        }
    return None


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
        "cleaning_maintenance": "line_7_cleaning_maintenance",
        "cleaning and maintenance": "line_7_cleaning_maintenance",
        "insurance": "line_9_insurance",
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
        if account_name in schedule_e_by_account_name:
            return schedule_e_by_account_name[account_name]
        for name_key, schedule_key in schedule_e_by_account_name.items():
            if name_key in account_name:
                return schedule_key
        return "line_19_other"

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
        account_type_raw = line.account.account_type
        is_income_line = account_type_raw in income_account_types
        is_expense_line = account_type_raw in expense_account_types
        if is_income_line:
            amount = _to_decimal(line.credit_amount) - _to_decimal(line.debit_amount)
            report_account_type = AccountingCategory.TYPE_INCOME
        elif is_expense_line:
            amount = _to_decimal(line.debit_amount) - _to_decimal(line.credit_amount)
            report_account_type = AccountingCategory.ACCOUNT_TYPE_EXPENSE
        else:
            amount = Decimal("0.00")
            report_account_type = account_type_raw

        if amount == Decimal("0.00"):
            continue

        taxable_category = line.account.tax_category or "Uncategorized"
        category_label = line.account.name or taxable_category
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
        if is_income_line:
            total_income += amount
            property_breakdowns[property_id_value]["total_income"] += amount
        elif is_expense_line:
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
                "category": category_label,
                "tax_category": taxable_category,
                "tax_deductible": bool(line.account.tax_deductible),
                "account_type": report_account_type,
                "account_subtype": account_type_raw,
            }
        )

    category_totals = defaultdict(Decimal)
    for row in line_items:
        row_category = row["category"] or "Uncategorized"
        if row["account_type"] == "expense":
            category_totals[row_category] += _to_decimal(row["amount"])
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



class EnterpriseAccountingRequiredMixin:
    class EnterpriseUpgradeRequired(APIException):
        status_code = status.HTTP_403_FORBIDDEN
        default_code = "upgrade_required"
        default_detail = {
            "error": "Accounting suite requires an eligible plan. Upgrade in Settings.",
            "upgrade_required": True,
        }

        def __init__(self, detail=None, code=None):
            self.detail = detail or self.default_detail

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        organization = resolve_request_organization(request)
        if not organization:
            return
        allowed_plans = {
            Organization.PLAN_BASIC,
            Organization.PLAN_PRO,
            Organization.PLAN_ENTERPRISE,
        }
        if organization.plan not in allowed_plans:
            raise self.EnterpriseUpgradeRequired()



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
        return (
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
            if line.account.account_type in (
                AccountingCategory.TYPE_INCOME,
                AccountingCategory.ACCOUNT_TYPE_REVENUE,
            ):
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
                if line.account.account_type in (
                    AccountingCategory.TYPE_INCOME,
                    AccountingCategory.ACCOUNT_TYPE_REVENUE,
                ):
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
        latest_activity_period = _resolve_latest_accrual_activity_period(
            organization,
            property_id=property_id,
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
        kpi_income = total_income_current
        kpi_expenses = total_expenses_current
        kpi_period_start = month_start
        kpi_period_end = _month_end(month_start)
        kpi_is_fallback = False
        if (
            total_income_current == Decimal("0.00")
            and total_expenses_current == Decimal("0.00")
            and latest_activity_period
        ):
            kpi_income = latest_activity_period["income"]
            kpi_expenses = latest_activity_period["expenses"]
            kpi_period_start = latest_activity_period["start"]
            kpi_period_end = latest_activity_period["end"]
            kpi_is_fallback = latest_activity_period["start"] != month_start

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
                "kpi_income": _to_float(kpi_income),
                "kpi_expenses": _to_float(kpi_expenses),
                "kpi_noi": _to_float(kpi_income - kpi_expenses),
                "kpi_period_start": str(kpi_period_start),
                "kpi_period_end": str(kpi_period_end),
                "kpi_is_fallback": kpi_is_fallback,
                "kpi_basis": "accrual",
                "latest_activity_start": str(latest_activity_period["start"]) if latest_activity_period else None,
                "latest_activity_end": str(latest_activity_period["end"]) if latest_activity_period else None,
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
        latest_activity_period = _resolve_latest_accrual_activity_period(
            organization,
            property_id=property_id,
        )
        payload["meta"] = {
            "has_activity": bool(payload.get("income") or payload.get("expenses")),
            "latest_activity_start": str(latest_activity_period["start"]) if latest_activity_period else None,
            "latest_activity_end": str(latest_activity_period["end"]) if latest_activity_period else None,
            "basis": "accrual",
        }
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

    return fee_amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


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



