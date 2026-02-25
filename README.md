# Onyx Property Management

## Context for agents

`onyx` is a full-stack property-management and service-pro application with a Django REST Framework backend and a React SPA frontend.  
The code base is organized around tenant-facing flows, landlord operations, accounting, document/signature workflows, and field-service operations across two verticals (Property Management and Service Pro).

**Last Context Refresh:** February 25, 2026

Primary references for onboarding and planning:

- `README.md` (architecture + API + data flow + infrastructure state)
- `ROADMAP.md` (current completed work, known issues, and planned phases)
- `SKILLS_AUDIT.md` (agent skills QA tracker — status of every skill across all tiers)

## High-level architecture

- **Dual verticals**: Property Management (PM) and Service Pro (SP)
- **Shared platform**: both verticals run from the same `backend/` and `frontend/` codebase
- **Backend**: Django 6 + Django REST Framework in `backend/`
- **Frontend**: React + Material UI in `frontend/`
- **Domain routing**: `onyx-pm.com` routes to PM, `onyx-sp.com` routes to SP before app bootstrap
- **Post-login behavior**: user organization `vertical` controls landing dashboard and sidebar section set after auth
- **Data model boundary**: Organization-level tenancy isolation using `Organization` + `UserProfile`
- **Auth**: JWT via `djangorestframework-simplejwt`
- **Organization dimensioning**: `Organization.vertical` drives both PM and SP behavior; legacy aliases are still tolerated during transition
- **Background/automation**: Django management commands + model signals
- **Future vision**: Multi-vertical ERP platform (see "Multi-Vertical ERP Roadmap" section below)

## Production infrastructure status

> **Last audited: February 25, 2026**

| Item | Status | Notes |
|------|--------|-------|
| `SECRET_KEY` | ✅ Fixed | Regenerated as proper Django signing key (was previously misconfigured with Stripe key) |
| `STRIPE_SECRET_KEY` | ✅ Fixed | Now contains real `sk_test_...` value (was previously placeholder) |
| `STRIPE_PUBLISHABLE_KEY` | ✅ Set | Correct `pk_test_...` value |
| Email (Resend) | ✅ Functional | Via SMTP config: `EMAIL_HOST=smtp.resend.com`, API key in `EMAIL_HOST_PASSWORD`. Domain verification/DNS hardening still pending. |
| `OPENAI_API_KEY` | ✅ Set | Agent chat uses OpenAI as fallback LLM |
| `ANTHROPIC_API_KEY` | ⚠️ Not set | Agent system defaults to OpenAI fallback; Anthropic is primary when available |
| `SENTRY_DSN` | ⚠️ Not configured | Code integration exists (backend + frontend, env-var gated) but no Sentry project/DSN set in Railway |
| `STRIPE_WEBHOOK_SECRET` | ⚠️ Not configured | Webhook handler code exists but cannot validate events without this secret |
| `STRIPE_*_PRICE_ID` (x4) | ⚠️ Not configured | Pro/Enterprise monthly/yearly price IDs not created in Stripe Dashboard |
| Resend domain verification | ⚠️ Pending | Emails send but deliverability at scale unverified |

### Known production issues (as of February 22, 2026)

1. **Onboarding flow broken**: "Go to Dashboard" button loops back to step 1; "Skip setup for now" does not navigate away. Every new user hits this.
2. **Email verification not enforced**: Users can log in without verifying email. Verification email may not be sending on initial registration (user reported no email received, then "already verified" on resend).
3. **SP onboarding shows PM flow**: Service Pro users see property/tenant onboarding wizard instead of SP-appropriate flow.
4. **Dashboard load time is very slow**: Likely caused by sequential API calls or unoptimized queries on the main dashboard.
5. **Stripe subscription billing not functional**: Missing price IDs and webhook secret means Pro/Enterprise upgrades will fail.
6. **Missing seed data in PM areas**: Syndication, Vendors, Messages, Bills, Accounting Transactions, Bank Accounts/Transactions are empty in demo account.
7. **SP seed data unverified**: Could not fully check due to onboarding loop; likely sparse.

## Backend architecture

### Core domains

- `backend/properties/models.py`
  - `Organization` with plan/max_units, owner, `vertical`, and membership via `UserProfile.organization`
  - `Property` and `Unit` (including listing metadata for public marketing)
  - `Tenant`, `Lease`, `RentalApplication`, `ScreeningRequest`
  - `Payment`, `Transaction`, `RentLedgerEntry`, `LateFeeRule`
  - `UserProfile` with role values `admin`, `tenant`, `staff` plus compatibility aliases for historical role names
  - `AccountingCategory`, `JournalEntry`, `JournalEntryLine`, `AccountingPeriod`, `RecurringTransaction`
  - `MaintenanceRequest`, `Notification`, `Message`
  - `AutoPayEnrollment`
  - `Document`, `Expense`, `OwnerStatement`
  - `Vendor`, `VendorInvitation`, `Bill`, `BillPayment`, `WorkOrder`, `WorkOrderNote`, `VendorInvoice`
  - `TransactionImport`, `ImportedTransaction`, `ClassificationRule`
  - `BankReconciliation`, `ReconciliationMatch`
  - `Lead`, `LeadActivity`
  - `AgentProfile`, `CustomSkill`, `SkillVariable`, `SkillEntity`, `AgentActivityLog`, `AgentConversation`, `AIUsageLog`
  - `AgentSkill`, `AgentTask`, `AgentChatMessage`
  - `FSCustomer`, `PricebookCategory`, `PricebookItem`, `Estimate`, `EstimateLineItem`
  - `ServiceAgreement`, `ServiceAgreementLineItem`, `Technician`, `Review`, `Campaign`
  - `PropertyPhoto`, `ListingPhoto`
- `backend/properties/serializers.py`
  - Domain serializers + read-only computed fields + validation for public screening/lease forms
- `backend/properties/views.py`
  - Main API controllers using DRF viewsets and APIViews
- `backend/properties/fs_views.py`
  - SP-specific ViewSets (customers, work orders, pricebook, estimates, agreements, technicians, leads, reviews, campaigns)
- `backend/properties/agent_views.py`
  - Agent chat endpoint, scanning, task management, skills execution, activity log API
  - Specific error messages for missing API keys, rate limits, and connection issues
  - Auto-execute logic for low-risk tasks (lead_follow_up, categorize_transaction)
  - `_ensure_dismiss_action()` normalizes suggested_actions on persisted tasks
- `backend/properties/agent_skills.py`
  - Unified skill registry (27 skills) for tool-call execution
  - Email config warnings on email-dependent skills (non-blocking)
  - `_check_email_config()` and `_append_email_warning()` helpers
  - `pipeline_insights` and `expense_categorizer` skills
