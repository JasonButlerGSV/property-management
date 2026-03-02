from django.core.management import call_command
from django.core.management.base import BaseCommand

from . import seed_utils


class Command(BaseCommand):
    help = "Run full demo seeding in dependency order with a shared profile."

    def add_arguments(self, parser):
        parser.add_argument("--username", type=str, default=None)
        parser.add_argument("--append", action="store_true")
        parser.add_argument(
            "--seed",
            type=int,
            default=seed_utils.DEFAULT_SEED,
            help="Deterministic random seed for repeatable demo data.",
        )
        parser.add_argument(
            "--scale",
            type=str,
            default="standard",
            choices=sorted(seed_utils.DEMO_PRESETS.keys()),
            help="Demo scale preset.",
        )
        parser.add_argument("--years", type=int, help="History depth in years.")
        parser.add_argument("--start-year", type=int, help="History start year.")
        parser.add_argument("--end-year", type=int, help="History end year.")
        parser.add_argument("--properties", type=int)
        parser.add_argument("--units-per-property", type=int)
        parser.add_argument("--tenant-multiplier", type=float)
        parser.add_argument("--lead-count", type=int)
        parser.add_argument("--application-count", type=int)
        parser.add_argument("--message-thread-count", type=int)
        parser.add_argument("--message-per-thread", type=int)
        parser.add_argument("--message-per-thread-min", type=int)
        parser.add_argument("--message-per-thread-max", type=int)
        parser.add_argument("--conversion-rate", type=float, default=0.4)
        parser.add_argument("--vendor-count", type=int)
        parser.add_argument("--work-order-count", type=int)
        parser.add_argument("--maintenance-request-count", type=int)
        parser.add_argument("--payment-month-count", type=int)
        parser.add_argument("--agent-task-total", type=int)
        parser.add_argument(
            "--agent-task-mix",
            type=str,
            choices=["balanced", "ops_weighted", "marketing_weighted"],
        )
        parser.add_argument("--agent-task-min-per-channel", type=int)

    def handle(self, *args, **options):
        profile = seed_utils.build_demo_profile(options)
        self.stdout.write(self.style.NOTICE(seed_utils.format_profile_summary(profile)))

        shared = {
            "username": options.get("username"),
            "append": bool(profile.get("append")),
            "seed": profile["seed"],
            "scale": profile["scale"],
            "years": options.get("years"),
            "start_year": profile["start_year"],
            "end_year": profile["end_year"],
        }

        self.stdout.write(self.style.NOTICE("Running seed_data..."))
        call_command(
            "seed_data",
            **{
                **shared,
                "properties": profile.get("properties"),
                "units_per_property": profile.get("units_per_property"),
                "tenant_multiplier": profile.get("tenant_multiplier"),
                "lead_count": profile.get("lead_count"),
                "application_count": profile.get("application_count"),
                "message_thread_count": profile.get("message_thread_count"),
                "message_per_thread": profile.get("message_per_thread"),
                "message_per_thread_min": profile.get("message_per_thread_min"),
                "message_per_thread_max": profile.get("message_per_thread_max"),
                "conversion_rate": options.get("conversion_rate", 0.4),
                "maintenance_request_count": profile.get("maintenance_request_count"),
                "payment_month_count": profile.get("payment_month_count"),
                "agent_task_total": profile.get("agent_task_total"),
                "agent_task_mix": profile.get("agent_task_mix"),
                "agent_task_min_per_channel": profile.get("agent_task_min_per_channel"),
            },
        )

        self.stdout.write(self.style.NOTICE("Running seed_vendors..."))
        call_command(
            "seed_vendors",
            **{
                "append": bool(profile.get("append")),
                "seed": profile["seed"],
                "scale": profile["scale"],
                "vendor_count": profile.get("vendor_count"),
                "work_order_count": profile.get("work_order_count"),
            },
        )

        self.stdout.write(self.style.NOTICE("Running seed_accounting_data..."))
        call_command(
            "seed_accounting_data",
            **{
                **shared,
            },
        )

        self.stdout.write(self.style.SUCCESS("Demo seed pipeline complete."))
