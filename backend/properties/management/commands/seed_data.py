import random
from collections import Counter, defaultdict, deque
from contextlib import nullcontext
from datetime import date, datetime, timedelta
from decimal import Decimal
from math import ceil

from . import seed_utils
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from properties.utils import seed_chart_of_accounts
from properties.skills_catalog import get_default_skills_for_channel, normalize_agent_profile_skills
from properties.models import (
    AgentProfile,
    AgentTask,
    AccountingCategory,
    BankAccount,
    Document,
    Expense,
    ImportedTransaction,
    ListingSyndication,
    JournalEntry,
    JournalEntryLine,
    LateFeeRule,
    Lease,
    Lead,
    LeadActivity,
    MaintenanceRequest,
    Message,
    Notification,
    Organization,
    Payment,
    Property,
    RentLedgerEntry,
    TransactionImport,
    RentalApplication,
    ScreeningRequest,
    Tenant,
    Vendor,
    Unit,
    UserProfile,
    WorkOrder,
)
from properties.signals import recalculate_lease_balances

AGENT_CHANNEL_SKILL_MAP = {
    "marketing": "marketing",
    "sales": "sales",
    "operations": "operations",
    "finance": "finance",
    "hr": "hr",
    "itsm": "itsm",
    "collections": "finance",
    "leasing": "sales",
    "maintenance": "operations",
    "bookkeeping": "finance",
    "compliance": "hr",
}

AGENT_TASK_CHANNELS = (
    "collections",
    "leasing",
    "maintenance",
    "bookkeeping",
    "compliance",
    "marketing",
)

AGENT_TASK_CHANNEL_ALIASES = {
    "marketing": "marketing",
    "sales": "leasing",
    "leasing": "leasing",
    "operations": "maintenance",
    "maintenance": "maintenance",
    "itsm": "maintenance",
    "finance": "bookkeeping",
    "bookkeeping": "bookkeeping",
    "collections": "collections",
    "hr": "compliance",
    "compliance": "compliance",
}

AGENT_TASK_MIX_WEIGHTS = {
    "balanced": {
        "collections": 1.0,
        "leasing": 1.0,
        "maintenance": 1.0,
        "bookkeeping": 1.0,
        "compliance": 1.0,
        "marketing": 1.0,
    },
    "ops_weighted": {
        "collections": 1.2,
        "leasing": 0.9,
        "maintenance": 1.8,
        "bookkeeping": 1.4,
        "compliance": 1.5,
        "marketing": 0.8,
    },
    "marketing_weighted": {
        "collections": 1.0,
        "leasing": 1.2,
        "maintenance": 0.9,
        "bookkeeping": 0.8,
        "compliance": 0.9,
        "marketing": 2.4,
    },
}

STOCK_PROPERTY_PHOTOS = [
    "https://images.unsplash.com/photo-1568605114967-8130f3a36994?w=800&q=80",
    "https://images.unsplash.com/photo-1570129477492-45c003edd2be?w=800&q=80",
    "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?w=800&q=80",
    "https://images.unsplash.com/photo-1583608205776-bfd35f0d9f83?w=800&q=80",
    "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?w=800&q=80",
    "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?w=800&q=80",
    "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=800&q=80",
    "https://images.unsplash.com/photo-1605276374104-dee2a0ed3cd6?w=800&q=80",
]


