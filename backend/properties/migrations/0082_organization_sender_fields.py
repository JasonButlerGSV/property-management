from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0081_ownerdistribution"),
    ]

    operations = [
        migrations.AddField(
            model_name="organization",
            name="default_from_name",
            field=models.CharField(blank=True, default="Onyx PM", max_length=120),
        ),
        migrations.AddField(
            model_name="organization",
            name="default_from_email",
            field=models.EmailField(blank=True, max_length=254, null=True),
        ),
        migrations.AddField(
            model_name="organization",
            name="default_reply_to_email",
            field=models.EmailField(blank=True, max_length=254, null=True),
        ),
    ]
