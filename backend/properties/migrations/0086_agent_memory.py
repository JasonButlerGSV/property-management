import django.db.models.deletion
from django.db import migrations, models
from django.core.validators import MaxValueValidator, MinValueValidator


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0085_agent_event"),
    ]

    operations = [
        migrations.CreateModel(
            name="AgentMemory",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("entity_type", models.CharField(db_index=True, max_length=60)),
                ("entity_id", models.CharField(db_index=True, max_length=255)),
                (
                    "memory_type",
                    models.CharField(
                        choices=[("interaction", "Interaction"), ("reasoning", "Reasoning")],
                        db_index=True,
                        default="interaction",
                        max_length=30,
                    ),
                ),
                ("content", models.TextField()),
                ("summary", models.TextField(blank=True, default="")),
                (
                    "confidence",
                    models.DecimalField(
                        decimal_places=3,
                        default=1.0,
                        max_digits=4,
                        validators=[
                            MinValueValidator(0.0),
                            MaxValueValidator(1.0),
                        ],
                    ),
                ),
                ("channel", models.CharField(blank=True, default="", max_length=80)),
                ("source", models.CharField(blank=True, default="", max_length=80)),
                ("payload", models.JSONField(blank=True, default=dict)),
                ("is_active", models.BooleanField(db_index=True, default=True)),
                ("expires_at", models.DateTimeField(blank=True, db_index=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "created_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="agent_memories",
                        to="auth.user",
                    ),
                ),
                (
                    "organization",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="agent_memories",
                        to="properties.organization",
                    ),
                ),
            ],
            options={
                "ordering": ["-created_at"],
                "indexes": [
                    models.Index(fields=["organization", "entity_type", "entity_id"], name="properties_agemem_ent_idx"),
                    models.Index(fields=["organization", "memory_type", "created_at"], name="properties_agemem_typ_cr_idx"),
                    models.Index(fields=["organization", "channel", "created_at"], name="properties_agemem_chn_cr_idx"),
                    models.Index(fields=["organization", "expires_at"], name="properties_agemem_exp_idx"),
                    models.Index(fields=["organization", "is_active", "created_at"], name="properties_agemem_act_cr_idx"),
                ],
            },
        ),
    ]
