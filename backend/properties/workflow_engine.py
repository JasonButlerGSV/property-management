import json
import logging
import re
from datetime import timedelta

from django.utils import timezone

logger = logging.getLogger(__name__)


def start_workflow(
    workflow,
    input_data,
    organization=None,
    triggered_by="manual",
    trigger_event=None,
    initiated_by=None,
):
    """Create and begin a workflow run."""
    from .models import StepRun, WorkflowRun

    run = WorkflowRun.objects.create(
        workflow=workflow,
        input_data=input_data if isinstance(input_data, dict) else {},
        organization=organization or workflow.organization,
        triggered_by=triggered_by,
        trigger_event=trigger_event,
        initiated_by=initiated_by,
    )

    for step in workflow.steps.filter(is_active=True).order_by("order"):
        StepRun.objects.create(
            workflow_run=run,
            workflow_step=step,
            status=StepRun.STATUS_PENDING,
        )

    logger.info("Workflow '%s' started (run=%s)", workflow.name, run.id)
    advance_workflow(run)
    return run


def advance_workflow(run, jump_to_order=None):
    """Advance run to the next pending step, optionally jumping by step order."""
    from .models import StepRun, WorkflowRun

    if run.status in {WorkflowRun.STATUS_COMPLETED, WorkflowRun.STATUS_FAILED, WorkflowRun.STATUS_CANCELLED}:
        return

    pending_qs = run.step_runs.filter(status=StepRun.STATUS_PENDING).select_related("workflow_step")
    next_step_run = None

    jump_order = _coerce_optional_int(jump_to_order)
    if jump_order is not None:
        pending_qs.filter(workflow_step__order__lt=jump_order).update(status=StepRun.STATUS_SKIPPED)
        next_step_run = (
            run.step_runs.filter(
                status=StepRun.STATUS_PENDING,
                workflow_step__order=jump_order,
            )
            .select_related("workflow_step")
            .first()
        )
        if not next_step_run:
            next_step_run = (
                run.step_runs.filter(
                    status=StepRun.STATUS_PENDING,
                    workflow_step__order__gt=jump_order,
                )
                .select_related("workflow_step")
                .order_by("workflow_step__order")
                .first()
            )
    else:
        next_step_run = pending_qs.order_by("workflow_step__order").first()

    if not next_step_run:
        run.status = WorkflowRun.STATUS_COMPLETED
        run.completed_at = timezone.now()
        run.save(update_fields=["status", "completed_at"])
        logger.info("Workflow run %s completed", run.id)
        return

    step = next_step_run.workflow_step
    run.current_step_order = step.order
    run.save(update_fields=["current_step_order"])

    handlers = {
        "delay": _handle_delay_step,
        "approval": _handle_approval_step,
        "condition": _handle_condition_step,
        "notification": _handle_notification_step,
        "action": _handle_action_step,
    }
    handler = handlers.get(step.step_type)
    if not handler:
        logger.warning("Unknown workflow step type '%s' on step %s", step.step_type, step.id)
        next_step_run.status = StepRun.STATUS_SKIPPED
        next_step_run.save(update_fields=["status"])
        advance_workflow(run)
        return

    handler(run, next_step_run, step)


def _coerce_optional_int(value):
    if value in (None, ""):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _lookup_path(payload, dotted_key):
    if not dotted_key:
        return payload
    current = payload
    for part in str(dotted_key).split("."):
        if isinstance(current, dict):
            current = current.get(part)
        else:
            return None
    return current


def _resolve_variables(template_value, run, step_runs_completed):
    """Resolve {{workflow.input.x}}, {{steps.N.output.y}}, {{steps.N.input.y}}, and {{now}}."""
    if not isinstance(template_value, str):
        return template_value

    def replace_var(match):
        path = match.group(1).strip()
        parts = path.split(".")
        if not parts:
            return match.group(0)

        try:
            if len(parts) >= 3 and parts[0] == "workflow" and parts[1] == "input":
                raw = _lookup_path(run.input_data, ".".join(parts[2:]))
                return "" if raw is None else str(raw)

            if len(parts) >= 4 and parts[0] == "steps":
                step_order = int(parts[1])
                data_type = parts[2]
                data_key = ".".join(parts[3:])
                for step_run in step_runs_completed:
                    if step_run.workflow_step.order != step_order:
                        continue
                    payload = step_run.output_data if data_type == "output" else step_run.input_data
                    raw = _lookup_path(payload, data_key)
                    return "" if raw is None else str(raw)
                return ""

            if parts[0] == "now":
                return timezone.now().isoformat()
        except Exception:
            return match.group(0)

        return match.group(0)

    return re.sub(r"\{\{(.+?)\}\}", replace_var, template_value)


