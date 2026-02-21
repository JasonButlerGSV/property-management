# Onyx Property Management

## Context for agents

`onyx` is a full-stack property-management application with a Django REST Framework backend and a React SPA frontend.  
The code base is already organized around tenant-facing flows, landlord operations, accounting, and document/signature workflows.
  
**Last Context Refresh:** February 19, 2026

Primary references for onboarding and planning:

- `README.md` (architecture + API + data flow)
- `ROADMAP.md` (current completed work and planned phases)

## High-level architecture

- **Dual verticals**: Property Management (PM) and Service Pro (SP), formerly Field Services/FS
- **Shared platform**: both verticals run from the same `backend/` and `frontend/` codebase
- **Backend**: Django 6 + Django REST Framework in `backend/`
- **Frontend**: React + Material UI in `frontend/`
- **Domain routing**: `onyx-pm.com` routes to PM, `onyx-sp.com` routes to SP before app bootstrap
- **Post-login behavior**: user organization `vertical` controls landing dashboard and sidebar section set after auth
- **Data model boundary**: Organization-level tenancy isolation using `Organization` + `UserProfile`
- **Auth**: JWT via `djangorestframework-simplejwt`
- **Organization dimensioning**: `Organization.vertical` now drives both PM and SP behavior; legacy aliases are still tolerated during transition
- **Background/automation**: Django management commands + model signals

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
  - `Lead`, `LeadActivity`, `AgentSkill`, `AgentTask`, `AgentChatMessage`
  - `AgentProfile`, `AgentTask`, `AgentConversation`, `AIUsageLog`, `CustomSkill` (agent system models in `backend/properties/models.py`)
- `backend/properties/serializers.py`
  - Domain serializers + read-only computed fields + validation for public screening/lease forms
- `backend/properties/views.py`
  - Main API controllers using DRF viewsets and APIViews
- `backend/properties/agent_views.py`
  - Agent chat endpoint, scanning, task management, and skills execution
- `backend/properties/agent_skills.py`
  - Agent skills registry for tool-call execution
- `backend/properties/mixins.py`
  - `OrganizationQuerySetMixin` for org-scoped queryset filtering
  - `resolve_request_organization` helper
- `backend/properties/permissions.py`
  - `IsLandlord` and `IsOrgAdmin`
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
- `backend/properties/lead_views.py`, `backend/properties/agent_views.py`, `backend/properties/bill_views.py`, `backend/properties/vendor_portal_views.py` (lead, AI tasks, vendor ops, portal actions)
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
  - `/api/accounting/tax-report/`, `/api/accounting/owner-statements/`, `/api/accounting/generate-charges/`
- **Bank import + reconciliation**
  - `/api/accounting/imports/`, `/api/accounting/imports/<id>/confirm-mapping/`, `/api/accounting/imports/<id>/book/`
  - `/api/accounting/imported-transactions/`, `/api/accounting/imported-transactions/bulk-approve/`
  - `/api/accounting/classification-rules/`, `/api/accounting/classification-rules/create-from-transaction/`, `/api/accounting/classification-rules/test/`
  - `/api/accounting/reconciliations/`, `/api/accounting/reconciliations/<id>/add-match/`, `/api/accounting/reconciliations/<id>/remove-match/`, `/api/accounting/reconciliations/<id>/exclude/`, `/api/accounting/reconciliations/<id>/complete/`
- **Leads + agent workflows**
  - `/api/leads/`, `/api/leads/<id>/add_activity/`, `/api/leads/<id>/schedule_tour/`, `/api/leads/<id>/complete_tour/`, `/api/leads/<id>/mark_lost/`, `/api/leads/<id>/convert_to_application/`
  - `/api/leads/summary/`, `/api/leads/pipeline/`
  - `/api/agent/skills/`, `/api/agent/tasks/`, `/api/agent/tasks/<id>/approve/`, `/api/agent/tasks/<id>/dismiss/`, `/api/agent/tasks/<id>/execute/`, `/api/agent/tasks/<id>/provide-input/`
  - `/api/agent/tasks/summary/`
  - `/api/agent/chat/`, `/api/agent/chat/history/`, `DELETE /api/agent/chat/history/`
  - Compatibility aliases for `/agent/tasks/...` routes are still exposed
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

## Compact endpoint matrix (agent map)

