# Onyx — Product Roadmap

**Last Updated:** February 21, 2026

---

## Completed ?

### Core Platform
- [x] Multi-tenant Django + React app with JWT auth
- [x] Role-based access (admin/tenant/staff)
- [x] Organization-scoped data isolation
- [x] Production deployment on Railway (www.onyx-pm.com, www.onyx-sp.com)
- [x] Light mode default with dark theme toggle
- [x] Domain-based routing for PM/SP/Corporate verticals

### Portfolio Management
- [x] Properties CRUD with address, type, unit count
- [x] Units CRUD with bedrooms, bathrooms, sqft, rent
- [x] Tenant management with contact info

### Leasing Pipeline (End-to-End)
- [x] Public listing pages for vacant units (toggle is_listed, auto-generate slug)
- [x] Public listings browse page (/browse-listings)
- [x] Multi-step rental application form (6 steps)
- [x] Landlord application review with approve/deny
- [x] Tenant screening with consent flow (public consent page via unique token, mock data)
- [x] Lease creation from approved application
- [x] Lease document generation (HTML-based)
- [x] Lease signing flow with e-signatures (public signing page via token)
- [x] Guided lease workflow stepper (6 steps)

### Payments
- [x] Stripe integration (test mode) with tenant Pay Rent page
- [x] Payment confirmation with Stripe payment intents
- [x] Landlord payment/accounting visibility
- [x] ACH bank payment support (us_bank_account via Stripe)

### Accounting (Double-Entry Foundation)
- [x] Extended AccountingCategory as Chart of Accounts (account_code, account_type, normal_balance, hierarchy)
- [x] JournalEntry + JournalEntryLine models (balanced debit/credit)
- [x] AccountingPeriod model with lock/unlock
- [x] RecurringTransaction model with templates and scheduler
- [x] Default chart of accounts seeded
- [x] Journal entry CRUD + post/reverse/void endpoints
- [x] Quick transaction endpoints (record income, record expense, transfer)
- [x] Reporting: P&L, balance sheet, trial balance, cash flow, general ledger, rent roll, tax summary, owner statements
- [x] 5-tab Accounting UI: Dashboard, Transactions, Chart of Accounts, Reports, Rent Roll
- [x] Stripe payment ? auto-create journal entry integration
- [x] Recurring transaction scheduler (auto-create monthly expenses)
- [x] Late fee automation (auto-apply from LateFeeRule, create journal entries)
- [x] Rent charge automation (auto-create monthly rent receivables)
- [x] Bank import upload, mapping, staged review, and booking
- [x] Auto-classification rule engine for imported rows
- [x] Bank reconciliation API and matching workflows
- [x] PDF payment receipts and template-based document generation

### Tenant Portal
- [x] View active lease details and documents
- [x] Full payment history with PDF receipts
- [x] Maintenance request tracking with status updates and commenting
- [x] Lease renewal requests
- [x] Auto-pay enrollment (recurring Stripe charges)

### Vendor Management & Work Orders
- [x] Vendor profiles with invite-driven onboarding
- [x] Vendor portal route for login and onboarding actions
- [x] Work order lifecycle (create, assign, track, complete)
- [x] Vendor invoice creation, approval, rejection, and paid workflow

### Leads & Automation
- [x] Lead pipeline with stage progression, source, and activity tracking
- [x] Lead summary and pipeline analytics
- [x] Agent skills/tasks infrastructure for automated operational workflows

### Operations
- [x] Maintenance request system (tenant submission, landlord management)
- [x] Document management
- [x] In-app messaging (supports tenants with/without accounts)
- [x] Internal syndication dashboard/feed/analytics

### Notifications
- [x] Email notification system (10 notification types)
- [x] HTML email template with Onyx PM branding
- [x] Rent reminder emails (notification system wired)
- [x] Email verification flow via Resend
- [x] Password reset flow (forgot password + reset via email token)

### AI Command Center & Agent System
- [x] AI-powered command center with natural language chat
- [x] Dual LLM support: Anthropic Claude (primary) with OpenAI fallback
- [x] Tool-calling agent architecture (skills execute real backend actions)
- [x] 6 default agent channels: Collections, Leasing, Maintenance, Bookkeeping, Compliance, Marketing
- [x] Agent profile CRUD with custom channel, icon color, description, skill selection
- [x] Automated property scanning with configurable frequency
- [x] Skills library: send_notice, apply_late_fee, record_payment, get_overdue_tenants, approve_application, send_renewal_offer, assign_vendor, get_revenue_summary, generate_rent_charges, get_property_summary, get_vacancy_rate, send_message, email_tenants
- [x] Agent task management (pending/in_progress/completed/dismissed)
- [x] Custom skill backend model (template-based)

