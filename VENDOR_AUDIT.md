# Vendor System Audit

## Summary
- Backend models: 2 of 4 built
- Backend endpoints: 3 of 6 built
- Frontend pages: 0 of 6 built
- Registration flow: Partial

## What Exists
- Backend models
  - `backend/properties/models.py:947` has `Vendor` model.
  - `backend/properties/models.py:1134` has `WorkOrder` model with `maintenance_request`, `vendor`, `status`, `priority`, and `scheduled_date` fields.
  - `backend/properties/permissions.py:17` has `IsVendor` permission class.
  - Vendor-related view/endpoint files exist in backend:
    - `backend/properties/bill_views.py` has `VendorViewSet` and `BillViewSet`.
    - `backend/properties/vendor_portal_views.py` has vendor portal work-order and profile/dashboard views and actions.
    - `backend/properties/workorder_views.py` has `WorkOrderViewSet`.
  - Serializers for vendors and work orders are present in `backend/properties/serializers.py`:
    - `VendorListSerializer` / `VendorSerializer`
    - `WorkOrderSerializer`, `WorkOrderListSerializer`, `WorkOrderCreateSerializer`, `VendorWorkOrderSerializer`
    - `VendorInvoiceSerializer` (serializer-only, not a model serializer)
  - URL routing includes vendor routes in `backend/properties/urls.py`:
    - `vendors` router (`/api/vendors/`)
    - work-order router (`/api/work-orders/`)
    - vendor portal router (`/api/vendor-portal/work-orders/`)
    - `/api/vendor-portal/profile/`, `/api/vendor-portal/dashboard/`, `/api/vendors/<int:pk>/invite/`, `/api/vendor/register/<str:token>/`
- Frontend and API
  - Vendor portal UI exists as `frontend/src/pages/VendorPortal.js` and is mounted at `/vendor-portal/*` in `frontend/src/App.js:279`.
  - Layout has vendor role nav section (`Dashboard`, `Work Orders`, `Invoices`, `Profile`) in `frontend/src/components/Layout.js:460`.
  - API methods exist in `frontend/src/services/api.js` for vendor work-order workflow: `getVendors`, `inviteVendor`, `getVendorPortalWorkOrders`, `getVendorPortalWorkOrder`, `vendorAcceptWorkOrder`, `vendorStartWork`, `vendorCompleteWork`, `vendorRejectWorkOrder`, `vendorSubmitInvoice`, `getVendorPortalProfile`, `getVendorPortalDashboard`.
  - `frontend/src/services/userContext.js` has `isVendor` flag.
  - Migrations include vendor-related entries and are applied in the current DB (`backend/db.sqlite3`): `properties.0023_bill_billpayment_vendor_bill_vendor`, `properties.0025_workorder_vendor_invite_fields`.

## What's Missing
- Backend models
  - `VendorInvitation` model is not defined (searched by model class name).
  - `VendorInvoice` model is not defined (no `class VendorInvoice(...)`).
  - `UserProfile.role` choices are only `landlord` and `tenant` (`backend/properties/models.py:431-434`); no `vendor` choice.
  - `Vendor` has `organization = ForeignKey(...)` (`backend/properties/models.py:968`) instead of `M2M` `organizations`.
  - `Vendor` schema does not match requested fields (`business_name`, `service_categories`, `hourly_rate`, `license_number`); it uses `name`, `category`, `tax_id`, etc.
- Backend endpoints
  - `backend/properties/views.py`/`vendor_views.py` does not contain a `VendorInvitation` flow API.
  - Invitation endpoint path is `/api/vendors/<int:pk>/invite/`, not `/api/vendors/invite/`.
  - Expected `/api/my-vendor-profile/` and `/api/my-work-orders/` routes are not present; equivalent routes are `/api/vendor-portal/profile/` and `/api/vendor-portal/work-orders/`.
  - Invoice workflow endpoints for `approve`, `reject`, `mark-paid` are not implemented; only `submit_invoice` and bill `pay/cancel` operations exist.
- Frontend registration
  - `frontend/src/pages/Register.js` role selector has only `Landlord` and `Tenant`; no `Vendor` option.
  - No vendor-specific fields shown in registration (`business_name`, `services`, `phone`).
  - `?vendor_invite=TOKEN` query handling is not implemented in `Register`.
- Frontend pages/routes
  - Missing pages: `VendorDashboard.js`, `VendorWorkOrders.js`, `VendorWorkOrderDetail.js`, `VendorInvoices.js`, `VendorProfile.js`, `Vendors.js`.
  - Missing explicit routes in `frontend/src/App.js`: `/vendor-dashboard`, `/vendor-work-orders`, `/vendor-invoices`, `/vendor-profile`, `/vendors`.
  - Landlord side Operations nav in `frontend/src/components/Layout.js` has no `Vendors` menu item.

## Errors Found
- `python manage.py showmigrations properties` fails in this environment due missing dependency: `ModuleNotFoundError: No module named 'reportlab'` (import path: `tenant_portal_views -> receipt_generator -> reportlab.lib.pagesizes`).
- Because of that command failure, migration status was confirmed from `backend/db.sqlite3` migration table instead.
- Registration backend rejects `vendor` roles in `backend/properties/views.py` (`role not in {landlord, tenant}`), so full vendor self-registration path is incomplete.
