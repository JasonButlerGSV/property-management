from typing import Optional
from django.conf import settings

from .agent_skills import SKILL_REGISTRY
from .official_skill_manifest import (
    get_aliases_for_key,
    get_manifest_entry,
    OFFICIAL_SKILL_ALIASES,
    resolve_skill_alias,
)
ENABLE_FINANCIAL_TOOL_SKILLS = bool(getattr(settings, "ENABLE_FINANCIAL_TOOL_SKILLS", False))


# Static skill catalog definitions
PRIMITIVE_SKILLS = [
    {
        "id": "reason",
        "name": "Reason",
        "description": "Run multi-step reasoning over provided context.",
        "category": "Reasoning",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "AutoAwesome",
        "layer": "reasoning",
    },
    {
        "id": "summarize",
        "name": "Summarize",
        "description": "Condense information into a concise summary.",
        "category": "Reasoning",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Summarize",
        "layer": "reasoning",
    },
    {
        "id": "generate_document",
        "name": "Generate Document",
        "description": "Create a document from a template with dynamic data (leases, notices, letters).",
        "category": "Document",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "NoteAdd",
        "layer": "reasoning",
    },
    {
        "id": "extract_data",
        "name": "Extract Data",
        "description": "Parse and extract data from uploaded files.",
        "category": "Data",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Description",
        "layer": "reasoning",
    },
    {
        "id": "classify",
        "name": "Classify",
        "description": "Assign a category or label to input data.",
        "category": "Reasoning",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Category",
        "layer": "reasoning",
    },
    {
        "id": "query_records",
        "name": "Query Records",
        "description": "Look up and filter records across available models.",
        "category": "Data",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Storage",
        "layer": "reasoning",
    },
    {
        "id": "calculate",
        "name": "Calculate",
        "description": "Run arithmetic and formula calculations.",
        "category": "Data",
        "type": "primitive",
        "channels": [],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Functions",
        "layer": "reasoning",
    },
]


