from decimal import Decimal

from django.core.validators import MinValueValidator
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0086_agent_memory"),
    ]

    operations = [
        migrations.AddField(
            model_name="agentprofile",
            name="trigger_mode",
            field=models.CharField(
                choices=[
                    ("periodic", "Periodic"),
                    ("always_on", "Always On"),
                    ("manual", "Manual"),
                ],
                default="periodic",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="agentprofile",
            name="autonomy_level",
            field=models.CharField(
                choices=[
                    ("approval_required", "Approval Required"),
                    ("semi", "Semi"),
                    ("full", "Full"),
                ],
                default="approval_required",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="agentprofile",
            name="thinking_level",
            field=models.CharField(
                choices=[
                    ("fast", "Fast"),
                    ("standard", "Standard"),
                    ("deep", "Deep"),
                ],
                default="standard",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="agentprofile",
            name="approval_threshold_amount",
            field=models.DecimalField(
                blank=True,
                decimal_places=2,
                max_digits=12,
                null=True,
                validators=[MinValueValidator(Decimal("0.00"))],
            ),
        ),
        migrations.AddField(
            model_name="agentprofile",
            name="communication_gate",
            field=models.CharField(
                choices=[
                    ("none", "None"),
                    ("external_only", "External Only"),
                    ("legal_only", "Legal Only"),
                    ("all", "All"),
                ],
                default="external_only",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="agentprofile",
            name="subscribed_events",
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name="agenttask",
            name="agent_profile",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=models.SET_NULL,
                related_name="tasks",
                to="properties.AgentProfile",
            ),
        ),
    ]
