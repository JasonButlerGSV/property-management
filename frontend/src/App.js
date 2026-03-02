import React, { Suspense } from "react";
import * as Sentry from "@sentry/react";
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useParams,
} from "react-router-dom";
import { Box, Button, CircularProgress, Typography } from "@mui/material";
import { CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import "./App.css";
import Layout from "./components/Layout";
import { HelmetProvider } from "react-helmet-async";
import ProtectedRoute from "./components/ProtectedRoute";
import Dashboard from "./pages/Dashboard";
import DashboardLegacy from "./pages/dashboard-backup-pre-redesign/Dashboard";
import Documents from "./pages/Documents";
import Accounting from "./pages/Accounting";
import Banking from "./components/Banking";
import MaintenanceList from "./pages/MaintenanceList";
import MaintenanceForm from "./pages/MaintenanceForm";
import ExpenseForm from "./pages/ExpenseForm";
import FinancialReports from "./pages/FinancialReports";
import LeaseForm from "./pages/LeaseForm";
import LeaseList from "./pages/LeaseList";
import Login from "./pages/Login";
import Messages from "./pages/Messages";
import MyLease from "./pages/MyLease";
import BillsAndVendors from "./pages/BillsAndVendors";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import PaymentForm from "./pages/PaymentForm";
import PaymentsList from "./pages/PaymentsList";
import PayRent from "./pages/PayRent";
import MyMaintenance from "./pages/MyMaintenance";
import Applications from "./pages/Applications";
import PropertyList from "./pages/PropertyList";
import Register from "./pages/Register";
import RentLedger from "./pages/RentLedger";
import ScreeningConsent from "./pages/ScreeningConsent";
import TenantForm from "./pages/TenantForm";
import TenantList from "./pages/TenantList";
import OrgSettings from "./pages/OrgSettings";
import Welcome from "./pages/Welcome";
import Schedule from "./pages/Schedule";
import TriageMode from "./pages/TriageMode";
import Templates from "./pages/Templates";
import Workflows from "./pages/Workflows";
import UpgradeRequired from "./pages/UpgradeRequired";
import ListingPublic from "./pages/ListingPublic";
import ListingsIndex from "./pages/ListingsIndex";
import MyListings from "./pages/MyListings";
import SyndicationDashboard from "./pages/syndication/SyndicationDashboard";
import UnitForm from "./pages/UnitForm";
import ListingApply from "./pages/ListingApply";
import LeaseSigning from "./pages/LeaseSigning";
import Leads from "./pages/Leads";
import Vendors from "./pages/Vendors";
import VendorPortal from "./pages/VendorPortal";
import VendorRegister from "./pages/VendorRegister";
import OnyxLanding from "./components/LandingPage";
import CorporateHomePage from "./pages/CorporateHomePage";
import ListingsFeature from "./pages/features/ListingsFeature";
import VerifyEmail from "./pages/VerifyEmail";
import Onboarding from "./pages/Onboarding";
import DataImport from "./pages/DataImport";
import LeasingFeature from "./pages/features/LeasingFeature";
import AccountingFeature from "./pages/features/AccountingFeature";
import PaymentsFeature from "./pages/features/PaymentsFeature";
import ScreeningFeature from "./pages/features/ScreeningFeature";
import MaintenanceFeature from "./pages/features/MaintenanceFeature";
import AboutPage from "./pages/AboutPage";
import Blog from "./pages/Blog";
import Careers from "./pages/Careers";
import BlogPost from "./pages/BlogPost";
import WhyOnyx from "./pages/WhyOnyx";
import WhyOnyxSP from "./pages/WhyOnyxSP";
import ContactPage from "./pages/ContactPage";
import FSDashboard from "./pages/fs/FSDashboard";
import FSCustomers from "./pages/fs/Customers";
import FSTechnicians from "./pages/fs/Technicians";
import FSJobs from "./pages/fs/Jobs";
import FSEstimates from "./pages/fs/Estimates";
import FSReviews from "./pages/fs/Reviews";
import FSCampaigns from "./pages/fs/Campaigns";
import FSPricebook from "./pages/fs/Pricebook";
import FSServiceAgreements from "./pages/fs/ServiceAgreements";
import FSSchedule from "./pages/fs/Schedule";
import FSDispatch from "./pages/fs/Dispatch";
import FSBills from "./pages/fs/Bills";
import OwnerDashboard from "./pages/owner/OwnerDashboard";
import OwnerProperties from "./pages/owner/OwnerProperties";
import OwnerFinancials from "./pages/owner/OwnerFinancials";
import OwnerStatements from "./pages/owner/OwnerStatements";
import OwnerDocuments from "./pages/owner/OwnerDocuments";
import { UserProvider, useUser } from "./services/userContext";
import { isSPDomain, isCorporateDomain } from "./services/domainContext";
import { ThemeModeProvider, useThemeMode } from "./services/themeContext";

const SPLandingPage = React.lazy(() => import("./components/SPLandingPage"));
const SPAboutPage = React.lazy(() => import("./pages/SPAboutPage"));
const SPRegisterPage = React.lazy(() => import("./pages/SPRegisterPage"));
const TermsOfService = React.lazy(() => import("./pages/TermsOfService"));
const PrivacyPolicy = React.lazy(() => import("./pages/PrivacyPolicy"));
const AgentManager = React.lazy(() => import("./pages/AgentManager"));

const PM_LIGHT_PRIMARY = "#7c3aed";
const PM_DARK_PRIMARY = "#7c5cfc";
const SP_PRIMARY = "#14b8a6";

const getPrimaryColor = (mode, isFieldService = false) => {
  if (isFieldService) {
    return SP_PRIMARY;
  }
  return mode === "light" ? PM_LIGHT_PRIMARY : PM_DARK_PRIMARY;
};

const createAppTheme = (mode, isFieldService = false) => {
  const primary = getPrimaryColor(mode, isFieldService);

  const isLight = mode === "light";
  return createTheme({
    palette: {
      mode,
      primary: { main: primary },
      secondary: { main: "#878C9E" },
      success: { main: "#22c55e" },
      warning: { main: "#f59e0b" },
      error: { main: "#ef4444" },
      background: {
        default: isLight ? "#f4f4f6" : "#0a0a0a",
        paper: isLight ? "#ffffff" : "#141414",
      },
      text: {
        primary: isLight ? "#111118" : "#e0e0e0",
        secondary: isLight ? "#555566" : "#6b7280",
      },
      divider: isLight ? "#d8d8dc" : "rgba(255,255,255,0.06)",
    },
    typography: {
      fontFamily: "Inter, Roboto, sans-serif",
      htmlFontSize: 12,
      fontSize: 12,
      fontWeightRegular: 400,
      fontWeightMedium: 500,
      fontWeightBold: 600,
      h4: {
        fontSize: "1.35rem",
        fontWeight: 600,
        letterSpacing: "-0.01em",
      },
      h5: {
        fontSize: "1.15rem",
        fontWeight: 600,
        letterSpacing: "-0.01em",
      },
      h6: {
        fontSize: "1rem",
        fontWeight: 600,
      },
      body1: { fontSize: "0.8125rem" },
      body2: { fontSize: "0.75rem" },
      subtitle1: { fontSize: "0.8125rem" },
      subtitle2: { fontSize: "0.75rem" },
      button: { fontSize: "0.8125rem" },
    },
    shape: { borderRadius: 8 },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            margin: 0,
            transition: "background-color 0.3s ease, color 0.3s ease",
          },
          "*::-webkit-scrollbar": { width: "6px", height: "6px" },
          "*::-webkit-scrollbar-track": {
            background: isLight ? "#d5d6db" : "#0a0a0a",
          },
          "*::-webkit-scrollbar-thumb": {
            background: isLight ? "#9ca3af" : "#232323",
            borderRadius: "999px",
          },
          "*::-webkit-scrollbar-thumb:hover": {
            background: isLight ? "#6b7280" : "#333",
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            backgroundImage: "none",
            boxShadow: isLight ? "0 0 0 rgba(0,0,0,0)" : "none",
            border: "1px solid",
            borderColor: isLight ? "#d8d8dc" : "rgba(255,255,255,0.06)",
            transition:
              "color 0.3s ease, background 0.3s ease, border-color 0.3s ease, box-shadow 0.3s ease",
          },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            borderRadius: 8,
            backgroundImage: "none",
            boxShadow: isLight ? "0 0 0 rgba(0,0,0,0)" : "none",
            border: "1px solid",
            borderColor: isLight ? "#d8d8dc" : "rgba(255,255,255,0.06)",
            transition:
              "color 0.3s ease, background 0.3s ease, border-color 0.3s ease, box-shadow 0.3s ease",
          },
        },
      },
      MuiButton: {
        defaultProps: { size: "small" },
        styleOverrides: {
          root: {
            fontSize: "0.8125rem",
            textTransform: "none",
            transition: "color 0.3s ease, background 0.3s ease, border-color 0.3s ease",
          },
        },
      },
      MuiTextField: {
        defaultProps: { size: "small" },
      },
      MuiSelect: {
        defaultProps: { size: "small" },
      },
      MuiTableHead: {
        styleOverrides: { root: { backgroundColor: isLight ? "#f9fafb" : "transparent" } },
      },
      MuiTableCell: {
        styleOverrides: {
          root: {
            borderColor: isLight ? "rgba(0,0,0,0.06)" : "rgba(148,163,184,0.12)",
            fontSize: "0.8125rem",
            padding: "4px 8px",
          },
        },
      },
      MuiTableRow: {
        styleOverrides: {
          root: {
            "&:hover": { backgroundColor: isLight ? "#f4f4f6" : "rgba(255,255,255,0.02)" },
          },
        },
      },
      MuiFormLabel: {
        styleOverrides: {
          root: { fontSize: "0.75rem", color: isLight ? "#555566" : "#6b7280" },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            fontSize: "0.8125rem",
            transition:
              "color 0.3s ease, background 0.3s ease, border-color 0.3s ease",
            "& .MuiOutlinedInput-notchedOutline": {
              borderColor: isLight ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.1)",
            },
          },
        },
      },
      MuiChip: {
        defaultProps: { size: "small" },
        styleOverrides: {
          root: {
            fontWeight: 500,
            fontSize: "0.75rem",
            height: 22,
          },
        },
      },
      MuiTabs: {
        styleOverrides: {
          root: { minHeight: 36 },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            minHeight: 36,
            fontSize: "0.8125rem",
            textTransform: "none",
          },
        },
      },
      MuiToolbar: {
        styleOverrides: {
          root: { minHeight: "48px !important" },
        },
      },
      MuiDialogTitle: {
        styleOverrides: {
          root: { fontSize: "1rem", padding: "12px 16px" },
        },
      },
      MuiDialogContent: {
        styleOverrides: {
          root: { padding: "8px 16px" },
        },
      },
      MuiIconButton: {
        styleOverrides: { root: { transition: "color 0.3s ease, background-color 0.3s ease" } },
      },
      MuiPopover: {
        styleOverrides: {
          paper: {
            transition: "background-color 0.3s ease, color 0.3s ease, border-color 0.3s ease",
          },
        },
      },
    },
  });
};

