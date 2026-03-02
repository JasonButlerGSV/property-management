from __future__ import annotations

from collections import Counter

"""Official skill manifest used as the single source of truth for policy metadata.

Canonical key naming policy:
- New keys should use ``<domain>.<action>`` (for example ``lead.add_activity`` or
  ``billing.bill_pay``).
- Legacy/alternate ids are represented only as aliases in ``OFFICIAL_SKILL_ALIASES``.
- Runtime execution availability remains driven by the handler registry in
  ``agent_skills.py``.
"""


VALID_LAYERS = {"reasoning", "tool_use", "industry"}
VALID_CHAIN_MODES = {"best_effort", "transactional"}


OFFICIAL_SKILL_MANIFEST = [
    {
        "canonical_key": "reason",
        "name": "Reason",
        "layer": "reasoning",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "summarize",
        "name": "Summarize",
        "layer": "reasoning",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "generate_document",
        "name": "Generate Document",
        "layer": "reasoning",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "extract_data",
        "name": "Extract Data",
        "layer": "reasoning",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "classify",
        "name": "Classify",
        "layer": "reasoning",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "query_records",
        "name": "Query Records",
        "layer": "reasoning",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "calculate",
        "name": "Calculate",
        "layer": "reasoning",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "pm.send_notice",
        "name": "Send Notice",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "pm.email_tenants",
        "name": "Email Tenants",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "send_message",
        "name": "Send Message",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "create_notification",
        "name": "Create Notification",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "lead.add_activity",
        "name": "Lead Add Activity",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "lead.schedule_tour",
        "name": "Schedule Lead Tour",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "lead.complete_tour",
        "name": "Complete Lead Tour",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "lead.mark_lost",
        "name": "Mark Lead Lost",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "lead.convert_to_application",
        "name": "Convert Lead to Application",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "maintenance.work_order_complete",
        "name": "Complete Work Order",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "maintenance.assign",
        "name": "Assign Maintenance Request",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "status": "live",
        "required_primitives": [],
    },
    {
        "canonical_key": "maintenance.start_work",
        "name": "Start Work Order",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "status": "live",
        "required_primitives": [],
    },
    {
        "canonical_key": "maintenance.work_order_add_note",
        "name": "Add Work Order Note",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "vendor.work_order_accept",
        "name": "Accept Work Order",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "vendor.work_order_start",
        "name": "Start Work Order",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "vendor.work_order_complete",
        "name": "Complete Work Order",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "vendor.work_order_reject",
        "name": "Reject Work Order",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "vendor.work_order_add_note",
        "name": "Add Work Order Note",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "accounting.security_deposit_receive",
        "name": "Security Deposit Receive",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "required_primitives": [],
    },
    {
        "canonical_key": "accounting.security_deposit_return",
        "name": "Security Deposit Return",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "required_primitives": [],
    },
    {
        "canonical_key": "accounting.security_deposit_add_deduction",
        "name": "Add Security Deposit Deduction",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "accounting.security_deposit_finalize",
        "name": "Finalize Security Deposit",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "required_primitives": [],
    },
    {
        "canonical_key": "billing.bill_approve",
        "name": "Approve Bill",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "billing.bill_pay",
        "name": "Pay Bill",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "required_primitives": [],
    },
    {
        "canonical_key": "billing.bill_cancel",
        "name": "Cancel Bill",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "finance.record_income",
        "name": "Record Income",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "risk_tier": "high",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "amount": {"type": "decimal", "required": True},
            "revenue_account_id": {"type": "integer", "required": True},
            "deposit_to_account_id": {"type": "integer", "required": False},
            "date": {"type": "string", "required": False, "description": "YYYY-MM-DD"},
            "description": {"type": "string", "required": False},
            "property_id": {"type": "integer", "required": False},
        },
    },
    {
        "canonical_key": "finance.record_expense",
        "name": "Record Expense",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "risk_tier": "high",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "amount": {"type": "decimal", "required": True},
            "expense_account_id": {"type": "integer", "required": True},
            "paid_from_account_id": {"type": "integer", "required": False},
            "date": {"type": "string", "required": False, "description": "YYYY-MM-DD"},
            "description": {"type": "string", "required": False},
            "vendor": {"type": "string", "required": False},
            "property_id": {"type": "integer", "required": False},
        },
    },
    {
        "canonical_key": "finance.record_transfer",
        "name": "Record Transfer",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "risk_tier": "high",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "amount": {"type": "decimal", "required": True},
            "from_account_id": {"type": "integer", "required": True},
            "to_account_id": {"type": "integer", "required": True},
            "date": {"type": "string", "required": False, "description": "YYYY-MM-DD"},
            "description": {"type": "string", "required": False},
        },
    },
    {
        "canonical_key": "finance.generate_report_pdf",
        "name": "Generate Report PDF",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "risk_tier": "standard",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "report_type": {"type": "string"},
            "date_from": {"type": "string", "required": False},
            "date_to": {"type": "string", "required": False},
            "property_id": {"type": "integer", "required": False},
        },
    },
    {
        "canonical_key": "finance.lock_period",
        "name": "Lock/Unlock Period",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "risk_tier": "high",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "period_id": {"type": "integer", "required": True},
            "action": {"type": "string", "required": False},
        },
    },
    {
        "canonical_key": "pm.apply_late_fee",
        "name": "Apply Late Fee",
        "layer": "industry",
        "chain_mode": "transactional",
        "required_primitives": [],
    },
    {
        "canonical_key": "pm.record_payment",
        "name": "Record Payment",
        "layer": "industry",
        "chain_mode": "transactional",
        "required_primitives": [],
    },
    {
        "canonical_key": "rental.approve",
        "name": "Approve Rental Application",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "application_id": {"type": "integer", "required": False},
            "applicant_name": {"type": "string", "required": False},
        },
    },
    {
        "canonical_key": "rental.deny",
        "name": "Deny Rental Application",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "application_id": {"type": "integer", "required": False},
            "applicant_name": {"type": "string", "required": False},
            "review_notes": {"type": "string", "required": False},
        },
    },
    {
        "canonical_key": "rental.create_lease",
        "name": "Create Lease",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "application_id": {"type": "integer", "required": False},
            "applicant_name": {"type": "string", "required": False},
        },
    },
    {
        "canonical_key": "rental.run_screening",
        "name": "Run Rental Screening",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "application_id": {"type": "integer", "required": False},
            "applicant_name": {"type": "string", "required": False},
        },
    },
    {
        "canonical_key": "get_vacancy_rate",
        "name": "Get Vacancy Rate",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": ["query_records", "reason"],
    },
    {
        "canonical_key": "pm.get_overdue_tenants",
        "name": "Get Overdue Tenants",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": ["query_records", "reason"],
    },
    {
        "canonical_key": "get_revenue_summary",
        "name": "Get Revenue Summary",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "pm.generate_rent_charges",
        "name": "Generate Rent Charges",
        "layer": "industry",
        "chain_mode": "transactional",
        "required_primitives": ["query_records", "reason"],
    },
    {
        "canonical_key": "pm.assign_vendor",
        "name": "Assign Vendor",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "find_applications",
        "name": "Find Applications",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": ["query_records", "reason"],
    },
    {
        "canonical_key": "approve_application",
        "name": "Approve Application",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": ["query_records", "reason", "classify"],
    },
    {
        "canonical_key": "send_renewal_offer",
        "name": "Send Renewal Offer",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": ["summarize", "reason", "query_records"],
    },
    {
        "canonical_key": "lease.request_renewal",
        "name": "Request Renewal",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "status": "live",
        "required_primitives": [],
        "parameters": {"lease_id": {"type": "integer", "required": True}},
    },
    {
        "canonical_key": "lease.offer_renewal",
        "name": "Offer Lease Renewal",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
            "renewal_rent": {"type": "decimal", "required": True},
            "renewal_term_months": {"type": "integer", "required": True},
            "renewal_notes": {"type": "string", "required": False},
        },
    },
    {
        "canonical_key": "lease.accept_renewal",
        "name": "Accept Lease Renewal",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "status": "live",
        "required_primitives": [],
        "parameters": {"lease_id": {"type": "integer", "required": True}},
    },
    {
        "canonical_key": "lease.decline_renewal",
        "name": "Decline Lease Renewal",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "status": "live",
        "required_primitives": [],
        "parameters": {"lease_id": {"type": "integer", "required": True}},
    },
    {
        "canonical_key": "lease.send_for_signing",
        "name": "Send Lease for Signing",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "status": "live",
        "required_primitives": [],
        "parameters": {"lease_id": {"type": "integer", "required": True}},
    },
    {
        "canonical_key": "lease.landlord_sign",
        "name": "Landlord Sign Lease",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
            "signature": {"type": "string", "required": True},
        },
    },
    {
        "canonical_key": "lease.move_out",
        "name": "Process Move Out",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
            "move_out_date": {"type": "string", "required": True},
            "deadline_days": {"type": "integer", "required": False},
        },
    },
    {
        "canonical_key": "lease.generate_document",
        "name": "Generate Lease Document",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "status": "live",
        "required_primitives": [],
        "parameters": {
            "lease_id": {"type": "integer", "required": True},
            "template_id": {"type": "integer", "required": False},
        },
    },
    {
        "canonical_key": "get_property_summary",
        "name": "Get Property Summary",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": ["query_records", "reason"],
    },
    {
        "canonical_key": "create_listing",
        "name": "Create Listing",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": ["reason", "query_records"],
    },
    {
        "canonical_key": "create_listings_bulk",
        "name": "Create Listings (Bulk)",
        "layer": "industry",
        "chain_mode": "transactional",
        "required_primitives": ["reason", "query_records"],
    },
    {
        "canonical_key": "send_screening_consent",
        "name": "Send Screening Consent",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": ["reason", "query_records"],
        "parameters": {
            "screening_id": {"type": "integer", "required": False},
            "application_id": {"type": "integer", "required": False},
            "applicant_name": {"type": "string", "required": False},
        },
    },
    {
        "canonical_key": "message.mark_read",
        "name": "Mark Message as Read",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": ["query_records"],
    },
    {
        "canonical_key": "message.reply",
        "name": "Reply to Message",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": ["reason", "query_records"],
    },
    {
        "canonical_key": "notification.mark_all_read",
        "name": "Mark All Notifications Read",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": ["query_records"],
    },
    {
        "canonical_key": "send_screening_consent_bulk",
        "name": "Send Screening Consent (Bulk)",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": ["reason", "query_records"],
    },
    {
        "canonical_key": "send_lease_document",
        "name": "Send Lease Document",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": ["reason", "query_records"],
    },
    {
        "canonical_key": "pm.update_maintenance_priority",
        "name": "Update Maintenance Priority",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "pm.update_maintenance_status",
        "name": "Update Maintenance Status",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "operations.flag_for_review",
        "name": "Flag for Review",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": ["reason", "query_records"],
    },
    {
        "canonical_key": "pm.create_work_order",
        "name": "Create Work Order",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "create_journal_entry",
        "name": "Create Journal Entry",
        "layer": "tool_use",
        "chain_mode": "transactional",
        "required_primitives": [],
    },
    {
        "canonical_key": "pm.send_rent_reminders",
        "name": "Send Rent Reminders",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "pipeline_insights",
        "name": "Pipeline Insights",
        "layer": "industry",
        "chain_mode": "best_effort",
        "required_primitives": ["query_records", "reason"],
    },
    {
        "canonical_key": "expense_categorizer",
        "name": "Expense Categorizer",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
    },
    {
        "canonical_key": "operations.update_ticket_status",
        "name": "Update Ticket Status",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "status": "stub",
        "status_note": "stub until cross-domain transition checks and permissions are finalized",
        "required_primitives": [],
    },
    {
        "canonical_key": "operations.update_ticket_priority",
        "name": "Update Ticket Priority",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
        "status": "stub",
        "status_note": "stub until priority validation and audit trail requirements are finalized",
    },
    {
        "canonical_key": "operations.assign_resource",
        "name": "Assign Resource",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
        "status": "stub",
        "status_note": "stub until resource assignment rules for vendors/users are finalized",
    },
    {
        "canonical_key": "operations.create_ticket",
        "name": "Create Ticket",
        "layer": "tool_use",
        "chain_mode": "best_effort",
        "required_primitives": [],
        "status": "stub",
        "status_note": "stub until ticket source taxonomy and lifecycle orchestration are finalized",
    },
]

