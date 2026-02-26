import json
from collections import defaultdict
from django.core.management.base import BaseCommand
from django.urls import URLPattern, URLResolver, get_resolver

from properties.agent_skills import SKILL_REGISTRY
from properties.official_skill_manifest import (
    get_alias_hit_counts,
    get_legacy_flat_canonical_keys,
    resolve_skill_alias,
)


MUTATING_METHODS = {"POST", "PATCH", "PUT", "DELETE"}
SKIP_ACTIONS = {"list", "retrieve", "create", "update", "partial_update", "destroy", "metadata"}
SKIP_ROUTE_FRAGMENTS = {
    "token",
    "token-refresh",
    "token/refresh",
    "auth",
    "session",
    "password",
    "api-auth",
    "schema",
    "openapi",
    "swagger",
    "redoc",
}


def _normalize_key(value):
    return str(value or "").strip().lower()


def _resolve_skill_key(skill_key):
    normalized = _normalize_key(skill_key)
    if not normalized:
        return ""
    return resolve_skill_alias(normalized)


def _should_skip_route(route):
    route_text = _normalize_key(route)
    return any(fragment in route_text for fragment in SKIP_ROUTE_FRAGMENTS)


def _join_route(prefix, tail):
    if not prefix:
        return tail
    if not tail:
        return prefix
    return f"{prefix.rstrip('/')}/{tail.lstrip('/')}"


def _camel_to_snake(value):
    import re

    converted = re.sub(r"(?<!^)(?=[A-Z])", "_", value).lower()
    return converted.replace("__", "_")


def _namespace_from_view_class(view_class):
    if not view_class:
        return ""
    name = getattr(view_class, "__name__", "")
    if not name:
        return ""
    normalized = _camel_to_snake(name.replace("ViewSet", ""))

    explicit_map = {
        "lead": "lead",
        "lead_view_set": "lead",
        "leadviewset": "lead",
        "work_order": "maintenance",
        "workorder": "maintenance",
        "security_deposit_ledger_view_set": "accounting",
        "security_deposit_disposition_view_set": "accounting",
        "vendor_portal_work_order_view_set": "vendor",
        "billing": "billing",
        "bill_view_set": "billing",
    }
    if normalized in explicit_map:
        return explicit_map[normalized]

    if "lead" in normalized:
        return "lead"
    if "securitydeposit" in normalized or "security_deposit" in normalized:
        return "accounting"
    if "vendor" in normalized:
        return "vendor"
    if "work_order" in normalized or "workorder" in normalized:
        return "maintenance"
    if "bill" in normalized or "billing" in normalized:
        return "billing"
    if "lease" in normalized:
        return "lease"
    return normalized.split("_")[0]


def _namespace_from_route(route):
    trimmed = _normalize_key(route).strip("/")
    if not trimmed:
        return ""
    segments = [segment for segment in trimmed.split("/") if segment and not segment.startswith("<") and segment != "api"]
    if not segments:
        return ""

    first = segments[0].replace("-", "_")
    if first.endswith("s"):
        first = first[:-1]

    explicit_map = {
        "vendor_portal_work_orders": "vendor",
        "work_orders": "maintenance",
        "security_deposits": "accounting",
        "security_deposit_ledgers": "accounting",
        "security_deposit_dispositions": "accounting",
        "leads": "lead",
        "bills": "billing",
        "leases": "lease",
        "lead": "lead",
        "vendor": "vendor",
        "vendors": "vendor",
    }
    if first in explicit_map:
        return explicit_map[first]

    if first.startswith("vendor"):
        return "vendor"
    if first.startswith("lead"):
        return "lead"
    if first.startswith("bill"):
        return "billing"
    if first.startswith("lease"):
        return "lease"
    if first.startswith("work") or first.startswith("maintenance"):
        return "maintenance"
    if "security" in first or "deposit" in first:
        return "accounting"
    return first