def _resolve_parameters(parameters, run, step_runs_completed):
    if not isinstance(parameters, dict):
        return {}

    resolved = {}
    for key, value in parameters.items():
        if isinstance(value, str):
            resolved[key] = _resolve_variables(value, run, step_runs_completed)
        elif isinstance(value, dict):
            resolved[key] = _resolve_parameters(value, run, step_runs_completed)
        elif isinstance(value, list):
            resolved[key] = [
                _resolve_variables(item, run, step_runs_completed) if isinstance(item, str) else item
                for item in value
            ]
        else:
            resolved[key] = value
    return resolved


def _normalize_result(result):
    if isinstance(result, dict):
        success = result.get("success", True) is not False
        error = str(result.get("error") or result.get("message") or "Skill execution failed.")
        return success, result, error
    return True, {"success": True, "result": _json_safe(result)}, ""


def _json_safe(value):
    try:
        json.dumps(value)
        return value
    except TypeError:
        return str(value)


def _handle_action_step(run, step_run, step):
    from .models import StepRun, WorkflowRun

    step_run.status = StepRun.STATUS_RUNNING
    if not step_run.started_at:
        step_run.started_at = timezone.now()
    step_run.save(update_fields=["status", "started_at"])

    try:
        if step.requires_approval and step_run.approved_at is None:
            step_run.status = StepRun.STATUS_WAITING_APPROVAL
            step_run.save(update_fields=["status"])
            run.status = WorkflowRun.STATUS_PAUSED
            run.save(update_fields=["status"])
            _create_approval_task(run, step_run, step)
            logger.info("Workflow run %s step %s waiting for approval", run.id, step.id)
            return

        completed_steps = list(
            run.step_runs.filter(status=StepRun.STATUS_COMPLETED).select_related("workflow_step")
        )
        resolved_params = _resolve_parameters(step.parameters, run, completed_steps)
        step_run.input_data = resolved_params
        step_run.save(update_fields=["input_data"])

        if step.skill_key:
            from .agent_skills import execute_skill

            execution_user = run.initiated_by or getattr(run.organization, "owner", None)
            if execution_user is None:
                raise RuntimeError("No user available for skill execution.")
            raw_result = execute_skill(step.skill_key, resolved_params, run.organization, execution_user)
        else:
            raw_result = {
                "success": True,
                "message": "Step has no skill key; treated as passthrough.",
                "params": resolved_params,
            }

        success, normalized_result, error_message = _normalize_result(raw_result)
        if not success:
            raise RuntimeError(error_message)

        step_run.output_data = normalized_result
        step_run.status = StepRun.STATUS_COMPLETED
        step_run.completed_at = timezone.now()
        step_run.save(update_fields=["output_data", "status", "completed_at"])
        advance_workflow(run)
    except Exception as exc:
        _handle_step_failure(run, step_run, step, exc)


def _handle_delay_step(run, step_run, step):
    from .models import StepRun, WorkflowRun

    delay_delta = timedelta(hours=step.delay_hours or 0, minutes=step.delay_minutes or 0)
    step_run.status = StepRun.STATUS_WAITING_DELAY
    step_run.started_at = timezone.now()
    step_run.resume_at = timezone.now() + delay_delta
    step_run.save(update_fields=["status", "started_at", "resume_at"])

    run.status = WorkflowRun.STATUS_PAUSED
    run.save(update_fields=["status"])


def _handle_approval_step(run, step_run, step):
    from .models import StepRun, WorkflowRun

    step_run.status = StepRun.STATUS_WAITING_APPROVAL
    step_run.started_at = timezone.now()
    step_run.save(update_fields=["status", "started_at"])
    run.status = WorkflowRun.STATUS_PAUSED
    run.save(update_fields=["status"])
    _create_approval_task(run, step_run, step)


