# Generated for tenant auto-pay enrollment support.

from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("properties", "0026_agent_models"),
    ]

    operations = [
        migrations.CreateModel(
            name="AutoPayEnrollment",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("stripe_customer_id", models.CharField(blank=True, max_length=255)),
                ("stripe_payment_method_id", models.CharField(blank=True, max_length=255)),
                ("payment_method_last4", models.CharField(blank=True, max_length=4)),
                ("payment_method_brand", models.CharField(blank=True, max_length=50)),
                ("billing_day", models.IntegerField(default=1)),
                ("amount", models.DecimalField(decimal_places=2, default=0, max_digits=10)),
                ("is_active", models.BooleanField(default=True)),
                ("last_charge_date", models.DateField(blank=True, null=True)),
                ("last_charge_status", models.CharField(blank=True, max_length=50)),
                ("next_charge_date", models.DateField(blank=True, null=True)),
                ("consecutive_failures", models.IntegerField(default=0)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "tenant",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="autopay",
                        to="properties.tenant",
                    ),
                ),
                (
                    "lease",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="autopay_enrollments",
                        to="properties.lease",
                    ),
                ),
                (
                    "organization",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="autopay_enrollments",
                        to="properties.organization",
                    ),
                ),
            ],
            options={
                "ordering": ["-created_at"],
            },
        ),
    ]
