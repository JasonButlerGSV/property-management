import logging
import uuid
from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation

from django.core.files.base import ContentFile
from django.db import transaction as db_transaction
from django.db.models import Q, Sum
from django.utils import timezone
from django.utils.text import slugify

from .emails import (
    send_application_status_update,
    send_lease_signing_request,
    send_screening_consent_request,
)
from .email_utils import send_bulk_tenant_message
from .models import (
    AccountingPeriod,
    AgentTask,
    CustomSkill,
    Document,
    DocumentTemplate,
    ImportedTransaction,
    LateFeeRule,
    Lease,
    MaintenanceRequest,
    Message,
    Notification,
    Payment,
    Property,
    RentalApplication,
    RentLedgerEntry,
    ScreeningRequest,
    Tenant,
    Unit,
    UserProfile,
    Vendor,
)
from .rent_charges import generate_rent_charges_for_organization
from .signals import recalculate_lease_balances
from .utils import render_document_template_content, render_template_html_to_pdf

logger = logging.getLogger(__name__)


def _json_safe(value):
    if isinstance(value, Decimal):
        return str(value)
    if hasattr(value, "isoformat"):
        try:
            return value.isoformat()
        except Exception:
            return str(value)
    if isinstance(value, dict):
        return {key: _json_safe(val) for key, val in value.items()}
    if isinstance(value, list):
        return [_json_safe(item) for item in value]
    return value


def _check_email_config():
    """Return a warning string if email is not configured, else None."""
    from django.conf import settings

    backend = getattr(settings, "EMAIL_BACKEND", "")
    if "console" in str(backend).lower():
        return "Warning: Email is configured to print to console only. Emails will not be delivered to recipients."
    host = getattr(settings, "EMAIL_HOST", "")
    if not host or host == "localhost":
        return "Warning: Email server is not configured. Emails may not be delivered."
    return None


def _append_email_warning(result):
    email_warning = _check_email_config()
    if not email_warning:
        return result
    if isinstance(result, dict):
        result["email_warning"] = email_warning
    elif isinstance(result, str):
        result = {"message": result, "email_warning": email_warning}
    return result


def _month_range(month=None):
    today = timezone.localdate()
    if not month:
        month_start = today.replace(day=1)
    else:
        try:
            parsed = datetime.strptime(str(month), "%Y-%m")
            month_start = parsed.date().replace(day=1)
        except (TypeError, ValueError) as exc:
            raise ValueError("month must use YYYY-MM format.") from exc
    if month_start.month == 12:
        next_month = month_start.replace(year=month_start.year + 1, month=1, day=1)
    else:
        next_month = month_start.replace(month=month_start.month + 1, day=1)
    month_end = next_month - timedelta(days=1)
    return month_start, month_end


def _resolve_sender(organization, user):
    if user and getattr(user, "is_authenticated", False):
        return user
    owner = getattr(organization, "owner", None)
    if owner:
        return owner
    admin_profile = (
        UserProfile.objects.filter(organization=organization, is_org_admin=True)
        .select_related("user")
        .first()
    )
    return admin_profile.user if admin_profile else None


def _resolve_tenant_user(tenant):
    profile = UserProfile.objects.filter(tenant=tenant).select_related("user").first()
    return profile.user if profile else None


def _resolve_maintenance_request_by_id(organization, request_id):
    """Look up a maintenance request by ID within the organization."""
    from .models import MaintenanceRequest
    if not request_id:
        return None
    try:
        return MaintenanceRequest.objects.filter(
            organization=organization, id=int(request_id)
        ).first()
    except (TypeError, ValueError):
        return None


def _resolve_vendor_by_id(organization, vendor_id):
    """Look up a vendor by ID within the organization."""
    from .models import Vendor
    if not vendor_id:
        return None
    try:
        return Vendor.objects.filter(
            organization=organization, id=int(vendor_id)
        ).first()
    except (TypeError, ValueError):
        return None


def _notify(organization, recipient, title, message, notification_type=None):
    """Create an in-app notification. Returns the notification ID or None."""
    from .models import Notification
    if not recipient:
        return None
    notification = Notification.objects.create(
        recipient=recipient,
        organization=organization,
        title=title[:200] if title else "Notification",
        message=message or "",
        notification_type=notification_type or Notification.TYPE_GENERAL,
    )
    return notification.id


def _landlord_user(organization):
    if not organization:
        return None
    return getattr(organization, "owner", None)


def execute_create_notification(organization, user, message, target="landlord", tenant_id=None):
    """Create an in-app notification for a tenant, landlord, or both."""
    recipients = []
    tenant = None
    if tenant_id:
        tenant = Tenant.objects.filter(organization=organization, id=int(tenant_id)).first()

    target = (target or "landlord").strip().lower()
    if target in ("tenant", "tenants") and tenant and hasattr(tenant, "user") and tenant.user:
        recipients.append(tenant.user)
    elif target in ("landlord", "owner"):
        recipients.append(_landlord_user(organization))
    elif target in ("both", "all"):
        if tenant and hasattr(tenant, "user") and tenant.user:
            recipients.append(tenant.user)
        recipients.append(_landlord_user(organization))
    else:
        recipients.append(_landlord_user(organization))

    sent = []
    for r in recipients:
        nid = _notify(organization, r, "Agent notification", message)
        if nid:
            sent.append(nid)

    if not sent:
        return {"success": False, "message": "No valid recipient found."}
    return {"notification_ids": sent, "message": f"Sent {len(sent)} notification(s)."}


def execute_update_maintenance_priority(organization, user, request_id, priority):
    """Update a maintenance request's priority."""
    from .models import MaintenanceRequest
    req = _resolve_maintenance_request_by_id(organization, request_id)
    if not req:
        return {"success": False, "message": "Maintenance request not found."}

    priority = (priority or "").strip().lower()
    if priority == "urgent":
        priority = "high"
    allowed = {c[0] for c in MaintenanceRequest.PRIORITY_CHOICES}
    if priority not in allowed:
        return {"success": False, "message": f"Invalid priority '{priority}'. Allowed: {', '.join(sorted(allowed))}"}

    req.priority = priority
    req.save(update_fields=["priority"])
    _notify(
        organization,
        _landlord_user(organization),
        "Maintenance updated",
        f"Request #{req.id} priority changed to {priority}.",
    )
    return {"message": f"Request #{req.id} priority updated to {priority}."}


def execute_update_maintenance_status(organization, user, request_id, status):
    """Update a maintenance request's status."""
    from .models import MaintenanceRequest
    req = _resolve_maintenance_request_by_id(organization, request_id)
    if not req:
        return {"success": False, "message": "Maintenance request not found."}

    status = (status or "").strip().lower()
    if status == "inprogress":
        status = "in_progress"
    allowed = {c[0] for c in MaintenanceRequest.STATUS_CHOICES}
    if status not in allowed:
        return {"success": False, "message": f"Invalid status '{status}'. Allowed: {', '.join(sorted(allowed))}"}

    req.status = status
    req.save(update_fields=["status"])
    tenant_user = getattr(req.tenant, "user", None) if req.tenant else None
    _notify(
        organization,
        tenant_user,
        "Maintenance update",
        f"Your request #{req.id} is now {status}.",
    )
    return {"message": f"Request #{req.id} status updated to {status}."}


def execute_flag_for_review(organization, user, message=None):
    """Flag an item for manual landlord review via notification."""
    msg = message or "Agent flagged this item for manual review."
    nid = _notify(organization, _landlord_user(organization), "Flagged for review", msg)
    return {"message": "Flagged for review.", "notification_id": nid}


def execute_create_work_order(
    organization,
    user,
    request_id,
    vendor_id=None,
    title=None,
    description=None,
    priority=None,
):
    """Create a work order from a maintenance request."""
    from .models import WorkOrder, Vendor
    req = _resolve_maintenance_request_by_id(organization, request_id)
    if not req:
        return {"success": False, "message": "Maintenance request not found."}

    vendor = None
    if vendor_id:
        vendor = Vendor.objects.filter(organization=organization, id=int(vendor_id)).first()
    if not vendor:
        vendor = Vendor.objects.filter(organization=organization, is_active=True).order_by("id").first()
    if not vendor:
        return {"success": False, "message": "No active vendor found."}

    priority = (priority or getattr(req, "priority", "") or "").strip().lower()
    allowed_priorities = {c[0] for c in WorkOrder.PRIORITY_CHOICES}
    if priority not in allowed_priorities:
        priority = WorkOrder.PRIORITY_MEDIUM

    wo = WorkOrder.objects.create(
        organization=organization,
        maintenance_request=req,
        vendor=vendor,
        title=title or req.title,
        description=description or req.description,
        priority=priority,
        status=WorkOrder.STATUS_ASSIGNED,
        property=req.unit.property if req.unit else None,
        unit=req.unit,
    )
    return {"message": f"Work order #{wo.id} created.", "work_order_id": wo.id}


