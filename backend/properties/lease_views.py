from datetime import date, datetime, timedelta
from decimal import Decimal
import json
import logging
import uuid

logger = logging.getLogger(__name__)

from django.conf import settings
from django.contrib.auth.models import User
from django.core.mail import send_mail
from django.core.files.base import ContentFile
from django.db import transaction as db_transaction
from django.db.models import Q, Sum, F, Max, OuterRef, Exists, Count
from django.db.models.functions import Coalesce
from django.http import FileResponse, HttpResponse
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError, NotFound, PermissionDenied
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import (
    OrganizationQuerySetMixin,
    resolve_request_organization,
)
from .models import (
    AccountingCategory,
    Lease,
    MaintenanceRequest,
    Organization,
    Payment,
    Property,
    RentLedgerEntry,
    SecurityDepositLedger,
    Tenant,
    Unit,
    UserProfile,
    LeaseEscalationRule,
    LeaseRentHistory,
)
from .permissions import (
    IsLandlord,
    IsManagerOrAbove,
    IsNotReadOnly,
    IsTenant,
)
from .lease_escalations import apply_escalation, evaluate_due_escalations, preview_escalation_schedule
from .serializers import (
    LeaseSerializer,
    LeaseEscalationRuleSerializer,
    LeaseRentHistorySerializer,
)
from .signals import recalculate_lease_balances
from .utils import (
    generate_lease_document,
    _build_lease_context,
    render_template_html_to_pdf,
    _normalize_html_document_content,
)
from .emails import (
    send_lease_fully_executed,
    send_lease_signing_request,
    send_lease_signed_confirmation,
)
from .email_utils import (
    send_lease_welcome_email,
)


class LeaseViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Lease.objects.select_related(
        "tenant",
        "unit",
        "unit__property",
        "organization",
        "lease_document",
    ).all()
    serializer_class = LeaseSerializer

    def get_permissions(self):
        if self.action in {"list", "retrieve", "download_document"}:
            return [IsAuthenticated()]
        if self.action in {"request_renewal", "accept_renewal", "decline_renewal"}:
            return [IsAuthenticated(), IsTenant(), IsNotReadOnly()]
        return [IsAuthenticated(), IsManagerOrAbove(), IsNotReadOnly()]

    def get_queryset(self):
        queryset = super().get_queryset()
        profile = getattr(self.request.user, "profile", None)
        if profile and profile.role == UserProfile.ROLE_TENANT:
            if profile.tenant_id:
                queryset = queryset.filter(tenant_id=profile.tenant_id)
            else:
                queryset = queryset.none()
        return queryset

    @staticmethod
    def _add_months(source_date, months):
        month_index = source_date.month - 1 + months
        year = source_date.year + (month_index // 12)
        month = (month_index % 12) + 1
        day = min(source_date.day, monthrange(year, month)[1])
        return date(year, month, day)

    @staticmethod
    def _tenant_user_for_lease(lease):
        profile = (
            UserProfile.objects.select_related("user")
            .filter(tenant_id=lease.tenant_id, role=UserProfile.ROLE_TENANT)
            .first()
        )
        return profile.user if profile else None

    @staticmethod
    def _landlord_users_for_organization(organization):
        if not organization:
            return User.objects.none()
        return User.objects.filter(
            profile__organization=organization,
            profile__role__in=[UserProfile.ROLE_ADMIN, UserProfile.ROLE_MANAGER],
        ).distinct()

    @staticmethod
    def _notify_user(user, organization, title, message, link):
        if not user:
            return
        Notification.objects.create(
            recipient=user,
            organization=organization,
            title=title,
            message=message,
            notification_type=Notification.TYPE_GENERAL,
            link=link or "",
        )

    @staticmethod
    def _send_email(subject, message, recipients, organization=None):
        recipient_list = [email for email in (recipients or []) if email]
        if not recipient_list:
            return
        from_email = get_org_sender_from_identity(
            organization,
            fallback=getattr(settings, "DEFAULT_FROM_EMAIL", None),
        )
        try:
            send_mail(
                subject=subject,
                message=message,
                from_email=from_email,
                recipient_list=recipient_list,
                fail_silently=False,
            )
        except Exception:
            logger.exception("Failed sending renewal email. subject=%s recipients=%s", subject, recipient_list)

    @staticmethod
    def _assert_tenant_owns_lease(request, lease):
        profile = getattr(request.user, "profile", None)
        if not profile or profile.role != UserProfile.ROLE_TENANT:
            raise PermissionDenied("Only tenant users can perform this action.")
        if not profile.tenant_id or profile.tenant_id != lease.tenant_id:
            raise PermissionDenied("You do not have access to this lease.")

    def _resolve_lease(self):
        return self.get_object()

    @action(
        detail=True,
        methods=["get"],
        url_path="document/download",
        permission_classes=[IsAuthenticated],
    )
    def download_document(self, request, pk=None):
        lease = self._resolve_lease()
        user_profile = getattr(request.user, "profile", None)
        if user_profile and user_profile.role == UserProfile.ROLE_TENANT:
            if not user_profile.tenant_id or lease.tenant_id != user_profile.tenant_id:
                raise PermissionDenied("You do not have access to this lease document.")

        if not lease.lease_document_id or not lease.lease_document:
            return Response(
                {"detail": "No lease document is available for this lease."},
                status=status.HTTP_404_NOT_FOUND,
            )

        document = lease.lease_document
        if not document.file:
            return Response(
                {"detail": "Lease document file is missing."},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            file_handle = document.file.open("rb")
        except Exception:
            return Response(
                {"detail": "Unable to read lease document file."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return FileResponse(
            file_handle,
            as_attachment=True,
            filename=document.file.name.rsplit("/", 1)[-1] or f"lease_{lease.id}.html",
        )

    @staticmethod
    def _build_lease_summary(lease):
        content = ""
        if lease.lease_document and lease.lease_document.file:
            try:
                lease.lease_document.file.seek(0)
                content = LeaseViewSet._document_content_to_text(lease.lease_document.file.read())
            except Exception:
                content = ""
        if not content:
            content = LeaseViewSet._document_content_to_text(generate_lease_document(lease))
        return content

    @staticmethod
    def _document_content_to_text(content):
        if content is None:
            return ""
        if isinstance(content, (bytes, bytearray)):
            raw_content = bytes(content)
            if raw_content.startswith(b"%PDF-"):
                return "<p>This lease was generated as a PDF document. Please use the Download/Print option to view the full lease.</p>"
            try:
                return raw_content.decode("utf-8")
            except UnicodeDecodeError:
                return raw_content.decode("cp1252", errors="replace")
        return str(content)

    @staticmethod
    def _document_storage_payload(content):
        if isinstance(content, (bytes, bytearray)):
            return bytes(content), ".pdf", "pdf"
        normalized_content = LeaseViewSet._document_content_to_text(content)
        return normalized_content.encode("utf-8"), ".html", "html"

    @action(
        detail=True,
        methods=["post"],
        url_path="move-out",
        permission_classes=[CanAccessAccounting, IsManagerOrAbove],
    )
    def move_out(self, request, pk=None):
        lease = self._resolve_lease()
        move_out_raw = request.data.get("move_out_date")
        move_out_date = _parse_date_value(move_out_raw)
        if move_out_date is None:
            return Response(
                {"detail": "A valid move_out_date is required. Use YYYY-MM-DD."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            deadline_days = int(request.data.get("deadline_days", 30))
        except (TypeError, ValueError):
            return Response(
                {"deadline_days": "deadline_days must be an integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if deadline_days < 0:
            return Response(
                {"deadline_days": "deadline_days must be zero or greater."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing = SecurityDepositDisposition.objects.filter(
            lease=lease,
            organization=lease.organization,
            status__in=[
                SecurityDepositDisposition.STATUS_DRAFT,
                SecurityDepositDisposition.STATUS_PENDING_APPROVAL,
            ],
        ).order_by("-id").first()
        if existing:
            return Response(
                SecurityDepositDispositionSerializer(existing).data,
                status=status.HTTP_200_OK,
            )

        try:
            disposition = prepare_disposition(
                lease=lease,
                move_out_date=move_out_date,
                deadline_days=deadline_days,
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        serializer = SecurityDepositDispositionSerializer(disposition)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="generate-document")
    def generate_document(self, request, pk=None):
        lease = self._resolve_lease()
        template_id = request.data.get("template_id")
        if template_id:
            try:
                template = DocumentTemplate.objects.get(id=template_id, organization=lease.organization)
            except DocumentTemplate.DoesNotExist:
                return Response({"detail": "Template not found."}, status=status.HTTP_404_NOT_FOUND)
            raw_content = render_document_template_content(
                template.content,
                _build_lease_context(lease),
            )
            raw_content = _normalize_html_document_content(raw_content)
        else:
            raw_content = generate_lease_document(lease)
        # Normalize to str — template may return bytes in various encodings
        content = LeaseViewSet._document_content_to_text(raw_content)
        if not isinstance(content, str):
            content = str(content or "")
        document_bytes = content.encode("utf-8")
        file_ext = ".html"
        file_type = "html"

        if lease.lease_document_id:
            document = lease.lease_document
            document.file.save(
                f"lease_{lease.id}{file_ext}",
                ContentFile(document_bytes),
                save=True,
            )
            document.name = f"Lease Agreement - Lease {lease.id}"
            document.file_size = len(document_bytes)
            document.file_type = file_type
            document.save(update_fields=["name", "file_size", "file_type", "updated_at"])
        else:
            document = Document.objects.create(
                name=f"Lease Agreement - Lease {lease.id}",
                file=ContentFile(document_bytes, name=f"lease_{lease.id}{file_ext}"),
                organization=lease.organization,
                document_type=Document.TYPE_LEASE_AGREEMENT,
                uploaded_by=request.user,
                property=lease.unit.property,
                unit=lease.unit,
                tenant=lease.tenant,
                lease=lease,
                description=f"Generated lease agreement for tenant {lease.tenant}",
                file_size=len(document_bytes),
                file_type=file_type,
            )
            lease.lease_document = document

        lease.signature_status = Lease.SIGNATURE_DRAFT
        lease.save(update_fields=["lease_document", "signature_status", "updated_at"])
        return Response(
            {
                "detail": "Lease document generated.",
                "lease": LeaseSerializer(lease).data,
                "content": content,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["get"], url_path="preview-document")
    def preview_document(self, request, pk=None):
        lease = self._resolve_lease()
        doc = lease.lease_document

        if not doc:
            return Response({"detail": "No document generated yet."}, status=status.HTTP_404_NOT_FOUND)

        content = getattr(doc, "content", "") or ""
        if not content and doc.file:
            try:
                doc.file.seek(0)
                content = self._document_content_to_text(doc.file.read())
            except Exception:
                content = ""
            finally:
                try:
                    doc.file.close()
                except Exception:
                    pass

        if not content:
            return Response({"detail": "Document content is empty."}, status=status.HTTP_404_NOT_FOUND)

        response = HttpResponse(content, content_type="text/html; charset=UTF-8")
        response["Content-Disposition"] = f'inline; filename="lease_{lease.id}_preview.html"'
        return response

    @action(detail=True, methods=["post"], url_path="send-for-signing")
    def send_for_signing(self, request, pk=None):
        lease = self._resolve_lease()

        if not lease.lease_document_id:
            return Response(
                {"detail": "Generate a lease document before sending for signing."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        signing_token = lease.signing_token
        if not signing_token:
            signing_token = uuid.uuid4().hex
            while Lease.objects.filter(signing_token=signing_token).exclude(pk=lease.pk).exists():
                signing_token = uuid.uuid4().hex
            lease.signing_token = signing_token

        lease.signature_status = Lease.SIGNATURE_SENT
        lease.save(update_fields=["signing_token", "signature_status", "updated_at"])

        property_obj = lease.unit.property if lease.unit else None
        property_name = property_obj.name if property_obj else ""
        tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else ""
        signing_link = f"/lease/sign/{lease.signing_token}"
        try:
            send_lease_signing_request(
                tenant_email=(lease.tenant.email if lease.tenant else ""),
                tenant_name=tenant_name,
                property_name=property_name,
                landlord_name=(lease.organization.name if lease.organization else request.user.get_full_name() or request.user.username),
                signing_link=signing_link,
                organization=lease.organization,
            )
        except Exception:
            logger.exception("Failed to send lease signing request for lease=%s", lease.id)

        return Response(
            {
                "detail": "Lease sent for signing.",
                "signing_token": lease.signing_token,
                "signing_link": signing_link,
                "lease": LeaseSerializer(lease).data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="landlord-sign")
    def landlord_sign(self, request, pk=None):
        lease = self._resolve_lease()
        signature = (request.data.get("signature") or "").strip()
        if not signature:
            return Response(
                {"detail": "Signature is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not lease.tenant_signature:
            return Response(
                {"detail": "Tenant must sign first."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if lease.signature_status != Lease.SIGNATURE_TENANT_SIGNED:
            lease.signature_status = Lease.SIGNATURE_TENANT_SIGNED

        lease.landlord_signature = signature
        lease.landlord_signed_date = timezone.now()
        lease.signature_status = Lease.SIGNATURE_SIGNED
        lease.save(
            update_fields=[
                "landlord_signature",
                "landlord_signed_date",
                "signature_status",
                "updated_at",
            ]
        )
        try:
            if lease.signature_status == Lease.SIGNATURE_SIGNED:
                tenant_email = lease.tenant.email if lease.tenant else None
                tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else ""
                property_name = lease.unit.property.name if lease.unit and lease.unit.property else ""
                landlord_email = request.user.email or (lease.organization.owner.email if lease.organization and lease.organization.owner else None)
                landlord_name = lease.organization.name if lease.organization else (request.user.get_full_name() or request.user.username)
                send_lease_fully_executed(
                    tenant_email=tenant_email,
                    tenant_name=tenant_name,
                    property_name=property_name,
                    landlord_email=landlord_email,
                    landlord_name=landlord_name,
                    organization=lease.organization,
                )
        except Exception:
            logger.exception("Failed to send fully executed lease emails for lease=%s", lease.id)
        try:
            send_lease_welcome_email(tenant=lease.tenant, lease=lease, organization=lease.organization)
        except Exception:
            logger.exception("Failed to send lease welcome email for lease=%s", lease.id)
        return Response(
            {
                "detail": "Landlord signature saved.",
                "signature_status": lease.signature_status,
                "landlord_signature": lease.landlord_signature,
                "landlord_signed_date": lease.landlord_signed_date.isoformat(),
                "lease": LeaseSerializer(lease).data,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="request-renewal")
    def request_renewal(self, request, pk=None):
        lease = self._resolve_lease()
        self._assert_tenant_owns_lease(request, lease)

        if not lease.is_active:
            return Response({"detail": "Renewal can only be requested for active leases."}, status=status.HTTP_400_BAD_REQUEST)

        days_remaining = (lease.end_date - timezone.localdate()).days if lease.end_date else None
        if days_remaining is None or days_remaining < 0 or days_remaining > 90:
            return Response(
                {"detail": "Renewal requests are only available within 90 days of lease end."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if lease.renewal_status not in {Lease.RENEWAL_NONE, Lease.RENEWAL_ELIGIBLE, Lease.RENEWAL_DECLINED}:
            return Response(
                {"detail": "A renewal request is already in progress for this lease."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        lease.renewal_status = Lease.RENEWAL_REQUESTED
        lease.renewal_requested_at = timezone.now()
        lease.save(update_fields=["renewal_status", "renewal_requested_at", "updated_at"])

        unit_number = lease.unit.unit_number if lease.unit else ""
        property_name = lease.unit.property.name if lease.unit and lease.unit.property else "Property"
        tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else "Tenant"
        message = f"Tenant {tenant_name} requested lease renewal for Unit {unit_number}."
        for landlord_user in self._landlord_users_for_organization(lease.organization):
            self._notify_user(
                user=landlord_user,
                organization=lease.organization,
                title="Lease renewal requested",
                message=message,
                link="/leases",
            )

        self._send_email(
            subject=f"Renewal request for Unit {unit_number}",
            message=(
                f"{tenant_name} requested a lease renewal for {property_name} Unit {unit_number}. "
                "Review the lease list to send a renewal offer."
            ),
            recipients=[user.email for user in self._landlord_users_for_organization(lease.organization)],
            organization=lease.organization,
        )

        return Response(LeaseSerializer(lease).data, status=status.HTTP_200_OK)


    @action(detail=True, methods=["post"], url_path="offer-renewal")
    def offer_renewal(self, request, pk=None):
        lease = self._resolve_lease()

        try:
            renewal_rent = Decimal(str(request.data.get("renewal_rent")))
        except Exception:
            return Response({"renewal_rent": "A valid renewal_rent is required."}, status=status.HTTP_400_BAD_REQUEST)
        if renewal_rent <= 0:
            return Response({"renewal_rent": "renewal_rent must be greater than 0."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            renewal_term_months = int(request.data.get("renewal_term_months"))
        except Exception:
            return Response(
                {"renewal_term_months": "A valid renewal_term_months is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if renewal_term_months <= 0:
            return Response(
                {"renewal_term_months": "renewal_term_months must be greater than 0."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        renewal_notes = (request.data.get("renewal_notes") or "").strip()
        lease.renewal_status = Lease.RENEWAL_OFFERED
        lease.renewal_rent = renewal_rent
        lease.renewal_term_months = renewal_term_months
        lease.renewal_notes = renewal_notes
        lease.renewal_offered_at = timezone.now()
        lease.save(
            update_fields=[
                "renewal_status",
                "renewal_rent",
                "renewal_term_months",
                "renewal_notes",
                "renewal_offered_at",
                "updated_at",
            ]
        )

        tenant_user = self._tenant_user_for_lease(lease)
        unit_number = lease.unit.unit_number if lease.unit else ""
        property_name = lease.unit.property.name if lease.unit and lease.unit.property else "your property"
        self._notify_user(
            user=tenant_user,
            organization=lease.organization,
            title="Lease renewal offer received",
            message=f"Your landlord has sent a renewal offer for Unit {unit_number}.",
            link="/my-lease",
        )
        if tenant_user and tenant_user.email:
            self._send_email(
                subject=f"Renewal offer for {property_name} Unit {unit_number}",
                message=(
                    f"You received a renewal offer.\n\n"
                    f"New rent: ${renewal_rent:.2f}\n"
                    f"Term: {renewal_term_months} month(s)\n"
                    f"Notes: {renewal_notes or 'N/A'}\n\n"
                    "Sign in to your tenant portal to accept or decline."
                ),
                recipients=[tenant_user.email],
                organization=lease.organization,
            )

        return Response(LeaseSerializer(lease).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="accept-renewal")
    def accept_renewal(self, request, pk=None):
        lease = self._resolve_lease()
        self._assert_tenant_owns_lease(request, lease)

        if lease.renewal_status != Lease.RENEWAL_OFFERED:
            return Response(
                {"detail": "This lease does not have an active renewal offer."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not lease.renewal_rent or not lease.renewal_term_months:
            return Response(
                {"detail": "Renewal terms are incomplete for this lease."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        new_start_date = lease.end_date + timedelta(days=1)
        new_end_date = self._add_months(new_start_date, int(lease.renewal_term_months))

        with db_transaction.atomic():
            new_lease = Lease.objects.create(
                unit=lease.unit,
                tenant=lease.tenant,
                organization=lease.organization,
                start_date=new_start_date,
                end_date=new_end_date,
                monthly_rent=lease.renewal_rent,
                security_deposit=lease.security_deposit,
                signature_status=Lease.SIGNATURE_DRAFT,
                is_active=False,
                parent_lease=lease,
            )
            lease.renewal_status = Lease.RENEWAL_RENEWED
            lease.save(update_fields=["renewal_status", "updated_at"])

        tenant_user = self._tenant_user_for_lease(lease)
        tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else "Tenant"
        unit_number = lease.unit.unit_number if lease.unit else ""
        property_name = lease.unit.property.name if lease.unit and lease.unit.property else "Property"
        for landlord_user in self._landlord_users_for_organization(lease.organization):
            self._notify_user(
                user=landlord_user,
                organization=lease.organization,
                title="Renewal offer accepted",
                message=f"{tenant_name} accepted the renewal offer for Unit {unit_number}.",
                link=f"/leases/{new_lease.id}/edit",
            )
            if landlord_user.email:
                self._send_email(
                    subject=f"Renewal accepted for {property_name} Unit {unit_number}",
                    message=f"{tenant_name} accepted the renewal offer. A new lease draft (ID {new_lease.id}) was created.",
                    recipients=[landlord_user.email],
                    organization=lease.organization,
                )

        self._notify_user(
            user=tenant_user,
            organization=lease.organization,
            title="Renewal accepted",
            message=f"Your renewal was accepted and a new lease draft was created for Unit {unit_number}.",
            link="/my-lease",
        )

        return Response(LeaseSerializer(new_lease).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="decline-renewal")
    def decline_renewal(self, request, pk=None):
        lease = self._resolve_lease()
        self._assert_tenant_owns_lease(request, lease)

        lease.renewal_status = Lease.RENEWAL_DECLINED
        lease.save(update_fields=["renewal_status", "updated_at"])

        tenant_name = f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else "Tenant"
        unit_number = lease.unit.unit_number if lease.unit else ""
        for landlord_user in self._landlord_users_for_organization(lease.organization):
            self._notify_user(
                user=landlord_user,
                organization=lease.organization,
                title="Renewal declined",
                message=f"{tenant_name} declined the renewal offer for Unit {unit_number}.",
                link="/leases",
            )

        return Response(LeaseSerializer(lease).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["get"], url_path="rent-history")
    def rent_history(self, request, pk=None):
        lease = self._resolve_lease()
        history = lease.rent_change_history.all().order_by("-effective_date", "-applied_at")
        serializer = LeaseRentHistorySerializer(history, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class LeaseEscalationRuleViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = LeaseEscalationRule.objects.select_related("lease", "organization").all()
    serializer_class = LeaseEscalationRuleSerializer
    permission_classes = [IsAuthenticated, IsManagerOrAbove, IsNotReadOnly]

    def _resolve_parent_lease(self):
        org = resolve_request_organization(self.request)
        lease_id = self.kwargs.get("lease_pk")
        if not lease_id:
            raise NotFound("Missing lease_id in request path.")
        if not org:
            raise NotFound("Unable to resolve organization context.")

        try:
            return Lease.objects.get(pk=int(lease_id), organization=org)
        except (TypeError, ValueError, Lease.DoesNotExist):
            raise NotFound("Lease not found.")

    def get_queryset(self):
        org = resolve_request_organization(self.request)
        if not org:
            return LeaseEscalationRule.objects.none()

        queryset = LeaseEscalationRule.objects.filter(organization=org).select_related(
            "lease", "organization"
        )
        lease_id = self.kwargs.get("lease_pk")
        if lease_id:
            queryset = queryset.filter(lease_id=lease_id)
        return queryset

    def perform_create(self, serializer):
        lease = self._resolve_parent_lease()
        serializer.save(lease=lease, organization=lease.organization)

    @action(detail=True, methods=["post"], url_path="preview")
    def preview(self, request, pk=None):
        rule = self.get_object()
        try:
            periods = int(request.data.get("periods", 12))
        except (TypeError, ValueError):
            return Response({"periods": "periods must be an integer."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            schedule = preview_escalation_schedule(rule, periods=periods)
        except Exception as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response({"rule_id": rule.id, "schedule": schedule}, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"], url_path="apply")
    def apply(self, request, pk=None):
        rule = self.get_object()
        try:
            history = apply_escalation(rule, applied_by=request.user)
        except Exception as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(LeaseRentHistorySerializer(history).data, status=status.HTTP_200_OK)


class LeaseSigningPublicView(APIView):
    permission_classes = [AllowAny]

    @staticmethod
    def _normalize_lease_content(content):
        if content is None:
            return ""
        if isinstance(content, (bytes, bytearray)):
            raw_content = bytes(content)
            if raw_content.startswith(b"%PDF-"):
                return (
                    "<p>This lease was generated as a PDF document. Please download or print to review the full lease terms.</p>"
                )
            try:
                return raw_content.decode("utf-8")
            except UnicodeDecodeError:
                return raw_content.decode("cp1252", errors="replace")
        return content

    @staticmethod
    def _lease_content(lease):
        if lease.lease_document and lease.lease_document.file:
            try:
                lease.lease_document.file.seek(0)
                content = lease.lease_document.file.read()
                if isinstance(content, (bytes, bytearray)) and bytes(content).startswith(b"%PDF-"):
                    return LeaseSigningPublicView._normalize_lease_content(generate_lease_document(lease))
                return LeaseSigningPublicView._normalize_lease_content(content)
            except Exception:
                pass
        return LeaseSigningPublicView._normalize_lease_content(generate_lease_document(lease))

    @staticmethod
    def _build_payload(lease, content):
        property_obj = lease.unit.property if lease.unit else None
        address_parts = []
        if property_obj:
            if property_obj.address_line1:
                address_parts.append(property_obj.address_line1)
            if property_obj.address_line2:
                address_parts.append(property_obj.address_line2)
            if property_obj.city or property_obj.state or property_obj.zip_code:
                address_parts.append(
                    f"{property_obj.city}, {property_obj.state} {property_obj.zip_code}".strip()
                )
        document_url = ""
        document_file_type = None
        document_name = ""
        try:
            document = lease.lease_document
            if document and document.file:
                try:
                    document_url = document.file.url
                except Exception:
                    document_url = ""
                document_file_type = document.file_type
                document_name = document.file.name.rsplit("/", 1)[-1]
        except Exception:
            pass

        if (
            (not document_file_type or document_file_type == "pdf")
            and isinstance(content, str)
            and content.strip()
            and (content.lstrip().startswith("<") or content.lstrip().startswith("This lease"))
        ):
            document_file_type = "html"
        elif (
            (not document_file_type or document_file_type == "pdf")
            and isinstance(content, (bytes, bytearray))
            and bytes(content).lstrip().startswith(b"<")
        ):
            document_file_type = "html"

        return {
            "id": lease.id,
            "signature_status": lease.signature_status,
            "start_date": lease.start_date,
            "end_date": lease.end_date,
            "monthly_rent": str(lease.monthly_rent),
            "security_deposit": str(lease.security_deposit),
            "tenant_signature": lease.tenant_signature,
            "tenant_signed_date": lease.tenant_signed_date,
            "landlord_signature": lease.landlord_signature,
            "landlord_signed_date": lease.landlord_signed_date,
            "property_name": property_obj.name if property_obj else "",
            "property_address": ", ".join([part.strip() for part in address_parts if part and part.strip()]),
            "unit_number": lease.unit.unit_number if lease.unit else "",
            "landlord_name": lease.organization.name if lease.organization else "Property Management",
            "tenant_name": f"{lease.tenant.first_name} {lease.tenant.last_name}".strip() if lease.tenant else "",
            "document_url": document_url,
            "lease_document_url": document_url,
            "document_file_type": document_file_type,
            "document_name": document_name,
            "content": content,
            "signing_token": lease.signing_token,
            "updated_at": lease.updated_at,
        }

    def get(self, request, token):
        lease = (
            Lease.objects.select_related("tenant", "unit__property", "application", "lease_document", "organization")
            .filter(signing_token=token)
            .first()
        )
        if not lease:
            return Response({"detail": "Lease signing link not found."}, status=status.HTTP_404_NOT_FOUND)

        payload = self._build_payload(lease, self._lease_content(lease))
        return Response(payload, status=status.HTTP_200_OK)

    def post(self, request, token):
        lease = (
            Lease.objects.select_related("tenant", "unit__property", "application", "lease_document", "organization")
            .filter(signing_token=token)
            .first()
        )
        if not lease:
            return Response({"detail": "Lease signing link not found."}, status=status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        agreed = payload.get("agreed")
        if isinstance(agreed, str):
            agreed = agreed.lower() in {"true", "1", "yes", "y"}
        if agreed is None:
            return Response({"agreed": "agreed is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(agreed, bool):
            return Response({"agreed": "agreed must be a boolean."}, status=status.HTTP_400_BAD_REQUEST)

        if lease.signature_status == Lease.SIGNATURE_SIGNED:
            payload = self._build_payload(lease, self._lease_content(lease))
            return Response(
                {
                    "detail": "This lease has already been signed.",
                    **payload,
                },
                status=status.HTTP_200_OK,
            )

        signature = (payload.get("signature") or "").strip()
        if agreed and not signature:
            return Response({"signature": "Signature is required when agreeing."}, status=status.HTTP_400_BAD_REQUEST)

        previous_signature_status = lease.signature_status
        if agreed:
            lease.tenant_signature = signature
            lease.tenant_signed_date = timezone.now()
            lease.signature_status = Lease.SIGNATURE_TENANT_SIGNED
            if lease.landlord_signature and lease.signature_status != Lease.SIGNATURE_DECLINED:
                lease.signature_status = Lease.SIGNATURE_SIGNED
        else:
            lease.signature_status = Lease.SIGNATURE_DECLINED
            lease.tenant_signature = signature
            lease.tenant_signed_date = timezone.now()

        lease.save(update_fields=["tenant_signature", "tenant_signed_date", "signature_status", "updated_at"])
        try:
            tenant_name = (
                f"{lease.tenant.first_name} {lease.tenant.last_name}".strip()
                if lease.tenant
                else ""
            )
            property_name = (
                lease.unit.property.name
                if lease.unit and lease.unit.property
                else ""
            )
            if agreed:
                send_lease_signed_confirmation(
                    tenant_email=lease.tenant.email if lease.tenant else "",
                    tenant_name=tenant_name,
                    property_name=property_name,
                    organization=lease.organization,
                )
            if agreed and lease.landlord_signature and lease.signature_status == Lease.SIGNATURE_SIGNED:
                send_lease_fully_executed(
                    tenant_email=lease.tenant.email if lease.tenant else "",
                    tenant_name=tenant_name,
                    property_name=property_name,
                    landlord_email=(
                        lease.application and lease.application.reviewed_by.email
                        if lease.application and lease.application.reviewed_by
                        else lease.organization.owner.email
                        if lease.organization and lease.organization.owner
                        else None
                    ),
                    landlord_name=(
                        lease.organization.name
                        if lease.organization
                        else "Property Management"
                    ),
                    organization=lease.organization,
                )
        except Exception:
            logger.exception("Failed to send lease notification after tenant signature for lease=%s", lease.id)
        try:
            if (
                previous_signature_status != Lease.SIGNATURE_SIGNED
                and lease.signature_status == Lease.SIGNATURE_SIGNED
            ):
                send_lease_welcome_email(tenant=lease.tenant, lease=lease, organization=lease.organization)
                send_lease_welcome_email(tenant=lease.tenant, lease=lease, organization=lease.organization)
        except Exception:
            logger.exception("Failed to send lease welcome email for lease=%s", lease.id)
        payload["detail"] = "Tenant signature recorded."
        return Response(payload, status=status.HTTP_200_OK)


class LeaseSigningPublicDocumentView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, token):
        lease = (
            Lease.objects.select_related("tenant", "unit__property", "lease_document", "organization")
            .filter(signing_token=token)
            .first()
        )
        if not lease:
            return Response({"detail": "Lease signing link not found."}, status=status.HTTP_404_NOT_FOUND)

        document = lease.lease_document
        if not document or not document.file:
            return Response({"detail": "No document available."}, status=status.HTTP_404_NOT_FOUND)

        file_name = document.file.name.rsplit("/", 1)[-1]
        try:
            document.file.seek(0)
            document_file_content = document.file.read()
        except Exception:
            return Response({"detail": "No document available."}, status=status.HTTP_404_NOT_FOUND)
        finally:
            try:
                document.file.close()
            except Exception:
                pass

        raw_content = bytes(document_file_content) if isinstance(document_file_content, (bytes, bytearray)) else b""
        is_pdf_data = raw_content.startswith(b"%PDF-")
        normalized_content = LeaseSigningPublicView._normalize_lease_content(document_file_content)
        normalized_trimmed = normalized_content.strip().lower() if isinstance(normalized_content, str) else ""
        is_html_like = normalized_trimmed.startswith("<!doctype") or normalized_trimmed.startswith("<html")

        if is_pdf_data and (document.file_type == "pdf" or not is_html_like) and (not file_name or file_name.lower().endswith(".pdf")):
            document_file = document.file.open("rb")
            response = FileResponse(document_file, as_attachment=False)
            response["Content-Disposition"] = f'inline; filename="{file_name or f"lease_{lease.id}.pdf"}"'
            response["Content-Type"] = "application/pdf"
            return response

        html_content = normalized_content
        if not html_content or (document.file_type != "html" and not is_html_like):
            html_content = LeaseSigningPublicView._normalize_lease_content(generate_lease_document(lease))
        if not html_content:
            return Response({"detail": "No document available."}, status=status.HTTP_404_NOT_FOUND)

        if not isinstance(html_content, str):
            html_content = str(html_content or "")

        html_trimmed = html_content.strip()
        if html_trimmed:
            lower_content = html_trimmed.lower()
            if not lower_content.startswith("<!doctype") and not lower_content.startswith("<html"):
                html_content = (
                    "<!DOCTYPE html>\n"
                    "<html><head><meta charset=\"UTF-8\"><title>Lease Agreement</title></head>"
                    f"<body>{html_content}</body></html>"
                )

        download_filename = f"lease_{lease.id}.html"
        response = HttpResponse(html_content, content_type="text/html; charset=UTF-8")
        response["Content-Disposition"] = f'inline; filename="{download_filename}"'
        return response




class BulkLeaseActionView(APIView):
    permission_classes = [IsLandlord]
    ACTION_SEND_RENEWAL_NOTICE = "send_renewal_notice"
    ACTION_GENERATE_DOCUMENTS = "generate_documents"
    ALLOWED_ACTIONS = {ACTION_SEND_RENEWAL_NOTICE, ACTION_GENERATE_DOCUMENTS}

    @staticmethod
    def _normalize_ids(value):
        if not isinstance(value, list) or not value:
            raise ValidationError({"lease_ids": "lease_ids must be a non-empty list."})
        normalized = []
        for item in value:
            try:
                normalized.append(int(item))
            except (TypeError, ValueError):
                raise ValidationError({"lease_ids": "lease_ids must contain valid integer IDs."})
        return normalized

    def _generate_document(self, lease, user):
        raw_content = generate_lease_document(lease)
        encoded, file_ext, file_type = LeaseViewSet._document_storage_payload(raw_content)

        if lease.lease_document_id:
            document = lease.lease_document
            document.file.save(
                f"lease_{lease.id}{file_ext}",
                ContentFile(encoded),
                save=True,
            )
            document.name = f"Lease Agreement - Lease {lease.id}"
            document.file_size = len(encoded)
            document.file_type = file_type
            document.save(update_fields=["name", "file_size", "file_type", "updated_at"])
        else:
            document = Document.objects.create(
                name=f"Lease Agreement - Lease {lease.id}",
                file=ContentFile(encoded, name=f"lease_{lease.id}{file_ext}"),
                organization=lease.organization,
                document_type=Document.TYPE_LEASE_AGREEMENT,
                uploaded_by=user,
                property=lease.unit.property if lease.unit else None,
                unit=lease.unit if lease.unit else None,
                tenant=lease.tenant if lease.tenant else None,
                lease=lease,
                description=(
                    f"Generated lease agreement for tenant {lease.tenant}"
                    if lease.tenant
                    else "Generated lease agreement"
                ),
                file_size=len(encoded),
                file_type=file_type,
            )
            lease.lease_document = document

        lease.signature_status = Lease.SIGNATURE_DRAFT
        lease.save(update_fields=["lease_document", "signature_status", "updated_at"])

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        payload = request.data or {}
        lease_ids = self._normalize_ids(payload.get("lease_ids"))
        action_name = (payload.get("action") or "").strip()
        if action_name not in self.ALLOWED_ACTIONS:
            raise ValidationError(
                {"action": "action must be one of: send_renewal_notice, generate_documents."}
            )

        leases = Lease.objects.filter(
            organization=organization,
            id__in=lease_ids,
        ).select_related("tenant", "unit", "unit__property")

        succeeded = 0
        failed = 0
        skipped_no_email = 0
        details = []

        for lease in leases:
            try:
                if action_name == self.ACTION_SEND_RENEWAL_NOTICE:
                    if not lease.tenant or not (lease.tenant.email or "").strip():
                        skipped_no_email += 1
                        details.append({"lease_id": lease.id, "status": "skipped_no_email"})
                        continue

                    property_name = (
                        lease.unit.property.name
                        if lease.unit and lease.unit.property
                        else "your property"
                    )
                    unit_number = lease.unit.unit_number if lease.unit else ""
                    renewal_subject = f"Lease Renewal Notice - {property_name} {unit_number}".strip()
                    renewal_message = (
                        f"Hello {lease.tenant.first_name or 'Tenant'},\n\n"
                        "This is a reminder that your lease is approaching renewal.\n"
                        f"Current lease end date: {lease.end_date}\n\n"
                        "Please contact management to discuss renewal options."
                    )
                    if send_bulk_tenant_message(
                        tenant=lease.tenant,
                        subject=renewal_subject,
                        message=renewal_message,
                        organization=organization,
                    ):
                        succeeded += 1
                        details.append({"lease_id": lease.id, "status": "sent"})
                    else:
                        failed += 1
                        details.append({"lease_id": lease.id, "status": "failed"})
                    continue

                self._generate_document(lease=lease, user=request.user)
                succeeded += 1
                details.append({"lease_id": lease.id, "status": "generated"})
            except Exception:
                logger.exception(
                    "Failed bulk lease action '%s' for lease=%s",
                    action_name,
                    lease.id,
                )
                failed += 1
                details.append({"lease_id": lease.id, "status": "failed"})

        return Response(
            {
                "action": action_name,
                "processed": leases.count(),
                "succeeded": succeeded,
                "failed": failed,
                "skipped_no_email": skipped_no_email,
                "details": details,
            },
            status=status.HTTP_200_OK,
        )



