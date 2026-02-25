from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db.models import Sum
from django.utils import timezone

from .models import AccountingPeriod, JournalEntryLine


class PeriodLockedError(ValidationError):
    pass


def _period_is_locked(organization, entry_date):
    if not organization or not entry_date:
        return False

    return AccountingPeriod.objects.filter(
        organization=organization,
        is_locked=True,
        period_start__lte=entry_date,
        period_end__gte=entry_date,
    ).exists()


def _to_decimal(value):
    if value is None:
        return Decimal("0.00")
    if isinstance(value, Decimal):
        return value.quantize(Decimal("0.01"))
    try:
        return Decimal(str(value)).quantize(Decimal("0.01"))
    except (TypeError, ValueError, ArithmeticError):
        return Decimal("0.00")


def ensure_period_open(organization, entry_date):
    if _period_is_locked(organization, entry_date):
        raise PeriodLockedError("Cannot post or edit entries in a locked period.")


def close_period(organization, period, requested_by=None):
    if period is None:
        raise ValidationError("Period is required.")
    if organization is None or period.organization_id != organization.id:
        raise ValidationError("Period does not belong to the organization.")

    totals = JournalEntryLine.objects.filter(
        journal_entry__organization=period.organization,
        journal_entry__entry_date__gte=period.period_start,
        journal_entry__entry_date__lte=period.period_end,
    ).aggregate(
        total_debits=Sum("debit_amount"),
        total_credits=Sum("credit_amount"),
    )
    total_debits = _to_decimal(totals.get("total_debits"))
    total_credits = _to_decimal(totals.get("total_credits"))
    delta = (total_debits - total_credits).quantize(Decimal("0.01"))

    snapshot = {
        "period_id": period.id,
        "period_start": str(period.period_start),
        "period_end": str(period.period_end),
        "total_debits": str(total_debits),
        "total_credits": str(total_credits),
        "delta": str(delta),
        "is_balanced": delta == Decimal("0.00"),
        "checked_at": timezone.now().isoformat(),
        "checked_by": requested_by.id if requested_by else None,
    }

    period.close_snapshot = snapshot
    period.is_locked = True
    period.locked_by = requested_by
    period.locked_at = timezone.now()
    period.save(update_fields=["close_snapshot", "is_locked", "locked_by", "locked_at"])

    return {
        "period": period,
        "snapshot": snapshot,
        "warning": delta != Decimal("0.00"),
        "delta": delta,
        "is_balanced": delta == Decimal("0.00"),
    }
