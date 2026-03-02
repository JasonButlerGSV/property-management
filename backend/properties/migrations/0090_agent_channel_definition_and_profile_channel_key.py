from django.db import migrations, models
import django.db.models.deletion


DEFAULT_CHANNEL_DEFINITIONS = [
    {
        "channel_key": "collections",
        "domain_key": "finance",
        "label": "Collections",
        "code": "COL",
        "icon": "CollectionsBookmark",
        "color": "#3b82f6",
        "is_active": True,
        "sort_order": 1,
        "aliases": ["collections", "collection", "col", "finance"],
    },
    {
        "channel_key": "bookkeeping",
        "domain_key": "finance",
        "label": "Bookkeeping",
        "code": "ACC",
        "icon": "AccountBalance",
        "color": "#8b5cf6",
        "is_active": True,
        "sort_order": 2,
        "aliases": ["bookkeeping", "accounting", "account", "acc", "finance"],
    },
    {
        "channel_key": "leasing",
        "domain_key": "sales",
        "label": "Leasing",
        "code": "LEA",
        "icon": "Handshake",
        "color": "#6366f1",
        "is_active": True,
        "sort_order": 3,
        "aliases": ["leasing", "lease", "lea", "sales"],
    },
    {
        "channel_key": "maintenance",
        "domain_key": "operations",
        "label": "Maintenance",
        "code": "MNT",
        "icon": "Build",
        "color": "#10b981",
        "is_active": True,
        "sort_order": 4,
        "aliases": ["maintenance", "mnt", "operations", "ops"],
    },
    {
        "channel_key": "compliance",
        "domain_key": "hr",
        "label": "Compliance",
        "code": "CMP",
        "icon": "HowToReg",
        "color": "#f59e0b",
        "is_active": True,
        "sort_order": 5,
        "aliases": ["compliance", "cmp", "hr"],
    },
    {
        "channel_key": "marketing",
        "domain_key": "marketing",
        "label": "Marketing",
        "code": "MKT",
        "icon": "Campaign",
        "color": "#ec4899",
        "is_active": True,
        "sort_order": 6,
        "aliases": ["marketing", "mkt"],
    },
    {
        "channel_key": "itsm",
        "domain_key": "itsm",
        "label": "ITSM",
        "code": "IT",
        "icon": "Handyman",
        "color": "#0ea5e9",
        "is_active": False,
        "sort_order": 7,
        "aliases": ["itsm", "it"],
    },
]


def _infer_finance_split(profile):
    profile_name = f"{getattr(profile, 'name', '') or ''}".lower()
    skills = getattr(profile, "skills", None)
    if isinstance(skills, list):
        skill_text = " ".join(str(skill or "").lower() for skill in skills)
    else:
        skill_text = ""
    text = f"{profile_name} {skill_text}"
    if any(term in text for term in ("collect", "overdue", "delinquent", "late", "arrears", "payment_plan")):
        return "collections"
    return "bookkeeping"


def _map_profile_channel_key(profile):
    raw_channel = f"{getattr(profile, 'channel', '') or ''}".strip().lower()
    if raw_channel in {"leasing", "sales"}:
        return "leasing"
    if raw_channel in {"maintenance", "operations", "ops"}:
        return "maintenance"
    if raw_channel in {"compliance", "cmp", "hr"}:
        return "compliance"
    if raw_channel in {"marketing", "mkt"}:
        return "marketing"
    if raw_channel in {"itsm", "it"}:
        return "itsm"
    if raw_channel in {"collections", "collection", "col"}:
        return "collections"
    if raw_channel in {"bookkeeping", "accounting", "account", "acc"}:
        return "bookkeeping"
    if raw_channel in {"finance", "fin"}:
        return _infer_finance_split(profile)
    return "marketing"


def seed_channel_definitions_and_backfill_profiles(apps, schema_editor):
    Organization = apps.get_model("properties", "Organization")
    AgentChannelDefinition = apps.get_model("properties", "AgentChannelDefinition")
    AgentProfile = apps.get_model("properties", "AgentProfile")

    for organization in Organization.objects.all().iterator():
        for payload in DEFAULT_CHANNEL_DEFINITIONS:
            AgentChannelDefinition.objects.update_or_create(
                organization=organization,
                channel_key=payload["channel_key"],
                defaults={
                    "domain_key": payload["domain_key"],
                    "label": payload["label"],
                    "code": payload["code"],
                    "icon": payload["icon"],
                    "color": payload["color"],
                    "is_active": payload["is_active"],
                    "sort_order": payload["sort_order"],
                    "aliases": payload["aliases"],
                },
            )

        profiles = AgentProfile.objects.filter(organization=organization)
        for profile in profiles.iterator():
            existing_key = f"{getattr(profile, 'channel_key', '') or ''}".strip().lower()
            if existing_key:
                continue
            profile.channel_key = _map_profile_channel_key(profile)
            profile.save(update_fields=["channel_key"])


class Migration(migrations.Migration):
    dependencies = [
        ("properties", "0089_workflow_canvas_fields"),
    ]

    operations = [
        migrations.CreateModel(
            name="AgentChannelDefinition",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("channel_key", models.CharField(max_length=50)),
                ("domain_key", models.CharField(choices=[("marketing", "Marketing"), ("sales", "Sales"), ("operations", "Operations"), ("finance", "Finance"), ("hr", "HR"), ("itsm", "ITSM")], max_length=50)),
                ("label", models.CharField(max_length=100)),
                ("code", models.CharField(blank=True, default="", max_length=12)),
                ("icon", models.CharField(blank=True, default="", max_length=80)),
                ("color", models.CharField(blank=True, default="", max_length=20)),
                ("is_active", models.BooleanField(default=True)),
                ("sort_order", models.IntegerField(default=0)),
                ("aliases", models.JSONField(blank=True, default=list)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("organization", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="agent_channel_definitions", to="properties.organization")),
            ],
            options={
                "ordering": ["sort_order", "label", "id"],
                "unique_together": {("organization", "channel_key")},
            },
        ),
        migrations.AddField(
            model_name="agentprofile",
            name="channel_key",
            field=models.CharField(blank=True, db_index=True, default="", max_length=50),
        ),
        migrations.AddIndex(
            model_name="agentchanneldefinition",
            index=models.Index(fields=["organization", "is_active", "sort_order"], name="properties_a_organiz_111129_idx"),
        ),
        migrations.AddIndex(
            model_name="agentchanneldefinition",
            index=models.Index(fields=["organization", "domain_key"], name="properties_a_organiz_ec4234_idx"),
        ),
        migrations.RunPython(seed_channel_definitions_and_backfill_profiles, migrations.RunPython.noop),
    ]
