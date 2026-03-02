from datetime import timedelta

from django.contrib.auth.models import User
from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from properties.models import (
    Lead,
    MaintenanceRequest,
    Organization,
    Property,
    Tenant,
    Unit,
    UserProfile,
    WorkOrder,
)


class ScheduleItemsApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="pm-owner",
            email="pm-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(
            name="Schedule Test Org",
            owner=self.user,
        )
        profile, _ = UserProfile.objects.get_or_create(user=self.user)
        profile.role = UserProfile.ROLE_ADMIN
        profile.organization = self.organization
        profile.is_org_admin = True
        profile.email_verified = True
        profile.save(update_fields=["role", "organization", "is_org_admin", "email_verified"])

        token = self.client.post(
            "/api/token/",
            {"username": "pm-owner", "password": "SecurePass123!"},
            format="json",
        )
        self.assertEqual(token.status_code, status.HTTP_200_OK, token.content)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token.data['access']}")

        self.property = Property.objects.create(
            organization=self.organization,
            name="Riverside",
            address_line1="100 River Rd",
            city="Austin",
            state="TX",
            zip_code="78701",
            property_type=Property.PROPERTY_TYPE_RESIDENTIAL,
            description="Test property",
        )
        self.unit = Unit.objects.create(
            organization=self.organization,
            property=self.property,
            unit_number="101",
            bedrooms=2,
            bathrooms="2",
            square_feet=1200,
            rent_amount="2100.00",
            is_available=True,
            is_listed=True,
            listing_slug="riverside-101",
            listing_title="",
            listing_description="",
            amenities=[""],
            pet_policy="",
        )
        self.tenant = Tenant.objects.create(
            first_name="Jane",
            last_name="Tenant",
            email="jane+tenant@onyx.test",
            phone="555-1212",
            organization=self.organization,
        )

    def _create_tour(self, start_at, status_value=Lead.STAGE_TOUR_SCHEDULED):
        return Lead.objects.create(
            organization=self.organization,
            first_name="Prospect",
            last_name="A",
            email="prospect-a@onyx.test",
            stage=status_value,
            property=self.property,
            unit=self.unit,
            tour_date=start_at,
            tour_notes="At unit",
        )

    def _create_work_order(self, start_at, status_value=WorkOrder.STATUS_ASSIGNED):
        return WorkOrder.objects.create(
            organization=self.organization,
            title="Test WO",
            description="Inspect and clean",
            status=status_value,
            property=self.property,
            unit=self.unit,
            scheduled_date=start_at,
            priority=WorkOrder.PRIORITY_MEDIUM,
        )

    def _create_maintenance_request(self, scheduled_date, status_value=MaintenanceRequest.STATUS_SUBMITTED):
        return MaintenanceRequest.objects.create(
            organization=self.organization,
            unit=self.unit,
            tenant=self.tenant,
            title="Plumbing",
            description="Leaky faucet",
            priority=MaintenanceRequest.PRIORITY_MEDIUM,
            status=status_value,
            category=MaintenanceRequest.CATEGORY_PLUMBING,
            scheduled_date=scheduled_date,
        )

    def test_work_orders_list_endpoint_serializes_property_id_without_server_error(self):
        start_at = timezone.localtime(timezone.now()) + timedelta(hours=3)
        work_order = self._create_work_order(start_at)

        response = self.client.get(
            "/api/work-orders/",
            {
                "ordering": "-created_at",
                "page_size": 500,
            },
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)

        payload = response.data
        self.assertIsInstance(payload, dict)
        self.assertIn("results", payload)
        self.assertGreaterEqual(payload.get("count", 0), 1)

        row = next((item for item in payload["results"] if item["id"] == work_order.id), None)
        self.assertIsNotNone(row, payload)
        self.assertIn("property_id", row)
        self.assertEqual(row["property_id"], self.property.id)

    def test_unauthenticated_user_is_forbidden(self):
        self.client.credentials()
        response = self.client.get("/api/schedule/items/")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED, response.content)

    def test_tenant_user_is_forbidden(self):
        tenant_user = User.objects.create_user(
            username="tenant-reader",
            email="tenant-reader@onyx.test",
            password="SecurePass123!",
        )
        tenant_profile, _ = UserProfile.objects.get_or_create(user=tenant_user)
        tenant_profile.role = UserProfile.ROLE_TENANT
        tenant_profile.organization = self.organization
        tenant_profile.email_verified = True
        tenant_profile.save(update_fields=["role", "organization", "email_verified"])
        tenant_token = self.client.post(
            "/api/token/",
            {"username": "tenant-reader", "password": "SecurePass123!"},
            format="json",
        )
        self.assertEqual(tenant_token.status_code, status.HTTP_200_OK, tenant_token.content)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tenant_token.data['access']}")

        response = self.client.get("/api/schedule/items/")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN, response.content)

    def test_filters_window_type_and_excludes_unscheduled_items(self):
        now = timezone.localtime(timezone.now())
        in_window = now + timedelta(hours=2)
        out_of_window = now + timedelta(days=3)

        scheduled_tour = self._create_tour(in_window)
        out_of_window_tour = self._create_tour(out_of_window)
        Lead.objects.create(
            organization=self.organization,
            first_name="NoDate",
            last_name="Lead",
            email="nodate@onyx.test",
            stage=Lead.STAGE_TOUR_SCHEDULED,
            property=self.property,
            unit=self.unit,
        )
        work_order = self._create_work_order(in_window + timedelta(hours=1))
        maintenance_request = self._create_maintenance_request((in_window + timedelta(days=1)).date())

        start = now.date().isoformat()
        end = (now + timedelta(days=1)).date().isoformat()
        response = self.client.get(
            "/api/schedule/items/",
            {
                "start": start,
                "end": end,
                "types": "tour,work_order,maintenance_request",
            },
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        payload = response.data

        self.assertEqual(payload["count"], 3)
        kinds = sorted(item["kind"] for item in payload["results"])
        self.assertIn("tour", kinds)
        self.assertIn("work_order", kinds)
        self.assertIn("maintenance_request", kinds)

        result_ids = {item["id"] for item in payload["results"]}
        self.assertIn(f"tour:{scheduled_tour.id}", result_ids)
        self.assertNotIn(f"tour:{out_of_window_tour.id}", result_ids)
        self.assertIn(f"work_order:{work_order.id}", result_ids)
        self.assertIn(f"maintenance_request:{maintenance_request.id}", result_ids)

    def test_invalid_date_range_returns_400(self):
        now = timezone.localtime(timezone.now())
        response = self.client.get(
            "/api/schedule/items/",
            {
                "start": (now + timedelta(days=3)).isoformat(),
                "end": now.isoformat(),
            },
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.content)
        self.assertEqual(response.data["detail"], "Invalid date range: end must be after start.")

    def test_end_range_is_capped_to_max_window(self):
        now = timezone.localtime(timezone.now())
        in_range = now + timedelta(days=90)
        out_of_range = now + timedelta(days=170)

        self._create_tour(in_range)
        self._create_tour(out_of_range)

        response = self.client.get(
            "/api/schedule/items/",
            {
                "start": now.date().isoformat(),
                "end": (now + timedelta(days=170)).date().isoformat(),
            },
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["count"], 1)

    def test_paginated_payload_is_stable_and_contiguous(self):
        now = timezone.localtime(timezone.now())
        tours = [
            self._create_tour(now + timedelta(hours=1)),
            self._create_tour(now + timedelta(hours=2)),
            self._create_tour(now + timedelta(hours=3)),
        ]

        first = self.client.get(
            "/api/schedule/items/",
            {"types": "tour", "start": now.date().isoformat(), "end": (now + timedelta(days=1)).date().isoformat(), "page": 1, "page_size": 2},
        )
        self.assertEqual(first.status_code, status.HTTP_200_OK, first.content)
        self.assertEqual(first.data["count"], 3)
        self.assertEqual(first.data["page_size"], 2)
        self.assertIsNone(first.data["previous"])
        self.assertEqual(first.data["next"], 2)
        first_ids = [item["source_id"] for item in first.data["results"]]

        second = self.client.get(
            "/api/schedule/items/",
            {"types": "tour", "start": now.date().isoformat(), "end": (now + timedelta(days=1)).date().isoformat(), "page": 2, "page_size": 2},
        )
        self.assertEqual(second.status_code, status.HTTP_200_OK, second.content)
        self.assertEqual(second.data["previous"], 1)
        self.assertIsNone(second.data["next"])
        second_ids = [item["source_id"] for item in second.data["results"]]

        self.assertEqual(first_ids, sorted(first_ids + second_ids)[:2])
        self.assertEqual(second_ids, sorted(first_ids + second_ids)[2:])
