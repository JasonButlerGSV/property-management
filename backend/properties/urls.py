from django.urls import path
from rest_framework.routers import DefaultRouter

from .payment_views import (
    AutoPayStatusView,
    CancelAutoPayView,
    ConfirmAutoPayView,
    ConfirmStripePaymentView,
    CreatePaymentIntentView,
    PaymentHistoryView,
    PaymentViewSet,
    SetupAutoPayView,
)
from . import tenant_portal_views
from . import stripe_onboarding_views
from .security_deposit_views import SecurityDepositDispositionViewSet, SecurityDepositLedgerViewSet

from .accounting_views import (
    AccountingDashboardView,
    AccountingCashflowView,
    BudgetVsActualView,
    AccountingARAgingView,
    AccountingCategoryViewSet,
    BudgetViewSet,
    AccountingPnLView,
    PnLComparativeView,
    Vendor1099SummaryView,
    AccountingPeriodViewSet,
    AccountingRentRollView,
    AccountingTaxReportView,
    TransactionViewSet,
    OwnerStatementViewSet,
    GenerateOwnerStatementView,
    ExpenseViewSet,
    GenerateChargesView,
    ManagementFeeGenerateView,
    ManagementFeeHistoryView,
    BulkLateFeeView,
    JournalEntryViewSet,
    JournalEntryTemplateViewSet,
    RecordExpenseView,
    RecordIncomeView,
    RecordDistributionView,
    RecordTransferView,
    RecurringTransactionViewSet,
    ReportingBalanceSheetView,
    ReportingGeneralLedgerView,
    ReportingTrialBalanceView,
    OwnerDistributionViewSet,
    LateFeeRuleViewSet,
    ManagementFeeRuleViewSet,
    RentLedgerEntryViewSet,
)

from .lease_views import (
    LeaseViewSet,
    LeaseEscalationRuleViewSet,
    LeaseSigningPublicView,
    LeaseSigningPublicDocumentView,
    BulkLeaseActionView,
)

from .property_views import (
    PropertyViewSet,
    UnitViewSet,
    PublicListingDetailView,
    PublicListingsView,
    ListingPhotoViewSet,
    PropertyPhotoViewSet,
)

from .application_views import (
    PublicListingApplicationView,
    RentalApplicationViewSet,
    ScreeningRequestViewSet,
    ScreeningConsentPublicView,
    LeadSendEmailView,
)

from .maintenance_views import (
    MaintenanceRequestViewSet,
    BulkMaintenanceUpdateView,
)

from .messaging_views import (
    BulkEmailTenantsView,
    MessageViewSet,
    NotificationViewSet,
)

from .document_views import (
    DocumentViewSet,
    DocumentTemplateViewSet,
    GenerateFromTemplateView,
    SeedDefaultTemplatesView,
)

from .organization_views import (
    OrganizationDetailView,
    OrganizationInviteView,
    OrganizationInvitationsView,
    OrganizationMembersView,
    OrganizationUsersView,
    PlansView,
    CreateCheckoutSessionView,
    CreateCustomerPortalView,
    StripeWebhookView,
    RegisterView,
    VerifyEmailView,
    ResendVerificationView,
    MeView,
    BlogPostDetailView,
    BlogPostListView,
    sitemap_xml_view,
    AgentProfileViewSet,
    AIUsageSummaryView,
    SkillsLibraryView,
)

from .property_views import (
    TenantViewSet,
)

from .banking_views import (
    TransactionImportViewSet,
    ImportedTransactionViewSet,
    ClassificationRuleViewSet,
    BankReconciliationViewSet,
    BankAccountListCreateView,
    BankAccountDetailView,
    BankAccountSyncView,
    PlaidCreateLinkTokenView,
    PlaidExchangeTokenView,
    ImportedTransactionListCreateView,
    ImportedTransactionDetailView,
    CategorizeTransactionView,
    ExcludeTransactionView,
    BulkCategorizeView,
    BankingCSVImportView,
    CSVImportView,
    CSVImportConfirmView,
    ClassificationRuleListCreateView,
    ClassificationRuleDetailView,
    AutoClassifyView,
)