def _normalize_backlog_route(route):
    normalized = _normalize_key(route)
    format_markers = ["\\.(?P<format>", "\\.(?p<format>"]
    for marker in format_markers:
        if marker in normalized:
            return normalized.split(marker, 1)[0].rstrip("/")
    if normalized.endswith("$"):
        normalized = normalized[:-1]
    return normalized.rstrip("/")


def _collect_mutating_actions(resolver, prefix=""):
    items = []
    for pattern in resolver.url_patterns:
        if isinstance(pattern, URLResolver):
            items.extend(_collect_mutating_actions(pattern, _join_route(prefix, str(pattern.pattern))))
            continue

        if not isinstance(pattern, URLPattern):
            continue

        route = _join_route(prefix, str(pattern.pattern))
        if _should_skip_route(route):
            continue

        callback = getattr(pattern, "callback", None)
        if not callable(callback):
            continue

        action_map = getattr(callback, "actions", None)
        if not isinstance(action_map, dict):
            continue

        mutating_methods = {}
        for method, action in action_map.items():
            normalized_method = str(method).upper()
            if normalized_method not in MUTATING_METHODS:
                continue
            action_name = str(action).strip().lower()
            if action_name in SKIP_ACTIONS:
                continue
            mutating_methods[normalized_method] = action_name
        if not mutating_methods:
            continue

        view_class = getattr(callback, "cls", None) or getattr(callback, "view_class", None)
        namespace = _namespace_from_view_class(view_class)
        if not namespace:
            namespace = _namespace_from_route(route)

        for method, action_name in sorted(mutating_methods.items()):
            resolved_candidates = []
            primary_candidate = None
            if namespace:
                namespaced_candidate = f"{namespace}.{action_name}"
                if namespaced_candidate not in resolved_candidates:
                    resolved_candidates.append(namespaced_candidate)
                if primary_candidate is None:
                    primary_candidate = namespaced_candidate
            if action_name not in resolved_candidates:
                resolved_candidates.append(action_name)
                if primary_candidate is None:
                    primary_candidate = action_name

            if namespace == "work_order":
                namespaced_candidate = f"maintenance.{action_name}"
                if namespaced_candidate not in resolved_candidates:
                    resolved_candidates.append(namespaced_candidate)

            items.append(
                {
                    "route": route,
                    "method": method,
                    "action": action_name,
                    "view_class": getattr(view_class, "__name__", ""),
                    "namespace": namespace,
                    "candidate_keys": resolved_candidates,
                    "primary_candidate": _normalize_key(primary_candidate),
                }
            )
    return items


