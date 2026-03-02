import random
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from properties.models import (
    AccountingCategory,
    AccountingPeriod,
    Bill,
    Budget,
    BudgetLine,
    JournalEntry,
    JournalEntryLine,
    Lease,
    Property,
    RecurringTransaction,
    RentLedgerEntry,
    Tenant,
    Transaction,
    Unit,
    UserProfile,
    Vendor,
)
from properties.signals import recalculate_lease_balances
from properties.utils import seed_chart_of_accounts

from . import seed_utils


class Command(BaseCommand):
    help = "Seed realistic accounting and transaction data for the demo-pm organization."

    def add_arguments(self, parser):
        parser.add_argument(
            "--username",
            type=str,
            default=None,
            help="Optional user to choose the target organization.",
        )
        parser.add_argument(
            "--seed",
            type=int,
            default=seed_utils.DEFAULT_SEED,
            help="Deterministic random seed for repeatable accounting data.",
        )
        parser.add_argument(
            "--scale",
            type=str,
            default="standard",
            choices=sorted(seed_utils.DEMO_PRESETS.keys()),
            help="Demo scale preset.",
        )
        parser.add_argument(
            "--years",
            type=int,
            help="Accounting transaction history year depth.",
        )
        parser.add_argument(
            "--start-year",
            type=int,
            help="Accounting history start year.",
        )
        parser.add_argument(
            "--end-year",
            type=int,
            help="Accounting history end year.",
        )
        parser.add_argument(
            "--append",
            action="store_true",
            help="Append seeded accounting rows instead of clearing prior seed rows.",
        )

    def handle(self, *args, **options):
        profile = seed_utils.build_demo_profile(options)
        random.seed(profile["seed"])
        start_year = int(profile["start_year"])
        end_year = int(profile["end_year"])

        org = self._resolve_org(username=options.get("username"))
        actor = self._resolve_actor(org=org, username=options.get("username"))

        if not profile.get("append"):
            self._reset_seeded_accounting_rows(org)

        seed_chart_of_accounts(org)
        self._ensure_chart_codes(org)

        properties, units, tenants, leases = self._ensure_core_operating_data(org)
        active_leases = list(leases.filter(is_active=True))
        if not active_leases:
            raise CommandError(
                "No active leases found. Unable to generate rent activity without active leases."
            )

        months = self._month_starts(start_year=start_year, end_year=end_year)
        collected_by_property_month = defaultdict(Decimal)

        summary = {
            "journal_entries": 0,
            "rent_ledger_entries": 0,
            "transactions": 0,
            "periods": 0,
            "budgets": 0,
            "budget_lines": 0,
            "recurring_transactions": 0,
            "bills": 0,
            "bill_journals": 0,
            "journal_entry_templates": 0,
        }

        rent_journal_count, rent_ledger_count = self._seed_rent_and_ledger(
            org,
            actor,
            active_leases,
            months,
            collected_by_property_month,
        )
        summary["journal_entries"] += rent_journal_count
        summary["rent_ledger_entries"] += rent_ledger_count
        summary["journal_entries"] += self._seed_property_expenses(
            org,
            actor,
            list(properties),
            months,
            collected_by_property_month,
        )
        summary["journal_entries"] += self._seed_transfer_entries(
            org, actor, properties.first()
        )
        summary["journal_entries"] += self._seed_reversal_entry(org, actor, properties.first())
        summary["journal_entries"] += self._seed_voided_draft_entry(
            org, actor, properties.first()
        )
        summary["transactions"] += self._seed_legacy_transactions(org, actor)
        summary["periods"] = self._seed_accounting_periods(
            org,
            actor,
            start_year=start_year,
            end_year=end_year,
        )
        feature_summary = self._seed_demo_accounting_features(
            org,
            actor,
            properties.first(),
            fiscal_year=end_year,
        )
        summary["budgets"] += feature_summary["budgets"]
        summary["budget_lines"] += feature_summary["budget_lines"]
        summary["recurring_transactions"] += feature_summary["recurring_transactions"]
        summary["bills"] += feature_summary["bills"]
        summary["bill_journals"] += feature_summary["bill_journals"]
        summary["journal_entry_templates"] += feature_summary["journal_entry_templates"]

        self.stdout.write(
            self.style.SUCCESS(
                "Seed complete: "
                f"journal_entries={summary['journal_entries']}, "
                f"rent_ledger_entries={summary['rent_ledger_entries']}, "
                f"transactions={summary['transactions']}, "
                f"periods={summary['periods']}, "
                f"years={start_year}-{end_year}, "
                f"seed={profile['seed']}"
            )
        )
        self.stdout.write(
            self.style.SUCCESS(
                "Feature seeds: "
                f"budgets={summary['budgets']}, "
                f"budget_lines={summary['budget_lines']}, "
                f"recurring_transactions={summary['recurring_transactions']}, "
                f"bills={summary['bills']}, "
                f"bill_journals={summary['bill_journals']}, "
                f"journal_entry_templates={summary['journal_entry_templates']}"
            )
        )

    def _resolve_org(self, username=None):
        target_user = None
        if username:
            target_user = User.objects.filter(username=username).first()
            if not target_user:
                raise CommandError(f"User '{username}' not found.")
        else:
            target_user = User.objects.filter(username="demo-pm").first()
            if not target_user:
                target_user = User.objects.filter(profile__organization__isnull=False).order_by("id").first()

        if not target_user:
            raise CommandError("No user with organization found for accounting seed target.")

        profile = UserProfile.objects.filter(user=target_user).first()
        if not profile or not profile.organization:
            raise CommandError(f"User '{target_user.username}' is missing an organization.")
        return profile.organization

    def _resolve_actor(self, org, username=None):
        if username:
            actor = User.objects.filter(username=username).first()
            if actor:
                return actor

        actor = User.objects.filter(username="demo-pm", profile__organization=org).first()
        if actor:
            return actor
        actor = org.owner
        if actor:
            return actor
        actor = User.objects.filter(profile__organization=org).order_by("id").first()
        if actor:
            return actor
        actor = User.objects.filter(is_superuser=True).order_by("id").first()
        if actor:
            return actor
        raise CommandError("Unable to resolve an actor user for accounting seeds.")

    def _reset_seeded_accounting_rows(self, organization):
        seed_sources = [
            "seed_accounting_data",
            "seed_accounting_data_late",
            "seed_accounting_data_expense",
            "seed_accounting_data_transfer",
            "seed_accounting_data_reversal",
            "seed_accounting_data_void",
            "seed_accounting_data_bill",
        ]
        JournalEntry.objects.filter(
            organization=organization,
            source_type__in=seed_sources,
        ).delete()
        Transaction.objects.filter(
            organization=organization,
            description__startswith="Seeded legacy transaction",
        ).delete()
        RentLedgerEntry.objects.filter(
            organization=organization,
            description__contains="-",
        ).filter(
            description__icontains="Rent",
        ).delete()

    def _money(self, value):
        return Decimal(value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    def _month_starts(self, start_year, end_year):
        return seed_utils.month_starts_between(start_year, end_year)

    def _category_type(self, account_type):
        if account_type == AccountingCategory.ACCOUNT_TYPE_REVENUE:
            return AccountingCategory.TYPE_INCOME
        return AccountingCategory.TYPE_EXPENSE

    def _resolve_chart_account(self, organization, account_code, fallback_names=None):
        account = AccountingCategory.objects.filter(
            organization=organization, account_code=str(account_code)
        ).first()
        if account:
            return account

        for fallback_name in fallback_names or []:
            account = AccountingCategory.objects.filter(
                organization=organization, name=fallback_name
            ).first()
            if account:
                return account
        return None

    def _ensure_chart_account(
        self,
        organization,
        account_code,
        name,
        account_type,
        normal_balance,
        tax_category="",
    ):
        account = self._resolve_chart_account(organization, account_code)
        if account:
            return account

        return AccountingCategory.objects.create(
            organization=organization,
            name=name,
            account_code=str(account_code),
            account_type=account_type,
            category_type=self._category_type(account_type),
            normal_balance=normal_balance,
            is_system=True,
            is_active=True,
            tax_deductible=False,
            tax_category=tax_category,
        )

    def _ensure_chart_codes(self, organization):
        self._ensure_chart_account(
            organization=organization,
            account_code="1020",
            name="Operating Account",
            account_type=AccountingCategory.ACCOUNT_TYPE_ASSET,
            normal_balance=AccountingCategory.NORMAL_BALANCE_DEBIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="1100",
            name="Accounts Receivable",
            account_type=AccountingCategory.ACCOUNT_TYPE_ASSET,
            normal_balance=AccountingCategory.NORMAL_BALANCE_DEBIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="4100",
            name="Rental Income",
            account_type=AccountingCategory.ACCOUNT_TYPE_REVENUE,
            normal_balance=AccountingCategory.NORMAL_BALANCE_CREDIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="4200",
            name="Late Fee Income",
            account_type=AccountingCategory.ACCOUNT_TYPE_REVENUE,
            normal_balance=AccountingCategory.NORMAL_BALANCE_CREDIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="1200",
            name="Security Deposits Held",
            account_type=AccountingCategory.ACCOUNT_TYPE_ASSET,
            normal_balance=AccountingCategory.NORMAL_BALANCE_DEBIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="1010",
            name="Petty Cash",
            account_type=AccountingCategory.ACCOUNT_TYPE_ASSET,
            normal_balance=AccountingCategory.NORMAL_BALANCE_DEBIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="2010",
            name="Accounts Payable",
            account_type=AccountingCategory.ACCOUNT_TYPE_LIABILITY,
            normal_balance=AccountingCategory.NORMAL_BALANCE_CREDIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="2100",
            name="Security Deposits Liability",
            account_type=AccountingCategory.ACCOUNT_TYPE_LIABILITY,
            normal_balance=AccountingCategory.NORMAL_BALANCE_CREDIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="3010",
            name="Owner's Equity",
            account_type=AccountingCategory.ACCOUNT_TYPE_EQUITY,
            normal_balance=AccountingCategory.NORMAL_BALANCE_CREDIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="5300",
            name="Mortgage Interest",
            account_type=AccountingCategory.ACCOUNT_TYPE_EXPENSE,
            normal_balance=AccountingCategory.NORMAL_BALANCE_DEBIT,
            tax_category="mortgage_interest",
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="5100",
            name="Repairs & Maintenance",
            account_type=AccountingCategory.ACCOUNT_TYPE_EXPENSE,
            normal_balance=AccountingCategory.NORMAL_BALANCE_DEBIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="5200",
            name="Insurance",
            account_type=AccountingCategory.ACCOUNT_TYPE_EXPENSE,
            normal_balance=AccountingCategory.NORMAL_BALANCE_DEBIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="5400",
            name="Management Fees",
            account_type=AccountingCategory.ACCOUNT_TYPE_EXPENSE,
            normal_balance=AccountingCategory.NORMAL_BALANCE_DEBIT,
        )
        self._ensure_chart_account(
            organization=organization,
            account_code="5500",
            name="Utilities",
            account_type=AccountingCategory.ACCOUNT_TYPE_EXPENSE,
            normal_balance=AccountingCategory.NORMAL_BALANCE_DEBIT,
        )

        # Keep explicit legacy names available if old account codes were used.
        legacy_asset = self._resolve_chart_account(organization, "1030")
        if legacy_asset and legacy_asset.name == "Security Deposit Account":
            legacy_asset.name = "Security Deposit Account (Legacy)"
            legacy_asset.save(update_fields=["name"])
        legacy_liability = self._resolve_chart_account(organization, "2020")
        if legacy_liability and legacy_liability.name == "Security Deposits Held":
            legacy_liability.name = "Security Deposits Held (Legacy)"
            legacy_liability.save(update_fields=["name"])

    def _ensure_core_operating_data(self, organization):
        properties = Property.objects.filter(organization=organization)
        if not properties.exists():
            base_properties = [
                {
                    "name": "Riverside Apartments",
                    "address_line1": "1400 Riverside Drive",
                    "city": "Knoxville",
                    "state": "TN",
                    "zip_code": "37918",
                },
                {
                    "name": "Downtown Lofts",
                    "address_line1": "2302 Market Street",
                    "city": "Knoxville",
                    "state": "TN",
                    "zip_code": "37902",
                },
                {
                    "name": "Oakwood Townhomes",
                    "address_line1": "860 Oakwood Ct",
                    "city": "Knoxville",
                    "state": "TN",
                    "zip_code": "37916",
                },
            ]
            for property_payload in base_properties:
                Property.objects.get_or_create(
                    organization=organization,
                    name=property_payload["name"],
                    defaults={
                        "address_line1": property_payload["address_line1"],
                        "city": property_payload["city"],
                        "state": property_payload["state"],
                        "zip_code": property_payload["zip_code"],
                        "property_type": Property.PROPERTY_TYPE_RESIDENTIAL,
                        "description": "Seeded demo property",
                    },
                )
            properties = Property.objects.filter(organization=organization)

        units = Unit.objects.filter(organization=organization)
        if not units.exists():
            seed_rents = [Decimal("1250"), Decimal("1450"), Decimal("1700"), Decimal("2100")]
            for property_obj in properties[:3]:
                for unit_num in range(1, 4):
                    rent_index = (property_obj.id + unit_num) % len(seed_rents)
                    Unit.objects.create(
                        property=property_obj,
                        organization=organization,
                        unit_number=f"{unit_num * 100}",
                        bedrooms=min(3, unit_num + 1),
                        bathrooms=Decimal("1.0"),
                        square_feet=850 + (unit_num * 60),
                        rent_amount=self._money(seed_rents[rent_index]),
                        is_available=(unit_num % 2 == 0),
                        is_listed=True,
                        listing_title=f"{property_obj.name} Unit {unit_num * 100}",
                    )
            units = Unit.objects.filter(organization=organization)

        tenants = Tenant.objects.filter(organization=organization)
        if not tenants.exists():
            tenant_names = [
                ("Olivia", "Walker"),
                ("Marcus", "Hale"),
                ("Renee", "Price"),
                ("David", "Gomez"),
                ("Ava", "Bennet"),
                ("Noah", "Kim"),
                ("Ivy", "Morgan"),
                ("Liam", "Santos"),
                ("Tara", "Fields"),
                ("Eli", "Nguyen"),
                ("Clara", "Patel"),
                ("Nate", "Reed"),
            ]
            for idx, (first_name, last_name) in enumerate(tenant_names, start=1):
                Tenant.objects.get_or_create(
                    organization=organization,
                    first_name=first_name,
                    last_name=last_name,
                    email=f"{first_name.lower()}.{last_name.lower()}@example.com",
                    defaults={
                        "phone": f"865-555-{9000 + idx:04d}",
                        "date_of_birth": date(1980 + (idx % 18), ((idx % 11) + 1), ((idx % 27) + 1),
                        ),
                    },
                )
            tenants = Tenant.objects.filter(organization=organization)

        leases = Lease.objects.filter(organization=organization)
        if not leases.filter(is_active=True).exists():
            active_units = units.filter(is_available=False)
            if not active_units.exists():
                active_units = units
            start = date(2025, 9, 1)
            end = date(2026, 8, 31)
            tenant_pool = list(Tenant.objects.filter(organization=organization))
            for idx, unit in enumerate(active_units):
                if unit.is_available:
                    unit.is_available = False
                    unit.save(update_fields=["is_available"])
                tenant = tenant_pool[idx % len(tenant_pool)]
                Lease.objects.create(
                    unit=unit,
                    tenant=tenant,
                    organization=organization,
                    start_date=start,
                    end_date=end,
                    monthly_rent=self._money(unit.rent_amount),
                    security_deposit=self._money(unit.rent_amount * Decimal("1")),
                    signature_status=Lease.SIGNATURE_SIGNED,
                    tenant_signature="Seeded tenant signature",
                    landlord_signature="Seeded landlord signature",
                    is_active=True,
                    renewal_status=Lease.RENEWAL_NONE,
                )
            leases = Lease.objects.filter(organization=organization)

        return properties, units, tenants, leases

    def _create_journal_entry(self, organization, actor, memo, entry_date, source_type, source_id, lines):
        if not lines:
            raise CommandError(f"No journal lines provided for: {memo}")

        debit = self._money(sum(line["debit"] for line in lines))
        credit = self._money(sum(line["credit"] for line in lines))
        if debit != credit:
            raise CommandError(f"Unbalanced journal entry for {memo}: {debit} vs {credit}")

        entry, created = JournalEntry.objects.get_or_create(
            organization=organization,
            memo=memo,
            entry_date=entry_date,
            source_type=source_type,
            source_id=source_id,
            defaults={
                "status": JournalEntry.STATUS_POSTED,
                "created_by": actor,
                "posted_at": timezone.now(),
            },
        )

        if entry.status != JournalEntry.STATUS_POSTED:
            entry.status = JournalEntry.STATUS_POSTED
            entry.posted_at = timezone.now()
            entry.created_by = actor
            entry.save(update_fields=["status", "posted_at", "created_by"])

        JournalEntryLine.objects.filter(journal_entry=entry).delete()
        for line in lines:
            JournalEntryLine.objects.create(
                journal_entry=entry,
                organization=organization,
                account=line["account"],
                debit_amount=self._money(line["debit"]),
                credit_amount=self._money(line["credit"]),
                description=line.get("description", memo),
                property=line.get("property"),
                unit=line.get("unit"),
                tenant=line.get("tenant"),
                lease=line.get("lease"),
            )

        return entry, created

    def _seed_rent_and_ledger(self, organization, actor, active_leases, months, collected_by_property_month):
        account_ar = self._resolve_chart_account(organization, "1100")
        account_rent = self._resolve_chart_account(organization, "4100")
        account_operating = self._resolve_chart_account(organization, "1020")

        if not account_ar or not account_rent or not account_operating:
            raise CommandError("Core rent journal accounts not available.")

        late_fees_created = 0
        journal_count = 0
        ledger_count = 0

        for lease in active_leases:
            for month_index, month_start in enumerate(months):
                charge_date = month_start + timedelta(days=5)
                charge_memo = f"Rent charge - {lease.unit.unit_number} {month_start:%b %Y}"
                charge_source_id = int(f"{lease.id:04d}{month_start.year:04d}{month_start.month:02d}1")
                entry, created = self._create_journal_entry(
                    organization=organization,
                    actor=actor,
                    memo=charge_memo,
                    entry_date=charge_date,
                    source_type="seed_accounting_data",
                    source_id=charge_source_id,
                    lines=[
                        {
                            "account": account_ar,
                            "debit": lease.monthly_rent,
                            "credit": Decimal("0.00"),
                            "description": charge_memo,
                            "property": lease.unit.property,
                            "unit": lease.unit,
                            "tenant": lease.tenant,
                            "lease": lease,
                        },
                        {
                            "account": account_rent,
                            "debit": Decimal("0.00"),
                            "credit": lease.monthly_rent,
                            "description": charge_memo,
                            "property": lease.unit.property,
                            "unit": lease.unit,
                            "tenant": lease.tenant,
                            "lease": lease,
                        },
                    ],
                )
                journal_count += int(created)

                _, created = RentLedgerEntry.objects.get_or_create(
                    lease=lease,
                    organization=organization,
                    entry_type=RentLedgerEntry.TYPE_CHARGE,
                    description=charge_memo,
                    date=charge_date,
                    defaults={
                        "amount": lease.monthly_rent,
                        "balance": Decimal("0.00"),
                    },
                )
                ledger_count += int(created)

                payment_amount = self._calc_rent_payment(lease.monthly_rent, lease.id, month_index)
                if payment_amount > 0:
                    payment_memo = f"Rent payment - {lease.unit.unit_number} {month_start:%b %Y}"
                    payment_source_id = int(f"{lease.id:04d}{month_start.year:04d}{month_start.month:02d}2")
                    payment_entry, payment_created = self._create_journal_entry(
                        organization=organization,
                        actor=actor,
                        memo=payment_memo,
                        entry_date=charge_date + timedelta(days=3),
                        source_type="seed_accounting_data",
                        source_id=payment_source_id,
                        lines=[
                            {
                                "account": account_operating,
                                "debit": payment_amount,
                                "credit": Decimal("0.00"),
                                "description": payment_memo,
                                "property": lease.unit.property,
                                "unit": lease.unit,
                                "tenant": lease.tenant,
                                "lease": lease,
                            },
                            {
                                "account": account_ar,
                                "debit": Decimal("0.00"),
                                "credit": payment_amount,
                                "description": payment_memo,
                                "property": lease.unit.property,
                                "unit": lease.unit,
                                "tenant": lease.tenant,
                                "lease": lease,
                            },
                        ],
                    )
                    journal_count += int(payment_created)
                    collected_by_property_month[
                        (lease.unit.property_id, month_start)
                    ] += payment_amount

                    _, created = RentLedgerEntry.objects.get_or_create(
                        lease=lease,
                        organization=organization,
                        entry_type=RentLedgerEntry.TYPE_PAYMENT,
                        description=payment_memo,
                        date=charge_date + timedelta(days=3),
                        defaults={
                            "amount": -payment_amount,
                            "balance": Decimal("0.00"),
                        },
                    )
                    ledger_count += int(created)

                elif late_fees_created < 2:
                    late_amount = self._money(Decimal("75.00"))
                    late_memo = f"Late fee - {lease.unit.unit_number} {month_start:%b %Y}"
                    late_source_id = int(f"{lease.id:04d}{month_start.year:04d}{month_start.month:02d}3")
                    account_late = self._resolve_chart_account(
                        organization,
                        "4200",
                        ["Late Fee Income"],
                    )
                    if account_late:
                        late_entry, late_entry_created = self._create_journal_entry(
                            organization=organization,
                            actor=actor,
                            memo=late_memo,
                            entry_date=charge_date + timedelta(days=7),
                            source_type="seed_accounting_data_late",
                            source_id=late_source_id,
                            lines=[
                                {
                                    "account": account_ar,
                                    "debit": late_amount,
                                    "credit": Decimal("0.00"),
                                    "description": late_memo,
                                    "property": lease.unit.property,
                                    "unit": lease.unit,
                                    "tenant": lease.tenant,
                                    "lease": lease,
                                },
                                {
                                    "account": account_late,
                                    "debit": Decimal("0.00"),
                                    "credit": late_amount,
                                    "description": late_memo,
                                    "property": lease.unit.property,
                                    "unit": lease.unit,
                                    "tenant": lease.tenant,
                                    "lease": lease,
                                },
                            ],
                        )
                        journal_count += int(late_entry_created)

                        _, created = RentLedgerEntry.objects.get_or_create(
                            lease=lease,
                            organization=organization,
                            entry_type=RentLedgerEntry.TYPE_LATE_FEE,
                            description=late_memo,
                            date=charge_date + timedelta(days=7),
                            defaults={
                                "amount": late_amount,
                                "balance": Decimal("0.00"),
                            },
                        )
                        ledger_count += int(created)
                        late_fees_created += 1

            recalculate_lease_balances(lease.id)

        return journal_count, ledger_count

    def _calc_rent_payment(self, rent_amount, lease_id, month_index):
        marker = (lease_id + month_index) % 6
        if marker == 0:
            return Decimal("0.00")
        if marker == 3:
            return self._money(rent_amount * Decimal("0.60"))
        return rent_amount

    def _seed_property_expenses(
        self,
        organization,
        actor,
        properties,
        months,
        collected_by_property_month,
    ):
        account_mortgage = self._resolve_chart_account(organization, "5300", ["Mortgage Interest"])
        account_insurance = self._resolve_chart_account(organization, "5200", ["Insurance"])
        account_repairs = self._resolve_chart_account(organization, "5100", ["Repairs & Maintenance"])
        account_mgmt = self._resolve_chart_account(organization, "5400", ["Management Fees"])
        account_util = self._resolve_chart_account(organization, "5500", ["Utilities"])
        account_operating = self._resolve_chart_account(organization, "1020")

        if not account_operating:
            raise CommandError("Missing operating account 1020.")

        journal_count = 0
        for property_obj in properties:
            for month_start in months:
                month_end_anchor = month_start + timedelta(days=1)
                base_description = f"{property_obj.name} {month_start:%b %Y}"
                mortgage_amount = self._money(Decimal("3500.00") + (property_obj.id * Decimal("6.00")))
                if account_mortgage:
                    mortgage_entry, created = self._create_journal_entry(
                        organization=organization,
                        actor=actor,
                        memo=f"Mortgage interest - {base_description}",
                        entry_date=month_end_anchor,
                        source_type="seed_accounting_data_expense",
                        source_id=int(f"53{property_obj.id:02d}{month_start.month}{month_start.year}"),
                        lines=[
                            {
                                "account": account_mortgage,
                                "debit": mortgage_amount,
                                "credit": Decimal("0.00"),
                                "description": "Monthly mortgage interest",
                                "property": property_obj,
                            },
                            {
                                "account": account_operating,
                                "debit": Decimal("0.00"),
                                "credit": mortgage_amount,
                                "description": "Mortgage payment from operating",
                                "property": property_obj,
                            },
                        ],
                    )
                    journal_count += int(created)

                if account_insurance:
                    insurance_amount = self._money(Decimal("200.00") + (property_obj.id * Decimal("12.00")))
                    insurance_entry, created = self._create_journal_entry(
                        organization=organization,
                        actor=actor,
                        memo=f"Insurance - {base_description}",
                        entry_date=month_end_anchor + timedelta(days=1),
                        source_type="seed_accounting_data_expense",
                        source_id=int(f"52{property_obj.id:02d}{month_start.month}{month_start.year}"),
                        lines=[
                            {
                                "account": account_insurance,
                                "debit": insurance_amount,
                                "credit": Decimal("0.00"),
                                "description": "Monthly property insurance",
                                "property": property_obj,
                            },
                            {
                                "account": account_operating,
                                "debit": Decimal("0.00"),
                                "credit": insurance_amount,
                                "description": "Insurance payment",
                                "property": property_obj,
                            },
                        ],
                    )
                    journal_count += int(created)

                if account_repairs and ((property_obj.id + month_start.month) % 3 == 0):
                    repair_amount = self._money(Decimal("150.00") + Decimal(property_obj.id * 28))
                    repair_entry, created = self._create_journal_entry(
                        organization=organization,
                        actor=actor,
                        memo=f"Repairs - {base_description}",
                        entry_date=month_end_anchor + timedelta(days=2),
                        source_type="seed_accounting_data_expense",
                        source_id=int(f"51{property_obj.id:02d}{month_start.month}{month_start.year}"),
                        lines=[
                            {
                                "account": account_repairs,
                                "debit": repair_amount,
                                "credit": Decimal("0.00"),
                                "description": "Repairs and maintenance",
                                "property": property_obj,
                            },
                            {
                                "account": account_operating,
                                "debit": Decimal("0.00"),
                                "credit": repair_amount,
                                "description": "Repairs payment",
                                "property": property_obj,
                            },
                        ],
                    )
                    journal_count += int(created)

                if account_mgmt:
                    collected = collected_by_property_month.get((property_obj.id, month_start), Decimal("0.00"))
                    if collected > 0:
                        management_fee = self._money(collected * Decimal("0.08"))
                        mgmt_entry, created = self._create_journal_entry(
                            organization=organization,
                            actor=actor,
                            memo=f"Management fee - {base_description}",
                            entry_date=month_end_anchor + timedelta(days=3),
                            source_type="seed_accounting_data_expense",
                            source_id=int(f"54{property_obj.id:02d}{month_start.month}{month_start.year}"),
                            lines=[
                                {
                                    "account": account_mgmt,
                                    "debit": management_fee,
                                    "credit": Decimal("0.00"),
                                    "description": "Management fee accrual",
                                    "property": property_obj,
                                },
                                {
                                    "account": account_operating,
                                    "debit": Decimal("0.00"),
                                    "credit": management_fee,
                                    "description": "Management fee payout",
                                    "property": property_obj,
                                },
                            ],
                        )
                        journal_count += int(created)

                if account_util:
                    utilities_amount = self._money(Decimal("120.00") + Decimal((property_obj.id * 14) % 180))
                    utilities_entry, created = self._create_journal_entry(
                        organization=organization,
                        actor=actor,
                        memo=f"Utilities - {base_description}",
                        entry_date=month_end_anchor + timedelta(days=4),
                        source_type="seed_accounting_data_expense",
                        source_id=int(f"55{property_obj.id:02d}{month_start.month}{month_start.year}"),
                        lines=[
                            {
                                "account": account_util,
                                "debit": utilities_amount,
                                "credit": Decimal("0.00"),
                                "description": "Property utilities",
                                "property": property_obj,
                            },
                            {
                                "account": account_operating,
                                "debit": Decimal("0.00"),
                                "credit": utilities_amount,
                                "description": "Utilities payment",
                                "property": property_obj,
                            },
                        ],
                    )
                    journal_count += int(created)

        return journal_count

    def _seed_transfer_entries(self, organization, actor, property_obj):
        if not property_obj:
            return 0

        account_operating = self._resolve_chart_account(organization, "1020")
        account_security = self._resolve_chart_account(
            organization, "1200", ["Security Deposits Held", "Security Deposit Account"]
        )
        if not account_operating or not account_security:
            return 0

        journal_count = 0
        transfer_values = [self._money(Decimal("500.00")), self._money(Decimal("325.00"))]
        for idx, amount in enumerate(transfer_values, start=1):
            entry, created = self._create_journal_entry(
                organization=organization,
                actor=actor,
                memo=f"Deposit transfer {idx}",
                entry_date=date(2026, 2, 20) - timedelta(days=idx),
                source_type="seed_accounting_data_transfer",
                source_id=7000 + idx,
                lines=[
                    {
                        "account": account_security,
                        "debit": amount,
                        "credit": Decimal("0.00"),
                        "description": "Deposit movement",
                        "property": property_obj,
                    },
                    {
                        "account": account_operating,
                        "debit": Decimal("0.00"),
                        "credit": amount,
                        "description": "Deposit movement",
                        "property": property_obj,
                    },
                ],
            )
            journal_count += int(created)

        return journal_count

    def _seed_reversal_entry(self, organization, actor, property_obj):
        if not property_obj:
            return 0

        account_mgmt = self._resolve_chart_account(organization, "5400", ["Management Fees"])
        account_operating = self._resolve_chart_account(organization, "1020")
        if not account_mgmt or not account_operating:
            return 0

        source_entry, source_created = self._create_journal_entry(
            organization=organization,
            actor=actor,
            memo="Reversible management fee",
            entry_date=date(2026, 1, 15),
            source_type="seed_accounting_data_reversal",
            source_id=9001,
            lines=[
                {
                    "account": account_mgmt,
                    "debit": self._money(Decimal("150.00")),
                    "credit": Decimal("0.00"),
                    "description": "Original fee entry",
                    "property": property_obj,
                },
                {
                    "account": account_operating,
                    "debit": Decimal("0.00"),
                    "credit": self._money(Decimal("150.00")),
                    "description": "Original fee cash",
                    "property": property_obj,
                },
            ],
        )

        reversal, reversal_created = self._create_journal_entry(
            organization=organization,
            actor=actor,
            memo="Reversal for management fee",
            entry_date=date(2026, 1, 16),
            source_type="seed_accounting_data_reversal",
            source_id=9002,
            lines=[
                {
                    "account": account_operating,
                    "debit": self._money(Decimal("150.00")),
                    "credit": Decimal("0.00"),
                    "description": "Reversal cash",
                    "property": property_obj,
                },
                {
                    "account": account_mgmt,
                    "debit": Decimal("0.00"),
                    "credit": self._money(Decimal("150.00")),
                    "description": "Reversal management fee",
                    "property": property_obj,
                },
            ],
        )
        if source_entry.status != JournalEntry.STATUS_REVERSED:
            source_entry.status = JournalEntry.STATUS_REVERSED
            source_entry.reversed_by = reversal
            source_entry.save(update_fields=["status", "reversed_by"])
        if reversal.status != JournalEntry.STATUS_REVERSED:
            reversal.status = JournalEntry.STATUS_REVERSED
            reversal.save(update_fields=["status"])

        return int(source_created) + int(reversal_created)

    def _seed_voided_draft_entry(self, organization, actor, property_obj):
        if not property_obj:
            return 0

        account_operating = self._resolve_chart_account(organization, "1020")
        account_security = self._resolve_chart_account(
            organization, "2100", ["Security Deposits Liability", "Security Deposits Held"]
        )
        if not account_operating or not account_security:
            return 0

        entry, created = JournalEntry.objects.get_or_create(
            organization=organization,
            memo="Voided draft security transfer",
            entry_date=date(2026, 2, 12),
            source_type="seed_accounting_data_void",
            source_id=9101,
            defaults={
                "status": JournalEntry.STATUS_DRAFT,
                "created_by": actor,
            },
        )
        if entry.status != JournalEntry.STATUS_VOIDED:
            entry.status = JournalEntry.STATUS_VOIDED
            entry.save(update_fields=["status"])

        JournalEntryLine.objects.filter(journal_entry=entry).delete()
        amount = self._money(Decimal("250.00"))
        JournalEntryLine.objects.create(
            journal_entry=entry,
            organization=organization,
            account=account_operating,
            debit_amount=amount,
            credit_amount=Decimal("0.00"),
            description="Voided draft transfer out",
            property=property_obj,
        )
        JournalEntryLine.objects.create(
            journal_entry=entry,
            organization=organization,
            account=account_security,
            debit_amount=Decimal("0.00"),
            credit_amount=amount,
            description="Voided draft transfer in",
            property=property_obj,
        )
        return int(created) if created else 1

    def _seed_legacy_transactions(self, organization, actor):
        created = 0
        seed_entries = JournalEntry.objects.filter(
            organization=organization,
            source_type__startswith="seed_accounting_data",
        ).order_by("entry_date")[:8]

        for index, entry in enumerate(seed_entries):
            if Transaction.objects.filter(journal_entry=entry).exists():
                continue
            first_line = entry.lines.order_by("id").first()
            if not first_line or not first_line.account:
                continue

            if first_line.debit_amount > Decimal("0.00"):
                transaction_type = Transaction.TYPE_EXPENSE
                amount = first_line.debit_amount
            else:
                transaction_type = Transaction.TYPE_INCOME
                amount = first_line.credit_amount

            Transaction.objects.create(
                organization=organization,
                transaction_type=transaction_type,
                category=first_line.account,
                journal_entry=entry,
                amount=amount,
                date=entry.entry_date,
                description=f"Seeded legacy transaction {index + 1}",
                property=first_line.property,
                unit=first_line.unit,
                tenant=first_line.tenant,
                lease=first_line.lease,
                created_by=actor,
            )
            created += 1

        return created

    def _seed_demo_accounting_features(self, organization, actor, property_obj, fiscal_year):
        if not property_obj:
            property_obj = Property.objects.filter(organization=organization).first()

        budget_summary = self._seed_demo_budgets(organization, actor, fiscal_year=fiscal_year)
        recurring_summary = self._seed_demo_recurring_transactions(
            organization,
            actor,
            fiscal_year=fiscal_year,
        )
        bill_summary = self._seed_demo_bills(
            organization,
            actor,
            property_obj,
            fiscal_year=fiscal_year,
        )
        template_summary = self._seed_journal_entry_templates(
            organization,
            actor,
            fiscal_year=fiscal_year,
        )

        return {
            "budgets": budget_summary["budgets"],
            "budget_lines": budget_summary["budget_lines"],
            "recurring_transactions": recurring_summary["recurring_transactions"],
            "bills": bill_summary["bills"],
            "bill_journals": bill_summary["bill_journals"],
            "journal_entry_templates": template_summary["journal_entry_templates"],
        }

    def _seed_demo_budgets(self, organization, actor, fiscal_year):
        budget_name = f"{fiscal_year} Annual Operating Budget"
        budget, budget_created = Budget.objects.get_or_create(
            organization=organization,
            name=budget_name,
            fiscal_year=fiscal_year,
            defaults={"is_active": True, "created_by": actor},
        )
        if not budget.is_active:
            budget.is_active = True
            if budget.created_by is None:
                budget.created_by = actor
            budget.save(update_fields=["is_active", "created_by"])

        budget_accounts = [
            ("4100", ["Rental Income"], Decimal("43949.00")),
            ("5100", ["Repairs & Maintenance"], Decimal("2500.00")),
            ("5200", ["Insurance"], Decimal("4000.00")),
            ("5300", ["Property Taxes", "Mortgage Interest"], Decimal("30000.00")),
            ("5400", ["Utilities", "Management Fees"], Decimal("3000.00")),
            ("5500", ["Management Fees", "Utilities"], Decimal("2000.00")),
        ]

        month_fields = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
        budget_lines = 0
        for account_code, fallback_names, amount in budget_accounts:
            account = self._resolve_chart_account(organization, account_code, fallback_names)
            if not account:
                continue
            BudgetLine.objects.update_or_create(
                budget=budget,
                account=account,
                defaults={month: amount for month in month_fields},
            )
            budget_lines += 1

        return {
            "budgets": int(budget_created),
            "budget_lines": budget_lines,
        }

    def _seed_demo_recurring_transactions(self, organization, actor, fiscal_year):
        run_date = date(fiscal_year, 3, 1)
        recurring_items = [
            {
                "name": "Monthly Mortgage Payment",
                "description": "Monthly mortgage payment.",
                "amount": Decimal("15000.00"),
                "debit": self._resolve_chart_account(
                    organization,
                    "5300",
                    ["Property Taxes", "Mortgage Interest"],
                ),
                "credit": self._resolve_chart_account(organization, "1020", ["Operating Account"]),
                "template_data": {
                    "template_lines": [
                        {
                            "debit_account_code": "5300",
                            "credit_account_code": "1020",
                            "amount": "15000.00",
                            "description": "Monthly mortgage payment",
                        }
                    ]
                },
            },
            {
                "name": "Monthly Insurance",
                "description": "Monthly insurance payment.",
                "amount": Decimal("4000.00"),
                "debit": self._resolve_chart_account(organization, "5200", ["Insurance"]),
                "credit": self._resolve_chart_account(organization, "1020", ["Operating Account"]),
                "template_data": {
                    "template_lines": [
                        {
                            "debit_account_code": "5200",
                            "credit_account_code": "1020",
                            "amount": "4000.00",
                            "description": "Monthly insurance payment",
                        }
                    ]
                },
            },
            {
                "name": "Monthly Management Fee",
                "description": "Monthly management fee payment.",
                "amount": Decimal("2000.00"),
                "debit": self._resolve_chart_account(
                    organization,
                    "5500",
                    ["Management Fees", "Utilities"],
                ),
                "credit": self._resolve_chart_account(organization, "1020", ["Operating Account"]),
                "template_data": {
                    "template_lines": [
                        {
                            "debit_account_code": "5500",
                            "credit_account_code": "1020",
                            "amount": "2000.00",
                            "description": "Monthly management fee",
                        }
                    ]
                },
            },
        ]

        count = 0
        for recurring_item in recurring_items:
            debit_account = recurring_item["debit"]
            credit_account = recurring_item["credit"]
            if not debit_account or not credit_account:
                continue

            RecurringTransaction.objects.update_or_create(
                organization=organization,
                name=recurring_item["name"],
                defaults={
                    "description": recurring_item["description"],
                    "amount": recurring_item["amount"],
                    "debit_account": debit_account,
                    "credit_account": credit_account,
                    "frequency": RecurringTransaction.FREQUENCY_MONTHLY,
                    "start_date": run_date,
                    "next_run_date": run_date,
                    "is_active": True,
                    "template_data": recurring_item["template_data"],
                    "auto_post": False,
                    "created_by": actor,
                },
            )
            count += 1

        return {"recurring_transactions": count}

    def _seed_demo_bills(self, organization, actor, property_obj, fiscal_year):
        if not property_obj:
            property_obj = Property.objects.filter(organization=organization).first()

        account_operating = self._resolve_chart_account(organization, "1020")
        if not account_operating:
            return {"bills": 0, "bill_journals": 0}

        account_repairs = self._resolve_chart_account(
            organization,
            "5100",
            ["Repairs & Maintenance"],
        )
        account_utilities = self._resolve_chart_account(
            organization,
            "5500",
            ["Utilities", "Management Fees"],
        )

        bill_items = [
            {
                "vendor_name": "ABC HVAC",
                "vendor_category": "hvac",
                "vendor_specialty": "hvac",
                "bill_number": "BILL-1001",
                "description": "HVAC Repair - Unit 101",
                "expense_account": account_repairs,
                "amount": Decimal("850.00"),
                "status": "paid",
                "bill_date": date(fiscal_year, 2, 1),
                "due_date": date(fiscal_year, 2, 15),
                "has_linked_je": True,
            },
            {
                "vendor_name": "Quick Plumb",
                "vendor_category": "plumbing",
                "vendor_specialty": "plumbing",
                "bill_number": "BILL-1002",
                "description": "Plumbing Fix - Unit 204",
                "expense_account": account_repairs,
                "amount": Decimal("325.00"),
                "status": "approved",
                "bill_date": date(fiscal_year, 2, 5),
                "due_date": date(fiscal_year, 3, 5),
                "has_linked_je": False,
            },
            {
                "vendor_name": "Green Lawns",
                "vendor_category": "landscaping",
                "vendor_specialty": "landscaping",
                "bill_number": "BILL-1003",
                "description": "Landscaping - Feb",
                "expense_account": account_utilities,
                "amount": Decimal("600.00"),
                "status": "pending",
                "bill_date": date(fiscal_year, 2, 9),
                "due_date": date(fiscal_year, 3, 9),
                "has_linked_je": False,
            },
            {
                "vendor_name": "CityElectric",
                "vendor_category": "electrical",
                "vendor_specialty": "electrical",
                "bill_number": "BILL-1004",
                "description": "Electrical Inspection",
                "expense_account": account_utilities,
                "amount": Decimal("275.00"),
                "status": "draft",
                "bill_date": date(fiscal_year, 2, 11),
                "due_date": date(fiscal_year, 2, 28),
                "has_linked_je": False,
            },
            {
                "vendor_name": "TopRoof Co",
                "vendor_category": "roofing",
                "vendor_specialty": "roofing",
                "bill_number": "BILL-1005",
                "description": "Roof Repair",
                "expense_account": account_repairs,
                "amount": Decimal("2400.00"),
                "status": "paid",
                "bill_date": date(fiscal_year, 2, 14),
                "due_date": date(fiscal_year, 3, 14),
                "has_linked_je": True,
            },
        ]

        bills_created = 0
        bill_journals = 0

        for row in bill_items:
            expense_account = row["expense_account"]
            vendor, _ = Vendor.objects.get_or_create(
                organization=organization,
                name=row["vendor_name"],
                defaults={
                    "company": row["vendor_name"],
                    "category": row["vendor_category"],
                    "specialty": row["vendor_specialty"],
                    "is_active": True,
                },
            )
            if vendor.company == "":
                vendor.company = row["vendor_name"]
            if vendor.category != row["vendor_category"]:
                vendor.category = row["vendor_category"]
            if vendor.specialty != row["vendor_specialty"]:
                vendor.specialty = row["vendor_specialty"]
            if not vendor.is_active:
                vendor.is_active = True
            vendor.save(update_fields=["company", "category", "specialty", "is_active"])

            amount = self._money(row["amount"])
            paid_status = row["status"]
            amount_paid = amount if paid_status == Bill.STATUS_PAID else Decimal("0.00")

            bill, created = Bill.objects.update_or_create(
                organization=organization,
                vendor=vendor,
                bill_number=row["bill_number"],
                defaults={
                    "property": property_obj,
                    "description": row["description"],
                    "category": expense_account,
                    "amount": amount,
                    "tax_amount": Decimal("0.00"),
                    "bill_date": row["bill_date"],
                    "due_date": row["due_date"],
                    "status": paid_status,
                    "is_recurring": False,
                    "amount_paid": amount_paid,
                    "recurring_frequency": "",
                    "notes": f"Seeded demo bill for {row['description']}.",
                },
            )
            if created:
                bills_created += 1

            if row["has_linked_je"] and paid_status == Bill.STATUS_PAID and expense_account:
                entry, entry_created = self._create_journal_entry(
                    organization=organization,
                    actor=actor,
                    memo=f"Demo Bill - {row['description']}",
                    entry_date=row["bill_date"],
                    source_type="seed_accounting_data_bill",
                    source_id=bill.id,
                    lines=[
                        {
                            "account": expense_account,
                            "debit": amount,
                            "credit": Decimal("0.00"),
                            "description": f"Demo bill expense - {row['description']}",
                            "property": property_obj,
                        },
                        {
                            "account": account_operating,
                            "debit": Decimal("0.00"),
                            "credit": amount,
                            "description": f"Demo bill payment - {row['description']}",
                            "property": property_obj,
                        },
                    ],
                )
                bill.journal_entry = entry
                bill.amount_paid = amount
                bill.status = Bill.STATUS_PAID
                bill.save(update_fields=["journal_entry", "amount_paid", "status"])
                bill_journals += int(entry_created)

        return {
            "bills": bills_created,
            "bill_journals": bill_journals,
        }

    def _seed_journal_entry_templates(self, organization, actor, fiscal_year):
        template_date = date(fiscal_year, 3, 1)
        account_insurance = self._resolve_chart_account(organization, "5200", ["Insurance"])
        account_payable = self._resolve_chart_account(organization, "2010", ["Accounts Payable"])
        account_security = self._resolve_chart_account(
            organization,
            "2100",
            ["Security Deposits Liability", "Security Deposits Held"],
        )
        account_operating = self._resolve_chart_account(organization, "1020", ["Operating Account"])
        if not account_insurance or not account_payable or not account_security or not account_operating:
            return {"journal_entry_templates": 0}

        templates = [
            {
                "name": "Monthly Closing - Accrue Insurance",
                "description": "Seed template line for insurance accrual.",
                "amount": Decimal("3000.00"),
                "template_data": {
                    "template_lines": [
                        {
                            "debit_account_code": "5200",
                            "credit_account_code": "2010",
                            "amount": "3000.00",
                            "description": "Accrue insurance",
                        }
                    ]
                },
                "debit": account_insurance,
                "credit": account_payable,
            },
            {
                "name": "Security Deposit Received",
                "description": "Seed template line for security deposit receipt.",
                "amount": Decimal("1000.00"),
                "template_data": {
                    "template_lines": [
                        {
                            "debit_account_code": "1020",
                            "credit_account_code": "2100",
                            "amount": "1000.00",
                            "description": "Security deposit received",
                        }
                    ]
                },
                "debit": account_operating,
                "credit": account_security,
            },
        ]

        count = 0
        for template in templates:
            if not template["debit"] or not template["credit"]:
                continue
            RecurringTransaction.objects.update_or_create(
                organization=organization,
                name=template["name"],
                defaults={
                    "description": template["description"],
                    "frequency": RecurringTransaction.FREQUENCY_MONTHLY,
                    "amount": template["amount"],
                    "debit_account": template["debit"],
                    "credit_account": template["credit"],
                    "property": None,
                    "start_date": template_date,
                    "next_run_date": template_date,
                    "is_active": False,
                    "template_data": template["template_data"],
                    "auto_post": False,
                    "created_by": actor,
                    "end_date": None,
                    "last_run_date": None,
                },
            )
            count += 1

        return {"journal_entry_templates": count}

    def _seed_accounting_periods(self, organization, actor, start_year, end_year):
        periods = [
            (date(start_year, 1, 1), date(start_year, 1, 31), True),
            (date(end_year, 12, 1), date(end_year, 12, 31), False),
        ]
        created_count = 0
        for period_start, period_end, locked in periods:
            period, created = AccountingPeriod.objects.get_or_create(
                organization=organization,
                period_start=period_start,
                period_end=period_end,
                defaults={
                    "is_locked": locked,
                    "locked_by": actor if locked else None,
                    "locked_at": timezone.now() if locked else None,
                },
            )
            updates = []
            if period.is_locked != locked:
                period.is_locked = locked
                updates.append("is_locked")
            if locked and period.locked_by_id != actor.id:
                period.locked_by = actor
                period.locked_at = timezone.now()
                updates += ["locked_by", "locked_at"]
            if updates:
                period.save(update_fields=updates)
            if created:
                created_count += 1

        return created_count
