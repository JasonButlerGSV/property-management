from datetime import date
from decimal import Decimal
import logging

from django.conf import settings
from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.db import IntegrityError
from django.db import transaction as db_transaction
from django.db.models import Q
from django.utils import timezone

from properties.payment_posting import post_payment
from properties.models import AutoPayEnrollment, Notification, Payment, UserProfile


logger = logging.getLogger(__name__)


def _coerce_int(value, default=None):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _next_billing_date(reference, billing_day):
    billing_day = max(1, min(28, _coerce_int(billing_day, 1)))
    if not reference:
        reference = timezone.now().date()
    if reference.day <= billing_day:
        return reference.replace(day=billing_day)
    next_month = reference.month + 1
    year = reference.year
    if next_month == 13:
        year += 1
        next_month = 1
    return date(year, next_month, billing_day)


def _tenant_user(tenant):
    if not tenant:
        return None
    profile = UserProfile.objects.filter(tenant=tenant).select_related("user").first()
    return profile.user if profile else None


def _notify_user(organization, recipient, title, message, link=""):
    if not recipient:
        return
    Notification.objects.create(
        recipient=recipient,
        organization=organization,
        title=title,
        message=message,
        notification_type=Notification.TYPE_GENERAL,
        link=link,
    )


class Command(BaseCommand):
    help = "Process tenant auto-pay enrollments that are due."

    def _build_payment_payload(self, enrollment):
        amount = enrollment.amount or Decimal("0.00")
        cents = int((Decimal(amount) * Decimal("100")).quantize(Decimal("1")))
        return cents, amount

    def _safe_stripe(self):
        try:
            import stripe
        except ImportError as exc:
            raise RuntimeError("Stripe dependency is not installed.") from exc

        stripe.api_key = settings.STRIPE_SECRET_KEY
        return stripe

    def _payment_description(self, enrollment):
        if enrollment.lease_id:
            return f"Rent auto-pay for lease {enrollment.lease_id}"
        return "Rent auto-pay"

    def _find_landlord_user(self, organization):
        if not organization:
            return None
        owner = getattr(organization, "owner", None)
        return owner if isinstance(owner, User) else None

    def _mark_failed(self, enrollment, message):
        enrollment.last_charge_status = "failed"
        enrollment.consecutive_failures = _coerce_int(enrollment.consecutive_failures, 0) + 1
        if enrollment.consecutive_failures >= 3:
            enrollment.is_active = False
        enrollment.save(update_fields=["last_charge_status", "consecutive_failures", "is_active", "updated_at"])

        organization = enrollment.organization
        tenant = enrollment.tenant
        tenant_user = _tenant_user(tenant)
        landlord_user = self._find_landlord_user(organization)

        _notify_user(
            organization=organization,
            recipient=tenant_user,
            title="Auto-Pay Payment Failed",
            message=message,
        )
        if landlord_user:
            _notify_user(
                organization=organization,
                recipient=landlord_user,
                title="Auto-Pay Payment Failed",
                message=message,
            )

        if tenant and landlord_user and landlord_user.email:
            self.stdout.write(
                self.style.WARNING(
                    f"Auto-pay failed for tenant {tenant.id} ({tenant.email})"
                )
            )
        elif tenant:
            self.stdout.write(self.style.WARNING(f"Auto-pay failed for tenant {tenant.id}"))

    def _create_success_payment(self, enrollment):
        if not enrollment.lease_id or not enrollment.organization_id:
            raise ValueError("Auto-pay enrollment is missing lease or organization.")

        cents, amount = self._build_payment_payload(enrollment)
        return Payment.objects.create(
            lease=enrollment.lease,
            organization=enrollment.organization,
            amount=amount,
            payment_date=timezone.now().date(),
            payment_method=Payment.PAYMENT_METHOD_CREDIT_CARD,
            status=Payment.STATUS_COMPLETED,
            notes=f"Auto-pay ({enrollment.payment_method_brand.title()} ****{enrollment.payment_method_last4})",
            stripe_payment_intent_id="",
        )

    def _charge(self, stripe, enrollment):
        if not enrollment.stripe_customer_id or not enrollment.stripe_payment_method_id:
            raise ValueError("Missing payment method details for auto-pay.")

        cents, _ = self._build_payment_payload(enrollment)
        payment_intent = stripe.PaymentIntent.create(
            amount=cents,
            currency="usd",
            customer=enrollment.stripe_customer_id,
            payment_method=enrollment.stripe_payment_method_id,
            confirm=True,
            off_session=True,
            description=self._payment_description(enrollment),
            metadata={
                "tenant_id": str(enrollment.tenant_id or ""),
                "lease_id": str(enrollment.lease_id or ""),
                "enrollment_id": str(enrollment.id),
            },
        )
        return payment_intent

    def _get_due_enrollments(self):
        today = timezone.localdate()
        return (
            AutoPayEnrollment.objects.filter(
                is_active=True,
                next_charge_date__lte=today,
                organization__isnull=False,
                lease__isnull=False,
                tenant__isnull=False,
            )
            .select_related("lease", "tenant", "organization", "lease__unit", "lease__unit__property")
            .order_by("next_charge_date", "id")
        )

    def _update_success(self, enrollment):
        charge_date = enrollment.next_charge_date or timezone.now().date()
        enrollment.last_charge_date = charge_date
        enrollment.last_charge_status = "succeeded"
        enrollment.consecutive_failures = 0
        enrollment.next_charge_date = _next_billing_date(charge_date, enrollment.billing_day)
        enrollment.save(
            update_fields=[
                "last_charge_date",
                "last_charge_status",
                "consecutive_failures",
                "next_charge_date",
                "updated_at",
            ]
        )

        organization = enrollment.organization
        tenant_user = _tenant_user(enrollment.tenant)
        landlord_user = self._find_landlord_user(organization)
        message = (
            f"Your auto-pay of ${enrollment.amount} for lease {enrollment.lease_id} was processed successfully."
        )
        _notify_user(
            organization=organization,
            recipient=tenant_user,
            title="Auto-Pay Successful",
            message=message,
        )
        if landlord_user:
            _notify_user(
                organization=organization,
                recipient=landlord_user,
                title="Auto-Pay Processed",
                message=f"{enrollment.tenant} has completed auto-pay of ${enrollment.amount}.",
            )

    def handle(self, *args, **options):
        try:
            stripe = self._safe_stripe()
        except RuntimeError as exc:
            self.stdout.write(self.style.ERROR(str(exc)))
            return

        enrollments = list(self._get_due_enrollments())
        if not enrollments:
            self.stdout.write(self.style.SUCCESS("No active auto-pay enrollments due today."))
            return

        processed = 0
        succeeded = 0
        failed = 0

        for enrollment in enrollments:
            processed += 1
            try:
                with db_transaction.atomic():
                    payment_intent = self._charge(stripe, enrollment)
            except Exception as exc:
                failed += 1
                self._mark_failed(enrollment, f"Your auto-pay failed: {exc}")
                logger.exception(
                    "Auto-pay failed for enrollment=%s, tenant=%s",
                    enrollment.id,
                    enrollment.tenant_id,
                )
                continue

            if not payment_intent or payment_intent.status != "succeeded":
                failed += 1
                self._mark_failed(
                    enrollment,
                    f"Auto-pay pending or failed for lease {enrollment.lease_id}. Please update your payment method.",
                )
                continue

            try:
                with db_transaction.atomic():
                    payment = self._create_success_payment(enrollment)
                    payment.stripe_payment_intent_id = payment_intent.id
                    payment.save(update_fields=["stripe_payment_intent_id"])
                    post_payment(payment, skip_if_posted=True)
                    self._update_success(enrollment)
                succeeded += 1
            except IntegrityError as exc:
                failed += 1
                self._mark_failed(
                    enrollment,
                    f"Auto-pay charge succeeded but could not record payment for lease {enrollment.lease_id}.",
                )
                logger.exception(
                    "Failed to persist auto-pay payment for enrollment=%s: %s",
                    enrollment.id,
                    exc,
                )
            except Exception as exc:
                failed += 1
                self._mark_failed(
                    enrollment,
                    f"Auto-pay charge succeeded but could not finalize your lease charge: {exc}",
                )
                logger.exception(
                    "Unexpected error while finalizing auto-pay enrollment=%s: %s",
                    enrollment.id,
                    exc,
                )

        self.stdout.write(
            self.style.SUCCESS(
                f"Auto-pay processing complete. processed={processed}, succeeded={succeeded}, failed={failed}"
            )
        )
