from datetime import timedelta
from decimal import Decimal, InvalidOperation
import logging
import os

from django.core.management.base import BaseCommand
from django.db import models
from django.utils import timezone

from properties.agent_skills import generate_preview
from properties.models import (
    AgentSkill,
    AgentProfile,
    AgentTask,
    Bill,
    AgentActivityLog,
    Lease,
    Lead,
    MaintenanceRequest,
    Organization,
    Payment,
)

logger = logging.getLogger(__name__)

SCANNER_DISMISS_ACTION = {"label": "Dismiss", "type": "dismiss"}
LOW_RISK_TASK_TYPES = {"lead_follow_up", "categorize_transaction"}
FULL_AUTO_EXECUTE_TASK_TYPES = {
    "lead_follow_up",
    "categorize_transaction",
    "rent_overdue",
    "anomaly_detected",
}
AUTONOMY_PRECEDENCE = {
    "approval_required": 1,
    "semi": 2,
    "full": 3,
}
SCAN_CHANNEL_MAP = {
    "collections": "finance",
    "bookkeeping": "finance",
    "leasing": "sales",
    "maintenance": "operations",
    "compliance": "hr",
    "rent_optimizer": "finance",
    "marketing": "marketing",
}

RESOLVED_STATUS_VALUES = [
    AgentTask.STATUS_COMPLETED,
    AgentTask.STATUS_DISMISSED,
    AgentTask.STATUS_FAILED,
    AgentTask.STATUS_AUTO_RESOLVED,
]



def _append_dismiss_action(suggested_actions=None):
    actions = list(suggested_actions or [])
    if not any(
        isinstance(action, dict)
        and (
            action.get("type") == "dismiss"
            or str(action.get("label", "")).strip().lower() == "dismiss"
        )
        for action in actions
    ):
        actions.append(SCANNER_DISMISS_ACTION.copy())
    return actions


def _coerce_decimal(value):
    if value in (None, ""):
        return None
    try:
        return Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        return None


def _resolve_profile_autonomy(profile):
    if not profile:
        return "approval_required"
    autonomy = f"{getattr(profile, 'autonomy_level', 'approval_required') or 'approval_required'}".strip().lower()
    if autonomy not in AUTONOMY_PRECEDENCE:
        autonomy = "approval_required"
    # Backward-compatibility: map legacy auto_execute profile to full automation.
    if autonomy == "approval_required" and bool(getattr(profile, "auto_execute", False)):
        autonomy = "full"
    return autonomy


def _resolve_orchestration_status(profile, task_type, estimated_action_amount):
    autonomy = _resolve_profile_autonomy(profile)
    threshold = _coerce_decimal(getattr(profile, "approval_threshold_amount", None)) if profile else None
    if threshold is not None and estimated_action_amount is not None and estimated_action_amount > threshold:
        return AgentTask.STATUS_PENDING
    if autonomy in {"semi", "full"}:
        return AgentTask.STATUS_APPROVED
    return AgentTask.STATUS_PENDING


def _build_orchestration_metadata(profile, source_channel, task_type, estimated_action_amount):
    if not profile:
        return {
            "trigger_mode": "periodic",
            "autonomy_level": "approval_required",
            "source_channel": source_channel,
            "task_type": task_type,
            "estimated_action_amount": str(estimated_action_amount) if estimated_action_amount is not None else None,
            "auto_execute_legacy": False,
        }

    return {
        "trigger_mode": getattr(profile, "trigger_mode", "periodic"),
        "autonomy_level": _resolve_profile_autonomy(profile),
        "thinking_level": getattr(profile, "thinking_level", "standard"),
        "communication_gate": getattr(profile, "communication_gate", "external_only"),
        "approval_threshold_amount": str(getattr(profile, "approval_threshold_amount", None) or "")
        if getattr(profile, "approval_threshold_amount", None) is not None
        else None,
        "source_channel": source_channel,
        "task_type": task_type,
        "estimated_action_amount": str(estimated_action_amount) if estimated_action_amount is not None else None,
        "agent_profile_id": str(getattr(profile, "id", "")),
        "auto_execute_legacy": bool(getattr(profile, "auto_execute", False)),
        "task_category": "scan",
    }


