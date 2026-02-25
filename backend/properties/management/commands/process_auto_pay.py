from datetime import date, timedelta
from decimal import Decimal
import logging

from django.conf import settings
from django.core.mail import send_mail
from django.core.management.base import BaseCommand
from django.db import transaction as db_transaction
from django.utils import timezone

from properties.email_utils import get_org_sender_from_identity
from properties.emails import send_payment_confirmation
from properties.models import AutoPayEnrollment, Lease, Notification, Payment, Tenant, UserProfile
from properties.payment_posting import post_payment


logger = logging.getLogger(__name__)


def _coerce_day(value, default=1):
    try:
        day = int(value)
    except (TypeError, ValueError):
        day = int(default or 1)
    return max(1, min(28, day))


def _next_charge_date(reference_date, billing_day):
    reference_date = reference_date or timezone.localdate()
    billing_day = _coerce_day(billing_day, 1)
    if reference_date.day <= billing_day:
        return date(reference_date.year, reference_date.month, billing_day)
    month = reference_date.month + 1
    year = reference_date.year
    if month == 13:
        month = 1
        year += 1
    return date(year, month, billing_day)


def _tenant_user(tenant):
    profile = UserProfile.objects.filter(tenant=tenant, role=UserProfile.ROLE_TENANT).select_related("user").first()
    return profile.user if profile else None


def _active_lease_for_tenant(tenant):
    today = timezone.localdate()
    queryset = Lease.objects.filter(tenant=tenant, is_active=True).select_related("organization", "unit", "unit__property")
    current = queryset.filter(start_date__lte=today, end_date__gte=today).order_by("-start_date").first()
    if current:
        return current
    return queryset.order_by("-start_date").first()


