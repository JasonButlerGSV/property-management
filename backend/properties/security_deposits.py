from datetime import date, timedelta
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import transaction as db_transaction
from django.db.models import Sum
from django.utils import timezone

from .accounting_periods import ensure_period_open
from .models import (
    JournalEntry,
    SecurityDepositDisposition,
    SecurityDepositDispositionLine,
    SecurityDepositLedger,
)


def _to_decimal(value):
    try:
        if isinstance(value, Decimal):
            return value.quantize(Decimal("0.01"))
        return Decimal(str(value)).quantize(Decimal("0.01"))
    except (TypeError, ValueError, ArithmeticError):
        raise ValidationError("Invalid decimal value.")


def _as_money(value):
    return _to_decimal(value)


def _coerce_date(value):
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        try:
            return date.fromisoformat(value)
        except (TypeError, ValueError):
            raise ValidationError("entry_date must be in YYYY-MM-DD format.")
    if value is None:
        return None
    raise ValidationError("entry_date must be a date.")


def _coerce_source_id(source_id):
    try:
        source_id = int(source_id)
    except (TypeError, ValueError):
        raise ValidationError("source_id must be a positive integer.")
    if source_id <= 0:
        raise ValidationError("source_id must be a positive integer.")
    return source_id


def _resolve_chart_account(*args, **kwargs):
    from .accounting_views import _resolve_chart_account as _resolve_chart_account_impl

    return _resolve_chart_account_impl(*args, **kwargs)


def _create_posted_journal_entry(*args, **kwargs):
    from .accounting_views import _create_posted_journal_entry as _create_posted_journal_entry_impl

    return _create_posted_journal_entry_impl(*args, **kwargs)


def _resolve_deposit_accounts(organization):
    deposit_asset_account = (
        _resolve_chart_account(organization, account_code="1200", account_name="Security Deposits Held")
        or _resolve_chart_account(organization, account_code="1030", account_name="Security Deposit Account")
        or _resolve_chart_account(organization, account_name="Security Deposits Held")
        or _resolve_chart_account(organization, account_name="Security Deposits")
    )
    if deposit_asset_account and deposit_asset_account.is_header:
        deposit_asset_account = None

    deposit_liability_account = (
        _resolve_chart_account(
            organization, account_code="2100", account_name="Security Deposits Liability"
        )
        or _resolve_chart_account(organization, account_name="Security Deposits Liability")
        or _resolve_chart_account(organization, account_name="Security Deposits Held")
        or _resolve_chart_account(organization, account_name="Security Deposits")
    )
    if deposit_liability_account and deposit_liability_account.is_header:
        deposit_liability_account = None

    damage_income_account = (
        _resolve_chart_account(organization, account_code="4900", account_name="Other Income")
        or _resolve_chart_account(organization, account_name="Security Deposit Forfeiture")
        or _resolve_chart_account(organization, account_name="Damage Income")
        or _resolve_chart_account(organization, account_name="Application Fee Income")
        or _resolve_chart_account(organization, account_code="4300", account_name="Other Income")
    )
    if damage_income_account and damage_income_account.is_header:
        damage_income_account = None

    ar_account = _resolve_chart_account(organization, account_code="1100", account_name="Accounts Receivable")
    if ar_account and ar_account.is_header:
        ar_account = None

    return {
        "deposit_asset": deposit_asset_account,
        "deposit_liability": deposit_liability_account,
        "damage_income": damage_income_account,
        "ar": ar_account,
    }


def _validate_required_accounts(deposit_accounts, require_deductions=False):
    if not deposit_accounts["deposit_asset"]:
        raise ValidationError("Security deposit asset account 1200 (or legacy equivalent) is required.")
    if not deposit_accounts["deposit_liability"]:
        raise ValidationError("Security deposit liability account 2100 (or legacy equivalent) is required.")
    if not deposit_accounts["ar"]:
        raise ValidationError("Accounts Receivable account 1100 is required.")
    if require_deductions and not deposit_accounts["damage_income"]:
        raise ValidationError(
            "Security deposit deduction income account 4900 (or equivalent) is required."
        )


def _get_deposit_balance(lease):
    if not lease:
        return Decimal("0.00")

    latest_entry = (
        SecurityDepositLedger.objects.filter(organization=lease.organization, lease=lease)
        .order_by("-date", "-id")
        .values("balance")
        .first()
    )
    if not latest_entry:
        return Decimal("0.00")
    return _to_decimal(latest_entry["balance"])


