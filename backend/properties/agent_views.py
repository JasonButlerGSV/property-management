import json
import logging
import os
import re
from datetime import timedelta
from decimal import Decimal
from functools import lru_cache

from django.conf import settings
from django.db import connection, transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone
from django.utils.text import slugify
from django_ratelimit.core import is_ratelimited
from rest_framework import status, viewsets
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .agent_skills import (
    execute_skill,
    execute_task,
    _resolve_skill_registry_key,
    get_execution_skills_for_organization,
    get_tool_definitions,
)
from .agent_memory import build_agent_memory_block, get_memories_for_entities
from .agent_scanner import AgentScanner, channel_to_skill
from .agent_utils import ensure_agent_skills
from .agent_events import EVENT_TYPE_CHANNEL_MAP
from .mixins import resolve_request_organization
from .official_skill_manifest import resolve_skill_alias
from .models import (
    AIUsageLog,
    AgentChatMessage,
    AgentActivityLog,
    AgentChannelDefinition,
    AgentProfile,
    AgentSkill,
    CustomSkill,
    AgentTask,
    Lease,
    MaintenanceRequest,
    Payment,
    Property,
    RentalApplication,
    RentLedgerEntry,
    StepRun,
    Tenant,
    Unit,
    Workflow,
    WorkflowRun,
    WorkflowStep,
)
from .permissions import IsLandlord
from .serializers import (
    AgentActivityLogSerializer,
    AgentChannelDefinitionSerializer,
    AgentChatMessageSerializer,
    AgentSkillSerializer,
    AgentTaskBatchActionSerializer,
    AgentTaskSerializer,
    CustomSkillSerializer,
    WorkflowRunDetailSerializer,
    WorkflowRunListSerializer,
    WorkflowSerializer,
)

logger = logging.getLogger(__name__)

CURATED_WORKFLOW_EVENT_PRESETS = [
    {
        "event_type": "lease.signed",
        "label": "Lease Signed",
        "description": "Starts when a lease is signed.",
        "channel": "leasing",
    },
    {
        "event_type": "collections.overdue_rent",
        "label": "Overdue Rent",
        "description": "Starts when rent becomes overdue.",
        "channel": "collections",
    },
    {
        "event_type": "leasing.lease_expiring_soon",
        "label": "Lease Expiring Soon",
        "description": "Starts when a lease is nearing expiration.",
        "channel": "leasing",
    },
]

AI_NOT_CONFIGURED_MESSAGE = "AI processing is not configured. Tasks and scanning are still available."
AI_FAILURE_MESSAGE = "I'm having trouble connecting right now. Please try again in a moment."
AI_RATE_LIMIT_MESSAGE = "Rate limit exceeded. Please wait a moment before trying again."

ONYX_SYSTEM_PROMPT = """You are Onyx, an AI property management assistant. You help property managers run their business efficiently.

You have access to tools that let you:
- Look up property, tenant, lease, and financial data
- Record payments and expenses
- Send notices and messages to tenants
- Generate rent charges and apply late fees
- Manage maintenance requests and vendor assignments
- Approve applications and send renewal offers

Be concise and action-oriented. When a user asks you to do something, use the appropriate tool. When they ask a question, use the provided context and tool outputs to answer precisely.

Current date: {today}
Organization: {org_name}
Portfolio: {property_count} properties, {unit_count} units, {tenant_count} tenants
"""


ACTIVE_TASK_STATUSES = ["pending", "awaiting_input", "approved", "executing"]
TASK_DISMISS_ACTION = {"label": "Dismiss", "type": "dismiss"}

DEFAULT_AGENT_CHANNEL_DEFINITIONS = [
    {
        "channel_key": "collections",
        "domain_key": "finance",
        "label": "Collections",
        "code": "COL",
        "icon": "CollectionsBookmark",
        "color": "#3b82f6",
        "is_active": True,
        "sort_order": 1,
        "aliases": ["collections", "collection", "col", "finance"],
    },
    {
        "channel_key": "bookkeeping",
        "domain_key": "finance",
        "label": "Bookkeeping",
        "code": "ACC",
        "icon": "AccountBalance",
        "color": "#8b5cf6",
        "is_active": True,
        "sort_order": 2,
        "aliases": ["bookkeeping", "accounting", "account", "acc", "finance"],
    },
    {
        "channel_key": "leasing",
        "domain_key": "sales",
        "label": "Leasing",
        "code": "LEA",
        "icon": "Handshake",
        "color": "#6366f1",
        "is_active": True,
        "sort_order": 3,
        "aliases": ["leasing", "lease", "lea", "sales"],
    },
    {
        "channel_key": "maintenance",
        "domain_key": "operations",
        "label": "Maintenance",
        "code": "MNT",
        "icon": "Build",
        "color": "#10b981",
        "is_active": True,
        "sort_order": 4,
        "aliases": ["maintenance", "mnt", "operations", "ops"],
    },
    {
        "channel_key": "compliance",
        "domain_key": "hr",
        "label": "Compliance",
        "code": "CMP",
        "icon": "HowToReg",
        "color": "#f59e0b",
        "is_active": True,
        "sort_order": 5,
        "aliases": ["compliance", "cmp", "hr"],
    },
    {
        "channel_key": "marketing",
        "domain_key": "marketing",
        "label": "Marketing",
        "code": "MKT",
        "icon": "Campaign",
        "color": "#ec4899",
        "is_active": True,
        "sort_order": 6,
        "aliases": ["marketing", "mkt"],
    },
    {
        "channel_key": "itsm",
        "domain_key": "itsm",
        "label": "ITSM",
        "code": "IT",
        "icon": "Handyman",
        "color": "#0ea5e9",
        "is_active": False,
        "sort_order": 7,
        "aliases": ["itsm", "it"],
    },
]


def _ensure_dismiss_action(actions):
    normalized = list(actions or [])
    has_dismiss_action = any(
        isinstance(action, dict)
        and (
            action.get("type") == "dismiss"
            or str(action.get("label", "")).strip().lower() == "dismiss"
        )
        for action in normalized
    )
    if not has_dismiss_action:
        normalized.append(TASK_DISMISS_ACTION.copy())
    return normalized
SCAN_INTERVAL_SECONDS = {
    "5min": 300,
    "15min": 900,
    "30m": 1800,
    "4h": 14400,
    "1hour": 3600,
    "6hour": 21600,
    "daily": 86400,
    "weekly": 604800,
}


@lru_cache(maxsize=1)
def _agent_task_metadata_column_exists():
    try:
        with connection.cursor() as cursor:
            if connection.vendor == "postgresql":
                cursor.execute(
                    "SELECT 1 FROM information_schema.columns WHERE table_name='properties_agenttask' AND column_name='metadata'"
                )
                return cursor.fetchone() is not None

            cursor.execute("PRAGMA table_info(properties_agenttask)")
            return "metadata" in {row[1] for row in cursor.fetchall()}
    except Exception:
        return False


def _agent_task_queryset(organization):
    queryset = AgentTask.objects.filter(organization=organization)
    if not _agent_task_metadata_column_exists():
        queryset = queryset.defer("metadata")
    return queryset


def _resume_workflow_for_approval_task(task, user):
    metadata = getattr(task, "metadata", None)
    if not isinstance(metadata, dict):
        return
    if not metadata.get("requires_workflow_approval"):
        return

    step_run_id = metadata.get("step_run_id")
    if not step_run_id:
        logger.warning("Task %s missing step_run_id for workflow approval callback", task.id)
        return

    try:
        from .workflow_engine import approve_workflow_step

        approve_workflow_step(step_run_id=step_run_id, user=user)
    except Exception as exc:
        logger.error(
            "Failed to resume workflow for task %s (step_run_id=%s): %s",
            task.id,
            step_run_id,
            exc,
            exc_info=True,
        )


def _ensure_agent_channel_definitions(organization):
    if not organization:
        return
    for payload in DEFAULT_AGENT_CHANNEL_DEFINITIONS:
        AgentChannelDefinition.objects.get_or_create(
            organization=organization,
            channel_key=payload["channel_key"],
            defaults={
                "domain_key": payload["domain_key"],
                "label": payload["label"],
                "code": payload["code"],
                "icon": payload["icon"],
                "color": payload["color"],
                "is_active": payload["is_active"],
                "sort_order": payload["sort_order"],
                "aliases": payload["aliases"],
            },
        )


def _resolve_agent_task_channel_aliases(organization, channel):
    _ensure_agent_channel_definitions(organization)
    normalized = str(channel or "").strip().lower()
    if not normalized:
        return []

    definitions = AgentChannelDefinition.objects.filter(organization=organization)
    if not definitions.exists():
        return [normalized]

    matching = []
    for definition in definitions:
        token_candidates = set()
        token_candidates.add(str(definition.channel_key or "").strip().lower())
        token_candidates.add(str(definition.domain_key or "").strip().lower())
        aliases = definition.aliases if isinstance(definition.aliases, list) else []
        for alias in aliases:
            token_candidates.add(str(alias or "").strip().lower())
        if normalized in token_candidates:
            matching.append(definition)

    if not matching:
        return [normalized]

    alias_values = set()
    for definition in matching:
        alias_values.add(str(definition.channel_key or "").strip().lower())
        alias_values.add(str(definition.domain_key or "").strip().lower())
        aliases = definition.aliases if isinstance(definition.aliases, list) else []
        for alias in aliases:
            token = str(alias or "").strip().lower()
            if token:
                alias_values.add(token)

    return sorted(alias_values)


def _rate_limit_exceeded_response():
    return Response(
        {"error": AI_RATE_LIMIT_MESSAGE},
        status=status.HTTP_429_TOO_MANY_REQUESTS,
    )


def _is_user_rate_limited(request, *, group, rate, method="POST"):
    return is_ratelimited(
        request=request,
        group=group,
        key="user",
        rate=rate,
        method=method,
        increment=True,
    )


def _parse_limit(request, default=50, max_limit=200):
    try:
        limit = int(request.query_params.get("limit", default))
    except (TypeError, ValueError):
        return default
    if limit < 1:
        return 1
    return min(limit, max_limit)


def _resolve_user_organization(request):
    organization = resolve_request_organization(request)
    if organization:
        return organization

    user = getattr(request, "user", None)
    if not user or not getattr(user, "is_authenticated", False):
        return None

    for relation in ("userprofile", "profile"):
        try:
            profile = getattr(user, relation)
        except Exception:
            profile = None

        if profile is not None:
            organization = getattr(profile, "organization", None)
            if organization:
                return organization

    return None


def _latest_balances(organization, lease_ids):
    if not lease_ids:
        return {}
    entries = (
        RentLedgerEntry.objects.filter(organization=organization, lease_id__in=list(lease_ids))
        .order_by("lease_id", "-date", "-created_at", "-id")
    )
    by_lease = {}
    for entry in entries:
        if entry.lease_id not in by_lease:
            by_lease[entry.lease_id] = entry
    return by_lease


