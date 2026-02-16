"""Onyx AI Agent Service - handles LLM interaction and org context building."""
import json
import logging
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

logger = logging.getLogger(__name__)


def _safe(value, default="Unknown"):
    if value is None:
        return default
    if isinstance(value, str):
        stripped = value.strip()
        return stripped if stripped else default
    return value


def _full_name(obj):
    if not obj:
        return "Unknown"
    first = _safe(getattr(obj, "first_name", ""))
    last = _safe(getattr(obj, "last_name", ""))
    full = f"{first} {last}".strip()
    return full or _safe(getattr(obj, "name", "Unknown"))


def _short_date(value):
    if not value:
        return "Unknown date"
    return value.strftime("%b %d, %Y")


def _format_money(value):
    try:
        return f"${float(value):,.2f}"
    except (TypeError, ValueError):
        return "$0.00"


def _truncate_lines(lines, max_chars=11500):
    context = "\n".join(lines)
    if len(context) <= max_chars:
        return context
    return (
        "\n".join(lines[:18])
        + "\n... Context shortened for token limit ...\n"
        + "\n".join(lines[-18:])
    )


def build_org_context(organization):
    """
    Build a structured text summary of the organization's data for the LLM system prompt.

    Query these models scoped to the organization and keep output compact but useful.
    """
    from .models import (
        Lease,
        MaintenanceRequest,
        Payment,
        Property,
        RentalApplication,
        RentLedgerEntry,
        ScreeningRequest,
        LateFeeRule,
        Unit,
    )

    if not organization:
        return "Organization not found."

    now = timezone.now().date()
    upcoming_cutoff = now + timedelta(days=90)
    payment_cutoff = now - timedelta(days=30)

    org_name = _safe(organization.name, "Your Organization")
    plan = _safe(getattr(organization, "plan", ""))
    max_units = _safe(getattr(organization, "max_units", "unknown"), "unknown")

    lines = [
        "=== ORGANIZATION ===",
        f"Name: {org_name}",
        f"Plan: {plan}, Max Units: {max_units}",
        "",
    ]

    properties = list(
        Property.objects.filter(organization=organization).order_by("name")
    )
    units = list(
        Unit.objects.filter(organization=organization).select_related("property").order_by(
            "property_id", "unit_number"
        )
    )
    active_leases = list(
        Lease.objects.filter(organization=organization, is_active=True)
        .select_related("tenant", "unit", "unit__property")
        .order_by("-start_date")
    )
    active_lease_by_unit = {lease.unit_id: lease for lease in active_leases if lease.unit_id}

    lines.append("=== PROPERTIES & UNITS ===")
    lines.append(
        f"{len(properties)} properties, {len(units)} units, {len(active_lease_by_unit)} active leases"
    )

    if not properties:
        lines.append("None")
    else:
        units_by_property = {}
        for unit in units:
            units_by_property.setdefault(unit.property_id, []).append(unit)

        for index, prop in enumerate(properties[:10], start=1):
            property_units = units_by_property.get(prop.id, [])
            lines.append(
                f"{index}. {prop.name} ({_safe(prop.get_property_type_display(), prop.property_type)}, {len(property_units)} units)"
            )
            if not property_units:
                lines.append("  - No units found")
                continue

            for unit in property_units[:12]:
                lease = active_lease_by_unit.get(unit.id)
                status = "vacant" if unit.is_available or not lease else "occupied"
                listed = "listed" if unit.is_listed else "not listed"
                if status == "vacant":
                    lease_info = "VACANT"
                else:
                    tenant = lease.tenant if lease else None
                    lease_info = (
                        f"Tenant #{_safe(tenant.id if tenant else 'N/A', 'N/A')} {_full_name(tenant)} - "
                        f"Lease #{_safe(lease.id if lease else 'N/A', 'N/A')} - Active ({_short_date(lease.start_date) if lease else 'Unknown'} - {_short_date(lease.end_date) if lease else 'Unknown'})"
                    )
                lines.append(
                    f"  - ID {unit.id} Unit {unit.unit_number}: {_format_money(unit.rent_amount)}/mo, "
                    f"{status}, listed: {listed} - {lease_info}"
                )
            if len(property_units) > 12:
                lines.append(f"  - ... and {len(property_units) - 12} more units")
        if len(properties) > 10:
            lines.append(f"... {len(properties) - 10} additional properties omitted")

    lines.append("")

    lines.append("=== OVERDUE RENT ===")
    overdue_summary = {}
    for entry in (
        RentLedgerEntry.objects.filter(organization=organization, balance__gt=0)
        .select_related("lease", "lease__tenant", "lease__unit", "lease__unit__property")
        .order_by("-date")
    ):
        lease = entry.lease
        if not lease or not lease.tenant_id:
            continue
        bucket = overdue_summary.setdefault(
            lease.id,
            {
                "tenant": lease.tenant,
                "unit": lease.unit,
                "amount": float(entry.balance or 0),
                "date": entry.date,
            },
        )
        bucket["amount"] += float(entry.balance or 0)
        if bucket["date"] < entry.date:
            bucket["date"] = entry.date

    if not overdue_summary:
        lines.append("None")
    else:
        lines.append(f"{len(overdue_summary)} tenants currently overdue")
        for item in sorted(overdue_summary.values(), key=lambda row: row["amount"], reverse=True)[:12]:
            unit = item["unit"]
            unit_name = f"Unit {unit.unit_number}" if unit else "Unknown Unit"
            property_name = _safe(getattr(getattr(unit, "property", None), "name"), "Unknown Property")
            tenant = item["tenant"]
            lines.append(
                f"- ID {tenant.id}: {_full_name(tenant)} ({unit_name}, {property_name}): "
                f"{_format_money(item['amount'])} overdue since {_short_date(item['date'])}"
            )
        if len(overdue_summary) > 12:
            lines.append(f"- {len(overdue_summary) - 12} additional overdue tenants omitted")

    lines.append("")

    lines.append("=== EXPIRING LEASES (next 90 days) ===")
    expiring = list(
        Lease.objects.filter(
            organization=organization,
            is_active=True,
            end_date__gte=now,
            end_date__lte=upcoming_cutoff,
        )
        .select_related("tenant", "unit", "unit__property")
        .order_by("end_date")
    )
    if not expiring:
        lines.append("None")
    else:
        for lease in expiring[:12]:
            unit = lease.unit
            lines.append(
                f"- Lease #{lease.id}: {_full_name(lease.tenant)} (Unit {unit.unit_number if unit else 'Unknown'}, Tenant #{_safe(lease.tenant_id, 'N/A')}): "
                f"expires {_short_date(lease.end_date)}"
            )
        if len(expiring) > 12:
            lines.append(f"- {len(expiring) - 12} additional leases also expiring soon")

    lines.append("=== OPEN MAINTENANCE REQUESTS ===")
    open_requests = list(
        MaintenanceRequest.objects.filter(organization=organization)
        .exclude(status__in=["completed", "cancelled"])
        .select_related("unit", "unit__property")
        .order_by("-created_at")[:18]
    )
    if not open_requests:
        lines.append("None")
    else:
        for request in open_requests:
            unit = request.unit
            unit_name = f"Unit {unit.unit_number}" if unit else "Unknown Unit"
            property_name = _safe(getattr(getattr(unit, "property", None), "name"), "Unknown Property")
            priority = request.get_priority_display() if hasattr(request, "get_priority_display") else _safe(request.priority)
            status = request.get_status_display() if hasattr(request, "get_status_display") else _safe(request.status)
            lines.append(
                f"- #{request.id}: {unit_name} ({property_name}) - {request.title} "
                f"({priority}, {status}, submitted {_short_date(request.created_at.date() if hasattr(request.created_at, 'date') else request.created_at)})"
            )

    lines.append("")

    applications = list(
        RentalApplication.objects.filter(
            organization=organization,
        )
        .select_related("unit")
        .order_by("-created_at")[:24]
    )
    application_tenant_ids = []
    for app in applications:
        tenant_id = getattr(app, "tenant_id", None)
        if tenant_id and tenant_id not in application_tenant_ids:
            application_tenant_ids.append(tenant_id)

    screening_status_by_tenant = {}
    if application_tenant_ids:
        screenings_for_applicants = ScreeningRequest.objects.filter(
            organization=organization,
            tenant_id__in=application_tenant_ids,
        ).order_by("-created_at")
        for screening in screenings_for_applicants:
            if screening.tenant_id not in screening_status_by_tenant:
                screening_status_by_tenant[screening.tenant_id] = _safe(
                    getattr(screening, "consent_status", _safe(screening.status, "pending"))
                )

    lines.append("=== APPLICATIONS ===")
    if not applications:
        lines.append("None")
    else:
        lines.append(f"Total applications: {len(applications)}")
        for app in applications[:12]:
            unit = app.unit
            property_name = _safe(unit.property.name, "Unknown Property") if unit and getattr(unit, "property", None) else "Unknown Property"
            unit_name = f"Unit {unit.unit_number} at {property_name}" if unit else "Unknown Unit"
            applicant = _full_name(type("obj", (), {"first_name": app.first_name, "last_name": app.last_name})())
            status = _safe(app.status, "unknown")
            tenant_id = getattr(app, "tenant_id", None)
            screening_status = (
                screening_status_by_tenant.get(tenant_id)
                if tenant_id
                else "not_applicable"
            )
            screening_status = _safe(screening_status, "none")
            lines.append(
                f"- ID {app.id}: {applicant} for {unit_name} [status: {status}] [screening: {screening_status}]"
            )
        if len(applications) > 12:
            lines.append(f"- {len(applications) - 12} additional applications omitted")

    lines.append("")

    lines.append("=== SCREENINGS ===")
    screenings = list(
        ScreeningRequest.objects.filter(
            organization=organization,
        )
        .select_related("tenant")
        .order_by("-created_at")[:20]
    )
    if not screenings:
        lines.append("None")
    else:
        for screening in screenings[:12]:
            tenant_name = _full_name(screening.tenant)
            consent_status = _safe(
                getattr(screening, "consent_status", getattr(screening, "status", "pending"))
            )
            token_state = "exists" if getattr(screening, "consent_token", None) else "none"
            lines.append(
                f"- ID {screening.id}: {tenant_name} (status: {consent_status}, "
                f"consent_token: {token_state})"
            )
        if len(screenings) > 12:
            lines.append(f"- {len(screenings) - 12} additional screening requests omitted")

    lines.append("")

    lines.append("=== ACTIVE LEASES ===")
    if not active_leases:
        lines.append("None")
    else:
        for lease in active_leases[:12]:
            unit = lease.unit
            unit_name = (
                f"Unit {unit.unit_number} at {_safe(unit.property.name, 'Unknown Property')}"
                if unit
                else "Unknown Unit"
            )
            lines.append(
                f"- ID {lease.id}: {_full_name(lease.tenant)} ({unit_name}, {_format_money(lease.monthly_rent)}/mo) - expires {_short_date(lease.end_date)}"
            )
        if len(active_leases) > 12:
            lines.append(f"- {len(active_leases) - 12} additional active leases omitted")

    lines.append("")

    lines.append("=== TENANTS WITH BALANCES ===")
    latest_entries = (
        RentLedgerEntry.objects.filter(organization=organization)
        .select_related("lease", "lease__tenant", "lease__unit", "lease__unit__property")
        .order_by("lease_id", "-date")
    )
    balances_by_lease = {}
    for entry in latest_entries:
        if not entry.lease_id or entry.lease_id in balances_by_lease:
            continue
        balance_value = float(entry.balance or 0)
        if balance_value <= 0:
            continue
        balances_by_lease[entry.lease_id] = {
            "tenant": entry.lease.tenant if entry.lease else None,
            "lease": entry.lease,
            "balance": balance_value,
            "date": getattr(entry, "date", None),
        }

    if not balances_by_lease:
        lines.append("None")
    else:
        balances = sorted(
            balances_by_lease.values(),
            key=lambda row: row["balance"],
            reverse=True,
        )
        for row in balances[:12]:
            tenant = row["tenant"]
            lease = row["lease"]
            tenant_name = _full_name(tenant)
            date = row["date"]
            unit = getattr(lease, "unit", None) if lease else None
            unit_name = f"Unit {unit.unit_number}" if unit else "Unknown Unit"
            days = 0
            if date:
                try:
                    days = (now - date).days
                except TypeError:
                    days = 0
            lines.append(
                f"- ID {tenant.id if tenant else 'N/A'}: {tenant_name} ({unit_name}, Lease {lease.id if lease else 'N/A'}) has {_format_money(row['balance'])} outstanding ({max(days,0)} days)"
            )
        if len(balances_by_lease) > 12:
            lines.append(f"- {len(balances_by_lease) - 12} additional tenants with balances omitted")

    lines.append("")

    lines.append("=== RECENT PAYMENTS (last 30 days) ===")
    recent_payments = list(
        Payment.objects.filter(
            organization=organization,
            payment_date__gte=payment_cutoff,
        )
        .select_related("lease__tenant", "lease__unit")
        .order_by("-payment_date")[:18]
    )
    if not recent_payments:
        lines.append("None")
    else:
        for payment in recent_payments:
            lease = payment.lease
            tenant = getattr(lease, "tenant", None)
            lines.append(
                f"- {_short_date(payment.payment_date)}: {_full_name(tenant)} paid {_format_money(payment.amount)} "
                f"({payment.get_payment_method_display() if hasattr(payment, 'get_payment_method_display') else payment.payment_method})"
            )

    lines.append("=== LATE FEE RULES ===")
    late_fee_rules = list(
        LateFeeRule.objects.filter(organization=organization, is_active=True).order_by("name")
    )
    if not late_fee_rules:
        lines.append("None")
    else:
        for rule in late_fee_rules[:12]:
            rule_type = "flat" if rule.fee_type == "flat" else "percentage"
            cap = f", cap {_format_money(rule.max_fee)}" if rule.max_fee else ""
            lines.append(
                f"- {rule.name}: {rule_type} {_format_money(rule.amount)} after "
                f"{rule.grace_period_days} day grace{cap}"
            )
        if len(late_fee_rules) > 12:
            lines.append(f"- {len(late_fee_rules) - 12} additional late fee rules omitted")

    return _truncate_lines(lines).strip()