# Canonical alias map. Alias should resolve to canonical_skill_key.
OFFICIAL_SKILL_ALIASES = {
    "email_send": "pm.send_notice",
    "lead_add_activity": "lead.add_activity",
    "lead_schedule_tour": "lead.schedule_tour",
    "lead_complete_tour": "lead.complete_tour",
    "lead_mark_lost": "lead.mark_lost",
    "lead_convert_to_application": "lead.convert_to_application",
    "lead.convert": "lead.convert_to_application",
    "lead.add_note": "lead.add_activity",
    "maintenance.complete": "maintenance.work_order_complete",
    "maintenance.complete_work_order": "maintenance.work_order_complete",
    "maintenance.add_note": "maintenance.work_order_add_note",
    "maintenance.accept": "maintenance.work_order_complete",
    "maintenance.status": "operations.update_ticket_status",
    "maintenance.update_status": "operations.update_ticket_status",
    "vendor.accept": "vendor.work_order_accept",
    "vendor.accept_work_order": "vendor.work_order_accept",
    "vendor.start_work": "vendor.work_order_start",
    "vendor.start_work_order": "vendor.work_order_start",
    "vendor.complete": "vendor.work_order_complete",
    "vendor.complete_work_order": "vendor.work_order_complete",
    "vendor.reject": "vendor.work_order_reject",
    "vendor.reject_work_order": "vendor.work_order_reject",
    "vendor.add_note": "vendor.work_order_add_note",
    "vendor.add_work_order_note": "vendor.work_order_add_note",
    "vendor_work_order_status": "operations.update_ticket_status",
    "billing.approve": "billing.bill_approve",
    "billing.cancel": "billing.bill_cancel",
    "billing.pay": "billing.bill_pay",
    "billing_bill_approve": "billing.bill_approve",
    "billing_bill_pay": "billing.bill_pay",
    "billing_bill_cancel": "billing.bill_cancel",
    "bill_approve": "billing.bill_approve",
    "bill_pay": "billing.bill_pay",
    "bill_cancel": "billing.bill_cancel",
    "accounting.receive": "accounting.security_deposit_receive",
    "accounting.return": "accounting.security_deposit_return",
    "accounting.return_": "accounting.security_deposit_return",
    "accounting.add_deduction": "accounting.security_deposit_add_deduction",
    "accounting.finalize": "accounting.security_deposit_finalize",
    "securitydeposit_receive": "accounting.security_deposit_receive",
    "securitydeposit_return": "accounting.security_deposit_return",
    "security_deposit_receive": "accounting.security_deposit_receive",
    "security_deposit_return": "accounting.security_deposit_return",
    "security_deposit_add_deduction": "accounting.security_deposit_add_deduction",
    "security_deposit_finalize": "accounting.security_deposit_finalize",
    "send_notice": "pm.send_notice",
    "email_tenants": "pm.email_tenants",
    "approve": "rental.approve",
    "deny": "rental.deny",
    "deny_application": "rental.deny",
    "create_lease": "rental.create_lease",
    "run_screening": "rental.run_screening",
    "record_payment": "pm.record_payment",
    "apply_late_fee": "pm.apply_late_fee",
    "generate_rent_charges": "pm.generate_rent_charges",
    "assign_vendor": "pm.assign_vendor",
    "update_maintenance_status": "pm.update_maintenance_status",
    "update_maintenance_priority": "pm.update_maintenance_priority",
    "create_work_order": "pm.create_work_order",
    "send_rent_reminder_bulk": "pm.send_rent_reminders",
    "request_renewal": "lease.request_renewal",
    "offer_renewal": "lease.offer_renewal",
    "accept_renewal": "lease.accept_renewal",
    "decline_renewal": "lease.decline_renewal",
    "send_for_signing": "lease.send_for_signing",
    "landlord_sign": "lease.landlord_sign",
    "move_out": "lease.move_out",
    "generate_document": "lease.generate_document",
    "get_overdue_tenants": "pm.get_overdue_tenants",
    "flag_for_review": "operations.flag_for_review",
    "screening.send_consent": "send_screening_consent",
}

