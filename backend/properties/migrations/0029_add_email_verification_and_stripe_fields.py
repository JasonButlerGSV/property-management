# Generated for email verification and Stripe onboarding fee settings fields.
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0028_maintenancerequest_category_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="organization",
            name="absorb_payment_fees",
            field=models.BooleanField(default=False, help_text="If True, landlord pays processing fees. If False, tenant pays convenience fee."),
        ),
        migrations.AddField(
            model_name="organization",
            name="convenience_fee_percentage",
            field=models.DecimalField(
                decimal_places=2,
                default=2.9,
                help_text="Convenience fee % charged to tenant if not absorbed",
                max_digits=4,
            ),
        ),
        migrations.AddField(
            model_name="organization",
            name="convenience_fee_flat",
            field=models.DecimalField(
                decimal_places=2,
                default=0.3,
                help_text="Flat convenience fee charged to tenant if not absorbed",
                max_digits=6,
            ),
        ),
        migrations.AddField(
            model_name="organization",
            name="onboarding_completed",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="organization",
            name="screening_fee_amount",
            field=models.DecimalField(
                decimal_places=2,
                default=35.0,
                help_text="Amount charged per tenant screening",
                max_digits=6,
            ),
        ),
        migrations.AddField(
            model_name="organization",
            name="stripe_connect_account_id",
            field=models.CharField(blank=True, max_length=255),
        ),
        migrations.AddField(
            model_name="organization",
            name="stripe_connect_onboarding_complete",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="organization",
            name="stripe_customer_id",
            field=models.CharField(blank=True, max_length=255),
        ),
        migrations.AddField(
            model_name="organization",
            name="stripe_payment_method_brand",
            field=models.CharField(blank=True, max_length=50),
        ),
        migrations.AddField(
            model_name="organization",
            name="stripe_payment_method_id",
            field=models.CharField(blank=True, max_length=255),
        ),
        migrations.AddField(
            model_name="organization",
            name="stripe_payment_method_last4",
            field=models.CharField(blank=True, max_length=4),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="email_verification_sent_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="email_verification_token",
            field=models.CharField(blank=True, max_length=255),
        ),
        migrations.AddField(
            model_name="userprofile",
            name="email_verified",
            field=models.BooleanField(default=False),
        ),
    ]
