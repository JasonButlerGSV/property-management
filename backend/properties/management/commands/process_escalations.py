from datetime import timedelta
from django.contrib.auth.models import User
from django.utils import timezone

from django.core.management.base import BaseCommand

from properties.models import LeaseEscalationRule, Notification
from properties.lease_escalations import apply_escalation, evaluate_due_escalations


def _notify_users_about_escalation(rule, message, title):
    if not rule or not rule.organization_id:
        return 0
    users = User.objects.filter(
        profile__organization=rule.organization,
        profile__role__in=["admin", "manager"],
    ).distinct()
    sent_count = 0
    for user in users:
        Notification.objects.create(
            recipient=user,
            organization=rule.organization,
            title=title,
            message=message,
            notification_type=Notification.TYPE_GENERAL,
            link=f"/leases/{rule.lease_id}/",
        )
        sent_count += 1
    return sent_count


class Command(BaseCommand):
    help = "Process due lease escalation rules."

    def add_arguments(self, parser):
        parser.add_argument(
            "--run-warnings",
            action="store_true",
            help="Send 30-day warning notifications in addition to applying due escalations.",
        )

    def handle(self, *args, **options):
        run_warnings = bool(options.get("run_warnings"))
        today = timezone.now().date()
        due_rules = list(evaluate_due_escalations(today))
        self.stdout.write(f"Processing {len(due_rules)} due escalation rule(s).")

        total_applied = 0
        total_errors = 0
        for rule in due_rules:
            try:
                apply_escalation(rule)
                total_applied += 1
                _notify_users_about_escalation(
                    rule=rule,
                    title="Lease escalation applied",
                    message=f"Escalation applied for lease {rule.lease_id} on {rule.next_run_date}.",
                )
                self.stdout.write(
                    self.style.SUCCESS(
                        f"Applied rule {rule.id} for lease {rule.lease_id}."
                    )
                )
            except Exception as exc:
                total_errors += 1
                self.stdout.write(
                    self.style.WARNING(
                        f"Skipped rule {rule.id} for lease {rule.lease_id}: {exc}"
                    )
                )

        if run_warnings:
            warning_date = today + timedelta(days=30)
            warning_rules = LeaseEscalationRule.objects.filter(
                is_active=True,
                next_run_date=warning_date,
            )
            for rule in warning_rules:
                _notify_users_about_escalation(
                    rule=rule,
                    title="Lease escalation warning",
                    message=f"Lease escalation for lease {rule.lease_id} is due on {rule.next_run_date}.",
                )
            self.stdout.write(
                self.style.SUCCESS(
                    f"Queued warning notifications for {warning_rules.count()} rule(s)."
                )
            )

        self.stdout.write(
            self.style.SUCCESS(
                f"Lease escalation processing complete. Applied: {total_applied}, Errors: {total_errors}"
            )
        )