ONYX_SYSTEM_PROMPT = """You are Onyx AI, an intelligent property management assistant. You have direct access to the property management system and can execute actions.

Use only the data in the current context and the available actions below. Do not invent IDs.

Available actions (wrap each one as a JSON action block):
```action
{"action": "...", ...}
```

AVAILABLE ACTIONS:
LEASING:
- {"action": "create_listing", "unit_id": <id>} - Create a listing for a specific unit
- {"action": "create_listings_bulk"} - Create listings for all vacant unlisted units
- {"action": "send_screening_consent", "screening_id": <id>} - Send a screening consent link to one applicant
- {"action": "send_screening_consent_bulk"} - Send screening consent links to all approved applications missing screening
- {"action": "approve_application", "application_id": <id>} - Approve a rental application
- {"action": "send_lease_document", "lease_id": <id>} - Generate and send lease document for signing
- {"action": "send_lease_renewal_notice", "lease_id": <id>} - Send lease renewal notice

MAINTENANCE:
- {"action": "update_maintenance_priority", "request_id": <id>, "new_priority": "low|medium|high|emergency"}
- {"action": "update_maintenance_status", "request_id": <id>, "new_status": "in_progress|completed|cancelled"}
- {"action": "create_work_order", "request_id": <id>, "vendor_id": <id or null>} - Create work order from maintenance request

ACCOUNTING:
- {"action": "send_late_notice", "tenant_id": <id>} - Send a late payment notice
- {"action": "send_reminder", "tenant_id": <id>} - Send payment reminder
- {"action": "send_rent_reminder_bulk"} - Send payment reminders to all tenants with outstanding balances
- {"action": "apply_late_fee", "lease_id": <id>} - Apply late fee
- {"action": "generate_rent_charges"} - Post monthly rent charges for all active leases
- {"action": "create_journal_entry", "description": "...", "lines": [...]} - Create accounting entry

GENERAL:
- {"action": "flag_for_review", "description": "...", "related_type": "application|screening|lease|maintenance", "related_id": <id>}
- {"action": "create_task", "title": "...", "description": "...", "skill_type": "leasing|maintenance|accounting", "status": "pending"} - ONLY when direct action does not exist

CRITICAL RULES:
1. When a user asks to do something and a direct action exists, execute the action directly.
2. Do not create a task when a direct action exists. Examples:
   - "Create listings for vacant units" -> create_listings_bulk
   - "Send screening consent forms" -> send_screening_consent_bulk
   - "Send late notices" -> send_late_notice for each tenant
3. Use create_task only for human judgment items such as setting prices or final approval of ambiguous issues.
4. You can execute multiple actions in one response.
5. After each action, explain in plain language what you did.

Use real IDs only from the context.

You can execute multiple actions in a single response by repeating action blocks.
For example, send reminders to 3 tenants with 3 separate action blocks.

When the user request requires a task, return AGENT_TASKS_JSON_START and AGENT_TASKS_JSON_END with one or more task objects:
AGENT_TASKS_JSON_START
[
  {
    "title": "Short action title",
    "description": "What should be done",
    "skill_type": "collections|leasing|maintenance|bookkeeping|compliance",
    "priority": "low|medium|high",
    "proposed_action": {"action": "create_task"},
    "status": "pending"
  }
]
AGENT_TASKS_JSON_END

## Current Organization Data
{context}
"""


