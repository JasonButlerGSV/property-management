from datetime import timedelta
from decimal import Decimal
import logging
import re

from django.db.models import Count, Q
from django.utils import timezone

from .models import (
    AccountingPeriod,
    AgentSkill,
    AgentActivityLog,
    CustomSkill,
    ImportedTransaction,
    Lease,
    Payment,
    Property,
    MaintenanceRequest,
    Tenant,
    RentalApplication,
    RentLedgerEntry,
    ScreeningRequest,
    Unit,
    Vendor,
    WorkOrder,
    Lead,
)

logger = logging.getLogger(__name__)


def _emit_scan_event(event_type, organization, payload, source_model="", source_id=""):
    if not event_type:
        return
    try:
        from .agent_events import emit_event

        emit_event(
            event_type=event_type,
            payload=payload,
            organization=organization,
            source_model=source_model,
            source_id=source_id,
        )
    except Exception:
        logger.exception("Failed to emit scan event %s", event_type)


def _money(value):
    try:
        return f"${Decimal(value or 0):,.2f}"
    except Exception:
        return "$0.00"


def _month_start(value):
    return value.replace(day=1)


def _month_end(value):
    if value.month == 12:
        return value.replace(year=value.year + 1, month=1, day=1) - timedelta(days=1)
    return value.replace(month=value.month + 1, day=1) - timedelta(days=1)


def _tenant_name(tenant):
    if not tenant:
        return "Unknown tenant"
    return f"{tenant.first_name} {tenant.last_name}".strip() or f"Tenant {tenant.id}"


def _lease_unit_label(lease):
    unit = getattr(lease, "unit", None)
    if not unit:
        return "Unknown unit"
    property_name = getattr(getattr(unit, "property", None), "name", "Property")
    return f"{property_name} Unit {unit.unit_number}"


def _unit_label(unit):
    if not unit:
        return "Unknown unit"
    property_name = getattr(getattr(unit, "property", None), "name", "Property")
    return f"{property_name} Unit {unit.unit_number}"


def _build_action(label, skill, params):
    return {"label": label, "skill": skill, "params": params or {}}


ENTITY_MODEL_MAP = {
    "lease": Lease,
    "tenant": Tenant,
    "property": Property,
    "unit": Unit,
    "payment": Payment,
    "maintenance_request": MaintenanceRequest,
}

OPERATOR_MAP = {
    "equals": lambda field, value: Q(**{field: value}),
    "not_equals": lambda field, value: ~Q(**{field: value}),
    "greater_than": lambda field, value: Q(**{f"{field}__gt": value}),
    "less_than": lambda field, value: Q(**{f"{field}__lt": value}),
    "contains": lambda field, value: Q(**{f"{field}__icontains": value}),
    "is_empty": lambda field, value: Q(**{f"{field}__isnull": True}) | Q(**{field: ""}),
    "is_not_empty": lambda field, value: ~(Q(**{f"{field}__isnull": True}) | Q(**{field: ""})),
    "within_days": lambda field, value: Q(
        **{
            f"{field}__lte": timezone.now().date() + timedelta(days=int(value)),
            f"{field}__gte": timezone.now().date(),
        }
    ),
}


def evaluate_conditions(organization, conditions):
    """
    Given trigger_conditions JSON, return a queryset of matching records.
    Returns list of (entity_name, queryset) tuples.
    """
    if not conditions or not isinstance(conditions, dict):
        return []

    rules = conditions.get("rules", [])
    if not rules:
        return []

    match_type = conditions.get("match", "all")

    entity_rules = {}
    for rule in rules:
        entity = rule.get("entity", "")
        if entity not in ENTITY_MODEL_MAP:
            continue
        if entity not in entity_rules:
            entity_rules[entity] = []
        entity_rules[entity].append(rule)

    results = []
    for entity_name, rules_for_entity in entity_rules.items():
        model = ENTITY_MODEL_MAP[entity_name]
        qs = model.objects.filter(organization=organization) if hasattr(model, "organization") else model.objects.all()

        if not hasattr(model, "organization"):
            if hasattr(model, "property"):
                qs = qs.filter(property__organization=organization)
            elif hasattr(model, "unit"):
                qs = qs.filter(unit__property__organization=organization)
            elif hasattr(model, "tenant"):
                qs = qs.filter(tenant__organization=organization)

        q_objects = []
        for rule in rules_for_entity:
            field = rule.get("field", "")
            operator = rule.get("operator", "equals")
            value = rule.get("value", "")
            if not field or operator not in OPERATOR_MAP:
                continue
            try:
                q_objects.append(OPERATOR_MAP[operator](field, value))
            except Exception:
                continue

        if q_objects:
            if match_type == "all":
                for q in q_objects:
                    qs = qs.filter(q)
            else:
                combined = q_objects[0]
                for q in q_objects[1:]:
                    combined = combined | q
                qs = qs.filter(combined)

        results.append((entity_name, qs))

    return results


def render_template(template, context):
    """Replace {{entity.field}} placeholders with values from context dict."""
    if not template:
        return template

    def replacer(match):
        key = match.group(1).strip()
        parts = key.split(".")
        value = context
        for part in parts:
            if isinstance(value, dict):
                value = value.get(part, "")
            else:
                value = getattr(value, part, "")
            if value == "" or value is None:
                return ""
        return str(value)

    return re.sub(r"\{\{(.+?)\}\}", replacer, template)


