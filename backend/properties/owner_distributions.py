from datetime import date
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import transaction as db_transaction
from django.db.models import DecimalField, ExpressionWrapper, F, Sum
from django.db.models.functions import Coalesce, Abs
from django.utils import timezone

from .accounting_periods import ensure_period_open
from .models import AccountingCategory, JournalEntry, OwnerDistribution


def _to_decimal(value):
    if value in (None, ""):
        return Decimal("0.00")
    try:
        return Decimal(str(value)).quantize(Decimal("0.01"))
    except (ArithmeticError, TypeError, ValueError):
        raise ValidationError("Invalid decimal value.")


def _coerce_date(value):
    if isinstance(value, date):
        return value
    if value in (None, ""):
        return None
    if isinstance(value, str):
        try:
            return date.fromisoformat(value)
        except (TypeError, ValueError):
            raise ValidationError("posting_date must be in YYYY-MM-DD format.")
    raise ValidationError("posting_date must be a valid date.")


def compute_distributable(organization, property, period_start, period_end):
    if not organization:
        raise ValidationError("organization is required.")
    if not property:
        raise ValidationError("property is required.")
    if not period_start:
        raise ValidationError("period_start is required.")
    if not period_end:
        raise ValidationError("period_end is required.")
    if period_end < period_start:
        raise ValidationError("period_end must be on or after period_start.")

    from .accounting_views import _posted_line_queryset

    posted_lines = _posted_line_queryset(
        organization=organization,
        property_id=property.id,
        date_from=period_start,
        date_to=period_end,
    )
    revenue_expr = ExpressionWrapper(
        Abs(F("debit_amount") - F("credit_amount")),
        output_field=DecimalField(max_digits=14, decimal_places=2),
    )
    expense_expr = ExpressionWrapper(
        Abs(F("debit_amount") - F("credit_amount")),
        output_field=DecimalField(max_digits=14, decimal_places=2),
    )
    zero = Decimal("0.00")

    gross_income = _to_decimal(
        posted_lines.filter(
            account__account_type=AccountingCategory.ACCOUNT_TYPE_REVENUE
        )
        .exclude(journal_entry__source_type="management_fee")
        .exclude(account__account_code="4200")
        .aggregate(total=Coalesce(Sum(revenue_expr), zero))["total"]
    )
    total_expenses = _to_decimal(
        posted_lines.filter(
            account__account_type=AccountingCategory.ACCOUNT_TYPE_EXPENSE
        )
        .exclude(journal_entry__source_type="management_fee")
        .aggregate(total=Coalesce(Sum(expense_expr), zero))["total"]
    ) + _to_decimal(
        posted_lines.filter(
            account__account_type=AccountingCategory.ACCOUNT_TYPE_EXPENSE,
            journal_entry__source_type="management_fee",
        )
        .aggregate(total=Coalesce(Sum(expense_expr), zero))["total"]
    )
    management_fees = _to_decimal(
        posted_lines.filter(
            account__account_type=AccountingCategory.ACCOUNT_TYPE_EXPENSE,
            journal_entry__source_type="management_fee",
        )
        .aggregate(total=Coalesce(Sum(expense_expr), zero))["total"]
    )
    reserve_holdback = Decimal("0.00")
    distributable_amount = gross_income - total_expenses - reserve_holdback

    return {
        "gross_income": gross_income,
        "total_expenses": total_expenses,
        "management_fees": management_fees,
        "reserve_holdback": reserve_holdback,
        "distributable_amount": distributable_amount,
    }


def create_distribution(organization, property, period_start, period_end, amount=None, method=OwnerDistribution.METHOD_CHECK):
    components = compute_distributable(organization, property, period_start, period_end)
    if amount is None:
        distribution_amount = _to_decimal(components["distributable_amount"])
    else:
        distribution_amount = _to_decimal(amount)

    return OwnerDistribution.objects.create(
        organization=organization,
        property=property,
        period_start=period_start,
        period_end=period_end,
        gross_income=components["gross_income"],
        total_expenses=components["total_expenses"],
        management_fees=components["management_fees"],
        reserve_holdback=components["reserve_holdback"],
        distributable_amount=components["distributable_amount"],
        distribution_amount=distribution_amount,
        method=method,
        status=OwnerDistribution.STATUS_DRAFT,
    )