### Billing & Monetization
- [x] Three-tier pricing model: Basic (free), Pro ($49/user/mo), Enterprise ($99/user/mo)
- [x] Stripe subscription checkout session integration (code complete)
- [x] Stripe webhook handler (code complete)
- [x] Stripe customer portal integration (code complete)
- [x] Plan enforcement: unit limits, staff user limits, AI token budgets
- [x] AI usage tracking model (AIUsageLog) with per-org token consumption

### Admin & Settings
- [x] Settings panel with 5 tabs: Organization, Billing & Plan, Team Members, AI & Agents, Data & Security
- [x] Plan upgrade/downgrade UI
- [x] Team member management with role assignment
- [x] Role-based access control: Admin, Manager, Accountant, Maintenance, Read-only, Tenant, Vendor
- [x] Module gating: accounting suite hidden for non-Enterprise plans

### Registration & Onboarding
- [x] Enhanced registration: company name, phone, property types, portfolio size, referral source
- [x] Email verification flow via Resend (code complete — see known issues)
- [x] Terms of Service and Privacy Policy pages
- [x] Onboarding wizard with "Import existing data" vs "Start fresh" choice (code complete — see known issues)
- [x] CSV data import wizard for properties, tenants, leases, payments
- [x] Password reset flow

### Platform Hardening
- [x] Sentry error monitoring integration (backend + frontend, env-var gated — not yet configured in prod)
- [x] API rate limiting on AI chat, scan, token, and password reset endpoints
- [x] Global API error handling with toast notifications
- [x] SEO meta tags, Open Graph, Twitter cards
- [x] Responsive pass across core app shell/pages
- [x] Global DRF pagination baseline configured

### Service Pro (SP) Vertical
- [x] Organization model extended with vertical field
- [x] Domain-based routing: `onyx-pm.com` ? PM, `onyx-sp.com` ? SP
- [x] Conditional sidebar, dashboard, landing page by vertical
- [x] SP registration flow with trade type selection
- [x] Teal Pro color scheme (`#14B8A6`)
- [x] SP data models: FSCustomer, WorkOrder, PricebookCategory, PricebookItem, Estimate, EstimateLineItem, ServiceAgreement, ServiceAgreementLineItem, Technician, Lead, Review, Campaign
- [x] SP API layer: all ViewSets in `fs_views.py` with CRUD + custom actions
- [x] SP frontend pages: Schedule, Dispatch, Jobs, Customers, Technicians, Estimates, Pricebook, Service Agreements, Reviews & Reputation, Campaigns, Leads
- [x] SP seed data commands: `seed_fs_data`, `seed_work_orders`, `seed_agent_tasks --vertical=fs`
- [x] SP agent channels and command center tabs

### Corporate & Marketing
- [x] Corporate domain-aware landing (`CorporateHomePage`)
- [x] `/corporate` and `/ai` landing routes
- [x] Feature marketing pages (Listings, Leasing, Accounting, Payments, Screening, Maintenance)
- [x] Blog, About, Why Onyx, Careers, Contact pages

---

## ?? BETA LAUNCH BLOCKERS (Fix by Monday Feb 23)

> These are production issues discovered during the February 21, 2026 pre-launch audit.
> Nothing else should be worked on until these are resolved.

### Critical Path — Must Fix

- [ ] **Fix onboarding flow**: "Go to Dashboard" button loops to step 1; "Skip setup for now" does not navigate. Every new user is trapped.
- [ ] **Fix email verification enforcement**: Users can log in without verifying. Registration may not be sending verification email. Must enforce verification before allowing login.
- [ ] **Fix SP onboarding**: SP users see PM property/tenant onboarding — need to either create SP-specific onboarding or route SP users directly to dashboard.
- [ ] **Optimize dashboard load time**: Dashboard data takes unacceptably long to load. Audit API calls, add `select_related`/`prefetch_related`, consider parallel fetching on frontend.

### Infrastructure Config — Must Complete

- [ ] **Create Stripe products/prices**: Create Pro monthly/yearly and Enterprise monthly/yearly products in Stripe Dashboard. Set `STRIPE_PRO_MONTHLY_PRICE_ID`, `STRIPE_PRO_YEARLY_PRICE_ID`, `STRIPE_ENT_MONTHLY_PRICE_ID`, `STRIPE_ENT_YEARLY_PRICE_ID` in Railway.
- [ ] **Register Stripe webhook**: Point webhook at `https://www.onyx-pm.com/api/billing/webhook/`, set `STRIPE_WEBHOOK_SECRET` in Railway.
- [ ] **Set up Sentry**: Create Sentry project, set `SENTRY_DSN` in Railway for both backend and frontend services.

### Seed Data Gaps — Should Fix

- [ ] **PM seed data gaps**: Seed data for Syndication, Vendors, Messages, Bills, Accounting Transactions, Bank Accounts/Transactions — these sections are empty in the demo account.
- [ ] **SP seed data verification**: Verify SP seed data renders correctly once onboarding loop is fixed. Likely needs additional seeding for a complete demo experience.

