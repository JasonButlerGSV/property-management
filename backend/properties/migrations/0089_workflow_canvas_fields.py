from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0088_workflow_models"),
    ]

    operations = [
        migrations.AddField(
            model_name="workflow",
            name="canvas_edges",
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name="workflow",
            name="canvas_orphans",
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AddField(
            model_name="workflow",
            name="canvas_viewport",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="workflowstep",
            name="canvas_x",
            field=models.FloatField(default=0),
        ),
        migrations.AddField(
            model_name="workflowstep",
            name="canvas_y",
            field=models.FloatField(default=0),
        ),
    ]
