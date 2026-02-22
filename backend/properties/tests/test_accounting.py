"""
Comprehensive backend accounting tests for the Phase 1 ledger rollout.
If these tests fail against current behavior, treat the failures as
contract or implementation gaps to address in the accounting module.

Known implementation gap observed while validating against current code:
- POST /api/accounting/journal-entries/ currently raises a 500 error because
  the endpoint validates `entry_date` through `_parse_date_value()` after DRF
  converts it to a `date` object. `date.fromisoformat()` expects a string,
  so create/post lifecycle endpoints that build entries through this endpoint
  (including lock lifecycle tests that rely on this path) fail before persistence.
"""

from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from properties.models import (
    AccountingCategory,
    AccountingPeriod,
    Document,
    JournalEntry,
    JournalEntryLine,
    Lease,
    LateFeeRule,
    Organization,
    OwnerStatement,
    Payment,
    Property,
    RentLedgerEntry,
    Tenant,
    Transaction,
    Unit,
    UserProfile,
    Vendor,
)
from properties.utils import seed_chart_of_accounts


def _to_decimal(value):
    try:
        return Decimal(str(value))
    except (TypeError, ValueError):
        return Decimal("0.00")


class AccountingTestBase(TestCase):
    def setUp(self):
        self.client = APIClient()

        self.user = User.objects.create_user(
            username="landlord",
            email="landlord@acme.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(
            name="Acme Property Group",
            owner=self.user,
        )
        self.organization.plan = Organization.PLAN_ENTERPRISE
        self.organization.save(update_fields=["plan"])
        profile, _ = UserProfile.objects.get_or_create(
            user=self.user,
        )
        profile.role = UserProfile.ROLE_ADMIN
        profile.organization = self.organization
        profile.is_org_admin = True
        profile.email_verified = True
        profile.save(update_fields=["role", "organization", "is_org_admin", "email_verified"])

        seed_chart_of_accounts(self.organization)

        self.property = Property.objects.create(
            organization=self.organization,
            name="Main Street Apt",
            address_line1="100 Main Street",
            address_line2="",
            city="Metropolis",
            state="CA",
            zip_code="90001",
            property_type=Property.PROPERTY_TYPE_RESIDENTIAL,
            description="Test property",
        )

        refresh = RefreshToken.for_user(self.user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {str(refresh.access_token)}")

    def get_account(self, account_code):
        return AccountingCategory.objects.get(
            organization=self.organization,
            account_code=account_code,
        )

    def create_property(self, name="Southpoint Residence"):
        return Property.objects.create(
            organization=self.organization,
            name=name,
            address_line1=f"{name} Address",
            address_line2="",
            city="Metropolis",
            state="CA",
            zip_code="90001",
            property_type=Property.PROPERTY_TYPE_RESIDENTIAL,
            description="Test property",
        )

    def create_posted_journal_entry(
        self,
        payload_lines,
        memo="Manual Journal Entry",
        entry_date="2026-02-14",
        source_type="manual",
        entry_status=JournalEntry.STATUS_POSTED,
    ):
        response = self.client.post(
            "/api/accounting/journal-entries/",
            {
                "organization": self.organization.id,
                "entry_date": entry_date,
                "memo": memo,
                "status": entry_status,
                "source_type": source_type,
                "lines": payload_lines,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        return response.data

    def create_accounting_period(self, period_start=date(2026, 2, 1), period_end=date(2026, 2, 28)):
        response = self.client.post(
            "/api/accounting/periods/",
            {"period_start": str(period_start), "period_end": str(period_end)},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return response.data

    def get_payload_headers(self):
        return {"HTTP_AUTHORIZATION": self.client.defaults.get("HTTP_AUTHORIZATION")}


class TestRecordIncome(AccountingTestBase):
    def test_record_income_creates_posted_journal_entry(self):
        response = self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "150.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "property_id": self.property.id,
                "description": "Rent payment",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        payload = response.data
        journal = payload["journal_entry"]
        lines = journal["lines"]

        self.assertEqual(journal["status"], JournalEntry.STATUS_POSTED)
        self.assertEqual(len(lines), 2)
        account_ids = {line["account"] for line in lines}
        self.assertSetEqual(
            account_ids,
            {self.get_account("4100").id, self.get_account("1020").id},
        )

        journal_obj = JournalEntry.objects.get(id=journal["id"])
        self.assertEqual(journal_obj.status, JournalEntry.STATUS_POSTED)
        self.assertEqual(journal_obj.lines.count(), 2)

    def test_record_income_updates_account_balances(self):
        response = self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "200.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "property_id": self.property.id,
                "description": "Rent payment",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)

        tb = self.client.get(
            "/api/accounting/reports/trial-balance/",
            {"as_of": "2026-02-14"},
            format="json",
        )
        self.assertEqual(tb.status_code, status.HTTP_200_OK)

        rows = {row["account_code"]: row for row in tb.data["rows"]}
        self.assertIn("1020", rows)
        self.assertIn("4100", rows)
        self.assertEqual(_to_decimal(rows["1020"]["debit_total"]), Decimal("200.00"))
        self.assertEqual(_to_decimal(rows["1020"]["credit_total"]), Decimal("0.00"))
        self.assertEqual(_to_decimal(rows["4100"]["debit_total"]), Decimal("0.00"))
        self.assertEqual(_to_decimal(rows["4100"]["credit_total"]), Decimal("200.00"))
        self.assertEqual(
            _to_decimal(tb.data["totals"]["total_debit"]),
            _to_decimal(tb.data["totals"]["total_credit"]),
        )

    def test_record_income_rejects_zero_amount(self):
        response = self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "0.00",
                "revenue_account_id": self.get_account("4100").id,
                "date": "2026-02-14",
                "property_id": self.property.id,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("amount", response.data)

    def test_record_income_rejects_header_account(self):
        response = self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "100.00",
                "revenue_account_id": self.get_account("1000").id,
                "date": "2026-02-14",
                "property_id": self.property.id,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("revenue_account_id", response.data)

    def test_record_income_returns_journal_entry_and_transaction_payload(self):
        response = self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "250.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "property_id": self.property.id,
                "description": "Monthly rent payment",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)

        journal = response.data["journal_entry"]
        transaction = response.data["transaction"]

        self.assertEqual(journal["status"], JournalEntry.STATUS_POSTED)
        self.assertEqual(int(transaction["category"]), self.get_account("4100").id)
        self.assertEqual(int(transaction["property"]), self.property.id)
        self.assertEqual(transaction["transaction_type"], Transaction.TYPE_INCOME)
        self.assertEqual(transaction["journal_entry"], journal["id"])
        self.assertEqual(_to_decimal(transaction["amount"]), Decimal("250.00"))
        self.assertEqual(transaction["description"], "Monthly rent payment")

        line_accounts = {line["account"] for line in journal["lines"]}
        self.assertSetEqual(
            line_accounts,
            {self.get_account("4100").id, self.get_account("1020").id},
        )


class TestRecordExpense(AccountingTestBase):
    def test_record_expense_creates_posted_journal_entry(self):
        response = self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "120.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "property_id": self.property.id,
                "vendor": "FixIt Co",
                "description": "Repair service",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)

        journal = response.data["journal_entry"]
        self.assertEqual(journal["status"], JournalEntry.STATUS_POSTED)
        self.assertEqual(journal["lines"][0]["account"], self.get_account("5100").id)
        self.assertEqual(journal["lines"][1]["account"], self.get_account("1020").id)

    def test_record_expense_appears_in_pnl(self):
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "75.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "property_id": self.property.id,
                "vendor": "FixIt Co",
            },
            format="json",
        )

        pnl = self.client.get(
            "/api/accounting/pnl/",
            {"date_from": "2026-01-01", "date_to": "2026-12-31"},
            format="json",
        )
        self.assertEqual(pnl.status_code, status.HTTP_200_OK)

        categories = {item["category"]: _to_decimal(item["total"]) for item in pnl.data["expenses"]}
        self.assertIn("Repairs & Maintenance", categories)
        self.assertEqual(categories["Repairs & Maintenance"], Decimal("75.00"))

    def test_record_expense_persists_vendor_and_property_on_payload(self):
        property_obj = self.create_property("Northpoint Apartments")
        response = self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "160.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "property_id": property_obj.id,
                "vendor": "FixIt Co",
                "description": "AC service",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)

        journal = response.data["journal_entry"]
        transaction = response.data["transaction"]

        self.assertEqual(int(transaction["property"]), property_obj.id)
        self.assertEqual(transaction["vendor"], "FixIt Co")
        self.assertEqual(transaction["transaction_type"], Transaction.TYPE_EXPENSE)
        self.assertEqual(transaction["category"], self.get_account("5100").id)
        for line in journal["lines"]:
            self.assertEqual(line["property"], property_obj.id)
        self.assertEqual(journal["lines"][0]["account"], self.get_account("5100").id)
        self.assertEqual(journal["lines"][1]["account"], self.get_account("1020").id)


