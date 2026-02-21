# Onyx PM — Product Roadmap

**Last Updated:** February 21, 2026

---

## Completed ✅



### Corporate Homepage & Marketing Landing (February 2026)

- [x] Add corporate domain-aware landing mode in `frontend/src/services/domainContext.js` (`isCorporateDomain`).
- [x] Add `/corporate` and `/ai` landing routes and corporate home selection in `frontend/src/App.js`.
- [x] Implement full `CorporateHomePage` with full-bleed hero topology canvas and updated card feed/navigation behavior.
- [x] Update `README.md` front-end architecture and route index to match implemented pages and flows.

### Post-README delta (February 17, 2026)

- [x] Add organization vertical support (`property_management`, `field_services`, `point_of_sale`, `nonprofit`) with UI config and branding hooks (`verticalConfig`, `Layout`, `userContext`)
- [x] Introduce role modernization (`admin`, `tenant`, `staff`) and migration path from legacy role labels (`landlord`/`vendor`)
- [x] Expand agent command center to include task preview/execute/review flow and dashboard batch controls
- [x] Add `/api/agent/chat`, task summary endpoints, and `/agent/tasks/*` compatibility routes
- [x] Add `run_agents` management command for automated AgentTask scans with optional preview enrichment
- [x] Expand `create_admin` seeding to include demo tenant/vendor + Field Services org/profile scaffolding
- [x] Add `/fs/*` route surface and workspace shell pages in `frontend/src/pages/fs`

### Service Pro (SP) Vertical — Completed ✅

#### Multi-Vertical Architecture
- [x] Organization model extended with vertical field (`property_management` / `field_services`)
- [x] Domain-based routing: `onyx-pm.com` → PM, `onyx-sp.com` → SP
- [x] Domain detection utility (`domainContext.js`)
- [x] Conditional sidebar navigation based on vertical
- [x] Conditional Dashboard (command center tabs, quick actions, agent channels, suggestions)
- [x] SP-specific landing page (`SPLandingPage.js`)
- [x] SP-specific registration flow with trade type selection (`SPRegisterPage.js`)
- [x] Teal Pro color scheme for SP vertical (`#14B8A6` primary)
- [x] Rebranded from "Field Services (FS)" to "Service Pro (SP)"

#### SP Data Models
- [x] `FSCustomer` model (`company`, `address`, `source`, `type`)
- [x] `WorkOrder` model (status lifecycle, priority, scheduling, costs, technician assignment)
- [x] `PricebookCategory` + `PricebookItem` models (SKU, pricing, margins, tax)
- [x] `Estimate` + `EstimateLineItem` models (multi-line estimates with pricebook integration)
- [x] `ServiceAgreement` + `ServiceAgreementLineItem` models (recurring contracts)
- [x] `Technician` model (internal staff + contractors)
- [x] `Lead` model (sales pipeline with temperature tracking)
- [x] `Review` model (multi-platform: Google/Yelp/Facebook, response tracking)
- [x] `Campaign` model (email/SMS, audience targeting, send stats)

#### SP API Layer
- [x] All SP ViewSets in `fs_views.py` with CRUD + custom actions
- [x] Summary/stats endpoints for dashboard cards
- [x] Estimate workflow actions (`send`, `approve`, `decline`, `convert`)
- [x] Review actions (`respond`, `request_review`)
- [x] Campaign actions (`send`, `duplicate`, `templates`)
- [x] All endpoints under `/api/fs/` namespace

#### SP Frontend Pages
- [x] Schedule page (Day/Week/Month views, technician filters, unassigned jobs sidebar)
- [x] Dispatch Board (daily operations, technician job cards, status management)
- [x] Jobs page (work order table with status/priority, search, filters)
- [x] Customers page (customer database, search, source filtering)
- [x] Technicians page (internal + contractors, tabs, status indicators)
- [x] Estimates page (estimate table with status workflow, stats bar)
- [x] Pricebook page (category sidebar, item table with pricing/margins)
- [x] Service Agreements page (recurring contracts, stats, status management)
- [x] Reviews & Reputation page (multi-platform reviews, rating distribution, respond flow)
- [x] Campaigns page (campaign cards, stats, create/edit/send/duplicate)
- [x] Leads page (shared with PM, seeded with SP data)

