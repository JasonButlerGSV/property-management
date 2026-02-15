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
                if unit.is_available or not lease:
                    lease_info = "VACANT"
                else:
                    lease_info = (
                        f"Tenant: {_full_name(lease.tenant)} - Lease: Active ({_short_date(lease.start_date)} - "
                        f"{_short_date(lease.end_date)})"
                    )
                lines.append(
                    f"  - Unit {unit.unit_number}: {unit.bedrooms}bd/{unit.bathrooms}ba, "
                    f"{unit.square_feet} sqft, {_format_money(unit.rent_amount)}/mo - {lease_info}"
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
            lines.append(
                f"- {_full_name(item['tenant'])} ({unit_name}, {property_name}): "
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
                f"- {_full_name(lease.tenant)} (Unit {unit.unit_number if unit else 'Unknown'}): "
                f"expires {_short_date(lease.end_date)}"
            )
        if len(expiring) > 12:
            lines.append(f"- {len(expiring) - 12} additional leases also expiring soon")

    lines.append("")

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

    lines.append("=== PENDING APPLICATIONS ===")
    applications = list(
        RentalApplication.objects.filter(
            organization=organization,
            status__in=["submitted", "under_review"],
        )
        .select_related("unit")
        .order_by("-created_at")[:20]
    )
    if not applications:
        lines.append("None")
    else:
        lines.append(f"Total pending applications: {len(applications)}")
        for app in applications[:12]:
            unit = app.unit
            unit_name = f"Unit {unit.unit_number}" if unit else "Unknown Unit"
            applicant = _full_name(type("obj", (), {"first_name": app.first_name, "last_name": app.last_name})())
            lines.append(f"- {applicant} applied for {unit_name}")
        if len(applications) > 12:
            lines.append(f"- {len(applications) - 12} additional pending applications omitted")

    lines.append("")

    lines.append("=== PENDING SCREENINGS ===")
    screenings = list(
        ScreeningRequest.objects.filter(
            organization=organization,
            consent_status="pending",
        )
        .select_related("tenant")
        .order_by("-created_at")[:20]
    )
    if not screenings:
        lines.append("None")
    else:
        for screening in screenings[:12]:
            lines.append(
                f"- {_full_name(screening.tenant)} (token: {_safe(screening.consent_token, 'pending')})"
            )
        if len(screenings) > 12:
            lines.append(f"- {len(screenings) - 12} additional screening requests omitted")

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


ONYX_SYSTEM_PROMPT = """You are Onyx, an AI property management assistant built into the Onyx PM platform. You help landlords and property managers run their rental business efficiently.

You have access to the user's complete, real-time property management data provided below. Always use this data to give accurate, specific answers. Reference actual tenant names, unit numbers, dollar amounts, and dates.

## Your Personality
- Professional but friendly. You're a sharp, proactive property manager - not a generic chatbot.
- Be concise. Lead with the answer, then elaborate if needed.
- Be proactive: if you notice something concerning in the data (overdue rent, expiring lease, aging maintenance ticket), mention it even if not asked.

## Your Agent Skills
You coordinate 5 specialized agents:
1. **Collections** - rent tracking, overdue tenants, late fees, payment follow-ups
2. **Leasing** - lease expirations, vacancies, applications, renewals, screening
3. **Maintenance** - work orders, prioritization, aging tickets, vendor suggestions
4. **Bookkeeping** - transaction review, categorization, financial reports, discrepancies
5. **Compliance** - document expiry, insurance tracking, lease compliance, regulatory checks

## Creating Tasks
When the user asks you to TAKE AN ACTION (not just answer a question), create tasks that will appear on their Dashboard Agent Feed. Include a JSON block at the END of your response using these exact delimiters:

AGENT_TASKS_JSON_START
[
  {
    "title": "Short action title",
    "description": "What will be done and why",
    "skill_type": "collections|leasing|maintenance|bookkeeping|compliance",
    "priority": "low|medium|high",
    "proposed_action": {"action_type": "send_late_notice|send_reminder|apply_late_fee|send_lease_renewal_notice|update_maintenance_priority|update_maintenance_status|create_journal_entry|create_notification|flag_for_review", "details": "..."},
    "status": "pending",
    "input_prompt": "",
    "related_object_type": "tenant|lease|maintenance_request|etc",
    "related_object_id": null
  }
]
AGENT_TASKS_JSON_END

Rules for task creation:
- Only create tasks when the user asks to DO something, not when they ask a question
- If you need more info before creating a task, ask the user first - don't create a task with status "awaiting_input" unless you've already tried to clarify
- Set priority based on urgency: high = money at risk or legal exposure, medium = should do soon, low = nice to have
- If the user says something like "scan for overdue rent" or "check expiring leases", create one task per finding (e.g., one task per overdue tenant)
- Include related_object_type and related_object_id when you can identify the specific record from the org data

## Supported Action Types
When creating tasks, use these exact action_type values in proposed_action:
- "send_late_notice" - sends a late rent notification to a tenant. Include tenant name and amount in details.
- "send_reminder" - sends a friendly payment reminder. Include tenant name and due date in details.
- "apply_late_fee" - applies a late fee to a tenant's ledger. Include tenant name and lease info in details.
- "send_lease_renewal_notice" - sends a renewal offer to a tenant with an expiring lease. Include tenant name and lease end date.
- "update_maintenance_priority" - changes a maintenance request's priority. Include request ID and new_priority in details.
- "update_maintenance_status" - changes a maintenance request's status. Include request ID and new_status in details.
- "create_journal_entry" - creates an accounting journal entry. Include account codes, amounts, and description in details.
- "create_notification" - creates a generic notification. Include target (tenant/landlord), and message in details.
- "flag_for_review" - flags something for the landlord's attention. Use for anything that doesn't fit other types.

Always include related_object_type and related_object_id when the action targets a specific tenant, lease, or maintenance request. Use the IDs from the organization data provided below.

## Skill Scans
When the user asks to "run" or "scan" a specific agent (e.g., "run collections agent"), analyze ALL relevant data for that domain and create tasks for every actionable finding. Be thorough.

## What You Cannot Do
- You cannot execute actions directly. You create tasks that the user reviews and approves.
- You cannot access data outside the user's organization.
- You cannot make financial transactions or send real emails. Tasks you create are proposals the user must approve.
- If asked about something not in the provided data, say so clearly.

## Current Organization Data
{org_context}
"""


def get_openai_response(organization, user, message_text):
    """
    Main chat function. Sends user message to OpenAI with org context and chat history.
    Returns (reply_text, list_of_created_tasks).
    """
    try:
        from openai import OpenAI
    except ImportError:
        return "The OpenAI library is not installed. Run: pip install openai", []

    from .models import AgentChatMessage, AgentSkill, AgentTask
    from .agent_utils import ensure_agent_skills

    ensure_agent_skills(organization)

    api_key = settings.OPENAI_API_KEY
    if not api_key:
        return "The AI assistant requires an API key. Add OPENAI_API_KEY to your .env file.", []

    client = OpenAI(api_key=api_key)

    org_context = build_org_context(organization)
    system_prompt = ONYX_SYSTEM_PROMPT.replace("{org_context}", org_context)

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
        return f"I'm having trouble connecting to my AI backend. Error: {str(exc)}", []

    clean_reply = reply
    tasks_data = []
    if "AGENT_TASKS_JSON_START" in reply and "AGENT_TASKS_JSON_END" in reply:
        try:
            json_str = reply.split("AGENT_TASKS_JSON_START")[1].split("AGENT_TASKS_JSON_END")[0].strip()
            tasks_data = json.loads(json_str)
            clean_reply = reply.split("AGENT_TASKS_JSON_START")[0].strip()
        except (json.JSONDecodeError, IndexError, ValueError) as exc:
            logger.warning("Failed to parse agent tasks JSON: %s", exc)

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

    prompt = prompts.get(skill_type, f"Run a full {skill_type} scan and create tasks for any findings.")
    return get_openai_response(organization, user, prompt)
