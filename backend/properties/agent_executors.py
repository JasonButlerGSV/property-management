from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
import logging
import uuid

from django.core.files.base import ContentFile
from django.db import transaction as db_transaction
from django.db.models import Q
from django.utils import timezone

from .models import (
    AccountingCategory,
    JournalEntry,
    JournalEntryLine,
    Lease,
    MaintenanceRequest,
    LateFeeRule,
    Notification,
    RentLedgerEntry,
    ScreeningRequest,
    RentalApplication,
    Tenant,
    Unit,
    UserProfile,
    Vendor,
    WorkOrder,
    Document,
)
from .signals import recalculate_lease_balances
from .utils import generate_lease_document
from .emails import send_lease_signing_request, send_screening_consent_request, send_application_status_update

logger = logging.getLogger(__name__)


def _to_decimal(value, default=None):
    if value is None:
        return default
    try:
        return Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return default


def _to_int(value, default=None):
    if value is None:
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _to_date(value, default=None):
    if value is None:
        return default

    if isinstance(value, date):
        return value

    if isinstance(value, datetime):
        return value.date()

    if isinstance(value, str):
        normalized = value.strip()
        if not normalized:
            return default
        for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%m/%d/%y", "%Y/%m/%d"):
            try:
                return datetime.strptime(normalized, fmt).date()
            except ValueError:
                continue

    return default


def _clean_text(value, default=""):
    if value is None:
        return default
    text = str(value).strip()
    return text if text else default


def _normalize_status(value):
    return _clean_text(value).lower().replace("-", "_").replace(" ", "_")


def _to_month_bounds(value):
    if not value:
        return None
    current = value
    if isinstance(current, datetime):
        current = current.date()

    first = current.replace(day=1)
    if current.month == 12:
        next_month = date(current.year + 1, 1, 1)
    else:
        next_month = date(current.year, current.month + 1, 1)
    last = next_month - timedelta(days=1)
    return first, last


def _to_name(value, default="Unknown"):
    if value is None:
        return default
    value = str(value).strip()
    return value if value else default


def _generate_screening_token():
    token = uuid.uuid4().hex
    while ScreeningRequest.objects.filter(consent_token=token).exists():
        token = uuid.uuid4().hex
    return token


def _tenant_name(tenant):
    if not tenant:
        return "Unknown tenant"
    return f"{tenant.first_name or ''} {tenant.last_name or ''}".strip() or _clean_text(getattr(tenant, "email", "tenant"))


def _tenant_user(tenant):
    if not tenant:
        return None
    profile = UserProfile.objects.filter(tenant=tenant).select_related("user").first()
    return profile.user if profile else None


def _landlord_user(organization):
    if not organization:
        return None
    return getattr(organization, "owner", None)


def _notify_user(organization, recipient, title, message, notification_type=Notification.TYPE_GENERAL, link=""):
    if not recipient:
        return None

    notification = Notification.objects.create(
        recipient=recipient,
        organization=organization,
        title=_clean_text(title, "Notification"),
        message=_clean_text(message, ""),
        notification_type=notification_type,
        link=_clean_text(link),
    )
    return notification.id


def _resolve_organization(task):
    return getattr(task, "organization", None)


def _get_action_details(task):
    details = task.proposed_action
    return details if isinstance(details, dict) else {}


def _resolve_tenant(task, details):
    related_type = _normalize_status(getattr(task, "related_object_type", ""))
    related_id = _to_int(getattr(task, "related_object_id", None))
    organization = _resolve_organization(task)

    if related_type in {"tenant"} and related_id:
        tenant = Tenant.objects.filter(organization=organization, id=related_id).first()
        if tenant:
            return tenant

    tenant_id = _to_int(details.get("tenant_id"))
    if tenant_id:
        tenant = Tenant.objects.filter(organization=organization, id=tenant_id).first()
        if tenant:
            return tenant

    tenant_email = _clean_text(details.get("tenant_email"))
    tenant_name = _clean_text(details.get("tenant_name"))
    qs = Tenant.objects.filter(organization=organization)
    if tenant_email:
        qs = qs.filter(email__iexact=tenant_email)
    if tenant_name:
        names = tenant_name.split()
        if len(names) >= 2:
            qs = qs.filter(first_name__iexact=names[0], last_name__iexact=" ".join(names[1:]))
        else:
            qs = qs.filter(first_name__iexact=tenant_name)
    return qs.first()


def _resolve_lease(task, details, tenant=None):
    related_type = _normalize_status(getattr(task, "related_object_type", ""))
    related_id = _to_int(getattr(task, "related_object_id", None))
    organization = _resolve_organization(task)

    if related_type in {"lease"} and related_id:
        lease = Lease.objects.filter(organization=organization, id=related_id).first()
        if lease:
            return lease

    lease_id = _to_int(details.get("lease_id"))
    if lease_id:
        lease = Lease.objects.filter(organization=organization, id=lease_id).first()
        if lease:
            return lease

    if tenant:
        return Lease.objects.filter(organization=organization, tenant=tenant, is_active=True).order_by("-start_date").first()

    return None