# Optional deprecation tracking metadata for alias migration.
DEPRECATED_ALIAS_METADATA = {
    "email_tenants": {
        "status": "deprecated_pending",
        "sunset_by": "2027-01-01",
        "replacement": "pm.email_tenants",
        "notes": "Prefer explicit canonical key over legacy email_tenants naming style.",
    }
}

REASONING_SKILL_KEYS = {
    "reason",
    "summarize",
    "generate_document",
    "extract_data",
    "classify",
    "query_records",
    "calculate",
}

_ALIAS_HIT_COUNTER = Counter()


def _normalize_skill_key(value):
    return str(value or "").strip().lower()


def get_aliases():
    return dict(OFFICIAL_SKILL_ALIASES)


def get_aliases_for_key(canonical_key):
    canonical = _normalize_skill_key(canonical_key)
    return sorted(
        {
            _normalize_skill_key(alias)
            for alias, resolved in OFFICIAL_SKILL_ALIASES.items()
            if _normalize_skill_key(resolved) == canonical
        }
    )


def _coerce_manifest_entry(entry):
    if not isinstance(entry, dict):
        return {}
    normalized_chain_mode = (entry.get("chain_mode") or "best_effort").strip().lower()
    normalized_layer = (entry.get("layer") or "").strip().lower()
    if normalized_chain_mode not in VALID_CHAIN_MODES:
        normalized_chain_mode = "best_effort"
    if normalized_layer not in VALID_LAYERS:
        normalized_layer = "tool_use"
    required_primitives = entry.get("required_primitives")
    if not isinstance(required_primitives, list):
        required_primitives = []
    required_primitives = [
        _normalize_skill_key(item)
        for item in required_primitives
        if _normalize_skill_key(item)
    ]
    status = str(entry.get("status", "live")).strip().lower()
    if status not in {"live", "stub", "planned", "wire", "coming_soon"}:
        status = "live"

    canonical_key = _normalize_skill_key(entry.get("canonical_key"))
    if "." not in canonical_key and canonical_key not in REASONING_SKILL_KEYS:
        naming_policy_warning = "legacy_flat_name"
    else:
        naming_policy_warning = ""
    return {
        "canonical_key": canonical_key,
        "name": (entry.get("name") or "").strip(),
        "layer": normalized_layer,
        "chain_mode": normalized_chain_mode,
        "status": status,
        "required_primitives": sorted(set(required_primitives)),
        "handler_key": entry.get("handler_key") or entry.get("handler"),
        "risk_tier": entry.get("risk_tier", "standard"),
        "description": entry.get("description"),
        "applicable_channels": entry.get("applicable_channels", []),
        "parameters": entry.get("parameters", {}),
        "aliases": get_aliases_for_key(canonical_key),
        "examples": entry.get("examples", []),
        "naming_policy_warning": naming_policy_warning,
    }


