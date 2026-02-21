from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.utils import timezone

from properties import utils as properties_utils
from properties.models import (
    AccountingCategory,
    JournalEntry,
    JournalEntryLine,
    Lead,
    Lease,
    MaintenanceRequest,
    Notification,
    Organization,
    Payment,
    Property,
    Tenant,
    Unit,
    UserProfile,
    Vendor,
    VendorInvoice,
    WorkOrder,
)


class Command(BaseCommand):
    help = "Create default admin superuser for deployment environments."

    def handle(self, *args, **options):
        username = "demo-pm"
        email = "admin@onyx-pm.com"
        password = "demo-pm"

        # Keep existing admin creation logic intact.
        user = User.objects.filter(username=username).first()
        if user:
            created = False
            if not user.is_superuser or not user.is_staff:
                user.is_superuser = True
                user.is_staff = True
                user.set_password(password)
                user.email = email
                user.save(update_fields=["is_superuser", "is_staff", "password", "email"])
        else:
            user = User.objects.create_superuser(
                username=username,
                email=email,
                password=password,
            )
            created = True

        org_name = "Onyx Properties"
        profile, _ = UserProfile.objects.get_or_create(
            user=user,
            defaults={"role": UserProfile.ROLE_ADMIN},
        )

        organization = Organization.objects.filter(name=org_name).first()
        if not organization:
            organization = Organization.objects.filter(owner=user).first()
        if not organization:
            organization = Organization.objects.create(name=org_name, owner=user)
            created_org_msg = True
        else:
            created_org_msg = False

        if not organization.onboarding_completed:
            organization.onboarding_completed = True
            organization.save(update_fields=["onboarding_completed"])

        profile.role = UserProfile.ROLE_ADMIN
        profile.tenant = None
        profile.is_org_admin = True
        profile.organization = organization
        profile.email_verified = True
        profile.save(update_fields=["role", "tenant", "is_org_admin", "organization", "email_verified"])

        if created:
            self.stdout.write("Superuser created")
        else:
            self.stdout.write("Superuser already exists")
        if created_org_msg:
            self.stdout.write("Created default superuser organization")

        def report(label, created):
            self.stdout.write(f"{label}: {'created' if created else 'already exists'}")

        def upsert(instance, updates):
            changed = []
            for key, value in updates.items():
                if getattr(instance, key) != value:
                    setattr(instance, key, value)
                    changed.append(key)
            if changed:
                instance.save(update_fields=changed)

        today = timezone.localdate()

        def ensure_user(username_value, email_value, password_value, is_staff=False, is_superuser=False):
            existing = User.objects.filter(username=username_value).first()
            if existing:
                existing.email = email_value
                existing.is_staff = is_staff
                existing.is_superuser = is_superuser
                existing.set_password(password_value)
                existing.save(update_fields=["email", "is_staff", "is_superuser", "password"])
                return existing, False

            new_user = User.objects.create_user(
                username=username_value,
                email=email_value,
                password=password_value,
            )
            new_user.is_staff = is_staff
            new_user.is_superuser = is_superuser
            new_user.save(update_fields=["is_staff", "is_superuser"])
            return new_user, True

        def ensure_profile(user_obj, role, tenant_obj=None, is_org_admin=False):
            profile_obj, profile_created = UserProfile.objects.get_or_create(
                user=user_obj,
                defaults={
                    "role": role,
                    "tenant": tenant_obj,
                    "organization": organization,
                    "is_org_admin": is_org_admin,
                    "email_verified": True,
                },
            )
            upsert(
                profile_obj,
                {
                    "role": role,
                    "tenant": tenant_obj if role == UserProfile.ROLE_TENANT else None,
                    "organization": organization,
                    "is_org_admin": is_org_admin,
                    "email_verified": True,
                },
            )
            report(f"UserProfile for {user_obj.username}", profile_created)
            return profile_obj

        def ensure_property(data):
            property_obj, created = Property.objects.get_or_create(
                organization=organization,
                name=data["name"],
                defaults={
                    "address_line1": data["address_line1"],
                    "address_line2": data.get("address_line2", ""),
                    "city": data["city"],
                    "state": data["state"],
                    "zip_code": data["zip_code"],
                    "property_type": Property.PROPERTY_TYPE_RESIDENTIAL,
                    "description": data.get("description", ""),
                },
            )
            if not created:
                upsert(
                    property_obj,
                    {
                        "address_line1": data["address_line1"],
                        "address_line2": data.get("address_line2", ""),
                        "city": data["city"],
                        "state": data["state"],
                        "zip_code": data["zip_code"],
                        "property_type": Property.PROPERTY_TYPE_RESIDENTIAL,
                        "description": data.get("description", ""),
                    },
                )
            report(f"Property {data['name']}", created)

            for unit_data in data["units"]:
                unit_defaults = {
                    "bedrooms": unit_data["bedrooms"],
                    "bathrooms": Decimal(str(unit_data["bathrooms"])),
                    "square_feet": unit_data["square_feet"],
                    "rent_amount": Decimal(str(unit_data["rent_amount"])),
                    "is_available": True,
                    "is_listed": unit_data.get("is_listed", False),
                    "listing_title": unit_data.get("listing_title", ""),
                    "listing_description": unit_data.get("listing_description", ""),
                    "listing_photos": unit_data.get("listing_photos", []),
                    "listing_amenities": unit_data.get("listing_amenities", []),
                    "listing_available_date": unit_data.get("listing_available_date", None),
                    "listing_lease_term": unit_data.get("listing_lease_term", ""),
                    "listing_deposit": unit_data.get("listing_deposit", None),
                    "listing_contact_email": unit_data.get("listing_contact_email", ""),
                    "listing_contact_phone": unit_data.get("listing_contact_phone", ""),
                }
                unit, unit_created = Unit.objects.get_or_create(
                    property=property_obj,
                    organization=organization,
                    unit_number=unit_data["unit_number"],
                    defaults=unit_defaults,
                )
                if not unit_created:
                    upsert(unit, unit_defaults)
                report(f"Unit {property_obj.name} #{unit_data['unit_number']}", unit_created)

            return property_obj

        def ensure_lease(tenant_record, leased_unit):
            lease_start = today - timedelta(days=183)
            lease_end = today + timedelta(days=183)
            lease, created = Lease.objects.get_or_create(
                unit=leased_unit,
                tenant=tenant_record,
                organization=organization,
                is_active=True,
                defaults={
                    "start_date": lease_start,
                    "end_date": lease_end,
                    "monthly_rent": leased_unit.rent_amount,
                    "security_deposit": leased_unit.rent_amount,
                    "signature_status": Lease.SIGNATURE_SIGNED,
                    "tenant_signature": tenant_record.first_name,
                    "tenant_signed_date": timezone.now(),
                    "landlord_signature": "Admin",
                    "landlord_signed_date": timezone.now(),
                },
            )
            if not created:
                upsert(
                    lease,
                    {
                        "start_date": lease_start,
                        "end_date": lease_end,
                        "monthly_rent": leased_unit.rent_amount,
                        "security_deposit": leased_unit.rent_amount,
                        "signature_status": Lease.SIGNATURE_SIGNED,
                        "tenant_signature": tenant_record.first_name,
                        "tenant_signed_date": lease.tenant_signed_date or timezone.now(),
                        "landlord_signature": "Admin",
                        "landlord_signed_date": lease.landlord_signed_date or timezone.now(),
                    },
                )
            report("Tenant lease", created)
            return lease

        def ensure_payment(lease_record, payment_day):
            payment, created = Payment.objects.get_or_create(
                lease=lease_record,
                organization=organization,
                payment_date=payment_day,
                defaults={
                    "amount": lease_record.monthly_rent,
                    "payment_method": Payment.PAYMENT_METHOD_BANK_TRANSFER,
                    "status": Payment.STATUS_COMPLETED,
                    "notes": "Demo seed payment",
                },
            )
            if not created:
                upsert(
                    payment,
                    {
                        "amount": lease_record.monthly_rent,
                        "payment_method": Payment.PAYMENT_METHOD_BANK_TRANSFER,
                        "status": Payment.STATUS_COMPLETED,
                        "notes": "Demo seed payment",
                    },
                )
            report(f"Payment on {payment_day}", created)

        def ensure_notification(user_obj, title, message, is_read, notification_type="general"):
            notification, created = Notification.objects.get_or_create(
                recipient=user_obj,
                organization=organization,
                title=title,
                defaults={
                    "message": message,
                    "notification_type": notification_type,
                    "is_read": is_read,
                    "link": "",
                },
            )
            if not created:
                upsert(
                    notification,
                    {
                        "message": message,
                        "notification_type": notification_type,
                        "is_read": is_read,
                        "link": "",
                    },
                )
            report(f"Notification {title}", created)

        def ensure_work_order(vendor_record, maint_request, title, status_value):
            defaults = {
                "priority": WorkOrder.PRIORITY_MEDIUM,
                "status": status_value,
                "scheduled_date": timezone.now(),
                "estimated_cost": Decimal("495.00"),
                "description": "Seed work order for demo vendor record.",
                "property": maint_request.unit.property,
                "unit": maint_request.unit,
            }
            if status_value == WorkOrder.STATUS_COMPLETED:
                defaults["completed_date"] = timezone.now()
                defaults["actual_cost"] = Decimal("470.00")
            else:
                defaults["actual_cost"] = None

            work_order, created = WorkOrder.objects.get_or_create(
                organization=organization,
                vendor=vendor_record,
                maintenance_request=maint_request,
                title=title,
                defaults=defaults,
            )
            if not created:
                upsert(work_order, defaults)
            report(f"Work order {title}", created)
            return work_order

        properties_payload = [
            {
                "name": "Riverside Apartments",
                "address_line1": "1200 Riverside Ave",
                "city": "Denver",
                "state": "CO",
                "zip_code": "80220",
                "description": "Modern riverfront apartment community with elevators and in-unit amenities.",
                "units": [
                    {
                        "unit_number": "101",
                        "bedrooms": 2,
                        "bathrooms": 2.0,
                        "square_feet": 980,
                        "rent_amount": "2450.00",
                        "is_listed": True,
                        "listing_title": "2 BR Riverside - River View",
                        "listing_description": "Renovated open floor plan with stainless kitchen and in-unit washer.",
                        "listing_amenities": ["Washer/Dryer", "Patio", "Fitness Center", "Dishwasher"],
                        "listing_available_date": today + timedelta(days=40),
                        "listing_lease_term": "12 months",
                        "listing_deposit": "2450.00",
                        "listing_contact_email": "leasing@onyxpm.demo",
                        "listing_contact_phone": "(555) 101-1101",
                    },
                    {
                        "unit_number": "102",
                        "bedrooms": 2,
                        "bathrooms": 1.0,
                        "square_feet": 860,
                        "rent_amount": "2280.00",
                    },
                    {
                        "unit_number": "203",
                        "bedrooms": 3,
                        "bathrooms": 2.0,
                        "square_feet": 1250,
                        "rent_amount": "2950.00",
                    },
                    {
                        "unit_number": "204",
                        "bedrooms": 1,
                        "bathrooms": 1.0,
                        "square_feet": 740,
                        "rent_amount": "2020.00",
                    },
                ],
            },
            {
                "name": "Oak Street Duplex",
                "address_line1": "410 Oak Street",
                "address_line2": "Suite 2",
                "city": "Denver",
                "state": "CO",
                "zip_code": "80203",
                "description": "Quiet mixed-use building with two-unit duplex style floorplans.",
                "units": [
                    {
                        "unit_number": "1A",
                        "bedrooms": 2,
                        "bathrooms": 1.0,
                        "square_feet": 1020,
                        "rent_amount": "2350.00",
                    },
                    {
                        "unit_number": "2B",
                        "bedrooms": 3,
                        "bathrooms": 2.0,
                        "square_feet": 1360,
                        "rent_amount": "2850.00",
                    },
                ],
            },
        ]

        seeded_properties = [ensure_property(p) for p in properties_payload]

        # --- Demo Tenant ---
        demo_tenant_user, tenant_user_created = ensure_user(
            "demo-tenant",
            "demo-tenant@onyx-pm.com",
            "demo-tenant",
        )
        report("Demo tenant user", tenant_user_created)

        tenant_record, tenant_record_created = Tenant.objects.get_or_create(
            organization=organization,
            email="demo-tenant@onyx-pm.com",
            defaults={
                "first_name": "Ava",
                "last_name": "Taylor",
                "phone": "(555) 555-0101",
                "date_of_birth": today.replace(year=today.year - 28),
            },
        )
        if not tenant_record_created:
            upsert(
                tenant_record,
                {
                    "first_name": "Ava",
                    "last_name": "Taylor",
                    "phone": "(555) 555-0101",
                    "date_of_birth": today.replace(year=today.year - 28),
                },
            )
        report("Demo tenant record", tenant_record_created)
        ensure_profile(
            demo_tenant_user,
            UserProfile.ROLE_TENANT,
            tenant_obj=tenant_record,
            is_org_admin=False,
        )

        sample_unit = Unit.objects.filter(organization=organization, is_listed=True).first()
        if not sample_unit:
            sample_unit = Unit.objects.filter(organization=organization).first()

        tenant_lease = ensure_lease(tenant_record, sample_unit)

        for i in range(1, 4):
            payment_day = today - timedelta(days=30 * i)
            ensure_payment(tenant_lease, payment_day)

        maintenance_request, maintenance_created = MaintenanceRequest.objects.get_or_create(
            organization=organization,
            tenant=tenant_record,
            unit=sample_unit,
            title="Leaky kitchen faucet",
            defaults={
                "category": MaintenanceRequest.CATEGORY_PLUMBING,
                "description": "Water pressure has dropped and the faucet drips intermittently.",
                "priority": MaintenanceRequest.PRIORITY_MEDIUM,
                "status": MaintenanceRequest.STATUS_SUBMITTED,
            },
        )
        if not maintenance_created:
            upsert(
                maintenance_request,
                {
                    "category": MaintenanceRequest.CATEGORY_PLUMBING,
                    "description": "Water pressure has dropped and the faucet drips intermittently.",
                    "priority": MaintenanceRequest.PRIORITY_MEDIUM,
                    "status": MaintenanceRequest.STATUS_SUBMITTED,
                },
            )
        report("Open maintenance request", maintenance_created)

        ensure_notification(
            demo_tenant_user,
            "Welcome to Onyx Properties",
            "Your demo tenant account is active. You can now use the tenant portal.",
            False,
            notification_type="general",
        )
        ensure_notification(
            demo_tenant_user,
            "Rent posted",
            "Your latest rent payment has been posted.",
            True,
            notification_type="rent_due",
        )

        # --- Demo Vendor ---
        demo_vendor_user, vendor_user_created = ensure_user(
            "demo-vendor",
            "demo-vendor@onyx-pm.com",
            "demo-vendor",
        )
        report("Demo vendor user", vendor_user_created)

        vendor_profile = ensure_profile(
            demo_vendor_user,
            UserProfile.ROLE_STAFF,
            tenant_obj=None,
            is_org_admin=False,
        )
        if (
            vendor_profile.role != UserProfile.ROLE_STAFF
            or vendor_profile.tenant_id is not None
            or vendor_profile.is_org_admin
            or not vendor_profile.email_verified
            or vendor_profile.organization_id != organization.id
        ):
            vendor_profile.role = UserProfile.ROLE_STAFF
            vendor_profile.tenant = None
            vendor_profile.is_org_admin = False
            vendor_profile.email_verified = True
            vendor_profile.organization = organization
            vendor_profile.save(
                update_fields=[
                    "role",
                    "tenant",
                    "is_org_admin",
                    "email_verified",
                    "organization",
                ]
            )
            self.stdout.write("Demo vendor profile: updated to staff role")

        vendor_record, vendor_record_created = Vendor.objects.get_or_create(
            organization=organization,
            user=demo_vendor_user,
            defaults={
                "name": "Premier Plumbing Co.",
                "contact_name": "Jordan Lee",
                "email": "billing@premierplumbing.demo",
                "phone": "(555) 555-0220",
                "portal_enabled": True,
                "category": "plumbing",
                "tax_id": "98-7654321",
                "is_1099_eligible": True,
                "notes": "Preferred demo plumbing partner.",
                "is_active": True,
                "address": "2140 Market St, Denver, CO 80202",
            },
        )
        if not vendor_record_created:
            upsert(
                vendor_record,
                {
                    "name": "Premier Plumbing Co.",
                    "contact_name": "Jordan Lee",
                    "email": "billing@premierplumbing.demo",
                    "phone": "(555) 555-0220",
                    "portal_enabled": True,
                    "category": "plumbing",
                    "tax_id": "98-7654321",
                    "is_1099_eligible": True,
                    "notes": "Preferred demo plumbing partner.",
                    "is_active": True,
                    "address": "2140 Market St, Denver, CO 80202",
                },
            )
        report("Demo vendor record", vendor_record_created)

        work_order_completed = ensure_work_order(
            vendor_record,
            maintenance_request,
            "Replace kitchen faucet valve",
            WorkOrder.STATUS_COMPLETED,
        )
        ensure_work_order(
            vendor_record,
            maintenance_request,
            "Inspect water heater",
            WorkOrder.STATUS_IN_PROGRESS,
        )

        vendor_invoice, invoice_created = VendorInvoice.objects.get_or_create(
            organization=organization,
            work_order=work_order_completed,
            vendor=vendor_record,
            defaults={
                "invoice_number": "VP-2026-001",
                "amount": Decimal("470.00"),
                "description": "Plumbing repair for unit with leaky kitchen faucet.",
                "status": VendorInvoice.STATUS_APPROVED,
            },
        )
        if not invoice_created:
            vendor_invoice.status = VendorInvoice.STATUS_APPROVED
            if not vendor_invoice.approved_at:
                vendor_invoice.approved_at = timezone.now()
            vendor_invoice.save(update_fields=["status", "approved_at"])
        report("Demo vendor invoice", invoice_created)

        # --- Leads ---
        leads_payload = [
            {
                "first_name": "Noah",
                "last_name": "Caldwell",
                "email": "noah.caldwell@example.com",
                "phone": "(555) 555-0301",
                "stage": Lead.STAGE_NEW,
                "priority": Lead.PRIORITY_WARM,
                "property": seeded_properties[0],
                "unit": sample_unit,
                "desired_move_in": today + timedelta(days=14),
                "budget_min": Decimal("1900.00"),
                "budget_max": Decimal("2600.00"),
                "bedrooms_needed": 2,
            },
            {
                "first_name": "Maya",
                "last_name": "Lopez",
                "email": "maya.lopez@example.com",
                "phone": "(555) 555-0332",
                "stage": Lead.STAGE_TOUR_COMPLETED,
                "priority": Lead.PRIORITY_HOT,
                "property": seeded_properties[1],
                "unit": None,
                "desired_move_in": today + timedelta(days=21),
                "budget_min": Decimal("2200.00"),
                "budget_max": Decimal("3000.00"),
                "bedrooms_needed": 2,
            },
            {
                "first_name": "Evelyn",
                "last_name": "Park",
                "email": "evelyn.park@example.com",
                "phone": "(555) 555-0343",
                "stage": Lead.STAGE_APPLIED,
                "priority": Lead.PRIORITY_WARM,
                "property": seeded_properties[0],
                "unit": seeded_properties[0].units.first(),
                "desired_move_in": today + timedelta(days=7),
                "budget_min": Decimal("2400.00"),
                "budget_max": Decimal("3100.00"),
                "bedrooms_needed": 3,
            },
        ]

        for lead in leads_payload:
            lead_obj, lead_created = Lead.objects.get_or_create(
                organization=organization,
                email=lead["email"],
                stage=lead["stage"],
                defaults={
                    "first_name": lead["first_name"],
                    "last_name": lead["last_name"],
                    "phone": lead["phone"],
                    "source": Lead.SOURCE_LISTING,
                    "priority": lead["priority"],
                    "property": lead["property"],
                    "unit": lead["unit"],
                    "desired_move_in": lead["desired_move_in"],
                    "budget_min": lead["budget_min"],
                    "budget_max": lead["budget_max"],
                    "bedrooms_needed": lead["bedrooms_needed"],
                },
            )
            if not lead_created:
                upsert(
                    lead_obj,
                    {
                        "first_name": lead["first_name"],
                        "last_name": lead["last_name"],
                        "phone": lead["phone"],
                        "source": Lead.SOURCE_LISTING,
                        "priority": lead["priority"],
                        "property": lead["property"],
                        "unit": lead["unit"],
                        "desired_move_in": lead["desired_move_in"],
                        "budget_min": lead["budget_min"],
                        "budget_max": lead["budget_max"],
                        "bedrooms_needed": lead["bedrooms_needed"],
                    },
                )
            report(f"Lead {lead['first_name']} {lead['last_name']} ({lead['stage']})", lead_created)

        # --- Chart of Accounts ---
        seed_chart_accounts = getattr(
            properties_utils,
            "seed_default_chart_of_accounts",
            None,
        ) or getattr(properties_utils, "seed_chart_of_accounts", None)
        if seed_chart_accounts:
            seed_chart_accounts(organization)
            self.stdout.write("Seeded default chart of accounts")
        else:
            self.stdout.write("Chart of accounts seed helper not found")

        # --- Journal Entries ---
        def get_chart_account(account_code, fallback_name=None):
            acct = AccountingCategory.objects.filter(
                organization=organization,
                account_code=account_code,
            ).first()
            if not acct and fallback_name:
                acct = AccountingCategory.objects.filter(
                    organization=organization,
                    name=fallback_name,
                ).first()
            return acct

        def ensure_journal_line(entry_obj, account_obj, debit_amount, credit_amount, description):
            if not account_obj:
                return
            line, line_created = JournalEntryLine.objects.get_or_create(
                journal_entry=entry_obj,
                account=account_obj,
                defaults={
                    "organization": organization,
                    "debit_amount": debit_amount,
                    "credit_amount": credit_amount,
                    "description": description,
                },
            )
            if not line_created:
                upsert(
                    line,
                    {
                        "organization": organization,
                        "debit_amount": debit_amount,
                        "credit_amount": credit_amount,
                        "description": description,
                    },
                )
            report(f"Journal line {description}", line_created)

        rent_entry, rent_entry_created = JournalEntry.objects.get_or_create(
            organization=organization,
            memo="Demo rent payment",
            source_type="demo_seed_rent",
            defaults={
                "entry_date": today,
                "status": JournalEntry.STATUS_POSTED,
                "created_by": user,
                "posted_at": timezone.now(),
            },
        )
        if not rent_entry_created and rent_entry.status != JournalEntry.STATUS_POSTED:
            rent_entry.status = JournalEntry.STATUS_POSTED
            rent_entry.posted_at = timezone.now()
            rent_entry.save(update_fields=["status", "posted_at"])
        report("Journal entry (rent payment)", rent_entry_created)

        rent_asset = get_chart_account("1100")
        rental_income = get_chart_account("4100")
        if rent_asset and rental_income:
            ensure_journal_line(
                rent_entry,
                rent_asset,
                tenant_lease.monthly_rent,
                Decimal("0.00"),
                "Rent payment received",
            )
            ensure_journal_line(
                rent_entry,
                rental_income,
                Decimal("0.00"),
                tenant_lease.monthly_rent,
                "Rent revenue posted",
            )
        else:
            self.stdout.write("Skipping rent journal entry lines: missing chart accounts")

        expense_entry, expense_entry_created = JournalEntry.objects.get_or_create(
            organization=organization,
            memo="Demo expense entry",
            source_type="demo_seed_expense",
            defaults={
                "entry_date": today,
                "status": JournalEntry.STATUS_POSTED,
                "created_by": user,
                "posted_at": timezone.now(),
            },
        )
        if not expense_entry_created and expense_entry.status != JournalEntry.STATUS_POSTED:
            expense_entry.status = JournalEntry.STATUS_POSTED
            expense_entry.posted_at = timezone.now()
            expense_entry.save(update_fields=["status", "posted_at"])
        report("Journal entry (expense)", expense_entry_created)

        repair_expense = get_chart_account("5100")
        accounts_payable = get_chart_account("2010")
        if repair_expense and accounts_payable:
            ensure_journal_line(
                expense_entry,
                repair_expense,
                Decimal("520.00"),
                Decimal("0.00"),
                "Repairs and maintenance expense",
            )
            ensure_journal_line(
                expense_entry,
                accounts_payable,
                Decimal("0.00"),
                Decimal("520.00"),
                "Accounts payable for vendor invoice",
            )
        else:
            self.stdout.write("Skipping expense journal entry lines: missing chart accounts")

        # --- Demo SP ---
        fs_org_name = "Premier Plumbing Co."
        fs_username = "demo-fs"
        fs_email = "demo-fs@onyx-pm.com"
        fs_password = "demo-fs"

        fs_user, fs_user_created = ensure_user(
            fs_username,
            fs_email,
            fs_password,
        )
        report("Demo SP user", fs_user_created)

        fs_organization = Organization.objects.filter(owner=fs_user).filter(
            name=fs_org_name
        ).first()
        if not fs_organization:
            fs_organization = Organization.objects.filter(name=fs_org_name).first()
        if not fs_organization:
            fs_organization = Organization.objects.create(
                owner=fs_user,
                name=fs_org_name,
                vertical=Organization.VERTICAL_FS,
            )
            fs_org_created = True
        else:
            fs_org_created = False

        upsert(
            fs_organization,
            {
                "owner": fs_user,
                "name": fs_org_name,
                "vertical": Organization.VERTICAL_FS,
                "onboarding_completed": True,
            },
        )
        self.stdout.write(f"Demo SP organization: {'created' if fs_org_created else 'already exists'}")

        fs_profile, fs_profile_created = UserProfile.objects.get_or_create(
            user=fs_user,
            defaults={
                "role": UserProfile.ROLE_ADMIN,
                "tenant": None,
                "organization": fs_organization,
                "is_org_admin": True,
                "email_verified": True,
            },
        )
        if (
            fs_profile.role != UserProfile.ROLE_ADMIN
            or fs_profile.organization_id != fs_organization.id
            or not fs_profile.is_org_admin
            or not fs_profile.email_verified
        ):
            fs_profile.role = UserProfile.ROLE_ADMIN
            fs_profile.tenant = None
            fs_profile.organization = fs_organization
            fs_profile.is_org_admin = True
            fs_profile.email_verified = True
            fs_profile.save(
                update_fields=[
                    "role",
                    "tenant",
                    "organization",
                    "is_org_admin",
                    "email_verified",
                ]
            )
        report("Demo SP user profile", fs_profile_created)

        fs_vendor, fs_vendor_created = Vendor.objects.get_or_create(
            organization=fs_organization,
            user=fs_user,
            defaults={
                "name": fs_org_name,
                "contact_name": "Premier Services Team",
                "email": "service@premierplumbing.demo",
                "phone": "(555) 555-0200",
                "portal_enabled": True,
                "category": "plumbing",
                "tax_id": "98-7654321",
                "is_1099_eligible": True,
                "notes": "Auto-created Service Pro vendor account.",
                "is_active": True,
                "address": "2140 Market St, Denver, CO 80202",
            },
        )
        if not fs_vendor_created:
            upsert(
                fs_vendor,
                {
                    "name": fs_org_name,
                    "contact_name": "Premier Services Team",
                    "email": "service@premierplumbing.demo",
                    "phone": "(555) 555-0200",
                    "portal_enabled": True,
                    "category": "plumbing",
                    "tax_id": "98-7654321",
                    "is_1099_eligible": True,
                    "notes": "Auto-created Service Pro vendor account.",
                    "is_active": True,
                    "organization": fs_organization,
                    "address": "2140 Market St, Denver, CO 80202",
                },
            )
        report("Demo SP vendor record", fs_vendor_created)
