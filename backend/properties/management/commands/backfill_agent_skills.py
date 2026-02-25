from django.core.management.base import BaseCommand

from properties.models import AgentProfile, Organization
from properties.skills_catalog import normalize_agent_profile_skills


class Command(BaseCommand):
    help = "Backfill agent profiles with canonical/available primitive skill keys."

    def add_arguments(self, parser):
        parser.add_argument(
            "--organization",
            type=str,
            default="",
            help="Optional organization slug or ID to scope the backfill",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report changes without writing to the database",
        )

    def handle(self, *args, **options):
        queryset = AgentProfile.objects.all()
        organization_value = (options.get("organization") or "").strip()
        if organization_value:
            organization = self._resolve_organization(organization_value)
            if not organization:
                self.stdout.write(self.style.ERROR(f"Organization not found: {organization_value}"))
                return
            queryset = queryset.filter(organization=organization)

        dry_run = bool(options.get("dry_run"))

        updated = 0
        unchanged = 0
        checked = 0

        for profile in queryset:
            checked += 1
            next_skills = normalize_agent_profile_skills(
                profile.skills or [],
                channel=profile.channel,
            )
            if list(next_skills) != list(profile.skills or []):
                updated += 1
                if not dry_run:
                    profile.skills = next_skills
                    profile.save(update_fields=["skills"])
            else:
                unchanged += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Checked {checked} agent profiles; updated {updated}, unchanged {unchanged}"
                + (", no changes written (dry run)" if dry_run else "")
            )
        )

    def _resolve_organization(self, value):
        if not value:
            return None

        if value.isdigit():
            return Organization.objects.filter(id=int(value)).first()

        return Organization.objects.filter(slug=value).first()
