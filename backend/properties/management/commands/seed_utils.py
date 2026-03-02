
from collections import namedtuple
from datetime import date
from random import Random
from typing import Dict, Tuple

DEFAULT_SEED = 1337

DEMO_PRESETS = {
    "lite": {
        "properties": 4,
        "units_per_property": 4,
        "tenant_multiplier": 1,
        "lead_count": 40,
        "application_count": 16,
        "message_thread_count": 30,
        "message_per_thread_min": 2,
        "message_per_thread_max": 4,
        "vendor_count": 4,
        "work_order_count": 24,
        "maintenance_request_count": 30,
        "transaction_years": 2,
        "payment_month_count": 12,
        "accounting_properties": 4,
        "agent_task_total": 48,
        "agent_task_mix": "balanced",
        "agent_task_min_per_channel": 6,
        "append": False,
    },
    "standard": {
        "properties": 6,
        "units_per_property": 5,
        "tenant_multiplier": 1.2,
        "lead_count": 100,
        "application_count": 40,
        "message_thread_count": 80,
        "message_per_thread_min": 2,
        "message_per_thread_max": 6,
        "vendor_count": 8,
        "work_order_count": 60,
        "maintenance_request_count": 80,
        "transaction_years": 3,
        "payment_month_count": 24,
        "accounting_properties": 6,
        "agent_task_total": 96,
        "agent_task_mix": "balanced",
        "agent_task_min_per_channel": 12,
        "append": False,
    },
    "heavy": {
        "properties": 6,
        "units_per_property": 10,
        "tenant_multiplier": 1.5,
        "lead_count": 360,
        "application_count": 140,
        "message_thread_count": 400,
        "message_per_thread_min": 3,
        "message_per_thread_max": 8,
        "message_per_thread": 5,
        "vendor_count": 12,
        "work_order_count": 120,
        "maintenance_request_count": 180,
        "transaction_years": 5,
        "payment_month_count": 60,
        "accounting_properties": 6,
        "agent_task_total": 180,
        "agent_task_mix": "balanced",
        "agent_task_min_per_channel": 25,
        "append": False,
    },
}


def make_rng(seed: int) -> Random:
    return Random(int(seed))


def month_range(start_year: int, end_year: int):
    return range(int(start_year), int(end_year) + 1)


def resolve_year_window(
    start_year: int | None = None,
    end_year: int | None = None,
    years: int | None = None,
    default_years: int = 3,
) -> Tuple[int, int]:
    today_year = date.today().year
    resolved_end_year = end_year or today_year

    if years and not start_year:
        resolved_start_year = resolved_end_year - max(1, int(years)) + 1
    elif start_year:
        resolved_start_year = int(start_year)
    else:
        resolved_start_year = resolved_end_year - max(1, int(default_years)) + 1

    if resolved_start_year > resolved_end_year:
        resolved_start_year, resolved_end_year = resolved_end_year, resolved_start_year

    return resolved_start_year, resolved_end_year


def month_starts_between(start_year: int, end_year: int):
    starts = []
    for year in month_range(start_year, end_year):
        for month in range(1, 13):
            starts.append(date(year, month, 1))
    return starts


def random_name_pair(rng: Random, first_names, last_names):
    return rng.choice(first_names), rng.choice(last_names)


def unique_email(prefix, first_name, last_name, index):
    safe_first = str(first_name or "").strip().lower().replace(" ", "")
    safe_last = str(last_name or "").strip().lower().replace(" ", "")
    if not safe_first and not safe_last:
        safe_first = "tenant"
        safe_last = str(index)
    return f"{prefix}_{safe_first}.{safe_last}.{index}@example.com"


def pick_weighted(rng: Random, options):
    values = list(options)
    if not values:
        return None
    if len(values) == 1:
        return values[0][0]
    population = [entry[0] for entry in values]
    weights = [entry[1] for entry in values]
    return rng.choices(population=population, weights=weights, k=1)[0]


def _coerce_int(value, default=None):
    if value is None:
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _coerce_float(value, default=None):
    if value is None:
        return default
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def build_demo_profile(options: Dict, *, scale_default: str = "standard") -> Dict:
    scale = (options.get("scale") or scale_default or "standard").strip().lower()
    profile = DEMO_PRESETS.get(scale, DEMO_PRESETS["standard"]).copy()

    overrides = {
        "seed": _coerce_int(options.get("seed"), profile.get("seed", DEFAULT_SEED)),
        "properties": _coerce_int(options.get("properties"), profile.get("properties")),
        "units_per_property": _coerce_int(options.get("units_per_property"), profile.get("units_per_property")),
        "tenant_multiplier": _coerce_float(options.get("tenant_multiplier"), profile.get("tenant_multiplier")),
        "lead_count": _coerce_int(options.get("lead_count"), profile.get("lead_count")),
        "application_count": _coerce_int(options.get("application_count"), profile.get("application_count")),
        "message_thread_count": _coerce_int(options.get("message_thread_count"), profile.get("message_thread_count")),
        "message_per_thread": _coerce_int(
            options.get("message_per_thread"),
            profile.get("message_per_thread"),
        ),
        "message_per_thread_min": _coerce_int(
            options.get("message_per_thread_min"),
            profile.get("message_per_thread_min"),
        ),
        "message_per_thread_max": _coerce_int(
            options.get("message_per_thread_max"),
            profile.get("message_per_thread_max"),
        ),
        "vendor_count": _coerce_int(options.get("vendor_count"), profile.get("vendor_count")),
        "work_order_count": _coerce_int(options.get("work_order_count"), profile.get("work_order_count")),
        "maintenance_request_count": _coerce_int(
            options.get("maintenance_request_count"),
            profile.get("maintenance_request_count"),
        ),
        "transaction_years": _coerce_int(
            options.get("years") or options.get("transaction_years"),
            profile.get("transaction_years"),
        ),
        "payment_month_count": _coerce_int(
            options.get("payment_month_count"),
            profile.get("payment_month_count"),
        ),
        "agent_task_total": _coerce_int(
            options.get("agent_task_total"),
            profile.get("agent_task_total"),
        ),
        "agent_task_min_per_channel": _coerce_int(
            options.get("agent_task_min_per_channel"),
            profile.get("agent_task_min_per_channel"),
        ),
    }

    for key, value in overrides.items():
        if value is not None:
            profile[key] = value

    profile["seed"] = int(profile.get("seed", DEFAULT_SEED))
    profile["scale"] = scale
    profile["append"] = bool(options.get("append", False)) or bool(profile.get("append", False))
    requested_mix = (options.get("agent_task_mix") or profile.get("agent_task_mix") or "balanced").strip().lower()
    if requested_mix not in {"balanced", "ops_weighted", "marketing_weighted"}:
        requested_mix = "balanced"
    profile["agent_task_mix"] = requested_mix

    profile["start_year"], profile["end_year"] = resolve_year_window(
        start_year=options.get("start_year"),
        end_year=options.get("end_year"),
        years=options.get("years"),
        default_years=profile.get("transaction_years", 3),
    )
    return profile


PresetSummary = namedtuple("PresetSummary", ["scale", "seed", "properties", "properties_planned"])

def format_profile_summary(profile: Dict) -> str:
    return (
        f"scale={profile.get('scale')}, "
        f"properties={profile.get('properties')}, "
        f"years={profile.get('start_year')}-{profile.get('end_year')}, "
        f"seed={profile.get('seed')}, "
        f"vendor_count={profile.get('vendor_count')}"
    )