function OrgAdminRoute({ children }) {
  const { isOrgAdmin, role, loading } = useUser();
  const location = useLocation();

  if (loading) {
    return (
      <Box sx={{ p: 2, display: "flex", justifyContent: "center", alignItems: "center", minHeight: "30vh" }}>
        <CircularProgress size={22} />
      </Box>
    );
  }

  const normalizedRole = String(role || "").toLowerCase();
  const canAccessOrgAdminScreens = isOrgAdmin || normalizedRole === "manager" || normalizedRole === "readonly";
  if (!canAccessOrgAdminScreens) {
    return <Navigate to="/dashboard" replace state={{ from: location }} />;
  }
  return children;
}

function EnterpriseRoute({ children }) {
  const { organization, user, loading } = useUser();

  if (loading) {
    return (
      <Box sx={{ p: 2, display: "flex", justifyContent: "center", alignItems: "center", minHeight: "30vh" }}>
        <CircularProgress size={22} />
      </Box>
    );
  }

  const planRaw =
    organization?.plan_name ||
    organization?.plan?.name ||
    organization?.plan ||
    user?.organization?.plan_name ||
    user?.organization?.plan?.name ||
    user?.organization?.plan ||
    "";
  const lowerPlan = String(planRaw || "").trim().toLowerCase();
  if (lowerPlan !== "enterprise") {
    return <UpgradeRequired />;
  }
  return children;
}