ERP_TOOL_SKILLS = [
    {
        "id": "send_message",
        "name": "Send Message",
        "description": "Send an in-app message to a tenant or team member.",
        "category": "Communication",
        "type": "erp",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "Chat",
        "layer": "tool_use",
    },
    {
        "id": "email_send",
        "name": "Send Email",
        "description": "Send an email to tenants or contacts.",
        "category": "Communication",
        "type": "erp",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "Email",
        "layer": "tool_use",
    },
    {
        "id": "pm.send_notice",
        "name": "Send Notice",
        "description": "Generate and send notices for tenant updates and compliance events.",
        "category": "Communication",
        "type": "erp",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "Gavel",
        "layer": "tool_use",
    },
    {
        "id": "create_notification",
        "name": "Create Notification",
        "description": "Create an in-app notification for a user.",
        "category": "Communication",
        "type": "erp",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "Notifications",
        "layer": "tool_use",
    },
    {
        "id": "message.mark_read",
        "name": "Mark Message as Read",
        "description": "Mark a sent or received message as read.",
        "category": "Communication",
        "type": "erp",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "MarkEmailRead",
        "layer": "tool_use",
    },
    {
        "id": "message.reply",
        "name": "Reply to Message",
        "description": "Reply to a message and create a message thread.",
        "category": "Communication",
        "type": "erp",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "Reply",
        "layer": "tool_use",
    },
    {
        "id": "notification.mark_all_read",
        "name": "Mark All Notifications Read",
        "description": "Mark all unread notifications as read for the current user.",
        "category": "Communication",
        "type": "erp",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "DoneAll",
        "layer": "tool_use",
    },
    {
        "id": "pm.email_tenants",
        "name": "Email Tenants",
        "description": "Send bulk email to selected tenants.",
        "category": "Communication",
        "type": "erp",
        "channels": [],
        "status": "active",
        "requires_ai": False,
        "icon": "Email",
        "layer": "tool_use",
    },
    {
        "id": "lead.add_activity",
        "name": "Lead Add Activity",
        "description": "Log an activity on a lead record.",
        "category": "Sales",
        "type": "erp",
        "channels": ["sales"],
        "status": "active",
        "requires_ai": False,
        "icon": "NoteAdd",
        "layer": "tool_use",
    },
    {
        "id": "lead.schedule_tour",
        "name": "Schedule Lead Tour",
        "description": "Schedule an in-person or virtual tour for a lead.",
        "category": "Sales",
        "type": "erp",
        "channels": ["sales"],
        "status": "active",
        "requires_ai": False,
        "icon": "CalendarMonth",
        "layer": "tool_use",
    },
    {
        "id": "lead.complete_tour",
        "name": "Complete Lead Tour",
        "description": "Mark a lead tour as completed.",
        "category": "Sales",
        "type": "erp",
        "channels": ["sales"],
        "status": "active",
        "requires_ai": False,
        "icon": "Checklist",
        "layer": "tool_use",
    },
    {
        "id": "lead.mark_lost",
        "name": "Mark Lead Lost",
        "description": "Mark a lead as lost and save the reason.",
        "category": "Sales",
        "type": "erp",
        "channels": ["sales"],
        "status": "active",
        "requires_ai": False,
        "icon": "Cancel",
        "layer": "tool_use",
    },
    {
        "id": "lead.convert_to_application",
        "name": "Convert Lead to Application",
        "description": "Move a lead to applied status and record conversion activity.",
        "category": "Sales",
        "type": "erp",
        "channels": ["sales"],
        "status": "active",
        "requires_ai": False,
        "icon": "HowToReg",
        "layer": "tool_use",
    },
    {
        "id": "maintenance.work_order_complete",
        "name": "Complete Work Order",
        "description": "Mark a maintenance work order as complete.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "Checklist",
        "layer": "tool_use",
    },
    {
        "id": "maintenance.assign",
        "name": "Assign Maintenance Request",
        "description": "Assign a vendor to a maintenance request and move it toward execution.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "AssignmentInd",
        "layer": "tool_use",
    },
    {
        "id": "maintenance.start_work",
        "name": "Start Work Order",
        "description": "Mark a maintenance work order as in progress.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "PlayCircle",
        "layer": "tool_use",
    },
    {
        "id": "maintenance.work_order_add_note",
        "name": "Add Work Order Note",
        "description": "Add an internal note to a maintenance work order.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "EditNote",
        "layer": "tool_use",
    },
    {
        "id": "vendor.work_order_accept",
        "name": "Accept Work Order",
        "description": "Accept an assigned vendor work order.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "ThumbUp",
        "layer": "tool_use",
    },
    {
        "id": "vendor.work_order_start",
        "name": "Start Work Order",
        "description": "Start work on an assigned vendor work order.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "PlayCircle",
        "layer": "tool_use",
    },
    {
        "id": "vendor.work_order_complete",
        "name": "Complete Vendor Work Order",
        "description": "Complete an assigned vendor work order.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "Checklist",
        "layer": "tool_use",
    },
    {
        "id": "vendor.work_order_reject",
        "name": "Reject Work Order",
        "description": "Reject an assigned vendor work order.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "Cancel",
        "layer": "tool_use",
    },
    {
        "id": "vendor.work_order_add_note",
        "name": "Add Vendor Work Order Note",
        "description": "Add a note to an assigned vendor work order.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "EditNote",
        "layer": "tool_use",
    },
    {
        "id": "accounting.security_deposit_receive",
        "name": "Security Deposit Receive",
        "description": "Record and post a security deposit receipt.",
        "category": "Accounting",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "AttachMoney",
        "layer": "tool_use",
    },
    {
        "id": "accounting.security_deposit_return",
        "name": "Security Deposit Return",
        "description": "Process and post a security deposit return.",
        "category": "Accounting",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "MoneyOff",
        "layer": "tool_use",
    },
    {
        "id": "accounting.security_deposit_add_deduction",
        "name": "Add Security Deposit Deduction",
        "description": "Add a deduction line to a security deposit disposition.",
        "category": "Accounting",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "MoneyOff",
        "layer": "tool_use",
    },
    {
        "id": "accounting.security_deposit_finalize",
        "name": "Finalize Security Deposit",
        "description": "Finalize a security deposit disposition.",
        "category": "Accounting",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "TaskAlt",
        "layer": "tool_use",
    },
    {
        "id": "billing.bill_approve",
        "name": "Approve Bill",
        "description": "Approve a bill so it can be paid.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Gavel",
        "layer": "tool_use",
    },
    {
        "id": "billing.bill_pay",
        "name": "Pay Bill",
        "description": "Record a payment against a bill and post a payment journal entry.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Payments",
        "layer": "tool_use",
    },
    {
        "id": "billing.bill_cancel",
        "name": "Cancel Bill",
        "description": "Cancel a bill that should no longer be processed.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Block",
        "layer": "tool_use",
    },
]


