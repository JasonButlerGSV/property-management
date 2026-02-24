from datetime import date, datetime, timedelta
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import transaction as db_transaction
from django.db.models import Q, Sum
from django.utils import timezone

from .models import (
    AccountingCategory,
    AccountingPeriod,
    JournalEntry,
    JournalEntryLine,
    LateFeeRule,
    Lease,
    Payment,
    RentLedgerEntry,
)
from .signals import recalculate_lease_balances
from .utils import seed_chart_of_accounts


AR_ACCOUNT_CANDIDATES = (("1100", "Accounts Receivable"), ("1200", "Accounts Receivable"))
RENT_INCOME_ACCOUNT_CANDIDATES = (("4100", "Rental Income"),)
LATE_FEE_INCOME_ACCOUNT_CANDIDATES = (("4200", "Late Fee Income"),)


def _to_decimal(value):
    if value in (None, ""):
        return Decimal("0.00")
    try:
        return Decimal(str(value))
    except (TypeError, ValueError, ArithmeticError):
        return Decimal("0.00")


def _to_money_number(value):
    return float(_to_decimal(value).quantize(Decimal("0.01")))


def _month_start(target_date):
    return date(target_date.year, target_date.month, 1)


def _month_end(target_date):
    if target_date.month == 12:
        return date(target_date.year + 1, 1, 1) - timedelta(days=1)
    return date(target_date.year, target_date.month + 1, 1) - timedelta(days=1)


def _previous_month_start(target_date):
    if target_date.month == 1:
        return date(target_date.year - 1, 12, 1)
    return date(target_date.year, target_date.month - 1, 1)


def _parse_month(month_value):
    if not month_value:
        return _month_start(timezone.localdate())
    try:
        parsed = datetime.strptime(str(month_value), "%Y-%m")
    except (TypeError, ValueError) as exc:
        raise ValidationError("month must be in YYYY-MM format.") from exc
    return date(parsed.year, parsed.month, 1)


def _period_is_locked(organization, entry_date):
    return AccountingPeriod.objects.filter(
        organization=organization,
        is_locked=True,
        period_start__lte=entry_date,
        period_end__gte=entry_date,
    ).exists()


def _resolve_account(organization, candidates):
    for account_code, account_name in candidates:
        account = AccountingCategory.objects.filter(
            Q(organization=organization) | Q(organization__isnull=True),
            is_active=True,
            account_code=account_code,
        ).first()
        if account:
            return account
        account = AccountingCategory.objects.filter(
            Q(organization=organization) | Q(organization__isnull=True),
            is_active=True,
            name=account_name,
        ).first()
        if account:
            return account
    return None


def _charge_key(lease_id, month_start):
    return f"rent_{lease_id}_{month_start.year}_{month_start.month:02d}"


def _late_fee_key(lease_id, month_start):
    return f"late_fee_{lease_id}_{month_start.year}_{month_start.month:02d}"


def _lease_identity(lease):
    property_name = (
        lease.unit.property.name
        if lease.unit and lease.unit.property
        else "Unknown Property"
    )
    unit_number = lease.unit.unit_number if lease.unit else "N/A"
    tenant_name = (
        f"{lease.tenant.first_name} {lease.tenant.last_name}".strip()
        if lease.tenant
        else "Unknown Tenant"
    )
    return property_name, unit_number, tenant_name


def _rent_charge_exists(organization, lease, month_start, charge_key):
    return JournalEntry.objects.filter(
        organization=organization,
        source_type="rent_charge",
    ).filter(
        Q(source_id=lease.id, entry_date__year=month_start.year, entry_date__month=month_start.month)
        | Q(memo__icontains=charge_key)
    ).exists()


def _late_fee_exists(organization, lease, late_fee_key):
    return JournalEntry.objects.filter(
        organization=organization,
        source_type="late_fee",
    ).filter(
        Q(source_id=lease.id, memo__icontains=late_fee_key)
    ).exists()


