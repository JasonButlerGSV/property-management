from datetime import date
from decimal import Decimal, ROUND_HALF_UP

from django.conf import settings
from django.core.paginator import Paginator
from django.db.models import Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import resolve_request_organization
from .models import AutoPayEnrollment, Lease, MaintenanceRequest, Notification, Payment, RentLedgerEntry, Tenant, UserProfile
from .permissions import IsLandlord, IsTenant
from .serializers import (
    AutoPayEnrollmentSerializer,
    MaintenanceCommentSerializer,
    MyLeaseSerializer,
    MyMaintenanceSerializer,
    PaymentHistorySerializer,
)


def _tenant_from_request(request):
    profile = getattr(request.user, "profile", None)
    if not profile or profile.role != UserProfile.ROLE_TENANT:
        return None
    return profile.tenant


def _active_lease_for_tenant(tenant):
    if not tenant:
        return None
    return (
        Lease.objects.filter(tenant=tenant, is_active=True)
        .select_related("unit", "unit__property")
        .order_by("-start_date")
        .first()
    )


def _coerce_int(value, default=None):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _amount_to_str(value):
    return str(Decimal(value).quantize(Decimal("0.00")))


def _next_billing_date(reference, billing_day):
    reference = reference or timezone.now().date()
    billing_day = int(billing_day)
    if billing_day < 1:
        billing_day = 1
    if billing_day > 28:
        billing_day = 28

    if reference.day <= billing_day:
        return date(reference.year, reference.month, billing_day)

    next_month = reference.month + 1
    year = reference.year
    if next_month == 13:
        year += 1
        next_month = 1
    return date(year, next_month, billing_day)


def _append_timeline_event(instance, status, note, actor="system"):
    timeline = list(instance.timeline) if isinstance(instance.timeline, list) else []
    timeline.append(
        {
            "status": (status or "").strip(),
            "note": (note or ""),
            "actor": actor,
            "created_at": timezone.now().isoformat(),
        }
    )
    instance.timeline = timeline


def _tenant_notification_recipient(tenant):
    if not tenant:
        return None
    profile = UserProfile.objects.filter(tenant=tenant).select_related("user").first()
    return profile.user if profile else None


def _notify_user(recipient, organization, title, message, link=""):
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


def _get_stripe_client():
    try:
        import stripe
    except ImportError as exc:
        raise ValidationError("Stripe dependency is not installed.") from exc
    stripe.api_key = settings.STRIPE_SECRET_KEY
    return stripe


def _get_or_create_enrollment(tenant, lease):
    defaults = {
        "lease": lease,
        "organization": lease.organization if lease else None,
        "amount": lease.monthly_rent if lease else Decimal("0.00"),
    }
    enrollment, _created = AutoPayEnrollment.objects.get_or_create(tenant=tenant, defaults=defaults)
    changed = False
    if enrollment.lease_id != getattr(lease, "id", None):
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


def _ensure_stripe_customer(tenant, enrollment):
    stripe = _get_stripe_client()
    customer_id = (enrollment.stripe_customer_id or "").strip()
    if customer_id:
        try:
            stripe.Customer.retrieve(customer_id)
            return customer_id
        except Exception:
            customer_id = ""

    payload = {
        "name": f"{tenant.first_name or ''} {tenant.last_name or ''}".strip() or None,
        "email": tenant.email,
    }
    payload = {key: value for key, value in payload.items() if value}
    customer = stripe.Customer.create(**payload)
    enrollment.stripe_customer_id = customer.id
    enrollment.save(update_fields=["stripe_customer_id"])
    return customer.id


class MyLeaseView(APIView):
    permission_classes = [IsAuthenticated, IsTenant]

    def get(self, request):
        tenant = _tenant_from_request(request)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )

        lease = _active_lease_for_tenant(tenant)
        if not lease:
            return Response(
                {
                    "has_lease": False,
                    "message": "No active lease found.",
                }
            )

        payload = MyLeaseSerializer(lease).data
        payload["has_lease"] = True
        return Response(payload)