#### SP Seed Data & Automation
- [x] `seed_fs_data` command with `--only` flag (`customers`, `work-orders`, `pricebook`, `estimates`, `marketing`, `leads`, `agreements`)
- [x] `seed_work_orders` command for schedule demo data
- [x] `seed_agent_tasks --vertical=fs` for SP command center
- [x] `build.sh` updated with SP seed commands for production deployment
- [x] `create_admin` command creates demo-fs user with `ROLE_ADMIN` + SP organization

#### SP Agent System
- [x] SP-specific agent channels (Job Scheduling, Customer Follow-up, Bookkeeping, Estimates, Reviews, Marketing)
- [x] SP-specific command center tabs (All, Active, Schedule, Jobs, Estimates, Customers)
- [x] SP-specific quick action buttons (New Job, New Estimate, New Customer, Schedule, Dispatch, Pricebook)
- [x] SP-specific command suggestions

### AI Command Center & Agent System

- [x] AI-powered command center with natural language chat (slash key shortcut)
- [x] Dual LLM support: Anthropic Claude (primary) with OpenAI GPT-4.1-mini fallback
- [x] Tool-calling agent architecture (skills execute real backend actions)
- [x] 6 default agent channels: Collections, Leasing, Maintenance, Bookkeeping, Compliance, Marketing
- [x] Agent profile CRUD with custom channel, icon color, description, skill selection
- [x] Automated property scanning with configurable frequency (1-60 min intervals)
- [x] AI-enhanced scanning (LLM rewrites scan results with contextual analysis)
- [x] Channel-filtered skills in agent builder
- [x] Skills library: send_notice, apply_late_fee, record_payment, get_overdue_tenants, approve_application, send_renewal_offer, assign_vendor, get_revenue_summary, generate_rent_charges, get_property_summary, get_vacancy_rate, send_message, email_tenants
- [x] Agent task management (pending/in_progress/completed/dismissed)
- [x] Task summary dashboard with per-channel breakdowns
- [x] Custom skill backend model (template-based: send_email, generate_document, schedule_followup, update_status, log_note, send_sms)

### Billing & Monetization

- [x] Three-tier pricing model: Basic (free), Pro ($49/user/mo), Enterprise ($99/user/mo)
- [x] Stripe subscription checkout session integration
- [x] Stripe webhook handler (checkout.session.completed, subscription.updated, subscription.deleted, invoice.payment_failed)
- [x] Stripe customer portal integration for subscription management
- [x] Plan enforcement: unit limits, staff user limits, AI token budgets
- [x] AI usage tracking model (AIUsageLog) with per-org token consumption
- [x] AI usage summary API endpoint with monthly/daily/provider breakdowns
- [x] ACH bank payment support for rent payments (us_bank_account via Stripe)

### Admin & Settings

- [x] Settings & Admin panel with 5 tabs: Organization, Billing & Plan, Team Members, AI & Agents, Data & Security
- [x] Organization profile management (company name, property types, portfolio size)
- [x] Plan upgrade/downgrade UI with 3-column plan comparison cards
- [x] Team member management with role assignment and removal
- [x] AI usage dashboard with token budget progress bars
- [x] Role-based access control: Admin, Manager, Accountant, Maintenance, Read-only, Tenant, Vendor
- [x] Permission classes: IsManagerOrAbove, IsAccountantOrAbove, IsMaintenanceStaff, CanAccessAccounting, IsNotReadOnly
- [x] Module gating: accounting suite hidden for non-Enterprise plans, upgrade page for restricted features
- [x] Plan limit enforcement on unit creation and user invitation

### Registration & Onboarding

- [x] Enhanced registration: company name, phone, property types (multi-select), portfolio size range, referral source
- [x] Email verification flow via Resend with verification page
- [x] Terms of Service and Privacy Policy pages (Onyx Systems LLC)
- [x] Registration requires ToS/Privacy acceptance checkbox
- [x] Onboarding wizard with "Import existing data" vs "Start fresh" choice
- [x] CSV data import wizard for properties, tenants, leases, payments (with column mapping and preview)
- [x] Password reset flow (forgot password + reset via email token)

### Platform Hardening

