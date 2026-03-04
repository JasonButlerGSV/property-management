import logging
import uuid
from calendar import monthrange
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import transaction as db_transaction
from django.db.models import Q, Sum
from django.utils import timezone
from django.utils.text import slugify

from .emails import (
    send_application_status_update,
    send_lease_signing_request,
    send_screening_consent_request,
    send_lease_fully_executed,
)
from .email_utils import send_bulk_tenant_message, send_lease_welcome_email
from .agent_memory import MEMORY_TYPE_INTERACTION, MEMORY_TYPE_REASONING, store_memory
from .official_skill_manifest import (
    get_aliases_for_key,
    get_manifest_entry,
    resolve_skill_alias,
)
from .models import (
    AccountingPeriod,
    AgentProfile,
    AgentTask,
    CustomSkill,
    AgentActivityLog,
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
    JournalEntry,
    Transaction,
)
from .rent_charges import generate_rent_charges_for_organization
from .signals import recalculate_lease_balances
from .utils import _build_lease_context, render_document_template_content, render_template_html_to_pdf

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


def execute_maintenance_assign(organization, user, request_id, vendor_id):
    """Assign a vendor to a maintenance request."""
    from .models import MaintenanceRequest, Vendor

    req = _resolve_maintenance_request_by_id(organization, request_id)
    if not req:
        raise ValueError("Maintenance request not found.")

    vendor_pk = _to_int(vendor_id)
    if not vendor_pk:
        raise ValueError("vendor_id is required.")

    vendor = Vendor.objects.filter(
        organization=organization,
        id=vendor_pk,
        is_active=True,
    ).first()
    if not vendor:
        raise ValueError("Vendor not found or inactive.")

    req.assigned_vendor = vendor
    update_fields = ["assigned_vendor", "updated_at"]
    if req.status == MaintenanceRequest.STATUS_SUBMITTED:
        req.status = MaintenanceRequest.STATUS_ACKNOWLEDGED
        update_fields.append("status")
    req.save(update_fields=update_fields)

    return {
        "message": f"Maintenance request #{req.id} assigned to vendor #{vendor.id}.",
        "maintenance_request_id": req.id,
        "vendor_id": vendor.id,
    }


def execute_maintenance_start_work(organization, user, work_order_id):
    """Mark a work order as in-progress."""
    from .models import MaintenanceRequest, WorkOrder

    work_order = _resolve_work_order(organization, work_order_id)
    if work_order.status == WorkOrder.STATUS_COMPLETED:
        raise ValueError("Cannot start a completed work order.")
    if work_order.status == WorkOrder.STATUS_REJECTED:
        raise ValueError("Cannot start a rejected work order.")

    actor = user if user and getattr(user, "is_authenticated", False) else None
    work_order.status = WorkOrder.STATUS_IN_PROGRESS
    work_order.updated_at = timezone.now()
    work_order.save(update_fields=["status", "updated_at"])

    maintenance_request = work_order.maintenance_request
    if maintenance_request is not None:
        if maintenance_request.status not in {MaintenanceRequest.STATUS_COMPLETED, MaintenanceRequest.STATUS_CANCELLED}:
            maintenance_request.status = MaintenanceRequest.STATUS_IN_PROGRESS
            maintenance_request.updated_at = timezone.now()
            maintenance_request.save(update_fields=["status", "updated_at"])

    _add_work_order_note(
        work_order=work_order,
        actor=actor,
        message="Work order marked in progress.",
        is_vendor=False,
    )

    return {
        "message": f"Work order #{work_order.id} marked as in progress.",
        "work_order_id": work_order.id,
    }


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


def _parse_datetime(raw):
    if isinstance(raw, datetime):
        parsed = raw
    else:
        if not raw:
            return None
        raw_value = str(raw).strip().replace("Z", "+00:00")
        try:
            parsed = datetime.fromisoformat(raw_value)
        except (TypeError, ValueError):
            try:
                parsed = datetime.strptime(raw_value, "%Y-%m-%d")
            except (TypeError, ValueError):
                return None

    if timezone.is_naive(parsed):
        return timezone.make_aware(parsed)
    return parsed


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


def _normalize_skill_key(skill_key):
    if skill_key is None:
        return ""
    return str(skill_key).strip().lower()


def _resolve_skill_registry_key(skill_key):
    normalized = _normalize_skill_key(skill_key)
    resolved = resolve_skill_alias(normalized)
    if resolved in SKILL_REGISTRY:
        return resolved

    if "_" in normalized and "." not in normalized:
        parts = normalized.split("_")
        for i in range(1, len(parts)):
            candidate = "_".join(parts[:i]) + "." + "_".join(parts[i:])
            candidate_resolved = resolve_skill_alias(candidate)
            if candidate_resolved in SKILL_REGISTRY:
                return candidate_resolved

    return resolved


def _coerce_skill_list(raw_skills):
    if raw_skills is None:
        return None
    if not isinstance(raw_skills, (list, tuple, set)):
        return None
    normalized = []
    for skill in raw_skills:
        resolved = _resolve_skill_registry_key(skill)
        if resolved:
            normalized.append(resolved)
    return sorted(set(normalized))


def _collect_org_skill_caps(organization):
    "Return all normalized skills attached to active agent profiles for org."
    if not organization or not getattr(organization, "id", None):
        return []

    from .models import AgentProfile

    collected = set()
    for profile in AgentProfile.objects.filter(organization=organization, is_active=True).only("skills"):
        for skill in profile.skills or []:
            resolved = _resolve_skill_registry_key(skill)
            if resolved:
                collected.add(resolved)
    return sorted(collected)


def get_execution_skills_for_organization(organization):
    """Return normalized skills available to execute against for a given organization."""
    return _collect_org_skill_caps(organization)


def _normalize_params(skill_name, params):
    definition = SKILL_REGISTRY[skill_name]
    raw_params = params if isinstance(params, dict) else {}
    if skill_name == "finance.record_income":
        raw_params = dict(raw_params)
        if "revenue_account_id" not in raw_params and "source_account_id" in raw_params:
            raw_params["revenue_account_id"] = raw_params["source_account_id"]
        if (
            "deposit_to_account_id" not in raw_params
            and "target_account_id" in raw_params
        ):
            raw_params["deposit_to_account_id"] = raw_params["target_account_id"]

    elif skill_name == "finance.record_expense":
        raw_params = dict(raw_params)
        if "expense_account_id" not in raw_params and "source_account_id" in raw_params:
            raw_params["expense_account_id"] = raw_params["source_account_id"]
        if (
            "paid_from_account_id" not in raw_params
            and "target_account_id" in raw_params
        ):
            raw_params["paid_from_account_id"] = raw_params["target_account_id"]

    elif skill_name == "finance.record_transfer":
        raw_params = dict(raw_params)
        if "from_account_id" not in raw_params and "source_account_id" in raw_params:
            raw_params["from_account_id"] = raw_params["source_account_id"]
        if "to_account_id" not in raw_params and "target_account_id" in raw_params:
            raw_params["to_account_id"] = raw_params["target_account_id"]

    normalized = {}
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


def _required_primitives_for_skill(skill_name):
    manifest_entry = get_manifest_entry(skill_name) or {}
    required = manifest_entry.get("required_primitives", [])
    if not isinstance(required, list):
        return []
    normalized = []
    seen = set()
    for required_key in required:
        resolved = resolve_skill_alias(required_key)
        if not resolved or resolved in seen:
            continue
        seen.add(resolved)
        normalized.append(resolved)
    return normalized


def _canonicalize_required_primitives(required_primitives):
    if not isinstance(required_primitives, list):
        return []
    normalized = []
    seen = set()
    for required_key in required_primitives:
        resolved = resolve_skill_alias(required_key)
        if not resolved or resolved in seen:
            continue
        seen.add(resolved)
        normalized.append(resolved)
    return normalized


def _normalize_chain_mode(skill_name):
    chain_mode = (get_manifest_entry(skill_name) or {}).get("chain_mode", "best_effort")
    if chain_mode not in {"best_effort", "transactional"}:
        return "best_effort"
    return chain_mode


def _enforce_industry_prerequisites(skill_name, available_skills=None):
    manifest_entry = get_manifest_entry(skill_name) or {}
    if manifest_entry.get("layer") != "industry":
        return
    required = _canonicalize_required_primitives(manifest_entry.get("required_primitives"))
    if not required or not available_skills:
        return
    available_set = {
        resolve_skill_alias(item) for item in (available_skills or []) if resolve_skill_alias(item)
    }
    missing = [req for req in required if req not in available_set]
    if missing:
        raise ValueError(
            "Missing required primitive skills for industry execution: "
            + ", ".join(sorted(missing))
        )


def _coerce_handler_result(raw_result, resolved_skill_name, normalized_params):
    payload = {
        "skill": resolved_skill_name,
        "params": _json_safe(normalized_params),
    }

    if raw_result is None:
        payload["success"] = True
        payload["result"] = None
        return payload

    if isinstance(raw_result, dict):
        normalized = dict(raw_result)
        if "ok" in normalized and "success" not in normalized:
            normalized["success"] = bool(normalized.get("ok"))
        if "success" not in normalized:
            normalized["success"] = True

        if (
            normalized.get("success") is False
            and "error" not in normalized
            and normalized.get("summary")
        ):
            normalized["error"] = str(normalized.get("summary"))

        if normalized.get("errors") is not None and not isinstance(normalized.get("errors"), list):
            normalized["errors"] = [_json_safe(normalized.get("errors"))]

        if normalized.get("success") is False and "error" not in normalized and "message" in normalized:
            normalized["error"] = str(normalized.get("message"))

        payload.update(_json_safe(normalized))
        return payload

    payload["success"] = True
    payload["result"] = _json_safe(raw_result)
    return payload


_AGENT_MEMORY_SKILL_MAP = {
    "pm.send_notice": [MEMORY_TYPE_INTERACTION],
    "send_notice": [MEMORY_TYPE_INTERACTION],
    "send_reminder": [MEMORY_TYPE_INTERACTION],
    "send_late_notice": [MEMORY_TYPE_INTERACTION],
    "pm.send_rent_reminders": [MEMORY_TYPE_INTERACTION],
    "pm.record_payment": [MEMORY_TYPE_INTERACTION, MEMORY_TYPE_REASONING],
    "pm.apply_late_fee": [MEMORY_TYPE_INTERACTION, MEMORY_TYPE_REASONING],
    "send_message": [MEMORY_TYPE_INTERACTION],
    "execute_send_message": [MEMORY_TYPE_INTERACTION],
    "pm.send_message": [MEMORY_TYPE_INTERACTION],
    "send_renewal_offer": [MEMORY_TYPE_INTERACTION, MEMORY_TYPE_REASONING],
    "lease.offer_renewal": [MEMORY_TYPE_INTERACTION, MEMORY_TYPE_REASONING],
    "lease.request_renewal": [MEMORY_TYPE_INTERACTION, MEMORY_TYPE_REASONING],
    "lease.accept_renewal": [MEMORY_TYPE_INTERACTION, MEMORY_TYPE_REASONING],
    "lease.decline_renewal": [MEMORY_TYPE_INTERACTION, MEMORY_TYPE_REASONING],
    "send_lease_renewal_notice": [MEMORY_TYPE_INTERACTION, MEMORY_TYPE_REASONING],
}

_AGENT_MEMORY_ENTITIES = {"tenant", "lease", "maintenance_request"}


def _agent_memory_action_types(action_name):
    normalized = str(action_name or "").strip().lower()
    return _AGENT_MEMORY_SKILL_MAP.get(normalized, [])


def _agent_memory_entity_type(entity_type):
    normalized = str(entity_type or "").strip().lower()
    if normalized == "request":
        return "maintenance_request"
    if normalized == "mr":
        return "maintenance_request"
    return normalized


def _agent_memory_entity_id(entity_id):
    if entity_id is None:
        return None
    value = str(entity_id).strip()
    return value if value else None


def _append_memory_entity(entities, entity_type, entity_id):
    normalized_type = _agent_memory_entity_type(entity_type)
    normalized_id = _agent_memory_entity_id(entity_id)
    if not normalized_type or not normalized_id:
        return
    if normalized_type not in _AGENT_MEMORY_ENTITIES:
        return
    key = (normalized_type, normalized_id)
    if key not in entities:
        entities.add(key)


def _extract_agent_memory_entities_from_context_data(context_data):
    entities = set()
    if not isinstance(context_data, dict):
        return []

    tenant = context_data.get("tenant")
    lease = context_data.get("lease")
    maintenance_request = context_data.get("maintenance_request")

    if tenant is not None:
        _append_memory_entity(entities, "tenant", getattr(tenant, "id", None))
    if lease is not None:
        _append_memory_entity(entities, "lease", getattr(lease, "id", None))
    if maintenance_request is not None:
        _append_memory_entity(entities, "maintenance_request", getattr(maintenance_request, "id", None))

    related_type = context_data.get("related_object_type")
    related_id = context_data.get("related_object_id")
    if related_type and related_id:
        _append_memory_entity(entities, related_type, related_id)

    return list(entities)


def _resolve_skill_entities_from_params(organization, params):
    resolved = _resolve_custom_skill_context(organization, params if isinstance(params, dict) else {})
    entities = _extract_agent_memory_entities_from_context_data(resolved)

    if not isinstance(params, dict):
        return entities

    candidate_keys = (
        ("tenant", "tenant"),
        ("tenant_id", "tenant"),
        ("lease", "lease"),
        ("lease_id", "lease"),
        ("maintenance_request", "maintenance_request"),
        ("maintenance_request_id", "maintenance_request"),
        ("request_id", "maintenance_request"),
    )
    for key, entity_type in candidate_keys:
        value = params.get(key)
        if value:
            _append_memory_entity(entities, entity_type, _coerce_int(value))

    return list(entities)


def _resolve_task_entities_from_task(task):
    if not task:
        return []
    entities = set()
    details = _get_action_details(task)
    organization = getattr(task, "organization", None)
    entities.update(_resolve_skill_entities_from_params(organization, details))

    related_type = _agent_memory_entity_type(getattr(task, "related_object_type", ""))
    related_id = getattr(task, "related_object_id", None)
    if related_type and related_id:
        _append_memory_entity(entities, related_type, related_id)

    return list(entities)


def _build_memory_content(action_type, params, result, actor):
    actor_name = getattr(actor, "get_full_name", None)
    actor_label = ""
    if callable(actor_name):
        actor_label = actor_name() or ""
    elif actor is not None:
        actor_label = getattr(actor, "username", "") or ""
    actor_label = str(actor_label).strip()
    action_label = str(action_type or "").strip() or "agent action"
    target_bits = []
    if isinstance(result, dict):
        for key, label in (
            ("tenant", "tenant"),
            ("tenant_id", "tenant_id"),
            ("lease", "lease"),
            ("lease_id", "lease_id"),
            ("maintenance_request", "request"),
            ("maintenance_request_id", "request_id"),
            ("request_id", "request_id"),
        ):
            value = result.get(key)
            if value:
                target_bits.append(f"{label}={value}")
    result_summary = _agent_memory_result_summary(result)
    if actor_label:
        return f"{actor_label} executed {action_label}" + (
            f" with {', '.join(target_bits)}" if target_bits else ""
        ) + (f": {result_summary}" if result_summary else "")
    return f"{action_label}" + (f" ({', '.join(target_bits)})" if target_bits else "") + (
        f": {result_summary}" if result_summary else ""
    )


def _agent_memory_result_summary(result):
    if isinstance(result, dict):
        if str(result.get("message", "")).strip():
            return str(result.get("message")).strip()
        if str(result.get("summary", "")).strip():
            return str(result.get("summary")).strip()
        if str(result.get("result", "")).strip():
            return str(result.get("result")).strip()
        return ""
    if result is None:
        return ""
    return str(result).strip()


