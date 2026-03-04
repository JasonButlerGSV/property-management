from datetime import date
from decimal import Decimal
from io import BytesIO
import logging

from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from rest_framework.permissions import IsAuthenticated

from .permissions import CanAccessAccounting, IsLandlordOrOwner
from .mixins import resolve_request_organization
from .accounting_views import (
    _build_balance_sheet_report_data,
    _build_general_ledger_report_data,
    _build_owner_statement_queryset,
    _build_pnl_report_data,
    _build_rent_roll_report_data,
    _build_tax_report_data,
    _build_trial_balance_report_data,
    _coerce_int,
    _parse_date_value,
    EnterpriseAccountingRequiredMixin,
)


logger = logging.getLogger(__name__)



def _format_currency(value):
    try:
        amount = Decimal(str(value))
    except Exception:
        return "$0.00"

    if amount >= 0:
        return f"${amount:,.2f}"
    return f"-${abs(amount):,.2f}"


def _to_report_date(value):
    if not value:
        return ""
    if hasattr(value, "strftime"):
        return value.strftime("%b %d, %Y")
    return str(value)


def _is_numeric_header(text):
    return any(
        token in str(text or "").lower()
        for token in ("amount", "debit", "credit", "balance", "income", "expense", "collected", "outstanding", "expected", "net")
    )


def _normalize_rows(rows, headers):
    header_count = max(1, len(headers))
    normalized = []
    row_kinds = []

    def _normalize_row(row, row_kind="data"):
        kind = row_kind
        values = []

        if isinstance(row, dict):
            kind = row.get("kind", kind)
            if kind == "section":
                values = [row.get("label", "")]
            elif kind == "blank":
                values = []
            else:
                values = list(row.get("values", []))
        else:
            values = list(row)

        if kind == "section":
            values = [values[0] if values else ""] + ["" for _ in range(header_count - 1)]

        cells = []
        for value in values[:header_count]:
            if value is None:
                cells.append("")
            elif isinstance(value, (int, float, Decimal)):
                cells.append(_format_currency(value))
            else:
                cells.append(_to_report_date(value) if hasattr(value, "strftime") else str(value))

        while len(cells) < header_count:
            cells.append("")

        normalized.append(cells)
        row_kinds.append(kind)

    for row in rows:
        _normalize_row(row, "data")

    return normalized, row_kinds, header_count


def _table_style(command, start_col, start_row, end_col, end_row, *args):
    return (command, (start_col, start_row), (end_col, end_row), *args)