- [x] Light mode as default theme
- [x] Theme-aware styling across all pages (Dashboard, Listings, Applications, Screenings, Leases, Tenants, Maintenance, Templates, Documents, Vendors, Messages, Accounting, Payments, Command Center)
- [x] Sentry error monitoring integration (backend + frontend, env-var gated)
- [x] API rate limiting on AI chat and scan endpoints
- [x] Global API error handling with toast notifications
- [x] Loading states (spinners) on key list pages
- [x] SEO meta tags, Open Graph, Twitter cards
- [x] Legal footer: © 2026 Onyx Systems LLC
- [x] JWT HMAC key length warning noted (needs SECRET_KEY update for production)

### Marketing & Listings

- [x] Leads management with Kanban board
- [x] Listing syndication framework
- [x] Bills & Vendors management (bills tracking, vendor directory, work orders)

### In-progress (this cycle)

- [ ] Replace Field Services placeholder screens with connected backend-backed CRUD flows
- [ ] Add agent execution safety/audit behavior for bulk actions before broader rollout

### Core Platform
- [x] Multi-tenant Django + React app with JWT auth
- [x] Role-based access (admin/tenant/staff)
- [x] Organization-scoped data isolation
- [x] Production deployment on Railway (www.onyx-pm.com)
- [x] Dark theme UI with MUI components

### Portfolio Management
- [x] Properties CRUD with address, type, unit count
- [x] Units CRUD with bedrooms, bathrooms, sqft, rent
- [x] Tenant management with contact info

### Leasing Pipeline (End-to-End)
- [x] Public listing pages for vacant units (toggle is_listed, auto-generate slug)
- [x] Public listings browse page (/browse-listings)
- [x] Multi-step rental application form (6 steps: personal, residence, employment, details, references, review & sign)
- [x] Landlord application review with approve/deny
- [x] Tenant screening with consent flow (public consent page via unique token, mock data)
- [x] Lease creation from approved application
- [x] Lease document generation (HTML-based)
- [x] Lease signing flow with e-signatures (public signing page via token)
- [x] Guided lease workflow stepper (6 steps: created → document → sent → tenant signed → landlord signed → active)

### Payments
- [x] Stripe integration (test mode) with tenant Pay Rent page
- [x] Payment confirmation with Stripe payment intents
- [x] Landlord payment/accounting visibility

### Accounting (Phase 1 — Double-Entry Foundation)
- [x] Extended AccountingCategory to serve as Chart of Accounts (account_code, account_type, normal_balance, hierarchy)
- [x] JournalEntry + JournalEntryLine models (balanced debit/credit)
- [x] AccountingPeriod model with lock/unlock
- [x] RecurringTransaction model with templates
- [x] Default chart of accounts seeded (Assets, Liabilities, Equity, Revenue, Expenses with sub-accounts)
- [x] Journal entry CRUD + post/reverse/void endpoints
- [x] Quick transaction endpoints (record income, record expense, transfer)
- [x] Reporting endpoints: P&L, balance sheet, trial balance, cash flow, general ledger, rent roll, tax summary, owner statements
- [x] 5-tab Accounting UI: Dashboard, Transactions, Chart of Accounts, Reports, Rent Roll
- [x] Stripe payment → auto-create journal entry integration
- [x] Management command `cleanup_accounts` for duplicate AccountingCategory cleanup
- [x] Chart of Accounts frontend display now supports hierarchical rendering, indentation, and account code visibility
- [x] Rent roll API/UI now returns and renders `property_name` + `unit_number`

### Operations
- [x] Maintenance request system (tenant submission, landlord management)
- [x] Document management
- [x] In-app messaging (supports tenants with/without accounts)

### Vendor Management & Work Orders
- [x] Vendor profiles with invite-driven onboarding
- [x] Vendor portal route for login and onboarding actions
- [x] Vendor management dashboard and vendor filtering
- [x] Work order lifecycle (create, assign, track, complete)
- [x] Vendor invoice creation, approval, rejection, and paid workflow

### Leads & Automation
- [x] Lead pipeline with stage progression, source, and activity tracking
- [x] Lead summary and pipeline analytics
- [x] Agent skills/tasks infrastructure for automated operational workflows
- [x] Agent task review and execution from landlord dashboard feed

### AutoPay
- [x] Tenant autopay setup intent and enrollment APIs
- [x] Autopay status, update, and cancellation APIs