def _build_context(organization):
    property_count = Property.objects.filter(organization=organization).count()
    unit_count = Unit.objects.filter(organization=organization).count()
    tenant_count = Tenant.objects.filter(organization=organization).count()

    active_leases = list(
        Lease.objects.filter(organization=organization, is_active=True)
        .select_related("tenant", "unit", "unit__property")
    )
    lease_ids = [lease.id for lease in active_leases]
    balances = _latest_balances(organization, lease_ids)

    overdue = []
    for lease in active_leases:
        balance = balances.get(lease.id)
        amount = float(getattr(balance, "balance", 0) or 0)
        if amount <= 0 or not lease.tenant:
            continue
        overdue.append(
            {
                "lease_id": lease.id,
                "tenant_id": lease.tenant_id,
                "tenant_name": f"{lease.tenant.first_name} {lease.tenant.last_name}".strip(),
                "unit": (
                    f"{lease.unit.property.name} Unit {lease.unit.unit_number}"
                    if lease.unit and lease.unit.property
                    else f"Lease {lease.id}"
                ),
                "amount_due": round(amount, 2),
            }
        )
    overdue.sort(key=lambda row: row["amount_due"], reverse=True)

    open_maintenance = MaintenanceRequest.objects.filter(
        organization=organization,
        status__in=[
            MaintenanceRequest.STATUS_SUBMITTED,
            MaintenanceRequest.STATUS_ACKNOWLEDGED,
            MaintenanceRequest.STATUS_IN_PROGRESS,
        ],
    ).count()
    pending_applications = RentalApplication.objects.filter(
        organization=organization,
        status__in=[RentalApplication.STATUS_SUBMITTED, RentalApplication.STATUS_UNDER_REVIEW],
    ).count()

    today = timezone.localdate()
    upcoming_cutoff = today + timedelta(days=90)
    expiring_soon = Lease.objects.filter(
        organization=organization,
        is_active=True,
        end_date__gte=today,
        end_date__lte=upcoming_cutoff,
    ).count()

    month_start = today.replace(day=1)
    month_end = (
        month_start.replace(year=month_start.year + 1, month=1, day=1) - timedelta(days=1)
        if month_start.month == 12
        else month_start.replace(month=month_start.month + 1, day=1) - timedelta(days=1)
    )
    month_collected = (
        Payment.objects.filter(
            organization=organization,
            status=Payment.STATUS_COMPLETED,
            payment_date__gte=month_start,
            payment_date__lte=month_end,
        ).aggregate(total=Sum("amount"))["total"]
        or 0
    )

    return {
        "today": today.isoformat(),
        "org_name": organization.name,
        "property_count": property_count,
        "unit_count": unit_count,
        "tenant_count": tenant_count,
        "open_maintenance": open_maintenance,
        "pending_applications": pending_applications,
        "expiring_leases_90_days": expiring_soon,
        "month_collected": float(month_collected),
        "overdue_count": len(overdue),
        "top_overdue": overdue[:12],
    }


def _coerce_memory_entity_id(value):
    try:
        if value is None:
            return None
        value_text = str(value).strip()
        if not value_text:
            return None
        return value_text
    except Exception:
        return None


def _append_memory_entity(entities, entity_type, entity_id):
    resolved_type = str(entity_type or "").strip().lower()
    resolved_id = _coerce_memory_entity_id(entity_id)
    if not resolved_type or not resolved_id:
        return
    key = (resolved_type, resolved_id)
    if key not in entities:
        entities.append(key)


def _extract_memory_entities_from_task(task):
    entities = []
    if task is None:
        return entities

    _append_memory_entity(entities, getattr(task, "related_object_type", ""), getattr(task, "related_object_id", None))

    proposed_action = getattr(task, "proposed_action", {})
    if isinstance(proposed_action, dict):
        _append_memory_entity(entities, "tenant", proposed_action.get("tenant_id"))
        _append_memory_entity(entities, "lease", proposed_action.get("lease_id"))
        _append_memory_entity(entities, "maintenance_request", proposed_action.get("maintenance_request_id"))
        _append_memory_entity(entities, "maintenance_request", proposed_action.get("request_id"))

    return entities


def _extract_memory_entities_from_request_context(organization, context):
    entities = []
    if not isinstance(context, dict):
        return entities

    task_id = context.get("task_id") or context.get("task")
    if task_id:
        try:
            task = _agent_task_queryset(organization).filter(id=int(task_id), organization=organization).first()
        except (TypeError, ValueError):
            task = None
        if task:
            entities.extend(_extract_memory_entities_from_task(task))

    _append_memory_entity(entities, context.get("entity_type"), context.get("entity_id"))
    _append_memory_entity(entities, context.get("related_object_type"), context.get("related_object_id"))
    _append_memory_entity(entities, "tenant", context.get("tenant_id"))
    _append_memory_entity(entities, "lease", context.get("lease_id"))
    _append_memory_entity(entities, "application", context.get("application_id"))
    _append_memory_entity(entities, "screening", context.get("screening_id"))
    _append_memory_entity(entities, "maintenance_request", context.get("maintenance_request_id"))
    _append_memory_entity(entities, "maintenance_request", context.get("request_id"))
    return entities


def _extract_memory_entities_from_message(message):
    text = str(message or "")
    entities = []
    for raw_type, pattern in (
        ("tenant", r"\btenant(?:\s*(?:id|number)?\s*[:#]?\s*)(\d+)\b"),
        ("lease", r"\blease(?:\s*(?:id|number)?\s*[:#]?\s*)(\d+)\b"),
        (
            "maintenance_request",
            r"\bmaintenance(?:\s*request)?(?:\s*(?:id|number)?\s*[:#]?\s*)(\d+)\b",
        ),
        ("maintenance_request", r"\b(?:mr|request)\s*(?:#|id|number)?\s*[:#]?\s*(\d+)\b"),
        ("application", r"\bapplication(?:\s*(?:id|number)?\s*[:#]?\s*)(\d+)\b"),
        ("screening", r"\bscreening(?:\s*(?:id|number)?\s*[:#]?\s*)(\d+)\b"),
    ):
        matches = re.findall(pattern, text, flags=re.IGNORECASE)
        for match in matches:
            _append_memory_entity(entities, raw_type, match)
    return entities


def _resolve_memory_context_entities(organization, user, user_message, request_context=None):
    entities = []
    if request_context:
        entities.extend(_extract_memory_entities_from_request_context(organization, request_context))
    if entities:
        return entities

    entities.extend(_extract_memory_entities_from_message(user_message))
    if entities:
        return entities

    if user:
        recent_tasks = (
            _agent_task_queryset(organization)
            .filter(created_by=user, status__in=ACTIVE_TASK_STATUSES)
            .order_by("-updated_at")[:4]
        )
        for task in recent_tasks:
            entities.extend(_extract_memory_entities_from_task(task))

        if entities:
            return entities

        chat_tasks = (
            _agent_task_queryset(organization)
            .filter(source="chat", status__in=ACTIVE_TASK_STATUSES)
            .order_by("-updated_at")[:4]
        )
        for task in chat_tasks:
            entities.extend(_extract_memory_entities_from_task(task))

    return entities


def _memory_block_for_conversation(organization, user, user_message, request_context=None):
    entities = _resolve_memory_context_entities(
        organization=organization,
        user=user,
        user_message=user_message,
        request_context=request_context,
    )
    if not entities:
        return ""

    memories = get_memories_for_entities(
        entities=entities,
        organization=organization,
        limit=8,
    )
    return build_agent_memory_block(memories, max_lines=6, max_chars=1400)


def _anthropic_text(content_blocks):
    text_parts = []
    for block in content_blocks or []:
        if getattr(block, "type", "") == "text":
            text_parts.append(getattr(block, "text", ""))
    return "\n".join([item for item in text_parts if item]).strip()


def _serialize_anthropic_blocks(content_blocks):
    serialized = []
    for block in content_blocks or []:
        block_type = getattr(block, "type", "")
        if block_type == "text":
            serialized.append({"type": "text", "text": getattr(block, "text", "")})
        elif block_type == "tool_use":
            serialized.append(
                {
                    "type": "tool_use",
                    "id": getattr(block, "id", ""),
                    "name": getattr(block, "name", ""),
                    "input": getattr(block, "input", {}) or {},
                }
            )
    return serialized


def _summarize_tool_results(results):
    lines = []
    for raw_result in results:
        if not isinstance(raw_result, dict):
            continue

        skill_name = raw_result.get("skill") or "unknown"
        success = raw_result.get("success")
        message = ""
        if success is False:
            message = str(raw_result.get("error") or raw_result.get("summary") or "Unknown error")
            lines.append(f"Could not complete {skill_name}: {message}")
            continue

        payload = dict(raw_result)
        nested_result = payload.pop("result", {})
        if isinstance(nested_result, dict):
            for nested_key, nested_value in nested_result.items():
                payload.setdefault(nested_key, nested_value)

        payload.pop("success", None)
        payload.pop("skill", None)
        payload.pop("params", None)
        payload.pop("result", None)

        message = str(payload.get("message") or "").strip()
        if not message and success is not False:
            message = f"{skill_name} completed."
        if message:
            lines.append(message)

        skip_keys = {
            "error",
            "errors",
            "email_warning",
            "canonical_key",
            "aliases",
            "handler",
            "handler_key",
            "handler_name",
            "risk_tier",
            "chain_mode",
            "required_primitives",
            "layer",
            "applicable_channels",
            "examples",
            "origin",
            "status",
        }

        data_points = []
        for key, value in payload.items():
            if key in skip_keys:
                continue
            if value is None or value == "":
                continue
            if isinstance(value, dict):
                continue
            if isinstance(value, list):
                if len(value) > 5:
                    continue
                if value:
                    value = ", ".join(str(item) for item in value)
                else:
                    continue
            elif not isinstance(value, (str, int, float, bool)):
                continue
            data_points.append(f"{key.replace('_', ' ').title()}: {value}")

        if data_points:
            lines.append("  - " + "\n  - ".join(data_points))

    summary = "\n\n".join([line for line in lines if line]).strip()
    return summary or "I looked into this but wasn't able to find specific information. Could you provide more details about what you'd like to know?"


def _safe_usage_int(usage, key):
    value = getattr(usage, key, None)
    if value is None and isinstance(usage, dict):
        value = usage.get(key)
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def _organization_ai_over_budget(organization):
    if not organization:
        return False
    try:
        ai_token_budget = int(getattr(organization, "ai_token_budget", 0) or 0)
        ai_tokens_used = int(getattr(organization, "ai_tokens_used", 0) or 0)
    except (TypeError, ValueError):
        return False
    return ai_token_budget > 0 and ai_tokens_used > ai_token_budget


