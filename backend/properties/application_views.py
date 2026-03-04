from datetime import date, datetime, timedelta
from decimal import Decimal
import json
import logging
import uuid

logger = logging.getLogger(__name__)

from django.conf import settings
from django.contrib.auth.models import User
from django.core.mail import send_mail
from django.db import transaction as db_transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError, PermissionDenied
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import (
    OrganizationQuerySetMixin,
    resolve_request_organization,
)
from .models import (
    Lead,
    LeadActivity,
    Lease,
    Organization,
    Property,
    RentalApplication,
    ScreeningRequest,
    Tenant,
    Unit,
    UserProfile,
)
from .permissions import (
    IsLandlord,
    IsManagerOrAbove,
)
from .serializers import (
    RentalApplicationSerializer,
    RentalApplicationPublicSerializer,
    ScreeningRequestSerializer,
    TenantConsentSerializer,
    LeadDetailSerializer,
)
from .emails import (
    send_application_received,
    send_application_status_update,
    send_screening_consent_request,
)
from .email_utils import (
    get_org_sender_from_identity,
)


class PublicListingApplicationView(APIView):
    permission_classes = [AllowAny]

    def post(self, request, slug):
        unit = (
            Unit.objects.select_related("property")
            .filter(is_listed=True, listing_slug=slug)
            .first()
        )
        if not unit:
            return Response(
                {"detail": "Listing not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        payload = request.data.copy()
        if hasattr(payload, "dict"):
            payload = payload.dict()

        payload.pop("unit", None)
        payload.pop("unit_id", None)
        payload.pop("tenant", None)
        payload["listing_slug"] = slug
        serializer = RentalApplicationPublicSerializer(data=payload)
        serializer.is_valid(raise_exception=True)

        references = serializer.validated_data.get("references", [])
        if not isinstance(references, list):
            return Response(
                {"references": "References must be a list."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(references) > 3:
            return Response(
                {"references": "A maximum of 3 references is allowed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        for index, entry in enumerate(references):
            if not isinstance(entry, dict):
                return Response(
                    {
                        "references": f"Reference #{index + 1} must be an object with name, phone, and relationship.",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if not entry.get("name") or not entry.get("phone") or not entry.get("relationship"):
                return Response(
                    {
                        "references": f"Reference #{index + 1} requires name, phone, and relationship.",
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

        application = RentalApplication.objects.create(
            unit=unit,
            organization=unit.organization,
            listing_slug=slug,
            status=RentalApplication.STATUS_SUBMITTED,
            first_name=serializer.validated_data["first_name"],
            last_name=serializer.validated_data["last_name"],
            email=serializer.validated_data["email"],
            phone=serializer.validated_data["phone"],
            date_of_birth=serializer.validated_data["date_of_birth"],
            ssn_last4=(serializer.validated_data.get("ssn_last4") or "").strip(),
            current_address=serializer.validated_data["current_address"],
            current_city=serializer.validated_data["current_city"],
            current_state=serializer.validated_data["current_state"],
            current_zip=serializer.validated_data["current_zip"],
            current_landlord_name=serializer.validated_data.get("current_landlord_name") or "",
            current_landlord_phone=serializer.validated_data.get("current_landlord_phone") or "",
            current_rent=serializer.validated_data.get("current_rent"),
            reason_for_moving=serializer.validated_data.get("reason_for_moving") or "",
            employer_name=serializer.validated_data.get("employer_name") or "",
            employer_phone=serializer.validated_data.get("employer_phone") or "",
            job_title=serializer.validated_data.get("job_title") or "",
            monthly_income=serializer.validated_data.get("monthly_income"),
            employment_length=serializer.validated_data.get("employment_length") or "",
            num_occupants=serializer.validated_data.get("num_occupants") or 1,
            has_pets=bool(serializer.validated_data.get("has_pets")),
            pet_description=serializer.validated_data.get("pet_description") or "",
            has_been_evicted=bool(serializer.validated_data.get("has_been_evicted")),
            has_criminal_history=bool(serializer.validated_data.get("has_criminal_history")),
            additional_notes=serializer.validated_data.get("additional_notes") or "",
            references=references,
            consent_background_check=bool(serializer.validated_data["consent_background_check"]),
            consent_credit_check=bool(serializer.validated_data["consent_credit_check"]),
            electronic_signature=serializer.validated_data["electronic_signature"],
            signature_date=timezone.now(),
        )
        try:
            send_application_received(
                applicant_email=application.email,
                applicant_name=f"{application.first_name} {application.last_name}".strip(),
                property_name=unit.property.name if unit.property else "",
                unit_number=unit.unit_number,
                organization=unit.organization if unit else None,
            )
        except Exception:
            logger.exception("Failed to send application received email for application=%s", application.id)

        return Response(
            {
                "application_id": application.id,
                "reference_number": f"RA-{application.id:06d}",
                "status": application.status,
                "message": "Application submitted successfully.",
            },
            status=status.HTTP_201_CREATED,
        )



class RentalApplicationViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = RentalApplication.objects.select_related("unit", "reviewed_by")
    serializer_class = RentalApplicationSerializer
    permission_classes = [IsLandlord]
    http_method_names = ["get", "patch", "head", "options", "post"]

    def get_queryset(self):
        queryset = super().get_queryset()
        status_filter = self.request.query_params.get("status")
        unit_id = self.request.query_params.get("unit")
        ordering = self.request.query_params.get("ordering")
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        if unit_id:
            queryset = queryset.filter(unit_id=unit_id)
        if ordering in {"created_at", "-created_at", "unit_id", "-unit_id"}:
            queryset = queryset.order_by(ordering)
        return queryset

    def partial_update(self, request, *args, **kwargs):
        application = self.get_object()
        old_status = application.status
        status_value = request.data.get("status")
        if status_value and status_value not in {
            RentalApplication.STATUS_SUBMITTED,
            RentalApplication.STATUS_UNDER_REVIEW,
            RentalApplication.STATUS_APPROVED,
            RentalApplication.STATUS_DENIED,
            RentalApplication.STATUS_WITHDRAWN,
        }:
            return Response(
                {"status": "Invalid status value."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        update_fields = []
        if status_value is not None:
            application.status = status_value
            update_fields.append("status")
        if "review_notes" in request.data:
            application.review_notes = (request.data.get("review_notes") or "").strip()
            update_fields.append("review_notes")
        if update_fields:
            application.reviewed_by = request.user
            update_fields.append("reviewed_by")
            application.updated_at = timezone.now()
            update_fields.append("updated_at")
            application.save(update_fields=update_fields)

        if status_value and status_value != old_status:
            unit = application.unit
            property_name = unit.property.name if unit and unit.property else "your property"
            unit_number = unit.unit_number if unit else "N/A"
            try:
                send_application_status_update(
                    applicant_email=application.email,
                    applicant_name=f"{application.first_name} {application.last_name}".strip(),
                    property_name=f"{property_name} Unit {unit_number}",
                    status=status_value,
                    organization=application.organization,
                )
            except Exception:
                logger.exception(
                    "Failed to send status update email for application=%s",
                    application.id,
                )

        serializer = self.get_serializer(application)
        return Response(serializer.data)

    @action(detail=True, methods=["post"], url_path="approve")
    def approve(self, request, pk=None):
        application = self.get_object()
        tenant = Tenant.objects.filter(
            email__iexact=application.email,
            organization=application.organization,
        ).first()
        if not tenant:
            tenant = Tenant.objects.create(
                organization=application.organization,
                first_name=application.first_name,
                last_name=application.last_name,
                email=application.email,
                phone=application.phone,
                date_of_birth=application.date_of_birth,
            )

        application.status = RentalApplication.STATUS_APPROVED
        application.reviewed_by = request.user
        application.review_notes = (request.data.get("review_notes") or application.review_notes or "").strip()
        application.save(update_fields=["status", "reviewed_by", "review_notes", "updated_at"])
        try:
            unit = application.unit
            property_name = unit.property.name if unit and unit.property else ""
            unit_number = unit.unit_number if unit else ""
            send_application_status_update(
                applicant_email=application.email,
                applicant_name=f"{application.first_name} {application.last_name}".strip(),
                property_name=f"{property_name} Unit {unit_number}" if property_name else unit_number,
                status=application.status,
                organization=application.organization,
            )
        except Exception:
            logger.exception("Failed to send application status email for application=%s", application.id)

        screening = ScreeningRequest.objects.create(
            tenant=tenant,
            requested_by=request.user,
            organization=application.organization,
            status=ScreeningRequest.STATUS_PENDING,
            consent_status=ScreeningRequest.CONSENT_PENDING,
            tenant_email=application.email,
        )

        return Response(
            {
                "detail": "Application approved.",
                "application": RentalApplicationSerializer(application).data,
                "tenant_id": tenant.id,
                "screening_id": screening.id,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="run-screening")
    def run_screening(self, request, pk=None):
        application = self.get_object()
        if application.status not in {
            RentalApplication.STATUS_APPROVED,
            RentalApplication.STATUS_SUBMITTED,
            RentalApplication.STATUS_UNDER_REVIEW,
        }:
            return Response(
                {"detail": "Only submitted, under review, or approved applications can run screening."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        tenant = Tenant.objects.filter(
            email__iexact=application.email,
            organization=application.organization,
        ).first()
        if not tenant:
            tenant = Tenant.objects.create(
                organization=application.organization,
                first_name=application.first_name,
                last_name=application.last_name,
                email=application.email,
                phone=application.phone,
                date_of_birth=application.date_of_birth,
            )

        existing = ScreeningRequest.objects.filter(application=application).first()
        if existing:
            if application.status == "submitted":
                application.status = "under_review"
                application.save(update_fields=["status"])
            return Response(
                {
                    "detail": "Screening already exists for this application.",
                    "screening_id": existing.id,
                    "screening": ScreeningRequestSerializer(existing).data,
                    "application": RentalApplicationSerializer(application).data,
                },
                status=status.HTTP_200_OK,
            )

        screening = ScreeningRequest.objects.create(
            tenant=tenant,
            requested_by=request.user,
            organization=application.organization,
            application=application,
            consent_token=uuid.uuid4().hex,
            status=ScreeningRequest.STATUS_PENDING,
            consent_status=ScreeningRequest.CONSENT_PENDING,
            tenant_email=application.email,
        )
        if application.status == "submitted":
            application.status = "under_review"
            application.save(update_fields=["status"])
        return Response(
            {
                "detail": "Screening created.",
                "screening_id": screening.id,
                "screening": ScreeningRequestSerializer(screening).data,
                "application": RentalApplicationSerializer(application).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], url_path="deny")
    def deny(self, request, pk=None):
        application = self.get_object()
        application.status = RentalApplication.STATUS_DENIED
        application.reviewed_by = request.user
        application.review_notes = (request.data.get("review_notes") or application.review_notes or "").strip()
        application.save(update_fields=["status", "reviewed_by", "review_notes", "updated_at"])
        try:
            unit = application.unit
            property_name = unit.property.name if unit and unit.property else ""
            unit_number = unit.unit_number if unit else ""
            send_application_status_update(
                applicant_email=application.email,
                applicant_name=f"{application.first_name} {application.last_name}".strip(),
                property_name=f"{property_name} Unit {unit_number}" if property_name else unit_number,
                status=application.status,
                organization=application.organization,
            )
        except Exception:
            logger.exception("Failed to send application status email for application=%s", application.id)
        return Response(
            {
                "detail": "Application denied.",
                "application": RentalApplicationSerializer(application).data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="create-lease")
    def create_lease(self, request, pk=None):
        application = self.get_object()
        if application.status != RentalApplication.STATUS_APPROVED:
            return Response(
                {"detail": "Only approved applications can create a lease."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        tenant = Tenant.objects.filter(
            email__iexact=application.email,
            organization=application.organization,
        ).first()
        if not tenant:
            tenant = Tenant.objects.create(
                organization=application.organization,
                first_name=application.first_name,
                last_name=application.last_name,
                email=application.email,
                phone=application.phone,
                date_of_birth=application.date_of_birth,
            )

        existing_lease = Lease.objects.filter(application=application).first()
        if existing_lease:
            return Response(
                {
                    "detail": "A lease already exists for this application.",
                    "lease": LeaseSerializer(existing_lease).data,
                },
                status=status.HTTP_200_OK,
            )

        today = date.today()
        start_month = today.month + 1
        start_year = today.year
        if start_month == 13:
            start_month = 1
            start_year += 1
        start_date = date(start_year, start_month, 1)
        end_date = date(start_year + 1, start_month, 1)

        deposit = (
            application.unit.rent_amount
            if application.unit and application.unit.rent_amount is not None
            else None
        )

        lease = Lease.objects.create(
            unit=application.unit,
            tenant=tenant,
            organization=application.organization,
            application=application,
            start_date=start_date,
            end_date=end_date,
            monthly_rent=application.unit.rent_amount,
            security_deposit=deposit,
            is_active=True,
            signature_status=Lease.SIGNATURE_DRAFT,
        )

        application.status = "lease_created"
        updated_fields = ["status"]
        if hasattr(application, "lease_id"):
            application.lease_id = lease.id
            updated_fields.append("lease_id")
        application.save(update_fields=updated_fields)

        return Response(
            {"detail": "Lease created.", "lease": LeaseSerializer(lease).data},
            status=status.HTTP_201_CREATED,
        )



class ScreeningRequestViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = ScreeningRequest.objects.select_related("tenant", "requested_by")
    serializer_class = ScreeningRequestSerializer
    http_method_names = ["get", "post", "head", "options", "patch", "put"]

    def get_permissions(self):
        landlord_only_actions = {
            "create",
            "update",
            "partial_update",
            "destroy",
            "run_screening",
            "send_consent",
        }
        if self.action in landlord_only_actions:
            return [IsLandlord()]
        return [IsAuthenticated()]

    def get_queryset(self):
        queryset = super().get_queryset()
        profile = getattr(self.request.user, "profile", None)
        if profile and profile.role == UserProfile.ROLE_TENANT:
            if not profile.tenant_id:
                return queryset.none()
            return queryset.filter(tenant_id=profile.tenant_id)
        return queryset

    def create(self, request, *args, **kwargs):
        organization = resolve_request_organization(self.request)
        if not organization:
            if request.user.is_authenticated:
                logger.warning(
                    "Creating screening request without organization context. user=%s",
                    request.user.id,
                )
                organization = None
            else:
                return Response(
                    {"detail": "No organization assigned to this user."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        tenant_id = request.data.get("tenant")
        if not tenant_id:
            return Response(
                {"tenant": "Tenant is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            tenant = Tenant.objects.get(
                id=tenant_id,
                organization=organization,
            )
        except Tenant.DoesNotExist:
            return Response(
                {"tenant": "Tenant not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        consent_token = uuid.uuid4().hex
        while ScreeningRequest.objects.filter(consent_token=consent_token).exists():
            consent_token = uuid.uuid4().hex

        screening = ScreeningRequest.objects.create(
            tenant=tenant,
            requested_by=request.user,
            organization=organization,
            status=ScreeningRequest.STATUS_PENDING,
            consent_status=ScreeningRequest.CONSENT_PENDING,
            consent_token=consent_token,
            tenant_email=(request.data.get("tenant_email") or tenant.email or "").strip(),
            notes=(request.data.get("notes") or "").strip(),
        )
        return Response(self.get_serializer(screening).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="send-consent")
    def send_consent(self, request, pk=None):
        screening = self.get_object()
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_403_FORBIDDEN,
            )
        token = screening.consent_token
        if not token:
            token = uuid.uuid4().hex
            while ScreeningRequest.objects.filter(consent_token=token).exists():
                token = uuid.uuid4().hex
            screening.consent_token = token
            screening.save(update_fields=["consent_token", "updated_at"])

        link = f"/screening/consent/{token}"
        property_name = ""
        if screening.tenant and screening.tenant.id:
            latest_lease = (
                Lease.objects.filter(
                    tenant=screening.tenant, is_active=True, organization=organization
                )
                .select_related("unit__property")
                .order_by("-start_date", "-created_at")
                .first()
            )
            if latest_lease and latest_lease.unit and latest_lease.unit.property:
                property_name = latest_lease.unit.property.name
        if not property_name and screening.tenant:
            property_name = f"Tenant {screening.tenant.first_name} {screening.tenant.last_name}".strip()

        try:
            send_screening_consent_request(
                tenant_email=screening.tenant_email or screening.tenant.email,
                tenant_name=f"{screening.tenant.first_name} {screening.tenant.last_name}".strip(),
                property_name=property_name,
                landlord_name=(
                    request.user.get_full_name() or request.user.username
                ),
                consent_link=link,
                organization=organization,
            )
        except Exception:
            logger.exception("Failed to send screening consent email for screening=%s", screening.id)
        print(f"Screening consent link for request #{screening.id}: {link}")
        return Response(
            {"consent_link": link, "consent_token": token},
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="run-screening")
    def run_screening(self, request, pk=None):
        screening = self.get_object()
        if screening.consent_status != ScreeningRequest.CONSENT_CONSENTED:
            return Response(
                {"detail": "Tenant consent is required before running screening."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        screening.status = ScreeningRequest.STATUS_PROCESSING
        screening.save(update_fields=["status", "updated_at"])

        credit_score = random.randint(550, 800)
        if credit_score >= 740:
            credit_rating = ScreeningRequest.CREDIT_RATING_EXCELLENT
        elif credit_score >= 670:
            credit_rating = ScreeningRequest.CREDIT_RATING_GOOD
        elif credit_score >= 580:
            credit_rating = ScreeningRequest.CREDIT_RATING_FAIR
        else:
            credit_rating = ScreeningRequest.CREDIT_RATING_POOR

        background_check = random.choices(
            [
                ScreeningRequest.BACKGROUND_CLEAR,
                ScreeningRequest.BACKGROUND_REVIEW_NEEDED,
                ScreeningRequest.BACKGROUND_FLAGGED,
            ],
            weights=[0.7, 0.2, 0.1],
            k=1,
        )[0]
        eviction_history = random.choices(
            [
                ScreeningRequest.EVICTION_NONE_FOUND,
                ScreeningRequest.EVICTION_RECORDS_FOUND,
            ],
            weights=[0.84, 0.16],
            k=1,
        )[0]
        income_verified = random.choices([True, False], weights=[0.88, 0.12], k=1)[0]
        monthly_income = Decimal(random.randint(2800, 12500))

        if (
            credit_score > 670
            and background_check == ScreeningRequest.BACKGROUND_CLEAR
            and eviction_history == ScreeningRequest.EVICTION_NONE_FOUND
        ):
            recommendation = ScreeningRequest.RECOMMENDATION_APPROVED
        elif (
            credit_score < 580
            or eviction_history == ScreeningRequest.EVICTION_RECORDS_FOUND
        ):
            recommendation = ScreeningRequest.RECOMMENDATION_DENIED
        else:
            recommendation = ScreeningRequest.RECOMMENDATION_CONDITIONAL

        screening.status = ScreeningRequest.STATUS_COMPLETED
        screening.credit_score = credit_score
        screening.credit_rating = credit_rating
        screening.background_check = background_check
        screening.eviction_history = eviction_history
        screening.income_verified = income_verified
        screening.monthly_income = monthly_income
        screening.recommendation = recommendation
        screening.notes = (
            "Automated screening simulation completed. "
            f"Recommendation: {recommendation.replace('_', ' ')}."
        )
        screening.report_data = {
            "provider": "mock_screening_engine",
            "run_timestamp": timezone.now().isoformat(),
            "credit_score": credit_score,
            "credit_rating": credit_rating,
            "background_check": background_check,
            "eviction_history": eviction_history,
            "income_verified": income_verified,
            "monthly_income": str(monthly_income),
            "recommendation": recommendation,
        }
        screening.save()
        return Response(self.get_serializer(screening).data)


class ScreeningConsentPublicView(APIView):
    permission_classes = [AllowAny]

    def _landlord_name(self, screening):
        return screening.requested_by.get_full_name() or screening.requested_by.username

    def _property_name(self, screening):
        latest_lease = (
            Lease.objects.filter(tenant=screening.tenant, is_active=True)
            .select_related("unit__property")
            .order_by("-start_date", "-created_at")
            .first()
        )
        if latest_lease and latest_lease.unit and latest_lease.unit.property:
            return latest_lease.unit.property.name
        return ""

    def get(self, request, token):
        screening = ScreeningRequest.objects.filter(
            consent_token=token,
            consent_status=ScreeningRequest.CONSENT_PENDING,
        ).select_related("tenant", "requested_by").first()

        if not screening:
            return Response(
                {"detail": "Consent link not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(
            {
                "screening_id": screening.id,
                "tenant_name": f"{screening.tenant.first_name} {screening.tenant.last_name}".strip(),
                "property_name": self._property_name(screening),
                "landlord_name": self._landlord_name(screening),
                "consent_status": screening.consent_status,
            }
        )

    def post(self, request, token):
        screening = ScreeningRequest.objects.filter(
            consent_token=token,
            consent_status=ScreeningRequest.CONSENT_PENDING,
        ).select_related("tenant", "requested_by").first()

        if not screening:
            return Response(
                {"detail": "Consent link not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        consent = request.data.get("consent")
        if consent is None:
            return Response(
                {"consent": "consent is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if isinstance(consent, str):
            consent = consent.lower() in {"true", "1", "yes", "y"}
        if not isinstance(consent, bool):
            return Response(
                {"consent": "consent must be a boolean."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if consent:
            serializer = TenantConsentSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)
            screening.tenant_ssn_last4 = serializer.validated_data.get("ssn_last4")
            screening.tenant_dob = serializer.validated_data.get("date_of_birth")
            screening.consent_status = ScreeningRequest.CONSENT_CONSENTED
        else:
            screening.consent_status = ScreeningRequest.CONSENT_DECLINED
            screening.tenant_ssn_last4 = None
            screening.tenant_dob = None

        screening.consent_date = timezone.now()
        screening.save(
            update_fields=[
                "tenant_ssn_last4",
                "tenant_dob",
                "consent_status",
                "consent_date",
                "updated_at",
            ]
        )
        return Response(
            {
                "screening_id": screening.id,
                "consent_status": screening.consent_status,
                "consent_date": screening.consent_date,
            },
            status=status.HTTP_200_OK,
        )


class LeadSendEmailView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk=None):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned to this user."},
                status=status.HTTP_404_NOT_FOUND,
            )

        lead = Lead.objects.filter(pk=pk, organization=organization).first()
        if not lead:
            return Response(
                {"detail": "Lead not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        subject = (request.data.get("subject") or "").strip()
        body = (request.data.get("body") or "").strip()
        if not subject or not body:
            return Response(
                {"error": "Subject and body are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not lead.email:
            return Response(
                {"error": "Lead has no email address."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = request.user
        from_name = (f"{user.first_name} {user.last_name}".strip() or user.username)
        organization_name = organization.name if organization else ""
        from_email = get_org_sender_from_identity(
            organization,
            fallback=getattr(settings, "DEFAULT_FROM_EMAIL", ""),
        )

        html_body = (
            '<div style="font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, sans-serif; '
            'max-width: 600px; margin: 0 auto;">'
            f"<div style=\"padding: 20px;\">{body.replace(chr(10), '<br>')}</div>"
            '<div style="padding: 15px 20px; border-top: 1px solid #e5e7eb; color: #6b7280; '
            f'font-size: 13px;"><p style="margin: 0;">{from_name}</p>'
            + (f'<p style="margin: 4px 0 0;">{organization_name}</p>' if organization_name else "")
            + "</div></div>"
        )

        now = timezone.now()
        try:
            send_mail(
                subject=subject,
                message=body,
                from_email=from_email,
                recipient_list=[lead.email],
                html_message=html_body,
                fail_silently=False,
            )
        except Exception as exc:
            return Response(
                {"error": f"Failed to send email: {exc}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        LeadActivity.objects.create(
            lead=lead,
            activity_type=LeadActivity.ACTIVITY_TYPE_EMAIL_SENT,
            description=f"Email sent: {subject}",
            subject=subject,
            body=body,
            created_by=request.user,
        )

        lead.last_activity_at = now
        lead.last_contacted_at = now
        lead.updated_at = now
        lead.save(update_fields=["last_activity_at", "last_contacted_at", "updated_at"])

        return Response(LeadDetailSerializer(lead).data, status=status.HTTP_200_OK)