- `backend/properties/agent_scanner.py`
  - Scan engine that detects actionable conditions across the portfolio
- `backend/properties/agent_utils.py`
  - Utility helpers for agent skill seeding
- `backend/properties/mixins.py`
  - `OrganizationQuerySetMixin` for org-scoped queryset filtering
  - `resolve_request_organization` helper
- `backend/properties/permissions.py`
  - `IsLandlord`, `IsOrgAdmin`, `IsManagerOrAbove`, `IsAccountantOrAbove`, `IsMaintenanceStaff`, `CanAccessAccounting`, `IsNotReadOnly`
- `backend/properties/middleware.py`
  - `OrganizationMiddleware` resolves `request.organization` from the authenticated user profile
- `backend/properties/signals.py`
  - Auto user profile creation
  - Payment -> ledger auto-posting and balance recalculation

### Public vs private API split

Public endpoints (`AllowAny`) are in `backend/properties/urls.py` and `backend/properties/views.py`:

- Public listing catalog and listing detail: `/api/listings/`, `/api/listings/<slug>/`
- Public application submit for a listing: `/api/listings/<slug>/apply/`
- Tenant/public screening consent: `/api/screening/consent/<token>/`
- Public lease signing: `/api/lease/sign/<token>/`
- Public vendor registration portal: `/api/vendor-portal/register/<token>/`

Protected/admin endpoints are under `/api/` (JWT required unless noted), served by DRF routers and custom API views in:

- `backend/properties/urls.py` (router + named custom paths)
- `backend/properties/payment_views.py` (Stripe intent + confirmation)
- `backend/properties/lead_views.py`, `backend/properties/agent_views.py`, `backend/properties/bill_views.py`, `backend/properties/vendor_portal_views.py`
- `backend/properties/permissions.py` (role constraints)

### API feature coverage (backend)

- **Auth & profile**
  - `/api/token/`, `/api/token/refresh/`
  - `/api/register/`, `/api/me/`
  - `/api/verify-email/<token>/`, `/api/resend-verification/`
  - `/api/password-reset/`, `/api/password-reset/confirm/`, `/api/password-reset/validate/`
- **Organization**
  - `/api/organization/`, `/api/organization/invite/`, `/api/organization/members/`
  - `/api/organization/users/`, `/api/organization/invitations/`
- **Leasing**
  - `/api/properties/`, `/api/units/`, `/api/tenants/`, `/api/leases/`
  - `/api/applications/` with actions: `approve`, `deny`, `create-lease`, `run-screening`
  - `/api/leases/<id>/generate-document/`, `/send-for-signing/`, `/landlord-sign/`
- **Payments & ledger**
  - `/api/payments/`, `/api/payments/history/`
  - `/api/payments/create-intent/`, `/api/payments/confirm/`
  - `/api/rent-ledger/`
  - `/api/accounting/*` dashboards and reports
- **Tenant portal**
  - `/api/my-lease/`, `/api/my-payments/`, `/api/my-payments/<id>/receipt/`
  - `/api/my-maintenance/`, `/api/my-maintenance/<id>/`, `/api/my-maintenance/<id>/comment/`
  - `/api/autopay/status/`, `/api/autopay/setup-intent/`, `/api/autopay/enroll/`, `/api/autopay/update/`, `/api/autopay/cancel/`, `/api/autopay/enrollments/`
- **AutoPay & recurring billing**
  - `/api/autopay/status/`, `/api/autopay/setup-intent/`
  - `/api/autopay/enroll/`, `/api/autopay/update/`, `/api/autopay/cancel/`, `/api/autopay/enrollments/`
- **Accounting**
  - `/api/accounting/categories`, `/api/accounting/transactions`
  - `/api/expenses/`, `/api/accounting/late-fee-rules/`, `/api/accounting/dashboard/`
  - `/api/accounting/pnl/`, `/api/accounting/cashflow/`, `/api/accounting/rent-roll/`
  - `/api/accounting/budgets`, `/api/accounting/reports/budget-vs-actual/`, `/api/accounting/generate-charges/`, `/api/accounting/bulk-late-fees/`
  - `/api/accounting/management-fees/generate/`, `/api/accounting/management-fees/history/`
  - `/api/accounting/record-income/`, `/api/accounting/record-expense/`, `/api/accounting/record-transfer/`, `/api/accounting/record-distribution/`
  - `/api/accounting/reports/ar-aging/`, `/api/accounting/reports/1099-summary/`, `/api/accounting/owner-statements/generate/`
  - `/api/accounting/tax-report/`, `/api/accounting/owner-statements/`, `/api/accounting/owner-statements/generate/`
  - `/api/accounting/distributions`, `/api/accounting/security-deposits`, `/api/dispositions`
  - `/api/accounting/periods`, `/api/accounting/periods/{id}/lock/`, `/api/accounting/periods/{id}/unlock/`
  - `/leases/<int:lease_pk>/escalation-rules/`
- **Bank import + reconciliation**
  - `/api/accounting/imports/`, `/api/accounting/imports/<id>/confirm-mapping/`, `/api/accounting/imports/<id>/book/`
  - `/api/accounting/imported-transactions/`, `/api/accounting/imported-transactions/bulk-approve/`
  - `/api/accounting/classification-rules/`, `/api/accounting/classification-rules/create-from-transaction/`, `/api/accounting/classification-rules/test/`
  - `/api/accounting/reconciliations/`, `/api/accounting/reconciliations/<id>/add-match/`, `/api/accounting/reconciliations/<id>/remove-match/`, `/api/accounting/reconciliations/<id>/exclude/`, `/api/accounting/reconciliations/<id>/complete/`
- **Leads + agent workflows**
  - `/api/leads/`, `/api/leads/<id>/activities/`, `/api/leads/<id>/send-email/`, `/api/leads/<id>/schedule-tour/`, `/api/leads/<id>/complete-tour/`, `/api/leads/<id>/mark-lost/`, `/api/leads/<id>/convert-to-application/`
  - `/api/leads/summary/`, `/api/leads/pipeline/`
  - `/api/agent/skills/`, `/api/agent/tasks/`, `/api/agent/tasks/<id>/approve/`, `/api/agent/tasks/<id>/dismiss/`, `/api/agent/tasks/<id>/execute/`, `/api/agent/tasks/<id>/provide-input/`
  - `/api/agent/tasks/summary/`
  - `/api/agent/chat/`, `/api/agent/chat/history/`, `DELETE /api/agent/chat/history/`
