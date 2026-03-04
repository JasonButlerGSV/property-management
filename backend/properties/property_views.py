import logging

from django.db.models import Q, Count, Exists, OuterRef
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import (
    OrganizationQuerySetMixin,
    check_plan_limits,
    resolve_request_organization,
)
from .models import (
    Lease,
    Property,
    Tenant,
    Unit,
    ListingPhoto,
    PropertyPhoto,
)
from .permissions import (
    IsLandlord,
    IsManagerOrAbove,
    IsNotReadOnly,
)
from .serializers import (
    PropertySerializer,
    PublicUnitListingSerializer,
    TenantSerializer,
    UnitSerializer,
    ListingPhotoSerializer,
    PropertyPhotoSerializer,
)


class PublicListingsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        queryset = (
            Unit.objects.select_related("property")
            .filter(is_listed=True)
            .order_by("-created_at")
        )

        params = request.query_params
        min_rent = params.get("min_rent")
        max_rent = params.get("max_rent")
        bedrooms = params.get("bedrooms")
        city = params.get("city")

        if min_rent:
            queryset = queryset.filter(rent_amount__gte=min_rent)
        if max_rent:
            queryset = queryset.filter(rent_amount__lte=max_rent)
        if bedrooms:
            queryset = queryset.filter(bedrooms=bedrooms)
        if city:
            queryset = queryset.filter(property__city__icontains=city)

        serializer = PublicUnitListingSerializer(queryset, many=True)
        return Response(serializer.data)


class PublicListingDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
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

        return Response(PublicUnitListingSerializer(unit).data)



class PropertyViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Property.objects.all()
    serializer_class = PropertySerializer

    def _coerce_property_payload(self, payload):
        if isinstance(payload, QueryDict):
            normalized = payload.dict()
        elif isinstance(payload, dict):
            normalized = dict(payload)
        else:
            normalized = dict(payload or {})

        provided_type = normalized.get("property_type")
        if provided_type is None:
            provided_type = normalized.get("type")
        normalized_type = _normalize_property_type(provided_type)
        if normalized_type:
            normalized["property_type"] = normalized_type
            normalized.pop("type", None)

        return normalized

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsManagerOrAbove(), IsNotReadOnly()]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=self._coerce_property_payload(request.data))
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if organization:
            limits = check_plan_limits(organization)
            if limits.get("unit_error"):
                raise ValidationError(
                    {
                        "error": limits["unit_error"],
                        "upgrade_required": True,
                    }
                )
        return super().perform_create(serializer)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(
            instance,
            data=self._coerce_property_payload(request.data),
            partial=partial,
        )
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        return Response(serializer.data)

    def partial_update(self, request, *args, **kwargs):
        kwargs["partial"] = True
        return self.update(request, *args, **kwargs)

class UnitViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Unit.objects.all()
    serializer_class = UnitSerializer

    def get_queryset(self):
        queryset = super().get_queryset().select_related("property")
        property_id = self.request.query_params.get("property_id")
        is_listed = self.request.query_params.get("is_listed")
        if property_id:
            queryset = queryset.filter(property_id=property_id)
        if is_listed is not None:
            normalized = str(is_listed).strip().lower()
            if normalized in {"1", "true", "yes", "y"}:
                queryset = queryset.filter(is_listed=True)
            elif normalized in {"0", "false", "no", "n"}:
                queryset = queryset.filter(is_listed=False)
        return queryset

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsManagerOrAbove(), IsNotReadOnly()]

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if organization:
            limits = check_plan_limits(organization, additional_units=1)
            if limits.get("unit_error"):
                raise ValidationError(
                    {
                        "error": limits["unit_error"],
                        "upgrade_required": True,
                    }
                )
        return super().perform_create(serializer)


class TenantViewSet(OrganizationQuerySetMixin, viewsets.ModelViewSet):
    queryset = Tenant.objects.all()
    serializer_class = TenantSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        profile = getattr(self.request.user, "profile", None)
        if profile and profile.role == UserProfile.ROLE_TENANT:
            if profile.tenant_id:
                queryset = queryset.filter(id=profile.tenant_id)
            else:
                queryset = queryset.none()
        return queryset

    def get_permissions(self):
        if self.action in {"list", "retrieve"}:
            return [IsAuthenticated()]
        return [IsAuthenticated(), IsManagerOrAbove(), IsNotReadOnly()]


class ListingPhotoViewSet(viewsets.ModelViewSet):
    serializer_class = ListingPhotoSerializer
    parser_classes = [MultiPartParser, FormParser]
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        org = resolve_request_organization(self.request)
        if not org:
            return ListingPhoto.objects.none()
        qs = ListingPhoto.objects.filter(organization=org)
        unit_id = self.request.query_params.get("unit")
        if unit_id:
            qs = qs.filter(unit_id=unit_id)
        return qs

    def perform_create(self, serializer):
        org = resolve_request_organization(self.request)
        serializer.save(organization=org)

    def perform_destroy(self, instance):
        if instance.image:
            instance.image.delete(save=False)
        instance.delete()


class PropertyPhotoViewSet(viewsets.ModelViewSet):
    serializer_class = PropertyPhotoSerializer
    parser_classes = [MultiPartParser, FormParser]
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        org = resolve_request_organization(self.request)
        if not org:
            return PropertyPhoto.objects.none()
        qs = PropertyPhoto.objects.filter(organization=org)
        property_id = self.request.query_params.get("property")
        if property_id:
            qs = qs.filter(property_id=property_id)
        return qs

    def perform_create(self, serializer):
        org = resolve_request_organization(self.request)
        serializer.save(organization=org)

    def perform_destroy(self, instance):
        if instance.image:
            instance.image.delete(save=False)
        instance.delete()