def _write_skill_memory(organization, action_type, params, result, actor=None, source="agent_skill", task=None):
    try:
        memory_types = _agent_memory_action_types(action_type)
        if not memory_types:
            return False
        if organization is None:
            return False
        if not isinstance(result, dict) or result.get("success") is False:
            return False

        entities = []
        if task is not None:
            entities = _resolve_task_entities_from_task(task)
        else:
            entities = _resolve_skill_entities_from_params(organization, params)
        if not entities:
            return False

        summary = _agent_memory_result_summary(result)
        content = _build_memory_content(action_type, params, result, actor)
        payload = {"action": action_type, "result": _json_safe(result)}
        if isinstance(params, dict):
            payload["params"] = _json_safe(params)
        if task is not None:
            payload["task_id"] = getattr(task, "id", None)

        for entity_type, entity_id in entities:
            for memory_type in memory_types:
                store_memory(
                    organization=organization,
                    entity_type=entity_type,
                    entity_id=entity_id,
                    content=content,
                    memory_type=memory_type,
                    channel="chat",
                    source=source,
                    summary=(summary or content)[:300],
                    confidence=0.94,
                    created_by=actor if actor and getattr(actor, "id", None) else None,
                    payload=payload,
                )
        return True
    except Exception:
        logger.exception(
            "Failed to write agent memory for action=%s organization=%s",
            action_type,
            getattr(organization, "id", None),
        )
        return False


def _financial_skill_status_enabled():
    return bool(getattr(settings, "ENABLE_FINANCIAL_TOOL_SKILLS", False))


def _is_high_risk_financial_skill(skill_key):
    manifest_entry = get_manifest_entry(skill_key) or {}
    return manifest_entry.get("risk_tier") == "high"


def _is_financial_skill_blocked(skill_key):
    if _financial_skill_status_enabled():
        return False
    manifest_entry = get_manifest_entry(skill_key) or {}
    if manifest_entry.get("layer") != "tool_use":
        return False
    if skill_key in {"billing.bill_approve", "billing.bill_pay", "billing.bill_cancel"}:
        return True
    return _is_high_risk_financial_skill(skill_key)


def _is_planned_skill(skill_key):
    manifest_entry = get_manifest_entry(skill_key) or {}
    status = str(manifest_entry.get("status", "")).strip().lower()
    return status in {"stub", "planned", "wire", "coming_soon"}


def _log_alias_resolution_event(organization, user, requested_skill, resolved_skill):
    if not organization or requested_skill == resolved_skill:
        return
    try:
        actor = (
            user.get_username() if user and getattr(user, "get_username", None) else ""
        )
        AgentActivityLog.objects.create(
            organization=organization,
            event_type="alias_resolved",
            actor=actor,
            target_type="agent_skill",
            target_id=str(resolved_skill or ""),
            metadata={
                "requested_key": requested_skill,
                "resolved_key": resolved_skill,
            },
        )
    except Exception:
        logger.exception(
            "Unable to record alias resolution for skill=%s (%s).",
            requested_skill,
            resolved_skill,
        )


def _coerce_registry_definition(skill_key, definition):
    manifest_entry = get_manifest_entry(skill_key) or {}
    if not isinstance(definition, dict):
        return None
    status = str(
        definition.get("status")
        or manifest_entry.get("status")
        or "live"
    ).strip().lower()
    handler_name = (
        definition.get("handler")
        or manifest_entry.get("handler_key")
        or manifest_entry.get("handler")
    )
    if (not isinstance(handler_name, str) or not handler_name.strip()) and status not in {"stub", "planned", "wire", "coming_soon"}:
        return None
    parameters = definition.get("parameters", {})
    if not isinstance(parameters, dict):
        parameters = {}
    return {
        "canonical_key": skill_key,
        "aliases": get_aliases_for_key(skill_key),
        "description": definition.get("description") or manifest_entry.get("description") or manifest_entry.get("name"),
        "parameters": parameters,
        "handler": handler_name if isinstance(handler_name, str) and handler_name.strip() else None,
        "origin": "manifest",
        "layer": manifest_entry.get("layer", "tool_use"),
        "chain_mode": manifest_entry.get("chain_mode", "best_effort"),
        "handler_key": handler_name,
        "handler_name": handler_name,
        "status": status,
        "risk_tier": manifest_entry.get("risk_tier", "standard"),
        "applicable_channels": manifest_entry.get("applicable_channels", []),
        "examples": manifest_entry.get("examples", []),
        "required_primitives": _canonicalize_required_primitives(
            manifest_entry.get("required_primitives", definition.get("required_primitives", []))
        ),
    }


def _build_manifest_driven_registry(raw_registry):
    normalized = {}
    for raw_key, definition in raw_registry.items():
        normalized_key = str(raw_key or "").strip().lower()
        canonical_key = resolve_skill_alias(normalized_key)
        is_canonical_key = normalized_key == canonical_key
        if not canonical_key:
            continue
        entry = _coerce_registry_definition(canonical_key, definition)
        if not entry:
            continue
        if canonical_key in normalized and is_canonical_key:
            normalized[canonical_key] = entry
            continue
        if canonical_key not in normalized:
            normalized[canonical_key] = entry
    return normalized


def _normalize_status_value(value):
    if value is None:
        return ""
    return str(value).strip().replace("-", "_").replace(" ", "_").lower()


def _resolve_work_order_status_value(raw_status):
    status = _normalize_status_value(raw_status)
    normalized_map = {
        "accept": "accepted",
        "accepted": "accepted",
        "start": "in_progress",
        "begin": "in_progress",
        "inprogress": "in_progress",
        "in_progress": "in_progress",
        "complete": "completed",
        "completed": "completed",
        "done": "completed",
        "cancel": "cancelled",
        "cancelled": "cancelled",
        "canceled": "cancelled",
        "reject": "rejected",
        "rejected": "rejected",
        "assigned": "assigned",
    }
    if not status:
        return ""
    return normalized_map.get(status, status)


def _resolve_ticket_scope(scope):
    normalized = _normalize_status_value(scope)
    if not normalized:
        return "maintenance_request"
    if normalized in {"maintenance", "request", "ticket", "maintenance_request", "maintenance_request_id"}:
        return "maintenance_request"
    if normalized in {"work_order", "workorder", "vendor", "vendor_work_order", "work_order_id"}:
        return "work_order"
    return normalized


def _ensure_work_order_status_valid(work_order, status):
    from .models import WorkOrder

    if status not in {c[0] for c in WorkOrder.STATUS_CHOICES}:
        raise ValueError(
            f"Invalid work order status '{status}'. Allowed: {', '.join(sorted({c[0] for c in WorkOrder.STATUS_CHOICES}))}"
        )


def _raise_stub_skill_error(skill_key):
    raise ValueError(f"Skill '{skill_key}' is currently a stub and not executable yet.")


def execute_operations_update_ticket_status(organization, user, record_type, record_id, status, note=None, notes=None):
    _raise_stub_skill_error("operations.update_ticket_status")
    actor = user if user and getattr(user, "is_authenticated", False) else None
    message = note or notes
    scope = _resolve_ticket_scope(record_type)

    if scope == "maintenance_request":
        return execute_update_maintenance_status(organization=organization, user=user, request_id=record_id, status=status)

    if scope == "work_order":
        normalized_status = _resolve_work_order_status_value(status)
        from .models import WorkOrder

        if not record_id:
            raise ValueError("record_id is required.")
        work_order = _resolve_work_order(organization, record_id)

        _ensure_work_order_status_valid(work_order, normalized_status)
        work_order.status = normalized_status
        work_order.updated_at = timezone.now()
        fields = ["status", "updated_at"]
        if normalized_status == WorkOrder.STATUS_COMPLETED:
            work_order.completed_by = actor
            work_order.completed_date = timezone.now()
            fields.extend(["completed_by", "completed_date"])
            if message is None:
                message = "Work order marked complete."
        elif normalized_status in {WorkOrder.STATUS_ACCEPTED, WorkOrder.STATUS_IN_PROGRESS} and message is None:
            message = f"Work order marked {normalized_status}."
        elif message is None:
            message = f"Work order status changed to {normalized_status}."
        work_order.save(update_fields=fields)
        _add_work_order_note(work_order, actor, _clean_text(message or ""), bool(_resolve_vendor_profile_or_null(organization, user)))
        return {"message": f"Work order status updated to {normalized_status}.", "work_order_id": work_order.id}

    raise ValueError(f"Unsupported record_type '{record_type}'.")


def _resolve_assignee_user(organization, resource_id):
    """Resolve a user resource within the organization for assignment."""
    from django.contrib.auth import get_user_model

    resource_pk = _to_int(resource_id)
    if not resource_pk:
        return None

    return (
        get_user_model()
        .objects.filter(profile__organization=organization, id=resource_pk)
        .select_related("profile")
        .first()
    )


def _ensure_work_order_priority_valid(priority):
    from .models import WorkOrder

    if priority not in {c[0] for c in WorkOrder.PRIORITY_CHOICES}:
        raise ValueError(
            f"Invalid priority '{priority}'. Allowed: {', '.join(sorted({c[0] for c in WorkOrder.PRIORITY_CHOICES}))}"
        )


def execute_operations_update_ticket_priority(organization, user, record_type, record_id, priority, note=None, notes=None):
    """Update ticket priority across domains."""
    _raise_stub_skill_error("operations.update_ticket_priority")
    scope = _resolve_ticket_scope(record_type)
    message = _clean_text(note or notes)

    if scope == "maintenance_request":
        return execute_update_maintenance_priority(
            organization=organization,
            user=user,
            request_id=record_id,
            priority=priority,
        )

    if scope == "work_order":
        work_order = _resolve_work_order(organization, record_id)
        normalized_priority = (priority or "").strip().lower()
        if normalized_priority == "urgent":
            normalized_priority = WorkOrder.PRIORITY_EMERGENCY
        _ensure_work_order_priority_valid(normalized_priority)
        work_order.priority = normalized_priority
        work_order.updated_at = timezone.now()
        work_order.save(update_fields=["priority", "updated_at"])
        if not message:
            message = f"Work order priority changed to {normalized_priority}."
        _add_work_order_note(
            work_order=work_order,
            actor=user if user and getattr(user, "is_authenticated", False) else None,
            message=message,
            is_vendor=bool(_resolve_vendor_profile_or_null(organization, user)),
        )
        return {"message": f"Work order priority updated to {normalized_priority}.", "work_order_id": work_order.id}

    raise ValueError(f"Unsupported record_type '{record_type}'.")


def execute_operations_assign_resource(organization, user, record_type, record_id, resource_id):
    """Assign a resource (vendor or user) to a maintenance request/work order."""
    _raise_stub_skill_error("operations.assign_resource")
    scope = _resolve_ticket_scope(record_type)
    vendor = _resolve_vendor_by_id(organization, resource_id)
    assigned_user = _resolve_assignee_user(organization, resource_id)

    if not vendor and not assigned_user:
        raise ValueError("resource_id must reference a vendor or user in this organization.")

    if scope == "maintenance_request":
        request = _resolve_maintenance_request_by_id(organization, record_id)
        if not request:
            raise ValueError("Maintenance request not found.")
        if not vendor:
            raise ValueError("Maintenance requests can only be assigned to vendors.")
        request.assigned_vendor = vendor
        request.save(update_fields=["assigned_vendor"])
        return {"message": f"Maintenance request #{request.id} assigned to vendor #{vendor.id}.", "maintenance_request_id": request.id}

    if scope == "work_order":
        work_order = _resolve_work_order(organization, record_id)
        if vendor:
            work_order.vendor = vendor
            work_order.assigned_to = None
            work_order.save(update_fields=["vendor", "assigned_to"])
            return {
                "message": f"Work order #{work_order.id} assigned to vendor #{vendor.id}.",
                "work_order_id": work_order.id,
            }
        work_order.assigned_to = assigned_user
        work_order.save(update_fields=["assigned_to"])
        actor_name = _to_name(assigned_user.get_full_name(), getattr(assigned_user, "username", ""))
        return {"message": f"Work order #{work_order.id} assigned to {actor_name}.", "work_order_id": work_order.id}

    raise ValueError(f"Unsupported record_type '{record_type}'.")


def execute_operations_create_ticket(organization, user, record_type, title, description=None):
    """Create a generic operations ticket (currently represented as a work order)."""
    _raise_stub_skill_error("operations.create_ticket")
    scope = _resolve_ticket_scope(record_type) if record_type else "work_order"
    if scope and scope != "work_order":
        raise ValueError(f"record_type '{record_type}' is not supported for create_ticket.")

    from .models import WorkOrder

    ticket_title = _clean_text(title)
    if not ticket_title:
        raise ValueError("title is required.")

    work_order = WorkOrder.objects.create(
        organization=organization,
        title=ticket_title,
        description=_clean_text(description),
        status=WorkOrder.STATUS_ASSIGNED,
    )
    return {"message": f"Ticket #{work_order.id} created.", "work_order_id": work_order.id}


def _resolve_vendor_profile_or_null(organization, user):
    if not user or not getattr(user, "is_authenticated", False):
        return None
    return getattr(user, "vendor_profile", None)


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


def execute_message_mark_read(organization, user, message_id):
    msg_pk = _to_int(message_id)
    if not msg_pk:
        raise ValueError("message_id is required.")
    message = Message.objects.filter(organization=organization, id=msg_pk).select_related(
        "sender", "recipient", "recipient_tenant"
    ).first()
    if not message:
        raise ValueError(f"Message #{msg_pk} not found.")

    profile = getattr(user, "profile", None)
    tenant_id = getattr(profile, "tenant_id", None)
    if not (
        message.sender_id == user.id
        or message.recipient_id == user.id
        or (tenant_id and message.recipient_tenant_id == tenant_id)
    ):
        raise ValueError("You can only mark messages you sent or received.")

    message.is_read = True
    message.save(update_fields=["is_read"])
    return {
        "message": "Message marked as read.",
        "message_id": message.id,
    }


def execute_message_reply(organization, user, message_id, body, subject=None):
    original_id = _to_int(message_id)
    if not original_id:
        raise ValueError("message_id is required.")
    message_body = _clean_text(body)
    if not message_body:
        raise ValueError("body is required.")

    original = Message.objects.filter(organization=organization, id=original_id).select_related(
        "sender", "recipient", "recipient_tenant", "parent"
    ).first()
    if not original:
        raise ValueError(f"Message #{original_id} not found.")

    profile = getattr(user, "profile", None)
    tenant_id = getattr(profile, "tenant_id", None)

    reply_subject = _clean_text(subject) or f"Re: {original.subject}"
    recipient_user = None
    recipient_tenant_id = None

    if user.id == original.sender_id:
        if original.recipient_id is not None:
            recipient_user = original.recipient
        elif original.recipient_tenant_id is not None:
            recipient_tenant_id = original.recipient_tenant_id
        else:
            raise ValueError("Original message has no valid recipient.")
    elif original.recipient_id == user.id or (tenant_id and original.recipient_tenant_id == tenant_id):
        recipient_user = original.sender
    else:
        raise ValueError("You can only reply to messages that you sent or received.")

    reply_kwargs = {
        "sender": user,
        "subject": reply_subject,
        "body": message_body,
        "parent": original.parent or original,
        "organization": organization,
    }
    if recipient_tenant_id is not None:
        reply_kwargs["recipient_tenant_id"] = recipient_tenant_id
        reply_kwargs["recipient_id"] = None
        reply_kwargs["recipient"] = None
    else:
        if not recipient_user:
            raise ValueError("Reply recipient not found.")
        reply_kwargs["recipient"] = recipient_user
        reply_kwargs["recipient_tenant"] = None
        reply_kwargs["recipient_tenant_id"] = None

    reply_message = Message.objects.create(**reply_kwargs)
    return {
        "message": f"Reply sent for message #{original.id}.",
        "reply_message_id": reply_message.id,
        "parent_message_id": original.id,
        "recipient": "tenant" if recipient_tenant_id is not None else "user",
    }