def _latest_balance_map(organization, lease_ids):
    if not lease_ids:
        return {}
    entries = (
        RentLedgerEntry.objects.filter(organization=organization, lease_id__in=list(lease_ids))
        .order_by("lease_id", "-date", "-created_at", "-id")
    )
    by_lease = {}
    for entry in entries:
        if entry.lease_id not in by_lease:
            by_lease[entry.lease_id] = Decimal(entry.balance or 0)
    return by_lease


def _resolve_account(organization, identifier):
    """Resolve an AccountingCategory by ID, code, or name."""
    from .models import AccountingCategory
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
        account_query = account_query.filter(
            Q(organization=organization) | Q(organization__isnull=True)
        )
    try:
        account_id = int(identifier)
        account = account_query.filter(id=account_id).first()
        if account:
            return account
    except (TypeError, ValueError):
        pass
    normalized = str(identifier)
    return account_query.filter(
        Q(account_code__iexact=normalized) | Q(name__iexact=normalized)
    ).first()


def _generate_screening_token():
    return uuid.uuid4().hex


def _to_decimal(value, default=None):
    from decimal import Decimal, InvalidOperation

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
    from datetime import date

    if isinstance(value, date):
        return value
    if value is None:
        return default
    try:
        return date.fromisoformat(str(value)[:10])
    except (ValueError, TypeError):
        return default


def _clean_text(value, default=""):
    if not value:
        return default
    return str(value).strip()


def _to_name(value, default="Unknown"):
    text = _clean_text(value)
    return text if text else default


def _tenant_name(tenant):
    if not tenant:
        return "Unknown Tenant"
    return f"{tenant.first_name} {tenant.last_name}".strip() or "Unknown Tenant"


def _tenant_user(tenant):
    if not tenant:
        return None
    return getattr(tenant, "user", None)


def _latest_lease_balance(lease):
    from decimal import Decimal
    if not lease:
        return Decimal("0.00"), None
    from .models import RentLedgerEntry

    entry = (
        RentLedgerEntry.objects.filter(lease=lease)
        .order_by("-date", "-created_at", "-id")
        .first()
    )
    if not entry:
        return Decimal("0.00"), None
    return entry.balance, entry


def _send_screening_consent_email(screening, organization, landlord_user):
    """Send screening consent email and return the consent link."""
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
        property_name = _to_name(
            f"{screening.tenant.first_name} {screening.tenant.last_name}"
        )

    tenant_name = _to_name(
        f"{screening.tenant.first_name} {screening.tenant.last_name}"
        if screening.tenant
        else None,
        "Tenant",
    )
    tenant_email = screening.tenant_email or (screening.tenant.email if screening.tenant else None)
    if not tenant_email:
        raise ValueError("No tenant email available for screening consent.")

    landlord_name = _to_name(
        landlord_user.get_full_name() if landlord_user else None,
        _to_name(getattr(landlord_user, "username", ""), "Landlord"),
    )
    send_screening_consent_request(
        tenant_email=tenant_email,
        property_name=property_name,
        tenant_name=tenant_name,
        landlord_name=landlord_name,
        consent_link=link,
    )
    return link


def _ensure_lease_document(lease, actor):
    """Generate or update the HTML lease document for a lease."""
    from .models import Document
    from .utils import generate_lease_document

    content = generate_lease_document(lease)
    if lease.lease_document_id and lease.lease_document:
        document = lease.lease_document
        document.file.save(
            f"lease_{lease.id}.html", ContentFile(content.encode("utf-8")), save=True
        )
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


def _normalize_params(skill_name, params):
    definition = SKILL_REGISTRY[skill_name]
    normalized = {}
    raw_params = params if isinstance(params, dict) else {}
    for key, spec in definition.get("parameters", {}).items():
        if key not in raw_params and "default" in spec:
            normalized[key] = spec["default"]
        elif key in raw_params:
            normalized[key] = raw_params.get(key)

        if spec.get("required") and key not in normalized:
            raise ValueError(f"Missing required parameter '{key}'.")

        if key not in normalized:
            continue

        expected_type = spec.get("type")
        value = normalized[key]
        if expected_type == "integer" and value is not None:
            try:
                normalized[key] = int(value)
            except (TypeError, ValueError) as exc:
                raise ValueError(f"Parameter '{key}' must be an integer.") from exc
        elif expected_type == "decimal" and value is not None:
            try:
                normalized[key] = Decimal(str(value))
            except (InvalidOperation, TypeError, ValueError) as exc:
                raise ValueError(f"Parameter '{key}' must be a decimal.") from exc
        elif expected_type == "string" and value is not None:
            normalized[key] = str(value).strip()
        if spec.get("options"):
            if normalized[key] not in spec["options"]:
                options = ", ".join(spec["options"])
                raise ValueError(f"Parameter '{key}' must be one of: {options}.")

    return normalized


def execute_send_notice(organization, user, tenant_id, template):
    tenant = Tenant.objects.filter(organization=organization, id=tenant_id).first()
    if not tenant:
        raise ValueError("Tenant not found.")

    active_lease = (
        Lease.objects.filter(organization=organization, tenant=tenant, is_active=True)
        .select_related("unit", "unit__property")
        .order_by("-start_date")
        .first()
    )
    unit_label = (
        f"{active_lease.unit.property.name} Unit {active_lease.unit.unit_number}"
        if active_lease and active_lease.unit and active_lease.unit.property
        else "your unit"
    )
    template_payloads = {
        "late_rent_notice": (
            "Late Rent Notice",
            f"Your rent payment for {unit_label} is overdue. Please submit payment immediately.",
        ),
        "lease_violation": (
            "Lease Compliance Notice",
            f"This is a lease compliance notice for {unit_label}. Please contact management promptly.",
        ),
        "maintenance_entry": (
            "Maintenance Entry Notice",
            f"We need access to {unit_label} for maintenance. Please reply to coordinate entry time.",
        ),
        "rent_increase": (
            "Rent Increase Notice",
            f"Your lease for {unit_label} includes a rent adjustment. Please review your tenant portal for details.",
        ),
        "notice_to_vacate": (
            "Notice to Vacate",
            f"This message concerns notice requirements for {unit_label}. Contact management for timing details.",
        ),
        "welcome_letter": (
            "Welcome",
            f"Welcome to {unit_label}. We are glad to have you as a resident.",
        ),
    }
    subject, body = template_payloads.get(
        template,
        ("Notice", f"Please review this notice regarding {unit_label}."),
    )

    sender = _resolve_sender(organization, user)
    if not sender:
        raise ValueError("Unable to resolve a sender for this organization.")

    message = Message.objects.create(
        sender=sender,
        recipient_tenant=tenant,
        organization=organization,
        subject=subject,
        body=body,
    )
    email_sent = send_bulk_tenant_message(
        tenant=tenant,
        subject=subject,
        message=body,
        organization=organization,
    )
    tenant_user = _resolve_tenant_user(tenant)
    if tenant_user:
        Notification.objects.create(
            recipient=tenant_user,
            organization=organization,
            title=subject,
            message=body,
            notification_type=Notification.TYPE_GENERAL,
        )
    result = {
        "message": f"{subject} sent to {tenant.first_name} {tenant.last_name}".strip(),
        "message_id": message.id,
        "email_sent": bool(email_sent),
    }
    return _append_email_warning(result)


def execute_apply_late_fee(organization, user, lease_id):
    lease = Lease.objects.filter(organization=organization, id=lease_id).select_related("tenant").first()
    if not lease:
        raise ValueError("Lease not found.")

    rule = LateFeeRule.objects.filter(organization=organization, is_active=True).order_by("-created_at").first()
    if not rule:
        raise ValueError("No active late fee rule found.")

    if rule.fee_type == LateFeeRule.TYPE_FLAT:
        amount = Decimal(rule.amount or 0)
    else:
        amount = (Decimal(lease.monthly_rent or 0) * Decimal(rule.amount or 0)) / Decimal("100")
        if rule.max_fee is not None:
            amount = min(amount, Decimal(rule.max_fee))
    amount = amount.quantize(Decimal("0.01"))
    if amount <= 0:
        raise ValueError("Late fee amount resolved to 0.")

    today = timezone.localdate()
    month_start, month_end = _month_range(today.strftime("%Y-%m"))
    already_exists = RentLedgerEntry.objects.filter(
        lease=lease,
        entry_type=RentLedgerEntry.TYPE_LATE_FEE,
        date__gte=month_start,
        date__lte=month_end,
    ).exists()
    if already_exists:
        return {
            "message": "Late fee already exists for this lease in the current month.",
            "late_fee_applied": False,
        }

    ledger_entry = RentLedgerEntry.objects.create(
        lease=lease,
        organization=organization,
        entry_type=RentLedgerEntry.TYPE_LATE_FEE,
        description=f"Late fee - {today.strftime('%B %Y')}",
        amount=amount,
        balance=Decimal("0.00"),
        date=today,
    )
    recalculate_lease_balances(lease.id)
    return {
        "message": f"Applied late fee of ${amount:.2f} to lease #{lease.id}",
        "late_fee_applied": True,
        "ledger_entry_id": ledger_entry.id,
    }