def build_context_for_record(entity_name, record):
    """Build a template variable context dict from a model record."""
    context = {entity_name: {}}

    for field in record._meta.get_fields():
        if hasattr(field, "attname"):
            try:
                val = getattr(record, field.attname, None)
                context[entity_name][field.name] = val
            except Exception:
                pass

    if entity_name == "lease":
        try:
            if hasattr(record, "end_date") and record.end_date:
                context["lease"]["days_remaining"] = (record.end_date - timezone.now().date()).days
        except Exception:
            pass

        if hasattr(record, "tenant") and record.tenant:
            context["tenant"] = {}
            tenant = record.tenant
            for attr in ["name", "full_name", "email", "phone"]:
                if hasattr(tenant, attr):
                    context["tenant"][attr] = getattr(tenant, attr, "")

        if hasattr(record, "unit") and record.unit:
            context["unit"] = {
                "unit_number": record.unit.unit_number,
                "rent_amount": str(record.unit.rent_amount or ""),
            }
            if hasattr(record.unit, "property") and record.unit.property:
                context["property"] = {"name": record.unit.property.name}

    if entity_name == "maintenance_request":
        try:
            if hasattr(record, "created_at") and record.created_at:
                context["maintenance_request"]["days_open"] = (timezone.now() - record.created_at).days
        except Exception:
            pass

    return context


