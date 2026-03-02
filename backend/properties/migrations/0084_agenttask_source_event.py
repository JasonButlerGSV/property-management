from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0083_rename_lease_esca_org_active_next_properties__organiz_1b94cd_idx_and_more"),
    ]

    operations = [
        migrations.AlterField(
            model_name="agenttask",
            name="source",
            field=models.CharField(
                choices=[
                    ("scan", "Skill Scan"),
                    ("chat", "Chat"),
                    ("manual", "Manual"),
                    ("event", "Event-Driven"),
                ],
                default="scan",
                max_length=20,
            ),
        ),
    ]