from .auth_views import (
    PasswordResetConfirmView,
    PasswordResetValidateTokenView,
)
from .throttled_views import ThrottledPasswordResetRequestView
from .bill_views import BillPaymentViewSet, BillViewSet, VendorViewSet
from .workorder_views import WorkOrderViewSet
from .owner_views import (
    OwnerDashboardView,
    OwnerPropertiesView,
    OwnerFinancialsView,
    OwnerStatementsView,
    OwnerDocumentsView,
)
from .fs_views import (
    CustomerViewSet,
    ReviewViewSet,
    CampaignViewSet,
    FSWorkOrderViewSet,
    EstimatePublicView,
    EstimateViewSet,
    ServiceAgreementViewSet,
    PricebookCategoryViewSet,
    PricebookItemViewSet,
)
from .lead_views import LeadViewSet
from .schedule_views import ScheduleItemsView
from .agent_views import (
    AgentChatHistoryView,
    AgentChatView,
    AgentActivityLogView,
    CustomSkillEntitiesView,
    CustomSkillVariablesView,
    CustomSkillViewSet,
    AgentSkillListView,
    AgentSkillRunView,
    AgentTaskApproveView,
    AgentTaskBatchActionView,
    AgentTaskDismissView,
    AgentTaskDetailView,
    AgentTaskExecuteActionView,
    AgentTaskExecuteView,
    AgentTaskListView,
    AgentTaskProvideInputView,
    AgentTaskScanView,
    AgentTaskSummaryView,
    AgentChannelDefinitionListView,
    AgentChannelDefinitionDetailView,
    AgentChannelDefinitionReorderView,
    WorkflowDetailView,
    WorkflowListCreateView,
    WorkflowRunCancelView,
    WorkflowRunDetailView,
    WorkflowRunStartView,
    WorkflowRunsListView,
    WorkflowTriggerOptionsView,
)
from .syndication_views import (
    BulkPublishView,
    SyndicationBulkUpdateView,
    SyndicationActivateView,
    SyndicationAnalyticsView,
    SyndicationDetailView,
    SyndicationFeedView,
    SyndicationListCreateView,
    SyndicationPauseView,
    SyndicationSyncView,
)
from . import report_pdf_views

router = DefaultRouter()
router.register("properties", PropertyViewSet, basename="property")
router.register("units", UnitViewSet, basename="unit")
router.register("tenants", TenantViewSet, basename="tenant")
router.register("leases", LeaseViewSet, basename="lease")
router.register("accounting/categories", AccountingCategoryViewSet, basename="accounting-category")
router.register("accounting/journal-entries", JournalEntryViewSet, basename="journal-entry")
router.register("accounting/transactions", TransactionViewSet, basename="transaction")
router.register(r"accounting/je-templates", JournalEntryTemplateViewSet, basename="je-template")
router.register("accounting/owner-statements", OwnerStatementViewSet, basename="owner-statement")
router.register("accounting/distributions", OwnerDistributionViewSet, basename="owner-distribution")
router.register("accounting/periods", AccountingPeriodViewSet, basename="accounting-period")
router.register(r"accounting/budgets", BudgetViewSet, basename="budget")
router.register("accounting/recurring", RecurringTransactionViewSet, basename="accounting-recurring")
router.register("accounting/classification-rules", ClassificationRuleViewSet, basename="accounting-classification-rules")
router.register("accounting/imports", TransactionImportViewSet, basename="accounting-import")
router.register(
    "accounting/imported-transactions",
    ImportedTransactionViewSet,
    basename="accounting-imported-transaction",
)
router.register(
    "accounting/reconciliations",
    BankReconciliationViewSet,
    basename="accounting-reconciliation",
)
router.register(
    "banking/reconciliations",
    BankReconciliationViewSet,
    basename="banking-reconciliation",
)
router.register("payments", PaymentViewSet, basename="payment")
router.register("notifications", NotificationViewSet, basename="notification")
router.register("messages", MessageViewSet, basename="message")
router.register("screenings", ScreeningRequestViewSet, basename="screening")
router.register("documents", DocumentViewSet, basename="document")
router.register("expenses", ExpenseViewSet, basename="expense")
router.register("rent-ledger", RentLedgerEntryViewSet, basename="rent-ledger")
router.register("accounting/late-fee-rules", LateFeeRuleViewSet, basename="late-fee-rule")
router.register(
    "accounting/management-fee-rules",
    ManagementFeeRuleViewSet,
    basename="management-fee-rule",
)
router.register(
    "accounting/security-deposits",
    SecurityDepositLedgerViewSet,
    basename="accounting-security-deposit",
)
router.register(
    "dispositions",
    SecurityDepositDispositionViewSet,
    basename="security-deposit-disposition",
)
router.register("vendors", VendorViewSet, basename="vendor")
router.register("bills", BillViewSet, basename="bill")
router.register("bill-payments", BillPaymentViewSet, basename="bill-payment")
router.register("leads", LeadViewSet, basename="lead")
router.register(
    "maintenance-requests",
    MaintenanceRequestViewSet,
    basename="maintenance-request",
)
router.register("work-orders", WorkOrderViewSet, basename="work-order")
router.register("fs/customers", CustomerViewSet, basename="fs-customer")
router.register("fs/work-orders", FSWorkOrderViewSet, basename="fs-work-order")
router.register("fs/reviews", ReviewViewSet, basename="fs-review")
router.register("fs/campaigns", CampaignViewSet, basename="fs-campaign")
router.register("fs/pricebook/categories", PricebookCategoryViewSet, basename="fs-pricebook-category")
router.register("fs/pricebook/items", PricebookItemViewSet, basename="fs-pricebook-item")
router.register("fs/estimates", EstimateViewSet, basename="fs-estimate")
router.register("fs/service-agreements", ServiceAgreementViewSet, basename="service-agreement")
router.register(r"agent-profiles", AgentProfileViewSet, basename="agent-profiles")
router.register(r"agent/custom-skills", CustomSkillViewSet, basename="custom-skill")
router.register(r"listing-photos", ListingPhotoViewSet, basename="listing-photo")
router.register("property-photos", PropertyPhotoViewSet, basename="property-photo")

