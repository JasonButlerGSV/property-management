import json
import logging
import os
from datetime import timedelta
from decimal import Decimal
from functools import lru_cache

from django.conf import settings
from django.db import connection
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
from .agent_scanner import AgentScanner, channel_to_skill
from .agent_utils import ensure_agent_skills
from .mixins import resolve_request_organization
from .official_skill_manifest import resolve_skill_alias
from .models import (
    AIUsageLog,
    AgentChatMessage,
    AgentActivityLog,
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
    Tenant,
    Unit,
)
from .permissions import IsLandlord
from .serializers import (
    AgentActivityLogSerializer,
    AgentChatMessageSerializer,
    AgentSkillSerializer,
    AgentTaskSerializer,
    CustomSkillSerializer,
)

logger = logging.getLogger(__name__)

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


def _resolve_agent_task_channel_aliases(channel):
    normalized = str(channel or "").strip().lower()
    if not normalized:
        return []

    alias_map = {
        "hr": ["hr", "compliance", "cmp"],
        "compliance": ["compliance", "hr", "cmp"],
        "cmp": ["compliance", "hr", "cmp"],
    }

    aliases = alias_map.get(normalized)
    if not aliases:
        return [normalized]

    return aliases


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


def _persist_scanned_tasks(organization, user, task_data_list, source="scan"):
    ensure_agent_skills(organization)
    created_tasks = []

    for task_data in task_data_list:
        if not isinstance(task_data, dict):
            continue

        channel = (task_data.get("channel") or "").strip().lower()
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
            "status": "pending",
            "priority": priority,
            "proposed_action": proposed_action,
            "suggested_actions": suggested_actions,
            "result": result,
            "created_by": user,
            "source": source,
        }
        if has_metadata:
            create_payload["metadata"] = metadata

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
                    "task_type": task.task_type or "",
                    "title": task.title or "",
                    "priority": task.priority or "",
                    "source": source or "scan",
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