class MyPaymentsView(APIView):
    permission_classes = [IsAuthenticated, IsTenant]
    pagination_class = None

    def get(self, request):
        tenant = _tenant_from_request(request)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )

        page = _coerce_int(request.query_params.get("page"), 1) or 1
        page_size = _coerce_int(request.query_params.get("page_size"), 20) or 20
        if page_size < 1:
            page_size = 20
        if page_size > 100:
            page_size = 100

        year = _coerce_int(request.query_params.get("year"), None)
        if not year:
            year = timezone.now().year

        queryset = (
            Payment.objects.filter(lease__tenant=tenant)
            .select_related("lease", "lease__tenant", "lease__unit")
            .order_by("-payment_date", "-created_at")
        )
        if year:
            queryset = queryset.filter(payment_date__year=year)

        paginator = Paginator(queryset, page_size)
        page_obj = paginator.get_page(page)
        serialized_payments = PaymentHistorySerializer(page_obj.object_list, many=True).data

        summary_scope = queryset
        if year:
            summary_scope = summary_scope.filter(payment_date__year=year)
        paid_ytd = (
            summary_scope.filter(status=Payment.STATUS_COMPLETED).aggregate(total=Sum("amount")).get("total")
            or Decimal("0.00")
        )
        total_all_time = (
            Payment.objects.filter(lease__tenant=tenant, status=Payment.STATUS_COMPLETED).aggregate(total=Sum("amount")).get(
                "total"
            )
            or Decimal("0.00")
        )

        active_lease = _active_lease_for_tenant(tenant)
        current_balance = Decimal("0.00")
        if active_lease:
            latest_entry = (
                RentLedgerEntry.objects.filter(lease=active_lease)
                .order_by("-date", "-created_at", "-id")
                .first()
            )
            if latest_entry:
                current_balance = latest_entry.balance

        next_due_date = None
        if active_lease:
            autopay = AutoPayEnrollment.objects.filter(
                tenant=tenant,
                organization=active_lease.organization,
                is_active=True,
            ).first()
            if autopay and autopay.next_charge_date:
                next_due_date = autopay.next_charge_date
            else:
                next_due_date = _next_billing_date(timezone.now().date(), min(28, active_lease.start_date.day))

        summary = {
            "total_paid_ytd": _amount_to_str(paid_ytd),
            "total_paid_all_time": _amount_to_str(total_all_time),
            "current_balance": _amount_to_str(current_balance),
            "next_due_date": str(next_due_date) if next_due_date else None,
            "next_due_amount": _amount_to_str(active_lease.monthly_rent) if active_lease else _amount_to_str(Decimal("0.00")),
        }

        return Response(
            {
                "count": paginator.count,
                "results": serialized_payments,
                "summary": summary,
                "page": page_obj.number,
                "page_size": page_size,
                "num_pages": paginator.num_pages,
            }
        )


