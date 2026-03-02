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
import os
from types import SimpleNamespace
from unittest.mock import Mock, patch

from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.db.models import Sum
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from properties.models import (
    AccountingCategory,
    AccountingPeriod,
    Budget,
    Document,
    BankReconciliation,
    ImportedTransaction,
    JournalEntry,
    JournalEntryLine,
    Lease,
    LateFeeRule,
    ManagementFeeRule,
    Organization,
    ReconciliationMatch,
    OwnerStatement,
    OwnerDistribution,
    SecurityDepositDisposition,
    SecurityDepositLedger,
    Payment,
    Property,
    RentLedgerEntry,
    Tenant,
    Transaction,
    Unit,
    UserProfile,
    LeaseEscalationRule,
    LeaseRentHistory,
    Vendor,
)
from properties.lease_escalations import (
    apply_escalation,
    preview_escalation_schedule,
)
from properties.accounting_periods import close_period, ensure_period_open
from properties.utils import seed_chart_of_accounts
from properties.payment_posting import post_payment
from properties.owner_distributions import (
    cancel_distribution,
    compute_distributable,
    create_distribution,
    post_distribution,
)
from properties.report_pdf_views import build_report_pdf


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

    def authenticate(self, username, password):
        user = User.objects.get(username=username)
        refresh = RefreshToken.for_user(user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {str(refresh.access_token)}")

    def create_reconciliation_journal_entry(self, *, entry_date, amount, debit_account_code="1020", credit_account_code="4100", memo="Reconciliation JE"):
        debit_account = self.get_account(debit_account_code)
        credit_account = self.get_account(credit_account_code)
        entry = JournalEntry.objects.create(
            organization=self.organization,
            entry_date=entry_date,
            memo=memo,
            status=JournalEntry.STATUS_POSTED,
            source_type="test",
        )
        JournalEntryLine.objects.create(
            journal_entry=entry,
            organization=self.organization,
            account=debit_account,
            debit_amount=amount,
            credit_amount=Decimal("0.00"),
        )
        JournalEntryLine.objects.create(
            journal_entry=entry,
            organization=self.organization,
            account=credit_account,
            debit_amount=Decimal("0.00"),
            credit_amount=amount,
        )
        return entry

    def create_booked_imported_transaction(self, *, amount, entry, entry_date, description="Bank statement row"):
        return ImportedTransaction.objects.create(
            organization=self.organization,
            date=entry_date,
            description=description,
            amount=amount,
            status=ImportedTransaction.STATUS_BOOKED,
            journal_entry=entry,
        )

    def create_org_user(self, *, username, email, password="SecurePass123!", role=UserProfile.ROLE_MANAGER):
        user = User.objects.create_user(
            username=username,
            email=email,
            password=password,
        )
        organization = Organization.objects.create(
            name=f"{username} organization",
            owner=user,
            plan=Organization.PLAN_ENTERPRISE,
        )
        profile, _ = UserProfile.objects.get_or_create(user=user)
        profile.role = role
        profile.organization = organization
        profile.is_org_admin = role == UserProfile.ROLE_ADMIN
        profile.email_verified = True
        profile.save(update_fields=["role", "organization", "is_org_admin", "email_verified"])
        return user, organization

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

    def create_lease_for_escalation(
        self,
        *,
        monthly_rent=Decimal("1000.00"),
        start_date=date(2026, 1, 1),
        end_date=date(2027, 1, 1),
        security_deposit=Decimal("1000.00"),
    ):
        tenant = Tenant.objects.create(
            organization=self.organization,
            first_name="Jane",
            last_name="Renter",
            email="tenant@example.test",
            phone="555-0100",
            stripe_customer_id="",
            stripe_payment_method_id="",
        )
        unit = Unit.objects.create(
            organization=self.organization,
            property=self.property,
            unit_number="A1",
            bedrooms=1,
            bathrooms=Decimal("1.00"),
            square_feet=750,
            rent_amount=monthly_rent,
            is_available=True,
            is_listed=False,
            listing_title="",
            listing_description="",
            listing_photos=[],
            listing_amenities=[],
            listing_available_date=start_date,
            listing_lease_term="12 months",
            listing_deposit=security_deposit,
            listing_slug="",
            listing_contact_email="owner@example.test",
            listing_contact_phone="555-0200",
            pet_policy="",
            amenities=[],
            available_date=start_date,
            virtual_tour_url="",
        )
        return Lease.objects.create(
            organization=self.organization,
            unit=unit,
            tenant=tenant,
            start_date=start_date,
            end_date=end_date,
            monthly_rent=monthly_rent,
            security_deposit=security_deposit,
        )

    def create_escalation_rule(self, lease, **kwargs):
        rule_kwargs = dict(
            escalation_type=kwargs.pop(
                "escalation_type", LeaseEscalationRule.ESCALATION_TYPE_FIXED_AMOUNT
            ),
            value=kwargs.pop("value", Decimal("25.00")),
            effective_date=kwargs.pop("effective_date", date(2026, 1, 1)),
            frequency_months=kwargs.pop("frequency_months", 12),
            **kwargs,
        )
        return LeaseEscalationRule.objects.create(
            lease=lease,
            organization=self.organization,
            **rule_kwargs,
        )


class TestAccountingPlanAccess(AccountingTestBase):
    def test_accounting_endpoints_allow_basic_pro_and_enterprise_plans(self):
        for plan in (
            Organization.PLAN_BASIC,
            Organization.PLAN_PRO,
            Organization.PLAN_ENTERPRISE,
        ):
            with self.subTest(plan=plan):
                self.organization.plan = plan
                self.organization.save(update_fields=["plan"])

                dashboard_response = self.client.get("/api/accounting/dashboard/")
                self.assertEqual(
                    dashboard_response.status_code,
                    status.HTTP_200_OK,
                    dashboard_response.content,
                )

                trial_response = self.client.get("/api/accounting/reports/trial-balance/")
                self.assertEqual(
                    trial_response.status_code,
                    status.HTTP_200_OK,
                    trial_response.content,
                )


class TestAccountingCategoryPnlMapping(AccountingTestBase):
    def test_seeded_chart_accounts_have_deterministic_pnl_mapping(self):
        rental_income = self.get_account("4100")
        self.assertEqual(rental_income.pnl_section, AccountingCategory.PNL_SECTION_REVENUE)
        self.assertTrue(rental_income.include_in_noi)
        self.assertGreater(rental_income.pnl_sort_order, 0)

        depreciation = self.get_account("5900")
        self.assertEqual(depreciation.pnl_section, AccountingCategory.PNL_SECTION_NON_OPERATING_EXPENSE)
        self.assertFalse(depreciation.include_in_noi)

        cash_account = self.get_account("1020")
        self.assertEqual(cash_account.pnl_section, "")
        self.assertFalse(cash_account.include_in_noi)

    def test_create_account_rejects_invalid_pnl_section_for_account_type(self):
        response = self.client.post(
            "/api/accounting/categories/",
            {
                "name": "Invalid Asset Mapping",
                "category_type": AccountingCategory.TYPE_EXPENSE,
                "account_type": AccountingCategory.ACCOUNT_TYPE_ASSET,
                "normal_balance": AccountingCategory.NORMAL_BALANCE_DEBIT,
                "account_code": "1099",
                "pnl_section": AccountingCategory.PNL_SECTION_REVENUE,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.content)
        self.assertIn("pnl_section", response.data)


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

    def test_ensure_period_open_blocks_locked_period(self):
        self.create_accounting_period(date(2026, 2, 1), date(2026, 2, 28))
        AccountingPeriod.objects.update_or_create(
            organization=self.organization,
            period_start=date(2026, 2, 1),
            period_end=date(2026, 2, 28),
            defaults={"is_locked": True},
        )
        with self.assertRaises(ValidationError):
            ensure_period_open(self.organization, date(2026, 2, 15))

    def test_ensure_period_open_allows_unlocked_period(self):
        AccountingPeriod.objects.create(
            organization=self.organization,
            period_start=date(2026, 2, 1),
            period_end=date(2026, 2, 28),
            is_locked=False,
        )
        self.assertIsNone(ensure_period_open(self.organization, date(2026, 2, 15)))

    def test_close_period_stores_snapshot(self):
        period = AccountingPeriod.objects.create(
            organization=self.organization,
            period_start=date(2026, 2, 1),
            period_end=date(2026, 2, 28),
        )
        self.create_reconciliation_journal_entry(
            entry_date=date(2026, 2, 14),
            amount=Decimal("175.00"),
        )
        result = close_period(self.organization, period, requested_by=self.user)
        period.refresh_from_db()
        self.assertTrue(period.is_locked)
        self.assertIsNotNone(period.close_snapshot)
        self.assertEqual(period.close_snapshot["is_balanced"], True)
        self.assertEqual(period.close_snapshot["total_debits"], "175.00")
        self.assertEqual(period.close_snapshot["total_credits"], "175.00")
        self.assertEqual(period.close_snapshot["delta"], "0.00")
        self.assertEqual(result["snapshot"]["period_id"], period.id)
        self.assertEqual(result["warning"], False)

    def test_close_period_warns_on_imbalance(self):
        period = AccountingPeriod.objects.create(
            organization=self.organization,
            period_start=date(2026, 2, 1),
            period_end=date(2026, 2, 28),
        )
        self.create_reconciliation_journal_entry(
            entry_date=date(2026, 2, 15),
            amount=Decimal("100.00"),
            debit_account_code="1020",
            credit_account_code="4100",
            memo="Balanced 100",
        )
        journal_entry = JournalEntry.objects.create(
            organization=self.organization,
            entry_date=date(2026, 2, 16),
            memo="Unbalanced",
            status=JournalEntry.STATUS_DRAFT,
            source_type="manual",
        )
        JournalEntryLine.objects.create(
            journal_entry=journal_entry,
            organization=self.organization,
            account=self.get_account("1020"),
            debit_amount=Decimal("60.00"),
            credit_amount=Decimal("0.00"),
        )
        result = close_period(self.organization, period, requested_by=self.user)
        period.refresh_from_db()
        self.assertTrue(period.is_locked)
        self.assertTrue(result["warning"])
        self.assertEqual(result["snapshot"]["delta"], "60.00")

    def test_locked_period_blocks_manual_je(self):
        _ = AccountingPeriod.objects.create(
            organization=self.organization,
            period_start=date(2026, 2, 1),
            period_end=date(2026, 2, 28),
            is_locked=True,
        )
        response = self.client.post(
            "/api/accounting/journal-entries/",
            {
                "organization": self.organization.id,
                "entry_date": "2026-02-14",
                "memo": "Blocked JE",
                "status": JournalEntry.STATUS_POSTED,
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

    def test_locked_period_blocks_je_delete(self):
        draft = self.client.post(
            "/api/accounting/journal-entries/",
            {
                "organization": self.organization.id,
                "entry_date": "2026-02-20",
                "memo": "JE delete lock",
                "status": JournalEntry.STATUS_DRAFT,
                "source_type": "manual",
                "lines": [
                    {
                        "account": self.get_account("1020").id,
                        "debit_amount": "70.00",
                        "credit_amount": "0.00",
                    },
                    {
                        "account": self.get_account("4100").id,
                        "debit_amount": "0.00",
                        "credit_amount": "70.00",
                    },
                ],
            },
            format="json",
        )
        self.assertEqual(draft.status_code, status.HTTP_201_CREATED)
        period = AccountingPeriod.objects.create(
            organization=self.organization,
            period_start=date(2026, 2, 1),
            period_end=date(2026, 2, 28),
            is_locked=True,
        )
        response = self.client.delete(f"/api/accounting/journal-entries/{draft.data['id']}/", format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(JournalEntry.objects.filter(id=draft.data["id"]).exists())

    def test_unlock_requires_admin(self):
        period = self._create_period()
        non_admin_user = User.objects.create_user(
            username="period_manager",
            email="period.manager@acme.test",
            password="SecurePass123!",
        )
        non_admin_profile, _ = UserProfile.objects.get_or_create(user=non_admin_user)
        non_admin_profile.role = UserProfile.ROLE_MANAGER
        non_admin_profile.organization = self.organization
        non_admin_profile.is_org_admin = False
        non_admin_profile.email_verified = True
        non_admin_profile.save(update_fields=["role", "organization", "is_org_admin", "email_verified"])
        self.authenticate("period_manager", "SecurePass123!")

        lock_response = self.client.post(f"/api/accounting/periods/{period['id']}/lock/", format="json")
        self.assertEqual(lock_response.status_code, status.HTTP_403_FORBIDDEN)
        unlock_response = self.client.post(f"/api/accounting/periods/{period['id']}/unlock/", format="json")
        self.assertEqual(unlock_response.status_code, status.HTTP_403_FORBIDDEN)


class TestReports(AccountingTestBase):
    def test_build_report_pdf_helper_returns_non_empty_pdf(self):
        response = build_report_pdf(
            title="Test Report",
            subtitle="Subtitle",
            headers=["Label", "Amount"],
            rows=[
                {"kind": "section", "label": "Section"},
                {"kind": "data", "values": ["Line Item", Decimal("10.00")]},
                {"kind": "summary", "values": ["Total", Decimal("10.00")]},
            ],
            filename="test-report.pdf",
            organization_name="Test Org",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertIn("attachment; filename=", response["Content-Disposition"])
        self.assertGreater(len(response.content), 100)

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
        self.assertIn("statement", response.data)
        sections = {section["section"]: section for section in response.data["statement"]["sections"]}
        self.assertIn(AccountingCategory.PNL_SECTION_REVENUE, sections)
        self.assertIn(AccountingCategory.PNL_SECTION_OPERATING_EXPENSE, sections)
        revenue_rows = sections[AccountingCategory.PNL_SECTION_REVENUE]["rows"]
        operating_expense_rows = sections[AccountingCategory.PNL_SECTION_OPERATING_EXPENSE]["rows"]
        self.assertTrue(any(row["account_name"] == "Rental Income" for row in revenue_rows))
        self.assertTrue(any(row["account_name"] == "Repairs & Maintenance" for row in operating_expense_rows))
        self.assertEqual(
            _to_decimal(response.data["statement"]["totals"]["gross_revenue"]),
            Decimal("200.00"),
        )
        self.assertEqual(
            _to_decimal(response.data["statement"]["totals"]["total_operating_expenses"]),
            Decimal("80.00"),
        )
        self.assertEqual(
            _to_decimal(response.data["statement"]["totals"]["noi"]),
            Decimal("120.00"),
        )
        self.assertEqual(
            _to_decimal(response.data["statement"]["totals"]["net_income"]),
            Decimal("120.00"),
        )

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

    def test_dashboard_kpi_uses_current_month_when_activity_exists(self):
        today = timezone.localdate()
        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "400.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": str(today),
                "property_id": self.property.id,
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "150.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": str(today),
                "vendor": "Vendor",
                "property_id": self.property.id,
            },
            format="json",
        )

        response = self.client.get(
            "/api/accounting/dashboard/",
            {"property_id": self.property.id},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)

        month_start = date(today.year, today.month, 1)
        next_month = date(today.year + (1 if today.month == 12 else 0), 1 if today.month == 12 else today.month + 1, 1)
        month_end = next_month - timedelta(days=1)
        self.assertEqual(_to_decimal(response.data["kpi_income"]), Decimal("400.00"))
        self.assertEqual(_to_decimal(response.data["kpi_expenses"]), Decimal("150.00"))
        self.assertEqual(_to_decimal(response.data["kpi_noi"]), Decimal("250.00"))
        self.assertEqual(response.data["kpi_period_start"], str(month_start))
        self.assertEqual(response.data["kpi_period_end"], str(month_end))
        self.assertFalse(response.data["kpi_is_fallback"])
        self.assertEqual(response.data["kpi_basis"], "accrual")

    def test_dashboard_kpi_falls_back_to_latest_accrual_month(self):
        today = timezone.localdate()
        current_month_start = date(today.year, today.month, 1)
        previous_month_start = (
            date(current_month_start.year - 1, 12, 1)
            if current_month_start.month == 1
            else date(current_month_start.year, current_month_start.month - 1, 1)
        )
        previous_month_entry_date = date(previous_month_start.year, previous_month_start.month, 15)
        next_month = date(
            previous_month_start.year + (1 if previous_month_start.month == 12 else 0),
            1 if previous_month_start.month == 12 else previous_month_start.month + 1,
            1,
        )
        previous_month_end = next_month - timedelta(days=1)

        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "225.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": str(previous_month_entry_date),
                "property_id": self.property.id,
            },
            format="json",
        )

        response = self.client.get(
            "/api/accounting/dashboard/",
            {"property_id": self.property.id},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(_to_decimal(response.data["total_income_current_month"]), Decimal("0.00"))
        self.assertEqual(_to_decimal(response.data["total_expenses_current_month"]), Decimal("0.00"))
        self.assertEqual(_to_decimal(response.data["kpi_income"]), Decimal("225.00"))
        self.assertEqual(_to_decimal(response.data["kpi_expenses"]), Decimal("0.00"))
        self.assertTrue(response.data["kpi_is_fallback"])
        self.assertEqual(response.data["kpi_period_start"], str(previous_month_start))
        self.assertEqual(response.data["kpi_period_end"], str(previous_month_end))
        self.assertEqual(response.data["latest_activity_start"], str(previous_month_start))
        self.assertEqual(response.data["latest_activity_end"], str(previous_month_end))

    def test_dashboard_kpi_metadata_fields_are_present_when_empty(self):
        response = self.client.get("/api/accounting/dashboard/", format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertIn("kpi_income", response.data)
        self.assertIn("kpi_expenses", response.data)
        self.assertIn("kpi_noi", response.data)
        self.assertIn("kpi_period_start", response.data)
        self.assertIn("kpi_period_end", response.data)
        self.assertIn("kpi_is_fallback", response.data)
        self.assertIn("kpi_basis", response.data)
        self.assertIn("latest_activity_start", response.data)
        self.assertIn("latest_activity_end", response.data)
        self.assertIsInstance(response.data["kpi_is_fallback"], bool)
        self.assertEqual(response.data["kpi_basis"], "accrual")

    def test_pnl_meta_reports_latest_activity_for_scope(self):
        today = timezone.localdate()
        month_start = date(today.year, today.month, 1)
        next_month = date(today.year + (1 if today.month == 12 else 0), 1 if today.month == 12 else today.month + 1, 1)
        month_end = next_month - timedelta(days=1)
        entry_date = date(today.year, today.month, 2)

        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "300.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": str(entry_date),
                "property_id": self.property.id,
            },
            format="json",
        )

        with_activity = self.client.get(
            "/api/accounting/pnl/",
            {
                "date_from": str(month_start),
                "date_to": str(month_end),
                "property_id": self.property.id,
            },
            format="json",
        )
        self.assertEqual(with_activity.status_code, status.HTTP_200_OK, with_activity.content)
        self.assertTrue(with_activity.data["meta"]["has_activity"])
        self.assertEqual(with_activity.data["meta"]["latest_activity_start"], str(month_start))
        self.assertEqual(with_activity.data["meta"]["basis"], "accrual")

        other_property = self.create_property("No Activity Scope")
        without_activity = self.client.get(
            "/api/accounting/pnl/",
            {
                "date_from": str(month_start),
                "date_to": str(month_end),
                "property_id": other_property.id,
            },
            format="json",
        )
        self.assertEqual(without_activity.status_code, status.HTTP_200_OK, without_activity.content)
        self.assertFalse(without_activity.data["meta"]["has_activity"])
        self.assertIsNone(without_activity.data["meta"]["latest_activity_start"])
        self.assertIsNone(without_activity.data["meta"]["latest_activity_end"])
        self.assertEqual(without_activity.data["meta"]["basis"], "accrual")

    def test_pdf_report_endpoints_return_pdf_content(self):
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
            "/api/accounting/record-expense/",
            {
                "amount": "95.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-15",
                "vendor": "Vendor",
                "property_id": self.property.id,
            },
            format="json",
        )
        owner_statement_response = self.client.post(
            "/api/accounting/owner-statements/generate/",
            {
                "property_id": self.property.id,
                "period_start": "2026-02-01",
                "period_end": "2026-02-28",
            },
            format="json",
        )
        self.assertEqual(owner_statement_response.status_code, status.HTTP_201_CREATED, owner_statement_response.content)

        pdf_requests = [
            ("/api/accounting/reports/pnl/pdf/", {"date_from": "2026-02-01", "date_to": "2026-02-28", "property_id": self.property.id}),
            ("/api/accounting/reports/trial-balance/pdf/", {"as_of": "2026-02-28", "property_id": self.property.id}),
            ("/api/accounting/reports/balance-sheet/pdf/", {"as_of": "2026-02-28", "property_id": self.property.id}),
            ("/api/accounting/reports/general-ledger/pdf/", {"date_from": "2026-02-01", "date_to": "2026-02-28", "property_id": self.property.id}),
            ("/api/accounting/rent-roll/pdf/", {"property_id": self.property.id}),
            ("/api/accounting/tax-report/pdf/", {"year": "2026", "property_id": self.property.id}),
            ("/api/owner/statements/pdf/", {"date_from": "2026-02-01", "date_to": "2026-02-28", "property_id": self.property.id}),
        ]
        for endpoint, params in pdf_requests:
            response = self.client.get(endpoint, params, format="json")
            self.assertEqual(response.status_code, status.HTTP_200_OK, f"{endpoint} failed: {response.content}")
            self.assertEqual(response["Content-Type"], "application/pdf")
            self.assertIn("attachment; filename=", response["Content-Disposition"])
            self.assertGreater(len(response.content), 100)

    def test_vendor_1099_summary_enforces_bill_payment_gl_and_1099_eligibility(self):
        vendor_eligible = Vendor.objects.create(
            organization=self.organization,
            name="Acme Contractor",
            is_1099_eligible=True,
            tax_id="12-3456789",
            address="100 Main St",
        )
        vendor_eligible_exact = Vendor.objects.create(
            organization=self.organization,
            name="Exact Threshold LLC",
            is_1099_eligible=True,
            tax_id="98-7654321",
            address="200 River Rd",
        )
        vendor_non_eligible = Vendor.objects.create(organization=self.organization, name="Ineligible Vendor", is_1099_eligible=False)

        qualifying_entry = JournalEntry.objects.create(
            organization=self.organization,
            entry_date=date(2026, 2, 10),
            memo="Qualifying bill payment",
            status=JournalEntry.STATUS_POSTED,
            source_type="bill_payment",
        )
        JournalEntryLine.objects.create(
            journal_entry=qualifying_entry,
            organization=self.organization,
            account=self.get_account("5100"),
            debit_amount=Decimal("600.00"),
            credit_amount=Decimal("0.00"),
            description="Expense payment",
            vendor="acme contractor",
        )

        exact_threshold_entry = JournalEntry.objects.create(
            organization=self.organization,
            entry_date=date(2026, 3, 15),
            memo="Exact threshold bill payment",
            status=JournalEntry.STATUS_POSTED,
            source_type="bill_payment",
        )
        JournalEntryLine.objects.create(
            journal_entry=exact_threshold_entry,
            organization=self.organization,
            account=self.get_account("5100"),
            debit_amount=Decimal("650.00"),
            credit_amount=Decimal("0.00"),
            description="Expense payment",
            vendor="exact threshold llc",
        )

        ignored_source_entry = JournalEntry.objects.create(
            organization=self.organization,
            entry_date=date(2026, 1, 20),
            memo="Manual source should be ignored",
            status=JournalEntry.STATUS_POSTED,
            source_type="manual",
        )
        JournalEntryLine.objects.create(
            journal_entry=ignored_source_entry,
            organization=self.organization,
            account=self.get_account("1020"),
            debit_amount=Decimal("400.00"),
            credit_amount=Decimal("0.00"),
            description="Cash payment",
            vendor="Acme Contractor",
        )

        ineligible_entry = JournalEntry.objects.create(
            organization=self.organization,
            entry_date=date(2026, 4, 22),
            memo="Non-eligible vendor should be ignored",
            status=JournalEntry.STATUS_POSTED,
            source_type="bill_payment",
        )
        JournalEntryLine.objects.create(
            journal_entry=ineligible_entry,
            organization=self.organization,
            account=self.get_account("5100"),
            debit_amount=Decimal("1000.00"),
            credit_amount=Decimal("0.00"),
            description="Expense payment",
            vendor="Ineligible Vendor",
        )

        Transaction.objects.create(
            organization=self.organization,
            transaction_type=Transaction.TYPE_EXPENSE,
            category=self.get_account("5100"),
            amount=Decimal("1000.00"),
            date=date(2026, 2, 20),
            description="Legacy payment",
            vendor="Acme Contractor",
        )

        response = self.client.get("/api/accounting/reports/1099-summary/", {"tax_year": "2026"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        vendors = {row["vendor_name"]: row for row in response.data["vendors"]}
        self.assertIn(vendor_eligible.name, vendors)
        self.assertIn(vendor_eligible_exact.name, vendors)
        self.assertNotIn(vendor_non_eligible.name, vendors)
        self.assertEqual(vendors[vendor_eligible.name]["vendor_id"], vendor_eligible.id)
        self.assertEqual(vendors[vendor_eligible.name]["vendor_name"], vendor_eligible.name)
        self.assertEqual(vendors[vendor_eligible.name]["tax_id"], vendor_eligible.tax_id)
        self.assertEqual(vendors[vendor_eligible.name]["vendor_address"], vendor_eligible.address)
        self.assertTrue(vendors[vendor_eligible.name]["is_1099_eligible"])
        self.assertEqual(_to_decimal(vendors[vendor_eligible.name]["total_paid"]), Decimal("600.00"))
        self.assertEqual(vendors[vendor_eligible.name]["payment_count"], 1)
        self.assertTrue(vendors[vendor_eligible.name]["requires_1099"])

        self.assertEqual(vendors[vendor_eligible_exact.name]["vendor_id"], vendor_eligible_exact.id)
        self.assertEqual(_to_decimal(vendors[vendor_eligible_exact.name]["total_paid"]), Decimal("650.00"))
        self.assertTrue(vendors[vendor_eligible_exact.name]["requires_1099"])
        self.assertEqual(vendors[vendor_eligible_exact.name]["payment_count"], 1)

        self.assertEqual(response.data["total_1099_vendors"], 2)
        self.assertEqual(_to_decimal(response.data["total_1099_amount"]), Decimal("1250.00"))
        self.assertEqual(response.data["tax_year"], 2026)
        self.assertEqual(response.data["year"], 2026)
        self.assertEqual(response.data["total_vendors_over_threshold"], 2)
        self.assertEqual(_to_decimal(response.data["threshold"]), Decimal("600.00"))

    def test_tax_report_includes_income_expense_schedule_e_and_property_breakdown(self):
        secondary_property = self.create_property("Southpoint Annex")

        self.client.post(
            "/api/accounting/record-income/",
            {
                "amount": "1000.00",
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
                "amount": "500.00",
                "revenue_account_id": self.get_account("4100").id,
                "deposit_to_account_id": self.get_account("1020").id,
                "date": "2026-03-18",
                "property_id": secondary_property.id,
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "300.00",
                "expense_account_id": self.get_account("5100").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-20",
                "property_id": self.property.id,
                "vendor": "Repair Vendor",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "120.00",
                "expense_account_id": self.get_account("5800").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-20",
                "property_id": self.property.id,
                "vendor": "Supply Vendor",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "40.00",
                "expense_account_id": self.get_account("5990").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-02-20",
                "property_id": self.property.id,
                "vendor": "Other Expense Vendor",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "250.00",
                "expense_account_id": self.get_account("5200").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-03-10",
                "property_id": secondary_property.id,
                "vendor": "Insurance Vendor",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "75.00",
                "expense_account_id": self.get_account("5400").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-03-10",
                "property_id": secondary_property.id,
                "vendor": "Utility Vendor",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/record-expense/",
            {
                "amount": "25.00",
                "expense_account_id": self.get_account("5500").id,
                "paid_from_account_id": self.get_account("1020").id,
                "date": "2026-03-10",
                "property_id": secondary_property.id,
                "vendor": "Management Vendor",
            },
            format="json",
        )

        response = self.client.get(
            "/api/accounting/tax-report/",
            {"year": "2026"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        self.assertEqual(response.data["year"], 2026)
        self.assertEqual(_to_decimal(response.data["total_income"]), Decimal("1500.00"))
        self.assertEqual(_to_decimal(response.data["total_expenses"]), Decimal("810.00"))
        self.assertEqual(_to_decimal(response.data["net_income"]), Decimal("690.00"))

        line_items = response.data["line_items"]
        self.assertTrue(any(item["account_type"] in (AccountingCategory.TYPE_INCOME, AccountingCategory.ACCOUNT_TYPE_REVENUE) for item in line_items))
        self.assertTrue(any(item["account_type"] == AccountingCategory.ACCOUNT_TYPE_EXPENSE for item in line_items))

        primary_property = next(item for item in response.data["properties"] if item["property_id"] == self.property.id)
        secondary_property_payload = next(
            item for item in response.data["properties"] if item["property_id"] == secondary_property.id
        )

        def _sum_lines_by_property(property_id, account_type):
            return sum(
                _to_decimal(row["amount"])
                for row in line_items
                if row["property_id"] == property_id and row["account_type"] == account_type
            )

        self.assertEqual(_to_decimal(primary_property["total_income"]), _sum_lines_by_property(self.property.id, AccountingCategory.TYPE_INCOME))
        self.assertEqual(_to_decimal(primary_property["total_income"]), Decimal("1000.00"))
        self.assertEqual(_to_decimal(primary_property["total_expenses"]), _sum_lines_by_property(self.property.id, AccountingCategory.ACCOUNT_TYPE_EXPENSE))
        self.assertEqual(_to_decimal(primary_property["total_expenses"]), Decimal("460.00"))
        self.assertEqual(_to_decimal(primary_property["net_income"]), Decimal("540.00"))
        self.assertEqual(_to_decimal(primary_property["schedule_e_lines"]["line_3_rents_received"]), Decimal("1000.00"))
        self.assertEqual(_to_decimal(primary_property["schedule_e_lines"]["line_14_repairs"]), Decimal("300.00"))
        self.assertEqual(_to_decimal(primary_property["schedule_e_lines"]["line_19_other"]), Decimal("160.00"))

        self.assertEqual(_to_decimal(secondary_property_payload["total_income"]), _sum_lines_by_property(secondary_property.id, AccountingCategory.TYPE_INCOME))
        self.assertEqual(_to_decimal(secondary_property_payload["total_income"]), Decimal("500.00"))
        self.assertEqual(_to_decimal(secondary_property_payload["total_expenses"]), _sum_lines_by_property(secondary_property.id, AccountingCategory.ACCOUNT_TYPE_EXPENSE))
        self.assertEqual(_to_decimal(secondary_property_payload["total_expenses"]), Decimal("350.00"))
        self.assertEqual(_to_decimal(secondary_property_payload["net_income"]), Decimal("150.00"))
        self.assertEqual(_to_decimal(secondary_property_payload["schedule_e_lines"]["line_9_insurance"]), Decimal("250.00"))
        self.assertEqual(_to_decimal(secondary_property_payload["schedule_e_lines"]["line_17_utilities"]), Decimal("75.00"))
        self.assertEqual(_to_decimal(secondary_property_payload["schedule_e_lines"]["line_11_management_fees"]), Decimal("25.00"))

        schedule_e = response.data["schedule_e"]
        self.assertEqual(_to_decimal(schedule_e["line_3_rents_received"]), Decimal("1500.00"))
        self.assertEqual(_to_decimal(schedule_e["line_14_repairs"]), Decimal("300.00"))
        self.assertEqual(_to_decimal(schedule_e["line_19_other"]), Decimal("160.00"))
        self.assertEqual(_to_decimal(schedule_e["line_9_insurance"]), Decimal("250.00"))
        self.assertEqual(_to_decimal(schedule_e["line_17_utilities"]), Decimal("75.00"))
        self.assertEqual(_to_decimal(schedule_e["line_11_management_fees"]), Decimal("25.00"))

        expense_categories = {row["category"]: _to_decimal(row["total"]) for row in response.data["expenses_by_category"]}
        self.assertEqual(expense_categories["Repairs & Maintenance"], Decimal("300.00"))
        self.assertEqual(expense_categories["Supplies"], Decimal("120.00"))
        self.assertEqual(expense_categories["Other Expenses"], Decimal("40.00"))
        self.assertEqual(expense_categories["Insurance"], Decimal("250.00"))
        self.assertEqual(expense_categories["Utilities"], Decimal("75.00"))
        self.assertEqual(expense_categories["Management Fees"], Decimal("25.00"))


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


class TestPaymentPosting(AccountingTestBase):
    def create_active_lease(self, unit_number="P1", monthly_rent=Decimal("1200.00")):
        tenant = Tenant.objects.create(
            organization=self.organization,
            first_name="Payment",
            last_name=f"Tenant{unit_number}",
            email=f"payment.{unit_number.lower()}@acme.test",
            phone="555-5600",
        )
        unit = Unit.objects.create(
            property=self.property,
            organization=self.organization,
            unit_number=unit_number,
            bedrooms=2,
            bathrooms=Decimal("1.0"),
            square_feet=900,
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

    def create_payment(self, lease, amount=Decimal("500.00"), status=Payment.STATUS_COMPLETED, payment_intent_id=None):
        return Payment.objects.create(
            lease=lease,
            organization=self.organization,
            amount=amount,
            payment_date=date(2026, 2, 14),
            payment_method=Payment.PAYMENT_METHOD_CASH,
            status=status,
            stripe_payment_intent_id=payment_intent_id,
        )

    def post_webhook(self, event_payload):
        fake_stripe = SimpleNamespace()
        fake_stripe.api_key = ""
        fake_stripe.Webhook = SimpleNamespace(
            construct_event=Mock(return_value=event_payload),
        )
        fake_stripe.error = SimpleNamespace(
            SignatureVerificationError=Exception,
        )
        with patch.dict("sys.modules", {"stripe": fake_stripe}), patch.dict(os.environ, {"STRIPE_WEBHOOK_SECRET": "test_secret"}):
            return self.client.post(
                "/api/billing/webhook/",
                event_payload,
                format="json",
                HTTP_STRIPE_SIGNATURE="test_signature",
            )

    def test_post_payment_creates_correct_je_lines(self):
        lease = self.create_active_lease(unit_number="P10", monthly_rent=Decimal("1100.00"))
        payment = self.create_payment(lease=lease, amount=Decimal("250.00"), status=Payment.STATUS_COMPLETED)

        post_payment(payment)

        journal = JournalEntry.objects.get(source_type="payment", source_id=payment.id)
        lines = journal.lines.order_by("id")
        self.assertEqual(lines.count(), 2)
        self.assertSetEqual(
            {line.account.account_code for line in lines},
            {"1020", "1100"},
        )
        debit = next(line for line in lines if _to_decimal(line.debit_amount) > 0)
        credit = next(line for line in lines if _to_decimal(line.credit_amount) > 0)
        self.assertEqual(debit.account.account_code, "1020")
        self.assertEqual(_to_decimal(debit.debit_amount), Decimal("250.00"))
        self.assertEqual(credit.account.account_code, "1100")
        self.assertEqual(_to_decimal(credit.credit_amount), Decimal("250.00"))
        self.assertFalse(lines.filter(account__account_code="4100").exists())

    def test_post_payment_idempotent(self):
        lease = self.create_active_lease(unit_number="P11", monthly_rent=Decimal("1100.00"))
        payment = self.create_payment(lease=lease)

        post_payment(payment)
        post_payment(payment)

        self.assertEqual(
            JournalEntry.objects.filter(source_type="payment", source_id=payment.id).count(),
            1,
        )
        self.assertEqual(
            RentLedgerEntry.objects.filter(payment=payment, entry_type=RentLedgerEntry.TYPE_PAYMENT).count(),
            1,
        )

    def test_post_payment_creates_rent_ledger_entry(self):
        lease = self.create_active_lease(unit_number="P12", monthly_rent=Decimal("1300.00"))
        payment = self.create_payment(lease=lease, amount=Decimal("900.00"))

        post_payment(payment)

        lease_entry = RentLedgerEntry.objects.get(payment=payment, entry_type=RentLedgerEntry.TYPE_PAYMENT)
        self.assertEqual(_to_decimal(lease_entry.amount), Decimal("-900.00"))
        self.assertEqual(_to_decimal(lease_entry.balance), Decimal("-900.00"))

    def test_signal_fires_on_status_transition_to_completed(self):
        lease = self.create_active_lease(unit_number="P13", monthly_rent=Decimal("1450.00"))
        payment = self.create_payment(
            lease=lease,
            amount=Decimal("1450.00"),
            status=Payment.STATUS_PENDING,
        )

        self.assertEqual(
            JournalEntry.objects.filter(source_type="payment", source_id=payment.id).count(),
            0,
        )

        payment.status = Payment.STATUS_COMPLETED
        payment.save(update_fields=["status"])

        self.assertEqual(
            JournalEntry.objects.filter(source_type="payment", source_id=payment.id).count(),
            1,
        )
        lease_entry = RentLedgerEntry.objects.get(payment=payment, entry_type=RentLedgerEntry.TYPE_PAYMENT)
        self.assertEqual(_to_decimal(lease_entry.amount), Decimal("-1450.00"))

    def test_signal_noop_on_already_posted(self):
        lease = self.create_active_lease(unit_number="P14", monthly_rent=Decimal("1600.00"))
        payment = self.create_payment(
            lease=lease,
            amount=Decimal("1600.00"),
            status=Payment.STATUS_COMPLETED,
        )

        payment.save(update_fields=["notes"])

        self.assertEqual(
            JournalEntry.objects.filter(source_type="payment", source_id=payment.id).count(),
            1,
        )

    def test_webhook_payment_intent_succeeded(self):
        lease = self.create_active_lease(unit_number="P15", monthly_rent=Decimal("1700.00"))
        payment = self.create_payment(
            lease=lease,
            amount=Decimal("1700.00"),
            status=Payment.STATUS_PENDING,
            payment_intent_id="pi_123_succeeded",
        )

        response = self.post_webhook(
            {
                "id": "evt_123",
                "type": "payment_intent.succeeded",
                "data": {"object": {"id": payment.stripe_payment_intent_id}},
            },
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)

        payment.refresh_from_db()
        self.assertEqual(payment.status, Payment.STATUS_COMPLETED)
        journal = JournalEntry.objects.get(source_type="payment", source_id=payment.id)
        lines = journal.lines.order_by("id")
        self.assertSetEqual(
            {line.account.account_code for line in lines},
            {"1020", "1100"},
        )
        self.assertEqual(_to_decimal(lines.get(account__account_code="1020").debit_amount), Decimal("1700.00"))

    def test_webhook_payment_intent_succeeded_idempotent(self):
        lease = self.create_active_lease(unit_number="P16", monthly_rent=Decimal("1800.00"))
        payment = self.create_payment(
            lease=lease,
            amount=Decimal("1800.00"),
            status=Payment.STATUS_COMPLETED,
            payment_intent_id="pi_123_duplicate",
        )

        response = self.post_webhook(
            {
                "id": "evt_124",
                "type": "payment_intent.succeeded",
                "data": {"object": {"id": payment.stripe_payment_intent_id}},
            },
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(
            JournalEntry.objects.filter(source_type="payment", source_id=payment.id).count(),
            1,
        )

    def test_webhook_payment_intent_failed(self):
        lease = self.create_active_lease(unit_number="P17", monthly_rent=Decimal("1900.00"))
        payment = self.create_payment(
            lease=lease,
            amount=Decimal("1900.00"),
            status=Payment.STATUS_PENDING,
            payment_intent_id="pi_123_failed",
        )

        response = self.post_webhook(
            {
                "id": "evt_125",
                "type": "payment_intent.payment_failed",
                "data": {"object": {"id": payment.stripe_payment_intent_id}},
            },
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        payment.refresh_from_db()
        self.assertEqual(payment.status, Payment.STATUS_FAILED)
        self.assertEqual(
            JournalEntry.objects.filter(source_type="payment", source_id=payment.id).count(),
            0,
        )
        self.assertEqual(
            RentLedgerEntry.objects.filter(payment=payment, entry_type=RentLedgerEntry.TYPE_PAYMENT).count(),
            0,
        )

    def test_webhook_missing_payment_acknowledged(self):
        response = self.post_webhook(
            {
                "id": "evt_126",
                "type": "payment_intent.succeeded",
                "data": {"object": {"id": "pi_unknown"}},
            },
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(JournalEntry.objects.filter(source_type="payment").count(), 0)

    def test_manual_payment_uses_unified_posting(self):
        lease = self.create_active_lease(unit_number="P18", monthly_rent=Decimal("2100.00"))
        response = self.client.post(
            "/api/payments/",
            {
                "lease": lease.id,
                "amount": "1200.00",
                "payment_date": "2026-02-14",
                "payment_method": Payment.PAYMENT_METHOD_CASH,
                "status": Payment.STATUS_COMPLETED,
                "organization": self.organization.id,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        payment_id = response.data["id"]
        journal = JournalEntry.objects.get(source_type="payment", source_id=payment_id)
        lines = journal.lines.order_by("id")
        self.assertSetEqual(
            {line.account.account_code for line in lines},
            {"1020", "1100"},
        )
        self.assertFalse(lines.filter(account__account_code="4100").exists())

    def test_locked_period_blocks_payment_posting(self):
        lease = self.create_active_lease(unit_number="P99", monthly_rent=Decimal("1200.00"))
        payment = self.create_payment(lease=lease, amount=Decimal("500.00"))
        AccountingPeriod.objects.create(
            organization=self.organization,
            period_start=date(2026, 2, 1),
            period_end=date(2026, 2, 28),
            is_locked=True,
        )

        with self.assertRaises(ValidationError):
            post_payment(payment)


class TestManagementFees(AccountingTestBase):
    def create_active_lease(self, unit_number="M1", property_obj=None, monthly_rent=Decimal("1500.00")):
        tenant = Tenant.objects.create(
            organization=self.organization,
            first_name="Management",
            last_name=f"Tenant{unit_number}",
            email=f"mgmt.{unit_number.lower()}@acme.test",
            phone="555-2300",
        )
        prop = property_obj or self.property
        unit = Unit.objects.create(
            property=prop,
            organization=self.organization,
            unit_number=unit_number,
            bedrooms=2,
            bathrooms=Decimal("1.0"),
            square_feet=900,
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

    def create_management_fee_rule(
        self,
        property_obj=None,
        fee_type=ManagementFeeRule.TYPE_FLAT,
        rate=Decimal("0.00"),
        minimum_fee=None,
        effective_start_date=None,
        effective_end_date=None,
        is_active=True,
    ):
        return ManagementFeeRule.objects.create(
            organization=self.organization,
            property=property_obj or self.property,
            fee_type=fee_type,
            rate=rate,
            minimum_fee=minimum_fee,
            is_active=is_active,
            effective_start_date=effective_start_date,
            effective_end_date=effective_end_date,
        )

    def create_payment(self, lease, amount, payment_date):
        return Payment.objects.create(
            lease=lease,
            organization=self.organization,
            amount=amount,
            payment_date=payment_date,
            payment_method=Payment.PAYMENT_METHOD_CASH,
            status=Payment.STATUS_COMPLETED,
        )

    def test_seed_chart_of_accounts_includes_management_fee_income_account(self):
        account = self.get_account("4210")
        self.assertEqual(account.name, "Management Fee Income")
        self.assertEqual(account.account_type, AccountingCategory.ACCOUNT_TYPE_REVENUE)

    def test_flat_rule_generates_management_fee_entry(self):
        self.create_management_fee_rule(fee_type=ManagementFeeRule.TYPE_FLAT, rate=Decimal("75.00"))

        response = self.client.post(
            "/api/accounting/management-fees/generate/",
            {"month": "2026-02", "dry_run": False},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["applied"], 1)
        self.assertEqual(response.data["skipped"], 0)
        self.assertEqual(_to_decimal(response.data["total_fees"]), Decimal("75.00"))

        entry = JournalEntry.objects.get(
            organization=self.organization,
            source_type="management_fee",
            source_id__isnull=False,
            entry_date=date(2026, 2, 1),
        )
        account_codes = set(entry.lines.values_list("account__account_code", flat=True))
        self.assertSetEqual(account_codes, {"5500", "4210"})

        credit_total = entry.lines.filter(account__account_code="4210").aggregate(total=Sum("credit_amount"))["total"] or Decimal("0.00")
        debit_total = entry.lines.filter(account__account_code="5500").aggregate(total=Sum("debit_amount"))["total"] or Decimal("0.00")
        self.assertEqual(_to_decimal(credit_total), Decimal("75.00"))
        self.assertEqual(_to_decimal(debit_total), Decimal("75.00"))

    def test_percent_collected_calculates_from_completed_payments(self):
        lease = self.create_active_lease(unit_number="M2", monthly_rent=Decimal("1800.00"))
        self.create_payment(lease=lease, amount=Decimal("101.00"), payment_date=date(2026, 2, 7))

        self.create_management_fee_rule(fee_type=ManagementFeeRule.TYPE_PERCENT_COLLECTED, rate=Decimal("33.33"))

        response = self.client.post(
            "/api/accounting/management-fees/generate/",
            {"month": "2026-02", "dry_run": False},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(_to_decimal(response.data["total_fees"]), Decimal("33.66"))
        self.assertEqual(response.data["details"][0]["base_amount"], "101.00")

        entry = JournalEntry.objects.get(
            organization=self.organization,
            source_type="management_fee",
            source_id__isnull=False,
            entry_date=date(2026, 2, 1),
        )
        debit_total = entry.lines.filter(account__account_code="5500").aggregate(total=Sum("debit_amount"))["total"] or Decimal("0.00")
        self.assertEqual(_to_decimal(debit_total), Decimal("33.66"))

    def test_percent_gross_calculates_from_rent_charge_base(self):
        lease = self.create_active_lease(unit_number="M3", monthly_rent=Decimal("1800.00"))
        charge_response = self.client.post(
            "/api/accounting/generate-charges/",
            {"month": "2026-02", "dry_run": False},
            format="json",
        )
        self.assertEqual(charge_response.status_code, status.HTTP_200_OK, charge_response.content)

        self.create_management_fee_rule(fee_type=ManagementFeeRule.TYPE_PERCENT_GROSS, rate=Decimal("10.00"))
        response = self.client.post(
            "/api/accounting/management-fees/generate/",
            {"month": "2026-02", "dry_run": False},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(_to_decimal(response.data["total_fees"]), Decimal("180.00"))
        self.assertEqual(
            JournalEntry.objects.filter(
                organization=self.organization,
                source_type="management_fee",
                entry_date=date(2026, 2, 1),
            ).count(),
            1,
        )

    def test_minimum_fee_is_enforced_and_rounding_is_applied(self):
        lease = self.create_active_lease(unit_number="M4", monthly_rent=Decimal("1500.00"))
        self.create_payment(lease=lease, amount=Decimal("150.00"), payment_date=date(2026, 3, 10))

        self.create_management_fee_rule(fee_type=ManagementFeeRule.TYPE_PERCENT_COLLECTED, rate=Decimal("10.00"), minimum_fee=Decimal("40.00"))
        minimum_response = self.client.post(
            "/api/accounting/management-fees/generate/",
            {"month": "2026-03", "dry_run": False},
            format="json",
        )
        self.assertEqual(minimum_response.status_code, status.HTTP_200_OK, minimum_response.content)
        self.assertEqual(_to_decimal(minimum_response.data["total_fees"]), Decimal("40.00"))

        rounding_property = self.create_property("Rounding Property")
        rounding_lease = self.create_active_lease(
            unit_number="M5",
            property_obj=rounding_property,
            monthly_rent=Decimal("1200.00"),
        )
        self.create_payment(lease=rounding_lease, amount=Decimal("101.00"), payment_date=date(2026, 3, 9))
        self.create_management_fee_rule(
            property_obj=rounding_property,
            fee_type=ManagementFeeRule.TYPE_PERCENT_COLLECTED,
            rate=Decimal("33.33"),
        )
        rounding_response = self.client.post(
            "/api/accounting/management-fees/generate/",
            {"month": "2026-03", "dry_run": False, "property_id": rounding_property.id},
            format="json",
        )
        self.assertEqual(rounding_response.status_code, status.HTTP_200_OK, rounding_response.content)
        self.assertEqual(_to_decimal(rounding_response.data["total_fees"]), Decimal("33.66"))

    def test_generate_dry_run_does_not_persist_entries(self):
        self.create_management_fee_rule(fee_type=ManagementFeeRule.TYPE_FLAT, rate=Decimal("60.00"))

        response = self.client.post(
            "/api/accounting/management-fees/generate/",
            {"month": "2026-02", "dry_run": True},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["dry_run"], True)
        self.assertEqual(response.data["applied"], 1)
        self.assertEqual(
            JournalEntry.objects.filter(
                organization=self.organization,
                source_type="management_fee",
                source_id__isnull=False,
                entry_date=date(2026, 2, 1),
            ).count(),
            0,
        )

    def test_generate_is_idempotent_for_same_month_and_rule(self):
        self.create_management_fee_rule(fee_type=ManagementFeeRule.TYPE_FLAT, rate=Decimal("40.00"))

        first = self.client.post(
            "/api/accounting/management-fees/generate/",
            {"month": "2026-02", "dry_run": False},
            format="json",
        )
        self.assertEqual(first.status_code, status.HTTP_200_OK, first.content)
        self.assertEqual(first.data["applied"], 1)

        second = self.client.post(
            "/api/accounting/management-fees/generate/",
            {"month": "2026-02", "dry_run": False},
            format="json",
        )
        self.assertEqual(second.status_code, status.HTTP_200_OK, second.content)
        self.assertEqual(second.data["applied"], 0)
        self.assertEqual(second.data["skipped"], 1)
        self.assertEqual(
            JournalEntry.objects.filter(
                organization=self.organization,
                source_type="management_fee",
                source_id__isnull=False,
                entry_date=date(2026, 2, 1),
            ).count(),
            1,
        )

    def test_management_fee_history_filters_by_month_and_property(self):
        first_property = self.create_property("History Property A")
        second_property = self.create_property("History Property B")

        first_rule = self.create_management_fee_rule(
            property_obj=first_property,
            fee_type=ManagementFeeRule.TYPE_FLAT,
            rate=Decimal("10.00"),
        )
        second_rule = self.create_management_fee_rule(
            property_obj=second_property,
            fee_type=ManagementFeeRule.TYPE_FLAT,
            rate=Decimal("20.00"),
        )

        first_generate = self.client.post(
            "/api/accounting/management-fees/generate/",
            {"month": "2026-02", "property_id": first_property.id, "dry_run": False},
            format="json",
        )
        self.assertEqual(first_generate.status_code, status.HTTP_200_OK, first_generate.content)

        second_generate = self.client.post(
            "/api/accounting/management-fees/generate/",
            {"month": "2026-02", "property_id": second_property.id, "dry_run": False},
            format="json",
        )
        self.assertEqual(second_generate.status_code, status.HTTP_200_OK, second_generate.content)

        history = self.client.get(
            "/api/accounting/management-fees/history/",
            {"month": "2026-02", "property_id": first_property.id},
            format="json",
        )
        self.assertEqual(history.status_code, status.HTTP_200_OK, history.content)
        self.assertEqual(history.data["total_entries"], 1)
        self.assertEqual(history.data["entries"][0]["rule_id"], first_rule.id)
        self.assertTrue(JournalEntry.objects.filter(id=history.data["entries"][0]["journal_entry_id"]).exists())

        all_history = self.client.get(
            "/api/accounting/management-fees/history/",
            {"month": "2026-02"},
            format="json",
        )
        self.assertEqual(all_history.status_code, status.HTTP_200_OK, all_history.content)
        self.assertEqual(all_history.data["total_entries"], 2)

        rule_history = self.client.get(
            "/api/accounting/management-fees/history/",
            {"rule_id": second_rule.id},
            format="json",
        )
        self.assertEqual(rule_history.status_code, status.HTTP_200_OK, rule_history.content)
        self.assertEqual(len(rule_history.data["entries"]), 1)
        self.assertEqual(rule_history.data["entries"][0]["rule_id"], second_rule.id)


class TestSecurityDepositAccounting(AccountingTestBase):
    def create_security_deposit_lease(
        self,
        unit_number="S1",
        monthly_rent=Decimal("1500.00"),
    ):
        tenant = Tenant.objects.create(
            organization=self.organization,
            first_name="Deposit",
            last_name=f"Tenant{unit_number}",
            email=f"deposit.{unit_number.lower()}@acme.test",
            phone="555-2100",
        )
        unit = Unit.objects.create(
            property=self.property,
            organization=self.organization,
            unit_number=unit_number,
            bedrooms=2,
            bathrooms=Decimal("1.0"),
            square_feet=900,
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

    def test_receive_security_deposit_creates_ledger_and_journal_entry(self):
        lease = self.create_security_deposit_lease("S101", monthly_rent=Decimal("1200.00"))

        response = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "1200.00",
                "source_id": 5001,
                "entry_date": "2026-03-01",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.assertEqual(_to_decimal(response.data["running_balance"]), Decimal("1200.00"))

        journal = response.data["journal_entry"]
        lines = journal["lines"]
        self.assertEqual(journal["status"], JournalEntry.STATUS_POSTED)
        self.assertEqual(len(lines), 2)
        self.assertSetEqual(
            {line["account"] for line in lines},
            {self.get_account("1200").id, self.get_account("2100").id},
        )
        self.assertEqual(sum(_to_decimal(line["debit_amount"]) for line in lines), Decimal("1200.00"))
        self.assertEqual(sum(_to_decimal(line["credit_amount"]) for line in lines), Decimal("1200.00"))

        ledger_entries = response.data["ledger_entries"]
        self.assertEqual(len(ledger_entries), 1)
        self.assertEqual(ledger_entries[0]["entry_type"], SecurityDepositLedger.TYPE_RECEIPT)
        self.assertEqual(_to_decimal(ledger_entries[0]["balance"]), Decimal("1200.00"))

        entry = JournalEntry.objects.get(
            organization=self.organization,
            source_type="security_deposit_receipt",
            source_id=5001,
        )
        self.assertEqual(entry.id, journal["id"])
        self.assertEqual(entry.lines.count(), 2)

    def test_return_deposit_creates_balance_reductions_and_deduction_lines(self):
        lease = self.create_security_deposit_lease("S102", monthly_rent=Decimal("1300.00"))

        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "1300.00",
                "source_id": 5100,
                "entry_date": "2026-03-02",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        response = self.client.post(
            "/api/accounting/security-deposits/return/",
            {
                "lease_id": lease.id,
                "return_amount": "800.00",
                "rent_deduction": "300.00",
                "damage_deduction": "200.00",
                "source_id": 5101,
                "entry_date": "2026-03-15",
                "description": "Moveout settlement",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.assertEqual(_to_decimal(response.data["running_balance"]), Decimal("0.00"))

        journal = response.data["journal_entry"]
        lines = journal["lines"]
        self.assertEqual(len(lines), 4)
        self.assertSetEqual(
            {line["account"] for line in lines},
            {
                self.get_account("2100").id,
                self.get_account("1200").id,
                self.get_account("1100").id,
                self.get_account("4900").id,
            },
        )
        self.assertEqual(sum(_to_decimal(line["debit_amount"]) for line in lines), Decimal("1300.00"))
        self.assertEqual(sum(_to_decimal(line["credit_amount"]) for line in lines), Decimal("1300.00"))

        ledger_entries = response.data["ledger_entries"]
        self.assertEqual(len(ledger_entries), 3)
        entry_types = {entry["entry_type"] for entry in ledger_entries}
        self.assertEqual(
            entry_types,
            {
                SecurityDepositLedger.TYPE_RETURN,
                SecurityDepositLedger.TYPE_DEDUCTION_RENT,
                SecurityDepositLedger.TYPE_DEDUCTION_DAMAGE,
            },
        )

        entry = JournalEntry.objects.get(
            organization=self.organization,
            source_type="security_deposit_return",
            source_id=5101,
        )
        self.assertEqual(entry.id, journal["id"])

    def test_security_deposit_operations_are_idempotent(self):
        lease = self.create_security_deposit_lease("S103", monthly_rent=Decimal("800.00"))

        first_receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "800.00",
                "source_id": 5201,
                "entry_date": "2026-03-03",
            },
            format="json",
        )
        self.assertEqual(first_receive.status_code, status.HTTP_201_CREATED, first_receive.content)

        second_receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "800.00",
                "source_id": 5201,
                "entry_date": "2026-03-03",
            },
            format="json",
        )
        self.assertEqual(second_receive.status_code, status.HTTP_200_OK, second_receive.content)
        self.assertEqual(first_receive.data["journal_entry"]["id"], second_receive.data["journal_entry"]["id"])
        self.assertEqual(
            JournalEntry.objects.filter(
                organization=self.organization,
                source_type="security_deposit_receipt",
                source_id=5201,
            ).count(),
            1,
        )

        first_return = self.client.post(
            "/api/accounting/security-deposits/return/",
            {
                "lease_id": lease.id,
                "return_amount": "200.00",
                "source_id": 5202,
                "entry_date": "2026-03-10",
            },
            format="json",
        )
        self.assertEqual(first_return.status_code, status.HTTP_201_CREATED, first_return.content)

        second_return = self.client.post(
            "/api/accounting/security-deposits/return/",
            {
                "lease_id": lease.id,
                "return_amount": "200.00",
                "source_id": 5202,
                "entry_date": "2026-03-10",
            },
            format="json",
        )
        self.assertEqual(second_return.status_code, status.HTTP_200_OK, second_return.content)
        self.assertEqual(first_return.data["journal_entry"]["id"], second_return.data["journal_entry"]["id"])
        self.assertEqual(
            JournalEntry.objects.filter(
                organization=self.organization,
                source_type="security_deposit_return",
                source_id=5202,
            ).count(),
            1,
        )

    def test_return_rejects_amount_exceeding_current_balance(self):
        lease = self.create_security_deposit_lease("S104", monthly_rent=Decimal("600.00"))

        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "600.00",
                "source_id": 5301,
                "entry_date": "2026-03-04",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        over_return = self.client.post(
            "/api/accounting/security-deposits/return/",
            {
                "lease_id": lease.id,
                "return_amount": "800.00",
                "source_id": 5302,
                "entry_date": "2026-03-11",
            },
            format="json",
        )
        self.assertEqual(over_return.status_code, status.HTTP_400_BAD_REQUEST, over_return.content)
        self.assertIn(
            "cannot exceed current deposit balance",
            str(over_return.data.get("detail", "")).lower(),
        )
        self.assertEqual(
            JournalEntry.objects.filter(
                organization=self.organization,
                source_type="security_deposit_return",
                source_id=5302,
            ).count(),
            0,
        )

    def test_receive_rejects_when_deposit_account_missing(self):
        lease = self.create_security_deposit_lease("S105", monthly_rent=Decimal("1000.00"))
        deposit_asset = self.get_account("1200")
        deposit_asset.is_active = False
        deposit_asset.save(update_fields=["is_active"])

        response = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "1000.00",
                "source_id": 5401,
                "entry_date": "2026-03-05",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.content)
        self.assertIn("1200", str(response.data.get("detail", "")))

    def test_summary_returns_lease_level_balances(self):
        lease_one = self.create_security_deposit_lease("S106", monthly_rent=Decimal("1200.00"))
        lease_two = self.create_security_deposit_lease("S107", monthly_rent=Decimal("900.00"))

        self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease_one.id,
                "amount": "1000.00",
                "source_id": 5501,
                "entry_date": "2026-03-01",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease_two.id,
                "amount": "600.00",
                "source_id": 5502,
                "entry_date": "2026-03-02",
            },
            format="json",
        )
        self.client.post(
            "/api/accounting/security-deposits/return/",
            {
                "lease_id": lease_two.id,
                "return_amount": "300.00",
                "source_id": 5503,
                "entry_date": "2026-03-03",
            },
            format="json",
        )

        summary = self.client.get(
            "/api/accounting/security-deposits/summary/",
            {"as_of": "2026-03-31"},
            format="json",
        )
        self.assertEqual(summary.status_code, status.HTTP_200_OK, summary.content)
        self.assertEqual(summary.data["summary"]["lease_count"], 2)
        self.assertEqual(summary.data["summary"]["positive_lease_count"], 2)
        self.assertEqual(_to_decimal(summary.data["summary"]["total_held"]), Decimal("1300.00"))

        summary_rows = {row["lease_id"]: row for row in summary.data["rows"]}
        self.assertEqual(_to_decimal(summary_rows[lease_one.id]["balance"]), Decimal("1000.00"))
        self.assertEqual(_to_decimal(summary_rows[lease_two.id]["balance"]), Decimal("300.00"))

    def test_prepare_disposition_calculates_deposits_held(self):
        lease = self.create_security_deposit_lease("S108", monthly_rent=Decimal("900.00"))
        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "900.00",
                "source_id": 6101,
                "entry_date": "2026-04-01",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        response = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-05", "deadline_days": 20},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        disposition = SecurityDepositDisposition.objects.get(id=response.data["id"])
        self.assertEqual(disposition.total_deposits_held, Decimal("900.00"))
        self.assertEqual(disposition.move_out_date, date(2026, 4, 5))
        self.assertEqual(disposition.disposition_due_date, date(2026, 4, 25))

    def test_prepare_disposition_idempotent(self):
        lease = self.create_security_deposit_lease("S109", monthly_rent=Decimal("950.00"))
        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "950.00",
                "source_id": 6102,
                "entry_date": "2026-04-02",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        response_one = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-10", "deadline_days": 20},
            format="json",
        )
        self.assertEqual(response_one.status_code, status.HTTP_201_CREATED, response_one.content)
        response_two = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-10", "deadline_days": 20},
            format="json",
        )
        self.assertEqual(response_two.status_code, status.HTTP_200_OK, response_two.content)
        self.assertEqual(response_one.data["id"], response_two.data["id"])

    def test_add_deduction_lines(self):
        lease = self.create_security_deposit_lease("S110", monthly_rent=Decimal("1000.00"))
        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "1000.00",
                "source_id": 6103,
                "entry_date": "2026-04-03",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        response = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-12", "deadline_days": 15},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        disposition_id = response.data["id"]

        line = self.client.post(
            f"/api/dispositions/{disposition_id}/add-deduction/",
            {
                "category": "unpaid_rent",
                "description": "Rent shortfall",
                "amount": "300.00",
            },
            format="json",
        )
        self.assertEqual(line.status_code, status.HTTP_201_CREATED, line.content)
        self.assertEqual(line.data["amount"], "300.00")

    def test_finalize_posts_refund_gl(self):
        lease = self.create_security_deposit_lease("S111", monthly_rent=Decimal("1200.00"))
        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "1200.00",
                "source_id": 6104,
                "entry_date": "2026-04-04",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        response = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-05", "deadline_days": 30},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        disposition = SecurityDepositDisposition.objects.get(id=response.data["id"])

        finalize = self.client.post(f"/api/dispositions/{disposition.id}/finalize/", {}, format="json")
        self.assertEqual(finalize.status_code, status.HTTP_200_OK, finalize.content)
        disposition.refresh_from_db()

        journal = disposition.journal_entry
        self.assertIsNotNone(journal)
        self.assertEqual(journal.status, JournalEntry.STATUS_POSTED)
        lines = list(journal.lines.all())
        self.assertEqual(len(lines), 2)
        account_ids = {line.account_id for line in lines}
        self.assertSetEqual(account_ids, {self.get_account("2100").id, self.get_account("1020").id})
        refund = _to_decimal(disposition.refund_amount)
        self.assertEqual(refund, Decimal("1200.00"))
        self.assertEqual(sum(_to_decimal(line.debit_amount) for line in lines), Decimal("1200.00"))
        self.assertEqual(sum(_to_decimal(line.credit_amount) for line in lines), Decimal("1200.00"))

    def test_finalize_posts_forfeit_gl(self):
        lease = self.create_security_deposit_lease("S112", monthly_rent=Decimal("1200.00"))
        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "1200.00",
                "source_id": 6105,
                "entry_date": "2026-04-06",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        response = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-07", "deadline_days": 30},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        disposition = SecurityDepositDisposition.objects.get(id=response.data["id"])

        rent_line = self.client.post(
            f"/api/dispositions/{disposition.id}/add-deduction/",
            {"category": "unpaid_rent", "description": "Past due rent", "amount": "300.00"},
            format="json",
        )
        self.assertEqual(rent_line.status_code, status.HTTP_201_CREATED, rent_line.content)
        damage_line = self.client.post(
            f"/api/dispositions/{disposition.id}/add-deduction/",
            {"category": "damage_repair", "description": "Damages", "amount": "150.00"},
            format="json",
        )
        self.assertEqual(damage_line.status_code, status.HTTP_201_CREATED, damage_line.content)

        finalize = self.client.post(f"/api/dispositions/{disposition.id}/finalize/", {}, format="json")
        self.assertEqual(finalize.status_code, status.HTTP_200_OK, finalize.content)
        disposition.refresh_from_db()
        journal = disposition.journal_entry
        self.assertIsNotNone(journal)
        self.assertEqual(journal.status, JournalEntry.STATUS_POSTED)

        line_lines = list(journal.lines.all())
        self.assertEqual(len(line_lines), 4)
        credit_account_codes = {line.account.account_code for line in line_lines if _to_decimal(line.credit_amount) > 0}
        self.assertSetEqual(
            credit_account_codes,
            {self.get_account("1020").account_code, self.get_account("4300").account_code},
        )
        debit_amount = sum(_to_decimal(line.debit_amount) for line in line_lines)
        credit_amount = sum(_to_decimal(line.credit_amount) for line in line_lines)
        self.assertEqual(debit_amount, Decimal("1200.00"))
        self.assertEqual(credit_amount, Decimal("1200.00"))

    def test_deductions_cannot_exceed_deposit(self):
        lease = self.create_security_deposit_lease("S113", monthly_rent=Decimal("700.00"))
        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "700.00",
                "source_id": 6106,
                "entry_date": "2026-04-08",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        response = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-09", "deadline_days": 30},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        disposition = SecurityDepositDisposition.objects.get(id=response.data["id"])

        deduction = self.client.post(
            f"/api/dispositions/{disposition.id}/add-deduction/",
            {"category": "unpaid_rent", "description": "Late", "amount": "900.00"},
            format="json",
        )
        self.assertEqual(deduction.status_code, status.HTTP_201_CREATED, deduction.content)

        finalize = self.client.post(f"/api/dispositions/{disposition.id}/finalize/", {}, format="json")
        self.assertEqual(finalize.status_code, status.HTTP_200_OK, finalize.content)
        disposition.refresh_from_db()
        self.assertEqual(disposition.forfeit_amount, Decimal("700.00"))
        self.assertEqual(disposition.refund_amount, Decimal("0.00"))

    def test_finalize_creates_correct_ledger_types(self):
        lease = self.create_security_deposit_lease("S114", monthly_rent=Decimal("1400.00"))
        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "1400.00",
                "source_id": 6107,
                "entry_date": "2026-04-10",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        response = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-11", "deadline_days": 30},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        disposition = SecurityDepositDisposition.objects.get(id=response.data["id"])

        additions = [
            ("unpaid_rent", "Rent", "100.00"),
            ("damage_repair", "Damage", "200.00"),
            ("cleaning", "Cleaning", "75.00"),
            ("unpaid_utilities", "Utilities", "50.00"),
            ("lease_break_fee", "Break Fee", "25.00"),
            ("other", "Other", "40.00"),
        ]
        for category, description, amount in additions:
            self.assertEqual(
                self.client.post(
                    f"/api/dispositions/{disposition.id}/add-deduction/",
                    {"category": category, "description": description, "amount": amount},
                    format="json",
                ).status_code,
                status.HTTP_201_CREATED,
            )

        finalize = self.client.post(f"/api/dispositions/{disposition.id}/finalize/", {}, format="json")
        self.assertEqual(finalize.status_code, status.HTTP_200_OK, finalize.content)
        disposition.refresh_from_db()

        ledger_entries = SecurityDepositLedger.objects.filter(journal_entry=disposition.journal_entry)
        entry_types = {entry.entry_type for entry in ledger_entries}
        self.assertSetEqual(
            entry_types,
            {
                SecurityDepositLedger.TYPE_RETURN,
                SecurityDepositLedger.TYPE_DEDUCTION_RENT,
                SecurityDepositLedger.TYPE_DEDUCTION_DAMAGE,
                SecurityDepositLedger.TYPE_DEDUCTION_OTHER,
            },
        )
        self.assertEqual(ledger_entries.filter(entry_type=SecurityDepositLedger.TYPE_DEDUCTION_OTHER).count(), 4)

    def test_finalize_idempotent(self):
        lease = self.create_security_deposit_lease("S115", monthly_rent=Decimal("1000.00"))
        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "1000.00",
                "source_id": 6108,
                "entry_date": "2026-04-12",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        response = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-13", "deadline_days": 30},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        disposition = SecurityDepositDisposition.objects.get(id=response.data["id"])
        self.client.post(
            f"/api/dispositions/{disposition.id}/add-deduction/",
            {"category": "other", "description": "Other", "amount": "250.00"},
            format="json",
        )

        first_finalize = self.client.post(f"/api/dispositions/{disposition.id}/finalize/", {}, format="json")
        self.assertEqual(first_finalize.status_code, status.HTTP_200_OK, first_finalize.content)
        disposition.refresh_from_db()
        journal_entry_id = disposition.journal_entry_id
        ledger_count = SecurityDepositLedger.objects.filter(journal_entry=disposition.journal_entry).count()

        second_finalize = self.client.post(f"/api/dispositions/{disposition.id}/finalize/", {}, format="json")
        self.assertEqual(second_finalize.status_code, status.HTTP_200_OK, second_finalize.content)
        disposition.refresh_from_db()
        self.assertEqual(disposition.journal_entry_id, journal_entry_id)
        self.assertEqual(
            SecurityDepositLedger.objects.filter(journal_entry_id=journal_entry_id).count(),
            ledger_count,
        )

    def test_finalize_atomic(self):
        lease = self.create_security_deposit_lease("S116", monthly_rent=Decimal("800.00"))
        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "800.00",
                "source_id": 6109,
                "entry_date": "2026-04-13",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)
        before_count = SecurityDepositLedger.objects.filter(lease=lease).count()

        response = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-14", "deadline_days": 30},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        disposition = SecurityDepositDisposition.objects.get(id=response.data["id"])

        with patch("properties.security_deposits._create_posted_journal_entry", side_effect=ValidationError("Posting failed")):
            finalize = self.client.post(f"/api/dispositions/{disposition.id}/finalize/", {}, format="json")
        self.assertEqual(finalize.status_code, status.HTTP_400_BAD_REQUEST, finalize.content)

        disposition.refresh_from_db()
        self.assertIsNone(disposition.journal_entry)
        self.assertEqual(SecurityDepositLedger.objects.filter(lease=lease).count(), before_count)

    def test_overdue_detection_org_scoped(self):
        lease_one = self.create_security_deposit_lease("S117", monthly_rent=Decimal("1000.00"))
        self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease_one.id,
                "amount": "1000.00",
                "source_id": 6110,
                "entry_date": "2025-12-01",
            },
            format="json",
        )
        response_one = self.client.post(
            f"/api/leases/{lease_one.id}/move-out/",
            {"move_out_date": "2025-12-10", "deadline_days": 10},
            format="json",
        )
        self.assertEqual(response_one.status_code, status.HTTP_201_CREATED, response_one.content)

        other_user, other_org = self.create_org_user(
            username="other_manager",
            email="other.manager@acme.test",
            role=UserProfile.ROLE_MANAGER,
        )
        other_property = Property.objects.create(
            organization=other_org,
            name="Other Property",
            address_line1="200 Other Ave",
            city="Metropolis",
            state="CA",
            zip_code="90002",
            property_type=Property.PROPERTY_TYPE_RESIDENTIAL,
            description="Other property",
        )
        other_tenant = Tenant.objects.create(
            organization=other_org,
            first_name="Other",
            last_name="Tenant",
            email="other@acme.test",
            phone="555-1200",
        )
        other_unit = Unit.objects.create(
            organization=other_org,
            property=other_property,
            unit_number="B1",
            bedrooms=1,
            bathrooms=Decimal("1.00"),
            square_feet=650,
            rent_amount=Decimal("900.00"),
            is_available=False,
        )
        other_lease = Lease.objects.create(
            organization=other_org,
            tenant=other_tenant,
            unit=other_unit,
            start_date=date(2025, 1, 1),
            end_date=date(2026, 12, 31),
            monthly_rent=Decimal("900.00"),
            security_deposit=Decimal("900.00"),
        )
        SecurityDepositDisposition.objects.create(
            organization=other_org,
            lease=other_lease,
            move_out_date=date(2025, 11, 1),
            disposition_due_date=date(2025, 11, 11),
            total_deposits_held=Decimal("900.00"),
            status=SecurityDepositDisposition.STATUS_DRAFT,
        )

        overdue = self.client.get("/api/dispositions/overdue/", format="json")
        self.assertEqual(overdue.status_code, status.HTTP_200_OK, overdue.content)
        payload = overdue.data
        rows = payload if isinstance(payload, list) else payload.get("results", payload)
        ids = {row["id"] for row in rows}
        self.assertIn(response_one.data["id"], ids)
        self.assertNotIn(
            SecurityDepositDisposition.objects.filter(organization=other_org).last().id,
            ids,
        )

    def test_finalize_respects_period_lock(self):
        lease = self.create_security_deposit_lease("S118", monthly_rent=Decimal("900.00"))
        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "900.00",
                "source_id": 6111,
                "entry_date": "2026-04-15",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        AccountingPeriod.objects.create(
            organization=self.organization,
            period_start=date(2026, 4, 1),
            period_end=date(2026, 4, 30),
            is_locked=True,
        )

        response = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-16", "deadline_days": 30},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        disposition = SecurityDepositDisposition.objects.get(id=response.data["id"])

        finalize = self.client.post(
            f"/api/dispositions/{disposition.id}/finalize/",
            {"posting_date": "2026-04-16"},
            format="json",
        )
        self.assertEqual(finalize.status_code, status.HTTP_400_BAD_REQUEST, finalize.content)
        disposition.refresh_from_db()
        self.assertEqual(disposition.status, SecurityDepositDisposition.STATUS_DRAFT)

    def test_finalize_uses_posting_date_not_move_out(self):
        lease = self.create_security_deposit_lease("S119", monthly_rent=Decimal("1000.00"))
        receive = self.client.post(
            "/api/accounting/security-deposits/receive/",
            {
                "lease_id": lease.id,
                "amount": "1000.00",
                "source_id": 6112,
                "entry_date": "2026-04-16",
            },
            format="json",
        )
        self.assertEqual(receive.status_code, status.HTTP_201_CREATED, receive.content)

        response = self.client.post(
            f"/api/leases/{lease.id}/move-out/",
            {"move_out_date": "2026-04-17", "deadline_days": 30},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        disposition = SecurityDepositDisposition.objects.get(id=response.data["id"])

        finalize = self.client.post(
            f"/api/dispositions/{disposition.id}/finalize/",
            {"posting_date": "2026-04-24"},
            format="json",
        )
        self.assertEqual(finalize.status_code, status.HTTP_200_OK, finalize.content)
        disposition.refresh_from_db()
        self.assertEqual(disposition.posting_date, date(2026, 4, 24))
        self.assertEqual(disposition.journal_entry.entry_date, date(2026, 4, 24))


class TestOwnerDistributions(AccountingTestBase):
    def test_compute_distributable_from_gl(self):
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "1000.00", "property_id": self.property.id},
                {"account": self.get_account("4100").id, "debit_amount": "1000.00", "credit_amount": "0.00", "property_id": self.property.id},
            ],
            memo="Rent Credit",
            entry_date="2026-02-01",
        )
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("5100").id, "debit_amount": "300.00", "credit_amount": "0.00", "property_id": self.property.id},
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "300.00", "property_id": self.property.id},
            ],
            memo="Repairs Expense",
            entry_date="2026-02-15",
        )

        result = compute_distributable(
            organization=self.organization,
            property=self.property,
            period_start=date(2026, 2, 1),
            period_end=date(2026, 2, 28),
        )
        self.assertEqual(result["gross_income"], Decimal("1000.00"))
        self.assertEqual(result["total_expenses"], Decimal("300.00"))
        self.assertEqual(result["management_fees"], Decimal("0.00"))
        self.assertEqual(result["reserve_holdback"], Decimal("0.00"))
        self.assertEqual(result["distributable_amount"], Decimal("700.00"))

    def test_management_fees_not_double_counted(self):
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("5500").id, "debit_amount": "0.00", "credit_amount": "250.00", "property_id": self.property.id},
                {"account": self.get_account("4200").id, "debit_amount": "250.00", "credit_amount": "0.00", "property_id": self.property.id},
            ],
            memo="Management fee collection",
            entry_date="2026-02-10",
            source_type="management_fee",
        )
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("5500").id, "debit_amount": "0.00", "credit_amount": "150.00", "property_id": self.property.id},
                {"account": self.get_account("4200").id, "debit_amount": "150.00", "credit_amount": "0.00", "property_id": self.property.id},
            ],
            memo="General expense",
            entry_date="2026-02-11",
        )

        result = compute_distributable(
            organization=self.organization,
            property=self.property,
            period_start=date(2026, 2, 1),
            period_end=date(2026, 2, 28),
        )
        self.assertEqual(result["total_expenses"], Decimal("400.00"))
        self.assertEqual(result["management_fees"], Decimal("250.00"))
        self.assertEqual(result["distributable_amount"], Decimal("-400.00"))

    def test_create_distribution_draft(self):
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "1600.00", "property_id": self.property.id},
                {"account": self.get_account("4100").id, "debit_amount": "1600.00", "credit_amount": "0.00", "property_id": self.property.id},
            ],
            entry_date="2026-02-01",
            memo="Month 02 Revenue",
        )
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("5100").id, "debit_amount": "100.00", "credit_amount": "0.00", "property_id": self.property.id},
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "100.00", "property_id": self.property.id},
            ],
            entry_date="2026-02-05",
            memo="Month 02 Expense",
        )

        response = self.client.post(
            "/api/accounting/distributions/",
            {
                "property": self.property.id,
                "period_start": "2026-02-01",
                "period_end": "2026-02-28",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.assertEqual(response.data["status"], OwnerDistribution.STATUS_DRAFT)
        self.assertEqual(response.data["distribution_amount"], "1500.00")
        self.assertEqual(response.data["gross_income"], "1600.00")
        self.assertEqual(response.data["total_expenses"], "100.00")
        self.assertIsNone(response.data["journal_entry"])

    def test_distribution_amount_defaults_to_distributable(self):
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "950.00", "property_id": self.property.id},
                {"account": self.get_account("4100").id, "debit_amount": "950.00", "credit_amount": "0.00", "property_id": self.property.id},
            ],
            entry_date="2026-03-01",
        )
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("5100").id, "debit_amount": "120.00", "credit_amount": "0.00", "property_id": self.property.id},
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "120.00", "property_id": self.property.id},
            ],
            entry_date="2026-03-02",
        )
        response = self.client.post(
            "/api/accounting/distributions/",
            {
                "property": self.property.id,
                "period_start": "2026-03-01",
                "period_end": "2026-03-31",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.assertEqual(response.data["distribution_amount"], "830.00")
        self.assertEqual(response.data["distributable_amount"], "830.00")

    def test_post_distribution_correct_je(self):
        create_response = self.client.post(
            "/api/accounting/distributions/",
            {
                "property": self.property.id,
                "period_start": "2026-03-01",
                "period_end": "2026-03-31",
                "distribution_amount": "250.00",
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED, create_response.content)
        distribution = OwnerDistribution.objects.get(id=create_response.data["id"])
        post_response = self.client.post(
            f"/api/accounting/distributions/{distribution.id}/post/",
            {"posting_date": "2026-03-15"},
            format="json",
        )
        self.assertEqual(post_response.status_code, status.HTTP_200_OK, post_response.content)
        distribution.refresh_from_db()
        self.assertEqual(distribution.status, OwnerDistribution.STATUS_PAID)
        self.assertEqual(distribution.paid_date, date(2026, 3, 15))

        journal = distribution.journal_entry
        self.assertIsNotNone(journal)
        self.assertEqual(journal.status, JournalEntry.STATUS_POSTED)
        self.assertSetEqual(
            {line.account.account_code for line in journal.lines.all()},
            {self.get_account("3020").account_code, self.get_account("1020").account_code},
        )

        lines = list(journal.lines.all())
        self.assertEqual(
            sum(_to_decimal(line.debit_amount) for line in lines if line.account.account_code == "3020"),
            Decimal("250.00"),
        )
        self.assertEqual(
            sum(_to_decimal(line.credit_amount) for line in lines if line.account.account_code == "1020"),
            Decimal("250.00"),
        )

    def test_post_distribution_idempotent(self):
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "600.00", "property_id": self.property.id},
                {"account": self.get_account("4100").id, "debit_amount": "600.00", "credit_amount": "0.00", "property_id": self.property.id},
            ],
            entry_date="2026-04-01",
        )
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("5100").id, "debit_amount": "50.00", "credit_amount": "0.00", "property_id": self.property.id},
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "50.00", "property_id": self.property.id},
            ],
            entry_date="2026-04-02",
        )
        create_response = self.client.post(
            "/api/accounting/distributions/",
            {
                "property": self.property.id,
                "period_start": "2026-04-01",
                "period_end": "2026-04-30",
                "distribution_amount": "550.00",
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED, create_response.content)
        distribution = OwnerDistribution.objects.get(id=create_response.data["id"])

        first_post = self.client.post(
            f"/api/accounting/distributions/{distribution.id}/post/",
            {"posting_date": "2026-04-10"},
            format="json",
        )
        self.assertEqual(first_post.status_code, status.HTTP_200_OK, first_post.content)
        distribution.refresh_from_db()
        first_journal_id = distribution.journal_entry_id

        second_post = self.client.post(
            f"/api/accounting/distributions/{distribution.id}/post/",
            {"posting_date": "2026-04-11"},
            format="json",
        )
        self.assertEqual(second_post.status_code, status.HTTP_200_OK, second_post.content)
        distribution.refresh_from_db()
        self.assertEqual(distribution.journal_entry_id, first_journal_id)
        self.assertEqual(
            JournalEntry.objects.filter(
                source_type="owner_distribution",
                source_id=distribution.id,
            ).count(),
            1,
        )

    def test_post_distribution_respects_period_lock(self):
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "700.00", "property_id": self.property.id},
                {"account": self.get_account("4100").id, "debit_amount": "700.00", "credit_amount": "0.00", "property_id": self.property.id},
            ],
            entry_date="2026-05-01",
        )
        create_response = self.client.post(
            "/api/accounting/distributions/",
            {
                "property": self.property.id,
                "period_start": "2026-05-01",
                "period_end": "2026-05-31",
                "distribution_amount": "700.00",
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED, create_response.content)
        distribution = OwnerDistribution.objects.get(id=create_response.data["id"])

        AccountingPeriod.objects.create(
            organization=self.organization,
            period_start=date(2026, 5, 1),
            period_end=date(2026, 5, 31),
            is_locked=True,
        )

        post_response = self.client.post(
            f"/api/accounting/distributions/{distribution.id}/post/",
            {"posting_date": "2026-05-10"},
            format="json",
        )
        self.assertEqual(post_response.status_code, status.HTTP_400_BAD_REQUEST, post_response.content)
        distribution.refresh_from_db()
        self.assertEqual(distribution.status, OwnerDistribution.STATUS_DRAFT)
        self.assertIsNone(distribution.journal_entry)

    def test_cancel_draft_no_reversal(self):
        create_response = self.client.post(
            "/api/accounting/distributions/",
            {
                "property": self.property.id,
                "period_start": "2026-06-01",
                "period_end": "2026-06-30",
                "distribution_amount": "500.00",
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED, create_response.content)
        distribution = OwnerDistribution.objects.get(id=create_response.data["id"])

        cancel_response = self.client.post(
            f"/api/accounting/distributions/{distribution.id}/cancel/",
            format="json",
        )
        self.assertEqual(cancel_response.status_code, status.HTTP_200_OK, cancel_response.content)
        distribution.refresh_from_db()
        self.assertEqual(distribution.status, OwnerDistribution.STATUS_CANCELLED)
        self.assertEqual(distribution.journal_entry, None)
        self.assertEqual(
            JournalEntry.objects.filter(
                source_type="owner_distribution_reversal",
                source_id=distribution.id,
            ).count(),
            0,
        )

    def test_cancel_paid_creates_reversal_je(self):
        create_response = self.client.post(
            "/api/accounting/distributions/",
            {
                "property": self.property.id,
                "period_start": "2026-07-01",
                "period_end": "2026-07-31",
                "distribution_amount": "350.00",
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED, create_response.content)
        distribution = OwnerDistribution.objects.get(id=create_response.data["id"])

        self.client.post(
            f"/api/accounting/distributions/{distribution.id}/post/",
            {"posting_date": "2026-07-15"},
            format="json",
        )

        cancel_response = self.client.post(
            f"/api/accounting/distributions/{distribution.id}/cancel/",
            format="json",
        )
        self.assertEqual(cancel_response.status_code, status.HTTP_200_OK, cancel_response.content)
        distribution.refresh_from_db()
        self.assertEqual(distribution.status, OwnerDistribution.STATUS_CANCELLED)

        reversal = JournalEntry.objects.get(
            source_type="owner_distribution_reversal",
            source_id=distribution.id,
        )
        self.assertEqual(reversal.status, JournalEntry.STATUS_POSTED)
        self.assertSetEqual(
            {line.account.account_code for line in reversal.lines.all()},
            {self.get_account("3020").account_code, self.get_account("1020").account_code},
        )

    def test_cancel_distribution_idempotent(self):
        create_response = self.client.post(
            "/api/accounting/distributions/",
            {
                "property": self.property.id,
                "period_start": "2026-08-01",
                "period_end": "2026-08-31",
                "distribution_amount": "280.00",
            },
            format="json",
        )
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED, create_response.content)
        distribution = OwnerDistribution.objects.get(id=create_response.data["id"])
        self.client.post(f"/api/accounting/distributions/{distribution.id}/post/", format="json")
        first_cancel = self.client.post(
            f"/api/accounting/distributions/{distribution.id}/cancel/",
            format="json",
        )
        self.assertEqual(first_cancel.status_code, status.HTTP_200_OK, first_cancel.content)
        distribution.refresh_from_db()
        self.assertEqual(distribution.status, OwnerDistribution.STATUS_CANCELLED)
        second_cancel = self.client.post(
            f"/api/accounting/distributions/{distribution.id}/cancel/",
            format="json",
        )
        self.assertEqual(second_cancel.status_code, status.HTTP_200_OK, second_cancel.content)
        self.assertEqual(
            JournalEntry.objects.filter(
                source_type="owner_distribution_reversal",
                source_id=distribution.id,
            ).count(),
            1,
        )

    def test_preview_no_side_effects(self):
        self.create_posted_journal_entry(
            [
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "440.00", "property_id": self.property.id},
                {"account": self.get_account("4100").id, "debit_amount": "440.00", "credit_amount": "0.00", "property_id": self.property.id},
            ],
            entry_date="2026-09-01",
        )

        before_count = OwnerDistribution.objects.count()
        response = self.client.post(
            "/api/accounting/distributions/preview/",
            {
                "property_id": self.property.id,
                "period_start": "2026-09-01",
                "period_end": "2026-09-30",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(_to_decimal(response.data["distributable_amount"]), Decimal("440.00"))
        self.assertEqual(OwnerDistribution.objects.count(), before_count)

    def test_ytd_totals_in_list(self):
        current_year = date.today().year
        prior_year = current_year - 1

        self.create_posted_journal_entry(
            [
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "120.00", "property_id": self.property.id},
                {"account": self.get_account("4100").id, "debit_amount": "120.00", "credit_amount": "0.00", "property_id": self.property.id},
            ],
            entry_date=f"{current_year}-01-10",
        )
        paid_current = self.client.post(
            "/api/accounting/distributions/",
            {
                "property": self.property.id,
                "period_start": f"{current_year}-01-01",
                "period_end": f"{current_year}-01-31",
            },
            format="json",
        )
        self.assertEqual(paid_current.status_code, status.HTTP_201_CREATED, paid_current.content)
        self.client.post(
            f"/api/accounting/distributions/{paid_current.data['id']}/post/",
            {"posting_date": f"{current_year}-01-15"},
            format="json",
        )

        self.create_posted_journal_entry(
            [
                {"account": self.get_account("1020").id, "debit_amount": "0.00", "credit_amount": "75.00", "property_id": self.property.id},
                {"account": self.get_account("4100").id, "debit_amount": "75.00", "credit_amount": "0.00", "property_id": self.property.id},
            ],
            entry_date=f"{prior_year}-12-15",
        )
        paid_prior = self.client.post(
            "/api/accounting/distributions/",
            {
                "property": self.property.id,
                "period_start": f"{prior_year}-12-01",
                "period_end": f"{prior_year}-12-31",
            },
            format="json",
        )
        self.assertEqual(paid_prior.status_code, status.HTTP_201_CREATED, paid_prior.content)
        self.client.post(
            f"/api/accounting/distributions/{paid_prior.data['id']}/post/",
            {"posting_date": f"{prior_year}-12-20"},
            format="json",
        )

        response = self.client.get(
            "/api/accounting/distributions/",
            {"property_id": self.property.id},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertAlmostEqual(
            _to_decimal(response.data["ytd_paid_total"]),
            Decimal("120.00"),
        )
        self.assertEqual(len(response.data["distributions"]), 2)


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
    def test_reconciliation_create_with_auto_match(self):
        journal_entry = self.create_reconciliation_journal_entry(
            entry_date=date(2026, 2, 14),
            amount=Decimal("125.00"),
        )
        imported_tx = self.create_booked_imported_transaction(
            amount=Decimal("125.00"),
            entry=journal_entry,
            entry_date=date(2026, 2, 14),
            description="Auto-match fixture",
        )

        response = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-14",
                "end_date": "2026-02-20",
                "statement_ending_balance": "125.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        self.assertEqual(response.data.get("auto_matched"), 1)

        detail = self.client.get(f"/api/accounting/reconciliations/{response.data['id']}/").data
        self.assertEqual(detail["matched_count"], 1)
        self.assertEqual(detail["unmatched_bank_count"], 0)
        self.assertEqual(detail["unmatched_book_count"], 0)
        self.assertEqual(_to_decimal(detail["difference"]), Decimal("0.00"))
        self.assertEqual(
            ImportedTransaction.objects.get(id=imported_tx.id).status,
            ImportedTransaction.STATUS_MATCHED,
        )

    def test_reconciliation_manual_match_and_unmatch(self):
        journal_entry = self.create_reconciliation_journal_entry(
            entry_date=date(2026, 2, 15),
            amount=Decimal("200.00"),
            memo="Manual match JE",
        )
        imported_tx = self.create_booked_imported_transaction(
            amount=Decimal("150.00"),
            entry=journal_entry,
            entry_date=date(2026, 2, 15),
            description="Manual match fixture",
        )
        bank_line_id = JournalEntryLine.objects.filter(
            journal_entry=journal_entry,
            account=self.get_account("1020"),
        ).values_list("id", flat=True).first()

        response = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-14",
                "end_date": "2026-02-20",
                "statement_ending_balance": "200.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        reconciliation_id = response.data["id"]

        match_response = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/add-match/",
            {
                "imported_transaction_id": imported_tx.id,
                "journal_entry_line_id": bank_line_id,
            },
            format="json",
        )
        self.assertEqual(match_response.status_code, status.HTTP_201_CREATED, match_response.content)
        self.assertEqual(
            match_response.data["match_type"],
            ReconciliationMatch.MATCH_TYPE_MANUAL,
        )
        self.assertEqual(
            ImportedTransaction.objects.get(id=imported_tx.id).status,
            ImportedTransaction.STATUS_MATCHED,
        )

        remove_response = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/remove-match/",
            {"match_id": match_response.data["id"]},
            format="json",
        )
        self.assertEqual(remove_response.status_code, status.HTTP_200_OK, remove_response.content)
        self.assertEqual(
            ImportedTransaction.objects.get(id=imported_tx.id).status,
            ImportedTransaction.STATUS_BOOKED,
        )

    def test_reconciliation_exclude_and_reinclude(self):
        journal_entry = self.create_reconciliation_journal_entry(
            entry_date=date(2026, 2, 10),
            amount=Decimal("100.00"),
            memo="Exclude fixture JE",
        )
        imported_tx = self.create_booked_imported_transaction(
            amount=Decimal("100.00"),
            entry=journal_entry,
            entry_date=date(2026, 2, 10),
            description="Exclude fixture txn",
        )

        response = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-01",
                "end_date": "2026-02-28",
                "statement_ending_balance": "100.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        reconciliation_id = response.data["id"]

        exclude_response = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/exclude/",
            {"imported_transaction_id": imported_tx.id},
            format="json",
        )
        self.assertEqual(exclude_response.status_code, status.HTTP_201_CREATED, exclude_response.content)
        self.assertEqual(exclude_response.data["match_type"], ReconciliationMatch.MATCH_TYPE_EXCLUDED)
        self.assertEqual(
            ImportedTransaction.objects.get(id=imported_tx.id).status,
            ImportedTransaction.STATUS_EXCLUDED,
        )

        remove_response = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/remove-match/",
            {"match_id": exclude_response.data["id"]},
            format="json",
        )
        self.assertEqual(remove_response.status_code, status.HTTP_200_OK, remove_response.content)
        self.assertEqual(
            ImportedTransaction.objects.get(id=imported_tx.id).status,
            ImportedTransaction.STATUS_BOOKED,
        )

    def test_reconciliation_auto_match_is_idempotent(self):
        journal_entry = self.create_reconciliation_journal_entry(
            entry_date=date(2026, 2, 14),
            amount=Decimal("80.00"),
        )
        self.create_booked_imported_transaction(
            amount=Decimal("80.00"),
            entry=journal_entry,
            entry_date=date(2026, 2, 14),
            description="Auto-match idempotent fixture",
        )

        response = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-14",
                "end_date": "2026-02-20",
                "statement_ending_balance": "80.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        reconciliation_id = response.data["id"]

        auto_match_response = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/auto-match/",
            {},
            format="json",
        )
        self.assertEqual(auto_match_response.status_code, status.HTTP_200_OK, auto_match_response.content)
        self.assertEqual(auto_match_response.data.get("auto_matched"), 0)
        self.assertEqual(
            ReconciliationMatch.objects.filter(reconciliation_id=reconciliation_id).count(),
            1,
        )

    def test_reconciliation_manual_match_is_idempotent(self):
        journal_entry = self.create_reconciliation_journal_entry(
            entry_date=date(2026, 2, 16),
            amount=Decimal("90.00"),
            memo="Manual idempotent fixture JE",
        )
        imported_tx = self.create_booked_imported_transaction(
            amount=Decimal("90.00"),
            entry=journal_entry,
            entry_date=date(2026, 2, 16),
            description="Manual idempotent fixture",
        )
        bank_line_id = JournalEntryLine.objects.filter(
            journal_entry=journal_entry,
            account=self.get_account("1020"),
        ).values_list("id", flat=True).first()

        response = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-14",
                "end_date": "2026-02-20",
                "statement_ending_balance": "90.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        reconciliation_id = response.data["id"]

        first_match = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/add-match/",
            {
                "imported_transaction_id": imported_tx.id,
                "journal_entry_line_id": bank_line_id,
            },
            format="json",
        )
        self.assertEqual(first_match.status_code, status.HTTP_201_CREATED, first_match.content)
        first_match_id = first_match.data["id"]

        duplicate_match = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/add-match/",
            {
                "imported_transaction_id": imported_tx.id,
                "journal_entry_line_id": bank_line_id,
            },
            format="json",
        )
        self.assertEqual(duplicate_match.status_code, status.HTTP_200_OK, duplicate_match.content)
        self.assertEqual(duplicate_match.data["id"], first_match_id)
        self.assertEqual(
            ReconciliationMatch.objects.filter(reconciliation_id=reconciliation_id).count(),
            1,
        )

    def test_reconciliation_complete_blocks_when_unbalanced(self):
        journal_entry = self.create_reconciliation_journal_entry(
            entry_date=date(2026, 2, 7),
            amount=Decimal("180.00"),
            memo="Unbalanced JE",
        )
        journal_entry_line_id = JournalEntryLine.objects.filter(
            journal_entry=journal_entry,
            account=self.get_account("1020"),
        ).first().id
        self.assertTrue(journal_entry_line_id)

        response = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-01",
                "end_date": "2026-02-28",
                "statement_ending_balance": "150.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)

        reconciliation_id = response.data["id"]
        complete_response = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/complete/",
            {},
            format="json",
        )
        self.assertEqual(complete_response.status_code, status.HTTP_400_BAD_REQUEST, complete_response.content)
        self.assertEqual(
            complete_response.data["detail"],
            "Reconciliation cannot be completed because the account is out of balance.",
        )
        recon = BankReconciliation.objects.get(id=reconciliation_id)
        self.assertEqual(recon.status, BankReconciliation.STATUS_IN_PROGRESS)

    def test_reconciliation_action_with_stale_reconciliation_id(self):
        response = self.client.post(
            "/api/accounting/reconciliations/999999/auto-match/",
            {},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND, response.content)

    def test_reconciliation_stale_reconciliation_id_for_action_endpoints(self):
        match_response = self.client.post(
            "/api/accounting/reconciliations/999999/match/",
            {},
            format="json",
        )
        self.assertEqual(match_response.status_code, status.HTTP_404_NOT_FOUND, match_response.content)

        auto_match_response = self.client.post(
            "/api/accounting/reconciliations/999999/auto-match/",
            {},
            format="json",
        )
        self.assertEqual(auto_match_response.status_code, status.HTTP_404_NOT_FOUND, auto_match_response.content)

        exclude_response = self.client.post(
            "/api/accounting/reconciliations/999999/exclude/",
            {},
            format="json",
        )
        self.assertEqual(exclude_response.status_code, status.HTTP_404_NOT_FOUND, exclude_response.content)

        remove_response = self.client.post(
            "/api/accounting/reconciliations/999999/remove-match/",
            {"match_id": 1},
            format="json",
        )
        self.assertEqual(remove_response.status_code, status.HTTP_404_NOT_FOUND, remove_response.content)

    def test_reconciliation_actions_scoped_to_active_organization(self):
        response = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-01",
                "end_date": "2026-02-28",
                "statement_ending_balance": "0.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        reconciliation_id = response.data["id"]

        foreign_user, _ = self.create_org_user(username="cross_org_recon", email="cross_org_recon@acme.test")
        self.authenticate(foreign_user.username, "SecurePass123!")

        listing = self.client.get("/api/accounting/reconciliations/")
        if isinstance(listing.data, dict):
            reconciliation_items = listing.data.get("results", [])
        else:
            reconciliation_items = listing.data
        self.assertEqual(len(list(reconciliation_items)), 0, listing.data)

        detail_response = self.client.get(f"/api/accounting/reconciliations/{reconciliation_id}/")
        self.assertEqual(detail_response.status_code, status.HTTP_404_NOT_FOUND, detail_response.content)

        auto_match_response = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/auto-match/",
            {},
            format="json",
        )
        self.assertEqual(auto_match_response.status_code, status.HTTP_404_NOT_FOUND, auto_match_response.content)

        complete_response = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/complete/",
            {},
            format="json",
        )
        self.assertEqual(complete_response.status_code, status.HTTP_404_NOT_FOUND, complete_response.content)

    def test_reconciliation_complete_is_idempotent(self):
        response = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-01",
                "end_date": "2026-02-28",
                "statement_ending_balance": "0.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        reconciliation_id = response.data["id"]

        first_complete = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/complete/",
            {},
            format="json",
        )
        self.assertEqual(first_complete.status_code, status.HTTP_200_OK, first_complete.content)
        second_complete = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/complete/",
            {},
            format="json",
        )
        self.assertEqual(second_complete.status_code, status.HTTP_200_OK, second_complete.content)
        self.assertEqual(second_complete.data["status"], BankReconciliation.STATUS_COMPLETED)

    def test_reconciliation_access_denied_for_tenant(self):
        tenant_user = User.objects.create_user(
            username="tenant_recon_user",
            email="tenant.recon@acme.test",
            password="TenantPass123!",
        )
        tenant_profile, _ = UserProfile.objects.get_or_create(user=tenant_user)
        tenant_profile.role = UserProfile.ROLE_TENANT
        tenant_profile.organization = self.organization
        tenant_profile.email_verified = True
        tenant_profile.save(update_fields=["role", "organization", "email_verified"])
        self.authenticate(tenant_user.username, "TenantPass123!")

        response = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-01",
                "end_date": "2026-02-28",
                "statement_ending_balance": "0.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN, response.content)

    def test_reconciliation_access_denied_for_readonly(self):
        readonly_user = User.objects.create_user(
            username="readonly_recon_user",
            email="readonly.recon@acme.test",
            password="ReadonlyPass123!",
        )
        readonly_profile, _ = UserProfile.objects.get_or_create(user=readonly_user)
        readonly_profile.role = UserProfile.ROLE_READONLY
        readonly_profile.organization = self.organization
        readonly_profile.email_verified = True
        readonly_profile.save(update_fields=["role", "organization", "email_verified"])
        self.authenticate(readonly_user.username, "ReadonlyPass123!")

        response = self.client.post(
            "/api/accounting/reconciliations/1/complete/",
            {},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN, response.content)

    def test_reconciliation_duplicate_open_range_blocked(self):
        response_a = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-01",
                "end_date": "2026-02-10",
                "statement_ending_balance": "0.00",
            },
            format="json",
        )
        self.assertEqual(response_a.status_code, status.HTTP_201_CREATED, response_a.content)

        response_b = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-05",
                "end_date": "2026-02-15",
                "statement_ending_balance": "0.00",
            },
            format="json",
        )
        self.assertEqual(response_b.status_code, status.HTTP_400_BAD_REQUEST, response_b.content)
        self.assertEqual(
            response_b.data["detail"],
            "An open reconciliation already exists for this account in the selected date range.",
        )

    def test_reconciliation_close_alias_matches_complete(self):
        journal_entry = self.create_reconciliation_journal_entry(
            entry_date=date(2026, 2, 14),
            amount=Decimal("95.00"),
        )
        self.create_booked_imported_transaction(
            amount=Decimal("95.00"),
            entry=journal_entry,
            entry_date=date(2026, 2, 14),
            description="Close alias fixture",
        )

        response = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-14",
                "end_date": "2026-02-20",
                "statement_ending_balance": "95.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        reconciliation_id = response.data["id"]

        # close alias should mirror complete behavior.
        close_response = self.client.post(
            f"/api/accounting/reconciliations/{reconciliation_id}/close/",
            {},
            format="json",
        )
        self.assertEqual(close_response.status_code, status.HTTP_200_OK, close_response.content)
        self.assertEqual(close_response.data["status"], BankReconciliation.STATUS_COMPLETED)

    def test_reconciliation_detail_payload_contract(self):
        journal_entry = self.create_reconciliation_journal_entry(
            entry_date=date(2026, 2, 14),
            amount=Decimal("125.00"),
        )
        self.create_booked_imported_transaction(
            amount=Decimal("125.00"),
            entry=journal_entry,
            entry_date=date(2026, 2, 14),
            description="Payload contract fixture",
        )

        response = self.client.post(
            "/api/accounting/reconciliations/",
            {
                "account": self.get_account("1020").id,
                "start_date": "2026-02-14",
                "end_date": "2026-02-20",
                "statement_ending_balance": "125.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        detail = self.client.get(f"/api/accounting/reconciliations/{response.data['id']}/").data

        for expected in [
            "matched_count",
            "unmatched_bank_count",
            "unmatched_book_count",
            "book_balance",
            "difference",
            "matches",
            "unmatched_bank_transactions",
            "unmatched_book_entries",
        ]:
            self.assertIn(expected, detail)

        self.assertIsInstance(detail["matches"], list)
        self.assertIsInstance(detail["unmatched_bank_transactions"], list)
        self.assertIsInstance(detail["unmatched_book_entries"], list)
        if detail["matches"]:
            self.assertIn("imported_transaction_detail", detail["matches"][0])
            self.assertIn("journal_entry_line_detail", detail["matches"][0])


class TestBudgetManagementEnhancements(AccountingTestBase):
    def create_budget(
        self,
        *,
        name="Budget for 2026",
        fiscal_year=2026,
        lines=None,
        is_active=True,
    ):
        payload = {
            "name": name,
            "fiscal_year": fiscal_year,
            "is_active": is_active,
            "lines": lines or [],
        }
        response = self.client.post(
            "/api/accounting/budgets/",
            payload,
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.content)
        return response

    def test_budget_status_lifecycle_and_locked_update_delete_guardrails(self):
        response = self.create_budget(
            name="Lifecycle Budget",
            lines=[
                {
                    "account": self.get_account("4100").id,
                    "jan": "100.00",
                    "notes": "Base",
                }
            ],
        )
        budget_id = response.data["id"]
        self.assertEqual(response.data["status"], Budget.STATUS_DRAFT)

        approve_response = self.client.post(
            f"/api/accounting/budgets/{budget_id}/approve/",
            {},
            format="json",
        )
        self.assertEqual(approve_response.status_code, status.HTTP_200_OK, approve_response.content)
        self.assertEqual(approve_response.data["status"], Budget.STATUS_APPROVED)

        lock_response = self.client.post(
            f"/api/accounting/budgets/{budget_id}/lock/",
            {},
            format="json",
        )
        self.assertEqual(lock_response.status_code, status.HTTP_200_OK, lock_response.content)
        self.assertEqual(lock_response.data["status"], Budget.STATUS_LOCKED)

        locked_update = self.client.patch(
            f"/api/accounting/budgets/{budget_id}/",
            {"name": "Attempted Update"},
            format="json",
        )
        self.assertEqual(locked_update.status_code, status.HTTP_400_BAD_REQUEST, locked_update.content)

        locked_delete = self.client.delete(f"/api/accounting/budgets/{budget_id}/")
        self.assertEqual(locked_delete.status_code, status.HTTP_400_BAD_REQUEST, locked_delete.content)

    def test_budget_clone_next_year_and_include_zero_lines_behavior(self):
        include_zero_payload = [
            {
                "account": self.get_account("4100").id,
                "jan": "120.00",
                "feb": "0.00",
                "notes": "Keep",
            },
            {
                "account": self.get_account("4200").id,
                "jan": "0.00",
                "feb": "0.00",
                "notes": "Skip when filtered",
            },
        ]
        filter_payload = [
            {
                "account": self.get_account("4100").id,
                "jan": "130.00",
                "feb": "0.00",
                "notes": "Keep",
            },
            {
                "account": self.get_account("4200").id,
                "jan": "0.00",
                "feb": "0.00",
                "notes": "Skip when filtered",
            },
        ]

        source_with_zero = self.create_budget(
            name="Clone With Zero Test",
            lines=include_zero_payload,
        )
        cloned = self.client.post(
            f"/api/accounting/budgets/{source_with_zero.data['id']}/clone/",
            {},
            format="json",
        )
        self.assertEqual(cloned.status_code, status.HTTP_201_CREATED, cloned.content)
        self.assertEqual(cloned.data["status"], Budget.STATUS_DRAFT)
        self.assertEqual(cloned.data["fiscal_year"], source_with_zero.data["fiscal_year"] + 1)
        self.assertEqual(len(cloned.data["lines"]), 2)

        source_without_zero = self.create_budget(
            name="Clone Filtered Test",
            lines=filter_payload,
        )
        filtered_clone = self.client.post(
            f"/api/accounting/budgets/{source_without_zero.data['id']}/clone/",
            {"include_zero_lines": False},
            format="json",
        )
        self.assertEqual(filtered_clone.status_code, status.HTTP_201_CREATED, filtered_clone.content)
        self.assertEqual(filtered_clone.data["status"], Budget.STATUS_DRAFT)
        self.assertEqual(
            filtered_clone.data["fiscal_year"],
            source_without_zero.data["fiscal_year"] + 1,
        )
        self.assertEqual(len(filtered_clone.data["lines"]), 1)
        self.assertEqual(filtered_clone.data["lines"][0]["account"], self.get_account("4100").id)

    def test_budget_line_validation_rejects_negative_and_cross_organization_account(self):
        negative = self.client.post(
            "/api/accounting/budgets/",
            {
                "name": "Negative Amount Budget",
                "fiscal_year": 2026,
                "lines": [
                    {
                        "account": self.get_account("4100").id,
                        "jan": "-10.00",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(negative.status_code, status.HTTP_400_BAD_REQUEST, negative.content)

        foreign_org_user = User.objects.create_user(
            username="budget_foreign_user",
            email="budget.foreign@acme.test",
            password="ForeignPass123!",
        )
        foreign_org = Organization.objects.create(
            name="Foreign Org",
            owner=foreign_org_user,
            plan=Organization.PLAN_ENTERPRISE,
        )
        seed_chart_of_accounts(foreign_org)
        foreign_account = AccountingCategory.objects.get(organization=foreign_org, account_code="1020")

        cross_org = self.client.post(
            "/api/accounting/budgets/",
            {
                "name": "Cross Org Budget",
                "fiscal_year": 2026,
                "lines": [
                    {
                        "account": foreign_account.id,
                        "jan": "10.00",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(cross_org.status_code, status.HTTP_400_BAD_REQUEST, cross_org.content)

    def test_budget_vs_actual_includes_monthly_buckets(self):
        budget_response = self.create_budget(
            name="Variance Budget",
            lines=[
                {
                    "account": self.get_account("4100").id,
                    "jan": "100.00",
                    "feb": "200.00",
                }
            ],
        )

        self.create_reconciliation_journal_entry(
            entry_date=date(2026, 1, 15),
            amount=Decimal("40.00"),
            debit_account_code="1020",
            credit_account_code="4100",
            memo="Jan Actual",
        )
        self.create_reconciliation_journal_entry(
            entry_date=date(2026, 2, 20),
            amount=Decimal("60.00"),
            debit_account_code="1020",
            credit_account_code="4100",
            memo="Feb Actual",
        )

        report = self.client.get(
            f"/api/accounting/reports/budget-vs-actual/?budget_id={budget_response.data['id']}&date_from=2026-01-01&date_to=2026-02-28"
        )
        self.assertEqual(report.status_code, status.HTTP_200_OK, report.content)
        row = next((r for r in report.data["rows"] if r["account_code"] == "4100"), None)
        self.assertIsNotNone(row)
        self.assertIn("monthly", row)
        self.assertEqual(row["monthly"]["jan"]["budget"], 100.0)
        self.assertEqual(row["monthly"]["jan"]["actual"], 40.0)
        self.assertEqual(row["monthly"]["feb"]["budget"], 200.0)
        self.assertEqual(row["monthly"]["feb"]["actual"], 60.0)
        self.assertEqual(row["monthly"]["mar"]["budget"], 0.0)
        self.assertEqual(row["monthly"]["mar"]["actual"], 0.0)


class TestLeaseEscalationEngine(AccountingTestBase):
    def test_fixed_amount_escalation(self):
        lease = self.create_lease_for_escalation(monthly_rent=Decimal("1000.00"))
        rule = self.create_escalation_rule(
            lease,
            escalation_type=LeaseEscalationRule.ESCALATION_TYPE_FIXED_AMOUNT,
            value=Decimal("50.00"),
            effective_date=date(2026, 2, 1),
        )
        history = apply_escalation(rule)
        self.assertEqual(history.previous_rent, Decimal("1000.00"))
        self.assertEqual(history.new_rent, Decimal("1050.00"))
        self.assertEqual(history.change_amount, Decimal("50.00"))

    def test_percentage_escalation(self):
        lease = self.create_lease_for_escalation(monthly_rent=Decimal("1000.00"))
        rule = self.create_escalation_rule(
            lease,
            escalation_type=LeaseEscalationRule.ESCALATION_TYPE_PERCENTAGE,
            value=Decimal("3"),
            effective_date=date(2026, 2, 1),
        )
        history = apply_escalation(rule)
        self.assertEqual(history.previous_rent, Decimal("1000.00"))
        self.assertEqual(history.new_rent, Decimal("1030.00"))
        self.assertEqual(history.change_amount, Decimal("30.00"))

    def test_escalation_creates_rent_history(self):
        lease = self.create_lease_for_escalation(monthly_rent=Decimal("1200.00"))
        rule = self.create_escalation_rule(
            lease,
            escalation_type=LeaseEscalationRule.ESCALATION_TYPE_FIXED_AMOUNT,
            value=Decimal("50.00"),
            effective_date=date(2026, 2, 1),
        )
        apply_escalation(rule)
        history = LeaseRentHistory.objects.filter(lease=lease, escalation_rule=rule).first()
        self.assertIsNotNone(history)
        self.assertEqual(history.previous_rent, Decimal("1200.00"))
        self.assertEqual(history.new_rent, Decimal("1250.00"))
        self.assertEqual(history.change_reason, LeaseRentHistory.CHANGE_REASON_ESCALATION)

    def test_escalation_updates_lease_monthly_rent(self):
        lease = self.create_lease_for_escalation(monthly_rent=Decimal("800.00"))
        rule = self.create_escalation_rule(
            lease,
            escalation_type=LeaseEscalationRule.ESCALATION_TYPE_FIXED_AMOUNT,
            value=Decimal("40.00"),
            effective_date=date(2026, 2, 1),
        )
        apply_escalation(rule)
        lease.refresh_from_db()
        self.assertEqual(lease.monthly_rent, Decimal("840.00"))

    def test_escalation_advances_next_run_date(self):
        lease = self.create_lease_for_escalation(monthly_rent=Decimal("800.00"))
        rule = self.create_escalation_rule(
            lease,
            escalation_type=LeaseEscalationRule.ESCALATION_TYPE_FIXED_AMOUNT,
            value=Decimal("25.00"),
            effective_date=date(2026, 1, 15),
            frequency_months=3,
        )
        apply_escalation(rule)
        rule.refresh_from_db()
        self.assertEqual(rule.next_run_date, date(2026, 4, 15))

    def test_escalation_deactivates_past_end_date(self):
        lease = self.create_lease_for_escalation(monthly_rent=Decimal("800.00"))
        rule = self.create_escalation_rule(
            lease,
            escalation_type=LeaseEscalationRule.ESCALATION_TYPE_FIXED_AMOUNT,
            value=Decimal("10.00"),
            effective_date=date(2026, 1, 1),
            frequency_months=12,
            end_date=date(2026, 6, 1),
        )
        apply_escalation(rule)
        rule.refresh_from_db()
        self.assertFalse(rule.is_active)

    def test_preview_returns_schedule_no_side_effects(self):
        lease = self.create_lease_for_escalation(monthly_rent=Decimal("900.00"))
        rule = self.create_escalation_rule(
            lease,
            escalation_type=LeaseEscalationRule.ESCALATION_TYPE_FIXED_AMOUNT,
            value=Decimal("50.00"),
            effective_date=date(2026, 1, 1),
        )
        schedule = preview_escalation_schedule(rule)
        self.assertEqual(len(schedule), 12)
        lease.refresh_from_db()
        self.assertEqual(lease.monthly_rent, Decimal("900.00"))

    def test_idempotent_escalation(self):
        lease = self.create_lease_for_escalation(monthly_rent=Decimal("900.00"))
        rule = self.create_escalation_rule(
            lease,
            escalation_type=LeaseEscalationRule.ESCALATION_TYPE_FIXED_AMOUNT,
            value=Decimal("50.00"),
            effective_date=date(2026, 1, 1),
        )
        first = apply_escalation(rule)
        second = apply_escalation(rule)
        self.assertEqual(first.id, second.id)
        self.assertEqual(LeaseRentHistory.objects.filter(lease=lease, escalation_rule=rule).count(), 1)

    def test_escalation_rule_crud(self):
        lease = self.create_lease_for_escalation(monthly_rent=Decimal("1000.00"))
        list_path = f"/api/leases/{lease.id}/escalation-rules/"

        create_resp = self.client.post(
            list_path,
            {
                "escalation_type": LeaseEscalationRule.ESCALATION_TYPE_PERCENTAGE,
                "value": "3.00",
                "effective_date": "2026-02-01",
                "frequency_months": 12,
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED, create_resp.content)
        rule_id = create_resp.data["id"]

        detail_path = f"{list_path}{rule_id}/"
        detail_resp = self.client.get(detail_path, format="json")
        self.assertEqual(detail_resp.status_code, status.HTTP_200_OK, detail_resp.content)

        update_resp = self.client.patch(
            detail_path,
            {"value": "4.00"},
            format="json",
        )
        self.assertEqual(update_resp.status_code, status.HTTP_200_OK, update_resp.content)
        self.assertEqual(Decimal(update_resp.data["value"]).quantize(Decimal("0.01")), Decimal("4.00"))

        list_resp = self.client.get(list_path, format="json")
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK, list_resp.content)
        list_payload = list_resp.data
        if isinstance(list_payload, dict):
            items = list_payload.get("results", [])
        else:
            items = list_payload
        self.assertTrue(any(item["id"] == rule_id for item in items))

        delete_resp = self.client.delete(detail_path, format="json")
        self.assertEqual(delete_resp.status_code, status.HTTP_204_NO_CONTENT, delete_resp.content)

