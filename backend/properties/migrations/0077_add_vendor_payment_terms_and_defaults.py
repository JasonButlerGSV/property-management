import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0076_add_budget_status"),
    ]

    operations = [
        migrations.AddField(
            model_name="vendor",
            name="payment_terms",
            field=models.CharField(choices=[
                ("due_on_receipt", "Due On Receipt"),
                ("net_15", "Net 15"),
                ("net_30", "Net 30"),
                ("net_45", "Net 45"),
                ("net_60", "Net 60"),
            ], default="", max_length=20, blank=True),
        ),
        migrations.AddField(
            model_name="vendor",
            name="default_expense_account",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="vendor_defaults",
                to="properties.AccountingCategory",
            ),
        ),
        migrations.AddField(
            model_name="vendor",
            name="insurance_expiry",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="vendor",
            name="insurance_provider",
            field=models.CharField(blank=True, default="", max_length=200),
        ),
        migrations.AddField(
            model_name="vendor",
            name="insurance_policy_number",
            field=models.CharField(blank=True, default="", max_length=100),
        ),
    ]