| Family | Endpoint | Methods | Auth | Notes |
|---|---|---|---|---|
| Identity | `/api/token/`, `/api/token/refresh/`, `/api/register/`, `/api/me/`, `/api/verify-email/{token}/`, `/api/resend-verification/`, `/api/password-reset/*` | GET / POST / PATCH | Public / JWT | Token bootstrap, registration verification, and password reset |
| Org mgmt | `/api/organization/`, `/api/organization/invite/`, `/api/organization/members/`, `/api/organization/users/`, `/api/organization/invitations/` | GET / PATCH / POST | JWT (admin for invites/members actions) | Org context controls tenancy |
| Catalog | `/api/properties/`, `/api/units/`, `/api/tenants/`, `/api/leases/` | CRUD | JWT | Tenant read, landlord write |
| Applications + signatures | `/api/applications/`, `/api/screenings/`, `/api/leases/{id}/generate-document/`, `/api/leases/{id}/send-for-signing/`, `/api/leases/{id}/landlord-sign/`, `/api/lease/sign/{token}/` | GET / POST / PATCH | JWT (public signing route) | Application, screening, and lease signature flows |
| Public funnels | `/api/listings/`, `/api/listings/{slug}/`, `/api/listings/{slug}/apply/`, `/api/screening/consent/{token}/` | GET / POST | Public | Candidate intake + consent capture |
| Billing + rent payment | `/api/payments/`, `/api/payments/create-intent/`, `/api/payments/confirm/`, `/api/payments/history/` | GET / POST | JWT | Payment confirmation creates `Transaction` and posts a JournalEntry (`rent_payment`) |
| Tenant portal | `/api/my-lease/`, `/api/my-payments/`, `/api/my-payments/{id}/receipt/`, `/api/my-maintenance/`, `/api/my-maintenance/{id}/comment/` | GET / POST | Tenant | Self-serve lease, receipts, maintenance timeline, and renewal actions |
| Chart of accounts | `/api/accounting/categories/`, `/api/accounting/categories/{id}/ledger/` | GET / POST / PATCH / DELETE | Landlord | COA hierarchy + account ledger |
| Journal entries | `/api/accounting/journal-entries/`, `/api/accounting/journal-entries/{id}/post/`, `/api/accounting/journal-entries/{id}/reverse/`, `/api/accounting/journal-entries/{id}/void/` | GET / POST | Landlord | Double-entry write surface |
| Legacy accounting bridge | `/api/accounting/transactions/` | CRUD | Landlord | Kept for compatibility with older consumers |
| Quick entry endpoints | `/api/accounting/record-income/`, `/api/accounting/record-expense/`, `/api/accounting/record-transfer/` | POST | Landlord | Validated balanced entry creation |
| AutoPay | `/api/autopay/status/`, `/api/autopay/setup-intent/`, `/api/autopay/enroll/`, `/api/autopay/update/`, `/api/autopay/cancel/`, `/api/autopay/enrollments/` | GET / POST / PATCH | Tenant | Tenant-driven recurring payment setup and management |
| Reports | `/api/accounting/dashboard/`, `/api/accounting/pnl/`, `/api/accounting/cashflow/`, `/api/accounting/rent-roll/`, `/api/accounting/tax-report/`, `/api/accounting/reports/trial-balance/`, `/api/accounting/reports/balance-sheet/`, `/api/accounting/reports/general-ledger/` | GET | Landlord | Some current logic still reads `Transaction` aggregates |
| Bank import | `/api/accounting/imports/`, `/api/accounting/imports/{id}/confirm-mapping/`, `/api/accounting/imported-transactions/`, `/api/accounting/imported-transactions/bulk-approve/`, `/api/accounting/imports/{id}/book/` | GET / POST / PATCH | Landlord | Upload, map, classify, and stage bank rows before booking |
| Reconciliation | `/api/accounting/reconciliations/`, `/api/accounting/reconciliations/{id}/complete/`, `/api/accounting/reconciliations/{id}/add-match/`, `/api/accounting/reconciliations/{id}/exclude/` | GET / POST | Landlord | Match bank rows to posted lines and reconcile balances |
| Classification rules | `/api/accounting/classification-rules/`, `/api/accounting/classification-rules/create-from-transaction/`, `/api/accounting/classification-rules/test/` | GET / POST / PATCH | Landlord | Rule-based auto-tagging for imported transactions |
| Owner statements | `/api/accounting/owner-statements/`, `/api/accounting/owner-statements/generate/` | GET / POST | Landlord | Existing workflow unchanged |
| Period + recurring | `/api/accounting/periods/`, `/api/accounting/periods/{id}/lock/`, `/api/accounting/periods/{id}/unlock/`, `/api/accounting/recurring/`, `/api/accounting/recurring/{id}/run/` | CRUD + POST | Landlord | Period lock checks and recurring template run |
| Vendor ops | `/api/vendors/`, `/api/work-orders/`, `/api/vendor-invoices/`, `/api/vendor-portal/work-orders/`, `/api/vendor-portal/invoices/`, `/api/vendor-portal/dashboard/` | CRUD + action routes | Landlord, vendor | Vendor onboarding, assignment, invoicing, and portal execution |
| Leads & tasks | `/api/leads/`, `/api/leads/{id}/schedule_tour/`, `/api/agent/tasks/{id}/approve/`, `/api/agent/tasks/{id}/execute/` | CRUD / action routes | Landlord | Lead conversion and AI task orchestration |
| AI Agents | `/api/agent/chat/`, `/api/agent/tasks/`, `/api/agent/tasks/summary/`, `/api/agent-profiles/`, `/api/agent/scan-all/`, `/api/skills-library/` | GET / POST / PATCH / DELETE | JWT | Agent chat, task CRUD, scanning, profiles |
| Billing | `/api/plans/`, `/api/billing/checkout/`, `/api/billing/portal/`, `/api/billing/webhook/` | GET / POST | JWT / Public (webhook) | Stripe subscription billing |
| AI Usage | `/api/ai-usage/summary/` | GET | Landlord | Token consumption tracking |
| Import | `/api/import/preview/`, `/api/import/confirm/` | POST | OrgAdmin | CSV data import wizard |
| Custom Skills | `/api/custom-skills/` | CRUD | Landlord | Template-based custom agent skills |
| Operations | `/api/expenses/`, `/api/accounting/late-fee-rules/`, `/api/maintenance-requests/`, `/api/messages/`, `/api/notifications/`, `/api/documents/` | CRUD / action routes | JWT | Operational/supporting modules |
| Syndication | `/api/syndication/`, `/api/syndication/{id}/activate/`, `/api/syndication/{id}/pause/`, `/api/syndication/bulk-publish/`, `/api/syndication/feed/`, `/api/syndication/analytics/` | GET / POST / PATCH | JWT | Internal listing syndication management, feed publishing, and analytics |
| SP customers | `/api/fs/customers/`, `/api/fs/customers/{id}/`, `/api/fs/customers/{id}/summary/` | CRUD + action routes | JWT | SP customer registry with source and type attributes |
| SP work orders | `/api/fs/work-orders/`, `/api/fs/work-orders/{id}/`, `/api/fs/work-orders/{id}/status/`, `/api/fs/work-orders/{id}/schedule/`, `/api/fs/work-orders/{id}/summary/` | CRUD + action routes | JWT | Work order lifecycle and dispatch operations for SP field teams |
| SP pricebook | `/api/fs/pricebook-categories/`, `/api/fs/pricebook-items/`, `/api/fs/pricebook-categories/{id}/`, `/api/fs/pricebook-items/{id}/` | CRUD | JWT | Service catalog and pricing/margin management |
| SP estimates | `/api/fs/estimates/`, `/api/fs/estimates/{id}/`, `/api/fs/estimates/{id}/send/`, `/api/fs/estimates/{id}/approve/`, `/api/fs/estimates/{id}/decline/`, `/api/fs/estimates/{id}/convert/`, `/api/fs/estimates/{id}/summary/` | CRUD + action routes | JWT | Estimate lifecycle and conversion to work orders |
| SP service agreements | `/api/fs/service-agreements/`, `/api/fs/service-agreements/{id}/`, `/api/fs/service-agreements/{id}/summary/` | CRUD | JWT | Recurring service contract lifecycle |
| SP technicians | `/api/fs/technicians/`, `/api/fs/technicians/{id}/` | CRUD | JWT | Technician assignment and availability management |
| SP leads | `/api/fs/leads/`, `/api/fs/leads/{id}/` | CRUD + action routes | JWT | Sales pipeline and temperature-aware prioritization |
| SP reviews | `/api/fs/reviews/`, `/api/fs/reviews/{id}/`, `/api/fs/reviews/{id}/summary/`, `/api/fs/reviews/{id}/respond/`, `/api/fs/reviews/{id}/request_review/` | CRUD + action routes | JWT | Cross-channel review ingestion and response state transitions |
| SP campaigns | `/api/fs/campaigns/`, `/api/fs/campaigns/{id}/`, `/api/fs/campaigns/{id}/summary/`, `/api/fs/campaigns/{id}/send/`, `/api/fs/campaigns/{id}/duplicate/`, `/api/fs/campaigns/{id}/templates/` | CRUD + action routes | JWT | Campaign lifecycle and delivery metric capture |

