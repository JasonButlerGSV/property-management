# Generated for optional task source tracking on AgentTask.

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0030_set_existing_users_verified"),
    ]

    operations = [
        migrations.AddField(
            model_name="agenttask",
            name="source",
            field=models.CharField(
                choices=[
                    ("scan", "Skill Scan"),
                    ("chat", "Chat"),
                    ("manual", "Manual"),
                ],
                default="scan",
                max_length=20,
            ),
        ),
    ]