SKILL_ALIASES = OFFICIAL_SKILL_ALIASES


def _skill_aliases_for_key(canonical_key):
    canonical = _resolve_skill_registry_key(canonical_key)
    aliases = get_aliases_for_key(canonical)
    return [alias for alias in aliases if alias != canonical]


def _normalize_skill_key(skill_key):
    if skill_key is None:
        return ""
    return str(skill_key).strip()


def _normalize_alias_key(skill_key):
    normalized = _normalize_skill_key(skill_key).lower()
    return resolve_skill_alias(normalized)


def _resolve_skill_registry_key(skill_key):
    return _normalize_alias_key(skill_key)


def _skill_layer_default(skill):
    if not isinstance(skill, dict):
        return "tool_use"
    layer = skill.get("layer")
    if layer:
        return layer
    normalized_type = _normalize_skill_key(skill.get("type")).lower()
    if normalized_type == "primitive":
        return "reasoning"
    if normalized_type == "industry":
        return "industry"
    return "tool_use"


def _resolve_skill_layer(skill_key):
    normalized_key = _resolve_skill_registry_key(skill_key)
    if not normalized_key:
        return "tool_use"
    for skill in [*PRIMITIVE_SKILLS, *ERP_SKILLS, *INDUSTRY_SKILLS]:
        catalog_key = _resolve_skill_registry_key(_normalize_skill_key(skill.get("id")))
        if catalog_key == normalized_key:
            manifest_entry = get_manifest_entry(normalized_key)
            if manifest_entry.get("layer"):
                return manifest_entry.get("layer")
            return _skill_layer_default(skill)
    manifest_entry = get_manifest_entry(normalized_key)
    if manifest_entry.get("layer"):
        return manifest_entry.get("layer")
    return "tool_use"


def _is_financial_tool_skill_available(skill_key):
    if ENABLE_FINANCIAL_TOOL_SKILLS:
        return True
    if skill_key in {
        "billing.bill_approve",
        "billing.bill_pay",
        "billing.bill_cancel",
    }:
        return False
    manifest_entry = get_manifest_entry(skill_key) or {}
    return manifest_entry.get("risk_tier", "standard") != "high"


