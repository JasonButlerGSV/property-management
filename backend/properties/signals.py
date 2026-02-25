from decimal import Decimal
from django.contrib.auth.models import User
from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import Payment, RentLedgerEntry, UserProfile
from .payment_posting import post_payment


import logging


logger = logging.getLogger(__name__)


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


@receiver(post_save, sender=Payment)
def create_ledger_entry_for_completed_payment(sender, instance, created, **kwargs):
    if instance.status != Payment.STATUS_COMPLETED:
        return

    try:
        post_payment(instance, skip_if_posted=True)
    except Exception:
        logger.exception("Failed to post completed payment id=%s", instance.id)
