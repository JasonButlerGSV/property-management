import uuid

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0084_agenttask_source_event"),
    ]

    operations = [
        migrations.CreateModel(
            name="AgentEvent",
            fields=[
                (
                    "id",
                    models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False),
                ),
                ("event_type", models.CharField(db_index=True, max_length=100)),
                ("channel", models.CharField(blank=True, db_index=True, default="", max_length=50)),
                ("payload", models.JSONField(blank=True, default=dict)),
                ("source_model", models.CharField(blank=True, default="", max_length=100)),
                ("source_id", models.CharField(blank=True, default="", max_length=100)),
                (
                    "organization",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="agent_events",
                        to="properties.organization",
                    ),
                ),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("emitted", "Emitted"),
                            ("processed", "Processed"),
                            ("no_match", "No Matching Agent"),
                            ("deduplicated", "Deduplicated"),
                            ("failed", "Failed"),
                        ],
                        default="emitted",
                        max_length=20,
                    ),
                ),
                ("tasks_created", models.IntegerField(default=0)),
                ("error_message", models.TextField(blank=True, default="")),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("processed_at", models.DateTimeField(blank=True, null=True)),
            ],
            options={
                "ordering": ["-created_at"],
                "indexes": [
                    models.Index(fields=["event_type", "status"], name="properties__evtyp_stat_idx"),
                    models.Index(fields=["channel", "created_at"], name="properties__evt_ch_created_idx"),
                    models.Index(fields=["source_model", "source_id"], name="properties__evt_src_idx"),
                ],
            },
        ),
    ]