def execute_notification_mark_all_read(organization, user):
    if organization:
        updated = Notification.objects.filter(
            organization=organization, recipient=user, is_read=False
        ).update(is_read=True)
    else:
        updated = Notification.objects.filter(recipient=user, is_read=False).update(is_read=True)
    return {"message": "All notifications marked as read.", "updated": updated}


def _resolve_lead(organization, lead_id):
    from .models import Lead

    lead_pk = _to_int(lead_id)
    if not lead_pk:
        raise ValueError("lead_id is required.")
    lead = Lead.objects.filter(organization=organization, id=lead_pk).select_related(
        "property",
        "unit",
        "application",
    ).first()
    if not lead:
        raise ValueError("Lead not found.")
    return lead


def _lead_actor(organization, user):
    return _landlord_user(organization) or (
        user if user and getattr(user, "is_authenticated", False) else None
    )


def _create_lead_activity(lead, actor, activity_type, subject, description):
    from .models import LeadActivity

    lead.updated_at = timezone.now()
    lead.last_activity_at = timezone.now()
    lead.save(update_fields=["updated_at", "last_activity_at"])
    return LeadActivity.objects.create(
        lead=lead,
        created_by=actor,
        activity_type=activity_type,
        subject=subject,
        body=description,
        description=description,
    )


def execute_lead_add_activity(
    organization,
    user,
    lead_id,
    activity_type,
    subject=None,
    description=None,
    stage=None,
    tour_date=None,
    tour_notes=None,
    lost_reason=None,
):
    from .models import Lead, LeadActivity

    lead = _resolve_lead(organization, lead_id)
    actor = _lead_actor(organization, user)
    activity = (activity_type or "").strip().lower()
    if not activity:
        raise ValueError("activity_type is required.")

    valid_activity_types = {choice[0] for choice in LeadActivity.ACTIVITY_TYPE_CHOICES}
    if activity not in valid_activity_types:
        raise ValueError(f"Invalid activity_type '{activity}'.")

    update_fields = ["updated_at", "last_activity_at"]
    if activity in {
        LeadActivity.ACTIVITY_TYPE_TOUR_SCHEDULED,
        LeadActivity.ACTIVITY_TYPE_TOUR_COMPLETED,
        LeadActivity.ACTIVITY_TYPE_TOUR_CANCELLED,
        LeadActivity.ACTIVITY_TYPE_EMAIL_SENT,
        LeadActivity.ACTIVITY_TYPE_PHONE_CALL,
        LeadActivity.ACTIVITY_TYPE_SMS_SENT,
        LeadActivity.ACTIVITY_TYPE_EMAIL_RECEIVED,
        LeadActivity.ACTIVITY_TYPE_FOLLOW_UP,
    }:
        lead.last_contacted_at = timezone.now()
        update_fields.append("last_contacted_at")

    if activity == LeadActivity.ACTIVITY_TYPE_STAGE_CHANGE:
        if not stage:
            raise ValueError("stage is required for stage_change activity.")
        if stage not in {choice[0] for choice in Lead.STAGE_CHOICES}:
            raise ValueError(f"Invalid stage '{stage}'.")
        lead.stage = stage
        update_fields.append("stage")
        if stage == Lead.STAGE_LOST:
            reason = _clean_text(lost_reason)
            if not reason:
                raise ValueError("lost_reason is required when stage is lost.")
            lead.lost_reason = reason
            update_fields.append("lost_reason")

    if activity == LeadActivity.ACTIVITY_TYPE_TOUR_SCHEDULED and tour_date:
        parsed_tour = _parse_datetime(tour_date)
        if not parsed_tour:
            raise ValueError("tour_date must be a valid datetime.")
        lead.tour_date = parsed_tour
        update_fields.extend(["tour_date"])

    if tour_notes is not None and activity == LeadActivity.ACTIVITY_TYPE_TOUR_SCHEDULED:
        lead.tour_notes = _clean_text(tour_notes)
        update_fields.append("tour_notes")

    if update_fields:
        lead.save(update_fields=sorted(set(update_fields)))

    lead_activity = _create_lead_activity(
        lead=lead,
        actor=actor,
        activity_type=activity,
        subject=_clean_text(subject or activity.replace("_", " ").title()),
        description=_clean_text(description or f"{activity} activity added."),
    )
    return {
        "message": f"Lead activity logged for {lead.first_name} {lead.last_name}".strip(),
        "lead_id": lead.id,
        "activity_id": lead_activity.id,
    }


def execute_lead_schedule_tour(organization, user, lead_id, tour_date, tour_notes=None):
    from .models import LeadActivity

    lead = _resolve_lead(organization, lead_id)
    actor = _lead_actor(organization, user)
    parsed_tour = _parse_datetime(tour_date)
    if not parsed_tour:
        raise ValueError("tour_date must be a valid datetime.")

    lead.tour_date = parsed_tour
    lead.tour_notes = _clean_text(tour_notes)
    lead.stage = Lead.STAGE_TOUR_SCHEDULED
    lead.last_contacted_at = timezone.now()
    lead.updated_at = timezone.now()
    lead.save(update_fields=["tour_date", "tour_notes", "stage", "last_contacted_at", "updated_at"])

    description = f"Tour scheduled for {parsed_tour.isoformat()}."
    _create_lead_activity(
        lead=lead,
        actor=actor,
        activity_type=LeadActivity.ACTIVITY_TYPE_TOUR_SCHEDULED,
        subject="Tour scheduled",
        description=description,
    )

    return {
        "message": f"Lead tour scheduled for {lead.first_name} {lead.last_name}".strip(),
        "lead_id": lead.id,
        "tour_date": parsed_tour.isoformat(),
    }


def execute_lead_complete_tour(organization, user, lead_id, tour_notes=None):
    from .models import LeadActivity

    lead = _resolve_lead(organization, lead_id)
    actor = _lead_actor(organization, user)

    lead.stage = Lead.STAGE_TOUR_COMPLETED
    lead.tour_notes = _clean_text(tour_notes)
    lead.last_contacted_at = timezone.now()
    lead.updated_at = timezone.now()
    lead.save(update_fields=["stage", "tour_notes", "last_contacted_at", "updated_at"])

    _create_lead_activity(
        lead=lead,
        actor=actor,
        activity_type=LeadActivity.ACTIVITY_TYPE_TOUR_COMPLETED,
        subject="Tour completed",
        description=_clean_text(tour_notes or "Lead tour completed."),
    )

    return {
        "message": f"Lead tour marked complete for {lead.first_name} {lead.last_name}".strip(),
        "lead_id": lead.id,
    }


def execute_lead_mark_lost(organization, user, lead_id, lost_reason):
    from .models import LeadActivity

    lead = _resolve_lead(organization, lead_id)
    actor = _lead_actor(organization, user)
    reason = _clean_text(lost_reason)
    if not reason:
        raise ValueError("lost_reason is required.")

    lead.stage = Lead.STAGE_LOST
    lead.lost_reason = reason
    lead.last_contacted_at = timezone.now()
    lead.updated_at = timezone.now()
    lead.save(update_fields=["stage", "lost_reason", "last_contacted_at", "updated_at"])

    _create_lead_activity(
        lead=lead,
        actor=actor,
        activity_type=LeadActivity.ACTIVITY_TYPE_STAGE_CHANGE,
        subject="Lead marked lost",
        description=f"Lead lost: {reason}",
    )

    return {
        "message": f"Lead marked as lost: {lead.first_name} {lead.last_name}".strip(),
        "lead_id": lead.id,
    }


def execute_lead_convert_to_application(organization, user, lead_id):
    from .models import LeadActivity

    lead = _resolve_lead(organization, lead_id)
    actor = _lead_actor(organization, user)

    lead.stage = Lead.STAGE_APPLIED
    lead.last_contacted_at = timezone.now()
    lead.updated_at = timezone.now()
    lead.save(update_fields=["stage", "last_contacted_at", "updated_at"])

    _create_lead_activity(
        lead=lead,
        actor=actor,
        activity_type=LeadActivity.ACTIVITY_TYPE_APPLICATION_SUBMITTED,
        subject="Converted to application",
        description="Lead converted to application.",
    )
    return {
        "message": f"Lead converted to application: {lead.first_name} {lead.last_name}".strip(),
        "lead_id": lead.id,
    }


def _resolve_work_order(organization, work_order_id):
    from .models import WorkOrder

    work_order_pk = _to_int(work_order_id)
    if not work_order_pk:
        raise ValueError("work_order_id is required.")
    work_order = WorkOrder.objects.filter(organization=organization, id=work_order_pk).first()
    if not work_order:
        raise ValueError("Work order not found.")
    return work_order


def _add_work_order_note(work_order, actor, message, is_vendor):
    from .models import WorkOrderNote

    author_name = ""
    if actor:
        author_name = _to_name(
            (actor.get_full_name() if hasattr(actor, "get_full_name") else actor.__class__.__name__),
            "Vendor" if is_vendor else "Landlord",
        )
    return WorkOrderNote.objects.create(
        work_order=work_order,
        author=actor,
        author_name=author_name,
        is_vendor=is_vendor,
        message=message,
    )


def execute_work_order_complete(organization, user, work_order_id, actual_cost=None, completion_notes=None):
    from .models import WorkOrder

    work_order = _resolve_work_order(organization, work_order_id)
    actor = user if user and getattr(user, "is_authenticated", False) else None

    update_fields = ["status", "completed_date", "updated_at", "completion_notes", "completed_by"]
    work_order.status = WorkOrder.STATUS_COMPLETED
    work_order.completed_date = timezone.now()
    work_order.completed_by = actor
    if completion_notes is not None:
        work_order.completion_notes = _clean_text(completion_notes)
    if actual_cost is not None:
        decimal_cost = _to_decimal(actual_cost)
        if decimal_cost is None:
            raise ValueError("actual_cost must be a decimal value.")
        if decimal_cost < 0:
            raise ValueError("actual_cost cannot be negative.")
        work_order.actual_cost = decimal_cost
    work_order.save(update_fields=sorted(set(update_fields)))

    maintenance_request = work_order.maintenance_request
    if maintenance_request:
        request_fields = ["status", "completed_date", "updated_at"]
        maintenance_request.status = "completed"
        maintenance_request.completed_date = timezone.localdate()
        if actual_cost is not None:
            maintenance_request.actual_cost = decimal_cost
            request_fields.append("actual_cost")
        maintenance_request.save(update_fields=sorted(set(request_fields)))

    note_message = _clean_text(completion_notes or "Work order marked complete.")
    _add_work_order_note(work_order=work_order, actor=actor, message=note_message, is_vendor=False)

    return {
        "message": f"Work order #{work_order.id} completed.",
        "work_order_id": work_order.id,
    }


def execute_work_order_add_note(organization, user, work_order_id, message):
    actor = user if user and getattr(user, "is_authenticated", False) else None
    work_order = _resolve_work_order(organization, work_order_id)
    text = _clean_text(message)
    if not text:
        raise ValueError("message is required.")

    _add_work_order_note(work_order=work_order, actor=actor, message=text, is_vendor=False)
    return {
        "message": f"Note added to work order #{work_order.id}.",
        "work_order_id": work_order.id,
    }


def _resolve_vendor_work_order(organization, user, work_order_id):
    work_order = _resolve_work_order(organization, work_order_id)
    vendor_profile = getattr(user, "vendor_profile", None) if user else None
    if vendor_profile:
        if vendor_profile.organization_id != organization.id:
            raise ValueError("Vendor organization mismatch.")
        if work_order.vendor_id and vendor_profile.id != work_order.vendor_id:
            raise ValueError("Work order is not assigned to this vendor.")
    return work_order


def execute_vendor_work_order_accept(organization, user, work_order_id, vendor_notes=None):
    from .models import WorkOrder

    work_order = _resolve_vendor_work_order(organization, user, work_order_id)
    actor = user if user and getattr(user, "is_authenticated", False) else None
    work_order.status = WorkOrder.STATUS_ACCEPTED
    work_order.updated_at = timezone.now()
    work_order.save(update_fields=["status", "updated_at"])
    _add_work_order_note(work_order, actor, _clean_text(vendor_notes or "Vendor accepted the work order."), True)
    return {
        "message": f"Vendor accepted work order #{work_order.id}.",
        "work_order_id": work_order.id,
    }


def execute_vendor_work_order_start(organization, user, work_order_id, vendor_notes=None):
    from .models import WorkOrder

    work_order = _resolve_vendor_work_order(organization, user, work_order_id)
    actor = user if user and getattr(user, "is_authenticated", False) else None
    work_order.status = WorkOrder.STATUS_IN_PROGRESS
    work_order.updated_at = timezone.now()
    work_order.save(update_fields=["status", "updated_at"])
    _add_work_order_note(work_order, actor, _clean_text(vendor_notes or "Vendor started the work order."), True)
    return {
        "message": f"Vendor started work order #{work_order.id}.",
        "work_order_id": work_order.id,
    }


def execute_vendor_work_order_complete(organization, user, work_order_id, actual_cost=None, vendor_notes=None):
    from .models import WorkOrder

    work_order = _resolve_vendor_work_order(organization, user, work_order_id)
    actor = user if user and getattr(user, "is_authenticated", False) else None

    if actual_cost is not None:
        decimal_cost = _to_decimal(actual_cost)
        if decimal_cost is None:
            raise ValueError("actual_cost must be a decimal value.")
        if decimal_cost < 0:
            raise ValueError("actual_cost cannot be negative.")
        work_order.actual_cost = decimal_cost

    if vendor_notes is not None:
        work_order.vendor_notes = _clean_text(vendor_notes)

    work_order.status = WorkOrder.STATUS_COMPLETED
    work_order.completed_by = actor
    work_order.completed_date = timezone.now()
    work_order.updated_at = timezone.now()
    fields = ["status", "completed_by", "completed_date", "updated_at"]
    if actual_cost is not None:
        fields.append("actual_cost")
    if vendor_notes is not None:
        fields.append("vendor_notes")
    work_order.save(update_fields=sorted(set(fields)))

    _add_work_order_note(
        work_order,
        actor,
        _clean_text(vendor_notes or "Vendor completed the work order."),
        True,
    )
    return {
        "message": f"Vendor completed work order #{work_order.id}.",
        "work_order_id": work_order.id,
    }


def execute_vendor_work_order_reject(organization, user, work_order_id, vendor_notes=None):
    from .models import WorkOrder

    work_order = _resolve_vendor_work_order(organization, user, work_order_id)
    actor = user if user and getattr(user, "is_authenticated", False) else None
    work_order.status = WorkOrder.STATUS_REJECTED
    work_order.updated_at = timezone.now()
    work_order.save(update_fields=["status", "updated_at"])
    _add_work_order_note(work_order, actor, _clean_text(vendor_notes or "Vendor rejected the work order."), True)
    return {
        "message": f"Vendor rejected work order #{work_order.id}.",
        "work_order_id": work_order.id,
    }


def execute_vendor_work_order_add_note(organization, user, work_order_id, message):
    actor = user if user and getattr(user, "is_authenticated", False) else None
    work_order = _resolve_vendor_work_order(organization, user, work_order_id)
    text = _clean_text(message)
    if not text:
        raise ValueError("message is required.")
    _add_work_order_note(work_order, actor, text, True)
    return {
        "message": f"Vendor note added to work order #{work_order.id}.",
        "work_order_id": work_order.id,
    }


def _resolve_bill(organization, bill_id):
    from .models import Bill

    bill_pk = _to_int(bill_id)
    if not bill_pk:
        raise ValueError("bill_id is required.")

    bill = Bill.objects.filter(organization=organization, id=bill_pk).select_related(
        "vendor",
        "property",
        "unit",
        "category",
        "journal_entry",
    ).first()
    if not bill:
        raise ValueError("Bill not found.")
    return bill