- **Vendors + work orders**
  - `/api/vendors/`, `/api/vendors/<id>/invite/`, `/api/vendors/invitations/`, `/api/vendors/<id>/bills/`
  - `/api/work-orders/`, `/api/work-orders/<id>/add-note/`, `/api/work-orders/summary/`
  - `/api/vendor-invoices/`, `/api/vendor-invoices/<id>/approve/`, `/api/vendor-invoices/<id>/reject/`, `/api/vendor-invoices/<id>/mark-paid/`
  - `/api/vendor-portal/work-orders/`, `/api/vendor-portal/work-orders/<id>/`, `/api/vendor-portal/invoices/`, `/api/vendor-portal/dashboard/`
- **Screening**
  - `/api/screenings/` plus `/send-consent` and `/run-screening`
  - public tokenized consent endpoint used by tenants
- **Operations**
  - `/api/maintenance-requests/`
  - `/api/messages/` with `sent/`, `users/`, `mark-read/`, `reply/`
  - `/api/notifications/`, `/api/notifications/mark-all-read/`, `/api/notifications/unread-count/`
  - `/api/documents/` with `/download/`
- **Syndication**
  - `/api/syndication/`, `/api/syndication/<id>/`, `/api/syndication/<id>/activate/`, `/api/syndication/<id>/pause/`
  - `/api/syndication/bulk-publish/`, `/api/syndication/feed/`, `/api/syndication/analytics/`
- **SP endpoints (all under `/api/fs/`)**
  - `/api/fs/customers/`, `/api/fs/work-orders/`, `/api/fs/pricebook-categories/`, `/api/fs/pricebook-items/`
  - `/api/fs/estimates/`, `/api/fs/service-agreements/`, `/api/fs/technicians/`
  - `/api/fs/leads/`, `/api/fs/reviews/`, `/api/fs/campaigns/`
- **Billing & plans**
  - `/api/plans/`, `/api/billing/checkout/`, `/api/billing/portal/`, `/api/billing/webhook/`
- **AI & imports**
  - `/api/ai-usage/summary/`, `/api/import/preview/`, `/api/import/confirm/`
  - `/api/custom-skills/`, `/api/agent-profiles/`, `/api/custom-skills/{id}/variables/`, `/api/custom-skills/{id}/entities/`, `/api/agent-activity/`, `/api/scan-all/`, `/api/agent/chat/`, `/api/agent/chat/history/`
  - `/api/listing-photos/`, `/api/properties/{id}/photos/`

## Compact endpoint matrix (agent map)

| Family | Endpoint | Methods | Auth | Notes |
|---|---|---|---|---|
| Identity | `/api/token/`, `/api/token/refresh/`, `/api/register/`, `/api/me/`, `/api/verify-email/{token}/`, `/api/resend-verification/`, `/api/password-reset/*` | GET / POST / PATCH | Public / JWT | Token bootstrap, registration verification, and password reset |
| Org mgmt | `/api/organization/`, `/api/organization/invite/`, `/api/organization/members/`, `/api/organization/users/`, `/api/organization/invitations/` | GET / PATCH / POST | JWT (admin for invites/members actions) | Org context controls tenancy |
| Catalog | `/api/properties/`, `/api/units/`, `/api/tenants/`, `/api/leases/` | CRUD | JWT | Tenant read, landlord write |
| Applications + signatures | `/api/applications/`, `/api/screenings/`, `/api/leases/{id}/generate-document/`, `/api/leases/{id}/send-for-signing/`, `/api/leases/{id}/landlord-sign/`, `/api/lease/sign/{token}/` | GET / POST / PATCH | JWT (public signing route) | Application, screening, and lease signature flows |
| Public funnels | `/api/listings/`, `/api/listings/{slug}/`, `/api/listings/{slug}/apply/`, `/api/screening/consent/{token}/` | GET / POST | Public | Candidate intake + consent capture |
| Billing + rent payment | `/api/payments/`, `/api/payments/create-intent/`, `/api/payments/confirm/`, `/api/payments/history/` | GET / POST | JWT | Payment confirmation creates `Transaction` and posts a JournalEntry (`rent_payment`) |
| Tenant portal | `/api/my-lease/`, `/api/my-payments/`, `/api/my-payments/{id}/receipt/`, `/api/my-maintenance/`, `/api/my-maintenance/{id}/comment/` | GET / POST | Tenant | Self-serve lease, receipts, maintenance timeline |
| Chart of accounts | `/api/accounting/categories/`, `/api/accounting/categories/{id}/ledger/` | GET / POST / PATCH / DELETE | Landlord | COA hierarchy + account ledger |
| Journal entries | `/api/accounting/journal-entries/`, `/api/accounting/journal-entries/{id}/post/`, `/api/accounting/journal-entries/{id}/reverse/`, `/api/accounting/journal-entries/{id}/void/` | GET / POST | Landlord | Double-entry write surface |
| Quick entry endpoints | `/api/accounting/record-income/`, `/api/accounting/record-expense/`, `/api/accounting/record-transfer/` | POST | Landlord | Validated balanced entry creation |
| Reports | `/api/accounting/dashboard/`, `/api/accounting/pnl/`, `/api/accounting/cashflow/`, `/api/accounting/rent-roll/`, `/api/accounting/tax-report/`, `/api/accounting/reports/trial-balance/`, `/api/accounting/reports/balance-sheet/`, `/api/accounting/reports/general-ledger/` | GET | Landlord | All values are sourced from posted journal lines |
| Trust, distribution, and close | `/api/accounting/security-deposits`, `/api/dispositions`, `/api/accounting/distributions`, `/api/accounting/distributions/{id}/post/`, `/api/accounting/distributions/{id}/cancel/`, `/api/accounting/periods/{id}/lock/`, `/api/accounting/periods/{id}/unlock/` | GET / POST | Landlord | Security deposits, owner distributions, and close controls are GL-backed |
| Advanced finance automation | `/api/accounting/budgets`, `/api/accounting/reports/budget-vs-actual/`, `/api/accounting/management-fees/generate/`, `/api/accounting/management-fees/history/`, `/api/leases/{lease_pk}/escalation-rules/`, `/api/accounting/reports/ar-aging/`, `/api/accounting/reports/1099-summary/` | GET / POST | Landlord | Lease, fee, aging, and tax automation endpoints |
| Bank import | `/api/accounting/imports/`, `/api/accounting/imports/{id}/confirm-mapping/`, `/api/accounting/imported-transactions/`, `/api/accounting/imported-transactions/bulk-approve/`, `/api/accounting/imports/{id}/book/` | GET / POST / PATCH | Landlord | Upload, map, classify, and stage bank rows before booking |
| Reconciliation | `/api/accounting/reconciliations/`, `/api/accounting/reconciliations/{id}/complete/`, `/api/accounting/reconciliations/{id}/add-match/`, `/api/accounting/reconciliations/{id}/exclude/` | GET / POST | Landlord | Match bank rows to posted lines and reconcile balances |
| Classification rules | `/api/accounting/classification-rules/`, `/api/accounting/classification-rules/create-from-transaction/`, `/api/accounting/classification-rules/test/` | GET / POST / PATCH | Landlord | Rule-based auto-tagging for imported transactions |
| Owner statements | `/api/accounting/owner-statements/`, `/api/accounting/owner-statements/generate/` | GET / POST | Landlord | Existing workflow unchanged |
| Period + recurring | `/api/accounting/periods/`, `/api/accounting/periods/{id}/lock/`, `/api/accounting/periods/{id}/unlock/`, `/api/accounting/recurring/`, `/api/accounting/recurring/{id}/run/` | CRUD + POST | Landlord | Period lock checks and recurring template run |
| Vendor ops | `/api/vendors/`, `/api/work-orders/`, `/api/vendor-invoices/`, `/api/vendor-portal/*` | CRUD + action routes | Landlord, vendor | Vendor onboarding, assignment, invoicing, and portal execution |
| Leads CRM | `/api/leads/`, `/api/leads/{id}/`, `/api/leads/{id}/activities/`, `/api/leads/{id}/send-email/`, `/api/leads/{id}/schedule-tour/`, `/api/leads/{id}/complete-tour/`, `/api/leads/{id}/mark-lost/`, `/api/leads/{id}/convert-to-application/` | CRUD + POST | JWT | Full lead pipeline management + email sending |
| Agent System | `/api/agent-profiles/`, `/api/custom-skills/`, `/api/custom-skills/{id}/variables/`, `/api/custom-skills/{id}/entities/`, `/api/agent-activity/`, `/api/scan-all/` | CRUD + POST | JWT (Landlord) | Agent orchestration, custom skills, activity log |
| Photos | `/api/properties/{id}/photos/`, `/api/listing-photos/` | CRUD | JWT | Property and listing photo management |
| Leads & tasks | `/api/leads/`, `/api/leads/{id}/schedule_tour/`, `/api/agent/tasks/{id}/approve/`, `/api/agent/tasks/{id}/execute/` | CRUD / action routes | Landlord | Lead conversion and AI task orchestration |
| AI Agents | `/api/agent/chat/`, `/api/agent/tasks/`, `/api/agent/tasks/summary/`, `/api/agent-profiles/`, `/api/agent/scan-all/`, `/api/skills-library/` | GET / POST / PATCH / DELETE | JWT | Agent chat, task CRUD, scanning, profiles |
| Billing | `/api/plans/`, `/api/billing/checkout/`, `/api/billing/portal/`, `/api/billing/webhook/` | GET / POST | JWT / Public (webhook) | Stripe subscription billing (⚠️ price IDs and webhook secret not yet configured) |
| SP customers | `/api/fs/customers/`, `/api/fs/customers/{id}/summary/` | CRUD + action routes | JWT | SP customer registry |
| SP work orders | `/api/fs/work-orders/`, `/api/fs/work-orders/{id}/status/`, `/api/fs/work-orders/{id}/schedule/` | CRUD + action routes | JWT | Work order lifecycle and dispatch operations for SP field teams |
| SP pricebook | `/api/fs/pricebook-categories/`, `/api/fs/pricebook-items/` | CRUD | JWT | Service catalog and pricing management |
| SP estimates | `/api/fs/estimates/`, `/api/fs/estimates/{id}/send/`, `/api/fs/estimates/{id}/approve/`, `/api/fs/estimates/{id}/convert/` | CRUD + action routes | JWT | Estimate lifecycle and conversion |
| SP other | `/api/fs/service-agreements/`, `/api/fs/technicians/`, `/api/fs/leads/`, `/api/fs/reviews/`, `/api/fs/campaigns/` | CRUD + action routes | JWT | Agreements, technicians, leads, reviews, campaigns |
| Operations | `/api/expenses/`, `/api/accounting/late-fee-rules/`, `/api/maintenance-requests/`, `/api/messages/`, `/api/notifications/`, `/api/documents/` | CRUD / action routes | JWT | Operational/supporting modules |
| Syndication | `/api/syndication/`, `/api/syndication/{id}/activate/`, `/api/syndication/bulk-publish/`, `/api/syndication/feed/`, `/api/syndication/analytics/` | GET / POST / PATCH | JWT | Listing syndication management |