def _build_memo(prefix, lease, entry_date, description):
    tenant_name = ""
    if lease and lease.tenant_id:
        tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip()
    base = f"{prefix} - Lease {getattr(lease, 'id', '')}" if lease else prefix
    if tenant_name:
        base = f"{base} ({tenant_name})"
    date_suffix = f" on {entry_date}" if entry_date else ""
    if description:
        return f"{base}: {description}"[:500]
    return f"{base}{date_suffix}"[:500]


def _ledger_context(lease):
    return {
        "property_id": getattr(lease, "unit", None).property_id if lease and lease.unit_id else None,
        "unit_id": getattr(lease, "unit_id", None),
        "tenant_id": getattr(lease, "tenant_id", None),
        "lease_id": lease.id if lease else None,
    }


def _sum_ledger_amounts(lease):
    if not lease:
        return Decimal("0.00")

    totals = SecurityDepositLedger.objects.filter(
        organization=lease.organization, lease=lease
    ).aggregate(total=Sum("amount"))
    return _to_decimal(totals.get("total"))


def _resolve_cash_account(organization):
    return (
        _resolve_chart_account(organization, account_code="1020", account_name="Cash")
        or _resolve_chart_account(organization, account_name="Cash on Hand")
        or _resolve_chart_account(organization, account_name="Cash")
    )


def _resolve_forfeit_income_account(organization):
    return (
        _resolve_chart_account(organization, account_code="4300", account_name="Other Income")
        or _resolve_chart_account(organization, account_name="Security Deposit Forfeiture")
        or _resolve_chart_account(organization, account_name="Damage Income")
        or _resolve_chart_account(organization, account_name="Other Income")
        or _resolve_chart_account(organization, account_code="4900", account_name="Other Income")
    )


def _ledger_entry_type_for_category(category):
    if category == SecurityDepositDispositionLine.CATEGORY_UNPAID_RENT:
        return SecurityDepositLedger.TYPE_DEDUCTION_RENT
    if category == SecurityDepositDispositionLine.CATEGORY_DAMAGE_REPAIR:
        return SecurityDepositLedger.TYPE_DEDUCTION_DAMAGE
    return SecurityDepositLedger.TYPE_DEDUCTION_OTHER


def receive_security_deposit(
    organization,
    lease,
    amount,
    entry_date,
    source_id,
    user,
    source_type="security_deposit_receipt",
    description="",
):
    amount = _as_money(amount)
    if amount <= Decimal("0.00"):
        raise ValidationError("Amount must be greater than 0.")

    source_id = _coerce_source_id(source_id)
    entry_date = _coerce_date(entry_date)
    if not entry_date:
        raise ValidationError("entry_date is required.")

    if source_type is None or str(source_type).strip() == "":
        source_type = "security_deposit_receipt"

    if not lease:
        raise ValidationError("lease_id is required.")

    existing = JournalEntry.objects.filter(
        organization=organization,
        source_type=source_type,
        source_id=source_id,
    ).first()
    if existing:
        return {
            "journal_entry": existing,
            "ledger_entries": list(
                SecurityDepositLedger.objects.filter(
                    organization=organization,
                    source_type=source_type,
                    source_id=source_id,
                ).order_by("id")
            ),
            "running_balance": _get_deposit_balance(lease),
            "already_exists": True,
        }

    ensure_period_open(organization, entry_date)
    accounts = _resolve_deposit_accounts(organization)
    _validate_required_accounts(accounts)

    current_balance = _get_deposit_balance(lease)
    new_balance = (current_balance + amount).quantize(Decimal("0.01"))
    context = _ledger_context(lease)

    memo = _build_memo("Security deposit received", lease, entry_date, description)
    lines = [
        {
            "account_id": accounts["deposit_asset"].id,
            "debit_amount": amount,
            "credit_amount": Decimal("0.00"),
            "description": memo,
            **context,
            "reference": str(source_id),
        },
        {
            "account_id": accounts["deposit_liability"].id,
            "debit_amount": Decimal("0.00"),
            "credit_amount": amount,
            "description": memo,
            **context,
            "reference": str(source_id),
        },
    ]

    with db_transaction.atomic():
        journal_entry = _create_posted_journal_entry(
            organization=organization,
            entry_date=entry_date,
            memo=memo,
            lines=lines,
            user=user,
            source_type=source_type,
            source_id=source_id,
            status=JournalEntry.STATUS_POSTED,
        )

        ledger_entry = SecurityDepositLedger.objects.create(
            organization=organization,
            lease=lease,
            entry_type=SecurityDepositLedger.TYPE_RECEIPT,
            amount=amount,
            balance=new_balance,
            description=memo,
            date=entry_date,
            source_type=source_type,
            source_id=source_id,
            journal_entry=journal_entry,
            created_by=user,
        )

    return {
        "journal_entry": journal_entry,
        "ledger_entries": [ledger_entry],
        "running_balance": new_balance,
        "already_exists": False,
    }