def _resolve_bill_payment_method(value):
    from .models import BillPayment

    method = _clean_text(value or BillPayment.PAYMENT_METHOD_BANK_TRANSFER)
    if not method:
        method = BillPayment.PAYMENT_METHOD_BANK_TRANSFER
    if method not in {
        BillPayment.PAYMENT_METHOD_CHECK,
        BillPayment.PAYMENT_METHOD_BANK_TRANSFER,
        BillPayment.PAYMENT_METHOD_CREDIT_CARD,
        BillPayment.PAYMENT_METHOD_CASH,
        BillPayment.PAYMENT_METHOD_OTHER,
    }:
        valid_methods = ", ".join(
            [
                BillPayment.PAYMENT_METHOD_CHECK,
                BillPayment.PAYMENT_METHOD_BANK_TRANSFER,
                BillPayment.PAYMENT_METHOD_CREDIT_CARD,
                BillPayment.PAYMENT_METHOD_CASH,
                BillPayment.PAYMENT_METHOD_OTHER,
            ]
        )
        raise ValueError(f"payment_method must be one of: {valid_methods}.")
    return method


def execute_billing_bill_approve(organization, user, bill_id):
    from .models import Bill, JournalEntry
    from .accounting_views import _create_posted_journal_entry, _resolve_chart_account

    bill = _resolve_bill(organization, bill_id)
    if bill.status not in {Bill.STATUS_DRAFT, Bill.STATUS_PENDING}:
        raise ValueError("Only draft or pending bills can be approved.")

    organization = bill.organization
    if not organization:
        raise ValueError("Bill organization is required.")

    from .utils import seed_chart_of_accounts
    seed_chart_of_accounts(organization)

    with db_transaction.atomic():
        accrual_exists = JournalEntry.objects.filter(
            organization=organization,
            source_type="bill_accrual",
            source_id=bill.id,
        ).exists()
        if not accrual_exists:
            expense_account = bill.category
            if not expense_account or expense_account.is_header:
                expense_account = _resolve_chart_account(
                    organization,
                    account_code="5100",
                    account_name="Operating Expenses",
                )
            ap_account = _resolve_chart_account(
                organization,
                account_code="2010",
                account_name="Accounts Payable",
            )
            if not expense_account or expense_account.is_header or not ap_account:
                raise ValueError("Required GL accounts not found (expense + AP 2010).")

            bill_amount = bill.total_amount
            memo = (
                f"Bill accrual - {bill.vendor.name if bill.vendor else 'Unknown vendor'} - "
                f"#{bill.bill_number or bill.id}"
            )
            _create_posted_journal_entry(
                organization=organization,
                entry_date=bill.bill_date or bill.due_date or timezone.localdate(),
                memo=memo,
                lines=[
                    {
                        "account_id": expense_account.id,
                        "debit_amount": bill_amount,
                        "credit_amount": Decimal("0.00"),
                        "description": memo[:300],
                        "property_id": bill.property_id,
                    },
                    {
                        "account_id": ap_account.id,
                        "debit_amount": Decimal("0.00"),
                        "credit_amount": bill_amount,
                        "description": memo[:300],
                        "property_id": bill.property_id,
                    },
                ],
                source_type="bill_accrual",
                source_id=bill.id,
                user=user,
                status=JournalEntry.STATUS_POSTED,
            )
        bill.status = Bill.STATUS_APPROVED
        bill.save(update_fields=["status", "updated_at"])

    return {
        "message": f"Bill #{bill.id} approved.",
        "bill_id": bill.id,
        "status": bill.status,
    }


def execute_billing_bill_pay(
    organization,
    user,
    bill_id,
    amount=None,
    payment_date=None,
    payment_method="bank_transfer",
    reference="",
    notes="",
    check_number="",
):
    from .models import Bill, BillPayment, JournalEntry
    from .accounting_views import _create_posted_journal_entry, _resolve_chart_account

    bill = _resolve_bill(organization, bill_id)
    if bill.status in {Bill.STATUS_CANCELLED}:
        raise ValueError("Cancelled bills cannot be paid.")
    if bill.status == Bill.STATUS_PAID:
        raise ValueError("Bill is already paid.")

    payment_amount = _to_decimal(amount)
    if payment_amount is None:
        payment_amount = bill.balance_due
    if payment_amount is None or payment_amount <= Decimal("0.00"):
        raise ValueError("amount must be greater than 0.")
    if payment_amount > bill.balance_due:
        raise ValueError("Payment amount cannot exceed outstanding balance.")

    parsed_date = _to_date(payment_date)
    if parsed_date is None:
        parsed_date = timezone.localdate()

    resolved_payment_method = _resolve_bill_payment_method(payment_method)
    check_number = _clean_text(check_number)
    reference = _clean_text(reference)
    notes = _clean_text(notes)

    from .utils import seed_chart_of_accounts
    seed_chart_of_accounts(bill.organization)

    with db_transaction.atomic():
        payment = BillPayment.objects.create(
            organization=bill.organization,
            bill=bill,
            amount=payment_amount,
            payment_date=parsed_date,
            payment_method=resolved_payment_method,
            check_number=check_number,
            reference=reference,
            notes=notes,
        )

        ap_account = _resolve_chart_account(
            bill.organization,
            account_code="2010",
            account_name="Accounts Payable",
        )
        cash_account = (
            _resolve_chart_account(
                bill.organization,
                account_code="1010",
                account_name="Operating Cash",
            )
            or _resolve_chart_account(
                bill.organization,
                account_code="1020",
                account_name="Cash in Bank",
            )
        )
        if not ap_account or not cash_account:
            raise ValueError("Required GL accounts not found (AP 2010, cash).")

        memo = f"Payment for bill: {bill.description}" if bill.description else f"Payment for bill #{bill.id}"
        journal_entry = _create_posted_journal_entry(
            organization=bill.organization,
            entry_date=payment.payment_date,
            memo=memo,
            lines=[
                {
                    "account_id": ap_account.id,
                    "debit_amount": payment_amount,
                    "credit_amount": Decimal("0.00"),
                    "description": memo,
                    "property_id": bill.property_id,
                    "unit_id": bill.unit_id,
                    "reference": payment.reference,
                },
                {
                    "account_id": cash_account.id,
                    "debit_amount": Decimal("0.00"),
                    "credit_amount": payment_amount,
                    "description": memo,
                    "property_id": bill.property_id,
                    "unit_id": bill.unit_id,
                    "reference": payment.reference,
                },
            ],
            source_type="bill_payment",
            source_id=payment.id,
            user=user,
            status=JournalEntry.STATUS_POSTED,
        )
        payment.journal_entry = journal_entry
        payment.save(update_fields=["journal_entry"])
        bill.journal_entry = journal_entry
        bill.save(update_fields=["journal_entry", "updated_at"])

    bill.refresh_from_db()
    payment.refresh_from_db()
    return {
        "message": f"Bill #{bill.id} payment recorded.",
        "bill_id": bill.id,
        "payment_id": payment.id,
        "status": bill.status,
        "balance_due": str(bill.balance_due),
    }


def execute_billing_bill_cancel(organization, user, bill_id, reason=""):
    from .models import Bill

    bill = _resolve_bill(organization, bill_id)
    if bill.status in {Bill.STATUS_PAID}:
        raise ValueError("Paid bills cannot be cancelled.")
    if bill.status == Bill.STATUS_CANCELLED:
        raise ValueError("Bill is already cancelled.")

    bill.status = Bill.STATUS_CANCELLED
    if reason:
        bill.notes = f"{bill.notes}\nCancellation reason: {reason}".strip()
    bill.save(update_fields=["status", "updated_at", "notes"])

    return {
        "message": f"Bill #{bill.id} cancelled.",
        "bill_id": bill.id,
        "status": bill.status,
    }


def execute_accounting_security_deposit_receive(
    organization,
    user,
    lease_id,
    amount,
    entry_date,
    source_id,
    source_type="security_deposit_receipt",
    description="",
):
    from .models import Lease
    from .security_deposits import receive_security_deposit

    lease_pk = _to_int(lease_id)
    if not lease_pk:
        raise ValueError("lease_id is required.")
    amount_value = _to_decimal(amount)
    if amount_value is None or amount_value <= 0:
        raise ValueError("amount must be greater than 0.")
    source_pk = _to_int(source_id)
    if not source_pk:
        raise ValueError("source_id is required.")
    parsed_entry_date = _to_date(entry_date)
    if parsed_entry_date is None:
        raise ValueError("entry_date is required in YYYY-MM-DD format.")
    lease = Lease.objects.filter(organization=organization, id=lease_pk).first()
    if not lease:
        raise ValueError("Lease not found.")

    result = receive_security_deposit(
        organization=organization,
        lease=lease,
        amount=amount_value,
        entry_date=parsed_entry_date,
        source_id=source_pk,
        user=user,
        source_type=(source_type or "security_deposit_receipt").strip(),
        description=_clean_text(description),
    )
    ledger_entries = result.get("ledger_entries") or []
    return {
        "message": f"Security deposit received for lease #{lease_id}",
        "journal_entry_id": getattr(result.get("journal_entry"), "id", None),
        "ledger_entry_ids": [entry.id for entry in ledger_entries if getattr(entry, "id", None) is not None],
        "running_balance": str(result.get("running_balance") or "0.00"),
        "already_exists": bool(result.get("already_exists")),
    }


def execute_accounting_security_deposit_return(
    organization,
    user,
    lease_id,
    return_amount,
    rent_deduction=0,
    damage_deduction=0,
    other_deduction=0,
    entry_date=None,
    source_id=None,
    source_type="security_deposit_return",
    description="",
):
    from .models import Lease
    from .security_deposits import return_security_deposit

    lease_pk = _to_int(lease_id)
    if not lease_pk:
        raise ValueError("lease_id is required.")
    parsed_entry_date = _to_date(entry_date)
    if parsed_entry_date is None:
        raise ValueError("entry_date is required in YYYY-MM-DD format.")
    source_pk = _to_int(source_id)
    if not source_pk:
        raise ValueError("source_id is required.")

    return_amount_value = _to_decimal(return_amount)
    rent_value = _to_decimal(rent_deduction) or Decimal("0.00")
    damage_value = _to_decimal(damage_deduction) or Decimal("0.00")
    other_value = _to_decimal(other_deduction) or Decimal("0.00")

    if (return_amount_value or Decimal("0.00")) < Decimal("0.00"):
        raise ValueError("return_amount must be non-negative.")
    if rent_value < Decimal("0.00") or damage_value < Decimal("0.00") or other_value < Decimal("0.00"):
        raise ValueError("deductions must be non-negative.")
    if (return_amount_value or Decimal("0.00")) + rent_value + damage_value + other_value <= Decimal("0.00"):
        raise ValueError("At least one return or deduction amount must be greater than 0.")

    lease = Lease.objects.filter(organization=organization, id=lease_pk).first()
    if not lease:
        raise ValueError("Lease not found.")

    result = return_security_deposit(
        organization=organization,
        lease=lease,
        return_amount=return_amount_value or Decimal("0.00"),
        rent_deduction=rent_value,
        damage_deduction=damage_value,
        other_deduction=other_value,
        entry_date=parsed_entry_date,
        source_id=source_pk,
        user=user,
        source_type=(source_type or "security_deposit_return").strip(),
        description=_clean_text(description),
    )
    ledger_entries = result.get("ledger_entries") or []
    return {
        "message": f"Security deposit return recorded for lease #{lease_id}",
        "journal_entry_id": getattr(result.get("journal_entry"), "id", None),
        "ledger_entry_ids": [entry.id for entry in ledger_entries if getattr(entry, "id", None) is not None],
        "running_balance": str(result.get("running_balance") or "0.00"),
        "already_exists": bool(result.get("already_exists")),
    }


def execute_accounting_security_deposit_add_deduction(
    organization,
    user,
    disposition_id,
    category,
    amount,
    description="",
):
    from .models import SecurityDepositDisposition, SecurityDepositDispositionLine

    disposition_pk = _to_int(disposition_id)
    if not disposition_pk:
        raise ValueError("disposition_id is required.")
    amount_value = _to_decimal(amount)
    if amount_value is None or amount_value <= Decimal("0.00"):
        raise ValueError("amount must be greater than 0.")

    disposition = SecurityDepositDisposition.objects.filter(
        organization=organization,
        id=disposition_pk,
    ).first()
    if not disposition:
        raise ValueError("Disposition not found.")
    if disposition.status not in {
        SecurityDepositDisposition.STATUS_DRAFT,
        SecurityDepositDisposition.STATUS_PENDING_APPROVAL,
    }:
        raise ValueError("Can only add deduction in draft or pending_approval dispositions.")

    category_value = _clean_text(category)
    valid_categories = {
        c[0] for c in SecurityDepositDispositionLine.CATEGORY_CHOICES
    }
    if category_value not in valid_categories:
        raise ValueError(f"Invalid deduction category '{category}'.")

    line = SecurityDepositDispositionLine.objects.create(
        disposition=disposition,
        category=category_value,
        amount=amount_value,
        description=_clean_text(description),
    )
    return {
        "message": "Security deposit deduction added.",
        "disposition_id": disposition.id,
        "line_id": line.id,
        "category": line.category,
        "amount": str(line.amount),
    }