def _resolve_maintenance_request(task, details):
    related_type = _normalize_status(getattr(task, "related_object_type", ""))
    related_id = _to_int(getattr(task, "related_object_id", None))
    organization = _resolve_organization(task)

    if related_type in {"maintenance", "maintenance_request", "maintenancerequest"} and related_id:
        request = MaintenanceRequest.objects.filter(organization=organization, id=related_id).first()
        if request:
            return request

    request_id = _to_int(details.get("request_id") or details.get("maintenance_request_id") or details.get("maintenance_id"))
    if request_id:
        request = MaintenanceRequest.objects.filter(organization=organization, id=request_id).first()
        if request:
            return request

    return None


def _resolve_unit(task, details):
    organization = _resolve_organization(task)
    unit_id = _to_int(details.get("unit_id") or details.get("unit"))
    if not unit_id:
        return None
    return Unit.objects.filter(id=unit_id, organization=organization).first()


def _resolve_rental_application(task, details):
    organization = _resolve_organization(task)
    application_id = _to_int(details.get("application_id") or details.get("application"))
    if not application_id:
        return None
    return RentalApplication.objects.filter(id=application_id, organization=organization).first()


def _resolve_vendor(task, details):
    organization = _resolve_organization(task)
    vendor_id = _to_int(details.get("vendor_id"))
    if not vendor_id:
        return None
    return Vendor.objects.filter(id=vendor_id, organization=organization).first()


def _latest_lease_balance(lease):
    if not lease:
        return Decimal("0.00"), None

    entry = (
        RentLedgerEntry.objects.filter(lease=lease)
        .order_by("-date", "-created_at", "-id")
        .first()
    )
    if not entry:
        return Decimal("0.00"), None
    return entry.balance or Decimal("0.00"), entry


def _send_screening_consent_email(screening, organization, landlord_user):
    token = screening.consent_token
    if not token:
        token = _generate_screening_token()
        screening.consent_token = token
        screening.save(update_fields=["consent_token", "updated_at"])

    link = f"/screening/consent/{token}"
    property_name = ""
    if screening.tenant:
        latest_lease = (
            Lease.objects.filter(
                tenant=screening.tenant,
                is_active=True,
                organization=organization,
            )
            .select_related("unit__property")
            .order_by("-start_date", "-created_at")
            .first()
        )
        if latest_lease and latest_lease.unit and latest_lease.unit.property:
            property_name = latest_lease.unit.property.name
    if not property_name and screening.tenant:
        property_name = _to_name(f"{screening.tenant.first_name} {screening.tenant.last_name}")

    tenant_name = (
        _to_name(f"{screening.tenant.first_name} {screening.tenant.last_name}")
        if screening.tenant
        else "Tenant"
    )
    tenant_email = screening.tenant_email or (screening.tenant.email if screening.tenant else None)
    if not tenant_email:
        raise ValueError("No tenant email available for screening consent.")
    send_screening_consent_request(
        tenant_email=tenant_email,
        property_name=property_name,
        tenant_name=tenant_name,
        landlord_name=_to_name(
            landlord_user.get_full_name() if landlord_user else None,
            _to_name(getattr(landlord_user, "username", ""), "Landlord"),
        ),
        consent_link=link,
    )
    return link


def _ensure_lease_document(lease, actor):
    content = generate_lease_document(lease)
    if lease.lease_document_id and lease.lease_document:
        document = lease.lease_document
        document.file.save(f"lease_{lease.id}.html", ContentFile(content.encode("utf-8")), save=True)
        document.name = f"Lease Agreement - Lease {lease.id}"
        document.file_size = len(content.encode("utf-8"))
        document.file_type = "html"
        document.save(update_fields=["name", "file_size", "file_type", "updated_at"])
    else:
        if not actor:
            raise ValueError("Missing actor for lease document upload.")
        document = Document.objects.create(
            name=f"Lease Agreement - Lease {lease.id}",
            file=ContentFile(content.encode("utf-8"), name=f"lease_{lease.id}.html"),
            organization=lease.organization,
            document_type=Document.TYPE_LEASE_AGREEMENT,
            uploaded_by=actor,
            property=lease.unit.property,
            unit=lease.unit,
            tenant=lease.tenant,
            lease=lease,
            description=f"Generated lease agreement for tenant {lease.tenant}",
            file_size=len(content.encode("utf-8")),
            file_type="html",
        )
        lease.lease_document = document
    lease.signature_status = Lease.SIGNATURE_DRAFT
    lease.save(update_fields=["lease_document", "signature_status", "updated_at"])
    return lease


def _resolve_late_fee_rule(organization):
    if not organization:
        return None

    return (
        LateFeeRule.objects.filter(organization=organization, is_active=True)
        .order_by("-created_at")
        .first()
    )


def _parse_late_fee_amount(rule, lease):
    if not rule or not lease:
        return None

    amount = _to_decimal(rule.amount, None)
    if amount is None:
        return None

    if _normalize_status(rule.fee_type) == "flat":
        return amount

    percentage = (lease.monthly_rent * amount) / Decimal("100") if amount is not None else None
    if percentage is None:
        return None

    if rule.max_fee:
        return min(percentage, _to_decimal(rule.max_fee))
    return percentage


