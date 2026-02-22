# Onyx PM — Agent Skills Audit

**Last Updated:** February 22, 2026

---

## How to read this document

Every skill in the system appears in one of three places:
1. **Skills Library catalog** (`views.py` — `PRIMITIVE_SKILLS`, `ERP_SKILLS`, `INDUSTRY_SKILLS`) — what the UI shows users
2. **SKILL_REGISTRY** (`agent_skills.py`) — what the LLM can actually call as tools
3. **Neither** — a gap (skill exists in concept but isn't displayed or executable)

Status definitions:
- **? Live** — registered in SKILL_REGISTRY, has a working handler, appears in catalog as "active"
- **?? Partial** — registered and callable, but depends on external config (email/SMS/Stripe) that may not be active
- **?? Catalog-only** — appears in Skills Library UI as "coming_soon" but has no backend handler
- **?? Planned** — not in catalog or registry yet, but should be added
- **? Remove** — should be removed or merged into another skill

---

## Tier 1: Primitive Skills

Primitives are foundational capabilities — communication, reasoning, data operations.

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 1 | `send_message` | Send Message | ? | ? Live | Creates in-app Message. Fully functional. |
| 2 | `email_send` | Send Email | ? | ?? Catalog-only | No handler. Overlaps with email_tenants/send_notice. Needs decision: generic "send one email" or remove. |
| 3 | `create_notification` | Create Notification | ? | ? Live | Creates Notification objects. ID was fixed from send_notification. |
| 4 | `send_notice` | Send Notice | ? | ? Live | Templated notices. In-app works. Email depends on SMTP config. |
| 5 | `email_tenants` | Email Tenants | ? | ?? Partial | Bulk email by filter. Email delivery depends on config. |
| 6 | `reason` | Reason | ? | ?? Catalog-only | LLM-native. Needs concrete scoped handler or remove. |
| 7 | `summarize` | Summarize | ? | ?? Catalog-only | LLM-native. Needs concrete scope or remove. |
| 8 | `generate_document` | Generate Document | ? | ?? Catalog-only | Custom skills support this template type. Could promote. |
| 9 | `extract_data` | Extract Data | ? | ?? Catalog-only | Needs file upload + LLM parsing. Park for later. |
| 10 | `classify` | Classify | ? | ?? Catalog-only | Banking auto-classify exists. Could wrap. |
| 11 | `query_records` | Query Records | ? | ?? Catalog-only | Generic record lookup. Complex. Read-only skills are concrete versions. |
| 12 | `calculate` | Calculate | ? | ?? Catalog-only | LLM does basic math. Needs concrete use cases. |

**Summary:** 4 Live, 1 Partial, 7 Catalog-only

---

## Tier 2: ERP Skills

Industry-horizontal capabilities integrated with the application data layer.

### Finance

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 13 | `record_payment` | Record Payment | ? | ? Live | Creates Payment + RentLedgerEntry. Solid. |
| 14 | `apply_late_fee` | Apply Late Fee | ? | ? Live | Looks up LateFeeRule, creates ledger entry. |
| 15 | `generate_rent_charges` | Generate Rent Charges | ? | ? Live | Monthly rent charges with dedup. Solid. |
| 16 | `get_revenue_summary` | Get Revenue Summary | ? | ? Live | Payment aggregation by month. |
| 17 | `create_journal_entry` | Create Journal Entry | ? | ? Live | Balanced double-entry JE creation. |
| 18 | `send_rent_reminder_bulk` | Send Rent Reminders | ? | ? Live | Notifications to tenants with balances. |
| 19 | `expense_categorizer` | Expense Categorizer | ? | ?? Catalog-only | Could wrap AutoClassifyView logic. |
| 20 | `reconciliation_helper` | Reconciliation Helper | ? | ?? Catalog-only | Banking module has reconciliation. Could wrap. |
| 21 | `owner_report_narrator` | Owner Report Narrator | ? | ?? Catalog-only | LLM narration of owner statements. |
| 22 | `collection_drafter` | Collection Drafter | ? | ?? Catalog-only | LLM-drafted collection messages. |
| 23 | `payment_risk_predictor` | Payment Risk Predictor | ? | ?? Catalog-only | Payment history analysis + risk scoring. |

### Operations

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 24 | `assign_vendor` | Assign Vendor | ? | ? Live | Updates MaintenanceRequest.vendor. |
| 25 | `update_maintenance_status` | Update Maintenance Status | ? | ? Live | Updates status field + notifies tenant. |
| 26 | `update_maintenance_priority` | Update Maintenance Priority | ? | ? Live | Updates priority field + notifies landlord. |
| 27 | `create_work_order` | Create Work Order | ? | ? Live | Creates WorkOrder from MaintenanceRequest. |
| 28 | `work_order_triage` | Work Order Triage | ? | ?? Catalog-only | Scanner does this. Could wrap as callable skill. |
| 29 | `schedule_optimizer` | Schedule Optimizer | ? | ?? Catalog-only | Needs calendar/availability data. Park. |
| 30 | `document_expiry_check` | Document Expiry Check | ? | ?? Catalog-only | Needs expiry_date on Document model. |

### Sales

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 31 | `lead_scoring` | Lead Scoring | ? | ?? Catalog-only | Lead model exists. Rule-based or LLM scoring. |
| 32 | `pipeline_insights` | Pipeline Insights | ? | ?? Catalog-only | Query Lead model for pipeline stats. Buildable. |
| 33 | `followup_scheduler` | Follow-up Scheduler | ? | ?? Catalog-only | Custom skills support schedule_followup. Could promote. |

### Marketing

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 34 | `campaign_analytics` | Campaign Analytics | ? | ?? Catalog-only | Campaign model exists. Could wrap. |
| 35 | `audience_segmentation` | Audience Segmentation | ? | ?? Catalog-only | Needs segmentation logic. |
| 36 | `draft_campaign` | Draft Campaign | ? | ?? Catalog-only | LLM-drafted marketing copy. Buildable. |

### HR

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 37 | `compliance_monitor` | Compliance Monitor | ? | ?? Catalog-only | Scanner does lease compliance. Could wrap. |

**Summary:** 10 Live, 0 Partial, 11 Catalog-only

---

## Tier 3: Industry Cloud Skills (Property Management)

PM-specific capabilities extending ERP with vertical business logic.

### Leasing

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 38 | `approve_application` | Approve Application | ? | ? Live | Updates status, sends email, creates screening. |
| 39 | `send_renewal_offer` | Send Renewal Offer | ? | ?? Partial | Sends notification, not formal renewal terms. Consider renaming or enhancing. |
| 40 | `send_screening_consent` | Send Screening Consent | ? | ?? Partial | Works if email backend configured. |
| 41 | `send_screening_consent_bulk` | Send Screening Consent (Bulk) | ? | ?? Partial | Works if email backend configured. |
| 42 | `send_lease_document` | Send Lease Document | ? | ?? Partial | Generates HTML doc + signing link. Email dependent. |
| 43 | `lease_renewal_scanner` | Lease Renewal Scanner | ? | ?? Catalog-only | Compliance scanner does this. Could wrap. |
| 44 | `screening_workflow` | Screening Workflow | ? | ?? Catalog-only | Overlaps with send_screening_consent skills. Needs decision. |
| 45 | `vacancy_alert` | Vacancy Alert | ? | ?? Catalog-only | get_vacancy_rate exists. This adds proactive alerting. |

### Maintenance

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 46 | `maintenance_prioritizer` | Maintenance Prioritizer | ? | ?? Catalog-only | AI-driven auto-prioritization. update_maintenance_priority is the manual version. |
| 47 | `property_inspection` | Property Inspection | ? | ?? Catalog-only | Needs photo upload + AI. Park. |

### Portfolio

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 48 | `get_property_summary` | Get Property Summary | ? | ? Live | Portfolio stats. Solid. |
| 49 | `get_vacancy_rate` | Get Vacancy Rate | ? | ? Live | Vacancy calculation. Solid. |

### Collections

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 50 | `get_overdue_tenants` | Get Overdue Tenants | ? | ? Live | Lists overdue tenants with balances. |
| 51 | `late_payment_detector` | Late Payment Detector | ? | ?? Catalog-only | Payment history pattern analysis. |

### Listings

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 52 | `create_listing` | Create Listing | ? | ? Live | Toggles unit to listed. |
| 53 | `create_listings_bulk` | Create Listings (Bulk) | ? | ? Live | Bulk-list all vacant unlisted units. |
| 54 | `listing_optimizer` | Listing Optimizer | ? | ?? Catalog-only | AI listing quality analysis. |
| 55 | `syndication_monitor` | Syndication Monitor | ? | ?? Catalog-only | Could wrap syndication analytics. |

### Accounting

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 56 | `rent_roll_reconciliation` | Rent Roll Reconciliation | ? | ?? Catalog-only | Could wrap rent roll report logic. |

### Compliance

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 57 | `lease_compliance_audit` | Lease Compliance Audit | ? | ?? Catalog-only | Comprehensive lease term checking. |

### Operations

| # | ID | Name | In Registry? | Status | Notes |
|---|---|---|---|---|---|
| 58 | `flag_for_review` | Flag for Review | ? | ? Live | Notification wrapper. Consider if redundant with create_notification. |

**Summary:** 8 Live, 4 Partial, 9 Catalog-only

---

## Overall Statistics

| Metric | Count |
|---|---|
| Total skills in catalog (UI) | 58 |
| Total skills in SKILL_REGISTRY (executable) | 25 |
| Skills that are Live (registry + catalog aligned + active) | 22 |
| Skills that are Partial (working but email/config dependent) | 5 |
| Skills that are Catalog-only (no handler) | 27 |
| Skills planned but not yet in catalog | 0 |

---

## Update Log

| Date | Change | Skills Affected |
|---|---|---|
| 2026-02-22 | Initial audit. Consolidated agent architecture (4 files). Unified 25-skill registry. Aligned catalog IDs and statuses. | All |

---

## Priority Backlog

### Near-term (wrap existing backend logic)
- [ ] `expense_categorizer` — wrap AutoClassifyView logic
- [ ] `pipeline_insights` — query Lead model for pipeline stats
- [ ] `campaign_analytics` — wrap Campaign model queries
- [ ] `syndication_monitor` — wrap syndication analytics endpoint
- [ ] `lease_renewal_scanner` — wrap compliance scanner as on-demand skill
- [ ] `rent_roll_reconciliation` — wrap rent roll report logic

### Medium-term (new logic required)
- [ ] `lead_scoring` — rule-based or LLM scoring
- [ ] `collection_drafter` — LLM-drafted collection messages
- [ ] `owner_report_narrator` — LLM narration of owner statements
- [ ] `listing_optimizer` — LLM listing quality analysis
- [ ] `late_payment_detector` — payment history patterns
- [ ] `vacancy_alert` — threshold-based notifications
- [ ] `draft_campaign` — LLM marketing copy

### Long-term (infrastructure required)
- [ ] `extract_data` — file upload + OCR/LLM
- [ ] `property_inspection` — photo upload + AI
- [ ] `schedule_optimizer` — calendar optimization
- [ ] `payment_risk_predictor` — ML risk scoring
- [ ] `lease_compliance_audit` — lease term checking
- [ ] SMS/text messaging — Twilio integration