def return_security_deposit(
    organization,
    lease,
    return_amount,
    rent_deduction,
    damage_deduction,
    other_deduction,
    entry_date,
    source_id,
    user,
    source_type="security_deposit_return",
    description="",
):
    return_amount = _as_money(return_amount)
    rent_deduction = _as_money(rent_deduction)
    damage_deduction = _as_money(damage_deduction)
    other_deduction = _as_money(other_deduction)

    source_id = _coerce_source_id(source_id)
    entry_date = _coerce_date(entry_date)
    if not entry_date:
        raise ValidationError("entry_date is required.")

    if source_type is None or str(source_type).strip() == "":
        source_type = "security_deposit_return"

    if not lease:
        raise ValidationError("lease_id is required.")

    total_movement = return_amount + rent_deduction + damage_deduction + other_deduction
    if total_movement <= Decimal("0.00"):
        raise ValidationError("At least one return or deduction amount must be greater than 0.")

    existing = JournalEntry.objects.filter(
        organization=organization,
        source_type=source_type,
        source_id=source_id,
    ).first()
    if existing:
        return {
            "journal_entry": existing,
            "ledger_entries": list(
                SecurityDepositLedger.objects.filter(
                    organization=organization,
                    source_type=source_type,
                    source_id=source_id,
                ).order_by("id")
            ),
            "running_balance": _get_deposit_balance(lease),
            "already_exists": True,
        }

    ensure_period_open(organization, entry_date)
    accounts = _resolve_deposit_accounts(organization)
    require_deduction_account = (damage_deduction > 0) or (other_deduction > 0)
    _validate_required_accounts(accounts, require_deductions=require_deduction_account)

    current_balance = _get_deposit_balance(lease)
    if current_balance < total_movement:
        raise ValidationError("Return amount and deductions cannot exceed current deposit balance.")

    memo = _build_memo("Security deposit return", lease, entry_date, description)
    context = _ledger_context(lease)

    lines = [
        {
            "account_id": accounts["deposit_liability"].id,
            "debit_amount": total_movement,
            "credit_amount": Decimal("0.00"),
            "description": memo,
            **context,
            "reference": str(source_id),
        },
    ]

    if return_amount > 0:
        lines.append(
            {
                "account_id": accounts["deposit_asset"].id,
                "debit_amount": Decimal("0.00"),
                "credit_amount": return_amount,
                "description": memo,
                **context,
                "reference": str(source_id),
            },
        )

    if rent_deduction > 0:
        lines.append(
            {
                "account_id": accounts["ar"].id,
                "debit_amount": Decimal("0.00"),
                "credit_amount": rent_deduction,
                "description": memo,
                **context,
                "reference": str(source_id),
            },
        )

    if damage_deduction > 0:
        lines.append(
            {
                "account_id": accounts["damage_income"].id,
                "debit_amount": Decimal("0.00"),
                "credit_amount": damage_deduction,
                "description": memo,
                **context,
                "reference": str(source_id),
            },
        )

    if other_deduction > 0:
        lines.append(
            {
                "account_id": accounts["damage_income"].id,
                "debit_amount": Decimal("0.00"),
                "credit_amount": other_deduction,
                "description": memo,
                **context,
                "reference": str(source_id),
            },
        )

    running_balance = current_balance
    ledger_rows = []

    with db_transaction.atomic():
        journal_entry = _create_posted_journal_entry(
            organization=organization,
            entry_date=entry_date,
            memo=memo,
            lines=lines,
            user=user,
            source_type=source_type,
            source_id=source_id,
            status=JournalEntry.STATUS_POSTED,
        )

        if return_amount > 0:
            running_balance -= return_amount
            ledger_rows.append(
                SecurityDepositLedger.objects.create(
                    organization=organization,
                    lease=lease,
                    entry_type=SecurityDepositLedger.TYPE_RETURN,
                    amount=-return_amount,
                    balance=running_balance,
                    description=memo,
                    date=entry_date,
                    source_type=source_type,
                    source_id=source_id,
                    journal_entry=journal_entry,
                    created_by=user,
                )
            )

        if rent_deduction > 0:
            running_balance -= rent_deduction
            ledger_rows.append(
                SecurityDepositLedger.objects.create(
                    organization=organization,
                    lease=lease,
                    entry_type=SecurityDepositLedger.TYPE_DEDUCTION_RENT,
                    amount=-rent_deduction,
                    balance=running_balance,
                    description=memo,
                    date=entry_date,
                    source_type=source_type,
                    source_id=source_id,
                    journal_entry=journal_entry,
                    created_by=user,
                )
            )

        if damage_deduction > 0:
            running_balance -= damage_deduction
            ledger_rows.append(
                SecurityDepositLedger.objects.create(
                    organization=organization,
                    lease=lease,
                    entry_type=SecurityDepositLedger.TYPE_DEDUCTION_DAMAGE,
                    amount=-damage_deduction,
                    balance=running_balance,
                    description=memo,
                    date=entry_date,
                    source_type=source_type,
                    source_id=source_id,
                    journal_entry=journal_entry,
                    created_by=user,
                )
            )

        if other_deduction > 0:
            running_balance -= other_deduction
            ledger_rows.append(
                SecurityDepositLedger.objects.create(
                    organization=organization,
                    lease=lease,
                    entry_type=SecurityDepositLedger.TYPE_DEDUCTION_OTHER,
                    amount=-other_deduction,
                    balance=running_balance,
                    description=memo,
                    date=entry_date,
                    source_type=source_type,
                    source_id=source_id,
                    journal_entry=journal_entry,
                    created_by=user,
                )
            )

    return {
        "journal_entry": journal_entry,
        "ledger_entries": ledger_rows,
        "running_balance": running_balance,
        "already_exists": False,
    }


