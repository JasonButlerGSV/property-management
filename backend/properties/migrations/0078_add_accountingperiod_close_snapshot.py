from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0077_add_vendor_payment_terms_and_defaults"),
    ]

    operations = [
        migrations.AddField(
            model_name="accountingperiod",
            name="close_snapshot",
            field=models.JSONField(blank=True, null=True),
        ),
    ]