### Security / tenancy model

- `OrganizationQuerySetMixin` scopes ORM lookups to `request.organization`.
- `resolve_request_organization()` is called before most accounting writes.
- `IsLandlord` protects accounting-heavy write operations.
- Token obtain/refresh and password reset request endpoints are IP rate-limited through `throttled_views.py` + `RatelimitMiddleware`.
- Registration endpoint is **not yet rate-limited** (known gap).
- CSRF middleware and secure response headers are enabled in Django settings.
- Email verification code exists but **enforcement is bypassed** — users can currently log in without verifying (known issue, fix in progress).
- Public intake routes intentionally bypass auth.

### Accounting rollout status (agent handoff)

- New journal models and extended `Transaction` model are present.
- New accounting routes are in `backend/properties/urls.py`.
- New serializers exist for journal/period/recurring and COA hierarchy data.
- New COA seeding helper is in `backend/properties/utils.py` and is invoked during accounting reads.
- Legacy `ensure_default_categories` seeding is now deprecated/no-op in favor of chart-of-accounts bootstrap.
- Added management command `cleanup_accounts` to remove duplicate `AccountingCategory` entries by organization.
- Stripe payment path now creates posted JE and links `Transaction.journal_entry`.
- Frontend COA display now handles both nested and flat chart payloads, sorts by account code, indents hierarchy, and exposes account code + header/balance rendering behavior.
- Rent roll API and UI now include/read explicit `property_name` and `unit_number` fields.
- Recurring accounting automation is live via `/api/accounting/recurring/*`, `run_recurring_transactions.py`, and rent charge/late-fee generators.
- Bank import and reconciliation endpoints are now live.
- GL-sourced and PDF-capable reporting endpoints are live, including `/api/accounting/reports/*`.
- Accounting reporting is no longer Transaction-aggregate dependent for shipped flows.

## Frontend architecture

```mermaid
graph TD
    A["Browser / Public Entry"] --> B["domainContext.js"]
    B --> C["frontend/src/App.js"]
    C --> D["Public routes<br/>(Landing, onboarding, marketing, public portal links)"]
    C --> E["Protected routes<br/>(ProtectedRoute + Layout)"]
    E --> F["Feature verticals<br/>PM, SP, Service workflows"]
    E --> G["Enterprise services<br/>Accounting, Banking, Owner, Admin"]
    F --> H["Frontend state/services<br/>userContext, api, themeContext, agents"]
    G --> H
    H --> I["Backend Django API<br/>DRF + services + models"]
```