### Security / tenancy model

- `OrganizationQuerySetMixin` scopes ORM lookups to `request.organization`.
- `resolve_request_organization()` is called before most accounting writes.
- `IsLandlord` protects accounting-heavy write operations.
- Token obtain/refresh and password reset request endpoints are IP rate-limited through `throttled_views.py` + `RatelimitMiddleware`.
- Registration supports email verification, but `/api/register/` is still routed to the non-throttled `RegisterView` class.
- CSRF middleware and secure response headers are enabled in Django settings.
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
- New management commands now include `run_recurring_transactions.py`, `process_autopay.py`, `run_agents.py`, `seed_data.py`, `seed_fs_data.py`, `seed_agent_tasks.py`, `seed_vendors.py`, `seed_leads.py`, `seed_work_orders.py`.
- Recurring accounting automation is live via `/api/accounting/recurring/*`, `run_recurring_transactions.py`, and rent charge/late-fee generators.
- PDF payment receipts and template-based PDF document generation are live; dedicated financial PDF report views exist in `report_pdf_views.py` but are not yet wired into `urls.py`.
- Bank import and reconciliation endpoints are now live (`/api/accounting/imports/*`, `/api/accounting/imported-transactions/*`, `/api/accounting/reconciliations/*`) plus `ClassificationRule`.
- Some accounting report paths still read legacy `Transaction` totals in selected legacy views while journal-line-backed endpoints are now primary for new reporting flows.

