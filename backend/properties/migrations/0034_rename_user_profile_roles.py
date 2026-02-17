from django.db import migrations


def migrate_user_profile_roles(apps, schema_editor):
    UserProfile = apps.get_model("properties", "UserProfile")
    UserProfile.objects.filter(role="landlord").update(role="admin")
    UserProfile.objects.filter(role="vendor").update(role="staff")


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0033_add_organization_vertical"),
    ]

    operations = [
        migrations.RunPython(migrate_user_profile_roles, migrations.RunPython.noop),
    ]
