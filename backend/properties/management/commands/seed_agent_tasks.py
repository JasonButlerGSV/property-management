from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from datetime import timedelta

from properties.models import AgentSkill, AgentTask, Organization

PM_SKILL_DEFINITIONS = [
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
        "description": "Drive lead generation, retention messaging, and outreach.",
    },
]

FS_SKILL_DEFINITIONS = [
    {
        "name": "Scheduling Agent",
        "skill_type": "scheduling",
        "description": "Coordinate field scheduling and routing tasks.",
    },
    {
        "name": "Reviews Agent",
        "skill_type": "reviews",
        "description": "Manage review requests, follow-ups, and review outcomes.",
    },
    {
        "name": "Estimates Agent",
        "skill_type": "estimates",
        "description": "Generate, refine, and track estimate workflows.",
    },
    {
        "name": "Marketing Agent",
        "skill_type": "marketing",
        "description": "Drive outreach, campaigns, and retention messaging.",
    },
    {
        "name": "Bookkeeping Agent",
        "skill_type": "bookkeeping",
        "description": "Track bookkeeping cleanup and finance operations.",
    },
    {
        "name": "Customer Follow-up Agent",
        "skill_type": "customer_followup",
        "description": "Follow up on customers and service experiences.",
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

FS_TASK_TEMPLATES = [
    {
        "skill_type": "scheduling",
        "title": "Scheduled 3 jobs for tomorrow",
        "status": "completed",
        "created_offset": timedelta(hours=3),
        "completed_offset": timedelta(hours=2),
        "priority": "medium",
    },
    {
        "skill_type": "reviews",
        "title": "Sent review request to Maple Bakery",
        "status": "completed",
        "created_offset": timedelta(hours=5),
        "completed_offset": timedelta(hours=4),
        "priority": "medium",
    },
    {
        "skill_type": "estimates",
        "title": "Generated estimate for Summit Dental Group — Pipe Replacement",
        "status": "completed",
        "created_offset": timedelta(hours=7),
        "completed_offset": timedelta(hours=6),
        "priority": "medium",
    },
    {
        "skill_type": "scheduling",
        "title": "Auto-assigned AC Tune-Up to demo-fs (nearest available)",
        "status": "completed",
        "created_offset": timedelta(hours=27),
        "completed_offset": timedelta(hours=24),
        "priority": "medium",
    },
    {
        "skill_type": "marketing",
        "title": "Sent campaign: Service Agreement Renewal to 5 customers",
        "status": "completed",
        "created_offset": timedelta(hours=49),
        "completed_offset": timedelta(hours=48),
        "priority": "medium",
    },
    {
        "skill_type": "bookkeeping",
        "title": "Flagged overdue invoice for Ridge Retail Center",
        "status": "completed",
        "created_offset": timedelta(hours=49),
        "completed_offset": timedelta(hours=48),
        "priority": "medium",
    },
    {
        "skill_type": "customer_followup",
        "title": "Created follow-up task for Willow Office Building",
        "status": "completed",
        "created_offset": timedelta(hours=74),
        "completed_offset": timedelta(hours=72),
        "priority": "medium",
    },
    {
        "skill_type": "scheduling",
        "title": "Optimized Wednesday schedule — reduced drive time by 22%",
        "status": "completed",
        "created_offset": timedelta(hours=74),
        "completed_offset": timedelta(hours=73),
        "priority": "medium",
    },
    {
        "skill_type": "reviews",
        "title": "Sent review request to Harbor Boutique Suites",
        "status": "completed",
        "created_offset": timedelta(hours=96 + 1),
        "completed_offset": timedelta(hours=96),
        "priority": "medium",
    },
    {
        "skill_type": "bookkeeping",
        "title": "Auto-categorized 8 expenses from last week",
        "status": "completed",
        "created_offset": timedelta(hours=121),
        "completed_offset": timedelta(hours=120),
        "priority": "medium",
    },
    {
        "skill_type": "scheduling",
        "title": "2 unassigned jobs need scheduling for this week",
        "status": "pending",
        "created_offset": timedelta(hours=18),
        "priority": "high",
    },
    {
        "skill_type": "reviews",
        "title": "15 reviews awaiting response (oldest: 12 days)",
        "status": "pending",
        "created_offset": timedelta(days=1, hours=6),
        "priority": "medium",
    },
    {
        "skill_type": "marketing",
        "title": "1 campaign ready to send: Referral Bonus Program",
        "status": "pending",
        "created_offset": timedelta(days=2),
        "priority": "low",
    },
    {
        "skill_type": "estimates",
        "title": "3 estimates expiring in the next 7 days",
        "status": "pending",
        "created_offset": timedelta(days=4),
        "priority": "medium",
    },
    {
        "skill_type": "bookkeeping",
        "title": "Monthly expense report ready for review",
        "status": "pending",
        "created_offset": timedelta(days=6),
        "priority": "low",
    },
]


class Command(BaseCommand):
    help = "Seed pending agent tasks for demo/dev usage."

    def add_arguments(self, parser):
        parser.add_argument(
            "--vertical",
            type=str,
            default="pm",
            help="Vertical to seed tasks for: pm or fs",
        )

    def handle(self, *args, **options):
        vertical = (options.get("vertical") or "pm").strip().lower()
        if vertical not in {"pm", "fs"}:
            self.stdout.write(
                self.style.ERROR("Invalid --vertical value. Use one of: pm, fs.")
            )
            return

        with transaction.atomic():
            organization, admin_user = self._resolve_organization(vertical=vertical)
            if not organization:
                self.stdout.write(self.style.WARNING("No organization found to seed agent tasks."))
                return

            if vertical == "fs":
                self._seed_fs_tasks(organization, admin_user)
            else:
                self._seed_pm_tasks(organization, admin_user)

    def _resolve_default_organization(self):
        admin_user = User.objects.filter(is_superuser=True).order_by("id").first()
        if admin_user:
            organization = Organization.objects.filter(owner=admin_user).order_by("id").first()
            if organization:
                return organization, admin_user

        organization = Organization.objects.order_by("id").first()
        return organization, admin_user

    def _resolve_organization(self, vertical="pm"):
        if vertical == "fs":
            organization = Organization.objects.filter(slug="premier-plumbing-co").first()
            admin_user = User.objects.filter(is_superuser=True).order_by("id").first()
            if organization:
                return organization, admin_user
            return None, admin_user

        return self._resolve_default_organization()

    def _seed_pm_tasks(self, organization, admin_user):
        skills = self._ensure_agent_skills(organization, PM_SKILL_DEFINITIONS)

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

        created_count = self._create_tasks(
            organization=organization,
            admin_user=admin_user,
            skills=skills,
            task_templates=TASK_TEMPLATES,
            now=timezone.now(),
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded {created_count} pending agent tasks for {organization.name} "
                f"({organization.slug})."
            )
        )

        self.stdout.write(
            f"Skills prepared: {', '.join(sorted(skills.keys()))}"
        )

    def _seed_fs_tasks(self, organization, admin_user):
        deleted_count, _ = AgentTask.objects.filter(
            organization=organization
        ).delete()
        if deleted_count:
            self.stdout.write(
                self.style.WARNING(
                    f"Deleted {deleted_count} existing agent tasks for {organization.name} "
                    f"({organization.slug}) before seeding FS tasks."
                )
            )

        skills = self._ensure_agent_skills(organization, FS_SKILL_DEFINITIONS)
        now = timezone.now()
        created_count = self._create_tasks(
            organization=organization,
            admin_user=admin_user,
            skills=skills,
            task_templates=FS_TASK_TEMPLATES,
            now=now,
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded {created_count} FS agent tasks for {organization.name} "
                f"({organization.slug})."
            )
        )
        self.stdout.write(
            f"Skills prepared: {', '.join(sorted(skills.keys()))}"
        )

    def _create_tasks(self, *, organization, admin_user, skills, task_templates, now):
        created_count = 0
        for template in task_templates:
            skill = skills.get(template["skill_type"])
            if not skill:
                continue

            completed_offset = template.get("completed_offset")
            created_offset = template.get("created_offset")

            completed_at = None
            if completed_offset is not None:
                completed_at = now - completed_offset

            created_at = now - (created_offset or timedelta(seconds=0))

            task_values = {
                "organization": organization,
                "skill": skill,
                "title": template["title"],
                "description": template.get("description", ""),
                "status": template.get("status", "pending"),
                "priority": template.get("priority", "medium"),
                "source": "manual",
                "created_by": admin_user,
                "created_at": created_at,
                "completed_at": completed_at,
            }

            AgentTask.objects.create(**task_values)
            created_count += 1

        return created_count

    def _ensure_agent_skills(self, organization, definitions):
        skills = {}
        for payload in definitions:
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