def _log_ai_usage(organization, user, provider, model, feature, response):
    try:
        if not organization or response is None:
            return False

        provider_name = str(provider or "").strip().lower()
        model_name = str(model or "").strip()
        feature_name = str(feature or "").strip()
        usage = getattr(response, "usage", None)
        if usage is None and isinstance(response, dict):
            usage = response.get("usage")

        input_tokens = 0
        output_tokens = 0
        if provider_name == AIUsageLog.PROVIDER_ANTHROPIC:
            input_tokens = _safe_usage_int(usage, "input_tokens")
            output_tokens = _safe_usage_int(usage, "output_tokens")
        elif provider_name == AIUsageLog.PROVIDER_OPENAI:
            input_tokens = _safe_usage_int(usage, "prompt_tokens")
            output_tokens = _safe_usage_int(usage, "completion_tokens")

        total_tokens = _safe_usage_int(usage, "total_tokens")
        if total_tokens <= 0:
            total_tokens = input_tokens + output_tokens

        input_rate = Decimal("0")
        output_rate = Decimal("0")
        if provider_name == AIUsageLog.PROVIDER_ANTHROPIC and model_name.startswith("claude-sonnet"):
            input_rate = Decimal("3")
            output_rate = Decimal("15")
        elif provider_name == AIUsageLog.PROVIDER_OPENAI and model_name == "gpt-4.1-mini":
            input_rate = Decimal("0.40")
            output_rate = Decimal("1.60")

        estimated_cost_usd = (
            (Decimal(input_tokens) * input_rate) + (Decimal(output_tokens) * output_rate)
        ) / Decimal("1000000")

        AIUsageLog.objects.create(
            organization=organization,
            user=user,
            provider=provider_name,
            model=model_name,
            feature=feature_name,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            total_tokens=total_tokens,
            estimated_cost_usd=estimated_cost_usd,
        )
        if total_tokens > 0:
            organization.ai_tokens_used = int(getattr(organization, "ai_tokens_used", 0) or 0) + int(
                total_tokens
            )
            update_fields = ["ai_tokens_used", "updated_at"]
            if not getattr(organization, "ai_token_reset_date", None):
                organization.ai_token_reset_date = timezone.localdate() + timedelta(days=30)
                update_fields.append("ai_token_reset_date")
            organization.save(update_fields=update_fields)
        return _organization_ai_over_budget(organization)
    except Exception:
        logger.exception("Failed to log AI token usage.")
        return False


def _coerce_decimal(value):
    if value in (None, ""):
        return None
    try:
        if isinstance(value, Decimal):
            return value
        text = str(value).strip().replace(",", "").replace("$", "")
        if not text:
            return None
        return Decimal(text)
    except (TypeError, ValueError, ArithmeticError):
        return None


def _extract_action_amount(task_data, metadata, result):
    candidate_values = []

    if isinstance(task_data, dict):
        candidate_values.extend(
            [
                task_data.get("amount"),
                task_data.get("estimated_amount"),
                task_data.get("amount_due"),
            ]
        )
        for key in ("result", "metadata", "proposed_action", "skill_snapshot"):
            nested = task_data.get(key)
            if isinstance(nested, dict):
                candidate_values.extend(
                    [
                        nested.get("amount"),
                        nested.get("estimated_amount"),
                        nested.get("amount_due"),
                        nested.get("total"),
                        nested.get("total_amount"),
                    ]
                )

    if isinstance(metadata, dict):
        candidate_values.extend(
            [
                metadata.get("amount"),
                metadata.get("estimated_amount"),
                metadata.get("amount_due"),
                metadata.get("total"),
                metadata.get("total_amount"),
            ]
        )
    if isinstance(result, dict):
        candidate_values.extend(
            [
                result.get("amount"),
                result.get("estimated_amount"),
                result.get("amount_due"),
                result.get("total"),
                result.get("total_amount"),
            ]
        )

    for value in candidate_values:
        parsed = _coerce_decimal(value)
        if parsed is not None:
            return parsed
    return None


def get_model_for_thinking_level(thinking_level="standard", provider="openai"):
    thinking_key = f"{thinking_level}".strip().lower()
    if provider == "anthropic":
        return "claude-sonnet-4-20250514"
    if thinking_key == "fast":
        return "gpt-4.1-mini"
    if thinking_key == "standard":
        return "gpt-4.1-mini"
    if thinking_key == "deep":
        return "gpt-4o"
    return "gpt-4.1-mini"


def _resolve_orchestration_profile_status(profile, estimated_action_amount):
    if not profile:
        return "pending"

    autonomy = f"{getattr(profile, 'autonomy_level', 'approval_required')}".strip().lower()
    threshold = _coerce_decimal(getattr(profile, "approval_threshold_amount", None))
    if threshold is not None and estimated_action_amount is not None and estimated_action_amount > threshold:
        return "pending"

    if autonomy in {"semi", "full"}:
        return "approved"
    return "pending"


def _persist_scanned_tasks(
    organization,
    user,
    task_data_list,
    source="scan",
    agent_profile=None,
    orchestration_profile=None,
):
    def _coerce_optional_int(value):
        if value in (None, ""):
            return None
        try:
            return int(value)
        except (TypeError, ValueError):
            return None

    def _coerce_str(value):
        if value is None:
            return ""
        text = str(value).strip()
        return text

    ensure_agent_skills(organization)
    created_tasks = []
    profile_context = orchestration_profile or agent_profile

    for task_data in task_data_list:
        if not isinstance(task_data, dict):
            continue

        channel = (task_data.get("channel") or "").strip().lower()
        task_profile = (
            profile_context.get((channel or "").strip().lower())
            if isinstance(profile_context, dict)
            else profile_context
        )
        skill = channel_to_skill(organization, channel)
        title = (task_data.get("title") or "Untitled task").strip()
        if not title:
            continue

        description = (task_data.get("description") or "").strip()
        priority = (task_data.get("priority") or "medium").strip().lower()
        if priority not in {"low", "medium", "high", "urgent"}:
            priority = "medium"
        suggested_actions = _ensure_dismiss_action(
            task_data.get("suggested_actions") if isinstance(task_data.get("suggested_actions"), list) else []
        )
        metadata = task_data.get("metadata") if isinstance(task_data.get("metadata"), dict) else {}
        result = task_data.get("result") if isinstance(task_data.get("result"), dict) else {}
        related_object_type = _coerce_str(task_data.get("related_object_type") or task_data.get("entity_type"))
        related_object_id = _coerce_optional_int(task_data.get("related_object_id", task_data.get("entity_id")))
        skill_snapshot = task_data.get("skill_snapshot") if isinstance(task_data.get("skill_snapshot"), dict) else {}
        custom_skill_id = _coerce_optional_int(task_data.get("custom_skill_id"))

        estimated_action_amount = _extract_action_amount(task_data, metadata, result)
        resolved_status = _resolve_orchestration_profile_status(task_profile, estimated_action_amount)

        proposed_action = {
            "channel": channel,
            "action": "scan_task",
        }
        has_metadata = _agent_task_metadata_column_exists()

        existing_queryset = AgentTask.objects.filter(
            organization=organization,
            title=title,
            status__in=ACTIVE_TASK_STATUSES,
        )
        if not has_metadata:
            existing_queryset = existing_queryset.defer("metadata")

        existing = existing_queryset.first()
        if existing:
            update_fields = []
            expected_skill_id = skill.id if skill else None
            if existing.skill_id != expected_skill_id:
                existing.skill = skill
                update_fields.append("skill")
            if (
                ("related_object_type" in task_data or "entity_type" in task_data)
                and related_object_type != existing.related_object_type
            ):
                existing.related_object_type = related_object_type
                update_fields.append("related_object_type")
            if ("related_object_id" in task_data or "entity_id" in task_data) and related_object_id != existing.related_object_id:
                existing.related_object_id = related_object_id
                update_fields.append("related_object_id")
            if "skill_snapshot" in task_data and has_metadata and existing.skill_snapshot != skill_snapshot:
                existing.skill_snapshot = skill_snapshot
                update_fields.append("skill_snapshot")
            if "custom_skill_id" in task_data and existing.custom_skill_id != custom_skill_id:
                existing.custom_skill_id = custom_skill_id
                update_fields.append("custom_skill_id")
            if task_profile and existing.agent_profile_id != task_profile.id:
                existing.agent_profile = task_profile
                update_fields.append("agent_profile")
            if existing.description != description:
                existing.description = description
                update_fields.append("description")
            if existing.priority != priority:
                existing.priority = priority
                update_fields.append("priority")
            if existing.suggested_actions != suggested_actions:
                existing.suggested_actions = suggested_actions
                update_fields.append("suggested_actions")
            if existing.proposed_action != proposed_action:
                existing.proposed_action = proposed_action
                update_fields.append("proposed_action")
            if has_metadata and existing.metadata != metadata:
                existing.metadata = metadata
                update_fields.append("metadata")
            if existing.result != result:
                existing.result = result
                update_fields.append("result")
            if update_fields:
                existing.save(update_fields=update_fields + ["updated_at"])
            continue

        create_payload = {
            "organization": organization,
            "skill": skill,
            "title": title,
            "description": description,
            "status": resolved_status,
            "priority": priority,
            "proposed_action": proposed_action,
            "suggested_actions": suggested_actions,
            "result": result,
            "created_by": user,
            "source": source,
            "agent_profile": task_profile,
        }
        if related_object_type:
            create_payload["related_object_type"] = related_object_type
        if related_object_id is not None:
            create_payload["related_object_id"] = related_object_id
        if has_metadata:
            merged_metadata = dict(metadata)
            merged_metadata.setdefault("orchestration", {})
            merged_metadata["orchestration"].update(
                {
                    "source_channel": channel,
                    "source": source or "scan",
                    "estimated_action_amount": (
                        str(estimated_action_amount) if estimated_action_amount is not None else None
                    ),
                }
            )
            if task_profile:
                merged_metadata["orchestration"].update(
                    {
                        "agent_profile_id": str(task_profile.id),
                        "trigger_mode": f"{task_profile.trigger_mode}",
                        "autonomy_level": f"{task_profile.autonomy_level}",
                        "thinking_level": f"{task_profile.thinking_level}",
                        "communication_gate": f"{task_profile.communication_gate}",
                        "approval_threshold_amount": (
                            str(task_profile.approval_threshold_amount)
                            if getattr(task_profile, "approval_threshold_amount", None) is not None
                            else None
                        ),
                    }
                )
            create_payload["metadata"] = merged_metadata
        if custom_skill_id is not None:
            create_payload["custom_skill_id"] = custom_skill_id
        if skill_snapshot:
            create_payload["skill_snapshot"] = skill_snapshot

        task = AgentTask.objects.create(**create_payload)
        created_tasks.append(task)
        try:
            AgentActivityLog.objects.create(
                organization=organization,
                event_type="task_created",
                actor=source or "scan",
                target_type="AgentTask",
                target_id=str(task.id),
                metadata={
                    "title": task.title or "",
                    "priority": task.priority or "",
                    "source": source or "scan",
                    "agent_profile_id": str(getattr(task, "agent_profile_id", "") or ""),
                    "trigger_mode": f"{getattr(task_profile, 'trigger_mode', '')}",
                    "autonomy_level": f"{getattr(task_profile, 'autonomy_level', '')}",
                },
            )
        except Exception:
            pass

    return created_tasks


def _extract_json_array(raw_text):
    text = str(raw_text or "").strip()
    if not text:
        raise ValueError("Empty AI response")

    try:
        parsed = json.loads(text)
    except Exception:
        start = text.find("[")
        end = text.rfind("]")
        if start == -1 or end == -1 or end <= start:
            raise ValueError("AI response did not contain a JSON array")
        parsed = json.loads(text[start : end + 1])

    if not isinstance(parsed, list):
        raise ValueError("AI response must be a JSON array")
    return parsed