### Bank Accounting Extensions
- [x] Transaction import upload, mapping, and staged review
- [x] Auto-classification rule engine for imported rows
- [x] Bank reconciliation API and matching workflows
- [x] Accounting UI support for import flow and reconciliation tabs

### Notifications
- [x] Email notification system (10 notification types wired into views)
- [x] HTML email template with Onyx PM branding
- [x] Console backend for dev (prints to terminal)

### UI/UX
- [x] Collapsible grouped sidebar (Leasing, Operations, Finance)
- [x] Landing page with animated logo and particle effects
- [x] Logo integration (transparent PNG, mix-blend-mode)
- [x] Conversational Agent Feed in Dashboard for task review and execution

---

## Phase 7: Immediate Priorities (Pre-Launch)

- [ ] Create Stripe products and prices in Stripe Dashboard (Pro monthly/yearly, Enterprise monthly/yearly)
- [ ] Register Stripe webhook endpoint in Stripe Dashboard and set STRIPE_WEBHOOK_SECRET
- [ ] Configure production Resend API key in Railway
- [ ] End-to-end production testing of signup -> verify -> onboarding -> first value flow
- [x] Corporate homepage modernization for brand marketing path (marketing/public landing)
- [ ] Update SECRET_KEY to 32+ byte key for production JWT security
- [ ] Set up Sentry project and configure SENTRY_DSN in Railway for both backend and frontend
- [ ] Seed data review: ensure demo account showcases all features effectively

---

## Phase 2: SP Polish & Production Readiness 🔄

### PM/Platform items moved to completed
- [x] Fix Chart of Accounts tree display
- [x] Bank account model and manual bank account management UI

### SP UI Polish (In Progress)
- [ ] Schedule page: Fix calendar data rendering (jobs not appearing on Day/Week/Month views)
- [ ] Schedule page: Current time indicator, compact time slots, job blocks on calendar
- [ ] Dispatch page: Full redesign with technician row layout, compact job cards, timeline view
- [ ] Jobs page: Fix action button alignment, overflow menu for secondary actions
- [ ] Customers page: Avatar initials, clickable names, detail drawer, filter chips
- [ ] Technicians page: Detail drawer, performance stats, realistic seed data
- [ ] Pricebook page: Fix margin calculation display, SKU codes, sortable columns
- [ ] Reviews page: Platform-colored borders, reviewer avatars, inline response display
- [ ] Campaigns page: Progress bars for open/click rates, proper create/edit dialog
- [ ] Dashboard: Add remaining agent channels (Bookkeeping, Estimates, Reviews, Marketing)
- [ ] Dashboard: Seed and display command center feed with agent tasks

### SP Data Quality
- [ ] Estimate titles: Replace generic "FS Demo" titles with realistic service descriptions
- [ ] Technician seed data: Create named technicians with specialties instead of "Premier Plumbing Co."
- [ ] Service agreement seed data: Populate with realistic recurring contracts
- [ ] Lead seed data: Populate with realistic service inquiry leads

---

## Phase 3: Advanced Accounting Features

### Recurring & Automation
- [x] Recurring transaction model with templates (model exists, scheduler pending)
- [x] Recurring transaction scheduler (auto-create monthly expenses like mortgage, insurance)
- [x] Late fee automation (auto-apply from LateFeeRule, create journal entries)
- [x] Rent charge automation (auto-create monthly rent receivables)

### Loans & Fixed Assets
- [ ] Loan model (lender, principal, interest rate, payment schedule)
- [ ] Loan payment split (principal vs interest vs escrow)
- [ ] Fixed asset tracking with depreciation schedules
- [ ] Mid-month straight-line depreciation calculation

### Reports & Exports
- [x] Export payment receipts and generated lease/template documents to PDF
- [ ] Export accounting reports to PDF (P&L, balance sheet, trial balance, general ledger, rent roll, tax, owner statements) via API + UI wiring
- [ ] Export reports to XLSX
- [ ] Schedule E tax report (IRS-ready format)
- [ ] 1099 generation for vendors
- [ ] Owner/investor statement PDF generation in owner-facing workflows
- [ ] Comparative reports (month-over-month, year-over-year)

### Audit & Compliance
- [ ] Audit trail for all financial transactions
- [ ] Immutable journal entries (no hard delete, only reverse/void)
- [ ] User action logging

---