def execute_record_payment(organization, user, tenant_id, amount, method="manual"):
    tenant = Tenant.objects.filter(organization=organization, id=tenant_id).first()
    if not tenant:
        raise ValueError("Tenant not found.")
    lease = (
        Lease.objects.filter(organization=organization, tenant=tenant, is_active=True)
        .order_by("-start_date")
        .first()
    )
    if not lease:
        raise ValueError("No active lease found for tenant.")

    method_value = str(method or "").strip().lower()
    method_mapping = {
        "manual": Payment.PAYMENT_METHOD_OTHER,
        "other": Payment.PAYMENT_METHOD_OTHER,
        "bank_transfer": Payment.PAYMENT_METHOD_BANK_TRANSFER,
        "credit_card": Payment.PAYMENT_METHOD_CREDIT_CARD,
        "check": Payment.PAYMENT_METHOD_CHECK,
        "cash": Payment.PAYMENT_METHOD_CASH,
    }
    payment = Payment.objects.create(
        lease=lease,
        organization=organization,
        amount=Decimal(amount).quantize(Decimal("0.01")),
        payment_date=timezone.localdate(),
        payment_method=method_mapping.get(method_value, Payment.PAYMENT_METHOD_OTHER),
        status=Payment.STATUS_COMPLETED,
        notes="Recorded via Onyx command center.",
    )
    return {
        "message": f"Recorded payment of ${payment.amount:.2f} for {tenant.first_name} {tenant.last_name}".strip(),
        "payment_id": payment.id,
        "lease_id": lease.id,
    }


def execute_send_message(organization, user, tenant_id, message):
    tenant = Tenant.objects.filter(organization=organization, id=tenant_id).first()
    if not tenant:
        raise ValueError("Tenant not found.")
    body = str(message or "").strip()
    if not body:
        raise ValueError("message is required.")
    sender = _resolve_sender(organization, user)
    if not sender:
        raise ValueError("Unable to resolve a sender for this organization.")

    out_message = Message.objects.create(
        sender=sender,
        recipient_tenant=tenant,
        organization=organization,
        subject="Message from property management",
        body=body,
    )
    email_sent = send_bulk_tenant_message(
        tenant=tenant,
        subject=out_message.subject,
        message=body,
        organization=organization,
    )
    tenant_user = _resolve_tenant_user(tenant)
    if tenant_user:
        Notification.objects.create(
            recipient=tenant_user,
            organization=organization,
            title=out_message.subject,
            message=body,
            notification_type=Notification.TYPE_GENERAL,
        )
    return {
        "message": f"Message sent to {tenant.first_name} {tenant.last_name}".strip(),
        "message_id": out_message.id,
        "email_sent": bool(email_sent),
    }


def execute_get_vacancy_rate(organization, user):
    total_units = Unit.objects.filter(organization=organization).count()
    occupied = (
        Lease.objects.filter(organization=organization, is_active=True)
        .values("unit_id")
        .distinct()
        .count()
    )
    vacant = max(total_units - occupied, 0)
    vacancy_rate = round((vacant / total_units) * 100, 2) if total_units else 0.0
    return {
        "total_units": total_units,
        "occupied_units": occupied,
        "vacant_units": vacant,
        "vacancy_rate": vacancy_rate,
    }


def execute_get_overdue_tenants(organization, user):
    leases = list(
        Lease.objects.filter(organization=organization, is_active=True).select_related("tenant", "unit", "unit__property")
    )
    lease_ids = [lease.id for lease in leases]
    balances = _latest_balance_map(organization, lease_ids)
    overdue = []
    for lease in leases:
        due = balances.get(lease.id, Decimal("0.00"))
        if due <= Decimal("0.00") or not lease.tenant:
            continue
        unit_label = (
            f"{lease.unit.property.name} Unit {lease.unit.unit_number}"
            if lease.unit and lease.unit.property
            else f"Lease {lease.id}"
        )
        overdue.append(
            {
                "tenant_id": lease.tenant_id,
                "tenant_name": f"{lease.tenant.first_name} {lease.tenant.last_name}".strip(),
                "lease_id": lease.id,
                "unit": unit_label,
                "amount_due": str(due.quantize(Decimal("0.01"))),
            }
        )
    overdue.sort(key=lambda row: Decimal(row["amount_due"]), reverse=True)
    return {"count": len(overdue), "tenants": overdue}


def execute_get_revenue_summary(organization, user, month=None):
    month_start, month_end = _month_range(month)
    collected = (
        Payment.objects.filter(
            organization=organization,
            status=Payment.STATUS_COMPLETED,
            payment_date__gte=month_start,
            payment_date__lte=month_end,
        ).aggregate(total=Sum("amount"))["total"]
        or Decimal("0.00")
    )
    charges = (
        RentLedgerEntry.objects.filter(
            organization=organization,
            entry_type=RentLedgerEntry.TYPE_CHARGE,
            date__gte=month_start,
            date__lte=month_end,
        ).aggregate(total=Sum("amount"))["total"]
        or Decimal("0.00")
    )
    return {
        "month": month_start.strftime("%Y-%m"),
        "rent_charged": str(Decimal(charges).quantize(Decimal("0.01"))),
        "collected": str(Decimal(collected).quantize(Decimal("0.01"))),
        "outstanding_estimate": str((Decimal(charges) - Decimal(collected)).quantize(Decimal("0.01"))),
    }


def execute_generate_rent_charges(organization, user, month=None):
    result = generate_rent_charges_for_organization(
        organization=organization,
        month=month,
        dry_run=False,
        user=user if user and getattr(user, "is_authenticated", False) else None,
    )
    return result


def execute_assign_vendor(organization, user, request_id, vendor_id):
    request = MaintenanceRequest.objects.filter(organization=organization, id=request_id).first()
    if not request:
        raise ValueError("Maintenance request not found.")
    vendor = Vendor.objects.filter(organization=organization, id=vendor_id, is_active=True).first()
    if not vendor:
        raise ValueError("Vendor not found or inactive.")

    request.assigned_vendor = vendor
    if request.status == MaintenanceRequest.STATUS_SUBMITTED:
        request.status = MaintenanceRequest.STATUS_ACKNOWLEDGED
        request.save(update_fields=["assigned_vendor", "status", "updated_at"])
    else:
        request.save(update_fields=["assigned_vendor", "updated_at"])
    return {
        "message": f"Assigned {vendor.name} to maintenance request #{request.id}",
        "request_id": request.id,
        "vendor_id": vendor.id,
    }


def execute_find_applications(organization, user, applicant_name=None, status=None):
    """Search rental applications by applicant name and/or status."""
    qs = RentalApplication.objects.filter(organization=organization)
    if applicant_name:
        parts = applicant_name.strip().split()
        from django.db.models import Q
        name_q = Q()
        for part in parts:
            name_q &= (Q(first_name__icontains=part) | Q(last_name__icontains=part))
        qs = qs.filter(name_q)
    if status:
        qs = qs.filter(status__iexact=status)
    apps = qs.order_by('-created_at')[:10]
    results = []
    for app in apps:
        unit_label = ""
        if app.unit:
            prop_name = app.unit.property.name if app.unit.property else ""
            unit_label = f"{prop_name} Unit {app.unit.unit_number}".strip()
        results.append({
            "application_id": app.id,
            "name": f"{app.first_name} {app.last_name}",
            "email": app.email,
            "status": app.status,
            "unit": unit_label,
            "created_at": str(app.created_at),
        })
    if not results:
        return {"message": "No applications found matching that criteria.", "results": []}
    return {"message": f"Found {len(results)} application(s).", "results": results}