### Nice-to-Have Before Monday

- [ ] Rate limit registration endpoint (currently unthrottled)
- [ ] Smoke test all accounting reports with fresh org (no errors on empty data)
- [ ] Verify domain routing works correctly for onyx-sp.com through Railway proxy
- [ ] Test agent chat error handling when Anthropic key is missing (confirm OpenAI fallback is clean)

---

## Phase 2: Post-Launch Stabilization (Week of Feb 24)

### SP UI Polish
- [ ] Schedule page: Fix calendar data rendering (jobs not appearing on Day/Week/Month views)
- [ ] Schedule page: Current time indicator, compact time slots, job blocks
- [ ] Dispatch page: Full redesign with technician row layout, timeline view
- [ ] Jobs page: Fix action button alignment, overflow menu
- [ ] Customers page: Avatar initials, clickable names, detail drawer, filter chips
- [ ] Technicians page: Detail drawer, performance stats
- [ ] Pricebook page: Fix margin calculation display, SKU codes, sortable columns
- [ ] Reviews page: Platform-colored borders, reviewer avatars, inline response display
- [ ] Campaigns page: Progress bars for open/click rates, create/edit dialog
- [ ] Dashboard: Remaining agent channels (Bookkeeping, Estimates, Reviews, Marketing)

### SP Data Quality
- [ ] Estimate titles: Replace generic "FS Demo" with realistic service descriptions
- [ ] Technician seed data: Named technicians with specialties
- [ ] Service agreement seed data: Realistic recurring contracts
- [ ] Lead seed data: Realistic service inquiry leads

### Production Hardening
- [ ] Complete Resend production sender hardening (domain verification + DNS monitoring)
- [ ] Rate limit registration endpoint
- [ ] Pagination audit on all list views
- [ ] Database query optimization pass (`select_related`, `prefetch_related`)
- [ ] Frontend code splitting / lazy loading

---

## Phase 3: Advanced Accounting Features

### Loans & Fixed Assets
- [ ] Loan model (lender, principal, interest rate, payment schedule)
- [ ] Loan payment split (principal vs interest vs escrow)
- [ ] Fixed asset tracking with depreciation schedules

### Reports & Exports
- [ ] Wire financial PDF report views (`report_pdf_views.py`) into `urls.py` + frontend
- [ ] Export reports to XLSX
- [ ] Schedule E tax report (IRS-ready format)
- [ ] 1099 generation for vendors
- [ ] Owner/investor statement PDF generation
- [ ] Comparative reports (month-over-month, year-over-year)

### Audit & Compliance
- [ ] Audit trail for all financial transactions
- [ ] Immutable journal entries (no hard delete, only reverse/void)
- [ ] User action logging

---

## Phase 4: Communication & Tenant Experience Polish

### Communication
- [ ] SMS notifications (Twilio)
- [ ] Tenant onboarding email sequence
- [ ] Scheduler wiring/monitoring for rent reminder command in all environments

### Security Hardening
- [ ] Two-factor authentication (optional)
- [ ] Device QA pass (iOS/Android/tablet) and touch-gesture regression testing

### Performance
- [ ] CDN for static assets

---

## Phase 5: Growth & Integrations

### Listing Syndication (External)
- [ ] Push listings to Zillow (requires partner API approval)
- [ ] Push listings to Apartments.com
- [ ] Push listings to Realtor.com
- [ ] Inbound lead capture from syndicated listings

### Real Screening Integration
- [ ] Certn API integration (requires business approval)
- [ ] Real credit, criminal, and eviction checks

### AI Feature Expansion
- [ ] AI maintenance triage (categorize, prioritize, suggest vendors)
- [ ] AI financial insights (spending trends, anomaly detection)
- [ ] AI lease assistant (answer tenant questions about their lease)
- [ ] AI bookkeeping assistant (auto-categorize transactions)

---

## Phase 6: SP Advanced Features