def _ai_enhance_scan_results(organization, channel, raw_tasks, user=None):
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

    if settings.ANTHROPIC_API_KEY:
        try:
            import anthropic

            client = anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY)
            response = client.messages.create(
                model="claude-sonnet-4-20250514",
                max_tokens=2000,
                temperature=0.2,
                system="You are an AI property management assistant.",
                messages=[{"role": "user", "content": prompt}],
            )
            _log_ai_usage(
                organization,
                user,
                "anthropic",
                "claude-sonnet-4-20250514",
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
                model="gpt-4.1-mini",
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
                "gpt-4.1-mini",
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
    channel_ai_map = {}
    profiles = AgentProfile.objects.filter(organization=organization)
    for profile in profiles:
        channel_name = (profile.channel or "").strip().lower()
        if not channel_name:
            continue
        channel_ai_map[channel_name] = channel_ai_map.get(channel_name, False) or bool(profile.ai_enhanced)
    return channel_ai_map


def _apply_ai_enhancement_by_channel(organization, channel, raw_tasks, user=None):
    if not isinstance(raw_tasks, list) or not raw_tasks:
        return raw_tasks

    ai_map = _resolve_channel_ai_map(organization)
    if not ai_map.get((channel or "").strip().lower(), False):
        return raw_tasks
    return _ai_enhance_scan_results(organization, channel, raw_tasks, user=user)


def _apply_ai_enhancement_to_all_channels(organization, raw_tasks, user=None):
    if not isinstance(raw_tasks, list) or not raw_tasks:
        return raw_tasks

    ai_map = _resolve_channel_ai_map(organization)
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
        if not ai_map.get(channel_name, False):
            continue
        channel_raw_tasks = [raw_tasks[idx] for idx in indexes]
        channel_enhanced_tasks = _ai_enhance_scan_results(
            organization,
            channel_name,
            channel_raw_tasks,
            user=user,
        )
        if not isinstance(channel_enhanced_tasks, list):
            continue
        for local_index, original_index in enumerate(indexes):
            if local_index < len(channel_enhanced_tasks):
                enhanced_tasks[original_index] = channel_enhanced_tasks[local_index]

    return enhanced_tasks


def _run_due_profile_scans(organization, user):
    profiles = AgentProfile.objects.filter(organization=organization, is_active=True).exclude(
        scan_interval="manual"
    )
    if not profiles.exists():
        return

    now = timezone.now()
    scanner = AgentScanner(organization)
    scanned_channels = {}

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
                _persist_scanned_tasks(organization, user, scanned_tasks, source="scan")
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

    def _build_conversation(self, organization, user_message, messages=None):
        context = _build_context(organization)
        system_prompt = ONYX_SYSTEM_PROMPT.format(
            today=context["today"],
            org_name=context["org_name"],
            property_count=context["property_count"],
            unit_count=context["unit_count"],
            tenant_count=context["tenant_count"],
        )
        user_content = (
            f"Context JSON:\n{json.dumps(context, default=str)}\n\n"
            f"User message:\n{user_message}"
        )
        conversation = self._normalize_chat_messages(messages)
        conversation.append({"role": "user", "content": user_content})
        if len(conversation) > self.CHAT_HISTORY_LIMIT:
            conversation = conversation[-self.CHAT_HISTORY_LIMIT :]
        return system_prompt, conversation

    def _call_llm_with_tools(self, organization, user, user_message, messages=None):
        system_prompt, conversation = self._build_conversation(organization, user_message, messages)
        openai_key = os.environ.get("OPENAI_API_KEY", "") or getattr(settings, "OPENAI_API_KEY", "")
        anthropic_key = os.environ.get("ANTHROPIC_API_KEY", "") or getattr(
            settings, "ANTHROPIC_API_KEY", ""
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
                    model="claude-sonnet-4-20250514",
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
                    "claude-sonnet-4-20250514",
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
                    model="claude-sonnet-4-20250514",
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
                    "claude-sonnet-4-20250514",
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
                model="gpt-4.1-mini",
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
                "gpt-4.1-mini",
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
                model="gpt-4.1-mini",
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

        if status_filter:
            queryset = queryset.filter(status=status_filter)
        if skill_type:
            queryset = queryset.filter(skill__skill_type=skill_type)
        if channel:
            channel_values = _resolve_agent_task_channel_aliases(channel)
            queryset = queryset.filter(
                Q(skill__skill_type__in=channel_values) |
                Q(proposed_action__channel__in=channel_values)
            )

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

        if channel == "all":
            tasks = scanner.scan_all()
            tasks = _apply_ai_enhancement_to_all_channels(organization, tasks, user=request.user)
        else:
            scan_method = getattr(scanner, f"scan_{channel}", None)
            if not callable(scan_method):
                return Response({"error": "Unknown channel"}, status=status.HTTP_400_BAD_REQUEST)
            tasks = scan_method()
            tasks = _apply_ai_enhancement_by_channel(organization, channel, tasks, user=request.user)

        created_tasks = _persist_scanned_tasks(organization, request.user, tasks, source="scan")
        # Auto-approve low-risk tasks if auto_execute is enabled
        try:
            auto_exec_profiles = AgentProfile.objects.filter(
                organization=organization,
                is_active=True,
                auto_execute=True,
            )
            if auto_exec_profiles.exists():
                LOW_RISK_TASK_TYPES = ["lead_follow_up", "categorize_transaction"]
                for task in created_tasks:
                    if hasattr(task, "task_type") and task.task_type in LOW_RISK_TASK_TYPES:
                        task.status = AgentTask.STATUS_APPROVED
                        task.save(update_fields=["status"])
        except Exception:
            pass
        ai_budget_warning = _organization_ai_over_budget(organization)
        if channel == "all":
            AgentProfile.objects.filter(organization=organization, is_active=True).update(
                last_scanned_at=timezone.now()
            )
        else:
            AgentProfile.objects.filter(
                organization=organization,
                is_active=True,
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