def _resolve_late_fee_category(organization):
    if organization:
        category = AccountingCategory.objects.filter(
            organization=organization,
            account_code="2100",
            is_active=True,
        ).first()
        if category:
            return category

        category = AccountingCategory.objects.filter(
            organization=organization,
            name__iexact="Late Fees",
            category_type=AccountingCategory.CATEGORY_TYPE_CHOICES[1][0],
            is_active=True,
        ).first()
        if category:
            return category

        category = AccountingCategory.objects.filter(
            organization=organization,
            name__iexact="Late Fee",
            category_type=AccountingCategory.CATEGORY_TYPE_CHOICES[1][0],
            is_active=True,
        ).first()
        if category:
            return category

    return AccountingCategory.objects.filter(
        organization__isnull=True,
        name="Late Fees",
        category_type=AccountingCategory.CATEGORY_TYPE_CHOICES[1][0],
        is_active=True,
    ).first()


def _create_late_fee_entry(lease, amount, message):
    if not lease:
        return None

    date_for_entry = timezone.now().date()
    bounds = _to_month_bounds(date_for_entry)
    if bounds:
        month_start, month_end = bounds
        duplicate = RentLedgerEntry.objects.filter(
            lease=lease,
            entry_type=RentLedgerEntry.TYPE_LATE_FEE,
            date__gte=month_start,
            date__lte=month_end,
        ).exists()
        if duplicate:
            return None

    entry = RentLedgerEntry.objects.create(
        lease=lease,
        organization=lease.organization,
        entry_type=RentLedgerEntry.TYPE_LATE_FEE,
        description=_clean_text(message),
        amount=amount,
        balance=Decimal("0.00"),
        date=date_for_entry,
    )
    recalculate_lease_balances(lease.id)
    return entry


def _resolve_account(organization, identifier):
    if identifier is None:
        return None

    if isinstance(identifier, dict):
        identifier = (
            identifier.get("id")
            or identifier.get("account_id")
            or identifier.get("account_code")
            or identifier.get("name")
        )

    if not identifier:
        return None

    account_query = AccountingCategory.objects.filter(is_active=True)
    if organization:
        account_query = account_query.filter(Q(organization=organization) | Q(organization__isnull=True))

    account_id = _to_int(identifier)
    if account_id:
        account = account_query.filter(id=account_id).first()
        if account:
            return account

    normalized = str(identifier)
    account = account_query.filter(
        Q(account_code__iexact=normalized) | Q(name__iexact=normalized)
    ).first()
    if account:
        return account

    return None


def _normalize_journal_lines(task, details):
    line_items = details.get("line_items") or details.get("lines")
    lines = []

    if isinstance(line_items, list) and line_items:
        for line in line_items:
            if not isinstance(line, dict):
                continue

            account = _resolve_account(
                task.organization,
                line.get("account")
                or line.get("account_id")
                or line.get("account_code")
                or line.get("name"),
            )
            if not account:
                raise ValueError("One or more journal lines reference an unknown account.")

            debit = _to_decimal(line.get("debit") or line.get("debit_amount"), Decimal("0.00"))
            credit = _to_decimal(line.get("credit") or line.get("credit_amount"), Decimal("0.00"))
            if debit > 0 and credit > 0:
                raise ValueError("Each journal line cannot have both debit and credit values.")
            if debit <= 0 and credit <= 0:
                raise ValueError("Each journal line must include a positive debit or credit amount.")

            lines.append(
                {
                    "account": account,
                    "debit_amount": debit,
                    "credit_amount": credit,
                    "description": _clean_text(
                        line.get("description") or _clean_text(details.get("memo") or details.get("message"), "Journal entry line"),
                        "Journal entry line",
                    ),
                    "property_id": _to_int(line.get("property_id")),
                    "unit_id": _to_int(line.get("unit_id")),
                    "tenant_id": _to_int(line.get("tenant_id")),
                    "lease_id": _to_int(line.get("lease_id")),
                    "vendor": _clean_text(line.get("vendor")),
                    "reference": _clean_text(line.get("reference")),
                }
            )
    else:
        debit_account = _resolve_account(
            task.organization,
            details.get("debit_account")
            or details.get("debit_account_code")
            or details.get("debit"),
        )
        if not debit_account:
            raise ValueError("Missing or unknown debit account for journal line.")

        credit_account = _resolve_account(
            task.organization,
            details.get("credit_account")
            or details.get("credit_account_code")
            or details.get("credit"),
        )
        if not credit_account:
            raise ValueError("Missing or unknown credit account for journal line.")

        amount = _to_decimal(details.get("amount") or details.get("total") or details.get("total_amount"), None)
        if amount is None or amount <= 0:
            raise ValueError("Journal entry amount must be a positive number.")

        memo = _clean_text(
            details.get("memo")
            or details.get("description")
            or details.get("message"),
            "Journal entry from agent action",
        )
        organization_id = _to_int(task.organization_id)

        lines = [
            {
                "account": debit_account,
                "debit_amount": amount,
                "credit_amount": Decimal("0.00"),
                "description": memo,
                "property_id": _to_int(details.get("property_id")) or details.get("property") or None,
                "unit_id": _to_int(details.get("unit_id")) or details.get("unit") or None,
                "tenant_id": _to_int(details.get("tenant_id")) or details.get("tenant") or None,
                "lease_id": _to_int(details.get("lease_id")) or details.get("lease") or None,
                "vendor": _clean_text(details.get("vendor")),
                "reference": _clean_text(details.get("reference")),
            },
            {
                "account": credit_account,
                "debit_amount": Decimal("0.00"),
                "credit_amount": amount,
                "description": memo,
                "property_id": _to_int(details.get("property_id")) or details.get("property") or None,
                "unit_id": _to_int(details.get("unit_id")) or details.get("unit") or None,
                "tenant_id": _to_int(details.get("tenant_id")) or details.get("tenant") or None,
                "lease_id": _to_int(details.get("lease_id")) or details.get("lease") or None,
                "vendor": _clean_text(details.get("vendor")),
                "reference": _clean_text(details.get("reference")),
            },
        ]

        if organization_id:
            # no-op placeholder to keep local variable intentionally scoped for clarity
            pass

    if not lines:
        raise ValueError("No valid journal lines were provided.")

    total_debit = sum(line["debit_amount"] for line in lines)
    total_credit = sum(line["credit_amount"] for line in lines)
    if total_debit != total_credit:
        raise ValueError("Journal entry lines must balance debits and credits.")

    return lines


