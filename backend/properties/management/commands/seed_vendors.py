import random
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from properties.models import (
    AccountingCategory,
    Bill,
    BillPayment,
    Organization,
    Property,
    Unit,
    Vendor,
    WorkOrder,
)
from . import seed_utils


class Command(BaseCommand):
    help = "Seed demo vendors, bills, and work orders."

    def add_arguments(self, parser):
        parser.add_argument(
            "--seed",
            type=int,
            default=seed_utils.DEFAULT_SEED,
            help="Deterministic random seed.",
        )
        parser.add_argument(
            "--scale",
            type=str,
            default="standard",
            choices=sorted(seed_utils.DEMO_PRESETS.keys()),
            help="Demo scale preset.",
        )
        parser.add_argument(
            "--vendor-count",
            type=int,
            help="Target number of vendors to generate.",
        )
        parser.add_argument(
            "--work-order-count",
            type=int,
            help="Target number of work orders to generate.",
        )
        parser.add_argument(
            "--append",
            action="store_true",
            help="Append generated rows instead of resetting generated work orders.",
        )

    VENDORS = [
        {
            "name": "ABC Plumbing",
            "category": "plumbing",
            "specialty": "plumbing",
            "is_1099_eligible": True,
            "contact_name": "Ava Brooks",
            "email": "dispatch@abcplumbing.com",
            "phone": "(800) 555-1024",
            "address": "1240 Market Street, Knoxville, TN 37902",
            "notes": "Main plumbing partner for emergency and preventative work.",
            "is_active": True,
        },
        {
            "name": "QuickFix Electrical",
            "category": "electrical",
            "specialty": "electrical",
            "is_1099_eligible": True,
            "contact_name": "Daniel Reyes",
            "email": "dispatch@quickfixelectric.com",
            "phone": "(800) 555-1133",
            "address": "3318 River Road, Knoxville, TN 37917",
            "notes": "Licensed electrician for all emergency service calls.",
            "is_active": True,
        },
        {
            "name": "Green Lawn Landscaping",
            "category": "landscaping",
            "specialty": "landscaping",
            "is_1099_eligible": True,
            "contact_name": "Maya Patel",
            "email": "hello@greenlawnlandscaping.com",
            "phone": "(800) 555-2247",
            "address": "892 Oak Ridge Road, Knoxville, TN 37919",
            "notes": "Provides recurring lawn care and snow removal.",
            "is_active": True,
        },
        {
            "name": "Summit Appliance Care",
            "category": "general_maintenance",
            "specialty": "general",
            "is_1099_eligible": False,
            "contact_name": "Marcus Doyle",
            "email": "service@summitappliancecare.com",
            "phone": "(800) 555-4462",
            "address": "5059 Main Street, Knoxville, TN 37920",
            "notes": "Reliable tenant-communication backup vendor for common repairs.",
            "is_active": True,
        },
    ]

    VENDOR_BILLS = [
        {
            "vendor": "ABC Plumbing",
            "bill_number": "ABC-PLUMB-2026-001",
            "description": "Emergency pipe repair on unit 2B",
            "amount": Decimal("650.00"),
            "tax_amount": Decimal("52.00"),
            "days_ago": 3,
            "due_days": 14,
            "status": "paid",
            "category_name": "Repairs & Maintenance",
            "is_recurring": False,
            "payment_amount": Decimal("702.00"),
            "payment_method": BillPayment.PAYMENT_METHOD_CHECK,
        },
        {
            "vendor": "QuickFix Electrical",
            "bill_number": "QFIX-ELEC-2026-002",
            "description": "Monthly electrical inspection + service",
            "amount": Decimal("280.00"),
            "tax_amount": Decimal("22.40"),
            "days_ago": 10,
            "due_days": 30,
            "status": "pending",
            "category_name": "Repairs & Maintenance",
            "is_recurring": True,
            "recurring_frequency": Bill.BILL_RECURRENCE_MONTHLY,
        },
        {
            "vendor": "Green Lawn Landscaping",
            "bill_number": "GREEN-LAWN-2026-001",
            "description": "Monthly landscaping service",
            "amount": Decimal("420.00"),
            "tax_amount": Decimal("33.60"),
            "days_ago": 7,
            "due_days": 20,
            "status": "partial",
            "category_name": "Landscaping",
            "is_recurring": True,
            "recurring_frequency": Bill.BILL_RECURRENCE_MONTHLY,
            "payment_amount": Decimal("226.80"),
            "payment_method": BillPayment.PAYMENT_METHOD_BANK_TRANSFER,
        },
        {
            "vendor": "Green Lawn Landscaping",
            "bill_number": "GREEN-LAWN-2026-002",
            "description": "Quarterly leaf clean-up and mulch refresh",
            "amount": Decimal("190.00"),
            "tax_amount": Decimal("15.20"),
            "days_ago": 25,
            "due_days": 18,
            "status": Bill.STATUS_OVERDUE,
            "category_name": "Landscaping",
            "is_recurring": False,
        },
        {
            "vendor": "Summit Appliance Care",
            "bill_number": "SUMMIT-2026-003",
            "description": "Repair invoice for appliance diagnostics",
            "amount": Decimal("310.00"),
            "tax_amount": Decimal("24.80"),
            "days_ago": 14,
            "due_days": 21,
            "status": Bill.STATUS_PAID,
            "category_name": "Repairs & Maintenance",
            "is_recurring": False,
            "payment_amount": Decimal("334.80"),
            "payment_method": BillPayment.PAYMENT_METHOD_CASH,
        },
    ]

    VENDOR_WORK_ORDERS = [
        {
            "vendor": "ABC Plumbing",
            "title": "Emergency pipe repair - Unit 204",
            "description": "Emergency pipe leak in tenant bathroom requiring same-day repair.",
            "status": WorkOrder.STATUS_IN_PROGRESS,
            "priority": WorkOrder.PRIORITY_HIGH,
            "job_type": WorkOrder.JOB_TYPE_REPAIR,
            "property_index": 0,
            "unit_index": 0,
            "bill_number": "ABC-PLUMB-2026-001",
            "estimated_cost": Decimal("650.00"),
            "actual_cost": Decimal("520.00"),
        },
        {
            "vendor": "QuickFix Electrical",
            "title": "Replace breaker panel in Unit 101",
            "description": "Replace tripped breaker and inspect wiring in hallway closet.",
            "status": WorkOrder.STATUS_ASSIGNED,
            "priority": WorkOrder.PRIORITY_MEDIUM,
            "job_type": WorkOrder.JOB_TYPE_REPAIR,
            "property_index": 0,
            "unit_index": 1,
            "bill_number": "QFIX-ELEC-2026-002",
            "estimated_cost": Decimal("280.00"),
        },
        {
            "vendor": "Green Lawn Landscaping",
            "title": "Monthly grounds maintenance",
            "description": "Routine lawn and pathway care for Building A common areas.",
            "status": WorkOrder.STATUS_COMPLETED,
            "priority": WorkOrder.PRIORITY_LOW,
            "job_type": WorkOrder.JOB_TYPE_SERVICE,
            "property_index": 0,
            "unit_index": None,
            "bill_number": "GREEN-LAWN-2026-001",
            "estimated_cost": Decimal("420.00"),
            "actual_cost": Decimal("405.00"),
        },
        {
            "vendor": "Green Lawn Landscaping",
            "title": "Apply winter mulch and leaf sweep",
            "description": "Quarterly outdoor maintenance and cleanup for drive lanes.",
            "status": WorkOrder.STATUS_ASSIGNED,
            "priority": WorkOrder.PRIORITY_LOW,
            "job_type": WorkOrder.JOB_TYPE_MAINTENANCE,
            "property_index": 1,
            "unit_index": None,
            "bill_number": "GREEN-LAWN-2026-002",
            "estimated_cost": Decimal("190.00"),
        },
    ]

    def handle(self, *args, **options):
        profile = seed_utils.build_demo_profile(options)
        random.seed(profile["seed"])
        target_vendor_count = max(1, int(profile.get("vendor_count") or 1))
        target_work_order_count = max(1, int(profile.get("work_order_count") or 1))

        with transaction.atomic():
            organization = self._resolve_organization()
            if not organization:
                raise CommandError("No organization available for seeding vendors.")

            today = timezone.now().date()
            properties = list(Property.objects.filter(organization=organization).order_by("id"))
            if not profile.get("append"):
                WorkOrder.objects.filter(
                    organization=organization,
                    vendor_notes__icontains="Seeded work order",
                ).delete()

            vendors_created = 0
            bills_created = 0
            work_orders_created = 0
            vendor_payloads = list(self.VENDORS)
            if len(vendor_payloads) > target_vendor_count:
                vendor_payloads = vendor_payloads[:target_vendor_count]
            while len(vendor_payloads) < target_vendor_count:
                vendor_payloads.append(self._generated_vendor_payload(len(vendor_payloads) + 1))

            for vendor_payload in vendor_payloads:
                vendor, created_vendor = Vendor.objects.get_or_create(
                    organization=organization,
                    name=vendor_payload["name"],
                    defaults={
                        "category": vendor_payload["category"],
                        "specialty": vendor_payload["specialty"],
                        "is_1099_eligible": vendor_payload["is_1099_eligible"],
                        "contact_name": vendor_payload["contact_name"],
                        "email": vendor_payload["email"],
                        "phone": vendor_payload["phone"],
                        "address": vendor_payload["address"],
                        "notes": vendor_payload["notes"],
                        "is_active": vendor_payload["is_active"],
                    },
                )
                if created_vendor:
                    vendors_created += 1

                vendor.category = vendor_payload["category"]
                vendor.specialty = vendor_payload["specialty"]
                vendor.is_1099_eligible = vendor_payload["is_1099_eligible"]
                vendor.contact_name = vendor_payload["contact_name"]
                vendor.email = vendor_payload["email"]
                vendor.phone = vendor_payload["phone"]
                vendor.address = vendor_payload["address"]
                vendor.notes = vendor_payload["notes"]
                vendor.is_active = vendor_payload["is_active"]
                vendor.save(
                    update_fields=[
                        "category",
                        "specialty",
                        "is_1099_eligible",
                        "contact_name",
                        "email",
                        "phone",
                        "address",
                        "notes",
                        "is_active",
                    ]
                )

                for bill in self._bills_for_vendor(vendor_payload["name"]):
                    bills_created += self._create_vendor_bill(
                        vendor,
                        organization,
                        properties,
                        bill,
                        today,
                    )

                for work_order_seed in self._work_orders_for_vendor(vendor_payload["name"]):
                    work_orders_created += self._create_vendor_work_order(
                        vendor,
                        organization,
                        properties,
                        work_order_seed,
                        today,
                    )

            generated_work_orders = self._create_generated_work_orders(
                organization=organization,
                properties=properties,
                today=today,
                target_count=target_work_order_count,
                existing_count=work_orders_created,
            )
            work_orders_created += generated_work_orders

            self.stdout.write(
                self.style.SUCCESS(
                    f"Seeded {vendors_created} new vendors ({target_vendor_count} target), "
                    f"{bills_created} bills, and {work_orders_created} work orders "
                    f"({target_work_order_count} target)"
                )
            )

    def _resolve_organization(self):
        superuser = User.objects.filter(is_superuser=True).order_by("id").first()
        if superuser:
            organization = Organization.objects.filter(owner=superuser, name="Onyx Properties").first()
            if organization:
                return organization
            organization = Organization.objects.filter(owner=superuser, name="Demo Properties").first()
            if organization:
                return organization
            organization = Organization.objects.filter(owner=superuser).first()
            if organization:
                return organization

        organization = Organization.objects.filter(name__in=["Demo Properties", "Onyx Properties"]).order_by("id").first()
        if organization:
            return organization

        organization = Organization.objects.order_by("id").first()
        if organization:
            return organization

        if not superuser:
            superuser = User.objects.create_superuser(
                username="admin",
                email="admin@onyx-pm.com",
                password="Admin2026!",
            )
        return Organization.objects.create(name="Onyx Properties", owner=superuser)

    def _bill_category(self, organization, category_name):
        # Use chart entries where available, fallback to custom non-system categories if missing.
        category = AccountingCategory.objects.filter(
            organization=organization,
            name=category_name,
            is_system=True,
        ).first() or AccountingCategory.objects.filter(
            organization=organization,
            name=category_name,
            is_system=False,
        ).first()

        if category:
            return category

        return AccountingCategory.objects.create(
            organization=organization,
            name=category_name,
            category_type=AccountingCategory.TYPE_EXPENSE,
            is_system=False,
            is_active=True,
        )

    def _bills_for_vendor(self, vendor_name):
        return [
            bill for bill in self.VENDOR_BILLS if bill.get("vendor") == vendor_name
        ]

    def _work_orders_for_vendor(self, vendor_name):
        return [
            work_order for work_order in self.VENDOR_WORK_ORDERS if work_order.get("vendor") == vendor_name
        ]

    def _property_by_index(self, properties, index):
        if not properties:
            return None
        return properties[index % len(properties)]

    def _unit_for_property(self, property_obj, index):
        if not property_obj:
            return None
        units = list(Unit.objects.filter(property=property_obj).order_by("id"))
        if not units:
            return None
        return units[index % len(units)]

    def _create_vendor_bill(self, vendor, organization, properties, payload, today):
        bill_date = today - timedelta(days=payload["days_ago"])
        due_date = bill_date + timedelta(days=payload["due_days"])
        total_amount = payload["amount"] + payload["tax_amount"]
        payment_amount = payload.get("payment_amount") or Decimal("0.00")

        property_obj = self._property_by_index(properties, len(payload.get("bill_number", "")) % max(len(properties), 1))
        unit_obj = (
            self._unit_for_property(property_obj, len(payload.get("bill_number", "")))
            if property_obj
            else None
        )

        bill, created = Bill.objects.get_or_create(
            organization=organization,
            vendor=vendor,
            bill_number=payload["bill_number"],
            defaults={
                "property": property_obj,
                "unit": unit_obj,
                "description": payload["description"],
                "category": self._bill_category(organization, payload["category_name"]),
                "amount": payload["amount"],
                "tax_amount": payload["tax_amount"],
                "total_amount": total_amount,
                "amount_paid": payment_amount,
                "balance_due": total_amount - payment_amount,
                "bill_date": bill_date,
                "due_date": due_date,
                "status": payload["status"],
                "is_recurring": payload.get("is_recurring", False),
                "recurring_frequency": payload.get(
                    "recurring_frequency", Bill.BILL_RECURRING_CHOICES[0][0]
                )
                if payload.get("is_recurring", False)
                else "",
                "notes": "Seeded vendor bill",
            },
        )

        if not created:
            updates = {
                "property": property_obj,
                "unit": unit_obj,
                "description": payload["description"],
                "category": self._bill_category(organization, payload["category_name"]),
                "amount": payload["amount"],
                "tax_amount": payload["tax_amount"],
                "total_amount": total_amount,
                "amount_paid": payment_amount,
                "balance_due": total_amount - payment_amount,
                "bill_date": bill_date,
                "due_date": due_date,
                "status": payload["status"],
                "is_recurring": payload.get("is_recurring", False),
                "recurring_frequency": payload.get(
                    "recurring_frequency", Bill.BILL_RECURRING_CHOICES[0][0]
                ) if payload.get("is_recurring", False) else "",
                "notes": "Seeded vendor bill",
            }
            dirty_fields = [
                field
                for field, value in updates.items()
                if getattr(bill, field) != value
            ]
            if dirty_fields:
                for field in dirty_fields:
                    setattr(bill, field, updates[field])
                bill.save(update_fields=dirty_fields)

        payment_amount = payload.get("payment_amount")
        if not payment_amount:
            return int(created)

        payment_ref = f"SEED-{payload['bill_number']}"
        payment_method = payload.get(
            "payment_method",
            BillPayment.PAYMENT_METHOD_BANK_TRANSFER,
        )
        payment_date = bill_date + timedelta(days=min(payload["days_ago"], 3))

        payment, payment_created = BillPayment.objects.get_or_create(
            organization=organization,
            bill=bill,
            reference=payment_ref,
            defaults={
                "amount": payment_amount,
                "payment_date": payment_date,
                "payment_method": payment_method,
                "notes": "Seeded bill payment",
            },
        )
        if not payment_created:
            payment.amount = payment_amount
            payment.payment_date = payment_date
            payment.payment_method = payment_method
            payment.save(update_fields=["amount", "payment_date", "payment_method"])

        bill.refresh_from_db()
        return int(created) + (1 if payment_created else 0)

    def _create_vendor_work_order(
        self,
        vendor,
        organization,
        properties,
        payload,
        today,
    ):
        property_obj = self._property_by_index(properties, payload.get("property_index", 0))
        unit_obj = None
        if payload.get("unit_index") is not None:
            unit_obj = self._unit_for_property(property_obj, payload["unit_index"])

        bill_number = payload.get("bill_number")
        bill = None
        if bill_number:
            bill = Bill.objects.filter(
                organization=organization,
                bill_number=bill_number,
            ).first()

        work_order, created = WorkOrder.objects.get_or_create(
            organization=organization,
            vendor=vendor,
            title=payload["title"],
            defaults={
                "description": payload["description"],
                "status": payload["status"],
                "priority": payload["priority"],
                "job_type": payload["job_type"],
                "property": property_obj,
                "unit": unit_obj,
                "bill": bill,
                "estimated_cost": payload["estimated_cost"],
                "actual_cost": payload.get("actual_cost"),
                "vendor_notes": "Seeded work order for demo data.",
                "scheduled_date": timezone.now(),
                "completed_date": timezone.now() if payload["status"] == WorkOrder.STATUS_COMPLETED else None,
            },
        )

        if not created:
            updates = {
                "description": payload["description"],
                "status": payload["status"],
                "priority": payload["priority"],
                "job_type": payload["job_type"],
                "property": property_obj,
                "unit": unit_obj,
                "bill": bill,
                "estimated_cost": payload["estimated_cost"],
                "actual_cost": payload.get("actual_cost"),
            }
            dirty_fields = [
                field
                for field, value in updates.items()
                if getattr(work_order, field) != value
            ]
            if dirty_fields:
                for field in dirty_fields:
                    setattr(work_order, field, updates[field])
                work_order.save(update_fields=dirty_fields)

        return int(created)

    def _generated_vendor_payload(self, index):
        category_map = [
            ("plumbing", "plumbing"),
            ("electrical", "electrical"),
            ("hvac", "hvac"),
            ("cleaning", "cleaning"),
            ("pest_control", "pest_control"),
            ("landscaping", "landscaping"),
        ]
        category, specialty = category_map[(index - 1) % len(category_map)]
        label = category.replace("_", " ").title()
        slug = category.replace("_", "")
        return {
            "name": f"{label} Partner {index}",
            "category": category,
            "specialty": specialty if specialty in dict(Vendor.SPECIALTY_CHOICES) else "other",
            "is_1099_eligible": True,
            "contact_name": f"Dispatch {index}",
            "email": f"{slug}.partner.{index}@example.com",
            "phone": f"(800) 555-{1000 + index:04d}",
            "address": f"{100 + index} Service Way, Knoxville, TN 379{10 + (index % 20):02d}",
            "notes": f"Seeded {label.lower()} vendor.",
            "is_active": True,
        }

    def _create_generated_work_orders(
        self,
        organization,
        properties,
        today,
        target_count,
        existing_count,
    ):
        if existing_count >= target_count:
            return 0

        vendors = list(Vendor.objects.filter(organization=organization).order_by("id"))
        if not vendors:
            return 0

        generated = 0
        statuses = [
            WorkOrder.STATUS_ASSIGNED,
            WorkOrder.STATUS_IN_PROGRESS,
            WorkOrder.STATUS_COMPLETED,
            WorkOrder.STATUS_CANCELLED,
        ]
        priorities = [
            WorkOrder.PRIORITY_LOW,
            WorkOrder.PRIORITY_MEDIUM,
            WorkOrder.PRIORITY_HIGH,
            WorkOrder.PRIORITY_EMERGENCY,
        ]
        job_types = [
            WorkOrder.JOB_TYPE_REPAIR,
            WorkOrder.JOB_TYPE_MAINTENANCE,
            WorkOrder.JOB_TYPE_SERVICE,
            WorkOrder.JOB_TYPE_INSPECTION,
        ]

        work_order_index = 0
        max_iterations = max(target_count * 3, 300)
        while existing_count + generated < target_count and work_order_index < max_iterations:
            vendor = vendors[work_order_index % len(vendors)]
            property_obj = self._property_by_index(properties, work_order_index)
            unit_obj = self._unit_for_property(property_obj, work_order_index) if property_obj else None
            status = random.choices(statuses, weights=[0.34, 0.28, 0.30, 0.08], k=1)[0]
            scheduled_date = timezone.now() + timedelta(days=random.randint(-45, 60))
            title = f"{vendor.name} Service Ticket {work_order_index + 1}"
            notes = "Seeded work order for expanded vendor demo data."

            _, created = WorkOrder.objects.get_or_create(
                organization=organization,
                vendor=vendor,
                title=title,
                defaults={
                    "description": f"{vendor.name} scheduled for {random.choice(['repair', 'inspection', 'maintenance'])} follow-up.",
                    "status": status,
                    "priority": random.choice(priorities),
                    "job_type": random.choice(job_types),
                    "property": property_obj,
                    "unit": unit_obj,
                    "estimated_cost": Decimal(str(random.randint(120, 1400))),
                    "actual_cost": (
                        Decimal(str(random.randint(100, 1200)))
                        if status == WorkOrder.STATUS_COMPLETED
                        else None
                    ),
                    "vendor_notes": notes,
                    "landlord_notes": "Auto-generated by seed_vendors heavy pipeline.",
                    "scheduled_date": scheduled_date,
                    "scheduled_end": scheduled_date + timedelta(hours=2),
                    "completed_date": (
                        scheduled_date + timedelta(hours=3)
                        if status == WorkOrder.STATUS_COMPLETED
                        else None
                    ),
                },
            )
            generated += int(created)
            work_order_index += 1

        return generated