OFFICIAL_SKILL_INDEX = {
    _normalize_skill_key(entry["canonical_key"]): _coerce_manifest_entry(entry)
    for entry in OFFICIAL_SKILL_MANIFEST
    if isinstance(entry, dict) and entry.get("canonical_key")
}


def resolve_skill_alias(skill_key):
    normalized = _normalize_skill_key(skill_key)
    resolved = _normalize_skill_key(OFFICIAL_SKILL_ALIASES.get(normalized, normalized))
    if normalized and normalized != resolved:
        _ALIAS_HIT_COUNTER[normalized] += 1
    return resolved


def get_manifest_entry(canonical_key):
    """Return manifest metadata for a canonical key."""
    normalized = _normalize_skill_key(canonical_key)
    return OFFICIAL_SKILL_INDEX.get(normalized, {})


def list_official_skill_keys():
    """Return stable canonical keys from the manifest."""
    return list(OFFICIAL_SKILL_INDEX.keys())


def get_aliases_by_canonical():
    aliases_by_canonical = {}
    for alias, resolved in OFFICIAL_SKILL_ALIASES.items():
        canonical = _normalize_skill_key(resolved)
        aliases_by_canonical.setdefault(canonical, []).append(_normalize_skill_key(alias))
    return {
        canonical: sorted(set(aliases))
        for canonical, aliases in aliases_by_canonical.items()
    }