def prepare_disposition(lease, move_out_date, deadline_days=30):
    if not lease:
        raise ValidationError("lease is required.")

    if not lease.organization_id:
        raise ValidationError("Lease organization is required.")

    move_out_date = _coerce_date(move_out_date)
    if not move_out_date:
        raise ValidationError("move_out_date is required.")

    if deadline_days is None:
        deadline_days = 30
    try:
        deadline_days = int(deadline_days)
    except (TypeError, ValueError):
        raise ValidationError("deadline_days must be an integer.")
    if deadline_days < 0:
        raise ValidationError("deadline_days must be zero or positive.")

    existing = SecurityDepositDisposition.objects.filter(
        lease=lease,
        organization=lease.organization,
        status__in=[
            SecurityDepositDisposition.STATUS_DRAFT,
            SecurityDepositDisposition.STATUS_PENDING_APPROVAL,
        ],
    ).order_by("-id").first()
    if existing:
        return existing

    total_deposits_held = _sum_ledger_amounts(lease)
    return SecurityDepositDisposition.objects.create(
        lease=lease,
        organization=lease.organization,
        move_out_date=move_out_date,
        disposition_due_date=move_out_date + timedelta(days=deadline_days),
        total_deposits_held=total_deposits_held,
        status=SecurityDepositDisposition.STATUS_DRAFT,
    )