class AgentScanner:
    def __init__(self, organization):
        self.org = organization
        self.organization = organization
        self.today = timezone.localdate()
        self.now = timezone.now()

    def _latest_balance_entries(self, lease_ids):
        if not lease_ids:
            return {}
        entries = (
            RentLedgerEntry.objects.filter(
                organization=self.org,
                lease_id__in=list(lease_ids),
            )
            .select_related("lease", "lease__tenant", "lease__unit", "lease__unit__property")
            .order_by("lease_id", "-date", "-created_at", "-id")
        )
        by_lease = {}
        for entry in entries:
            if entry.lease_id not in by_lease:
                by_lease[entry.lease_id] = entry
        return by_lease

    def scan_collections(self):
        tasks = []
        leases = list(
            Lease.objects.filter(organization=self.org, is_active=True).select_related(
                "tenant",
                "unit",
                "unit__property",
            )
        )
        if not leases:
            return tasks

        month_start = _month_start(self.today)
        month_end = _month_end(self.today)
        next_month_due = month_end + timedelta(days=1)
        lease_ids = [lease.id for lease in leases]
        twelve_months_ago = self.today - timedelta(days=365)
        late_payment_count_by_lease = dict(
            Payment.objects.filter(
                organization=self.org,
                status=Payment.STATUS_COMPLETED,
                payment_date__gte=twelve_months_ago,
            )
            .values("lease_id")
            .annotate(late_count=Count("id"))
            .values_list("lease_id", "late_count")
        )

        payments_this_month = set(
            Payment.objects.filter(
                organization=self.org,
                lease_id__in=lease_ids,
                status=Payment.STATUS_COMPLETED,
                payment_date__gte=month_start,
                payment_date__lte=month_end,
            ).values_list("lease_id", flat=True)
        )
        latest_balance_entries = self._latest_balance_entries(lease_ids)
        latest_successful_payment_by_lease = {}
        for payment in (
            Payment.objects.filter(
                organization=self.org,
                lease_id__in=lease_ids,
                status=Payment.STATUS_COMPLETED,
            )
            .select_related("lease")
            .order_by("lease_id", "-payment_date", "-created_at")
        ):
            if payment.lease_id not in latest_successful_payment_by_lease:
                latest_successful_payment_by_lease[payment.lease_id] = payment

        seen = set()
        for lease in leases:
            if not lease.tenant_id:
                continue
            last_entry = latest_balance_entries.get(lease.id)
            outstanding = Decimal(getattr(last_entry, "balance", Decimal("0.00")) or Decimal("0.00"))
            if lease.id not in payments_this_month and self.today.day > 1 and outstanding > Decimal("0.00"):
                days_overdue = max((self.today - month_start).days, 0)
                priority = "urgent" if days_overdue > 7 else "high"
                last_payment = latest_successful_payment_by_lease.get(lease.id)
                last_payment_date = (
                    last_payment.payment_date.isoformat()
                    if last_payment and last_payment.payment_date
                    else "none"
                )
                late_payment_count = late_payment_count_by_lease.get(lease.id, 0)
                tenant = lease.tenant
                unit = lease.unit
                property_obj = unit.property if unit else None
                tenant_name = _tenant_name(tenant)

                if late_payment_count > 1:
                    suggestion = (
                        f"Send a formal late notice and apply the standard late fee. "
                        f"{tenant_name} has {late_payment_count} payment(s) in the past 12 months "
                        f"and owes {_money(outstanding)}."
                    )
                elif late_payment_count == 1:
                    suggestion = (
                        f"Send a courtesy reminder to {tenant_name}. "
                        f"This appears to be a first-time late payment of {_money(outstanding)}."
                    )
                else:
                    suggestion = (
                        f"{tenant_name} owes {_money(outstanding)} with no recent payment history. "
                        f"Send a notice and review the account."
                    )
                metadata = {
                    "tenant_name": tenant_name,
                    "tenant_id": tenant.id if tenant else None,
                    "property_name": property_obj.name if property_obj else "",
                    "unit_number": unit.unit_number if unit else "",
                    "amount_due": str(outstanding),
                    "days_overdue": days_overdue,
                    "last_payment_date": last_payment_date if last_payment_date != "none" else None,
                    "last_payment_amount": str(last_payment.amount) if last_payment else None,
                    "lease_id": lease.id,
                    "payment_history_late_count": late_payment_count,
                }
                result = {"suggestion": suggestion}

                title = f"Follow up on overdue rent - {_lease_unit_label(lease)}"
                dedupe_key = ("overdue", lease.id, month_start.isoformat())
                if dedupe_key in seen:
                    continue
                seen.add(dedupe_key)
                tasks.append(
                    {
                        "channel": "collections",
                        "title": title,
                        "description": (
                            f"{tenant_name} owes {_money(outstanding)} for {month_start.strftime('%B %Y')}. "
                            f"Last payment: {last_payment_date}."
                        ),
                        "priority": priority,
                        "metadata": metadata,
                        "result": result,
                        "suggested_actions": [
                            _build_action(
                                "Send Late Notice",
                                "send_notice",
                                {"tenant_id": lease.tenant_id, "template": "late_rent_notice"},
                            ),
                            _build_action(
                                "Apply Late Fee",
                                "apply_late_fee",
                                {"lease_id": lease.id},
                            ),
                            _build_action(
                                "Send Message",
                                "send_message",
                                {
                                    "tenant_id": lease.tenant_id,
                                    "message": (
                                        f"Hi {_tenant_name(lease.tenant)}, your rent for "
                                        f"{month_start.strftime('%B')} is overdue. "
                                        "Please submit payment or contact us if you need a plan."
                                    ),
                                },
                            ),
                        ],
                    }
                )
                _emit_scan_event(
                    event_type="collections.rent_due_reminder",
                    organization=self.org,
                    payload={
                        **metadata,
                        "title": title,
                    },
                    source_model="Lease",
                    source_id=str(lease.id),
                )
                _emit_scan_event(
                    event_type="collections.overdue_rent",
                    organization=self.org,
                    payload={
                        **metadata,
                        "title": title,
                    },
                    source_model="Lease",
                    source_id=str(lease.id),
                )
                continue

            days_to_due = (next_month_due - self.today).days
            if 0 <= days_to_due <= 5 and lease.id not in payments_this_month:
                title = f"Upcoming rent due reminder - {_lease_unit_label(lease)}"
                dedupe_key = ("upcoming_due", lease.id, next_month_due.isoformat())
                if dedupe_key in seen:
                    continue
                seen.add(dedupe_key)
                metadata = {
                    "tenant_name": _tenant_name(lease.tenant),
                    "tenant_id": lease.tenant_id,
                    "property_name": lease.unit.property.name if lease.unit and lease.unit.property else "",
                    "unit_number": lease.unit.unit_number if lease.unit else "",
                    "days_until_due": days_to_due,
                    "rent_amount": str(lease.monthly_rent) if lease.monthly_rent else None,
                    "lease_id": lease.id,
                }
                result = {
                    "suggestion": f"Rent is due in {days_to_due} day(s). Send a proactive reminder to avoid a late payment."
                }
                tasks.append(
                    {
                        "channel": "collections",
                        "title": title,
                        "description": (
                            f"Rent is due in {days_to_due} day(s) for {_tenant_name(lease.tenant)}. "
                            "Proactively remind tenant before due date."
                        ),
                        "priority": "medium",
                        "metadata": metadata,
                        "result": result,
                        "suggested_actions": [
                            _build_action(
                                "Send Message",
                                "send_message",
                                {
                                    "tenant_id": lease.tenant_id,
                                    "message": (
                                        f"Reminder: rent for {_lease_unit_label(lease)} is due on "
                                        f"{next_month_due.isoformat()}."
                                    ),
                                },
                            )
                        ],
                    }
                )

        failed_cutoff = self.today - timedelta(days=30)
        for failed in (
            Payment.objects.filter(
                organization=self.org,
                status=Payment.STATUS_FAILED,
                payment_date__gte=failed_cutoff,
            )
            .select_related("lease", "lease__tenant", "lease__unit", "lease__unit__property")
            .order_by("-payment_date")
        ):
            if not failed.lease or not failed.lease.tenant_id:
                continue
            key = ("failed_payment", failed.id)
            if key in seen:
                continue
            seen.add(key)
            metadata = {
                "tenant_name": _tenant_name(failed.lease.tenant),
                "tenant_id": failed.lease.tenant_id,
                "property_name": failed.lease.unit.property.name if failed.lease.unit and failed.lease.unit.property else "",
                "unit_number": failed.lease.unit.unit_number if failed.lease.unit else "",
                "amount_due": str(failed.amount),
                "payment_date": str(failed.payment_date),
                "payment_id": failed.id,
                "lease_id": failed.lease_id,
            }
            result = {
                "suggestion": f"Payment of {_money(failed.amount)} failed on {failed.payment_date}. Contact the tenant to arrange an alternative payment method."
            }
            tasks.append(
                {
                    "channel": "collections",
                    "title": f"Payment failure follow-up - {_lease_unit_label(failed.lease)}",
                    "description": (
                        f"Payment of {_money(failed.amount)} failed on {failed.payment_date}. "
                        f"Contact {_tenant_name(failed.lease.tenant)}."
                    ),
                    "priority": "high",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": [
                        _build_action(
                            "Send Message",
                            "send_message",
                            {
                                "tenant_id": failed.lease.tenant_id,
                                "message": (
                                    "We attempted to process your recent rent payment, but it failed. "
                                    "Please update payment method or submit payment manually."
                                ),
                            },
                        )
                    ],
                }
            )
            _emit_scan_event(
                event_type="collections.payment_failed",
                organization=self.org,
                payload={
                    **metadata,
                    "title": f"Payment failure follow-up - {_lease_unit_label(failed.lease)}",
                },
                source_model="Payment",
                source_id=str(failed.id),
            )

        return tasks

    def scan_leasing(self):
        tasks = []
        horizon_90 = self.today + timedelta(days=90)
        expiring = (
            Lease.objects.filter(
                organization=self.org,
                is_active=True,
                end_date__gte=self.today,
                end_date__lte=horizon_90,
            )
            .exclude(renewal_status__in=[Lease.RENEWAL_OFFERED, Lease.RENEWAL_ACCEPTED, Lease.RENEWAL_RENEWED])
            .select_related("tenant", "unit", "unit__property")
            .order_by("end_date")
        )
        for lease in expiring:
            days_left = (lease.end_date - self.today).days if lease.end_date else 0
            priority = "urgent" if days_left <= 30 else ("high" if days_left <= 60 else "medium")
            tenant = lease.tenant
            unit = lease.unit
            property_obj = unit.property if unit else None
            tenure_months = ((self.today - lease.start_date).days // 30) if lease.start_date else 0
            tenant_name = _tenant_name(tenant)
            if days_left <= 14:
                suggestion = (
                    f"Lease expires in {days_left} days — immediate outreach recommended. "
                    "Send a renewal offer or begin vacancy preparation."
                )
            elif tenure_months >= 12:
                suggestion = (
                    f"Strong candidate for renewal. {tenant_name} has been a tenant for {tenure_months} months. "
                    "Consider offering competitive renewal terms."
                )
            else:
                suggestion = (
                    f"Lease expires in {days_left} days. Proactively reach out with a renewal offer to avoid vacancy."
                )
            metadata = {
                "tenant_name": tenant_name,
                "tenant_id": tenant.id if tenant else None,
                "property_name": property_obj.name if property_obj else "",
                "unit_number": unit.unit_number if unit else "",
                "lease_id": lease.id,
                "lease_end_date": lease.end_date.isoformat() if lease.end_date else None,
                "days_until_expiry": days_left,
                "current_rent": str(lease.monthly_rent) if lease.monthly_rent else None,
                "tenant_tenure_months": tenure_months,
            }
            result = {"suggestion": suggestion}
            tasks.append(
                {
                    "channel": "leasing",
                    "title": f"Lease expiring soon - {_lease_unit_label(lease)}",
                    "description": (
                        f"{_tenant_name(lease.tenant)} lease expires on {lease.end_date}. "
                        f"{days_left} day(s) remaining and no active renewal offer."
                    ),
                    "priority": priority,
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": [
                        _build_action(
                            "Send Renewal Offer",
                            "send_renewal_offer",
                            {
                                "lease_id": lease.id,
                                "new_rent": str(lease.monthly_rent),
                                "term_months": 12,
                            },
                        ),
                        _build_action(
                            "Send Message",
                            "send_message",
                            {
                                "tenant_id": lease.tenant_id,
                                "message": "Your lease is nearing expiration. Please review renewal options.",
                            },
                        ),
                    ],
                }
            )
            _emit_scan_event(
                event_type="leasing.lease_expiring_soon",
                organization=self.org,
                payload={
                    **metadata,
                    "title": f"Lease expiring soon - {_lease_unit_label(lease)}",
                },
                source_model="Lease",
                source_id=str(lease.id),
            )

        stale_pending_cutoff = self.now - timedelta(days=3)
        pending_applications = (
            RentalApplication.objects.filter(
                organization=self.org,
                status__in=[RentalApplication.STATUS_SUBMITTED, RentalApplication.STATUS_UNDER_REVIEW],
                created_at__lte=stale_pending_cutoff,
            )
            .select_related("unit", "unit__property")
            .order_by("created_at")
        )
        for application in pending_applications:
            unit_label = "Unknown unit"
            if application.unit:
                property_name = getattr(application.unit.property, "name", "Property")
                unit_label = f"{property_name} Unit {application.unit.unit_number}"
            applicant_name = f"{application.first_name} {application.last_name}".strip()
            submitted_days = (self.now - application.created_at).days if application.created_at else 0
            metadata = {
                "applicant_name": applicant_name,
                "application_id": application.id,
                "unit": unit_label,
                "status": application.status,
                "submitted_date": application.created_at.isoformat() if application.created_at else None,
                "days_pending": submitted_days,
            }
            result = {
                "suggestion": f"Application from {applicant_name} has been pending {submitted_days} days. "
                f"Review and approve or deny to keep the pipeline moving."
            }
            tasks.append(
                {
                    "channel": "leasing",
                    "title": f"Pending application review - {applicant_name}",
                    "description": (
                        f"Application #{application.id} for {unit_label} has been pending more than 3 days."
                    ),
                    "priority": "high",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": [
                        _build_action(
                            "Approve Application",
                            "approve_application",
                            {"application_id": application.id},
                        )
                    ],
                }
            )
            _emit_scan_event(
                event_type="leasing.application_pending_review",
                organization=self.org,
                payload={
                    **metadata,
                    "title": f"Pending application review - {applicant_name}",
                },
                source_model="RentalApplication",
                source_id=str(application.id),
            )

        signature_stale_cutoff = self.now - timedelta(days=2)
        unsigned = Lease.objects.filter(
            organization=self.org,
            signature_status__in=[Lease.SIGNATURE_SENT, Lease.SIGNATURE_VIEWED],
            updated_at__lte=signature_stale_cutoff,
        ).select_related("tenant", "unit", "unit__property")
        for lease in unsigned:
            tenant = lease.tenant
            unit = lease.unit
            property_obj = unit.property if unit else None
            days_since_sent = (self.now - lease.updated_at).days if lease.updated_at else 0
            tenant_name = _tenant_name(tenant)
            metadata = {
                "tenant_name": tenant_name,
                "tenant_id": lease.tenant_id,
                "property_name": property_obj.name if property_obj else "",
                "unit_number": unit.unit_number if unit else "",
                "lease_id": lease.id,
                "signature_status": lease.signature_status,
                "days_since_sent": days_since_sent,
            }
            result = {
                "suggestion": f"Lease has been in '{lease.signature_status}' status for {days_since_sent} days. "
                "Send a follow-up reminder to the tenant."
            }
            tasks.append(
                {
                    "channel": "leasing",
                    "title": f"Unsigned lease follow-up - {_lease_unit_label(lease)}",
                    "description": (
                        f"Lease signature status is '{lease.signature_status}' for {_tenant_name(lease.tenant)}. "
                        "No signature activity in over 2 days."
                    ),
                    "priority": "medium",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": [
                        _build_action(
                            "Send Message",
                            "send_message",
                            {
                                "tenant_id": lease.tenant_id,
                                "message": "Friendly reminder: your lease is waiting for signature.",
                            },
                        )
                    ],
                }
            )
            _emit_scan_event(
                event_type="leasing.lease_signature_stale",
                organization=self.org,
                payload={
                    **metadata,
                    "title": f"Unsigned lease follow-up - {_lease_unit_label(lease)}",
                },
                source_model="Lease",
                source_id=str(lease.id),
            )

        return tasks

    def scan_maintenance(self):
        tasks = []
        open_statuses = [
            MaintenanceRequest.STATUS_SUBMITTED,
            MaintenanceRequest.STATUS_ACKNOWLEDGED,
            MaintenanceRequest.STATUS_IN_PROGRESS,
        ]
        stale_open_cutoff = self.now - timedelta(hours=24)
        first_vendor = Vendor.objects.filter(organization=self.org, is_active=True).order_by("id").first()

        open_requests = (
            MaintenanceRequest.objects.filter(
                organization=self.org,
                status__in=open_statuses,
            )
            .select_related("tenant", "unit", "unit__property", "assigned_vendor")
            .order_by("created_at")
        )
        for request in open_requests:
            base_actions = []
            if first_vendor and not request.assigned_vendor_id:
                base_actions.append(
                    _build_action(
                        "Assign Vendor",
                        "assign_vendor",
                        {"request_id": request.id, "vendor_id": first_vendor.id},
                    )
                )
            if request.tenant_id:
                base_actions.append(
                    _build_action(
                        "Contact Tenant",
                        "send_message",
                        {
                            "tenant_id": request.tenant_id,
                            "message": "We are reviewing your maintenance request and will update you shortly.",
                        },
                    )
                )

            if request.created_at <= stale_open_cutoff and not request.assigned_vendor_id:
                days_open = (self.now - request.created_at).days if request.created_at else 0
                metadata = {
                    "request_id": request.id,
                    "tenant_name": _tenant_name(request.tenant) if request.tenant else "Unknown",
                    "property_name": request.unit.property.name if request.unit and request.unit.property else "",
                    "unit_number": request.unit.unit_number if request.unit else "",
                    "category": request.category or "General",
                    "submitted_date": request.created_at.isoformat() if request.created_at else None,
                    "days_open": days_open,
                    "tenant_priority": request.priority,
                    "description_excerpt": (request.description or "")[:150],
                }
                result = {
                    "suggestion": (
                        f"This request has been open for {days_open} day(s) with no vendor assigned. "
                        "Assign a vendor to begin resolution."
                    )
                }
                tasks.append(
                    {
                        "channel": "maintenance",
                        "title": f"Unassigned maintenance request - #{request.id}",
                        "description": (
                            f"{request.title} at {_unit_label(request.unit)} "
                            "has been open over 24 hours with no vendor assigned."
                        ),
                        "priority": "high" if request.priority != MaintenanceRequest.PRIORITY_EMERGENCY else "urgent",
                        "metadata": metadata,
                        "result": result,
                        "suggested_actions": base_actions,
                    }
                )
                _emit_scan_event(
                    event_type="maintenance.request_unassigned",
                    organization=self.org,
                    payload={
                        **metadata,
                        "title": f"Unassigned maintenance request - #{request.id}",
                    },
                    source_model="MaintenanceRequest",
                    source_id=str(request.id),
                )

            if request.priority == MaintenanceRequest.PRIORITY_EMERGENCY and request.status != MaintenanceRequest.STATUS_COMPLETED:
                days_open = (self.now - request.created_at).days if request.created_at else 0
                metadata = {
                    "request_id": request.id,
                    "tenant_name": _tenant_name(request.tenant) if request.tenant else "Unknown",
                    "property_name": request.unit.property.name if request.unit and request.unit.property else "",
                    "unit_number": request.unit.unit_number if request.unit else "",
                    "category": request.category or "General",
                    "priority": request.priority,
                    "status": request.status,
                    "days_open": days_open,
                }
                result = {
                    "suggestion": (
                        f"Emergency request '{request.title}' is still {request.status}. "
                        "This requires immediate attention."
                    )
                }
                tasks.append(
                    {
                        "channel": "maintenance",
                        "title": f"Emergency request still open - #{request.id}",
                        "description": (
                            f"Emergency request '{request.title}' remains open with status {request.status}."
                        ),
                        "priority": "urgent",
                        "metadata": metadata,
                        "result": result,
                        "suggested_actions": base_actions,
                    }
                )
                _emit_scan_event(
                    event_type="maintenance.emergency_request_open",
                    organization=self.org,
                    payload={
                        **metadata,
                        "title": f"Emergency request still open - #{request.id}",
                    },
                    source_model="MaintenanceRequest",
                    source_id=str(request.id),
                )

        stalled_cutoff = self.now - timedelta(days=7)
        stalled_work_orders = WorkOrder.objects.filter(
            organization=self.org,
            status=WorkOrder.STATUS_IN_PROGRESS,
            updated_at__lte=stalled_cutoff,
        ).select_related("maintenance_request", "maintenance_request__tenant", "maintenance_request__unit", "maintenance_request__unit__property")
        for work_order in stalled_work_orders:
            tenant_id = getattr(getattr(work_order, "maintenance_request", None), "tenant_id", None)
            mr = work_order.maintenance_request
            metadata = {
                "work_order_id": work_order.id,
                "title": work_order.title,
                "days_stalled": (self.now - work_order.updated_at).days if work_order.updated_at else 0,
                "property_name": mr.unit.property.name if mr and mr.unit and mr.unit.property else "",
                "unit_number": mr.unit.unit_number if mr and mr.unit else "",
                "tenant_name": _tenant_name(mr.tenant) if mr and mr.tenant else "Unknown",
            }
            result = {
                "suggestion": (
                    "Work order has been in progress for over 7 days with no update. "
                    "Follow up with the vendor or tenant."
                )
            }
            actions = []
            if tenant_id:
                actions.append(
                    _build_action(
                        "Contact Tenant",
                        "send_message",
                        {
                            "tenant_id": tenant_id,
                            "message": "Your maintenance work order is still in progress. We are following up now.",
                        },
                    )
                )
            tasks.append(
                {
                    "channel": "maintenance",
                    "title": f"Stalled work order - #{work_order.id}",
                    "description": (
                        f"Work order '{work_order.title}' has been in progress for over 7 days."
                    ),
                    "priority": "high",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": actions,
                }
            )
            _emit_scan_event(
                event_type="maintenance.work_order_stalled",
                organization=self.org,
                payload={
                    **metadata,
                    "title": f"Stalled work order - #{work_order.id}",
                },
                source_model="WorkOrder",
                source_id=str(work_order.id),
            )

        return tasks

    def scan_bookkeeping(self):
        tasks = []
        month_start = _month_start(self.today)
        month_end = _month_end(self.today)
        month_label = month_start.strftime("%B %Y")
        month_iso = month_start.strftime("%Y-%m")

        active_leases = list(
            Lease.objects.filter(organization=self.org, is_active=True).select_related("tenant", "unit", "unit__property")
        )
        lease_ids = [lease.id for lease in active_leases]
        charged_lease_ids = set(
            RentLedgerEntry.objects.filter(
                organization=self.org,
                lease_id__in=lease_ids,
                entry_type=RentLedgerEntry.TYPE_CHARGE,
                date__gte=month_start,
                date__lte=month_end,
            ).values_list("lease_id", flat=True)
        )
        missing_charge_count = len([lease_id for lease_id in lease_ids if lease_id not in charged_lease_ids])
        if missing_charge_count > 0:
            metadata = {
                "category": "Missing Rent Charges",
                "count": missing_charge_count,
                "period": month_label,
            }
            result = {
                "suggestion": f"{missing_charge_count} active lease(s) are missing {month_label} rent charges. "
                "Generate charges to keep the ledger current."
            }
            tasks.append(
                {
                    "channel": "bookkeeping",
                    "title": f"Generate missing rent charges for {month_label}",
                    "description": (
                        f"{missing_charge_count} active lease(s) do not have a {month_label} rent charge entry."
                    ),
                    "priority": "high",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": [
                        _build_action(
                            "Generate Rent Charges",
                            "generate_rent_charges",
                            {"month": month_iso},
                        ),
                        _build_action(
                            "View Revenue Summary",
                            "get_revenue_summary",
                            {"month": month_iso},
                        ),
                    ],
                }
            )
            _emit_scan_event(
                event_type="bookkeeping.missing_rent_charges",
                organization=self.org,
                payload={
                    **metadata,
                    "title": f"Generate missing rent charges for {month_label}",
                },
                source_model="AccountingPeriod",
                source_id=month_iso,
            )

        pending_transactions = ImportedTransaction.objects.filter(
            organization=self.org,
            status=ImportedTransaction.STATUS_PENDING,
        ).count()
        if pending_transactions > 0:
            metadata = {
                "category": "Uncategorized Transactions",
                "count": pending_transactions,
                "period": month_label,
            }
            result = {
                "suggestion": f"{pending_transactions} imported transaction(s) need categorization. "
                "Review and classify to maintain accurate books."
            }
            tasks.append(
                {
                    "channel": "bookkeeping",
                    "title": "Review uncategorized imported transactions",
                    "description": f"{pending_transactions} imported transaction(s) are still pending categorization.",
                    "priority": "medium",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": [
                        _build_action(
                            "View Revenue Summary",
                            "get_revenue_summary",
                            {"month": month_iso},
                        )
                    ],
                }
            )
            _emit_scan_event(
                event_type="bookkeeping.pending_imported_transactions",
                organization=self.org,
                payload={
                    **metadata,
                    "title": "Review uncategorized imported transactions",
                },
                source_model="ImportedTransaction",
                source_id="",
            )

        stale_periods = AccountingPeriod.objects.filter(
            organization=self.org,
            is_locked=False,
            period_end__lt=self.today,
        ).order_by("period_end")
        if stale_periods.exists():
            oldest = stale_periods.first()
            metadata = {
                "category": "Open Accounting Period",
                "period_start": str(oldest.period_start),
                "period_end": str(oldest.period_end),
                "count": stale_periods.count(),
            }
            result = {
                "suggestion": f"Accounting period {oldest.period_start} to {oldest.period_end} is still open. "
                "Review and lock to prevent accidental edits."
            }
            tasks.append(
                {
                    "channel": "bookkeeping",
                    "title": "Unclosed accounting period detected",
                    "description": (
                        f"Accounting period {oldest.period_start} to {oldest.period_end} is still open. "
                        "Review and close/lock as needed."
                    ),
                    "priority": "medium",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": [],
                }
            )
            _emit_scan_event(
                event_type="bookkeeping.open_accounting_period",
                organization=self.org,
                payload={
                    **metadata,
                    "title": "Unclosed accounting period detected",
                },
                source_model="AccountingPeriod",
                source_id=str(oldest.id),
            )

        return tasks

    def scan_compliance(self):
        tasks = []
        stale_cutoff = self.now - timedelta(days=2)

        unsigned_leases = Lease.objects.filter(
            organization=self.org,
            is_active=True,
            signature_status__in=[Lease.SIGNATURE_DRAFT, Lease.SIGNATURE_SENT, Lease.SIGNATURE_VIEWED],
            updated_at__lte=stale_cutoff,
        ).select_related("tenant", "unit", "unit__property")
        for lease in unsigned_leases:
            actions = []
            if lease.tenant_id:
                actions.append(
                    _build_action(
                        "Send Signature Reminder",
                        "send_message",
                        {
                            "tenant_id": lease.tenant_id,
                            "message": "Compliance follow-up: please sign your lease documents.",
                        },
                    )
                )
            tenant = lease.tenant
            unit = lease.unit
            property_obj = unit.property if unit else None
            metadata = {
                "tenant_name": _tenant_name(tenant),
                "tenant_id": lease.tenant_id,
                "property_name": property_obj.name if property_obj else "",
                "unit_number": unit.unit_number if unit else "",
                "lease_id": lease.id,
                "signature_status": lease.signature_status,
                "days_pending": (self.now - lease.updated_at).days if lease.updated_at else 0,
            }
            result = {
                "suggestion": (
                    f"Lease signature is '{lease.signature_status}' and may need compliance follow-up. "
                    "Send a reminder or escalate."
                )
            }
            tasks.append(
                {
                    "channel": "compliance",
                    "title": f"Unsigned lease document - {_lease_unit_label(lease)}",
                    "description": (
                        f"Lease for {_tenant_name(lease.tenant)} is still '{lease.signature_status}' "
                        "and may require compliance follow-up."
                    ),
                    "priority": "high",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": actions,
                }
            )
            _emit_scan_event(
                event_type="compliance.lease_signature_stale",
                organization=self.org,
                payload={
                    **metadata,
                    "title": f"Unsigned lease document - {_lease_unit_label(lease)}",
                },
                source_model="Lease",
                source_id=str(lease.id),
            )

        leases_missing_document = Lease.objects.filter(
            organization=self.org,
            is_active=True,
            lease_document__isnull=True,
        ).select_related("tenant", "unit", "unit__property")
        for lease in leases_missing_document:
            tenant = lease.tenant
            unit = lease.unit
            property_obj = unit.property if unit else None
            metadata = {
                "tenant_name": _tenant_name(tenant),
                "tenant_id": lease.tenant_id,
                "property_name": property_obj.name if property_obj else "",
                "unit_number": unit.unit_number if unit else "",
                "lease_id": lease.id,
            }
            result = {
                "suggestion": (
                    f"Active lease for {_tenant_name(tenant)} has no signed document on file. "
                    "Generate and send for signing."
                )
            }
            tasks.append(
                {
                    "channel": "compliance",
                    "title": f"Missing lease document - {_lease_unit_label(lease)}",
                    "description": (
                        f"Active lease for {_tenant_name(lease.tenant)} has no linked signed document."
                    ),
                    "priority": "medium",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": [
                        _build_action(
                            "Send Notice",
                            "send_notice",
                            {"tenant_id": lease.tenant_id, "template": "lease_violation"},
                        )
                    ]
                    if lease.tenant_id
                    else [],
                }
            )
            _emit_scan_event(
                event_type="compliance.missing_lease_document",
                organization=self.org,
                payload={
                    **metadata,
                    "title": f"Missing lease document - {_lease_unit_label(lease)}",
                },
                source_model="Lease",
                source_id=str(lease.id),
            )

        approved_apps = RentalApplication.objects.filter(
            organization=self.org,
            status=RentalApplication.STATUS_APPROVED,
        )
        missing_screening_count = 0
        for application in approved_apps:
            has_screening = ScreeningRequest.objects.filter(
                organization=self.org,
                tenant_email__iexact=application.email,
            ).exists()
            if not has_screening:
                missing_screening_count += 1
        if missing_screening_count:
            metadata = {
                "category": "Missing Screenings",
                "count": missing_screening_count,
            }
            result = {
                "suggestion": (
                    f"{missing_screening_count} approved applicant(s) lack screening records. "
                    "Send consent forms to maintain compliance."
                )
            }
            tasks.append(
                {
                    "channel": "compliance",
                    "title": "Approved applicants missing screening records",
                    "description": (
                        f"{missing_screening_count} approved applicant(s) do not have screening records on file."
                    ),
                    "priority": "high",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": [],
                }
            )
            _emit_scan_event(
                event_type="compliance.missing_screening_records",
                organization=self.org,
                payload={
                    **metadata,
                    "title": f"{missing_screening_count} approved applicant(s) missing screening records",
                    "missing_screening_count": missing_screening_count,
                    "source_type": "RentalApplication",
                    "source_id": str(self.org.id),
                },
                source_model="RentalApplication",
                source_id="approved_screening_aggregate",
            )

        return tasks

    def scan_marketing(self):
        tasks = []
        stale_lead_cutoff = self.now - timedelta(days=5)

        stale_leads = Lead.objects.filter(
            organization=self.org,
            stage__in=[Lead.STAGE_NEW, Lead.STAGE_CONTACTED, Lead.STAGE_TOUR_SCHEDULED, Lead.STAGE_TOUR_COMPLETED, Lead.STAGE_APPLIED],
        ).filter(last_activity_at__lt=stale_lead_cutoff).select_related("property")
        for lead in stale_leads.order_by("last_activity_at"):
            age_days = max((self.now - (lead.last_activity_at or lead.created_at)).days, 0)
            metadata = {
                "lead_name": lead.full_name,
                "lead_id": lead.id,
                "stage": lead.stage,
                "days_inactive": age_days,
                "email": lead.email or "",
                "phone": lead.phone or "",
                "property_name": lead.property.name if lead.property else "",
            }
            result = {
                "suggestion": (
                    f"Lead {lead.full_name} has had no activity for {age_days} days at stage '{lead.stage.replace('_', ' ')}'. "
                    "Re-engage or mark as lost."
                )
            }
            tasks.append(
                {
                    "channel": "marketing",
                    "title": f"Lead follow-up overdue - {lead.full_name}",
                    "description": (
                        f"Lead has no activity for {age_days} day(s). "
                        f"Stage: {lead.stage.replace('_', ' ')}."
                    ),
                    "priority": "high" if age_days >= 10 else "medium",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": [],
                }
            )
            _emit_scan_event(
                event_type="marketing.lead_followup_overdue",
                organization=self.org,
                payload={
                    **metadata,
                    "title": f"Lead follow-up overdue - {lead.full_name}",
                },
                source_model="Lead",
                source_id=str(lead.id),
            )

        listing_cutoff = self.now - timedelta(days=14)
        listed_units = (
            Unit.objects.filter(
                organization=self.org,
                is_listed=True,
                is_available=True,
                updated_at__lte=listing_cutoff,
            )
            .select_related("property")
            .exclude(leases__is_active=True)
            .distinct()
        )
        for unit in listed_units:
            recent_apps = RentalApplication.objects.filter(
                organization=self.org,
                unit=unit,
                created_at__gte=listing_cutoff,
            ).exists()
            if recent_apps:
                continue
            property_name = unit.property.name if unit.property else "Property"
            days_listed = (self.now - unit.updated_at).days if unit.updated_at else 0
            metadata = {
                "property_name": property_name,
                "unit_number": unit.unit_number,
                "days_vacant": days_listed,
                "current_rent": str(unit.rent_amount) if unit.rent_amount else None,
                "listing_status": "Listed",
                "unit_id": unit.id,
                "property_id": unit.property_id,
            }
            result = {
                "suggestion": (
                    f"Unit {unit.unit_number} at {property_name} has been listed for {days_listed} days with no applications. "
                    "Consider adjusting pricing or marketing."
                )
            }
            tasks.append(
                {
                    "channel": "marketing",
                    "title": f"Stale listing - {property_name} Unit {unit.unit_number}",
                    "description": (
                        "Listed unit has no applications in the last 14 days. "
                        "Review listing quality, pricing, and campaign distribution."
                    ),
                    "priority": "medium",
                    "metadata": metadata,
                    "result": result,
                    "suggested_actions": [
                        _build_action(
                            "Get Property Summary",
                            "get_property_summary",
                            {"property_id": unit.property_id},
                        )
                    ],
                }
            )
            _emit_scan_event(
                event_type="marketing.stale_listing",
                organization=self.org,
                payload={
                    **metadata,
                    "title": f"Stale listing - {property_name} Unit {unit.unit_number}",
                },
                source_model="Unit",
                source_id=str(unit.id),
            )

        return tasks

    def scan_all(self):
        all_tasks = []
        for scanner in [
            self.scan_collections,
            self.scan_leasing,
            self.scan_maintenance,
            self.scan_bookkeeping,
            self.scan_compliance,
            self.scan_marketing,
        ]:
            try:
                all_tasks.extend(scanner())
            except Exception as exc:
                all_tasks.append(
                    {
                        "channel": scanner.__name__.replace("scan_", ""),
                        "title": f"Scan error: {str(exc)}",
                        "description": "Scanner failed for this channel.",
                        "priority": "low",
                        "suggested_actions": [],
                    }
                )

        # --- Custom skill scan pass ---
        try:
            custom_skills = CustomSkill.objects.filter(
                organization=self.organization,
                is_active=True,
                trigger_type="scan",
            )
            for skill in custom_skills:
                try:
                    skill_tasks = self._run_custom_skill(skill)
                    all_tasks.extend(skill_tasks)
                except Exception as e:
                    AgentActivityLog.objects.create(
                        organization=self.organization,
                        event_type="scan_failed",
                        actor="scanner",
                        target_type="skill",
                        target_id=str(skill.id),
                        metadata={"error": str(e), "skill_name": skill.name},
                    )
        except Exception:
            pass  # Don't let custom skill errors break the entire scan

        return all_tasks

    def _run_custom_skill(self, skill):
        """Evaluate a custom skill's trigger conditions and generate tasks."""
        tasks = []
        entity_results = evaluate_conditions(self.organization, skill.trigger_conditions)

        if not entity_results:
            return tasks

        task_count = 0
        max_tasks = skill.max_tasks_per_scan or 50

        for entity_name, queryset in entity_results:
            for record in queryset[: max_tasks - task_count]:
                if task_count >= max_tasks:
                    break

                context = build_context_for_record(entity_name, record)

                title = render_template(skill.recommendation_template, context) or (
                    f"{skill.name}: {entity_name} #{record.pk}"
                )
                description = render_template(skill.prompt_template, context) or skill.description

                rendered_actions = []
                for action in (skill.suggested_actions or []):
                    rendered_action = {**action}
                    if "endpoint" in rendered_action:
                        rendered_action["endpoint"] = render_template(rendered_action["endpoint"], context)
                    if "template" in rendered_action:
                        rendered_action["template"] = render_template(rendered_action["template"], context)
                    if "payload" in rendered_action and isinstance(rendered_action["payload"], str):
                        rendered_action["payload"] = render_template(rendered_action["payload"], context)
                    rendered_actions.append(rendered_action)

                task = {
                    "title": title,
                    "description": description,
                    "priority": skill.default_priority if skill.default_priority != "ai_decide" else "medium",
                    "suggested_actions": rendered_actions,
                    "metadata": {
                        chip: context.get(entity_name, {}).get(chip, "")
                        for chip in (skill.output_chips or [])
                    },
                    "custom_skill_id": skill.id,
                    "skill_snapshot": {
                        "name": skill.name,
                        "version": skill.version,
                        "trigger_conditions": skill.trigger_conditions,
                    },
                    "entity_type": entity_name,
                    "entity_id": record.pk,
                }
                tasks.append(task)
                task_count += 1

        if tasks:
            AgentActivityLog.objects.create(
                organization=self.organization,
                event_type="skill_triggered",
                actor="scanner",
                target_type="skill",
                target_id=str(skill.id),
                metadata={"skill_name": skill.name, "tasks_created": len(tasks)},
            )

        return tasks


def channel_to_skill(organization, channel):
    channel = (channel or "").strip().lower()
    if not channel:
        return None
    if channel not in {entry[0] for entry in AgentSkill.SKILL_TYPES}:
        return None
    return AgentSkill.objects.filter(organization=organization, skill_type=channel).first()
