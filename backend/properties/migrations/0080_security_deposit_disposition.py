from decimal import Decimal

from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0079_add_lease_escalation_rules"),
    ]

    operations = [
        migrations.CreateModel(
            name="SecurityDepositDisposition",
            fields=[
                (
                    "id",
                    models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID"),
                ),
                ("move_out_date", models.DateField()),
                ("disposition_due_date", models.DateField()),
                (
                    "total_deposits_held",
                    models.DecimalField(decimal_places=2, max_digits=12),
                ),
                (
                    "total_deductions",
                    models.DecimalField(decimal_places=2, max_digits=12, default=Decimal("0.00")),
                ),
                (
                    "refund_amount",
                    models.DecimalField(decimal_places=2, max_digits=12, default=Decimal("0.00")),
                ),
                (
                    "forfeit_amount",
                    models.DecimalField(decimal_places=2, max_digits=12, default=Decimal("0.00")),
                ),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("draft", "Draft"),
                            ("pending_approval", "Pending Approval"),
                            ("approved", "Approved"),
                            ("refund_sent", "Refund Sent"),
                            ("completed", "Completed"),
                            ("overdue", "Overdue"),
                        ],
                        default="draft",
                        max_length=24,
                    ),
                ),
                ("posting_date", models.DateField(blank=True, null=True)),
                ("notes", models.TextField(blank=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "journal_entry",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="security_deposit_dispositions",
                        to="properties.journalentry",
                    ),
                ),
                (
                    "lease",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="security_deposit_dispositions",
                        to="properties.lease",
                    ),
                ),
                (
                    "organization",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="security_deposit_dispositions",
                        to="properties.organization",
                    ),
                ),
            ],
            options={
                "ordering": ["-created_at"],
                "indexes": [
                    models.Index(fields=["organization", "lease"], name="sec_dep_disp_org_lease"),
                    models.Index(fields=["organization", "status"], name="sec_dep_disp_org_status"),
                    models.Index(fields=["organization", "disposition_due_date"], name="sec_dep_disp_org_due"),
                    models.Index(fields=["status", "disposition_due_date"], name="sec_dep_disp_status_due"),
                ],
            },
        ),
        migrations.CreateModel(
            name="SecurityDepositDispositionLine",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("category", models.CharField(max_length=40, choices=[
                    ("damage_repair", "Damage Repair"),
                    ("cleaning", "Cleaning"),
                    ("unpaid_rent", "Unpaid Rent"),
                    ("unpaid_utilities", "Unpaid Utilities"),
                    ("lease_break_fee", "Lease Break Fee"),
                    ("other", "Other"),
                ])),
                ("description", models.CharField(max_length=255)),
                ("amount", models.DecimalField(decimal_places=2, max_digits=12)),
                (
                    "disposition",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="lines",
                        to="properties.securitydepositdisposition",
                    ),
                ),
            ],
            options={
                "ordering": ["id"],
            },
        ),
    ]