def execute_send_late_notice(task):
    details = _get_action_details(task)
    tenant = _resolve_tenant(task, details)

    if not tenant:
        return False, {"error": "No tenant could be resolved for late notice."}

    tenant_user = _tenant_user(tenant)
    amount = _to_decimal(details.get("amount"), None)
    amount_text = f"${amount:.2f}" if amount is not None else "an amount"
    message = _clean_text(
        details.get("message"),
        f"Your rent payment of {amount_text} is overdue. Please make a payment at your earliest convenience.",
    )

    tenant_notification = _notify_user(
        task.organization,
        tenant_user,
        "Rent overdue notice",
        message,
        notification_type=Notification.TYPE_RENT_OVERDUE,
    )

    landlord_notification = _notify_user(
        task.organization,
        _landlord_user(task.organization),
        "Late notice sent",
        f"Late notice sent to {_tenant_name(tenant)} for {tenant.email}.",
    )

    return True, {
        "message": f"Late rent notice sent to {_tenant_name(tenant)}",
        "tenant_notification_id": tenant_notification,
        "landlord_notification_id": landlord_notification,
    }


def execute_send_reminder(task):
    details = _get_action_details(task)
    tenant = _resolve_tenant(task, details)

    if not tenant:
        return False, {"error": "No tenant could be resolved for payment reminder."}

    amount = _to_decimal(details.get("amount"), None)
    due_date = _to_date(details.get("due_date"), timezone.now().date())
    amount_text = f"${amount:.2f}" if amount is not None else "an amount"
    message = _clean_text(
        details.get("message"),
        f"Friendly reminder: your rent of {amount_text} is due on {due_date.isoformat()}.",
    )

    tenant_notification = _notify_user(
        task.organization,
        _tenant_user(tenant),
        "Rent reminder",
        message,
        notification_type=Notification.TYPE_RENT_DUE,
    )

    landlord_notification = _notify_user(
        task.organization,
        _landlord_user(task.organization),
        "Rent reminder sent",
        f"Reminder sent for {_tenant_name(tenant)} with amount {amount_text}.",
    )

    return True, {
        "message": f"Payment reminder sent to {_tenant_name(tenant)}",
        "tenant_notification_id": tenant_notification,
        "landlord_notification_id": landlord_notification,
    }


def execute_apply_late_fee(task):
    details = _get_action_details(task)
    tenant = _resolve_tenant(task, details)
    lease = _resolve_lease(task, details, tenant=tenant)

    if not lease:
        return False, {"error": "No active lease could be found for late fee task."}

    amount = _to_decimal(details.get("amount"), None)
    if amount is None or amount <= 0:
        rule = _resolve_late_fee_rule(task.organization)
        if not rule:
            return False, {"error": "No active late fee rule found for organization."}
        amount = _parse_late_fee_amount(rule, lease)
        if amount is None:
            return False, {"error": "Unable to determine late fee amount."}

    entry = _create_late_fee_entry(
        lease,
        amount,
        f"Late fee applied on {timezone.now().strftime('%B %Y')}",
    )
    if entry is None:
        return True, {
            "message": f"Late fee already applied for {_tenant_name(lease.tenant)} this month.",
        }

    tenant_notification = _notify_user(
        task.organization,
        _tenant_user(lease.tenant),
        "Late fee applied",
        f"A late fee of ${amount:.2f} has been applied to your account.",
        notification_type=Notification.TYPE_RENT_OVERDUE,
    )

    landlord_notification = _notify_user(
        task.organization,
        _landlord_user(task.organization),
        "Late fee applied",
        f"Late fee of ${amount:.2f} applied for {_tenant_name(lease.tenant)} (entry #{entry.id if entry else 'unknown'}).",
        notification_type=Notification.TYPE_GENERAL,
    )

    return True, {
        "message": f"Late fee of ${amount:.2f} applied to {_tenant_name(lease.tenant)}",
        "amount": amount,
        "tenant_notification_id": tenant_notification,
        "landlord_notification_id": landlord_notification,
        "ledger_entry_id": entry.id if entry else None,
    }


