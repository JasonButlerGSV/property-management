import logging
from datetime import timedelta

from django.utils import timezone

from .models import (
    AgentEvent,
    AgentActivityLog,
    AgentProfile,
    AgentTask,
)


logger = logging.getLogger(__name__)

ACTIVE_TASK_STATUSES = ["pending", "awaiting_input", "approved", "executing"]

EVENT_TYPE_CHANNEL_MAP = {
    # Signal-driven events
    "maintenance.request_created": "maintenance",
    "maintenance.request_completed": "maintenance",
    "payment.received": "collections",
    "lease.signed": "leasing",
    # Scanner event bridges
    "collections.overdue_rent": "collections",
    "collections.rent_due_reminder": "collections",
    "collections.payment_failed": "collections",
    "leasing.lease_expiring_soon": "leasing",
    "leasing.application_pending_review": "leasing",
    "leasing.lease_signature_stale": "leasing",
    "maintenance.request_unassigned": "maintenance",
    "maintenance.emergency_request_open": "maintenance",
    "maintenance.work_order_stalled": "maintenance",
    "bookkeeping.missing_rent_charges": "bookkeeping",
    "bookkeeping.pending_imported_transactions": "bookkeeping",
    "bookkeeping.open_accounting_period": "bookkeeping",
    "compliance.lease_signature_stale": "compliance",
    "compliance.missing_lease_document": "compliance",
    "compliance.missing_screening_records": "compliance",
    "marketing.lead_followup_overdue": "marketing",
    "marketing.stale_listing": "marketing",
}

CANONICAL_TO_PROFILE_CHANNEL = {
    "collections": "finance",
    "bookkeeping": "finance",
    "leasing": "sales",
    "maintenance": "operations",
    "compliance": "hr",
    "marketing": "marketing",
}


def _coerce_str(value):
    if value is None:
        return ""
    return str(value).strip()


def _coerce_payload(payload):
    if isinstance(payload, dict):
        return payload
    if payload is None:
        return {}
    return {"value": payload}


def _coerce_optional_int(value):
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def emit_event(event_type, payload, organization, source_model="", source_id=""):
    event_type = _coerce_str(event_type)
    if not event_type:
        return None

    payload = _coerce_payload(payload)
    source_model = _coerce_str(source_model)
    source_id = _coerce_str(source_id)
    channel = EVENT_TYPE_CHANNEL_MAP.get(event_type) or _channel_from_event_type(event_type)

    now = timezone.now()
    dedupe_cutoff = now - timedelta(minutes=30)
    dedupe_filter = {
        "event_type": event_type,
        "source_model": source_model,
        "source_id": source_id,
        "created_at__gte": dedupe_cutoff,
    }
    if organization is None:
        dedupe_filter["organization__isnull"] = True
    else:
        dedupe_filter["organization"] = organization

    if AgentEvent.objects.filter(**dedupe_filter).exists():
        return AgentEvent.objects.create(
            event_type=event_type,
            channel=channel,
            payload=payload,
            source_model=source_model,
            source_id=source_id,
            organization=organization,
            status=AgentEvent.STATUS_DEDUPLICATED,
            error_message="Deduplicated by source key within the last 30 minutes.",
            tasks_created=0,
            processed_at=now,
        )

    event = AgentEvent.objects.create(
        event_type=event_type,
        channel=channel,
        payload=payload,
        source_model=source_model,
        source_id=source_id,
        organization=organization,
        status=AgentEvent.STATUS_EMITTED,
        tasks_created=0,
        processed_at=None,
    )

    try:
        _process_event(event)
    except Exception as exc:
        event.status = AgentEvent.STATUS_FAILED
        event.processed_at = timezone.now()
        event.error_message = f"Failed to process event: {exc}"
        event.save(update_fields=["status", "error_message", "processed_at"])

    try:
        _trigger_event_workflows(event)
    except Exception as exc:
        logger.error(
            "Failed to trigger workflows for event %s (%s): %s",
            event.event_type,
            event.id,
            exc,
            exc_info=True,
        )

    return event


def _channel_from_event_type(event_type):
    if "." in event_type:
        canonical = event_type.split(".", 1)[0]
    else:
        canonical = event_type
    return canonical


def _resolve_profile_channel(event_type):
    canonical = _channel_from_event_type(event_type)
    return CANONICAL_TO_PROFILE_CHANNEL.get(canonical, canonical)


def _profile_subscribes_to_event(profile, event_type):
    if not profile:
        return False

    subscribed_events = getattr(profile, "subscribed_events", [])
    if not isinstance(subscribed_events, list) or not subscribed_events:
        return True

    normalized = {
        f"{raw_event}".strip().lower()
        for raw_event in subscribed_events
        if isinstance(raw_event, str) and f"{raw_event}".strip()
    }
    if not normalized:
        return True

    return f"{event_type}".strip().lower() in normalized