## Frontend architecture

- Architecture snapshot (as of 2026-02-21)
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

- Frontend architecture changelog:
  - `2026-02-21`: Added corporate home landing entry and domain-aware route context for `/corporate`, `/ai`, and domain home resolution; refreshed page index map and architecture notes.

 - `frontend/src/App.js` is the central route registry for the SPA and composes the wrapper stack (`ThemeModeProvider`, `HelmetProvider`, `UserProvider`, `BrowserRouter`).
 - `frontend/src/services/domainContext.js` detects domain mode and drives domain-aware entry:
  - `isPMDomain()`: default property-management flow
  - `isSPDomain()`: Service Pro domain behavior
  - `isCorporateDomain()`: `/corporate` and `/ai` paths and corporate hostnames
- Route security is layered in route components:
  - `frontend/src/components/ProtectedRoute.js`: requires authentication.
  - `frontend/src/components/Layout.js`: shared shell for authenticated pages.
  - `OrgAdminRoute` and `EnterpriseRoute` inside `frontend/src/App.js` for privileged sections.
- Data/services and shared shell:
  - `frontend/src/services/userContext.js` (auth/session)
  - `frontend/src/services/api.js` (axios client with interceptors)
  - `frontend/src/services/themeContext.js` (theme mode)
  - `frontend/src/components/NotificationBell.js` (notifications)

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
- `/features/listings` -> `features/ListingsFeature`
- `/features/leasing` -> `features/LeasingFeature`
- `/features/accounting` -> `features/AccountingFeature`
- `/features/payments` -> `features/PaymentsFeature`
- `/features/screening` -> `features/ScreeningFeature`
- `/features/maintenance` -> `features/MaintenanceFeature`

