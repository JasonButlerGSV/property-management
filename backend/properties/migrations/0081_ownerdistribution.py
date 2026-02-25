from decimal import Decimal

from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0080_security_deposit_disposition"),
    ]

    operations = [
        migrations.CreateModel(
            name="OwnerDistribution",
            fields=[
                (
                    "id",
                    models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID"),
                ),
                ("period_start", models.DateField()),
                ("period_end", models.DateField()),
                ("gross_income", models.DecimalField(decimal_places=2, max_digits=12)),
                ("total_expenses", models.DecimalField(decimal_places=2, max_digits=12)),
                ("management_fees", models.DecimalField(decimal_places=2, max_digits=12)),
                (
                    "reserve_holdback",
                    models.DecimalField(decimal_places=2, default=Decimal("0.00"), max_digits=12),
                ),
                ("distributable_amount", models.DecimalField(decimal_places=2, max_digits=12)),
                ("distribution_amount", models.DecimalField(decimal_places=2, max_digits=12)),
                (
                    "method",
                    models.CharField(
                        choices=[("check", "Check"), ("ach", "ACH"), ("manual", "Manual")],
                        default="check",
                        max_length=10,
                    ),
                ),
                (
                    "status",
                    models.CharField(
                        choices=[("draft", "Draft"), ("paid", "Paid"), ("cancelled", "Cancelled")],
                        default="draft",
                        max_length=12,
                    ),
                ),
                ("reference_number", models.CharField(blank=True, max_length=64)),
                ("paid_date", models.DateField(blank=True, null=True)),
                ("notes", models.TextField(blank=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "journal_entry",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="owner_distributions",
                        to="properties.journalentry",
                    ),
                ),
                (
                    "organization",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="owner_distributions",
                        to="properties.organization",
                    ),
                ),
                (
                    "property",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="owner_distributions",
                        to="properties.property",
                    ),
                ),
            ],
            options={
                "ordering": ["-created_at"],
                "indexes": [
                    models.Index(fields=["organization", "property", "status"], name="owner_dist_org_prop_status_idx"),
                ],
            },
        ),
    ]
