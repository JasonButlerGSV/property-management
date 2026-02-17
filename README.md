# Onyx Property Management

## Context for agents

`onyx` is a full-stack property-management application with a Django REST Framework backend and a React SPA frontend.  
The code base is already organized around tenant-facing flows, landlord operations, accounting, and document/signature workflows.
  
**Last Context Refresh:** February 17, 2026

Primary references for onboarding and planning:

- `README.md` (architecture + API + data flow)
- `ROADMAP.md` (current completed work and planned phases)

## High-level architecture

- **Backend**: Django 6 + Django REST Framework in `backend/`
- **Frontend**: React + Material UI in `frontend/`
- **Data model boundary**: Organization-level tenancy isolation using `Organization` + `UserProfile`
- **Auth**: JWT via `djangorestframework-simplejwt`
- **Organization dimensioning**: `Organization.vertical` supports `property_management`, `field_services`, `point_of_sale`, and `nonprofit`; frontend branding/nav adapts via vertical config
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
- `backend/properties/serializers.py`
  - Domain serializers + read-only computed fields + validation for public screening/lease forms
- `backend/properties/views.py`
  - Main API controllers using DRF viewsets and APIViews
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

## Compact endpoint matrix (agent map)

| Family | Endpoint | Methods | Auth | Notes |
|---|---|---|---|---|
| Identity | `/api/token/`, `/api/token/refresh/`, `/api/register/`, `/api/me/` | GET / POST / PATCH | Public / JWT | Token and profile bootstrap |
| Org mgmt | `/api/organization/`, `/api/organization/invite/`, `/api/organization/members/`, `/api/organization/users/`, `/api/organization/invitations/` | GET / PATCH / POST | JWT (admin for invites/members actions) | Org context controls tenancy |
| Catalog | `/api/properties/`, `/api/units/`, `/api/tenants/`, `/api/leases/` | CRUD | JWT | Tenant read, landlord write |
| Applications + signatures | `/api/applications/`, `/api/screenings/`, `/api/leases/{id}/generate-document/`, `/api/leases/{id}/send-for-signing/`, `/api/leases/{id}/landlord-sign/`, `/api/lease/sign/{token}/` | GET / POST / PATCH | JWT (public signing route) | Application, screening, and lease signature flows |
| Public funnels | `/api/listings/`, `/api/listings/{slug}/`, `/api/listings/{slug}/apply/`, `/api/screening/consent/{token}/` | GET / POST | Public | Candidate intake + consent capture |
| Billing + rent payment | `/api/payments/`, `/api/payments/create-intent/`, `/api/payments/confirm/`, `/api/payments/history/` | GET / POST | JWT | Payment confirmation creates `Transaction` and posts a JournalEntry (`rent_payment`) |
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
| Operations | `/api/expenses/`, `/api/accounting/late-fee-rules/`, `/api/maintenance-requests/`, `/api/messages/`, `/api/notifications/`, `/api/documents/` | CRUD / action routes | JWT | Operational/supporting modules |

### Security / tenancy model

- `OrganizationQuerySetMixin` scopes ORM lookups to `request.organization`.
- `resolve_request_organization()` is called before most accounting writes.
- `IsLandlord` protects accounting-heavy write operations.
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
- `seed_accounts` and `run_recurring_transactions` commands are still pending; duplicate cleanup command is now available.
- New management commands now include `run_recurring_transactions.py`, `process_autopay.py`, `run_agents.py`, `seed_vendors.py`, `seed_leads.py`, `seed_work_orders.py`.
- Bank import and reconciliation endpoints are now live (`/api/accounting/imports/*`, `/api/accounting/imported-transactions/*`, `/api/accounting/reconciliations/*`) plus `ClassificationRule`.
- Some accounting report paths still read legacy `Transaction` totals in selected legacy views while journal-line-backed endpoints are now primary for new reporting flows.

## Frontend architecture

- `frontend/src/App.js`
  - Route map for auth, public pages, and protected dashboard pages
  - Public routes:
    - `/`
    - `/login`, `/register`
    - `/listing/:slug`, `/listing/:slug/apply`, `/browse-listings`
    - `/screening/consent/:token`, `/lease/sign/:token`
  - Protected routes under shared layout:
  - `/dashboard`, `/properties`, `/tenants`, `/screenings`, `/applications`, `/leases`
  - `/payments`, `/accounting*`, `/maintenance`, `/messages`, `/documents`, `/templates`
  - `/my-lease`, `/pay-rent`, `/listings`, `/settings`, `/leads`, `/vendors`, `/work-orders` etc.
  - `/vendor-portal`, `/vendor-portal/work-orders`, `/vendor-portal/invoices`
  - `/fs/dashboard`, `/fs/jobs`, `/fs/customers`, `/fs/technicians`, `/fs/estimates`, `/fs/reviews`, `/fs/campaigns`, `/fs/pricebook`, `/fs/schedule`, `/fs/dispatch`, `/fs/bills`, `/fs/service-agreements`
- `frontend/src/services/auth.js`
  - In-memory token handling and register/login/refresh/logout helpers