def _derive_title(event_type, payload):
    title_from_payload = _coerce_str(payload.get("title"))
    if title_from_payload:
        return title_from_payload

    if event_type == "maintenance.request_created":
        return f"Maintenance request created - #{_coerce_str(payload.get('request_id'))}"
    if event_type == "maintenance.request_completed":
        return f"Maintenance request completed - #{_coerce_str(payload.get('request_id'))}"
    if event_type == "maintenance.request_unassigned":
        return f"Maintenance request unassigned - #{_coerce_str(payload.get('request_id'))}"
    if event_type == "maintenance.emergency_request_open":
        return f"Emergency request still open - #{_coerce_str(payload.get('request_id'))}"
    if event_type == "maintenance.work_order_stalled":
        return f"Maintenance work order stalled - #{_coerce_str(payload.get('work_order_id'))}"
    if event_type == "collections.overdue_rent":
        return f"Overdue rent follow-up for lease {_coerce_str(payload.get('lease_id'))}"
    if event_type == "collections.rent_due_reminder":
        return f"Upcoming rent reminder for lease {_coerce_str(payload.get('lease_id'))}"
    if event_type == "collections.payment_failed":
        return f"Payment failure follow-up for payment {_coerce_str(payload.get('payment_id'))}"
    if event_type == "payment.received":
        return f"Payment received - {_coerce_str(payload.get('payment_id'))}"
    if event_type == "leasing.lease_expiring_soon":
        return f"Lease expiring soon - {_coerce_str(payload.get('lease_id'))}"
    if event_type == "leasing.application_pending_review":
        return f"Pending lease application review - {_coerce_str(payload.get('application_id'))}"
    if event_type == "leasing.lease_signature_stale":
        return f"Lease signature follow-up - {_coerce_str(payload.get('lease_id'))}"
    if event_type == "bookkeeping.missing_rent_charges":
        return f"Missing rent charges detected - {_coerce_str(payload.get('period'))}"
    if event_type == "bookkeeping.pending_imported_transactions":
        return "Imported transactions pending review"
    if event_type == "bookkeeping.open_accounting_period":
        return "Unclosed accounting period detected"
    if event_type == "compliance.lease_signature_stale":
        return "Unsigned lease documents require follow-up"
    if event_type == "compliance.missing_lease_document":
        return "Missing lease document follow-up"
    if event_type == "compliance.missing_screening_records":
        return "Approved applications missing screening records"
    if event_type == "marketing.lead_followup_overdue":
        return f"Lead follow-up overdue - {_coerce_str(payload.get('lead_id'))}"
    if event_type == "marketing.stale_listing":
        return f"Stale listing follow-up - {_coerce_str(payload.get('unit_id'))}"
    if event_type == "lease.signed":
        return f"Lease signed - {_coerce_str(payload.get('lease_id'))}"

    return f"{event_type} event"


def _derive_priority(event_type, payload):
    if event_type in {"maintenance.work_order_stalled", "maintenance.request_created", "collections.payment_failed", "compliance.missing_lease_document"}:
        return "high"
    if event_type in {"maintenance.emergency_request_open", "collections.overdue_rent", "marketing.lead_followup_overdue"}:
        return "urgent"
    payload_priority = _coerce_str(payload.get("priority")).lower()
    if payload_priority in {"low", "medium", "high", "urgent"}:
        return payload_priority
    return "medium"


def _derive_metadata(event, payload):
    return {
        "event_id": str(event.id),
        "event_type": event.event_type,
        "source_model": event.source_model,
        "source_id": event.source_id,
        "event_channel": event.channel,
        "payload": dict(payload),
        "generated_by": "agent_events",
        "source_event_type": event.event_type,
    }


def _derive_description(event_type, payload):
    if event_type == "maintenance.request_created":
        return _coerce_str(payload.get("description")) or "A new maintenance request was created."
    if event_type == "payment.received":
        return f"Payment { _coerce_str(payload.get('payment_id')) } received for {_coerce_str(payload.get('amount'))}."
    if event_type == "lease.signed":
        return f"Lease {_coerce_str(payload.get('lease_id'))} was signed by a tenant."
    if event_type == "compliance.missing_screening_records":
        return "Approved applications are missing screening records."
    if event_type == "marketing.lead_followup_overdue":
        return "A lead has had no follow-up activity for an extended period."
    if event_type == "marketing.stale_listing":
        return "A listing has remained available with no applications."
    return (
        f"Automated event '{event_type}' was emitted "
        f"for { _coerce_str(payload.get('source_type') or payload.get('entity_type') or 'a source record') } "
        f"and requires review."
    )


def _task_already_exists_for_event(event):
    if event.organization is None:
        return False

    source_id_int = _coerce_optional_int(event.source_id)
    filters = {
        "organization": event.organization,
        "status__in": ACTIVE_TASK_STATUSES,
        "metadata__event_type": event.event_type,
    }
    if event.source_model and source_id_int is not None:
        filters["related_object_type"] = event.source_model
        filters["related_object_id"] = source_id_int
    if event.source_model:
        filters["metadata__source_model"] = event.source_model
    if event.source_id:
        filters["metadata__source_id"] = event.source_id

    return AgentTask.objects.filter(**filters).exists()


