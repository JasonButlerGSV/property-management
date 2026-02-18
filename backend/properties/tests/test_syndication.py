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

    def test_feed_returns_active_listing_payload(self):
        ListingSyndication.objects.create(
            organization=self.organization,
            unit=self.unit,
            platform=ListingSyndication.PLATFORM_ZILLOW,
            status=ListingSyndication.STATUS_ACTIVE,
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

    def test_analytics_returns_totals_and_breakdowns(self):
        ListingSyndication.objects.create(
            organization=self.organization,
            unit=self.unit,
            platform=ListingSyndication.PLATFORM_ZILLOW,
            status=ListingSyndication.STATUS_ACTIVE,
            views=130,
            inquiries=12,
            applications=3,
        )
        ListingSyndication.objects.create(
            organization=self.organization,
            unit=self.unit,
            platform=ListingSyndication.PLATFORM_FACEBOOK,
            status=ListingSyndication.STATUS_PAUSED,
            views=70,
            inquiries=4,
            applications=1,
        )

        response = self.client.get("/api/syndication/analytics/")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["total_active_listings"], 1)
        self.assertEqual(response.data["total_views"], 200)
        self.assertEqual(response.data["total_inquiries"], 16)
        self.assertEqual(response.data["total_applications"], 4)
        self.assertGreaterEqual(len(response.data["by_platform"]), 2)
        self.assertGreaterEqual(len(response.data["performance"]), 2)
