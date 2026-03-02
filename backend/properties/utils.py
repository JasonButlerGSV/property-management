from datetime import date
import io
import re
from html import unescape as html_unescape
from html.parser import HTMLParser
from xml.sax.saxutils import escape as xml_escape

from django.db.models import Q
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .models import AccountingCategory, ClassificationRule, DocumentTemplate, ImportedTransaction
from .models import JournalEntryLine, ReconciliationMatch, JournalEntry, LateFeeRule


def _format_currency(value):
    try:
        return f"${float(value):,.2f}"
    except (TypeError, ValueError):
        return "$0.00"


def _escape(value):
    return "" if value is None else str(value)


def _to_decimal(value):
    from decimal import Decimal

    if value is None:
        return Decimal("0.00")
    if isinstance(value, Decimal):
        return value
    try:
        return Decimal(str(value))
    except (TypeError, ValueError, ArithmeticError):
        from django.core.exceptions import ValidationError

        raise ValidationError("Invalid decimal value.")


def _is_period_locked(organization, target_date):
    if not organization or not target_date:
        return False

    from .models import AccountingPeriod

    return AccountingPeriod.objects.filter(
        organization=organization,
        is_locked=True,
        period_start__lte=target_date,
        period_end__gte=target_date,
    ).exists()


def _to_month_date(base_date, months):
    import calendar

    total_month = base_date.month - 1 + months
    target_year = base_date.year + (total_month // 12)
    target_month = (total_month % 12) + 1
    max_day = calendar.monthrange(target_year, target_month)[1]
    return date(target_year, target_month, min(base_date.day, max_day))


def _advance_recurring_date(base_date, frequency):
    from .models import RecurringTransaction
    from datetime import timedelta

    try:
        from dateutil.relativedelta import relativedelta  # type: ignore
        if frequency == RecurringTransaction.FREQUENCY_MONTHLY:
            return base_date + relativedelta(months=1)
        if frequency == RecurringTransaction.FREQUENCY_QUARTERLY:
            return base_date + relativedelta(months=3)
        if frequency == RecurringTransaction.FREQUENCY_ANNUALLY:
            return base_date + relativedelta(years=1)
        if frequency == RecurringTransaction.FREQUENCY_WEEKLY:
            return base_date + timedelta(days=7)
    except Exception:
        if frequency == RecurringTransaction.FREQUENCY_MONTHLY:
            return _to_month_date(base_date, 1)
        if frequency == RecurringTransaction.FREQUENCY_QUARTERLY:
            return _to_month_date(base_date, 3)
        if frequency == RecurringTransaction.FREQUENCY_ANNUALLY:
            return _to_month_date(base_date, 12)
        if frequency == RecurringTransaction.FREQUENCY_WEEKLY:
            return base_date + timedelta(days=7)

    from django.core.exceptions import ValidationError

    raise ValidationError("Invalid recurring frequency.")


def run_recurring_transaction(recurring_txn):
    from django.core.exceptions import ValidationError
    from .models import RecurringTransaction

    if not recurring_txn:
        raise ValidationError("Recurring transaction not found.")

    if not recurring_txn.is_active:
        raise ValidationError("Recurring transaction is not active.")

    today = timezone.localdate()
    if not recurring_txn.next_run_date:
        raise ValidationError("Recurring transaction has no next run date.")
    if recurring_txn.next_run_date > today:
        raise ValidationError("Recurring transaction is not due yet.")
    if recurring_txn.end_date and recurring_txn.end_date < recurring_txn.next_run_date:
        raise ValidationError("Recurring transaction schedule has ended.")

    if not recurring_txn.debit_account_id:
        raise ValidationError("Recurring transaction is missing a debit account.")
    if not recurring_txn.credit_account_id:
        raise ValidationError("Recurring transaction is missing a credit account.")

    amount = _to_decimal(recurring_txn.amount)
    if amount <= 0:
        raise ValidationError("Recurring transaction amount must be greater than 0.")

    if _is_period_locked(recurring_txn.organization, recurring_txn.next_run_date):
        raise ValidationError("Cannot create recurring journal entry in a locked accounting period.")

    entry_date = recurring_txn.next_run_date
    memo = (recurring_txn.description or recurring_txn.name).strip() or "Recurring transaction"

    lines = [
        {
            "account_id": recurring_txn.debit_account_id,
            "debit_amount": amount,
            "credit_amount": _to_decimal("0.00"),
            "property_id": recurring_txn.property_id,
            "description": "",
        },
        {
            "account_id": recurring_txn.credit_account_id,
            "debit_amount": _to_decimal("0.00"),
            "credit_amount": amount,
            "property_id": recurring_txn.property_id,
            "description": "",
        },
    ]

    from django.db import transaction as db_transaction

    with db_transaction.atomic():
        journal_entry = JournalEntry.objects.create(
            organization=recurring_txn.organization,
            entry_date=entry_date,
            memo=memo[:500],
            status=JournalEntry.STATUS_POSTED,
            source_type="recurring",
            source_id=recurring_txn.id,
            property_id=recurring_txn.property_id,
            created_by=None,
            posted_at=timezone.now(),
        )
        JournalEntryLine.objects.bulk_create(
            [
                JournalEntryLine(
                    journal_entry=journal_entry,
                    organization=recurring_txn.organization,
                    account_id=line["account_id"],
                    debit_amount=line["debit_amount"],
                    credit_amount=line["credit_amount"],
                    description=line["description"],
                    property_id=line["property_id"],
                )
                for line in lines
            ]
        )
        recurring_txn.last_run_date = entry_date
        recurring_txn.next_run_date = _advance_recurring_date(entry_date, recurring_txn.frequency)
        recurring_txn.save(update_fields=["last_run_date", "next_run_date"])

    return journal_entry


def run_all_due_recurring(organization):
    from django.utils.timezone import localdate

    if not organization:
        return 0

    today = localdate()
    from .models import RecurringTransaction
    from django.core.exceptions import ValidationError

    recurrences = RecurringTransaction.objects.filter(
        organization=organization,
        is_active=True,
        next_run_date__lte=today,
    ).order_by("next_run_date", "id")

    created_count = 0
    for recurring in recurrences:
        while recurring.next_run_date <= today:
            if recurring.end_date and recurring.end_date < recurring.next_run_date:
                break
            try:
                run_recurring_transaction(recurring)
            except ValidationError:
                break
            created_count += 1

    return created_count


def _build_lease_addresses(property_obj):
    if not property_obj:
        return "", ""

    line1 = _escape(property_obj.address_line1 or "")
    line2 = _escape(property_obj.address_line2 or "").strip()
    city_state = f"{_escape(property_obj.city or '')}, {_escape(property_obj.state or '')} {_escape(property_obj.zip_code or '')}".strip()
    return line1, ", ".join(filter(None, [line1, line2, city_state]))


def _build_late_fee_summary(organization):
    if not organization:
        return "Late fee policy: Organization-level policy not configured."

    rule = LateFeeRule.objects.filter(
        organization=organization,
        is_active=True,
        apply_to_all=True,
    ).first() or LateFeeRule.objects.filter(organization=organization, is_active=True).order_by("-created_at").first()

    if not rule:
        return "Late fees are governed by local law and the signed addendum."

    fee_amount = _format_currency(rule.amount)
    grace_days = rule.grace_period_days
    fee_type = rule.fee_type
    max_fee = _format_currency(rule.max_fee) if rule.max_fee else None

    if fee_type == LateFeeRule.TYPE_FLAT:
        if max_fee:
            return (
                f"Late fee: {fee_amount} flat charge after a {grace_days}-day grace period, "
                f"capped at {max_fee}."
            )
        return f"Late fee: {fee_amount} flat charge after a {grace_days}-day grace period."

    if max_fee:
        return (
            f"Late fee: {rule.amount}% of unpaid rent after a {grace_days}-day grace period, "
            f"capped at {max_fee}."
        )
    return f"Late fee: {rule.amount}% of unpaid rent after a {grace_days}-day grace period."


def _normalize_full_name(first_name, last_name):
    full_name = " ".join([_escape(first_name or ""), _escape(last_name or "")]).strip()
    return full_name or "Name not provided"


def _safe_text(value, fallback="Not specified"):
    value = _escape(value)
    return value.strip() if value.strip() else fallback


def _build_property_address_block(property_obj):
    if not property_obj:
        return "", ""

    line1 = _escape(property_obj.address_line1 or "")
    line2 = _safe_text(property_obj.address_line2 or "", "")
    city_state = ", ".join(
        part
        for part in [_escape(property_obj.city or ""), _escape(property_obj.state or ""), _escape(property_obj.zip_code or "")]
        if part
    )
    line2_part = f", {line2}" if line2 else ""
    full_address = ", ".join(part for part in [line1, line2_part, city_state] if part).strip()
    return (line1, full_address)


def _build_lease_context(lease):
    unit = lease.unit if lease else None
    property_obj = unit.property if unit else None
    tenant = lease.tenant if lease else None
    organization = lease.organization if lease else None

    org_name = _escape(organization.name if organization else "")
    landlord_name = org_name or "Property Management"
    landlord_email = _safe_text(getattr(organization.owner, "email", "") if organization else "", "N/A")
    landlord_phone = _safe_text(getattr(organization.owner, "phone", "") if organization else "", "N/A")

    if property_obj:
        if landlord_name == "Property Management":
            landlord_name = _safe_text(property_obj.owner_name, landlord_name)
        landlord_email = _safe_text(
            landlord_email if landlord_email != "N/A" else getattr(property_obj, "owner_email", ""),
            landlord_email,
        )
        landlord_phone = _safe_text(
            landlord_phone if landlord_phone != "N/A" else getattr(property_obj, "owner_phone", ""),
            landlord_phone,
        )

    lease_start_date = lease.start_date.strftime("%B %d, %Y") if lease and lease.start_date else "Not specified"
    lease_end_date = lease.end_date.strftime("%B %d, %Y") if lease and lease.end_date else "Not specified"

    _, property_address = _build_property_address_block(property_obj)
    _, org_address = _build_property_address_block(property_obj)
    tenant_name = _normalize_full_name(getattr(tenant, "first_name", ""), getattr(tenant, "last_name", ""))

    return {
        "landlord_name": landlord_name,
        "landlord_address": org_address,
        "landlord_email": landlord_email,
        "landlord_phone": landlord_phone,
        "tenant_name": tenant_name,
        "tenant_email": _safe_text(getattr(tenant, "email", ""), "N/A"),
        "tenant_phone": _safe_text(getattr(tenant, "phone", ""), "N/A"),
        "tenant_first_name": _safe_text(getattr(tenant, "first_name", ""), ""),
        "tenant_last_name": _safe_text(getattr(tenant, "last_name", ""), ""),
        "property_name": _safe_text(getattr(property_obj, "name", ""), "N/A"),
        "property_address": property_address or "N/A",
        "unit_number": _safe_text(getattr(unit, "unit_number", ""), "N/A"),
        "start_date": lease_start_date,
        "end_date": lease_end_date,
        "monthly_rent": _format_currency(getattr(lease, "monthly_rent", 0)),
        "current_rent": _format_currency(getattr(lease, "monthly_rent", 0)),
        "security_deposit": _format_currency(getattr(lease, "security_deposit", 0)),
        "lease_id": str(getattr(lease, "id", "")),
        "date": _safe_text(timezone.localdate().strftime("%B %d, %Y"), ""),
        "today_date": _safe_text(timezone.localdate().strftime("%B %d, %Y"), ""),
        "lease_start_date": lease_start_date,
        "lease_end_date": lease_end_date,
    }


def _normalize_html_document_content(html_content):
    if not html_content:
        return ""

    if "<html" in html_content.lower():
        return html_content

    return _wrap_lease_html(html_content)


def _wrap_lease_html(body_html):
    """Wrap lease body HTML in a complete HTML document with professional styling."""
    body_html = body_html or ""
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Lease Agreement</title>
    <style>
        body {{
            font-family: Georgia, "Times New Roman", serif;
            margin: 0;
            padding: 40px;
            color: #1a1a1a;
            line-height: 1.7;
        }}
        .container {{ max-width: 900px; margin: 0 auto; }}
        .header {{
            text-align: center;
            margin-bottom: 40px;
            border-bottom: 2px solid #1f2937;
            padding-bottom: 16px;
        }}
        .header h1 {{
            margin: 0;
            font-size: 28px;
            letter-spacing: 1.5px;
            text-transform: uppercase;
        }}
        .header p {{ margin: 5px 0 0 0; color: #4b5563; font-size: 14px; }}
        .party-box {{
            display: flex;
            gap: 24px;
            margin-bottom: 28px;
        }}
        .party-card {{
            flex: 1;
            background: #f8fafc;
            border-left: 3px solid #111827;
            padding: 14px;
        }}
        .party-card p {{ margin: 4px 0; font-size: 14px; }}
        .party-card strong {{ display: block; margin-bottom: 4px; }}
        h2 {{
            font-size: 17px;
            border-bottom: 1px solid #cbd5e1;
            padding-bottom: 6px;
            margin-top: 28px;
            margin-bottom: 10px;
        }}
        p {{ font-size: 14px; margin: 10px 0; }}
        .signatures {{
            margin-top: 48px;
            padding-top: 24px;
            border-top: 2px solid #111827;
        }}
        .signatures h2 {{ font-size: 17px; margin-bottom: 20px; }}
        .signature-grid {{ display: flex; gap: 44px; }}
        .signature-box {{ flex: 1; }}
        .line {{
            border-bottom: 1px solid #94a3b8;
            min-height: 30px;
            margin-bottom: 6px;
            padding-bottom: 6px;
        }}
        .line p {{ margin: 0; color: #4b5563; font-size: 13px; }}
        .footnote {{
            text-align: center;
            font-size: 11px;
            color: #9ca3af;
            margin-top: 40px;
        }}
    </style>
</head>
<body>
    <div class="container">
{body_html}
    </div>
</body>
</html>"""
def _find_lease_template(organization):
    if not organization:
        return None

    try:
        template = DocumentTemplate.objects.filter(
            organization=organization,
            template_type__in=["lease_agreement", "lease"],
            content__isnull=False,
        ).exclude(content="").order_by("-is_default", "-updated_at", "-id").first()

        if template and template.content and len(template.content.strip()) > 100:
            return template
    except Exception:
        return None

    return None


def _get_lease_context(lease):
    """Build a consistent lease context for document rendering."""
    base_context = {}
    context_builder = globals().get("_build_lease_context")
    if callable(context_builder):
        try:
            base_context = dict(context_builder(lease) or {})
        except Exception:
            base_context = {}

    def _safe_text(value, default="N/A"):
        if value is None:
            return default
        text = str(value).strip()
        return text if text else default

    def _format_date(value):
        if not value:
            return "Not set"
        if hasattr(value, "strftime"):
            try:
                return value.strftime("%B %d, %Y")
            except TypeError:
                pass
        text = str(value).strip()
        return text if text else "Not set"

    def _format_currency(value):
        if value in (None, "", "N/A"):
            return "$0.00"
        text = str(value).strip()
        if text.startswith("$"):
            return text
        try:
            return f"${float(text):,.2f}"
        except (TypeError, ValueError):
            pass
        cleaned = "".join(ch for ch in text if ch.isdigit() or ch == "." or ch == "-")
        if not cleaned:
            return "$0.00"
        try:
            return f"${float(cleaned):,.2f}"
        except (TypeError, ValueError):
            return f"${text}"

    lease_obj = lease
    property_obj = getattr(getattr(lease_obj, "unit", None), "property", None)
    unit = getattr(lease_obj, "unit", None)
    organization = getattr(lease_obj, "organization", None)
    tenant = getattr(lease_obj, "tenant", None)
    landlord_owner = getattr(organization, "owner", None) if organization else None

    property_name = _safe_text(
        base_context.get("property_name"),
        default=_safe_text(getattr(property_obj, "name", ""), default="N/A"),
    )

    property_address = _safe_text(base_context.get("property_address"))
    if property_address == "N/A":
        address_parts = [
            _safe_text(getattr(property_obj, "street_address", ""), default=""),
            _safe_text(getattr(property_obj, "city", ""), default=""),
            _safe_text(getattr(property_obj, "state", ""), default=""),
            _safe_text(getattr(property_obj, "zip_code", ""), default=""),
        ]
        property_address = ", ".join(part for part in address_parts if part)
        if not property_address:
            property_address = _safe_text(getattr(property_obj, "address", ""), default="N/A")

    tenant_name = _safe_text(base_context.get("tenant_name"))
    if tenant_name == "N/A":
        tenant_name = _safe_text(f"{getattr(tenant, 'first_name', '')} {getattr(tenant, 'last_name', '')}", default="N/A")

    landlord_name = _safe_text(base_context.get("landlord_name"))
    if landlord_name == "N/A":
        landlord_name = _safe_text(getattr(organization, "name", ""), default="Property Management")

    context = {
        "today_date": _safe_text(
            base_context.get("today_date"),
            default=timezone.now().strftime("%B %d, %Y"),
        ),
        "landlord_name": landlord_name,
        "landlord_address": _safe_text(
            base_context.get("landlord_address"),
            default=_safe_text(getattr(landlord_owner, "address", ""), default="N/A"),
        ),
        "tenant_name": tenant_name,
        "tenant_email": _safe_text(
            base_context.get("tenant_email"),
            default=_safe_text(getattr(tenant, "email", ""), default="N/A"),
        ),
        "property_address": property_address,
        "property_name": property_name,
        "unit_number": _safe_text(
            base_context.get("unit_number"),
            default=_safe_text(getattr(unit, "unit_number", ""), default="N/A"),
        ),
        "start_date": _format_date(
            base_context.get("start_date")
            if base_context.get("start_date")
            else getattr(lease_obj, "start_date", None)
        ),
        "end_date": _format_date(
            base_context.get("end_date")
            if base_context.get("end_date")
            else getattr(lease_obj, "end_date", None)
        ),
        "monthly_rent": _format_currency(
            base_context.get("monthly_rent", getattr(lease_obj, "monthly_rent", None))
        ),
        "security_deposit": _format_currency(
            base_context.get("security_deposit", getattr(lease_obj, "security_deposit", None))
        ),
        "lease_id": _safe_text(
            base_context.get("lease_id"),
            default=str(getattr(lease_obj, "id", "")),
        ),
    }

    for key, default in [
        ("landlord_address", "N/A"),
        ("tenant_name", "N/A"),
        ("tenant_email", "N/A"),
        ("property_address", "N/A"),
        ("property_name", "N/A"),
        ("unit_number", "N/A"),
        ("start_date", "Not set"),
        ("end_date", "Not set"),
        ("monthly_rent", "$0.00"),
        ("current_rent", "$0.00"),
        ("security_deposit", "$0.00"),
        ("lease_id", ""),
        ("today_date", timezone.now().strftime("%B %d, %Y")),
        ("landlord_name", "Property Management"),
    ]:
        if not context.get(key):
            context[key] = default

    return context


def _generate_default_lease_html(lease):
    """Generate a full default residential lease agreement as HTML."""
    ctx = _get_lease_context(lease)

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Lease Agreement</title>
    <style>
        body {{
            font-family: Georgia, "Times New Roman", serif;
            margin: 0;
            padding: 40px;
            color: #1a1a1a;
            line-height: 1.7;
        }}
        .container {{ max-width: 900px; margin: 0 auto; }}
        .header {{
            text-align: center;
            margin-bottom: 40px;
            border-bottom: 2px solid #1f2937;
            padding-bottom: 16px;
        }}
        .header h1 {{
            margin: 0;
            font-size: 28px;
            letter-spacing: 1.5px;
            text-transform: uppercase;
        }}
        .header p {{ margin: 5px 0 0 0; color: #4b5563; font-size: 14px; }}
        .party-box {{
            display: flex;
            gap: 24px;
            margin-bottom: 28px;
        }}
        .party-card {{
            flex: 1;
            background: #f8fafc;
            border-left: 3px solid #111827;
            padding: 14px;
        }}
        .party-card p {{ margin: 4px 0; font-size: 14px; }}
        .party-card strong {{ display: block; margin-bottom: 4px; }}
        .section {{ margin-top: 28px; }}
        .section h2 {{
            font-size: 17px;
            border-bottom: 1px solid #cbd5e1;
            padding-bottom: 6px;
            margin-bottom: 10px;
        }}
        .section p {{ font-size: 14px; margin: 10px 0; }}
        .signatures {{
            margin-top: 48px;
            padding-top: 24px;
            border-top: 2px solid #111827;
        }}
        .signatures h2 {{ font-size: 17px; margin-bottom: 20px; }}
        .signature-grid {{ display: flex; gap: 44px; }}
        .signature-box {{ flex: 1; }}
        .line {{
            border-bottom: 1px solid #94a3b8;
            min-height: 30px;
            margin-bottom: 6px;
            padding-bottom: 6px;
        }}
        .line p {{ margin: 0; color: #4b5563; font-size: 13px; }}
        .footnote {{
            text-align: center;
            font-size: 11px;
            color: #9ca3af;
            margin-top: 40px;
        }}
    </style>
</head>
<body>
    <div class="container">

        <div class="header">
            <h1>Residential Lease Agreement</h1>
            <p>State of Tennessee</p>
        </div>

        <p class="title-note">
            This Residential Lease Agreement (&ldquo;Agreement&rdquo;) is entered into as of
            <strong>{ctx['today_date']}</strong>, by and between:
        </p>

        <div class="party-box">
            <div class="party-card">
                <strong>LANDLORD</strong>
                <p>{ctx['landlord_name']}</p>
                <p style="color:#6b7280; font-size:13px;">{ctx['landlord_address']}</p>
            </div>
            <div class="party-card">
                <strong>TENANT</strong>
                <p>{ctx['tenant_name']}</p>
                <p style="color:#6b7280; font-size:13px;">{ctx['tenant_email']}</p>
            </div>
        </div>

        <div class="section">
            <h2>1. Premises</h2>
            <p>
                Landlord hereby leases to Tenant the property located at
                <strong>{ctx['property_address']}, Unit {ctx['unit_number']}</strong>
                (&ldquo;{ctx['property_name']}&rdquo;), hereinafter referred to as the
                &ldquo;Premises,&rdquo; for use as a private residential dwelling only.
            </p>
        </div>

        <div class="section">
            <h2>2. Term</h2>
            <p>
                The lease term shall commence on <strong>{ctx['start_date']}</strong> and shall
                terminate on <strong>{ctx['end_date']}</strong>, unless renewed or terminated
                earlier in accordance with the terms of this Agreement or applicable law.
            </p>
        </div>

        <div class="section">
            <h2>3. Rent</h2>
            <p>
                Tenant agrees to pay Landlord a monthly rent of <strong>{ctx['monthly_rent']}</strong>,
                due on the first (1st) day of each calendar month. Rent shall be payable via the methods
                designated by Landlord, including online payment through the tenant portal. If rent is not
                received by the fifth (5th) day of the month, a late fee of five percent (5%) of the
                monthly rent amount shall be assessed.
            </p>
        </div>

        <div class="section">
            <h2>4. Security Deposit</h2>
            <p>
                Upon execution of this Agreement, Tenant shall pay a security deposit of
                <strong>{ctx['security_deposit']}</strong>. The security deposit shall be held by
                Landlord and returned to Tenant within thirty (30) days of the termination of this
                Agreement and Tenant&rsquo;s vacating of the Premises, less any deductions for unpaid
                rent, damages beyond normal wear and tear, or other charges as permitted by Tennessee
                law (Tenn. Code Ann. &sect; 66-28-301).
            </p>
        </div>

        <div class="section">
            <h2>5. Utilities</h2>
            <p>
                Tenant shall be responsible for the payment of all utilities and services to the
                Premises, including but not limited to electricity, gas, water, sewer, trash
                collection, internet, and cable, unless otherwise agreed in writing.
            </p>
        </div>

        <div class="section">
            <h2>6. Use of Premises</h2>
            <p>
                The Premises shall be used exclusively as a private residence for Tenant and
                authorized occupants. Tenant shall not use the Premises for any unlawful purpose
                and shall comply with all applicable laws, ordinances, and homeowners&rsquo;
                association rules. Tenant shall not disturb the peace and quiet enjoyment of
                other residents.
            </p>
        </div>

        <div class="section">
            <h2>7. Maintenance and Repairs</h2>
            <p>
                Tenant shall maintain the Premises in a clean and habitable condition and shall
                promptly notify Landlord of any maintenance issues or needed repairs. Tenant shall
                be responsible for repairs necessitated by the negligence or misuse by Tenant or
                Tenant&rsquo;s guests. Landlord shall be responsible for maintaining the structural
                components, plumbing, electrical, heating, and cooling systems in good working
                order, in accordance with Tennessee law.
            </p>
        </div>

        <div class="section">
            <h2>8. Entry by Landlord</h2>
            <p>
                Landlord or Landlord&rsquo;s agents may enter the Premises for inspection,
                maintenance, repairs, or to show the Premises to prospective tenants or purchasers,
                provided Landlord gives Tenant at least twenty-four (24) hours&rsquo; written or
                electronic notice, except in cases of emergency.
            </p>
        </div>

        <div class="section">
            <h2>9. Alterations</h2>
            <p>
                Tenant shall not make any alterations, additions, or improvements to the Premises
                without the prior written consent of Landlord. Any approved alterations shall become
                the property of Landlord upon termination of this Agreement, unless otherwise agreed
                in writing.
            </p>
        </div>

        <div class="section">
            <h2>10. Insurance</h2>
            <p>
                Landlord&rsquo;s insurance does not cover Tenant&rsquo;s personal property. Tenant
                is strongly encouraged to obtain renter&rsquo;s insurance to protect personal
                belongings against loss, theft, fire, or other covered events.
            </p>
        </div>

        <div class="section">
            <h2>11. Termination and Renewal</h2>
            <p>
                Either party may terminate this Agreement at the end of the lease term by providing
                at least thirty (30) days&rsquo; written notice prior to the expiration date. If
                neither party provides notice, this Agreement shall automatically convert to a
                month-to-month tenancy under the same terms and conditions, terminable by either
                party with thirty (30) days&rsquo; written notice.
            </p>
        </div>

        <div class="section">
            <h2>12. Default and Remedies</h2>
            <p>
                If Tenant fails to pay rent or otherwise breaches any term of this Agreement,
                Landlord may pursue all remedies available under Tennessee law, including but not
                limited to serving a fourteen (14) day notice to pay or vacate (Tenn. Code Ann.
                &sect; 66-28-505). Landlord&rsquo;s acceptance of partial payment shall not waive
                Landlord&rsquo;s right to pursue the full amount owed or to proceed with eviction.
            </p>
        </div>

        <div class="section">
            <h2>13. Governing Law</h2>
            <p>
                This Agreement shall be governed by and construed in accordance with the laws of
                the State of Tennessee. The Tennessee Uniform Residential Landlord and Tenant Act
                (Tenn. Code Ann. &sect; 66-28-101 et seq.) shall apply to this Agreement.
            </p>
        </div>

        <div class="section">
            <h2>14. Entire Agreement</h2>
            <p>
                This Agreement constitutes the entire agreement between the parties and supersedes
                all prior negotiations, representations, or agreements relating to the subject
                matter hereof. This Agreement may be amended only by a written instrument signed
                by both parties.
            </p>
        </div>

        <div class="signatures">
            <h2>Signatures</h2>
            <div class="signature-grid">
                <div class="signature-box">
                    <div class="line">
                        <p><strong>Landlord:</strong></p>
                    </div>
                    <p style="font-size:13px; color:#6b7280;">Name: {ctx['landlord_name']}</p>
                    <p style="font-size:13px; color:#6b7280;">Date: ___________________</p>
                </div>
                <div class="signature-box">
                    <div class="line">
                        <p><strong>Tenant:</strong></p>
                    </div>
                    <p style="font-size:13px; color:#6b7280;">Name: {ctx['tenant_name']}</p>
                    <p style="font-size:13px; color:#6b7280;">Date: ___________________</p>
                </div>
            </div>
        </div>

        <p class="footnote">
            Lease ID: {ctx['lease_id']} &middot; Generated on {ctx['today_date']}
        </p>

    </div>
</body>
</html>"""

def _build_lease_pdf(lease):
    property_obj = lease.unit.property if lease.unit else None
    property_name = _safe_text(property_obj.name if property_obj else "", "Selected property")
    address_line, property_address = _build_lease_addresses(property_obj)

    tenant = lease.tenant
    tenant_name = _normalize_full_name(getattr(tenant, "first_name", ""), getattr(tenant, "last_name", ""))
    tenant_email = _safe_text(getattr(tenant, "email", ""), "N/A")
    tenant_phone = _safe_text(getattr(tenant, "phone", ""), "N/A")

    landlord_name = "Property Management"
    landlord_email = "N/A"
    landlord_phone = "N/A"
    organization_name = getattr(lease.organization, "name", "")
    if organization_name:
        landlord_name = _safe_text(organization_name)
        landlord_owner = lease.organization.owner
        landlord_email = _safe_text(landlord_owner.email if landlord_owner else "", "N/A")

    unit = lease.unit
    unit_label = _safe_text(getattr(unit, "unit_number", ""), "Unspecified")
    bedrooms = _safe_text(getattr(unit, "bedrooms", ""), "N/A")
    bathrooms = _safe_text(getattr(unit, "bathrooms", ""), "N/A")
    square_feet = _safe_text(getattr(unit, "square_feet", ""), "N/A")

    start_display = lease.start_date.strftime("%B %d, %Y") if lease.start_date else "Not set"
    end_display = lease.end_date.strftime("%B %d, %Y") if lease.end_date else "Not set"
    generated_on = timezone.now().strftime("%B %d, %Y")
    generation_timestamp = timezone.now().strftime("%B %d, %Y at %I:%M %p")

    styles = getSampleStyleSheet()
    heading = ParagraphStyle(
        "lease_heading",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        alignment=1,
        fontSize=23,
        leading=28,
        spaceAfter=6,
    )
    section_title = ParagraphStyle(
        "section_title",
        parent=styles["Heading3"],
        fontName="Helvetica-Bold",
        fontSize=12,
        leading=16,
        spaceBefore=16,
        spaceAfter=6,
    )
    body = ParagraphStyle(
        "body",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=10.5,
        leading=16,
        spaceAfter=4,
        alignment=0,
    )
    small = ParagraphStyle(
        "small",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor("#374151"),
    )

    def section(number, title, items):
        story.append(Paragraph(f"<b>{number}) {title}</b>", section_title))
        for item in items:
            if isinstance(item, str):
                story.append(Paragraph(item, body))
            else:
                story.append(item)
        story.append(Spacer(1, 0.08 * inch))

    meta_table = Table(
        [
            ["Landlord:", landlord_name],
            ["Landlord Contact:", f"{landlord_email}  |  {landlord_phone}"],
            ["Tenant:", tenant_name],
            ["Tenant Contact:", f"{tenant_email}  |  {tenant_phone}"],
            ["Property:", property_name],
            ["Address:", property_address or address_line],
            ["Unit:", f"{unit_label}"],
            ["Term:", f"{start_display} to {end_display}"],
        ],
        colWidths=[1.3 * inch, 5.9 * inch],
        hAlign="LEFT",
    )
    meta_table.setStyle(
        TableStyle(
            [
                ("ALIGN", (0, 0), (0, -1), "LEFT"),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TEXTCOLOR", (0, 0), (0, -1), colors.HexColor("#111827")),
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("LEFTPADDING", (0, 0), (-1, -1), 2),
                ("RIGHTPADDING", (0, 0), (-1, -1), 2),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#e5e7eb")),
            ]
        )
    )

    signature_rows = [
        ["Landlord:", "_" * 60, "Tenant:", "_" * 60],
        [f"Name: {landlord_name}", "", f"Name: {tenant_name}", ""],
        [f"Date: _______________", "", "Date: _______________", ""],
    ]
    signatures = Table(signature_rows, colWidths=[1, 2.2 * inch, 1, 2.2 * inch], hAlign="LEFT")
    signatures.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 10),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )

    def _footer(canvas, _doc):
        page_no = _doc.page
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#6b7280"))
        canvas.drawString(0.75 * inch, 0.35 * inch, "Generated by Onyx PM")
        canvas.drawRightString(letter[0] - 0.75 * inch, 0.35 * inch, f"Page {page_no}")
        canvas.restoreState()

    output = io.BytesIO()
    doc = SimpleDocTemplate(
        output,
        pagesize=letter,
        leftMargin=0.6 * inch,
        rightMargin=0.6 * inch,
        topMargin=0.65 * inch,
        bottomMargin=0.85 * inch,
    )

    story = [
        Paragraph("RESIDENTIAL LEASE AGREEMENT", heading),
        Paragraph(f"Generated {generation_timestamp}", small),
        Spacer(1, 0.1 * inch),
        meta_table,
        Spacer(1, 0.12 * inch),
    ]

    section(
        1,
        "Parties",
        [
            f"<b>Landlord:</b> {landlord_name}.",
            f"<b>Tenant:</b> {tenant_name}.",
            "Both parties agree to execute this Residential Lease Agreement for the premises described below.",
            f"Generated for signature tracking: {generated_on}.",
        ],
    )

    section(
        2,
        "Premises",
        [
            f"<b>Property:</b> {property_name}",
            f"<b>Unit:</b> {unit_label}",
            f"<b>Address:</b> {property_address or address_line}",
            f"<b>Description:</b> {bedrooms} bedroom(s), {bathrooms} bathroom(s), approximately {square_feet} sq ft.",
        ],
    )

    section(
        3,
        "Lease Term",
        [
            f"The lease term is from <b>{start_display}</b> to <b>{end_display}</b>.",
            "The lease renews or terminates at its stated end date unless renewed in writing by the parties.",
        ],
    )

    section(
        4,
        "Rent",
        [
            f"Monthly rent: <b>{_format_currency(lease.monthly_rent)}</b>.",
            "Payment is due on the <b>1st day of each month</b> at the time specified by the landlord.",
            "Accepted payment methods: ACH transfer, certified check, or as agreed in property management instructions.",
        ],
    )

    section(
        5,
        "Security Deposit",
        [
            f"Security deposit amount: <b>{_format_currency(lease.security_deposit)}</b>.",
            (
                "The security deposit may be applied to unpaid rent, unpaid utility charges, "
                "damages beyond ordinary wear and tear, and unpaid restoration costs as permitted by law."
            ),
            "The landlord will return the balance of the deposit after final inspection and settlement of any lawful deductions.",
        ],
    )

    section(
        6,
        "Late Fees",
        [
            _build_late_fee_summary(lease.organization),
            "Late charges begin after the grace period if rent is not fully remitted.",
        ],
    )

    section(
        7,
        "Utilities",
        [
            "Utilities are allocated by the current unit configuration and prior agreement.",
            "Water, sewer, trash, gas, electric, internet, phone, and cable are subject to the tenancy addendum.",
            "The tenant is responsible for charges listed on their received utility bills unless otherwise stated.",
        ],
    )

    section(
        8,
        "Maintenance and Requests",
        [
            "The tenant must keep the premises clean and safe and report needed maintenance promptly.",
            "Non-emergency repair requests are submitted through the property portal or direct email.",
            "The landlord responds as required by law, and the tenant should vacate if needed to complete repairs.",
            f"Emergency contact: {landlord_email} / {landlord_phone}.",
        ],
    )

    section(
        9,
        "Rules and Regulations",
        [
            "No smoking in common areas where prohibited.",
            "Quiet hours apply to all tenants in the building/community.",
            "Maximum occupancy and pet terms are stated in this agreement and any posted addendum.",
            "Tenants must comply with local ordinances and building safety policies.",
        ],
    )

    section(
        10,
        "Termination",
        [
            "Either party may terminate the lease as allowed by local law or the lease agreement terms.",
            "Written notice and settlement of all outstanding obligations are required before termination.",
        ],
    )

    section(
        11,
        "Signatures",
        [Paragraph("<b>By signing, both parties accept the lease terms above.</b>", body), signatures],
    )

    doc.build(story, onFirstPage=_footer, onLaterPages=_footer)
    return output.getvalue()


def generate_lease_document(lease):
    template = _find_lease_template(getattr(lease, "organization", None))
    context = _build_lease_context(lease)

    if template and template.content:
        rendered = render_document_template_content(template.content, context)
        stripped = re.sub(r"<[^>]+>", "", rendered or "")
        stripped = html_unescape(stripped)
        stripped = re.sub(r"\s+", " ", stripped or "").strip()
        if len(stripped) >= 50:
            return _wrap_lease_html(rendered)

    return _generate_default_lease_html(lease)
_PLACEHOLDER_PATTERN = re.compile(r"{{\s*([a-zA-Z0-9_]+)\s*}}")

DEFAULT_DOCUMENT_TEMPLATES = [
    {
        "name": "Residential Lease Agreement",
        "template_type": "lease_agreement",
        "content": """
<div class="header">
    <h1>Residential Lease Agreement</h1>
    <p>State of Tennessee</p>
</div>

<p>This Residential Lease Agreement ("Agreement") is entered into as of <strong>{{today_date}}</strong>, by and between:</p>

<div class="party-box">
    <div class="party-card">
        <strong>LANDLORD</strong>
        <p>{{landlord_name}}</p>
        <p>{{landlord_address}}</p>
    </div>
    <div class="party-card">
        <strong>TENANT</strong>
        <p>{{tenant_name}}</p>
        <p>{{tenant_email}}</p>
    </div>
</div>

<h2>1. Premises</h2>
<p>Landlord hereby leases to Tenant the property located at <strong>{{property_address}}, Unit {{unit_number}}</strong> ("{{property_name}}"), hereinafter referred to as the "Premises," for use as a private residential dwelling only.</p>

<h2>2. Term</h2>
<p>The lease term shall commence on <strong>{{lease_start_date}}</strong> and shall terminate on <strong>{{lease_end_date}}</strong>, unless renewed or terminated earlier in accordance with the terms of this Agreement or applicable law.</p>

<h2>3. Rent</h2>
<p>Tenant agrees to pay Landlord a monthly rent of <strong>{{current_rent}}</strong>, due on the first (1st) day of each calendar month. Rent shall be payable via the methods designated by Landlord, including online payment through the tenant portal. If rent is not received by the fifth (5th) day of the month, a late fee of five percent (5%) of the monthly rent amount shall be assessed.</p>

<h2>4. Security Deposit</h2>
<p>Upon execution of this Agreement, Tenant shall pay a security deposit of <strong>{{security_deposit}}</strong>. The security deposit shall be held by Landlord and returned to Tenant within thirty (30) days of the termination of this Agreement and Tenant's vacating of the Premises, less any deductions for unpaid rent, damages beyond normal wear and tear, or other charges as permitted by Tennessee law (Tenn. Code Ann. Â§ 66-28-301).</p>

<h2>5. Utilities</h2>
<p>Tenant shall be responsible for the payment of all utilities and services to the Premises, including but not limited to electricity, gas, water, sewer, trash collection, internet, and cable, unless otherwise agreed in writing.</p>

<h2>6. Use of Premises</h2>
<p>The Premises shall be used exclusively as a private residence for Tenant and authorized occupants. Tenant shall not use the Premises for any unlawful purpose and shall comply with all applicable laws, ordinances, and homeowners' association rules. Tenant shall not disturb the peace and quiet enjoyment of other residents.</p>

<h2>7. Maintenance and Repairs</h2>
<p>Tenant shall maintain the Premises in a clean and habitable condition and shall promptly notify Landlord of any maintenance issues or needed repairs. Tenant shall be responsible for repairs necessitated by the negligence or misuse by Tenant or Tenant's guests. Landlord shall be responsible for maintaining the structural components, plumbing, electrical, heating, and cooling systems in good working order, in accordance with Tennessee law.</p>

<h2>8. Entry by Landlord</h2>
<p>Landlord or Landlord's agents may enter the Premises for inspection, maintenance, repairs, or to show the Premises to prospective tenants or purchasers, provided Landlord gives Tenant at least twenty-four (24) hours' written or electronic notice, except in cases of emergency.</p>

<h2>9. Alterations</h2>
<p>Tenant shall not make any alterations, additions, or improvements to the Premises without the prior written consent of Landlord. Any approved alterations shall become the property of Landlord upon termination of this Agreement, unless otherwise agreed in writing.</p>

<h2>10. Insurance</h2>
<p>Landlord's insurance does not cover Tenant's personal property. Tenant is strongly encouraged to obtain renter's insurance to protect personal belongings against loss, theft, fire, or other covered events.</p>

<h2>11. Termination and Renewal</h2>
<p>Either party may terminate this Agreement at the end of the lease term by providing at least thirty (30) days' written notice prior to the expiration date. If neither party provides notice, this Agreement shall automatically convert to a month-to-month tenancy under the same terms and conditions, terminable by either party with thirty (30) days' written notice.</p>

<h2>12. Default and Remedies</h2>
<p>If Tenant fails to pay rent or otherwise breaches any term of this Agreement, Landlord may pursue all remedies available under Tennessee law, including but not limited to serving a fourteen (14) day notice to pay or vacate (Tenn. Code Ann. Â§ 66-28-505). Landlord's acceptance of partial payment shall not waive Landlord's right to pursue the full amount owed or to proceed with eviction.</p>

<h2>13. Governing Law</h2>
<p>This Agreement shall be governed by and construed in accordance with the laws of the State of Tennessee. The Tennessee Uniform Residential Landlord and Tenant Act (Tenn. Code Ann. Â§ 66-28-101 et seq.) shall apply to this Agreement.</p>

<h2>14. Entire Agreement</h2>
<p>This Agreement constitutes the entire agreement between the parties and supersedes all prior negotiations, representations, or agreements relating to the subject matter hereof. This Agreement may be amended only by a written instrument signed by both parties.</p>

<h2>Signatures</h2>
<p><strong>Landlord:</strong> ___________________</p>
<p>Name: {{landlord_name}}</p>
<p>Date: ___________________</p>
<br>
<p><strong>Tenant:</strong> ___________________</p>
<p>Name: {{tenant_name}}</p>
<p>Date: ___________________</p>

<p style="text-align:center; font-size:11px; color:#9ca3af; margin-top:40px;">Lease ID: {{lease_id}} Â· Generated on {{today_date}}</p>
""".strip(),
    },
    {
        "name": "Move-In/Move-Out Checklist",
        "template_type": "move_in_checklist",
        "content": """
<h1>Move-In/Move-Out Inspection Checklist</h1>
<p><strong>Property:</strong> {{property_name}}</p>
<p><strong>Unit:</strong> {{unit_number}}</p>
<p><strong>Tenant:</strong> {{tenant_name}}</p>
<p><strong>Date:</strong> {{date}}</p>
<p><strong>Type:</strong> [ ] Move-In  [ ] Move-Out</p>
<table>
<tr><th>Area</th><th>Condition</th><th>Notes</th></tr>
<tr><td>Living Room - Walls</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Living Room - Flooring</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Living Room - Windows</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Kitchen - Countertops</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Kitchen - Appliances</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Kitchen - Sink/Faucet</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Bathroom - Toilet</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Bathroom - Tub/Shower</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Bathroom - Sink</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Bedroom 1 - Walls</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Bedroom 1 - Flooring</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Bedroom 1 - Closet</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Doors/Locks</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>HVAC System</td><td>[ ] Good [ ] Fair [ ] Poor</td><td></td></tr>
<tr><td>Smoke Detectors</td><td>[ ] Working [ ] Not Working</td><td></td></tr>
<tr><td>Other</td><td></td><td></td></tr>
</table>
<p><strong>Tenant Signature:</strong> ___________________ <strong>Date:</strong> ___________</p>
<p><strong>Landlord Signature:</strong> ___________________ <strong>Date:</strong> ___________</p>
""".strip(),
    },
    {
        "name": "Notice to Vacate",
        "template_type": "notice_to_vacate",
        "content": """
<h1>Notice to Vacate</h1>
<p>Date: {{date}}</p>
<p>To: {{tenant_name}}</p>
<p>Property: {{property_name}}, Unit {{unit_number}}</p>
<p>Address: {{property_address}}</p>
<p>Dear {{tenant_name}},</p>
<p>This letter serves as formal notice that you are required to vacate the above-referenced premises by <strong>{{vacate_date}}</strong>.</p>
<p>{{reason}}</p>
<p>Please ensure the unit is returned in the condition outlined in your lease agreement, normal wear and tear excepted. Your security deposit of <strong>{{security_deposit}}</strong> will be handled in accordance with applicable state law.</p>
<p>If you have any questions, please contact us at {{landlord_email}} or {{landlord_phone}}.</p>
<p>Sincerely,<br>{{landlord_name}}<br>{{organization_name}}</p>
""".strip(),
    },
    {
        "name": "Rent Increase Notice",
        "template_type": "rent_increase_notice",
        "content": """
<h1>Notice of Rent Increase</h1>
<p>Date: {{date}}</p>
<p>To: {{tenant_name}}</p>
<p>Property: {{property_name}}, Unit {{unit_number}}</p>
<p>Dear {{tenant_name}},</p>
<p>This letter is to inform you that effective <strong>{{effective_date}}</strong>, the monthly rent for your unit will be adjusted from <strong>{{current_rent}}</strong> to <strong>{{new_rent}}</strong>.</p>
<p>This represents a change of {{change_amount}} ({{change_percent}}%).</p>
<p>{{additional_notes}}</p>
<p>All other terms of your lease agreement remain unchanged. If you have any questions or concerns, please do not hesitate to contact us.</p>
<p>Sincerely,<br>{{landlord_name}}<br>{{organization_name}}</p>
""".strip(),
    },
    {
        "name": "Late Rent Notice",
        "template_type": "late_rent_notice",
        "content": """
<h1>Late Rent Notice</h1>
<p>Date: {{date}}</p>
<p>To: {{tenant_name}}</p>
<p>Property: {{property_name}}, Unit {{unit_number}}</p>
<p>Dear {{tenant_name}},</p>
<p>Our records indicate your rent payment of <strong>{{current_rent}}</strong> due on <strong>{{due_date}}</strong> has not been received.</p>
<p>Current amount due: <strong>{{amount_due}}</strong></p>
<p>Late fees to date: <strong>{{late_fee_amount}}</strong></p>
<p>Please submit payment by <strong>{{pay_by_date}}</strong> to avoid further action.</p>
<p>If payment has already been made, please disregard this notice and contact us with confirmation.</p>
<p>Sincerely,<br>{{landlord_name}}<br>{{organization_name}}</p>
""".strip(),
    },
    {
        "name": "Lease Violation Notice",
        "template_type": "lease_violation_notice",
        "content": """
<h1>Lease Violation Notice</h1>
<p>Date: {{date}}</p>
<p>To: {{tenant_name}}</p>
<p>Property: {{property_name}}, Unit {{unit_number}}</p>
<p>Dear {{tenant_name}},</p>
<p>This letter serves as notice that the following lease violation has been observed:</p>
<p><strong>{{violation_details}}</strong></p>
<p>Please correct this issue by <strong>{{cure_date}}</strong> to remain in compliance with your lease agreement.</p>
<p>Failure to cure may result in additional enforcement actions as permitted by law.</p>
<p>Sincerely,<br>{{landlord_name}}<br>{{organization_name}}</p>
""".strip(),
    },
    {
        "name": "Maintenance Entry Notice",
        "template_type": "maintenance_entry_notice",
        "content": """
<h1>Notice of Entry for Maintenance</h1>
<p>Date: {{date}}</p>
<p>To: {{tenant_name}}</p>
<p>Property: {{property_name}}, Unit {{unit_number}}</p>
<p>Dear {{tenant_name}},</p>
<p>This notice confirms entry to your unit on <strong>{{entry_date}}</strong> between <strong>{{entry_window}}</strong> for the following purpose:</p>
<p>{{entry_reason}}</p>
<p>Please ensure reasonable access is available. Contact us immediately with scheduling conflicts.</p>
<p>Sincerely,<br>{{landlord_name}}<br>{{organization_name}}</p>
""".strip(),
    },
    {
        "name": "Welcome Letter",
        "template_type": "welcome_letter",
        "content": """
<h1>Welcome Letter</h1>
<p>Date: {{date}}</p>
<p>Dear {{tenant_name}},</p>
<p>Welcome to {{property_name}}, Unit {{unit_number}}. We are excited to have you as a resident.</p>
<p>Your lease begins on <strong>{{lease_start_date}}</strong>. Monthly rent is <strong>{{current_rent}}</strong>, due on the <strong>{{rent_due_day}}</strong> of each month.</p>
<p>For maintenance requests, please use the tenant portal or contact us directly at {{landlord_email}}.</p>
<p>We look forward to serving you.</p>
<p>Sincerely,<br>{{landlord_name}}<br>{{organization_name}}</p>
""".strip(),
    },
    {
        "name": "Security Deposit Return Letter",
        "template_type": "security_deposit_return",
        "content": """
<h1>Security Deposit Return Letter</h1>
<p>Date: {{date}}</p>
<p>To: {{tenant_name}}</p>
<p>Former Property: {{property_name}}, Unit {{unit_number}}</p>
<p>Dear {{tenant_name}},</p>
<p>This letter confirms the disposition of your security deposit.</p>
<p>Original deposit: <strong>{{security_deposit}}</strong></p>
<p>Deductions: <strong>{{deductions}}</strong></p>
<p>Amount returned: <strong>{{deposit_return_amount}}</strong></p>
<p>Notes: {{deposit_notes}}</p>
<p>Thank you for your tenancy.</p>
<p>Sincerely,<br>{{landlord_name}}<br>{{organization_name}}</p>
""".strip(),
    },
    {
        "name": "Pet Agreement Addendum",
        "template_type": "pet_agreement",
        "content": """
<h1>Pet Agreement Addendum</h1>
<p>Date: {{date}}</p>
<p>Tenant: {{tenant_name}}</p>
<p>Property: {{property_name}}, Unit {{unit_number}}</p>
<p>Approved pet type/breed: {{pet_type}}</p>
<p>Pet name: {{pet_name}}</p>
<p>Weight: {{pet_weight}}</p>
<p>Pet deposit/fee: {{pet_fee}}</p>
<p>The tenant agrees to comply with all pet policies in the lease. Tenant is responsible for damages and nuisance caused by the pet.</p>
<p><strong>Tenant Signature:</strong> ___________________ <strong>Date:</strong> ___________</p>
<p><strong>Landlord Signature:</strong> ___________________ <strong>Date:</strong> ___________</p>
""".strip(),
    },
    {
        "name": "Custom Template",
        "template_type": "custom",
        "content": """
<h1>{{document_title}}</h1>
<p>Date: {{date}}</p>
<p>To: {{tenant_name}}</p>
<p>Property: {{property_name}}, Unit {{unit_number}}</p>
<p>{{body_text}}</p>
<p>Sincerely,<br>{{landlord_name}}<br>{{organization_name}}</p>
""".strip(),
    },
]


def extract_template_placeholders(content):
    if not content:
        return []
    placeholders = []
    for match in _PLACEHOLDER_PATTERN.finditer(content):
        key = (match.group(1) or "").strip()
        if key and key not in placeholders:
            placeholders.append(key)
    return placeholders


def render_document_template_content(template_content, context):
    values = {str(key): "" if value is None else str(value) for key, value in (context or {}).items()}

    def _replace(match):
        key = (match.group(1) or "").strip()
        return values.get(key, "")

    return _PLACEHOLDER_PATTERN.sub(_replace, template_content or "")


class _TemplateHtmlToBlocksParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks = []
        self._text_parts = []
        self._current_text_tag = None
        self._in_table = False
        self._table_rows = []
        self._current_row = None
        self._in_cell = False
        self._current_cell_is_header = False
        self._current_cell_parts = []

    @staticmethod
    def _normalize_text(value):
        normalized = html_unescape(value or "")
        normalized = normalized.replace("\xa0", " ")
        normalized = re.sub(r"\s+", " ", normalized).strip()
        return normalized

    def _flush_text_block(self):
        text = self._normalize_text("".join(self._text_parts))
        if not text:
            self._text_parts = []
            return

        tag = self._current_text_tag or "p"
        if tag == "li":
            text = f"- {text}"
        block_type = tag if tag in {"h1", "h2", "h3"} else "p"
        self.blocks.append({"type": block_type, "text": text})
        self._text_parts = []
        self._current_text_tag = None

    def handle_starttag(self, tag, attrs):
        normalized = tag.lower()
        if normalized in {"h1", "h2", "h3", "p", "li"}:
            self._flush_text_block()
            self._current_text_tag = normalized
            return

        if normalized == "br":
            if self._in_table and self._in_cell:
                self._current_cell_parts.append(" ")
            else:
                self._text_parts.append(" ")
            return

        if normalized == "table":
            self._flush_text_block()
            self._in_table = True
            self._table_rows = []
            self._current_row = None
            return

        if normalized == "tr" and self._in_table:
            self._current_row = []
            return

        if normalized in {"td", "th"} and self._in_table:
            self._in_cell = True
            self._current_cell_is_header = normalized == "th"
            self._current_cell_parts = []

    def handle_endtag(self, tag):
        normalized = tag.lower()
        if normalized in {"h1", "h2", "h3", "p", "li"}:
            self._flush_text_block()
            return

        if normalized in {"td", "th"} and self._in_table and self._in_cell:
            cell_text = self._normalize_text("".join(self._current_cell_parts))
            if self._current_row is not None:
                self._current_row.append(
                    {
                        "text": cell_text,
                        "is_header": self._current_cell_is_header,
                    }
                )
            self._in_cell = False
            self._current_cell_is_header = False
            self._current_cell_parts = []
            return

        if normalized == "tr" and self._in_table:
            if self._current_row:
                self._table_rows.append(self._current_row)
            self._current_row = None
            return

        if normalized == "table" and self._in_table:
            if self._table_rows:
                self.blocks.append({"type": "table", "rows": self._table_rows})
            self._in_table = False
            self._table_rows = []
            self._current_row = None

    def handle_data(self, data):
        if self._in_table and self._in_cell:
            self._current_cell_parts.append(data)
        else:
            self._text_parts.append(data)

    def close(self):
        self._flush_text_block()
        return super().close()


def render_template_html_to_pdf(html_content, title="Document"):
    parser = _TemplateHtmlToBlocksParser()
    parser.feed(html_content or "")
    parser.close()

    styles = getSampleStyleSheet()
    heading = ParagraphStyle(
        "template_heading",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=18,
        leading=22,
        textColor=colors.HexColor("#111827"),
        spaceAfter=8,
    )
    subheading = ParagraphStyle(
        "template_subheading",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=14,
        leading=18,
        textColor=colors.HexColor("#111827"),
        spaceAfter=6,
    )
    body = ParagraphStyle(
        "template_body",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=10.5,
        leading=14,
        textColor=colors.HexColor("#1f2937"),
        spaceAfter=5,
    )

    output = io.BytesIO()
    doc = SimpleDocTemplate(
        output,
        pagesize=letter,
        leftMargin=0.7 * inch,
        rightMargin=0.7 * inch,
        topMargin=0.7 * inch,
        bottomMargin=0.7 * inch,
    )
    story = []

    if title:
        story.append(Paragraph(xml_escape(str(title)), heading))
        story.append(Spacer(1, 0.03 * inch))

    for block in parser.blocks:
        block_type = block.get("type")
        if block_type == "table":
            rows = block.get("rows") or []
            if not rows:
                continue

            col_count = max((len(row) for row in rows), default=0)
            if col_count <= 0:
                continue

            data = []
            for row in rows:
                normalized = [cell.get("text", "") for cell in row]
                if len(normalized) < col_count:
                    normalized.extend([""] * (col_count - len(normalized)))
                data.append(normalized)

            table = Table(data, repeatRows=1, hAlign="LEFT")
            table_style = [
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#d1d5db")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
            first_row = rows[0]
            if first_row and any(cell.get("is_header") for cell in first_row):
                table_style.extend(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f3f4f6")),
                        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ]
                )
            table.setStyle(TableStyle(table_style))
            story.append(table)
            story.append(Spacer(1, 0.1 * inch))
            continue

        text = (block.get("text") or "").strip()
        if not text:
            continue

        style = body
        if block_type == "h1":
            style = heading
        elif block_type in {"h2", "h3"}:
            style = subheading

        story.append(Paragraph(xml_escape(text), style))

    if not story:
        story.append(Paragraph("Document", body))

    doc.build(story)
    return output.getvalue()


def seed_default_templates(organization):
    if not organization:
        return []

    created_ids = []
    for template in DEFAULT_DOCUMENT_TEMPLATES:
        template_type = template.get("template_type")
        if DocumentTemplate.objects.filter(
            organization=organization,
            template_type=template_type,
            is_default=True,
        ).exists():
            continue

        created = DocumentTemplate.objects.create(
            organization=organization,
            name=template.get("name", "Template"),
            template_type=template_type or DocumentTemplate.TYPE_CUSTOM,
            content=template.get("content", ""),
            is_default=True,
        )
        created_ids.append(created.id)

    return created_ids


def seed_chart_of_accounts(organization):
    if not organization:
        return []

    def _normalize_chart_category_type(account_type):
        return (
            AccountingCategory.TYPE_INCOME
            if account_type == AccountingCategory.ACCOUNT_TYPE_REVENUE
            else AccountingCategory.TYPE_EXPENSE
        )

    chart_definition = [
        {
            "account_code": "1000",
            "name": "Assets",
            "account_type": AccountingCategory.ACCOUNT_TYPE_ASSET,
            "normal_balance": AccountingCategory.NORMAL_BALANCE_DEBIT,
            "is_header": True,
            "children": [
                {"account_code": "1010", "name": "Cash on Hand", "account_type": AccountingCategory.ACCOUNT_TYPE_ASSET},
                {"account_code": "1020", "name": "Cash in Bank", "account_type": AccountingCategory.ACCOUNT_TYPE_ASSET},
                {"account_code": "1100", "name": "Accounts Receivable", "account_type": AccountingCategory.ACCOUNT_TYPE_ASSET},
                {"account_code": "1200", "name": "Security Deposits Held", "account_type": AccountingCategory.ACCOUNT_TYPE_ASSET},
                {
                    "account_code": "1500",
                    "name": "Fixed Assets",
                    "account_type": AccountingCategory.ACCOUNT_TYPE_ASSET,
                    "is_header": True,
                    "children": [
                        {"account_code": "1510", "name": "Buildings", "account_type": AccountingCategory.ACCOUNT_TYPE_ASSET},
                        {"account_code": "1520", "name": "Land", "account_type": AccountingCategory.ACCOUNT_TYPE_ASSET},
                        {
                            "account_code": "1530",
                            "name": "Accumulated Depreciation",
                            "account_type": AccountingCategory.ACCOUNT_TYPE_ASSET,
                            "normal_balance": AccountingCategory.NORMAL_BALANCE_CREDIT,
                        },
                    ],
                },
            ],
        },
        {
            "account_code": "2000",
            "name": "Liabilities",
            "account_type": AccountingCategory.ACCOUNT_TYPE_LIABILITY,
            "normal_balance": AccountingCategory.NORMAL_BALANCE_CREDIT,
            "is_header": True,
            "children": [
                {"account_code": "2010", "name": "Accounts Payable", "account_type": AccountingCategory.ACCOUNT_TYPE_LIABILITY},
                {"account_code": "2100", "name": "Security Deposits Liability", "account_type": AccountingCategory.ACCOUNT_TYPE_LIABILITY},
                {"account_code": "2200", "name": "Prepaid Rent", "account_type": AccountingCategory.ACCOUNT_TYPE_LIABILITY},
                {"account_code": "2500", "name": "Mortgage Payable", "account_type": AccountingCategory.ACCOUNT_TYPE_LIABILITY},
            ],
        },
        {
            "account_code": "3000",
            "name": "Equity",
            "account_type": AccountingCategory.ACCOUNT_TYPE_EQUITY,
            "normal_balance": AccountingCategory.NORMAL_BALANCE_CREDIT,
            "is_header": True,
            "children": [
                {"account_code": "3010", "name": "Owner's Equity", "account_type": AccountingCategory.ACCOUNT_TYPE_EQUITY},
                {"account_code": "3020", "name": "Owner's Draws", "account_type": AccountingCategory.ACCOUNT_TYPE_EQUITY},
            ],
        },
        {
            "account_code": "4000",
            "name": "Revenue",
            "account_type": AccountingCategory.ACCOUNT_TYPE_REVENUE,
            "normal_balance": AccountingCategory.NORMAL_BALANCE_CREDIT,
            "is_header": True,
            "children": [
                {
                    "account_code": "4100",
                    "name": "Rental Income",
                    "account_type": AccountingCategory.ACCOUNT_TYPE_REVENUE,
                    "tax_category": "rental_income",
                },
                {
                    "account_code": "4200",
                    "name": "Late Fee Income",
                    "account_type": AccountingCategory.ACCOUNT_TYPE_REVENUE,
                    "tax_category": "other_income",
                },
                {
                    "account_code": "4210",
                    "name": "Management Fee Income",
                    "account_type": AccountingCategory.ACCOUNT_TYPE_REVENUE,
                    "tax_category": "other_income",
                },
                {
                    "account_code": "4300",
                    "name": "Application Fee Income",
                    "account_type": AccountingCategory.ACCOUNT_TYPE_REVENUE,
                    "tax_category": "other_income",
                },
                {
                    "account_code": "4900",
                    "name": "Other Income",
                    "account_type": AccountingCategory.ACCOUNT_TYPE_REVENUE,
                    "tax_category": "other_income",
                },
            ],
        },
        {
            "account_code": "5000",
            "name": "Expenses",
            "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE,
            "normal_balance": AccountingCategory.NORMAL_BALANCE_DEBIT,
            "is_header": True,
            "children": [
                {"account_code": "5100", "name": "Repairs & Maintenance", "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE, "tax_category": "repairs"},
                {"account_code": "5200", "name": "Insurance", "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE, "tax_category": "insurance"},
                {"account_code": "5300", "name": "Property Taxes", "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE, "tax_category": "taxes"},
                {"account_code": "5400", "name": "Utilities", "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE, "tax_category": "utilities"},
                {"account_code": "5500", "name": "Management Fees", "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE, "tax_category": "management_fees"},
                {"account_code": "5600", "name": "Legal & Professional", "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE, "tax_category": "legal_professional"},
                {"account_code": "5700", "name": "Advertising", "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE, "tax_category": "advertising"},
                {"account_code": "5800", "name": "Supplies", "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE, "tax_category": "supplies"},
                {"account_code": "5900", "name": "Depreciation", "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE, "tax_category": "depreciation"},
                {"account_code": "5950", "name": "Mortgage Interest", "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE, "tax_category": "mortgage_interest"},
                {"account_code": "5990", "name": "Other Expenses", "account_type": AccountingCategory.ACCOUNT_TYPE_EXPENSE, "tax_category": "other_expense"},
            ],
        },
    ]

    account_map = {}
    parent_links = []

    def _normalize_account_fields(payload):
        code = str(payload.get("account_code", "")).strip()
        if not code:
            return None

        pnl_defaults = AccountingCategory.default_pnl_mapping(
            account_type=payload["account_type"],
            account_code=code,
            account_name=payload["name"],
        )

        return {
            "organization": organization,
            "name": payload["name"],
            "account_code": code,
            "account_type": payload["account_type"],
            "normal_balance": payload.get(
                "normal_balance", AccountingCategory.NORMAL_BALANCE_DEBIT
            ),
            "is_header": payload.get("is_header", False),
            "is_system": True,
            "is_active": True,
            "tax_deductible": False,
            "tax_category": payload.get("tax_category", ""),
            "pnl_section": payload.get("pnl_section", pnl_defaults["pnl_section"]),
            "pnl_sort_order": payload.get("pnl_sort_order", pnl_defaults["pnl_sort_order"]),
            "include_in_noi": payload.get("include_in_noi", pnl_defaults["include_in_noi"]),
            "description": "Default chart account",
            "category_type": _normalize_chart_category_type(payload["account_type"]),
        }

    def _ensure_account(payload):
        fields = _normalize_account_fields(payload)
        if not fields:
            return None
        code = fields["account_code"]

        account = AccountingCategory.objects.filter(
            organization=organization,
            account_code=code,
        ).order_by("id").first()
        if not account:
            account = AccountingCategory.objects.filter(
                organization=organization,
                name=fields["name"],
            ).filter(
                Q(account_code__isnull=True) | Q(account_code="")
            ).order_by("id").first()
            if not account:
                account = AccountingCategory.objects.create(**fields)

        changed = False
        for key, value in fields.items():
            if getattr(account, key) != value:
                setattr(account, key, value)
                changed = True

        if changed:
            account.save(update_fields=list(fields.keys()))

        account_map[code] = account
        return account

    for entry in chart_definition:
        def _walk(entry_payload, parent_code=None):
            payload = dict(entry_payload)
            account = _ensure_account(payload)
            if account is None:
                return
            account_code = str(payload["account_code"]).strip()
            parent_links.append((account_code, parent_code))
            children = payload.get("children", [])
            for child in children:
                _walk(child, parent_code=account_code)
        _walk(entry)

    for child_code, parent_code in parent_links:
        if not child_code:
            continue
        account = account_map.get(child_code)
        if not account:
            continue
        if parent_code:
            parent = account_map.get(parent_code)
            if parent and account.parent_account_id != parent.id:
                account.parent_account = parent
                account.save(update_fields=["parent_account"])
        elif account.parent_account_id is not None:
            account.parent_account = None
            account.save(update_fields=["parent_account"])

    return list(
        AccountingCategory.objects.filter(organization=organization).values_list(
            "account_code",
            flat=True,
        )
    )


def apply_classification_rules(organization, imported_transactions_queryset):
    if not organization:
        return 0, []

    rules = ClassificationRule.objects.filter(
        organization=organization,
        is_active=True,
    ).order_by("-priority", "match_value")
    if not rules.exists():
        return 0, []

    queryset = imported_transactions_queryset.filter(
        organization=organization,
        status=ImportedTransaction.STATUS_PENDING,
        category__isnull=True,
    )
    if not queryset.exists():
        return 0, []

    auto_classified_count = 0
    auto_classified_ids = []

    for transaction in queryset:
        description = (transaction.description or "").strip().lower()
        reference = (transaction.reference or "").strip().lower()
        if not description and not reference:
            continue

        for rule in rules:
            if rule.match_field == ClassificationRule.MATCH_FIELD_REFERENCE:
                target = reference
            else:
                target = description

            if not target:
                continue

            needle = (rule.match_value or "").strip().lower()
            if not needle:
                continue

            if rule.match_type == ClassificationRule.MATCH_TYPE_STARTS_WITH:
                matched = target.startswith(needle)
            elif rule.match_type == ClassificationRule.MATCH_TYPE_EXACT:
                matched = target == needle
            else:
                matched = needle in target

            if matched:
                transaction.category = rule.category
                if rule.property_link_id:
                    transaction.property_link = rule.property_link
                transaction.save(update_fields=["category", "property_link"])
                auto_classified_ids.append(transaction.id)
                auto_classified_count += 1
                break

    return auto_classified_count, auto_classified_ids


def auto_match_reconciliation(reconciliation):
    if not reconciliation:
        return 0

    organization = reconciliation.organization
    if not organization:
        return 0

    if not reconciliation.account_id:
        return 0

    bank_account = reconciliation.account

    matched_import_ids = set(
        ReconciliationMatch.objects.exclude(imported_transaction_id__isnull=True)
        .values_list("imported_transaction_id", flat=True)
    )
    matched_line_ids = set(
        ReconciliationMatch.objects.exclude(journal_entry_line_id__isnull=True)
        .values_list("journal_entry_line_id", flat=True)
    )

    bank_transactions = list(
        ImportedTransaction.objects.filter(
            organization=organization,
            status=ImportedTransaction.STATUS_BOOKED,
            journal_entry__lines__account=bank_account,
            date__gte=reconciliation.start_date,
            date__lte=reconciliation.end_date,
        )
        .exclude(id__in=matched_import_ids)
        .select_related("journal_entry")
        .order_by("date", "id")
        .distinct()
    )

    if not bank_transactions:
        return 0

    book_lines = list(
        JournalEntryLine.objects.filter(
            organization=organization,
            account=bank_account,
            journal_entry__status=JournalEntry.STATUS_POSTED,
            journal_entry__entry_date__gte=reconciliation.start_date,
            journal_entry__entry_date__lte=reconciliation.end_date,
        )
        .exclude(id__in=matched_line_ids)
        .select_related("journal_entry", "account")
        .order_by("journal_entry__entry_date", "id")
    )

    unmatched_lines = []
    for line in book_lines:
        unmatched_lines.append(
            {
                "line": line,
                "entry_date": line.journal_entry.entry_date,
                "amount": _bank_line_effect(line),
            }
        )
    matched_count = 0

    for transaction in bank_transactions:
        txn_amount = transaction.amount
        txn_date = transaction.date
        best_index = None
        best_score = None

        for index, entry in enumerate(unmatched_lines):
            if entry["amount"] != txn_amount:
                continue

            day_diff = abs((entry["entry_date"] - txn_date).days)
            if day_diff > 3:
                continue

            score = (
                day_diff,
                entry["entry_date"],
                entry["line"].journal_entry_id,
                entry["line"].id,
            )
            if best_score is None or score < best_score:
                best_index = index
                best_score = score

        if best_index is None:
            continue

        matched_entry = unmatched_lines.pop(best_index)
        matched_line = matched_entry["line"]
        match = ReconciliationMatch.objects.create(
            reconciliation=reconciliation,
            imported_transaction=transaction,
            journal_entry_line=matched_line,
            match_type=ReconciliationMatch.MATCH_TYPE_AUTO,
        )
        transaction.status = ImportedTransaction.STATUS_MATCHED
        transaction.save(update_fields=["status"])
        matched_count += 1

    return matched_count


def _bank_line_effect(line):
    if line.account.normal_balance == AccountingCategory.NORMAL_BALANCE_CREDIT:
        return line.credit_amount - line.debit_amount
    return line.debit_amount - line.credit_amount




