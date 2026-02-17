from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0032_alter_organizationinvitation_role_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="organization",
            name="vertical",
            field=models.CharField(
                choices=[
                    ("property_management", "Property Management"),
                    ("field_services", "Field Services"),
                    ("point_of_sale", "Point of Sale"),
                    ("nonprofit", "Nonprofit"),
                ],
                default="property_management",
                max_length=30,
            ),
        ),
    ]