### Authenticated routes (shared layout)
- `/dashboard` -> `Dashboard`
- `/welcome` -> `Welcome`
- `/leads` -> `Leads`
- `/vendor-portal/*` -> `VendorPortal` (wildcard portal area)
- `/properties` -> `PropertyList`
- `/properties/new` -> `PropertyForm`
- `/properties/:id` -> `PropertyDetail`
- `/properties/:id/edit` -> `PropertyForm`
- `/properties/:id/units/new` -> `UnitForm`
- `/properties/:id/units/:unitId/edit` -> `UnitForm`
- `/tenants` -> `TenantList`
- `/tenants/new` -> `TenantForm`
- `/tenants/:id/edit` -> `TenantForm`
- `/listings` -> `MyListings`
- `/syndication` -> `SyndicationDashboard`
- `/vendors` -> `Vendors`
- `/screening` -> redirect to `/screenings`
- `/screenings` -> `ScreeningList`
- `/screenings/new` -> `ScreeningRequest`
- `/screenings/:id` -> `ScreeningDetail`
- `/applications` -> `Applications` (OrgAdminRoute)
- `/applications/:id` -> `ApplicationDetail` (OrgAdminRoute)
- `/leases` -> `LeaseList`
- `/leases/new` -> `LeaseForm`
- `/leases/:id/edit` -> `LeaseForm`
- `/payments` -> `PaymentsList`
- `/payments/new` -> `PaymentForm`
- `/payments/:id/edit` -> `PaymentForm`
- `/import` -> `DataImport` (OrgAdminRoute)
- `/onboarding` -> `Onboarding`
- `/pay-rent` -> `PayRent`
- `/my-lease` -> `MyLease`
- `/my-maintenance` -> `MyMaintenance`
- `/bills` -> `BillsAndVendors`
- `/accounting` -> `Accounting` (EnterpriseRoute)
- `/accounting/ledger/:leaseId` -> `RentLedger` (EnterpriseRoute)
- `/accounting/expenses/new` -> `ExpenseForm` (EnterpriseRoute)
- `/accounting/expenses/:id/edit` -> `ExpenseForm` (EnterpriseRoute)
- `/accounting/reports` -> `FinancialReports` (EnterpriseRoute)
- `/messages` -> `Messages`
- `/documents` -> `Documents`
- `/templates` -> `Templates`
- `/maintenance` -> `MaintenanceList`
- `/maintenance/new` -> `MaintenanceForm`
- `/maintenance/:id/edit` -> `MaintenanceForm`
- `/upgrade` -> `UpgradeRequired`
- `/settings` -> `OrgSettings` (OrgAdminRoute)

### Owner routes
- `/owner/dashboard` -> `owner/OwnerDashboard`
- `/owner/properties` -> `owner/OwnerProperties`
- `/owner/financials` -> `owner/OwnerFinancials`
- `/owner/statements` -> `owner/OwnerStatements`
- `/owner/documents` -> `owner/OwnerDocuments`

### Service Pro routes
- `/fs/dashboard` -> `fs/FSDashboard`
- `/fs/reviews` -> `fs/Reviews`
- `/fs/campaigns` -> `fs/Campaigns`
- `/fs/customers` -> `fs/Customers`
- `/fs/jobs` -> `fs/Jobs`
- `/fs/estimates` -> `fs/Estimates`
- `/fs/pricebook` -> `fs/Pricebook`
- `/fs/service-agreements` -> `fs/ServiceAgreements`
- `/fs/schedule` -> `fs/Schedule`
- `/fs/dispatch` -> `fs/Dispatch`
- `/fs/bills` -> `fs/Bills`
- `/fs/technicians` -> `fs/Technicians`

### Banking routes
- `/banking` -> `banking/BankAccounts` (EnterpriseRoute)
- `/banking/transactions` -> `banking/BankTransactions` (EnterpriseRoute)
- `/banking/import` -> redirect to `/accounting` (EnterpriseRoute)
- `/banking/rules` -> redirect to `/accounting` (EnterpriseRoute)

### Feature families
- Property management operations: property lifecycle, tenant lifecycle, leases, screenings, applications, maintenance, leads, messages, documents, templates.
- Financial operations: payments, pay-rent flows, accounting, accounting reports, bills, banking views.
- Marketing and growth: feature pages, listing pages, content pages, lead capture, campaign surfaces.
- Service Pro: technicians, jobs, estimates, pricebook, dispatch, agreements, customer management, reviews, campaigns.
- Portal and partner experiences: vendor portal, vendor registration, screening/lease intake via public links.
- Enterprise and admin workflows: imports, org settings, upgrade gating, enterprise accounting/banking surfaces.