def _has_existing_task(org, related_object_type, related_object_id, title):
    return AgentTask.objects.filter(
        organization=org,
        related_object_type=related_object_type,
        related_object_id=related_object_id,
        title=title,
        status__in=[
            AgentTask.STATUS_PENDING,
            AgentTask.STATUS_AWAITING_INPUT,
            AgentTask.STATUS_APPROVED,
            AgentTask.STATUS_EXECUTING,
        ],
    ).exists()


def _can_auto_execute_safe(profile, task_type):
    return (
        profile
        and _resolve_profile_autonomy(profile) == "full"
        and task_type in FULL_AUTO_EXECUTE_TASK_TYPES
    )


def _create_task_with_orchestration(
    org,
    skill_type,
    source_channel,
    task_type,
    title,
    description,
    priority,
    metadata,
    related_object_type,
    related_object_id,
    orchestration_profile=None,
    with_ai=False,
    estimated_action_amount=None,
):
    if _has_existing_task(org, related_object_type, related_object_id, title):
        return None

    status = _resolve_orchestration_status(
        orchestration_profile,
        task_type,
        estimated_action_amount,
    )

    task_metadata = dict(metadata or {})
    task_metadata.setdefault("orchestration", {})
    task_metadata["orchestration"].update(
        _build_orchestration_metadata(
            orchestration_profile,
            source_channel,
            task_type,
            estimated_action_amount,
        )
    )

    task_metadata.setdefault("scan", {})
    task_metadata["scan"].update(
        {
            "type": task_type,
            "source_channel": source_channel,
            "estimated_action_amount": str(estimated_action_amount)
            if estimated_action_amount is not None
            else None,
        }
    )

    task = AgentTask.objects.create(
        organization=org,
        skill=AgentSkill.objects.get(organization=org, skill_type=skill_type),
        title=title,
        description=description,
        priority=priority,
        status=status,
        proposed_action={"channel": source_channel, "action": "scan_task"},
        suggested_actions=_append_dismiss_action(),
        related_object_type=related_object_type,
        related_object_id=related_object_id,
        metadata=task_metadata,
        result=task_metadata.get("result", {}),
        source="scan",
        agent_profile=orchestration_profile,
    )

    try:
        AgentActivityLog.objects.create(
            organization=org,
            event_type="task_created",
            actor="scanner",
            target_type="AgentTask",
            target_id=str(task.id),
            metadata={
                "task_type": task_type,
                "title": task.title,
                "priority": task.priority,
                "status": task.status,
                "skill_type": skill_type,
                "automation": "approved"
                if status == AgentTask.STATUS_APPROVED
                else "pending_review",
                "agent_profile_id": str(getattr(orchestration_profile, "id", "")),
                "autonomy_level": _resolve_profile_autonomy(orchestration_profile),
            },
        )
    except Exception:
        pass

    if status == AgentTask.STATUS_APPROVED and _can_auto_execute_safe(
        orchestration_profile, task_type
    ):
        try:
            AgentActivityLog.objects.create(
                organization=org,
                event_type="action_executed",
                actor="auto_execute",
                target_type="AgentTask",
                target_id=str(task.id),
                metadata={
                    "task_type": task_type,
                    "title": task.title,
                    "action": "auto_approved",
                    "reason": "Safe auto-approval path from full autonomy profile",
                    "task_category": "scan",
                },
            )
        except Exception:
            pass

    if with_ai:
        enhance_task_with_ai(task)

    return task


def enhance_task_with_ai(task):
    """Optionally enhance a task's recommendation with AI content."""
    try:
        preview = generate_preview(task)
        if isinstance(preview, dict):
            existing_result = dict(task.result or {})
            existing_result["recommended_action"] = preview
            task.result = existing_result
            task.save(update_fields=["result"])
    except Exception as e:
        logger.warning("Could not enhance task %s with AI: %s", task.id, e)


def _resolve_profile_for_channel(organization, channel):
    if not channel:
        return None

    candidates = AgentProfile.objects.filter(
        organization=organization,
        is_active=True,
        trigger_mode="periodic",
    )
    candidates = candidates.filter(models.Q(channel=channel) | models.Q(channel=SCAN_CHANNEL_MAP.get(channel, channel)))

    if not candidates.exists():
        return None

    return max(
        candidates,
        key=lambda profile: AUTONOMY_PRECEDENCE.get(_resolve_profile_autonomy(profile), 0),
    )