def _merge_enhanced_tasks(raw_tasks, enhanced_tasks):
    merged_tasks = []

    for index, raw_task in enumerate(raw_tasks):
        if not isinstance(raw_task, dict):
            merged_tasks.append(raw_task)
            continue

        enhanced_task = enhanced_tasks[index] if index < len(enhanced_tasks) else {}
        if not isinstance(enhanced_task, dict):
            enhanced_task = {}

        title = str(enhanced_task.get("title") or raw_task.get("title") or "").strip()
        description = str(enhanced_task.get("description") or raw_task.get("description") or "").strip()
        priority = str(enhanced_task.get("priority") or raw_task.get("priority") or "medium").strip().lower()
        if priority not in {"low", "medium", "high", "urgent"}:
            priority = str(raw_task.get("priority") or "medium").strip().lower()
        if priority not in {"low", "medium", "high", "urgent"}:
            priority = "medium"

        suggested_actions = enhanced_task.get("suggested_actions")
        if not isinstance(suggested_actions, list):
            suggested_actions = (
                raw_task.get("suggested_actions")
                if isinstance(raw_task.get("suggested_actions"), list)
                else []
            )

        merged_tasks.append(
            {
                **raw_task,
                "title": title or str(raw_task.get("title") or "Untitled task").strip(),
                "description": description,
                "priority": priority,
                "suggested_actions": suggested_actions,
            }
        )

    return merged_tasks


def _openai_message_text(content):
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, dict):
                if item.get("type") == "text" and item.get("text"):
                    parts.append(str(item.get("text")))
                elif item.get("text"):
                    parts.append(str(item.get("text")))
            elif getattr(item, "type", "") == "text":
                parts.append(str(getattr(item, "text", "")))
        return "\n".join([part for part in parts if part]).strip()
    return ""


def _ai_enhance_scan_results(
    organization,
    channel,
    raw_tasks,
    user=None,
    thinking_level="standard",
):
    if not isinstance(raw_tasks, list) or not raw_tasks:
        return raw_tasks

    channel_name = str(channel or "").strip().lower() or "unknown"
    prompt = (
        f"Channel: {channel_name}\n\n"
        f"Raw tasks JSON:\n{json.dumps(raw_tasks, default=str)}\n\n"
        "You are an AI property management assistant. For each task below, enhance it by:\n"
        "(1) Rewriting the title to be more specific and actionable,\n"
        "(2) Rewriting the description to include contextual analysis - explain WHY this matters, "
        "reference tenant history or patterns if apparent, and suggest what the landlord should consider,\n"
        "(3) Adjusting priority if your analysis suggests a different level (e.g., a first-time late payer vs a repeat offender),\n"
        "(4) Keeping the suggested_actions list intact but you may reorder them by what you'd recommend doing first.\n"
        "Return a JSON array of enhanced tasks with the same structure: [{title, description, priority, suggested_actions}]. "
        "Return ONLY valid JSON, no markdown backticks."
    )

    thinking_key = f"{thinking_level}".strip().lower() or "standard"
    anthropic_model = get_model_for_thinking_level(thinking_key, provider="anthropic")
    openai_model = get_model_for_thinking_level(thinking_key, provider="openai")

    if settings.ANTHROPIC_API_KEY:
        try:
            import anthropic

            client = anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY)
            response = client.messages.create(
                model=anthropic_model,
                max_tokens=2000,
                temperature=0.2,
                system="You are an AI property management assistant.",
                messages=[{"role": "user", "content": prompt}],
            )
            _log_ai_usage(
                organization,
                user,
                "anthropic",
                anthropic_model,
                "scan_enhance",
                response,
            )
            enhanced_tasks = _extract_json_array(_anthropic_text(response.content))
            return _merge_enhanced_tasks(raw_tasks, enhanced_tasks)
        except Exception:
            logger.exception("Anthropic scan enhancement failed for channel '%s'.", channel_name)

    if settings.OPENAI_API_KEY:
        try:
            from openai import OpenAI

            client = OpenAI(api_key=settings.OPENAI_API_KEY)
            response = client.chat.completions.create(
                model=openai_model,
                temperature=0.2,
                max_tokens=2000,
                messages=[
                    {"role": "system", "content": "You are an AI property management assistant."},
                    {"role": "user", "content": prompt},
                ],
            )
            _log_ai_usage(
                organization,
                user,
                "openai",
                openai_model,
                "scan_enhance",
                response,
            )
            text = _openai_message_text(getattr(response.choices[0].message, "content", None))
            enhanced_tasks = _extract_json_array(text)
            return _merge_enhanced_tasks(raw_tasks, enhanced_tasks)
        except Exception:
            logger.exception("OpenAI scan enhancement failed for channel '%s'.", channel_name)

    return raw_tasks


def _resolve_channel_ai_map(organization):
    return {
        channel: bool(profile)
        for channel, profile in _resolve_channel_ai_profiles(organization).items()
    }


def _resolve_channel_ai_profiles(organization):
    channel_ai_profiles = {}
    profiles = AgentProfile.objects.filter(
        organization=organization,
        is_active=True,
    )
    for profile in profiles:
        channel_name = (profile.channel or "").strip().lower()
        if not channel_name:
            continue
        if not bool(profile.ai_enhanced):
            continue
        existing_profile = channel_ai_profiles.get(channel_name)
        if existing_profile is None:
            channel_ai_profiles[channel_name] = profile
            continue
        # Prefer deep-thinking profile over standard/fast.
        precedence = {"fast": 1, "standard": 2, "deep": 3}
        if precedence.get(getattr(profile, "thinking_level", "standard"), 2) > precedence.get(
            getattr(existing_profile, "thinking_level", "standard"),
            2,
        ):
            channel_ai_profiles[channel_name] = profile

    return channel_ai_profiles


def _apply_ai_enhancement_by_channel(organization, channel, raw_tasks, user=None):
    if not isinstance(raw_tasks, list) or not raw_tasks:
        return raw_tasks

    channel_name = (channel or "").strip().lower()
    channel_ai_profiles = _resolve_channel_ai_profiles(organization)
    profile = channel_ai_profiles.get(channel_name)
    if not profile:
        return raw_tasks
    return _ai_enhance_scan_results(
        organization,
        channel,
        raw_tasks,
        user=user,
        thinking_level=getattr(profile, "thinking_level", "standard"),
    )


def _apply_ai_enhancement_to_all_channels(organization, raw_tasks, user=None):
    if not isinstance(raw_tasks, list) or not raw_tasks:
        return raw_tasks

    channel_ai_profiles = _resolve_channel_ai_profiles(organization)
    enhanced_tasks = list(raw_tasks)
    grouped_indexes = {}
    for index, task in enumerate(raw_tasks):
        if not isinstance(task, dict):
            continue
        channel_name = (task.get("channel") or "").strip().lower()
        if not channel_name:
            continue
        grouped_indexes.setdefault(channel_name, []).append(index)

    for channel_name, indexes in grouped_indexes.items():
        profile = channel_ai_profiles.get(channel_name)
        if not profile:
            continue
        channel_raw_tasks = [raw_tasks[idx] for idx in indexes]
        channel_enhanced_tasks = _ai_enhance_scan_results(
            organization,
            channel_name,
            channel_raw_tasks,
            user=user,
            thinking_level=getattr(profile, "thinking_level", "standard"),
        )
        if not isinstance(channel_enhanced_tasks, list):
            continue
        for local_index, original_index in enumerate(indexes):
            if local_index < len(channel_enhanced_tasks):
                enhanced_tasks[original_index] = channel_enhanced_tasks[local_index]

    return enhanced_tasks


def _run_due_profile_scans(organization, user):
    profiles = AgentProfile.objects.filter(
        organization=organization,
        is_active=True,
        trigger_mode="periodic",
    ).exclude(
        scan_interval="manual"
    )
    if not profiles.exists():
        return

    now = timezone.now()
    scanner = AgentScanner(organization)
    scanned_channels = {}

    channel_profile_by_name = {}
    for profile in profiles:
        interval_seconds = SCAN_INTERVAL_SECONDS.get(profile.scan_interval)
        if not interval_seconds:
            continue

        if profile.last_scanned_at:
            elapsed_seconds = (now - profile.last_scanned_at).total_seconds()
            if elapsed_seconds < interval_seconds:
                continue

        channel = (profile.channel or "").strip().lower()
        scan_method = getattr(scanner, f"scan_{channel}", None)
        if not callable(scan_method):
            logger.debug("No scanner method found for channel '%s'.", channel)
            continue

        channel_scanned = scanned_channels.get(channel)
        if channel_scanned is None:
            try:
                scanned_tasks = scan_method()
                scanned_tasks = _apply_ai_enhancement_by_channel(
                    organization,
                    channel,
                    scanned_tasks,
                    user=user,
                )
                profile_context = channel_profile_by_name.setdefault(
                    channel,
                    profile,
                )
                _persist_scanned_tasks(
                    organization,
                    user,
                    scanned_tasks,
                    source="scan",
                    agent_profile=profile_context,
                )
                scanned_channels[channel] = True
                channel_scanned = True
            except Exception:
                logger.exception("Auto-scan failed for channel '%s'.", channel)
                scanned_channels[channel] = False
                channel_scanned = False

        if channel_scanned:
            AgentProfile.objects.filter(pk=profile.pk).update(last_scanned_at=now)


