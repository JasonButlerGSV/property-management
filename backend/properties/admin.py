from django.contrib import admin

from .models import (
    AgentMemory,
    Lease,
    MaintenanceRequest,
    Payment,
    Property,
    StepRun,
    Tenant,
    Unit,
    Workflow,
    WorkflowRun,
    WorkflowStep,
)


@admin.register(Property)
class PropertyAdmin(admin.ModelAdmin):
    list_display = ("name", "city", "state", "property_type", "created_at")
    list_filter = ("property_type", "city", "state", "created_at")
    search_fields = ("name", "address_line1", "address_line2", "city", "state", "zip_code")


@admin.register(Unit)
class UnitAdmin(admin.ModelAdmin):
    list_display = (
        "unit_number",
        "property",
        "bedrooms",
        "bathrooms",
        "square_feet",
        "rent_amount",
        "is_available",
    )
    list_filter = ("is_available", "bedrooms", "property", "created_at")
    search_fields = ("unit_number", "property__name", "property__city", "property__state")


@admin.register(Tenant)
class TenantAdmin(admin.ModelAdmin):
    list_display = ("first_name", "last_name", "email", "phone", "created_at")
    list_filter = ("created_at",)
    search_fields = ("first_name", "last_name", "email", "phone")


@admin.register(Lease)
class LeaseAdmin(admin.ModelAdmin):
    list_display = (
        "tenant",
        "unit",
        "start_date",
        "end_date",
        "monthly_rent",
        "security_deposit",
        "is_active",
    )
    list_filter = ("is_active", "start_date", "end_date", "created_at")
    search_fields = (
        "tenant__first_name",
        "tenant__last_name",
        "tenant__email",
        "unit__unit_number",
        "unit__property__name",
    )


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("lease", "amount", "payment_date", "payment_method", "status", "created_at")
    list_filter = ("status", "payment_method", "payment_date", "created_at")
    search_fields = (
        "lease__tenant__first_name",
        "lease__tenant__last_name",
        "lease__tenant__email",
        "lease__unit__unit_number",
        "lease__unit__property__name",
    )


@admin.register(MaintenanceRequest)
class MaintenanceRequestAdmin(admin.ModelAdmin):
    list_display = ("title", "unit", "tenant", "priority", "status", "created_at")
    list_filter = ("priority", "status", "created_at", "unit__property")
    search_fields = (
        "title",
        "description",
        "unit__unit_number",
        "unit__property__name",
        "tenant__first_name",
        "tenant__last_name",
        "tenant__email",
    )


@admin.register(AgentMemory)
class AgentMemoryAdmin(admin.ModelAdmin):
    list_display = (
        "organization",
        "memory_type",
        "entity_type",
        "entity_id",
        "channel",
        "source",
        "confidence",
        "is_active",
        "created_at",
        "expires_at",
    )
    list_filter = ("memory_type", "channel", "source", "is_active", "created_at", "expires_at", "organization")
    search_fields = ("organization__name", "entity_type", "entity_id", "content", "summary")


@admin.register(Workflow)
class WorkflowAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "organization",
        "channel",
        "workflow_type",
        "trigger_type",
        "trigger_event_type",
        "is_active",
        "created_at",
    )
    list_filter = ("organization", "channel", "workflow_type", "trigger_type", "is_active")
    search_fields = ("name", "trigger_event_type", "organization__name")
    readonly_fields = ("canvas_edges", "canvas_viewport", "canvas_orphans")


@admin.register(WorkflowStep)
class WorkflowStepAdmin(admin.ModelAdmin):
    list_display = (
        "workflow",
        "order",
        "name",
        "step_type",
        "skill_key",
        "requires_approval",
        "canvas_x",
        "canvas_y",
        "is_active",
    )
    list_filter = ("step_type", "requires_approval", "is_active")
    search_fields = ("workflow__name", "name", "skill_key")


@admin.register(WorkflowRun)
class WorkflowRunAdmin(admin.ModelAdmin):
    list_display = (
        "workflow",
        "organization",
        "status",
        "triggered_by",
        "current_step_order",
        "started_at",
        "completed_at",
    )
    list_filter = ("status", "triggered_by", "organization")
    search_fields = ("workflow__name", "organization__name")
    readonly_fields = ("input_data",)


@admin.register(StepRun)
class StepRunAdmin(admin.ModelAdmin):
    list_display = (
        "workflow_run",
        "workflow_step",
        "status",
        "retry_attempted",
        "started_at",
        "completed_at",
    )
    list_filter = ("status", "retry_attempted")
    search_fields = ("workflow_run__workflow__name", "workflow_step__name")
    readonly_fields = ("input_data", "output_data")
