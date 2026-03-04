from decimal import Decimal
import json
import logging

logger = logging.getLogger(__name__)

from django.conf import settings
from django.contrib.auth.models import User
from django.db.models import Q
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import (
    OrganizationQuerySetMixin,
    resolve_request_organization,
)
from .models import (
    Document,
    DocumentTemplate,
    Lease,
    Organization,
    Property,
    Tenant,
    Unit,
    UserProfile,
)
from .permissions import (
    IsLandlord,
    IsManagerOrAbove,
)
from .serializers import (
    DocumentSerializer,
    DocumentTemplateSerializer,
)
from .utils import (
    extract_template_placeholders,
    render_document_template_content,
    render_template_html_to_pdf,
    seed_default_templates,
)


_TEMPLATE_TYPE_TO_DOCUMENT_TYPE = {
    DocumentTemplate.TYPE_MOVE_IN_CHECKLIST: Document.TYPE_INSPECTION_REPORT,
    DocumentTemplate.TYPE_NOTICE_TO_VACATE: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_RENT_INCREASE_NOTICE: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_LATE_RENT_NOTICE: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_LEASE_VIOLATION_NOTICE: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_MAINTENANCE_ENTRY_NOTICE: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_WELCOME_LETTER: Document.TYPE_OTHER,
    DocumentTemplate.TYPE_SECURITY_DEPOSIT_RETURN: Document.TYPE_NOTICE,
    DocumentTemplate.TYPE_PET_AGREEMENT: Document.TYPE_LEASE_AGREEMENT,
    DocumentTemplate.TYPE_CUSTOM: Document.TYPE_OTHER,
}


def _ensure_default_document_templates(organization):
    if not organization:
        return
    try:
        seed_default_templates(organization)
    except Exception:
        logger.exception(
            "Failed to seed default document templates for organization=%s",
            organization.id,
        )


def _template_document_type(template_type):
    return _TEMPLATE_TYPE_TO_DOCUMENT_TYPE.get(template_type, Document.TYPE_OTHER)



def _build_property_address(property_obj):
    if not property_obj:
        return ""
    parts = [
        property_obj.address_line1 or "",
        property_obj.address_line2 or "",
    ]
    city_state_zip = ", ".join(
        [part for part in [property_obj.city, property_obj.state, property_obj.zip_code] if part]
    ).strip()
    if city_state_zip:
        parts.append(city_state_zip)
    return ", ".join([part for part in parts if part]).strip()


def _resolve_landlord_name(request, organization):
    user = getattr(request, "user", None)
    if user and user.is_authenticated:
        full_name = f"{user.first_name or ''} {user.last_name or ''}".strip()
        if full_name:
            return full_name
        if user.username:
            return user.username

    owner = getattr(organization, "owner", None)
    if owner:
        owner_name = f"{owner.first_name or ''} {owner.last_name or ''}".strip()
        if owner_name:
            return owner_name
        if owner.username:
            return owner.username
    return "Property Manager"


