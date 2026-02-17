"""Seed work orders for the FS demo organization."""

import random
from datetime import datetime, time, timedelta

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.utils import timezone

from properties.models import Customer, Organization, WorkOrder, WorkOrderNote


class Command(BaseCommand):
    help = "Seed work orders for the FS demo organization"

    def add_arguments(self, parser):
        parser.add_argument(
            "--force",
            action="store_true",
            help="Delete existing work orders for the organization before reseeding.",
        )

    def handle(self, *args, **options):
        organization = Organization.objects.filter(slug="premier-plumbing-co").first()
        if not organization:
            self.stdout.write(self.style.ERROR("FS organization not found"))
            return

        force = options.get("force", False)
        if force:
            deleted_count, _ = WorkOrder.objects.filter(organization=organization).delete()
            self.stdout.write(self.style.WARNING(f"Deleted {deleted_count} existing work orders."))
        elif WorkOrder.objects.filter(organization=organization).count() > 5:
            self.stdout.write("Enough work orders exist. Skipping.")
            return

        customers = list(Customer.objects.filter(organization=organization))
        if not customers:
            self.stdout.write(self.style.ERROR("No customers found. Run seed_fs_data first."))
            return

        customer_ids = {customer.id for customer in customers}

        demo_user = User.objects.filter(username="demo-fs").first()
        now = timezone.now()
        today = now.date()

        job_templates = [
            ("AC Tune-Up", "service", 90, 149.00),
            ("Drain Cleaning", "repair", 60, 175.00),
            ("Water Heater Inspection", "inspection", 45, 95.00),
            ("Toilet Replacement", "install", 120, 350.00),
            ("Electrical Panel Inspection", "inspection", 60, 125.00),
            ("Faucet Repair", "repair", 45, 85.00),
            ("Garbage Disposal Install", "install", 90, 225.00),
            ("Furnace Tune-Up", "service", 90, 165.00),
            ("Pipe Leak Repair", "repair", 60, 195.00),
            ("Outlet Installation", "install", 45, 95.00),
            ("Sump Pump Service", "service", 60, 145.00),
            ("Bathroom Fan Install", "install", 120, 275.00),
            ("Thermostat Replacement", "install", 45, 135.00),
            ("Kitchen Sink Repair", "repair", 75, 155.00),
            ("Annual HVAC Maintenance", "maintenance", 120, 199.00),
            ("Smoke Detector Install", "install", 30, 75.00),
            ("Water Line Repair", "repair", 90, 285.00),
            ("Sprinkler System Check", "inspection", 60, 110.00),
        ]

        priorities = ["low"] * 5 + ["medium"] * 10 + ["high"] * 4 + ["emergency"] * 1

        created_work_orders = []

        def make_wo(title, job_type, duration, cost, customer, status, sched_date, sched_time, assigned):
            scheduled_dt = None
            if sched_date and sched_time:
                aware_datetime = timezone.make_aware(
                    datetime.combine(sched_date, sched_time),
                    timezone.get_current_timezone(),
                )
                scheduled_dt = aware_datetime
            if customer.id not in customer_ids:
                raise ValueError("Invalid customer selected for work order seed.")

            wo = WorkOrder.objects.create(
                organization=organization,
                title=title,
                description=f"Scheduled {job_type} job: {title}",
                job_type=job_type,
                priority=random.choice(priorities),
                status=status,
                customer=customer,
                assigned_to=demo_user if assigned else None,
                scheduled_date=scheduled_dt,
                estimated_duration_minutes=duration,
                estimated_cost=cost,
                job_address_line1=customer.address_line1,
                job_city=customer.city,
                job_state=customer.state,
                job_zip_code=customer.zip_code,
            )
            created_work_orders.append(wo)
            return wo

        hours = [time(h, m) for h in range(7, 17) for m in (0, 30)]

        for i in range(4):
            template = job_templates[i]
            status = ["completed", "in_progress", "assigned", "assigned"][i]
            job = make_wo(
                template[0],
                template[1],
                template[2],
                template[3],
                random.choice(customers),
                status,
                today,
                hours[i * 2],
                True,
            )
            if status == WorkOrder.STATUS_COMPLETED:
                job.completed_date = now - timedelta(hours=2)
                job.completed_by = demo_user
                job.actual_cost = template[3]
                job.save()

        tomorrow = today + timedelta(days=1)
        for i in range(5):
            template = job_templates[4 + i]
            make_wo(
                template[0],
                template[1],
                template[2],
                template[3],
                random.choice(customers),
                "assigned",
                tomorrow,
                hours[i * 2],
                True,
            )

        for i in range(4):
            day_offset = random.randint(2, 5)
            template = job_templates[9 + i]
            make_wo(
                template[0],
                template[1],
                template[2],
                template[3],
                random.choice(customers),
                random.choice(["assigned", "in_progress"]),
                today + timedelta(days=day_offset),
                random.choice(hours),
                True,
            )

        for i in range(4):
            template = job_templates[13 + i]
            customer = random.choice(customers)
            if customer.id not in customer_ids:
                raise ValueError("Invalid customer selected for work order seed.")
            WorkOrder.objects.create(
                organization=organization,
                title=template[0],
                description=f"Unassigned job: {template[0]}",
                job_type=template[1],
                priority=random.choice(priorities),
                status="assigned",
                customer=customer,
                estimated_duration_minutes=template[2],
                estimated_cost=template[3],
                job_address_line1=customer.address_line1,
                job_city=customer.city,
                job_state=customer.state,
                job_zip_code=customer.zip_code,
            )

        for i in range(3):
            template = job_templates[i + 5]
            day_offset = random.randint(-7, -2)
            prior_day = today + timedelta(days=day_offset)
            wo = make_wo(
                template[0],
                template[1],
                template[2],
                template[3],
                random.choice(customers),
                "completed",
                prior_day,
                random.choice(hours),
                True,
            )
            wo.completed_date = timezone.make_aware(
                datetime.combine(prior_day, time(16, 0)),
                timezone.get_current_timezone(),
            )
            wo.completed_by = demo_user
            wo.actual_cost = template[3]
            wo.save()

        completed_wos = WorkOrder.objects.filter(
            organization=organization, status=WorkOrder.STATUS_COMPLETED
        )
        completed_list = list(completed_wos[:2])
        if completed_list:
            author_name = (
                demo_user.get_full_name()
                if demo_user
                else "FS Demo Dispatcher"
            )
            dispatcher_name = (
                demo_user.get_full_name()
                if demo_user
                else "FS Demo Dispatcher"
            )
            if not author_name:
                author_name = demo_user.username if demo_user else "FS Demo Dispatcher"
                dispatcher_name = author_name

            for wo in completed_list:
                WorkOrderNote.objects.create(
                    work_order=wo,
                    author=demo_user,
                    author_name=author_name,
                    message="Job completed successfully. Customer satisfied with the work.",
                )
                WorkOrderNote.objects.create(
                    work_order=wo,
                    author=demo_user,
                    author_name=dispatcher_name,
                    message="Parts and labor documented. Ready for invoicing.",
                )

        self.stdout.write(self.style.SUCCESS(f"Created {len(created_work_orders) + 4} work orders and 2 notes"))
