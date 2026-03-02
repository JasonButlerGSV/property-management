from decimal import Decimal

from django.contrib.auth.models import User
from django.db import transaction
from django.db.models.signals import post_save, pre_save
from django.dispatch import receiver

from .models import Lease, MaintenanceRequest, Payment, RentLedgerEntry, UserProfile
from .payment_posting import post_payment


import logging


logger = logging.getLogger(__name__)


def _coerce_str(value):
    if value is None:
        return ""
    return str(value).strip()


def _safe_emit(event_type, payload, organization, source_model, source_id):
    try:
        from .agent_events import emit_event
        transaction.on_commit(
            lambda: emit_event(
                event_type=event_type,
                payload=payload,
                organization=organization,
                source_model=source_model,
                source_id=source_id,
            )
        )
    except Exception:
        logger.exception("Failed to dispatch event %s", event_type)


@receiver(post_save, sender=User)
def create_user_profile(sender, instance, created, **kwargs):
    if created:
        logger.info("Creating default user profile for new user id=%s", instance.id)
        UserProfile.objects.create(
            user=instance, role=UserProfile.ROLE_ADMIN
        )


def recalculate_lease_balances(lease_id):
    running = Decimal("0.00")
    entries = RentLedgerEntry.objects.filter(lease_id=lease_id).order_by("date", "created_at", "id")
    for entry in entries:
        running += entry.amount
        if entry.balance != running:
            entry.balance = running
            entry.save(update_fields=["balance"])


@receiver(pre_save, sender=Payment)
def _cache_previous_payment_status(sender, instance, **kwargs):
    instance._previous_payment_status = None
    if instance.pk:
        previous = sender.objects.filter(pk=instance.pk).values_list("status", flat=True).first()
        instance._previous_payment_status = previous


@receiver(post_save, sender=Payment)
def create_ledger_entry_for_completed_payment(sender, instance, created, **kwargs):
    if instance.status != Payment.STATUS_COMPLETED:
        return

    previous_status = None if created else getattr(instance, "_previous_payment_status", None)
    if previous_status == Payment.STATUS_COMPLETED:
        return

    if instance.organization_id is not None:
        lease = getattr(instance, "lease", None)
        payload = {
            "payment_id": str(instance.pk),
            "lease_id": str(instance.lease_id) if instance.lease_id else "",
            "tenant_id": str(lease.tenant_id) if lease and lease.tenant_id else "",
            "tenant_name": _coerce_str(getattr(getattr(lease, "tenant", None), "full_name", "")),
            "unit": _coerce_str(getattr(getattr(lease, "unit", None), "unit_number", "")),
            "amount": str(instance.amount),
        }
        _safe_emit(
            event_type="payment.received",
            payload=payload,
            organization=instance.organization,
            source_model="Payment",
            source_id=str(instance.pk),
        )

    try:
        post_payment(instance, skip_if_posted=True)
    except Exception:
        logger.exception("Failed to post completed payment id=%s", instance.id)


@receiver(pre_save, sender=MaintenanceRequest)
def _cache_previous_maintenance_request_status(sender, instance, **kwargs):
    instance._previous_maintenance_request_status = None
    if instance.pk:
        previous = sender.objects.filter(pk=instance.pk).values_list("status", flat=True).first()
        instance._previous_maintenance_request_status = previous


@receiver(post_save, sender=MaintenanceRequest)
def on_maintenance_request_saved(sender, instance, created, **kwargs):
    if instance.organization_id is None:
        return

    if created:
        payload = {
            "request_id": str(instance.pk),
            "unit_id": str(instance.unit_id) if instance.unit_id else "",
            "unit": _coerce_str(getattr(getattr(instance, "unit", None), "unit_number", "")),
            "description": _coerce_str(instance.description)[:200],
            "priority": _coerce_str(instance.priority),
            "tenant_name": _coerce_str(getattr(getattr(instance, "tenant", None), "full_name", "")),
            "status": _coerce_str(instance.status),
        }
        _safe_emit(
            event_type="maintenance.request_created",
            payload=payload,
            organization=instance.organization,
            source_model="MaintenanceRequest",
            source_id=str(instance.pk),
        )
        return

    previous_status = getattr(instance, "_previous_maintenance_request_status", None)
    if (
        previous_status != MaintenanceRequest.STATUS_COMPLETED
        and instance.status == MaintenanceRequest.STATUS_COMPLETED
    ):
        payload = {
            "request_id": str(instance.pk),
            "unit_id": str(instance.unit_id) if instance.unit_id else "",
            "unit": _coerce_str(getattr(getattr(instance, "unit", None), "unit_number", "")),
            "tenant_name": _coerce_str(getattr(getattr(instance, "tenant", None), "full_name", "")),
            "status": _coerce_str(instance.status),
        }
        _safe_emit(
            event_type="maintenance.request_completed",
            payload=payload,
            organization=instance.organization,
            source_model="MaintenanceRequest",
            source_id=str(instance.pk),
        )


@receiver(pre_save, sender=Lease)
def _cache_previous_lease_signature_status(sender, instance, **kwargs):
    instance._previous_lease_signature_status = None
    if instance.pk:
        previous = sender.objects.filter(pk=instance.pk).values_list("signature_status", flat=True).first()
        instance._previous_lease_signature_status = previous


@receiver(post_save, sender=Lease)
def on_lease_saved(sender, instance, created, **kwargs):
    signed_statuses = {Lease.SIGNATURE_SIGNED, Lease.SIGNATURE_TENANT_SIGNED}
    if instance.signature_status not in signed_statuses:
        return

    if not created and getattr(instance, "_previous_lease_signature_status", None) in signed_statuses:
        return

    if instance.organization_id is None:
        return

    payload = {
        "lease_id": str(instance.pk),
        "tenant_id": str(instance.tenant_id) if instance.tenant_id else "",
        "tenant_name": _coerce_str(getattr(getattr(instance, "tenant", None), "full_name", "")),
        "unit_id": str(instance.unit_id) if instance.unit_id else "",
        "unit": _coerce_str(
            f'{getattr(getattr(instance.unit, "property", None), "name", "")} {getattr(instance.unit, "unit_number", "")}'.strip()
        ),
        "start_date": str(instance.start_date) if instance.start_date else "",
    }
    _safe_emit(
        event_type="lease.signed",
        payload=payload,
        organization=instance.organization,
        source_model="Lease",
        source_id=str(instance.pk),
    )