def execute_accounting_security_deposit_finalize(organization, user, disposition_id, posting_date=None):
    from .models import SecurityDepositDisposition
    from .security_deposits import finalize_disposition

    disposition_pk = _to_int(disposition_id)
    if not disposition_pk:
        raise ValueError("disposition_id is required.")
    disposition = SecurityDepositDisposition.objects.filter(
        organization=organization,
        id=disposition_pk,
    ).first()
    if not disposition:
        raise ValueError("Disposition not found.")

    parsed_date = _to_date(posting_date) if posting_date else None
    updated = finalize_disposition(disposition, posting_date=parsed_date)
    return {
        "message": "Security deposit disposition finalized.",
        "disposition_id": updated.id,
        "status": updated.status,
        "posting_date": str(updated.posting_date) if getattr(updated, "posting_date", None) else None,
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


def _application_unit_label(application):
    if not application or not getattr(application, "unit", None):
        return ""
    property_name = application.unit.property.name if application.unit.property else ""
    return f"{property_name} Unit {application.unit.unit_number}".strip()


def _serialize_application_match(application):
    screening = (
        ScreeningRequest.objects.filter(
            organization=application.organization,
            application=application,
        )
        .order_by("-created_at")
        .first()
    )
    return {
        "application_id": application.id,
        "name": f"{application.first_name} {application.last_name}".strip(),
        "email": application.email,
        "status": application.status,
        "unit": _application_unit_label(application),
        "created_at": str(application.created_at),
        "screening_id": screening.id if screening else None,
    }


def _application_name_queryset(organization, applicant_name=None):
    queryset = RentalApplication.objects.filter(organization=organization).select_related(
        "unit", "unit__property"
    )
    name_filter = str(applicant_name or "").strip()
    if not name_filter:
        return queryset.order_by("-created_at")

    parts = [part for part in name_filter.split() if part]
    if not parts:
        return queryset.order_by("-created_at")

    name_query = Q()
    for part in parts:
        name_query &= (Q(first_name__icontains=part) | Q(last_name__icontains=part))
    return queryset.filter(name_query).order_by("-created_at")


def _application_resolution_failure(action_label, applicant_name, matches):
    match_count = len(matches)
    if match_count == 0:
        requested_name = _to_name(applicant_name, "that applicant")
        return {
            "success": False,
            "error": f"No application found for {requested_name}.",
            "message": f"I could not find an application for {requested_name}.",
        }

    options = [_serialize_application_match(match) for match in matches[:10]]
    requested_name = _to_name(applicant_name, "that applicant")
    action_text = str(action_label or "continue").strip().lower()
    return {
        "success": False,
        "requires_disambiguation": True,
        "error": f"Multiple applications found for {requested_name}.",
        "message": (
            f"Multiple applications match {requested_name}. "
            f"Please provide the application_id so I can {action_text}."
        ),
        "candidates": options,
    }


def _resolve_application_reference(
    organization,
    application_id=None,
    applicant_name=None,
    action_label="continue",
):
    resolved_application_id = _coerce_int(application_id)
    if application_id not in (None, "") and resolved_application_id is None:
        return None, {
            "success": False,
            "error": "application_id must be an integer.",
            "message": "Please provide a numeric application_id.",
        }

    if resolved_application_id:
        application = (
            RentalApplication.objects.filter(
                organization=organization,
                id=resolved_application_id,
            )
            .select_related("unit", "unit__property")
            .first()
        )
        if application:
            return application, None
        return None, {
            "success": False,
            "error": f"Application #{resolved_application_id} not found.",
            "message": f"I could not find application #{resolved_application_id}.",
        }

    requested_name = str(applicant_name or "").strip()
    if not requested_name:
        return None, {
            "success": False,
            "error": "Please provide application_id or applicant_name.",
            "message": "Please provide application_id or applicant_name.",
        }

    matches = list(_application_name_queryset(organization, requested_name)[:11])
    if len(matches) == 1:
        return matches[0], None
    return None, _application_resolution_failure(action_label, requested_name, matches)


def _resolve_screening_reference(
    organization,
    user,
    screening_id=None,
    application_id=None,
    applicant_name=None,
    create_if_missing=False,
):
    resolved_screening_id = _coerce_int(screening_id)
    if screening_id not in (None, "") and resolved_screening_id is None:
        return None, None, {
            "success": False,
            "error": "screening_id must be an integer.",
            "message": "Please provide a numeric screening_id.",
        }

    if resolved_screening_id:
        screening = (
            ScreeningRequest.objects.filter(
                organization=organization,
                id=resolved_screening_id,
            )
            .select_related("tenant", "application")
            .first()
        )
        if screening:
            return screening, screening.application, None
        return None, None, {
            "success": False,
            "error": f"Screening request #{resolved_screening_id} not found.",
            "message": f"I could not find screening request #{resolved_screening_id}.",
        }

    application, application_error = _resolve_application_reference(
        organization=organization,
        application_id=application_id,
        applicant_name=applicant_name,
        action_label="send screening consent",
    )
    if application_error:
        return None, None, application_error

    screening = (
        ScreeningRequest.objects.filter(
            organization=organization,
            application=application,
        )
        .select_related("tenant", "application")
        .order_by("-created_at")
        .first()
    )
    if screening:
        return screening, application, None

    if not create_if_missing:
        return None, application, {
            "success": False,
            "error": f"No screening found for application #{application.id}.",
            "message": f"No screening exists yet for application #{application.id}.",
            "application_id": application.id,
        }

    run_result = execute_rental_run_screening(
        organization=organization,
        user=user,
        application_id=application.id,
    )
    run_payload = run_result if isinstance(run_result, dict) else {}
    if run_payload.get("success") is False:
        return None, application, run_payload

    created_screening_id = _coerce_int(run_payload.get("screening_id"))
    if created_screening_id:
        screening = (
            ScreeningRequest.objects.filter(
                organization=organization,
                id=created_screening_id,
            )
            .select_related("tenant", "application")
            .first()
        )
    if not screening:
        screening = (
            ScreeningRequest.objects.filter(
                organization=organization,
                application=application,
            )
            .select_related("tenant", "application")
            .order_by("-created_at")
            .first()
        )
    if screening:
        return screening, application, None

    return None, application, {
        "success": False,
        "error": f"Unable to create screening for application #{application.id}.",
        "message": f"I could not initialize a screening for application #{application.id}.",
        "application_id": application.id,
    }


def execute_find_applications(organization, user, applicant_name=None, status=None):
    """Search rental applications by applicant name and/or status."""
    qs = _application_name_queryset(organization, applicant_name)
    if status:
        qs = qs.filter(status__iexact=status)
    apps = qs[:10]
    results = [_serialize_application_match(app) for app in apps]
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


def execute_rental_approve(organization, user, application_id=None, applicant_name=None):
    """Approve a rental application by canonicalized rental action key."""
    application, resolution_error = _resolve_application_reference(
        organization=organization,
        application_id=application_id,
        applicant_name=applicant_name,
        action_label="approve this application",
    )
    if resolution_error:
        return resolution_error
    return execute_approve_application(
        organization=organization,
        user=user,
        application_id=application.id,
    )


def execute_rental_deny(
    organization,
    user,
    application_id=None,
    review_notes=None,
    applicant_name=None,
):
    """Deny a rental application."""
    app, resolution_error = _resolve_application_reference(
        organization=organization,
        application_id=application_id,
        applicant_name=applicant_name,
        action_label="deny this application",
    )
    if resolution_error:
        return resolution_error
    if not app:
        raise ValueError("Rental application not found.")

    actor = _landlord_user(organization) or (
        user if user and getattr(user, "is_authenticated", False) else None
    )
    if app.status == RentalApplication.STATUS_DENIED:
        return {
            "message": f"Application from {app.first_name} {app.last_name} is already denied",
            "application_id": app.id,
        }

    app.status = RentalApplication.STATUS_DENIED
    app.reviewed_by = actor
    if review_notes is not None:
        app.review_notes = str(review_notes).strip()
    app.save(update_fields=["status", "reviewed_by", "review_notes", "updated_at"])

    try:
        property_name = app.unit.property.name if app.unit and app.unit.property else ""
        unit_number = app.unit.unit_number if app.unit else ""
        send_application_status_update(
            applicant_email=app.email,
            applicant_name=f"{app.first_name} {app.last_name}".strip(),
            property_name=f"{property_name} Unit {unit_number}".strip(),
            status=_normalize_status(app.status),
            organization=organization,
        )
    except Exception:
        logger.exception("Failed to send application status email for application=%s", app.id)

    return {
        "message": f"Application from {app.first_name} {app.last_name} denied",
        "application_id": app.id,
    }


def execute_rental_create_lease(organization, user, application_id=None, applicant_name=None):
    """Create a lease for an approved rental application."""
    application, resolution_error = _resolve_application_reference(
        organization=organization,
        application_id=application_id,
        applicant_name=applicant_name,
        action_label="create a lease",
    )
    if resolution_error:
        return resolution_error
    application = (
        RentalApplication.objects.filter(
            organization=organization,
            id=application.id,
        )
        .select_related("unit", "unit__property")
        .first()
    )
    if not application:
        raise ValueError("Rental application not found.")
    if application.status != RentalApplication.STATUS_APPROVED:
        raise ValueError("Only approved applications can create a lease.")

    tenant = Tenant.objects.filter(
        email__iexact=application.email, organization=organization
    ).first()
    if not tenant:
        tenant = Tenant.objects.create(
            organization=organization,
            first_name=application.first_name,
            last_name=application.last_name,
            email=application.email,
            phone=application.phone,
            date_of_birth=application.date_of_birth,
        )

    existing_lease = Lease.objects.filter(application=application).first()
    if existing_lease:
        return {
            "message": "A lease already exists for this application.",
            "lease_id": existing_lease.id,
        }

    today = timezone.localdate()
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
        organization=organization,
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

    return {
        "message": "Lease created.",
        "lease_id": lease.id,
    }


def execute_rental_run_screening(organization, user, application_id=None, applicant_name=None):
    """Run or initialize screening for an application."""
    application, resolution_error = _resolve_application_reference(
        organization=organization,
        application_id=application_id,
        applicant_name=applicant_name,
        action_label="run screening",
    )
    if resolution_error:
        return resolution_error
    if not application:
        raise ValueError("Rental application not found.")
    if application.status not in {
        RentalApplication.STATUS_APPROVED,
        RentalApplication.STATUS_SUBMITTED,
        RentalApplication.STATUS_UNDER_REVIEW,
    }:
        raise ValueError("Only submitted, under review, or approved applications can run screening.")

    tenant = Tenant.objects.filter(
        email__iexact=application.email, organization=organization
    ).first()
    if not tenant:
        tenant = Tenant.objects.create(
            organization=organization,
            first_name=application.first_name,
            last_name=application.last_name,
            email=application.email,
            phone=application.phone,
            date_of_birth=application.date_of_birth,
        )

    existing = ScreeningRequest.objects.filter(application=application).first()
    if existing:
        if application.status == RentalApplication.STATUS_SUBMITTED:
            application.status = RentalApplication.STATUS_UNDER_REVIEW
            application.save(update_fields=["status"])
        return {
            "message": "Screening already exists for this application.",
            "screening_id": existing.id,
            "application_id": application.id,
        }

    screening = ScreeningRequest.objects.create(
        tenant=tenant,
        requested_by=_landlord_user(organization) or user,
        organization=application.organization,
        application=application,
        consent_token=uuid.uuid4().hex,
        status=ScreeningRequest.STATUS_PENDING,
        consent_status=ScreeningRequest.CONSENT_PENDING,
        tenant_email=application.email,
    )
    if application.status == RentalApplication.STATUS_SUBMITTED:
        application.status = RentalApplication.STATUS_UNDER_REVIEW
        application.save(update_fields=["status"])
    return {
        "message": "Screening created.",
        "screening_id": screening.id,
        "application_id": application.id,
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


def _add_months(source_date, months):
    if not isinstance(source_date, date):
        raise ValueError("source_date must be a date.")
    try:
        month_offset = int(months)
    except (TypeError, ValueError) as exc:
        raise ValueError("months must be an integer.") from exc
    month_index = source_date.month - 1 + month_offset
    year = source_date.year + (month_index // 12)
    month = (month_index % 12) + 1
    day = min(source_date.day, monthrange(year, month)[1])
    return date(year, month, day)


def execute_lease_request_renewal(organization, user, lease_id):
    lease = (
        Lease.objects.filter(organization=organization, id=_to_int(lease_id))
        .select_related("tenant", "tenant__profile", "unit", "unit__property")
        .first()
    )
    if not lease:
        raise ValueError("Lease not found.")

    if not lease.is_active:
        raise ValueError("Renewal can only be requested for active leases.")

    if not lease.end_date:
        raise ValueError("Lease end date is required for renewal requests.")

    days_remaining = (lease.end_date - timezone.localdate()).days
    if days_remaining < 0 or days_remaining > 90:
        raise ValueError("Renewal requests are only available within 90 days of lease end.")

    if lease.renewal_status not in {
        Lease.RENEWAL_NONE,
        Lease.RENEWAL_ELIGIBLE,
        Lease.RENEWAL_DECLINED,
    }:
        raise ValueError("A renewal request is already in progress for this lease.")

    lease.renewal_status = Lease.RENEWAL_REQUESTED
    lease.renewal_requested_at = timezone.now()
    lease.save(update_fields=["renewal_status", "renewal_requested_at", "updated_at"])

    return {
        "message": "Lease renewal requested.",
        "lease_id": lease.id,
        "renewal_status": lease.renewal_status,
    }


def execute_lease_offer_renewal(organization, user, lease_id, renewal_rent=None, renewal_term_months=12, renewal_notes=""):
    try:
        rent_value = Decimal(str(renewal_rent))
    except (TypeError, ValueError, InvalidOperation) as exc:
        raise ValueError("renewal_rent is required and must be a valid number.") from exc
    if rent_value <= 0:
        raise ValueError("renewal_rent must be greater than 0.")
    if lease_id is None:
        raise ValueError("lease_id is required.")
    try:
        term_months = int(renewal_term_months)
    except (TypeError, ValueError) as exc:
        raise ValueError("renewal_term_months must be an integer.") from exc
    if term_months <= 0:
        raise ValueError("renewal_term_months must be greater than 0.")

    lease = (
        Lease.objects.filter(organization=organization, id=_to_int(lease_id))
        .select_related("tenant", "tenant__profile", "unit", "unit__property")
        .first()
    )
    if not lease:
        raise ValueError("Lease not found.")

    lease.renewal_status = Lease.RENEWAL_OFFERED
    lease.renewal_rent = rent_value.quantize(Decimal("0.01"))
    lease.renewal_term_months = term_months
    lease.renewal_notes = str(renewal_notes or "").strip()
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
        _notify(
            organization=organization,
            recipient=tenant_user,
            title="Lease renewal offer received",
            message=f"Your landlord has sent a renewal offer for Unit "
            f"{lease.unit.unit_number if lease.unit else ''}.",
        )

    return {
        "message": f"Renewal offer sent for lease #{lease.id}",
        "lease_id": lease.id,
        "renewal_rent": str(lease.renewal_rent),
        "term_months": lease.renewal_term_months,
    }


def execute_lease_accept_renewal(organization, user, lease_id):
    lease = (
        Lease.objects.filter(organization=organization, id=_to_int(lease_id))
        .select_related("tenant", "unit", "unit__property")
        .first()
    )
    if not lease:
        raise ValueError("Lease not found.")
    if lease.renewal_status != Lease.RENEWAL_OFFERED:
        raise ValueError("This lease does not have an active renewal offer.")
    if not lease.renewal_rent or not lease.renewal_term_months:
        raise ValueError("Renewal terms are incomplete for this lease.")
    if not lease.end_date:
        raise ValueError("Lease end date is required.")

    new_start_date = lease.end_date + timedelta(days=1)
    new_end_date = _add_months(new_start_date, lease.renewal_term_months)

    with db_transaction.atomic():
        new_lease = Lease.objects.create(
            unit=lease.unit,
            tenant=lease.tenant,
            organization=organization,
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

    return {
        "message": "Lease renewal accepted and new draft lease created.",
        "renewed_lease_id": new_lease.id,
        "original_lease_id": lease.id,
    }


def execute_lease_decline_renewal(organization, user, lease_id):
    lease = Lease.objects.filter(organization=organization, id=_to_int(lease_id)).first()
    if not lease:
        raise ValueError("Lease not found.")
    lease.renewal_status = Lease.RENEWAL_DECLINED
    lease.save(update_fields=["renewal_status", "updated_at"])
    return {"message": "Lease renewal declined.", "lease_id": lease.id}


def execute_lease_send_for_signing(organization, user, lease_id):
    lease = (
        Lease.objects.filter(organization=organization, id=_to_int(lease_id))
        .select_related("tenant", "tenant__profile", "unit", "unit__property")
        .first()
    )
    if not lease:
        return {"success": False, "message": "Lease not found."}

    actor = user or _landlord_user(organization)
    if not lease.lease_document_id:
        _ensure_lease_document(lease, actor)

    if not lease.signing_token:
        lease.signing_token = uuid.uuid4().hex
        while Lease.objects.filter(signing_token=lease.signing_token).exclude(id=lease.id).exists():
            lease.signing_token = uuid.uuid4().hex

    lease.signature_status = Lease.SIGNATURE_SENT
    lease.save(update_fields=["signing_token", "signature_status", "updated_at"])

    tenant_name = _tenant_name(lease.tenant)
    signing_link = f"/lease/sign/{lease.signing_token}"
    property_name = lease.unit.property.name if lease.unit and lease.unit.property else ""
    landlord_name = _to_name(
        _landlord_user(organization).get_full_name() if _landlord_user(organization) else None,
        _to_name(getattr(_landlord_user(organization), "username", ""), "Landlord"),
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
            "success": False,
        }

    return {
        "message": f"Lease document sent to {tenant_name} for signing.",
        "lease_id": lease.id,
        "signing_link": signing_link,
    }


def execute_lease_landlord_sign(organization, user, lease_id, signature):
    lease = (
        Lease.objects.filter(organization=organization, id=_to_int(lease_id))
        .select_related("tenant", "tenant__profile", "unit", "unit__property")
        .first()
    )
    if not lease:
        raise ValueError("Lease not found.")
    signature_text = str(signature or "").strip()
    if not signature_text:
        raise ValueError("Signature is required.")
    if not lease.tenant_signature:
        raise ValueError("Tenant must sign first.")

    lease.landlord_signature = signature_text
    lease.landlord_signed_date = timezone.now()
    lease.signature_status = Lease.SIGNATURE_SIGNED
    lease.save(update_fields=["landlord_signature", "landlord_signed_date", "signature_status", "updated_at"])

    try:
        if lease.signature_status == Lease.SIGNATURE_SIGNED:
            tenant_email = lease.tenant.email if lease.tenant else None
            tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else ""
            property_name = lease.unit.property.name if lease.unit and lease.unit.property else ""
            landlord_email = user.email if user else (
                organization.owner.email if organization and organization.owner else None
            )
            landlord_name = organization.name if organization else (user.get_full_name() if user else "Landlord")
            send_lease_fully_executed(
                tenant_email=tenant_email,
                tenant_name=tenant_name,
                property_name=property_name,
                landlord_email=landlord_email,
                landlord_name=landlord_name,
                organization=organization,
            )
    except Exception:
        logger.exception("Failed to send fully executed lease emails for lease=%s", lease.id)

    try:
        send_lease_welcome_email(tenant=lease.tenant, lease=lease, organization=organization)
    except Exception:
        logger.exception("Failed to send lease welcome email for lease=%s", lease.id)

    return {
        "message": "Landlord signature saved.",
        "signature_status": lease.signature_status,
        "landlord_signature": lease.landlord_signature,
        "landlord_signed_date": lease.landlord_signed_date.isoformat(),
        "lease_id": lease.id,
    }


def execute_lease_move_out(organization, user, lease_id, move_out_date, deadline_days=30):
    lease = Lease.objects.filter(organization=organization, id=_to_int(lease_id)).first()
    if not lease:
        raise ValueError("Lease not found.")

    move_out = _to_date(move_out_date)
    if move_out is None:
        raise ValueError("move_out_date must be provided in YYYY-MM-DD format.")
    try:
        deadline = int(deadline_days) if deadline_days is not None else 30
    except (TypeError, ValueError):
        raise ValueError("deadline_days must be an integer.")
    if deadline < 0:
        raise ValueError("deadline_days must be zero or greater.")

    from .security_deposits import prepare_disposition

    disposition = prepare_disposition(lease=lease, move_out_date=move_out, deadline_days=deadline)
    return {
        "message": "Move-out disposition prepared.",
        "disposition_id": disposition.id,
        "lease_id": lease.id,
        "status": getattr(disposition, "status", None),
    }


def execute_lease_generate_document(organization, user, lease_id, template_id=None):
    lease = (
        Lease.objects.filter(organization=organization, id=_to_int(lease_id))
        .select_related("unit", "unit__property", "tenant")
        .first()
    )
    if not lease:
        raise ValueError("Lease not found.")

    if template_id:
        template = DocumentTemplate.objects.filter(organization=organization, id=_to_int(template_id)).first()
        if not template:
            raise ValueError("Template not found.")
        raw_content = render_document_template_content(
            template.content,
            _build_lease_context(lease),
        )
    else:
        raw_content = generate_lease_document(lease)

    if isinstance(raw_content, bytes):
        content = raw_content.decode("utf-8", errors="replace")
    else:
        content = str(raw_content or "")
    document_bytes = content.encode("utf-8")

    if lease.lease_document_id and lease.lease_document:
        document = lease.lease_document
        document.file.save(
            f"lease_{lease.id}.html",
            ContentFile(document_bytes),
            save=True,
        )
        document.name = f"Lease Agreement - Lease {lease.id}"
        document.file_size = len(document_bytes)
        document.file_type = "html"
        document.save(update_fields=["name", "file_size", "file_type", "updated_at"])
    else:
        uploader = user if user and getattr(user, "is_authenticated", False) else _landlord_user(organization)
        if not uploader:
            raise ValueError("Unable to resolve an actor for document upload.")
        document = Document.objects.create(
            name=f"Lease Agreement - Lease {lease.id}",
            file=ContentFile(document_bytes, name=f"lease_{lease.id}.html"),
            organization=lease.organization,
            document_type=Document.TYPE_LEASE_AGREEMENT,
            uploaded_by=uploader,
            property=lease.unit.property if lease.unit else None,
            unit=lease.unit,
            tenant=lease.tenant,
            lease=lease,
            description=f"Generated lease agreement for tenant {lease.tenant}",
            file_size=len(document_bytes),
            file_type="html",
        )
        lease.lease_document = document

    lease.signature_status = Lease.SIGNATURE_DRAFT
    lease.save(update_fields=["lease_document", "signature_status", "updated_at"])
    return {
        "message": "Lease document generated.",
        "lease_id": lease.id,
        "document_id": lease.lease_document.id if lease.lease_document else None,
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

    def _normalize_channel(value):
        token = str(value or "").strip().lower()
        mapping = {
            "sales": "leasing",
            "leasing": "leasing",
            "operations": "maintenance",
            "maintenance": "maintenance",
            "finance": "bookkeeping",
            "bookkeeping": "bookkeeping",
            "collections": "collections",
            "hr": "compliance",
            "compliance": "compliance",
            "marketing": "marketing",
            "itsm": "itsm",
        }
        return mapping.get(token, token)

    channel_token = _normalize_channel(getattr(custom_skill, "channel", ""))
    task_profile = None
    if channel_token:
        task_profile = (
            AgentProfile.objects.filter(
                organization=organization,
                is_active=True,
            )
            .filter(Q(channel_key__iexact=channel_token) | Q(channel__iexact=channel_token))
            .order_by("id")
            .first()
        )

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
        agent_profile=task_profile,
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


def execute_send_screening_consent(
    organization,
    user,
    screening_id=None,
    application_id=None,
    applicant_name=None,
):
    """Send screening consent email for a specific screening request."""
    screening, application, resolution_error = _resolve_screening_reference(
        organization=organization,
        user=user,
        screening_id=screening_id,
        application_id=application_id,
        applicant_name=applicant_name,
        create_if_missing=True,
    )
    if resolution_error:
        return resolution_error
    if not screening:
        return {"success": False, "message": "Screening request could not be resolved."}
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
            "application_id": (
                screening.application_id
                or (application.id if application else None)
            ),
            "consent_link": link,
        }
        return _append_email_warning(result)
    except Exception as e:
        logger.exception("Failed to send screening consent for screening=%s", screening.id)
        return {
            "message": f"Consent prepared but email delivery failed.",
            "screening_id": screening.id,
            "application_id": (
                screening.application_id
                or (application.id if application else None)
            ),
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


def _resolve_finance_account(organization, account_identifier, account_type):
    account = _resolve_account(organization, account_identifier)
    if not account:
        raise ValueError("Invalid account identifier.")
    if account_type and account.account_type != account_type:
        raise ValueError(f"Account must be of type '{account_type}'.")
    return account


def _resolve_account_period(organization, period_id):
    if not organization:
        return None
    period_pk = _to_int(period_id)
    if not period_pk:
        return None
    return AccountingPeriod.objects.filter(
        organization=organization,
        id=period_pk,
    ).first()


def execute_record_income(
    organization,
    user,
    amount=None,
    revenue_account_id=None,
    deposit_to_account_id=None,
    date=None,
    property_id=None,
    description="",
    source_account_id=None,
    target_account_id=None,
    **_kwargs,
):
    from .models import AccountingCategory

    if _is_financial_skill_blocked("finance.record_income"):
        raise ValueError("Financial tool skills are disabled. Set ENABLE_FINANCIAL_TOOL_SKILLS=true to enable.")

    amount_value = _to_decimal(amount)
    if amount_value is None or amount_value <= Decimal("0.00"):
        raise ValueError("Amount must be greater than zero.")

    if revenue_account_id is None:
        revenue_account_id = source_account_id
    if deposit_to_account_id is None:
        deposit_to_account_id = target_account_id

    revenue_account = _resolve_finance_account(
        organization,
        revenue_account_id,
        AccountingCategory.ACCOUNT_TYPE_REVENUE,
    )

    target_deposit_account = deposit_to_account_id or "1020"
    deposit_account = _resolve_account(organization, target_deposit_account)
    if not deposit_account:
        raise ValueError("Invalid deposit-to account.")

    event_date = _to_date(date, timezone.now().date())
    property_id = _to_int(property_id)
    memo = _clean_text(description, "Manual income")

    from .accounting_views import _create_posted_journal_entry

    with db_transaction.atomic():
        journal_entry = _create_posted_journal_entry(
            organization=organization,
            entry_date=event_date,
            memo=memo,
            lines=[
                {
                    "account_id": deposit_account.id,
                    "debit_amount": amount_value,
                    "credit_amount": Decimal("0.00"),
                    "property_id": property_id,
                },
                {
                    "account_id": revenue_account.id,
                    "debit_amount": Decimal("0.00"),
                    "credit_amount": amount_value,
                    "property_id": property_id,
                },
            ],
            source_type="agent_skill",
            source_id=None,
            user=user or _landlord_user(organization),
            status=JournalEntry.STATUS_POSTED,
        )
        transaction_obj = Transaction.objects.create(
            organization=organization,
            transaction_type=Transaction.TYPE_INCOME,
            category=revenue_account,
            amount=amount_value,
            date=event_date,
            description=memo,
            property_id=property_id,
            created_by=user or _landlord_user(organization),
            journal_entry=journal_entry,
        )

    return {
        "message": f"Income recorded as transaction #{transaction_obj.id}.",
        "journal_entry_id": journal_entry.id,
        "transaction_id": transaction_obj.id,
        "amount": str(amount_value),
        "date": str(event_date),
    }


def execute_record_expense(
    organization,
    user,
    amount=None,
    expense_account_id=None,
    paid_from_account_id=None,
    date=None,
    property_id=None,
    description="",
    vendor="",
    source_account_id=None,
    target_account_id=None,
    **_kwargs,
):
    from .models import AccountingCategory

    if _is_financial_skill_blocked("finance.record_expense"):
        raise ValueError("Financial tool skills are disabled. Set ENABLE_FINANCIAL_TOOL_SKILLS=true to enable.")

    amount_value = _to_decimal(amount)
    if amount_value is None or amount_value <= Decimal("0.00"):
        raise ValueError("Amount must be greater than zero.")

    if expense_account_id is None:
        expense_account_id = source_account_id
    if paid_from_account_id is None:
        paid_from_account_id = target_account_id or "1020"

    if paid_from_account_id is None:
        paid_from_account_id = "1020"

    expense_account = _resolve_finance_account(
        organization,
        expense_account_id,
        AccountingCategory.ACCOUNT_TYPE_EXPENSE,
    )
    source_account = paid_from_account_id or "1020"
    paid_from = _resolve_finance_account(
        organization,
        source_account,
        None,
    )

    event_date = _to_date(date, timezone.now().date())
    property_id = _to_int(property_id)
    memo = _clean_text(description, "Manual expense")

    from .accounting_views import _create_posted_journal_entry

    with db_transaction.atomic():
        journal_entry = _create_posted_journal_entry(
            organization=organization,
            entry_date=event_date,
            memo=memo,
            lines=[
                {
                    "account_id": expense_account.id,
                    "debit_amount": amount_value,
                    "credit_amount": Decimal("0.00"),
                    "property_id": property_id,
                    "description": memo,
                },
                {
                    "account_id": paid_from.id,
                    "debit_amount": Decimal("0.00"),
                    "credit_amount": amount_value,
                    "property_id": property_id,
                    "description": memo,
                },
            ],
            source_type="agent_skill",
            source_id=None,
            user=user or _landlord_user(organization),
            status=JournalEntry.STATUS_POSTED,
        )
        transaction_obj = Transaction.objects.create(
            organization=organization,
            transaction_type=Transaction.TYPE_EXPENSE,
            category=expense_account,
            amount=amount_value,
            date=event_date,
            description=memo,
            property_id=property_id,
            vendor=vendor,
            created_by=user or _landlord_user(organization),
            journal_entry=journal_entry,
        )

    return {
        "message": f"Expense recorded as transaction #{transaction_obj.id}.",
        "journal_entry_id": journal_entry.id,
        "transaction_id": transaction_obj.id,
        "amount": str(amount_value),
        "date": str(event_date),
    }


def execute_record_transfer(
    organization,
    user,
    amount=None,
    from_account_id=None,
    to_account_id=None,
    date=None,
    description="",
    source_account_id=None,
    target_account_id=None,
    **_kwargs,
):
    if _is_financial_skill_blocked("finance.record_transfer"):
        raise ValueError("Financial tool skills are disabled. Set ENABLE_FINANCIAL_TOOL_SKILLS=true to enable.")

    if from_account_id is None:
        from_account_id = source_account_id
    if to_account_id is None:
        to_account_id = target_account_id

    amount_value = _to_decimal(amount)
    if amount_value is None or amount_value <= Decimal("0.00"):
        raise ValueError("Amount must be greater than zero.")
    if str(from_account_id) == str(to_account_id):
        raise ValueError("From and to accounts must be different.")

    from_account = _resolve_account(organization, from_account_id)
    if not from_account:
        raise ValueError("Invalid source account.")
    to_account = _resolve_account(organization, to_account_id)
    if not to_account:
        raise ValueError("Invalid destination account.")

    event_date = _to_date(date, timezone.now().date())
    memo = _clean_text(description, "Manual transfer")

    from .accounting_views import _create_posted_journal_entry

    with db_transaction.atomic():
        journal_entry = _create_posted_journal_entry(
            organization=organization,
            entry_date=event_date,
            memo=memo,
            lines=[
                {
                    "account_id": from_account.id,
                    "debit_amount": Decimal("0.00"),
                    "credit_amount": amount_value,
                },
                {
                    "account_id": to_account.id,
                    "debit_amount": amount_value,
                    "credit_amount": Decimal("0.00"),
                },
            ],
            source_type="agent_skill",
            source_id=None,
            user=user or _landlord_user(organization),
            status=JournalEntry.STATUS_POSTED,
        )

    return {
        "message": f"Transfer recorded as journal entry #{journal_entry.id}.",
        "journal_entry_id": journal_entry.id,
        "amount": str(amount_value),
        "date": str(event_date),
    }


def execute_generate_report_pdf(organization, user, report_type="pnl", date_from=None, date_to=None, property_id=None):
    from .report_pdf_views import (
        _build_pnl_report_data,
        _build_balance_sheet_report_data,
        _build_general_ledger_report_data,
        _build_trial_balance_report_data,
        _build_rent_roll_report_data,
        _build_tax_report_data,
    )

    normalized_type = _normalize_skill_key(report_type) or "pnl"
    property_id_value = _to_int(property_id)
    date_from_value = _to_date(date_from, timezone.now().date().replace(month=1, day=1))
    date_to_value = _to_date(date_to, timezone.now().date())

    if normalized_type in {"pnl", "profit_and_loss", "profit-loss", "income_statement"}:
        payload = _build_pnl_report_data(
            organization=organization,
            property_id=property_id_value,
            date_from=date_from_value,
            date_to=date_to_value,
        )
        return {
            "report_type": "profit_and_loss",
            "organization_id": organization.id if organization else None,
            "date_from": str(date_from_value),
            "date_to": str(date_to_value),
            "property_id": property_id_value,
            "income_total": str(payload.get("income_total", payload.get("net_income", 0))),
            "expenses_total": str(payload.get("expenses_total", Decimal("0.00"))),
            "net_income": str(payload.get("net_income", Decimal("0.00"))),
        }

    if normalized_type in {"trial_balance", "trial-balance"}:
        payload = _build_trial_balance_report_data(
            organization=organization,
            property_id=property_id_value,
            as_of=date_to_value,
        )
        return {
            "report_type": "trial_balance",
            "as_of": str(date_to_value),
            "property_id": property_id_value,
            "payload": _json_safe(payload),
        }

    if normalized_type in {"balance_sheet", "balance-sheet"}:
        payload = _build_balance_sheet_report_data(
            organization=organization,
            property_id=property_id_value,
            as_of=date_to_value,
        )
        return {
            "report_type": "balance_sheet",
            "as_of": str(date_to_value),
            "property_id": property_id_value,
            "payload": _json_safe(payload),
        }

    if normalized_type in {"general_ledger", "general-ledger"}:
        payload = _build_general_ledger_report_data(
            organization=organization,
            date_from=date_from_value,
            date_to=date_to_value,
            property_id=property_id_value,
            account_id=None,
        )
        return {
            "report_type": "general_ledger",
            "date_from": str(date_from_value),
            "date_to": str(date_to_value),
            "property_id": property_id_value,
            "payload": _json_safe(payload),
        }

    if normalized_type in {"rent_roll", "rent-roll"}:
        payload = _build_rent_roll_report_data(
            organization=organization,
            property_id=property_id_value,
            month_start=date_from_value,
        )
        return {
            "report_type": "rent_roll",
            "property_id": property_id_value,
            "month_start": str(date_from_value),
            "payload": _json_safe(payload),
        }

    if normalized_type in {"tax_report", "tax"}:
        payload = _build_tax_report_data(
            organization=organization,
            year=(date_to_value.year if date_to_value else None),
            property_id=property_id_value,
        )
        return {
            "report_type": "tax",
            "property_id": property_id_value,
            "year": date_to_value.year if date_to_value else None,
            "payload": _json_safe(payload),
        }

    raise ValueError(f"Unsupported report_type '{normalized_type}'.")


def execute_lock_period(organization, user, period_id, action="lock"):
    from .accounting_periods import close_period

    period = _resolve_account_period(organization, period_id)
    if not period:
        raise ValueError("Accounting period not found.")

    normalized_action = (action or "lock").strip().lower()
    actor = user or _landlord_user(organization)

    if normalized_action == "unlock":
        period.is_locked = False
        period.locked_by = None
        period.locked_at = None
        period.save(update_fields=["is_locked", "locked_by", "locked_at"])
        return {
            "message": f"Accounting period {period.id} unlocked.",
            "period_id": period.id,
            "is_locked": False,
        }

    if normalized_action and normalized_action not in {"lock", "close"}:
        raise ValueError("action must be 'lock', 'close', or 'unlock'.")
    if period.is_locked:
        return {
            "message": f"Accounting period {period.id} is already locked.",
            "period_id": period.id,
            "is_locked": True,
        }

    close_result = close_period(
        organization=organization,
        period=period,
        requested_by=actor,
    )
    return {
        "message": f"Accounting period {period.id} locked.",
        "period_id": period.id,
        "is_locked": True,
        "warning": bool(close_result.get("warning")),
        "is_balanced": bool(close_result.get("is_balanced")),
        "delta": str(close_result.get("delta")),
    }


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


_SKILL_REGISTRY_DEFINITIONS = {
    "lead.add_activity": {
        "description": "Add an activity record to a lead.",
        "parameters": {
            "lead_id": {"type": "integer", "required": True},
            "activity_type": {"type": "string", "required": True},
            "subject": {"type": "string", "required": False},
            "description": {"type": "string", "required": False},
            "stage": {"type": "string", "required": False},
            "tour_date": {"type": "string", "required": False},
            "tour_notes": {"type": "string", "required": False},
            "lost_reason": {"type": "string", "required": False},
        },
        "handler": "execute_lead_add_activity",
    },
    "lead.schedule_tour": {
        "description": "Schedule a tour for a lead.",
        "parameters": {
            "lead_id": {"type": "integer", "required": True},
            "tour_date": {"type": "string", "required": True},
            "tour_notes": {"type": "string", "required": False},
        },
        "handler": "execute_lead_schedule_tour",
    },
    "lead.complete_tour": {
        "description": "Mark a lead tour as completed.",
        "parameters": {
            "lead_id": {"type": "integer", "required": True},
            "tour_notes": {"type": "string", "required": False},
        },
        "handler": "execute_lead_complete_tour",
    },
    "lead.mark_lost": {
        "description": "Mark a lead as lost with reason.",
        "parameters": {
            "lead_id": {"type": "integer", "required": True},
            "lost_reason": {"type": "string", "required": True},
        },
        "handler": "execute_lead_mark_lost",
    },
    "lead.convert_to_application": {
        "description": "Convert a lead to an application-stage state.",
        "parameters": {
            "lead_id": {"type": "integer", "required": True},
        },
        "handler": "execute_lead_convert_to_application",
    },
    "maintenance.work_order_complete": {
        "description": "Complete a work order and optionally capture final cost/notes.",
        "parameters": {
            "work_order_id": {"type": "integer", "required": True},
            "actual_cost": {"type": "decimal", "required": False},
            "completion_notes": {"type": "string", "required": False},
        },
        "handler": "execute_work_order_complete",
    },
    "maintenance.assign": {
        "description": "Assign a vendor to a maintenance request.",
        "parameters": {
            "request_id": {"type": "integer", "required": True},
            "vendor_id": {"type": "integer", "required": True},
        },
        "handler": "execute_maintenance_assign",
        "status": "live",
    },
    "maintenance.start_work": {
        "description": "Start a maintenance work order.",
        "parameters": {
            "work_order_id": {"type": "integer", "required": True},
        },
        "handler": "execute_maintenance_start_work",
        "status": "live",
    },
    "maintenance.work_order_add_note": {
        "description": "Add a note to a maintenance work order.",
        "parameters": {
            "work_order_id": {"type": "integer", "required": True},
            "message": {"type": "string", "required": True},
        },
        "handler": "execute_work_order_add_note",
    },
    "vendor.work_order_accept": {
        "description": "Accept a vendor work order.",
        "parameters": {
            "work_order_id": {"type": "integer", "required": True},
            "vendor_notes": {"type": "string", "required": False},
        },
        "handler": "execute_vendor_work_order_accept",
    },
    "vendor.work_order_start": {
        "description": "Start a vendor work order.",
        "parameters": {
            "work_order_id": {"type": "integer", "required": True},
            "vendor_notes": {"type": "string", "required": False},
        },
        "handler": "execute_vendor_work_order_start",
    },
    "vendor.work_order_complete": {
        "description": "Mark a vendor work order complete.",
        "parameters": {
            "work_order_id": {"type": "integer", "required": True},
            "actual_cost": {"type": "decimal", "required": False},
            "vendor_notes": {"type": "string", "required": False},
        },
        "handler": "execute_vendor_work_order_complete",
    },
    "vendor.work_order_reject": {
        "description": "Reject a vendor work order.",
        "parameters": {
            "work_order_id": {"type": "integer", "required": True},
            "vendor_notes": {"type": "string", "required": False},
        },
        "handler": "execute_vendor_work_order_reject",
    },
    "vendor.work_order_add_note": {
        "description": "Add a note to a vendor work order.",
        "parameters": {
            "work_order_id": {"type": "integer", "required": True},
            "message": {"type": "string", "required": True},
        },
        "handler": "execute_vendor_work_order_add_note",
    },
    "accounting.security_deposit_receive": {
        "description": "Record a security deposit receive transaction.",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
            "amount": {"type": "decimal", "required": True},
            "entry_date": {"type": "string", "required": True, "description": "YYYY-MM-DD format"},
            "source_id": {"type": "integer", "required": True},
            "source_type": {"type": "string", "required": False},
            "description": {"type": "string", "required": False},
        },
        "handler": "execute_accounting_security_deposit_receive",
    },
    "accounting.security_deposit_return": {
        "description": "Record a security deposit return transaction.",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
            "return_amount": {"type": "decimal", "required": True},
            "rent_deduction": {"type": "decimal", "required": False},
            "damage_deduction": {"type": "decimal", "required": False},
            "other_deduction": {"type": "decimal", "required": False},
            "entry_date": {"type": "string", "required": True, "description": "YYYY-MM-DD format"},
            "source_id": {"type": "integer", "required": True},
            "source_type": {"type": "string", "required": False},
            "description": {"type": "string", "required": False},
        },
        "handler": "execute_accounting_security_deposit_return",
    },
    "accounting.security_deposit_add_deduction": {
        "description": "Add a deduction line to a security deposit disposition.",
        "parameters": {
            "disposition_id": {"type": "integer", "required": True},
            "category": {"type": "string", "required": True},
            "amount": {"type": "decimal", "required": True},
            "description": {"type": "string", "required": False},
        },
        "handler": "execute_accounting_security_deposit_add_deduction",
    },
    "accounting.security_deposit_finalize": {
        "description": "Finalize a security deposit disposition.",
        "parameters": {
            "disposition_id": {"type": "integer", "required": True},
            "posting_date": {"type": "string", "required": False, "description": "YYYY-MM-DD format"},
        },
        "handler": "execute_accounting_security_deposit_finalize",
    },
    "billing.bill_approve": {
        "description": "Approve a bill so it can be paid.",
        "parameters": {
            "bill_id": {"type": "integer", "required": True},
        },
        "handler": "execute_billing_bill_approve",
    },
    "billing.bill_pay": {
        "description": "Record a payment against a bill and post the payment journal entry.",
        "parameters": {
            "bill_id": {"type": "integer", "required": True},
            "amount": {"type": "decimal", "required": False},
            "payment_date": {"type": "string", "required": False, "description": "YYYY-MM-DD"},
            "payment_method": {"type": "string", "required": False},
            "reference": {"type": "string", "required": False},
            "notes": {"type": "string", "required": False},
            "check_number": {"type": "string", "required": False},
        },
        "handler": "execute_billing_bill_pay",
    },
    "billing.bill_cancel": {
        "description": "Cancel a bill.",
        "parameters": {
            "bill_id": {"type": "integer", "required": True},
            "reason": {"type": "string", "required": False},
        },
        "handler": "execute_billing_bill_cancel",
    },
    "pm.apply_late_fee": {
        "description": "Apply a late fee to a lease",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
        },
        "handler": "execute_apply_late_fee",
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
    "get_revenue_summary": {
        "description": "Get revenue summary for current or specified month",
        "parameters": {
            "month": {"type": "string", "required": False, "description": "YYYY-MM format"},
        },
        "handler": "execute_get_revenue_summary",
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
    "create_notification": {
        "description": "Create an in-app notification for a tenant, landlord, or both",
        "parameters": {
            "message": {"type": "string", "required": True},
            "target": {"type": "string", "options": ["tenant", "landlord", "both"], "default": "landlord"},
            "tenant_id": {"type": "integer", "required": False},
        },
        "handler": "execute_create_notification",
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
        "description": "Send screening consent email using screening_id, application_id, or applicant_name.",
        "parameters": {
            "screening_id": {"type": "integer", "required": False},
            "application_id": {"type": "integer", "required": False},
            "applicant_name": {"type": "string", "required": False},
        },
        "handler": "execute_send_screening_consent",
    },
    "message.mark_read": {
        "description": "Mark a message as read",
        "parameters": {
            "message_id": {"type": "integer", "required": True},
        },
        "handler": "execute_message_mark_read",
    },
    "message.reply": {
        "description": "Reply to an existing message and create a message thread",
        "parameters": {
            "message_id": {"type": "integer", "required": True},
            "body": {"type": "string", "required": True},
            "subject": {"type": "string", "required": False},
        },
        "handler": "execute_message_reply",
    },
    "notification.mark_all_read": {
        "description": "Mark all unread notifications as read for this user",
        "parameters": {},
        "handler": "execute_notification_mark_all_read",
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
    "finance.record_income": {
        "description": "Record a general income transaction and post journal entries.",
        "parameters": {
            "amount": {"type": "decimal", "required": True},
            "revenue_account_id": {"type": "integer", "required": True},
            "deposit_to_account_id": {"type": "integer", "required": False},
            "date": {"type": "string", "required": False, "description": "YYYY-MM-DD"},
            "memo": {"type": "string", "required": False},
            "description": {"type": "string", "required": False},
            "property_id": {"type": "integer", "required": False},
        },
        "handler": "execute_record_income",
        "status": "live",
    },
    "finance.record_expense": {
        "description": "Record an expense transaction and post journal entries.",
        "parameters": {
            "amount": {"type": "decimal", "required": True},
            "expense_account_id": {"type": "integer", "required": True},
            "paid_from_account_id": {"type": "integer", "required": False},
            "date": {"type": "string", "required": False, "description": "YYYY-MM-DD"},
            "memo": {"type": "string", "required": False},
            "description": {"type": "string", "required": False},
            "vendor": {"type": "string", "required": False},
            "property_id": {"type": "integer", "required": False},
        },
        "handler": "execute_record_expense",
        "status": "live",
    },
    "finance.record_transfer": {
        "description": "Transfer funds between two accounts.",
        "parameters": {
            "amount": {"type": "decimal", "required": True},
            "from_account_id": {"type": "integer", "required": True},
            "to_account_id": {"type": "integer", "required": True},
            "date": {"type": "string", "required": False, "description": "YYYY-MM-DD"},
            "description": {"type": "string", "required": False},
        },
        "handler": "execute_record_transfer",
        "status": "live",
    },
    "finance.generate_report_pdf": {
        "description": "Generate a finance report payload by type.",
        "parameters": {
            "report_type": {"type": "string", "required": False},
            "date_from": {"type": "string", "required": False},
            "date_to": {"type": "string", "required": False},
            "property_id": {"type": "integer", "required": False},
        },
        "handler": "execute_generate_report_pdf",
        "status": "live",
    },
    "finance.lock_period": {
        "description": "Lock or unlock an accounting period.",
        "parameters": {
            "period_id": {"type": "integer", "required": True},
            "action": {"type": "string", "required": False},
        },
        "handler": "execute_lock_period",
        "status": "live",
    },
    "pm.record_payment": {
        "description": "Record a rent payment for a tenant.",
        "parameters": {
            "tenant_id": {"type": "integer", "required": True},
            "amount": {"type": "decimal", "required": True},
            "method": {"type": "string", "required": False, "default": "manual"},
        },
        "handler": "execute_record_payment",
        "status": "live",
    },
    "pm.assign_vendor": {
        "description": "Assign a vendor to a maintenance request.",
        "parameters": {
            "request_id": {"type": "integer", "required": True},
            "vendor_id": {"type": "integer", "required": True},
        },
        "handler": "execute_assign_vendor",
        "status": "live",
    },
    "pm.create_work_order": {
        "description": "Create a work order from a maintenance request.",
        "parameters": {
            "request_id": {"type": "integer", "required": True},
            "vendor_id": {"type": "integer", "required": False},
            "title": {"type": "string", "required": False},
            "description": {"type": "string", "required": False},
            "priority": {
                "type": "string",
                "required": False,
                "options": ["low", "medium", "high", "emergency"],
            },
        },
        "handler": "execute_create_work_order",
        "status": "live",
    },
    "pm.send_notice": {
        "description": "Send a notice or compliance document message to a tenant.",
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
        "status": "live",
    },
    "rental.approve": {
        "description": "Approve a rental application by application_id or applicant_name.",
        "parameters": {
            "application_id": {"type": "integer", "required": False},
            "applicant_name": {"type": "string", "required": False},
        },
        "handler": "execute_rental_approve",
        "status": "live",
    },
    "rental.deny": {
        "description": "Deny a rental application by application_id or applicant_name.",
        "parameters": {
            "application_id": {"type": "integer", "required": False},
            "applicant_name": {"type": "string", "required": False},
            "review_notes": {"type": "string", "required": False},
        },
        "handler": "execute_rental_deny",
        "status": "live",
    },
    "rental.create_lease": {
        "description": "Create a lease from an approved rental application by application_id or applicant_name.",
        "parameters": {
            "application_id": {"type": "integer", "required": False},
            "applicant_name": {"type": "string", "required": False},
        },
        "handler": "execute_rental_create_lease",
        "status": "live",
    },
    "rental.run_screening": {
        "description": "Run tenant screening by application_id or applicant_name.",
        "parameters": {
            "application_id": {"type": "integer", "required": False},
            "applicant_name": {"type": "string", "required": False},
        },
        "handler": "execute_rental_run_screening",
        "status": "live",
    },
    "lease.request_renewal": {
        "description": "Request a lease renewal for an active lease.",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
        },
        "handler": "execute_lease_request_renewal",
        "status": "live",
    },
    "lease.offer_renewal": {
        "description": "Offer lease renewal terms to a tenant.",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
            "renewal_rent": {"type": "decimal", "required": True},
            "renewal_term_months": {"type": "integer", "required": True},
            "renewal_notes": {"type": "string", "required": False},
        },
        "handler": "execute_lease_offer_renewal",
        "status": "live",
    },
    "lease.accept_renewal": {
        "description": "Accept a lease renewal offer and create a renewed lease.",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
        },
        "handler": "execute_lease_accept_renewal",
        "status": "live",
    },
    "lease.decline_renewal": {
        "description": "Decline an in-progress lease renewal offer.",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
        },
        "handler": "execute_lease_decline_renewal",
        "status": "live",
    },
    "lease.send_for_signing": {
        "description": "Prepare and send a lease to the tenant for signing.",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
        },
        "handler": "execute_lease_send_for_signing",
        "status": "live",
    },
    "lease.landlord_sign": {
        "description": "Capture a landlord signature for a ready-to-sign lease.",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
            "signature": {"type": "string", "required": True},
        },
        "handler": "execute_lease_landlord_sign",
        "status": "live",
    },
    "lease.move_out": {
        "description": "Prepare a move-out disposition for a lease.",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
            "move_out_date": {"type": "string", "required": True},
            "deadline_days": {"type": "integer", "required": False},
        },
        "handler": "execute_lease_move_out",
        "status": "live",
    },
    "lease.generate_document": {
        "description": "Generate a lease agreement document.",
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
            "template_id": {"type": "integer", "required": False},
        },
        "handler": "execute_lease_generate_document",
        "status": "live",
    },
    "pm.email_tenants": {
        "description": "Send bulk email to tenants.",
        "parameters": {
            "filter": {
                "type": "string",
                "options": ["all_active", "overdue", "expiring_soon"],
            },
            "subject": {"type": "string", "required": True},
            "message": {"type": "string", "required": True},
        },
        "handler": "execute_email_tenants",
        "status": "live",
    },
    "pm.generate_rent_charges": {
        "description": "Generate monthly rent charges for all active leases.",
        "parameters": {"month": {"type": "string", "required": False}},
        "handler": "execute_generate_rent_charges",
        "status": "live",
    },
    "pm.get_overdue_tenants": {
        "description": "List tenants with overdue rent balances.",
        "parameters": {},
        "handler": "execute_get_overdue_tenants",
        "status": "live",
    },
    "pm.update_maintenance_status": {
        "description": "Update maintenance request status.",
        "parameters": {
            "request_id": {"type": "integer", "required": True},
            "status": {"type": "string", "required": True},
        },
        "handler": "execute_update_maintenance_status",
        "status": "live",
    },
    "pm.update_maintenance_priority": {
        "description": "Update maintenance request priority.",
        "parameters": {
            "request_id": {"type": "integer", "required": True},
            "priority": {
                "type": "string",
                "required": True,
                "options": ["low", "medium", "high", "emergency"],
            },
        },
        "handler": "execute_update_maintenance_priority",
        "status": "live",
    },
    "pm.send_rent_reminders": {
        "description": "Send payment reminder notices to tenants with outstanding balances.",
        "parameters": {},
        "handler": "execute_send_rent_reminder_bulk",
        "status": "live",
    },
    "operations.flag_for_review": {
        "description": "Flag an item for manual review by operations leadership.",
        "parameters": {"message": {"type": "string", "required": False}},
        "handler": "execute_flag_for_review",
        "status": "live",
    },
    "operations.update_ticket_status": {
        "description": "Update ticket status across domains (maintenance request or work order).",
        "parameters": {
            "record_type": {"type": "string", "required": False},
            "record_id": {"type": "integer", "required": True},
            "status": {"type": "string", "required": True},
            "note": {"type": "string", "required": False},
            "notes": {"type": "string", "required": False},
        },
        "status": "stub",
        "handler": "execute_operations_update_ticket_status",
    },
    "operations.update_ticket_priority": {
        "description": "Update a ticket's priority.",
        "parameters": {
            "record_type": {"type": "string", "required": False},
            "record_id": {"type": "integer", "required": True},
            "priority": {
                "type": "string",
                "required": True,
                "options": ["low", "medium", "high", "emergency"],
            },
            "note": {"type": "string", "required": False},
            "notes": {"type": "string", "required": False},
        },
        "status": "stub",
        "handler": "execute_operations_update_ticket_priority",
    },
    "operations.assign_resource": {
        "description": "Assign a resource to a work item.",
        "parameters": {
            "record_type": {"type": "string", "required": False},
            "record_id": {"type": "integer", "required": True},
            "resource_id": {"type": "integer", "required": True},
        },
        "status": "stub",
        "handler": "execute_operations_assign_resource",
    },
    "operations.create_ticket": {
        "description": "Create a new operations ticket.",
        "parameters": {
            "record_type": {"type": "string", "required": False},
            "title": {"type": "string", "required": True},
            "description": {"type": "string", "required": False},
        },
        "status": "stub",
        "handler": "execute_operations_create_ticket",
    },
}