def _create_posted_entry(
    organization,
    entry_date,
    memo,
    source_type,
    source_id,
    debit_account,
    credit_account,
    amount,
    lease,
    user=None,
):
    with db_transaction.atomic():
        entry = JournalEntry.objects.create(
            organization=organization,
            entry_date=entry_date,
            memo=memo[:500],
            status=JournalEntry.STATUS_POSTED,
            source_type=source_type,
            source_id=source_id,
            property=lease.unit.property if lease.unit and lease.unit.property else None,
            created_by=user,
            posted_at=timezone.now(),
        )
        JournalEntryLine.objects.bulk_create(
            [
                JournalEntryLine(
                    journal_entry=entry,
                    organization=organization,
                    account=debit_account,
                    debit_amount=amount,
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
                    account=credit_account,
                    debit_amount=Decimal("0.00"),
                    credit_amount=amount,
                    description=memo[:300],
                    property=lease.unit.property if lease.unit and lease.unit.property else None,
                    unit=lease.unit if lease.unit else None,
                    tenant=lease.tenant if lease.tenant else None,
                    lease=lease,
                ),
            ]
        )
    return entry


def _create_ledger_entry(lease, organization, entry_type, description, amount, entry_date):
    RentLedgerEntry.objects.create(
        lease=lease,
        organization=organization,
        entry_type=entry_type,
        description=description[:255],
        amount=amount,
        balance=Decimal("0.00"),
        date=entry_date,
    )


def _calculate_late_fee(rule, base_amount):
    base_amount = _to_decimal(base_amount)
    if base_amount <= Decimal("0.00"):
        return Decimal("0.00")
    if rule.fee_type == LateFeeRule.TYPE_FLAT:
        amount = _to_decimal(rule.amount)
    else:
        amount = (base_amount * _to_decimal(rule.amount)) / Decimal("100")
    if rule.max_fee is not None:
        amount = min(amount, _to_decimal(rule.max_fee))
    return amount.quantize(Decimal("0.01"))


def _prorate_rent(monthly_rent, lease_start, lease_end, month_start, month_end):
    days_in_month = (month_end - month_start).days + 1
    charge_start = max(lease_start, month_start) if lease_start else month_start
    charge_end = min(lease_end, month_end) if lease_end else month_end
    chargeable_days = (charge_end - charge_start).days + 1

    if chargeable_days <= 0:
        return Decimal("0.00"), False, 0, days_in_month

    if chargeable_days >= days_in_month:
        return _to_decimal(monthly_rent).quantize(Decimal("0.01")), False, days_in_month, days_in_month

    daily_rate = _to_decimal(monthly_rent) / Decimal(str(days_in_month))
    prorated = (daily_rate * Decimal(str(chargeable_days))).quantize(Decimal("0.01"))
    return prorated, True, chargeable_days, days_in_month


