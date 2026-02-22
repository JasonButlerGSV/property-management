import xml.etree.ElementTree as ET

from django.db.models import Count, Q, Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.db.utils import OperationalError
from django.utils import timezone
from rest_framework import generics, serializers, status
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


def _compose_property_address(property_obj):
    if not property_obj:
        return ""
    city_state_zip = (
        f"{property_obj.city}, {property_obj.state} {property_obj.zip_code}"
    ).strip()
    parts = [property_obj.address_line1]
    line2 = (property_obj.address_line2 or "").strip()
    if line2:
        parts.append(line2)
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


class SyndicationBulkUpdateItemSerializer(serializers.Serializer):
    unit_id = serializers.IntegerField(min_value=1)
    platform = serializers.ChoiceField(choices=[
        (platform, label) for platform, label in ListingSyndication.PLATFORM_CHOICES
    ])
    is_active = serializers.BooleanField()
    status = serializers.ChoiceField(
        choices=[(status_value, label) for status_value, label in ListingSyndication.STATUS_CHOICES],
        required=False,
    )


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
            queryset = _filter_by_status(queryset, status_value)
        if property_id:
            queryset = queryset.filter(unit__property_id=property_id)
        return queryset

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        if not organization:
            raise PermissionDenied("No organization assigned.")

        is_active = serializer.validated_data.get("is_active", False)
        status_value = serializer.validated_data.get("status")
        update_kwargs = {"organization": organization}

        if is_active:
            if status_value in {
                ListingSyndication.STATUS_DRAFT,
                None,
                "",
            }:
                update_kwargs["status"] = ListingSyndication.STATUS_PENDING
            if status_value in {ListingSyndication.STATUS_ERROR}:
                update_kwargs["error_message"] = ""
            if status_value == ListingSyndication.STATUS_EXPIRED:
                update_kwargs["status"] = ListingSyndication.STATUS_PENDING
            if not serializer.validated_data.get("error_message"):
                update_kwargs["error_message"] = ""
        elif status_value == ListingSyndication.STATUS_ACTIVE:
            update_kwargs["status"] = ListingSyndication.STATUS_DRAFT

        serializer.save(**update_kwargs)

    def list(self, request, *args, **kwargs):
        if str(request.query_params.get("matrix", "false")).strip().lower() in {
            "1",
            "true",
            "yes",
        }:
            return self._matrix_list(request)

        return super().list(request, *args, **kwargs)

    def _matrix_list(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"properties": []})

        include_all_units = str(
            request.query_params.get("include_all_units", "false")
        ).strip().lower() in {"1", "true", "yes"}
        property_id = request.query_params.get("property_id")
        platform = request.query_params.get("platform")
        status_value = request.query_params.get("status")

        listing_queryset = ListingSyndication.objects.filter(organization=organization)
        if platform:
            listing_queryset = listing_queryset.filter(platform=platform)

        if status_value:
            listing_queryset = _filter_by_status(listing_queryset, status_value)

        if property_id:
            listing_queryset = listing_queryset.filter(unit__property_id=property_id)

        unit_queryset = Unit.objects.filter(
            Q(organization=organization) | Q(property__organization=organization)
        ).select_related("property")
        if property_id:
            unit_queryset = unit_queryset.filter(property_id=property_id)

        if not include_all_units:
            listable_unit_ids = list(
                ListingSyndication.objects.filter(
                    unit__property__organization=organization
                )
                .values_list("unit_id", flat=True)
                .distinct()
            )

            unit_queryset = unit_queryset.filter(
                Q(is_listed=True) | Q(id__in=listable_unit_ids)
            )

            if status_value or platform:
                filtered_unit_ids = listing_queryset.values_list("unit_id", flat=True)
                unit_queryset = unit_queryset.filter(id__in=filtered_unit_ids)

        unit_queryset = unit_queryset.order_by("property__name", "unit_number").distinct()

        unit_ids = list(unit_queryset.values_list("id", flat=True))
        state_queryset = listing_queryset.filter(unit_id__in=unit_ids)
        listing_fields = [
            "id",
            "unit_id",
            "platform",
            "status",
            "views",
            "inquiries",
            "applications",
            "last_synced",
        ]
        status_display_map = {
            choice: label for choice, label in ListingSyndication.STATUS_CHOICES
        }
        try:
            listing_rows = list(
                state_queryset.values(
                    *listing_fields,
                    "is_active",
                    "error_message",
                )
            )
        except OperationalError as exc:
            message = str(exc).lower()
            if "no such column" in message and (
                "is_active" in message or "error_message" in message
            ):
                listing_rows = list(state_queryset.values(*listing_fields))
                for row in listing_rows:
                    row["is_active"] = False
                    row["error_message"] = ""
            else:
                raise

        listing_by_unit_platform = {
            (entry["unit_id"], entry["platform"]): entry for entry in listing_rows
        }

        matrix = {}
        for unit in unit_queryset:
            property_key = unit.property_id
            property_payload = matrix.setdefault(
                property_key,
                {
                    "property_id": property_key,
                    "property_name": unit.property.name,
                    "property_address": _compose_property_address(unit.property),
                    "units": [],
                },
            )

            unit_payload = {
                "unit_id": unit.id,
                "unit_number": unit.unit_number,
                "bedrooms": unit.bedrooms,
                "bathrooms": float(unit.bathrooms) if unit.bathrooms is not None else 0,
                "rent_amount": float(unit.rent_amount) if unit.rent_amount is not None else 0,
                "is_listed": unit.is_listed,
                "vacancy_status": "Vacant" if unit.is_available else "Occupied",
                "platforms": {},
            }

            for platform_choice, _ in ListingSyndication.PLATFORM_CHOICES:
                listing = listing_by_unit_platform.get((unit.id, platform_choice))
                if listing:
                    unit_payload["platforms"][platform_choice] = {
                        "listing_id": listing["id"],
                        "is_active": listing["is_active"],
                        "status": listing["status"],
                        "error_message": listing["error_message"],
                        "status_label": status_display_map.get(
                            listing["status"], listing["status"] or ""
                        ),
                        "views": listing["views"],
                        "inquiries": listing["inquiries"],
                        "applications": listing["applications"],
                        "last_synced": listing["last_synced"],
                    }
                else:
                    unit_payload["platforms"][platform_choice] = None

            property_payload["units"].append(unit_payload)

        matrix_payload = []
        for property_payload in matrix.values():
            platform_totals = {}
            for platform_choice, _ in ListingSyndication.PLATFORM_CHOICES:
                active_count = 0
                for unit in property_payload["units"]:
                    platform_state = unit["platforms"][platform_choice]
                    if (
                        platform_state
                        and platform_state["is_active"]
                        and platform_state["status"] == ListingSyndication.STATUS_ACTIVE
                    ):
                        active_count += 1
                platform_totals[platform_choice] = active_count
            property_payload["platform_totals"] = platform_totals
            matrix_payload.append(property_payload)

        matrix_payload.sort(key=lambda item: (item.get("property_name") or "").lower())
        return Response(
            {
                "platforms": [
                    {"value": platform, "label": label}
                    for platform, label in ListingSyndication.PLATFORM_CHOICES
                ],
                "properties": matrix_payload,
            }
        )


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