### Mobile Technician App
- [ ] Technician mobile view (today's jobs, navigation, completion)
- [ ] On-site estimate builder with pricebook integration
- [ ] Photo capture and attachment to work orders
- [ ] Customer signature capture on completion
- [ ] GPS time tracking and travel logging

### SP Integrations
- [ ] QuickBooks Online sync
- [ ] Google Business Profile integration (real review sync)
- [ ] Stripe payment processing for invoices
- [ ] Twilio SMS for appointment reminders
- [ ] Google Maps / route optimization for dispatch

### SP Reporting & Analytics
- [ ] Technician performance reports
- [ ] Revenue by service type / trade / customer
- [ ] Customer lifetime value tracking
- [ ] Marketing campaign ROI tracking
- [ ] Seasonal demand forecasting

---

## Phase 7: Multi-Vertical ERP Platform

> This phase transforms Onyx from a dual-vertical app into a configurable multi-vertical ERP platform.

### Platform Architecture Migrations

- [ ] **Vertical Registry Pattern**: Formalize `VERTICAL_REGISTRY` config (backend + frontend) that maps vertical slugs to sidebar sections, dashboard widgets, pipeline stages, COA templates, agent channels, seed commands, and branding. Adding a new vertical becomes mostly configuration.
- [ ] **Unified Contact Model**: Introduce polymorphic `Contact` model replacing separate `Tenant`, `FSCustomer`, `Vendor` models. Each vertical-specific model becomes an extension table. Backfill existing data.
- [ ] **Configurable Pipelines**: Abstract `Lead` into generic `PipelineItem` with `pipeline_type` referencing a `PipelineStage` table. Each vertical seeds its own stages. Kanban component reads stages from API.
- [ ] **Module-Gated Routing**: Extend `EnterpriseRoute` pattern to `ModuleRoute` that checks org plan + vertical for module access. Sidebar becomes fully data-driven from vertical registry.
- [ ] **Vertical-Specific Agent Skills**: Formalize skill registration per vertical. Each vertical registers skills into shared agent framework.

### CRM Vertical (onyx-crm.com)
- [ ] Domain: `onyx-crm.com`, Accent: Blue `#3B82F6`
- [ ] Models: Account, Opportunity, Contact, Deal, Pipeline, Activity
- [ ] Pipeline stages: Lead ? Qualified ? Proposal ? Negotiation ? Closed Won/Lost
- [ ] Reuses: Leads (as pipeline engine), Accounting, Documents, Agents, Messaging
- [ ] CRM-specific agent channels: Sales, Forecasting, Account Management
- [ ] CRM dashboard with pipeline value, win rate, forecast

### ITSM Vertical (onyx-it.com)
- [ ] Domain: `onyx-it.com`, Accent: Orange `#F59E0B`
- [ ] Models: Ticket, Asset, SLA, ChangeRequest, KnowledgeArticle, ServiceCatalog
- [ ] Ticket lifecycle: New ? Assigned ? In Progress ? Resolved ? Closed (mirrors WorkOrder pattern)
- [ ] SLA tracking with breach alerts
- [ ] Asset management with lifecycle tracking
- [ ] Reuses: Work Orders (adapted as tickets), Agents, Messaging, Documents
- [ ] ITSM-specific agent channels: Incident Response, Change Management, Asset Tracking

### HR Vertical (onyx-hr.com)
- [ ] Domain: `onyx-hr.com`, Accent: Rose `#F43F5E`
- [ ] Models: Employee, Department, TimeOff, Payroll, Performance, Onboarding
- [ ] Employee lifecycle: Candidate ? Offer ? Onboarding ? Active ? Offboarding
- [ ] Time-off request/approval workflow
- [ ] Payroll integration with accounting (journal entries for payroll)
- [ ] Reuses: Contacts, Accounting, Documents (offer letters, contracts), Messaging
- [ ] HR-specific agent channels: Recruiting, Compliance, Benefits

### Healthcare Vertical (onyx-hc.com)
- [ ] Domain: `onyx-hc.com`, Accent: Blue `#3B82F6`
- [ ] Models: Patient, Appointment, Provider, InsuranceClaim, CareProtocol
- [ ] Reuses: Contacts, Scheduling (from SP), Documents, Billing

### Multi-Vertical Phasing
1. **Month 1 post-beta**: Stabilize PM + SP, formalize vertical registry, extract CRM pipeline from Lead model
2. **Month 2**: Launch CRM vertical (lowest lift — Lead/pipeline already exists)
3. **Month 3**: ITSM vertical (heavily reuses WorkOrder patterns from SP)
4. **Month 4**: HR vertical (new domain models, reuses accounting + documents)
5. **Month 5+**: Healthcare and additional verticals

### Enterprise Features (Cross-Vertical)
- [ ] Full chart of accounts customization per vertical
- [ ] Multi-entity support (multiple LLCs/orgs)
- [ ] API access for third-party integrations
- [ ] White-label option
- [ ] Cross-vertical data sharing (e.g., CRM account linked to PM tenant)

---

## Development Principles

1. **Phase incrementally** — ship working features, don't build everything at once
2. **Extend, don't rebuild** — add to existing models rather than replacing them
3. **Test before committing** — run locally, check for errors, then push
4. **Keep the README updated** — after major features, update README.md for agent context
5. **Stack discipline** — Django + React + MUI only. No new frameworks without explicit decision.
6. **Use Codex effectively** — detailed prompts with stack reminders, chat output before committing
7. **Fix blockers first** — production issues take priority over new features
8. **Vertical-agnostic core** — new platform features should work across all verticals by default
