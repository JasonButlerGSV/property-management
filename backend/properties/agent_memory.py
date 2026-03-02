import logging
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from .models import AgentMemory


logger = logging.getLogger(__name__)


MEMORY_TYPE_INTERACTION = "interaction"
MEMORY_TYPE_REASONING = "reasoning"
DEFAULT_MEMORY_FETCH_LIMIT = 8
DEFAULT_MEMORY_BUILD_LIMIT = 6
DEFAULT_MEMORY_CHAR_BUDGET = 1500
DEFAULT_MEMORY_LINE_BUDGET = 240
DEFAULT_MEMORY_DEDUP_HOURS = 24


def _memory_read_enabled():
    return bool(getattr(settings, "AGENT_MEMORY_READ_ENABLED", True))


def _memory_write_enabled():
    return bool(getattr(settings, "AGENT_MEMORY_WRITE_ENABLED", False))


def _coerce_entity_id(value):
    value_text = str(value).strip()
    if not value_text:
        return None
    return value_text


def _coerce_limit(value, default):
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return int(default)
    return max(1, parsed)


def _coerce_confidence(value):
    try:
        value_decimal = Decimal(str(value))
    except (TypeError, ValueError):
        return 1.0
    if value_decimal < 0:
        return 0.0
    if value_decimal > 1:
        return 1.0
    return float(value_decimal.quantize(Decimal("0.001")))


def _normalize_entities(entities):
    normalized = []
    seen = set()
    if not entities:
        return normalized
    for entity in entities:
        if not isinstance(entity, (list, tuple)) or len(entity) < 2:
            continue
        entity_type = str(entity[0]).strip().lower()
        entity_id = _coerce_entity_id(entity[1])
        if not entity_type or not entity_id:
            continue
        key = (entity_type, entity_id)
        if key in seen:
            continue
        seen.add(key)
        normalized.append(key)
    return normalized


def _truncate_for_display(value, limit):
    text = str(value or "").strip()
    if limit <= 0:
        return text
    if len(text) <= limit:
        return text
    if limit <= 3:
        return "." * limit
    return text[: limit - 3] + "..."


def get_memories_for_entities(entities, organization, channel=None, memory_type=None, limit=DEFAULT_MEMORY_FETCH_LIMIT):
    if not _memory_read_enabled():
        return []
    if not organization:
        return []

    normalized_entities = _normalize_entities(entities)
    if not normalized_entities:
        return []

    queryset = AgentMemory.objects.filter(
        organization=organization,
        is_active=True,
    ).filter(
        Q(expires_at__isnull=True) | Q(expires_at__gt=timezone.now())
    )

    if channel:
        queryset = queryset.filter(channel=channel)

    if memory_type:
        if isinstance(memory_type, (list, tuple, set)):
            queryset = queryset.filter(memory_type__in=[str(value).strip() for value in memory_type if str(value).strip()])
        else:
            queryset = queryset.filter(memory_type=str(memory_type))

    entity_filter = Q()
    for entity_type, entity_id in normalized_entities:
        entity_filter |= Q(entity_type=entity_type, entity_id=entity_id)

    if not entity_filter:
        return []
    queryset = queryset.filter(entity_filter)
    queryset = queryset.order_by("-created_at", "-confidence", "id")

    return list(queryset[:_coerce_limit(limit, DEFAULT_MEMORY_FETCH_LIMIT)])


