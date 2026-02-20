from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from types import SimpleNamespace

from django.core.files.base import ContentFile
from django.db.models import Sum
from django.utils import timezone
from django.utils.text import slugify

from .agent_executors import execute_approve_application as legacy_execute_approve_application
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
    Tenant,
    Unit,
    UserProfile,
    Vendor,
)
from .rent_charges import generate_rent_charges_for_organization
from .signals import recalculate_lease_balances
from .utils import render_document_template_content, render_template_html_to_pdf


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
    email_sent = send_bulk_tenant_message(tenant=tenant, subject=subject, message=body)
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
        "message": f"{subject} sent to {tenant.first_name} {tenant.last_name}".strip(),
        "message_id": message.id,
        "email_sent": bool(email_sent),
    }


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
    email_sent = send_bulk_tenant_message(tenant=tenant, subject=out_message.subject, message=body)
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


def execute_approve_application(organization, user, application_id):
    task_like = SimpleNamespace(
        organization=organization,
        created_by=user if user and getattr(user, "is_authenticated", False) else None,
        proposed_action={"application_id": application_id, "action": "approve_application"},
    )
    success, payload = legacy_execute_approve_application(task_like)
    if not success:
        raise ValueError(payload.get("error") or "Failed to approve application.")
    return payload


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
            if send_bulk_tenant_message(tenant=tenant, subject=subject, message=message):
                sent += 1
            else:
                failed += 1
        except Exception:
            failed += 1
    return {"message": f"Bulk email complete. Sent: {sent}, Failed: {failed}", "sent": sent, "failed": failed}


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
    email_sent = send_bulk_tenant_message(tenant=tenant, subject=subject, message=body)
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
    "approve_application": {
        "description": "Approve a rental application",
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