def get_alias_hit_counts():
    """Return alias hit telemetry captured in-process."""
    return dict(sorted(_ALIAS_HIT_COUNTER.items(), key=lambda item: item[0]))


def get_deprecated_alias_metadata(alias):
    return DEPRECATED_ALIAS_METADATA.get(_normalize_skill_key(alias), {})


def get_skills_by_layer(layer):
    normalized_layer = _normalize_skill_key(layer)
    return [
        key
        for key, entry in OFFICIAL_SKILL_INDEX.items()
        if entry.get("layer") == normalized_layer
    ]


def get_legacy_flat_canonical_keys():
    return [
        key
        for key, entry in OFFICIAL_SKILL_INDEX.items()
        if entry.get("naming_policy_warning") == "legacy_flat_name"
    ]


def get_official_skill_catalog_snapshot():
    """Return canonical manifest entries plus alias metadata for governance tooling."""
    reasoning_keys = [
        key
        for key, entry in OFFICIAL_SKILL_INDEX.items()
        if entry.get("layer") == "reasoning"
    ]
    return {
        "keys": list(OFFICIAL_SKILL_INDEX.keys()),
        "aliases": get_aliases(),
        "deprecated_alias_metadata": DEPRECATED_ALIAS_METADATA,
        "layers": {
            "reasoning": sorted(REASONING_SKILL_KEYS.intersection(OFFICIAL_SKILL_INDEX.keys())),
            "tool_use": sorted([key for key, entry in OFFICIAL_SKILL_INDEX.items() if entry.get("layer") == "tool_use"]),
            "industry": sorted([key for key, entry in OFFICIAL_SKILL_INDEX.items() if entry.get("layer") == "industry"]),
            "reasoning_from_manifest": sorted(reasoning_keys),
        },
    }