## Service Pro (SP) Architecture

### SP-specific models (`backend/properties/models.py`)

- `FSCustomer` - field service customer with company, address, source, and type (`commercial` / `residential`)
- `WorkOrder` - jobs/work orders with status, priority, scheduling, costs, and assigned technician
- `PricebookCategory` and `PricebookItem` - service catalog with SKUs, pricing, and margin values
- `Estimate` and `EstimateLineItem` - customer estimate headers and line items sourced from pricebook
- `ServiceAgreement` and `ServiceAgreementLineItem` - recurring service contract structure
- `Technician` - contractor/vendor technician records with competency and availability fields
- `Lead` - sales leads with temperature (`hot`, `warm`, `cold`)
- `Review` - customer reviews from Google/Yelp/Facebook with response state tracking
- `Campaign` - marketing campaigns with audience targeting and delivery stats

### SP-specific views (`backend/properties/fs_views.py`)

- `FSCustomerViewSet` - CRUD + `summary` action
- `WorkOrderViewSet` - CRUD + status transitions + scheduling actions
- `PricebookCategoryViewSet` and `PricebookItemViewSet` - catalog management viewsets
- `EstimateViewSet` - CRUD + `send`, `approve`, `decline`, `convert`, and `summary` actions
- `ServiceAgreementViewSet` - CRUD + `summary` action
- `TechnicianViewSet` - CRUD for internal staff and contractors
- `LeadViewSet` - sales pipeline management
- `ReviewViewSet` - CRUD + `summary`, `respond`, `request_review` actions
- `CampaignViewSet` - CRUD + `summary`, `send`, `duplicate`, `templates` actions

### SP API endpoints (all under `/api/fs/`)

- `/api/fs/customers/`
- `/api/fs/work-orders/`
- `/api/fs/pricebook-categories/`
- `/api/fs/pricebook-items/`
- `/api/fs/estimates/`
- `/api/fs/service-agreements/`
- `/api/fs/technicians/`
- `/api/fs/leads/`
- `/api/fs/reviews/`
- `/api/fs/campaigns/`

### SP frontend pages (`frontend/src/pages/fs/`)

- `Schedule.js` - day/week/month calendar with technician filtering and unassigned-job side panel
- `Dispatch.js` - daily dispatch board with technician assignment controls
- `Jobs.js` - work order management, status tracking, and cost visibility
- `Customers.js` - customer database with search, filters, and source tracking
- `Technicians.js` - internal staff and contractor management
- `Estimates.js` - estimate creation, sending, and approval workflow
- `Pricebook.js` - service catalog by category with pricing + margins
- `ServiceAgreements.js` - recurring service contract administration
- `ReviewsReputation.js` - review monitoring and response workflow
- `Campaigns.js` - campaign creation, scheduling, and tracking

### Shared pages used by both PM and SP

- `frontend/src/pages/Dashboard.js` - adaptive command center and quick actions by vertical
- `frontend/src/pages/Leads.js` - shared lead model with context-aware display
- `frontend/src/pages/Messages.js` - internal messaging
- `frontend/src/pages/Documents.js` - document management

## Data flow diagrams (agent quick references)

### 1) Tenant payment to double-entry

```text
Tenant
  -> POST /api/payments/create-intent/
  -> POST /api/payments/confirm/ (Stripe succeeded)
  -> Payment row written
  -> Transaction row written (legacy income record)
  -> _create_payment_journal_entry creates:
    - JournalEntry(status=posted, source_type=rent_payment)
    - JournalEntryLine: debit cash(1020), credit income(4100)
  -> Transaction.journal_entry points at created JournalEntry
```

### 2) Journal entry state transitions

```text
Landlord
  -> POST /api/accounting/record-income|record-expense|record-transfer
  or POST /api/accounting/journal-entries/
  -> _create_posted_journal_entry
    - validates debit/credit totals
    - validates locked periods and non-header/non-inactive accounts
    - creates JournalEntry + JournalEntryLines

Draft JE
  -> POST /api/accounting/journal-entries/{id}/post/
  -> revalidate balance + lock state
 -> set status=posted, posted_at

Posted JE
  -> POST /api/accounting/journal-entries/{id}/reverse/
  -> create mirror JE, mark source as reversed

Draft JE only
  -> POST /api/accounting/journal-entries/{id}/void/
  -> set status=voided
```

