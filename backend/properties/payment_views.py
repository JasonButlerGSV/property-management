from datetime import date
from decimal import Decimal
import logging

from django.conf import settings
from django.db import transaction as db_transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    AccountingCategory,
    AutoPayEnrollment,
    JournalEntry,
    JournalEntryLine,
    Lease,
    Notification,
    Payment,
    Tenant,
    Transaction,
    UserProfile,
)
from .mixins import resolve_request_organization
from .serializers import PaymentSerializer
from .emails import send_payment_confirmation, send_payment_received_landlord

logger = logging.getLogger(__name__)


def _tenant_for_user(user):
    profile = getattr(user, "profile", None)
    if not profile:
        return None
    if profile.role != UserProfile.ROLE_TENANT:
        return None
    return profile.tenant_id


def _tenant_object_for_user(user):
    profile = getattr(user, "profile", None)
    if not profile or profile.role != UserProfile.ROLE_TENANT:
        return None
    if getattr(profile, "tenant_id", None):
        return getattr(profile, "tenant", None) or Tenant.objects.filter(id=profile.tenant_id).first()
    return None


def _active_lease_for_tenant(tenant):
    if not tenant:
        return None
    today = timezone.localdate()
    queryset = Lease.objects.filter(tenant=tenant, is_active=True).select_related("organization", "unit", "unit__property")
    current = queryset.filter(start_date__lte=today, end_date__gte=today).order_by("-start_date").first()
    if current:
        return current
    return queryset.order_by("-start_date").first()


def _coerce_auto_pay_day(value, default=1):
    try:
        day = int(value)
    except (TypeError, ValueError):
        day = int(default or 1)
    return max(1, min(28, day))


def _next_charge_date(reference_date, auto_pay_day):
    reference_date = reference_date or timezone.localdate()
    auto_pay_day = _coerce_auto_pay_day(auto_pay_day)
    if reference_date.day <= auto_pay_day:
        return date(reference_date.year, reference_date.month, auto_pay_day)
    month = reference_date.month + 1
    year = reference_date.year
    if month == 13:
        month = 1
        year += 1
    return date(year, month, auto_pay_day)


def _notify_landlord(organization, title, message, link="/pay-rent"):
    landlord = organization.owner if organization and organization.owner_id else None
    if not landlord:
        return
    Notification.objects.create(
        recipient=landlord,
        organization=organization,
        title=title,
        message=message,
        notification_type=Notification.TYPE_GENERAL,
        link=link,
    )


def _get_or_create_enrollment(tenant, lease):
    enrollment, _created = AutoPayEnrollment.objects.get_or_create(
        tenant=tenant,
        defaults={
            "lease": lease,
            "organization": lease.organization if lease else None,
            "amount": lease.monthly_rent if lease else Decimal("0.00"),
            "billing_day": _coerce_auto_pay_day(getattr(tenant, "auto_pay_day", 1), 1),
            "is_active": bool(getattr(tenant, "auto_pay_enabled", False)),
        },
    )
    changed = False
    if lease and enrollment.lease_id != lease.id:
        enrollment.lease = lease
        changed = True
    if lease and enrollment.organization_id != lease.organization_id:
        enrollment.organization = lease.organization
        changed = True
    if lease and enrollment.amount != lease.monthly_rent:
        enrollment.amount = lease.monthly_rent
        changed = True
    if changed:
        enrollment.save()
    return enrollment


def _ensure_stripe_customer(stripe, tenant, enrollment):
    customer_id = (tenant.stripe_customer_id or enrollment.stripe_customer_id or "").strip()
    if customer_id:
        try:
            stripe.Customer.retrieve(customer_id)
        except Exception:
            customer_id = ""

    if not customer_id:
        payload = {
            "email": tenant.email,
            "name": f"{tenant.first_name or ''} {tenant.last_name or ''}".strip() or None,
        }
        payload = {key: value for key, value in payload.items() if value}
        customer = stripe.Customer.create(**payload)
        customer_id = customer.id

    update_fields = []
    if tenant.stripe_customer_id != customer_id:
        tenant.stripe_customer_id = customer_id
        update_fields.append("stripe_customer_id")
    if update_fields:
        tenant.save(update_fields=update_fields)

    if enrollment.stripe_customer_id != customer_id:
        enrollment.stripe_customer_id = customer_id
        enrollment.save(update_fields=["stripe_customer_id", "updated_at"])
    return customer_id