def scan_collections(org, with_ai=False, orchestration_profile=None):
    """Collections Agent - find overdue rent"""
    active_leases = Lease.objects.filter(organization=org, is_active=True)
    created_count = 0

    for lease in active_leases:
        today = timezone.now().date()
        current_month_payment = Payment.objects.filter(
            lease=lease,
            payment_date__month=today.month,
            payment_date__year=today.year,
            status=Payment.STATUS_COMPLETED,
        ).exists()
        if current_month_payment or today.day <= 5:
            continue

        tenant = lease.tenant
        tenant_name = f"{tenant.first_name} {tenant.last_name}" if tenant else "Unknown tenant"
        unit_number = lease.unit.unit_number if lease.unit else "N/A"
        tenant_email = tenant.email if tenant else "tenant"

        task_type = "rent_overdue"
        title = f"Rent overdue: {tenant_name}"
        amount = _coerce_decimal(lease.monthly_rent)
        description = (
            f"No payment received for {today.strftime('%B %Y')} from {tenant_name} in "
            f"Unit {unit_number}. Monthly rent: ${lease.monthly_rent}."
        )
        recommended_action = (
            f"Send payment reminder to {tenant_email}. If no response within 3 days, "
            "consider applying late fee."
        )

        task = _create_task_with_orchestration(
            org=org,
            skill_type="collections",
            source_channel="collections",
            task_type=task_type,
            title=title,
            description=description,
            priority=AgentTask.PRIORITY_HIGH if today.day > 15 else AgentTask.PRIORITY_MEDIUM,
            metadata={"task_type": task_type, "recommended_action": recommended_action},
            related_object_type="lease",
            related_object_id=lease.id,
            orchestration_profile=orchestration_profile,
            with_ai=with_ai,
            estimated_action_amount=amount,
        )
        if task:
            created_count += 1

    return created_count


def scan_compliance(org, with_ai=False, orchestration_profile=None):
    """Compliance Agent - find expiring leases"""
    threshold = timezone.now().date() + timedelta(days=60)
    expiring = Lease.objects.filter(
        organization=org,
        is_active=True,
        end_date__lte=threshold,
        end_date__gte=timezone.now().date(),
    )
    created_count = 0

    for lease in expiring:
        days_left = (lease.end_date - timezone.now().date()).days

        task_type = "lease_expiring"
        title = f"Lease expiring in {days_left} days: {lease.tenant.first_name if lease.tenant else ''} {lease.tenant.last_name if lease.tenant else ''}".strip()
        recommended_action = (
            "Contact tenant about renewal. Consider adjusting rent based on market "
            "rates before offering renewal terms."
        )
        description = (
            f"Lease for {title or 'tenant'} in Unit "
            f"{(lease.unit.unit_number if lease.unit else 'N/A')} expires on "
            f"{lease.end_date.strftime('%b %d, %Y')}."
        )

        task = _create_task_with_orchestration(
            org=org,
            skill_type="compliance",
            source_channel="compliance",
            task_type=task_type,
            title=title,
            description=description,
            priority=(
                AgentTask.PRIORITY_URGENT
                if days_left <= 14
                else AgentTask.PRIORITY_HIGH
                if days_left <= 30
                else AgentTask.PRIORITY_MEDIUM
            ),
            metadata={"task_type": task_type, "recommended_action": recommended_action},
            related_object_type="lease",
            related_object_id=lease.id,
            orchestration_profile=orchestration_profile,
            with_ai=with_ai,
        )
        if task:
            created_count += 1

    return created_count