def _notify(recipient, organization, title, message, link=""):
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
    help = "Process recurring tenant auto-pay charges."

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Show what would be charged without charging Stripe.",
        )
        parser.add_argument(
            "--tenant-id",
            type=int,
            help="Process a specific tenant id.",
        )

    def _get_or_create_enrollment(self, tenant, lease):
        enrollment, _created = AutoPayEnrollment.objects.get_or_create(
            tenant=tenant,
            defaults={
                "lease": lease,
                "organization": lease.organization if lease else tenant.organization,
                "amount": lease.monthly_rent if lease else Decimal("0.00"),
                "billing_day": _coerce_day(tenant.auto_pay_day, 1),
                "is_active": tenant.auto_pay_enabled,
                "stripe_customer_id": tenant.stripe_customer_id or "",
                "stripe_payment_method_id": tenant.stripe_payment_method_id or "",
            },
        )

        update_fields = []
        if lease and enrollment.lease_id != lease.id:
            enrollment.lease = lease
            update_fields.append("lease")
        if lease and enrollment.organization_id != lease.organization_id:
            enrollment.organization = lease.organization
            update_fields.append("organization")
        if lease and enrollment.amount != lease.monthly_rent:
            enrollment.amount = lease.monthly_rent
            update_fields.append("amount")
        if enrollment.billing_day != _coerce_day(tenant.auto_pay_day, 1):
            enrollment.billing_day = _coerce_day(tenant.auto_pay_day, 1)
            update_fields.append("billing_day")
        if enrollment.is_active != tenant.auto_pay_enabled:
            enrollment.is_active = tenant.auto_pay_enabled
            update_fields.append("is_active")
        if tenant.stripe_customer_id and enrollment.stripe_customer_id != tenant.stripe_customer_id:
            enrollment.stripe_customer_id = tenant.stripe_customer_id
            update_fields.append("stripe_customer_id")
        if tenant.stripe_payment_method_id and enrollment.stripe_payment_method_id != tenant.stripe_payment_method_id:
            enrollment.stripe_payment_method_id = tenant.stripe_payment_method_id
            update_fields.append("stripe_payment_method_id")

        if update_fields:
            enrollment.save(update_fields=[*update_fields, "updated_at"])
        return enrollment

    def _landlord_user(self, organization):
        if organization and organization.owner_id:
            return organization.owner
        return None

    def _send_failure_email(self, tenant, amount, reason, organization=None):
        if not tenant or not tenant.email:
            return
        subject = "Auto-pay failed"
        message = (
            f"We could not process your auto-pay charge of ${amount}.\n\n"
            f"Reason: {reason}\n\n"
            "Please update your payment method or make a manual payment."
        )
        send_mail(
            subject=subject,
            message=message,
            from_email=get_org_sender_from_identity(
                organization=organization or getattr(tenant, "organization", None),
                fallback=getattr(settings, "DEFAULT_FROM_EMAIL", None),
            ),
            recipient_list=[tenant.email],
            fail_silently=False,
        )

    def _record_failure(self, tenant, lease, enrollment, amount, reason, charge_succeeded=False):
        landlord = self._landlord_user(lease.organization if lease else tenant.organization)
        tenant_user = _tenant_user(tenant)
        tenant_name = f"{tenant.first_name or ''} {tenant.last_name or ''}".strip() or tenant.email

        landlord_message = f"Auto-pay failed for {tenant_name}."
        tenant_message = f"Your auto-pay charge of ${amount} failed. Please pay manually or update your card."
        if charge_succeeded:
            landlord_message = f"Auto-pay charge succeeded but posting failed for {tenant_name}."
            tenant_message = "Your card may have been charged, but receipt posting failed. Do not retry payment yet."

        _notify(
            landlord,
            lease.organization if lease else tenant.organization,
            "Auto-pay failed" if not charge_succeeded else "Auto-pay posting issue",
            landlord_message,
            link="/tenants",
        )
        _notify(
            tenant_user,
            lease.organization if lease else tenant.organization,
            "Auto-pay failed" if not charge_succeeded else "Auto-pay posting issue",
            tenant_message,
            link="/pay-rent",
        )
        if not charge_succeeded:
            try:
                self._send_failure_email(
                    tenant=tenant,
                    amount=amount,
                    reason=reason,
                    organization=lease.organization if lease else tenant.organization,
                )
            except Exception:
                logger.exception("Failed sending auto-pay failure email to tenant=%s", tenant.id)

        if enrollment:
            enrollment.last_charge_status = "failed"
            enrollment.consecutive_failures = int(enrollment.consecutive_failures or 0) + 1
            enrollment.next_charge_date = _next_charge_date(timezone.localdate() + timedelta(days=1), tenant.auto_pay_day)
            enrollment.save(
                update_fields=[
                    "last_charge_status",
                    "consecutive_failures",
                    "next_charge_date",
                    "updated_at",
                ]
            )

    def _record_success(self, tenant, lease, enrollment, payment):
        tenant_name = f"{tenant.first_name or ''} {tenant.last_name or ''}".strip() or tenant.email
        landlord = self._landlord_user(lease.organization if lease else tenant.organization)
        tenant_user = _tenant_user(tenant)
        amount_text = f"${Decimal(payment.amount).quantize(Decimal('0.01'))}"

        _notify(
            tenant_user,
            lease.organization,
            "Auto-pay processed",
            f"Auto-pay processed: {amount_text}.",
            link="/pay-rent",
        )
        _notify(
            landlord,
            lease.organization,
            "Auto-pay processed",
            f"Auto-pay processed: {amount_text} for {tenant_name}.",
            link="/payments",
        )

        if enrollment:
            enrollment.last_charge_date = timezone.localdate()
            enrollment.last_charge_status = "succeeded"
            enrollment.consecutive_failures = 0
            enrollment.amount = lease.monthly_rent
            enrollment.next_charge_date = _next_charge_date(timezone.localdate() + timedelta(days=1), tenant.auto_pay_day)
            enrollment.save(
                update_fields=[
                    "last_charge_date",
                    "last_charge_status",
                    "consecutive_failures",
                    "amount",
                    "next_charge_date",
                    "updated_at",
                ]
            )

    def _stripe_client(self):
        try:
            import stripe
        except ImportError as exc:
            raise RuntimeError("Stripe dependency is not installed.") from exc
        stripe.api_key = settings.STRIPE_SECRET_KEY
        return stripe

    def _due_tenants(self, today, tenant_id=None):
        queryset = Tenant.objects.filter(auto_pay_enabled=True).exclude(stripe_payment_method_id="")
        if tenant_id:
            queryset = queryset.filter(id=tenant_id)
        else:
            queryset = queryset.filter(auto_pay_day=today.day)
        return queryset.select_related("organization").order_by("id")

    def _charge(self, stripe, tenant, lease, enrollment):
        customer_id = (tenant.stripe_customer_id or enrollment.stripe_customer_id or "").strip()
        payment_method_id = (tenant.stripe_payment_method_id or enrollment.stripe_payment_method_id or "").strip()
        if not customer_id or not payment_method_id:
            raise ValueError("Missing saved payment method details.")

        amount = Decimal(lease.monthly_rent).quantize(Decimal("0.01"))
        cents = int((amount * Decimal("100")).quantize(Decimal("1")))
        return stripe.PaymentIntent.create(
            amount=cents,
            currency="usd",
            customer=customer_id,
            payment_method=payment_method_id,
            confirm=True,
            off_session=True,
            description=f"Auto-pay rent for lease {lease.id}",
            metadata={
                "tenant_id": str(tenant.id),
                "lease_id": str(lease.id),
                "auto_pay": "true",
            },
        )

    def handle(self, *args, **options):
        dry_run = bool(options.get("dry_run"))
        tenant_id = options.get("tenant_id")
        today = timezone.localdate()

        try:
            stripe = self._stripe_client()
        except RuntimeError as exc:
            self.stdout.write(self.style.ERROR(str(exc)))
            return

        tenants = list(self._due_tenants(today, tenant_id=tenant_id))
        if not tenants:
            self.stdout.write(self.style.SUCCESS("No tenants due for auto-pay."))
            return

        processed = 0
        succeeded = 0
        failed = 0

        for tenant in tenants:
            lease = _active_lease_for_tenant(tenant)
            if not lease:
                failed += 1
                self.stdout.write(self.style.WARNING(f"Skipping tenant {tenant.id}: no active lease found."))
                continue

            enrollment = self._get_or_create_enrollment(tenant, lease)
            amount = Decimal(lease.monthly_rent).quantize(Decimal("0.01"))
            processed += 1

            if dry_run:
                self.stdout.write(
                    self.style.WARNING(
                        f"[dry-run] Would charge tenant={tenant.id} lease={lease.id} amount=${amount}"
                    )
                )
                continue

            try:
                payment_intent = self._charge(stripe, tenant, lease, enrollment)
                if payment_intent.status != "succeeded":
                    raise RuntimeError(f"PaymentIntent status was {payment_intent.status}")
            except Exception as exc:
                failed += 1
                reason = str(exc)
                if "authentication" in reason.lower() or "off_session" in reason.lower():
                    reason = "Card requires authentication. Please make a manual payment this month."
                logger.exception("Auto-pay charge failed for tenant=%s lease=%s", tenant.id, lease.id)
                self._record_failure(tenant, lease, enrollment, amount, reason)
                self.stdout.write(self.style.ERROR(f"Auto-pay failed for tenant={tenant.id}: {reason}"))
                continue

            try:
                with db_transaction.atomic():
                    brand = enrollment.payment_method_brand.upper() if enrollment.payment_method_brand else "CARD"
                    suffix = enrollment.payment_method_last4 or "****"
                    payment = Payment.objects.create(
                        lease=lease,
                        organization=lease.organization,
                        amount=amount,
                        payment_date=today,
                        payment_method=Payment.PAYMENT_METHOD_CREDIT_CARD,
                        status=Payment.STATUS_COMPLETED,
                        stripe_payment_intent_id=payment_intent.id,
                        notes=f"Auto-Pay ({brand} ****{suffix})",
                    )
                    post_payment(payment, skip_if_posted=True)
                succeeded += 1
            except Exception as exc:
                failed += 1
                logger.exception(
                    "Auto-pay charge succeeded but recording failed for tenant=%s lease=%s",
                    tenant.id,
                    lease.id,
                )
                self._record_failure(
                    tenant,
                    lease,
                    enrollment,
                    amount,
                    "Charge succeeded but local payment recording failed.",
                    charge_succeeded=True,
                )
                self.stdout.write(self.style.ERROR(f"Failed to record payment for tenant={tenant.id}: {exc}"))
                continue

            try:
                unit = lease.unit
                property_obj = unit.property if unit else None
                tenant_name = f"{tenant.first_name or ''} {tenant.last_name or ''}".strip() or tenant.email
                send_payment_confirmation(
                    tenant_email=tenant.email or "",
                    tenant_name=tenant_name,
                    amount=payment.amount,
                    property_name=property_obj.name if property_obj else "",
                    unit_number=unit.unit_number if unit else "",
                    confirmation_id=payment.id,
                    organization=lease.organization,
                )
            except Exception:
                logger.exception("Failed sending auto-pay receipt email for payment=%s", payment.id)

            self._record_success(tenant, lease, enrollment, payment)
            self.stdout.write(self.style.SUCCESS(f"Processed auto-pay for tenant={tenant.id}, payment={payment.id}"))

        if dry_run:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Auto-pay dry-run complete. reviewed={processed}, would_process={processed}, failed_prechecks={failed}"
                )
            )
            return

        self.stdout.write(
            self.style.SUCCESS(
                f"Auto-pay processing complete. processed={processed}, succeeded={succeeded}, failed={failed}"
            )
        )
