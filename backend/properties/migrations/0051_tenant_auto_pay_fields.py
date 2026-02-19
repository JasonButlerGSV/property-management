from django.db import migrations, models


def sync_tenant_autopay_from_enrollments(apps, schema_editor):
    Tenant = apps.get_model("properties", "Tenant")
    AutoPayEnrollment = apps.get_model("properties", "AutoPayEnrollment")

    for enrollment in AutoPayEnrollment.objects.select_related("tenant").iterator():
        tenant = enrollment.tenant
        if not tenant:
            continue

        update_fields = []

        if enrollment.stripe_customer_id and tenant.stripe_customer_id != enrollment.stripe_customer_id:
            tenant.stripe_customer_id = enrollment.stripe_customer_id
            update_fields.append("stripe_customer_id")

        if enrollment.stripe_payment_method_id and tenant.stripe_payment_method_id != enrollment.stripe_payment_method_id:
            tenant.stripe_payment_method_id = enrollment.stripe_payment_method_id
            update_fields.append("stripe_payment_method_id")

        billing_day = enrollment.billing_day or 1
        if billing_day < 1 or billing_day > 28:
            billing_day = 1
        if tenant.auto_pay_day != billing_day:
            tenant.auto_pay_day = billing_day
            update_fields.append("auto_pay_day")

        enrolled = bool(enrollment.is_active and enrollment.stripe_payment_method_id)
        if tenant.auto_pay_enabled != enrolled:
            tenant.auto_pay_enabled = enrolled
            update_fields.append("auto_pay_enabled")

        if enrolled and tenant.auto_pay_enrolled_at is None:
            tenant.auto_pay_enrolled_at = enrollment.created_at
            update_fields.append("auto_pay_enrolled_at")

        if update_fields:
            tenant.save(update_fields=update_fields)


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0050_maintenancerequest_actual_cost_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="tenant",
            name="auto_pay_day",
            field=models.IntegerField(default=1),
        ),
        migrations.AddField(
            model_name="tenant",
            name="auto_pay_enabled",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="tenant",
            name="auto_pay_enrolled_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="tenant",
            name="stripe_customer_id",
            field=models.CharField(blank=True, max_length=200),
        ),
        migrations.AddField(
            model_name="tenant",
            name="stripe_payment_method_id",
            field=models.CharField(blank=True, max_length=200),
        ),
        migrations.RunPython(sync_tenant_autopay_from_enrollments, migrations.RunPython.noop),
    ]