class BulkPublishView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        unit_ids = request.data.get("unit_ids")
        platforms = request.data.get("platforms")

        if not isinstance(unit_ids, list) or not isinstance(platforms, list):
            return Response(
                {"detail": "Provide unit_ids and platforms as lists."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not unit_ids or not platforms:
            return Response(
                {"detail": "Provide at least one unit_id and one platform."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        valid_unit_ids = set(
            Unit.objects.filter(organization=organization, id__in=unit_ids).values_list("id", flat=True)
        )
        missing_unit_ids = [unit_id for unit_id in unit_ids if unit_id not in valid_unit_ids]
        valid_platforms = [
            platform
            for platform in platforms
            if platform in {platform_value for platform_value, _ in ListingSyndication.PLATFORM_CHOICES}
        ]

        if not valid_platforms:
            return Response(
                {"detail": "No valid platforms provided."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing = set(
            ListingSyndication.objects.filter(
                organization=organization,
                unit_id__in=valid_unit_ids,
                platform__in=valid_platforms,
            ).values_list("unit_id", "platform")
        )

        to_create = []
        skipped = 0
        created = 0

        for unit_id in sorted(valid_unit_ids):
            for platform in valid_platforms:
                if (unit_id, platform) in existing:
                    skipped += 1
                    continue

                to_create.append(
                    ListingSyndication(
                        organization=organization,
                        unit_id=unit_id,
                        platform=platform,
                        is_active=True,
                        status=ListingSyndication.STATUS_PENDING,
                        error_message="",
                    )
                )
                created += 1

        if to_create:
            ListingSyndication.objects.bulk_create(to_create)

        return Response(
            {
                "created": created,
                "skipped": skipped,
                "not_found_unit_ids": missing_unit_ids,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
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
        syndication.is_active = True
        syndication.status = ListingSyndication.STATUS_ACTIVE
        syndication.error_message = ""
        syndication.last_synced = timezone.now()
        syndication.save(update_fields=[
            "is_active",
            "status",
            "error_message",
            "last_synced",
            "updated_at",
        ])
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
        syndication.is_active = False
        syndication.status = ListingSyndication.STATUS_PAUSED
        syndication.save(update_fields=["is_active", "status", "updated_at"])
        serializer = ListingSyndicationSerializer(syndication, context={"request": request})
        return Response(serializer.data)


class SyndicationBulkUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        payload_serializer = SyndicationBulkUpdateItemSerializer(data=request.data, many=True)
        payload_serializer.is_valid(raise_exception=True)
        payload = payload_serializer.validated_data
        if not payload:
            return Response(
                {"detail": "Provide a non-empty list of updates."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        seen_pairs = set()
        unit_ids = {item["unit_id"] for item in payload}
        existing_units = set(
            Unit.objects.filter(organization=organization, id__in=unit_ids).values_list(
                "id", flat=True
            )
        )

        unique_pairs = []
        errors = []
        for item in payload:
            pair = (item["unit_id"], item["platform"])
            if pair in seen_pairs:
                errors.append(
                    {
                        "unit_id": item["unit_id"],
                        "platform": item["platform"],
                        "error": "Duplicate unit/platform entry in payload.",
                    }
                )
                continue
            seen_pairs.add(pair)
            unique_pairs.append(item)

        listing_pairs = list(
            ListingSyndication.objects.filter(
                organization=organization,
                unit_id__in=existing_units,
                platform__in=[item["platform"] for item in unique_pairs],
            ).values_list("unit_id", "platform", "id")
        )
        existing_map = {
            (unit_id, platform): listing_id for unit_id, platform, listing_id in listing_pairs
        }

        to_create = []
        to_update = []
        created = 0
        updated = 0
        unchanged = 0
        not_found = 0

        for item in unique_pairs:
            unit_id = item["unit_id"]
            platform = item["platform"]
            is_active = item["is_active"]
            next_status = item.get("status")

            if unit_id not in existing_units:
                not_found += 1
                errors.append(
                    {
                        "unit_id": unit_id,
                        "platform": platform,
                        "error": "Unit is not part of your organization.",
                    }
                )
                continue

            if is_active is False:
                listing_id = existing_map.get((unit_id, platform))
                if not listing_id:
                    not_found += 1
                    errors.append(
                        {
                            "unit_id": unit_id,
                            "platform": platform,
                            "error": "No existing listing for this unit/platform to deactivate.",
                        }
                    )
                    continue

                listing = ListingSyndication.objects.get(pk=listing_id)
                initial_active = listing.is_active
                initial_status = listing.status

                listing.is_active = False
                if next_status:
                    listing.status = next_status
                else:
                    listing.status = ListingSyndication.STATUS_PAUSED
                    if listing.error_message:
                        listing.error_message = ""

                listing.updated_at = timezone.now()

                has_change = initial_active != listing.is_active or initial_status != listing.status
                to_update.append(listing)
                if has_change:
                    updated += 1
                else:
                    unchanged += 1
                continue

            listing_id = existing_map.get((unit_id, platform))
            if listing_id:
                listing = ListingSyndication.objects.get(pk=listing_id)
                initial_active = listing.is_active
                initial_status = listing.status
                initial_error = listing.error_message

                listing.is_active = True
                if next_status:
                    resolved_status = next_status
                else:
                    resolved_status = (
                        ListingSyndication.STATUS_PENDING
                        if listing.status != ListingSyndication.STATUS_PENDING
                        else listing.status
                    )

                listing.status = resolved_status
                if resolved_status != ListingSyndication.STATUS_ERROR:
                    listing.error_message = ""
                if next_status == ListingSyndication.STATUS_ERROR and item.get("error_message"):
                    listing.error_message = item.get("error_message", "")

                listing.updated_at = timezone.now()

                has_change = (
                    initial_active != listing.is_active
                    or initial_status != listing.status
                    or initial_error != listing.error_message
                )
                to_update.append(listing)
                if has_change:
                    updated += 1
                else:
                    unchanged += 1
                continue

            create_status = next_status or ListingSyndication.STATUS_PENDING
            to_create.append(
                ListingSyndication(
                    organization=organization,
                    unit_id=unit_id,
                    platform=platform,
                    is_active=True,
                    status=create_status,
                    error_message="",
                )
            )
            created += 1

        if to_update:
            ListingSyndication.objects.bulk_update(
                to_update,
                ["is_active", "status", "error_message", "updated_at"],
            )

        if to_create:
            ListingSyndication.objects.bulk_create(to_create)

        return Response(
            {
                "created": created,
                "updated": updated,
                "unchanged": unchanged,
                "not_found": not_found,
                "errors": errors,
                "invalid": len(errors),
            },
            status=status.HTTP_200_OK,
        )


class SyndicationSyncView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "No organization assigned."},
                status=status.HTTP_404_NOT_FOUND,
            )

        include_inactive = str(
            request.data.get("include_inactive", "false")
        ).strip().lower() in {"1", "true", "yes"}
        platform = request.data.get("platform")
        property_id = request.data.get("property_id")

        queryset = ListingSyndication.objects.filter(organization=organization)
        if not include_inactive:
            queryset = queryset.filter(
                is_active=True,
                status__in={
                    ListingSyndication.STATUS_ACTIVE,
                    ListingSyndication.STATUS_PENDING,
                },
            )

        if platform:
            queryset = queryset.filter(platform=platform)
        if property_id:
            queryset = queryset.filter(unit__property_id=property_id)

        listings = list(queryset)
        now = timezone.now()
        for listing in listings:
            listing.status = ListingSyndication.STATUS_ACTIVE
            listing.last_synced = now
            listing.error_message = ""
            listing.updated_at = now
            listing.save(update_fields=["status", "last_synced", "error_message", "updated_at"])

        return Response(
            {
                "synced_count": len(listings),
                "detail": [
                    {
                        "listing_id": listing.id,
                        "unit_id": listing.unit_id,
                        "platform": listing.platform,
                        "status": listing.status,
                    }
                    for listing in listings
                ],
            }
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
                syndications__is_active=True,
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


def _filter_by_status(queryset, status_value):
    if not status_value:
        return queryset

    normalized = status_value.strip().lower()
    if normalized == "active":
        try:
            return queryset.filter(is_active=True)
        except OperationalError as exc:
            if "is_active" in str(exc):
                return queryset.filter(status=ListingSyndication.STATUS_ACTIVE)
            raise
    if normalized == "inactive":
        try:
            return queryset.filter(is_active=False)
        except OperationalError as exc:
            if "is_active" in str(exc):
                return queryset.exclude(status=ListingSyndication.STATUS_ACTIVE)
            raise

    valid_status_values = {choice for choice, _ in ListingSyndication.STATUS_CHOICES}
    if normalized in valid_status_values:
        return queryset.filter(status=normalized)

    return queryset.filter(status=normalized)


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
        active_query = queryset.filter(is_active=True)

        totals = active_query.aggregate(
            total_active_listings=Count("id"),
            total_views=Sum("views"),
            total_inquiries=Sum("inquiries"),
            total_applications=Sum("applications"),
        )

        platform_breakdown = []
        platform_rows = active_query.values("platform").annotate(
            active_listings=Count("id"),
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
        property_rows = active_query.values("unit__property_id", "unit__property__name").annotate(
            active_listings=Count("id"),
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
        sort_field = request.query_params.get("sort", "-views").strip()
        if sort_field == "conversion_rate":
            sort_expr = "-conversion_rate"
            sort_in_db = None
        else:
            sort_expr = None
            sort_in_db = sort_field

        performance_qs = queryset.order_by(
            sort_in_db or "-views",
        ) if sort_in_db else queryset

        for syndication in performance_qs:
            inquiries = syndication.inquiries or 0
            applications = syndication.applications or 0
            conversion_rate = (
                round((applications / inquiries) * 100, 2) if inquiries > 0 else 0
            )
            performance.append(
                {
                    "id": syndication.id,
                    "property_id": syndication.unit.property_id if syndication.unit else None,
                    "property_name": (
                        syndication.unit.property.name
                        if syndication.unit and syndication.unit.property
                        else ""
                    ),
                    "unit_id": syndication.unit_id,
                    "unit_number": syndication.unit.unit_number if syndication.unit else "",
                    "platform": syndication.platform,
                    "status": syndication.status,
                    "views": syndication.views or 0,
                    "inquiries": inquiries,
                    "applications": applications,
                    "conversion_rate": conversion_rate,
                    "last_synced": syndication.last_synced,
                }
            )

        if sort_field:
            reverse = True
            sort_key = sort_field
            if sort_key.startswith("-"):
                reverse = True
                sort_key = sort_key[1:]
            elif sort_key.startswith("+"):
                reverse = False
                sort_key = sort_key[1:]

            if sort_key == "conversion_rate":
                performance.sort(
                    key=lambda item: item["conversion_rate"],
                    reverse=reverse,
                )
            elif sort_key in performance[0] if performance else []:
                performance.sort(key=lambda item: item[sort_key] or 0, reverse=reverse)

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