- `frontend/src/services/api.js`
  - Central API client (axios) with request/refresh interceptors
  - Dedicated methods for each backend endpoint including public + tenant/landlord flows
  - Agent API helper methods for dashboard automation (`agentChat`, `getAgentTasks`, `getAgentTaskDetail`, `approveAgentTask`, `dismissAgentTask`, `executeAgentTask`, `provideAgentTaskInput`, `getAgentSkills`, `runAgentSkill`, `getAgentTaskSummary`, `getAgentChatHistory`)
  - Autopay helpers (`autoPaySetupIntent`, `autoPayEnroll`, `autoPayUpdate`, `autoPayCancel`, `getAutopayEnrollments`, `getAutoPayStatus`)
  - Lead, vendor, and reconciliation helpers (`getLeads`, `getVendors`, `getWorkOrders`, `getVendorPortalWorkOrders`, `getImportedTransactions`, `getReconciliations`, `createReconciliation`, `addReconciliationMatch`)
- `frontend/src/services/userContext.js`
  - User + organization context + role/vertical flags (`isTenant`, `isLandlord`, `isOrgAdmin`, `isVendor`, `isFS`, `isPOS`, `isNP`)
- `frontend/src/services/themeContext.js`
  - Session-scoped dark/light theme
- `frontend/src/components/Layout.js`
  - Sidebar, role-based nav sections, top bar, notifications
- `frontend/src/components/NotificationBell.js`
  - Read/unread UX with mark-as-read and popover list
- `frontend/src/pages/Dashboard.js`
  - Conversational Agent Feed UI replaces the prior two-column pending-review/performance section while retaining all existing dashboard sections.
  - Filterable agent message list by skill type (All, Collections, Leasing, Maintenance, Bookkeeping, Compliance).
  - Message-level actions: preview (`Show Me`), execute (`Approve & Run`), and `Skip`.
  - Natural-language command input (`scan`, `run`, `check`, `approve all`, `run all`, `dismiss all`) to trigger active agent scans.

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

### 5) Dashboard agent feed workflow

```text
Dashboard user types command / reviews feed
  -> handleAgentCommand or message action
  -> optional api.runAgentSkill(skillId) for scans, or api.executeAgentTask(taskId) / api.dismissAgentTask(taskId)
  -> api.getAgentTaskFeed refreshes pending queue
  -> optional api.previewAgentTask(taskId) for inline preview before execution
```

### 3) Reporting from posted lines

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

### 4) Org request context flow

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
- **Vendor and contractor workflows**
  - Vendor onboarding/invitations and work-order lifecycle management
  - Vendor portal for accepting/starting/completing work and submitting invoices
- **Lead to tenant pipeline**
  - Leads move from capture through tour scheduling and application conversion
  - Agent-backed tasks surface reminders and actions
- **Notifications**
  - recurring in-app notifications and optional email side effects through command jobs and action triggers

## Automation / jobs

Configured as Django management commands (callable manually, suitable for scheduler hooks):

- `backend/properties/management/commands/check_notifications.py`
  - emits rent due/overdue and lease-expiry notifications
- `backend/properties/management/commands/apply_late_fees.py`
  - computes late fees for delinquent active leases
- `backend/properties/management/commands/cleanup_accounts.py`
  - removes duplicate COA categories per organization for name-based collisions
- `backend/properties/management/commands/seed_data.py`
  - loads demo dataset for local environments
- `backend/properties/management/commands/process_autopay.py`
  - enqueues and processes automated autopay charges from active enrollments
- `backend/properties/management/commands/run_agents.py`
  - runs active skill scanners and generates AgentTask entries for collections, leasing, maintenance, bookkeeping, and compliance
  - optional `--with-ai` flag enriches task recommendations via executor previews
- `backend/properties/management/commands/seed_vendors.py`
  - creates vendor, bill, and work-order sample data
- `backend/properties/management/commands/seed_leads.py`
  - creates lead and lead activity sample data
- `backend/properties/management/commands/seed_work_orders.py`
  - creates recurring vendor work-order fixtures
- `backend/properties/management/commands/create_admin.py`
  - creates default admin + org (used by backend startup config)

### Current work snapshot (as of 2026-02-17)

- `Organization.vertical` is active and influences UI shell rendering through `frontend/src/services/verticalConfig.js`; `isFS`/`isPOS`/`isNP` are derived from org context in `userContext`.
- `backend/properties/agent_executors.py` and `backend/properties/management/commands/run_agents.py` now provide agent action execution and preview generation for command center tasks.
- Field-Services is scaffolded in frontend route surface and nav (`/fs/*`) with core pages like `FSDashboard`, `FSJobs`, and `FSCustomers`; many FS pages remain placeholders and need API integration.
- `backend/properties/migrations/0033_add_organization_vertical.py` and `0034_rename_user_profile_roles.py` are the active role/vertical migrations; role aliases `landlord`/`vendor` map to `admin`/`staff`.

## Environment and run notes

Backend expects env vars in `backend/.env`:

- `SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`
- `DATABASE_URL` (defaults to sqlite if unset)
- `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`
- email settings: `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`
- optional `EMAIL_BACKEND` override

Frontend expects:

- `REACT_APP_API_URL` (base API URL)
- `REACT_APP_STRIPE_PUBLISHABLE_KEY`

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
python manage.py runserver

# frontend
cd ../frontend
npm install
npm start
```

## Deployment/build artifacts

- `backend/Procfile`: runs `create_admin` then `gunicorn backend.wsgi`
- `frontend/Dockerfile`: builds static React bundle and serves on port 3000 via `serve`
- `backend/build.sh`: install deps, collectstatic, migrate, create default superuser

## Notes for contributors

This README is intended as a fast onboarding map for agents:
- start by reading `backend/properties/models.py`, `backend/properties/views.py`, and `frontend/src/App.js`
- for cross-cutting tenancy behavior, inspect `backend/properties/middleware.py`, `mixins.py`, and `permissions.py`
