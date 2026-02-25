from datetime import date

from rest_framework import status

from properties.models import Vendor

from .test_accounting import AccountingTestBase


class VendorBillingDefaultsTests(AccountingTestBase):
    def bill_payload(self, vendor, overrides=None):
        payload = {
            "vendor": vendor.id,
            "description": "Vendor bill test",
            "amount": "100.00",
            "tax_amount": "0.00",
            "bill_date": "2026-02-10",
            "due_date": "2026-02-20",
            "is_recurring": False,
            "recurring_frequency": "",
            "notes": "default test",
        }
        if overrides:
            payload.update(overrides)
        return payload

    def test_bill_create_uses_vendor_default_expense_account_when_missing(self):
        default_account = self.get_account("5100")
        vendor = Vendor.objects.create(
            organization=self.organization,
            name="Auto Bill Vendor",
            default_expense_account=default_account,
        )

        response = self.client.post("/api/bills/", self.bill_payload(vendor), format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.assertEqual(response.data["category"], default_account.id)

        bill = vendor.bills.first()
        self.assertIsNotNone(bill.category)
        self.assertEqual(bill.category.id, default_account.id)

    def test_bill_create_preserves_explicit_category(self):
        explicit_account = self.get_account("5200")
        default_account = self.get_account("5100")
        vendor = Vendor.objects.create(
            organization=self.organization,
            name="Explicit Category Vendor",
            default_expense_account=default_account,
        )

        response = self.client.post(
            "/api/bills/",
            self.bill_payload(vendor, {"category": explicit_account.id}),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.assertEqual(response.data["category"], explicit_account.id)

        bill = vendor.bills.first()
        self.assertEqual(bill.category.id, explicit_account.id)

    def test_bill_create_without_vendor_default_leaves_category_empty(self):
        vendor = Vendor.objects.create(organization=self.organization, name="No Default Vendor")

        response = self.client.post("/api/bills/", self.bill_payload(vendor), format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.assertIsNone(response.data["category"])

        bill = vendor.bills.first()
        self.assertIsNone(bill.category)

    def test_vendor_endpoints_expose_new_fields(self):
        default_account = self.get_account("5200")
        vendor = Vendor.objects.create(
            organization=self.organization,
            name="Vendor With Defaults",
            payment_terms="net_30",
            default_expense_account=default_account,
            insurance_expiry=date(2026, 12, 31),
            insurance_provider="Coverage Co",
            insurance_policy_number="POL-12345",
        )

        detail = self.client.get(f"/api/vendors/{vendor.id}/", format="json")
        self.assertEqual(detail.status_code, status.HTTP_200_OK, detail.content)
        self.assertEqual(detail.data["payment_terms"], "net_30")
        self.assertEqual(detail.data["default_expense_account"], default_account.id)
        self.assertEqual(detail.data["insurance_expiry"], "2026-12-31")
        self.assertEqual(detail.data["insurance_provider"], "Coverage Co")
        self.assertEqual(detail.data["insurance_policy_number"], "POL-12345")

        list_response = self.client.get("/api/vendors/?is_active=true", format="json")
        self.assertEqual(list_response.status_code, status.HTTP_200_OK, list_response.content)
        list_payload = (
            list_response.data["results"]
            if isinstance(list_response.data, dict) and "results" in list_response.data
            else list_response.data
        )
        list_vendor = next(item for item in list_payload if item["id"] == vendor.id)
        self.assertEqual(list_vendor["payment_terms"], "net_30")
        self.assertEqual(list_vendor["default_expense_account"], default_account.id)
        self.assertEqual(list_vendor["insurance_expiry"], "2026-12-31")
        self.assertEqual(list_vendor["insurance_provider"], "Coverage Co")
        self.assertEqual(list_vendor["insurance_policy_number"], "POL-12345")

    def test_vendor_creation_defaults_allows_blank_optional_vendor_fields(self):
        vendor = Vendor.objects.create(organization=self.organization, name="Minimal Vendor")

        response = self.client.get(f"/api/vendors/{vendor.id}/", format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["payment_terms"], "")
        self.assertIsNone(response.data["default_expense_account"])
        self.assertIsNone(response.data["insurance_expiry"])
        self.assertEqual(response.data["insurance_provider"], "")
        self.assertEqual(response.data["insurance_policy_number"], "")
