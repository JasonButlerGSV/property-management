from decimal import Decimal

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from properties.models import Organization
from properties.rent_charges import generate_rent_charges_for_organization


class Command(BaseCommand):
    help = (
        "Generate monthly rent charges for active leases. "
        "Intended to run on the 1st of each month via cron or scheduler."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--month",
            type=str,
            help="Target month in YYYY-MM format (defaults to current month).",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Preview charges and late fees without creating journal entries.",
        )
        parser.add_argument(
            "--organization-id",
            type=int,
            help="Limit generation to a single organization ID.",
        )

    def handle(self, *args, **options):
        month = options.get("month")
        dry_run = bool(options.get("dry_run"))
        organization_id = options.get("organization_id")

        organizations = Organization.objects.all().order_by("id")
        if organization_id:
            organizations = organizations.filter(id=organization_id)
        if not organizations.exists():
            raise CommandError("No organizations found for the provided filter.")

        total_generated = 0
        total_skipped = 0
        total_amount = Decimal("0.00")
        total_late_fees = 0

        month_display = month or "current month"
        mode = "preview (dry run)" if dry_run else "generation"
        self.stdout.write(f"Running rent charge {mode} for {month_display}...")

        for organization in organizations:
            self.stdout.write(f"\nOrganization {organization.id} - {organization.name}")
            try:
                result = generate_rent_charges_for_organization(
                    organization=organization,
                    month=month,
                    dry_run=dry_run,
                    user=None,
                )
            except ValidationError as exc:
                raise CommandError(str(exc)) from exc
            self.stdout.write(f"Generating rent charges for {result['month_label']}...")

            for charge in result.get("charges", []):
                status = "would generate" if dry_run and charge.get("status") == "would_generate" else charge.get("status")
                marker = "SKIP" if "skipped" in str(status) else "OK"
                self.stdout.write(
                    f"  {charge.get('property', 'Unknown')} Unit {charge.get('unit', 'N/A')} - "
                    f"{charge.get('tenant_name', 'Unknown')}: ${Decimal(str(charge.get('amount', 0))):,.2f} [{marker}]"
                )

            if result.get("late_fees_created"):
                self.stdout.write(f"  Late fees generated: {result['late_fees_created']}")

            total_generated += int(result.get("generated", 0))
            total_skipped += int(result.get("skipped", 0))
            total_amount += Decimal(str(result.get("total_amount", 0)))
            total_late_fees += int(result.get("late_fees_created", 0))

        self.stdout.write(
            self.style.SUCCESS(
                f"\nGenerated {total_generated} rent charges totaling ${total_amount:,.2f}"
            )
        )
        self.stdout.write(f"Skipped {total_skipped} (already generated)")
        if total_late_fees:
            self.stdout.write(f"Late fees generated: {total_late_fees}")