class PaymentReceiptView(APIView):
    permission_classes = [IsAuthenticated, IsTenant]

    def get(self, request, pk):
        tenant = _tenant_from_request(request)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )
        payment = get_object_or_404(
            Payment.objects.select_related("lease", "lease__unit", "lease__unit__property"),
            id=pk,
            lease__tenant=tenant,
        )
        payment_method = payment.payment_method.replace("_", " ").title()
        if payment.notes:
            payment_method = payment.notes
        try:
            from .receipt_generator import generate_payment_receipt_pdf
        except ImportError:
            return Response(
                {"detail": "Receipt generation is unavailable: reportlab dependency is missing."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        pdf = generate_payment_receipt_pdf(
            payment,
            extra={
                "confirmation_number": payment.stripe_payment_intent_id,
                "payment_method": payment_method,
            },
        )
        response = HttpResponse(pdf, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="payment_receipt_{payment.id}.pdf"'
        return response


class MyMaintenanceView(APIView):
    permission_classes = [IsAuthenticated, IsTenant]

    def get(self, request):
        tenant = _tenant_from_request(request)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )

        queryset = (
            MaintenanceRequest.objects.filter(tenant=tenant)
            .select_related("unit", "unit__property")
            .order_by("-created_at")
        )
        status_filter = (request.query_params.get("status") or "").strip().lower()
        if status_filter:
            queryset = queryset.filter(status=status_filter)

        serialized = MyMaintenanceSerializer(queryset, many=True).data
        return Response({"results": serialized})

    def post(self, request):
        tenant = _tenant_from_request(request)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )
        active_lease = _active_lease_for_tenant(tenant)
        if not active_lease or not active_lease.unit_id:
            return Response(
                {"detail": "An active lease with a unit is required to submit a maintenance requests."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        title = str(request.data.get("title", "")).strip()
        description = str(request.data.get("description", "")).strip()
        category = (request.data.get("category") or "general").strip() or "general"
        priority = (request.data.get("priority") or MaintenanceRequest.PRIORITY_MEDIUM).strip() or MaintenanceRequest.PRIORITY_MEDIUM

        if not title or not description:
            return Response({"detail": "title and description are required."}, status=status.HTTP_400_BAD_REQUEST)

        org = resolve_request_organization(request)
        request_obj = MaintenanceRequest.objects.create(
            tenant=tenant,
            organization=org,
            unit=active_lease.unit,
            category=category,
            priority=priority,
            status=MaintenanceRequest.STATUS_SUBMITTED,
            title=title,
            description=description,
        )
        _append_timeline_event(request_obj, status="submitted", note="Request submitted", actor="tenant")
        request_obj.save(update_fields=["timeline", "updated_at"])

        landlord_user = None
        if org and org.owner_id:
            landlord_user = org.owner
        _notify_user(
            landlord_user,
            org,
            "New Maintenance Request",
            f"{tenant.first_name or tenant.email} submitted: {request_obj.title}",
            link=f"/maintenance/{request_obj.id}",
        )

        return Response(MyMaintenanceSerializer(request_obj).data, status=status.HTTP_201_CREATED)


class MyMaintenanceDetailView(APIView):
    permission_classes = [IsAuthenticated, IsTenant]

    def get(self, request, pk):
        tenant = _tenant_from_request(request)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )
        request_obj = get_object_or_404(
            MaintenanceRequest.objects.select_related("unit", "unit__property"),
            id=pk,
            tenant=tenant,
        )
        return Response(MyMaintenanceSerializer(request_obj).data)


class MaintenanceCommentView(APIView):
    permission_classes = [IsAuthenticated, IsTenant]

    def post(self, request, pk):
        tenant = _tenant_from_request(request)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )
        serializer = MaintenanceCommentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        request_obj = get_object_or_404(
            MaintenanceRequest.objects.select_related("unit", "unit__property", "organization"),
            id=pk,
            tenant=tenant,
        )
        if request_obj.status in {"completed", "cancelled"}:
            return Response(
                {"detail": "Cannot comment on completed requests."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        comment = serializer.validated_data["comment"]
        _append_timeline_event(
            request_obj,
            status="comment",
            note=comment,
            actor="tenant",
        )
        request_obj.save(update_fields=["timeline", "updated_at"])

        _notify_user(
            request_obj.organization.owner if request_obj.organization else None,
            request_obj.organization,
            "Maintenance Request Comment",
            f"{tenant.first_name or tenant.email} added a comment to {request_obj.title}",
            link=f"/maintenance/{request_obj.id}",
        )

        return Response(MyMaintenanceSerializer(request_obj).data)


class AutoPayStatusView(APIView):
    permission_classes = [IsAuthenticated, IsTenant]

    def get(self, request):
        tenant = _tenant_from_request(request)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )
        enrollment = AutoPayEnrollment.objects.filter(tenant=tenant).select_related("lease").first()
        if not enrollment:
            return Response({"enrolled": False})
        payload = AutoPayEnrollmentSerializer(enrollment).data
        payload["enrolled"] = True
        return Response(payload)


class AutoPaySetupIntentView(APIView):
    permission_classes = [IsAuthenticated, IsTenant]

    def post(self, request):
        tenant = _tenant_from_request(request)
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
        if not resolve_request_organization(request):
            return Response(
                {"detail": "Organization context missing."},
                status=status.HTTP_403_FORBIDDEN,
            )

        stripe = _get_stripe_client()
        enrollment = _get_or_create_enrollment(tenant, lease)
        customer_id = _ensure_stripe_customer(tenant, enrollment)
        setup_intent = stripe.SetupIntent.create(
            customer=customer_id,
            usage="off_session",
            payment_method_types=["card"],
        )
        return Response({"client_secret": setup_intent.client_secret})


class AutoPayEnrollView(APIView):
    permission_classes = [IsAuthenticated, IsTenant]

    def post(self, request):
        tenant = _tenant_from_request(request)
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
        org = resolve_request_organization(request)
        if not org:
            return Response(
                {"detail": "Organization context missing."},
                status=status.HTTP_403_FORBIDDEN,
            )

        billing_day = _coerce_int(request.data.get("billing_day"), None)
        payment_method_id = (request.data.get("payment_method_id") or "").strip()
        if billing_day is None or not payment_method_id:
            return Response(
                {"detail": "payment_method_id and billing_day are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not 1 <= billing_day <= 28:
            return Response(
                {"detail": "billing_day must be between 1 and 28."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        stripe = _get_stripe_client()
        enrollment = _get_or_create_enrollment(tenant, lease)
        customer_id = _ensure_stripe_customer(tenant, enrollment)

        try:
            payment_method = stripe.PaymentMethod.retrieve(payment_method_id)
            stripe.PaymentMethod.attach(payment_method_id, customer=customer_id)
            stripe.Customer.modify(
                customer_id,
                invoice_settings={"default_payment_method": payment_method_id},
            )
        except Exception as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        card = payment_method.card or {}
        enrollment.stripe_payment_method_id = payment_method_id
        enrollment.payment_method_last4 = str(card.get("last4") or "")
        enrollment.payment_method_brand = str(card.get("brand") or "").lower()
        enrollment.billing_day = billing_day
        enrollment.amount = lease.monthly_rent
        enrollment.is_active = True
        enrollment.consecutive_failures = 0
        enrollment.last_charge_status = ""
        enrollment.next_charge_date = _next_billing_date(timezone.now().date(), billing_day)
        enrollment.save(
            update_fields=[
                "stripe_customer_id",
                "stripe_payment_method_id",
                "payment_method_last4",
                "payment_method_brand",
                "billing_day",
                "amount",
                "is_active",
                "consecutive_failures",
                "last_charge_status",
                "next_charge_date",
                "updated_at",
            ]
        )

        payload = AutoPayEnrollmentSerializer(enrollment).data
        payload["enrolled"] = True
        return Response(payload, status=status.HTTP_201_CREATED)


class AutoPayCancelView(APIView):
    permission_classes = [IsAuthenticated, IsTenant]

    def post(self, request):
        tenant = _tenant_from_request(request)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )
        enrollment = AutoPayEnrollment.objects.filter(tenant=tenant).first()
        if not enrollment:
            return Response({"detail": "Auto-pay enrollment not found."}, status=status.HTTP_404_NOT_FOUND)
        enrollment.is_active = False
        enrollment.save(update_fields=["is_active", "updated_at"])
        return Response({"enrolled": False})


class AutoPayUpdateView(APIView):
    permission_classes = [IsAuthenticated, IsTenant]

    def patch(self, request):
        tenant = _tenant_from_request(request)
        if not tenant:
            return Response(
                {"detail": "Tenant profile not found."},
                status=status.HTTP_403_FORBIDDEN,
            )
        enrollment = AutoPayEnrollment.objects.filter(tenant=tenant).first()
        if not enrollment:
            return Response({"detail": "Auto-pay enrollment not found."}, status=status.HTTP_404_NOT_FOUND)

        billing_day = _coerce_int(request.data.get("billing_day"), None)
        if billing_day is None:
            return Response({"detail": "billing_day is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not 1 <= billing_day <= 28:
            return Response(
                {"detail": "billing_day must be between 1 and 28."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        enrollment.billing_day = billing_day
        enrollment.next_charge_date = _next_billing_date(timezone.now().date(), billing_day)
        enrollment.save(update_fields=["billing_day", "next_charge_date", "updated_at"])

        payload = AutoPayEnrollmentSerializer(enrollment).data
        payload["enrolled"] = True
        return Response(payload)


class AutoPayEnrollmentsView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_403_FORBIDDEN,
            )
        include_inactive = (request.query_params.get("include_inactive") or "").lower() in {"1", "true", "yes"}
        queryset = AutoPayEnrollment.objects.filter(organization=organization).select_related("tenant", "lease", "organization")
        if not include_inactive:
            queryset = queryset.filter(is_active=True)
        queryset = queryset.order_by("-created_at")
        serializer = AutoPayEnrollmentSerializer(queryset, many=True).data
        return Response(serializer)
