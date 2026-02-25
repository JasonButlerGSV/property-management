from datetime import timedelta
import logging

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.db.models import Q
from django.utils import timezone

from properties.email_utils import send_rent_reminder_email
from properties.models import Lease, Notification, Payment, UserProfile


logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Send automated rent reminder emails."

    def handle(self, *args, **options):
        today = timezone.localdate()
        schedule = self._schedule_for_day(today)
        if not schedule:
            self.stdout.write(self.style.SUCCESS("No rent reminders scheduled for today."))
            return

        due_date = schedule["due_date"]
        due_month_key = due_date.strftime("%Y-%m")
        reminder_kind = schedule["kind"]
        days_until_due = schedule["days_until_due"]

        sent_count = 0
        skipped_duplicates = 0
        skipped_missing_user = 0
        skipped_paid = 0
        skipped_email_failures = 0

        active_leases = (
            Lease.objects.filter(
                is_active=True,
                start_date__lte=due_date,
                end_date__gte=due_date,
                tenant__email__isnull=False,
            )
            .exclude(tenant__email__exact="")
            .select_related("tenant", "unit", "unit__property", "organization")
        )

        for lease in active_leases:
            tenant = lease.tenant
            tenant_user = self._resolve_tenant_user(tenant)
            if not tenant_user:
                skipped_missing_user += 1
                logger.warning(
                    "Skipping rent reminder for lease=%s tenant=%s: no linked user found.",
                    lease.id,
                    getattr(tenant, "id", None),
                )
                continue

            notification_type = (
                Notification.TYPE_RENT_OVERDUE
                if reminder_kind == "overdue"
                else Notification.TYPE_RENT_DUE
            )
            notification_title = self._notification_title(reminder_kind, due_month_key)

            if self._already_sent(
                recipient=tenant_user,
                organization=lease.organization,
                notification_type=notification_type,
                title=notification_title,
            ):
                skipped_duplicates += 1
                continue

            if reminder_kind == "overdue" and self._has_successful_payment_for_month(lease, due_date):
                skipped_paid += 1
                continue

            email_sent = send_rent_reminder_email(
                tenant=tenant,
                lease=lease,
                days_until_due=days_until_due,
                organization=lease.organization,
            )
            if not email_sent:
                skipped_email_failures += 1
                continue

            Notification.objects.create(
                recipient=tenant_user,
                organization=lease.organization,
                title=notification_title,
                message=self._notification_message(lease, due_date, reminder_kind),
                notification_type=notification_type,
                link="/pay-rent",
            )
            sent_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                "Rent reminder run complete: "
                f"sent={sent_count}, "
                f"duplicates={skipped_duplicates}, "
                f"missing_user={skipped_missing_user}, "
                f"paid_skip={skipped_paid}, "
                f"email_failures={skipped_email_failures}"
            )
        )

    def _schedule_for_day(self, today):
        first_of_current = today.replace(day=1)
        first_of_next = (first_of_current + timedelta(days=32)).replace(day=1)

        if (first_of_next - today).days == 3:
            return {
                "kind": "three_day",
                "due_date": first_of_next,
                "days_until_due": 3,
            }

        if today == first_of_current:
            return {
                "kind": "due_today",
                "due_date": first_of_current,
                "days_until_due": 0,
            }

        if (today - first_of_current).days == 3:
            return {
                "kind": "overdue",
                "due_date": first_of_current,
                "days_until_due": -3,
            }

        return None

    def _resolve_tenant_user(self, tenant):
        if not tenant:
            return None
        profile = (
            UserProfile.objects.select_related("user")
            .filter(role=UserProfile.ROLE_TENANT, tenant=tenant, user__isnull=False)
            .first()
        )
        if profile and profile.user_id:
            return profile.user
        email = (tenant.email or "").strip()
        if not email:
            return None
        return User.objects.filter(email__iexact=email).first()

    def _already_sent(self, recipient, organization, notification_type, title):
        return Notification.objects.filter(
            recipient=recipient,
            organization=organization,
            notification_type=notification_type,
            title=title,
        ).exists()

    def _notification_title(self, reminder_kind, due_month_key):
        if reminder_kind == "three_day":
            return f"Rent reminder ({due_month_key})"
        if reminder_kind == "due_today":
            return f"Rent due today ({due_month_key})"
        return f"Rent overdue ({due_month_key})"

    def _notification_message(self, lease, due_date, reminder_kind):
        property_name = (
            lease.unit.property.name
            if lease.unit and lease.unit.property
            else "your property"
        )
        unit_number = lease.unit.unit_number if lease.unit else "N/A"
        amount = lease.monthly_rent
        due_label = due_date.strftime("%b %d, %Y")

        if reminder_kind == "three_day":
            return (
                f"Friendly reminder: rent of ${amount} for {property_name} Unit {unit_number} "
                f"is due on {due_label}."
            )
        if reminder_kind == "due_today":
            return (
                f"Rent of ${amount} for {property_name} Unit {unit_number} is due today ({due_label})."
            )
        return (
            f"Rent of ${amount} for {property_name} Unit {unit_number} is overdue since {due_label}. "
            "Late fees may apply."
        )

    def _has_successful_payment_for_month(self, lease, due_date):
        month_start = due_date.replace(day=1)
        month_end = (month_start + timedelta(days=32)).replace(day=1)
        return Payment.objects.filter(
            lease=lease,
            payment_date__gte=month_start,
            payment_date__lt=month_end,
        ).filter(
            Q(status=Payment.STATUS_COMPLETED)
            | Q(status__iexact="succeeded")
            | Q(status__iexact="successful")
            | Q(status__iexact="paid")
        ).exists()