def build_agent_memory_block(memories, max_lines=DEFAULT_MEMORY_BUILD_LIMIT, max_chars=DEFAULT_MEMORY_CHAR_BUDGET):
    if not _memory_read_enabled():
        return ""
    ordered = []
    for memory in memories or []:
        if not memory:
            continue
        ordered.append(memory)

    ordered = sorted(
        ordered,
        key=lambda item: (item.created_at, float(item.confidence or 0.0), item.id),
        reverse=True,
    )

    max_lines = _coerce_limit(max_lines, DEFAULT_MEMORY_BUILD_LIMIT)
    if not ordered or max_lines <= 0:
        return ""

    rendered_lines = []
    used_chars = 0
    for memory in ordered[:max_lines]:
        confidence = float(memory.confidence or 0.0)
        confidence_text = f"{confidence:.2f}"
        source_text = str(memory.source or "").strip()
        text = _truncate_for_display(memory.content, DEFAULT_MEMORY_LINE_BUDGET)
        if source_text:
            text = f"[{source_text}] {text}"
        line = (
            f"{getattr(memory, 'created_at', timezone.now()).strftime('%Y-%m-%d')} "
            f"| {memory.entity_type}:{memory.entity_id} | {memory.memory_type} | conf={confidence_text} | {text}"
        )
        if line == "":
            continue
        prefix = "\n" if rendered_lines else ""
        next_length = used_chars + len(prefix) + len(line)
        if next_length > max_chars:
            if not rendered_lines:
                rendered_lines.append(_truncate_for_display(line, max_chars))
            break
        rendered_lines.append(line)
        used_chars = next_length

    if not rendered_lines:
        return ""
    return "Recent memory context:\n" + "\n".join(rendered_lines)


def _has_recent_duplicate(organization, entity_type, entity_id, memory_type, channel, content, dedupe_hours):
    cutoff = timezone.now() - timedelta(hours=max(0, int(dedupe_hours)))
    return AgentMemory.objects.filter(
        organization=organization,
        entity_type=entity_type,
        entity_id=entity_id,
        memory_type=memory_type,
        channel=channel or "",
        is_active=True,
        content=content,
        created_at__gte=cutoff,
    ).exists()


def store_memory(
    organization,
    entity_type,
    entity_id,
    content,
    memory_type=MEMORY_TYPE_INTERACTION,
    channel="",
    summary="",
    confidence=1.0,
    created_by=None,
    source="agent",
    payload=None,
    expires_at=None,
    dedupe_within_hours=DEFAULT_MEMORY_DEDUP_HOURS,
):
    if not _memory_write_enabled():
        return False
    if not organization:
        return False

    normalized_entity_type = str(entity_type or "").strip().lower()
    normalized_entity_id = _coerce_entity_id(entity_id)
    if not normalized_entity_type or not normalized_entity_id:
        return False

    normalized_content = str(content or "").strip()
    if not normalized_content:
        return False

    normalized_payload = payload if isinstance(payload, dict) else {}
    normalized_channel = str(channel or "").strip().lower()
    normalized_memory_type = str(memory_type or MEMORY_TYPE_INTERACTION).strip().lower()
    normalized_confidence = _coerce_confidence(confidence)
    if normalized_memory_type == "":
        normalized_memory_type = MEMORY_TYPE_INTERACTION

    if _has_recent_duplicate(
        organization=organization,
        entity_type=normalized_entity_type,
        entity_id=normalized_entity_id,
        memory_type=normalized_memory_type,
        channel=normalized_channel,
        content=normalized_content,
        dedupe_hours=_coerce_limit(dedupe_within_hours, DEFAULT_MEMORY_DEDUP_HOURS),
    ):
        return True

    if expires_at is None:
        retention_days = getattr(settings, "AGENT_MEMORY_DEFAULT_TTL_DAYS", 0)
        try:
            retention_days = int(retention_days)
        except (TypeError, ValueError):
            retention_days = 0
        if retention_days > 0:
            expires_at = timezone.now() + timedelta(days=retention_days)

    if isinstance(summary, str):
        normalized_summary = summary.strip()
    else:
        normalized_summary = str(summary or "").strip()
    if normalized_summary == "":
        normalized_summary = normalized_content[:200]

    try:
        AgentMemory.objects.create(
            organization=organization,
            entity_type=normalized_entity_type,
            entity_id=normalized_entity_id,
            memory_type=normalized_memory_type,
            content=normalized_content,
            summary=normalized_summary,
            confidence=normalized_confidence,
            channel=normalized_channel,
            source=(str(source or "").strip() or "agent"),
            payload=normalized_payload,
            is_active=True,
            created_by=created_by if getattr(created_by, "id", None) else None,
            expires_at=expires_at,
        )
        return True
    except Exception:
        logger.exception(
            "Failed to store memory for organization=%s entity=%s:%s",
            getattr(organization, "id", None),
            normalized_entity_type,
            normalized_entity_id,
        )
        return False
