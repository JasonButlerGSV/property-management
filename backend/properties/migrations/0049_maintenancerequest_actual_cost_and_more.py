import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0048_lease_renewal_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="maintenancerequest",
            name="actual_cost",
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=10, null=True),
        ),
        migrations.AddField(
            model_name="maintenancerequest",
            name="assigned_vendor",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="assigned_maintenance_requests",
                to="properties.vendor",
            ),
        ),
        migrations.AddField(
            model_name="maintenancerequest",
            name="completed_date",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="maintenancerequest",
            name="estimated_cost",
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=10, null=True),
        ),
        migrations.AddField(
            model_name="maintenancerequest",
            name="scheduled_date",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="vendor",
            name="company",
            field=models.CharField(blank=True, default="", max_length=200),
        ),
        migrations.AddField(
            model_name="vendor",
            name="hourly_rate",
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=8, null=True),
        ),
        migrations.AddField(
            model_name="vendor",
            name="specialty",
            field=models.CharField(
                blank=True,
                choices=[
                    ("general", "General Handyman"),
                    ("plumbing", "Plumbing"),
                    ("electrical", "Electrical"),
                    ("hvac", "HVAC"),
                    ("painting", "Painting"),
                    ("landscaping", "Landscaping"),
                    ("cleaning", "Cleaning"),
                    ("roofing", "Roofing"),
                    ("appliance", "Appliance Repair"),
                    ("pest_control", "Pest Control"),
                    ("other", "Other"),
                ],
                default="",
                max_length=100,
            ),
        ),
        migrations.AlterField(
            model_name="organization",
            name="vertical",
            field=models.CharField(
                choices=[
                    ("property_management", "Property Management"),
                    ("field_services", "Service Pro"),
                    ("point_of_sale", "Point of Sale"),
                    ("nonprofit", "Nonprofit"),
                ],
                default="property_management",
                max_length=30,
            ),
        ),
        migrations.AlterField(
            model_name="workorder",
            name="status",
            field=models.CharField(
                choices=[
                    ("assigned", "Assigned"),
                    ("accepted", "Accepted"),
                    ("in_progress", "In Progress"),
                    ("completed", "Completed"),
                    ("cancelled", "Cancelled"),
                    ("rejected", "Rejected"),
                ],
                default="assigned",
                max_length=20,
            ),
        ),
        migrations.AlterField(
            model_name="workorder",
            name="title",
            field=models.CharField(max_length=300),
        ),
        migrations.AlterField(
            model_name="workorder",
            name="vendor",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="work_orders",
                to="properties.vendor",
            ),
        ),
    ]
