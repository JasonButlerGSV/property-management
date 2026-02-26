import logging
from collections import Counter
from django.core.management.base import BaseCommand

from properties.models import AgentProfile, Organization
from properties.models import AgentActivityLog
from properties.skills_catalog import normalize_agent_profile_skills

logger = logging.getLogger(__name__)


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
        alias_hits = Counter()
        alias_hit_pairs = Counter()
        unknown_keys = Counter()
        unavailable_keys = Counter()
        dropped_channel_keys = Counter()
        dropped_primitive_keys = Counter()

        for profile in queryset:
            checked += 1
            next_skills = normalize_agent_profile_skills(
                profile.skills or [],
                channel=profile.channel,
                return_diagnostics=True,
            )
            if isinstance(next_skills, tuple):
                normalized_skills, diagnostics = next_skills
            else:
                normalized_skills = next_skills
                diagnostics = {}

            for alias, canonical in diagnostics.get("alias_hits", {}).items():
                alias_hits[alias] += 1
                alias_hit_pairs[f"{alias}->{canonical}"] += 1
                logger.info(
                    "Alias resolved for org=%s profile=%s: %s -> %s",
                    profile.organization_id,
                    profile.id,
                    alias,
                    canonical,
                )
                if not dry_run:
                    try:
                        AgentActivityLog.objects.create(
                            organization=profile.organization,
                            event_type="alias_resolved",
                            actor="system",
                            target_type="agent_profile",
                            target_id=str(profile.id),
                            metadata={
                                "requested_key": alias,
                                "resolved_key": canonical,
                            },
                        )
                    except Exception:
                        pass
            for unknown in set(diagnostics.get("unknown_keys", [])):
                unknown_keys[unknown] += 1
            for dropped in set(diagnostics.get("dropped_unavailable", [])):
                unavailable_keys[dropped] += 1
            for dropped in set(diagnostics.get("dropped_channel_restriction", [])):
                dropped_channel_keys[dropped] += 1
            for dropped in set(diagnostics.get("dropped_primitive", [])):
                dropped_primitive_keys[dropped] += 1

            if list(normalized_skills) != list(profile.skills or []):
                updated += 1
                if not dry_run:
                    profile.skills = normalized_skills
                    profile.save(update_fields=["skills"])
            else:
                unchanged += 1

            if (
                diagnostics.get("unknown_keys")
                or diagnostics.get("dropped_unavailable")
                or diagnostics.get("dropped_channel_restriction")
            ):
                self.stdout.write(
                    self.style.WARNING(
                        f"Profile {profile.id}: normalized {len(diagnostics.get('unknown_keys', []))} unknown, "
                        f"{len(diagnostics.get('dropped_unavailable', []))} unavailable, "
                        f"{len(diagnostics.get('dropped_channel_restriction', []))} channel-filtered."
                    )
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Checked {checked} agent profiles; updated {updated}, unchanged {unchanged}"
                + (", no changes written (dry run)" if dry_run else "")
            )
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"Alias hits: {sum(alias_hits.values())}; unknown keys dropped: {sum(unknown_keys.values())}; "
                f"unavailable drops: {sum(unavailable_keys.values())}; channel drops: {sum(dropped_channel_keys.values())}"
            )
        )

        if alias_hits:
            top_aliases = ", ".join(
                f"{pair}:{count}" for pair, count in alias_hit_pairs.most_common(5)
            )
            self.stdout.write(f"Top alias usage: {top_aliases}")
        if unknown_keys:
            top_unknown = ", ".join(
                f"{key}:{count}" for key, count in unknown_keys.most_common(5)
            )
            self.stdout.write(self.style.WARNING(f"Top unknown keys: {top_unknown}"))

        if unavailable_keys:
            top_unavailable = ", ".join(
                f"{key}:{count}" for key, count in unavailable_keys.most_common(5)
            )
            self.stdout.write(self.style.WARNING(f"Top unavailable drops: {top_unavailable}"))

        if dropped_channel_keys:
            top_channel = ", ".join(
                f"{key}:{count}" for key, count in dropped_channel_keys.most_common(5)
            )
            self.stdout.write(self.style.WARNING(f"Top channel-filtered drops: {top_channel}"))

        if dropped_primitive_keys:
            top_primitive = ", ".join(
                f"{key}:{count}" for key, count in dropped_primitive_keys.most_common(5)
            )
            self.stdout.write(self.style.WARNING(f"Top duplicate/primitive drops: {top_primitive}"))

    def _resolve_organization(self, value):
        if not value:
            return None

        if value.isdigit():
            return Organization.objects.filter(id=int(value)).first()

        return Organization.objects.filter(slug=value).first()
