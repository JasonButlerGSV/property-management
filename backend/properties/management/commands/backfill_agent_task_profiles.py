from django.core.management.base import BaseCommand

from properties.models import AgentProfile, AgentTask, Organization, WorkflowRun


ACTIONABLE_STATUSES = [
    AgentTask.STATUS_PENDING,
    AgentTask.STATUS_AWAITING_INPUT,
    AgentTask.STATUS_APPROVED,
    AgentTask.STATUS_EXECUTING,
]


CHANNEL_LABELS = {
    "collections": "collections",
    "leasing": "leasing",
    "maintenance": "maintenance",
    "bookkeeping": "bookkeeping",
    "compliance": "compliance",
    "marketing": "marketing",
    "itsm": "itsm",
}


def _normalize_text(value):
    return " ".join(str(value or "").strip().lower().split())


def _normalize_channel(value):
    token = str(value or "").strip().lower()
    mapping = {
        "sales": "leasing",
        "leasing": "leasing",
        "operations": "maintenance",
        "maintenance": "maintenance",
        "finance": "bookkeeping",
        "bookkeeping": "bookkeeping",
        "collections": "collections",
        "hr": "compliance",
        "compliance": "compliance",
        "marketing": "marketing",
        "itsm": "itsm",
    }
    return mapping.get(token, token)


def _infer_channel_from_text(*values):
    text = " ".join(str(value or "").strip().lower() for value in values if value is not None)
    if not text:
        return ""
    if any(token in text for token in ("renewal", "lease", "leasing", "tenant")):
        return "leasing"
    if any(token in text for token in ("collection", "overdue", "late fee", "payment plan", "arrears")):
        return "collections"
    if any(token in text for token in ("bookkeeping", "accounting", "ledger", "reconciliation")):
        return "bookkeeping"
    if any(token in text for token in ("maintenance", "repair", "hvac", "work order")):
        return "maintenance"
    if any(token in text for token in ("compliance", "license", "audit", "regulatory")):
        return "compliance"
    if any(token in text for token in ("marketing", "campaign", "lead", "listing")):
        return "marketing"
    return ""


