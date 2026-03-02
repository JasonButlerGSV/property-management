from django.core.management.base import BaseCommand
from django.db.models import Q
from django.utils import timezone
from datetime import timedelta

from properties.models import AgentMemory


class Command(BaseCommand):
    help = "Cleanup expired or deactivated agent memories"

    def add_arguments(self, parser):
        parser.add_argument("--days", type=int, default=None, help="Delete memories older than this many days")
        parser.add_argument("--dry-run", action="store_true", help="Report what would be deleted")

    def handle(self, *args, **options):
        dry_run = bool(options.get("dry_run"))
        cutoff_days = options.get("days")

        cutoff = None
        if cutoff_days is not None:
            try:
                cutoff = timezone.now() - timedelta(days=int(cutoff_days))
            except (TypeError, ValueError):
                cutoff = None

        filters = Q(is_active=False) | Q(expires_at__lte=timezone.now())
        if cutoff is not None:
            filters |= Q(created_at__lt=cutoff)

        queryset = AgentMemory.objects.filter(filters)
        to_delete = queryset.count()

        if dry_run:
            self.stdout.write(self.style.WARNING(f"Dry run: {to_delete} memories would be deleted."))
            return

        _, _ = queryset.delete()
        self.stdout.write(self.style.SUCCESS(f"Deleted {to_delete} memories."))
