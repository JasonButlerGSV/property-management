from django.contrib.auth.models import User
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from properties.models import (
    ListingSyndication,
    Organization,
    Property,
    Unit,
    UserProfile,
)


class SyndicationAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.user = User.objects.create_user(
            username="syndicator",
            email="syndicator@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(
            name="Onyx PM",
            owner=self.user,
        )
        profile, _ = UserProfile.objects.get_or_create(user=self.user)
        profile.role = UserProfile.ROLE_ADMIN
        profile.organization = self.organization
        profile.is_org_admin = True
        profile.email_verified = True
        profile.save(
            update_fields=["role", "organization", "is_org_admin", "email_verified"]
        )

        self.property = Property.objects.create(
            organization=self.organization,
            name="Riverside",
            address_line1="1200 Riverside Dr",
            address_line2="",
            city="Austin",
            state="TX",
            zip_code="78702",
            property_type=Property.PROPERTY_TYPE_RESIDENTIAL,
            description="Test property",
        )
        self.unit = Unit.objects.create(
            organization=self.organization,
            property=self.property,
            unit_number="103",
            bedrooms=2,
            bathrooms="2.0",
            square_feet=980,
            rent_amount="2450.00",
            is_available=True,
            is_listed=True,
            listing_slug="riverside-unit-103",
            listing_description="Spacious unit in East Austin",
            amenities=["Dishwasher", "In-Unit Laundry"],
            pet_policy="Cats OK, Dogs OK",
        )

        token = self.client.post(
            "/api/token/",
            {"username": "syndicator", "password": "SecurePass123!"},
            format="json",
        )
        self.assertEqual(token.status_code, status.HTTP_200_OK, token.content)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token.data['access']}")

    def test_bulk_publish_creates_and_skips_existing(self):
        payload = {
            "unit_ids": [self.unit.id],
            "platforms": [
                ListingSyndication.PLATFORM_ZILLOW,
                ListingSyndication.PLATFORM_APARTMENTS,
            ],
        }
        response = self.client.post(
            "/api/syndication/bulk-publish/", payload, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.assertEqual(response.data["created"], 2)
        self.assertEqual(response.data["skipped"], 0)

        second_response = self.client.post(
            "/api/syndication/bulk-publish/", payload, format="json"
        )
        self.assertEqual(
            second_response.status_code, status.HTTP_200_OK, second_response.content
        )
        self.assertEqual(second_response.data["created"], 0)
        self.assertEqual(second_response.data["skipped"], 2)

    def test_matrix_payload_groups_properties_and_units(self):
        unlisted_unit = Unit.objects.create(
            organization=self.organization,
            property=self.property,
            unit_number="104",
            bedrooms=1,
            bathrooms="1.0",
            square_feet=700,
            rent_amount="1500.00",
            is_available=True,
            is_listed=False,
            listing_slug="riverside-unit-104",
            listing_title="",
            listing_description="",
            amenities=["Washer Dryer"],
            pet_policy="",
        )
        ListingSyndication.objects.create(
            organization=self.organization,
            unit=self.unit,
            platform=ListingSyndication.PLATFORM_ZILLOW,
            is_active=True,
            status=ListingSyndication.STATUS_ACTIVE,
            views=10,
            inquiries=2,
            applications=1,
        )

        response = self.client.get("/api/syndication/?matrix=true")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        payload = response.data
        self.assertEqual(len(payload.get("properties", [])), 1)

        property_payload = payload["properties"][0]
        units = property_payload["units"]
        unit_ids = [entry["unit_id"] for entry in units]
        self.assertIn(self.unit.id, unit_ids)
        self.assertNotIn(unlisted_unit.id, unit_ids)

        unit_payload = next((entry for entry in units if entry["unit_id"] == self.unit.id), None)
        self.assertIsNotNone(unit_payload)
        platform_state = unit_payload["platforms"][ListingSyndication.PLATFORM_ZILLOW]
        self.assertTrue(platform_state["is_active"])
        self.assertEqual(platform_state["status"], ListingSyndication.STATUS_ACTIVE)
        self.assertEqual(property_payload["platform_totals"][ListingSyndication.PLATFORM_ZILLOW], 1)

    def test_matrix_payload_includes_all_units_when_requested(self):
        unlisted_unit = Unit.objects.create(
            organization=self.organization,
            property=self.property,
            unit_number="104",
            bedrooms=1,
            bathrooms="1.0",
            square_feet=700,
            rent_amount="1500.00",
            is_available=True,
            is_listed=False,
            listing_slug="riverside-unit-104",
            listing_title="",
            listing_description="",
            amenities=["Washer Dryer"],
            pet_policy="",
        )

        response = self.client.get("/api/syndication/?matrix=true&include_all_units=true")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        payload = response.data

        property_payload = payload["properties"][0]
        unit_ids = [entry["unit_id"] for entry in property_payload["units"]]
        self.assertIn(self.unit.id, unit_ids)
        self.assertIn(unlisted_unit.id, unit_ids)

    def test_bulk_update_create_update_paths(self):
        listing = ListingSyndication.objects.create(
            organization=self.organization,
            unit=self.unit,
            platform=ListingSyndication.PLATFORM_ZILLOW,
            is_active=True,
            status=ListingSyndication.STATUS_ACTIVE,
            views=0,
            inquiries=0,
            applications=0,
        )

        response = self.client.post(
            "/api/syndication/listings/bulk-update/",
            [
                {
                    "unit_id": self.unit.id,
                    "platform": ListingSyndication.PLATFORM_ZILLOW,
                    "is_active": False,
                },
                {
                    "unit_id": self.unit.id,
                    "platform": ListingSyndication.PLATFORM_REALTOR,
                    "is_active": True,
                },
            ],
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["updated"], 1)
        self.assertEqual(response.data["created"], 1)
        self.assertEqual(response.data["not_found"], 0)
        self.assertEqual(response.data["errors"], [])

        listing.refresh_from_db()
        self.assertFalse(listing.is_active)
        self.assertEqual(listing.status, ListingSyndication.STATUS_PAUSED)

        created = ListingSyndication.objects.get(
            unit=self.unit,
            platform=ListingSyndication.PLATFORM_REALTOR,
        )
        self.assertTrue(created.is_active)
        self.assertEqual(created.status, ListingSyndication.STATUS_PENDING)

    def test_bulk_update_reports_invalid_entries(self):
        response = self.client.post(
            "/api/syndication/listings/bulk-update/",
            [
                {
                    "unit_id": 999999,
                    "platform": ListingSyndication.PLATFORM_ZILLOW,
                    "is_active": True,
                },
                {
                    "unit_id": self.unit.id,
                    "platform": ListingSyndication.PLATFORM_ZILLOW,
                    "is_active": False,
                },
            ],
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["not_found"], 2)
        self.assertEqual(len(response.data["errors"]), 2)

    def test_feed_returns_active_and_is_listed_listings_only(self):
        ListingSyndication.objects.create(
            organization=self.organization,
            unit=self.unit,
            platform=ListingSyndication.PLATFORM_ZILLOW,
            is_active=True,
            status=ListingSyndication.STATUS_ACTIVE,
            views=10,
            inquiries=1,
            applications=0,
        )
        ListingSyndication.objects.create(
            organization=self.organization,
            unit=self.unit,
            platform=ListingSyndication.PLATFORM_FACEBOOK,
            is_active=False,
            status=ListingSyndication.STATUS_PAUSED,
            views=200,
            inquiries=12,
            applications=3,
        )

        response = self.client.get("/api/syndication/feed/")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(len(response.data["listings"]), 1)
        listing = response.data["listings"][0]
        self.assertEqual(
            listing["address"], "1200 Riverside Dr, Unit 103, Austin, TX 78702"
        )
        self.assertEqual(listing["pet_policy"], "Cats OK, Dogs OK")
        self.assertIn("Dishwasher", listing["amenities"])
        self.assertIn("/listing/riverside-unit-103", listing["listing_url"])

    def test_analytics_totals_apply_active_listings_only(self):
        ListingSyndication.objects.create(
            organization=self.organization,
            unit=self.unit,
            platform=ListingSyndication.PLATFORM_ZILLOW,
            is_active=True,
            status=ListingSyndication.STATUS_ACTIVE,
            views=130,
            inquiries=12,
            applications=3,
        )
        ListingSyndication.objects.create(
            organization=self.organization,
            unit=self.unit,
            platform=ListingSyndication.PLATFORM_FACEBOOK,
            is_active=False,
            status=ListingSyndication.STATUS_PAUSED,
            views=70,
            inquiries=4,
            applications=1,
        )

        response = self.client.get("/api/syndication/analytics/")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["total_active_listings"], 1)
        self.assertEqual(response.data["total_views"], 130)
        self.assertEqual(response.data["total_inquiries"], 12)
        self.assertEqual(response.data["total_applications"], 3)
        self.assertEqual(len(response.data["by_platform"]), 1)
        self.assertEqual(len(response.data["performance"]), 2)