def execute_create_notification(task):
    details = _get_action_details(task)
    target = _normalize_status(details.get("target") or details.get("recipient"))
    tenant = _resolve_tenant(task, details)
    message = _clean_text(
        details.get("message") or details.get("description") or task.description,
        "Notification from agent task.",
    )

    recipients = []
    if target in {"tenant", "tenants"} and tenant:
        recipients.append(_tenant_user(tenant))
    elif target in {"landlord", "owner", "landlord_only"}:
        recipients.append(_landlord_user(task.organization))
    elif target in {"both", "all", "tenant_and_landlord"}:
        if tenant:
            recipients.append(_tenant_user(tenant))
        recipients.append(_landlord_user(task.organization))
    elif tenant:
        recipients.append(_tenant_user(tenant))

    sent = []
    for recipient in recipients:
        notification_id = _notify_user(
            task.organization,
            recipient,
            "Notification from agent",
            message,
            notification_type=Notification.TYPE_GENERAL,
        )
        if notification_id:
            sent.append(notification_id)

    if not sent:
        return False, {"error": "No valid recipient found for notification."}

    return True, {"message": "Notification created", "notification_ids": sent}


def execute_update_maintenance_priority(task):
    details = _get_action_details(task)
    request = _resolve_maintenance_request(task, details)

    if not request:
        return False, {"error": "No maintenance request could be resolved."}

    new_priority = _normalize_status(details.get("new_priority") or details.get("priority"))
    if new_priority == "urgent":
        new_priority = "high"

    allowed_priorities = {entry[0] for entry in MaintenanceRequest.PRIORITY_CHOICES}
    if new_priority not in allowed_priorities:
        return False, {"error": f"Invalid maintenance priority '{new_priority}'."}

    request.priority = new_priority
    request.save(update_fields=["priority"])

    landlord_notification = _notify_user(
        task.organization,
        _landlord_user(task.organization),
        "Maintenance updated",
        f"Maintenance request #{request.id} priority updated to {new_priority}.",
        notification_type=Notification.TYPE_MAINTENANCE_UPDATE,
    )

    return True, {
        "message": f"Maintenance request #{request.id} priority updated to {new_priority}",
        "notification_id": landlord_notification,
    }


def execute_update_maintenance_status(task):
    details = _get_action_details(task)
    request = _resolve_maintenance_request(task, details)

    if not request:
        return False, {"error": "No maintenance request could be resolved."}

    new_status = _normalize_status(details.get("new_status") or details.get("status"))
    if new_status == "inprogress":
        new_status = "in_progress"

    allowed_statuses = {entry[0] for entry in MaintenanceRequest.STATUS_CHOICES}
    if new_status not in allowed_statuses:
        return False, {"error": f"Invalid maintenance status '{new_status}'."}

    request.status = new_status
    request.save(update_fields=["status"])

    tenant_notification = _notify_user(
        task.organization,
        _tenant_user(request.tenant),
        "Maintenance status update",
        f"Your maintenance request #{request.id} is now marked {new_status}.",
        notification_type=Notification.TYPE_MAINTENANCE_UPDATE,
    )

    return True, {
        "message": f"Maintenance request #{request.id} status updated to {new_status}",
        "tenant_notification_id": tenant_notification,
    }


def execute_flag_for_review(task):
    details = _get_action_details(task)
    message = _clean_text(
        details.get("message"),
        _clean_text(task.description, "Agent flagged this item for manual review."),
    )

    review_notification = _notify_user(
        task.organization,
        _landlord_user(task.organization),
        "Agent flagged item",
        message,
        notification_type=Notification.TYPE_GENERAL,
    )

    return True, {
        "message": "Flagged for review - notification created",
        "notification_id": review_notification,
    }


