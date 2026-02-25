from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0078_add_accountingperiod_close_snapshot"),
    ]

    operations = [
        migrations.CreateModel(
            name="LeaseEscalationRule",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                (
                    "escalation_type",
                    models.CharField(
                        choices=[
                            ("fixed_amount", "Fixed Amount"),
                            ("percentage", "Percentage"),
                            ("cpi", "CPI"),
                        ],
                        default="percentage",
                        max_length=20,
                    ),
                ),
                ("value", models.DecimalField(max_digits=12, decimal_places=4)),
                ("effective_date", models.DateField()),
                ("frequency_months", models.IntegerField(default=12)),
                ("next_run_date", models.DateField(blank=True, null=True)),
                ("end_date", models.DateField(blank=True, null=True)),
                ("is_active", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "lease",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="escalation_rules",
                        to="properties.lease",
                    ),
                ),
                (
                    "organization",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="lease_escalation_rules",
                        to="properties.organization",
                    ),
                ),
            ],
            options={
                "ordering": ["-created_at"],
                "unique_together": {("lease", "effective_date")},
            },
        ),
        migrations.CreateModel(
            name="LeaseRentHistory",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("previous_rent", models.DecimalField(max_digits=12, decimal_places=2)),
                ("new_rent", models.DecimalField(max_digits=12, decimal_places=2)),
                ("change_amount", models.DecimalField(max_digits=12, decimal_places=2)),
                (
                    "change_reason",
                    models.CharField(
                        choices=[
                            ("escalation", "Escalation Rule"),
                            ("manual", "Manual"),
                            ("renewal", "Renewal"),
                        ],
                        default="escalation",
                        max_length=20,
                    ),
                ),
                ("effective_date", models.DateField()),
                ("applied_at", models.DateTimeField(auto_now_add=True)),
                (
                    "applied_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="lease_rent_history_entries",
                        to="auth.user",
                    ),
                ),
                (
                    "escalation_rule",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="history_entries",
                        to="properties.leaseescalationrule",
                    ),
                ),
                (
                    "lease",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="rent_change_history",
                        to="properties.lease",
                    ),
                ),
                (
                    "organization",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="lease_rent_histories",
                        to="properties.organization",
                    ),
                ),
            ],
            options={
                "ordering": ["-effective_date", "-applied_at"],
            },
        ),
        migrations.AddIndex(
            model_name="leaseescalationrule",
            index=models.Index(fields=["organization", "is_active", "next_run_date"], name="lease_esca_org_active_next"),
        ),
        migrations.AddIndex(
            model_name="leaseescalationrule",
            index=models.Index(fields=["lease", "next_run_date"], name="lease_esca_lease_next"),
        ),
        migrations.AddIndex(
            model_name="leaserenthistory",
            index=models.Index(fields=["lease", "effective_date"], name="lease_rent_hist_lease_date"),
        ),
        migrations.AddIndex(
            model_name="leaserenthistory",
            index=models.Index(fields=["organization", "effective_date"], name="lease_rent_hist_org_date"),
        ),
    ]