def validate_manifest():
    """Validate manifest integrity and print a short status report."""
    errors = []
    seen = set()
    for raw_entry in OFFICIAL_SKILL_MANIFEST:
        if not isinstance(raw_entry, dict):
            errors.append("Non-dict manifest entry found.")
            continue
        canonical_key = _normalize_skill_key(raw_entry.get("canonical_key"))
        if not canonical_key:
            errors.append("Manifest entry with empty canonical_key.")
            continue
        if canonical_key in seen:
            errors.append(f"Duplicate canonical key: {canonical_key}")
        else:
            seen.add(canonical_key)

        layer = raw_entry.get("layer", "")
        if layer not in VALID_LAYERS:
            errors.append(f"Invalid layer '{layer}' for {canonical_key}.")

        for req in raw_entry.get("required_primitives", []):
            req_normalized = _normalize_skill_key(req)
            if not req_normalized:
                continue
            if req_normalized not in OFFICIAL_SKILL_INDEX and req_normalized not in REASONING_SKILL_KEYS:
                errors.append(f"{canonical_key} has unknown required_primitive '{req_normalized}'.")

    alias_targets = set(OFFICIAL_SKILL_INDEX.keys())
    for alias, resolved in OFFICIAL_SKILL_ALIASES.items():
        canonical = _normalize_skill_key(resolved)
        if canonical and canonical not in alias_targets:
            errors.append(f"Alias '{alias}' targets missing canonical '{canonical}'.")

    status_counts = Counter(
        entry.get("status", "live")
        for entry in OFFICIAL_SKILL_INDEX.values()
    )
    layer_counts = Counter(entry.get("layer", "") for entry in OFFICIAL_SKILL_INDEX.values())

    if errors:
        print("Manifest validation failed:")
        for issue in errors:
            print(f"- {issue}")
        raise ValueError(f"Manifest validation failed with {len(errors)} issue(s).")

    print("Manifest validation passed.")
    print(f"Total canonical skills: {len(OFFICIAL_SKILL_INDEX)}")
    print(f"Layers: {dict(sorted(layer_counts.items()))}")
    print(f"Status: {dict(sorted(status_counts.items()))}")
    print(f"Aliases: {len(OFFICIAL_SKILL_ALIASES)}")
    return {
        "valid": True,
        "total_canonical": len(OFFICIAL_SKILL_INDEX),
        "layer_counts": dict(sorted(layer_counts.items())),
        "status_counts": dict(sorted(status_counts.items())),
        "alias_count": len(OFFICIAL_SKILL_ALIASES),
        "errors": [],
    }


__all__ = [
    "OFFICIAL_SKILL_MANIFEST",
    "OFFICIAL_SKILL_ALIASES",
    "REASONING_SKILL_KEYS",
    "DEPRECATED_ALIAS_METADATA",
    "get_manifest_entry",
    "list_official_skill_keys",
    "get_aliases",
    "get_aliases_for_key",
    "resolve_skill_alias",
    "get_alias_hit_counts",
    "get_deprecated_alias_metadata",
    "get_skills_by_layer",
    "get_legacy_flat_canonical_keys",
    "get_official_skill_catalog_snapshot",
    "validate_manifest",
    "VALID_LAYERS",
    "VALID_CHAIN_MODES",
    "_normalize_skill_key",
]