SKILL_REGISTRY = _build_manifest_driven_registry(_SKILL_REGISTRY_DEFINITIONS)


def get_tool_definitions():
    def _tool_payload(name, definition):
        safe_name = name.replace(".", "_")
        alias_list = []
        for alias in definition.get("aliases", []) or []:
            if isinstance(alias, str):
                normalized_alias = alias.strip().lower()
                if normalized_alias:
                    alias_list.append(normalized_alias)

        description = definition.get("description", "")
        if alias_list:
            alias_fragment = ", ".join(alias_list[:5])
            if description:
                description = f"{description} (Also known as: {alias_fragment})"
            else:
                description = f"Also known as: {alias_fragment}"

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
        return {
            "name": safe_name,
            "description": description,
            "canonical_key": definition.get("canonical_key", name),
            "aliases": definition.get("aliases", []),
            "handler": definition.get("handler"),
            "handler_key": definition.get("handler"),
            "handler_name": definition.get("handler"),
            "risk_tier": definition.get("risk_tier", "standard"),
            "applicable_channels": definition.get("applicable_channels", []),
            "examples": definition.get("examples", []),
            "chain_mode": definition.get("chain_mode", _normalize_chain_mode(name)),
            "required_primitives": definition.get("required_primitives", []),
            "layer": definition.get("layer", "tool_use"),
            "input_schema": {
                "type": "object",
                "properties": properties,
                "required": required,
            },
        }

    tools = []
    for name, definition in SKILL_REGISTRY.items():
        tools.append(_tool_payload(name, definition))

    if len(tools) > 120:
        logger.warning(
            "Tool definitions count (%d) approaching API limit of 128. "
            "Consider pruning the skill registry or filtering tools per request.",
            len(tools),
        )
    return tools


