from django.db import migrations, models


def backfill_is_active_and_error_message(apps, schema_editor):
    ListingSyndication = apps.get_model("properties", "listingsyndication")

    ListingSyndication.objects.filter(
        status__in=[
            "active",
            "pending",
            "error",
        ]
    ).update(is_active=True)
    ListingSyndication.objects.filter(
        status__in=[
            "draft",
            "paused",
            "expired",
        ]
    ).update(is_active=False)
    ListingSyndication.objects.filter(error_message__isnull=True).update(error_message="")


class Migration(migrations.Migration):
    dependencies = [
        ("properties", "0065_agentprofile_auto_execute_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="listingsyndication",
            name="is_active",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="listingsyndication",
            name="error_message",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.RunPython(backfill_is_active_and_error_message, migrations.RunPython.noop),
    ]
