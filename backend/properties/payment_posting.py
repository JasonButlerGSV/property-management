from decimal import Decimal
import logging

from django.db import transaction as db_transaction
from django.db.models import Q
from django.utils import timezone

from .accounting_periods import ensure_period_open
from .models import AccountingCategory, JournalEntry, JournalEntryLine, Payment, RentLedgerEntry, Transaction


logger = logging.getLogger(__name__)


def _resolve_chart_account(organization, account_code=None, account_name=None):
    if organization is None:
        return None

    if account_code:
        account_code = str(account_code).strip()
        account = AccountingCategory.objects.filter(
            organization=organization,
            account_code=account_code,
            is_active=True,
        ).first()
        if account:
            return account
        account = AccountingCategory.objects.filter(
            organization__isnull=True,
            account_code=account_code,
            is_active=True,
        ).first()
        if account:
            return account

    if account_name:
        account_name = str(account_name).strip()
        account = AccountingCategory.objects.filter(
            organization=organization,
            name=account_name,
            is_active=True,
        ).first()
        if account:
            return account
        account = AccountingCategory.objects.filter(
            organization__isnull=True,
            name=account_name,
            is_active=True,
        ).first()
        if account:
            return account

    return None


def _get_rent_income_category(organization):
    if organization:
        category = AccountingCategory.objects.filter(
            organization=organization,
            name="Rent Income",
            category_type=AccountingCategory.TYPE_INCOME,
        ).first()
        if category:
            return category

    return AccountingCategory.objects.filter(
        name="Rent Income",
        category_type=AccountingCategory.TYPE_INCOME,
        organization__isnull=True,
    ).first()


def _recalculate_lease_balances(lease_id):
    if not lease_id:
        return

    running = Decimal("0.00")
    entries = RentLedgerEntry.objects.filter(lease_id=lease_id).order_by("date", "created_at", "id")
    for entry in entries:
        running += entry.amount
        if entry.balance != running:
            entry.balance = running
            entry.save(update_fields=["balance"])


def _ensure_payment_ledger_entry(payment):
    if RentLedgerEntry.objects.filter(payment=payment).exists():
        return

    if not payment.lease:
        return

    RentLedgerEntry.objects.create(
        lease=payment.lease,
        organization=payment.lease.organization,
        entry_type=RentLedgerEntry.TYPE_PAYMENT,
        description="Payment Received",
        amount=-abs(payment.amount),
        balance=Decimal("0.00"),
        payment=payment,
        date=payment.payment_date,
    )


def post_payment(payment, *, skip_if_posted=True, force_lease_recalc=True):
    if payment is None or payment.status != Payment.STATUS_COMPLETED:
        return
    if not payment.pk or not payment.lease_id or not payment.organization_id:
        return

    try:
        lease = payment.lease
    except Exception:
        lease = None
    if not lease:
        return

    # Locked accounting periods must block posting attempts even when this payment
    # has already been posted previously.
    ensure_period_open(payment.organization, payment.payment_date)

    _ensure_payment_ledger_entry(payment)

    source_type = "payment"
    existing_je = (
        JournalEntry.objects.filter(source_type=source_type, source_id=payment.id).first()
        if skip_if_posted
        else None
    )
    if existing_je and skip_if_posted:
        if force_lease_recalc:
            _recalculate_lease_balances(payment.lease_id)
        return

    transaction = Transaction.objects.filter(payment=payment).select_related("journal_entry").first()
    if not transaction:
        category = _get_rent_income_category(payment.organization)
        transaction = Transaction.objects.create(
            organization=payment.organization,
            transaction_type=Transaction.TYPE_INCOME,
            category=category,
            amount=payment.amount,
            date=payment.payment_date,
            description=f"Rent payment for lease {payment.lease_id}",
            property=lease.unit.property if lease.unit else None,
            unit=lease.unit,
            tenant=lease.tenant,
            payment=payment,
        )

    if existing_je:
        if transaction.journal_entry_id != existing_je.id:
            transaction.journal_entry = existing_je
            transaction.save(update_fields=["journal_entry"])
        if force_lease_recalc:
            _recalculate_lease_balances(payment.lease_id)
        return

    cash_account = _resolve_chart_account(payment.organization, "1020", "Cash")
    ar_account = _resolve_chart_account(payment.organization, "1100", "Accounts Receivable")
    if not cash_account or not ar_account:
        logger.warning("Unable to post payment JE for payment=%s; missing AR/Cash accounts.", payment.id)
        if force_lease_recalc:
            _recalculate_lease_balances(payment.lease_id)
        return

    unit = lease.unit
    property_obj = unit.property if unit else None
    tenant = lease.tenant
    memo = transaction.description

    with db_transaction.atomic():
        if JournalEntry.objects.filter(source_type=source_type, source_id=payment.id).exists():
            if force_lease_recalc:
                _recalculate_lease_balances(payment.lease_id)
            return

        journal_entry = JournalEntry.objects.create(
            organization=payment.organization,
            entry_date=payment.payment_date,
            memo=memo,
            status=JournalEntry.STATUS_POSTED,
            source_type=source_type,
            source_id=payment.id,
            property=property_obj,
            created_by=None,
            posted_at=timezone.now(),
        )

        JournalEntryLine.objects.bulk_create(
            [
                JournalEntryLine(
                    journal_entry=journal_entry,
                    organization=payment.organization,
                    account=cash_account,
                    debit_amount=payment.amount,
                    credit_amount=Decimal("0.00"),
                    description=memo,
                    property=property_obj,
                    unit=unit,
                    tenant=tenant,
                    lease=lease,
                ),
                JournalEntryLine(
                    journal_entry=journal_entry,
                    organization=payment.organization,
                    account=ar_account,
                    debit_amount=Decimal("0.00"),
                    credit_amount=payment.amount,
                    description=memo,
                    property=property_obj,
                    unit=unit,
                    tenant=tenant,
                    lease=lease,
                ),
            ]
        )

        transaction.journal_entry = journal_entry
        transaction.save(update_fields=["journal_entry"])

    if force_lease_recalc:
        _recalculate_lease_balances(payment.lease_id)