def execute_skill(skill_name, params, organization, user):
    resolved_skill_name = _resolve_skill_registry_key(skill_name)
    _log_alias_resolution_event(organization, user, _normalize_skill_key(skill_name), resolved_skill_name)
    if resolved_skill_name in SKILL_REGISTRY:
        definition = SKILL_REGISTRY[resolved_skill_name]
        requested_skills = params.get("_available_skills") if isinstance(params, dict) else None
        available_skills = _coerce_skill_list(requested_skills)
        if available_skills is None:
            available_skills = _collect_org_skill_caps(organization)

        def _invoke():
            normalized = _normalize_params(resolved_skill_name, params)
            handler_name = definition.get("handler")
            if _is_planned_skill(resolved_skill_name):
                return (
                    {"success": False, "error": "Skill is not yet available."},
                    normalized,
                )
            if _is_financial_skill_blocked(resolved_skill_name):
                return (
                    {
                        "success": False,
                        "error": (
                            "Financial tool skills are disabled. "
                            "Set ENABLE_FINANCIAL_TOOL_SKILLS=true to enable."
                        ),
                    },
                    normalized,
                )
            handler = globals().get(handler_name)
            if not callable(handler):
                return (
                    {
                        "success": False,
                        "error": f"Skill '{resolved_skill_name}' is not yet available.",
                    },
                    normalized,
                )
            return handler(organization=organization, user=user, **normalized), normalized

        _enforce_industry_prerequisites(resolved_skill_name, available_skills=available_skills)
        chain_mode = _normalize_chain_mode(resolved_skill_name)
        try:
            if chain_mode == "transactional":
                with db_transaction.atomic():
                    result, normalized = _invoke()
                    response = _coerce_handler_result(
                        result, resolved_skill_name, normalized
                    )
                    if response.get("success") is False:
                        if response.get("requires_disambiguation"):
                            return response
                        raise RuntimeError(response.get("error") or response.get("message") or "Transaction did not complete.")
            else:
                result, normalized = _invoke()
                response = _coerce_handler_result(result, resolved_skill_name, normalized)
            if isinstance(response, dict) and response.get("success") is not False:
                _write_skill_memory(
                    organization=organization,
                    action_type=resolved_skill_name,
                    params=normalized,
                    result=response,
                    actor=user,
                    source="agent_skill",
                )
            return response
        except Exception as exc:
            return {
                "success": False,
                "skill": resolved_skill_name,
                "error": str(exc),
                "params": _json_safe(params if isinstance(params, dict) else {}),
            }

    custom_skill = CustomSkill.objects.filter(
        organization=organization,
        key__in={skill_name, resolved_skill_name},
        is_active=True,
    ).first()
    if not custom_skill:
        return {"success": False, "skill": skill_name, "error": "Unknown skill."}

    try:
        result = _execute_custom_skill(custom_skill, params, organization, user)
        if isinstance(result, dict) and "success" in result and set(result.keys()) <= {"success", "message"}:
            return result
        response = {
            "success": True,
            "skill": skill_name,
            "params": _json_safe(params if isinstance(params, dict) else {}),
            "result": _json_safe(result),
        }
        _write_skill_memory(
            organization=organization,
            action_type=resolved_skill_name,
            params=params,
            result=response,
            actor=user,
            source="agent_skill",
        )
        return response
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
    normalized_action_type = resolve_skill_alias(action_type)
    if action_type != normalized_action_type:
        _log_alias_resolution_event(
            getattr(task, "organization", None),
            getattr(task, "owner", None) or getattr(getattr(task, "organization", None), "owner", None),
            action_type,
            normalized_action_type,
        )
    action_type = normalized_action_type

    if _is_planned_skill(action_type):
        return False, {
            "error": "Skill is not yet available.",
            "skill": action_type,
            "message": "This operation is registered as planned or stub and cannot be executed yet.",
        }
    if _is_financial_skill_blocked(action_type):
        return False, {
            "error": "Financial tool skills are disabled. Set ENABLE_FINANCIAL_TOOL_SKILLS=true to enable.",
            "skill": action_type,
        }

    skill_adapted_executors = {
        "create_notification": execute_create_notification,
        "lead.add_activity": execute_lead_add_activity,
        "lead.schedule_tour": execute_lead_schedule_tour,
        "lead.complete_tour": execute_lead_complete_tour,
        "lead.mark_lost": execute_lead_mark_lost,
        "lead.convert_to_application": execute_lead_convert_to_application,
        "rental.approve": execute_rental_approve,
        "rental.deny": execute_rental_deny,
        "rental.create_lease": execute_rental_create_lease,
        "rental.run_screening": execute_rental_run_screening,
        "approve_application": execute_approve_application,
        "pm.send_notice": execute_send_notice,
        "pm.email_tenants": execute_email_tenants,
        "pm.record_payment": execute_record_payment,
        "pm.apply_late_fee": execute_apply_late_fee,
        "pm.generate_rent_charges": execute_generate_rent_charges,
        "pm.assign_vendor": execute_assign_vendor,
        "pm.get_overdue_tenants": execute_get_overdue_tenants,
        "pm.create_work_order": execute_create_work_order,
        "pm.update_maintenance_status": execute_update_maintenance_status,
        "pm.update_maintenance_priority": execute_update_maintenance_priority,
        "pm.send_rent_reminders": execute_send_rent_reminder_bulk,
        "lease.request_renewal": execute_lease_request_renewal,
        "lease.offer_renewal": execute_lease_offer_renewal,
        "lease.accept_renewal": execute_lease_accept_renewal,
        "lease.decline_renewal": execute_lease_decline_renewal,
        "lease.send_for_signing": execute_lease_send_for_signing,
        "lease.landlord_sign": execute_lease_landlord_sign,
        "lease.move_out": execute_lease_move_out,
        "lease.generate_document": execute_lease_generate_document,
        "operations.flag_for_review": execute_flag_for_review,
        "operations.update_ticket_status": execute_operations_update_ticket_status,
        "operations.update_ticket_priority": execute_operations_update_ticket_priority,
        "operations.assign_resource": execute_operations_assign_resource,
        "operations.create_ticket": execute_operations_create_ticket,
        "maintenance.assign": execute_maintenance_assign,
        "maintenance.start_work": execute_maintenance_start_work,
        "finance.record_income": execute_record_income,
        "finance.record_expense": execute_record_expense,
        "finance.record_transfer": execute_record_transfer,
        "finance.generate_report_pdf": execute_generate_report_pdf,
        "finance.lock_period": execute_lock_period,
        "accounting.security_deposit_receive": execute_accounting_security_deposit_receive,
        "accounting.security_deposit_return": execute_accounting_security_deposit_return,
        "accounting.security_deposit_add_deduction": execute_accounting_security_deposit_add_deduction,
        "accounting.security_deposit_finalize": execute_accounting_security_deposit_finalize,
        "maintenance.work_order_complete": execute_work_order_complete,
        "maintenance.work_order_add_note": execute_work_order_add_note,
        "vendor.work_order_accept": execute_vendor_work_order_accept,
        "vendor.work_order_start": execute_vendor_work_order_start,
        "vendor.work_order_complete": execute_vendor_work_order_complete,
        "vendor.work_order_reject": execute_vendor_work_order_reject,
        "vendor.work_order_add_note": execute_vendor_work_order_add_note,
        "approve_application": execute_approve_application,
        "send_renewal_offer": execute_send_renewal_offer,
        "create_task": execute_create_task_only,
        "create_listing": execute_create_listing,
        "create_listings_bulk": execute_create_listings_bulk,
        "send_screening_consent": execute_send_screening_consent,
        "send_screening_consent_bulk": execute_send_screening_consent_bulk,
        "message.mark_read": execute_message_mark_read,
        "message.reply": execute_message_reply,
        "notification.mark_all_read": execute_notification_mark_all_read,
        "send_lease_document": execute_send_lease_document,
        "create_journal_entry": execute_create_journal_entry,
        "send_late_notice": execute_send_notice,
        "send_reminder": execute_send_notice,
        "send_lease_renewal_notice": execute_send_renewal_offer,
        "send_renewal_offer": execute_send_renewal_offer,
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
        if success and isinstance(result, dict):
            _write_skill_memory(
                organization=organization,
                action_type=action_type,
                params=details,
                result=result,
                actor=user,
                source="agent_task",
                task=task,
            )
        return success, result
    except Exception as e:
        return False, {"error": str(e)}