def _handle_condition_step(run, step_run, step):
    from .models import StepRun, WorkflowRun

    step_run.status = StepRun.STATUS_RUNNING
    step_run.started_at = timezone.now()
    step_run.save(update_fields=["status", "started_at"])

    condition = step.condition if isinstance(step.condition, dict) else {}
    completed_steps = list(
        run.step_runs.filter(status=StepRun.STATUS_COMPLETED).select_related("workflow_step")
    )
    field_value = _resolve_variables(condition.get("field", ""), run, completed_steps)
    operator = condition.get("operator", "equals")
    expected = condition.get("value", "")
    if isinstance(expected, str):
        expected = _resolve_variables(expected, run, completed_steps)
    condition_result = _evaluate_condition(field_value, operator, expected)

    step_run.output_data = {
        "condition_result": bool(condition_result),
        "field_value": str(field_value),
        "operator": str(operator),
        "expected": str(expected),
    }
    step_run.status = StepRun.STATUS_COMPLETED
    step_run.completed_at = timezone.now()
    step_run.save(update_fields=["output_data", "status", "completed_at"])

    if condition_result:
        advance_workflow(run, jump_to_order=condition.get("on_true"))
        return

    false_target = condition.get("on_false")
    if false_target is not None:
        advance_workflow(run, jump_to_order=false_target)
        return

    run.status = WorkflowRun.STATUS_COMPLETED
    run.completed_at = timezone.now()
    run.save(update_fields=["status", "completed_at"])


def _handle_notification_step(run, step_run, step):
    from .models import StepRun

    step_run.status = StepRun.STATUS_RUNNING
    step_run.started_at = timezone.now()
    step_run.save(update_fields=["status", "started_at"])

    completed_steps = list(
        run.step_runs.filter(status=StepRun.STATUS_COMPLETED).select_related("workflow_step")
    )
    resolved_params = _resolve_parameters(step.parameters, run, completed_steps)
    step_run.input_data = resolved_params
    step_run.output_data = {"success": True, "notified": True, "params": resolved_params}
    step_run.status = StepRun.STATUS_COMPLETED
    step_run.completed_at = timezone.now()
    step_run.save(update_fields=["input_data", "output_data", "status", "completed_at"])
    advance_workflow(run)


def _evaluate_condition(field_value, operator, expected):
    field_str = "" if field_value is None else str(field_value)
    expected_str = "" if expected is None else str(expected)

    if operator == "equals":
        return field_str == expected_str
    if operator == "not_equals":
        return field_str != expected_str
    if operator == "contains":
        return expected_str in field_str
    if operator == "greater_than":
        try:
            return float(field_value) > float(expected)
        except (TypeError, ValueError):
            return False
    if operator == "less_than":
        try:
            return float(field_value) < float(expected)
        except (TypeError, ValueError):
            return False
    if operator == "is_empty":
        return field_value in (None, "", "None")
    if operator == "is_not_empty":
        return field_value not in (None, "", "None")
    return False


def _handle_step_failure(run, step_run, step, error):
    from .models import StepRun, WorkflowRun

    logger.error("Workflow run %s step %s failed: %s", run.id, step.id, error)

    if step.on_failure == "retry_once" and not step_run.retry_attempted:
        step_run.retry_attempted = True
        step_run.status = StepRun.STATUS_PENDING
        step_run.error_message = str(error)
        step_run.save(update_fields=["retry_attempted", "status", "error_message"])
        _retry_step_once(run, step_run, step, error)
        return

    step_run.status = StepRun.STATUS_FAILED
    step_run.error_message = str(error)
    step_run.completed_at = timezone.now()
    step_run.save(update_fields=["status", "error_message", "completed_at"])

    if step.on_failure in {"stop", "retry_once"}:
        run.status = WorkflowRun.STATUS_FAILED
        run.save(update_fields=["status"])
        return

    if step.on_failure == "skip":
        step_run.status = StepRun.STATUS_SKIPPED
        step_run.save(update_fields=["status"])
        advance_workflow(run)
        return

    if step.on_failure == "notify":
        logger.warning("Workflow step failure notification for step %s: %s", step.id, error)
        advance_workflow(run)


def _retry_step_once(run, step_run, step, error):
    from .models import StepRun, WorkflowRun

    retry_handlers = {
        "action": _handle_action_step,
        "condition": _handle_condition_step,
        "notification": _handle_notification_step,
    }
    handler = retry_handlers.get(step.step_type)
    if not handler:
        step_run.status = StepRun.STATUS_FAILED
        step_run.error_message = f"Retry not supported for step type '{step.step_type}': {error}"
        step_run.completed_at = timezone.now()
        step_run.save(update_fields=["status", "error_message", "completed_at"])
        run.status = WorkflowRun.STATUS_FAILED
        run.save(update_fields=["status"])
        return

    handler(run, step_run, step)