def execute_approve_application(organization, user, application_id):
    app = RentalApplication.objects.filter(
        organization=organization, id=application_id
    ).first()
    if not app:
        raise ValueError("Rental application not found.")

    actor = _landlord_user(organization) or (
        user if user and getattr(user, "is_authenticated", False) else None
    )
    if app.status == RentalApplication.STATUS_APPROVED:
        return {
            "message": f"Application from {app.first_name} {app.last_name} is already approved",
            "application_id": app.id,
        }

    app.status = RentalApplication.STATUS_APPROVED
    app.reviewed_by = actor
    app.review_notes = (app.review_notes or "").strip()
    app.save(update_fields=["status", "reviewed_by", "review_notes", "updated_at"])

    tenant = Tenant.objects.filter(organization=organization, email__iexact=app.email).first()
    if not tenant:
        tenant = Tenant.objects.create(
            organization=organization,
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
            status=_normalize_status(app.status),
            organization=organization,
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
    return {
        "message": f"Approved application from {app.first_name} {app.last_name}",
        "application_id": app.id,
        "tenant_id": tenant.id,
    }


def execute_send_renewal_offer(organization, user, lease_id, new_rent=None, term_months=12):
    lease = (
        Lease.objects.filter(organization=organization, id=lease_id)
        .select_related("tenant", "unit", "unit__property")
        .first()
    )
    if not lease:
        raise ValueError("Lease not found.")
    if not lease.tenant_id:
        raise ValueError("Lease has no tenant.")

    rent_value = Decimal(str(new_rent)) if new_rent is not None else Decimal(lease.monthly_rent or 0)
    if rent_value <= 0:
        raise ValueError("new_rent must be greater than 0.")
    term_value = int(term_months or 12)
    if term_value <= 0:
        raise ValueError("term_months must be greater than 0.")

    lease.renewal_status = Lease.RENEWAL_OFFERED
    lease.renewal_rent = rent_value.quantize(Decimal("0.01"))
    lease.renewal_term_months = term_value
    lease.renewal_notes = (lease.renewal_notes or "").strip()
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

    tenant_user = _resolve_tenant_user(lease.tenant)
    if tenant_user:
        Notification.objects.create(
            recipient=tenant_user,
            organization=organization,
            title="Lease renewal offer received",
            message=(
                f"A renewal offer has been sent for Unit "
                f"{lease.unit.unit_number if lease.unit else ''}."
            ).strip(),
            notification_type=Notification.TYPE_LEASE_EXPIRING,
            link="/my-lease",
        )

    return {
        "message": f"Renewal offer sent for lease #{lease.id}",
        "lease_id": lease.id,
        "renewal_rent": str(lease.renewal_rent),
        "term_months": lease.renewal_term_months,
    }


def execute_get_property_summary(organization, user, property_id=None):
    property_queryset = Property.objects.filter(organization=organization)
    if property_id is not None:
        property_queryset = property_queryset.filter(id=property_id)
    properties = list(property_queryset)
    if not properties:
        raise ValueError("No matching property found.")

    summary_items = []
    for prop in properties:
        total_units = Unit.objects.filter(organization=organization, property=prop).count()
        occupied_units = (
            Lease.objects.filter(organization=organization, is_active=True, unit__property=prop)
            .values("unit_id")
            .distinct()
            .count()
        )
        vacant_units = max(total_units - occupied_units, 0)
        monthly_revenue = (
            Lease.objects.filter(organization=organization, is_active=True, unit__property=prop)
            .aggregate(total=Sum("monthly_rent"))["total"]
            or Decimal("0.00")
        )
        summary_items.append(
            {
                "property_id": prop.id,
                "property_name": prop.name,
                "total_units": total_units,
                "occupied_units": occupied_units,
                "vacant_units": vacant_units,
                "occupancy_rate": round((occupied_units / total_units) * 100, 2) if total_units else 0.0,
                "monthly_revenue": str(Decimal(monthly_revenue).quantize(Decimal("0.01"))),
            }
        )

    if property_id is not None:
        return summary_items[0]
    return {"properties": summary_items, "count": len(summary_items)}


def execute_email_tenants(organization, user, filter, subject, message):
    filter_value = str(filter or "").strip().lower()
    if filter_value not in {"all_active", "overdue", "expiring_soon"}:
        raise ValueError("filter must be one of: all_active, overdue, expiring_soon.")

    base_tenants = Tenant.objects.filter(organization=organization).distinct()
    if filter_value == "all_active":
        tenant_queryset = base_tenants.filter(leases__organization=organization, leases__is_active=True).distinct()
    elif filter_value == "expiring_soon":
        today = timezone.localdate()
        tenant_queryset = base_tenants.filter(
            leases__organization=organization,
            leases__is_active=True,
            leases__end_date__gte=today,
            leases__end_date__lte=today + timedelta(days=30),
        ).distinct()
    else:
        active_leases = list(Lease.objects.filter(organization=organization, is_active=True))
        balances = _latest_balance_map(organization, [lease.id for lease in active_leases])
        overdue_tenant_ids = [lease.tenant_id for lease in active_leases if balances.get(lease.id, Decimal("0.00")) > 0]
        tenant_queryset = base_tenants.filter(id__in=overdue_tenant_ids).distinct()

    sent = 0
    failed = 0
    for tenant in tenant_queryset:
        try:
            if send_bulk_tenant_message(
                tenant=tenant, subject=subject, message=message, organization=organization
            ):
                sent += 1
            else:
                failed += 1
        except Exception:
            failed += 1
    result = {"message": f"Bulk email complete. Sent: {sent}, Failed: {failed}", "sent": sent, "failed": failed}
    return _append_email_warning(result)


def _coerce_int(value):
    try:
        if value in (None, ""):
            return None
        return int(value)
    except (TypeError, ValueError):
        return None


def _iter_skill_context_dicts(params):
    if not isinstance(params, dict):
        return []
    contexts = [params]
    for key in ("context", "task_context", "task", "proposed_action"):
        nested = params.get(key)
        if isinstance(nested, dict):
            contexts.append(nested)
    return contexts


def _context_value(contexts, *keys):
    for context in contexts:
        for key in keys:
            if key in context and context.get(key) not in (None, ""):
                return context.get(key)
    return None


def _resolve_custom_skill_context(organization, params):
    contexts = _iter_skill_context_dicts(params)

    tenant_id = _coerce_int(_context_value(contexts, "tenant_id"))
    lease_id = _coerce_int(_context_value(contexts, "lease_id"))
    maintenance_request_id = _coerce_int(
        _context_value(contexts, "maintenance_request_id", "request_id")
    )
    related_object_type = str(_context_value(contexts, "related_object_type") or "").strip().lower()
    related_object_id = _coerce_int(_context_value(contexts, "related_object_id"))

    if related_object_type == "lease" and related_object_id and not lease_id:
        lease_id = related_object_id
    elif related_object_type in {"maintenance_request", "request"} and related_object_id and not maintenance_request_id:
        maintenance_request_id = related_object_id
    elif related_object_type == "tenant" and related_object_id and not tenant_id:
        tenant_id = related_object_id

    lease = None
    maintenance_request = None
    tenant = None

    if lease_id:
        lease = (
            Lease.objects.filter(organization=organization, id=lease_id)
            .select_related("tenant", "unit", "unit__property")
            .first()
        )
        if lease and not tenant_id:
            tenant_id = lease.tenant_id

    if maintenance_request_id:
        maintenance_request = (
            MaintenanceRequest.objects.filter(organization=organization, id=maintenance_request_id)
            .select_related("tenant")
            .first()
        )
        if maintenance_request and not tenant_id:
            tenant_id = maintenance_request.tenant_id

    if tenant_id:
        tenant = Tenant.objects.filter(organization=organization, id=tenant_id).first()

    if not lease and tenant:
        lease = (
            Lease.objects.filter(organization=organization, tenant=tenant, is_active=True)
            .select_related("tenant", "unit", "unit__property")
            .order_by("-start_date", "-id")
            .first()
        )
        if not lease:
            lease = (
                Lease.objects.filter(organization=organization, tenant=tenant)
                .select_related("tenant", "unit", "unit__property")
                .order_by("-start_date", "-id")
                .first()
            )

    resolved_type = ""
    resolved_id = None
    if maintenance_request:
        resolved_type = "maintenance_request"
        resolved_id = maintenance_request.id
    elif lease:
        resolved_type = "lease"
        resolved_id = lease.id
    elif tenant:
        resolved_type = "tenant"
        resolved_id = tenant.id

    return {
        "tenant": tenant,
        "lease": lease,
        "maintenance_request": maintenance_request,
        "related_object_type": resolved_type,
        "related_object_id": resolved_id,
    }


def _custom_landlord_name(organization, user):
    if user and getattr(user, "is_authenticated", False):
        full_name = f"{user.first_name or ''} {user.last_name or ''}".strip()
        if full_name:
            return full_name
        if user.username:
            return user.username
    owner = getattr(organization, "owner", None)
    if owner:
        full_name = f"{owner.first_name or ''} {owner.last_name or ''}".strip()
        if full_name:
            return full_name
        if owner.username:
            return owner.username
    return "Property Manager"


def _custom_format_money(value):
    if value in (None, ""):
        return ""
    try:
        return f"${Decimal(str(value)):,.2f}"
    except (InvalidOperation, ValueError, TypeError):
        return str(value)


def _build_custom_template_context(organization, user, tenant=None, lease=None, extra_fields=None):
    unit = getattr(lease, "unit", None)
    property_obj = getattr(unit, "property", None) if unit else None
    tenant = tenant or getattr(lease, "tenant", None)
    tenant_first_name = getattr(tenant, "first_name", "") if tenant else ""
    tenant_last_name = getattr(tenant, "last_name", "") if tenant else ""
    tenant_name = f"{tenant_first_name} {tenant_last_name}".strip() or "Tenant"
    owner = getattr(organization, "owner", None)

    context = {
        "organization_name": getattr(organization, "name", ""),
        "landlord_name": _custom_landlord_name(organization, user),
        "landlord_email": getattr(owner, "email", "") if owner else "",
        "tenant_name": tenant_name,
        "tenant_first_name": tenant_first_name,
        "tenant_last_name": tenant_last_name,
        "tenant_email": getattr(tenant, "email", "") if tenant else "",
        "tenant_phone": getattr(tenant, "phone", "") if tenant else "",
        "property_name": getattr(property_obj, "name", "") if property_obj else "",
        "unit_number": getattr(unit, "unit_number", "") if unit else "",
        "lease_start_date": str(getattr(lease, "start_date", "") or ""),
        "lease_end_date": str(getattr(lease, "end_date", "") or ""),
        "current_rent": _custom_format_money(getattr(lease, "monthly_rent", None)),
        "security_deposit": _custom_format_money(getattr(lease, "security_deposit", None)),
        "date": timezone.localdate().isoformat(),
    }
    if isinstance(extra_fields, dict):
        for key, value in extra_fields.items():
            context[str(key)] = "" if value is None else str(value)
    return context


def _custom_template_document_type(template_type):
    mapping = {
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
    return mapping.get(template_type, Document.TYPE_OTHER)


def _execute_custom_send_email(custom_skill, params, organization, user):
    configuration = custom_skill.configuration if isinstance(custom_skill.configuration, dict) else {}
    template_id = _coerce_int(configuration.get("template_id"))
    if not template_id:
        raise ValueError("Custom skill configuration requires template_id.")

    context_data = _resolve_custom_skill_context(organization, params)
    tenant = context_data.get("tenant")
    if not tenant:
        raise ValueError("Tenant not found in task context.")

    template = DocumentTemplate.objects.filter(organization=organization, id=template_id).first()
    if not template:
        raise ValueError("Configured template not found.")

    context = _build_custom_template_context(
        organization=organization,
        user=user,
        tenant=tenant,
        lease=context_data.get("lease"),
        extra_fields=params if isinstance(params, dict) else {},
    )
    body = render_document_template_content(template.content, context)
    subject = str(configuration.get("subject") or template.name or custom_skill.name).strip()
    sender = _resolve_sender(organization, user)
    if not sender:
        raise ValueError("Unable to resolve a sender for this organization.")

    out_message = Message.objects.create(
        sender=sender,
        recipient_tenant=tenant,
        organization=organization,
        subject=subject,
        body=body,
    )
    email_sent = send_bulk_tenant_message(
        tenant=tenant, subject=subject, message=body, organization=organization
    )
    tenant_user = _resolve_tenant_user(tenant)
    if tenant_user:
        Notification.objects.create(
            recipient=tenant_user,
            organization=organization,
            title=subject,
            message=body,
            notification_type=Notification.TYPE_GENERAL,
        )
    return {
        "message": f"Email sent to {tenant.first_name} {tenant.last_name}".strip(),
        "message_id": out_message.id,
        "email_sent": bool(email_sent),
    }


def _execute_custom_generate_document(custom_skill, params, organization, user):
    configuration = custom_skill.configuration if isinstance(custom_skill.configuration, dict) else {}
    template_id = _coerce_int(configuration.get("template_id"))
    if not template_id:
        raise ValueError("Custom skill configuration requires template_id.")

    template = DocumentTemplate.objects.filter(organization=organization, id=template_id).first()
    if not template:
        raise ValueError("Configured template not found.")

    context_data = _resolve_custom_skill_context(organization, params)
    context = _build_custom_template_context(
        organization=organization,
        user=user,
        tenant=context_data.get("tenant"),
        lease=context_data.get("lease"),
        extra_fields=params if isinstance(params, dict) else {},
    )
    rendered_html = render_document_template_content(template.content, context)
    binary_content = render_template_html_to_pdf(rendered_html, title=template.name)
    safe_name = slugify(template.name) or "document-template"
    file_name = f"{safe_name}-{timezone.localdate().isoformat()}.pdf"

    uploader = user if user and getattr(user, "is_authenticated", False) else getattr(organization, "owner", None)
    if not uploader:
        raise ValueError("Unable to resolve a user to own the generated document.")

    lease = context_data.get("lease")
    tenant = context_data.get("tenant")
    document = Document.objects.create(
        name=f"{template.name} - {context.get('tenant_name') or 'Generated'}",
        file=ContentFile(binary_content, name=file_name),
        organization=organization,
        document_type=_custom_template_document_type(template.template_type),
        description=f"Generated from custom skill '{custom_skill.name}'",
        uploaded_by=uploader,
        property=lease.unit.property if lease and lease.unit else None,
        unit=lease.unit if lease else None,
        tenant=tenant,
        lease=lease,
        file_size=len(binary_content),
        file_type="pdf",
    )
    return {
        "message": "Document generated successfully.",
        "document_id": document.id,
        "document_name": document.name,
    }


def _execute_custom_schedule_followup(custom_skill, params, organization, user):
    configuration = custom_skill.configuration if isinstance(custom_skill.configuration, dict) else {}
    delay_days = _coerce_int(configuration.get("delay_days"))
    if delay_days is None:
        delay_days = 3
    if delay_days < 0:
        raise ValueError("delay_days must be 0 or greater.")

    title = str(configuration.get("followup_title") or "Follow-up required").strip() or "Follow-up required"
    scheduled_for = timezone.now() + timedelta(days=delay_days)
    context_data = _resolve_custom_skill_context(organization, params)

    follow_up_task = AgentTask.objects.create(
        organization=organization,
        title=title,
        description=f"Scheduled by custom skill '{custom_skill.name}'.",
        status="pending",
        priority="medium",
        proposed_action={
            "action": "custom_followup",
            "custom_skill_key": custom_skill.key,
            "scheduled_for": scheduled_for.isoformat(),
        },
        suggested_actions=[],
        related_object_type=context_data.get("related_object_type") or "",
        related_object_id=context_data.get("related_object_id"),
        created_by=user if user and getattr(user, "is_authenticated", False) else None,
        source="manual",
    )
    return {
        "message": f"Scheduled follow-up task for {scheduled_for.date().isoformat()}",
        "task_id": follow_up_task.id,
        "scheduled_for": scheduled_for.isoformat(),
    }


def _execute_custom_update_status(custom_skill, params, organization):
    configuration = custom_skill.configuration if isinstance(custom_skill.configuration, dict) else {}
    if isinstance(params, dict) and params.get("target_status") not in (None, ""):
        target_status = str(params.get("target_status")).strip()
    else:
        target_status = str(configuration.get("target_status") or "").strip()
    if not target_status:
        raise ValueError("target_status is required in custom skill configuration.")

    context_data = _resolve_custom_skill_context(organization, params)
    maintenance_request = context_data.get("maintenance_request")
    lease = context_data.get("lease")

    if maintenance_request:
        maintenance_request.status = target_status
        maintenance_request.save(update_fields=["status", "updated_at"])
        return {
            "message": f"Maintenance request #{maintenance_request.id} status updated to {target_status}",
            "related_object_type": "maintenance_request",
            "related_object_id": maintenance_request.id,
            "status": maintenance_request.status,
        }

    if lease:
        lease_status_field = "status" if hasattr(lease, "status") else "renewal_status"
        setattr(lease, lease_status_field, target_status)
        update_fields = [lease_status_field]
        if hasattr(lease, "updated_at"):
            update_fields.append("updated_at")
        lease.save(update_fields=update_fields)
        return {
            "message": f"Lease #{lease.id} {lease_status_field} updated to {target_status}",
            "related_object_type": "lease",
            "related_object_id": lease.id,
            "status": getattr(lease, lease_status_field),
        }

    raise ValueError("No related MaintenanceRequest or Lease found in task context.")


def _execute_custom_log_note(custom_skill, params, organization, user):
    configuration = custom_skill.configuration if isinstance(custom_skill.configuration, dict) else {}
    context_data = _resolve_custom_skill_context(organization, params)
    tenant = context_data.get("tenant")
    if not tenant:
        raise ValueError("Tenant not found in task context.")

    note_template = str(configuration.get("note_template") or "").strip() or "Internal note."
    context = _build_custom_template_context(
        organization=organization,
        user=user,
        tenant=tenant,
        lease=context_data.get("lease"),
        extra_fields=params if isinstance(params, dict) else {},
    )
    body = render_document_template_content(note_template, context)
    sender = _resolve_sender(organization, user)
    if not sender:
        raise ValueError("Unable to resolve a sender for this organization.")

    note_message = Message.objects.create(
        sender=sender,
        recipient_tenant=tenant,
        organization=organization,
        subject=str(configuration.get("note_subject") or "Internal note"),
        body=body,
    )
    return {
        "message": f"Internal note logged for {tenant.first_name} {tenant.last_name}".strip(),
        "message_id": note_message.id,
    }


def _execute_custom_skill(custom_skill, params, organization, user):
    template_type = str(custom_skill.template_type or "").strip().lower()
    if template_type == "send_email":
        return _execute_custom_send_email(custom_skill, params, organization, user)
    if template_type == "generate_document":
        return _execute_custom_generate_document(custom_skill, params, organization, user)
    if template_type == "schedule_followup":
        return _execute_custom_schedule_followup(custom_skill, params, organization, user)
    if template_type == "update_status":
        return _execute_custom_update_status(custom_skill, params, organization)
    if template_type == "log_note":
        return _execute_custom_log_note(custom_skill, params, organization, user)
    if template_type == "send_sms":
        return {
            "success": False,
            "message": "SMS integration not yet configured. Enable Twilio in settings.",
        }
    return {"success": True, "message": "Custom skill executed"}


def execute_create_listing(organization, user, unit_id):
    """Toggle a unit to listed status."""
    unit = Unit.objects.filter(organization=organization, id=int(unit_id)).first()
    if not unit:
        return {"success": False, "message": "Unit not found."}
    if unit.is_listed:
        return {
            "message": f"Unit {unit.unit_number} at {unit.property.name} is already listed.",
            "unit_id": unit.id,
        }
    unit.is_listed = True
    unit.save(update_fields=["is_listed", "listing_slug", "updated_at"])
    return {
        "message": f"Listing created for Unit {unit.unit_number} at {unit.property.name}.",
        "unit_id": unit.id,
    }


def execute_create_listings_bulk(organization, user, property_id=None):
    """Bulk-list all vacant, unlisted units."""
    units = (
        Unit.objects.filter(organization=organization, is_listed=False, is_available=True)
        .exclude(leases__is_active=True)
        .select_related("property")
    )
    if property_id:
        units = units.filter(property_id=int(property_id))
    created = []
    for unit in units:
        unit.is_listed = True
        unit.save(update_fields=["is_listed", "listing_slug", "updated_at"])
        created.append(f"Unit {unit.unit_number} at {unit.property.name}")
    if not created:
        return {"message": "No vacant unlisted units found."}
    return {
        "message": f"Created {len(created)} listings.",
        "count": len(created),
        "listings": created,
    }


def execute_send_screening_consent(organization, user, screening_id):
    """Send screening consent email for a specific screening request."""
    screening = ScreeningRequest.objects.filter(
        organization=organization, id=int(screening_id)
    ).first()
    if not screening:
        return {"success": False, "message": f"Screening request #{screening_id} not found."}
    try:
        link = _send_screening_consent_email(screening, organization, _landlord_user(organization))
        name = _to_name(
            f"{screening.tenant.first_name} {screening.tenant.last_name}"
            if screening.tenant
            else None,
            "tenant",
        )
        result = {
            "message": f"Screening consent sent to {name}.",
            "screening_id": screening.id,
            "consent_link": link,
        }
        return _append_email_warning(result)
    except Exception as e:
        logger.exception("Failed to send screening consent for screening=%s", screening.id)
        return {
            "message": f"Consent prepared but email delivery failed.",
            "screening_id": screening.id,
        }


def execute_send_screening_consent_bulk(organization, user):
    """Send screening consent to all approved applicants who haven't been screened yet."""
    approved_apps = RentalApplication.objects.filter(
        organization=organization, status=RentalApplication.STATUS_APPROVED
    ).select_related("unit")
    sent, skipped = [], []
    for app in approved_apps:
        tenant = Tenant.objects.filter(organization=organization, email__iexact=app.email).first()
        if not tenant:
            tenant = Tenant.objects.create(
                organization=organization,
                first_name=app.first_name,
                last_name=app.last_name,
                email=app.email,
                phone=app.phone,
                date_of_birth=app.date_of_birth,
            )
        if ScreeningRequest.objects.filter(organization=organization, tenant=tenant).exists():
            skipped.append(_to_name(f"{app.first_name} {app.last_name}"))
            continue
        screening = ScreeningRequest.objects.create(
            tenant=tenant,
            requested_by=_landlord_user(organization) or user,
            organization=organization,
            status=ScreeningRequest.STATUS_PENDING,
            consent_status=ScreeningRequest.CONSENT_PENDING,
            tenant_email=app.email,
        )
        screening.consent_token = _generate_screening_token()
        screening.save(update_fields=["consent_token", "updated_at"])
        try:
            _send_screening_consent_email(screening, organization, _landlord_user(organization))
            sent.append(_to_name(f"{tenant.first_name} {tenant.last_name}"))
        except Exception:
            logger.exception("Bulk screening consent failed for app=%s", app.id)
            skipped.append(_to_name(f"{tenant.first_name} {tenant.last_name}"))
    if not sent:
        return _append_email_warning({"message": "No approved applications need screening consent."})
    result = {
        "message": f"Sent consent to {len(sent)} applicants.",
        "count": len(sent),
        "skipped": skipped,
    }
    return _append_email_warning(result)


def execute_send_lease_document(organization, user, lease_id):
    """Generate lease document and send for signing."""
    lease = Lease.objects.filter(organization=organization, id=int(lease_id)).select_related(
        "unit__property", "tenant"
    ).first()
    if not lease:
        return {"success": False, "message": "Lease not found."}
    actor = user or _landlord_user(organization)
    try:
        _ensure_lease_document(lease, actor)
    except Exception:
        logger.exception("Failed to generate lease document for lease=%s", lease.id)
        return {"success": False, "message": "Failed to generate lease document."}

    if not lease.signing_token:
        lease.signing_token = uuid.uuid4().hex
        while Lease.objects.filter(signing_token=lease.signing_token).exclude(id=lease.id).exists():
            lease.signing_token = uuid.uuid4().hex

    lease.signature_status = Lease.SIGNATURE_SENT
    lease.save(update_fields=["signing_token", "signature_status", "updated_at"])
    tenant_name = _tenant_name(lease.tenant)
    signing_link = f"/lease/sign/{lease.signing_token}"
    property_name = lease.unit.property.name if lease.unit and lease.unit.property else ""
    landlord = _landlord_user(organization)
    landlord_name = _to_name(
        landlord.get_full_name() if landlord else None,
        _to_name(getattr(landlord, "username", ""), "Landlord"),
    )
    try:
        send_lease_signing_request(
            tenant_email=lease.tenant.email if lease.tenant else "",
            tenant_name=tenant_name,
            property_name=property_name,
            landlord_name=landlord_name,
            signing_link=signing_link,
            organization=organization,
        )
    except Exception:
        logger.exception("Lease signing email failed for lease=%s", lease.id)
        return {
            "message": f"Lease prepared but signing email failed.",
            "lease_id": lease.id,
            "signing_link": signing_link,
        }
    result = {
        "message": f"Lease document sent to {tenant_name} for signing.",
        "lease_id": lease.id,
        "signing_link": signing_link,
    }
    return _append_email_warning(result)


def execute_create_journal_entry(
    organization,
    user,
    memo=None,
    entry_date=None,
    line_items=None,
    debit_account=None,
    credit_account=None,
    amount=None,
    **extra,
):
    """Create a balanced double-entry journal entry."""
    from .models import JournalEntry, JournalEntryLine

    memo = _clean_text(memo or extra.get("description"), "Agent-generated journal entry")
    entry_date = _to_date(entry_date, timezone.now().date())
    lines = []

    if isinstance(line_items, list) and line_items:
        for line in line_items:
            if not isinstance(line, dict):
                continue
            account = _resolve_account(
                organization,
                line.get("account") or line.get("account_id") or line.get("account_code") or line.get("name"),
            )
            if not account:
                return {"success": False, "message": "Unknown account in journal line."}
            debit = _to_decimal(line.get("debit") or line.get("debit_amount"), Decimal("0.00"))
            credit = _to_decimal(line.get("credit") or line.get("credit_amount"), Decimal("0.00"))
            if debit > 0 and credit > 0:
                return {"success": False, "message": "Line cannot have both debit and credit."}
            if debit <= 0 and credit <= 0:
                return {"success": False, "message": "Line must have a positive debit or credit."}
            lines.append(
                {
                    "account": account,
                    "debit_amount": debit,
                    "credit_amount": credit,
                    "description": _clean_text(line.get("description"), memo),
                }
            )
    else:
        d_acct = _resolve_account(organization, debit_account)
        c_acct = _resolve_account(organization, credit_account)
        if not d_acct or not c_acct:
            return {"success": False, "message": "Missing or unknown debit/credit account."}
        amt = _to_decimal(amount)
        if not amt or amt <= 0:
            return {"success": False, "message": "Amount must be positive."}
        lines = [
            {
                "account": d_acct,
                "debit_amount": amt,
                "credit_amount": Decimal("0.00"),
                "description": memo,
            },
            {
                "account": c_acct,
                "debit_amount": Decimal("0.00"),
                "credit_amount": amt,
                "description": memo,
            },
        ]

    if not lines:
        return {"success": False, "message": "No valid journal lines provided."}

    total_debit = sum(l["debit_amount"] for l in lines)
    total_credit = sum(l["credit_amount"] for l in lines)
    if total_debit != total_credit:
        return {"success": False, "message": "Debits and credits must balance."}

    with db_transaction.atomic():
        je = JournalEntry.objects.create(
            organization=organization,
            entry_date=entry_date,
            memo=memo[:500],
            status=JournalEntry.STATUS_POSTED,
            source_type="agent_skill",
            posted_at=timezone.now(),
            created_by=user or _landlord_user(organization),
        )
        JournalEntryLine.objects.bulk_create(
            [
                JournalEntryLine(
                    journal_entry=je,
                    organization=organization,
                    account=l["account"],
                    debit_amount=l["debit_amount"],
                    credit_amount=l["credit_amount"],
                    description=l["description"],
                )
                for l in lines
            ]
        )

    return {"message": f"Journal entry #{je.id} created.", "journal_entry_id": je.id}


def execute_send_rent_reminder_bulk(organization, user):
    """Send payment reminders to all tenants with outstanding balances."""
    sent, messages = [], []
    active_leases = Lease.objects.filter(
        organization=organization, is_active=True
    ).select_related("tenant", "unit")
    for lease in active_leases:
        tenant = lease.tenant
        if not tenant:
            continue
        balance, entry = _latest_lease_balance(lease)
        if not entry or balance <= 0:
            continue
        recipient = _tenant_user(tenant)
        if not recipient:
            continue
        msg = f"Payment reminder: Outstanding balance of ${balance:.2f} for Unit {lease.unit.unit_number if lease.unit else 'N/A'}."
        _notify(organization, recipient, "Rent reminder", msg, notification_type=Notification.TYPE_RENT_DUE)
        sent.append(tenant.id)
        messages.append(f"{_tenant_name(tenant)} (${balance:.2f})")
    if not sent:
        return _append_email_warning({"message": "No tenants have outstanding balances."})
    result = {
        "message": f"Sent reminders to {len(sent)} tenants.",
        "count": len(sent),
        "details": messages,
    }
    return _append_email_warning(result)


def execute_pipeline_insights(organization, user, **params):
    """Surface insights for the current leasing pipeline."""
    from .models import Lead, RentalApplication, Lease

    total_leads = Lead.objects.filter(organization=organization).count()
    new_leads = Lead.objects.filter(organization=organization, stage="new").count()
    contacted = Lead.objects.filter(organization=organization, stage="contacted").count()
    qualified = Lead.objects.filter(organization=organization, stage="qualified").count()

    total_apps = RentalApplication.objects.filter(organization=organization).count()
    pending_apps = RentalApplication.objects.filter(
        organization=organization, status__in=["submitted", "pending", "under_review"]
    ).count()
    approved_apps = RentalApplication.objects.filter(
        organization=organization, status="approved"
    ).count()
    denied_apps = RentalApplication.objects.filter(
        organization=organization, status="denied"
    ).count()

    active_leases = Lease.objects.filter(
        organization=organization, is_active=True
    ).count()

    conversion_rate = round((approved_apps / total_apps * 100), 1) if total_apps > 0 else 0

    return {
        "pipeline_summary": {
            "total_leads": total_leads,
            "new_leads": new_leads,
            "contacted": contacted,
            "qualified": qualified,
        },
        "applications": {
            "total": total_apps,
            "pending": pending_apps,
            "approved": approved_apps,
            "denied": denied_apps,
            "conversion_rate": f"{conversion_rate}%",
        },
        "active_leases": active_leases,
        "message": f"Pipeline: {total_leads} leads, {pending_apps} pending applications, {approved_apps} approved, {active_leases} active leases. Conversion rate: {conversion_rate}%.",
    }


def execute_expense_categorizer(organization, user, **params):
    """Suggest category for an expense or transaction description."""
    description = str(params.get("description", "")).strip()
    amount = params.get("amount", None)

    if not description:
        return {"error": "Please provide a description to categorize."}

    from .models import AccountingCategory

    categories = AccountingCategory.objects.filter(
        organization=organization,
        account_type="expense",
        is_header=False,
    ).values_list("name", "account_code")

    category_list = [{"name": name, "code": code} for name, code in categories]

    if not category_list:
        return {
            "error": "No expense categories found. Please set up your chart of accounts first."
        }

    description_lower = description.lower()
    suggestions = []

    keyword_map = {
        "repair": ["Repairs & Maintenance", "5300"],
        "maintenance": ["Repairs & Maintenance", "5300"],
        "plumbing": ["Repairs & Maintenance", "5300"],
        "electric": ["Utilities", "5200"],
        "water": ["Utilities", "5200"],
        "gas": ["Utilities", "5200"],
        "utility": ["Utilities", "5200"],
        "insurance": ["Insurance", "5400"],
        "tax": ["Property Taxes", "5500"],
        "mortgage": ["Mortgage Interest", "5100"],
        "interest": ["Mortgage Interest", "5100"],
        "legal": ["Professional Services", "5600"],
        "accounting": ["Professional Services", "5600"],
        "advertising": ["Advertising", "5700"],
        "marketing": ["Advertising", "5700"],
        "cleaning": ["Cleaning & Janitorial", "5350"],
        "landscaping": ["Landscaping", "5360"],
        "pest": ["Pest Control", "5370"],
        "supplies": ["Supplies", "5800"],
        "office": ["Office Expense", "5850"],
        "travel": ["Travel", "5900"],
        "management": ["Management Fees", "5150"],
    }

    for keyword, (cat_name, cat_code) in keyword_map.items():
        if keyword in description_lower:
            suggestions.append({"name": cat_name, "code": cat_code, "confidence": "high", "match": keyword})

    if not suggestions:
        return {
            "description": description,
            "suggestions": [],
            "all_categories": category_list[:20],
            "message": f"No automatic match found for '{description}'. Here are your available expense categories.",
        }

    return {
        "description": description,
        "amount": amount,
        "suggestions": suggestions,
        "message": f"Suggested category for '{description}': {suggestions[0]['name']} ({suggestions[0]['code']})",
    }


def execute_create_task_only(organization, user):
    return {"message": "Task placeholder acknowledged."}


SKILL_REGISTRY = {
    "send_notice": {
        "description": "Send a notice or document to a tenant",
        "parameters": {
            "tenant_id": {"type": "integer", "required": True},
            "template": {
                "type": "string",
                "required": True,
                "options": [
                    "late_rent_notice",
                    "lease_violation",
                    "maintenance_entry",
                    "rent_increase",
                    "notice_to_vacate",
                    "welcome_letter",
                ],
            },
        },
        "handler": "execute_send_notice",
    },
    "apply_late_fee": {
        "description": "Apply a late fee to a lease",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
        },
        "handler": "execute_apply_late_fee",
    },
    "record_payment": {
        "description": "Record a rent payment for a tenant",
        "parameters": {
            "tenant_id": {"type": "integer", "required": True},
            "amount": {"type": "decimal", "required": True},
            "method": {"type": "string", "default": "manual"},
        },
        "handler": "execute_record_payment",
    },
    "send_message": {
        "description": "Send a message to a tenant",
        "parameters": {
            "tenant_id": {"type": "integer", "required": True},
            "message": {"type": "string", "required": True},
        },
        "handler": "execute_send_message",
    },
    "get_vacancy_rate": {
        "description": "Get current vacancy rate and unit status",
        "parameters": {},
        "handler": "execute_get_vacancy_rate",
    },
    "get_overdue_tenants": {
        "description": "List tenants with overdue rent",
        "parameters": {},
        "handler": "execute_get_overdue_tenants",
    },
    "get_revenue_summary": {
        "description": "Get revenue summary for current or specified month",
        "parameters": {
            "month": {"type": "string", "required": False, "description": "YYYY-MM format"},
        },
        "handler": "execute_get_revenue_summary",
    },
    "generate_rent_charges": {
        "description": "Generate monthly rent charges for all active leases",
        "parameters": {
            "month": {"type": "string", "required": False},
        },
        "handler": "execute_generate_rent_charges",
    },
    "assign_vendor": {
        "description": "Assign a vendor to a maintenance request",
        "parameters": {
            "request_id": {"type": "integer", "required": True},
            "vendor_id": {"type": "integer", "required": True},
        },
        "handler": "execute_assign_vendor",
    },
    "find_applications": {
        "description": "Search for rental applications by applicant name and/or status. Use this to look up an application ID before approving or denying.",
        "parameters": {
            "applicant_name": {"type": "string", "required": False, "description": "Full or partial name of the applicant"},
            "status": {"type": "string", "required": False, "description": "Filter by status", "options": ["submitted", "under_review", "approved", "denied", "withdrawn"]},
        },
        "handler": "execute_find_applications",
    },
    "approve_application": {
        "description": "Approve a rental application by its ID. Use find_applications first to get the application_id if you only have a name.",
        "parameters": {
            "application_id": {"type": "integer", "required": True},
        },
        "handler": "execute_approve_application",
    },
    "send_renewal_offer": {
        "description": "Send a lease renewal offer to a tenant",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
            "new_rent": {"type": "decimal", "required": False},
            "term_months": {"type": "integer", "default": 12},
        },
        "handler": "execute_send_renewal_offer",
    },
    "get_property_summary": {
        "description": "Get summary of a property including units, occupancy, revenue",
        "parameters": {
            "property_id": {"type": "integer", "required": False},
        },
        "handler": "execute_get_property_summary",
    },
    "email_tenants": {
        "description": "Send bulk email to tenants",
        "parameters": {
            "filter": {"type": "string", "options": ["all_active", "overdue", "expiring_soon"]},
            "subject": {"type": "string", "required": True},
            "message": {"type": "string", "required": True},
        },
        "handler": "execute_email_tenants",
    },
    "create_notification": {
        "description": "Create an in-app notification for a tenant, landlord, or both",
        "parameters": {
            "message": {"type": "string", "required": True},
            "target": {"type": "string", "options": ["tenant", "landlord", "both"], "default": "landlord"},
            "tenant_id": {"type": "integer", "required": False},
        },
        "handler": "execute_create_notification",
    },
    "update_maintenance_priority": {
        "description": "Update the priority of a maintenance request",
        "parameters": {
            "request_id": {"type": "integer", "required": True},
            "priority": {"type": "string", "required": True, "options": ["low", "medium", "high", "emergency"]},
        },
        "handler": "execute_update_maintenance_priority",
    },
    "update_maintenance_status": {
        "description": "Update the status of a maintenance request",
        "parameters": {
            "request_id": {"type": "integer", "required": True},
            "status": {"type": "string", "required": True, "options": ["open", "in_progress", "completed", "cancelled"]},
        },
        "handler": "execute_update_maintenance_status",
    },
    "flag_for_review": {
        "description": "Flag an item for manual landlord review",
        "parameters": {
            "message": {"type": "string", "required": False},
        },
        "handler": "execute_flag_for_review",
    },
    "create_work_order": {
        "description": "Create a work order from a maintenance request and assign a vendor",
        "parameters": {
            "request_id": {"type": "integer", "required": True},
            "vendor_id": {"type": "integer", "required": False},
            "title": {"type": "string", "required": False},
            "description": {"type": "string", "required": False},
            "priority": {"type": "string", "required": False, "options": ["low", "medium", "high", "emergency"]},
        },
        "handler": "execute_create_work_order",
    },
    "create_listing": {
        "description": "Create a public listing for a vacant unit",
        "parameters": {
            "unit_id": {"type": "integer", "required": True},
        },
        "handler": "execute_create_listing",
    },
    "create_listings_bulk": {
        "description": "Bulk-create listings for all vacant unlisted units",
        "parameters": {
            "property_id": {
                "type": "integer",
                "required": False,
                "description": "Limit to a specific property",
            },
        },
        "handler": "execute_create_listings_bulk",
    },
    "send_screening_consent": {
        "description": "Send screening consent email to a tenant",
        "parameters": {
            "screening_id": {"type": "integer", "required": True},
        },
        "handler": "execute_send_screening_consent",
    },
    "send_screening_consent_bulk": {
        "description": "Send screening consent to all approved applicants who need screening",
        "parameters": {},
        "handler": "execute_send_screening_consent_bulk",
    },
    "send_lease_document": {
        "description": "Generate a lease document and send it to the tenant for signing",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
        },
        "handler": "execute_send_lease_document",
    },
    "create_journal_entry": {
        "description": "Create a balanced double-entry journal entry",
        "parameters": {
            "memo": {"type": "string", "required": False},
            "entry_date": {"type": "string", "required": False, "description": "YYYY-MM-DD format"},
            "debit_account": {
                "type": "string",
                "required": False,
                "description": "Account code, name, or ID for debit side",
            },
            "credit_account": {
                "type": "string",
                "required": False,
                "description": "Account code, name, or ID for credit side",
            },
            "amount": {"type": "decimal", "required": False, "description": "Amount for simple 2-line entry"},
            "line_items": {
                "type": "array",
                "required": False,
                "description": "Array of {account, debit, credit, description} for multi-line entries",
                "items": {
                    "type": "object",
                    "properties": {
                        "account": {
                            "type": "string",
                            "description": "Account code, name, or ID",
                        },
                        "debit": {"type": "number", "description": "Debit amount"},
                        "credit": {"type": "number", "description": "Credit amount"},
                        "description": {
                            "type": "string",
                            "description": "Line description",
                        },
                    },
                },
            },
        },
        "handler": "execute_create_journal_entry",
    },
    "send_rent_reminder_bulk": {
        "description": "Send payment reminders to all tenants with outstanding balances",
        "parameters": {},
        "handler": "execute_send_rent_reminder_bulk",
    },
    "pipeline_insights": {
        "description": "Surface insights for the current leasing pipeline including leads, applications, and conversion rates.",
        "parameters": {},
        "handler": "execute_pipeline_insights",
    },
    "expense_categorizer": {
        "description": "Suggest category for expense and transaction items based on description.",
        "parameters": {
            "description": {
                "type": "string",
                "required": True,
                "description": "Expense or transaction description to categorize",
            },
            "amount": {
                "type": "number",
                "required": False,
                "description": "Transaction amount",
            },
        },
        "handler": "execute_expense_categorizer",
    },
}