- `frontend/src/App.js` is the central route registry for the SPA.
- `frontend/src/pages/AgentManager.js` — Agent orchestration with Skills Library, Skill Builder, Activity Log
- `frontend/src/pages/Leads.js` — CRM with kanban board, table view, lead drawer with email compose
- `frontend/src/services/domainContext.js` detects domain mode:
  - `isPMDomain()`: default property-management flow
  - `isSPDomain()`: Service Pro domain behavior
  - `isCorporateDomain()`: `/corporate` and `/ai` paths and corporate hostnames
- Route security:
  - `ProtectedRoute.js`: requires authentication
  - `Layout.js`: shared shell for authenticated pages
  - `OrgAdminRoute` and `EnterpriseRoute` for privileged sections
- Data/services:
  - `frontend/src/services/userContext.js` (auth/session)
  - `frontend/src/services/api.js` (axios client with interceptors)
  - `frontend/src/services/themeContext.js` (theme mode)
  - `frontend/src/services/verticalConfig.js` (vertical-specific UI config)
  - `frontend/src/services/verticalsConfig.js` (compat helper for legacy imports; maps `/api/fs` usage)

## Frontend page index (current)

### Public routes
- `/` -> `LandingPage` on PM, `SPLandingPage` on SP, `CorporateHomePage` on corporate domains
- `/corporate` -> `CorporateHomePage`
- `/ai` -> `CorporateHomePage`
- `/sp` -> `SPLandingPage`
- `/sp/about` -> `SPAboutPage`
- `/about` -> `AboutPage` (SP uses `SPAboutPage`)
- `/why-onyx` -> `WhyOnyx` (SP uses `WhyOnyxSP`)
- `/blog` -> `Blog`
- `/blog/:slug` -> `BlogPost`
- `/careers` -> `Careers`
- `/contact` -> `ContactPage`
- `/terms` -> `TermsOfService`
- `/privacy` -> `PrivacyPolicy`
- `/security` -> `PrivacyPolicy` alias
- `/login` -> `Login`
- `/forgot-password` -> `ForgotPassword`
- `/reset-password/:uid/:token` -> `ResetPassword`
- `/verify-email/:token` -> `VerifyEmail`
- `/register` -> `RegisterRoute` (`Register` or `SPRegisterPage`)
- `/vendor/register/:token` -> `VendorRegister`
- `/listing/:slug` -> `ListingPublic`
- `/listing/:slug/apply` -> `ListingApply`
- `/browse-listings` -> `ListingsIndex`
- `/screening/consent/:token` -> `ScreeningConsent`
- `/lease/sign/:token` -> `LeaseSigning`
- `/features/*` -> Feature marketing pages

### Authenticated routes (shared layout)
- `/dashboard` -> `Dashboard`
- `/welcome` -> `Welcome`
- `/onboarding` -> `Onboarding` ⚠️ **Known broken: loop on completion + skip**
- `/leads` -> `Leads`
- `/agent-manager` -> `AgentManager`
- `/vendor-portal/*` -> `VendorPortal`
- `/properties`, `/properties/new`, `/properties/:id`, `/properties/:id/edit` -> Property CRUD
- `/properties/:id/units/new`, `/properties/:id/units/:unitId/edit` -> Unit CRUD
- `/tenants`, `/tenants/new`, `/tenants/:id/edit` -> Tenant CRUD
- `/listings` -> `MyListings`
- `/syndication` -> `SyndicationDashboard`
- `/vendors` -> `Vendors`
- `/screenings`, `/screenings/new`, `/screenings/:id` -> Screening flows
- `/applications`, `/applications/:id` -> Applications (OrgAdminRoute)
- `/leases`, `/leases/new`, `/leases/:id/edit` -> Lease CRUD
- `/payments`, `/payments/new`, `/payments/:id/edit` -> Payment CRUD
- `/import` -> `DataImport` (OrgAdminRoute)
- `/pay-rent` -> `PayRent`
- `/my-lease` -> `MyLease`
- `/my-maintenance` -> `MyMaintenance`
- `/bills` -> `BillsAndVendors`
- `/accounting` -> `Accounting` (EnterpriseRoute)
- `/accounting/ledger/:leaseId` -> `RentLedger` (EnterpriseRoute)
- `/accounting/expenses/*` -> Expense forms (EnterpriseRoute)
- `/accounting/reports` -> `FinancialReports` (EnterpriseRoute)
- `/messages` -> `Messages`
- `/documents` -> `Documents`
- `/templates` -> `Templates`
- `/maintenance`, `/maintenance/new`, `/maintenance/:id/edit` -> Maintenance CRUD
- `/upgrade` -> `UpgradeRequired`
- `/settings` -> `OrgSettings` (OrgAdminRoute)

### Owner routes
- `/owner/dashboard`, `/owner/properties`, `/owner/financials`, `/owner/statements`, `/owner/documents`

### Service Pro routes
- `/fs/dashboard` -> `FSDashboard`
- `/fs/reviews`, `/fs/campaigns`, `/fs/customers`, `/fs/jobs`, `/fs/estimates`
- `/fs/pricebook`, `/fs/service-agreements`, `/fs/schedule`, `/fs/dispatch`
- `/fs/bills`, `/fs/technicians`

### Banking routes
- `/banking` -> `BankAccounts` (EnterpriseRoute)
- `/banking/transactions` -> `BankTransactions` (EnterpriseRoute)

## Service Pro (SP) Architecture

### SP-specific models
- `FSCustomer` - field service customer with company, address, source, type
- `WorkOrder` - jobs with status lifecycle, priority, scheduling, costs, technician assignment
- `PricebookCategory` + `PricebookItem` - service catalog with SKUs, pricing, margins
- `Estimate` + `EstimateLineItem` - multi-line estimates with pricebook integration
- `ServiceAgreement` + `ServiceAgreementLineItem` - recurring contracts
- `Technician` - contractor/vendor technician records
- `Lead` - sales leads with temperature tracking
- `Review` - multi-platform reviews with response state tracking
- `Campaign` - marketing campaigns with audience targeting and delivery stats

### SP frontend pages
- Schedule (Day/Week/Month views), Dispatch Board, Jobs, Customers, Technicians
- Estimates, Pricebook, Service Agreements, Reviews & Reputation, Campaigns

## Data flow diagrams (agent quick references)

### 1) Tenant payment to double-entry
```text
Tenant -> POST /api/payments/create-intent/ -> POST /api/payments/confirm/
  -> Payment row -> Transaction row -> _create_payment_journal_entry
  -> JournalEntry(posted, rent_payment) + Lines: debit cash(1020), credit income(4100)
  -> Transaction.journal_entry linked
```

