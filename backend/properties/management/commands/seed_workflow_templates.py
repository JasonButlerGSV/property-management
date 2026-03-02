from django.core.management.base import BaseCommand, CommandError

from properties.models import Organization, Workflow, WorkflowStep


BUILTIN_WORKFLOWS = [
    {
        "name": "Move-In Workflow",
        "description": (
            "Automated move-in process: verify lease, confirm deposit, schedule inspection, "
            "send welcome packet, and set up recurring rent charges."
        ),
        "channel": "leasing",
        "trigger_type": Workflow.TRIGGER_EVENT,
        "trigger_event_type": "lease.signed",
        "steps": [
            {
                "order": 1,
                "name": "Verify lease is signed",
                "step_type": WorkflowStep.TYPE_CONDITION,
                "condition": {
                    "field": "{{workflow.input.lease_status}}",
                    "operator": "equals",
                    "value": "signed",
                },
            },
            {
                "order": 2,
                "name": "Confirm security deposit received",
                "step_type": WorkflowStep.TYPE_CONDITION,
                "condition": {
                    "field": "{{workflow.input.deposit_status}}",
                    "operator": "equals",
                    "value": "received",
                },
            },
            {
                "order": 3,
                "name": "Schedule move-in inspection",
                "step_type": WorkflowStep.TYPE_ACTION,
                "skill_key": "pm.create_work_order",
                "parameters": {
                    "unit": "{{workflow.input.unit}}",
                    "inspection_type": "move_in",
                },
            },
            {
                "order": 4,
                "name": "Wait 1 day for inspection prep",
                "step_type": WorkflowStep.TYPE_DELAY,
                "delay_hours": 24,
            },
            {
                "order": 5,
                "name": "Send welcome packet",
                "step_type": WorkflowStep.TYPE_ACTION,
                "skill_key": "pm.send_notice",
                "parameters": {
                    "tenant_id": "{{workflow.input.tenant_id}}",
                    "template": "welcome_packet",
                },
            },
            {
                "order": 6,
                "name": "Create recurring rent charge",
                "step_type": WorkflowStep.TYPE_ACTION,
                "skill_key": "pm.generate_rent_charges",
                "parameters": {
                    "tenant_id": "{{workflow.input.tenant_id}}",
                    "amount": "{{workflow.input.rent_amount}}",
                },
            },
        ],
    },
    {
        "name": "Collection Escalation Sequence",
        "description": "Automated collections sequence with escalating urgency and approval gates.",
        "channel": "collections",
        "trigger_type": Workflow.TRIGGER_EVENT,
        "trigger_event_type": "collections.overdue_rent",
        "steps": [
            {
                "order": 1,
                "name": "Send friendly payment reminder",
                "step_type": WorkflowStep.TYPE_ACTION,
                "skill_key": "pm.send_notice",
                "parameters": {
                    "tenant_id": "{{workflow.input.tenant_id}}",
                    "template": "payment_reminder_friendly",
                },
            },
            {
                "order": 2,
                "name": "Wait 3 days",
                "step_type": WorkflowStep.TYPE_DELAY,
                "delay_hours": 72,
            },
            {
                "order": 3,
                "name": "Send formal past-due notice",
                "step_type": WorkflowStep.TYPE_ACTION,
                "skill_key": "pm.send_notice",
                "requires_approval": True,
                "parameters": {
                    "tenant_id": "{{workflow.input.tenant_id}}",
                    "template": "past_due_formal",
                },
            },
            {
                "order": 4,
                "name": "Apply late fee",
                "step_type": WorkflowStep.TYPE_ACTION,
                "skill_key": "pm.apply_late_fee",
                "parameters": {"tenant_id": "{{workflow.input.tenant_id}}"},
            },
            {
                "order": 5,
                "name": "Wait 7 days",
                "step_type": WorkflowStep.TYPE_DELAY,
                "delay_hours": 168,
            },
            {
                "order": 6,
                "name": "Send final notice",
                "step_type": WorkflowStep.TYPE_ACTION,
                "skill_key": "pm.send_notice",
                "requires_approval": True,
                "parameters": {
                    "tenant_id": "{{workflow.input.tenant_id}}",
                    "template": "final_notice",
                },
            },
        ],
    },
    {
        "name": "Lease Renewal Process",
        "description": "Proactive lease renewal with analysis, approval, and follow-up.",
        "channel": "leasing",
        "trigger_type": Workflow.TRIGGER_EVENT,
        "trigger_event_type": "leasing.lease_expiring_soon",
        "steps": [
            {
                "order": 1,
                "name": "Analyze market rent for unit",
                "step_type": WorkflowStep.TYPE_ACTION,
                "skill_key": "lease.request_renewal",
                "parameters": {"unit": "{{workflow.input.unit}}"},
            },
            {
                "order": 2,
                "name": "Generate renewal offer",
                "step_type": WorkflowStep.TYPE_ACTION,
                "skill_key": "lease.offer_renewal",
                "requires_approval": True,
                "parameters": {
                    "tenant_id": "{{workflow.input.tenant_id}}",
                    "template": "renewal_offer",
                },
            },
            {
                "order": 3,
                "name": "Send renewal offer",
                "step_type": WorkflowStep.TYPE_ACTION,
                "skill_key": "send_renewal_offer",
                "parameters": {
                    "tenant_id": "{{workflow.input.tenant_id}}",
                    "template": "renewal_offer_email",
                },
            },
            {
                "order": 4,
                "name": "Wait 5 days for response",
                "step_type": WorkflowStep.TYPE_DELAY,
                "delay_hours": 120,
            },
            {
                "order": 5,
                "name": "Send follow-up reminder",
                "step_type": WorkflowStep.TYPE_ACTION,
                "skill_key": "pm.send_notice",
                "parameters": {
                    "tenant_id": "{{workflow.input.tenant_id}}",
                    "template": "renewal_followup",
                },
            },
        ],
    },
]