def _create_approval_task(run, step_run, step):
    from .models import AgentProfile, AgentTask

    if step_run.approval_task_id:
        existing = step_run.approval_task
        if existing and existing.status in {
            AgentTask.STATUS_PENDING,
            AgentTask.STATUS_AWAITING_INPUT,
            AgentTask.STATUS_APPROVED,
        }:
            return existing

    workflow_channel = str(getattr(getattr(run, "workflow", None), "channel", "") or "").strip().lower()
    profile_channel_aliases = {
        "sales": "leasing",
        "operations": "maintenance",
        "finance": "bookkeeping",
        "hr": "compliance",
    }
    normalized_channel = profile_channel_aliases.get(workflow_channel, workflow_channel)
    resolved_profile = None
    if normalized_channel:
        resolved_profile = (
            AgentProfile.objects.filter(
                organization=run.organization,
                is_active=True,
            )
            .filter(channel_key__iexact=normalized_channel)
            .order_by("id")
            .first()
        )
        if not resolved_profile:
            resolved_profile = (
                AgentProfile.objects.filter(
                    organization=run.organization,
                    is_active=True,
                    channel__iexact=workflow_channel,
                )
                .order_by("id")
                .first()
            )

    task = AgentTask.objects.create(
        organization=run.organization,
        title=f"Approval needed: {step.name}",
        description=(
            f"Workflow '{run.workflow.name}' requires approval before "
            f"step {step.order} '{step.name}' can proceed."
        ),
        status=AgentTask.STATUS_PENDING,
        priority=AgentTask.PRIORITY_HIGH,
        source="event",
        created_by=run.initiated_by or getattr(run.organization, "owner", None),
        agent_profile=resolved_profile,
        metadata={
            "workflow_run_id": str(run.id),
            "step_run_id": str(step_run.id),
            "workflow_name": run.workflow.name,
            "step_name": step.name,
            "requires_workflow_approval": True,
            "orchestration": {
                "source": "workflow_engine",
                "workflow_run_id": str(run.id),
                "step_run_id": str(step_run.id),
                "agent_profile_id": str(getattr(resolved_profile, "id", "") or ""),
            },
        },
    )
    step_run.approval_task = task
    step_run.save(update_fields=["approval_task"])
    return task


def approve_workflow_step(step_run_id, user):
    from .models import StepRun, WorkflowRun, WorkflowStep

    step_run = StepRun.objects.select_related("workflow_run", "workflow_step", "approval_task").get(id=step_run_id)
    if step_run.status != StepRun.STATUS_WAITING_APPROVAL:
        raise ValueError(f"Step is not waiting for approval (status: {step_run.status})")

    step_run.approved_by = user
    step_run.approved_at = timezone.now()
    step_run.save(update_fields=["approved_by", "approved_at"])

    if step_run.approval_task_id and step_run.approval_task.status == "pending":
        step_run.approval_task.status = "approved"
        step_run.approval_task.save(update_fields=["status", "updated_at"])

    run = step_run.workflow_run
    run.status = WorkflowRun.STATUS_RUNNING
    run.save(update_fields=["status"])

    step = step_run.workflow_step
    if step.step_type == WorkflowStep.TYPE_ACTION:
        _handle_action_step(run, step_run, step)
        return

    step_run.status = StepRun.STATUS_COMPLETED
    step_run.completed_at = timezone.now()
    step_run.save(update_fields=["status", "completed_at"])
    advance_workflow(run)


def resume_delayed_steps():
    from .models import StepRun, WorkflowRun

    ready_steps = StepRun.objects.filter(
        status=StepRun.STATUS_WAITING_DELAY,
        resume_at__lte=timezone.now(),
    ).select_related("workflow_run")

    resumed = 0
    for step_run in ready_steps:
        step_run.status = StepRun.STATUS_COMPLETED
        step_run.completed_at = timezone.now()
        step_run.save(update_fields=["status", "completed_at"])
        run = step_run.workflow_run
        run.status = WorkflowRun.STATUS_RUNNING
        run.save(update_fields=["status"])
        advance_workflow(run)
        resumed += 1
    return resumed


def cancel_workflow(run_id, user=None):
    from .models import StepRun, WorkflowRun

    run = WorkflowRun.objects.get(id=run_id)
    if run.status in {WorkflowRun.STATUS_COMPLETED, WorkflowRun.STATUS_CANCELLED}:
        return run

    run.status = WorkflowRun.STATUS_CANCELLED
    run.completed_at = timezone.now()
    run.save(update_fields=["status", "completed_at"])
    run.step_runs.filter(
        status__in=[
            StepRun.STATUS_PENDING,
            StepRun.STATUS_RUNNING,
            StepRun.STATUS_WAITING_DELAY,
            StepRun.STATUS_WAITING_APPROVAL,
        ]
    ).update(status=StepRun.STATUS_SKIPPED)
    logger.info("Workflow run %s cancelled by %s", run.id, user)
    return run