urlpatterns = [
    path(
        "payments/create-intent/",
        CreatePaymentIntentView.as_view(),
        name="payments-create-intent",
    ),
    path(
        "payments/confirm/",
        ConfirmStripePaymentView.as_view(),
        name="payments-confirm",
    ),
    path(
        "payments/history/",
        PaymentHistoryView.as_view(),
        name="payments-history",
    ),
    path(
        "payments/setup-auto-pay/",
        SetupAutoPayView.as_view(),
        name="payments-setup-auto-pay",
    ),
    path(
        "payments/confirm-auto-pay/",
        ConfirmAutoPayView.as_view(),
        name="payments-confirm-auto-pay",
    ),
    path(
        "payments/cancel-auto-pay/",
        CancelAutoPayView.as_view(),
        name="payments-cancel-auto-pay",
    ),
    path(
        "payments/auto-pay-status/",
        AutoPayStatusView.as_view(),
        name="payments-auto-pay-status",
    ),
    path(
        "my-lease/",
        tenant_portal_views.MyLeaseView.as_view(),
        name="my-lease",
    ),
    path(
        "leases/<int:pk>/request-renewal/",
        tenant_portal_views.LeaseRequestRenewalView.as_view(),
        name="lease-request-renewal",
    ),
    path(
        "leases/<int:pk>/offer-renewal/",
        tenant_portal_views.LeaseOfferRenewalView.as_view(),
        name="lease-offer-renewal",
    ),
    path(
        "leases/<int:pk>/accept-renewal/",
        tenant_portal_views.LeaseAcceptRenewalView.as_view(),
        name="lease-accept-renewal",
    ),
    path(
        "leases/<int:pk>/decline-renewal/",
        tenant_portal_views.LeaseDeclineRenewalView.as_view(),
        name="lease-decline-renewal",
    ),
    path(
        "leases/<int:lease_pk>/escalation-rules/",
        LeaseEscalationRuleViewSet.as_view(
            {
                "get": "list",
                "post": "create",
            }
        ),
        name="lease-escalation-rules-list",
    ),
    path(
        "leases/<int:lease_pk>/escalation-rules/<int:pk>/",
        LeaseEscalationRuleViewSet.as_view(
            {
                "get": "retrieve",
                "patch": "partial_update",
                "put": "update",
                "delete": "destroy",
            }
        ),
        name="lease-escalation-rules-detail",
    ),
    path(
        "my-payments/",
        tenant_portal_views.MyPaymentsView.as_view(),
        name="my-payments",
    ),
    path(
        "my-payments/<int:pk>/receipt/",
        tenant_portal_views.PaymentReceiptView.as_view(),
        name="my-payment-receipt",
    ),
    path(
        "my-maintenance/",
        tenant_portal_views.MyMaintenanceView.as_view(),
        name="my-maintenance-list",
    ),
    path(
        "my-maintenance/<int:pk>/",
        tenant_portal_views.MyMaintenanceDetailView.as_view(),
        name="my-maintenance-detail",
    ),
    path(
        "my-maintenance/<int:pk>/comment/",
        tenant_portal_views.MaintenanceCommentView.as_view(),
        name="my-maintenance-comment",
    ),
    path(
        "autopay/status/",
        tenant_portal_views.AutoPayStatusView.as_view(),
        name="autopay-status",
    ),
    path(
        "autopay/setup-intent/",
        tenant_portal_views.AutoPaySetupIntentView.as_view(),
        name="autopay-setup-intent",
    ),
    path(
        "autopay/enroll/",
        tenant_portal_views.AutoPayEnrollView.as_view(),
        name="autopay-enroll",
    ),
    path(
        "autopay/cancel/",
        tenant_portal_views.AutoPayCancelView.as_view(),
        name="autopay-cancel",
    ),
    path(
        "autopay/update/",
        tenant_portal_views.AutoPayUpdateView.as_view(),
        name="autopay-update",
    ),
    path(
        "autopay/enrollments/",
        tenant_portal_views.AutoPayEnrollmentsView.as_view(),
        name="autopay-enrollments",
    ),
    path("register/", RegisterView.as_view(), name="register"),
    path("me/", MeView.as_view(), name="me"),
    path("organization/", OrganizationDetailView.as_view(), name="organization-detail"),
    path("organization/invite/", OrganizationInviteView.as_view(), name="organization-invite"),
    path("organization/members/", OrganizationMembersView.as_view(), name="organization-members"),
    path("organization/users/", OrganizationUsersView.as_view(), name="organization-users"),
    path("plans/", PlansView.as_view(), name="plans"),
    path("billing/checkout/", CreateCheckoutSessionView.as_view(), name="billing-checkout"),
    path("billing/portal/", CreateCustomerPortalView.as_view(), name="billing-portal"),
    path("billing/webhook/", StripeWebhookView.as_view(), name="stripe-webhook"),
    path(
        "organization/invitations/",
        OrganizationInvitationsView.as_view(),
        name="organization-invitations",
    ),
    path("listings/", PublicListingsView.as_view(), name="listings-public-index"),
    path(
        "listings/<slug:slug>/apply/",
        PublicListingApplicationView.as_view(),
        name="listing-application-submit",
    ),
    path(
        "listings/<slug:slug>/",
        PublicListingDetailView.as_view(),
        name="listings-public-detail",
    ),
    path("sitemap.xml", sitemap_xml_view, name="public-sitemap"),
    path(
        "api/blog/",
        BlogPostListView.as_view(),
        name="blog-list",
    ),
    path(
        "api/blog/<slug:slug>/",
        BlogPostDetailView.as_view(),
        name="blog-detail",
    ),
    path(
        "schedule/items/",
        ScheduleItemsView.as_view(),
        name="schedule-items",
    ),
    path(
        "blog/",
        BlogPostListView.as_view(),
        name="blog-list-nested",
    ),
    path(
        "blog/<slug:slug>/",
        BlogPostDetailView.as_view(),
        name="blog-detail-nested",
    ),
    path(
        "verify-email/<str:token>/",
        VerifyEmailView.as_view(),
        name="verify-email",
    ),
    path(
        "resend-verification/",
        ResendVerificationView.as_view(),
        name="resend-verification",
    ),
    path(
        "password-reset/",
        ThrottledPasswordResetRequestView.as_view(),
        name="password-reset-request",
    ),
    path(
        "password-reset/confirm/",
        PasswordResetConfirmView.as_view(),
        name="password-reset-confirm",
    ),
    path(
        "password-reset/validate/",
        PasswordResetValidateTokenView.as_view(),
        name="password-reset-validate",
    ),
    path(
        "screening/consent/<str:token>/",
        ScreeningConsentPublicView.as_view(),
        name="screening-consent",
    ),
    path(
        "leads/<int:pk>/send-email/",
        LeadSendEmailView.as_view(),
        name="lead-send-email",
    ),
    path(
        "lease/sign/<str:token>/",
        LeaseSigningPublicView.as_view(),
        name="lease-sign",
    ),
    path(
        "lease/sign/<str:token>/document/",
        LeaseSigningPublicDocumentView.as_view(),
        name="lease-signing-document",
    ),
    path(
        "stripe/connect/create-account/",
        stripe_onboarding_views.StripeConnectCreateView.as_view(),
        name="stripe-connect-create-account",
    ),
    path(
        "stripe/connect/status/",
        stripe_onboarding_views.StripeConnectStatusView.as_view(),
        name="stripe-connect-status",
    ),
    path(
        "stripe/connect/create-login-link/",
        stripe_onboarding_views.StripeConnectLoginLinkView.as_view(),
        name="stripe-connect-create-login-link",
    ),
    path(
        "stripe/customer/setup-intent/",
        stripe_onboarding_views.StripeCustomerSetupIntentView.as_view(),
        name="stripe-customer-setup-intent",
    ),
    path(
        "stripe/customer/save-payment-method/",
        stripe_onboarding_views.StripeCustomerSavePaymentMethodView.as_view(),
        name="stripe-customer-save-payment-method",
    ),
    path(
        "stripe/customer/payment-method/",
        stripe_onboarding_views.StripeCustomerPaymentMethodView.as_view(),
        name="stripe-customer-payment-method",
    ),
    path(
        "stripe/fee-settings/",
        stripe_onboarding_views.StripeFeeSettingsView.as_view(),
        name="stripe-fee-settings",
    ),
    path(
        "tenants/bulk-email/",
        BulkEmailTenantsView.as_view(),
        name="tenants-bulk-email",
    ),
    path(
        "maintenance-requests/bulk-update/",
        BulkMaintenanceUpdateView.as_view(),
        name="maintenance-requests-bulk-update",
    ),
    path(
        "leases/bulk-action/",
        BulkLeaseActionView.as_view(),
        name="leases-bulk-action",
    ),
    path(
        "accounting/generate-charges/",
        GenerateChargesView.as_view(),
        name="accounting-generate-charges",
    ),
    path(
        "accounting/bulk-late-fees/",
        BulkLateFeeView.as_view(),
        name="accounting-bulk-late-fees",
    ),
    path(
        "accounting/management-fees/generate/",
        ManagementFeeGenerateView.as_view(),
        name="accounting-management-fees-generate",
    ),
    path(
        "accounting/management-fees/history/",
        ManagementFeeHistoryView.as_view(),
        name="accounting-management-fees-history",
    ),
    path(
        "accounting/dashboard/",
        AccountingDashboardView.as_view(),
        name="accounting-dashboard",
    ),
    path(
        "accounting/pnl/",
        AccountingPnLView.as_view(),
        name="accounting-pnl",
    ),
    # PDF export routes
    path(
        "accounting/reports/pnl/pdf/",
        report_pdf_views.PnLPDFView.as_view(),
        name="accounting-pnl-pdf",
    ),
    path(
        "accounting/reports/pnl-comparative/",
        PnLComparativeView.as_view(),
        name="accounting-pnl-comparative",
    ),
    path(
        "accounting/reports/1099-summary/",
        Vendor1099SummaryView.as_view(),
        name="accounting-1099-summary",
    ),
    path(
        "accounting/record-income/",
        RecordIncomeView.as_view(),
        name="accounting-record-income",
    ),
    path(
        "accounting/reports/ar-aging/",
        AccountingARAgingView.as_view(),
        name="accounting-ar-aging",
    ),
    path(
        "accounting/record-expense/",
        RecordExpenseView.as_view(),
        name="accounting-record-expense",
    ),
    path(
        "accounting/record-distribution/",
        RecordDistributionView.as_view(),
        name="accounting-record-distribution",
    ),
    path(
        "accounting/record-transfer/",
        RecordTransferView.as_view(),
        name="accounting-record-transfer",
    ),
    path(
        "accounting/reports/trial-balance/",
        ReportingTrialBalanceView.as_view(),
        name="accounting-trial-balance",
    ),
    path(
        "accounting/reports/trial-balance/pdf/",
        report_pdf_views.TrialBalancePDFView.as_view(),
        name="accounting-trial-balance-pdf",
    ),
    path(
        "accounting/reports/balance-sheet/",
        ReportingBalanceSheetView.as_view(),
        name="accounting-balance-sheet",
    ),
    path(
        "accounting/reports/balance-sheet/pdf/",
        report_pdf_views.BalanceSheetPDFView.as_view(),
        name="accounting-balance-sheet-pdf",
    ),
    path(
        "accounting/reports/general-ledger/",
        ReportingGeneralLedgerView.as_view(),
        name="accounting-general-ledger",
    ),
    path(
        "accounting/reports/general-ledger/pdf/",
        report_pdf_views.GeneralLedgerPDFView.as_view(),
        name="accounting-general-ledger-pdf",
    ),
    path(
        "accounting/cashflow/",
        AccountingCashflowView.as_view(),
        name="accounting-cashflow",
    ),
    path(
        "accounting/rent-roll/",
        AccountingRentRollView.as_view(),
        name="accounting-rent-roll",
    ),
    path(
        "accounting/rent-roll/pdf/",
        report_pdf_views.RentRollPDFView.as_view(),
        name="accounting-rent-roll-pdf",
    ),
    path(
        "accounting/tax-report/",
        AccountingTaxReportView.as_view(),
        name="accounting-tax-report",
    ),
    path(
        "accounting/tax-report/pdf/",
        report_pdf_views.TaxSummaryPDFView.as_view(),
        name="accounting-tax-report-pdf",
    ),
    path(
        "accounting/reports/budget-vs-actual/",
        BudgetVsActualView.as_view(),
        name="accounting-budget-vs-actual",
    ),
    path(
        "owner/dashboard/",
        OwnerDashboardView.as_view(),
        name="owner-dashboard",
    ),
    path(
        "owner/statements/pdf/",
        report_pdf_views.OwnerStatementPDFView.as_view(),
        name="owner-statements-pdf",
    ),
    path(
        "owner/properties/",
        OwnerPropertiesView.as_view(),
        name="owner-properties",
    ),
    path(
        "owner/financials/",
        OwnerFinancialsView.as_view(),
        name="owner-financials",
    ),
    path(
        "owner/statements/",
        OwnerStatementsView.as_view(),
        name="owner-statements",
    ),
    path(
        "owner/documents/",
        OwnerDocumentsView.as_view(),
        name="owner-documents",
    ),
    path(
        "accounting/owner-statements/generate/",
        GenerateOwnerStatementView.as_view(),
        name="accounting-generate-owner-statement",
    ),
    path(
        "document-templates/",
        DocumentTemplateViewSet.as_view({"get": "list", "post": "create"}),
        name="document-template-list-create",
    ),
    path(
        "document-templates/<int:pk>/",
        DocumentTemplateViewSet.as_view(
            {"get": "retrieve", "patch": "partial_update", "delete": "destroy"}
        ),
        name="document-template-detail",
    ),
    path("templates/seed-defaults/", SeedDefaultTemplatesView.as_view(), name="seed-default-templates"),
    path(
        "documents/generate-from-template/",
        GenerateFromTemplateView.as_view(),
        name="document-generate-from-template",
    ),
    path("import/preview/", CSVImportView.as_view(), name="import-preview"),
    path("import/confirm/", CSVImportConfirmView.as_view(), name="import-confirm"),
    # Banking
    path("banking/accounts/", BankAccountListCreateView.as_view(), name="banking-accounts"),
    path("banking/accounts/<int:pk>/", BankAccountDetailView.as_view(), name="banking-account-detail"),
    path("banking/accounts/<int:pk>/sync/", BankAccountSyncView.as_view(), name="banking-account-sync"),
    path("banking/plaid/create-link-token/", PlaidCreateLinkTokenView.as_view(), name="banking-plaid-create-link-token"),
    path("banking/plaid/exchange-token/", PlaidExchangeTokenView.as_view(), name="banking-plaid-exchange-token"),
    path("banking/transactions/", ImportedTransactionListCreateView.as_view(), name="banking-transactions"),
    path(
        "banking/transactions/<int:pk>/",
        ImportedTransactionDetailView.as_view(),
        name="banking-transaction-detail",
    ),
    path(
        "banking/transactions/<int:pk>/categorize/",
        CategorizeTransactionView.as_view(),
        name="banking-transaction-categorize",
    ),
    path(
        "banking/transactions/<int:pk>/exclude/",
        ExcludeTransactionView.as_view(),
        name="banking-transaction-exclude",
    ),
    path(
        "banking/transactions/bulk-categorize/",
        BulkCategorizeView.as_view(),
        name="banking-bulk-categorize",
    ),
    path("banking/import-csv/", BankingCSVImportView.as_view(), name="banking-import-csv"),
    path("banking/rules/", ClassificationRuleListCreateView.as_view(), name="banking-rules"),
    path("banking/rules/<int:pk>/", ClassificationRuleDetailView.as_view(), name="banking-rule-detail"),
    path("banking/auto-classify/", AutoClassifyView.as_view(), name="banking-auto-classify"),
    path("syndication/", SyndicationListCreateView.as_view(), name="syndication-list-create"),
    path(
        "syndication/listings/bulk-update/",
        SyndicationBulkUpdateView.as_view(),
        name="syndication-bulk-update",
    ),
    path(
        "syndication/listings/sync/",
        SyndicationSyncView.as_view(),
        name="syndication-sync",
    ),
    path("syndication/<int:pk>/", SyndicationDetailView.as_view(), name="syndication-detail"),
    path(
        "syndication/<int:pk>/activate/",
        SyndicationActivateView.as_view(),
        name="syndication-activate",
    ),
    path(
        "syndication/<int:pk>/pause/",
        SyndicationPauseView.as_view(),
        name="syndication-pause",
    ),
    path("syndication/bulk-publish/", BulkPublishView.as_view(), name="syndication-bulk-publish"),
    path("syndication/feed/", SyndicationFeedView.as_view(), name="syndication-feed"),
    path(
        "syndication/analytics/",
        SyndicationAnalyticsView.as_view(),
        name="syndication-analytics",
    ),
    path("workflows/trigger-options/", WorkflowTriggerOptionsView.as_view(), name="workflow-trigger-options"),
    path("workflows/", WorkflowListCreateView.as_view(), name="workflow-list-create"),
    path("workflows/<uuid:workflow_id>/", WorkflowDetailView.as_view(), name="workflow-detail"),
    path("workflows/<uuid:workflow_id>/run/", WorkflowRunStartView.as_view(), name="workflow-run-start"),
    path("workflows/<uuid:workflow_id>/runs/", WorkflowRunsListView.as_view(), name="workflow-runs"),
    path("workflow-runs/<uuid:run_id>/", WorkflowRunDetailView.as_view(), name="workflow-run-detail"),
    path("workflow-runs/<uuid:run_id>/cancel/", WorkflowRunCancelView.as_view(), name="workflow-run-cancel"),
    path("ai-usage/summary/", AIUsageSummaryView.as_view(), name="ai-usage-summary"),
    path("api/agent/chat/", AgentChatView.as_view(), name="agent-chat"),
    path("api/agent/chat/history/", AgentChatHistoryView.as_view(), name="agent-chat-history"),
    path("api/agent-tasks/scan/", AgentTaskScanView.as_view(), name="agent-task-scan-api-prefixed"),
    path(
        "api/agent-tasks/<int:pk>/execute-action/",
        AgentTaskExecuteActionView.as_view(),
        name="agent-task-execute-action-api-prefixed",
    ),
    path("api/agent-chat/", AgentChatView.as_view(), name="agent-chat-api-prefixed"),
    path("api/agent/tasks/", AgentTaskListView.as_view(), name="agent-task-list"),
    path("api/agent/tasks/batch/", AgentTaskBatchActionView.as_view(), name="agent-task-batch"),
    path("api/agent/tasks/summary/", AgentTaskSummaryView.as_view(), name="agent-task-summary"),
    path("api/agent/tasks/<int:pk>/", AgentTaskDetailView.as_view(), name="agent-task-detail"),
    path("api/agent/tasks/<int:pk>/approve/", AgentTaskApproveView.as_view(), name="agent-task-approve"),
    path("api/agent/tasks/<int:pk>/dismiss/", AgentTaskDismissView.as_view(), name="agent-task-dismiss"),
    path("api/agent/tasks/<int:pk>/execute/", AgentTaskExecuteView.as_view(), name="agent-task-execute"),
    path(
        "api/agent/tasks/<int:pk>/provide-input/",
        AgentTaskProvideInputView.as_view(),
        name="agent-task-provide-input",
    ),
    path("api/agent/skills/", AgentSkillListView.as_view(), name="agent-skill-list"),
    path("api/agent/skills/<int:pk>/run/", AgentSkillRunView.as_view(), name="agent-skill-run"),
    path("api/agent/channels/", AgentChannelDefinitionListView.as_view(), name="agent-channel-list"),
    path("api/agent/channels/<int:pk>/", AgentChannelDefinitionDetailView.as_view(), name="agent-channel-detail"),
    path("api/agent/channels/reorder/", AgentChannelDefinitionReorderView.as_view(), name="agent-channel-reorder"),
    path("agent/chat/", AgentChatView.as_view(), name="agent-chat-compat"),
    path("agent/chat/history/", AgentChatHistoryView.as_view(), name="agent-chat-history-compat"),
    path("agent-chat/", AgentChatView.as_view(), name="agent-chat-flat"),
    path("agent-tasks/", AgentTaskListView.as_view(), name="agent-task-list-flat"),
    path("agent-tasks/scan/", AgentTaskScanView.as_view(), name="agent-task-scan"),
    path(
        "agent-tasks/<int:pk>/execute-action/",
        AgentTaskExecuteActionView.as_view(),
        name="agent-task-execute-action",
    ),
    path("agent/tasks/", AgentTaskListView.as_view(), name="agent-task-list-compat"),
    path("agent/tasks/batch/", AgentTaskBatchActionView.as_view(), name="agent-task-batch-compat"),
    path("agent/tasks/summary/", AgentTaskSummaryView.as_view(), name="agent-task-summary-compat"),
    path("agent/tasks/<int:pk>/", AgentTaskDetailView.as_view(), name="agent-task-detail-compat"),
    path("agent/tasks/<int:pk>/approve/", AgentTaskApproveView.as_view(), name="agent-task-approve-compat"),
    path("agent/tasks/<int:pk>/dismiss/", AgentTaskDismissView.as_view(), name="agent-task-dismiss-compat"),
    path("agent/tasks/<int:pk>/execute/", AgentTaskExecuteView.as_view(), name="agent-task-execute-compat"),
    path(
        "agent/tasks/<int:pk>/provide-input/",
        AgentTaskProvideInputView.as_view(),
        name="agent-task-provide-input-compat",
    ),
    path("agent/skills/", AgentSkillListView.as_view(), name="agent-skill-list-compat"),
    path("agent/skills/<int:pk>/run/", AgentSkillRunView.as_view(), name="agent-skill-run-compat"),
    path("agent/channels/", AgentChannelDefinitionListView.as_view(), name="agent-channel-list-compat"),
    path("agent/channels/<int:pk>/", AgentChannelDefinitionDetailView.as_view(), name="agent-channel-detail-compat"),
    path("agent/channels/reorder/", AgentChannelDefinitionReorderView.as_view(), name="agent-channel-reorder-compat"),
    path(
        "agent/custom-skills/variables/",
        CustomSkillVariablesView.as_view(),
        name="custom-skill-variables",
    ),
    path(
        "agent/custom-skills/entities/",
        CustomSkillEntitiesView.as_view(),
        name="custom-skill-entities",
    ),
    path(
        "agent/activity-log/",
        AgentActivityLogView.as_view(),
        name="agent-activity-log",
    ),
    path("agent/skills-library/", SkillsLibraryView.as_view(), name="skills-library"),
    path(
        "fs/estimates/public/<str:token>/",
        EstimatePublicView.as_view(),
        name="estimate-public",
    ),
]
router.register("applications", RentalApplicationViewSet, basename="rental-application")
urlpatterns += router.urls
