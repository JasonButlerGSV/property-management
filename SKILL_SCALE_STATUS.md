# Skill Registry Status Snapshot

Date: 2026-02-26
Source: `backend/properties/official_skill_manifest.py`, `backend/properties/agent_skills.py`, `backend/properties/skills_catalog.py`.

## Executive summary
- Total manifest canonical skills: **80**
- Reasoning skills: **7**
- Tool/Industry canonical skills: **73**
- Registered canonical skill keys in `SKILL_REGISTRY`: **73**
- Unregistered canonical skills (tool/industry): **0**
- Registry-only canonical keys (not in manifest): **0**
- Alias mappings (`OFFICIAL_SKILL_ALIASES`): **71**

Status:
- Current work is fully registry-aligned for canonical keys (all non-reasoning manifest skills are in registry).
- Any remaining non-active items are intentionally **`coming_soon`/stubbed** in the manifest and should stay inactive until implementation is completed.

## Registered skills by layer

### Reasoning (always-on, not registry-gated)
- `reason` — active
- `summarize` — active
- `lease.generate_document` — active
- `extract_data` — active
- `classify` — active
- `query_records` — active
- `calculate` — active

### ERP/tool skills

- **Active**
  - `send_message` — Send Message
  - `pm.send_notice` — Send Email
  - `create_notification` — Create Notification
  - `message.mark_read` — Mark Message as Read
  - `message.reply` — Reply to Message
  - `notification.mark_all_read` — Mark All Notifications Read
  - `pm.email_tenants` — Email Tenants
  - `lead.add_activity` — Lead Add Activity
  - `lead.schedule_tour` — Schedule Lead Tour
  - `lead.complete_tour` — Complete Lead Tour
  - `lead.mark_lost` — Mark Lead Lost
  - `lead.convert_to_application` — Convert Lead to Application
  - `maintenance.work_order_complete` — Complete Work Order
  - `maintenance.assign` — Assign Maintenance Request
  - `maintenance.start_work` — Start Work Order
  - `maintenance.work_order_add_note` — Add Work Order Note
  - `vendor.work_order_accept` — Accept Work Order
  - `vendor.work_order_start` — Start Work Order
  - `vendor.work_order_complete` — Complete Vendor Work Order
  - `vendor.work_order_reject` — Reject Work Order
  - `vendor.work_order_add_note` — Add Vendor Work Order Note
  - `accounting.security_deposit_receive` — Security Deposit Receive
  - `accounting.security_deposit_return` — Security Deposit Return
  - `accounting.security_deposit_add_deduction` — Add Security Deposit Deduction
  - `accounting.security_deposit_finalize` — Finalize Security Deposit
  - `billing.bill_approve` — Approve Bill
  - `billing.bill_pay` — Pay Bill
  - `billing.bill_cancel` — Cancel Bill
  - `finance.record_income` — Record Income
  - `finance.record_expense` — Record Expense
  - `finance.record_transfer` — Record Transfer
  - `finance.generate_report_pdf` — Generate Report PDF
  - `finance.lock_period` — Lock Period
  - `operations.flag_for_review` — Flag for Review
  - `get_revenue_summary` — Get Revenue Summary
  - `expense_categorizer` — Expense Categorizer
  - `create_journal_entry` — Create Journal Entry
  - `pipeline_insights` — Pipeline Insights

- **Coming soon / not yet executable**
  - `operations.update_ticket_status` — Update Ticket Status
  - `operations.update_ticket_priority` — Update Ticket Priority
  - `operations.assign_resource` — Assign Resource
  - `operations.create_ticket` — Create Ticket
  - `reconciliation_helper` — Reconciliation Helper
  - `owner_report_narrator` — Owner Report Narrator
  - `collection_drafter` — Collection Drafter
  - `payment_risk_predictor` — Payment Risk Predictor
  - `work_order_triage` — Work Order Triage
  - `schedule_optimizer` — Schedule Optimizer
  - `document_expiry_check` — Document Expiry Check
  - `lead_scoring` — Lead Scoring
  - `followup_scheduler` — Follow-up Scheduler
  - `campaign_analytics` — Campaign Analytics
  - `audience_segmentation` — Audience Segmentation
  - `draft_campaign` — Draft Campaign
  - `compliance_monitor` — Compliance Monitor

### Industry skills

- **Active**
  - `approve_application` — Approve Application
  - `send_renewal_offer` — Send Renewal Offer
  - `get_property_summary` — Get Property Summary
  - `get_vacancy_rate` — Get Vacancy Rate
  - `pm.record_payment` — Record Payment
  - `pm.apply_late_fee` — Apply Late Fee
  - `pm.generate_rent_charges` — Generate Rent Charges
  - `pm.get_overdue_tenants` — Get Overdue Tenants
  - `create_listing` — Create Listing
  - `create_listings_bulk` — Create Listings (Bulk)
  - `send_screening_consent` — Send Screening Consent
  - `send_screening_consent_bulk` — Send Screening Consent (Bulk)
  - `send_lease_document` — Send Lease Document
  - `pm.assign_vendor` — Assign Vendor
  - `pm.update_maintenance_status` — Update Maintenance Status
  - `pm.update_maintenance_priority` — Update Maintenance Priority
  - `pm.create_work_order` — Create Work Order
  - `pm.send_rent_reminders` — Send Rent Reminders