def generate_rent_charges_for_organization(
    organization,
    month=None,
    dry_run=False,
    user=None,
):
    month_start = _parse_month(month)
    month_end = _month_end(month_start)
    month_label = month_start.strftime("%B %Y")
    previous_month_start = _previous_month_start(month_start)
    previous_month_label = previous_month_start.strftime("%B %Y")
    previous_month_end = _month_end(previous_month_start)

    if _period_is_locked(organization, month_start):
        raise ValidationError("Cannot generate rent charges in a locked accounting period.")

    seed_chart_of_accounts(organization)

    ar_account = _resolve_account(organization, AR_ACCOUNT_CANDIDATES)
    rental_income_account = _resolve_account(organization, RENT_INCOME_ACCOUNT_CANDIDATES)
    late_fee_income_account = _resolve_account(organization, LATE_FEE_INCOME_ACCOUNT_CANDIDATES)
    if not ar_account or not rental_income_account:
        raise ValidationError(
            "Required accounts not found. Ensure Accounts Receivable (1100/1200) and Rental Income (4100) exist."
        )

    leases = list(
        Lease.objects.filter(
            organization=organization,
            is_active=True,
            monthly_rent__gt=0,
        ).select_related("tenant", "unit", "unit__property")
    )

    charges = []
    generated = 0
    skipped = 0
    total_amount = Decimal("0.00")
    touched_lease_ids = set()

    for lease in leases:
        rent_amount = _to_decimal(lease.monthly_rent).quantize(Decimal("0.01"))
        property_name, unit_number, tenant_name = _lease_identity(lease)
        charge_key = _charge_key(lease.id, month_start)
        charge_description = f"{month_label} Rent"
        detail = {
            "lease_id": lease.id,
            "tenant_id": lease.tenant_id,
            "tenant_name": tenant_name,
            "property": property_name,
            "unit": unit_number,
            "month": month_start.strftime("%Y-%m"),
            "amount": _to_money_number(rent_amount),
            "charge_key": charge_key,
        }

        lease_start = lease.start_date
        lease_end = lease.end_date

        # Skip if lease hasn't started yet
        if lease_start and lease_start > month_end:
            skipped += 1
            detail["status"] = "skipped_not_started"
            charges.append(detail)
            continue

        # Skip if lease ended before this month
        if lease_end and lease_end < month_start:
            skipped += 1
            detail["status"] = "skipped_ended"
            charges.append(detail)
            continue

        # --- Pro-ration for partial months ---
        charge_amount, is_prorated, chargeable_days, days_in_month = _prorate_rent(
            rent_amount, lease_start, lease_end, month_start, month_end
        )
        if charge_amount <= Decimal("0.00"):
            skipped += 1
            detail["status"] = "skipped_zero_prorated"
            detail["amount"] = _to_money_number(Decimal("0.00"))
            charges.append(detail)
            continue

        if is_prorated:
            detail["is_prorated"] = True
            detail["chargeable_days"] = chargeable_days
            detail["days_in_month"] = days_in_month
            detail["original_rent"] = _to_money_number(rent_amount)

        rent_amount = charge_amount
        detail["amount"] = _to_money_number(rent_amount)

        if _rent_charge_exists(organization, lease, month_start, charge_key):
            skipped += 1
            detail["status"] = "skipped_already_generated"
            charges.append(detail)
            continue

        memo = (
            f"Monthly rent - {property_name} Unit {unit_number} - {month_label} "
            f"[lease:{lease.id}] [charge_key:{charge_key}]"
        )
        detail["status"] = "would_generate" if dry_run else "generated"

        if not dry_run:
            with db_transaction.atomic():
                entry = _create_posted_entry(
                    organization=organization,
                    entry_date=month_start,
                    memo=memo,
                    source_type="rent_charge",
                    source_id=lease.id,
                    debit_account=ar_account,
                    credit_account=rental_income_account,
                    amount=rent_amount,
                    lease=lease,
                    user=user,
                )
                _create_ledger_entry(
                    lease=lease,
                    organization=organization,
                    entry_type=RentLedgerEntry.TYPE_CHARGE,
                    description=charge_description,
                    amount=rent_amount,
                    entry_date=month_start,
                )
            detail["journal_entry_id"] = entry.id
            touched_lease_ids.add(lease.id)

        generated += 1
        total_amount += rent_amount
        charges.append(detail)

    late_fees = []
    late_fees_created = 0
    late_fees_total = Decimal("0.00")
    late_fee_rule = (
        LateFeeRule.objects.filter(organization=organization, is_active=True)
        .order_by("-created_at")
        .first()
    )
    if late_fee_rule and late_fee_income_account:
        previous_charge_totals = dict(
            JournalEntryLine.objects.filter(
                journal_entry__organization=organization,
                journal_entry__source_type="rent_charge",
                journal_entry__entry_date__gte=previous_month_start,
                journal_entry__entry_date__lte=previous_month_end,
                lease_id__isnull=False,
                debit_amount__gt=0,
            )
            .values("lease_id")
            .annotate(total=Sum("debit_amount"))
            .values_list("lease_id", "total")
        )

        if previous_charge_totals:
            paid_by_lease = dict(
                Payment.objects.filter(
                    organization=organization,
                    status=Payment.STATUS_COMPLETED,
                    lease_id__in=list(previous_charge_totals.keys()),
                    payment_date__gte=previous_month_start,
                    payment_date__lt=month_start,
                )
                .values("lease_id")
                .annotate(total=Sum("amount"))
                .values_list("lease_id", "total")
            )
            lease_lookup = {lease.id: lease for lease in leases}

            for lease_id, charged_amount in previous_charge_totals.items():
                lease = lease_lookup.get(lease_id)
                if not lease:
                    continue
                charged_amount = _to_decimal(charged_amount).quantize(Decimal("0.01"))
                paid_amount = _to_decimal(paid_by_lease.get(lease_id)).quantize(Decimal("0.01"))
                if paid_amount >= charged_amount:
                    continue

                outstanding_amount = (charged_amount - paid_amount).quantize(Decimal("0.01"))
                late_fee_amount = _calculate_late_fee(late_fee_rule, outstanding_amount)
                if late_fee_amount <= Decimal("0.00"):
                    continue

                property_name, unit_number, tenant_name = _lease_identity(lease)
                late_fee_key = _late_fee_key(lease.id, previous_month_start)
                detail = {
                    "lease_id": lease.id,
                    "tenant_id": lease.tenant_id,
                    "tenant_name": tenant_name,
                    "property": property_name,
                    "unit": unit_number,
                    "charge_month": previous_month_start.strftime("%Y-%m"),
                    "charged_amount": _to_money_number(charged_amount),
                    "paid_amount": _to_money_number(paid_amount),
                    "outstanding_amount": _to_money_number(outstanding_amount),
                    "late_fee_amount": _to_money_number(late_fee_amount),
                    "late_fee_key": late_fee_key,
                }

                if _late_fee_exists(organization, lease, late_fee_key):
                    detail["status"] = "skipped_already_generated"
                    late_fees.append(detail)
                    continue

                memo = (
                    f"Late fee - {property_name} Unit {unit_number} - {previous_month_label} "
                    f"[lease:{lease.id}] [charge_key:{late_fee_key}]"
                )
                detail["status"] = "would_generate" if dry_run else "generated"

                if not dry_run:
                    with db_transaction.atomic():
                        entry = _create_posted_entry(
                            organization=organization,
                            entry_date=month_start,
                            memo=memo,
                            source_type="late_fee",
                            source_id=lease.id,
                            debit_account=ar_account,
                            credit_account=late_fee_income_account,
                            amount=late_fee_amount,
                            lease=lease,
                            user=user,
                        )
                        _create_ledger_entry(
                            lease=lease,
                            organization=organization,
                            entry_type=RentLedgerEntry.TYPE_LATE_FEE,
                            description=f"{previous_month_label} Late Fee",
                            amount=late_fee_amount,
                            entry_date=month_start,
                        )
                    detail["journal_entry_id"] = entry.id
                    touched_lease_ids.add(lease.id)

                late_fees_created += 1
                late_fees_total += late_fee_amount
                late_fees.append(detail)

    if not dry_run and touched_lease_ids:
        for lease_id in sorted(touched_lease_ids):
            recalculate_lease_balances(lease_id)

    return {
        "month": month_start.strftime("%Y-%m"),
        "month_label": month_label,
        "dry_run": bool(dry_run),
        "generated": generated,
        "skipped": skipped,
        "total_amount": _to_money_number(total_amount),
        "charges": charges,
        "late_fees_created": late_fees_created,
        "late_fees_total": _to_money_number(late_fees_total),
        "late_fees": late_fees,
        "charges_created": generated,
    }
