from calendar import monthrange
from datetime import date
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import transaction as db_transaction

from .models import LeaseEscalationRule, LeaseRentHistory


_TWO_DECIMAL = Decimal("0.01")
_RATE_DECIMAL = Decimal("0.0001")


def _to_decimal(value):
    try:
        if isinstance(value, Decimal):
            return value
        return Decimal(str(value))
    except (TypeError, ValueError, ArithmeticError):
        raise ValidationError("Invalid decimal value.")


def _to_money(value):
    return _to_decimal(value).quantize(_TWO_DECIMAL)


def _to_rate(value):
    return _to_decimal(value).quantize(_RATE_DECIMAL)


def _coerce_date(value):
    if value is None:
        return None
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        try:
            return date.fromisoformat(value)
        except (TypeError, ValueError):
            raise ValidationError("Date values must be in YYYY-MM-DD format.")
    raise ValidationError("Invalid date value.")


def _coerce_periods(periods):
    try:
        periods_int = int(periods)
    except (TypeError, ValueError):
        raise ValidationError("periods must be an integer.")
    if periods_int < 1:
        raise ValidationError("periods must be at least 1.")
    return periods_int


def _add_months(source_date, months):
    if not isinstance(source_date, date):
        source_date = _coerce_date(source_date)
    if months is None:
        months = 0
    months = int(months)
    month_index = source_date.month - 1 + months
    year = source_date.year + (month_index // 12)
    month = (month_index % 12) + 1
    day = min(source_date.day, monthrange(year, month)[1])
    return date(year, month, day)


def evaluate_due_escalations(as_of_date=None):
    if as_of_date is None:
        from django.utils.timezone import localdate

        as_of_date = localdate()
    else:
        as_of_date = _coerce_date(as_of_date)

    return LeaseEscalationRule.objects.filter(
        is_active=True,
        next_run_date__lte=as_of_date,
    )


def _calc_next_rent(current_rent, escalation_rule):
    rent = _to_money(current_rent)
    value = _to_rate(escalation_rule.value)

    if escalation_rule.escalation_type == LeaseEscalationRule.ESCALATION_TYPE_FIXED_AMOUNT:
        return (rent + value).quantize(_TWO_DECIMAL)
    if escalation_rule.escalation_type in (
        LeaseEscalationRule.ESCALATION_TYPE_PERCENTAGE,
        LeaseEscalationRule.ESCALATION_TYPE_CPI,
    ):
        multiplier = (Decimal("1") + (value / Decimal("100")))
        return (rent * multiplier).quantize(_TWO_DECIMAL)

    raise ValidationError("Unsupported escalation type.")


def _next_effective_date(rule):
    if rule.next_run_date:
        return rule.next_run_date
    if rule.effective_date:
        return rule.effective_date
    raise ValidationError("Escalation rule is missing an effective date.")


def apply_escalation(rule, applied_by=None):
    if rule is None or not isinstance(rule, LeaseEscalationRule):
        raise ValidationError("A valid LeaseEscalationRule is required.")
    if not rule.lease_id:
        raise ValidationError("Escalation rule must be associated with a lease.")
    if not rule.organization_id:
        raise ValidationError("Escalation rule must be associated with an organization.")
    if not rule.is_active:
        raise ValidationError("This escalation rule is inactive.")

    effective_date = _next_effective_date(rule)
    if effective_date > date.today():
        latest_history = LeaseRentHistory.objects.filter(
            lease=rule.lease,
            escalation_rule=rule,
        ).order_by("-effective_date", "-applied_at").first()
        if latest_history:
            return latest_history

    existing = LeaseRentHistory.objects.filter(
        lease=rule.lease,
        escalation_rule=rule,
        effective_date=effective_date,
    ).first()
    if existing:
        return existing

    lease = rule.lease
    if lease is None:
        raise ValidationError("Escalation rule must be associated with a valid lease.")
    if lease.organization_id != rule.organization_id:
        raise ValidationError("Escalation rule lease must belong to the same organization.")

    previous_rent = _to_money(lease.monthly_rent)
    new_rent = _calc_next_rent(previous_rent, rule)
    change_amount = (new_rent - previous_rent).quantize(_TWO_DECIMAL)
    next_run_date = _add_months(effective_date, rule.frequency_months)

    with db_transaction.atomic():
        history = LeaseRentHistory.objects.create(
            lease=lease,
            organization=rule.organization,
            previous_rent=previous_rent,
            new_rent=new_rent,
            change_amount=change_amount,
            change_reason=LeaseRentHistory.CHANGE_REASON_ESCALATION,
            effective_date=effective_date,
            escalation_rule=rule,
            applied_by=applied_by,
        )

        lease.monthly_rent = new_rent
        lease.save(update_fields=["monthly_rent"])

        rule.next_run_date = next_run_date
        if (
            rule.end_date
            and rule.next_run_date > rule.end_date
        ) or (lease.end_date and rule.next_run_date > lease.end_date):
            rule.is_active = False
        rule.save(update_fields=["next_run_date", "is_active"])

    return history


def preview_escalation_schedule(rule, periods=12):
    if rule is None or not isinstance(rule, LeaseEscalationRule):
        raise ValidationError("A valid LeaseEscalationRule is required.")

    periods = _coerce_periods(periods)
    lease = rule.lease
    if lease is None:
        raise ValidationError("Escalation rule must be associated with a valid lease.")

    effective_date = _next_effective_date(rule)
    cursor_date = effective_date
    projected_rent = _to_money(lease.monthly_rent)

    schedule = []
    for _ in range(periods):
        next_rent = _calc_next_rent(projected_rent, rule)
        increase_amount = (next_rent - projected_rent).quantize(_TWO_DECIMAL)
        schedule.append(
            {
                "effective_date": cursor_date.isoformat(),
                "projected_rent": str(next_rent),
                "increase_amount": str(increase_amount),
            }
        )
        projected_rent = next_rent
        cursor_date = _add_months(cursor_date, rule.frequency_months)
        if rule.end_date and cursor_date > rule.end_date:
            break

    return schedule