def scan_maintenance(org, with_ai=False, orchestration_profile=None):
    """Maintenance Triage - unassigned requests"""
    open_requests = MaintenanceRequest.objects.filter(
        organization=org,
        status__in=[MaintenanceRequest.STATUS_SUBMITTED, MaintenanceRequest.STATUS_IN_PROGRESS],
    )
    created_count = 0

    for req in open_requests:
        has_work_order = req.work_orders.exists()
        if has_work_order:
            continue

        task_type = "vendor_assignment"
        title = f"Assign vendor: {req.title}"
        recommended_action = (
            f"Assign a {req.priority}-priority vendor. Check vendor availability and "
            "estimated response time."
        )
        description = (
            f"Maintenance request '{req.title}' in Unit {req.unit} has no vendor "
            f"assigned. Priority: {req.priority}."
        )

        task = _create_task_with_orchestration(
            org=org,
            skill_type="maintenance",
            source_channel="maintenance",
            task_type=task_type,
            title=title,
            description=description,
            priority=(
                AgentTask.PRIORITY_URGENT
                if req.priority == MaintenanceRequest.PRIORITY_EMERGENCY
                else AgentTask.PRIORITY_HIGH
                if req.priority == MaintenanceRequest.PRIORITY_HIGH
                else AgentTask.PRIORITY_MEDIUM
            ),
            metadata={"task_type": task_type, "recommended_action": recommended_action},
            related_object_type="maintenance_request",
            related_object_id=req.id,
            orchestration_profile=orchestration_profile,
            with_ai=with_ai,
        )
        if task:
            created_count += 1

    return created_count


def scan_leasing(org, with_ai=False, orchestration_profile=None):
    """Leasing Agent - stale leads"""
    stale_threshold = timezone.now() - timedelta(days=3)
    stale_leads = Lead.objects.filter(
        organization=org,
        stage__in=[Lead.STAGE_NEW, Lead.STAGE_CONTACTED],
        updated_at__lt=stale_threshold,
    )
    created_count = 0

    for lead in stale_leads:
        task_type = "lead_follow_up"
        property_name = lead.property.name if lead.property else "general inquiry"

        title = f"Follow up: {lead.first_name} {lead.last_name}"
        days_stale = (timezone.now() - lead.updated_at).days
        description = (
            f"Lead {lead.first_name} {lead.last_name} ({lead.source}) has had no "
            f"activity for {days_stale} days. Stage: {lead.stage}."
        )
        recommended_action = (
            f"Send follow-up email or call {lead.phone}. Lead expressed interest in "
            f"{property_name}."
        )

        task = _create_task_with_orchestration(
            org=org,
            skill_type="leasing",
            source_channel="leasing",
            task_type=task_type,
            title=title,
            description=description,
            priority=AgentTask.PRIORITY_HIGH if days_stale > 5 else AgentTask.PRIORITY_MEDIUM,
            metadata={"task_type": task_type, "recommended_action": recommended_action},
            related_object_type="lead",
            related_object_id=lead.id,
            orchestration_profile=orchestration_profile,
            with_ai=with_ai,
        )
        if task:
            created_count += 1

    return created_count


def scan_bookkeeping(org, with_ai=False, orchestration_profile=None):
    """Bookkeeping Agent - bills due soon"""
    upcoming = timezone.now().date() + timedelta(days=7)
    due_bills = Bill.objects.filter(
        organization=org,
        status__in=[Bill.STATUS_PENDING, Bill.STATUS_APPROVED, Bill.STATUS_PARTIAL],
        due_date__lte=upcoming,
    )
    created_count = 0

    for bill in due_bills:
        days_until = (bill.due_date - timezone.now().date()).days
        task_type = "anomaly_detected" if days_until < 0 else "categorize_transaction"
        amount = _coerce_decimal(bill.balance_due)

        description = (
            f"Bill #{bill.bill_number or bill.id} from {bill.vendor.name} for "
            f"${bill.total_amount} is {'due in ' + str(days_until) + ' days' if days_until >= 0 else str(abs(days_until)) + ' days overdue'}. "
            f"Balance: ${bill.balance_due}."
        )
        title = (
            f"Bill due: {bill.vendor.name} - ${bill.balance_due}"
            if days_until >= 0
            else f"Overdue bill: {bill.vendor.name} - ${bill.balance_due}"
        )
        recommended_action = (
            f"Review and schedule payment for ${bill.balance_due} to {bill.vendor.name}."
        )

        task = _create_task_with_orchestration(
            org=org,
            skill_type="bookkeeping",
            source_channel="bookkeeping",
            task_type=task_type,
            title=title,
            description=description,
            priority=(
                AgentTask.PRIORITY_URGENT
                if days_until < 0
                else AgentTask.PRIORITY_HIGH
                if days_until <= 3
                else AgentTask.PRIORITY_MEDIUM
            ),
            metadata={"task_type": task_type, "recommended_action": recommended_action},
            related_object_type="bill",
            related_object_id=bill.id,
            orchestration_profile=orchestration_profile,
            with_ai=with_ai,
            estimated_action_amount=amount,
        )
        if task:
            created_count += 1

    return created_count