class Command(BaseCommand):
    help = "Backfill agent_profile on open agent tasks using deterministic attribution."

    def add_arguments(self, parser):
        parser.add_argument(
            "--organization-id",
            type=int,
            default=None,
            help="Restrict backfill to a single organization ID.",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Calculate and print changes without persisting updates.",
        )

    def handle(self, *args, **options):
        organization_id = options.get("organization_id")
        dry_run = bool(options.get("dry_run"))

        org_queryset = Organization.objects.all().order_by("id")
        if organization_id:
            org_queryset = org_queryset.filter(id=organization_id)

        organizations = list(org_queryset)
        if not organizations:
            self.stdout.write(self.style.WARNING("No organizations found for backfill."))
            return

        summary = {
            "scanned": 0,
            "updated": 0,
            "resolved_by_metadata": 0,
            "resolved_by_channel": 0,
            "unresolved": 0,
        }

        for organization in organizations:
            org_result = self._backfill_organization(organization, dry_run=dry_run)
            for key, value in org_result.items():
                summary[key] += value

            self.stdout.write(
                f"[org:{organization.id}] scanned={org_result['scanned']} updated={org_result['updated']} "
                f"metadata={org_result['resolved_by_metadata']} channel={org_result['resolved_by_channel']} "
                f"unresolved={org_result['unresolved']}"
            )

        self.stdout.write(
            self.style.SUCCESS(
                "Backfill complete: "
                f"scanned={summary['scanned']} updated={summary['updated']} "
                f"metadata={summary['resolved_by_metadata']} channel={summary['resolved_by_channel']} "
                f"unresolved={summary['unresolved']} dry_run={dry_run}"
            )
        )

    def _backfill_organization(self, organization, *, dry_run):
        profiles = list(
            AgentProfile.objects.filter(
                organization=organization,
                is_active=True,
            ).order_by("id")
        )
        profile_by_id = {profile.id: profile for profile in profiles}
        profiles_by_channel = {}
        for profile in profiles:
            channel_key = _normalize_channel(profile.channel_key or profile.channel)
            if not channel_key:
                continue
            profiles_by_channel.setdefault(channel_key, []).append(profile)
        workflow_channel_cache = {}

        def _channel_from_workflow_run_id(raw_run_id):
            run_id = str(raw_run_id or "").strip()
            if not run_id:
                return ""
            if run_id in workflow_channel_cache:
                return workflow_channel_cache[run_id]

            workflow_run = (
                WorkflowRun.objects.filter(
                    organization=organization,
                    id=run_id,
                )
                .select_related("workflow")
                .first()
            )
            channel = _normalize_channel(getattr(getattr(workflow_run, "workflow", None), "channel", ""))
            workflow_channel_cache[run_id] = channel
            return channel

        unresolved = 0
        updated = 0
        resolved_by_metadata = 0
        resolved_by_channel = 0

        task_queryset = AgentTask.objects.filter(
            organization=organization,
            status__in=ACTIONABLE_STATUSES,
            agent_profile__isnull=True,
        ).select_related("skill")

        scanned = task_queryset.count()

        for task in task_queryset.iterator():
            metadata = task.metadata if isinstance(task.metadata, dict) else {}
            orchestration = metadata.get("orchestration") if isinstance(metadata.get("orchestration"), dict) else {}

            selected_profile = None
            metadata_profile_id = orchestration.get("agent_profile_id")
            try:
                parsed_profile_id = int(str(metadata_profile_id).strip())
            except (TypeError, ValueError):
                parsed_profile_id = None
            if parsed_profile_id and parsed_profile_id in profile_by_id:
                selected_profile = profile_by_id[parsed_profile_id]

            attribution_reason = "metadata"
            if not selected_profile:
                channel_token = _normalize_channel(getattr(getattr(task, "skill", None), "skill_type", ""))
                if not channel_token:
                    proposed_action = task.proposed_action if isinstance(task.proposed_action, dict) else {}
                    channel_token = _normalize_channel(proposed_action.get("channel"))
                if not channel_token:
                    channel_token = _channel_from_workflow_run_id(metadata.get("workflow_run_id"))
                if not channel_token:
                    channel_token = _infer_channel_from_text(
                        task.title,
                        task.description,
                        metadata.get("workflow_name"),
                        metadata.get("step_name"),
                    )

                candidates = profiles_by_channel.get(channel_token, [])
                if candidates:
                    skill_name_token = _normalize_text(getattr(getattr(task, "skill", None), "name", ""))
                    channel_label = CHANNEL_LABELS.get(channel_token, channel_token)

                    def _score(profile):
                        profile_name_token = _normalize_text(profile.name)
                        if skill_name_token and profile_name_token == skill_name_token:
                            return 0
                        if channel_label and channel_label in profile_name_token:
                            return 1
                        return 2

                    candidates = sorted(candidates, key=lambda profile: (_score(profile), profile.id))
                    selected_profile = candidates[0]
                    attribution_reason = "channel"

            if not selected_profile:
                unresolved += 1
                continue

            if not dry_run:
                next_metadata = dict(metadata) if isinstance(metadata, dict) else {}
                next_orchestration = (
                    dict(next_metadata.get("orchestration"))
                    if isinstance(next_metadata.get("orchestration"), dict)
                    else {}
                )
                next_orchestration["agent_profile_id"] = str(selected_profile.id)
                next_metadata["orchestration"] = next_orchestration

                task.agent_profile = selected_profile
                task.metadata = next_metadata
                task.save(update_fields=["agent_profile", "metadata", "updated_at"])

            updated += 1
            if attribution_reason == "metadata":
                resolved_by_metadata += 1
            else:
                resolved_by_channel += 1

        return {
            "scanned": scanned,
            "updated": updated,
            "resolved_by_metadata": resolved_by_metadata,
            "resolved_by_channel": resolved_by_channel,
            "unresolved": unresolved,
        }
