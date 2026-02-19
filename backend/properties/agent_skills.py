from datetime import datetime, timedelta
from decimal import Decimal, InvalidOperation
from types import SimpleNamespace

from django.db.models import Sum
from django.utils import timezone

from .agent_executors import execute_approve_application as legacy_execute_approve_application
from .email_utils import send_bulk_tenant_message
from .models import (
    AccountingPeriod,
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
    if skill_name not in SKILL_REGISTRY:
        return {"success": False, "skill": skill_name, "error": "Unknown skill."}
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
