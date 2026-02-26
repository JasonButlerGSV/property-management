import os
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "backend.settings")
import django
django.setup()
from properties.official_skill_manifest import OFFICIAL_SKILL_MANIFEST, OFFICIAL_SKILL_ALIASES, REASONING_SKILL_KEYS
from properties.agent_skills import SKILL_REGISTRY

manifest = [e.get("canonical_key") for e in OFFICIAL_SKILL_MANIFEST]
reason = [k for k in manifest if k in REASONING_SKILL_KEYS]
non_reason = [e for e in OFFICIAL_SKILL_MANIFEST if e.get("canonical_key") not in REASONING_SKILL_KEYS]

reg = set(SKILL_REGISTRY.keys())
manifest_non_reason_keys = set(e.get("canonical_key") for e in non_reason)

unregistered = sorted(manifest_non_reason_keys - reg)
extra = sorted(reg - manifest_non_reason_keys)

print("SNAPSHOT_START")
print("MANIFEST_TOTAL", len(manifest))
print("REASONING_TOTAL", len(reason))
print("NON_REASON_TOTAL", len(non_reason))
print("REGISTRY_TOTAL", len(reg))
print("UNREGISTERED_NON_REASON", len(unregistered))
print("UNREGISTERED_LIST_START")
print("\n".join(unregistered))
print("UNREGISTERED_LIST_END")
print("REGISTRY_ONLY_KEYS_TOTAL", len(extra))
print("REGISTRY_ONLY_KEYS_START")
print("\n".join(extra))
print("REGISTRY_ONLY_KEYS_END")
print("ALIASES_TOTAL", len(OFFICIAL_SKILL_ALIASES))
print("ALIASES_START")
for a,b in sorted(OFFICIAL_SKILL_ALIASES.items()):
    print(f"{a} -> {b}")
print("ALIASES_END")