def execute_create_journal_entry(task):
    details = _get_action_details(task)

    lines = _normalize_journal_lines(task, details)
    memo = _clean_text(
        details.get("memo") or details.get("description"),
        "Agent-generated journal entry",
    )
    entry_date = _to_date(details.get("entry_date") or timezone.now().date(), timezone.now().date())

    if not entry_date:
        return False, {"error": "A valid entry_date is required for journal entry creation."}

    journal_entry_property_id = None
    for line in lines:
        raw_property_id = line.get("property_id")
        try:
            journal_entry_property_id = int(raw_property_id)
            break
        except (TypeError, ValueError):
            continue

    with db_transaction.atomic():
        journal_entry = JournalEntry.objects.create(
            organization=task.organization,
            entry_date=entry_date,
            memo=memo[:500],
            status=JournalEntry.STATUS_POSTED,
            source_type="agent_task",
            source_id=task.id,
            property_id=journal_entry_property_id,
            posted_at=timezone.now(),
            created_by=_landlord_user(task.organization),
        )

        JournalEntryLine.objects.bulk_create(
            [
                JournalEntryLine(
                    journal_entry=journal_entry,
                    organization=task.organization,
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
                for line in lines
            ]
        )

    return True, {
        "message": f"Journal entry #{journal_entry.id} created",
        "journal_entry_id": journal_entry.id,
    }


def execute_send_lease_renewal_notice(task):
    details = _get_action_details(task)
    tenant = _resolve_tenant(task, details)
    lease = _resolve_lease(task, details, tenant=tenant)

    if not tenant or not lease:
        return False, {"error": "No tenant or lease could be resolved for renewal notice."}

    unit = lease.unit
    property_name = unit.property.name if unit and getattr(unit, "property", None) else "your property"
    unit_number = unit.unit_number if unit else "your unit"
    end_date = _to_date(details.get("lease_end_date") or lease.end_date, lease.end_date)
    end_date_text = end_date.isoformat() if end_date else "your lease end date"
    message = _clean_text(
        details.get("message"),
        f"Your lease at {property_name}, Unit {unit_number} expires on {end_date_text}. "
        "We'd like to offer you a renewal. Please contact your landlord to discuss terms.",
    )

    tenant_notification = _notify_user(
        task.organization,
        _tenant_user(tenant),
        "Lease renewal notice",
        message,
        notification_type=Notification.TYPE_LEASE_EXPIRING,
    )
    landlord_notification = _notify_user(
        task.organization,
        _landlord_user(task.organization),
        "Lease renewal notice sent",
        f"Renewal notice sent to {_tenant_name(tenant)} for {property_name} Unit {unit_number}.",
        notification_type=Notification.TYPE_GENERAL,
    )

    return True, {
        "message": f"Renewal notice sent to {_tenant_name(tenant)}",
        "tenant_notification_id": tenant_notification,
        "landlord_notification_id": landlord_notification,
    }


def execute_create_listing(task):
    details = _get_action_details(task)
    unit = _resolve_unit(task, details)
    if not unit:
        return False, {"error": "No unit could be resolved for listing creation."}

    if unit.is_listed:
        return True, {
            "message": f"Unit {unit.unit_number} at {unit.property.name} is already listed",
            "unit_id": unit.id,
        }

    unit.is_listed = True
    unit.save(update_fields=["is_listed", "listing_slug", "updated_at"])
    return True, {
        "message": f"Listing created for Unit {unit.unit_number} at {unit.property.name}",
        "unit_id": unit.id,
    }


def execute_create_listings_bulk(task):
    details = _get_action_details(task)
    created = []
    units = (
        Unit.objects.filter(
            organization=_resolve_organization(task),
            is_listed=False,
            is_available=True,
        )
        .exclude(leases__is_active=True)
        .select_related("property")
    )
    if details.get("property_id"):
        property_id = _to_int(details.get("property_id"))
        if property_id:
            units = units.filter(property_id=property_id)

    for unit in units:
        unit.is_listed = True
        unit.save(update_fields=["is_listed", "listing_slug", "updated_at"])
        created.append(f"Unit {unit.unit_number} at {unit.property.name}")

    if not created:
        return True, {"message": "No vacant unlisted units found"}

    return True, {
        "message": f"Created {len(created)} listings: {', '.join(created)}",
        "count": len(created),
    }


def execute_send_screening_consent(task):
    details = _get_action_details(task)
    screening_id = _to_int(details.get("screening_id"))
    if not screening_id:
        return False, {"error": "No screening_id was provided."}

    screening = ScreeningRequest.objects.filter(
        organization=_resolve_organization(task),
        id=screening_id,
    ).first()
    if not screening:
        return False, {"error": f"Screening request #{screening_id} was not found"}

    try:
        link = _send_screening_consent_email(
            screening,
            _resolve_organization(task),
            _landlord_user(_resolve_organization(task)),
        )
        tenant_name = (
            _to_name(f"{screening.tenant.first_name} {screening.tenant.last_name}")
            if screening.tenant
            else "tenant"
        )
        return True, {
            "message": f"Screening consent sent to {tenant_name}",
            "screening_id": screening.id,
            "consent_link": link,
        }
    except Exception:
        logger.exception("Failed to send screening consent for screening=%s", screening.id)
        tenant_name = (
            _to_name(f"{screening.tenant.first_name} {screening.tenant.last_name}")
            if screening.tenant
            else "tenant"
        )
        return True, {
            "message": f"Screening consent prepared for {tenant_name}, but email delivery failed",
            "screening_id": screening.id,
        }


def execute_send_screening_consent_bulk(task):
    approved_apps = RentalApplication.objects.filter(
        organization=_resolve_organization(task),
        status=RentalApplication.STATUS_APPROVED,
    ).select_related("unit")

    sent = []
    skipped = []
    for app in approved_apps:
        tenant = Tenant.objects.filter(
            organization=app.organization,
            email__iexact=app.email,
        ).first()
        if not tenant:
            tenant = Tenant.objects.create(
                organization=app.organization,
                first_name=app.first_name,
                last_name=app.last_name,
                email=app.email,
                phone=app.phone,
                date_of_birth=app.date_of_birth,
            )

        screening = ScreeningRequest.objects.filter(
            organization=app.organization,
            tenant=tenant,
        ).first()
        if screening:
            skipped.append(_to_name(f"{app.first_name} {app.last_name}"))
            continue

        screening = ScreeningRequest.objects.create(
            tenant=tenant,
            requested_by=_landlord_user(app.organization) or task.created_by,
            organization=app.organization,
            status=ScreeningRequest.STATUS_PENDING,
            consent_status=ScreeningRequest.CONSENT_PENDING,
            tenant_email=app.email,
        )

        consent_token = _generate_screening_token()
        screening.consent_token = consent_token
        screening.save(update_fields=["consent_token", "updated_at"])

        try:
            _send_screening_consent_email(
                screening,
                app.organization,
                _landlord_user(app.organization),
            )
            sent.append(_to_name(f"{tenant.first_name} {tenant.last_name}"))
        except Exception:
            logger.exception("Failed to send bulk screening consent for app=%s", app.id)
            skipped.append(_to_name(f"{tenant.first_name} {tenant.last_name}", "Applicant"))

    if not sent:
        return True, {"message": "No approved applications need screening consent"}

    return True, {
        "message": f"Sent screening consent to {len(sent)} applicants: {', '.join(sent)}",
        "count": len(sent),
        "skipped": skipped,
    }


def execute_send_lease_document(task):
    details = _get_action_details(task)
    lease_id = _to_int(details.get("lease_id"))
    lease = _resolve_lease(task, details) if not lease_id else Lease.objects.filter(
        organization=_resolve_organization(task),
        id=lease_id,
    ).first()

    if not lease:
        return False, {"error": "No lease could be resolved for sending lease document."}

    try:
        _ensure_lease_document(lease, task.created_by or _landlord_user(task.organization))
    except Exception:
        logger.exception("Failed to create lease document for lease=%s", lease.id)
        return False, {"error": "Failed to generate lease document."}

    signature_token = lease.signing_token
    if not signature_token:
        signature_token = uuid.uuid4().hex
        while Lease.objects.filter(signing_token=signature_token).exclude(id=lease.id).exists():
            signature_token = uuid.uuid4().hex
        lease.signing_token = signature_token

    lease.signature_status = Lease.SIGNATURE_SENT
    lease.save(update_fields=["signing_token", "signature_status", "updated_at"])

    property_obj = lease.unit.property if lease.unit else None
    property_name = property_obj.name if property_obj else ""
    tenant_name = _tenant_name(lease.tenant)
    signing_link = f"/lease/sign/{lease.signing_token}"
    try:
        send_lease_signing_request(
            tenant_email=(lease.tenant.email if lease.tenant else ""),
            tenant_name=tenant_name,
            property_name=property_name,
            landlord_name=_to_name(
                _landlord_user(task.organization).get_full_name() if _landlord_user(task.organization) else "",
                _to_name(getattr(_landlord_user(task.organization), "username", ""))),
            signing_link=signing_link,
        )
    except Exception:
        logger.exception("Failed to send lease signing request for lease=%s", lease.id)
        return True, {
            "message": f"Lease document prepared for signing for {tenant_name}, but signing email failed",
            "lease_id": lease.id,
            "signing_link": signing_link,
        }

    return True, {
        "message": f"Lease document sent for signing to {tenant_name}",
        "lease_id": lease.id,
        "signing_link": signing_link,
    }


def execute_approve_application(task):
    details = _get_action_details(task)
    app = _resolve_rental_application(task, details)
    if not app:
        return False, {"error": "No rental application could be resolved."}

    actor = _landlord_user(task.organization) or task.created_by
    if app.status == RentalApplication.STATUS_APPROVED:
        return True, {
            "message": f"Application from {app.first_name} {app.last_name} is already approved",
            "application_id": app.id,
        }

    app.status = RentalApplication.STATUS_APPROVED
    app.reviewed_by = actor
    app.review_notes = (app.review_notes or "").strip()
    app.save(update_fields=["status", "reviewed_by", "updated_at"])

    tenant = Tenant.objects.filter(
        organization=app.organization,
        email__iexact=app.email,
    ).first()
    if not tenant:
        tenant = Tenant.objects.create(
            organization=app.organization,
            first_name=app.first_name,
            last_name=app.last_name,
            email=app.email,
            phone=app.phone,
            date_of_birth=app.date_of_birth,
        )

    property_name = ""
    unit_number = ""
    if app.unit:
        property_name = app.unit.property.name if app.unit.property else ""
        unit_number = app.unit.unit_number

    try:
        send_application_status_update(
            applicant_email=app.email,
            applicant_name=f"{app.first_name} {app.last_name}".strip(),
            property_name=f"{property_name} Unit {unit_number}".strip(),
            status=app.status,
        )
    except Exception:
        logger.exception("Failed to send application status email for application=%s", app.id)

    ScreeningRequest.objects.get_or_create(
        tenant=tenant,
        organization=app.organization,
        defaults={
            "requested_by": actor,
            "status": ScreeningRequest.STATUS_PENDING,
            "consent_status": ScreeningRequest.CONSENT_PENDING,
            "tenant_email": app.email,
        },
    )

    return True, {
        "message": f"Approved application from {app.first_name} {app.last_name}",
        "application_id": app.id,
        "tenant_id": tenant.id,
    }


def execute_create_work_order(task):
    details = _get_action_details(task)
    request = _resolve_maintenance_request(task, details)
    if not request:
        return False, {"error": "No maintenance request could be resolved for work order creation."}

    vendor = _resolve_vendor(task, details)
    organization = _resolve_organization(task)

    if not vendor:
        if request.unit and request.unit.property:
            vendor = Vendor.objects.filter(
                organization=organization,
                is_active=True,
            ).order_by("id").first()
        if not vendor:
            return False, {"error": "No active vendor found for work order creation."}

    priority = _normalize_status(details.get("priority") or request.priority)
    allowed_priorities = {entry[0] for entry in WorkOrder.PRIORITY_CHOICES}
    if priority not in allowed_priorities:
        priority = WorkOrder.PRIORITY_MEDIUM

    status = _normalize_status(details.get("status"))
    allowed_statuses = {entry[0] for entry in WorkOrder.STATUS_CHOICES}
    if status not in allowed_statuses:
        status = WorkOrder.STATUS_ASSIGNED

    title = _clean_text(details.get("title") or request.title, request.title)
    description = _clean_text(details.get("description") or request.description, request.description)

    wo = WorkOrder.objects.create(
        organization=organization,
        maintenance_request=request,
        vendor=vendor,
        title=title,
        description=description,
        priority=priority,
        status=status,
        property=request.unit.property if request.unit else None,
        unit=request.unit,
    )

    return True, {
        "message": f"Work order created for {request.title}",
        "work_order_id": wo.id,
    }


def execute_generate_rent_charges(task):
    details = _get_action_details(task)
    organization = _resolve_organization(task)
    today = timezone.now().date()
    month_label = today.strftime("%B %Y")
    created = 0

    active_leases = Lease.objects.filter(
        organization=organization,
        is_active=True,
    ).select_related("unit", "unit__property")

    for lease in active_leases:
        existing = RentLedgerEntry.objects.filter(
            lease=lease,
            entry_type=RentLedgerEntry.TYPE_CHARGE,
            description=f"{month_label} Rent",
            date__year=today.year,
            date__month=today.month,
        ).exists()
        if existing:
            continue

        RentLedgerEntry.objects.create(
            lease=lease,
            organization=organization,
            entry_type=RentLedgerEntry.TYPE_CHARGE,
            description=f"{month_label} Rent",
            amount=lease.monthly_rent,
            balance=Decimal("0.00"),
            date=today,
        )
        recalculate_lease_balances(lease.id)
        created += 1

    return True, {
        "message": f"Generated rent charges for {created} active leases",
        "count": created,
    }


def execute_send_rent_reminder_bulk(task):
    organization = _resolve_organization(task)
    sent = []
    sent_messages = []
    active_leases = Lease.objects.filter(
        organization=organization,
        is_active=True,
    ).select_related("tenant", "unit")

    for lease in active_leases:
        tenant = lease.tenant
        if not tenant:
            continue

        balance, latest_entry = _latest_lease_balance(lease)
        if not latest_entry or balance <= 0:
            continue

        recipient = _tenant_user(tenant)
        if not recipient:
            continue

        message = f"Payment reminder: You have an outstanding balance of ${balance:.2f} for Unit {lease.unit.unit_number if lease.unit else 'N/A'}."
        notification_id = _notify_user(
            organization,
            recipient,
            "Rent reminder",
            message,
            notification_type=Notification.TYPE_RENT_DUE,
        )

        sent.append(tenant.id)
        sent_messages.append(f"{_tenant_name(tenant)} (${balance:.2f})")

        if not notification_id:
            continue

    if not sent:
        return True, {"message": "No tenants have outstanding balances"}

    return True, {
        "message": f"Sent payment reminders to {len(sent)} tenants: {', '.join(sent_messages)}",
        "count": len(sent),
        "tenant_ids": sent,
    }


def execute_create_task_only(task):
    return True, {"message": "Task placeholder acknowledged."}


def execute_task(task):
    """
    Route a task to the appropriate executor based on proposed_action.action_type.
    Returns (success: bool, result: dict)
    """

    details = _get_action_details(task)
    action_type = _normalize_status(
        details.get("action_type") or details.get("action")
    )

    executors = {
        "send_late_notice": execute_send_late_notice,
        "send_reminder": execute_send_reminder,
        "apply_late_fee": execute_apply_late_fee,
        "create_notification": execute_create_notification,
        "update_maintenance_priority": execute_update_maintenance_priority,
        "update_maintenance_status": execute_update_maintenance_status,
        "flag_for_review": execute_flag_for_review,
        "create_journal_entry": execute_create_journal_entry,
        "send_lease_renewal_notice": execute_send_lease_renewal_notice,
        "create_listing": execute_create_listing,
        "create_listings_bulk": execute_create_listings_bulk,
        "send_screening_consent": execute_send_screening_consent,
        "send_screening_consent_bulk": execute_send_screening_consent_bulk,
        "send_lease_document": execute_send_lease_document,
        "approve_application": execute_approve_application,
        "create_work_order": execute_create_work_order,
        "generate_rent_charges": execute_generate_rent_charges,
        "send_rent_reminder_bulk": execute_send_rent_reminder_bulk,
        "create_task": execute_create_task_only,
    }

    executor = executors.get(action_type)
    if not executor:
        return True, {
            "message": (
                f'Task completed. Action type "{action_type or "unspecified"}" '
                "noted for manual follow-up."
            )
        }

    try:
        success, payload = executor(task)
    except Exception as exc:
        logger.exception("Error executing task id=%s", task.id)
        return False, {"error": str(exc)}

    if not isinstance(payload, dict):
        if payload is None:
            payload = {}
        else:
            payload = {"result": payload}

    return bool(success), payload


def generate_preview(task):
    return _get_action_details(task) or {}