def _build_task_payload(event):
    payload = event.payload or {}
    canonical_channel = _channel_from_event_type(event.event_type)
    metadata = _derive_metadata(event, payload)
    if event.source_model:
        metadata["source_model"] = event.source_model
    if event.source_id:
        metadata["source_id"] = event.source_id
    if event.source_id:
        metadata["source_object_id"] = event.source_id
    if event.source_model:
        metadata["source_object_type"] = event.source_model
    if event.source_id and _coerce_optional_int(event.source_id) is not None:
        metadata["event_source_id"] = event.source_id

    task_payload = {
        "channel": canonical_channel,
        "title": _derive_title(event.event_type, payload),
        "description": _derive_description(event.event_type, payload),
        "priority": _derive_priority(event.event_type, payload),
        "metadata": metadata,
        "result": {"suggestion": _derive_description(event.event_type, payload)},
        "suggested_actions": [],
    }

    related_object_type = _coerce_str(event.source_model)
    related_object_id = _coerce_optional_int(event.source_id)
    if related_object_type:
        task_payload["related_object_type"] = related_object_type
    if related_object_id is not None:
        task_payload["related_object_id"] = related_object_id
    if related_object_type and related_object_id is not None:
        task_payload["skill_snapshot"] = {
            "source_model": related_object_type,
            "source_id": event.source_id,
        }

    return task_payload


def _process_event(event):
    canonical_channel = _channel_from_event_type(event.event_type)
    profile_channel = _resolve_profile_channel(event.event_type)
    event.channel = canonical_channel

    if not event.organization_id:
        event.status = AgentEvent.STATUS_NO_MATCH
        event.error_message = "Cannot process event without organization context."
        event.processed_at = timezone.now()
        event.save(update_fields=["status", "error_message", "processed_at"])
        return

    profile_candidates = AgentProfile.objects.filter(
        organization=event.organization,
        is_active=True,
        channel=profile_channel,
        trigger_mode="always_on",
    )
    matching_profiles = [
        profile
        for profile in profile_candidates
        if _profile_subscribes_to_event(profile, event.event_type)
    ]
    if not matching_profiles:
        event.status = AgentEvent.STATUS_NO_MATCH
        event.error_message = (
            f"No active 'always_on' agent profile for channel '{profile_channel}' "
            f"matching subscriptions for event '{event.event_type}'."
        )
        event.processed_at = timezone.now()
        event.save(update_fields=["status", "error_message", "processed_at", "channel"])
        return

    if _task_already_exists_for_event(event):
        event.status = AgentEvent.STATUS_PROCESSED
        event.error_message = "Event already has matching active task."
        event.processed_at = timezone.now()
        event.tasks_created = 0
        event.save(
            update_fields=["status", "error_message", "processed_at", "tasks_created", "channel"]
        )
        return

    task_payload = _build_task_payload(event)
    from .agent_views import _persist_scanned_tasks

    created_tasks = []
    for profile in matching_profiles:
        created_tasks.extend(
            _persist_scanned_tasks(
                organization=event.organization,
                user=None,
                task_data_list=[task_payload],
                source="event",
                agent_profile=profile,
            )
        )

    event.status = AgentEvent.STATUS_PROCESSED
    event.processed_at = timezone.now()
    event.error_message = ""
    event.tasks_created = len(created_tasks or [])
    if created_tasks:
        try:
            first_task = created_tasks[0]
            AgentActivityLog.objects.create(
                organization=event.organization,
                event_type="task_created",
                actor="agent_events",
                target_type="AgentTask",
                target_id=str(first_task.id),
                metadata={
                    "event_type": event.event_type,
                    "source_model": event.source_model,
                    "source_id": event.source_id,
                    "tasks_created": event.tasks_created,
                },
            )
        except Exception:
            pass
    event.save(update_fields=["status", "error_message", "processed_at", "tasks_created", "channel"])


def _trigger_event_workflows(event):
    if not event or not event.organization_id:
        return

    from .models import Workflow
    from .workflow_engine import start_workflow

    matching_workflows = Workflow.objects.filter(
        organization=event.organization,
        is_active=True,
        trigger_type=Workflow.TRIGGER_EVENT,
        trigger_event_type=event.event_type,
    )
    for workflow in matching_workflows:
        try:
            start_workflow(
                workflow=workflow,
                input_data=event.payload,
                organization=event.organization,
                triggered_by="event",
                trigger_event=event,
                initiated_by=getattr(event.organization, "owner", None),
            )
            logger.info(
                "Started workflow '%s' (%s) from event %s (%s)",
                workflow.name,
                workflow.id,
                event.event_type,
                event.id,
            )
        except Exception as exc:
            logger.error(
                "Failed starting workflow '%s' (%s) for event %s (%s): %s",
                workflow.name,
                workflow.id,
                event.event_type,
                event.id,
                exc,
                exc_info=True,
            )
