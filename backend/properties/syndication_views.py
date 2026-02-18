import xml.etree.ElementTree as ET

from django.db.models import Count, Q, Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .mixins import resolve_request_organization
from .models import ListingSyndication, Unit
from .serializers import ListingSyndicationSerializer


def _as_list(value):
    return value if isinstance(value, list) else []


def _listing_amenities(unit):
    return _as_list(unit.amenities) or _as_list(unit.listing_amenities)


def _listing_available_date(unit):
    return unit.available_date or unit.listing_available_date


def _compose_address(unit):
    if not unit.property:
        return ""
    parts = [unit.property.address_line1]
    if unit.unit_number:
        parts.append(f"Unit {unit.unit_number}")
    city_state_zip = (
        f"{unit.property.city}, {unit.property.state} {unit.property.zip_code}"
    ).strip()
    parts.append(city_state_zip)
    return ", ".join([part for part in parts if part]).replace(", ,", ",")


def _feed_listing_payload(unit, organization, request):
    listing_url = ""
    if unit.listing_slug:
        listing_url = request.build_absolute_uri(f"/listing/{unit.listing_slug}")

    available_date = _listing_available_date(unit)
    contact_email = unit.listing_contact_email
    if not contact_email and organization and organization.owner:
        contact_email = organization.owner.email

    return {
        "address": _compose_address(unit),
        "rent": float(unit.rent_amount) if unit.rent_amount is not None else 0.0,
        "bedrooms": unit.bedrooms,
        "bathrooms": float(unit.bathrooms) if unit.bathrooms is not None else None,
        "sqft": unit.square_feet,
        "description": unit.listing_description or "",
        "available_date": available_date.isoformat() if available_date else "",
        "pet_policy": unit.pet_policy or "",
        "amenities": _listing_amenities(unit),
        "photos": _as_list(unit.listing_photos),
        "virtual_tour_url": unit.virtual_tour_url or "",
        "contact_email": contact_email or "",
        "contact_phone": unit.listing_contact_phone or "",
        "listing_url": listing_url,
    }


def _feed_to_xml(listings):
    root = ET.Element("listings")
    for listing in listings:
        listing_el = ET.SubElement(root, "listing")
        for key, value in listing.items():
            if key in {"amenities", "photos"}:
                collection_el = ET.SubElement(listing_el, key)
                for entry in value or []:
                    item_el = ET.SubElement(collection_el, "item")
                    item_el.text = str(entry)
                continue
            item_el = ET.SubElement(listing_el, key)
            item_el.text = "" if value is None else str(value)
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


class SyndicationListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ListingSyndicationSerializer

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        if not organization:
            return ListingSyndication.objects.none()

        queryset = ListingSyndication.objects.filter(organization=organization).select_related(
            "unit__property"
        )
        platform = self.request.query_params.get("platform")
        status_value = self.request.query_params.get("status")
        property_id = self.request.query_params.get("property_id")

        if platform:
            queryset = queryset.filter(platform=platform)
        if status_value:
            queryset = queryset.filter(status=status_value)
        if property_id:
            queryset = queryset.filter(unit__property_id=property_id)
        return queryset

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("No organization assigned.")
        serializer.save(organization=organization)


class SyndicationDetailView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ListingSyndicationSerializer

    def get_queryset(self):
        organization = resolve_request_organization(self.request)
        if not organization:
            return ListingSyndication.objects.none()
        return ListingSyndication.objects.filter(organization=organization).select_related(
            "unit__property"
        )


class SyndicationActivateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        syndication = get_object_or_404(
            ListingSyndication, pk=pk, organization=organization
        )
        syndication.status = ListingSyndication.STATUS_ACTIVE
        syndication.last_synced = timezone.now()
        syndication.save(update_fields=["status", "last_synced", "updated_at"])
        serializer = ListingSyndicationSerializer(syndication, context={"request": request})
        return Response(serializer.data)


class SyndicationPauseView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        syndication = get_object_or_404(
            ListingSyndication, pk=pk, organization=organization
        )
        syndication.status = ListingSyndication.STATUS_PAUSED
        syndication.save(update_fields=["status", "updated_at"])
        serializer = ListingSyndicationSerializer(syndication, context={"request": request})
        return Response(serializer.data)


