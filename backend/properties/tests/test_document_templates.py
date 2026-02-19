from datetime import date

from django.contrib.auth.models import User
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from properties.models import (
    Document,
    DocumentTemplate,
    Lease,
    Organization,
    Property,
    Tenant,
    Unit,
    UserProfile,
)


class DocumentTemplateApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.user = User.objects.create_user(
            username="template_admin",
            email="template_admin@example.com",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(
            name="Template Org",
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
            {"username": "template_admin", "password": "SecurePass123!"},
            format="json",
        )
        self.assertEqual(token.status_code, status.HTTP_200_OK, token.content)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token.data['access']}")

        self.property = Property.objects.create(
            organization=self.organization,
            name="Sunset Apartments",
            address_line1="123 Main St",
            address_line2="",
            city="Austin",
            state="TX",
            zip_code="73301",
            property_type=Property.PROPERTY_TYPE_RESIDENTIAL,
            description="",
        )
        self.unit = Unit.objects.create(
            property=self.property,
            organization=self.organization,
            unit_number="3B",
            bedrooms=2,
            bathrooms=1,
            square_feet=900,
            rent_amount=1500,
            is_available=False,
        )
        self.tenant = Tenant.objects.create(
            first_name="Alex",
            last_name="Tenant",
            email="alex.tenant@example.com",
            phone="555-555-5555",
            organization=self.organization,
        )
        self.lease = Lease.objects.create(
            unit=self.unit,
            tenant=self.tenant,
            organization=self.organization,
            start_date=date(2026, 1, 1),
            end_date=date(2026, 12, 31),
            monthly_rent=1500,
            security_deposit=1000,
            is_active=True,
        )

    def test_list_templates_lazily_seeds_defaults(self):
        self.assertEqual(DocumentTemplate.objects.filter(organization=self.organization).count(), 0)

        response = self.client.get("/api/document-templates/")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)

        payload = response.data if isinstance(response.data, list) else response.data.get("results", [])
        self.assertGreaterEqual(len(payload), 10)
        template_types = {item["template_type"] for item in payload}
        self.assertIn(DocumentTemplate.TYPE_NOTICE_TO_VACATE, template_types)
        self.assertTrue(
            DocumentTemplate.objects.filter(
                organization=self.organization,
                is_default=True,
                template_type=DocumentTemplate.TYPE_MOVE_IN_CHECKLIST,
            ).exists()
        )

    def test_generate_from_template_creates_pdf_document(self):
        template = DocumentTemplate.objects.create(
            organization=self.organization,
            name="Late Rent Notice Test",
            template_type=DocumentTemplate.TYPE_LATE_RENT_NOTICE,
            content="<h1>Late Rent Notice</h1><p>Tenant {{tenant_name}}</p><p>Due {{amount_due}}</p>",
            is_default=False,
        )

        response = self.client.post(
            "/api/documents/generate-from-template/",
            {
                "template_id": template.id,
                "lease_id": self.lease.id,
                "extra_fields": {
                    "amount_due": "$1,650.00",
                    "due_date": "2026-02-10",
                },
                "output_format": "pdf",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.assertEqual(response.data["output_format"], "pdf")
        self.assertIn("download_url", response.data)

        document = Document.objects.get(id=response.data["document_id"])
        self.assertEqual(document.organization_id, self.organization.id)
        self.assertEqual(document.lease_id, self.lease.id)
        self.assertEqual(document.tenant_id, self.tenant.id)
        self.assertEqual(document.file_type, "pdf")
        self.assertEqual(document.document_type, Document.TYPE_NOTICE)

    def test_document_template_crud(self):
        create_response = self.client.post(
            "/api/document-templates/",
            {
                "name": "Custom Nudge",
                "template_type": "custom",
                "content": "<h1>{{document_title}}</h1><p>{{body_text}}</p>",
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED, create_response.content)
        template_id = create_response.data["id"]

        patch_response = self.client.patch(
            f"/api/document-templates/{template_id}/",
            {"name": "Custom Nudge Updated"},
            format="json",
        )
        self.assertEqual(patch_response.status_code, status.HTTP_200_OK, patch_response.content)
        self.assertEqual(patch_response.data["name"], "Custom Nudge Updated")

        delete_response = self.client.delete(f"/api/document-templates/{template_id}/")
        self.assertEqual(delete_response.status_code, status.HTTP_204_NO_CONTENT, delete_response.content)
        self.assertFalse(DocumentTemplate.objects.filter(id=template_id).exists())
