from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.db import transaction

from properties.models import AgentSkill, AgentTask, Organization


SKILL_DEFINITIONS = [
    {
        "name": "Collections Agent",
        "skill_type": "collections",
        "description": "Track collection activity, late notices, and payment follow-up tasks.",
    },
    {
        "name": "Leasing Agent",
        "skill_type": "leasing",
        "description": "Monitor leasing pipeline, tours, and renewal follow-up tasks.",
    },
    {
        "name": "Maintenance Agent",
        "skill_type": "maintenance",
        "description": "Coordinate maintenance prioritization and vendor assignment tasks.",
    },
    {
        "name": "Bookkeeping Agent",
        "skill_type": "bookkeeping",
        "description": "Handle reconciliation, reporting, and accounting cleanup tasks.",
    },
    {
        "name": "Compliance Agent",
        "skill_type": "compliance",
        "description": "Track regulatory and contract compliance checkpoints.",
    },
    {
        "name": "Marketing Agent",
        "skill_type": "marketing",
        "description": "Drive lead generation, retention messaging, and outreach."
    },
]

TASK_TEMPLATES = [
    {
        "skill_type": "collections",
        "title": "Follow up on overdue rent - Unit 204",
        "description": "Review tenant payment history and send second reminder for past-due rent for Unit 204 before account aging reaches 10 days.",
        "priority": "high",
    },
    {
        "skill_type": "leasing",
        "title": "Lease renewal due in 12 days - Sarah Chen",
        "description": "Draft renewal offer and check for competing market rates before the renewal call window closes.",
        "priority": "high",
    },
    {
        "skill_type": "maintenance",
        "title": "Unassigned maintenance request - HVAC Unit 307",
        "description": "Assign qualified vendor for noisy HVAC complaint in Unit 307 and request ETA from priority vendors.",
        "priority": "medium",
    },
    {
        "skill_type": "maintenance",
        "title": "Water leak triage - Unit 112",
        "description": "Inspect submitted leak report in Unit 112 and confirm whether emergency repair is needed before daily cutoff.",
        "priority": "medium",
    },
    {
        "skill_type": "bookkeeping",
        "title": "Monthly bank reconciliation not started",
        "description": "Begin bank account reconciliation for last month and flag any unreconciled transactions older than two days.",
        "priority": "medium",
    },
    {
        "skill_type": "compliance",
        "title": "Insurance certificate expiring - Apex Plumbing",
        "description": "Validate and request updated insurance certificate before the vendor certification expiry date.",
        "priority": "medium",
    },
    {
        "skill_type": "marketing",
        "title": "Update social campaign - Summer renewal push",
        "description": "Review underperforming campaign metrics for summer renewal messaging and adjust target audience.",
        "priority": "medium",
    },
]


class Command(BaseCommand):
    help = "Seed pending agent tasks for demo/dev usage."

    def handle(self, *args, **options):
        with transaction.atomic():
            organization, admin_user = self._resolve_organization()
            if not organization:
                self.stdout.write(self.style.WARNING("No organization found to seed agent tasks."))
                return

            skills = self._ensure_agent_skills(organization)

            existing_pending_count = AgentTask.objects.filter(
                organization=organization,
                status="pending",
            ).count()
            if existing_pending_count:
                self.stdout.write(
                    self.style.WARNING(
                        f"Skipping seed: {existing_pending_count} pending agent tasks already exist for "
                        f"{organization.name} ({organization.slug})."
                    )
                )
                return

            created_count = 0
            for template in TASK_TEMPLATES:
                skill = skills.get(template["skill_type"])
                if not skill:
                    continue

                AgentTask.objects.create(
                    organization=organization,
                    skill=skill,
                    title=template["title"],
                    description=template["description"],
                    status="pending",
                    priority=template["priority"],
                    source="manual",
                    created_by=admin_user,
                )
                created_count += 1

            self.stdout.write(
                self.style.SUCCESS(
                    f"Seeded {created_count} pending agent tasks for {organization.name} "
                    f"({organization.slug})."
                )
            )

            self.stdout.write(
                f"Skills prepared: {', '.join(sorted(skills.keys()))}"
            )

    def _resolve_organization(self):
        admin_user = User.objects.filter(is_superuser=True).order_by("id").first()
        if admin_user:
            organization = Organization.objects.filter(owner=admin_user).order_by("id").first()
            if organization:
                return organization, admin_user

        organization = Organization.objects.order_by("id").first()
        return organization, admin_user

    def _ensure_agent_skills(self, organization):
        skills = {}
        for payload in SKILL_DEFINITIONS:
            skill, created = AgentSkill.objects.get_or_create(
                organization=organization,
                skill_type=payload["skill_type"],
                defaults={
                    "name": payload["name"],
                    "description": payload["description"],
                    "is_active": True,
                },
            )
            if not created:
                updates = {}
                if skill.name != payload["name"]:
                    updates["name"] = payload["name"]
                if skill.description != payload["description"]:
                    updates["description"] = payload["description"]
                if not skill.is_active:
                    updates["is_active"] = True

                if updates:
                    for field, value in updates.items():
                        setattr(skill, field, value)
                    skill.save(update_fields=list(updates.keys()))

            skills[payload["skill_type"]] = skill

        return skills