def build_report_pdf(
    title,
    subtitle,
    headers,
    rows,
    summary_rows=None,
    filename="report.pdf",
    organization_name=None,
):
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
    )

    styles = getSampleStyleSheet()
    heading_style = ParagraphStyle(
        "OnyxReportHeading",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=10,
        textColor=colors.HexColor("#4b5563"),
    )
    title_style = ParagraphStyle(
        "OnyxReportTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=16,
    )
    body_style = ParagraphStyle(
        "OnyxReportSub",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=10,
        textColor=colors.HexColor("#6b7280"),
        leading=14,
    )

    table_rows = [list(headers)]
    row_kinds = []

    body_rows, body_kinds, header_count = _normalize_rows(rows, headers)
    table_rows.extend(body_rows)
    row_kinds.extend(body_kinds)

    if summary_rows:
        summary_rows_formatted, summary_kinds, _ = _normalize_rows(summary_rows, headers)
        for index, row in enumerate(summary_rows_formatted):
            kind = summary_kinds[index]
            if kind == "summary":
                row[0] = f"{row[0]}"
            table_rows.append(row)
            row_kinds.append(kind)

    if len(table_rows) == 1:
        table_rows.append(["No data available"] + ["" for _ in range(header_count - 1)])
        row_kinds.append("section")

    table_style = [
        _table_style("FONTNAME", 0, 0, -1, 0, "Helvetica-Bold"),
        _table_style("BACKGROUND", 0, 0, -1, 0, colors.HexColor("#f3f4f6")),
        _table_style("TEXTCOLOR", 0, 0, -1, 0, colors.HexColor("#111827")),
        _table_style("ALIGN", 0, 0, -1, 0, "LEFT"),
        _table_style("FONTSIZE", 0, 0, -1, -1, 9),
        _table_style("LEFTPADDING", 0, 0, -1, -1, 6),
        _table_style("RIGHTPADDING", 0, 0, -1, -1, 6),
        _table_style("TOPPADDING", 0, 0, -1, -1, 4),
        _table_style("BOTTOMPADDING", 0, 0, -1, -1, 4),
        _table_style("GRID", 0, 0, -1, -1, 0.25, colors.HexColor("#d1d5db")),
        _table_style("ROWBACKGROUNDS", 0, 1, -1, -1, [colors.whitesmoke, colors.HexColor("#fbfdff")]),
    ]

    for row_number, kind in enumerate(row_kinds, start=1):
        if kind == "section":
            table_style.extend(
                [
                    _table_style("FONTNAME", 0, row_number, -1, row_number, "Helvetica-Bold"),
                    _table_style("BACKGROUND", 0, row_number, -1, row_number, colors.HexColor("#eef2ff")),
                    _table_style("SPAN", 0, row_number, header_count - 1, row_number),
                    _table_style("ALIGN", 0, row_number, -1, row_number, "LEFT"),
                ]
            )
        if kind == "summary":
            table_style.extend(
                [
                    _table_style("FONTNAME", 0, row_number, -1, row_number, "Helvetica-Bold"),
                    _table_style("BACKGROUND", 0, row_number, -1, row_number, colors.HexColor("#f9fafb")),
                ]
            )

    for col in range(header_count):
        if _is_numeric_header(headers[col] if col < len(headers) else ""):
            table_style.append(_table_style("ALIGN", col, 1, col, -1, "RIGHT"))

    for col in range(header_count):
        table_style.append(_table_style("LEFTPADDING", col, 1, col, -1, 8))
        table_style.append(_table_style("RIGHTPADDING", col, 1, col, -1, 8))

    table = Table(table_rows)
    table.setStyle(TableStyle(table_style))

    generated_at = timezone.now().strftime("%b %d, %Y %I:%M %p")

    elements = [
        Paragraph("Onyx PM", heading_style),
        Paragraph(title, title_style),
        Paragraph(str(organization_name or "Organization"), body_style),
        Paragraph(subtitle or "", body_style),
        Spacer(1, 0.15 * inch),
        table,
        Spacer(1, 0.2 * inch),
        Paragraph(f"Generated by Onyx PM - {generated_at}", body_style),
    ]

    def on_page(canvas, document):
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#6b7280"))
        canvas.drawString(inch, 0.4 * inch, f"Generated by Onyx PM - {generated_at}")
        canvas.drawRightString(
            letter[0] - inch,
            0.4 * inch,
            f"Page {document.page}",
        )
        canvas.restoreState()

    doc.build(elements, onFirstPage=on_page, onLaterPages=on_page)
    buffer.seek(0)
    response = HttpResponse(buffer.getvalue(), content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    return response


def _build_pdf_response(report_name, filter_context=None, **pdf_kwargs):
    try:
        return build_report_pdf(**pdf_kwargs)
    except Exception:
        logger.exception(
            "Accounting PDF export failed for report=%s filters=%s",
            report_name,
            filter_context or {},
        )
        return Response(
            {"detail": "Unable to export PDF report."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )


class PnLPDFView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        property_id = _coerce_int(request.query_params.get("property_id"))
        date_from = _parse_date_value(request.query_params.get("date_from")) or date(
            timezone.now().year,
            1,
            1,
        )
        date_to = _parse_date_value(request.query_params.get("date_to")) or timezone.now().date()

        payload = _build_pnl_report_data(
            organization=organization,
            property_id=property_id,
            date_from=date_from,
            date_to=date_to,
        )

        rows = []
        statement = payload.get("statement") or {}
        statement_sections = statement.get("sections") or []
        statement_totals = statement.get("totals") or {}
        if statement_sections:
            for section in statement_sections:
                section_key = section.get("section")
                section_label = section.get("label") or "Section"
                rows.append({"kind": "section", "label": section_label})
                for line in section.get("rows", []):
                    code = str(line.get("account_code") or "").strip()
                    name = line.get("account_name") or "Uncategorized"
                    account_label = f"{code} - {name}" if code else name
                    rows.append(
                        {
                            "kind": "data",
                            "values": [account_label, Decimal(str(line.get("amount_display", 0)))],
                        }
                    )
                rows.append(
                    {
                        "kind": "summary",
                        "values": [f"Total {section_label}", Decimal(str(section.get("subtotal_display", 0)))],
                    }
                )
                if section_key == "operating_expense":
                    rows.append(
                        {
                            "kind": "summary",
                            "values": [
                                "Net Operating Income",
                                Decimal(str(statement_totals.get("noi", 0))),
                            ],
                        }
                    )
                rows.append({"kind": "blank", "values": []})
            rows.append({"kind": "section", "label": "Net Income"})
            rows.append(
                {
                    "kind": "summary",
                    "values": [
                        "Net Income",
                        Decimal(str(statement_totals.get("net_income", payload.get("net_income", 0)))),
                    ],
                }
            )
        else:
            total_revenue = sum((Decimal(str(item["total"])) for item in payload.get("income", [])), Decimal("0.00"))
            total_expenses = sum((Decimal(str(item["total"])) for item in payload.get("expenses", [])), Decimal("0.00"))
            rows.append({"kind": "section", "label": "Revenue"})
            for row in payload.get("income", []):
                rows.append({"kind": "data", "values": [row.get("category"), row.get("total")]})
            rows.append({"kind": "summary", "values": ["Total Revenue", total_revenue]})

            rows.append({"kind": "section", "label": "Expenses"})
            for row in payload.get("expenses", []):
                rows.append({"kind": "data", "values": [row.get("category"), row.get("total")]})
            rows.append({"kind": "summary", "values": ["Total Expenses", total_expenses]})

            rows.append({"kind": "section", "label": "Net Income"})
            rows.append({"kind": "summary", "values": ["Net Income", payload.get("net_income", Decimal("0.00"))]})

        response = _build_pdf_response(
            report_name="pnl",
            filter_context={
                "property_id": property_id,
                "date_from": str(date_from),
                "date_to": str(date_to),
            },
            title="Profit & Loss Statement",
            subtitle=f"{_to_report_date(date_from)} - {_to_report_date(date_to)}",
            headers=["Account", "Amount"],
            rows=rows,
            filename="profit-and-loss.pdf",
            organization_name=getattr(organization, "name", "Organization"),
        )
        return response


class BalanceSheetPDFView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        property_id = _coerce_int(request.query_params.get("property_id"))
        as_of = _parse_date_value(request.query_params.get("as_of")) or timezone.now().date()

        payload = _build_balance_sheet_report_data(
            organization=organization,
            property_id=property_id,
            as_of=as_of,
        )
        rows = []
        rows.append({"kind": "section", "label": "Assets"})
        for account in payload.get("assets", []):
            rows.append({"kind": "data", "values": [account.get("name"), account.get("balance")]})
        rows.append({"kind": "summary", "values": ["Total Assets", payload.get("totals", {}).get("total_assets", 0)]})

        rows.append({"kind": "section", "label": "Liabilities"})
        for account in payload.get("liabilities", []):
            rows.append({"kind": "data", "values": [account.get("name"), account.get("balance")]})
        rows.append({"kind": "summary", "values": ["Total Liabilities", payload.get("totals", {}).get("total_liabilities", 0)]})

        rows.append({"kind": "section", "label": "Equity"})
        for account in payload.get("equity", []):
            rows.append({"kind": "data", "values": [account.get("name"), account.get("balance")]})
        total_liabilities_equity = Decimal(str(payload.get("totals", {}).get("total_liabilities", 0))) + Decimal(
            str(payload.get("totals", {}).get("total_equity", 0)
        ))
        rows.append({"kind": "summary", "values": ["Total Liabilities + Equity", total_liabilities_equity]})

        response = _build_pdf_response(
            report_name="balance_sheet",
            filter_context={
                "property_id": property_id,
                "as_of": str(as_of),
            },
            title="Balance Sheet",
            subtitle=f"As of {_to_report_date(as_of)}",
            headers=["Account", "Balance"],
            rows=rows,
            filename="balance-sheet.pdf",
            organization_name=getattr(organization, "name", "Organization"),
        )
        return response


class TrialBalancePDFView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        as_of = _parse_date_value(request.query_params.get("as_of")) or timezone.now().date()
        property_id = _coerce_int(request.query_params.get("property_id"))

        payload = _build_trial_balance_report_data(
            organization=organization,
            as_of=as_of,
            property_id=property_id,
        )

        rows = []
        for row in payload.get("rows", []):
            rows.append(
                {
                    "kind": "data",
                    "values": [
                        row.get("account_name"),
                        Decimal(str(row.get("debit_total", 0))),
                        Decimal(str(row.get("credit_total", 0))),
                        Decimal(str(row.get("net_balance", 0))),
                    ],
                }
            )

        totals = payload.get("totals", {})
        rows.append(
            {
                "kind": "summary",
                "values": [
                    "Totals",
                    Decimal(str(totals.get("total_debit", 0))),
                    Decimal(str(totals.get("total_credit", 0))),
                    Decimal(str(totals.get("total_debit", 0))) - Decimal(str(totals.get("total_credit", 0))),
                ],
            }
        )

        response = _build_pdf_response(
            report_name="trial_balance",
            filter_context={
                "property_id": property_id,
                "as_of": str(as_of),
            },
            title="Trial Balance",
            subtitle=f"As of {_to_report_date(as_of)}",
            headers=["Account", "Debit", "Credit", "Net Balance"],
            rows=rows,
            filename="trial-balance.pdf",
            organization_name=getattr(organization, "name", "Organization"),
        )
        return response


class GeneralLedgerPDFView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        account_id = _coerce_int(request.query_params.get("account_id"))
        property_id = _coerce_int(request.query_params.get("property_id"))
        date_from = _parse_date_value(request.query_params.get("date_from"))
        date_to = _parse_date_value(request.query_params.get("date_to"))

        payload = _build_general_ledger_report_data(
            organization=organization,
            property_id=property_id,
            date_from=date_from,
            date_to=date_to,
            account_id=account_id,
        )

        if account_id and payload is None:
            return Response({"detail": "Account not found."}, status=status.HTTP_404_NOT_FOUND)

        rows = []
        sections = []
        if payload and payload.get("account"):
            sections = [payload]
        else:
            sections = payload.get("rows", []) if isinstance(payload, dict) else []

        for section in sections:
            account = section.get("account", {}) if isinstance(section, dict) else {}
            label = account.get("name") or "Account"
            code = account.get("account_code")
            section_label = f"{code} - {label}" if code else label
            rows.append({"kind": "section", "label": section_label})

            for line in section.get("rows", []):
                rows.append(
                    {
                        "kind": "data",
                        "values": [
                            line.get("entry_date"),
                            line.get("memo") or "-",
                            Decimal(str(line.get("debit_amount", 0))),
                            Decimal(str(line.get("credit_amount", 0))),
                        ],
                    }
                )
            rows.append({"kind": "summary", "values": ["Ending Balance", Decimal(str(section.get("ending_balance", 0)))]})

        response = _build_pdf_response(
            report_name="general_ledger",
            filter_context={
                "property_id": property_id,
                "account_id": account_id,
                "date_from": str(date_from) if date_from else None,
                "date_to": str(date_to) if date_to else None,
            },
            title="General Ledger",
            subtitle="Date and transaction summary by account",
            headers=["Date", "Memo", "Debit", "Credit"],
            rows=rows,
            filename="general-ledger.pdf",
            organization_name=getattr(organization, "name", "Organization"),
        )
        return response


class RentRollPDFView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        payload = _build_rent_roll_report_data(
            organization=organization,
            property_id=request.query_params.get("property_id"),
        )

        rows = []
        for row in payload.get("rows", []):
            rows.append(
                {
                    "kind": "data",
                    "values": [
                        row.get("property_name"),
                        row.get("unit_number"),
                        row.get("tenant_name"),
                        Decimal(str(row.get("monthly_rent", 0))),
                        row.get("last_payment_date") or row.get("last_payment") or "No payments",
                        Decimal(str(row.get("balance_due", 0))),
                        row.get("status", ""),
                    ],
                }
            )

        summary = payload.get("summary", {})
        rows.append({"kind": "summary", "values": ["Total Expected", Decimal(str(summary.get("total_expected_rent", 0)))]})
        rows.append({"kind": "summary", "values": ["Total Collected", Decimal(str(summary.get("total_collected", 0)))]})
        rows.append({"kind": "summary", "values": ["Total Outstanding", Decimal(str(summary.get("total_outstanding", 0)))]})

        response = _build_pdf_response(
            report_name="rent_roll",
            filter_context={
                "property_id": request.query_params.get("property_id"),
            },
            title="Rent Roll",
            subtitle="Per-lease rent status",
            headers=["Property", "Unit", "Tenant", "Monthly Rent", "Last Payment", "Balance Due", "Status"],
            rows=rows,
            filename="rent-roll.pdf",
            organization_name=getattr(organization, "name", "Organization"),
        )
        return response


class TaxSummaryPDFView(EnterpriseAccountingRequiredMixin, APIView):
    permission_classes = [CanAccessAccounting]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        try:
            year = int(request.query_params.get("year") or timezone.now().year)
        except ValueError:
            year = timezone.now().year

        property_id = _coerce_int(request.query_params.get("property_id"))
        payload = _build_tax_report_data(
            organization=organization,
            year=year,
            property_id=property_id,
        )

        rows = []
        for row in payload.get("expenses_by_category", []):
            rows.append({"kind": "data", "values": [row.get("category"), Decimal(str(row.get("total", 0)))]})

        rows.append({"kind": "summary", "values": ["Total Deductible", Decimal(str(payload.get("total_deductible", 0)))]})
        rows.append({"kind": "summary", "values": ["Total Expenses", Decimal(str(payload.get("total_expenses", 0)))]})

        response = _build_pdf_response(
            report_name="tax_summary",
            filter_context={
                "property_id": property_id,
                "year": year,
            },
            title="Tax Summary",
            subtitle=f"Year {payload.get('year', year)}",
            headers=["Tax Category", "Amount"],
            rows=rows,
            filename="tax-summary.pdf",
            organization_name=getattr(organization, "name", "Organization"),
        )
        return response


class OwnerStatementPDFView(APIView):
    permission_classes = [IsAuthenticated, IsLandlordOrOwner]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response({"detail": "No organization assigned."}, status=status.HTTP_404_NOT_FOUND)

        property_id = _coerce_int(request.query_params.get("property_id"))
        date_from = _parse_date_value(request.query_params.get("date_from"))
        date_to = _parse_date_value(request.query_params.get("date_to"))
        queryset = _build_owner_statement_queryset(
            organization=organization,
            property_id=property_id,
            date_from=date_from,
            date_to=date_to,
        )

        rows = []
        for statement in queryset:
            rows.append(
                {
                    "kind": "data",
                    "values": [
                        statement.property.name if getattr(statement, "property", None) else "",
                        Decimal(str(statement.total_income or 0)),
                        Decimal(str(statement.total_expenses or 0)),
                        Decimal(str(statement.net_income or (statement.total_income - statement.total_expenses or 0))),
                    ],
                }
            )

        response = _build_pdf_response(
            report_name="owner_statements",
            filter_context={
                "property_id": property_id,
                "date_from": str(date_from) if date_from else None,
                "date_to": str(date_to) if date_to else None,
            },
            title="Owner Statements",
            subtitle="Property income statements",
            headers=["Property", "Income", "Expenses", "Net"],
            rows=rows,
            filename="owner-statements.pdf",
            organization_name=getattr(organization, "name", "Organization"),
        )
        return response