### 2) Journal entry state transitions
```text
Create -> draft or posted (via quick entry endpoints)
Draft -> post (revalidate) -> posted
Posted -> reverse (mirror JE created)
Draft -> void
```

### 3) Agent chat with tool execution
```text
User -> POST /api/agent/chat/ -> OpenAI GPT-4.1-mini (or Anthropic Claude when configured)
  -> LLM tool calls -> agent_skills.py executes against DB
  -> AIUsageLog created -> Response persisted
```

### 4) SP Work Order lifecycle
```text
Created -> Scheduled -> Assigned -> In Progress -> Completed
Optional: Cancelled, On Hold
```

### 5) SP Estimate flow
```text
Draft -> Sent -> Approved/Declined -> Converted to Work Order
```

### 6) Lead email sending flow
```text
Lead Drawer → compose email → POST /api/leads/{id}/send-email/
  → Django send_mail() with HTML template
  → LeadActivity created (type=email_sent, subject, body)
  -> Lead.last_activity_at + last_contacted_at updated
  -> Drawer refresh includes new timeline entry
```

### 7) Agent task lifecycle
```text
Scanner detects condition -> AgentTask created (status=pending, suggested_actions include dismiss)
  -> User approves/executes -> execute_skill() called -> task status=completed
  -> Or user dismisses -> task status=dismissed -> activity log entry
  -> Auto-execute: low-risk tasks (lead_follow_up, categorize_transaction) auto-approved when AgentProfile.auto_execute=True
```

### 8) Dashboard command center flow
```text
Dashboard user types command / reviews feed
  -> handleAgentCommand or message action
  -> optional api.runAgentSkill(skillId) for scans, or api.executeAgentTask(taskId) / api.dismissAgentTask(taskId)
  -> api.getAgentTaskFeed refreshes pending queue
  -> optional api.previewAgentTask(taskId) for inline preview before execution
  -> Task execution: green slide-right animation, status badge shows "Ran"
  -> Task dismissal: red slide-left animation, status badge shows "Dismissed"
  -> Keyboard: R=Run, D=Dismiss, ↑↓=Navigate, →=Expand
```

### 9) Reporting from posted lines
```text
JournalEntry(status=posted)
  -> JournalEntryLine (account, debit_amount, credit_amount)
  -> _posted_line_queryset(org, filters)
  -> reporting endpoints:
    - /api/accounting/categories/{id}/ledger/
    - /api/accounting/reports/trial-balance/
    - /api/accounting/reports/balance-sheet/
    - /api/accounting/reports/general-ledger/
  -> running balances use account.normal_balance
```

### 10) Org request context flow
```text
Request -> token/role middleware -> resolve_request_organization
  -> querysets scoped to organization -> permissions + action-level rules
```

## Operational workflows

- **Tenant onboarding + listing flow**: Public application -> landlord review -> approve/deny -> lease creation -> doc generation -> tokenized signing
- **Screening flow**: Landlord creates screening -> sends tokenized consent link -> public endpoint records consent
- **Payments and accounting**: Stripe intents -> payment creation posts financial records -> rent ledger consistent via signals
- **Autopay**: Tenant-driven enrollment lifecycle (setup, update, cancel)
- **Tenant portal**: Lease detail, payment history with PDF receipts, maintenance tracking/commenting, renewal requests
- **Vendor workflows**: Onboarding/invitations, work-order lifecycle, vendor portal for accepting work and submitting invoices
- **Lead pipeline**: Capture -> tour scheduling -> application conversion, with agent-backed task reminders
- **Notifications**: In-app + email side effects through commands and action triggers

## Automation / jobs

Management commands (callable manually or via scheduler):

- `check_notifications.py` - rent due/overdue and lease-expiry notifications
- `apply_late_fees.py` - late fees for delinquent active leases
- `generate_rent_charges.py` - monthly rent receivable entries
- `run_recurring_transactions.py` - recurring accounting templates
- `process_autopay.py` - automated autopay charges
- `send_rent_reminders.py` - 3-day, due-day, and overdue rent emails
- `run_agents.py` - scans database records, evaluates conditions, renders templates, executes custom skills; includes dismiss action generation for all scanner-created tasks
- `cleanup_accounts.py` - duplicate COA category cleanup
- `seed_data.py` - PM demo dataset (includes agent profile creation with `is_default=True`, uses `name` as lookup key to handle multiple profiles per channel)
- `seed_fs_data.py` - SP demo data (with `--only` scoping)
- `seed_agent_tasks.py` - command center tasks (supports `--vertical=fs`)
- `seed_vendors.py`, `seed_leads.py`, `seed_work_orders.py` - fixture data
- `create_admin.py` - default admin + org

## Agent Architecture

The AI agent system provides chat-based interaction, automated task scanning, and a unified skill execution layer.

### File structure

| File | Purpose |
|---|---|
| `backend/properties/agent_views.py` | API endpoints for chat, task CRUD, skill execution, activity log. Includes specific error messages for API key/rate limit issues, auto-execute for low-risk tasks, and dismiss action normalization. |
| `backend/properties/agent_skills.py` | Unified skill registry (27 skills), all execution handlers, tool definitions for LLM. Includes email config warnings and pipeline_insights/expense_categorizer skills. |
| `backend/properties/agent_scanner.py` | Scan engine that detects actionable conditions across the portfolio |
| `backend/properties/agent_utils.py` | Utility helpers for agent skill seeding |
| `backend/properties/management/commands/run_agents.py` | Management command that runs all scanners across organizations. Generates dismiss actions for all tasks. Supports auto-execute for low-risk task types. |

### Skill registry (`agent_skills.py`)

All agent capabilities are registered in a single `SKILL_REGISTRY` dict. Each entry defines:
- `description`: human-readable summary (also used as the LLM tool description)
- `parameters`: typed parameter schema with required/optional flags
- `handler`: name of the Python function that executes the skill

Current skills (27):

**Read-only / reporting:**
- `get_vacancy_rate` — current vacancy rate and unit status
- `get_overdue_tenants` — list tenants with overdue rent
- `get_revenue_summary` — revenue summary for a given month
- `get_property_summary` — property portfolio summary with units, occupancy, revenue
- `pipeline_insights` — leasing pipeline stats (leads, applications, active leases, conversion rate)
- `expense_categorizer` — suggests expense category based on description keywords

**Tenant communication:**
- `send_message` — send in-app message to a tenant
- `send_notice` — send templated notice (late rent, lease violation, maintenance entry, rent increase, notice to vacate, welcome letter)
- `email_tenants` — bulk email tenants by filter (all active, overdue, expiring soon)
- `send_rent_reminder_bulk` — send payment reminders to all tenants with outstanding balances
- `create_notification` — create an in-app notification for tenant, landlord, or both