def get_tool_definitions():
    tools = []
    for name, definition in SKILL_REGISTRY.items():
        properties = {}
        required = []
        for param_name, param_spec in definition.get("parameters", {}).items():
            param_type = param_spec.get("type", "string")
            json_type = "number" if param_type == "decimal" else param_type
            if json_type not in {"string", "integer", "number", "boolean", "array", "object"}:
                json_type = "string"
            schema = {"type": json_type}
            if param_spec.get("description"):
                schema["description"] = param_spec["description"]
            if param_spec.get("options"):
                schema["enum"] = list(param_spec["options"])
            if json_type == "array" and param_spec.get("items"):
                schema["items"] = param_spec["items"]
            properties[param_name] = schema
            if param_spec.get("required"):
                required.append(param_name)
        tools.append(
            {
                "name": name,
                "description": definition.get("description", ""),
                "input_schema": {
                    "type": "object",
                    "properties": properties,
                    "required": required,
                },
            }
        )
    return tools


def execute_skill(skill_name, params, organization, user):
    if skill_name in SKILL_REGISTRY:
        definition = SKILL_REGISTRY[skill_name]
        try:
            normalized = _normalize_params(skill_name, params)
            handler_name = definition.get("handler")
            handler = globals().get(handler_name)
            if not callable(handler):
                raise ValueError(f"Skill handler '{handler_name}' is not configured.")
            result = handler(organization=organization, user=user, **normalized)
            return {
                "success": True,
                "skill": skill_name,
                "params": _json_safe(normalized),
                "result": _json_safe(result),
            }
        except Exception as exc:
            return {
                "success": False,
                "skill": skill_name,
                "error": str(exc),
                "params": _json_safe(params if isinstance(params, dict) else {}),
            }

    custom_skill = CustomSkill.objects.filter(
        organization=organization,
        key=skill_name,
        is_active=True,
    ).first()
    if not custom_skill:
        return {"success": False, "skill": skill_name, "error": "Unknown skill."}

    try:
        result = _execute_custom_skill(custom_skill, params, organization, user)
        if isinstance(result, dict) and "success" in result and set(result.keys()) <= {"success", "message"}:
            return result
        return {
            "success": True,
            "skill": skill_name,
            "params": _json_safe(params if isinstance(params, dict) else {}),
            "result": _json_safe(result),
        }
    except Exception as exc:
        return {
            "success": False,
            "skill": skill_name,
            "error": str(exc),
            "params": _json_safe(params if isinstance(params, dict) else {}),
        }