def post_distribution(distribution, posting_date=None):
    if not distribution:
        raise ValidationError("distribution is required.")

    if distribution.journal_entry_id:
        return distribution

    if distribution.status != OwnerDistribution.STATUS_DRAFT:
        raise ValidationError("Only draft distributions can be posted.")

    distribution_amount = _to_decimal(distribution.distribution_amount)
    if distribution_amount <= Decimal("0.00"):
        raise ValidationError("Distribution amount must be greater than zero.")

    if posting_date is None:
        posting_date = timezone.now().date()
    else:
        posting_date = _coerce_date(posting_date)
    ensure_period_open(distribution.organization, posting_date)

    from .accounting_views import _create_posted_journal_entry, _cash_account_for_organization, _get_owner_draws_account

    draws_account = _get_owner_draws_account(distribution.organization)
    if not draws_account:
        raise ValidationError("Unable to resolve owner draws account.")

    cash_account = _cash_account_for_organization(distribution.organization)
    if not cash_account:
        raise ValidationError("Unable to resolve cash account.")

    with db_transaction.atomic():
        journal_entry = _create_posted_journal_entry(
            organization=distribution.organization,
            entry_date=posting_date,
            memo=f"Owner distribution #{distribution.id}",
            lines=[
                {
                    "account_id": draws_account.id,
                    "debit_amount": distribution_amount,
                    "credit_amount": Decimal("0.00"),
                    "property_id": distribution.property_id,
                },
                {
                    "account_id": cash_account.id,
                    "debit_amount": Decimal("0.00"),
                    "credit_amount": distribution_amount,
                    "property_id": distribution.property_id,
                },
            ],
            user=None,
            source_type="owner_distribution",
            source_id=distribution.id,
            status=JournalEntry.STATUS_POSTED,
        )

        distribution.status = OwnerDistribution.STATUS_PAID
        distribution.journal_entry = journal_entry
        distribution.paid_date = posting_date
        distribution.save(update_fields=["status", "journal_entry", "paid_date", "updated_at"])

    return distribution


def cancel_distribution(distribution):
    if not distribution:
        raise ValidationError("distribution is required.")

    if distribution.status == OwnerDistribution.STATUS_CANCELLED:
        return distribution

    if distribution.status not in {
        OwnerDistribution.STATUS_DRAFT,
        OwnerDistribution.STATUS_PAID,
    }:
        raise ValidationError("Only draft or paid distributions can be cancelled.")

    if distribution.status == OwnerDistribution.STATUS_DRAFT:
        distribution.status = OwnerDistribution.STATUS_CANCELLED
        distribution.save(update_fields=["status", "updated_at"])
        return distribution

    reversal = None
    if distribution.journal_entry_id:
        reversal = JournalEntry.objects.filter(
            source_type="owner_distribution_reversal",
            source_id=distribution.id,
        ).first()
        if not reversal:
            reverse_date = distribution.paid_date or timezone.now().date()
            ensure_period_open(distribution.organization, reverse_date)

            from .accounting_views import _create_posted_journal_entry, _cash_account_for_organization, _get_owner_draws_account

            draws_account = _get_owner_draws_account(distribution.organization)
            if not draws_account:
                raise ValidationError("Unable to resolve owner draws account.")

            cash_account = _cash_account_for_organization(distribution.organization)
            if not cash_account:
                raise ValidationError("Unable to resolve cash account.")

            distribution_amount = _to_decimal(distribution.distribution_amount)
            if distribution_amount > Decimal("0.00"):
                reversal = _create_posted_journal_entry(
                    organization=distribution.organization,
                    entry_date=reverse_date,
                    memo=f"Reversal: distribution #{distribution.id}",
                    lines=[
                        {
                            "account_id": cash_account.id,
                            "debit_amount": distribution_amount,
                            "credit_amount": Decimal("0.00"),
                            "property_id": distribution.property_id,
                        },
                        {
                            "account_id": draws_account.id,
                            "debit_amount": Decimal("0.00"),
                            "credit_amount": distribution_amount,
                            "property_id": distribution.property_id,
                        },
                    ],
                    user=None,
                    source_type="owner_distribution_reversal",
                    source_id=distribution.id,
                    status=JournalEntry.STATUS_POSTED,
                )

    distribution.status = OwnerDistribution.STATUS_CANCELLED
    distribution.save(update_fields=["status", "updated_at"])
    return distribution