### 5) Agent chat with tool execution

```text
User
  -> POST /api/agent/chat/ (message + conversation_id)
  -> Anthropic Claude (primary) or OpenAI GPT-4.1-mini (fallback)
  -> LLM may request tool calls (e.g. get_overdue_tenants, send_notice)
  -> agent_skills.py executes tool against real DB
  -> Tool result returned to LLM for final response
  -> AIUsageLog record created (tokens, cost, provider)
  -> Response + conversation persisted
```

### 6) SP Work Order lifecycle

```text
Created
  -> Scheduled
  -> Assigned
  -> In Progress
  -> Completed
Optional: Cancelled, On Hold
```

### 7) SP Estimate flow

```text
Draft
  -> Sent
  -> Approved or Declined
  -> Converted to Work Order
```

### 8) SP Review flow

```text
New review ingested
  -> status: new
  -> Owner responds
  -> status: responded
  -> Owner flags
  -> status: flagged
```

### 9) SP Campaign flow

```text
Draft
  -> Scheduled
  -> Sending
  -> Sent
  -> tracks: sent_count, opened_count, clicked_count
```

### 10) Dashboard agent feed workflow

```text
Dashboard user types command / reviews feed
  -> handleAgentCommand or message action
  -> optional api.runAgentSkill(skillId) for scans, or api.executeAgentTask(taskId) / api.dismissAgentTask(taskId)
  -> api.getAgentTaskFeed refreshes pending queue
  -> optional api.previewAgentTask(taskId) for inline preview before execution
```

### 11) Reporting from posted lines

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

### 12) Org request context flow

```text
Request
  -> token/role middleware
  -> resolve_request_organization(request)
  -> querysets scoped to organization
  -> permissions + action-level rules
```

## Operational workflows

- **Tenant onboarding + listing flow**
  - Tenant submits public application -> landlord reviews -> approve/deny -> optionally create lease
  - Lease docs can be generated and sent to tenant via tokenized link
- **Screening flow**
  - landlord creates/runs screening and sends tokenized tenant consent link
  - public consent endpoint records tenant status/ssn/timestamp
- **Payments and accounting**
  - Stripe intents for monthly payment (tenant side)
  - Payment creation posts financial records and keeps rent ledger consistent via signals
  - Accounting layer supports reporting, top categories, PnL, cashflow, tax exports, and owner statements
- **Autopay**
  - Tenant-driven recurring payment enrollment lifecycle (setup, update, cancel)
  - Landlord/tenant visibility into active schedules through enrollment APIs
- **Tenant portal self-service**
  - Tenant lease detail/document access, payment history with downloadable PDF receipts, and maintenance tracking/commenting
  - Tenant lease renewal request/offer/accept/decline lifecycle is implemented
- **Vendor and contractor workflows**
  - Vendor onboarding/invitations and work-order lifecycle management
  - Vendor portal for accepting/starting/completing work and submitting invoices
- **Lead to tenant pipeline**
  - Leads move from capture through tour scheduling and application conversion
  - Agent-backed tasks surface reminders and actions
- **Syndication workflow**
  - Listing syndication records can be created/updated, activated/paused, bulk-published, and exposed through feed endpoints with analytics
- **Notifications**
  - recurring in-app notifications and optional email side effects through command jobs and action triggers
  - registration verification emails and password reset emails are wired with Resend-compatible SMTP defaults

## Automation / jobs

Configured as Django management commands (callable manually, suitable for scheduler hooks):

- `backend/properties/management/commands/check_notifications.py`
  - emits rent due/overdue and lease-expiry notifications
- `backend/properties/management/commands/apply_late_fees.py`
  - computes late fees for delinquent active leases
- `backend/properties/management/commands/generate_rent_charges.py`
  - generates monthly rent receivable entries and can optionally preview charge/late-fee results
- `backend/properties/management/commands/run_recurring_transactions.py`
  - executes all due recurring accounting templates across organizations
- `backend/properties/management/commands/cleanup_accounts.py`
  - removes duplicate COA categories per organization for name-based collisions
- `backend/properties/management/commands/seed_data.py`
  - loads demo dataset for local environments