class Command(BaseCommand):
    help = "Populate Onyx PM with realistic demo data."

    def add_arguments(self, parser):
        parser.add_argument(
            "--username",
            type=str,
            help="Seed data into the organization owned/used by this user.",
            default=None,
        )
        parser.add_argument(
            "--append",
            action="store_true",
            help="Append generated data instead of clearing existing demo data.",
        )
        parser.add_argument(
            "--seed",
            type=int,
            default=seed_utils.DEFAULT_SEED,
            help="Deterministic random seed for repeatable demo data.",
        )
        parser.add_argument(
            "--scale",
            type=str,
            default="standard",
            choices=sorted(seed_utils.DEMO_PRESETS.keys()),
            help="Demo scale preset.",
        )
        parser.add_argument(
            "--years",
            type=int,
            help="Transaction history year depth.",
        )
        parser.add_argument(
            "--start-year",
            type=int,
            help="Transaction and ledger history start year.",
        )
        parser.add_argument(
            "--end-year",
            type=int,
            help="Transaction and ledger history end year.",
        )
        parser.add_argument(
            "--properties",
            type=int,
            help="Target number of properties for seed generation.",
        )
        parser.add_argument(
            "--units-per-property",
            type=int,
            help="Units per property (or average when combined with scaling).",
        )
        parser.add_argument(
            "--tenant-multiplier",
            type=float,
            help="Tenant-count multiplier.",
        )
        parser.add_argument(
            "--lead-count",
            type=int,
            help="Number of leads to generate.",
        )
        parser.add_argument(
            "--application-count",
            type=int,
            help="Number of rental applications to generate.",
        )
        parser.add_argument(
            "--message-thread-count",
            type=int,
            help="Number of message threads to create.",
        )
        parser.add_argument(
            "--message-per-thread",
            type=int,
            help="Messages per thread for generated tenants conversations.",
        )
        parser.add_argument(
            "--message-per-thread-min",
            type=int,
            help="Minimum messages per thread when --message-per-thread is omitted.",
        )
        parser.add_argument(
            "--message-per-thread-max",
            type=int,
            help="Maximum messages per thread when --message-per-thread is omitted.",
        )
        parser.add_argument(
            "--conversion-rate",
            type=float,
            default=0.4,
            help="Target percent of generated leads converted to applications.",
        )
        parser.add_argument(
            "--maintenance-request-count",
            type=int,
            help="Maintenance requests to generate.",
        )
        parser.add_argument(
            "--payment-month-count",
            type=int,
            help="Max months of payment activity per lease.",
        )
        parser.add_argument(
            "--agent-task-total",
            type=int,
            help="Target count of scanner-seeded command-center tasks.",
        )
        parser.add_argument(
            "--agent-task-mix",
            type=str,
            choices=["balanced", "ops_weighted", "marketing_weighted"],
            help="Channel mix profile for scanner-seeded command-center tasks.",
        )
        parser.add_argument(
            "--agent-task-min-per-channel",
            type=int,
            help="Minimum scanner task count per channel when available.",
        )
        parser.add_argument(
            "--atomic",
            action="store_true",
            help="Wrap the full seed run in a single database transaction.",
        )

    def handle(self, *args, **options):
        options = {**options}
        options["append"] = bool(options.get("append", False))
        profile = seed_utils.build_demo_profile(options)
        random.seed(profile["seed"])
        today = timezone.now().date()
        target_username = options.get("username")
        target_start_year, target_end_year = profile["start_year"], profile["end_year"]
        use_atomic = bool(options.get("atomic")) or profile.get("scale") != "heavy"
        message_per_thread = options.get("message_per_thread")
        conversion_rate = options.get("conversion_rate", 0.4)
        conversion_rate = max(0.0, min(1.0, float(conversion_rate)))
        if message_per_thread is None:
            message_per_thread = profile.get("message_per_thread")
        if message_per_thread is None:
            message_per_thread = random.randint(
                profile.get("message_per_thread_min", 3),
                profile.get("message_per_thread_max", 6),
            )
        if not message_per_thread:
            message_per_thread = 1
        target_tenant_count = None
        agent_task_total = max(0, int(profile.get("agent_task_total") or 0))
        agent_task_mix = str(profile.get("agent_task_mix") or "balanced").strip().lower()
        if agent_task_mix not in AGENT_TASK_MIX_WEIGHTS:
            agent_task_mix = "balanced"
        agent_task_min_per_channel = max(
            0,
            int(profile.get("agent_task_min_per_channel") or 0),
        )

        if not use_atomic:
            self.stdout.write(
                self.style.WARNING(
                    "Running seed_data without outer transaction for large-volume stability."
                )
            )
        transaction_context = transaction.atomic() if use_atomic else nullcontext()
        with transaction_context:
            actor, organization = self._resolve_seed_target(target_username)
            self.stdout.write(
                f"Using seed actor: {actor.username} ({actor.email})"
            )
            self.stdout.write(
                f"Using seed organization: {organization.name} ({organization.slug})"
            )

            self.stdout.write(self.style.NOTICE(seed_utils.format_profile_summary(profile)))
            if not profile.get("append"):
                self.stdout.write("Clearing existing demo data (keeping superusers)...")
                self._clear_existing_data(organization)

            properties = self._create_properties(
                organization,
                target_count=profile["properties"],
            )
            self.stdout.write(self.style.SUCCESS(f"Created {len(properties)} properties"))

            units = self._create_units(
                properties,
                organization,
                units_per_property=profile.get("units_per_property", 4),
            )
            occupied_units = [u for u in units if not u.is_available]
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(units)} units ({len(occupied_units)} occupied)"
                )
            )

            if profile.get("tenant_multiplier") is not None:
                target_tenant_count = max(
                    12,
                    int(round(len(units) * float(profile.get("tenant_multiplier", 1.0)))),
                )

            tenants = self._create_tenants(
                organization,
                target_count=target_tenant_count,
            )
            self.stdout.write(self.style.SUCCESS(f"Created {len(tenants)} tenants"))

            tenant_users = self._create_tenant_users(tenants, organization)
            self.stdout.write(self.style.SUCCESS(f"Created {len(tenant_users)} tenant users"))

            leases = self._create_leases(occupied_units, tenants, today, organization)
            active_leases = [lease for lease in leases if lease.is_active]
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(leases)} leases ({len(active_leases)} active)"
                )
            )

            self._create_late_fee_rules(properties, organization)
            self.stdout.write(self.style.SUCCESS("Created late fee rules for organization"))

            payments = self._create_payments(
                leases,
                today,
                organization,
                month_count=profile.get("payment_month_count"),
                start_year=target_start_year,
                end_year=target_end_year,
            )
            completed_payments = [p for p in payments if p.status == Payment.STATUS_COMPLETED]
            failed_payments = [p for p in payments if p.status == Payment.STATUS_FAILED]
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(payments)} payments ({len(completed_payments)} completed, "
                    f"{len(failed_payments)} failed)"
                )
            )

            maintenance_requests = self._create_maintenance_requests(
                units,
                leases,
                tenants,
                organization,
                today,
                request_count=profile["maintenance_request_count"],
                start_year=target_start_year,
                end_year=target_end_year,
            )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(maintenance_requests)} maintenance requests"
                )
            )
            generated_work_orders = self._create_work_orders_from_requests(
                maintenance_requests,
                organization=organization,
                actor=actor,
            )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(generated_work_orders)} work orders from maintenance requests"
                )
            )

            charge_count, late_fee_count = self._create_rent_ledger_entries(
                active_leases,
                today,
                organization,
                start_year=target_start_year,
                end_year=target_end_year,
            )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {charge_count} charge entries and {late_fee_count} late fee entries"
                )
            )

            documents = self._create_documents(
                actor, properties, units, tenants, leases, organization
            )
            self.stdout.write(self.style.SUCCESS(f"Created {len(documents)} documents"))

            expenses = self._create_expenses(
                actor, properties, units, documents, organization, today
            )
            self.stdout.write(self.style.SUCCESS(f"Created {len(expenses)} expenses"))

            screenings = self._create_screenings(actor, tenants, organization)
            self.stdout.write(self.style.SUCCESS(f"Created {len(screenings)} screening requests"))

            notifications = self._create_notifications(
                actor, tenant_users, leases, organization, today
            )
            self.stdout.write(
                self.style.SUCCESS(f"Created {len(notifications)} notifications")
            )

            rental_applications = self._create_rental_applications(
                units,
                organization,
                actor,
                target_count=profile["application_count"],
            )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(rental_applications)} rental applications"
                )
            )

            leads = self._create_leads(
                properties,
                units,
                organization,
                today,
                actor=actor,
                target_count=profile["lead_count"],
                applications=rental_applications,
                conversion_rate=conversion_rate,
            )
            self.stdout.write(self.style.SUCCESS(f"Created {len(leads)} leads"))

            work_orders = list(
                WorkOrder.objects.filter(organization=organization)
                .select_related("property", "unit", "vendor", "assigned_to")
                .order_by("-id")[: max(12, profile.get("work_order_count", 30))]
            )
            messages = self._create_messages(
                actor,
                tenant_users,
                tenants,
                organization,
                today,
                applications=rental_applications,
                leads=leads,
                maintenance_requests=maintenance_requests,
                lease_samples=active_leases,
                thread_count=profile.get("message_thread_count"),
                message_per_thread=message_per_thread,
                work_orders=work_orders,
            )
            self.stdout.write(self.style.SUCCESS(f"Created {len(messages)} messages"))

            accounting_entries = self._create_accounting_journal_entries(
                actor, organization, properties, today
            )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(accounting_entries)} accounting journal entries"
                )
            )

            syndication_entries = self._create_syndication_listings(units, organization)
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(syndication_entries)} syndication listings"
                )
            )

            imported_transactions = self._create_bank_import_seed_data(
                actor, organization, properties, units, today
            )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Seeded {len(imported_transactions)} imported bank transactions"
                )
            )

            from properties.agent_scanner import AgentScanner
            from properties.agent_utils import ensure_agent_skills
            from properties.agent_views import _persist_scanned_tasks

            created_skills = ensure_agent_skills(organization)
            self.stdout.write(
                self.style.SUCCESS(
                    f"Ensured 6 agent skills ({len(created_skills)} created)"
                )
            )

            from properties.models import AgentProfile

            default_agents = [
                {
                    "name": "Marketing Agent",
                    "channel": "marketing",
                    "icon_color": "#7c3aed",
                    "description": "Track outreach, campaign and promotion tasks.",
                    "ai_enhanced": False,
                },
                {
                    "name": "Leasing Agent",
                    "channel": "sales",
                    "icon_color": "#7c3aed",
                    "description": "Review lease changes and tenant onboarding tasks.",
                    "ai_enhanced": True,
                },
                {
                    "name": "Compliance Agent",
                    "channel": "hr",
                    "icon_color": "#7c3aed",
                    "description": "Monitor compliance checks and required updates.",
                    "ai_enhanced": False,
                },
                {
                    "name": "Maintenance Agent",
                    "channel": "operations",
                    "icon_color": "#7c3aed",
                    "description": "Prioritize maintenance requests and repairs.",
                    "ai_enhanced": False,
                },
                {
                    "name": "Bookkeeping Agent",
                    "channel": "finance",
                    "icon_color": "#7c3aed",
                    "description": "Review bookkeeping and ledger completion tasks.",
                    "ai_enhanced": False,
                },
                {
                    "name": "Collections Agent",
                    "channel": "finance",
                    "icon_color": "#7c3aed",
                    "description": "Review late payment follow ups and collection flow.",
                    "ai_enhanced": True,
                },
            ]

            agent_profile_count = 0
            for agent_data in default_agents:
                skill_channel = AGENT_CHANNEL_SKILL_MAP.get(
                    agent_data["channel"],
                    agent_data["channel"],
                )
                default_skills = get_default_skills_for_channel(skill_channel)
                _, created = AgentProfile.objects.get_or_create(
                    organization=organization,
                    name=agent_data["name"],
                    defaults={
                        "channel": agent_data["channel"],
                        "description": agent_data["description"],
                        "icon_color": agent_data["icon_color"],
                        "skills": default_skills,
                        "scan_interval": "1hour",
                        "is_active": True,
                        "is_default": True,
                        "ai_enhanced": bool(agent_data.get("ai_enhanced", False)),
                    },
                )
                if created:
                    agent_profile_count += 1

            self._backfill_agent_profile_skills(organization)
            self.stdout.write(
                f"Ensured 6 default agent profiles ({agent_profile_count} created)"
            )

            deleted_tasks = AgentTask.objects.filter(organization=organization).delete()[0]
            self.stdout.write(
                self.style.SUCCESS(
                    f"Cleared {deleted_tasks} existing agent tasks for clean reseed"
                )
            )

            curated_tasks = self._create_curated_agent_tasks(organization, actor)
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(curated_tasks)} curated command center tasks"
                )
            )

            scanned_tasks = AgentScanner(organization).scan_all()
            normalized_scanned_tasks = []
            for task_data in scanned_tasks:
                normalized_task = self._normalize_task_channel(task_data)
                if normalized_task:
                    normalized_scanned_tasks.append(normalized_task)

            pre_rebalance_counts = self._channel_counts_for_tasks(normalized_scanned_tasks)
            self.stdout.write(
                "Scanner channel distribution (pre-rebalance): "
                f"{self._format_channel_counts(pre_rebalance_counts)}"
            )

            rebalanced_scanned_tasks, deficits = self._rebalance_scanned_tasks(
                normalized_scanned_tasks,
                total=agent_task_total,
                mix=agent_task_mix,
                min_per_channel=agent_task_min_per_channel,
            )
            post_rebalance_counts = self._channel_counts_for_tasks(rebalanced_scanned_tasks)
            self.stdout.write(
                "Scanner channel distribution (post-rebalance): "
                f"{self._format_channel_counts(post_rebalance_counts)}"
            )
            if deficits:
                deficit_summary = ", ".join(
                    f"{channel}:{shortfall}"
                    for channel, shortfall in deficits.items()
                    if shortfall > 0
                )
                if deficit_summary:
                    self.stdout.write(
                        self.style.WARNING(
                            "Scanner channel minimum shortfalls: "
                            f"{deficit_summary}"
                        )
                    )

            interleaved_scanned_tasks = self._interleave_tasks_by_channel(rebalanced_scanned_tasks)
            persisted_tasks = _persist_scanned_tasks(
                organization,
                actor,
                interleaved_scanned_tasks,
            )
            self._stagger_agent_task_timestamps(persisted_tasks)
            persisted_counts = self._channel_counts_for_tasks(persisted_tasks)
            self.stdout.write(
                self.style.SUCCESS(
                    f"Scanned {len(scanned_tasks)} tasks, selected {len(interleaved_scanned_tasks)}, "
                    f"persisted {len(persisted_tasks)} new tasks | "
                    f"channels: {self._format_channel_counts(persisted_counts)}"
                )
            )
            self._write_agent_task_status_summary(organization)

        # Ensure demo-pm user points to the seed organization
        from django.contrib.auth.models import User as AuthUser
        demo_pm_user = AuthUser.objects.filter(username="demo-pm").first()
        if demo_pm_user:
            demo_pm_profile = UserProfile.objects.filter(user=demo_pm_user).first()
            if demo_pm_profile and demo_pm_profile.organization_id != organization.id:
                demo_pm_profile.organization = organization
                demo_pm_profile.save(update_fields=["organization"])
                self.stdout.write(f"Moved demo-pm to {organization.name}")

        if not organization.onboarding_completed:
            organization.onboarding_completed = True
            organization.save(update_fields=["onboarding_completed"])

        self.stdout.write(self.style.SUCCESS("Seed complete. Run with: python manage.py seed_data"))

    def _clear_existing_data(self, organization):
        if not organization:
            return

        Message.objects.filter(organization=organization).delete()
        Notification.objects.filter(organization=organization).delete()
        WorkOrder.objects.filter(
            organization=organization,
            vendor_notes__icontains="Generated from seeded maintenance request context.",
        ).delete()
        Lead.objects.filter(organization=organization).delete()
        RentLedgerEntry.objects.filter(organization=organization).delete()
        Expense.objects.filter(organization=organization).delete()
        LateFeeRule.objects.filter(organization=organization).delete()
        ScreeningRequest.objects.filter(organization=organization).delete()
        Document.objects.filter(organization=organization).delete()
        Payment.objects.filter(organization=organization).delete()
        MaintenanceRequest.objects.filter(organization=organization).delete()
        Lease.objects.filter(organization=organization).delete()
        ListingSyndication.objects.filter(organization=organization).delete()
        JournalEntry.objects.filter(organization=organization).delete()
        JournalEntryLine.objects.filter(organization=organization).delete()
        TransactionImport.objects.filter(organization=organization).delete()
        ImportedTransaction.objects.filter(organization=organization).delete()
        BankAccount.objects.filter(organization=organization).delete()
        Unit.objects.filter(organization=organization).delete()
        Property.objects.filter(organization=organization).delete()
        Tenant.objects.filter(organization=organization).delete()
        UserProfile.objects.filter(
            organization=organization
        ).exclude(user__is_superuser=True).delete()
        User.objects.filter(
            profile__organization=organization,
            is_superuser=False,
        ).delete()

    def _backfill_agent_profile_skills(self, organization):
        from properties.models import AgentProfile

        if not organization:
            return 0, 0

        updated_profiles = 0
        unchanged_profiles = 0
        for profile in AgentProfile.objects.filter(organization=organization):
            next_skills = normalize_agent_profile_skills(
                profile.skills or [],
                channel=profile.channel,
            )
            if list(next_skills) != list(profile.skills or []):
                profile.skills = next_skills
                profile.save(update_fields=["skills"])
                updated_profiles += 1
            else:
                unchanged_profiles += 1
        return updated_profiles, unchanged_profiles

    def _resolve_seed_target(self, username):
        if not username:
            return self._ensure_seed_admin_and_org()

        user = User.objects.filter(username=username).first()
        if not user:
            raise CommandError(f"User '{username}' not found.")

        profile = getattr(user, "profile", None)
        if not profile or not profile.organization:
            raise CommandError(
                f"User '{username}' does not belong to an organization."
            )

        self.stdout.write(
            f"Resolved seed target from --username: {user.username}"
        )
        return user, profile.organization

    def _ensure_seed_admin_and_org(self):
        admin = User.objects.filter(is_superuser=True).order_by("id").first()
        if not admin:
            admin = User.objects.create_superuser(
                username="admin",
                email="admin@onyx-pm.com",
                password="Admin2026!",
                first_name="Onyx",
                last_name="Admin",
            )
        profile, _ = UserProfile.objects.get_or_create(
            user=admin,
            defaults={
                "role": UserProfile.ROLE_ADMIN,
                "is_org_admin": True,
            },
        )
        profile.role = UserProfile.ROLE_ADMIN
        profile.is_org_admin = True
        profile.tenant = None
        profile.save(update_fields=["role", "is_org_admin", "tenant"])

        organization = Organization.objects.filter(
            owner=admin,
            name="Onyx Properties",
        ).first()
        if not organization:
            organization = Organization.objects.filter(
                name="Demo Properties",
                owner=admin,
            ).first()
        if not organization:
            organization = Organization.objects.create(
                name="Demo Properties",
                owner=admin,
            )
        organization.owner = admin
        organization.save(update_fields=["owner"])

        profile.organization = organization
        profile.save(update_fields=["organization"])
        return admin, organization

    def _write_agent_task_status_summary(self, organization):
        tracked_statuses = [
            "pending",
            "awaiting_input",
            "approved",
            "executing",
            "completed",
            "dismissed",
            "failed",
            "auto_resolved",
        ]
        counts = {
            status: AgentTask.objects.filter(
                organization=organization,
                status=status,
            ).count()
            for status in tracked_statuses
        }
        total = sum(counts.values())
        summary = ", ".join(f"{status}={counts[status]}" for status in tracked_statuses)
        self.stdout.write(
            f"Agent task status counts ({organization.slug}): total={total} | {summary}"
        )

    def _create_curated_agent_tasks(self, organization, actor):
        skill_by_name = {skill.name: skill for skill in organization.agent_skills.all()}
        active_profiles = list(
            AgentProfile.objects.filter(
                organization=organization,
                is_active=True,
            ).order_by("id")
        )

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

        profile_by_name = {_normalize_text(profile.name): profile for profile in active_profiles}
        profile_by_channel = {}
        for profile in active_profiles:
            channel_key = _normalize_channel(profile.channel_key or profile.channel)
            if channel_key and channel_key not in profile_by_channel:
                profile_by_channel[channel_key] = profile

        base_created_at = timezone.now()
        AgentTask.objects.filter(
            organization=organization,
            proposed_action__action="curated_demo_task",
        ).delete()

        curated_task_seed = [
            {
                "skill_name": "Collections Agent",
                "priority": "high",
                "title": "Overdue rent — Sarah Chen, Maple Ridge Unit 102 ($2,400 past due 15 days)",
                "description": (
                    "Tenant has missed February rent payment. Last payment received Jan 3. No "
                    "communication from tenant. Lease is active through September 2026."
                ),
                "channel": "collections",
                "suggested_actions": [
                    {"label": "Send Late Notice", "action": "send_notice"},
                    {"label": "Apply Late Fee", "action": "apply_late_fee"},
                ],
            },
            {
                "skill_name": "Maintenance Agent",
                "priority": "high",
                "title": "Urgent: Water heater failure — Sunset Villas Unit 203",
                "description": (
                    "Tenant reported no hot water since yesterday evening. Emergency maintenance "
                    "required. Unit has 2 occupants including a child under 5."
                ),
                "channel": "maintenance",
                "suggested_actions": [
                    {"label": "Assign Vendor", "action": "assign_vendor"},
                    {"label": "Message Tenant", "action": "send_message"},
                ],
            },
            {
                "skill_name": "Leasing Agent",
                "priority": "high",
                "title": "Lease expiring in 12 days — Harbor View Unit 101 (James Wilson)",
                "description": (
                    "Current lease expires March 3, 2026. Tenant has been in unit 14 months with "
                    "perfect payment history. Market rent for comparable units is $50 higher."
                ),
                "channel": "leasing",
                "suggested_actions": [
                    {"label": "Send Renewal Offer", "action": "send_renewal_offer"},
                    {"label": "Send Message", "action": "send_message"},
                ],
            },
            {
                "skill_name": "Leasing Agent",
                "priority": "medium",
                "title": "Application ready for review — Emily Torres for Oak Park Unit 202",
                "description": (
                    "Applicant submitted full application. Credit score 740, income $6,200/mo "
                    "(3.1x rent), clean background. Employment verified at TechCorp for 3 years. "
                    "Previous landlord reference positive."
                ),
                "channel": "leasing",
                "status": "awaiting_input",
                "suggested_actions": [
                    {"label": "Approve Application", "action": "approve_application"},
                    {"label": "Send Message", "action": "send_message"},
                ],
            },
            {
                "skill_name": "Marketing Agent",
                "priority": "medium",
                "title": "Listing draft ready — Riverside Apartments Unit 105 (2BR/1BA)",
                "description": (
                    "Unit has been vacant 8 days. AI-generated listing description ready for "
                    "review. Suggested rent $1,450/mo based on comparable units. Professional "
                    "photos uploaded. Ready to publish to listing page."
                ),
                "channel": "marketing",
                "suggested_actions": [
                    {"label": "Get Vacancy Rate", "action": "get_vacancy_rate"},
                    {"label": "Email Prospects", "action": "email_tenants"},
                ],
            },
            {
                "skill_name": "Collections Agent",
                "priority": "medium",
                "title": "Payment retry needed — Mike Johnson, Maple Ridge Unit 102 (card declined)",
                "description": (
                    "Automatic payment of $1,850 failed on Feb 15. Card on file ending 4242 "
                    "declined — insufficient funds. First failed payment for this tenant."
                ),
                "channel": "collections",
                "suggested_actions": [
                    {"label": "Send Payment Reminder", "action": "send_notice"},
                    {"label": "Record Manual Payment", "action": "record_payment"},
                ],
            },
            {
                "skill_name": "Bookkeeping Agent",
                "priority": "medium",
                "title": "February revenue summary — $47,850 collected across 8 properties",
                "description": (
                    "22 of 22 active leases billed. 19 payments received on time, 3 outstanding. "
                    "Total receivable: $5,250. Net operating income up 4% vs January."
                ),
                "channel": "bookkeeping",
                "suggested_actions": [
                    {"label": "View Revenue Report", "action": "get_revenue_summary"},
                    {"label": "Generate March Charges", "action": "generate_rent_charges"},
                ],
            },
            {
                "skill_name": "Marketing Agent",
                "priority": "medium",
                "title": "Lead follow-up overdue — Madison Diaz (toured Oak Park 6 days ago)",
                "description": (
                    "Prospect toured Oak Park Townhomes Unit 103 on Feb 13. Expressed strong "
                    "interest in 2BR units. No follow-up sent yet. Lead source: Zillow."
                ),
                "channel": "marketing",
                "suggested_actions": [
                    {"label": "Send Follow-up Email", "action": "email_tenants"},
                    {"label": "Send Message", "action": "send_message"},
                ],
            },
            {
                "skill_name": "Compliance Agent",
                "priority": "medium",
                "title": "4 active leases missing signed documents",
                "description": (
                    "Units at Riverside Apartments (101, 102) and Oak Park Townhomes (101, 104) "
                    "have active leases but no uploaded signed lease document. Required for "
                    "compliance records."
                ),
                "channel": "compliance",
                "status": "awaiting_input",
                "suggested_actions": [
                    {"label": "View Property Summary", "action": "get_property_summary"},
                ],
            },
            {
                "skill_name": "Maintenance Agent",
                "priority": "low",
                "title": "Scheduled inspection due — Harbor View Residences (annual)",
                "description": (
                    "Annual property inspection for Harbor View Residences is due by end of "
                    "February. Last inspection completed February 2025. 4 units to inspect."
                ),
                "channel": "maintenance",
                "suggested_actions": [
                    {"label": "Send Message to Tenants", "action": "send_message"},
                ],
            },
        ]

        created_tasks = []
        for idx, payload in enumerate(curated_task_seed):
            task_profile = profile_by_name.get(_normalize_text(payload["skill_name"]))
            if not task_profile:
                task_profile = profile_by_channel.get(_normalize_channel(payload.get("channel")))

            task = AgentTask.objects.create(
                organization=organization,
                skill=skill_by_name.get(payload["skill_name"]),
                title=payload["title"],
                description=payload["description"],
                status=payload.get("status", "pending"),
                priority=payload["priority"],
                proposed_action={
                    "channel": payload["channel"],
                    "action": "curated_demo_task",
                },
                suggested_actions=payload["suggested_actions"],
                created_by=actor,
                source="manual",
                agent_profile=task_profile,
            )
            created_at = base_created_at + timedelta(
                seconds=(len(curated_task_seed) - idx)
            )
            AgentTask.objects.filter(id=task.id).update(created_at=created_at)
            task.created_at = created_at
            created_tasks.append(task)

        return created_tasks

    def _create_properties(self, organization, target_count=None):
        property_seed = [
            {
                "name": "Riverside Apartments",
                "address_line1": "1824 Riverside Drive",
                "city": "Knoxville",
                "state": "TN",
                "zip_code": "37915",
                "property_type": Property.PROPERTY_TYPE_MULTIFAMILY,
                "year_built": 1998,
                "lot_size_sqft": 21000,
                "total_building_sqft": 16800,
                "stories": 4,
                "parking_spaces": 44,
                "amenities": ["Pool", "Clubhouse", "Fitness Center", "In-unit Laundry", "On-site Management", "Pet Friendly"],
                "owner_name": "Demo Properties LLC",
                "owner_entity_type": Property.OWNER_ENTITY_TYPE_LLC,
                "owner_email": "leasing@demoproperties.com",
                "owner_phone": "(865) 555-0110",
                "management_fee_pct": self._money("8.00"),
                "management_start_date": date(2022, 2, 1),
                "management_end_date": None,
                "insurance_provider": "State Farm",
                "insurance_policy_number": "DP-SF-2401",
                "insurance_expiration": date(2026, 12, 31),
                "insurance_coverage_amount": self._money("1000000.00"),
                "insurance_annual_premium": self._money("13250.00"),
                "tax_parcel_number": "TNS-RIVER-1209",
                "tax_assessed_value": self._money("4250000.00"),
                "tax_annual_amount": self._money("28400.00"),
                "utilities_config": {
                    "water": "landlord",
                    "electric": "tenant",
                    "gas": "tenant",
                    "trash": "landlord",
                    "internet": "tenant",
                },
                "internal_notes": "Strong renter demand and near public transit.",
            },
            {
                "name": "Oak Park Townhomes",
                "address_line1": "7412 Oak Park Lane",
                "city": "Knoxville",
                "state": "TN",
                "zip_code": "37919",
                "property_type": Property.PROPERTY_TYPE_MULTIFAMILY,
                "year_built": 2012,
                "lot_size_sqft": 11800,
                "total_building_sqft": 9800,
                "stories": 3,
                "parking_spaces": 26,
                "amenities": ["Balcony", "Clubhouse", "Business Center", "Courtyard", "Pet Friendly"],
                "owner_name": "Demo Properties LLC",
                "owner_entity_type": Property.OWNER_ENTITY_TYPE_LLC,
                "owner_email": "leasing@demoproperties.com",
                "owner_phone": "(865) 555-0110",
                "management_fee_pct": self._money("8.00"),
                "management_start_date": date(2023, 1, 1),
                "management_end_date": None,
                "insurance_provider": "State Farm",
                "insurance_policy_number": "DP-SF-2418",
                "insurance_expiration": date(2026, 11, 15),
                "insurance_coverage_amount": self._money("1000000.00"),
                "insurance_annual_premium": self._money("11800.00"),
                "tax_parcel_number": "TNS-OAKPARK-2232",
                "tax_assessed_value": self._money("3600000.00"),
                "tax_annual_amount": self._money("24800.00"),
                "utilities_config": {
                    "water": "tenant",
                    "electric": "tenant",
                    "gas": "tenant",
                    "trash": "landlord",
                    "internet": "tenant",
                },
                "internal_notes": "Owner prefers strict late fee enforcement.",
            },
            {
                "name": "Commerce Plaza",
                "address_line1": "500 Clinch Avenue",
                "city": "Knoxville",
                "state": "TN",
                "zip_code": "37902",
                "property_type": Property.PROPERTY_TYPE_COMMERCIAL,
                "year_built": 1995,
                "lot_size_sqft": 36000,
                "total_building_sqft": 54000,
                "stories": 5,
                "parking_spaces": 72,
                "amenities": ["Loading Dock", "24/7 Access", "Security", "Conference Room", "HVAC Service"],
                "owner_name": "Demo Properties LLC",
                "owner_entity_type": Property.OWNER_ENTITY_TYPE_LLC,
                "owner_email": "leasing@demoproperties.com",
                "owner_phone": "(865) 555-0110",
                "management_fee_pct": self._money("8.00"),
                "management_start_date": date(2021, 9, 1),
                "management_end_date": None,
                "insurance_provider": "State Farm",
                "insurance_policy_number": "DP-COM-3115",
                "insurance_expiration": date(2027, 4, 1),
                "insurance_coverage_amount": self._money("1000000.00"),
                "insurance_annual_premium": self._money("19100.00"),
                "tax_parcel_number": "TNS-COMM-1100",
                "tax_assessed_value": self._money("9800000.00"),
                "tax_annual_amount": self._money("69000.00"),
                "utilities_config": {
                    "water": "landlord",
                    "electric": "tenant",
                    "gas": "tenant",
                    "trash": "tenant",
                    "internet": "tenant",
                },
                "internal_notes": "Mixed-use commercial with strong tenant retention.",
            },
            {
                "name": "Maple Ridge Condos",
                "address_line1": "3906 Maple Ridge Way",
                "city": "Knoxville",
                "state": "TN",
                "zip_code": "37921",
                "property_type": Property.PROPERTY_TYPE_HOA_CONDO,
                "year_built": 2008,
                "lot_size_sqft": 6200,
                "total_building_sqft": 4200,
                "stories": 3,
                "parking_spaces": 22,
                "amenities": ["Rooftop Deck", "Elevator", "Laundry Room", "Package Room", "Gated Entry"],
                "owner_name": "Demo Properties LLC",
                "owner_entity_type": Property.OWNER_ENTITY_TYPE_LLC,
                "owner_email": "leasing@demoproperties.com",
                "owner_phone": "(865) 555-0110",
                "management_fee_pct": self._money("8.00"),
                "management_start_date": date(2022, 7, 15),
                "management_end_date": None,
                "insurance_provider": "State Farm",
                "insurance_policy_number": "DP-CONDO-4424",
                "insurance_expiration": date(2026, 5, 30),
                "insurance_coverage_amount": self._money("1000000.00"),
                "insurance_annual_premium": self._money("9800.00"),
                "tax_parcel_number": "TNS-MAPLE-3345",
                "tax_assessed_value": self._money("2850000.00"),
                "tax_annual_amount": self._money("22500.00"),
                "utilities_config": {
                    "water": "landlord",
                    "electric": "tenant",
                    "gas": "tenant",
                    "trash": "landlord",
                    "internet": "tenant",
                },
                "internal_notes": "HOA monthly assessment paid by owner in unit agreements.",
            },
            {
                "name": "Downtown Lofts",
                "address_line1": "112 S Central Street",
                "city": "Knoxville",
                "state": "TN",
                "zip_code": "37902",
                "property_type": Property.PROPERTY_TYPE_SHORT_TERM_RENTAL,
                "year_built": 1987,
                "lot_size_sqft": 1200,
                "total_building_sqft": 7600,
                "stories": 4,
                "parking_spaces": 18,
                "amenities": ["Rooftop Lounge", "Smart Lock Entry", "Pet Park", "Shared Workspace", "Laundry"],
                "owner_name": "Demo Properties LLC",
                "owner_entity_type": Property.OWNER_ENTITY_TYPE_LLC,
                "owner_email": "leasing@demoproperties.com",
                "owner_phone": "(865) 555-0110",
                "management_fee_pct": self._money("8.00"),
                "management_start_date": date(2023, 3, 1),
                "management_end_date": None,
                "insurance_provider": "State Farm",
                "insurance_policy_number": "DP-STL-5523",
                "insurance_expiration": date(2027, 2, 20),
                "insurance_coverage_amount": self._money("1000000.00"),
                "insurance_annual_premium": self._money("14100.00"),
                "tax_parcel_number": "TNS-LOFT-9988",
                "tax_assessed_value": self._money("3200000.00"),
                "tax_annual_amount": self._money("25100.00"),
                "utilities_config": {
                    "water": "tenant",
                    "electric": "tenant",
                    "gas": "tenant",
                    "trash": "tenant",
                    "internet": "tenant",
                },
                "internal_notes": "Short-stay demand requires strong cleaning vendor coordination.",
            },
            {
                "name": "Sunset Villas",
                "address_line1": "2680 Sunset Boulevard",
                "city": "Knoxville",
                "state": "TN",
                "zip_code": "37918",
                "property_type": Property.PROPERTY_TYPE_SINGLE_FAMILY,
                "year_built": 2005,
                "lot_size_sqft": 9300,
                "total_building_sqft": 6200,
                "stories": 2,
                "parking_spaces": 8,
                "amenities": ["Pool", "Playground", "Community Garden", "Basketball Court", "Storage"],
                "owner_name": "Demo Properties LLC",
                "owner_entity_type": Property.OWNER_ENTITY_TYPE_LLC,
                "owner_email": "leasing@demoproperties.com",
                "owner_phone": "(865) 555-0110",
                "management_fee_pct": self._money("8.00"),
                "management_start_date": date(2021, 11, 1),
                "management_end_date": None,
                "insurance_provider": "State Farm",
                "insurance_policy_number": "DP-SV-7722",
                "insurance_expiration": date(2026, 10, 5),
                "insurance_coverage_amount": self._money("1000000.00"),
                "insurance_annual_premium": self._money("11650.00"),
                "tax_parcel_number": "TNS-SUNSET-2202",
                "tax_assessed_value": self._money("4100000.00"),
                "tax_annual_amount": self._money("30900.00"),
                "utilities_config": {
                    "water": "landlord",
                    "electric": "tenant",
                    "gas": "tenant",
                    "trash": "landlord",
                    "internet": "tenant",
                },
                "internal_notes": "Family-oriented community with high occupancy in summer.",
            },
            {
                "name": "Pinnacle Office Center",
                "address_line1": "9200 Kingston Pike",
                "city": "Knoxville",
                "state": "TN",
                "zip_code": "37922",
                "property_type": Property.PROPERTY_TYPE_COMMERCIAL,
                "year_built": 2001,
                "lot_size_sqft": 50000,
                "total_building_sqft": 62000,
                "stories": 6,
                "parking_spaces": 120,
                "amenities": ["Freight Elevator", "Conference Center", "Keycard Access", "HVAC Redundancy", "Security"],
                "owner_name": "Demo Properties LLC",
                "owner_entity_type": Property.OWNER_ENTITY_TYPE_LLC,
                "owner_email": "leasing@demoproperties.com",
                "owner_phone": "(865) 555-0110",
                "management_fee_pct": self._money("8.00"),
                "management_start_date": date(2020, 6, 1),
                "management_end_date": None,
                "insurance_provider": "State Farm",
                "insurance_policy_number": "DP-POC-4409",
                "insurance_expiration": date(2026, 8, 12),
                "insurance_coverage_amount": self._money("1000000.00"),
                "insurance_annual_premium": self._money("20500.00"),
                "tax_parcel_number": "TNS-PINN-4455",
                "tax_assessed_value": self._money("13800000.00"),
                "tax_annual_amount": self._money("83000.00"),
                "utilities_config": {
                    "water": "tenant",
                    "electric": "tenant",
                    "gas": "tenant",
                    "trash": "tenant",
                    "internet": "tenant",
                },
                "internal_notes": "Flagship office block with multiple corporate leases.",
            },
            {
                "name": "Harbor View Residences",
                "address_line1": "1440 Sequoyah Avenue",
                "city": "Knoxville",
                "state": "TN",
                "zip_code": "37920",
                "property_type": Property.PROPERTY_TYPE_HOA_CONDO,
                "year_built": 2016,
                "lot_size_sqft": 7800,
                "total_building_sqft": 10200,
                "stories": 4,
                "parking_spaces": 30,
                "amenities": ["Dock Access", "Lakeview Balcony", "Concierge", "Wellness Room", "Bike Storage"],
                "owner_name": "Demo Properties LLC",
                "owner_entity_type": Property.OWNER_ENTITY_TYPE_LLC,
                "owner_email": "leasing@demoproperties.com",
                "owner_phone": "(865) 555-0110",
                "management_fee_pct": self._money("8.00"),
                "management_start_date": date(2023, 5, 1),
                "management_end_date": None,
                "insurance_provider": "State Farm",
                "insurance_policy_number": "DP-HR-7710",
                "insurance_expiration": date(2027, 1, 14),
                "insurance_coverage_amount": self._money("1000000.00"),
                "insurance_annual_premium": self._money("15900.00"),
                "tax_parcel_number": "TNS-HARBOR-7766",
                "tax_assessed_value": self._money("6900000.00"),
                "tax_annual_amount": self._money("47200.00"),
                "utilities_config": {
                    "water": "landlord",
                    "electric": "tenant",
                    "gas": "tenant",
                    "trash": "landlord",
                    "internet": "tenant",
                },
                "internal_notes": "Waterfront-adjacent property with high premium unit mix.",
            },
        ]

        desired_count = int(target_count) if target_count else len(property_seed)
        if desired_count <= 0:
            desired_count = len(property_seed)

        property_data = list(property_seed)
        if len(property_data) < desired_count:
            extras_needed = desired_count - len(property_data)
            property_types = [
                Property.PROPERTY_TYPE_MULTIFAMILY,
                Property.PROPERTY_TYPE_COMMERCIAL,
                Property.PROPERTY_TYPE_SHORT_TERM_RENTAL,
            ]
            for index in range(extras_needed):
                extra_index = len(property_data) + index + 1
                property_data.append(
                    {
                        "name": f"Expansion Portfolio {extra_index}",
                        "address_line1": f"{2000 + extra_index} Market Street",
                        "city": "Knoxville",
                        "state": "TN",
                        "zip_code": f"379{10 + (extra_index % 20):02d}",
                        "property_type": property_types[extra_index % len(property_types)],
                        "year_built": 2000 + (extra_index % 20),
                        "lot_size_sqft": 6500 + (extra_index * 10),
                        "total_building_sqft": 14000 + (extra_index * 120),
                        "stories": 2 + (extra_index % 4),
                        "parking_spaces": 10 + (extra_index % 20),
                        "amenities": ["Parking", "Laundry", "Pet Friendly"],
                        "owner_name": "Demo Properties LLC",
                        "owner_entity_type": Property.OWNER_ENTITY_TYPE_LLC,
                        "owner_email": "leasing@demoproperties.com",
                        "owner_phone": "(865) 555-0110",
                        "management_fee_pct": self._money("8.00"),
                        "management_start_date": date(2023, 1, 1),
                        "management_end_date": None,
                        "insurance_provider": "State Farm",
                        "insurance_policy_number": f"DP-EX-{extra_index:04d}",
                        "insurance_expiration": date(2028, 1, 1),
                        "insurance_coverage_amount": self._money("1000000.00"),
                        "insurance_annual_premium": self._money("12500.00"),
                        "tax_parcel_number": f"TNS-EX-{extra_index:04d}",
                        "tax_assessed_value": self._money("3800000.00"),
                        "tax_annual_amount": self._money("28000.00"),
                        "utilities_config": {
                            "water": "tenant",
                            "electric": "tenant",
                            "gas": "tenant",
                            "trash": "tenant",
                            "internet": "tenant",
                        },
                        "internal_notes": "Synthetic expansion property created by scaling profile.",
                    }
                )

        property_data = property_data[:desired_count]
        properties = []
        for payload in property_data:
            description = (
                "Modern mixed-use asset with strong occupancy and convenient Knoxville access."
                if payload["property_type"] == Property.PROPERTY_TYPE_COMMERCIAL
                else "Well-maintained community in a high-demand Knoxville neighborhood."
            )
            properties.append(
                Property.objects.create(
                    organization=organization,
                    description=description,
                    **payload,
                )
            )
        return properties

    def _create_units(self, properties, organization, units_per_property=4):
        if isinstance(units_per_property, int):
            unit_count = max(1, int(units_per_property))
            units_per_property = [unit_count for _ in properties]
        else:
            counts = []
            for payload in units_per_property or []:
                count = int(payload) if payload and int(payload) > 0 else 4
                counts.append(count)
            if not counts:
                counts = [4 for _ in properties]
            if counts:
                while len(counts) < len(properties):
                    counts.append(counts[-1])
            units_per_property = counts

        units = []
        for prop, count in zip(properties, units_per_property):
            for idx in range(1, count + 1):
                photo_url = STOCK_PROPERTY_PHOTOS[len(units) % len(STOCK_PROPERTY_PHOTOS)]
                if prop.property_type == Property.PROPERTY_TYPE_COMMERCIAL:
                    unit = Unit.objects.create(
                        property=prop,
                        organization=organization,
                        unit_number=f"Suite {100 + idx}",
                        bedrooms=0,  # 0 indicates non-residential/commercial seed units
                        bathrooms=Decimal("1.0"),
                        square_feet=random.randint(1100, 5000),
                        rent_amount=self._money(random.randint(1800, 6500)),
                        is_available=True,
                        listing_photos=[photo_url],
                    )
                else:
                    bedrooms = random.choice([1, 1, 2, 2, 3])
                    bathrooms = random.choice(
                        [Decimal("1.0"), Decimal("1.0"), Decimal("1.5"), Decimal("2.0")]
                    )
                    sq_ft = random.randint(550, 1500)
                    base_rent = 700 + bedrooms * 350 + int((sq_ft - 500) * 0.45)
                    rent = min(max(base_rent + random.randint(-120, 140), 800), 2200)
                    unit = Unit.objects.create(
                        property=prop,
                        organization=organization,
                        unit_number=str(100 + idx),
                        bedrooms=bedrooms,
                        bathrooms=bathrooms,
                        square_feet=sq_ft,
                        rent_amount=self._money(rent),
                        is_available=True,
                        listing_photos=[photo_url],
                    )
                units.append(unit)

        occupied_count = int(round(len(units) * 0.8))
        for unit in random.sample(units, occupied_count):
            unit.is_available = False
            unit.save(update_fields=["is_available"])
        return units

    def _create_tenants(self, organization, target_count=None):
        tenant_data = [
            ("Liam", "Carter"),
            ("Olivia", "Bennett"),
            ("Noah", "Mitchell"),
            ("Emma", "Reed"),
            ("Elijah", "Brooks"),
            ("Ava", "Coleman"),
            ("James", "Bryant"),
            ("Sophia", "Hayes"),
            ("Benjamin", "Foster"),
            ("Isabella", "Price"),
            ("Lucas", "Ward"),
            ("Mia", "Sullivan"),
            ("Henry", "Parker"),
            ("Charlotte", "Murphy"),
            ("Alexander", "Powell"),
            ("Amelia", "Russell"),
            ("Michael", "Long"),
            ("Harper", "Jenkins"),
            ("Daniel", "Griffin"),
            ("Evelyn", "Perry"),
            ("Matthew", "Hughes"),
            ("Abigail", "Washington"),
            ("Joseph", "Henderson"),
            ("Ella", "Gibson"),
            ("Samuel", "Hamilton"),
            ("Scarlett", "Ford"),
            ("David", "Mason"),
            ("Aria", "West"),
            ("Andrew", "Fisher"),
            ("Lily", "Owens"),
        ]

        if target_count is None or target_count <= 0:
            target_count = len(tenant_data)
        else:
            target_count = int(target_count)
        tenants = []

        generated_first_names = ["Aiden", "Rowan", "Sage", "Parker", "Avery", "Rory", "Jordan", "Casey"]
        generated_last_names = ["Miller", "Brooks", "Harrison", "Wells", "Reed", "Grant", "Foster", "Mason"]

        if target_count > len(tenant_data):
            for idx in range(len(tenant_data), target_count):
                first_name = generated_first_names[idx % len(generated_first_names)]
                last_name = generated_last_names[(idx // len(generated_first_names)) % len(generated_last_names)]
                tenant_data.append((first_name, f"{last_name}{idx}"))

        for idx, (first_name, last_name) in enumerate(tenant_data[:target_count], start=1):
            tenants.append(
                Tenant.objects.create(
                    organization=organization,
                    first_name=first_name,
                    last_name=last_name,
                    email=f"{first_name.lower()}.{last_name.lower()}{idx}@example.com",
                    phone=f"(865) {random.randint(200, 899)}-{random.randint(1000, 9999)}",
                    date_of_birth=date(
                        random.randint(1970, 2003),
                        random.randint(1, 12),
                        random.randint(1, 28),
                    ),
                )
            )
        return tenants
    def _create_tenant_users(self, tenants, organization):
        tenant_users = []
        for tenant in tenants[:22]:
            username = f"{tenant.first_name.lower()}.{tenant.last_name.lower()}"
            user = User.objects.create_user(
                username=f"{username}{tenant.id}",
                email=tenant.email,
                password="tenant123!",
                first_name=tenant.first_name,
                last_name=tenant.last_name,
            )
            profile = user.profile
            profile.organization = organization
            profile.role = UserProfile.ROLE_TENANT
            profile.tenant = tenant
            profile.is_org_admin = False
            profile.save(update_fields=["organization", "role", "tenant", "is_org_admin"])
            tenant_users.append(user)
        return tenant_users

    def _create_leases(self, occupied_units, tenants, today, organization):
        leases = []
        tenant_pool = tenants[:]
        random.shuffle(tenant_pool)
        for index, unit in enumerate(occupied_units):
            tenant = tenant_pool[index % len(tenant_pool)]
            start_days_ago = random.randint(20, 400)
            start_date = today - timedelta(days=start_days_ago)
            end_date = start_date + timedelta(days=365)
            is_active = end_date >= today and random.random() > 0.08
            leases.append(
                Lease.objects.create(
                    unit=unit,
                    tenant=tenant,
                    organization=organization,
                    start_date=start_date,
                    end_date=end_date,
                    monthly_rent=unit.rent_amount,
                    security_deposit=unit.rent_amount,
                    is_active=is_active,
                )
            )
        return leases

    def _create_late_fee_rules(self, properties, organization):
        rule_configs = [
            {
                "name": "Standard Late Fee",
                "grace_period_days": 5,
                "fee_type": (
                    LateFeeRule.TYPE_PERCENTAGE
                    if random.random() > 0.5
                    else LateFeeRule.TYPE_FLAT
                ),
                "amount": self._money(random.choice([5, 7, 8, 10, 75, 100])),
                "max_fee": self._money(150),
                "is_active": True,
            }
        ]

        if random.random() > 0.5:
            rule_configs.append(
                {
                    "name": "Secondary Late Fee Rule",
                    "grace_period_days": 3,
                    "fee_type": (
                        LateFeeRule.TYPE_FLAT
                        if random.random() > 0.5
                        else LateFeeRule.TYPE_PERCENTAGE
                    ),
                    "amount": self._money(random.choice([5, 7, 15, 20])),
                    "max_fee": self._money(200),
                    "is_active": True,
                }
            )

        for config in rule_configs:
            LateFeeRule.objects.create(
                organization=organization,
                apply_to_all=True,
                **config,
            )

    def _create_payments(self, leases, today, organization, month_count=None, start_year=None, end_year=None):
        payments = []
        failed_budget = max(1, int(len(leases) * 0.18))
        refund_budget = max(1, int(len(leases) * 0.08))
        method_choices = [
            Payment.PAYMENT_METHOD_BANK_TRANSFER,
            Payment.PAYMENT_METHOD_BANK_TRANSFER,
            Payment.PAYMENT_METHOD_CREDIT_CARD,
            Payment.PAYMENT_METHOD_CHECK,
            Payment.PAYMENT_METHOD_CASH,
        ]

        if start_year and end_year:
            window_start = date(int(start_year), 1, 1)
            window_end = date(int(end_year), 12, 1)
            months_in_window = []
            cursor = window_start
            while cursor <= window_end:
                months_in_window.append(cursor)
                cursor = self._next_month(cursor)
        else:
            if not month_count:
                month_count = 12
            month_count = max(1, int(month_count))
            cursor = date(today.year, today.month, 1)
            months_in_window = []
            for _ in range(month_count):
                months_in_window.append(cursor)
                cursor = self._prev_month(cursor)
            months_in_window.reverse()

        for lease in leases:
            lease_start = date(lease.start_date.year, lease.start_date.month, 1)
            lease_end = (
                date(lease.end_date.year, lease.end_date.month, 1)
                if lease.end_date
                else months_in_window[-1]
            )

            for month_start in months_in_window:
                if month_start < lease_start or month_start > lease_end:
                    continue

                due_date = self._lease_due_date(lease.start_date.day, month_start)
                payment_roll = random.random()

                if payment_roll < 0.05 and failed_budget > 0:
                    failed_budget -= 1
                    payments.append(
                        Payment.objects.create(
                            lease=lease,
                            organization=organization,
                            amount=lease.monthly_rent,
                            payment_date=due_date + timedelta(days=random.randint(-3, 5)),
                            payment_method=random.choice(method_choices),
                            status=Payment.STATUS_FAILED,
                            notes="Card declined with insufficient funds.",
                        )
                    )
                    continue

                if due_date > today + timedelta(days=10):
                    payments.append(
                        Payment.objects.create(
                            lease=lease,
                            organization=organization,
                            amount=lease.monthly_rent,
                            payment_date=due_date,
                            payment_method=random.choice(method_choices),
                            status=Payment.STATUS_PENDING,
                            notes="Awaiting tenant payment",
                        )
                    )
                    continue

                is_refund = payment_roll >= 0.95 and refund_budget > 0
                if is_refund:
                    refund_budget -= 1
                    amount = -self._money(lease.monthly_rent * Decimal("0.2"))
                    payment_status = Payment.STATUS_REFUNDED
                    offset_days = -random.randint(1, 4)
                    payment_notes = "Partial refund for overpayment adjustment."
                else:
                    late = random.random() < 0.22
                    amount = lease.monthly_rent
                    offset_days = random.randint(4, 18) if late else random.randint(-4, 4)
                    payment_status = Payment.STATUS_COMPLETED
                    payment_notes = (
                        "Late payment received."
                        if late
                        else ("Paid by AutoPay." if random.random() > 0.55 else "Paid online.")
                    )

                payment_date = due_date + timedelta(days=offset_days)
                payment = Payment.objects.create(
                    lease=lease,
                    organization=organization,
                    amount=amount,
                    payment_date=payment_date,
                    payment_method=random.choice(method_choices),
                    status=payment_status,
                    stripe_payment_intent_id=(
                        f"pi_seed_{lease.id}_{month_start.year}{month_start.month:02d}"
                        if payment_status != Payment.STATUS_REFUNDED
                        else f"pi_refund_seed_{lease.id}_{month_start.year}{month_start.month:02d}"
                    ),
                    notes=payment_notes,
                )
                payments.append(payment)

        return payments

    def _create_maintenance_requests(
        self,
        units,
        leases,
        tenants,
        organization,
        today,
        request_count=30,
        start_year=None,
        end_year=None,
    ):
        request_templates = [
            ("Leaking faucet in kitchen", "Water dripping continuously under sink."),
            ("AC not cooling", "Air conditioner runs but does not cool apartment."),
            ("Broken window latch", "Bedroom window does not lock securely."),
            ("Garbage disposal jammed", "Disposal hums but blades do not turn."),
            ("Water heater making noise", "Loud rumbling sound when hot water runs."),
            ("Parking lot light out", "Pole light near Building B is not working."),
            ("Mold in bathroom", "Dark spots around shower caulking."),
            ("Dryer not heating", "Dryer tumbles but clothes remain damp."),
            ("Front door lock sticking", "Deadbolt requires force to lock/unlock."),
            ("Dishwasher leaking", "Water pooling at base during cycle."),
        ]
        priorities = [
            MaintenanceRequest.PRIORITY_LOW,
            MaintenanceRequest.PRIORITY_MEDIUM,
            MaintenanceRequest.PRIORITY_HIGH,
            MaintenanceRequest.PRIORITY_EMERGENCY,
        ]
        categories = [
            MaintenanceRequest.CATEGORY_PLUMBING,
            MaintenanceRequest.CATEGORY_ELECTRICAL,
            MaintenanceRequest.CATEGORY_HVAC,
            MaintenanceRequest.CATEGORY_CLEANING,
            MaintenanceRequest.CATEGORY_OTHER,
        ]
        status_distribution = [
            (MaintenanceRequest.STATUS_SUBMITTED, 0.38),
            (MaintenanceRequest.STATUS_ACKNOWLEDGED, 0.20),
            (MaintenanceRequest.STATUS_IN_PROGRESS, 0.22),
            (MaintenanceRequest.STATUS_COMPLETED, 0.15),
            (MaintenanceRequest.STATUS_CANCELLED, 0.05),
        ]

        if start_year and end_year:
            start_window = date(int(start_year), 1, 1)
            end_window = date(int(end_year), 12, 31)
        else:
            start_window = today - timedelta(days=365)
            end_window = today + timedelta(days=365)

        def random_request_date():
            day_span = max(1, (end_window - start_window).days)
            offset = random.randint(0, day_span)
            return start_window + timedelta(days=offset)

        leases_by_unit_id = {lease.unit_id: lease for lease in leases}
        requests = []
        target_request_count = max(1, int(request_count))
        vendor_pool = list(Vendor.objects.filter(organization=organization))

        for _ in range(target_request_count):
            unit = random.choice(units)
            lease = leases_by_unit_id.get(unit.id)
            tenant = lease.tenant if lease else random.choice(tenants)
            title, desc = random.choice(request_templates)
            status = random.choices(
                population=[entry[0] for entry in status_distribution],
                weights=[entry[1] for entry in status_distribution],
                k=1,
            )[0]
            scheduled_date = random_request_date()
            completed_date = None
            actual_cost = None
            if status == MaintenanceRequest.STATUS_COMPLETED:
                completed_date = scheduled_date + timedelta(days=random.randint(1, 9))
                actual_cost = self._money(random.randint(95, 620))
            elif status == MaintenanceRequest.STATUS_CANCELLED:
                completed_date = None
                actual_cost = None

            category = random.choice(categories)
            estimated_cost = self._money(random.randint(75, 420))
            assignee = random.choice(vendor_pool) if vendor_pool else None
            requests.append(
                MaintenanceRequest.objects.create(
                    unit=unit,
                    tenant=tenant,
                    organization=organization,
                    category=category,
                    title=title,
                    description=desc,
                    priority=random.choices(priorities, weights=[0.2, 0.45, 0.25, 0.1], k=1)[0],
                    status=status,
                    assigned_vendor=assignee,
                    scheduled_date=scheduled_date,
                    completed_date=completed_date,
                    estimated_cost=estimated_cost,
                    actual_cost=actual_cost,
                    timeline=[
                        {
                            "event": "created",
                            "when": scheduled_date.isoformat(),
                            "status": status,
                        }
                    ],
                )
            )
        return requests

    def _create_work_orders_from_requests(self, maintenance_requests, organization, actor):
        if not maintenance_requests:
            return []

        created_work_orders = []
        statuses = [
            WorkOrder.STATUS_ASSIGNED,
            WorkOrder.STATUS_IN_PROGRESS,
            WorkOrder.STATUS_COMPLETED,
        ]
        priorities = [
            WorkOrder.PRIORITY_LOW,
            WorkOrder.PRIORITY_MEDIUM,
            WorkOrder.PRIORITY_HIGH,
            WorkOrder.PRIORITY_EMERGENCY,
        ]
        for idx, request in enumerate(maintenance_requests[: max(8, len(maintenance_requests) // 3)]):
            status = random.choices(statuses, weights=[0.30, 0.42, 0.28], k=1)[0]
            scheduled_dt = timezone.make_aware(
                datetime.combine(
                    request.scheduled_date or timezone.now().date(),
                    datetime.min.time(),
                )
            ) + timedelta(hours=9 + (idx % 7))
            created_work_orders.append(
                WorkOrder.objects.create(
                    organization=organization,
                    maintenance_request=request,
                    assigned_to=actor if random.random() < 0.35 else None,
                    vendor=request.assigned_vendor,
                    title=f"WO - {request.title}",
                    description=request.description,
                    priority=random.choice(priorities),
                    status=status,
                    job_type=random.choice(
                        [
                            WorkOrder.JOB_TYPE_REPAIR,
                            WorkOrder.JOB_TYPE_MAINTENANCE,
                            WorkOrder.JOB_TYPE_SERVICE,
                        ]
                    ),
                    estimated_duration_minutes=random.choice([60, 90, 120, 180]),
                    scheduled_date=scheduled_dt,
                    scheduled_end=scheduled_dt + timedelta(hours=2),
                    completed_date=(
                        scheduled_dt + timedelta(hours=3)
                        if status == WorkOrder.STATUS_COMPLETED
                        else None
                    ),
                    completion_notes=(
                        "Completed and invoice draft prepared."
                        if status == WorkOrder.STATUS_COMPLETED
                        else ""
                    ),
                    estimated_cost=request.estimated_cost,
                    actual_cost=request.actual_cost if status == WorkOrder.STATUS_COMPLETED else None,
                    property=request.unit.property if request.unit else None,
                    unit=request.unit,
                    vendor_notes="Generated from seeded maintenance request context.",
                    landlord_notes="Follow-up required within 48 hours.",
                )
            )
        return created_work_orders

    def _create_rent_ledger_entries(self, active_leases, today, organization, start_year=None, end_year=None):
        charge_count = 0
        late_fee_count = 0
        adjustment_count = 0
        refund_count = 0

        completed_by_lease_month = {}
        completed = Payment.objects.filter(
            status=Payment.STATUS_COMPLETED,
            organization=organization,
        ).select_related("lease")
        for payment in completed:
            key = (payment.lease_id, payment.payment_date.year, payment.payment_date.month)
            if key not in completed_by_lease_month:
                completed_by_lease_month[key] = payment

        if start_year and end_year:
            window_start = date(int(start_year), 1, 1)
            window_end = date(int(end_year), 12, 1)
        else:
            window_start = date(today.year, 1, 1)
            window_end = date(today.year, 12, 1)

        for lease in active_leases:
            start_month = date(lease.start_date.year, lease.start_date.month, 1)
            lease_end = (
                date(lease.end_date.year, lease.end_date.month, 1)
                if lease.end_date
                else window_end
            )
            month_cursor = max(start_month, window_start)
            month_cursor = min(month_cursor, window_end)
            end_cursor = min(lease_end, window_end)

            while month_cursor <= end_cursor:
                due_date = self._lease_due_date(lease.start_date.day, month_cursor)
                description = due_date.strftime("%B %Y Rent")
                charge, created = RentLedgerEntry.objects.get_or_create(
                    lease=lease,
                    organization=organization,
                    entry_type=RentLedgerEntry.TYPE_CHARGE,
                    description=description,
                    date=due_date,
                    defaults={
                        "amount": lease.monthly_rent,
                        "balance": Decimal("0.00"),
                    },
                )
                charge_count += int(created)

                payment = completed_by_lease_month.get((lease.id, month_cursor.year, month_cursor.month))
                if payment and payment.payment_date > (due_date + timedelta(days=5)):
                    late_fee_amount = self._money(lease.monthly_rent * Decimal("0.05"))
                    late_fee_desc = due_date.strftime("%B %Y Late Fee")
                    _, created = RentLedgerEntry.objects.get_or_create(
                        lease=lease,
                        organization=organization,
                        entry_type=RentLedgerEntry.TYPE_LATE_FEE,
                        description=late_fee_desc,
                        date=payment.payment_date,
                        defaults={
                            "amount": late_fee_amount,
                            "balance": Decimal("0.00"),
                        },
                    )
                    late_fee_count += int(created)

                if random.random() < 0.09:
                    utility_desc = due_date.strftime("%B %Y Utilities")
                    utility_amount = self._money(lease.monthly_rent * Decimal("0.06"))
                    _, created = RentLedgerEntry.objects.get_or_create(
                        lease=lease,
                        organization=organization,
                        entry_type=RentLedgerEntry.TYPE_CHARGE,
                        description=utility_desc,
                        date=due_date + timedelta(days=2),
                        defaults={
                            "amount": utility_amount,
                            "balance": Decimal("0.00"),
                        },
                    )
                    adjustment_count += int(created)

                if random.random() < 0.03:
                    reverse_desc = due_date.strftime("%B %Y Adjustment")
                    adjust_amount = self._money(Decimal("0.00") - Decimal(random.randint(20, 120)))
                    _, created = RentLedgerEntry.objects.get_or_create(
                        lease=lease,
                        organization=organization,
                        entry_type=RentLedgerEntry.TYPE_ADJUSTMENT,
                        description=reverse_desc,
                        date=due_date + timedelta(days=4),
                        defaults={
                            "amount": adjust_amount,
                            "balance": Decimal("0.00"),
                        },
                    )
                    adjustment_count += int(created)

                if random.random() < 0.03:
                    refund_desc = due_date.strftime("%B %Y Security Deposit Refund")
                    refund_amount = self._money(Decimal("0.00") - Decimal(random.randint(80, 200)))
                    _, created = RentLedgerEntry.objects.get_or_create(
                        lease=lease,
                        organization=organization,
                        entry_type=RentLedgerEntry.TYPE_ADJUSTMENT,
                        description=refund_desc,
                        date=due_date + timedelta(days=5),
                        defaults={
                            "amount": refund_amount,
                            "balance": Decimal("0.00"),
                        },
                    )
                    refund_count += int(created)

                month_cursor = self._next_month(month_cursor)

            recalculate_lease_balances(lease.id)

        return charge_count, late_fee_count + adjustment_count + refund_count
    def _create_documents(self, actor, properties, units, tenants, leases, organization):
        doc_seed = [
            ("Lease Agreement - Unit 101.pdf", Document.TYPE_LEASE_AGREEMENT),
            ("Move-in Inspection - Harbor View 3B.pdf", Document.TYPE_INSPECTION_REPORT),
            ("Insurance Certificate 2026.pdf", Document.TYPE_INSURANCE),
            ("Property Tax Statement Q1 2026.pdf", Document.TYPE_TAX_DOCUMENT),
            ("Late Payment Notice - Unit 204.pdf", Document.TYPE_NOTICE),
            ("Plumbing Repair Receipt - March 2026.pdf", Document.TYPE_RECEIPT),
            ("Exterior Photo - Building A.jpg", Document.TYPE_PHOTO),
            ("Emergency Contact Protocol.docx", Document.TYPE_OTHER),
            ("Lease Template - Residential.pdf", Document.TYPE_LEASE_AGREEMENT),
            ("Inspection Checklist Template.docx", Document.TYPE_INSPECTION_REPORT),
            ("Roof Repair Receipt.pdf", Document.TYPE_RECEIPT),
            ("Parking Policy Notice.pdf", Document.TYPE_NOTICE),
        ]
        documents = []
        for idx, (name, doc_type) in enumerate(doc_seed, start=1):
            filename = name.lower().replace(" ", "_")
            ext = filename.split(".")[-1]
            chosen_property = random.choice(properties)
            chosen_unit = random.choice(
                [u for u in units if u.property_id == chosen_property.id] or units
            )
            chosen_tenant = random.choice(tenants)
            chosen_lease = random.choice(leases)
            documents.append(
                Document.objects.create(
                    organization=organization,
                    name=name,
                    file=f"documents/{filename}",
                    document_type=doc_type,
                    description="Seeded demo document",
                    uploaded_by=actor,
                    property=chosen_property,
                    unit=chosen_unit,
                    tenant=chosen_tenant,
                    lease=chosen_lease,
                    is_template=idx in (9, 10),
                    file_size=random.randint(45_000, 2_500_000),
                    file_type=ext,
                )
            )
        return documents

    def _create_expenses(self, actor, properties, units, documents, organization, today):
        categories = [
            Expense.CATEGORY_MAINTENANCE,
            Expense.CATEGORY_INSURANCE,
            Expense.CATEGORY_TAXES,
            Expense.CATEGORY_UTILITIES,
            Expense.CATEGORY_MANAGEMENT_FEE,
            Expense.CATEGORY_LANDSCAPING,
        ]
        expense_descriptions = {
            Expense.CATEGORY_MAINTENANCE: "General repair and maintenance service",
            Expense.CATEGORY_INSURANCE: "Monthly property insurance premium",
            Expense.CATEGORY_TAXES: "Quarterly property tax payment",
            Expense.CATEGORY_UTILITIES: "Water, electric, and waste utility bill",
            Expense.CATEGORY_MANAGEMENT_FEE: "Monthly property management fee",
            Expense.CATEGORY_LANDSCAPING: "Landscaping and exterior grounds service",
        }
        expense_amount_ranges = {
            Expense.CATEGORY_MAINTENANCE: (50, 500),
            Expense.CATEGORY_INSURANCE: (100, 300),
            Expense.CATEGORY_TAXES: (500, 2000),
            Expense.CATEGORY_UTILITIES: (100, 400),
            Expense.CATEGORY_MANAGEMENT_FEE: (250, 900),
            Expense.CATEGORY_LANDSCAPING: (150, 600),
        }
        receipt_docs = [doc for doc in documents if doc.document_type == Document.TYPE_RECEIPT]
        expenses = []
        for _ in range(random.randint(30, 40)):
            prop = random.choice(properties)
            category = random.choice(categories)
            min_amt, max_amt = expense_amount_ranges[category]
            recurring = category in {
                Expense.CATEGORY_INSURANCE,
                Expense.CATEGORY_UTILITIES,
                Expense.CATEGORY_MANAGEMENT_FEE,
            }
            expenses.append(
                Expense.objects.create(
                    organization=organization,
                    property=prop,
                    unit=random.choice([u for u in units if u.property_id == prop.id] + [None]),
                    category=category,
                    vendor_name=random.choice(
                        [
                            "Knox Utility Services",
                            "Volunteer Insurance Co.",
                            "Smoky Mountain Repairs",
                            "Tennessee Property Services",
                            "Summit Landscape Group",
                        ]
                    ),
                    description=expense_descriptions[category],
                    amount=self._money(random.randint(min_amt, max_amt)),
                    date=today - timedelta(days=random.randint(1, 360)),
                    is_recurring=recurring,
                    recurring_frequency=(
                        random.choice(
                            [Expense.FREQ_MONTHLY, Expense.FREQ_QUARTERLY, Expense.FREQ_ANNUALLY]
                        )
                        if recurring and random.random() > 0.35
                        else None
                    ),
                    receipt=random.choice(receipt_docs) if receipt_docs and random.random() > 0.55 else None,
                    created_by=actor,
                )
            )
        return expenses

    def _create_screenings(self, actor, tenants, organization):
        screenings = []
        selected_tenants = random.sample(tenants, random.randint(5, 8))
        for tenant in selected_tenants:
            credit_score = random.randint(550, 800)
            if credit_score >= 740:
                rating = ScreeningRequest.CREDIT_RATING_EXCELLENT
            elif credit_score >= 680:
                rating = ScreeningRequest.CREDIT_RATING_GOOD
            elif credit_score >= 620:
                rating = ScreeningRequest.CREDIT_RATING_FAIR
            else:
                rating = ScreeningRequest.CREDIT_RATING_POOR

            background = random.choices(
                [
                    ScreeningRequest.BACKGROUND_CLEAR,
                    ScreeningRequest.BACKGROUND_REVIEW_NEEDED,
                    ScreeningRequest.BACKGROUND_FLAGGED,
                ],
                weights=[0.7, 0.2, 0.1],
                k=1,
            )[0]
            eviction = random.choices(
                [
                    ScreeningRequest.EVICTION_NONE_FOUND,
                    ScreeningRequest.EVICTION_RECORDS_FOUND,
                ],
                weights=[0.82, 0.18],
                k=1,
            )[0]

            if (
                credit_score > 670
                and background == ScreeningRequest.BACKGROUND_CLEAR
                and eviction == ScreeningRequest.EVICTION_NONE_FOUND
            ):
                recommendation = ScreeningRequest.RECOMMENDATION_APPROVED
            elif credit_score < 580 or eviction == ScreeningRequest.EVICTION_RECORDS_FOUND:
                recommendation = ScreeningRequest.RECOMMENDATION_DENIED
            else:
                recommendation = ScreeningRequest.RECOMMENDATION_CONDITIONAL

            income = self._money(random.randint(2500, 9000))
            screenings.append(
                ScreeningRequest.objects.create(
                    tenant=tenant,
                    requested_by=actor,
                    organization=organization,
                    status=ScreeningRequest.STATUS_COMPLETED,
                    credit_score=credit_score,
                    credit_rating=rating,
                    background_check=background,
                    eviction_history=eviction,
                    income_verified=random.random() > 0.1,
                    monthly_income=income,
                    recommendation=recommendation,
                    notes="Automated screening result generated for seed data.",
                    report_data={
                        "provider": "MockScreen",
                        "score_band": rating,
                        "risk_flag": background != ScreeningRequest.BACKGROUND_CLEAR,
                    },
                )
            )
        return screenings

    def _create_notifications(self, landlord, tenant_users, leases, organization, today):
        notifications = []
        lease_samples = random.sample(leases, min(len(leases), 8))
        recipients = tenant_users[:]
        if landlord not in recipients:
            recipients.append(landlord)
        random.shuffle(recipients)

        for _ in range(random.randint(10, 15)):
            lease = random.choice(lease_samples) if lease_samples else None
            notif_type = random.choice(
                [
                    Notification.TYPE_RENT_DUE,
                    Notification.TYPE_LEASE_EXPIRING,
                    Notification.TYPE_MAINTENANCE_UPDATE,
                ]
            )
            if notif_type == Notification.TYPE_RENT_DUE and lease:
                title = "Rent due soon"
                message = (
                    f"Your rent for Unit {lease.unit.unit_number} at {lease.unit.property.name} "
                    "is due soon."
                )
                link = "/pay-rent"
            elif notif_type == Notification.TYPE_LEASE_EXPIRING and lease:
                title = "Lease expiring soon"
                message = (
                    f"Lease for Unit {lease.unit.unit_number} expires on "
                    f"{lease.end_date:%b %d, %Y}."
                )
                link = "/my-lease"
            else:
                title = "Maintenance update"
                message = (
                    "A maintenance request has changed status. Review the latest update."
                )
                link = "/maintenance"

            notifications.append(
                Notification.objects.create(
                    recipient=random.choice(recipients),
                    organization=organization,
                    title=title,
                    message=message,
                    notification_type=notif_type,
                    is_read=random.random() > 0.45,
                    link=link,
                )
            )
        return notifications

    def _create_messages(
        self,
        landlord,
        tenant_users,
        tenants,
        organization,
        today,
        applications=None,
        leads=None,
        maintenance_requests=None,
        lease_samples=None,
        work_orders=None,
        thread_count=60,
        message_per_thread=4,
    ):
        if not tenant_users and not tenants:
            return []

        applications = list(applications or [])
        leads = list(leads or [])
        maintenance_requests = list(maintenance_requests or [])
        lease_samples = list(lease_samples or [])
        work_orders = list(work_orders or [])
        tenant_pool = list(tenants or [])
        if not tenant_pool:
            tenant_pool = [entry.tenant for entry in lease_samples if getattr(entry, "tenant", None)]

        thread_count = max(1, int(thread_count))
        message_per_thread = max(1, int(message_per_thread))

        context_templates = [
            ("leads", leads, "Lead follow-up"),
            ("applications", applications, "Application update"),
            ("maintenance_requests", maintenance_requests, "Maintenance follow-up"),
            ("work_orders", work_orders, "Work order update"),
            ("leases", lease_samples, "Lease update"),
            ("tenants", tenant_pool, "General notice"),
        ]

        messages = []
        for thread_idx in range(thread_count):
            thread_owner = random.choice(tenant_pool) if tenant_pool else None
            thread_user = random.choice(tenant_users) if tenant_users else None
            if not thread_user:
                continue

            use_tenant_recipient = thread_idx % 4 == 0 and thread_owner is not None
            tenant_context = random.choice(context_templates)
            context_name, context_items, title_prefix = tenant_context

            context_item = None
            if context_items:
                context_item = random.choice(context_items)
            if context_name in {"leases", "maintenance_requests"} and context_item is None:
                context_item = random.choice(lease_samples) if lease_samples else None

            subject_context = title_prefix
            if context_name == "leads" and context_item is not None:
                subject_context = f"{context_item.full_name or 'Lead'} follow-up"
            elif context_name == "applications" and context_item is not None:
                subject_context = f"Application #{context_item.id}"
            elif context_name == "maintenance_requests" and context_item is not None:
                subject_context = f"Maintenance request #{context_item.id}"
            elif context_name == "work_orders" and context_item is not None:
                subject_context = f"Work order #{context_item.id}"
            elif context_name == "leases" and context_item is not None:
                subject_context = f"Lease #{context_item.id}"

            turns = random.randint(3, max(3, message_per_thread))
            thread_parent = None
            for exchange_idx in range(turns):
                if exchange_idx % 2 == 0:
                    sender = landlord
                    if use_tenant_recipient and thread_owner and random.random() < 0.35:
                        recipient = None
                        recipient_tenant = thread_owner
                    else:
                        recipient = thread_user
                        recipient_tenant = None
                    intro = "Hi"
                else:
                    sender = thread_user
                    recipient = landlord
                    recipient_tenant = None
                    if thread_owner:
                        intro = f"{thread_owner.first_name or 'Tenant'}"
                    else:
                        intro = "Tenant"

                message_body = (
                    f"{intro}, this is an update for {subject_context.lower()}."
                    f" Scheduled sync around {today + timedelta(days=random.randint(-20, 20))}."
                )
                if context_name == "maintenance_requests" and context_item is not None:
                    message_body = (
                        f"{intro}, maintenance request '{context_item.title}' is "
                        f"currently in '{context_item.status}' status."
                    )
                elif context_name == "work_orders" and context_item is not None:
                    message_body = (
                        f"{intro}, work order '{context_item.title}' has status "
                        f"{context_item.status} and priority {context_item.priority}."
                    )
                elif context_name == "applications" and context_item is not None:
                    message_body = (
                        f"{intro}, application for {context_item.first_name} {context_item.last_name} "
                        f"is currently '{context_item.status}'."
                    )
                elif context_name == "leads" and context_item is not None:
                    message_body = (
                        f"{intro}, lead {context_item.first_name} {context_item.last_name} "
                        f"is currently at '{context_item.stage}'."
                    )
                elif context_name == "leases" and context_item is not None:
                    lease_state = "active" if context_item.is_active else "inactive"
                    message_body = (
                        f"{intro}, lease for unit {context_item.unit.unit_number} "
                        f"is currently '{lease_state}'."
                    )

                message = self._ensure_message(
                    organization=organization,
                    sender=sender,
                    recipient=recipient,
                    recipient_tenant=recipient_tenant,
                    subject=f"Re: {subject_context}",
                    body=message_body,
                    is_read=True,
                    parent=thread_parent,
                )
                thread_parent = message
                messages.append(message)

                if exchange_idx == 0 and context_name == "leads" and context_item is not None:
                    follow_up = self._ensure_message(
                        organization=organization,
                        sender=landlord,
                        recipient=thread_user,
                        recipient_tenant=None,
                        subject=f"Next step: {subject_context}",
                        body=(
                            "Thanks for your time. I have updated the follow-up details in the "
                            "pipeline and left notes for the next agent."
                        ),
                        is_read=random.choice([True, False]),
                        parent=message,
                    )
                    messages.append(follow_up)
                    thread_parent = follow_up

        return messages

    def _ensure_message(
        self,
        organization,
        sender,
        recipient,
        subject,
        body,
        is_read,
        recipient_tenant=None,
        parent=None,
    ):
        message, created = Message.objects.get_or_create(
            organization=organization,
            sender=sender,
            recipient=recipient,
            recipient_tenant=recipient_tenant,
            subject=subject,
            body=body,
            defaults={"is_read": is_read, "parent": parent},
        )
        if not created:
            changed = []
            if message.is_read != is_read:
                message.is_read = is_read
                changed.append("is_read")
            if message.parent_id != (parent.id if parent else None):
                message.parent = parent
                changed.append("parent")
            if changed:
                message.save(update_fields=changed)
        return message

    def _create_accounting_journal_entries(self, actor, organization, properties, today):
        seed_chart_of_accounts(organization)

        seed_property = properties[0] if properties else None

        entries = [
            {
                "memo": "Rent payment received",
                "entry_date": today - timedelta(days=4),
                "debit_account": "1020",
                "credit_account": "4100",
                "amount": Decimal("1500.00"),
                "description": "Tenant rent payment",
            },
            {
                "memo": "Property insurance paid",
                "entry_date": today - timedelta(days=10),
                "debit_account": "5200",
                "credit_account": "1020",
                "amount": Decimal("200.00"),
                "description": "Insurance premium payment",
            },
            {
                "memo": "Maintenance expense",
                "entry_date": today - timedelta(days=12),
                "debit_account": "5100",
                "credit_account": "1020",
                "amount": Decimal("350.00"),
                "description": "Repair contractor payment",
            },
            {
                "memo": "Security deposit received",
                "entry_date": today - timedelta(days=2),
                "debit_account": "1020",
                "credit_account": "2100",
                "amount": Decimal("2000.00"),
                "description": "Tenant security deposit received",
            },
            {
                "memo": "Property management fee",
                "entry_date": today - timedelta(days=3),
                "debit_account": "1020",
                "credit_account": "5500",
                "amount": Decimal("150.00"),
                "description": "Monthly property management fee",
            },
        ]

        posted_entries = []
        for entry in entries:
            posted = self._create_posted_journal_entry(
                actor=actor,
                organization=organization,
                entry_date=entry["entry_date"],
                memo=entry["memo"],
                source_type="seed_data",
                debit_account_code=entry["debit_account"],
                credit_account_code=entry["credit_account"],
                amount=entry["amount"],
                description=entry["description"],
                property_obj=seed_property,
            )
            if posted:
                posted_entries.append(posted)

        return posted_entries

    def _create_posted_journal_entry(
        self,
        actor,
        organization,
        entry_date,
        memo,
        source_type,
        debit_account_code,
        credit_account_code,
        amount,
        description,
        property_obj=None,
    ):
        debit_account = self._resolve_chart_account(
            organization,
            debit_account_code,
        )
        credit_account = self._resolve_chart_account(
            organization,
            credit_account_code,
            fallback_names=["Security Deposits Liability", "Security Deposits Held", "Security Deposits"],
        )
        if not debit_account or not credit_account:
            return None

        entry, created = JournalEntry.objects.get_or_create(
            organization=organization,
            entry_date=entry_date,
            memo=memo,
            source_type=source_type,
            defaults={
                "status": JournalEntry.STATUS_POSTED,
                "created_by": actor,
                "posted_at": timezone.now(),
            },
        )
        if not created and entry.status != JournalEntry.STATUS_POSTED:
            entry.status = JournalEntry.STATUS_POSTED
            entry.posted_at = timezone.now()
            entry.created_by = actor
            entry.save(update_fields=["status", "posted_at", "created_by"])

        JournalEntryLine.objects.filter(journal_entry=entry).delete()
        JournalEntryLine.objects.create(
            journal_entry=entry,
            organization=organization,
            account=debit_account,
            debit_amount=amount,
            credit_amount=Decimal("0.00"),
            description=description,
            property=property_obj,
        )
        JournalEntryLine.objects.create(
            journal_entry=entry,
            organization=organization,
            account=credit_account,
            debit_amount=Decimal("0.00"),
            credit_amount=amount,
            description=description,
            property=property_obj,
        )
        return entry

    def _resolve_chart_account(self, organization, account_code, fallback_names=None):
        account = AccountingCategory.objects.filter(
            organization=organization,
            account_code=account_code,
        ).first()
        if account:
            return account

        for fallback in fallback_names or []:
            account = AccountingCategory.objects.filter(
                organization=organization,
                name=fallback,
            ).first()
            if account:
                return account

        return None

    def _create_syndication_listings(self, units, organization):
        listed_units = [unit for unit in units if unit.is_listed]
        unit_pool = listed_units if listed_units else units
        if not unit_pool:
            return []

        listings = [
            {
                "platform": ListingSyndication.PLATFORM_ZILLOW,
                "status": ListingSyndication.STATUS_ACTIVE,
                "external_listing_id": "ZL-2026-001",
                "external_url": "https://www.zillow.com/example-listing-101",
                "views": 72,
                "inquiries": 4,
            },
            {
                "platform": ListingSyndication.PLATFORM_APARTMENTS,
                "status": ListingSyndication.STATUS_PAUSED,
                "external_listing_id": "APT-2026-011",
                "external_url": "https://www.apartments.com/example-listing-203",
                "views": 41,
                "inquiries": 2,
            },
            {
                "platform": ListingSyndication.PLATFORM_REALTOR,
                "status": ListingSyndication.STATUS_ACTIVE,
                "external_listing_id": "REALTOR-2026-030",
                "external_url": "https://www.realtor.com/real-estate/204",
                "views": 59,
                "inquiries": 6,
            },
        ]

        seeded_listings = []
        for index, payload in enumerate(listings):
            unit = unit_pool[index % len(unit_pool)]
            listing, created = ListingSyndication.objects.get_or_create(
                organization=organization,
                unit=unit,
                platform=payload["platform"],
                defaults={
                    "status": payload["status"],
                    "external_listing_id": payload["external_listing_id"],
                    "external_url": payload["external_url"],
                    "views": payload["views"],
                    "inquiries": payload["inquiries"],
                    "auto_sync": True,
                },
            )
            if not created:
                listing.status = payload["status"]
                listing.external_listing_id = payload["external_listing_id"]
                listing.external_url = payload["external_url"]
                listing.views = payload["views"]
                listing.inquiries = payload["inquiries"]
                listing.auto_sync = True
                listing.save(
                    update_fields=[
                        "status",
                        "external_listing_id",
                        "external_url",
                        "views",
                        "inquiries",
                        "auto_sync",
                    ]
                )
            seeded_listings.append(listing)
        return seeded_listings

    def _create_bank_import_seed_data(self, actor, organization, properties, units, today):
        cash_account = self._resolve_chart_account(organization, "1020", ["Cash in Bank", "Cash on Hand"])
        bank_account, _ = BankAccount.objects.get_or_create(
            organization=organization,
            name="Onyx Operations Checking",
            defaults={
                "institution_name": "Blue Ridge Credit Union",
                "account_type": BankAccount.TYPE_CHECKING,
                "mask": "9012",
                "current_balance": Decimal("25000.00"),
                "accounting_category": cash_account,
                "is_connected": True,
            },
        )

        if bank_account.accounting_category_id != (cash_account.id if cash_account else None):
            bank_account.accounting_category = cash_account
            bank_account.save(update_fields=["accounting_category"])

        transaction_import, created = TransactionImport.objects.get_or_create(
            organization=organization,
            filename="seed-demo-transactions.csv",
            defaults={
                "uploaded_by": actor,
                "status": TransactionImport.STATUS_PENDING,
                "row_count": 0,
            },
        )
        if not created:
            transaction_import.uploaded_by = actor
            transaction_import.status = TransactionImport.STATUS_PENDING

        imported_transactions = [
            {
                "date": today,
                "description": "DEPOSIT - Tenant Rent",
                "amount": Decimal("1500.00"),
                "reference": "RN-2026-APR",
                "status": ImportedTransaction.STATUS_PENDING,
                "source": "csv",
            },
            {
                "date": today - timedelta(days=2),
                "description": "ACH PAYMENT - Insurance Co",
                "amount": Decimal("-200.00"),
                "reference": "ACH-INS-4455",
                "status": ImportedTransaction.STATUS_APPROVED,
                "source": "csv",
            },
            {
                "date": today - timedelta(days=4),
                "description": "CHECK #1234 - Maintenance",
                "amount": Decimal("-350.00"),
                "reference": "CHK-1234",
                "status": ImportedTransaction.STATUS_MATCHED,
                "source": "csv",
            },
            {
                "date": today - timedelta(days=5),
                "description": "POS - Home Depot Supplies",
                "amount": Decimal("-87.42"),
                "reference": "POS-8842",
                "status": ImportedTransaction.STATUS_PENDING,
                "source": "csv",
            },
            {
                "date": today - timedelta(days=7),
                "description": "TRANSFER - Management Fee",
                "amount": Decimal("-150.00"),
                "reference": "TR-MF-9921",
                "status": ImportedTransaction.STATUS_APPROVED,
                "source": "csv",
            },
            {
                "date": today - timedelta(days=10),
                "description": "SERVICE FEE - Monthly Platform",
                "amount": Decimal("-14.00"),
                "reference": "SV-PLAT-100",
                "status": ImportedTransaction.STATUS_MATCHED,
                "source": "csv",
            },
        ]

        seeded_transactions = []
        property_link = properties[0] if properties else None
        for payload in imported_transactions:
            transaction, created = ImportedTransaction.objects.get_or_create(
                organization=organization,
                transaction_import=transaction_import,
                bank_account=bank_account,
                date=payload["date"],
                description=payload["description"],
                amount=payload["amount"],
                defaults={
                    "reference": payload["reference"],
                    "category": cash_account,
                    "status": payload["status"],
                    "property_link": property_link,
                    "source": payload["source"],
                    "raw_data": {"seed": "seed_data"},
                    "is_duplicate": False,
                },
            )
            if not created:
                transaction.reference = payload["reference"]
                transaction.status = payload["status"]
                transaction.source = payload["source"]
                transaction.raw_data = {"seed": "seed_data"}
                transaction.is_duplicate = False
                transaction.save(
                    update_fields=[
                        "reference",
                        "status",
                        "source",
                        "raw_data",
                        "is_duplicate",
                    ]
                )
            seeded_transactions.append(transaction)

        transaction_import.row_count = len(imported_transactions)
        transaction_import.save(update_fields=["uploaded_by", "status", "row_count"])
        return seeded_transactions

    def _create_rental_applications(self, units, organization, actor, target_count=30):
        if not units:
            return []

        application_count = max(1, int(target_count or 1))
        available_units = [unit for unit in units if unit.is_available]
        unit_pool = available_units if available_units else units
        first_names = [
            "Jordan", "Natalie", "Trevor", "Sydney", "Marcus", "Brianna",
            "Avery", "Noah", "Maya", "Elijah", "Riley", "Olivia",
        ]
        last_names = [
            "Palmer", "Vasquez", "Nguyen", "Brock", "Ellison", "Cole",
            "Morgan", "Foster", "Price", "Carter", "Patel", "Diaz",
        ]
        status_weights = [
            (RentalApplication.STATUS_SUBMITTED, 0.32),
            (RentalApplication.STATUS_UNDER_REVIEW, 0.30),
            (RentalApplication.STATUS_APPROVED, 0.24),
            (RentalApplication.STATUS_DENIED, 0.10),
            (RentalApplication.STATUS_WITHDRAWN, 0.04),
        ]

        applications = []
        now = timezone.now()
        for idx in range(application_count):
            first_name = random.choice(first_names)
            last_name = random.choice(last_names)
            status = random.choices(
                [entry[0] for entry in status_weights],
                weights=[entry[1] for entry in status_weights],
                k=1,
            )[0]
            has_review = status in {
                RentalApplication.STATUS_UNDER_REVIEW,
                RentalApplication.STATUS_APPROVED,
                RentalApplication.STATUS_DENIED,
            }
            unit = unit_pool[idx % len(unit_pool)]
            move_reason = random.choice(
                [
                    "Relocating for work.",
                    "Need additional bedroom space.",
                    "Looking for shorter commute.",
                    "Current lease is ending.",
                    "Prefer quieter neighborhood.",
                ]
            )
            monthly_income = random.randint(3600, 8200)
            current_rent = random.randint(1050, 2250)
            applications.append(
                RentalApplication.objects.create(
                    unit=unit,
                    organization=organization,
                    status=status,
                    first_name=first_name,
                    last_name=last_name,
                    email=seed_utils.unique_email("application", first_name, last_name, idx + 1),
                    phone=f"(865) {random.randint(200, 999)}-{random.randint(1000, 9999)}",
                    date_of_birth=date(1984 + (idx % 16), (idx % 12) + 1, (idx % 27) + 1),
                    ssn_last4=f"{random.randint(0, 9999):04d}",
                    current_address=f"{300 + idx} Market Street",
                    current_city="Knoxville",
                    current_state="TN",
                    current_zip=f"379{10 + (idx % 20):02d}",
                    current_landlord_name=random.choice(
                        ["Elm Ridge Apartments", "Northshore Flats", "Ridge View Homes", "Maple Commons"]
                    ),
                    current_landlord_phone=f"(865) 555-{random.randint(1000, 9999)}",
                    current_rent=self._money(current_rent),
                    reason_for_moving=move_reason,
                    employer_name=random.choice(
                        ["Pilot Company", "Clayton Homes", "Knox County Schools", "University Health"]
                    ),
                    employer_phone=f"(865) 555-{random.randint(1000, 9999)}",
                    job_title=random.choice(
                        ["Project Coordinator", "Teacher", "Nurse", "Sales Manager", "Analyst"]
                    ),
                    monthly_income=self._money(monthly_income),
                    employment_length=f"{1 + (idx % 7)} years",
                    num_occupants=1 + (idx % 3),
                    has_pets=(idx % 4 == 0),
                    pet_description=("One indoor cat" if idx % 4 == 0 else ""),
                    has_been_evicted=False,
                    has_criminal_history=(idx % 23 == 0),
                    additional_notes="Generated demo application with references and review notes.",
                    references=[
                        {
                            "name": f"Reference {idx + 1}",
                            "relationship": "Supervisor",
                            "phone": f"(865) 555-{random.randint(1000, 9999)}",
                        },
                        {
                            "name": f"Landlord {idx + 1}",
                            "relationship": "Former landlord",
                            "phone": f"(865) 555-{random.randint(1000, 9999)}",
                        },
                    ],
                    consent_background_check=True,
                    consent_credit_check=True,
                    electronic_signature=f"{first_name} {last_name}",
                    signature_date=now - timedelta(days=idx + 1),
                    reviewed_by=actor if has_review else None,
                    review_notes=(
                        "Income and rental history verified. Ready for final decision."
                        if status == RentalApplication.STATUS_UNDER_REVIEW
                        else "Approved after successful background and income review."
                        if status == RentalApplication.STATUS_APPROVED
                        else "Application denied after verification review."
                        if status == RentalApplication.STATUS_DENIED
                        else ""
                    ),
                )
            )
        return applications

    def _create_leads(
        self,
        properties,
        units,
        organization,
        today,
        actor=None,
        target_count=100,
        applications=None,
        conversion_rate=0.4,
    ):
        if not properties and not units:
            return []

        now = timezone.now()
        applications = list(applications or [])
        lead_count = max(1, int(target_count or 1))
        conversion_rate = max(0.0, min(1.0, float(conversion_rate)))
        available_units = [unit for unit in units if unit.is_available]
        unit_pool = available_units if available_units else units
        property_pool = list(properties) or [unit.property for unit in unit_pool if unit.property]
        first_names = [
            "Ethan", "Chloe", "Aaron", "Madison", "Logan", "Jasmine",
            "Connor", "Hailey", "Avery", "Noah", "Mia", "Elijah",
        ]
        last_names = [
            "Riley", "Sanders", "Norris", "Diaz", "Pierce", "Patel",
            "Shepherd", "Fleming", "Morgan", "Carter", "Bennett", "Price",
        ]
        source_weights = [
            (Lead.SOURCE_LISTING, 0.34),
            (Lead.SOURCE_REFERRAL, 0.22),
            (Lead.SOURCE_WALK_IN, 0.14),
            (Lead.SOURCE_ZILLOW, 0.16),
            (Lead.SOURCE_PHONE, 0.14),
        ]
        base_stage_weights = [
            (Lead.STAGE_NEW, 0.38),
            (Lead.STAGE_CONTACTED, 0.22),
            (Lead.STAGE_TOUR_SCHEDULED, 0.16),
            (Lead.STAGE_TOUR_COMPLETED, 0.14),
            (Lead.STAGE_LOST, 0.10),
        ]

        converted_target = min(lead_count, int(round(lead_count * conversion_rate)))
        leads = []
        for idx in range(lead_count):
            first_name = random.choice(first_names)
            last_name = random.choice(last_names)
            assigned_unit = (
                unit_pool[idx % len(unit_pool)]
                if unit_pool and (idx % 2 == 0 or idx < converted_target)
                else None
            )
            assigned_property = (
                assigned_unit.property
                if assigned_unit
                else property_pool[idx % len(property_pool)] if property_pool else None
            )
            stage = (
                Lead.STAGE_APPLIED
                if idx < converted_target
                else random.choices(
                    [entry[0] for entry in base_stage_weights],
                    weights=[entry[1] for entry in base_stage_weights],
                    k=1,
                )[0]
            )

            tour_date = None
            if stage == Lead.STAGE_TOUR_SCHEDULED:
                tour_date = now + timedelta(days=random.randint(1, 10))
            elif stage == Lead.STAGE_TOUR_COMPLETED:
                tour_date = now - timedelta(days=random.randint(1, 10))

            app_ref = applications[idx % len(applications)] if (applications and idx < converted_target) else None
            priority = random.choices(
                [Lead.PRIORITY_COLD, Lead.PRIORITY_WARM, Lead.PRIORITY_HOT],
                weights=[0.20, 0.50, 0.30],
                k=1,
            )[0]
            desired_move_in = today + timedelta(days=random.randint(7, 70))
            last_activity_at = now - timedelta(days=random.randint(0, 16))

            lead = Lead.objects.create(
                organization=organization,
                first_name=first_name,
                last_name=last_name,
                email=seed_utils.unique_email("lead", first_name, last_name, idx + 1),
                phone=f"(865) {random.randint(200, 999)}-{random.randint(1000, 9999)}",
                source=random.choices(
                    [entry[0] for entry in source_weights],
                    weights=[entry[1] for entry in source_weights],
                    k=1,
                )[0],
                stage=stage,
                priority=priority,
                property=assigned_property,
                unit=assigned_unit,
                desired_move_in=desired_move_in,
                budget_min=self._money(random.randint(950, 2100)),
                budget_max=self._money(random.randint(1300, 2800)),
                bedrooms_needed=random.choice([1, 2, 3]),
                application=app_ref,
                tour_date=tour_date,
                tour_notes="Tour details captured for seeded lead timeline." if tour_date else "",
                notes="Seeded marketing lead for leasing pipeline demo.",
                next_follow_up=now + timedelta(days=random.randint(1, 8)),
                last_activity_at=last_activity_at,
                assigned_to=actor,
                last_contacted_at=last_activity_at - timedelta(days=random.randint(0, 2)),
                lost_reason=(
                    random.choice(
                        [
                            "Found another apartment",
                            "Budget mismatch",
                            "Timeline changed",
                        ]
                    )
                    if stage == Lead.STAGE_LOST
                    else ""
                ),
            )
            self._create_lead_activity_history(lead, stage, actor=actor)
            leads.append(lead)
        return leads

    def _create_lead_activity_history(self, lead, stage, actor=None):
        stage_label = dict(Lead.STAGE_CHOICES).get(stage, stage)
        LeadActivity.objects.create(
            lead=lead,
            activity_type=LeadActivity.ACTIVITY_TYPE_NOTE,
            created_by=actor,
            subject="Initial inquiry",
            description="Lead created from seeded intake pipeline.",
            body="",
        )
        LeadActivity.objects.create(
            lead=lead,
            activity_type=random.choice(
                [LeadActivity.ACTIVITY_TYPE_EMAIL_SENT, LeadActivity.ACTIVITY_TYPE_PHONE_CALL]
            ),
            created_by=actor,
            subject="Follow-up",
            description="First follow-up touchpoint recorded.",
            body="",
        )
        if stage != Lead.STAGE_NEW:
            LeadActivity.objects.create(
                lead=lead,
                activity_type=LeadActivity.ACTIVITY_TYPE_STAGE_CHANGE,
                created_by=actor,
                subject="Stage change",
                description=f"Lead moved to {stage_label}.",
                body="",
            )
        if stage in {Lead.STAGE_TOUR_SCHEDULED, Lead.STAGE_TOUR_COMPLETED}:
            LeadActivity.objects.create(
                lead=lead,
                activity_type=LeadActivity.ACTIVITY_TYPE_TOUR_SCHEDULED,
                created_by=actor,
                subject="Tour scheduled",
                description=f"Tour scheduled for {lead.tour_date}.",
                body="",
            )
        if stage == Lead.STAGE_TOUR_COMPLETED:
            LeadActivity.objects.create(
                lead=lead,
                activity_type=LeadActivity.ACTIVITY_TYPE_TOUR_COMPLETED,
                created_by=actor,
                subject="Tour completed",
                description="Tour completed and notes captured.",
                body="",
            )
        if stage == Lead.STAGE_APPLIED:
            LeadActivity.objects.create(
                lead=lead,
                activity_type=LeadActivity.ACTIVITY_TYPE_APPLICATION_SUBMITTED,
                created_by=actor,
                subject="Application submitted",
                description="Lead converted to application pipeline.",
                body="",
            )
        if stage == Lead.STAGE_LOST:
            LeadActivity.objects.create(
                lead=lead,
                activity_type=LeadActivity.ACTIVITY_TYPE_FOLLOW_UP,
                created_by=actor,
                subject="Lost reason",
                description=f"Lost reason: {lead.lost_reason or 'Not provided'}",
                body="",
            )

    def _next_month(self, month_start):
        if month_start.month == 12:
            return date(month_start.year + 1, 1, 1)
        return date(month_start.year, month_start.month + 1, 1)

    def _normalize_task_channel(self, task_dict):
        if not isinstance(task_dict, dict):
            return None
        normalized = dict(task_dict)
        raw_channel = str(normalized.get("channel") or "").strip().lower()
        if raw_channel in AGENT_TASK_CHANNELS:
            normalized["channel"] = raw_channel
            return normalized

        title = str(normalized.get("title") or "").lower()
        description = str(normalized.get("description") or "").lower()
        combined_text = f"{title} {description}"

        canonical = AGENT_TASK_CHANNEL_ALIASES.get(raw_channel)
        if canonical == "bookkeeping" and any(
            term in combined_text
            for term in ("collect", "past due", "arrears", "delinquent", "late rent", "payment plan")
        ):
            canonical = "collections"
        if canonical is None:
            canonical = self._infer_agent_task_channel(combined_text)
        if canonical not in AGENT_TASK_CHANNELS:
            return None
        normalized["channel"] = canonical
        return normalized

    def _infer_agent_task_channel(self, text):
        text = (text or "").lower()
        if any(term in text for term in ("collect", "past due", "arrears", "delinquent", "late fee", "payment plan")):
            return "collections"
        if any(term in text for term in ("tour", "lease", "application", "showing", "move-in", "prospect")):
            return "leasing"
        if any(term in text for term in ("maintenance", "repair", "hvac", "plumbing", "electrical", "work order", "vendor")):
            return "maintenance"
        if any(term in text for term in ("ledger", "journal", "reconcile", "expense", "invoice", "bill", "bookkeeping")):
            return "bookkeeping"
        if any(term in text for term in ("compliance", "audit", "inspection", "policy", "insurance", "license", "legal")):
            return "compliance"
        return "marketing"

    def _channel_counts_for_tasks(self, tasks):
        counts = Counter({channel: 0 for channel in AGENT_TASK_CHANNELS})
        for task in tasks or []:
            channel = None
            if isinstance(task, dict):
                channel = str(task.get("channel") or "").strip().lower()
            else:
                proposed_action = getattr(task, "proposed_action", None)
                if isinstance(proposed_action, dict):
                    channel = str(proposed_action.get("channel") or "").strip().lower()
            if channel in AGENT_TASK_CHANNELS:
                counts[channel] += 1
        return counts

    def _format_channel_counts(self, counts):
        return ", ".join(f"{channel}:{int(counts.get(channel, 0))}" for channel in AGENT_TASK_CHANNELS)

    def _rebalance_scanned_tasks(self, scanned_tasks, total, mix, min_per_channel):
        if not scanned_tasks:
            return [], {}

        grouped = {channel: deque() for channel in AGENT_TASK_CHANNELS}
        for task in scanned_tasks:
            channel = str(task.get("channel") or "").strip().lower()
            if channel in grouped:
                grouped[channel].append(task)

        available_counts = {channel: len(tasks) for channel, tasks in grouped.items()}
        available_total = sum(available_counts.values())
        if available_total <= 0:
            return [], {}

        target_total = max(0, int(total or 0))
        if target_total <= 0:
            target_total = available_total
        target_total = min(target_total, available_total)

        mix_key = (mix or "balanced").strip().lower()
        weights = AGENT_TASK_MIX_WEIGHTS.get(mix_key, AGENT_TASK_MIX_WEIGHTS["balanced"])
        weight_sum = sum(weights.get(channel, 0.0) for channel in AGENT_TASK_CHANNELS) or 1.0
        quotas = {
            channel: int((target_total * float(weights.get(channel, 0.0))) / weight_sum)
            for channel in AGENT_TASK_CHANNELS
        }
        remainder = target_total - sum(quotas.values())
        if remainder > 0:
            for channel in sorted(AGENT_TASK_CHANNELS, key=lambda name: (-weights.get(name, 0.0), name)):
                if remainder <= 0:
                    break
                quotas[channel] += 1
                remainder -= 1

        tolerance = 1
        if mix_key == "balanced":
            balanced_cap = ceil(target_total / len(AGENT_TASK_CHANNELS)) + tolerance
            caps = {
                channel: min(available_counts[channel], balanced_cap)
                for channel in AGENT_TASK_CHANNELS
            }
        else:
            caps = {
                channel: min(available_counts[channel], quotas[channel] + tolerance)
                for channel in AGENT_TASK_CHANNELS
            }

        selected = []
        selected_counts = Counter()
        minimum = max(0, int(min_per_channel or 0))
        deficits = {}

        for channel in AGENT_TASK_CHANNELS:
            available = available_counts.get(channel, 0)
            if minimum > available:
                deficits[channel] = minimum - available
            floor_take = min(minimum, available, target_total - len(selected))
            for _ in range(floor_take):
                selected.append(grouped[channel].popleft())
                selected_counts[channel] += 1

        while len(selected) < target_total:
            candidates = [
                channel
                for channel in AGENT_TASK_CHANNELS
                if grouped[channel] and selected_counts[channel] < caps[channel]
            ]
            if not candidates:
                break
            channel = min(
                candidates,
                key=lambda name: (
                    selected_counts[name] / max(1, quotas.get(name, 0)),
                    selected_counts[name],
                    name,
                ),
            )
            selected.append(grouped[channel].popleft())
            selected_counts[channel] += 1

        while len(selected) < target_total:
            candidates = [channel for channel in AGENT_TASK_CHANNELS if grouped[channel]]
            if not candidates:
                break
            channel = min(candidates, key=lambda name: (selected_counts[name], name))
            selected.append(grouped[channel].popleft())
            selected_counts[channel] += 1

        return selected, deficits

    def _interleave_tasks_by_channel(self, tasks):
        if not tasks:
            return []
        grouped = defaultdict(deque)
        for task in tasks:
            channel = str(task.get("channel") or "").strip().lower()
            if channel in AGENT_TASK_CHANNELS:
                grouped[channel].append(task)

        channel_queue = deque(
            sorted(
                [channel for channel in AGENT_TASK_CHANNELS if grouped.get(channel)],
                key=lambda name: (-len(grouped[name]), name),
            )
        )
        interleaved = []
        while channel_queue:
            channel = channel_queue.popleft()
            interleaved.append(grouped[channel].popleft())
            if grouped[channel]:
                channel_queue.append(channel)
        return interleaved

    def _stagger_agent_task_timestamps(self, persisted_tasks):
        if not persisted_tasks:
            return
        current = timezone.now()
        for offset, task in enumerate(persisted_tasks):
            timestamp = current - timedelta(seconds=offset)
            AgentTask.objects.filter(pk=task.pk).update(created_at=timestamp, updated_at=timestamp)

    def _prev_month(self, month_start):
        if month_start.month == 1:
            return date(month_start.year - 1, 12, 1)
        return date(month_start.year, month_start.month - 1, 1)

    def _lease_due_date(self, preferred_day, month_start):
        if month_start.month == 12:
            month_end = date(month_start.year + 1, 1, 1) - timedelta(days=1)
        else:
            month_end = date(month_start.year, month_start.month + 1, 1) - timedelta(days=1)
        day = min(preferred_day, month_end.day)
        return date(month_start.year, month_start.month, day)

    def _money(self, value):
        return Decimal(value).quantize(Decimal("0.01"))