## Phase 4: Tenant Experience

### Tenant Portal Improvements
- [x] View active lease details and documents
- [x] Full payment history with receipts
- [x] Maintenance request tracking with status updates
- [x] Lease renewal requests
- [x] Auto-pay enrollment (recurring Stripe charges)

### Communication
- [x] Configure Resend email integration (done)
- [ ] Complete Resend production sender hardening (domain verification + DNS monitoring)
- [ ] SMS notifications (Twilio)
- [ ] Tenant onboarding email sequence
- [x] Rent reminder emails (notification system wired)
- [ ] Scheduler wiring/monitoring for rent reminder command in all environments

---

## Phase 5: Platform Polish

### Mobile Responsiveness
- [x] Responsive pass across core app shell/pages (sidebar, forms, dialogs, tables)
- [x] Mobile-optimized tenant portal routes and layouts
- [ ] Device QA pass (iOS/Android/tablet) and touch-gesture regression testing

### Security Hardening
- [x] Rate limiting on token + password reset endpoints
- [ ] Rate limit registration endpoint route
- [x] Password reset flow with email verification
- [x] Email verification on registration
- [ ] Two-factor authentication (optional)
- [x] CSRF/security-header baseline hardening in Django settings

### Performance
- [x] Global DRF pagination baseline configured (PageNumberPagination, page size 25)
- [ ] Pagination audit and explicit controls on all list views
- [ ] Database query optimization (select_related, prefetch_related)
- [ ] Frontend code splitting / lazy loading
- [ ] CDN for static assets

---

## Phase 6: Growth & Integrations

### Listing Syndication
- [x] Internal syndication module (publish records, activate/pause, feed endpoint, analytics dashboard)
- [ ] Push listings to Zillow (requires partner API approval)
- [ ] Push listings to Apartments.com
- [ ] Push listings to Realtor.com
- [ ] Inbound lead capture from syndicated listings

### Real Screening Integration
- [ ] Certn API integration (requires business approval)
- [ ] Real credit reports
- [ ] Real criminal background checks
- [ ] Eviction history checks

### AI Features
- [ ] AI maintenance triage (categorize, prioritize, suggest vendors)
- [ ] AI financial insights (spending trends, anomaly detection)
- [ ] AI lease assistant (answer tenant questions about their lease)
- [ ] AI bookkeeping assistant (auto-categorize transactions)

### Enterprise Features
- [ ] Full chart of accounts customization
- [ ] Multi-entity support (multiple LLCs)
- [ ] Role-based permissions (admin, accountant, maintenance, read-only)
- [ ] API access for third-party integrations
- [ ] White-label option

---

## Phase 7: SP Advanced Features

### Mobile Technician App
- [ ] Technician mobile view (today's jobs, navigation, job completion)
- [ ] On-site estimate builder with pricebook integration
- [ ] Photo capture and attachment to work orders
- [ ] Customer signature capture on completion
- [ ] GPS time tracking and travel logging

## Phase 8: SP Integrations
- [ ] QuickBooks Online sync (invoices, payments, chart of accounts)
- [ ] Google Business Profile integration (real review sync)
- [ ] Stripe payment processing for invoices
- [ ] Twilio SMS for appointment reminders and "on my way" notifications
- [ ] Google Maps / route optimization for dispatch

## Phase 9: SP Reporting & Analytics
- [ ] Technician performance reports (jobs completed, revenue, ratings)
- [ ] Revenue by service type / trade / customer
- [ ] Customer lifetime value tracking
- [ ] Marketing campaign ROI tracking
- [ ] Seasonal demand forecasting

## Phase 10: Healthcare Vertical (Onyx HC)
- [ ] Healthcare-specific models and workflows
- [ ] Electric Blue color scheme (`#3B82F6` primary)
- [ ] HC-specific landing page and registration flow
- [ ] Domain: onyx-hc.com

---

## Development Principles

1. **Phase incrementally** — ship working features, don't build everything at once
2. **Extend, don't rebuild** — add to existing models rather than replacing them
3. **Test before committing** — run locally, check for errors, then push
4. **Keep the README updated** — after major features, update README.md for agent context
5. **Stack discipline** — Django + React + MUI only. No new frameworks without explicit decision.
6. **Use Codex effectively** — detailed prompts with stack reminders, review output before committing