- `backend/properties/management/commands/seed_fs_data.py`
  - seeds SP demo data (customers, work orders, pricebook, estimates, reviews, campaigns, leads, service agreements)
  - supports `--only=<scope>` for targeted seeding
- `backend/properties/management/commands/process_autopay.py`
  - enqueues and processes automated autopay charges from active enrollments
- `backend/properties/management/commands/process_auto_pay.py`
  - legacy-compatible autopay processor command retained in repo
- `backend/properties/management/commands/send_rent_reminders.py`
  - sends 3-day, due-day, and overdue rent reminder emails
- `backend/properties/management/commands/run_agents.py`
  - runs active skill scanners and generates AgentTask entries for collections, leasing, maintenance, bookkeeping, and compliance
  - optional `--with-ai` flag enriches task recommendations via executor previews
- `backend/properties/management/commands/seed_agent_tasks.py`
  - seeds command center tasks and supports `--vertical=fs`
- `backend/properties/management/commands/seed_vendors.py`
  - creates vendor, bill, and work-order sample data
- `backend/properties/management/commands/seed_leads.py`
  - creates lead and lead activity sample data
- `backend/properties/management/commands/seed_work_orders.py`
  - creates work-order and schedule fixture data
- `backend/properties/management/commands/create_admin.py`
  - creates default admin + org (used by backend startup config)

### Current work snapshot (as of 2026-02-19)

- `Organization.vertical` is active and influences UI shell rendering through `frontend/src/services/verticalConfig.js`; `isFS`/`isPOS`/`isNP` are derived from org context in `userContext`.
- `backend/properties/agent_executors.py` and `backend/properties/management/commands/run_agents.py` now provide agent action execution and preview generation for command center tasks.
- Service Pro is fully represented across backend and frontend: `backend/properties/fs_views.py`, `backend/properties/models.py`, and `frontend/src/pages/fs/*` now drive SP workflows, not placeholders.
- `backend/properties/migrations/0033_add_organization_vertical.py` and `0034_rename_user_profile_roles.py` are the active role/vertical migrations; role aliases `landlord`/`vendor` map to `admin`/`staff`.
- Tenant portal routes (`/my-lease`, `/my-payments`, `/my-maintenance`, and tenant autopay flows) are implemented end-to-end with backend API support.
- Internal syndication dashboard/feed/analytics are implemented (`frontend/src/pages/syndication/*` + `/api/syndication/*`).
- Mobile responsiveness has been materially improved across shared layout and core PM/SP pages; full cross-device QA is still pending.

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
- `RESEND_API_KEY` (for transactional emails)
- email settings: `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`
- default SMTP host is `smtp.resend.com` when `EMAIL_HOST` is unset
- optional `EMAIL_BACKEND` override

Frontend expects:

- `REACT_APP_API_URL` (base API URL)
- `REACT_APP_STRIPE_PUBLISHABLE_KEY`
- `REACT_APP_SENTRY_DSN` (optional, frontend)
- `frontend/src/services/domainContext.js` expects host-domain detection for PM/SP routing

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
- Color and accent application is conditional by organization vertical across dashboard and shared navigation shells.

## Quick start

```bash
# backend
cd backend
python -m venv .venv
# activate venv
pip install -r requirements.txt
cp .env.example .env   # if you create one from backend/.env
python manage.py migrate
python manage.py create_admin
python manage.py seed_fs_data
python manage.py seed_fs_data --only=marketing
python manage.py seed_agent_tasks --vertical=fs
python manage.py runserver

# frontend
cd ../frontend
npm install
npm start
```

## Deployment/build artifacts

- `backend/Procfile`: runs `create_admin` then `gunicorn backend.wsgi`
- `frontend/Dockerfile`: builds static React bundle and serves on port 3000 via `serve`
- `backend/build.sh`: install deps, collectstatic, migrate, create default superuser, seed SP command/landing data with `seed_fs_data` and `seed_agent_tasks --vertical=fs`

## Notes for contributors

This README is intended as a fast onboarding map for agents:
- start by reading `backend/properties/models.py`, `backend/properties/views.py`, and `frontend/src/App.js`
- for cross-cutting tenancy behavior, inspect `backend/properties/middleware.py`, `mixins.py`, and `permissions.py`