function RegisterRoute() {
  const location = useLocation();
  const queryVertical = new URLSearchParams(location.search).get("vertical");
  const isSP = queryVertical === "sp" || isSPDomain();

  return isSP ? <SPRegisterPage /> : <Register />;
}

function ApplicationRedirect() {
  const { id } = useParams();
  return <Navigate to={`/applications?highlight=${id}`} replace />;
}

function AppContent() {
  const { mode } = useThemeMode();
  const { isFS } = useUser();
  const showSPDomain = isSPDomain();
  const theme = createAppTheme(mode, isFS || showSPDomain);
  const showCorporateDomain = isCorporateDomain();

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ minHeight: "100vh", bgcolor: "background.default", color: "text.primary", transition: "background-color 0.3s ease, color 0.3s ease" }}>
        <BrowserRouter>
              <Suspense fallback={<CircularProgress size={20} />}>
                <Routes>
                <Route
                  path="/"
                  element={showCorporateDomain ? <CorporateHomePage /> : showSPDomain ? <SPLandingPage /> : <OnyxLanding />}
                />
                <Route path="/corporate" element={<CorporateHomePage />} />
                <Route path="/ai" element={<CorporateHomePage />} />
                <Route path="/sp" element={<SPLandingPage />} />
                <Route path="/sp/about" element={<SPAboutPage />} />
                <Route path="/login" element={<Login />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password/:uid/:token" element={<ResetPassword />} />
                <Route path="/register" element={<RegisterRoute />} />
                <Route path="/terms" element={<TermsOfService />} />
                <Route path="/privacy" element={<PrivacyPolicy />} />
                <Route path="/verify-email/:token" element={<VerifyEmail />} />
                <Route path="/vendor/register/:token" element={<VendorRegister />} />
                <Route path="/listing/:slug" element={<ListingPublic />} />
                <Route path="/listing/:slug/apply" element={<ListingApply />} />
                {!showSPDomain && <Route path="/browse-listings" element={<ListingsIndex />} />}
                <Route path="/features/listings" element={<ListingsFeature />} />
                <Route path="/features/leasing" element={<LeasingFeature />} />
                <Route path="/features/accounting" element={<AccountingFeature />} />
                <Route path="/features/payments" element={<PaymentsFeature />} />
                <Route path="/features/screening" element={<ScreeningFeature />} />
                <Route path="/features/maintenance" element={<MaintenanceFeature />} />
                <Route path="/about" element={showSPDomain ? <SPAboutPage /> : <AboutPage />} />
                <Route path="/blog" element={<Blog />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/security" element={<PrivacyPolicy />} />
                <Route path="/blog/:slug" element={<BlogPost />} />
                <Route path="/careers" element={<Careers />} />
                <Route path="/why-onyx" element={showSPDomain ? <WhyOnyxSP /> : <WhyOnyx />} />
                <Route path="/screening/consent/:token" element={<ScreeningConsent />} />
                <Route path="/lease/sign/:token" element={<LeaseSigning />} />
                <Route
                  element={
                    <ProtectedRoute>
                      <Layout>
                        <Outlet />
                      </Layout>
                    </ProtectedRoute>
                  }
                >
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/dashboard/schedule" element={<Schedule />} />
                <Route path="/triage" element={<TriageMode />} />
                <Route path="/dashboard-legacy" element={<DashboardLegacy />} />
                <Route path="/owner/dashboard" element={<OwnerDashboard />} />
                <Route path="/owner/properties" element={<OwnerProperties />} />
                <Route path="/owner/financials" element={<OwnerFinancials />} />
                <Route path="/owner/statements" element={<OwnerStatements />} />
                <Route path="/owner/documents" element={<OwnerDocuments />} />
                <Route path="/vendor-portal/*" element={<VendorPortal />} />
                <Route path="/fs/dashboard" element={<FSDashboard />} />
                <Route path="/fs/reviews" element={<FSReviews />} />
                <Route path="/fs/campaigns" element={<FSCampaigns />} />
                <Route path="/fs/customers" element={<FSCustomers />} />
                <Route path="/fs/jobs" element={<FSJobs />} />
                <Route path="/fs/estimates" element={<FSEstimates />} />
                <Route path="/fs/pricebook" element={<FSPricebook />} />
                <Route path="/fs/service-agreements" element={<FSServiceAgreements />} />
                <Route path="/fs/schedule" element={<FSSchedule />} />
                <Route path="/fs/dispatch" element={<FSDispatch />} />
                <Route path="/fs/bills" element={<FSBills />} />
                <Route path="/fs/technicians" element={<FSTechnicians />} />
                <Route path="/welcome" element={<Welcome />} />
                <Route path="/leads" element={<Leads />} />
                <Route path="/properties" element={<PropertyList />} />
                <Route path="/properties/add" element={<Navigate to="/properties" replace />} />
                <Route path="/properties/new" element={<Navigate to="/properties" replace />} />
                <Route path="/properties/:id/edit" element={<Navigate to="/properties" replace />} />
                <Route path="/properties/:id" element={<Navigate to="/properties" replace />} />
                <Route path="/properties/:id/units/new" element={<UnitForm />} />
                <Route path="/properties/:id/units/:unitId/edit" element={<UnitForm />} />
                <Route path="/tenants" element={<TenantList />} />
                <Route path="/tenants/new" element={<TenantForm />} />
                <Route path="/tenants/:id/edit" element={<TenantForm />} />
                <Route path="/listings" element={<MyListings />} />
                <Route path="/syndication" element={<SyndicationDashboard />} />
                <Route path="/agents" element={<AgentManager />} />
                <Route path="/agent-manager" element={<AgentManager />} />
                <Route path="/vendors" element={<Vendors />} />
                <Route path="/screening" element={<Navigate to="/applications" replace />} />
                <Route path="/screenings/*" element={<Navigate to="/applications" replace />} />
                <Route
                  path="/applications"
                  element={
                    <OrgAdminRoute>
                      <Applications />
                    </OrgAdminRoute>
                  }
                />
                <Route
                  path="/applications/:id"
                  element={
                    <OrgAdminRoute>
                      <ApplicationRedirect />
                    </OrgAdminRoute>
                  }
                />
                <Route path="/leases" element={<LeaseList />} />
                <Route path="/leases/new" element={<LeaseForm />} />
                <Route path="/leases/:id/edit" element={<LeaseForm />} />
                <Route path="/payments" element={<PaymentsList />} />
                <Route path="/payments/new" element={<PaymentForm />} />
                <Route path="/payments/:id/edit" element={<PaymentForm />} />
                <Route path="/onboarding" element={<Onboarding />} />
                <Route
                  path="/import"
                  element={
                    <OrgAdminRoute>
                      <DataImport />
                    </OrgAdminRoute>
                  }
                />
                <Route path="/bills" element={<BillsAndVendors />} />
                <Route path="/bills-vendors" element={<BillsAndVendors />} />
                <Route
                  path="/accounting"
                  element={
                    <EnterpriseRoute>
                      <Accounting />
                    </EnterpriseRoute>
                  }
                />
                <Route
                  path="/banking"
                  element={
                    <EnterpriseRoute>
                      <Banking />
                    </EnterpriseRoute>
                  }
                />
                <Route
                  path="/banking/accounts"
                  element={
                    <EnterpriseRoute>
                      <Navigate to="/banking?tab=accounts" replace />
                    </EnterpriseRoute>
                  }
                />
                <Route
                  path="/banking/transactions"
                  element={
                    <EnterpriseRoute>
                      <Navigate to="/banking?tab=feeds" replace />
                    </EnterpriseRoute>
                  }
                />
                <Route
                  path="/banking/reconciliation"
                  element={
                    <EnterpriseRoute>
                      <Navigate to="/banking?tab=reconciliation" replace />
                    </EnterpriseRoute>
                  }
                />
                <Route
                  path="/banking/import"
                  element={
                    <EnterpriseRoute>
                      <Navigate to="/accounting" replace />
                    </EnterpriseRoute>
                  }
                />
                <Route
                  path="/banking/rules"
                  element={
                    <EnterpriseRoute>
                      <Navigate to="/accounting" replace />
                    </EnterpriseRoute>
                  }
                />
                <Route
                  path="/accounting/ledger/:leaseId"
                  element={
                    <EnterpriseRoute>
                      <RentLedger />
                    </EnterpriseRoute>
                  }
                />
                <Route
                  path="/accounting/expenses/new"
                  element={
                    <EnterpriseRoute>
                      <ExpenseForm />
                    </EnterpriseRoute>
                  }
                />
                <Route
                  path="/accounting/expenses/:id/edit"
                  element={
                    <EnterpriseRoute>
                      <ExpenseForm />
                    </EnterpriseRoute>
                  }
                />
                <Route
                  path="/accounting/reports"
                  element={
                    <EnterpriseRoute>
                      <FinancialReports />
                    </EnterpriseRoute>
                  }
                />
                <Route path="/pay-rent" element={<PayRent />} />
                <Route path="/my-lease" element={<MyLease />} />
                <Route path="/my-maintenance" element={<MyMaintenance />} />
                <Route path="/messages" element={<Messages />} />
                <Route path="/documents" element={<Documents />} />
                <Route path="/templates" element={<Templates />} />
                <Route path="/workflows" element={<Workflows />} />
                <Route path="/maintenance" element={<MaintenanceList />} />
                <Route path="/maintenance/new" element={<MaintenanceForm />} />
                <Route path="/maintenance/:id/edit" element={<MaintenanceForm />} />
                <Route path="/upgrade" element={<UpgradeRequired />} />
                <Route
                  path="/settings"
                  element={
                    <OrgAdminRoute>
                      <OrgSettings />
                    </OrgAdminRoute>
                  }
                />
              </Route>
                </Routes>
              </Suspense>
          </BrowserRouter>
      </Box>
    </ThemeProvider>
  );
}

function SentryFallback() {
  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        px: 2,
      }}
    >
      <Typography variant="h6" align="center">
        Something went wrong. Please refresh the page.
      </Typography>
      <Button variant="contained" onClick={() => window.location.reload()}>
        Refresh
      </Button>
    </Box>
  );
}

function App() {
  return (
    <ThemeModeProvider>
      <HelmetProvider>
        <UserProvider>
          <Sentry.ErrorBoundary fallback={<SentryFallback />}>
          <AppContent />
          </Sentry.ErrorBoundary>
        </UserProvider>
      </HelmetProvider>
    </ThemeModeProvider>
  );
}

export default App;