class BulkPublishView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        unit_ids = request.data.get("unit_ids") or []
        platforms = request.data.get("platforms") or []
        if not isinstance(unit_ids, list) or not unit_ids:
            return Response(
                {"unit_ids": "Provide a non-empty list of unit IDs."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not isinstance(platforms, list) or not platforms:
            return Response(
                {"platforms": "Provide a non-empty list of platforms."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        normalized_platforms = [
            str(platform).strip().lower() for platform in platforms if str(platform).strip()
        ]
        normalized_platforms = list(dict.fromkeys(normalized_platforms))
        valid_platforms = {key for key, _ in ListingSyndication.PLATFORM_CHOICES}
        invalid_platforms = [
            platform
            for platform in normalized_platforms
            if platform not in valid_platforms
        ]
        if invalid_platforms:
            return Response(
                {"platforms": f"Invalid platform(s): {', '.join(sorted(set(invalid_platforms)))}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        units = Unit.objects.filter(organization=organization, id__in=unit_ids)
        unit_id_set = set(units.values_list("id", flat=True))
        requested_unit_ids = {int(unit_id) for unit_id in unit_ids if str(unit_id).isdigit()}
        missing_unit_ids = sorted(list(requested_unit_ids - unit_id_set))

        existing_pairs = set(
            ListingSyndication.objects.filter(
                organization=organization,
                unit_id__in=unit_id_set,
                platform__in=normalized_platforms,
            ).values_list("unit_id", "platform")
        )

        now_value = timezone.now()
        to_create = []
        skipped = 0
        for unit_id in unit_id_set:
            for platform in normalized_platforms:
                pair = (unit_id, platform)
                if pair in existing_pairs:
                    skipped += 1
                    continue
                to_create.append(
                    ListingSyndication(
                        organization=organization,
                        unit_id=unit_id,
                        platform=platform,
                        status=ListingSyndication.STATUS_ACTIVE,
                        last_synced=now_value,
                    )
                )

        if to_create:
            ListingSyndication.objects.bulk_create(to_create)

        response_status = (
            status.HTTP_201_CREATED if to_create else status.HTTP_200_OK
        )
        return Response(
            {
                "created": len(to_create),
                "skipped": skipped,
                "missing_unit_ids": missing_unit_ids,
                "unit_count": len(unit_id_set),
                "platform_count": len(normalized_platforms),
            },
            status=response_status,
        )


class SyndicationFeedView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        output_format = request.query_params.get("format", "json").strip().lower()
        if output_format not in {"json", "xml"}:
            return Response(
                {"format": "Supported values are 'json' and 'xml'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        units = (
            Unit.objects.filter(
                organization=organization,
                is_listed=True,
                syndications__status=ListingSyndication.STATUS_ACTIVE,
            )
            .select_related("property")
            .distinct()
        )
        listings = [
            _feed_listing_payload(unit, organization=organization, request=request)
            for unit in units
        ]

        if output_format == "xml":
            return HttpResponse(_feed_to_xml(listings), content_type="application/xml")
        return Response({"listings": listings})


class SyndicationAnalyticsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        queryset = ListingSyndication.objects.filter(organization=organization).select_related(
            "unit__property"
        )

        totals = queryset.aggregate(
            total_active_listings=Count(
                "id", filter=Q(status=ListingSyndication.STATUS_ACTIVE)
            ),
            total_views=Sum("views"),
            total_inquiries=Sum("inquiries"),
            total_applications=Sum("applications"),
        )

        platform_breakdown = []
        platform_rows = queryset.values("platform").annotate(
            active_listings=Count(
                "id", filter=Q(status=ListingSyndication.STATUS_ACTIVE)
            ),
            views=Sum("views"),
            inquiries=Sum("inquiries"),
            applications=Sum("applications"),
        )
        for row in platform_rows:
            platform_breakdown.append(
                {
                    "platform": row["platform"],
                    "active_listings": row["active_listings"],
                    "views": row["views"] or 0,
                    "inquiries": row["inquiries"] or 0,
                    "applications": row["applications"] or 0,
                }
            )

        property_breakdown = []
        property_rows = queryset.values("unit__property_id", "unit__property__name").annotate(
            active_listings=Count(
                "id", filter=Q(status=ListingSyndication.STATUS_ACTIVE)
            ),
            views=Sum("views"),
            inquiries=Sum("inquiries"),
            applications=Sum("applications"),
        )
        for row in property_rows:
            property_breakdown.append(
                {
                    "property_id": row["unit__property_id"],
                    "property_name": row["unit__property__name"] or "",
                    "active_listings": row["active_listings"],
                    "views": row["views"] or 0,
                    "inquiries": row["inquiries"] or 0,
                    "applications": row["applications"] or 0,
                }
            )

        performance = []
        for syndication in queryset.order_by("-views", "-inquiries", "-applications"):
            inquiries = syndication.inquiries or 0
            applications = syndication.applications or 0
            conversion_rate = (
                round((applications / inquiries) * 100, 2) if inquiries > 0 else 0
            )
            performance.append(
                {
                    "id": syndication.id,
                    "property_name": (
                        syndication.unit.property.name
                        if syndication.unit and syndication.unit.property
                        else ""
                    ),
                    "unit_number": syndication.unit.unit_number if syndication.unit else "",
                    "platform": syndication.platform,
                    "status": syndication.status,
                    "views": syndication.views or 0,
                    "inquiries": inquiries,
                    "applications": applications,
                    "conversion_rate": conversion_rate,
                }
            )

        return Response(
            {
                "total_active_listings": totals["total_active_listings"] or 0,
                "total_views": totals["total_views"] or 0,
                "total_inquiries": totals["total_inquiries"] or 0,
                "total_applications": totals["total_applications"] or 0,
                "by_platform": platform_breakdown,
                "by_property": property_breakdown,
                "performance": performance,
            }
        )