**Leasing:**
- `approve_application` — approve a rental application
- `send_renewal_offer` — send lease renewal offer with optional new rent/term
- `create_listing` — create a public listing for a vacant unit
- `create_listings_bulk` — bulk-create listings for all vacant unlisted units
- `send_screening_consent` — send screening consent email for a specific screening request
- `send_screening_consent_bulk` — send screening consent to all approved applicants
- `send_lease_document` — generate lease document and send for signing

**Finance:**
- `record_payment` — record a manual rent payment
- `apply_late_fee` — apply a late fee to a lease
- `generate_rent_charges` — generate monthly rent charges for all active leases
- `create_journal_entry` — create a balanced double-entry journal entry

**Operations:**
- `assign_vendor` — assign a vendor to a maintenance request
- `update_maintenance_priority` — update maintenance request priority
- `update_maintenance_status` — update maintenance request status
- `create_work_order` — create a work order from a maintenance request
- `flag_for_review` — flag an item for manual landlord review

### Three-tier skill taxonomy (Skills Library)

The frontend Skills Library (`SkillsLibraryView` in `views.py`) organizes capabilities into three tiers:

1. **Primitive skills** — enabled by having a live LLM API connection (for example, summarize, classify, extract, translate). These require no application integration.
2. **ERP skills** — industry-horizontal capabilities that are threaded into the application (for example, create journal entry, create notification, create work order). These are registered in `SKILL_REGISTRY`.
3. **Industry cloud skills** — capabilities specific to property management business logic (for example, send screening consent, generate rent charges, send lease document, apply late fee). These are also registered in `SKILL_REGISTRY`.

Custom skills (user-defined via the SkillBuilder UI) are stored in the `CustomSkill` model and executed through `_execute_custom_skill()` in `agent_skills.py`.

### Execution paths

All execution flows converge on `agent_skills.py`:
```text
Chat (LLM tool call) -> execute_skill(skill_name, params, org, user)
Skill Runner UI -> execute_skill(skill_name, params, org, user)
Scanner task execute -> execute_task(task) -> adapts to execute_skill signature
Custom skills -> execute_skill() -> _execute_custom_skill()
Auto-execute -> low-risk tasks auto-approved when AgentProfile.auto_execute=True
```

### How to add a new skill

1. Write the handler function in `agent_skills.py` with signature: `def execute_my_skill(organization, user, **params):`
2. Add an entry to `SKILL_REGISTRY` with description, parameters, and handler name
3. If the skill should also be executable from scanned tasks, add the action_type mapping in the `execute_task()` dispatch
4. The skill automatically becomes available to the LLM as a tool (via `get_tool_definitions()`) and appears in the skill runner UI

### How to remove a skill

1. Remove the `SKILL_REGISTRY` entry
2. Remove the handler function
3. Remove any `execute_task()` dispatch mapping
4. The skill immediately stops being available to chat and the skill runner

### Scanner system

The scanner (`agent_scanner.py` + `run_agents.py`) detects actionable conditions:

| Scanner | Detects |
|---|---|
| `collections` | Overdue rent (no payment by day 5 of month) |
| `compliance` | Leases expiring within 60 days |
| `maintenance` | Open maintenance requests with no work order |
| `leasing` | Stale leads (no activity for 3+ days) |
| `bookkeeping` | Bills due within 7 days or overdue |
| `rent_optimizer` | Placeholder (not yet implemented) |

All scanner-created tasks include a dismiss action in `suggested_actions`. Tasks are normalized through `_ensure_dismiss_action()` in `agent_views.py`.

## Environment and run notes

Backend expects env vars in `backend/.env`:

- `SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`
- `DATABASE_URL` (defaults to sqlite if unset)
- `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`
- `STRIPE_PRO_MONTHLY_PRICE_ID`, `STRIPE_PRO_YEARLY_PRICE_ID`, `STRIPE_ENT_MONTHLY_PRICE_ID`, `STRIPE_ENT_YEARLY_PRICE_ID`
- `STRIPE_WEBHOOK_SECRET`
- `ANTHROPIC_API_KEY` (primary LLM for agent chat)
- `OPENAI_API_KEY` (fallback LLM for agent chat)
- `SENTRY_DSN` (optional, backend)
- `RESEND_API_KEY` or `EMAIL_HOST_PASSWORD` (for transactional emails via Resend SMTP)
- email settings: `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`
- default SMTP host is `smtp.resend.com` when `EMAIL_HOST` is unset
- optional `EMAIL_BACKEND` override

Frontend expects:

- `REACT_APP_API_URL` (base API URL)
- `REACT_APP_STRIPE_PUBLISHABLE_KEY`
- `REACT_APP_SENTRY_DSN` (optional, frontend)

Both `onyx-pm.com` and `onyx-sp.com` point at the same frontend deployment; routing is resolved by host at runtime.

## Pricing Model

| Plan | Price | Units | Staff Users | AI Tokens/mo | Accounting Suite |
|------|-------|-------|-------------|--------------|-----------------|
| Basic | Free | 10 | 3 | Unlimited | No |
| Pro | $49/user/mo | Unlimited | Unlimited | 500K (+ $0.01/1K overage) | No |
| Enterprise | $99/user/mo | Unlimited | Unlimited | 2M (+ $0.008/1K overage) | Yes |

All plans include payment processing with convenience fees and tenant screening ($35/check).
"User" counts staff logins only (Admin, Manager, Accountant, Maintenance, Read-only). Tenant and vendor logins are free.

## Color Schemes

- PM vertical accent: `#7C3AED` (purple)
- SP vertical accent: `#14B8A6` (teal)

## Multi-Vertical ERP Architecture (Vision)

Onyx is evolving from a dual-vertical (PM + SP) application into a multi-vertical ERP platform. The core architectural pattern is: **shared platform layer + vertical-specific domain modules**.

### Platform Core (shared across all verticals)
- Identity, org management, billing/subscriptions
- Double-entry accounting engine
- Document management, e-signatures
- Agent/AI command center with skill registry
- Messaging, notifications, email
- Bank import/reconciliation
- CRM pipeline engine (configurable stages per vertical)
- Contacts/entity registry (unified Contact model)

### Vertical Registry Pattern
Each vertical is defined by configuration, not separate codebases:
- Sidebar sections, dashboard widgets, pipeline stages
- Default chart of accounts template
- Agent channels and skills
- Seed commands and onboarding flow
- Color scheme and branding

### Planned Verticals