class TestRecordTransfer(AccountingTestBase):
    def test_record_transfer_between_asset_accounts(self):
        response = self.client.post(
            "/api/accounting/record-transfer/",
            {
                "amount": "60.00",
                "from_account_id": self.get_account("1010").id,
                "to_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "description": "Cash transfer",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        journal = response.data

        self.assertEqual(journal["status"], JournalEntry.STATUS_POSTED)
        self.assertEqual(journal["lines"][0]["account"], self.get_account("1010").id)
        self.assertEqual(journal["lines"][1]["account"], self.get_account("1020").id)

        self.assertEqual(_to_decimal(journal["lines"][0]["credit_amount"]), Decimal("60.00"))
        self.assertEqual(_to_decimal(journal["lines"][1]["debit_amount"]), Decimal("60.00"))

    def test_record_transfer_rejects_same_from_and_to_account(self):
        response = self.client.post(
            "/api/accounting/record-transfer/",
            {
                "amount": "50.00",
                "from_account_id": self.get_account("1010").id,
                "to_account_id": self.get_account("1010").id,
                "date": "2026-02-14",
                "description": "Invalid transfer",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("different", str(response.data.get("detail", "")).lower())


class TestJournalEntryLifecycle(AccountingTestBase):
    def _create_draft_entry(self, amount=Decimal("85.00"), memo="Draft JE", source_type="manual"):
        response = self.client.post(
            "/api/accounting/journal-entries/",
            {
                "organization": self.organization.id,
                "entry_date": "2026-02-14",
                "memo": memo,
                "source_type": source_type,
                "status": JournalEntry.STATUS_DRAFT,
                "lines": [
                    {
                        "account": self.get_account("1020").id,
                        "debit_amount": f"{amount}",
                        "credit_amount": "0.00",
                    },
                    {
                        "account": self.get_account("4100").id,
                        "debit_amount": "0.00",
                        "credit_amount": f"{amount}",
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        return response.data

    def _create_posted_entry(self, amount=Decimal("90.00"), memo="Posted JE", source_type="manual"):
        response = self.client.post(
            "/api/accounting/journal-entries/",
            {
                "organization": self.organization.id,
                "entry_date": "2026-02-14",
                "memo": memo,
                "source_type": source_type,
                "status": JournalEntry.STATUS_POSTED,
                "lines": [
                    {
                        "account": self.get_account("1020").id,
                        "debit_amount": f"{amount}",
                        "credit_amount": "0.00",
                    },
                    {
                        "account": self.get_account("4100").id,
                        "debit_amount": "0.00",
                        "credit_amount": f"{amount}",
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return response.data

    def test_create_draft_journal_entry(self):
        data = self._create_draft_entry()
        entry = JournalEntry.objects.get(id=data["id"])
        self.assertEqual(entry.status, JournalEntry.STATUS_DRAFT)
        self.assertEqual(entry.lines.count(), 2)

    def test_post_draft_journal_entry(self):
        draft = self._create_draft_entry()
        response = self.client.post(f"/api/accounting/journal-entries/{draft['id']}/post/", format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        posted = JournalEntry.objects.get(id=draft["id"])
        self.assertEqual(posted.status, JournalEntry.STATUS_POSTED)
        self.assertIsNotNone(posted.posted_at)

    def test_post_rejects_unbalanced_entry(self):
        # Create a draft entry directly in DB with mismatched debits and credits.
        entry = JournalEntry.objects.create(
            organization=self.organization,
            entry_date=date(2026, 2, 14),
            memo="Unbalanced JE",
            status=JournalEntry.STATUS_DRAFT,
            source_type="manual",
            created_by=self.user,
        )
        JournalEntryLine.objects.create(
            journal_entry=entry,
            organization=self.organization,
            account=self.get_account("1020"),
            debit_amount=Decimal("100.00"),
            credit_amount=Decimal("0.00"),
            description="dr",
        )
        JournalEntryLine.objects.create(
            journal_entry=entry,
            organization=self.organization,
            account=self.get_account("4100"),
            debit_amount=Decimal("0.00"),
            credit_amount=Decimal("50.00"),
            description="cr",
        )

        response = self.client.post(f"/api/accounting/journal-entries/{entry.id}/post/", format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("not balanced", response.data.get("detail", ""))

    def test_reverse_posted_journal_entry(self):
        original = self._create_posted_entry()
        response = self.client.post(
            f"/api/accounting/journal-entries/{original['id']}/reverse/",
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        reversal = JournalEntry.objects.get(id=response.data["id"])
        source_entry = JournalEntry.objects.get(id=original["id"])

        self.assertEqual(source_entry.status, JournalEntry.STATUS_REVERSED)
        self.assertEqual(reversal.status, JournalEntry.STATUS_POSTED)
        self.assertEqual(reversal.lines.count(), 2)
        source_lines = source_entry.lines.order_by("id").all()
        reversal_lines = reversal.lines.order_by("id").all()
        for source_line, reverse_line in zip(source_lines, reversal_lines):
            self.assertEqual(reverse_line.debit_amount, source_line.credit_amount)
            self.assertEqual(reverse_line.credit_amount, source_line.debit_amount)

    def test_post_preserves_source_type(self):
        draft = self._create_draft_entry(source_type="transfer")
        response = self.client.post(f"/api/accounting/journal-entries/{draft['id']}/post/", format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        posted = JournalEntry.objects.get(id=draft["id"])
        self.assertEqual(posted.source_type, "transfer")

    def test_create_entry_rejected_in_locked_period(self):
        period = self.create_accounting_period(date(2026, 2, 1), date(2026, 2, 28))
        lock_resp = self.client.post(f"/api/accounting/periods/{period['id']}/lock/", format="json")
        self.assertEqual(lock_resp.status_code, status.HTTP_200_OK)

        for entry_status in (JournalEntry.STATUS_DRAFT, JournalEntry.STATUS_POSTED):
            response = self.client.post(
                "/api/accounting/journal-entries/",
                {
                    "organization": self.organization.id,
                    "entry_date": "2026-02-14",
                    "memo": "JE in locked period",
                    "status": entry_status,
                    "source_type": "manual",
                    "lines": [
                        {
                            "account": self.get_account("1020").id,
                            "debit_amount": "50.00",
                            "credit_amount": "0.00",
                        },
                        {
                            "account": self.get_account("4100").id,
                            "debit_amount": "0.00",
                            "credit_amount": "50.00",
                        },
                    ],
                },
                format="json",
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn("Cannot post or edit entries in a locked period", str(response.data.get("detail", "")))

    def test_void_draft_journal_entry(self):
        draft = self._create_draft_entry()
        response = self.client.post(
            f"/api/accounting/journal-entries/{draft['id']}/void/",
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        draft_from_db = JournalEntry.objects.get(id=draft["id"])
        self.assertEqual(draft_from_db.status, JournalEntry.STATUS_VOIDED)

    def test_void_rejects_posted_entry(self):
        posted = self._create_posted_entry()
        response = self.client.post(
            f"/api/accounting/journal-entries/{posted['id']}/void/",
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Only draft entries", str(response.data.get("detail", "")))

    def test_reverse_rejects_draft_entry(self):
        draft = self._create_draft_entry()
        response = self.client.post(
            f"/api/accounting/journal-entries/{draft['id']}/reverse/",
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("posted entries", response.data.get("detail", ""))


class TestAccountingPeriodLocking(AccountingTestBase):
    def _create_period(self, period_start=date(2026, 2, 1), period_end=date(2026, 2, 28)):
        response = self.client.post(
            "/api/accounting/periods/",
            {
                "period_start": str(period_start),
                "period_end": str(period_end),
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return response.data

    def test_create_accounting_period(self):
        period = self._create_period()
        self.assertIn("id", period)
        self.assertFalse(period["is_locked"])

    def test_lock_period(self):
        period = self._create_period()
        response = self.client.post(f"/api/accounting/periods/{period['id']}/lock/", format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["is_locked"])

    def test_posting_to_locked_period_rejected(self):
        # Create a draft entry inside the test period, then lock the period and block posting.
        draft = self.client.post(
            "/api/accounting/journal-entries/",
            {
                "organization": self.organization.id,
                "entry_date": "2026-02-10",
                "memo": "Draft JE in locked period",
                "status": JournalEntry.STATUS_DRAFT,
                "lines": [
                    {
                        "account": self.get_account("1020").id,
                        "debit_amount": "100.00",
                        "credit_amount": "0.00",
                    },
                    {
                        "account": self.get_account("4100").id,
                        "debit_amount": "0.00",
                        "credit_amount": "100.00",
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(draft.status_code, status.HTTP_201_CREATED)

        period = self._create_period(date(2026, 2, 1), date(2026, 2, 28))
        lock_resp = self.client.post(f"/api/accounting/periods/{period['id']}/lock/", format="json")
        self.assertEqual(lock_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(lock_resp.data["is_locked"])

        post_resp = self.client.post(
            f"/api/accounting/journal-entries/{draft.data['id']}/post/",
            format="json",
        )
        self.assertEqual(post_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("locked period", post_resp.data.get("detail", ""))

    def test_unlock_period_allows_posting(self):
        draft = self.client.post(
            "/api/accounting/journal-entries/",
            {
                "organization": self.organization.id,
                "entry_date": "2026-02-11",
                "memo": "Draft JE in unlock test",
                "status": JournalEntry.STATUS_DRAFT,
                "lines": [
                    {
                        "account": self.get_account("1020").id,
                        "debit_amount": "80.00",
                        "credit_amount": "0.00",
                    },
                    {
                        "account": self.get_account("4100").id,
                        "debit_amount": "0.00",
                        "credit_amount": "80.00",
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(draft.status_code, status.HTTP_201_CREATED)

        period = self._create_period(date(2026, 2, 1), date(2026, 2, 28))
        self.client.post(f"/api/accounting/periods/{period['id']}/lock/", format="json")
        self.client.post(f"/api/accounting/periods/{period['id']}/unlock/", format="json")

        post_resp = self.client.post(
            f"/api/accounting/journal-entries/{draft.data['id']}/post/",
            format="json",
        )
        self.assertEqual(post_resp.status_code, status.HTTP_200_OK)
        entry = JournalEntry.objects.get(id=draft.data["id"])
        self.assertEqual(entry.status, JournalEntry.STATUS_POSTED)
        self.assertIsNotNone(entry.posted_at)


class TestReports(AccountingTestBase):
    def test_trial_balance_zero_on_empty(self):
        response = self.client.get("/api/accounting/reports/trial-balance/", format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["rows"], [])
        self.assertEqual(_to_decimal(response.data["totals"]["total_debit"]), Decimal("0.00"))
        self.assertEqual(_to_decimal(response.data["totals"]["total_credit"]), Decimal("0.00"))

    def test_trial_balance_balances_after_entries(self):
        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "300.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "120.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "vendor": "Vendor",
            },
            format="json",
        )

        response = self.client.get(
            "/api/accounting/reports/trial-balance/",
            {"as_of": "2026-02-15"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            _to_decimal(response.data["totals"]["total_debit"]),
            _to_decimal(response.data["totals"]["total_credit"]),
        )
        self.assertEqual(_to_decimal(response.data["totals"]["total_debit"]), Decimal("420.00"))

    def test_balance_sheet_assets_equal_liabilities_plus_equity(self):
        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "250.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "50.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "vendor": "Vendor",
            },
            format="json",
        )

        response = self.client.get(
            "/api/accounting/reports/balance-sheet/",
            {"as_of": "2026-02-14"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        totals = response.data["totals"]
        total_assets = _to_decimal(totals["total_assets"])
        total_liabilities = _to_decimal(totals["total_liabilities"])
        total_equity = _to_decimal(totals["total_equity"])
        self.assertEqual(total_assets, total_liabilities + total_equity)
        self.assertTrue(response.data["verification"]["is_balanced"])

    def test_pnl_shows_revenue_and_expenses(self):
        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "200.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "80.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "vendor": "Vendor",
            },
            format="json",
        )

        response = self.client.get(
            "/api/accounting/pnl/",
            {"date_from": "2026-02-01", "date_to": "2026-02-28"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        income = {item["category"]: _to_decimal(item["total"]) for item in response.data["income"]}
        expense = {item["category"]: _to_decimal(item["total"]) for item in response.data["expenses"]}

        self.assertEqual(income["Rental Income"], Decimal("200.00"))
        self.assertEqual(expense["Repairs & Maintenance"], Decimal("80.00"))
        self.assertEqual(_to_decimal(response.data["net_income"]), Decimal("120.00"))

    def test_pnl_comparative_report(self):
        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "200.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "80.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "vendor": "Vendor",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "100.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-01-14",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "20.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-01-14",
                "vendor": "Vendor",
            },
            format="json",
        )

        response = self.client.get(
            "/api/accounting/reports/pnl-comparative/",
            {
                "date_from": "2026-02-01",
                "date_to": "2026-02-28",
                "compare_date_from": "2026-01-01",
                "compare_date_to": "2026-01-31",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        self.assertEqual(response.data["current_period"]["date_from"], "2026-02-01")
        self.assertEqual(response.data["current_period"]["date_to"], "2026-02-28")
        self.assertEqual(response.data["compare_period"]["date_from"], "2026-01-01")
        self.assertEqual(response.data["compare_period"]["date_to"], "2026-01-31")

        current_income = {item["category"]: _to_decimal(item["total"]) for item in response.data["current_period"]["income"]}
        compare_income = {item["category"]: _to_decimal(item["total"]) for item in response.data["compare_period"]["income"]}
        current_expenses = {item["category"]: _to_decimal(item["total"]) for item in response.data["current_period"]["expenses"]}
        compare_expenses = {item["category"]: _to_decimal(item["total"]) for item in response.data["compare_period"]["expenses"]}

        self.assertEqual(current_income["Rental Income"], Decimal("200.00"))
        self.assertEqual(compare_income["Rental Income"], Decimal("100.00"))
        self.assertEqual(current_expenses["Repairs & Maintenance"], Decimal("80.00"))
        self.assertEqual(compare_expenses["Repairs & Maintenance"], Decimal("20.00"))

        income_variance = {item["category"]: item for item in response.data["variance"]["income"]}
        expense_variance = {item["category"]: item for item in response.data["variance"]["expenses"]}
        self.assertEqual(_to_decimal(income_variance["Rental Income"]["change"]), Decimal("100.00"))
        self.assertEqual(_to_decimal(expense_variance["Repairs & Maintenance"]["change"]), Decimal("60.00"))
        self.assertAlmostEqual(income_variance["Rental Income"]["change_pct"], 100.0)
        self.assertAlmostEqual(expense_variance["Repairs & Maintenance"]["change_pct"], 300.0)
        self.assertEqual(_to_decimal(response.data["variance"]["net_income_change"]), Decimal("40.00"))
        self.assertAlmostEqual(response.data["variance"]["net_income_change_pct"], 50.0)

    def test_vendor_1099_summary_includes_journal_lines_and_legacy_transactions(self):
        vendor_cash = Vendor.objects.create(organization=self.organization, name="Cash Vendor")
        vendor_expense = Vendor.objects.create(organization=self.organization, name="Expense Vendor")

        over_threshold_entry = JournalEntry.objects.create(
            organization=self.organization,
            entry_date=date(2026, 2, 10),
            memo="Over threshold payment",
            status=JournalEntry.STATUS_POSTED,
        )
        JournalEntryLine.objects.create(
            journal_entry=over_threshold_entry,
            organization=self.organization,
            account=self.get_account("5100"),
            debit_amount=Decimal("550.00"),
            credit_amount=Decimal("0.00"),
            description="Expense payment",
            vendor="Cash Vendor",
        )

        cash_type_entry = JournalEntry.objects.create(
            organization=self.organization,
            entry_date=date(2026, 3, 15),
            memo="Cash payment",
            status=JournalEntry.STATUS_POSTED,
        )
        JournalEntryLine.objects.create(
            journal_entry=cash_type_entry,
            organization=self.organization,
            account=self.get_account("1020"),
            debit_amount=Decimal("0.00"),
            credit_amount=Decimal("250.00"),
            description="Cash payment",
            vendor="Expense Vendor",
        )

        Transaction.objects.create(
            organization=self.organization,
            transaction_type=Transaction.TYPE_EXPENSE,
            category=self.get_account("5100"),
            amount=Decimal("100.00"),
            date=date(2026, 2, 20),
            description="Legacy payment",
            vendor="Cash Vendor",
        )

        response = self.client.get("/api/accounting/reports/1099-summary/", {"tax_year": "2026"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        vendors = {row["vendor_name"]: row for row in response.data["vendors"]}
        self.assertIn("Cash Vendor", vendors)
        self.assertIn("Expense Vendor", vendors)
        self.assertEqual(vendors["Cash Vendor"]["vendor_id"], vendor_cash.id)
        self.assertEqual(vendors["Expense Vendor"]["vendor_id"], vendor_expense.id)
        self.assertEqual(_to_decimal(vendors["Cash Vendor"]["total_paid"]), Decimal("650.00"))
        self.assertTrue(vendors["Cash Vendor"]["requires_1099"])
        self.assertEqual(vendors["Cash Vendor"]["payment_count"], 2)
        self.assertEqual(_to_decimal(vendors["Expense Vendor"]["total_paid"]), Decimal("250.00"))
        self.assertFalse(vendors["Expense Vendor"]["requires_1099"])
        self.assertEqual(vendors["Expense Vendor"]["payment_count"], 1)
        self.assertEqual(response.data["total_1099_vendors"], 1)
        self.assertEqual(_to_decimal(response.data["total_1099_amount"]), Decimal("650.00"))
        self.assertEqual(response.data["tax_year"], 2026)
        self.assertEqual(_to_decimal(response.data["threshold"]), Decimal("600.00"))

    def test_trial_balance_as_of_excludes_future_entries(self):
        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "120.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-03-01",
            },
            format="json",
        )

        response = self.client.get(
            "/api/accounting/reports/trial-balance/",
            {"as_of": "2026-02-28"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["rows"], [])
        self.assertEqual(_to_decimal(response.data["totals"]["total_debit"]), Decimal("0.00"))
        self.assertEqual(_to_decimal(response.data["totals"]["total_credit"]), Decimal("0.00"))

    def test_trial_balance_filters_by_property(self):
        other_property = self.create_property("Other Property")
        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "250.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "property_id": self.property.id,
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "420.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "property_id": other_property.id,
            },
            format="json",
        )

        response = self.client.get(
            "/api/accounting/reports/trial-balance/",
            {"as_of": "2026-02-14", "property_id": self.property.id},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        rows = {row["account_code"]: row for row in response.data["rows"]}
        self.assertIn("1020", rows)
        self.assertIn("4100", rows)
        self.assertEqual(_to_decimal(rows["1020"]["debit_total"]), Decimal("250.00"))
        self.assertEqual(_to_decimal(rows["1020"]["credit_total"]), Decimal("0.00"))
        self.assertEqual(_to_decimal(rows["4100"]["debit_total"]), Decimal("0.00"))
        self.assertEqual(_to_decimal(rows["4100"]["credit_total"]), Decimal("250.00"))
        self.assertEqual(_to_decimal(response.data["totals"]["total_debit"]), Decimal("250.00"))
        self.assertEqual(_to_decimal(response.data["totals"]["total_credit"]), Decimal("250.00"))

    def test_balance_sheet_and_pnl_consistency_with_manual_and_transaction_entries(self):
        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "250.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "50.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-14",
                "vendor": "Vendor",
            },
            format="json",
        )
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("1010").id, "debit_amount": "40.00", "credit_amount": "0.00", "property": self.property.id},
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "40.00", "property": self.property.id},
            ],
            memo="Manual balance sample JE",
            entry_date="2026-02-15",
        )

        trial = self.client.get("/api/accounting/reports/trial-balance/", {"as_of": "2026-02-28"}, format="json")
        self.assertEqual(trial.status_code, status.HTTP_200_OK)

        trial_rows = {row["account_code"]: row for row in trial.data["rows"]}
        self.assertEqual(_to_decimal(trial_rows["1010"]["debit_total"]), Decimal("40.00"))
        self.assertEqual(_to_decimal(trial_rows["1020"]["debit_total"]), Decimal("250.00"))
        self.assertEqual(_to_decimal(trial_rows["1020"]["credit_total"]), Decimal("90.00"))
        self.assertEqual(_to_decimal(trial_rows["4100"]["credit_total"]), Decimal("250.00"))
        self.assertEqual(_to_decimal(trial_rows["5100"]["debit_total"]), Decimal("50.00"))

        pnl = self.client.get(
            "/api/accounting/pnl/",
            {"date_from": "2026-01-01", "date_to": "2026-02-28"},
            format="json",
        )
        self.assertEqual(pnl.status_code, status.HTTP_200_OK)

        balance_sheet = self.client.get(
            "/api/accounting/reports/balance-sheet/",
            {"as_of": "2026-02-28"},
            format="json",
        )
        self.assertEqual(balance_sheet.status_code, status.HTTP_200_OK)

        totals = balance_sheet.data["totals"]
        total_assets = _to_decimal(totals["total_assets"])
        total_liabilities = _to_decimal(totals["total_liabilities"])
        total_equity = _to_decimal(totals["total_equity"])
        self.assertEqual(total_assets, total_liabilities + total_equity)
        self.assertTrue(balance_sheet.data["verification"]["is_balanced"])
        self.assertEqual(_to_decimal(pnl.data["net_income"]), Decimal("200.00"))
        self.assertEqual(_to_decimal(pnl.data["net_income"]), _to_decimal(totals["retained_earnings"]))


class TestAccountingSampleEntries(AccountingTestBase):
    def test_manual_sample_journal_entries_appear_in_reporting(self):
        first_entry = self.create_posted_journal_entry(
            [
                {"account": self.get_account("1020").id, "debit_amount": "100.00", "credit_amount": "0.00"},
                {"account": self.get_account("5100").id, "debit_amount": "0.00", "credit_amount": "100.00"},
            ],
            memo="Sample JE 1",
            entry_date="2026-02-12",
        )
        second_entry = self.create_posted_journal_entry(
            [
                {"account": self.get_account("1010").id, "debit_amount": "0.00", "credit_amount": "75.00"},
                {"account": self.get_account("2010").id, "debit_amount": "75.00", "credit_amount": "0.00"},
            ],
            memo="Sample JE 2",
            entry_date="2026-02-13",
        )
        self.assertEqual(first_entry["status"], JournalEntry.STATUS_POSTED)
        self.assertEqual(second_entry["status"], JournalEntry.STATUS_POSTED)

        trial = self.client.get(
            "/api/accounting/reports/trial-balance/",
            {"as_of": "2026-02-28"},
            format="json",
        )
        self.assertEqual(trial.status_code, status.HTTP_200_OK)
        trial_rows = {row["account_code"]: row for row in trial.data["rows"]}
        self.assertEqual(_to_decimal(trial_rows["1020"]["debit_total"]), Decimal("100.00"))
        self.assertEqual(_to_decimal(trial_rows["5100"]["credit_total"]), Decimal("100.00"))
        self.assertEqual(_to_decimal(trial_rows["1010"]["credit_total"]), Decimal("75.00"))
        self.assertEqual(_to_decimal(trial_rows["2010"]["debit_total"]), Decimal("75.00"))

        pnl = self.client.get("/api/accounting/pnl/", {"date_from": "2026-01-01", "date_to": "2026-02-28"}, format="json")
        self.assertEqual(pnl.status_code, status.HTTP_200_OK)
        self.assertEqual(_to_decimal(pnl.data["net_income"]), Decimal("100.00"))
        self.assertEqual(pnl.data["income"], [])
        self.assertEqual(
            {item["category"]: _to_decimal(item["total"]) for item in pnl.data["expenses"]},
            {"Repairs & Maintenance": Decimal("-100.00")},
        )

        balance_sheet = self.client.get(
            "/api/accounting/reports/balance-sheet/",
            {"as_of": "2026-02-28"},
            format="json",
        )
        self.assertEqual(balance_sheet.status_code, status.HTTP_200_OK)
        self.assertIn("totals", balance_sheet.data)
        self.assertIn("verification", balance_sheet.data)
        self.assertIn("is_balanced", balance_sheet.data["verification"])


class TestGenerateRentCharges(AccountingTestBase):
    def create_active_lease(self, unit_number="R1", monthly_rent=Decimal("1500.00")):
        tenant = Tenant.objects.create(
            organization=self.organization,
            first_name="Rent",
            last_name=f"Tenant{unit_number}",
            email=f"rent.{unit_number.lower()}@acme.test",
            phone="555-1200",
        )
        unit = Unit.objects.create(
            property=self.property,
            organization=self.organization,
            unit_number=unit_number,
            bedrooms=2,
            bathrooms=Decimal("1.0"),
            square_feet=850,
            rent_amount=monthly_rent,
            is_available=False,
        )
        return Lease.objects.create(
            unit=unit,
            tenant=tenant,
            organization=self.organization,
            start_date=date(2025, 1, 1),
            end_date=date(2026, 12, 31),
            monthly_rent=monthly_rent,
            security_deposit=monthly_rent,
            is_active=True,
        )

    def test_generate_charges_creates_posted_journal_entry_and_lines(self):
        lease = self.create_active_lease(unit_number="R101", monthly_rent=Decimal("1800.00"))

        response = self.client.post(
            "/api/accounting/generate-charges/",
            {"month": "2026-02", "dry_run": False},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["generated"], 1)
        self.assertEqual(response.data["skipped"], 0)
        self.assertEqual(_to_decimal(response.data["total_amount"]), Decimal("1800.00"))

        entry = JournalEntry.objects.get(
            organization=self.organization,
            source_type="rent_charge",
            source_id=lease.id,
            entry_date=date(2026, 2, 1),
        )
        self.assertEqual(entry.status, JournalEntry.STATUS_POSTED)
        lines = list(entry.lines.order_by("id"))
        self.assertEqual(len(lines), 2)
        account_ids = {line.account_id for line in lines}
        self.assertSetEqual(account_ids, {self.get_account("1100").id, self.get_account("4100").id})
        self.assertTrue(
            any(_to_decimal(line.debit_amount) == Decimal("1800.00") for line in lines),
            "Expected rent charge debit line for accounts receivable.",
        )
        self.assertTrue(
            any(_to_decimal(line.credit_amount) == Decimal("1800.00") for line in lines),
            "Expected rent charge credit line for rental income.",
        )
        self.assertTrue(
            RentLedgerEntry.objects.filter(
                organization=self.organization,
                lease=lease,
                entry_type=RentLedgerEntry.TYPE_CHARGE,
                date=date(2026, 2, 1),
            ).exists()
        )

    def test_generate_charges_dry_run_does_not_create_entries(self):
        self.create_active_lease(unit_number="R102", monthly_rent=Decimal("1200.00"))

        response = self.client.post(
            "/api/accounting/generate-charges/",
            {"month": "2026-02", "dry_run": True},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["generated"], 1)
        self.assertTrue(response.data["dry_run"])
        self.assertEqual(JournalEntry.objects.filter(organization=self.organization, source_type="rent_charge").count(), 0)
        self.assertEqual(RentLedgerEntry.objects.filter(organization=self.organization, entry_type=RentLedgerEntry.TYPE_CHARGE).count(), 0)

    def test_generate_charges_prevents_duplicates_for_same_lease_month(self):
        lease = self.create_active_lease(unit_number="R103", monthly_rent=Decimal("1450.00"))

        first = self.client.post(
            "/api/accounting/generate-charges/",
            {"month": "2026-02", "dry_run": False},
            format="json",
        )
        self.assertEqual(first.status_code, status.HTTP_200_OK, first.content)
        self.assertEqual(first.data["generated"], 1)

        second = self.client.post(
            "/api/accounting/generate-charges/",
            {"month": "2026-02", "dry_run": False},
            format="json",
        )
        self.assertEqual(second.status_code, status.HTTP_200_OK, second.content)
        self.assertEqual(second.data["generated"], 0)
        self.assertEqual(second.data["skipped"], 1)
        self.assertEqual(
            JournalEntry.objects.filter(
                organization=self.organization,
                source_type="rent_charge",
                source_id=lease.id,
                entry_date=date(2026, 2, 1),
            ).count(),
            1,
        )

    def test_generate_charges_applies_late_fee_for_unpaid_previous_month(self):
        lease = self.create_active_lease(unit_number="R104", monthly_rent=Decimal("1000.00"))

        january = self.client.post(
            "/api/accounting/generate-charges/",
            {"month": "2026-01", "dry_run": False},
            format="json",
        )
        self.assertEqual(january.status_code, status.HTTP_200_OK, january.content)
        self.assertEqual(january.data["generated"], 1)

        LateFeeRule.objects.create(
            organization=self.organization,
            name="Standard Late Fee",
            grace_period_days=0,
            fee_type=LateFeeRule.TYPE_FLAT,
            amount=Decimal("50.00"),
            max_fee=None,
            is_active=True,
            apply_to_all=True,
        )

        february = self.client.post(
            "/api/accounting/generate-charges/",
            {"month": "2026-02", "dry_run": False},
            format="json",
        )
        self.assertEqual(february.status_code, status.HTTP_200_OK, february.content)
        self.assertEqual(february.data["late_fees_created"], 1)

        late_fee_entry = JournalEntry.objects.get(
            organization=self.organization,
            source_type="late_fee",
            source_id=lease.id,
            entry_date=date(2026, 2, 1),
        )
        lines = list(late_fee_entry.lines.order_by("id"))
        self.assertEqual(len(lines), 2)
        account_ids = {line.account_id for line in lines}
        self.assertSetEqual(account_ids, {self.get_account("1100").id, self.get_account("4200").id})
        self.assertTrue(
            any(_to_decimal(line.debit_amount) == Decimal("50.00") for line in lines),
            "Expected late fee debit line for accounts receivable.",
        )
        self.assertTrue(
            any(_to_decimal(line.credit_amount) == Decimal("50.00") for line in lines),
            "Expected late fee credit line for late fee income.",
        )

    def test_rent_roll_includes_charge_status_and_outstanding_balance(self):
        lease = self.create_active_lease(unit_number="R105", monthly_rent=Decimal("900.00"))
        current_month = timezone.localdate().strftime("%Y-%m")

        generate = self.client.post(
            "/api/accounting/generate-charges/",
            {"month": current_month, "dry_run": False},
            format="json",
        )
        self.assertEqual(generate.status_code, status.HTTP_200_OK, generate.content)

        rent_roll = self.client.get("/api/accounting/rent-roll/", format="json")
        self.assertEqual(rent_roll.status_code, status.HTTP_200_OK, rent_roll.content)
        lease_row = next((row for row in rent_roll.data["rows"] if row.get("lease_id") == lease.id), None)
        self.assertIsNotNone(lease_row)
        self.assertTrue(lease_row["charge_generated"])
        self.assertFalse(lease_row["charge_paid"])
        self.assertEqual(_to_decimal(lease_row["outstanding_balance"]), Decimal("900.00"))

        Payment.objects.create(
            lease=lease,
            organization=self.organization,
            amount=Decimal("900.00"),
            payment_date=timezone.localdate(),
            payment_method=Payment.PAYMENT_METHOD_CASH,
            status=Payment.STATUS_COMPLETED,
        )

        rent_roll_after_payment = self.client.get("/api/accounting/rent-roll/", format="json")
        self.assertEqual(rent_roll_after_payment.status_code, status.HTTP_200_OK, rent_roll_after_payment.content)
        updated_row = next((row for row in rent_roll_after_payment.data["rows"] if row.get("lease_id") == lease.id), None)
        self.assertIsNotNone(updated_row)
        self.assertTrue(updated_row["charge_generated"])
        self.assertTrue(updated_row["charge_paid"])
        self.assertEqual(_to_decimal(updated_row["outstanding_balance"]), Decimal("0.00"))


class TestOwnerPortalEndpoints(AccountingTestBase):
    def authenticate(self, username, password):
        user = User.objects.get(username=username)
        refresh = RefreshToken.for_user(user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {str(refresh.access_token)}")

    def setUp(self):
        super().setUp()
        self.today = timezone.now().date()

        self.owner_password = "OwnerPass123!"
        self.owner_user = User.objects.create_user(
            username="owner_user",
            email="owner@acme.test",
            password=self.owner_password,
        )
        owner_profile, _ = UserProfile.objects.get_or_create(user=self.owner_user)
        owner_profile.role = UserProfile.ROLE_OWNER
        owner_profile.organization = self.organization
        owner_profile.is_org_admin = False
        owner_profile.email_verified = True
        owner_profile.save(update_fields=["role", "organization", "is_org_admin", "email_verified"])

        self.tenant = Tenant.objects.create(
            organization=self.organization,
            first_name="Test",
            last_name="Tenant",
            email="tenant.model@acme.test",
            phone="555-0100",
        )
        self.tenant_password = "TenantPass123!"
        self.tenant_user = User.objects.create_user(
            username="tenant_user",
            email="tenant.user@acme.test",
            password=self.tenant_password,
        )
        tenant_profile, _ = UserProfile.objects.get_or_create(user=self.tenant_user)
        tenant_profile.role = UserProfile.ROLE_TENANT
        tenant_profile.organization = self.organization
        tenant_profile.tenant = self.tenant
        tenant_profile.email_verified = True
        tenant_profile.save(update_fields=["role", "organization", "tenant", "email_verified"])

        self.unit = Unit.objects.create(
            property=self.property,
            organization=self.organization,
            unit_number="1A",
            bedrooms=2,
            bathrooms=Decimal("1.0"),
            square_feet=900,
            rent_amount=Decimal("1500.00"),
            is_available=False,
        )
        self.lease = Lease.objects.create(
            unit=self.unit,
            tenant=self.tenant,
            organization=self.organization,
            start_date=self.today - timedelta(days=30),
            end_date=self.today + timedelta(days=335),
            monthly_rent=Decimal("1500.00"),
            security_deposit=Decimal("1500.00"),
            is_active=True,
        )

        Transaction.objects.create(
            organization=self.organization,
            transaction_type=Transaction.TYPE_INCOME,
            category=self.get_account("4100"),
            amount=Decimal("1500.00"),
            date=self.today,
            description="Owner portal income test",
            property=self.property,
            lease=self.lease,
            created_by=self.user,
        )
        Transaction.objects.create(
            organization=self.organization,
            transaction_type=Transaction.TYPE_EXPENSE,
            category=self.get_account("5100"),
            amount=Decimal("500.00"),
            date=self.today,
            description="Owner portal expense test",
            property=self.property,
            created_by=self.user,
        )
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("1020").id, "debit_amount": "1500.00", "credit_amount": "0.00"},
                {"account": self.get_account("4100").id, "debit_amount": "0.00", "credit_amount": "1500.00"},
            ],
            memo="Owner portal income JE",
            entry_date=str(self.today),
        )
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("5100").id, "debit_amount": "500.00", "credit_amount": "0.00"},
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "500.00"},
            ],
            memo="Owner portal expense JE",
            entry_date=str(self.today),
        )

        self.owner_statement = OwnerStatement.objects.create(
            organization=self.organization,
            property=self.property,
            period_start=date(self.today.year, self.today.month, 1),
            period_end=self.today,
            total_income=Decimal("1500.00"),
            total_expenses=Decimal("500.00"),
            net_income=Decimal("1000.00"),
            generated_by=self.user,
            data={"source": "test"},
        )
        self.owner_document = Document.objects.create(
            name="Owner Tax Packet",
            file=SimpleUploadedFile("owner-tax-packet.txt", b"owner test document"),
            organization=self.organization,
            document_type=Document.TYPE_TAX_DOCUMENT,
            uploaded_by=self.user,
            property=self.property,
        )
        self.template_document = Document.objects.create(
            name="Template Document",
            file=SimpleUploadedFile("template.txt", b"template"),
            organization=self.organization,
            document_type=Document.TYPE_OTHER,
            uploaded_by=self.user,
            property=self.property,
            is_template=True,
        )

    def test_owner_dashboard_returns_property_metrics_for_owner(self):
        self.authenticate(self.owner_user.username, self.owner_password)
        response = self.client.get("/api/owner/dashboard/", format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)

        self.assertIn("properties", response.data)
        self.assertIn("portfolio_summary", response.data)
        self.assertEqual(response.data["portfolio_summary"]["total_properties"], 1)
        self.assertEqual(response.data["portfolio_summary"]["total_units"], 1)
        self.assertEqual(response.data["portfolio_summary"]["occupied_units"], 1)

        property_row = response.data["properties"][0]
        self.assertEqual(property_row["id"], self.property.id)
        self.assertEqual(_to_decimal(property_row["monthly_revenue"]), Decimal("1500.00"))
        self.assertEqual(_to_decimal(property_row["ytd_revenue"]), Decimal("1500.00"))
        self.assertEqual(_to_decimal(property_row["ytd_expenses"]), Decimal("500.00"))
        self.assertEqual(_to_decimal(property_row["ytd_net_income"]), Decimal("1000.00"))

    def test_owner_endpoints_allow_landlord_preview(self):
        for endpoint in [
            "/api/owner/dashboard/",
            "/api/owner/properties/",
            "/api/owner/financials/",
            "/api/owner/statements/",
            "/api/owner/documents/",
        ]:
            response = self.client.get(endpoint, format="json")
            self.assertEqual(response.status_code, status.HTTP_200_OK, f"{endpoint}: {response.content}")

    def test_owner_dashboard_forbids_tenant_role(self):
        self.authenticate(self.tenant_user.username, self.tenant_password)
        response = self.client.get("/api/owner/dashboard/", format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_owner_financials_returns_summary_and_property_breakdown(self):
        self.authenticate(self.owner_user.username, self.owner_password)
        response = self.client.get(
            "/api/owner/financials/",
            {
                "date_from": str(self.today - timedelta(days=60)),
                "date_to": str(self.today),
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertIn("summary", response.data)
        self.assertIn("properties", response.data)
        self.assertEqual(_to_decimal(response.data["summary"]["net_income"]), Decimal("1000.00"))
        self.assertTrue(any(row["property_id"] == self.property.id for row in response.data["properties"]))

    def test_owner_statements_and_documents_return_owner_visible_records(self):
        self.authenticate(self.owner_user.username, self.owner_password)

        statements = self.client.get("/api/owner/statements/", format="json")
        self.assertEqual(statements.status_code, status.HTTP_200_OK, statements.content)
        statement_ids = [row["id"] for row in statements.data["statements"]]
        self.assertIn(self.owner_statement.id, statement_ids)

        documents = self.client.get("/api/owner/documents/", format="json")
        self.assertEqual(documents.status_code, status.HTTP_200_OK, documents.content)
        document_ids = [row["id"] for row in documents.data["documents"]]
        self.assertIn(self.owner_document.id, document_ids)
        self.assertNotIn(self.template_document.id, document_ids)

    def test_organization_invite_accepts_owner_role(self):
        response = self.client.post(
            "/api/organization/invite/",
            {"email": "new-owner@acme.test", "role": UserProfile.ROLE_OWNER},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.assertEqual(response.data["role"], UserProfile.ROLE_MANAGER)


class TestAccountingPlaceholderReconciliation(AccountingTestBase):
    def test_import_mapping_and_booking_todo(self):
        self.skipTest("TODO: add import mapping and booking transition assertions in next pass.")

    def test_reconciliation_match_edge_cases_todo(self):
        self.skipTest("TODO: add reconciliation match edge case coverage in next pass.")

    def test_duplicate_and_ambiguous_match_todo(self):
        self.skipTest("TODO: add duplicate/ambiguous-match coverage in next pass.")

