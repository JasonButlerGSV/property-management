from datetime import date
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth.models import User
from django.test import TestCase

from properties.agent_skills import execute_skill
from properties.models import (
    Organization,
    Property,
    RentalApplication,
    ScreeningRequest,
    Unit,
    UserProfile,
)


class AgentChatResolutionTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="chat-owner",
            email="chat-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(
            name="Chat Resolution Org",
            owner=self.user,
        )
        profile, _ = UserProfile.objects.get_or_create(user=self.user)
        profile.role = UserProfile.ROLE_ADMIN
        profile.organization = self.organization
        profile.is_org_admin = True
        profile.email_verified = True
        profile.save(update_fields=["role", "organization", "is_org_admin", "email_verified"])

        self.property = Property.objects.create(
            organization=self.organization,
            name="Evergreen Plaza",
            address_line1="100 Main St",
            city="Austin",
            state="TX",
            zip_code="78701",
            property_type=Property.PROPERTY_TYPE_SINGLE_FAMILY,
        )
        self.unit = Unit.objects.create(
            organization=self.organization,
            property=self.property,
            unit_number="101",
            bedrooms=2,
            bathrooms=Decimal("1.0"),
            square_feet=950,
            rent_amount=Decimal("1850.00"),
            is_available=True,
        )

    def _create_application(self, first_name, last_name, email, status=RentalApplication.STATUS_SUBMITTED):
        return RentalApplication.objects.create(
            organization=self.organization,
            unit=self.unit,
            status=status,
            first_name=first_name,
            last_name=last_name,
            email=email,
            phone="555-0100",
            date_of_birth=date(1993, 5, 17),
            current_address="10 First Ave",
            current_city="Austin",
            current_state="TX",
            current_zip="78702",
            current_landlord_name="Prior Landlord",
            current_landlord_phone="555-0109",
            reason_for_moving="Relocating",
            employer_name="Acme",
            employer_phone="555-0110",
            job_title="Engineer",
            consent_background_check=True,
            consent_credit_check=True,
            electronic_signature="Avery Vasquez",
        )

    def test_run_screening_resolves_unique_applicant_name(self):
        application = self._create_application("Avery", "Vasquez", "avery.unique@onyx.test")

        result = execute_skill(
            "rental.run_screening",
            {"applicant_name": "Avery Vasquez"},
            self.organization,
            self.user,
        )

        self.assertTrue(result.get("success"), result)
        self.assertEqual(result.get("application_id"), application.id)
        self.assertIsInstance(result.get("screening_id"), int)
        self.assertTrue(
            ScreeningRequest.objects.filter(
                organization=self.organization,
                application=application,
            ).exists()
        )

    def test_run_screening_disambiguates_duplicate_names_without_mutation(self):
        first = self._create_application("Avery", "Vasquez", "avery.one@onyx.test")
        second = self._create_application("Avery", "Vasquez", "avery.two@onyx.test")

        result = execute_skill(
            "rental.run_screening",
            {"applicant_name": "Avery Vasquez"},
            self.organization,
            self.user,
        )

        self.assertFalse(result.get("success"), result)
        self.assertTrue(result.get("requires_disambiguation"), result)
        candidate_ids = sorted([item.get("application_id") for item in result.get("candidates", []) if item.get("application_id")])
        self.assertEqual(candidate_ids, sorted([first.id, second.id]))
        self.assertEqual(
            ScreeningRequest.objects.filter(
                organization=self.organization,
                application__in=[first, second],
            ).count(),
            0,
        )

    @patch("properties.agent_skills.send_screening_consent_request")
    def test_send_screening_consent_uses_existing_screening_for_unique_name(self, send_consent_mock):
        application = self._create_application("Avery", "Vasquez", "avery.screened@onyx.test")
        run_result = execute_skill(
            "rental.run_screening",
            {"application_id": application.id},
            self.organization,
            self.user,
        )
        self.assertTrue(run_result.get("success"), run_result)

        result = execute_skill(
            "send_screening_consent",
            {"applicant_name": "Avery Vasquez"},
            self.organization,
            self.user,
        )

        self.assertTrue(result.get("success"), result)
        self.assertEqual(result.get("application_id"), application.id)
        self.assertEqual(result.get("screening_id"), run_result.get("screening_id"))
        send_consent_mock.assert_called_once()

    @patch("properties.agent_skills.send_screening_consent_request")
    def test_send_screening_consent_creates_screening_when_missing(self, send_consent_mock):
        application = self._create_application("Avery", "Vasquez", "avery.newscreen@onyx.test")
        self.assertFalse(
            ScreeningRequest.objects.filter(
                organization=self.organization,
                application=application,
            ).exists()
        )

        result = execute_skill(
            "send_screening_consent",
            {"applicant_name": "Avery Vasquez"},
            self.organization,
            self.user,
        )

        self.assertTrue(result.get("success"), result)
        self.assertEqual(result.get("application_id"), application.id)
        self.assertIsInstance(result.get("screening_id"), int)
        self.assertTrue(
            ScreeningRequest.objects.filter(
                organization=self.organization,
                application=application,
            ).exists()
        )
        send_consent_mock.assert_called_once()

    def test_run_screening_requires_id_or_name(self):
        result = execute_skill(
            "rental.run_screening",
            {},
            self.organization,
            self.user,
        )

        self.assertFalse(result.get("success"), result)
        self.assertIn("application_id or applicant_name", f"{result.get('error', '')}")

