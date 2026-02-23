import random
from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from properties.utils import seed_chart_of_accounts
from properties.models import (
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
    Unit,
    UserProfile,
)
from properties.signals import recalculate_lease_balances

DEFAULT_AGENT_SKILLS = {
    "marketing": [
        "send_message",
        "create_notification",
        "email_tenants",
        "create_listing",
        "create_listings_bulk",
    ],
    "sales": [
        "send_message",
        "create_notification",
        "send_notice",
        "approve_application",
        "send_renewal_offer",
        "send_screening_consent",
        "send_screening_consent_bulk",
        "send_lease_document",
        "get_vacancy_rate",
    ],
    "operations": [
        "send_message",
        "create_notification",
        "assign_vendor",
        "update_maintenance_status",
        "update_maintenance_priority",
        "create_work_order",
        "flag_for_review",
        "get_property_summary",
    ],
    "finance": [
        "send_message",
        "create_notification",
        "record_payment",
        "apply_late_fee",
        "generate_rent_charges",
        "get_revenue_summary",
        "create_journal_entry",
        "send_rent_reminder_bulk",
        "get_overdue_tenants",
    ],
    "hr": [
        "send_message",
        "create_notification",
        "send_notice",
        "approve_application",
    ],
    "itsm": [
        "send_message",
        "create_notification",
        "assign_vendor",
        "update_maintenance_status",
        "create_work_order",
    ],
}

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

    def handle(self, *args, **options):
        target_username = options.get("username")

        random.seed(42)
        today = timezone.now().date()

        with transaction.atomic():
            actor, organization = self._resolve_seed_target(target_username)
            self.stdout.write(
                f"Using seed actor: {actor.username} ({actor.email})"
            )
            self.stdout.write(
                f"Using seed organization: {organization.name} ({organization.slug})"
            )

            self.stdout.write("Clearing existing demo data (keeping superusers)...")
            self._clear_existing_data(organization)

            properties = self._create_properties(organization)
            self.stdout.write(self.style.SUCCESS(f"Created {len(properties)} properties"))

            units = self._create_units(properties, organization)
            occupied_units = [u for u in units if not u.is_available]
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(units)} units ({len(occupied_units)} occupied)"
                )
            )

            tenants = self._create_tenants(organization)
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

            payments = self._create_payments(leases, today, organization)
            completed_payments = [p for p in payments if p.status == Payment.STATUS_COMPLETED]
            failed_payments = [p for p in payments if p.status == Payment.STATUS_FAILED]
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(payments)} payments ({len(completed_payments)} completed, "
                    f"{len(failed_payments)} failed)"
                )
            )

            maintenance_requests = self._create_maintenance_requests(
                units, leases, tenants, organization, today
            )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(maintenance_requests)} maintenance requests"
                )
            )

            charge_count, late_fee_count = self._create_rent_ledger_entries(
                active_leases, today, organization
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

            messages = self._create_messages(actor, tenant_users, organization, today)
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

            rental_applications = self._create_rental_applications(
                units, organization, actor
            )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Created {len(rental_applications)} rental applications"
                )
            )

            leads = self._create_leads(properties, units, organization, today)
            self.stdout.write(self.style.SUCCESS(f"Created {len(leads)} leads"))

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
                _, created = AgentProfile.objects.get_or_create(
                    organization=organization,
                    name=agent_data["name"],
                    defaults={
                        "channel": agent_data["channel"],
                        "description": agent_data["description"],
                        "icon_color": agent_data["icon_color"],
                        "skills": DEFAULT_AGENT_SKILLS.get(skill_channel, []),
                        "scan_interval": "1hour",
                        "is_active": True,
                        "is_default": True,
                        "ai_enhanced": bool(agent_data.get("ai_enhanced", False)),
                    },
                )
                if created:
                    agent_profile_count += 1

            for channel, default_skills in DEFAULT_AGENT_SKILLS.items():
                AgentProfile.objects.filter(
                    organization=organization,
                    is_default=True,
                    skills=[],
                    channel=channel,
                ).update(skills=default_skills)
            for legacy_channel, skill_channel in AGENT_CHANNEL_SKILL_MAP.items():
                AgentProfile.objects.filter(
                    organization=organization,
                    is_default=True,
                    skills=[],
                    channel=legacy_channel,
                ).update(skills=DEFAULT_AGENT_SKILLS.get(skill_channel, []))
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
            persisted_tasks = _persist_scanned_tasks(organization, actor, scanned_tasks)
            self.stdout.write(
                self.style.SUCCESS(
                    f"Scanned {len(scanned_tasks)} tasks and persisted "
                    f"{len(persisted_tasks)} new tasks"
                )
            )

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

    def _create_curated_agent_tasks(self, organization, actor):
        skill_by_name = {skill.name: skill for skill in organization.agent_skills.all()}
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
            task = AgentTask.objects.create(
                organization=organization,
                skill=skill_by_name.get(payload["skill_name"]),
                title=payload["title"],
                description=payload["description"],
                status="pending",
                priority=payload["priority"],
                proposed_action={
                    "channel": payload["channel"],
                    "action": "curated_demo_task",
                },
                suggested_actions=payload["suggested_actions"],
                created_by=actor,
                source="manual",
            )
            created_at = base_created_at + timedelta(
                seconds=(len(curated_task_seed) - idx)
            )
            AgentTask.objects.filter(id=task.id).update(created_at=created_at)
            task.created_at = created_at
            created_tasks.append(task)

        return created_tasks

    def _create_properties(self, organization):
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

        properties = []
        for payload in property_seed:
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

    def _create_units(self, properties, organization):
        units_per_property = [5, 4, 4, 5, 4, 3, 4, 4]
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

    def _create_tenants(self, organization):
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

        tenants = []
        for idx, (first_name, last_name) in enumerate(tenant_data, start=1):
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

    def _create_payments(self, leases, today, organization):
        payments = []
        failed_budget = 3
        method_choices = [
            Payment.PAYMENT_METHOD_BANK_TRANSFER,
            Payment.PAYMENT_METHOD_BANK_TRANSFER,
            Payment.PAYMENT_METHOD_BANK_TRANSFER,
            Payment.PAYMENT_METHOD_CREDIT_CARD,
            Payment.PAYMENT_METHOD_CHECK,
            Payment.PAYMENT_METHOD_CASH,
        ]
        for lease in leases:
            start_month = date(lease.start_date.year, lease.start_date.month, 1)
            current_month = date(today.year, today.month, 1)
            month_cursor = current_month
            month_count = random.randint(6, 12)
            lease_months = []
            while month_cursor >= start_month and len(lease_months) < month_count:
                lease_months.append(month_cursor)
                month_cursor = self._prev_month(month_cursor)
            lease_months.reverse()

            for month_start in lease_months:
                due_date = self._lease_due_date(lease.start_date.day, month_start)
                if random.random() < 0.12:
                    if failed_budget > 0 and random.random() < 0.45:
                        failed_budget -= 1
                        payments.append(
                            Payment.objects.create(
                                lease=lease,
                                organization=organization,
                                amount=lease.monthly_rent,
                                payment_date=due_date + timedelta(days=random.randint(0, 7)),
                                payment_method=random.choice(method_choices),
                                status=Payment.STATUS_FAILED,
                                notes="Insufficient funds",
                            )
                        )
                    continue

                late = random.random() < 0.18
                offset_days = random.randint(6, 14) if late else random.randint(0, 2)
                payments.append(
                    Payment.objects.create(
                        lease=lease,
                        organization=organization,
                        amount=lease.monthly_rent,
                        payment_date=due_date + timedelta(days=offset_days),
                        payment_method=random.choice(method_choices),
                        status=Payment.STATUS_COMPLETED,
                        stripe_payment_intent_id=f"pi_seed_{lease.id}_{month_start.year}{month_start.month:02d}",
                        notes="Paid online" if random.random() > 0.5 else "",
                    )
                )
        return payments

    def _create_maintenance_requests(self, units, leases, tenants, organization, today):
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
        statuses = [
            MaintenanceRequest.STATUS_SUBMITTED,
            MaintenanceRequest.STATUS_IN_PROGRESS,
            MaintenanceRequest.STATUS_COMPLETED,
            MaintenanceRequest.STATUS_CANCELLED,
        ]

        leases_by_unit_id = {lease.unit_id: lease for lease in leases}
        requests = []
        for _ in range(random.randint(15, 20)):
            unit = random.choice(units)
            lease = leases_by_unit_id.get(unit.id)
            tenant = lease.tenant if lease else random.choice(tenants)
            title, desc = random.choice(request_templates)
            requests.append(
                MaintenanceRequest.objects.create(
                    unit=unit,
                    tenant=tenant,
                    organization=organization,
                    title=title,
                    description=desc,
                    priority=random.choice(priorities),
                    status=random.choice(statuses),
                )
            )
        return requests

    def _create_rent_ledger_entries(self, active_leases, today, organization):
        charge_count = 0
        late_fee_count = 0

        completed_by_lease_month = {}
        completed = Payment.objects.filter(
            status=Payment.STATUS_COMPLETED,
            organization=organization,
        ).select_related("lease")
        for payment in completed:
            key = (payment.lease_id, payment.payment_date.year, payment.payment_date.month)
            if key not in completed_by_lease_month:
                completed_by_lease_month[key] = payment

        for lease in active_leases:
            start_month = date(lease.start_date.year, lease.start_date.month, 1)
            end_month = date(today.year, today.month, 1)
            month_cursor = start_month
            while month_cursor <= end_month:
                due_date = self._lease_due_date(lease.start_date.day, month_cursor)
                description = due_date.strftime("%B %Y Rent")
                if not RentLedgerEntry.objects.filter(
                    lease=lease,
                    organization=organization,
                    entry_type=RentLedgerEntry.TYPE_CHARGE,
                    date=due_date,
                    description=description,
                ).exists():
                    RentLedgerEntry.objects.create(
                        lease=lease,
                        organization=organization,
                        entry_type=RentLedgerEntry.TYPE_CHARGE,
                        description=description,
                        amount=lease.monthly_rent,
                        balance=Decimal("0.00"),
                        date=due_date,
                    )
                    charge_count += 1

                payment = completed_by_lease_month.get((lease.id, month_cursor.year, month_cursor.month))
                if payment and payment.payment_date > (due_date + timedelta(days=5)):
                    late_fee_amount = self._money(lease.monthly_rent * Decimal("0.05"))
                    late_fee_desc = due_date.strftime("%B %Y Late Fee")
                    if not RentLedgerEntry.objects.filter(
                        lease=lease,
                        organization=organization,
                        entry_type=RentLedgerEntry.TYPE_LATE_FEE,
                        date=payment.payment_date,
                        description=late_fee_desc,
                    ).exists():
                        RentLedgerEntry.objects.create(
                            lease=lease,
                            organization=organization,
                            entry_type=RentLedgerEntry.TYPE_LATE_FEE,
                            description=late_fee_desc,
                            amount=late_fee_amount,
                            balance=Decimal("0.00"),
                            date=payment.payment_date,
                        )
                        late_fee_count += 1

                month_cursor = self._next_month(month_cursor)

            recalculate_lease_balances(lease.id)

        return charge_count, late_fee_count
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

    def _create_messages(self, landlord, tenant_users, organization, today):
        if not tenant_users:
            return []

        messages = []
        tenant_count = len(tenant_users)

        tenant_one = tenant_users[0]
        tenant_two = tenant_users[1 % tenant_count]
        tenant_three = tenant_users[2 % tenant_count]

        maintenance = self._ensure_message(
            organization=organization,
            sender=landlord,
            recipient=tenant_one,
            subject="Maintenance update",
            body=(
                "Hi, plumber is scheduled for tomorrow at 9:30 AM for the hot water "
                "line issue in Unit 204."
            ),
            is_read=True,
        )
        messages.append(maintenance)

        maintenance_reply = self._ensure_message(
            organization=organization,
            sender=tenant_one,
            recipient=landlord,
            subject="Re: Maintenance update",
            body=(
                "Received, thanks for the timing. I'll be out of town until Thursday "
                "afternoon, but tenant will be home."
            ),
            is_read=True,
            parent=maintenance,
        )
        messages.append(maintenance_reply)

        messages.append(
            self._ensure_message(
                organization=organization,
                sender=landlord,
                recipient=tenant_two,
                subject="Lease renewal reminder",
                body=(
                    "Just a reminder that your lease renewal window opens next month. "
                    "Please let me know if you are interested in a 12-month extension."
                ),
                is_read=False,
            )
        )

        messages.append(
            self._ensure_message(
                organization=organization,
                sender=landlord,
                recipient=tenant_three,
                subject="Package delivery notice",
                body=(
                    "A package for your unit is at the front desk and can be picked up "
                    "using the tenant portal."
                ),
                is_read=False,
            )
        )

        messages.append(
            self._ensure_message(
                organization=organization,
                sender=tenant_two,
                recipient=landlord,
                subject="Rent payment confirmation",
                body=(
                    "I just uploaded a copy of my rent transfer confirmation for last month."
                ),
                is_read=True,
                parent=None,
            )
        )

        return messages

    def _ensure_message(
        self,
        organization,
        sender,
        recipient,
        subject,
        body,
        is_read,
        parent=None,
    ):
        message, created = Message.objects.get_or_create(
            organization=organization,
            sender=sender,
            recipient=recipient,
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
                "credit_account": "2200",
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

    def _create_rental_applications(self, units, organization, actor):
        available_units = [unit for unit in units if unit.is_available]
        unit_pool = available_units if len(available_units) >= 6 else units
        selected_units = unit_pool[:6]

        if len(selected_units) < 6:
            used_ids = {unit.id for unit in selected_units}
            for unit in units:
                if unit.id in used_ids:
                    continue
                selected_units.append(unit)
                used_ids.add(unit.id)
                if len(selected_units) == 6:
                    break

        application_seed = [
            {
                "first_name": "Jordan",
                "last_name": "Palmer",
                "email": "jordan.palmer@example.com",
                "phone": "(865) 312-4410",
                "date_of_birth": date(1996, 4, 18),
                "ssn_last4": "2184",
                "current_address": "2450 Gleason Drive",
                "current_city": "Knoxville",
                "current_state": "TN",
                "current_zip": "37919",
                "current_landlord_name": "Elm Ridge Apartments",
                "current_landlord_phone": "(865) 555-7811",
                "current_rent": 1325,
                "reason_for_moving": "Relocating closer to work in West Knoxville.",
                "employer_name": "Tennessee Health Group",
                "employer_phone": "(865) 555-1100",
                "job_title": "Medical Billing Specialist",
                "monthly_income": 4650,
                "employment_length": "2 years 4 months",
                "num_occupants": 2,
                "has_pets": True,
                "pet_description": "One indoor tabby cat",
                "additional_notes": "Can move in within 30 days.",
                "references": [
                    {"name": "Megan Holt", "relationship": "Supervisor", "phone": "(865) 555-4421"},
                    {"name": "Caleb Dunn", "relationship": "Former landlord", "phone": "(865) 555-9084"},
                ],
            },
            {
                "first_name": "Natalie",
                "last_name": "Vasquez",
                "email": "natalie.vasquez@example.com",
                "phone": "(865) 403-2277",
                "date_of_birth": date(1993, 9, 2),
                "ssn_last4": "7730",
                "current_address": "811 Northshore Town Center",
                "current_city": "Knoxville",
                "current_state": "TN",
                "current_zip": "37919",
                "current_landlord_name": "Northshore Flats",
                "current_landlord_phone": "(865) 555-3021",
                "current_rent": 1490,
                "reason_for_moving": "Needs a second bedroom for remote work setup.",
                "employer_name": "Pilot Company",
                "employer_phone": "(865) 555-7113",
                "job_title": "Accounting Analyst",
                "monthly_income": 5900,
                "employment_length": "3 years",
                "num_occupants": 1,
                "has_pets": False,
                "pet_description": "",
                "additional_notes": "Prefers top-floor unit.",
                "references": [
                    {"name": "Luke Morgan", "relationship": "Manager", "phone": "(865) 555-2174"},
                    {"name": "Alyssa Fox", "relationship": "Colleague", "phone": "(865) 555-3302"},
                ],
            },
            {
                "first_name": "Trevor",
                "last_name": "Nguyen",
                "email": "trevor.nguyen@example.com",
                "phone": "(865) 277-1198",
                "date_of_birth": date(1989, 12, 14),
                "ssn_last4": "9031",
                "current_address": "607 Lonas Drive",
                "current_city": "Knoxville",
                "current_state": "TN",
                "current_zip": "37909",
                "current_landlord_name": "Lonas Place",
                "current_landlord_phone": "(865) 555-9805",
                "current_rent": 1185,
                "reason_for_moving": "Current lease is ending and wants a longer term.",
                "employer_name": "Siemens Mobility",
                "employer_phone": "(865) 555-4482",
                "job_title": "Project Coordinator",
                "monthly_income": 5200,
                "employment_length": "18 months",
                "num_occupants": 2,
                "has_pets": False,
                "pet_description": "",
                "additional_notes": "",
                "references": [
                    {"name": "Karen Fields", "relationship": "Former landlord", "phone": "(865) 555-2012"},
                ],
            },
            {
                "first_name": "Sydney",
                "last_name": "Brock",
                "email": "sydney.brock@example.com",
                "phone": "(865) 345-6710",
                "date_of_birth": date(1998, 6, 29),
                "ssn_last4": "6618",
                "current_address": "1020 Forest Heights Road",
                "current_city": "Knoxville",
                "current_state": "TN",
                "current_zip": "37923",
                "current_landlord_name": "Forest Heights Apartments",
                "current_landlord_phone": "(865) 555-7618",
                "current_rent": 1250,
                "reason_for_moving": "Seeking shorter commute to downtown.",
                "employer_name": "Knox County Schools",
                "employer_phone": "(865) 555-6630",
                "job_title": "Elementary Teacher",
                "monthly_income": 4800,
                "employment_length": "4 years",
                "num_occupants": 1,
                "has_pets": True,
                "pet_description": "Small 12 lb mixed-breed dog",
                "additional_notes": "Would like pet-friendly green space.",
                "references": [
                    {"name": "Donna Taylor", "relationship": "Supervisor", "phone": "(865) 555-9214"},
                ],
            },
            {
                "first_name": "Marcus",
                "last_name": "Ellison",
                "email": "marcus.ellison@example.com",
                "phone": "(865) 291-0885",
                "date_of_birth": date(1991, 1, 7),
                "ssn_last4": "4475",
                "current_address": "458 Greenway Drive",
                "current_city": "Maryville",
                "current_state": "TN",
                "current_zip": "37803",
                "current_landlord_name": "Greenway Townhomes",
                "current_landlord_phone": "(865) 555-4982",
                "current_rent": 1395,
                "reason_for_moving": "Moving back to Knoxville for promotion.",
                "employer_name": "Clayton Homes",
                "employer_phone": "(865) 555-3078",
                "job_title": "Regional Sales Manager",
                "monthly_income": 7350,
                "employment_length": "5 years",
                "num_occupants": 3,
                "has_pets": False,
                "pet_description": "",
                "additional_notes": "Needs parking for two vehicles.",
                "references": [
                    {"name": "Rita Goff", "relationship": "Landlord", "phone": "(865) 555-7741"},
                    {"name": "Andre Bell", "relationship": "Coworker", "phone": "(865) 555-1190"},
                ],
            },
            {
                "first_name": "Brianna",
                "last_name": "Cole",
                "email": "brianna.cole@example.com",
                "phone": "(865) 433-0051",
                "date_of_birth": date(1995, 11, 23),
                "ssn_last4": "3259",
                "current_address": "1902 Montvale Station Road",
                "current_city": "Knoxville",
                "current_state": "TN",
                "current_zip": "37922",
                "current_landlord_name": "Montvale Station",
                "current_landlord_phone": "(865) 555-6689",
                "current_rent": 1440,
                "reason_for_moving": "Looking for a quieter neighborhood and more storage.",
                "employer_name": "Regal Cinemas HQ",
                "employer_phone": "(865) 555-2250",
                "job_title": "HR Generalist",
                "monthly_income": 5600,
                "employment_length": "2 years 9 months",
                "num_occupants": 2,
                "has_pets": False,
                "pet_description": "",
                "additional_notes": "",
                "references": [
                    {"name": "Jenna Ross", "relationship": "Supervisor", "phone": "(865) 555-0455"},
                    {"name": "Paulina Mays", "relationship": "Neighbor", "phone": "(865) 555-7008"},
                ],
            },
        ]

        status_cycle = [
            RentalApplication.STATUS_SUBMITTED,
            RentalApplication.STATUS_SUBMITTED,
            RentalApplication.STATUS_UNDER_REVIEW,
            RentalApplication.STATUS_UNDER_REVIEW,
            RentalApplication.STATUS_APPROVED,
            RentalApplication.STATUS_APPROVED,
        ]

        applications = []
        for idx, seed in enumerate(application_seed):
            status = status_cycle[idx]
            has_review = status in {
                RentalApplication.STATUS_UNDER_REVIEW,
                RentalApplication.STATUS_APPROVED,
            }
            unit = selected_units[idx]
            applications.append(
                RentalApplication.objects.create(
                    unit=unit,
                    organization=organization,
                    status=status,
                    first_name=seed["first_name"],
                    last_name=seed["last_name"],
                    email=seed["email"],
                    phone=seed["phone"],
                    date_of_birth=seed["date_of_birth"],
                    ssn_last4=seed["ssn_last4"],
                    current_address=seed["current_address"],
                    current_city=seed["current_city"],
                    current_state=seed["current_state"],
                    current_zip=seed["current_zip"],
                    current_landlord_name=seed["current_landlord_name"],
                    current_landlord_phone=seed["current_landlord_phone"],
                    current_rent=self._money(seed["current_rent"]),
                    reason_for_moving=seed["reason_for_moving"],
                    employer_name=seed["employer_name"],
                    employer_phone=seed["employer_phone"],
                    job_title=seed["job_title"],
                    monthly_income=self._money(seed["monthly_income"]),
                    employment_length=seed["employment_length"],
                    num_occupants=seed["num_occupants"],
                    has_pets=seed["has_pets"],
                    pet_description=seed["pet_description"],
                    has_been_evicted=False,
                    has_criminal_history=False,
                    additional_notes=seed["additional_notes"],
                    references=seed["references"],
                    consent_background_check=True,
                    consent_credit_check=True,
                    electronic_signature=f"{seed['first_name']} {seed['last_name']}",
                    signature_date=timezone.now() - timedelta(days=idx + 1),
                    reviewed_by=actor if has_review else None,
                    review_notes=(
                        "Income and rental history verified. Ready for final decision."
                        if status == RentalApplication.STATUS_UNDER_REVIEW
                        else "Approved after successful background and income review."
                        if status == RentalApplication.STATUS_APPROVED
                        else ""
                    ),
                )
            )
        return applications

    def _create_leads(self, properties, units, organization, today):
        now = timezone.now()
        available_units = [unit for unit in units if unit.is_available]
        unit_pool = available_units if available_units else units

        lead_seed = [
            {
                "first_name": "Ethan",
                "last_name": "Riley",
                "email": "ethan.riley@example.com",
                "phone": "(865) 555-1180",
                "source": Lead.SOURCE_LISTING,
                "stage": Lead.STAGE_NEW,
                "priority": Lead.PRIORITY_WARM,
                "last_activity_days": 6,
                "bedrooms_needed": 1,
                "budget_min": 1100,
                "budget_max": 1450,
            },
            {
                "first_name": "Chloe",
                "last_name": "Sanders",
                "email": "chloe.sanders@example.com",
                "phone": "(865) 555-2209",
                "source": Lead.SOURCE_ZILLOW,
                "stage": Lead.STAGE_CONTACTED,
                "priority": Lead.PRIORITY_HOT,
                "last_activity_days": 9,
                "bedrooms_needed": 2,
                "budget_min": 1400,
                "budget_max": 1850,
            },
            {
                "first_name": "Aaron",
                "last_name": "Norris",
                "email": "aaron.norris@example.com",
                "phone": "(865) 555-9902",
                "source": Lead.SOURCE_REFERRAL,
                "stage": Lead.STAGE_TOUR_SCHEDULED,
                "priority": Lead.PRIORITY_HOT,
                "last_activity_days": 2,
                "bedrooms_needed": 2,
                "budget_min": 1300,
                "budget_max": 1750,
            },
            {
                "first_name": "Madison",
                "last_name": "Diaz",
                "email": "madison.diaz@example.com",
                "phone": "(865) 555-4099",
                "source": Lead.SOURCE_WALK_IN,
                "stage": Lead.STAGE_TOUR_COMPLETED,
                "priority": Lead.PRIORITY_WARM,
                "last_activity_days": 11,
                "bedrooms_needed": 1,
                "budget_min": 1000,
                "budget_max": 1400,
            },
            {
                "first_name": "Logan",
                "last_name": "Pierce",
                "email": "logan.pierce@example.com",
                "phone": "(865) 555-7361",
                "source": Lead.SOURCE_PHONE,
                "stage": Lead.STAGE_NEW,
                "priority": Lead.PRIORITY_COLD,
                "last_activity_days": 1,
                "bedrooms_needed": 3,
                "budget_min": 1650,
                "budget_max": 2200,
            },
            {
                "first_name": "Jasmine",
                "last_name": "Patel",
                "email": "jasmine.patel@example.com",
                "phone": "(865) 555-5122",
                "source": Lead.SOURCE_LISTING,
                "stage": Lead.STAGE_CONTACTED,
                "priority": Lead.PRIORITY_WARM,
                "last_activity_days": 7,
                "bedrooms_needed": 2,
                "budget_min": 1250,
                "budget_max": 1700,
            },
            {
                "first_name": "Connor",
                "last_name": "Shepherd",
                "email": "connor.shepherd@example.com",
                "phone": "(865) 555-6420",
                "source": Lead.SOURCE_ZILLOW,
                "stage": Lead.STAGE_TOUR_SCHEDULED,
                "priority": Lead.PRIORITY_HOT,
                "last_activity_days": 3,
                "bedrooms_needed": 1,
                "budget_min": 1200,
                "budget_max": 1550,
            },
            {
                "first_name": "Hailey",
                "last_name": "Fleming",
                "email": "hailey.fleming@example.com",
                "phone": "(865) 555-8804",
                "source": Lead.SOURCE_REFERRAL,
                "stage": Lead.STAGE_TOUR_COMPLETED,
                "priority": Lead.PRIORITY_WARM,
                "last_activity_days": 14,
                "bedrooms_needed": 2,
                "budget_min": 1500,
                "budget_max": 1950,
            },
        ]

        leads = []
        for idx, seed in enumerate(lead_seed):
            assigned_unit = unit_pool[idx] if idx % 2 == 0 and idx < len(unit_pool) else None
            assigned_property = (
                assigned_unit.property
                if assigned_unit
                else properties[idx % len(properties)]
                if idx % 3 == 0
                else None
            )
            stage = seed["stage"]
            last_activity_at = now - timedelta(days=seed["last_activity_days"])

            tour_date = None
            if stage == Lead.STAGE_TOUR_SCHEDULED:
                tour_date = now + timedelta(days=2 + (idx % 3))
            elif stage == Lead.STAGE_TOUR_COMPLETED:
                tour_date = now - timedelta(days=1 + (idx % 2))

            last_contacted_at = (
                last_activity_at - timedelta(days=1)
                if stage in {Lead.STAGE_CONTACTED, Lead.STAGE_TOUR_SCHEDULED, Lead.STAGE_TOUR_COMPLETED}
                else None
            )

            leads.append(
                Lead.objects.create(
                    organization=organization,
                    first_name=seed["first_name"],
                    last_name=seed["last_name"],
                    email=seed["email"],
                    phone=seed["phone"],
                    source=seed["source"],
                    stage=stage,
                    priority=seed["priority"],
                    property=assigned_property,
                    unit=assigned_unit,
                    desired_move_in=today + timedelta(days=15 + idx * 3),
                    budget_min=self._money(seed["budget_min"]),
                    budget_max=self._money(seed["budget_max"]),
                    bedrooms_needed=seed["bedrooms_needed"],
                    tour_date=tour_date,
                    notes="Seeded marketing lead for leasing pipeline demo.",
                    next_follow_up=now + timedelta(days=1 + (idx % 4)),
                    last_activity_at=last_activity_at,
                    last_contacted_at=last_contacted_at,
                )
            )
        return leads

    def _next_month(self, month_start):
        if month_start.month == 12:
            return date(month_start.year + 1, 1, 1)
        return date(month_start.year, month_start.month + 1, 1)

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