AGENT_SCANNERS = {
    "leasing": scan_leasing,
    "collections": scan_collections,
    "maintenance": scan_maintenance,
    "bookkeeping": scan_bookkeeping,
    "compliance": scan_compliance,
    "rent_optimizer": lambda _org, with_ai=False, **_: 0,
}


def sync_skill_counts(skill):
    skill.tasks_pending = AgentTask.objects.filter(
        skill=skill, status=AgentTask.STATUS_PENDING
    ).count()
    skill.tasks_completed = AgentTask.objects.filter(
        skill=skill, status__in=RESOLVED_STATUS_VALUES
    ).count()
    skill.save(update_fields=["tasks_pending", "tasks_completed"] )


def ensure_agent_skills(organization):
    for skill_type, _ in AgentSkill.SKILL_TYPES:
        AgentSkill.objects.get_or_create(
            organization=organization,
            skill_type=skill_type,
            defaults={"status": AgentSkill.STATUS_ACTIVE},
        )


def run_skill_scan(organization, skill, with_ai=False, orchestration_profile=None):
    scanner = AGENT_SCANNERS.get(skill.skill_type)
    if not scanner:
        return 0
    created = scanner(organization, with_ai=with_ai, orchestration_profile=orchestration_profile)
    skill.last_run_at = timezone.now()
    sync_skill_counts(skill)
    return created


def run_organization_scan(organization, with_ai=False):
    ensure_agent_skills(organization)
    try:
        AgentActivityLog.objects.create(
            organization=organization,
            event_type="scan_started",
            actor="system",
            metadata={"trigger": "scheduled" if not with_ai else "manual_with_ai"},
        )
    except Exception:
        pass

    now = timezone.now()
    created_total = 0

    try:
        from django.conf import settings

        has_api_key = bool(
            getattr(settings, "OPENAI_API_KEY", "")
            or os.environ.get("OPENAI_API_KEY", "")
        )
    except Exception:
        has_api_key = False
    use_ai = with_ai or has_api_key

    for skill in AgentSkill.objects.filter(organization=organization):
        if skill.status != AgentSkill.STATUS_ACTIVE:
            skill.last_run_at = now
            sync_skill_counts(skill)
            continue

        mapped_channel = SCAN_CHANNEL_MAP.get(skill.skill_type, skill.skill_type)
        orchestration_profile = _resolve_profile_for_channel(
            organization=organization,
            channel=mapped_channel,
        )
        if not orchestration_profile:
            continue

        scanner = AGENT_SCANNERS.get(skill.skill_type)
        if scanner:
            created_total += run_skill_scan(
                organization,
                skill,
                with_ai=use_ai,
                orchestration_profile=orchestration_profile,
            )

        skill.last_run_at = now
        sync_skill_counts(skill)

    try:
        AgentActivityLog.objects.create(
            organization=organization,
            event_type="scan_completed",
            actor="system",
            metadata={"tasks_created": created_total},
        )
    except Exception:
        pass

    return created_total


class Command(BaseCommand):
    help = "Run all active property AI agent scanners for every organization."

    def add_arguments(self, parser):
        parser.add_argument(
            "--with-ai",
            action="store_true",
            help="Enhance tasks with AI-generated content",
        )

    def handle(self, *args, **options):
        with_ai = options.get("with_ai", False)
        organizations = Organization.objects.all().order_by("id")
        if not organizations.exists():
            self.stdout.write(self.style.WARNING("No organizations found."))
            return

        total_created = 0
        for organization in organizations:
            created_count = run_organization_scan(organization, with_ai=with_ai)
            total_created += created_count
            self.stdout.write(
                f"Scanned org {organization.id}: created {created_count} new tasks"
            )

        self.stdout.write(
            self.style.SUCCESS(
                f"Agent scans complete. Organizations: {organizations.count()}, "
                f"new tasks: {total_created}"
            )
        )