class Command(BaseCommand):
    help = "Audit mutating endpoint actions against the skill registry."

    def add_arguments(self, parser):
        parser.add_argument(
            "--json",
            action="store_true",
            help="Output machine-readable JSON only.",
        )

    def handle(self, *args, **options):
        resolver = get_resolver()
        mutating = _collect_mutating_actions(resolver)
        registry_skill_canonicals = {_resolve_skill_key(skill): skill for skill in SKILL_REGISTRY}
        registry_skill_list = sorted(set(registry_skill_canonicals.keys()))

        seen_by_skill = defaultdict(list)
        for item in mutating:
            item_route = item["route"]
            item_method = item["method"]
            normalized_route = _normalize_backlog_route(item_route)
            primary_candidate = _normalize_key(item.get("primary_candidate"))
            if primary_candidate:
                canonical_primary = _resolve_skill_key(primary_candidate)
                if canonical_primary in registry_skill_canonicals:
                    seen_by_skill[canonical_primary].append(f"{item_method} {normalized_route}")

            for candidate in item["candidate_keys"]:
                if not candidate:
                    continue
                canonical = _resolve_skill_key(candidate)
                key = canonical or candidate
                seen_by_skill[key].append(f"{item_method} {normalized_route}")

        covered_set = set()
        missing_candidates = []

        for item in mutating:
            item_candidates = [
                _resolve_skill_key(candidate)
                for candidate in item["candidate_keys"]
                if candidate
            ]
            item_candidates = list(dict.fromkeys(item_candidates))
            registry_matches = [
                candidate
                for candidate in item_candidates
                if candidate in registry_skill_canonicals
            ]

            is_covered = bool(registry_matches)
            if is_covered:
                covered_set.update(registry_matches)
                item["coverage"] = {
                    "covered": True,
                    "matched_registry_keys": sorted(set(registry_matches)),
                }
            else:
                item["coverage"] = {"covered": False, "matched_registry_keys": []}
                missing_candidates.append(item)

        unregistered = []
        for item in missing_candidates:
            for candidate in item.get("candidate_keys", []):
                resolved_candidate = _resolve_skill_key(candidate)
                if resolved_candidate and resolved_candidate not in registry_skill_canonicals:
                    unregistered.append(resolved_candidate)

        unregistered = sorted(set(unregistered))

        orphaned = sorted(set(registry_skill_list) - set(covered_set))

        conflicts = [
            {"canonical_key": key, "endpoints": sorted(set(paths))}
            for key, paths in seen_by_skill.items()
            if key in registry_skill_canonicals and len(sorted(set(paths))) > 1
        ]

        payload = {
            "mutating_action_endpoints": mutating,
            "covered_mutation_actions": sorted(covered_set),
            "unregistered_mutation_actions": sorted(unregistered),
            "orphaned_registry_actions": orphaned,
            "conflicting_keys": sorted(conflicts, key=lambda item: item["canonical_key"]),
            "alias_hit_counts": get_alias_hit_counts(),
            "legacy_manifest_keys": sorted(get_legacy_flat_canonical_keys()),
            "summary": {
                "mutating_endpoint_actions": len(mutating),
                "covered_count": len(covered_set),
                "unregistered_count": len(unregistered),
                "registry_size": len(SKILL_REGISTRY),
                "orphaned_count": len(orphaned),
                "conflict_count": len(conflicts),
            },
        }

        if options.get("json"):
            self.stdout.write(json.dumps(payload, indent=2))
            return

        self.stdout.write("Mutation Endpoint Registry Backlog")
        summary = payload["summary"]
        self.stdout.write(
            self.style.SUCCESS(
                "Action endpoints: {action_count}, covered: {covered}, uncovered: {unregistered}, registry: {registry}, orphaned: {orphaned}, conflicts: {conflicts}".format(
                    action_count=summary["mutating_endpoint_actions"],
                    covered=summary["covered_count"],
                    unregistered=summary["unregistered_count"],
                    registry=summary["registry_size"],
                    orphaned=summary["orphaned_count"],
                    conflicts=summary["conflict_count"],
                )
            )
        )

        if missing_candidates:
            self.stdout.write("\nUnregistered mutation actions:")
            for item in missing_candidates:
                self.stdout.write(
                    f"  - {item['method']} {item['route']} -> {item['view_class']} -> {item['candidate_keys']}"
                )
        else:
            self.stdout.write(self.style.SUCCESS("No uncovered mutating action actions found."))

        if conflicts:
            self.stdout.write("\nConflicting candidate keys: there are multiple endpoints for the same action:")
            for item in conflicts:
                self.stdout.write(f"  - {item['canonical_key']}: {', '.join(item['endpoints'])}")
        else:
            self.stdout.write(self.style.SUCCESS("No conflicts detected."))

        if payload["alias_hit_counts"]:
            self.stdout.write("\nAlias usage telemetry:")
            for alias, count in sorted(
                payload["alias_hit_counts"].items(), key=lambda item: item[1], reverse=True
            ):
                self.stdout.write(f"  - {alias}: {count}")

        if payload["legacy_manifest_keys"]:
            self.stdout.write("\nLegacy flat canonical keys requiring migration:")
            for legacy_key in payload["legacy_manifest_keys"]:
                self.stdout.write(f"  - {legacy_key}")

        if orphaned:
            self.stdout.write("\nRegistry actions with no mapped mutating endpoint:")
            for key in orphaned:
                self.stdout.write(f"  - {key}")
        else:
            self.stdout.write(self.style.SUCCESS("No orphaned registry actions."))