class Command(BaseCommand):
    help = "Seed built-in workflow templates."

    def add_arguments(self, parser):
        scope = parser.add_mutually_exclusive_group(required=True)
        scope.add_argument("--org-id", type=int, help="Organization id to seed templates for.")
        scope.add_argument(
            "--all-orgs",
            action="store_true",
            help="Seed templates for every organization.",
        )

    def handle(self, *args, **options):
        organizations = self._resolve_organizations(options)
        for organization in organizations:
            self.stdout.write(f"Seeding workflows for organization: {organization.id} ({organization.name})")
            self._seed_for_organization(organization)

    def _resolve_organizations(self, options):
        if options.get("all_orgs"):
            organizations = list(Organization.objects.all())
            if not organizations:
                raise CommandError("No organizations found.")
            return organizations

        org_id = options.get("org_id")
        organization = Organization.objects.filter(id=org_id).first()
        if not organization:
            raise CommandError(f"Organization '{org_id}' was not found.")
        return [organization]

    def _seed_for_organization(self, organization):
        for workflow_data in BUILTIN_WORKFLOWS:
            step_data_list = workflow_data["steps"]
            defaults = {
                "description": workflow_data["description"],
                "channel": workflow_data["channel"],
                "trigger_type": workflow_data["trigger_type"],
                "trigger_event_type": workflow_data["trigger_event_type"],
                "is_active": True,
            }
            workflow, created = Workflow.objects.update_or_create(
                organization=organization,
                name=workflow_data["name"],
                workflow_type=Workflow.TYPE_TEMPLATE,
                defaults=defaults,
            )

            if created:
                self.stdout.write(f"  Created workflow: {workflow.name}")
            else:
                self.stdout.write(f"  Updated workflow: {workflow.name}")
                workflow.steps.all().delete()

            for step_data in step_data_list:
                WorkflowStep.objects.create(workflow=workflow, **step_data)

            self.stdout.write(f"    -> {len(step_data_list)} steps")