class AgentChatView(APIView):
    permission_classes = [IsAuthenticated]

    CHAT_HISTORY_LIMIT = 40

    def _normalize_chat_messages(self, messages):
        if not isinstance(messages, list):
            return []
        normalized = []
        for message in messages:
            if not isinstance(message, dict):
                continue
            role = str(message.get("role", "")).strip().lower()
            if role not in {"user", "assistant", "system"}:
                continue
            content = message.get("content")
            if content is None:
                continue
            if not isinstance(content, str):
                try:
                    content = json.dumps(content, default=str)
                except Exception:
                    content = str(content)
            if not isinstance(content, str):
                content = str(content)
            content = content.strip()
            if not content:
                continue
            normalized.append({"role": role, "content": content})
        return normalized

    def _build_conversation(self, organization, user_message, messages=None, request_context=None):
        context = _build_context(organization)
        system_prompt = ONYX_SYSTEM_PROMPT.format(
            today=context["today"],
            org_name=context["org_name"],
            property_count=context["property_count"],
            unit_count=context["unit_count"],
            tenant_count=context["tenant_count"],
        )
        memory_block = _memory_block_for_conversation(
            organization=organization,
            user=getattr(self.request, "user", None),
            user_message=user_message,
            request_context=request_context,
        )
        user_content = (
            f"Context JSON:\n{json.dumps(context, default=str)}\n\n"
            f"User message:\n{user_message}"
        )
        if memory_block:
            user_content = f"{user_content}\n\n{memory_block}"
        conversation = self._normalize_chat_messages(messages)
        conversation.append({"role": "user", "content": user_content})
        if len(conversation) > self.CHAT_HISTORY_LIMIT:
            conversation = conversation[-self.CHAT_HISTORY_LIMIT :]
        return system_prompt, conversation

    def _call_llm_with_tools(self, organization, user, user_message, messages=None, request_context=None, thinking_level="standard"):
        system_prompt, conversation = self._build_conversation(
            organization=organization,
            user_message=user_message,
            messages=messages,
            request_context=request_context,
        )
        openai_key = os.environ.get("OPENAI_API_KEY", "") or getattr(settings, "OPENAI_API_KEY", "")
        anthropic_key = os.environ.get("ANTHROPIC_API_KEY", "") or getattr(
            settings, "ANTHROPIC_API_KEY", ""
        )
        openai_model = get_model_for_thinking_level(
            thinking_level=thinking_level,
            provider="openai",
        )
        anthropic_model = get_model_for_thinking_level(
            thinking_level=thinking_level,
            provider="anthropic",
        )
        tools = get_tool_definitions()
        available_skills = get_execution_skills_for_organization(organization)

        if anthropic_key:
            try:
                import anthropic
            except Exception:
                return AI_NOT_CONFIGURED_MESSAGE, []

            try:
                client = anthropic.Anthropic(api_key=anthropic_key)
                first_response = client.messages.create(
                    model=anthropic_model,
                    max_tokens=1200,
                    temperature=0.2,
                    system=system_prompt,
                    tools=tools,
                    messages=conversation,
                )
                _log_ai_usage(
                    organization,
                    user,
                    "anthropic",
                    anthropic_model,
                    "chat",
                    first_response,
                )

                first_content = list(first_response.content or [])
                tool_calls = []
                for block in first_content:
                    if getattr(block, "type", "") == "tool_use":
                        tool_calls.append(
                            {
                                "id": getattr(block, "id", ""),
                                "name": getattr(block, "name", ""),
                                "input": getattr(block, "input", {}) or {},
                            }
                        )

                if not tool_calls:
                    reply_text = _anthropic_text(first_content)
                    return reply_text or AI_FAILURE_MESSAGE, []

                tool_results = []
                tool_result_blocks = []
                for tool_call in tool_calls:
                    tool_input = dict(tool_call.get("input", {}))
                    tool_input["_available_skills"] = available_skills
                    raw_tool_name = str(tool_call.get("name", "") or "")
                    tool_name = _resolve_skill_registry_key(raw_tool_name)
                    result = execute_skill(
                        tool_name,
                        tool_input,
                        organization,
                        user,
                    )
                    actor = self.request.user.get_full_name() or self.request.user.username or "user"
                    tool_params = tool_call.get("input", {})
                    try:
                        AgentActivityLog.objects.create(
                            organization=organization,
                            event_type="skill_triggered",
                            actor=actor,
                            target_type="skill",
                            target_id=tool_name,
                            metadata={
                                "skill_name": tool_name,
                                "raw_skill_name": raw_tool_name,
                                "source": "chat",
                                "params": {k: str(v)[:100] for k, v in (tool_params or {}).items()},
                            },
                        )
                    except Exception:
                        pass
                    tool_results.append(result)
                    tool_result_blocks.append(
                        {
                            "type": "tool_result",
                            "tool_use_id": tool_call["id"],
                            "content": json.dumps(result, default=str),
                        }
                    )

                second_response = client.messages.create(
                    model=anthropic_model,
                    max_tokens=1200,
                    temperature=0.2,
                    system=system_prompt,
                    tools=tools,
                    messages=[
                        *conversation,
                        {
                            "role": "assistant",
                            "content": _serialize_anthropic_blocks(first_content),
                        },
                        {
                            "role": "user",
                            "content": tool_result_blocks,
                        },
                    ],
                )
                _log_ai_usage(
                    organization,
                    user,
                    "anthropic",
                    anthropic_model,
                    "chat",
                    second_response,
                )
                final_text = _anthropic_text(second_response.content)
                if not final_text:
                    final_text = _summarize_tool_results(tool_results)
                return final_text or AI_FAILURE_MESSAGE, tool_results
            except anthropic.AuthenticationError:
                reply = (
                    "Anthropic API key is not configured or is invalid. Please check your settings."
                )
                return reply, []
            except anthropic.RateLimitError:
                reply = "Rate limit reached. Please wait a moment and try again."
                return reply, []
            except Exception as e:
                logger.exception("Anthropic tool call failed")
                reply = f"An unexpected error occurred: {str(e)[:200]}"
                return reply, []

        if not openai_key:
            return AI_NOT_CONFIGURED_MESSAGE, []

        try:
            import openai
            from openai import OpenAI
        except Exception:
            return AI_NOT_CONFIGURED_MESSAGE, []

        def _openai_tools(anthropic_tools):
            openai_tools = []
            for tool in anthropic_tools:
                openai_tools.append(
                    {
                        "type": "function",
                        "function": {
                            "name": tool.get("name", ""),
                            "description": tool.get("description", ""),
                            "parameters": tool.get("input_schema", {"type": "object", "properties": {}}),
                        },
                    }
                )
            return openai_tools

        def _openai_text(content):
            if isinstance(content, str):
                return content.strip()
            if isinstance(content, list):
                parts = []
                for item in content:
                    if isinstance(item, dict):
                        if item.get("type") == "text" and item.get("text"):
                            parts.append(str(item.get("text")))
                        elif item.get("text"):
                            parts.append(str(item.get("text")))
                    elif getattr(item, "type", "") == "text":
                        parts.append(str(getattr(item, "text", "")))
                return "\n".join([part for part in parts if part]).strip()
            return ""

        try:
            client = OpenAI(api_key=openai_key)
            openai_tools = _openai_tools(tools)
            first_response = client.chat.completions.create(
                model=openai_model,
                temperature=0.2,
                max_tokens=1200,
                messages=[
                    {"role": "system", "content": system_prompt},
                    *conversation,
                ],
                tools=openai_tools,
                tool_choice="auto",
            )
            _log_ai_usage(
                organization,
                user,
                "openai",
                openai_model,
                "chat",
                first_response,
            )

            first_message = first_response.choices[0].message
            first_content = getattr(first_message, "content", None)
            raw_tool_calls = list(getattr(first_message, "tool_calls", None) or [])
            if not raw_tool_calls:
                reply_text = _openai_text(first_content)
                return reply_text or AI_FAILURE_MESSAGE, []

            tool_calls = []
            for index, tool_call in enumerate(raw_tool_calls):
                function_obj = getattr(tool_call, "function", None)
                function_name = getattr(function_obj, "name", "") or ""
                raw_arguments = getattr(function_obj, "arguments", "") or "{}"
                try:
                    parsed_arguments = json.loads(raw_arguments) if raw_arguments else {}
                except Exception:
                    parsed_arguments = {}
                if not isinstance(parsed_arguments, dict):
                    parsed_arguments = {}
                tool_call_id = getattr(tool_call, "id", "") or f"tool_call_{index + 1}"
                if not isinstance(raw_arguments, str):
                    raw_arguments = json.dumps(parsed_arguments, default=str)
                tool_calls.append(
                    {
                        "id": tool_call_id,
                        "name": function_name,
                        "arguments": parsed_arguments,
                        "raw_arguments": raw_arguments,
                    }
                )

            tool_results = []
            for tool_call in tool_calls:
                tool_args = dict(tool_call.get("arguments", {}))
                tool_args["_available_skills"] = available_skills
                raw_tool_name = str(tool_call.get("name", "") or "")
                tool_name = _resolve_skill_registry_key(raw_tool_name)
                result = execute_skill(
                    tool_name,
                    tool_args,
                    organization,
                    user,
                )
                actor = self.request.user.get_full_name() or self.request.user.username or "user"
                tool_params = tool_call.get("arguments", {})
                try:
                    AgentActivityLog.objects.create(
                        organization=organization,
                        event_type="skill_triggered",
                        actor=actor,
                        target_type="skill",
                        target_id=tool_name,
                        metadata={
                            "skill_name": tool_name,
                            "raw_skill_name": raw_tool_name,
                            "source": "chat",
                            "params": {k: str(v)[:100] for k, v in (tool_params or {}).items()},
                        },
                    )
                except Exception:
                    pass
                tool_results.append(result)

            assistant_tool_calls = []
            for tool_call in tool_calls:
                assistant_tool_calls.append(
                    {
                        "id": tool_call["id"],
                        "type": "function",
                        "function": {
                            "name": tool_call["name"],
                            "arguments": tool_call["raw_arguments"],
                        },
                    }
                )

            second_messages = [
                {"role": "system", "content": system_prompt},
                *conversation,
                {
                    "role": "assistant",
                    "content": _openai_text(first_content),
                    "tool_calls": assistant_tool_calls,
                },
            ]
            for index, tool_call in enumerate(tool_calls):
                second_messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tool_call["id"],
                        "content": json.dumps(tool_results[index], default=str),
                    }
                )

            second_response = client.chat.completions.create(
                model=openai_model,
                temperature=0.2,
                max_tokens=1200,
                messages=second_messages,
                tools=openai_tools,
                tool_choice="auto",
            )
            _log_ai_usage(
                organization,
                user,
                "openai",
                "gpt-4.1-mini",
                "chat",
                second_response,
            )
            final_text = _openai_text(getattr(second_response.choices[0].message, "content", None))
            if not final_text:
                final_text = _summarize_tool_results(tool_results)
            return final_text or AI_FAILURE_MESSAGE, tool_results
        except openai.AuthenticationError:
            reply = "OpenAI API key is not configured or is invalid. Please check your settings."
            return reply, []
        except openai.RateLimitError:
            reply = "Rate limit reached. Please wait a moment and try again."
            return reply, []
        except openai.BadRequestError as e:
            error_msg = str(e)
            if "invalid_function_parameters" in error_msg:
                reply = f"A skill definition has an invalid schema. Details: {error_msg[:200]}"
            else:
                reply = f"Request error: {error_msg[:200]}"
            return reply, []
        except openai.APIConnectionError:
            reply = "Unable to connect to the AI service. Please check your network connection."
            return reply, []
        except Exception as e:
            logger.exception("OpenAI tool call failed")
            return f"An unexpected error occurred: {str(e)[:200]}", []

    def post(self, request):
        if _is_user_rate_limited(request, group="agent_chat_post", rate="30/m"):
            return _rate_limit_exceeded_response()

        openai_key = os.environ.get("OPENAI_API_KEY", "") or getattr(settings, "OPENAI_API_KEY", "")
        anthropic_key = os.environ.get("ANTHROPIC_API_KEY", "") or getattr(
            settings, "ANTHROPIC_API_KEY", ""
        )
        if not openai_key and not anthropic_key:
            return Response(
                {
                    "reply": "No AI API key is configured. Please add an OpenAI or Anthropic API key to your environment settings.",
                    "tasks_created": [],
                }
            )

        raw_message = (request.data or {}).get("message", "")
        message = raw_message.strip() if isinstance(raw_message, str) else str(raw_message).strip()
        if not message:
            return Response({"detail": "message is required."}, status=status.HTTP_400_BAD_REQUEST)
        messages = self._normalize_chat_messages((request.data or {}).get("messages", []))

        organization = _resolve_user_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        final_response, tool_results = self._call_llm_with_tools(
            organization,
            request.user,
            message,
            messages=messages,
            request_context=(request.data.get("context") if isinstance(request.data, dict) and isinstance(request.data.get("context"), dict) else request.data),
        )
        ai_budget_warning = _organization_ai_over_budget(organization)

        AgentChatMessage.objects.create(
            organization=organization,
            user=request.user,
            role="user",
            content=message,
        )
        AgentChatMessage.objects.create(
            organization=organization,
            user=request.user,
            role="assistant",
            content=final_response,
        )

        return Response(
            {
                "message": final_response,
                "response": final_response,
                "tool_results": tool_results,
                "ai_budget_warning": ai_budget_warning,
            },
            status=status.HTTP_200_OK,
        )


class AgentChatHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        limit = _parse_limit(request, default=50, max_limit=200)
        queryset = (
            AgentChatMessage.objects.filter(
                organization=organization,
                user=request.user,
            )
            .order_by("-created_at")[:limit]
        )
        serializer = AgentChatMessageSerializer(list(reversed(list(queryset))), many=True)
        return Response({"messages": serializer.data}, status=status.HTTP_200_OK)

    def delete(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        deleted_count = AgentChatMessage.objects.filter(
            organization=organization,
            user=request.user,
        ).delete()[0]
        return Response({"deleted": deleted_count}, status=status.HTTP_200_OK)


class AgentTaskListView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]
    pagination_class = PageNumberPagination
    page_size = 15
    page_size_query_param = "page_size"

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        queryset = _agent_task_queryset(organization).select_related("skill")
        status_filter = request.query_params.get("status")
        skill_type = request.query_params.get("skill_type")
        channel = (request.query_params.get("channel") or "").strip().lower()
        agent_profile_filter = (request.query_params.get("agent_profile_id") or "").strip().lower()

        if status_filter:
            queryset = queryset.filter(status=status_filter)
        if skill_type:
            queryset = queryset.filter(skill__skill_type=skill_type)
        if channel:
            channel_values = _resolve_agent_task_channel_aliases(organization, channel)
            queryset = queryset.filter(
                Q(skill__skill_type__in=channel_values) |
                Q(proposed_action__channel__in=channel_values)
            )
        if agent_profile_filter:
            if agent_profile_filter == "unassigned":
                queryset = queryset.filter(agent_profile__isnull=True)
            else:
                try:
                    profile_id = int(agent_profile_filter)
                except (TypeError, ValueError):
                    return Response(
                        {"detail": "agent_profile_id must be an integer or 'unassigned'."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                queryset = queryset.filter(agent_profile_id=profile_id)

        tasks = queryset.order_by("-created_at")
        paginator = self.pagination_class()
        paginator.page_size_query_param = self.page_size_query_param
        paginator.page_size = self.page_size
        paginated_tasks = paginator.paginate_queryset(tasks, request, view=self)
        if paginated_tasks is not None:
            serializer = AgentTaskSerializer(paginated_tasks, many=True)
            return paginator.get_paginated_response(serializer.data)

        serializer = AgentTaskSerializer(tasks, many=True)
        return Response({"results": serializer.data}, status=status.HTTP_200_OK)


class AgentChannelDefinitionListView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        _ensure_agent_channel_definitions(organization)
        queryset = AgentChannelDefinition.objects.filter(
            organization=organization
        ).order_by("sort_order", "label", "id")
        serializer = AgentChannelDefinitionSerializer(queryset, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class AgentChannelDefinitionDetailView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def patch(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        _ensure_agent_channel_definitions(organization)
        channel_definition = AgentChannelDefinition.objects.filter(
            organization=organization,
            pk=pk,
        ).first()
        if not channel_definition:
            return Response({"detail": "Channel definition not found."}, status=status.HTTP_404_NOT_FOUND)

        immutable_fields = {"channel_key", "domain_key"}
        requested_keys = set((request.data or {}).keys())
        immutable_edits = sorted(list(requested_keys & immutable_fields))
        if immutable_edits:
            return Response(
                {"detail": f"Cannot modify immutable fields: {', '.join(immutable_edits)}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = AgentChannelDefinitionSerializer(
            channel_definition,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        AgentTaskSerializer._CHANNEL_MAP_CACHE.pop(organization.id, None)
        return Response(serializer.data, status=status.HTTP_200_OK)


class AgentChannelDefinitionReorderView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        _ensure_agent_channel_definitions(organization)
        ordered_ids = (request.data or {}).get("ordered_ids", [])
        if not isinstance(ordered_ids, list) or not ordered_ids:
            return Response(
                {"detail": "ordered_ids must be a non-empty list."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        normalized_ids = []
        for value in ordered_ids:
            try:
                parsed = int(value)
            except (TypeError, ValueError):
                continue
            if parsed > 0 and parsed not in normalized_ids:
                normalized_ids.append(parsed)

        definitions = list(
            AgentChannelDefinition.objects.filter(
                organization=organization,
            ).order_by("sort_order", "id")
        )
        definition_ids = {definition.id for definition in definitions}
        if set(normalized_ids) != definition_ids:
            return Response(
                {"detail": "ordered_ids must include each channel definition exactly once."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        position_map = {definition_id: index + 1 for index, definition_id in enumerate(normalized_ids)}
        for definition in definitions:
            next_order = position_map.get(definition.id, definition.sort_order)
            if definition.sort_order != next_order:
                AgentChannelDefinition.objects.filter(pk=definition.id).update(sort_order=next_order)

        AgentTaskSerializer._CHANNEL_MAP_CACHE.pop(organization.id, None)
        refreshed = AgentChannelDefinition.objects.filter(
            organization=organization
        ).order_by("sort_order", "label", "id")
        serializer = AgentChannelDefinitionSerializer(refreshed, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class AgentTaskScanView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        channel = (request.data or {}).get("channel", "all")
        channel = str(channel).strip().lower() or "all"
        if channel != "all":
            _ensure_agent_channel_definitions(organization)
            matched_definition = AgentChannelDefinition.objects.filter(
                organization=organization,
            ).filter(
                Q(channel_key__iexact=channel)
                | Q(domain_key__iexact=channel)
                | Q(aliases__icontains=channel)
            ).order_by("sort_order", "id").first()
            if matched_definition:
                channel = str(matched_definition.domain_key or channel).strip().lower()
        if channel == "all" and _is_user_rate_limited(
            request,
            group="agent_scan_all_post",
            rate="10/m",
        ):
            return _rate_limit_exceeded_response()

        ai_map = _resolve_channel_ai_map(organization)
        is_ai_enhanced_scan = (
            bool(ai_map.values()) if channel == "all" else bool(ai_map.get(channel, False))
        )
        if is_ai_enhanced_scan and _is_user_rate_limited(
            request,
            group="agent_scan_ai_enhanced_post",
            rate="10/m",
        ):
            return _rate_limit_exceeded_response()

        try:
            AgentActivityLog.objects.create(
                organization=organization,
                event_type="scan_started",
                actor=request.user.get_full_name() or request.user.username or "user",
                metadata={"trigger": "manual", "channel": channel},
            )
        except Exception:
            pass

        scanner = AgentScanner(organization)

        manual_orchestration_profiles = AgentProfile.objects.filter(
            organization=organization,
            is_active=True,
            trigger_mode__in=["manual", "periodic"],
        )
        if channel != "all":
            manual_orchestration_profiles = manual_orchestration_profiles.filter(channel=channel)

        profile_by_channel = {}
        for profile in manual_orchestration_profiles:
            profile_channel = (profile.channel or "").strip().lower()
            if not profile_channel:
                continue
            if profile_channel not in profile_by_channel:
                profile_by_channel[profile_channel] = profile

        if channel == "all":
            tasks = scanner.scan_all()
            tasks = _apply_ai_enhancement_to_all_channels(organization, tasks, user=request.user)
        else:
            scan_method = getattr(scanner, f"scan_{channel}", None)
            if not callable(scan_method):
                return Response({"error": "Unknown channel"}, status=status.HTTP_400_BAD_REQUEST)
            tasks = scan_method()
            tasks = _apply_ai_enhancement_by_channel(organization, channel, tasks, user=request.user)

        created_tasks = _persist_scanned_tasks(
            organization,
            request.user,
            tasks,
            source="manual",
            orchestration_profile=(
                profile_by_channel if channel == "all" else profile_by_channel.get(channel)
            ),
        )
        ai_budget_warning = _organization_ai_over_budget(organization)

        touched_channels = []
        if channel == "all":
            for task in created_tasks:
                if not isinstance(task, AgentTask):
                    continue
                task_channel = task.proposed_action.get("channel")
                if task_channel:
                    touched_channels.append(str(task_channel).strip().lower())
        else:
            touched_channels = [channel]

        if channel == "all":
            unique_channels = [value for value in sorted(set(touched_channels)) if value]
            if unique_channels:
                AgentProfile.objects.filter(
                    organization=organization,
                    is_active=True,
                    trigger_mode__in=["manual", "periodic"],
                    channel__in=unique_channels,
                ).update(last_scanned_at=timezone.now())
        else:
            AgentProfile.objects.filter(
                organization=organization,
                is_active=True,
                trigger_mode__in=["manual", "periodic"],
                channel=channel,
            ).update(last_scanned_at=timezone.now())
        try:
            AgentActivityLog.objects.create(
                organization=organization,
                event_type="scan_completed",
                actor=request.user.get_full_name() or request.user.username or "user",
                metadata={
                    "trigger": "manual",
                    "channel": channel,
                    "tasks_created": len(created_tasks),
                },
            )
        except Exception:
            pass
        return Response(
            {
                "scanned": channel,
                "new_tasks": len(created_tasks),
                "total_tasks": len(tasks),
                "ai_budget_warning": ai_budget_warning,
            },
            status=status.HTTP_200_OK,
        )


class AgentTaskDetailView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request, pk):
        organization = resolve_request_organization(request)
        task = _agent_task_queryset(organization).select_related("skill").filter(
            id=pk,
            organization=organization,
        ).first()

        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)

        return Response(AgentTaskSerializer(task).data, status=status.HTTP_200_OK)


class AgentTaskApproveView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        task = _agent_task_queryset(organization).filter(id=pk, organization=organization).first()
        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)
        task.status = "approved"
        task.updated_at = timezone.now()
        task.save(update_fields=["status", "updated_at"])
        _resume_workflow_for_approval_task(task, request.user)
        return Response({"task": AgentTaskSerializer(task).data}, status=status.HTTP_200_OK)


class AgentTaskDismissView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        task = _agent_task_queryset(organization).filter(id=pk, organization=organization).first()
        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)
        task.status = "dismissed"
        task.updated_at = timezone.now()
        task.save(update_fields=["status", "updated_at"])
        actor = self.request.user.get_full_name() or self.request.user.username or "user"
        try:
            AgentActivityLog.objects.create(
                organization=organization,
                event_type="action_executed",
                actor=actor,
                target_type="AgentTask",
                target_id=str(task.id),
                metadata={
                    "task_type": task.task_type,
                    "title": task.title,
                    "action": "dismissed",
                },
            )
        except Exception:
            pass
        return Response({"task": AgentTaskSerializer(task).data}, status=status.HTTP_200_OK)


class AgentTaskExecuteView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        task = _agent_task_queryset(organization).filter(id=pk, organization=organization).first()
        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)

        if task.status not in ("pending", "approved"):
            return Response(
                {"error": f"Cannot execute task with status {task.status}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if task and task.skill:
            org = resolve_request_organization(request)
            if org:
                profiles = AgentProfile.objects.filter(
                    organization=org,
                    is_active=True,
                )
                if profiles.exists():
                    skill_type = task.skill.skill_type if task.skill else None
                    has_permission = any(
                        skill_type in (p.skills or [])
                        or task.task_type in (p.skills or [])
                        for p in profiles
                    )
                    if not has_permission:
                        logger.info(
                            "Task %s skill '%s' not in any active agent profile skills list",
                            task.id,
                            skill_type,
                        )

        task.status = "executing"
        task.updated_at = timezone.now()
        task.save(update_fields=["status", "updated_at"])

        action_type = "execute_task"
        actor = self.request.user.get_full_name() or self.request.user.username or "user"
        try:
            success, result = execute_task(task)
        except Exception as error:
            success = False
            result = {"success": False, "error": str(error)[:500]}
            task.result = result
            task.status = "failed"
            task.completed_at = timezone.now()
            task.save(update_fields=["status", "result", "completed_at", "updated_at"])
            try:
                AgentActivityLog.objects.create(
                    organization=organization,
                    event_type="action_failed",
                    actor=actor,
                    target_type="AgentTask",
                    target_id=str(task.id),
                    metadata={
                        "task_type": getattr(task, "task_type", ""),
                        "title": getattr(task, "title", ""),
                        "error": str(error)[:500],
                    },
                )
            except Exception:
                pass
            return Response(AgentTaskSerializer(task).data, status=status.HTTP_200_OK)

        task.result = result
        task.status = "completed" if success else "failed"
        task.completed_at = timezone.now()
        task.save(update_fields=["status", "result", "completed_at", "updated_at"])
        if success:
            try:
                AgentActivityLog.objects.create(
                    organization=organization,
                    event_type="action_executed",
                    actor=actor,
                    target_type="AgentTask",
                    target_id=str(task.id),
                    metadata={
                        "task_type": task.task_type,
                        "title": task.title,
                        "action": action_type,
                    },
                )
            except Exception:
                pass
        else:
            try:
                AgentActivityLog.objects.create(
                    organization=organization,
                    event_type="action_failed",
                    actor=actor,
                    target_type="AgentTask",
                    target_id=str(task.id),
                    metadata={
                        "task_type": task.task_type,
                        "title": task.title,
                        "error": str(task.result)[:500],
                    },
                )
            except Exception:
                pass

        return Response(AgentTaskSerializer(task).data, status=status.HTTP_200_OK)


class AgentTaskBatchActionView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    APPROVE_ALLOWED_STATUSES = {"pending", "awaiting_input"}
    EXECUTE_ALLOWED_STATUSES = {"pending", "awaiting_input", "approved"}
    DISMISS_ALLOWED_STATUSES = {"pending", "awaiting_input", "approved", "executing"}

    def _is_valid_state(self, action, task):
        task_status = f"{task.status or ''}".strip().lower()
        if action == "approve":
            return task_status in self.APPROVE_ALLOWED_STATUSES
        if action == "execute":
            return task_status in self.EXECUTE_ALLOWED_STATUSES
        if action == "dismiss":
            return task_status in self.DISMISS_ALLOWED_STATUSES
        return False

    def _approve_task(self, task, user=None):
        task.status = "approved"
        task.updated_at = timezone.now()
        task.save(update_fields=["status", "updated_at"])
        if user is not None:
            _resume_workflow_for_approval_task(task, user)

    def _dismiss_task(self, task, organization, actor, reason=""):
        task.status = "dismissed"
        task.updated_at = timezone.now()
        task.save(update_fields=["status", "updated_at"])
        try:
            AgentActivityLog.objects.create(
                organization=organization,
                event_type="action_executed",
                actor=actor,
                target_type="AgentTask",
                target_id=str(task.id),
                metadata={
                    "task_type": task.task_type,
                    "title": task.title,
                    "action": "dismissed",
                    "reason": reason or "",
                },
            )
        except Exception:
            pass

    def _execute_task(self, task, organization, actor):
        task.status = "executing"
        task.updated_at = timezone.now()
        task.save(update_fields=["status", "updated_at"])

        try:
            success, result = execute_task(task)
        except Exception as error:
            success = False
            result = {"success": False, "error": str(error)[:500]}
            task.result = result
            task.status = "failed"
            task.completed_at = timezone.now()
            task.save(update_fields=["status", "result", "completed_at", "updated_at"])
            try:
                AgentActivityLog.objects.create(
                    organization=organization,
                    event_type="action_failed",
                    actor=actor,
                    target_type="AgentTask",
                    target_id=str(task.id),
                    metadata={
                        "task_type": getattr(task, "task_type", ""),
                        "title": getattr(task, "title", ""),
                        "error": str(error)[:500],
                    },
                )
            except Exception:
                pass
            return

        task.result = result
        task.status = "completed" if success else "failed"
        task.completed_at = timezone.now()
        task.save(update_fields=["status", "result", "completed_at", "updated_at"])
        if success:
            try:
                AgentActivityLog.objects.create(
                    organization=organization,
                    event_type="action_executed",
                    actor=actor,
                    target_type="AgentTask",
                    target_id=str(task.id),
                    metadata={
                        "task_type": task.task_type,
                        "title": task.title,
                        "action": "execute_task",
                    },
                )
            except Exception:
                pass
        else:
            try:
                AgentActivityLog.objects.create(
                    organization=organization,
                    event_type="action_failed",
                    actor=actor,
                    target_type="AgentTask",
                    target_id=str(task.id),
                    metadata={
                        "task_type": task.task_type,
                        "title": task.title,
                        "error": str(task.result)[:500],
                    },
                )
            except Exception:
                pass

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = AgentTaskBatchActionSerializer(data=request.data or {})
        serializer.is_valid(raise_exception=True)
        task_ids = serializer.validated_data["task_ids"]
        action = serializer.validated_data["action"]
        reason = serializer.validated_data.get("reason", "")

        tasks_by_id = {
            task.id: task
            for task in _agent_task_queryset(organization)
            .select_related("skill")
            .filter(organization=organization, id__in=task_ids)
        }

        actor = self.request.user.get_full_name() or self.request.user.username or "user"
        processed_ids = []
        skipped = []
        errors = []

        for requested_id in task_ids:
            task = tasks_by_id.get(requested_id)
            if not task:
                skipped.append({"id": requested_id, "code": "NOT_FOUND"})
                continue

            if not self._is_valid_state(action, task):
                action_label = {
                    "approve": "approved",
                    "execute": "executed",
                    "dismiss": "dismissed",
                }.get(action, action)
                errors.append(
                    {
                        "id": requested_id,
                        "code": "INVALID_STATE",
                        "detail": f"Task status '{task.status}' cannot be {action_label}.",
                    }
                )
                continue

            try:
                with transaction.atomic():
                    if action == "approve":
                        self._approve_task(task, user=request.user)
                    elif action == "execute":
                        self._execute_task(task, organization, actor)
                    elif action == "dismiss":
                        self._dismiss_task(task, organization, actor, reason=reason)
                    else:
                        raise ValueError("Unsupported action")
                processed_ids.append(task.id)
            except Exception as error:
                errors.append(
                    {
                        "id": requested_id,
                        "code": "ACTION_FAILED",
                        "detail": str(error)[:300],
                    }
                )

        return Response(
            {
                "action": action,
                "requested_count": len(task_ids),
                "processed_count": len(processed_ids),
                "processed_ids": processed_ids,
                "skipped": skipped,
                "errors": errors,
            },
            status=status.HTTP_200_OK,
        )


class AgentTaskExecuteActionView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        task = _agent_task_queryset(organization).filter(id=pk, organization=organization).first()
        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)

        try:
            action_index = int((request.data or {}).get("action_index", 0))
        except (TypeError, ValueError):
            return Response({"error": "action_index must be an integer."}, status=status.HTTP_400_BAD_REQUEST)

        if action_index < 0 or action_index >= len(task.suggested_actions or []):
            return Response({"error": "Invalid action_index."}, status=status.HTTP_400_BAD_REQUEST)

        action = task.suggested_actions[action_index]
        if not isinstance(action, dict):
            return Response({"error": "Selected action is invalid."}, status=status.HTTP_400_BAD_REQUEST)

        actor = self.request.user.get_full_name() or self.request.user.username or "user"
        raw_skill_name = action.get("skill") or action.get("action")
        skill_name = (
            resolve_skill_alias(raw_skill_name)
            if isinstance(raw_skill_name, str)
            else ""
        )
        params = action.get("params") if isinstance(action.get("params"), dict) else {}
        tool_args = dict(params or {})
        tool_args["_available_skills"] = get_execution_skills_for_organization(organization)
        result = execute_skill(skill_name, tool_args, organization, request.user)
        result_dict = result if isinstance(result, dict) else {}
        action_type = (action.get("action") or action.get("skill") or "").strip()
        if not action_type and skill_name:
            action_type = str(skill_name).strip()
        skill_result_error = ""
        if isinstance(result_dict, dict):
            if not result_dict.get("success"):
                skill_result_error = result_dict.get("error") or ""

        task.result = result
        task.updated_at = timezone.now()
        if isinstance(result_dict, dict) and result_dict.get("success"):
            task.status = "completed"
            task.completed_at = timezone.now()
            task.save(update_fields=["result", "status", "completed_at", "updated_at"])
            try:
                AgentActivityLog.objects.create(
                    organization=organization,
                    event_type="action_executed",
                    actor=actor,
                    target_type="AgentTask",
                    target_id=str(task.id),
                    metadata={
                        "task_type": task.task_type,
                        "title": task.title,
                        "action": action_type,
                    },
                )
            except Exception:
                pass
            try:
                AgentActivityLog.objects.create(
                    organization=organization,
                    event_type="skill_triggered",
                    actor=actor,
                    target_type="skill",
                    target_id=skill_name,
                    metadata={
                        "skill_name": skill_name,
                        "source": "skill_runner",
                        "params": {k: str(v)[:100] for k, v in (params or {}).items()},
                    },
                )
            except Exception:
                pass
        else:
            task.status = "failed"
            task.save(update_fields=["result", "status", "updated_at"])
            try:
                AgentActivityLog.objects.create(
                    organization=organization,
                    event_type="action_failed",
                    actor=actor,
                    target_type="AgentTask",
                    target_id=str(task.id),
                    metadata={
                        "task_type": getattr(task, "task_type", ""),
                        "title": getattr(task, "title", ""),
                        "error": str(skill_result_error)[:500],
                    },
                )
            except Exception:
                pass
            try:
                AgentActivityLog.objects.create(
                    organization=organization,
                    event_type="skill_triggered",
                    actor=actor,
                    target_type="skill",
                    target_id=skill_name,
                    metadata={
                        "skill_name": skill_name,
                        "source": "skill_runner",
                        "params": {k: str(v)[:100] for k, v in (params or {}).items()},
                    },
                )
            except Exception:
                pass

        return Response(
            {
                "result": result,
                "task_status": task.status,
                "task": AgentTaskSerializer(task).data,
            },
            status=status.HTTP_200_OK if result_dict.get("success") else status.HTTP_400_BAD_REQUEST,
        )


class AgentTaskProvideInputView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        task = _agent_task_queryset(organization).filter(id=pk, organization=organization).first()
        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)

        user_input = (request.data or {}).get("input", "").strip()
        task.user_input = user_input
        task.status = "pending"
        task.updated_at = timezone.now()
        task.save(update_fields=["user_input", "status", "updated_at"])
        return Response({"task": AgentTaskSerializer(task).data}, status=status.HTTP_200_OK)


class AgentTaskSummaryView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        base_qs = _agent_task_queryset(organization)
        today = timezone.now().date()

        summary = base_qs.aggregate(
            pending=Count("id", filter=Q(status="pending")),
            awaiting_input=Count("id", filter=Q(status="awaiting_input")),
            completed_today=Count(
                "id",
                filter=Q(status="completed", completed_at__date=today),
            ),
            total_active=Count(
                "id",
                filter=Q(status__in=["pending", "awaiting_input", "approved", "executing"]),
            ),
        )

        by_skill = {
            skill_type: {
                "pending": 0,
                "awaiting_input": 0,
                "completed": 0,
                "dismissed": 0,
                "failed": 0,
                "approved": 0,
                "executing": 0,
                "active": 0,
            }
            for skill_type, _label in AgentSkill.SKILL_TYPES
        }
        by_skill_rows = base_qs.values("skill__skill_type").annotate(
            pending=Count("id", filter=Q(status="pending")),
            awaiting_input=Count("id", filter=Q(status="awaiting_input")),
            completed=Count("id", filter=Q(status="completed")),
            dismissed=Count("id", filter=Q(status="dismissed")),
            failed=Count("id", filter=Q(status="failed")),
            approved=Count("id", filter=Q(status="approved")),
            executing=Count("id", filter=Q(status="executing")),
            active=Count(
                "id",
                filter=Q(status__in=["pending", "awaiting_input", "approved", "executing"]),
            ),
        )
        for row in by_skill_rows:
            skill_type = row.get("skill__skill_type")
            if skill_type not in by_skill:
                continue

            by_skill[skill_type] = {
                "pending": int(row.get("pending") or 0),
                "awaiting_input": int(row.get("awaiting_input") or 0),
                "completed": int(row.get("completed") or 0),
                "dismissed": int(row.get("dismissed") or 0),
                "failed": int(row.get("failed") or 0),
                "approved": int(row.get("approved") or 0),
                "executing": int(row.get("executing") or 0),
                "active": int(row.get("active") or 0),
            }

        return Response(
            {
                "pending": int(summary.get("pending") or 0),
                "awaiting_input": int(summary.get("awaiting_input") or 0),
                "completed_today": int(summary.get("completed_today") or 0),
                "total_active": int(summary.get("total_active") or 0),
                "by_skill": by_skill,
            },
            status=status.HTTP_200_OK,
        )


class AgentSkillListView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        ensure_agent_skills(organization)
        skills = AgentSkill.objects.filter(organization=organization, is_active=True).order_by("skill_type")
        return Response(AgentSkillSerializer(skills, many=True).data, status=status.HTTP_200_OK)


class AgentSkillRunView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        skill = AgentSkill.objects.filter(id=pk, organization=organization).first()
        if not skill:
            return Response({"detail": "Skill not found."}, status=status.HTTP_404_NOT_FOUND)

        ai_map = _resolve_channel_ai_map(organization)
        if ai_map.get((skill.skill_type or "").strip().lower(), False) and _is_user_rate_limited(
            request,
            group="agent_scan_ai_enhanced_post",
            rate="10/m",
        ):
            return _rate_limit_exceeded_response()

        scanner = AgentScanner(organization)
        scan_method = getattr(scanner, f"scan_{skill.skill_type}", None)
        if not callable(scan_method):
            return Response(
                {"detail": f"No scanner implemented for skill type '{skill.skill_type}'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        scanned_tasks = scan_method()
        scanned_tasks = _apply_ai_enhancement_by_channel(
            organization,
            skill.skill_type,
            scanned_tasks,
            user=request.user,
        )
        created_tasks = _persist_scanned_tasks(organization, request.user, scanned_tasks, source="scan")
        actor = self.request.user.get_full_name() or self.request.user.username or "user"
        try:
            AgentActivityLog.objects.create(
                organization=organization,
                event_type="skill_triggered",
                actor=actor,
                target_type="skill",
                target_id=skill.skill_type,
                metadata={
                    "skill_name": skill.skill_type,
                    "source": "skill_runner",
                    "params": {},
                },
            )
        except Exception:
            pass
        reply = f"Scan complete for {skill.get_skill_type_display()}: {len(created_tasks)} new task(s) found."
        ai_budget_warning = _organization_ai_over_budget(organization)
        return Response(
            {
                "reply": reply,
                "tasks_created": AgentTaskSerializer(created_tasks, many=True).data,
                "tasks_created_count": len(created_tasks),
                "total_tasks": len(scanned_tasks),
                "ai_budget_warning": ai_budget_warning,
            },
            status=status.HTTP_200_OK,
        )


class CustomSkillViewSet(viewsets.ModelViewSet):
    serializer_class = CustomSkillSerializer
    permission_classes = [IsAuthenticated, IsLandlord]

    def get_queryset(self):
        org = resolve_request_organization(self.request)
        if not org:
            return CustomSkill.objects.none()
        return CustomSkill.objects.filter(organization=org)

    def perform_create(self, serializer):
        org = resolve_request_organization(self.request)
        name = serializer.validated_data.get("name", "")
        slug = slugify(name) or "custom-skill"
        base_slug = slug
        counter = 1
        while CustomSkill.objects.filter(organization=org, slug=slug).exists():
            slug = f"{base_slug}-{counter}"
            counter += 1
        serializer.save(
            organization=org,
            slug=slug,
            key=slug,
            created_by=self.request.user,
        )

    def perform_update(self, serializer):
        instance = self.get_object()
        serializer.save(version=instance.version + 1)


class CustomSkillVariablesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        variables = [
            {"key": "tenant_name", "label": "Tenant Name", "description": "Full name of the tenant"},
            {"key": "tenant_email", "label": "Tenant Email", "description": "Email address of the tenant"},
            {"key": "property_name", "label": "Property Name", "description": "Name of the property"},
            {"key": "unit_number", "label": "Unit Number", "description": "Unit number"},
            {"key": "lease_start", "label": "Lease Start Date", "description": "Start date of the lease"},
            {"key": "lease_end", "label": "Lease End Date", "description": "End date of the lease"},
            {"key": "monthly_rent", "label": "Monthly Rent", "description": "Monthly rent amount"},
            {"key": "balance_due", "label": "Balance Due", "description": "Outstanding balance"},
            {"key": "late_fee", "label": "Late Fee", "description": "Late fee amount"},
            {"key": "landlord_name", "label": "Landlord Name", "description": "Name of the landlord/manager"},
            {"key": "company_name", "label": "Company Name", "description": "Organization name"},
            {"key": "today_date", "label": "Today's Date", "description": "Current date"},
        ]
        return Response(variables)


class CustomSkillEntitiesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        entities = [
            {"name": "lease", "label": "Lease", "fields": ["end_date", "start_date", "monthly_rent", "status", "is_active"]},
            {"name": "tenant", "label": "Tenant", "fields": ["name", "email", "phone", "late_payment_count"]},
            {"name": "property", "label": "Property", "fields": ["name", "type", "unit_count"]},
            {"name": "unit", "label": "Unit", "fields": ["bedrooms", "bathrooms", "rent_amount", "is_available", "is_listed"]},
            {"name": "payment", "label": "Payment", "fields": ["amount", "status", "date"]},
            {"name": "maintenance_request", "label": "Maintenance Request", "fields": ["title", "status", "priority", "created_at"]},
        ]
        return Response(entities)


class AgentActivityLogView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request):
        org = resolve_request_organization(request)
        if not org:
            return Response([])
        qs = AgentActivityLog.objects.filter(organization=org)
        event_type = request.query_params.get("event_type")
        if event_type:
            qs = qs.filter(event_type=event_type)
        qs = qs[:200]
        serializer = AgentActivityLogSerializer(qs, many=True)
        return Response(serializer.data)


class WorkflowTriggerOptionsView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        all_events = [
            {"event_type": event_type, "channel": channel}
            for event_type, channel in sorted(EVENT_TYPE_CHANNEL_MAP.items(), key=lambda pair: pair[0])
        ]
        return Response(
            {
                "curated": CURATED_WORKFLOW_EVENT_PRESETS,
                "all": all_events,
            },
            status=status.HTTP_200_OK,
        )


class WorkflowListCreateView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        workflows = Workflow.objects.filter(organization=organization).order_by("name")
        serializer = WorkflowSerializer(workflows, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        serializer = WorkflowSerializer(
            data=request.data,
            context={"request": request, "organization": organization},
        )
        serializer.is_valid(raise_exception=True)
        workflow = serializer.save()
        return Response(WorkflowSerializer(workflow).data, status=status.HTTP_201_CREATED)


class WorkflowDetailView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    @staticmethod
    def _get_workflow(workflow_id, organization):
        return Workflow.objects.filter(id=workflow_id, organization=organization).first()

    def get(self, request, workflow_id):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        workflow = self._get_workflow(workflow_id, organization)
        if not workflow:
            return Response({"detail": "Workflow not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(WorkflowSerializer(workflow).data, status=status.HTTP_200_OK)

    def put(self, request, workflow_id):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        workflow = self._get_workflow(workflow_id, organization)
        if not workflow:
            return Response({"detail": "Workflow not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = WorkflowSerializer(
            workflow,
            data=request.data,
            context={"request": request, "organization": organization},
        )
        serializer.is_valid(raise_exception=True)
        updated_workflow = serializer.save()
        return Response(WorkflowSerializer(updated_workflow).data, status=status.HTTP_200_OK)

    def delete(self, request, workflow_id):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        workflow = self._get_workflow(workflow_id, organization)
        if not workflow:
            return Response({"detail": "Workflow not found."}, status=status.HTTP_404_NOT_FOUND)
        workflow.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class WorkflowRunStartView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, workflow_id):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        workflow = Workflow.objects.filter(id=workflow_id, organization=organization).first()
        if not workflow:
            return Response({"detail": "Workflow not found."}, status=status.HTTP_404_NOT_FOUND)

        if not workflow.is_active:
            return Response(
                {"detail": "Cannot run an inactive workflow."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not workflow.steps.filter(is_active=True).exists():
            return Response(
                {"detail": "Workflow has no connected steps and cannot run."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        input_data = request.data.get("input_data", {})
        if input_data is None:
            input_data = {}
        if not isinstance(input_data, dict):
            return Response(
                {"detail": "input_data must be an object."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from .workflow_engine import start_workflow

        run = start_workflow(
            workflow=workflow,
            input_data=input_data,
            organization=organization,
            triggered_by="manual",
            initiated_by=request.user,
        )
        return Response(WorkflowRunDetailSerializer(run).data, status=status.HTTP_201_CREATED)


class WorkflowRunsListView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request, workflow_id):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        workflow = Workflow.objects.filter(id=workflow_id, organization=organization).first()
        if not workflow:
            return Response({"detail": "Workflow not found."}, status=status.HTTP_404_NOT_FOUND)

        runs = WorkflowRun.objects.filter(organization=organization, workflow=workflow).order_by("-started_at")
        serializer = WorkflowRunListSerializer(runs, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class WorkflowRunDetailView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request, run_id):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        run = (
            WorkflowRun.objects.filter(id=run_id, organization=organization)
            .prefetch_related("step_runs__workflow_step")
            .select_related("workflow", "organization", "trigger_event", "initiated_by")
            .first()
        )
        if not run:
            return Response({"detail": "Workflow run not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(WorkflowRunDetailSerializer(run).data, status=status.HTTP_200_OK)


class WorkflowRunCancelView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, run_id):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        run = WorkflowRun.objects.filter(id=run_id, organization=organization).first()
        if not run:
            return Response({"detail": "Workflow run not found."}, status=status.HTTP_404_NOT_FOUND)

        from .workflow_engine import cancel_workflow

        cancel_workflow(run_id=run.id, user=request.user)
        run.refresh_from_db()
        return Response(WorkflowRunDetailSerializer(run).data, status=status.HTTP_200_OK)