def _get_action_details(task):
    details = getattr(task, "proposed_action", None)
    return details if isinstance(details, dict) else {}


def _normalize_status(value):
    return _clean_text(value).lower().replace("-", "_").replace(" ", "_")


def generate_preview(task):
    return _get_action_details(task) or {}


def execute_task(task):
    """
    Route a task to the appropriate executor based on proposed_action.action_type.
    Returns (success: bool, result: dict)
    """

    details = _get_action_details(task)
    action_type = _normalize_status(
        details.get("action_type") or details.get("action")
    )

    skill_adapted_executors = {
        "create_notification": execute_create_notification,
        "update_maintenance_priority": execute_update_maintenance_priority,
        "update_maintenance_status": execute_update_maintenance_status,
        "flag_for_review": execute_flag_for_review,
        "create_work_order": execute_create_work_order,
        "apply_late_fee": execute_apply_late_fee,
        "approve_application": execute_approve_application,
        "generate_rent_charges": execute_generate_rent_charges,
        "create_task": execute_create_task_only,
        "create_listing": execute_create_listing,
        "create_listings_bulk": execute_create_listings_bulk,
        "send_screening_consent": execute_send_screening_consent,
        "send_screening_consent_bulk": execute_send_screening_consent_bulk,
        "send_lease_document": execute_send_lease_document,
        "create_journal_entry": execute_create_journal_entry,
        "send_rent_reminder_bulk": execute_send_rent_reminder_bulk,
        "send_late_notice": execute_send_notice,
        "send_reminder": execute_send_notice,
        "send_lease_renewal_notice": execute_send_renewal_offer,
    }

    if action_type not in skill_adapted_executors:
        return True, {
            "message": (
                f'Task completed. Action type "{action_type or "unspecified"}" '
                "noted for manual follow-up."
            )
        }

    handler = skill_adapted_executors[action_type]
    details = task.proposed_action if isinstance(task.proposed_action, dict) else {}
    organization = getattr(task, "organization", None)
    user = getattr(organization, "owner", None) if organization else None
    try:
        if action_type in {"send_late_notice", "send_reminder"}:
            tenant_id = details.get("tenant_id") or details.get("tenant")
            result = handler(
                organization=organization,
                user=user,
                tenant_id=tenant_id,
                template="late_rent_notice",
            )
        elif action_type == "send_lease_renewal_notice":
            lease_id = details.get("lease_id") or details.get("lease")
            result = handler(organization=organization, user=user, lease_id=lease_id)
        else:
            result = handler(organization=organization, user=user, **details)
        success = result.get("success", True) if isinstance(result, dict) else True
        return success, result
    except Exception as e:
        return False, {"error": str(e)}