ERP_SKILLS = [
    *ERP_TOOL_SKILLS,
    {
        "id": "finance.record_income",
        "name": "Record Income",
        "description": "Record a general income transaction and post journal entries.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "ReceiptLong",
    },
    {
        "id": "finance.record_expense",
        "name": "Record Expense",
        "description": "Record an expense transaction and post journal entries.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Warning",
    },
    {
        "id": "finance.record_transfer",
        "name": "Record Transfer",
        "description": "Transfer funds between two accounting accounts.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "SwapHoriz",
    },
    {
        "id": "finance.generate_report_pdf",
        "name": "Generate Report PDF",
        "description": "Generate a finance report payload for export or PDF rendering.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "FileCopy",
    },
    {
        "id": "finance.lock_period",
        "name": "Lock Period",
        "description": "Lock or unlock an accounting period.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Lock",
    },
    {
        "id": "operations.update_ticket_status",
        "name": "Update Ticket Status",
        "description": "Update a maintenance request or work order status.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "Checklist",
    },
    {
        "id": "operations.update_ticket_priority",
        "name": "Update Ticket Priority",
        "description": "Update the priority for a maintenance request or work order.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "Flag",
    },
    {
        "id": "operations.assign_resource",
        "name": "Assign Resource",
        "description": "Assign a resource to a ticket or workflow item.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "Badge",
    },
    {
        "id": "operations.create_ticket",
        "name": "Create Ticket",
        "description": "Create an operations ticket item.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "PlaylistAdd",
    },
    {
        "id": "operations.flag_for_review",
        "name": "Flag for Review",
        "description": "Flag an item for manual review by operations leadership.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "active",
        "requires_ai": False,
        "icon": "Flag",
    },
    {
        "id": "get_revenue_summary",
        "name": "Get Revenue Summary",
        "description": "Get summary of current or selected-period revenue.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Analytics",
    },
    {
        "id": "expense_categorizer",
        "name": "Expense Categorizer",
        "description": "Suggest category for expense and transaction items.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": True,
        "icon": "AccountTree",
    },
    {
        "id": "reconciliation_helper",
        "name": "Reconciliation Helper",
        "description": "Assist with reconciliation of bank and ledger flows.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "RequestQuote",
    },
    {
        "id": "owner_report_narrator",
        "name": "Owner Report Narrator",
        "description": "Narrate owner reporting insights from accounting data.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "AutoStories",
    },
    {
        "id": "collection_drafter",
        "name": "Collection Drafter",
        "description": "Draft collection-focused communication drafts.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "MarkEmailRead",
    },
    {
        "id": "payment_risk_predictor",
        "name": "Payment Risk Predictor",
        "description": "Predict payment risk for delinquent tenants.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "WarningAmber",
    },
    {
        "id": "create_journal_entry",
        "name": "Create Journal Entry",
        "description": "Create a balanced double-entry journal entry.",
        "category": "Finance",
        "type": "erp",
        "channels": ["finance"],
        "status": "active",
        "requires_ai": False,
        "icon": "Receipt",
    },
    {
        "id": "work_order_triage",
        "name": "Work Order Triage",
        "description": "Triages maintenance requests for priority and dispatch.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Checklist",
    },
    {
        "id": "schedule_optimizer",
        "name": "Schedule Optimizer",
        "description": "Optimize maintenance and operations schedules.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Build",
    },
    {
        "id": "document_expiry_check",
        "name": "Document Expiry Check",
        "description": "Detect when operational documents are nearing expiry.",
        "category": "Operations",
        "type": "erp",
        "channels": ["operations"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "EventBusy",
    },
    {
        "id": "lead_scoring",
        "name": "Lead Scoring",
        "description": "Score leads by conversion likelihood.",
        "category": "Sales",
        "type": "erp",
        "channels": ["sales"],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Score",
    },
    {
        "id": "pipeline_insights",
        "name": "Pipeline Insights",
        "description": "Surface insights for the current leasing pipeline.",
        "category": "Sales",
        "type": "erp",
        "channels": ["sales"],
        "status": "active",
        "requires_ai": False,
        "icon": "Leaderboard",
    },
    {
        "id": "followup_scheduler",
        "name": "Follow-up Scheduler",
        "description": "Create follow-up tasks tied to lead lifecycle events.",
        "category": "Sales",
        "type": "erp",
        "channels": ["sales"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "CalendarMonth",
    },
    {
        "id": "campaign_analytics",
        "name": "Campaign Analytics",
        "description": "Review campaign metrics and performance signals.",
        "category": "Marketing",
        "type": "erp",
        "channels": ["marketing"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Campaign",
    },
    {
        "id": "audience_segmentation",
        "name": "Audience Segmentation",
        "description": "Segment contact audiences for messaging or campaigns.",
        "category": "Marketing",
        "type": "erp",
        "channels": ["marketing"],
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "CompareArrows",
    },
    {
        "id": "draft_campaign",
        "name": "Draft Campaign",
        "description": "Draft campaign copy for listings and outreach.",
        "category": "Marketing",
        "type": "erp",
        "channels": ["marketing"],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "AutoFixHigh",
    },
    {
        "id": "compliance_monitor",
        "name": "Compliance Monitor",
        "description": "Monitor ongoing compliance requirements and statuses.",
        "category": "HR",
        "type": "erp",
        "channels": ["hr"],
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "HowToReg",
    },
]


INDUSTRY_SKILLS = [
    {
        "id": "approve_application",
        "name": "Approve Application",
        "description": "Review and approve rental applications with recommendation context.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": True,
        "icon": "HowToReg",
    },
    {
        "id": "send_renewal_offer",
        "name": "Send Renewal Offer",
        "description": "Generate and send renewal offer messaging to qualifying tenants.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": True,
        "icon": "EventRepeat",
    },
    {
        "id": "lease_renewal_scanner",
        "name": "Lease Renewal Scanner",
        "description": "Scan leases and renewals for upcoming expiration windows.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Description",
    },
    {
        "id": "screening_workflow",
        "name": "Screening Workflow",
        "description": "Automate tenant screening steps from application intake to approval queue.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "AutoFixHigh",
    },
    {
        "id": "vacancy_alert",
        "name": "Vacancy Alert",
        "description": "Monitor vacancy events and flag renewals, marketing and re-rental action.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "Leaderboard",
    },
    {
        "id": "maintenance_prioritizer",
        "name": "Maintenance Prioritizer",
        "description": "Use AI to automatically assess and prioritize maintenance requests based on severity and impact.",
        "category": "Maintenance",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Checklist",
    },
    {
        "id": "property_inspection",
        "name": "Property Inspection",
        "description": "Create inspection summaries and action items from notes or photos.",
        "category": "Maintenance",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Checklist",
    },
    {
        "id": "get_property_summary",
        "name": "Get Property Summary",
        "description": "Summarize key metrics and status for a property portfolio.",
        "category": "Portfolio",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": True,
        "icon": "Storage",
    },
    {
        "id": "get_vacancy_rate",
        "name": "Get Vacancy Rate",
        "description": "Return occupancy and vacancy rate insights from unit status.",
        "category": "Portfolio",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "TrendingUp",
    },
    {
        "id": "pm.record_payment",
        "name": "Record Payment",
        "description": "Record a rent payment for a tenant lease account.",
        "category": "Collections",
        "type": "industry",
        "channels": ["finance"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Receipt",
    },
    {
        "id": "pm.apply_late_fee",
        "name": "Apply Late Fee",
        "description": "Apply a late fee to a lease.",
        "category": "Collections",
        "type": "industry",
        "channels": ["finance"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Warning",
    },
    {
        "id": "pm.generate_rent_charges",
        "name": "Generate Rent Charges",
        "description": "Generate monthly rent charges for all active leases.",
        "category": "Collections",
        "type": "industry",
        "channels": ["finance"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Receipt",
    },
    {
        "id": "pm.get_overdue_tenants",
        "name": "Get Overdue Tenants",
        "description": "List tenants with outstanding balances and delinquency patterns.",
        "category": "Collections",
        "type": "industry",
        "channels": ["finance"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Warning",
    },
    {
        "id": "late_payment_detector",
        "name": "Late Payment Detector",
        "description": "Detect late payment behavior and identify at-risk accounts.",
        "category": "Collections",
        "type": "industry",
        "channels": ["finance"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "WarningAmber",
    },
    {
        "id": "rent_roll_reconciliation",
        "name": "Rent Roll Reconciliation",
        "description": "Review and reconcile rent roll against payment history.",
        "category": "Accounting",
        "type": "industry",
        "channels": ["finance"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": False,
        "icon": "RequestQuote",
    },
    {
        "id": "listing_optimizer",
        "name": "Listing Optimizer",
        "description": "Improve listing quality and conversion signals for current inventory.",
        "category": "Listings",
        "type": "industry",
        "channels": ["marketing"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "Campaign",
    },
    {
        "id": "create_listing",
        "name": "Create Listing",
        "description": "Create a public listing for a vacant unit.",
        "category": "Listings",
        "type": "industry",
        "channels": ["marketing"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Campaign",
    },
    {
        "id": "create_listings_bulk",
        "name": "Create Listings (Bulk)",
        "description": "Bulk-create listings for all vacant unlisted units.",
        "category": "Listings",
        "type": "industry",
        "channels": ["marketing"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Campaign",
    },
    {
        "id": "send_screening_consent",
        "name": "Send Screening Consent",
        "description": "Send screening consent email to a tenant for background check.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "HowToReg",
    },
    {
        "id": "send_screening_consent_bulk",
        "name": "Send Screening Consent (Bulk)",
        "description": "Send screening consent to all approved applicants who need screening.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "HowToReg",
    },
    {
        "id": "send_lease_document",
        "name": "Send Lease Document",
        "description": "Generate a lease document and send it to the tenant for signing.",
        "category": "Leasing",
        "type": "industry",
        "channels": ["sales"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Description",
    },
    {
        "id": "pm.assign_vendor",
        "name": "Assign Vendor",
        "description": "Assign a vendor to a maintenance request.",
        "category": "Operations",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Build",
    },
    {
        "id": "pm.update_maintenance_status",
        "name": "Update Maintenance Status",
        "description": "Update the status of a maintenance request.",
        "category": "Operations",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Checklist",
    },
    {
        "id": "pm.update_maintenance_priority",
        "name": "Update Maintenance Priority",
        "description": "Update the priority of a maintenance request.",
        "category": "Operations",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Flag",
    },
    {
        "id": "pm.create_work_order",
        "name": "Create Work Order",
        "description": "Create a work order from a maintenance request and assign a vendor.",
        "category": "Operations",
        "type": "industry",
        "channels": ["operations"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "Checklist",
    },
    {
        "id": "pm.send_rent_reminders",
        "name": "Send Rent Reminders",
        "description": "Send payment reminders to tenants with outstanding balances.",
        "category": "Collections",
        "type": "industry",
        "channels": ["finance"],
        "vertical": "pm",
        "status": "active",
        "requires_ai": False,
        "icon": "MarkEmailRead",
    },
    {
        "id": "syndication_monitor",
        "name": "Syndication Monitor",
        "description": "Track syndication postings and engagement across platforms.",
        "category": "Listings",
        "type": "industry",
        "channels": ["marketing"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "CompareArrows",
    },
    {
        "id": "lease_compliance_audit",
        "name": "Lease Compliance Audit",
        "description": "Run lease compliance checks and audits on active lease obligations.",
        "category": "Compliance",
        "type": "industry",
        "channels": ["hr"],
        "vertical": "pm",
        "status": "coming_soon",
        "requires_ai": True,
        "icon": "HowToReg",
    },
]


CHANNEL_SKILL_MAP = {
    "marketing": [
        "campaign_analytics",
        "audience_segmentation",
        "draft_campaign",
        "listing_optimizer",
        "syndication_monitor",
        "create_listing",
        "create_listings_bulk",
    ],
    "sales": [
        "lead_scoring",
        "pipeline_insights",
        "followup_scheduler",
        "lease_renewal_scanner",
        "approve_application",
        "send_renewal_offer",
        "screening_workflow",
        "vacancy_alert",
        "send_screening_consent",
        "send_screening_consent_bulk",
        "send_lease_document",
        "lead.add_activity",
        "lead.schedule_tour",
        "lead.complete_tour",
        "lead.mark_lost",
        "lead.convert_to_application",
    ],
    "operations": [
        "work_order_triage",
        "operations.update_ticket_status",
        "operations.update_ticket_priority",
        "operations.assign_resource",
        "operations.create_ticket",
        "operations.flag_for_review",
        "pm.assign_vendor",
        "pm.update_maintenance_status",
        "pm.update_maintenance_priority",
        "pm.create_work_order",
        "schedule_optimizer",
        "document_expiry_check",
        "maintenance_prioritizer",
        "property_inspection",
        "get_property_summary",
        "get_vacancy_rate",
        "maintenance.work_order_complete",
        "maintenance.work_order_add_note",
        "vendor.work_order_accept",
        "vendor.work_order_start",
        "vendor.work_order_complete",
        "vendor.work_order_reject",
        "vendor.work_order_add_note",
    ],
    "finance": [
        "billing.bill_approve",
        "billing.bill_pay",
        "billing.bill_cancel",
        "finance.record_income",
        "finance.record_expense",
        "finance.record_transfer",
        "finance.generate_report_pdf",
        "finance.lock_period",
        "expense_categorizer",
        "get_revenue_summary",
        "pm.record_payment",
        "pm.apply_late_fee",
        "pm.generate_rent_charges",
        "reconciliation_helper",
        "owner_report_narrator",
        "collection_drafter",
        "payment_risk_predictor",
        "pm.get_overdue_tenants",
        "pm.send_rent_reminders",
        "late_payment_detector",
        "rent_roll_reconciliation",
        "create_journal_entry",
        "accounting.security_deposit_receive",
        "accounting.security_deposit_return",
        "accounting.security_deposit_add_deduction",
        "accounting.security_deposit_finalize",
    ],
    "hr": [
        "compliance_monitor",
        "lease_compliance_audit",
    ],
    "itsm": [],
}


CHANNELS = [
    {"value": "marketing", "label": "Marketing", "icon": "Campaign", "color": "#ec4899"},
    {"value": "sales", "label": "Sales", "icon": "Handshake", "color": "#3b82f6"},
    {"value": "operations", "label": "Operations", "icon": "Build", "color": "#10b981"},
    {"value": "finance", "label": "Finance", "icon": "AccountBalance", "color": "#8b5cf6"},
    {"value": "hr", "label": "HR", "icon": "HowToReg", "color": "#f43f5e"},
    {"value": "itsm", "label": "ITSM", "icon": "Handyman", "color": "#f59e0b"},
]



def is_skill_available(skill_key):
    resolved_key = _resolve_skill_registry_key(skill_key)
    if not resolved_key:
        return False
    if _resolve_skill_layer(resolved_key) == "reasoning":
        return True
    manifest_entry = _manifest_metadata(resolved_key)
    if manifest_entry.get("status") in {"stub", "planned", "wire", "coming_soon"}:
        return False
    if not _is_financial_tool_skill_available(resolved_key):
        return False
    return resolved_key in SKILL_REGISTRY


def get_primitive_skill_ids():
    return get_reasoning_skill_ids()


def get_reasoning_skill_ids():
    primitive_keys = []
    seen = set()
    for skill in PRIMITIVE_SKILLS:
        skill_key = _normalize_skill_key(skill.get("id"))
        resolved_key = _resolve_skill_registry_key(skill_key)
        if not resolved_key or resolved_key in seen:
            continue
        seen.add(resolved_key)
        primitive_keys.append(resolved_key)
    return primitive_keys


def get_primitive_skill_keys():
    return get_reasoning_skill_ids()


def _find_skill_definition(skill_key):
    resolved_key = _resolve_skill_registry_key(skill_key)
    if not resolved_key:
        return None
    for skill in [*PRIMITIVE_SKILLS, *ERP_SKILLS, *INDUSTRY_SKILLS]:
        if _resolve_skill_registry_key(skill.get("id")) == resolved_key:
            return skill
    return None


def _manifest_metadata(skill_key):
    return get_manifest_entry(_resolve_skill_registry_key(skill_key)) or {}


def _required_primitives_for_skill(skill_key):
    manifest_entry = _manifest_metadata(skill_key)
    required_primitives = manifest_entry.get("required_primitives", [])
    if not isinstance(required_primitives, list):
        return []
    normalized = []
    seen = set()
    for required_key in required_primitives:
        normalized_key = _resolve_skill_registry_key(required_key)
        if not normalized_key or normalized_key in seen:
            continue
        seen.add(normalized_key)
        normalized.append(normalized_key)
    return normalized


def _chain_mode_for_skill(skill_key):
    manifest_entry = _manifest_metadata(skill_key)
    chain_mode = manifest_entry.get("chain_mode", "best_effort")
    if chain_mode not in {"best_effort", "transactional"}:
        return "best_effort"
    return chain_mode


def _is_skill_available_for_channel(skill_key, normalized_channel):
    if not normalized_channel:
        return True
    definition = _find_skill_definition(skill_key)
    if not definition:
        return False
    channels = definition.get("channels")
    if not channels:
        return True
    if not isinstance(channels, list):
        return False
    return normalized_channel in {f"{channel or ''}".strip().lower() for channel in channels}


def _apply_status(skill):
    payload = dict(skill)
    skill_key = _normalize_skill_key(skill.get("id"))
    canonical_key = _resolve_skill_registry_key(skill_key)
    payload["id"] = canonical_key or skill_key
    payload["canonical_key"] = canonical_key
    payload["aliases"] = _skill_aliases_for_key(canonical_key)
    layer = _manifest_metadata(canonical_key).get("layer") or _skill_layer_default(skill)
    manifest_entry = _manifest_metadata(canonical_key)
    payload["chain_mode"] = _chain_mode_for_skill(canonical_key)
    payload["required_primitives"] = _required_primitives_for_skill(canonical_key)
    payload["layer"] = layer
    payload["risk_tier"] = manifest_entry.get("risk_tier", "standard")
    payload["applicable_channels"] = manifest_entry.get("applicable_channels", [])
    payload["examples"] = manifest_entry.get("examples", [])
    payload["handler"] = manifest_entry.get("handler_key") or manifest_entry.get("handler")
    payload["origin"] = "model_capability" if layer == "reasoning" else "tool_registry"
    manifest_status = str(manifest_entry.get("status", "")).strip().lower()
    if manifest_status in {"stub", "planned", "wire", "coming_soon"}:
        payload["status"] = "coming_soon"
        payload["available"] = False
        return payload
    payload["status"] = "active" if is_skill_available(skill_key) else "coming_soon"
    payload["available"] = payload["status"] == "active"
    return payload


def _dedupe_catalog_skills(skills):
    deduped = []
    seen = set()
    for payload in skills:
        canonical_key = _normalize_skill_key(payload.get("canonical_key"))
        if not canonical_key:
            continue
        if canonical_key in seen:
            continue
        seen.add(canonical_key)
        deduped.append(payload)

    return deduped


def get_skills_catalog():
    return {
        "primitives": _dedupe_catalog_skills([_apply_status(skill) for skill in PRIMITIVE_SKILLS]),
        "erp_skills": _dedupe_catalog_skills([_apply_status(skill) for skill in ERP_SKILLS]),
        "industry_skills": _dedupe_catalog_skills([_apply_status(skill) for skill in INDUSTRY_SKILLS]),
        "channel_skill_map": CHANNEL_SKILL_MAP,
        "channels": CHANNELS,
    }

def normalize_agent_profile_skills(skills, *, channel: Optional[str] = None, return_diagnostics: bool = False):
    primitive_keys = get_primitive_skill_ids()
    primitive_set = {skill_key for skill_key in primitive_keys if skill_key}
    incoming = skills if isinstance(skills, list) else []
    normalized_candidates = list(incoming)
    normalized_channel = _normalize_skill_key(channel)
    normalized_channel = normalized_channel.lower() if normalized_channel else ""
    diagnostics = {
        "received": [],
        "alias_hits": {},
        "unknown_keys": [],
        "dropped_unavailable": [],
        "dropped_channel_restriction": [],
        "dropped_primitive": [],
    }

    if normalized_channel:
        for skill_key in CHANNEL_SKILL_MAP.get(normalized_channel, []):
            normalized_candidates.append(skill_key)

    normalized = []
    seen = set()

    for skill_key in primitive_keys:
        if not skill_key or skill_key in seen:
            continue
        seen.add(skill_key)
        normalized.append(skill_key)

    for item in normalized_candidates:
        raw_key = _normalize_skill_key(item)
        if not raw_key:
            continue
        diagnostics["received"].append(raw_key)
        key = _resolve_skill_registry_key(raw_key)
        if not key:
            diagnostics["unknown_keys"].append(raw_key)
            continue
        if key != raw_key:
            diagnostics["alias_hits"][raw_key] = key
        if key in seen:
            diagnostics["dropped_primitive"].append(raw_key)
            continue
        if not is_skill_available(key):
            diagnostics["dropped_unavailable"].append(raw_key)
            continue
        if key in primitive_set:
            diagnostics["dropped_primitive"].append(raw_key)
            continue
        if not _is_skill_available_for_channel(key, normalized_channel):
            diagnostics["dropped_channel_restriction"].append(raw_key)
            continue
        if key not in seen:
            seen.add(key)
            normalized.append(key)
        required = _required_primitives_for_skill(key)
        if _manifest_metadata(key).get("layer") != "industry":
            continue
        for req in required:
            if req and req not in seen and is_skill_available(req):
                seen.add(req)
                normalized.append(req)

    diagnostics["final"] = list(normalized)
    diagnostics["final_count"] = len(normalized)

    if return_diagnostics:
        return normalized, diagnostics

    return normalized


def get_default_skills_for_channel(channel):
    return normalize_agent_profile_skills([], channel=_normalize_skill_key(channel))
