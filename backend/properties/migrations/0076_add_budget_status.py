from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0075_add_management_fee_rule"),
    ]

    operations = [
        migrations.AddField(
            model_name="budget",
            name="status",
            field=models.CharField(
                choices=[
                    ("draft", "Draft"),
                    ("approved", "Approved"),
                    ("locked", "Locked"),
                ],
                default="draft",
                max_length=12,
            ),
        ),
    ]