| Vertical | Domain | Accent | Key Domain Models |
|---|---|---|---|
| Property Management | onyx-pm.com | Purple `#7C3AED` | Property, Unit, Tenant, Lease, Application |
| Service Pro | onyx-sp.com | Teal `#14B8A6` | FSCustomer, WorkOrder, Estimate, Technician, Pricebook |
| CRM | onyx-crm.com | Blue `#3B82F6` | Account, Opportunity, Contact, Deal, Pipeline |
| ITSM | onyx-it.com | Orange `#F59E0B` | Ticket, Asset, SLA, ChangeRequest, ServiceCatalog |
| HR | onyx-hr.com | Rose `#F43F5E` | Employee, Department, TimeOff, Payroll, Performance |
| Healthcare | onyx-hc.com | Blue `#3B82F6` | Patient, Appointment, Provider, InsuranceClaim |

### Key Architecture Migrations for Multi-Vertical
1. **Unified Contact model** — polymorphic entity replacing separate Tenant/FSCustomer/Vendor models
2. **Configurable pipelines** — abstract Lead into generic PipelineItem with vertical-specific stages
3. **Module-gated routing** — data-driven sidebar and route access from vertical registry
4. **Vertical-specific agent skills** — each vertical registers its own skills into the shared agent framework

## Quick start

```bash
# backend
cd backend
python -m venv .venv
# activate venv
pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py create_admin
python manage.py seed_data
python manage.py seed_fs_data
python manage.py runserver

# frontend
cd ../frontend
npm install
npm start
```

## Deployment/build artifacts

- `backend/Procfile`: runs `create_admin` then `gunicorn backend.wsgi`
- `frontend/Dockerfile`: builds static React bundle and serves on port 3000 via `serve`
- `backend/build.sh`: install deps, collectstatic, migrate, create default superuser, seed PM + SP data, seed agent tasks

## Notes for contributors

- Start by reading `backend/properties/models.py`, `backend/properties/views.py`, and `frontend/src/App.js`
- For cross-cutting tenancy behavior, inspect `backend/properties/middleware.py`, `mixins.py`, and `permissions.py`
- Check "Production infrastructure status" and "Known production issues" sections above before making changes
- Review `ROADMAP.md` for current priorities and planned work
- Review `SKILLS_AUDIT.md` for agent skill status tracking

## Finance / Accounting Status (Phases 1-4 complete)

- Backend finance is fully GL-first: all financial posts use `JournalEntry` and `JournalEntryLine`, and transactions are always balanced (debits == credits).
- Idempotent posting patterns are enforced across charges, payments, bills, fees, deposits, and distributions to prevent duplicate entries.
- Write paths are guarded by period rules (`ensure_period_open`), including charges, payments, bills, fees, escalations, and distributions.
- 80+ accounting-specific tests across 8 test classes cover the finance module.

### Backend finance API map

| Domain | Endpoints | Notes |
|---|---|---|
| Accounting core | `/api/accounting/dashboard/`, `/api/accounting/pnl/`, `/api/accounting/cashflow/`, `/api/accounting/tax-report/`, `/api/accounting/rent-roll/` | Standard financial outputs sourced from posted journal lines |
| Charge & payment posting | `/api/accounting/generate-charges/`, `/api/accounting/record-income/`, `/api/accounting/record-expense/`, `/api/accounting/record-transfer/`, `/api/accounting/record-distribution/`, `/api/payments/confirm/` | Unified posting behavior across Stripe, ACH, manual flows |
| Aging, fees, and collections | `/api/accounting/reports/ar-aging/`, `/api/accounting/bulk-late-fees/`, `/api/accounting/late-fee-rules/` | AR FIFO behavior and automated fee flow |
| Escalations | `/api/leases/{lease_pk}/escalation-rules/`, `/api/accounting/management-fees/generate/`, `/api/accounting/management-fees/history/`, `/api/accounting/reports/1099-summary/` | Lease rent bumps, management fees, tax summary outputs |
| AP & trust accounting | `/api/vendors/`, `/api/bills/`, `/api/accounting/security-deposits`, `/api/dispositions`, `/api/accounting/periods/` | AP posting, deposits/overages, and settlement guardrails |
| Distribution & period close | `/api/accounting/distributions`, `/api/accounting/distributions/{id}/post/`, `/api/accounting/distributions/{id}/cancel/`, `/api/accounting/periods/{id}/lock/`, `/api/accounting/periods/{id}/unlock/` | Owner payouts and period lock control |
| Reports & statements | `/api/accounting/reports/trial-balance/`, `/api/accounting/reports/balance-sheet/`, `/api/accounting/reports/general-ledger/`, `/api/accounting/reports/budget-vs-actual/`, `/api/accounting/reports/pnl/pdf/`, `/api/accounting/tax-report/`, `/api/accounting/tax-report/pdf/`, `/api/accounting/owner-statements/`, `/api/accounting/owner-statements/generate/`, `/api/owner/statements/pdf/` | GL-backed reporting and owner-facing statement output |

### Phase 1 — Core accounting engine
- Rent charge generation with pro-rated mid-month move-in/move-out handling.
- AR aging report with FIFO payment application.
- Dashboard reconciliation for GL vs ledger consistency checks.

### Phase 2 — AP, trust, and bank
- AP-to-GL bill posting with automatic journal entries for bills.
- Trust accounting with `SecurityDepositLedger` for receive, return, and deductions.
- Bank reconciliation hardening.

### Phase 3 — Management, reporting, and tax
- Management fee engine with flat, percentage-of-collected, and percentage-of-gross calculations plus minimums.
- Report suite migrated to GL-based reporting (`P&L`, `Balance Sheet`, `Trial Balance`, `Cash Flow`, `GL Detail`, `Tax Summary`, `Owner Statements`, `Rent Roll`).
- Lease-level financial tracking and deposit integration in the rent ledger.
- Budget management lifecycle: draft/approved/locked, clone-to-next-year, and monthly variance.
- Vendor enhancements (payment terms, default expense accounts, insurance fields).
- Tax integration for GL-based 1099-NEC and Schedule E with IRS mapping.
- Unified payment posting service with idempotent behavior across Stripe, ACH, and manual entry paths.
- Stripe webhook handling (`payment_intent.succeeded` / `failed`) and payment-state robustness.

### Phase 4 — Period control, escalations, dispositions, distributions
- Year-end close and period locking with validation snapshot and admin-only controls.
- Lease escalation engine (fixed, percentage, CPI) with history and batch processing + notifications.
- Move-in/move-out accounting with itemized `SecurityDepositDisposition` and GL posting.
- Owner distributions with draft/post/cancel lifecycle, GL reversals, and YTD cumulative tracking.

### Current status
- Residential backend finance is complete for this feature scope.
- Next phase: frontend finance UI buildout across all accounting capabilities.