def _build_template_context(request, organization, lease=None, tenant=None, extra_fields=None):
    unit = None
    property_obj = None
    if lease:
        unit = lease.unit
        property_obj = lease.unit.property if lease.unit else None
        tenant = tenant or lease.tenant

    tenant_first_name = getattr(tenant, "first_name", "") if tenant else ""
    tenant_last_name = getattr(tenant, "last_name", "") if tenant else ""
    tenant_name = f"{tenant_first_name} {tenant_last_name}".strip()
    tenant_name = tenant_name or "Tenant"

    landlord_email = ""
    if getattr(request, "user", None) and request.user.is_authenticated:
        landlord_email = request.user.email or ""
    if not landlord_email:
        owner = getattr(organization, "owner", None)
        landlord_email = getattr(owner, "email", "") if owner else ""

    current_rent = getattr(lease, "monthly_rent", None)
    security_deposit = getattr(lease, "security_deposit", None)

    context = {
        "organization_name": organization.name if organization else "",
        "landlord_name": _resolve_landlord_name(request, organization),
        "landlord_email": landlord_email,
        "landlord_phone": "",
        "tenant_name": tenant_name,
        "tenant_first_name": tenant_first_name,
        "tenant_last_name": tenant_last_name,
        "tenant_email": getattr(tenant, "email", "") if tenant else "",
        "tenant_phone": getattr(tenant, "phone", "") if tenant else "",
        "property_name": getattr(property_obj, "name", "") if property_obj else "",
        "property_address": _build_property_address(property_obj),
        "unit_number": getattr(unit, "unit_number", "") if unit else "",
        "lease_start_date": str(lease.start_date) if lease and lease.start_date else "",
        "lease_end_date": str(lease.end_date) if lease and lease.end_date else "",
        "current_rent": _format_money(current_rent),
        "new_rent": "",
        "change_amount": "",
        "change_percent": "",
        "security_deposit": _format_money(security_deposit),
        "amount_due": _format_money(current_rent),
        "rent_due_day": "1",
        "date": timezone.localdate().isoformat(),
        "document_title": "",
        "body_text": "",
        "additional_notes": "",
        "reason": "",
        "deductions": "",
        "deposit_return_amount": "",
        "deposit_notes": "",
    }

    merged_extras = {}
    if isinstance(extra_fields, dict):
        merged_extras = {str(key): value for key, value in extra_fields.items()}
        for key, value in merged_extras.items():
            context[key] = "" if value is None else str(value)

    current_rent_decimal = _to_decimal_or_none(current_rent)
    new_rent_decimal = _to_decimal_or_none(merged_extras.get("new_rent"))
    if new_rent_decimal is not None:
        context["new_rent"] = _format_money(new_rent_decimal)

    if current_rent_decimal is not None and new_rent_decimal is not None:
        delta = new_rent_decimal - current_rent_decimal
        context["change_amount"] = _format_money(delta)
        if current_rent_decimal != Decimal("0"):
            percent = (delta / current_rent_decimal) * Decimal("100")
            context["change_percent"] = f"{percent.quantize(Decimal('0.01'))}"

    return {str(key): "" if value is None else str(value) for key, value in context.items()}



class SeedDefaultTemplatesView(APIView):
    permission_classes = [IsAuthenticated, IsOrgAdmin]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization found."}, status=status.HTTP_400_BAD_REQUEST)

        created_ids = seed_default_templates(organization)
        return Response(
            {
                "detail": f"Seeded {len(created_ids)} new default templates.",
                "created_count": len(created_ids),
            },
            status=status.HTTP_200_OK,
        )



class DocumentViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Document.objects.select_related(
        "uploaded_by", "property", "unit", "tenant", "lease"
    )
    serializer_class = DocumentSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        if not queryset:
            return queryset

        profile = getattr(self.request.user, "profile", None)
        if profile and profile.role == UserProfile.ROLE_TENANT:
            tenant_id = profile.tenant_id
            lease_ids = []
            if tenant_id:
                lease_ids = list(
                    Lease.objects.filter(
                        tenant_id=tenant_id,
                        organization=resolve_request_organization(self.request),
                    ).values_list("id", flat=True)
                )
            queryset = queryset.filter(
                Q(tenant_id=tenant_id) | Q(lease_id__in=lease_ids)
            )

        params = self.request.query_params
        property_id = params.get("property_id")
        unit_id = params.get("unit_id")
        tenant_id = params.get("tenant_id")
        lease_id = params.get("lease_id")
        document_type = params.get("document_type")
        is_template = params.get("is_template")

        if property_id:
            queryset = queryset.filter(property_id=property_id)
        if unit_id:
            queryset = queryset.filter(unit_id=unit_id)
        if tenant_id:
            queryset = queryset.filter(tenant_id=tenant_id)
        if lease_id:
            queryset = queryset.filter(lease_id=lease_id)
        if document_type:
            queryset = queryset.filter(document_type=document_type)
        if is_template is not None:
            normalized = str(is_template).lower()
            if normalized in {"true", "1", "yes"}:
                queryset = queryset.filter(is_template=True)
            elif normalized in {"false", "0", "no"}:
                queryset = queryset.filter(is_template=False)
        return queryset

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy"}:
            return [IsLandlord()]
        return [IsAuthenticated()]

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("You must belong to an organization to create records.")
        serializer.save(organization=organization)

    @action(detail=True, methods=["get"], url_path="download")
    def download(self, request, pk=None):
        document = self.get_object()
        file_handle = document.file.open("rb")
        return FileResponse(
            file_handle,
            as_attachment=True,
            filename=document.file.name.rsplit("/", 1)[-1],
        )


class DocumentTemplateViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = DocumentTemplate.objects.all()
    serializer_class = DocumentTemplateSerializer
    permission_classes = [IsLandlord]

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        _ensure_default_document_templates(organization)
        queryset = super().get_queryset()
        template_type = self.request.query_params.get("template_type")
        if template_type:
            queryset = queryset.filter(template_type=template_type)
        return queryset.order_by("name", "id")

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("You must belong to an organization to create records.")
        serializer.save(organization=organization, is_default=False)


class GenerateFromTemplateView(APIView):
    permission_classes = [IsLandlord]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        _ensure_default_document_templates(organization)

        template_id = _coerce_int(request.data.get("template_id"))
        if not template_id:
            return Response(
                {"template_id": "template_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        template = DocumentTemplate.objects.filter(
            organization=organization,
            id=template_id,
        ).first()
        if not template:
            return Response({"detail": "Template not found."}, status=status.HTTP_404_NOT_FOUND)

        lease = None
        lease_id = _coerce_int(request.data.get("lease_id"))
        if lease_id:
            lease = (
                Lease.objects.select_related("tenant", "unit", "unit__property")
                .filter(id=lease_id, organization=organization)
                .first()
            )
            if not lease:
                return Response({"lease_id": "Lease not found."}, status=status.HTTP_400_BAD_REQUEST)

        tenant = None
        tenant_id = _coerce_int(request.data.get("tenant_id"))
        if tenant_id:
            tenant = Tenant.objects.filter(id=tenant_id, organization=organization).first()
            if not tenant:
                return Response({"tenant_id": "Tenant not found."}, status=status.HTTP_400_BAD_REQUEST)

        if lease and tenant and lease.tenant_id != tenant.id:
            return Response(
                {"tenant_id": "tenant_id does not match the selected lease."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if lease and not tenant:
            tenant = lease.tenant

        if not lease and tenant:
            lease = (
                Lease.objects.select_related("tenant", "unit", "unit__property")
                .filter(organization=organization, tenant=tenant)
                .order_by("-start_date", "-id")
                .first()
            )

        extra_fields = request.data.get("extra_fields") or {}
        if not isinstance(extra_fields, dict):
            return Response(
                {"extra_fields": "extra_fields must be an object/map."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        output_format = str(request.data.get("output_format") or "pdf").strip().lower()
        if output_format not in {"pdf", "html"}:
            return Response(
                {"output_format": "output_format must be either 'pdf' or 'html'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        context = _build_template_context(
            request=request,
            organization=organization,
            lease=lease,
            tenant=tenant,
            extra_fields=extra_fields,
        )
        rendered_html = render_document_template_content(template.content, context)

        safe_name = slugify(template.name) or "document-template"
        date_stamp = timezone.localdate().isoformat()
        filename = f"{safe_name}-{date_stamp}"
        if output_format == "pdf":
            binary_content = render_template_html_to_pdf(rendered_html, title=template.name)
            file_name = f"{filename}.pdf"
            file_type = "pdf"
        else:
            binary_content = rendered_html.encode("utf-8")
            file_name = f"{filename}.html"
            file_type = "html"

        document = Document.objects.create(
            name=f"{template.name} - {context.get('tenant_name') or 'Generated'}",
            file=ContentFile(binary_content, name=file_name),
            organization=organization,
            document_type=_template_document_type(template.template_type),
            description=f"Generated from template '{template.name}'",
            uploaded_by=request.user,
            property=lease.unit.property if lease and lease.unit else None,
            unit=lease.unit if lease else None,
            tenant=tenant,
            lease=lease,
            file_size=len(binary_content),
            file_type=file_type,
        )

        file_url = ""
        if document.file:
            try:
                file_url = request.build_absolute_uri(document.file.url)
            except Exception:
                file_url = document.file.url

        unresolved_fields = [
            field_name
            for field_name in extract_template_placeholders(template.content)
            if not context.get(field_name)
        ]

        return Response(
            {
                "detail": "Document generated successfully.",
                "template_id": template.id,
                "output_format": output_format,
                "document_id": document.id,
                "document_name": document.name,
                "document_url": file_url,
                "download_url": request.build_absolute_uri(
                    f"/api/documents/{document.id}/download/"
                ),
                "rendered_html": rendered_html if output_format == "html" else "",
                "unresolved_fields": unresolved_fields,
            },
            status=status.HTTP_201_CREATED,
        )