def finalize_disposition(disposition, posting_date=None):
    if not disposition:
        raise ValidationError("disposition is required.")

    if not hasattr(disposition, "lines"):
        raise ValidationError("Invalid disposition.")

    if disposition.status not in (
        SecurityDepositDisposition.STATUS_DRAFT,
        SecurityDepositDisposition.STATUS_PENDING_APPROVAL,
    ):
        return disposition

    if getattr(disposition, "journal_entry_id", None):
        return disposition

    if posting_date is None:
        posting_date = timezone.now().date()
    else:
        posting_date = _coerce_date(posting_date)
        if not posting_date:
            raise ValidationError("posting_date must be in YYYY-MM-DD format.")

    ensure_period_open(disposition.organization, posting_date)

    lines = list(disposition.lines.all())
    total_deductions = Decimal("0.00")
    for line in lines:
        line_amount = _to_decimal(line.amount)
        if line_amount <= Decimal("0.00"):
            raise ValidationError("Disposition line amounts must be greater than 0.")
        total_deductions += line_amount

    total_deposits_held = _to_decimal(disposition.total_deposits_held)
    refund_amount = total_deposits_held - total_deductions
    if refund_amount < Decimal("0.00"):
        refund_amount = Decimal("0.00")
    else:
        refund_amount = refund_amount.quantize(Decimal("0.01"))

    forfeit_amount = total_deductions
    if forfeit_amount > total_deposits_held:
        forfeit_amount = total_deposits_held
    forfeit_amount = forfeit_amount.quantize(Decimal("0.01"))

    if (refund_amount + forfeit_amount) != total_deposits_held:
        raise ValidationError("Internal settlement calculation mismatch.")

    accounts = _resolve_deposit_accounts(disposition.organization)
    liability_account = accounts["deposit_liability"]
    if not liability_account:
        raise ValidationError("Security deposit liability account 2100 (or equivalent) is required.")

    cash_account = _resolve_cash_account(disposition.organization)
    if not cash_account:
        raise ValidationError("Cash account 1020 (or equivalent) is required.")

    income_account = None
    if forfeit_amount > Decimal("0.00"):
        income_account = _resolve_forfeit_income_account(disposition.organization)
        if not income_account:
            raise ValidationError("Security deposit forfeiture income account 4300 (or equivalent) is required.")

    memo = _build_memo("Security deposit move-out settlement", disposition.lease, posting_date, "")
    context = _ledger_context(disposition.lease)
    je_lines = []

    if refund_amount > Decimal("0.00"):
        je_lines.append(
            {
                "account_id": liability_account.id,
                "debit_amount": refund_amount,
                "credit_amount": Decimal("0.00"),
                "description": memo,
                **context,
                "reference": str(disposition.id),
            }
        )
        je_lines.append(
            {
                "account_id": cash_account.id,
                "debit_amount": Decimal("0.00"),
                "credit_amount": refund_amount,
                "description": memo,
                **context,
                "reference": str(disposition.id),
            }
        )

    if forfeit_amount > Decimal("0.00"):
        je_lines.append(
            {
                "account_id": liability_account.id,
                "debit_amount": forfeit_amount,
                "credit_amount": Decimal("0.00"),
                "description": memo,
                **context,
                "reference": str(disposition.id),
            }
        )
        je_lines.append(
            {
                "account_id": income_account.id,
                "debit_amount": Decimal("0.00"),
                "credit_amount": forfeit_amount,
                "description": memo,
                **context,
                "reference": str(disposition.id),
            }
        )

    if not je_lines:
        if total_deductions == Decimal("0.00"):
            raise ValidationError("Cannot finalize a disposition with no deductions and zero deposits.")
        raise ValidationError("Invalid settlement state.")

    with db_transaction.atomic():
        journal_entry = _create_posted_journal_entry(
            organization=disposition.organization,
            entry_date=posting_date,
            memo=memo,
            lines=je_lines,
            user=None,
            source_type="security_deposit_disposition",
            source_id=disposition.id,
            status=JournalEntry.STATUS_POSTED,
        )

        running_balance = _sum_ledger_amounts(disposition.lease)
        ledger_entries = []
        if refund_amount > Decimal("0.00"):
            running_balance -= refund_amount
            ledger_entries.append(
                SecurityDepositLedger(
                    organization=disposition.organization,
                    lease=disposition.lease,
                    entry_type=SecurityDepositLedger.TYPE_RETURN,
                    amount=-refund_amount,
                    balance=running_balance.quantize(Decimal("0.01")),
                    description=memo,
                    date=posting_date,
                    source_type="security_deposit_disposition",
                    source_id=disposition.id,
                    journal_entry=journal_entry,
                )
            )

        for line in lines:
            running_balance -= line.amount
            ledger_entries.append(
                SecurityDepositLedger(
                    organization=disposition.organization,
                    lease=disposition.lease,
                    entry_type=_ledger_entry_type_for_category(line.category),
                    amount=-_to_decimal(line.amount),
                    balance=running_balance.quantize(Decimal("0.01")),
                    description=(line.description or "").strip()[:255],
                    date=posting_date,
                    source_type="security_deposit_disposition",
                    source_id=disposition.id,
                    journal_entry=journal_entry,
                )
            )

        if ledger_entries:
            SecurityDepositLedger.objects.bulk_create(ledger_entries)

        disposition.total_deductions = total_deductions
        disposition.refund_amount = refund_amount
        disposition.forfeit_amount = forfeit_amount
        disposition.posting_date = posting_date
        disposition.journal_entry = journal_entry
        disposition.status = SecurityDepositDisposition.STATUS_APPROVED
        disposition.save(
            update_fields=[
                "total_deductions",
                "refund_amount",
                "forfeit_amount",
                "posting_date",
                "journal_entry",
                "status",
            ]
        )

    return disposition


def check_overdue_dispositions(organization):
    if not organization:
        raise ValidationError("organization is required.")

    overdue_qs = SecurityDepositDisposition.objects.filter(
        organization=organization,
        status__in=[
            SecurityDepositDisposition.STATUS_DRAFT,
            SecurityDepositDisposition.STATUS_PENDING_APPROVAL,
        ],
        disposition_due_date__lt=date.today(),
    )
    ids = list(overdue_qs.values_list("id", flat=True))
    if ids:
        overdue_qs.update(status=SecurityDepositDisposition.STATUS_OVERDUE)
        return SecurityDepositDisposition.objects.filter(id__in=ids).order_by("-created_at")
    return overdue_qs