- **Coming soon / not yet executable**
  - `lease_renewal_scanner` — Lease Renewal Scanner
  - `screening_workflow` — Screening Workflow
  - `vacancy_alert` — Vacancy Alert
  - `maintenance_prioritizer` — Maintenance Prioritizer
  - `property_inspection` — Property Inspection
  - `late_payment_detector` — Late Payment Detector
  - `rent_roll_reconciliation` — Rent Roll Reconciliation
  - `listing_optimizer` — Listing Optimizer
  - `syndication_monitor` — Syndication Monitor
  - `lease_compliance_audit` — Lease Compliance Audit

## Unregistered and unaligned
- Unregistered canonical skills: **none**
- Registry-only canonical keys: **none**
- No manifest skills are present without registry entries at this snapshot.

## Alias map (legacy -> canonical)
- `accept_renewal` -> `lease.accept_renewal`
- `accounting.add_deduction` -> `accounting.security_deposit_add_deduction`
- `accounting.finalize` -> `accounting.security_deposit_finalize`
- `accounting.receive` -> `accounting.security_deposit_receive`
- `accounting.return` -> `accounting.security_deposit_return`
- `accounting.return_` -> `accounting.security_deposit_return`
- `apply_late_fee` -> `pm.apply_late_fee`
- `assign_vendor` -> `pm.assign_vendor`
- `bill_approve` -> `billing.bill_approve`
- `bill_cancel` -> `billing.bill_cancel`
- `bill_pay` -> `billing.bill_pay`
- `billing.approve` -> `billing.bill_approve`
- `billing.cancel` -> `billing.bill_cancel`
- `billing.pay` -> `billing.bill_pay`
- `billing_bill_approve` -> `billing.bill_approve`
- `billing_bill_cancel` -> `billing.bill_cancel`
- `billing_bill_pay` -> `billing.bill_pay`
- `create_lease` -> `rental.create_lease`
- `create_work_order` -> `pm.create_work_order`
- `decline_renewal` -> `lease.decline_renewal`
- `deny` -> `rental.deny`
- `deny_application` -> `rental.deny`
- `email_send` -> `pm.send_notice`
- `email_tenants` -> `pm.email_tenants`
- `flag_for_review` -> `operations.flag_for_review`
- `generate_document` -> `lease.generate_document`
- `generate_rent_charges` -> `pm.generate_rent_charges`
- `get_overdue_tenants` -> `pm.get_overdue_tenants`
- `landlord_sign` -> `lease.landlord_sign`
- `lead.add_note` -> `lead.add_activity`
- `lead.convert` -> `lead.convert_to_application`
- `lead_add_activity` -> `lead.add_activity`
- `lead_complete_tour` -> `lead.complete_tour`
- `lead_convert_to_application` -> `lead.convert_to_application`
- `lead_mark_lost` -> `lead.mark_lost`
- `lead_schedule_tour` -> `lead.schedule_tour`
- `maintenance.accept` -> `maintenance.work_order_complete`
- `maintenance.add_note` -> `maintenance.work_order_add_note`
- `maintenance.complete` -> `maintenance.work_order_complete`
- `maintenance.complete_work_order` -> `maintenance.work_order_complete`
- `maintenance.status` -> `operations.update_ticket_status`
- `maintenance.update_status` -> `operations.update_ticket_status`
- `move_out` -> `lease.move_out`
- `offer_renewal` -> `lease.offer_renewal`
- `record_payment` -> `pm.record_payment`
- `request_renewal` -> `lease.request_renewal`
- `run_screening` -> `rental.run_screening`
- `screening.send_consent` -> `send_screening_consent`
- `security_deposit_add_deduction` -> `accounting.security_deposit_add_deduction`
- `security_deposit_finalize` -> `accounting.security_deposit_finalize`
- `security_deposit_receive` -> `accounting.security_deposit_receive`
- `security_deposit_return` -> `accounting.security_deposit_return`
- `securitydeposit_receive` -> `accounting.security_deposit_receive`
- `securitydeposit_return` -> `accounting.security_deposit_return`
- `send_for_signing` -> `lease.send_for_signing`
- `send_notice` -> `pm.send_notice`
- `send_rent_reminder_bulk` -> `pm.send_rent_reminders`
- `update_maintenance_priority` -> `pm.update_maintenance_priority`
- `update_maintenance_status` -> `pm.update_maintenance_status`
- `vendor.accept` -> `vendor.work_order_accept`
- `vendor.accept_work_order` -> `vendor.work_order_accept`
- `vendor.add_note` -> `vendor.work_order_add_note`
- `vendor.add_work_order_note` -> `vendor.work_order_add_note`
- `vendor.complete` -> `vendor.work_order_complete`
- `vendor.complete_work_order` -> `vendor.work_order_complete`
- `vendor.reject` -> `vendor.work_order_reject`
- `vendor.reject_work_order` -> `vendor.work_order_reject`
- `vendor.start_work` -> `vendor.work_order_start`
- `vendor.start_work_order` -> `vendor.work_order_start`
- `vendor_work_order_status` -> `operations.update_ticket_status`

## Suggested next step
- Keep `operations.*` and all `coming_soon` entries as-is for now.
- Decide the next batch only from explicit business-priority pairs that correspond to known, working API behavior.

