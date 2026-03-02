import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0087_agent_orchestration"),
    ]

    operations = [
        migrations.CreateModel(
            name="Workflow",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=200)),
                ("description", models.TextField(blank=True, default="")),
                ("channel", models.CharField(blank=True, default="", max_length=50)),
                (
                    "workflow_type",
                    models.CharField(
                        choices=[("template", "Built-in Template"), ("custom", "Custom")],
                        default="custom",
                        max_length=20,
                    ),
                ),
                (
                    "trigger_type",
                    models.CharField(
                        choices=[("event", "Event-Driven"), ("manual", "Manual"), ("scheduled", "Scheduled")],
                        default="manual",
                        max_length=20,
                    ),
                ),
                ("trigger_event_type", models.CharField(blank=True, default="", max_length=100)),
                ("is_active", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "created_by",
                    models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to=settings.AUTH_USER_MODEL),
                ),
                (
                    "organization",
                    models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="workflows", to="properties.organization"),
                ),
            ],
            options={
                "ordering": ["name"],
            },
        ),
        migrations.AddIndex(
            model_name="workflow",
            index=models.Index(
                fields=["organization", "trigger_type", "trigger_event_type", "is_active"],
                name="prop_wf_org_trig_active_idx",
            ),
        ),
        migrations.AddIndex(
            model_name="workflow",
            index=models.Index(
                fields=["organization", "channel", "is_active"],
                name="prop_wf_org_channel_act_idx",
            ),
        ),
        migrations.CreateModel(
            name="WorkflowRun",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("running", "Running"),
                            ("paused", "Paused"),
                            ("completed", "Completed"),
                            ("failed", "Failed"),
                            ("cancelled", "Cancelled"),
                        ],
                        default="running",
                        max_length=20,
                    ),
                ),
                ("input_data", models.JSONField(default=dict)),
                ("current_step_order", models.IntegerField(default=0)),
                ("triggered_by", models.CharField(default="manual", max_length=50)),
                ("started_at", models.DateTimeField(auto_now_add=True)),
                ("completed_at", models.DateTimeField(blank=True, null=True)),
                (
                    "initiated_by",
                    models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to=settings.AUTH_USER_MODEL),
                ),
                (
                    "organization",
                    models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="workflow_runs", to="properties.organization"),
                ),
                (
                    "trigger_event",
                    models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to="properties.agentevent"),
                ),
                (
                    "workflow",
                    models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="runs", to="properties.workflow"),
                ),
            ],
            options={
                "ordering": ["-started_at"],
            },
        ),
        migrations.AddIndex(
            model_name="workflowrun",
            index=models.Index(fields=["organization", "status", "started_at"], name="prop_wfr_org_stat_start_idx"),
        ),
        migrations.AddIndex(
            model_name="workflowrun",
            index=models.Index(fields=["workflow", "status", "started_at"], name="prop_wfr_wf_stat_start_idx"),
        ),
        migrations.CreateModel(
            name="WorkflowStep",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("order", models.IntegerField(default=0)),
                ("name", models.CharField(max_length=200)),
                ("description", models.TextField(blank=True, default="")),
                ("skill_key", models.CharField(blank=True, default="", max_length=100)),
                (
                    "step_type",
                    models.CharField(
                        choices=[
                            ("action", "Action"),
                            ("condition", "Condition Check"),
                            ("delay", "Wait/Delay"),
                            ("approval", "Human Approval"),
                            ("notification", "Notification"),
                        ],
                        default="action",
                        max_length=20,
                    ),
                ),
                ("parameters", models.JSONField(blank=True, default=dict)),
                ("condition", models.JSONField(blank=True, default=dict)),
                ("delay_hours", models.IntegerField(default=0)),
                ("delay_minutes", models.IntegerField(default=0)),
                (
                    "on_failure",
                    models.CharField(
                        choices=[
                            ("stop", "Stop Workflow"),
                            ("skip", "Skip and Continue"),
                            ("retry_once", "Retry Once"),
                            ("notify", "Notify and Continue"),
                        ],
                        default="notify",
                        max_length=10,
                    ),
                ),
                ("requires_approval", models.BooleanField(default=False)),
                ("is_active", models.BooleanField(default=True)),
                (
                    "workflow",
                    models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="steps", to="properties.workflow"),
                ),
            ],
            options={
                "ordering": ["workflow", "order"],
                "unique_together": {("workflow", "order")},
            },
        ),
        migrations.AddIndex(
            model_name="workflowstep",
            index=models.Index(fields=["workflow", "is_active", "order"], name="prop_wfs_wf_act_order_idx"),
        ),
        migrations.AddIndex(
            model_name="workflowstep",
            index=models.Index(fields=["workflow", "step_type"], name="prop_wfs_wf_type_idx"),
        ),
        migrations.CreateModel(
            name="StepRun",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("pending", "Pending"),
                            ("running", "Running"),
                            ("waiting_delay", "Waiting (Delay)"),
                            ("waiting_approval", "Waiting (Approval)"),
                            ("completed", "Completed"),
                            ("skipped", "Skipped"),
                            ("failed", "Failed"),
                        ],
                        default="pending",
                        max_length=20,
                    ),
                ),
                ("input_data", models.JSONField(default=dict)),
                ("output_data", models.JSONField(default=dict)),
                ("error_message", models.TextField(blank=True, default="")),
                ("retry_attempted", models.BooleanField(default=False)),
                ("started_at", models.DateTimeField(blank=True, null=True)),
                ("completed_at", models.DateTimeField(blank=True, null=True)),
                ("resume_at", models.DateTimeField(blank=True, null=True)),
                ("approved_at", models.DateTimeField(blank=True, null=True)),
                (
                    "approval_task",
                    models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="workflow_step_runs", to="properties.agenttask"),
                ),
                (
                    "approved_by",
                    models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, to=settings.AUTH_USER_MODEL),
                ),
                (
                    "workflow_run",
                    models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="step_runs", to="properties.workflowrun"),
                ),
                (
                    "workflow_step",
                    models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="properties.workflowstep"),
                ),
            ],
            options={
                "ordering": ["workflow_step__order"],
                "unique_together": {("workflow_run", "workflow_step")},
            },
        ),
        migrations.AddIndex(
            model_name="steprun",
            index=models.Index(fields=["status", "resume_at"], name="prop_sr_status_resume_idx"),
        ),
        migrations.AddIndex(
            model_name="steprun",
            index=models.Index(fields=["workflow_run", "status"], name="prop_sr_run_status_idx"),
        ),
    ]