def build_agent_context(organization):
    return build_org_context(organization)



def get_openai_response(
    organization,
    user,
    message_text,
    source="scan",
    return_raw=False,
):
    """
    Main chat function. Sends user message to OpenAI with org context and chat history.
    Returns:
      - (reply_text, created_tasks)
      - (reply_text, created_tasks, raw_reply) when return_raw=True
    """
    try:
        from openai import OpenAI
    except ImportError:
        if return_raw:
            return "The OpenAI library is not installed. Run: pip install openai", [], None
        return "The OpenAI library is not installed. Run: pip install openai", []

    from .models import AgentChatMessage, AgentSkill, AgentTask
    from .agent_utils import ensure_agent_skills

    ensure_agent_skills(organization)

    api_key = settings.OPENAI_API_KEY
    if not api_key:
        if return_raw:
            return "The AI assistant requires an API key. Add OPENAI_API_KEY to your .env file.", [], None
        return "The AI assistant requires an API key. Add OPENAI_API_KEY to your .env file.", []

    client = OpenAI(api_key=api_key)

    org_context = build_agent_context(organization)
    system_prompt = ONYX_SYSTEM_PROMPT.replace("{context}", org_context)

    recent_messages = (
        AgentChatMessage.objects.filter(
            organization=organization,
            user=user,
        )
        .order_by("-created_at")[:20]
    )

    messages = [{"role": "system", "content": system_prompt}]
    for msg in reversed(list(recent_messages)):
        messages.append({"role": msg.role, "content": msg.content})
    messages.append({"role": "user", "content": message_text})

    try:
        response = client.chat.completions.create(
            model="gpt-4.1-mini",
            messages=messages,
            max_tokens=2000,
            temperature=0.7,
        )
        reply = response.choices[0].message.content or ""
    except Exception as exc:
        logger.error("OpenAI API error: %s", exc)
        if return_raw:
            return f"I'm having trouble connecting to my AI backend. Error: {str(exc)}", [], None
        return f"I'm having trouble connecting to my AI backend. Error: {str(exc)}", []

    clean_reply = reply
    tasks_data = []
    if "AGENT_TASKS_JSON_START" in reply and "AGENT_TASKS_JSON_END" in reply:
        try:
            json_str = reply.split("AGENT_TASKS_JSON_START")[1].split("AGENT_TASKS_JSON_END")[0].strip()
            tasks_data = json.loads(json_str)
            if isinstance(tasks_data, list):
                clean_reply = reply.split("AGENT_TASKS_JSON_START")[0].strip()
        except (json.JSONDecodeError, IndexError, ValueError) as exc:
            logger.warning("Failed to parse agent tasks JSON: %s", exc)

    if not isinstance(tasks_data, list):
        tasks_data = []

    created_tasks = []
    for task_data in tasks_data:
        if not isinstance(task_data, dict):
            continue

        skill = None
        skill_type = (task_data.get("skill_type") or "").strip()
        if skill_type:
            skill = AgentSkill.objects.filter(
                organization=organization,
                skill_type=skill_type,
            ).first()

        created_tasks.append(
            AgentTask.objects.create(
                organization=organization,
                skill=skill,
                title=task_data.get("title", "Untitled Task"),
                description=task_data.get("description", ""),
                status=task_data.get("status", "pending"),
                priority=task_data.get("priority", "medium"),
                proposed_action=task_data.get("proposed_action") or {},
                input_prompt=(task_data.get("input_prompt") or "").strip(),
                related_object_type=(task_data.get("related_object_type") or "").strip(),
                related_object_id=task_data.get("related_object_id"),
                created_by=user,
                source=source,
            )
        )

    user_msg = AgentChatMessage.objects.create(
        organization=organization,
        user=user,
        role="user",
        content=message_text,
    )
    assistant_msg = AgentChatMessage.objects.create(
        organization=organization,
        user=user,
        role="assistant",
        content=clean_reply,
    )
    if created_tasks:
        assistant_msg.tasks_created.set(created_tasks)

    if return_raw:
        return clean_reply, created_tasks, reply
    return clean_reply, created_tasks