def _resolve_chart_account(organization, account_code):
    if not account_code:
        return None

    return (
        AccountingCategory.objects.filter(
            Q(organization=organization) | Q(organization__isnull=True),
            account_code=str(account_code).strip(),
            is_active=True,
        )
        .order_by("organization__isnull", "organization_id")
        .first()
    )


def _get_rent_income_category(organization):
    if organization:
        category = AccountingCategory.objects.filter(
            organization=organization,
            name="Rent Income",
            category_type=AccountingCategory.TYPE_INCOME,
        ).first()
        if category:
            return category

    return AccountingCategory.objects.filter(
        name="Rent Income",
        category_type=AccountingCategory.TYPE_INCOME,
        organization__isnull=True,
    ).first()


def _create_payment_journal_entry(payment, transaction_obj, user):
    if not payment.organization:
        return

    if JournalEntry.objects.filter(source_type="rent_payment", source_id=payment.id).exists():
        return

    cash_account = _resolve_chart_account(payment.organization, "1020")
    income_account = _resolve_chart_account(payment.organization, "4100")
    if not cash_account or not income_account:
        return

    lease = payment.lease
    property_obj = lease.unit.property if lease and lease.unit else None
    unit = lease.unit if lease else None
    tenant = lease.tenant if lease else None

    with db_transaction.atomic():
        journal_entry = JournalEntry.objects.create(
            organization=payment.organization,
            entry_date=payment.payment_date,
            memo=transaction_obj.description or f"Payment for lease {payment.lease_id}",
            status=JournalEntry.STATUS_POSTED,
            source_type="rent_payment",
            source_id=payment.id,
            property=property_obj,
            created_by=user,
            posted_at=timezone.now(),
        )
        JournalEntryLine.objects.bulk_create(
            [
                JournalEntryLine(
                    journal_entry=journal_entry,
                    organization=payment.organization,
                    account=cash_account,
                    debit_amount=payment.amount,
                    credit_amount=Decimal("0.00"),
                    description=transaction_obj.description,
                    property=property_obj,
                    unit=unit,
                    tenant=tenant,
                    lease=lease,
                ),
                JournalEntryLine(
                    journal_entry=journal_entry,
                    organization=payment.organization,
                    account=income_account,
                    debit_amount=Decimal("0.00"),
                    credit_amount=payment.amount,
                    description=transaction_obj.description,
                    property=property_obj,
                    unit=unit,
                    tenant=tenant,
                    lease=lease,
                ),
            ]
        )

    transaction_obj.journal_entry = journal_entry
    transaction_obj.save(update_fields=["journal_entry"])


def _create_payment_transaction(payment, user):
    if not payment.organization or not payment.lease:
        return
    if Transaction.objects.filter(payment=payment).exists():
        return

    category = _get_rent_income_category(payment.organization)
    transaction_obj = Transaction.objects.create(
        organization=payment.organization,
        transaction_type=Transaction.TYPE_INCOME,
        category=category,
        amount=payment.amount,
        date=payment.payment_date,
        description=f"Rent payment for lease {payment.lease_id}",
        property=payment.lease.unit.property if payment.lease.unit else None,
        unit=payment.lease.unit,
        tenant=payment.lease.tenant,
        lease=payment.lease,
        payment=payment,
        created_by=user,
    )

    try:
        _create_payment_journal_entry(payment, transaction_obj, user)
    except Exception:
        logging.getLogger(__name__).exception(
            "Unable to create journal entry for payment=%s", payment.id
        )


class CreatePaymentIntentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            import stripe
        except ImportError:
            return Response(
                {"detail": "Stripe dependency is not installed."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        lease_id = request.data.get("lease_id")
        if not lease_id:
            return Response(
                {"lease_id": "lease_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        payment_method_type = str(request.data.get("payment_method_type") or "card").strip().lower()
        if payment_method_type not in {"card", "us_bank_account"}:
            return Response(
                {"payment_method_type": "Must be 'card' or 'us_bank_account'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization context for this request."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            lease = Lease.objects.get(id=lease_id, organization=organization)
        except Lease.DoesNotExist:
            return Response(
                {"lease_id": "Lease not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        tenant_id = _tenant_for_user(request.user)
        if tenant_id and lease.tenant_id != tenant_id:
            return Response(
                {"detail": "You can only pay for your own lease."},
                status=status.HTTP_403_FORBIDDEN,
            )

        stripe.api_key = settings.STRIPE_SECRET_KEY
        rent_amount = Decimal(lease.monthly_rent).quantize(Decimal("0.01"))
        convenience_fee = Decimal("0.00")

        if not organization.absorb_payment_fees:
            convenience_fee = (
                (rent_amount * organization.convenience_fee_percentage / Decimal("100"))
                + organization.convenience_fee_flat
            ).quantize(Decimal("0.01"))

        total_amount = (rent_amount + convenience_fee).quantize(Decimal("0.01"))
        amount_cents = int((total_amount * 100).quantize(Decimal("1")))
        fee_note = (
            f"Includes ${convenience_fee} convenience fee" if convenience_fee > 0 else None
        )
        payment_data = {
            "amount": amount_cents,
            "currency": "usd",
            "metadata": {
                "lease_id": str(lease.id),
                "tenant_id": str(lease.tenant_id),
                "user_id": str(request.user.id),
                "rental_amount": str(rent_amount),
                "convenience_fee": str(convenience_fee),
                "fee_note": fee_note or "",
                "payment_method_type": payment_method_type,
            },
        }
        if payment_method_type == "us_bank_account":
            payment_data["payment_method_types"] = ["us_bank_account"]
            payment_data["payment_method_options"] = {
                "us_bank_account": {
                    "financial_connections": {
                        "permissions": ["payment_method"],
                    }
                }
            }
        else:
            payment_data["payment_method_types"] = ["card"]

        if organization.stripe_connect_account_id:
            payment_data["transfer_data"] = {"destination": organization.stripe_connect_account_id}

        try:
            intent = stripe.PaymentIntent.create(**payment_data)
        except stripe.error.StripeError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "client_secret": intent.client_secret,
                "payment_intent_id": intent.id,
                "amount": float(rent_amount),
                "convenience_fee": float(convenience_fee),
                "total": float(total_amount),
                "fee_note": fee_note,
                "currency": "usd",
                "payment_method_type": payment_method_type,
            }
        )


class ConfirmStripePaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        try:
            import stripe
        except ImportError:
            return Response(
                {"detail": "Stripe dependency is not installed."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        lease_id = request.data.get("lease_id")
        payment_intent_id = request.data.get("payment_intent_id")
        if not lease_id or not payment_intent_id:
            return Response(
                {"detail": "lease_id and payment_intent_id are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization context for this request."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            lease = Lease.objects.get(id=lease_id, organization=organization)
        except Lease.DoesNotExist:
            return Response(
                {"lease_id": "Lease not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        tenant_id = _tenant_for_user(request.user)
        if tenant_id and lease.tenant_id != tenant_id:
            return Response(
                {"detail": "You can only confirm your own lease payment."},
                status=status.HTTP_403_FORBIDDEN,
            )

        existing_payment = Payment.objects.filter(
            stripe_payment_intent_id=payment_intent_id,
            organization=organization,
        ).first()
        if existing_payment:
            _create_payment_transaction(existing_payment, request.user)
            return Response(PaymentSerializer(existing_payment).data)

        stripe.api_key = settings.STRIPE_SECRET_KEY
        try:
            intent = stripe.PaymentIntent.retrieve(payment_intent_id)
        except stripe.error.StripeError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if intent.status != "succeeded":
            return Response(
                {"detail": "Payment has not succeeded yet."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        paid_amount = Decimal(intent.amount_received or intent.amount) / Decimal("100")

        payment_method_types = list(getattr(intent, "payment_method_types", []) or [])
        payment_method = (
            Payment.PAYMENT_METHOD_BANK_TRANSFER
            if "us_bank_account" in payment_method_types
            else Payment.PAYMENT_METHOD_CREDIT_CARD
        )

        payment = Payment.objects.create(
            lease=lease,
            organization=organization,
            amount=paid_amount,
            payment_date=timezone.now().date(),
            payment_method=payment_method,
            status=Payment.STATUS_COMPLETED,
            stripe_payment_intent_id=payment_intent_id,
            notes="Stripe online rent payment",
        )
        _create_payment_transaction(payment, request.user)
        unit = lease.unit
        property_obj = unit.property if unit else None
        tenant_name = (
            f"{lease.tenant.first_name} {lease.tenant.last_name}".strip()
            if lease.tenant
            else "Tenant"
        )
        try:
            send_payment_confirmation(
                tenant_email=lease.tenant.email if lease.tenant else "",
                tenant_name=tenant_name,
                amount=payment.amount,
                property_name=property_obj.name if property_obj else "",
                unit_number=unit.unit_number if unit else "",
                confirmation_id=payment.id,
            )
            organization = payment.organization
            landlord_email = organization.owner.email if organization and organization.owner else None
            landlord_name = organization.name if organization else "Landlord"
            send_payment_received_landlord(
                landlord_email=landlord_email,
                landlord_name=landlord_name,
                tenant_name=tenant_name,
                amount=payment.amount,
                property_name=property_obj.name if property_obj else "",
                unit_number=unit.unit_number if unit else "",
            )
        except Exception:
            logging.getLogger(__name__).exception(
                "Failed to send payment notification emails for payment=%s", payment.id
            )
        return Response(
            PaymentSerializer(payment).data,
            status=status.HTTP_201_CREATED,
        )


class PaymentHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = Payment.objects.select_related(
            "lease",
            "lease__tenant",
            "lease__unit",
            "lease__unit__property",
        ).order_by("-created_at")
        organization = getattr(request, "organization", None)
        if organization:
            queryset = queryset.filter(organization=organization)
        else:
            queryset = queryset.none()
        tenant_id = _tenant_for_user(request.user)
        if tenant_id:
            queryset = queryset.filter(lease__tenant_id=tenant_id)
        serializer = PaymentSerializer(queryset, many=True)
        return Response(serializer.data)


class SetupAutoPayView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        tenant = _tenant_object_for_user(request.user)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )

        lease = _active_lease_for_tenant(tenant)
        if not lease:
            return Response(
                {"detail": "No active lease found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        organization = resolve_request_organization(request) or lease.organization
        if organization and lease.organization_id and lease.organization_id != organization.id:
            return Response(
                {"detail": "Organization mismatch for this tenant lease."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            import stripe
        except ImportError:
            return Response(
                {"detail": "Stripe dependency is not installed."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        stripe.api_key = settings.STRIPE_SECRET_KEY
        enrollment = _get_or_create_enrollment(tenant, lease)

        try:
            customer_id = _ensure_stripe_customer(stripe, tenant, enrollment)
            setup_intent = stripe.SetupIntent.create(
                customer=customer_id,
                usage="off_session",
                payment_method_types=["card"],
            )
        except stripe.error.StripeError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            logger.exception("Failed to initialize auto-pay setup for tenant=%s", tenant.id)
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "client_secret": setup_intent.client_secret,
                "customer_id": customer_id,
            }
        )


class ConfirmAutoPayView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        tenant = _tenant_object_for_user(request.user)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )

        payment_method_id = (request.data.get("payment_method_id") or "").strip()
        if not payment_method_id:
            return Response(
                {"payment_method_id": "payment_method_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        lease = _active_lease_for_tenant(tenant)
        if not lease:
            return Response(
                {"detail": "No active lease found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            auto_pay_day = int(request.data.get("auto_pay_day", tenant.auto_pay_day or 1))
        except (TypeError, ValueError):
            return Response(
                {"auto_pay_day": "auto_pay_day must be an integer between 1 and 28."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if auto_pay_day < 1 or auto_pay_day > 28:
            return Response(
                {"auto_pay_day": "auto_pay_day must be between 1 and 28."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            import stripe
        except ImportError:
            return Response(
                {"detail": "Stripe dependency is not installed."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        stripe.api_key = settings.STRIPE_SECRET_KEY
        enrollment = _get_or_create_enrollment(tenant, lease)

        try:
            customer_id = _ensure_stripe_customer(stripe, tenant, enrollment)
            payment_method = stripe.PaymentMethod.retrieve(payment_method_id)
            if not getattr(payment_method, "customer", None):
                stripe.PaymentMethod.attach(payment_method_id, customer=customer_id)
            elif payment_method.customer != customer_id:
                return Response(
                    {"detail": "This card is attached to a different Stripe customer."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            stripe.Customer.modify(
                customer_id,
                invoice_settings={"default_payment_method": payment_method_id},
            )
        except stripe.error.StripeError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as exc:
            logger.exception("Failed confirming auto-pay for tenant=%s", tenant.id)
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        card = payment_method.card or {}
        brand = str(card.get("brand") or "").lower()
        last4 = str(card.get("last4") or "")
        now = timezone.now()

        tenant.stripe_payment_method_id = payment_method_id
        tenant.auto_pay_enabled = True
        tenant.auto_pay_day = auto_pay_day
        tenant.auto_pay_enrolled_at = now
        tenant.save(
            update_fields=[
                "stripe_customer_id",
                "stripe_payment_method_id",
                "auto_pay_enabled",
                "auto_pay_day",
                "auto_pay_enrolled_at",
                "updated_at",
            ]
        )

        enrollment.stripe_customer_id = tenant.stripe_customer_id
        enrollment.stripe_payment_method_id = payment_method_id
        enrollment.payment_method_last4 = last4
        enrollment.payment_method_brand = brand
        enrollment.billing_day = auto_pay_day
        enrollment.amount = lease.monthly_rent
        enrollment.is_active = True
        enrollment.last_charge_status = ""
        enrollment.consecutive_failures = 0
        enrollment.next_charge_date = _next_charge_date(timezone.localdate(), auto_pay_day)
        enrollment.save(
            update_fields=[
                "stripe_customer_id",
                "stripe_payment_method_id",
                "payment_method_last4",
                "payment_method_brand",
                "billing_day",
                "amount",
                "is_active",
                "last_charge_status",
                "consecutive_failures",
                "next_charge_date",
                "updated_at",
            ]
        )

        tenant_name = f"{tenant.first_name or ''} {tenant.last_name or ''}".strip() or tenant.email
        _notify_landlord(
            lease.organization,
            "Auto-pay enrolled",
            f"Tenant {tenant_name} enrolled in auto-pay.",
            link="/tenants",
        )

        return Response(
            {
                "status": "enrolled",
                "last4": last4,
                "brand": brand,
            }
        )


class CancelAutoPayView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        tenant = _tenant_object_for_user(request.user)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )

        lease = _active_lease_for_tenant(tenant)
        enrollment = AutoPayEnrollment.objects.filter(tenant=tenant).first()

        if tenant.stripe_payment_method_id:
            try:
                import stripe

                stripe.api_key = settings.STRIPE_SECRET_KEY
                payment_method = stripe.PaymentMethod.retrieve(tenant.stripe_payment_method_id)
                if getattr(payment_method, "customer", None):
                    stripe.PaymentMethod.detach(tenant.stripe_payment_method_id)
            except Exception:
                logger.exception("Unable to detach payment method during auto-pay cancel for tenant=%s", tenant.id)

        tenant.auto_pay_enabled = False
        tenant.stripe_payment_method_id = ""
        tenant.save(update_fields=["auto_pay_enabled", "stripe_payment_method_id", "updated_at"])

        if enrollment:
            enrollment.is_active = False
            enrollment.last_charge_status = "cancelled"
            enrollment.save(update_fields=["is_active", "last_charge_status", "updated_at"])

        tenant_name = f"{tenant.first_name or ''} {tenant.last_name or ''}".strip() or tenant.email
        organization = lease.organization if lease else (enrollment.organization if enrollment else tenant.organization)
        _notify_landlord(
            organization,
            "Auto-pay cancelled",
            f"Tenant {tenant_name} cancelled auto-pay.",
            link="/tenants",
        )

        return Response({"status": "cancelled"})


class AutoPayStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        tenant = _tenant_object_for_user(request.user)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )

        lease = _active_lease_for_tenant(tenant)
        enrollment = AutoPayEnrollment.objects.filter(tenant=tenant).select_related("lease").first()

        brand = ""
        last4 = ""
        if enrollment:
            brand = enrollment.payment_method_brand or ""
            last4 = enrollment.payment_method_last4 or ""

        auto_pay_day = _coerce_auto_pay_day(getattr(tenant, "auto_pay_day", None), 1)
        monthly_amount = Decimal(lease.monthly_rent if lease else "0.00").quantize(Decimal("0.01"))
        enrolled = bool(tenant.auto_pay_enabled and tenant.stripe_payment_method_id)
        next_charge = None
        if enrolled:
            if enrollment and enrollment.next_charge_date:
                next_charge = enrollment.next_charge_date
            else:
                next_charge = _next_charge_date(timezone.localdate(), auto_pay_day)

        return Response(
            {
                "enrolled": enrolled,
                "last4": last4,
                "brand": brand,
                "auto_pay_day": auto_pay_day,
                "monthly_amount": float(monthly_amount),
                "next_charge_date": str(next_charge) if next_charge else None,
            }
        )
