# Set existing users verified so introducing verification does not lock preexisting accounts.
from django.db import migrations


def set_existing_verified(apps, schema_editor):
    UserProfile = apps.get_model("properties", "UserProfile")
    UserProfile.objects.all().update(email_verified=True)


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0029_add_email_verification_and_stripe_fields"),
    ]

    operations = [
        migrations.RunPython(set_existing_verified, migrations.RunPython.noop),
    ]