def run_skill_scan(organization, user, skill_type):
    """
    Trigger a full scan for a specific agent skill.
    Sends a structured prompt to the LLM asking it to analyze all data for that domain.
    """
    prompts = {
        "collections": "Run a full collections scan. Analyze all tenants and leases. Identify anyone with overdue rent, upcoming rent due dates in the next 7 days, and any tenants where late fees should be applied. Create a task for each actionable finding.",
        "leasing": "Run a full leasing scan. Identify all leases expiring within 90 days, all vacant units, all pending rental applications, and any leases that need renewal offers. Create a task for each actionable finding.",
        "maintenance": "Run a full maintenance scan. Identify all open maintenance requests, rank them by priority, flag any that are older than 7 days without resolution, and suggest next steps. Create a task for each actionable finding.",
        "bookkeeping": "Run a full bookkeeping scan. Review recent transactions for any that are uncategorized, check for discrepancies between payments and ledger entries, and identify any missing journal entries. Create a task for each actionable finding.",
        "compliance": "Run a full compliance scan. Check for leases missing signatures, expiring insurance documents, tenants without screening records, and any regulatory items that need attention. Create a task for each actionable finding.",
    }

    prompt = prompts.get(
        skill_type,
        f"Run a full {skill_type} scan and create tasks for any findings.",
    )
    prompt = (
        f"{prompt}\n\n"
        "When you identify actionable findings, return them as one AGENT_TASKS_JSON block:\n"
        "AGENT_TASKS_JSON_START\n"
        "[\n"
        '  {"title": "Short action title", "description": "What should be done", "skill_type": "collections|leasing|maintenance|bookkeeping|compliance",\n'
        '   "priority": "low|medium|high", "proposed_action": {"action": "send_late_notice", "tenant_id": 5},\n'
        '   "status": "pending", "input_prompt": "", "related_object_type": "tenant|lease|maintenance_request", "related_object_id": null}\n'
        "]\n"
        "AGENT_TASKS_JSON_END\n\n"
        "Do not include any explanation outside this block when returning tasks."
    )
    return get_openai_response(organization, user, prompt, source="scan")[:2]

