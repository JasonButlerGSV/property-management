from django.db import migrations


def update_channels(apps, schema_editor):
    AgentProfile = apps.get_model("properties", "AgentProfile")
    mapping = {
        "collections": "finance",
        "bookkeeping": "finance",
        "leasing": "sales",
        "maintenance": "operations",
        "compliance": "hr",
    }
    for old_value, new_value in mapping.items():
        AgentProfile.objects.filter(channel=old_value).update(channel=new_value)


class Migration(migrations.Migration):
    dependencies = [
        ("properties", "0066_add_is_active_error_message_to_listing_syndication"),
    ]

    operations = [
        migrations.RunPython(update_channels, migrations.RunPython.noop),
    ]
