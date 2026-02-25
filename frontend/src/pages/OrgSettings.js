
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  createCheckoutSession,
  createCustomerPortal,
  extractList,
  getAgentProfiles,
  getAIUsageSummary,
  getOrgMembers,
  getOrganization,
  getPlans,
  getUnits,
  inviteMember,
  removeOrgMember,
  updateMemberRole,
  updateOrganization,
} from "../services/api";
import { useUser } from "../services/userContext";
import { useThemeMode } from "../services/themeContext";

const TAB_ITEMS = [
  "Organization",
  "Billing & Plan",
  "Team Members",
  "AI & Agents",
  "Data & Security",
];

const TEAM_ROLE_OPTIONS = [
  { value: "admin", label: "Admin" },
  { value: "manager", label: "Manager" },
  { value: "accountant", label: "Accountant" },
  { value: "maintenance", label: "Maintenance" },
  { value: "readonly", label: "Read Only" },
  { value: "tenant", label: "Tenant" },
  { value: "vendor", label: "Vendor" },
];

const PORTFOLIO_SIZE_OPTIONS = [
  "1-10 properties",
  "11-25 properties",
  "26-100 properties",
  "100+ properties",
];

const DEFAULT_PLANS = {
  basic: {
    key: "basic",
    label: "Basic",
    color: "#6b7280",
    pricing: { monthly: 0, yearly: 0 },
    features: [
      "Core portfolio management",
      "Tenant, lease, and rent tracking",
      "Basic reporting",
      "Community support",
    ],
    limits: {
      units: 5,
      staff: 3,
      aiTokens: null,
    },
  },
  pro: {
    key: "pro",
    label: "Pro",
    color: "#0ea5e9",
    pricing: { monthly: 99, yearly: 79 },
    features: [
      "Everything in Basic",
      "Advanced automation and workflows",
      "Priority support",
      "Expanded analytics",
    ],
    limits: {
      units: null,
      staff: 15,
      aiTokens: 500000,
    },
  },
  enterprise: {
    key: "enterprise",
    label: "Enterprise",
    color: "#10b981",
    pricing: { monthly: 299, yearly: 249 },
    features: [
      "Everything in Pro",
      "Multi-entity controls",
      "Enterprise security controls",
      "Dedicated success support",
    ],
    limits: {
      units: null,
      staff: null,
      aiTokens: 2000000,
    },
  },
};

const PLAN_ORDER = ["basic", "pro", "enterprise"];

function normalizePlanKey(rawPlan) {
  const value = String(rawPlan || "").trim().toLowerCase();
  if (["free", "basic", "starter"].includes(value)) return "basic";
  if (["pro", "professional"].includes(value)) return "pro";
  if (["enterprise", "ent"].includes(value)) return "enterprise";
  return "basic";
}

function toNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseLimitValue(value, fallback = null) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  const text = String(value).trim().toLowerCase();
  if (text === "unlimited") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatCurrency(value) {
  if (!Number.isFinite(Number(value))) return "--";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function formatCount(value) {
  return new Intl.NumberFormat("en-US").format(Math.max(0, toNumber(value, 0)));
}

function formatShortDate(value) {
  if (!value) return "--";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "--";
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function formatName(member = {}) {
  const first = String(member.first_name || "").trim();
  const last = String(member.last_name || "").trim();
  const full = `${first} ${last}`.trim();
  return full || member.username || member.email || "Member";
}

function mapMemberRoleToUi(role) {
  const normalized = String(role || "").trim().toLowerCase();
  if (normalized === "admin") return "admin";
  if (normalized === "owner") return "manager";
  if (normalized === "manager") return "manager";
  if (normalized === "accountant") return "accountant";
  if (normalized === "maintenance") return "maintenance";
  if (normalized === "read_only" || normalized === "read-only" || normalized === "readonly") return "readonly";
  if (normalized === "tenant") return "tenant";
  if (normalized === "vendor" || normalized === "staff") return "vendor";
  return "manager";
}

function mapUiRoleToApi(role) {
  const normalized = String(role || "").trim().toLowerCase();
  if (normalized === "owner") return "manager";
  if (normalized === "staff") return "vendor";
  if (normalized === "read_only" || normalized === "read-only") return "readonly";
  if (
    ["admin", "manager", "accountant", "maintenance", "readonly", "tenant", "vendor"].includes(
      normalized
    )
  ) {
    return normalized;
  }
  return "manager";
}

function mergePlanCatalog(rawData) {
  const merged = {
    basic: {
      ...DEFAULT_PLANS.basic,
      pricing: { ...DEFAULT_PLANS.basic.pricing },
      limits: { ...DEFAULT_PLANS.basic.limits },
    },
    pro: {
      ...DEFAULT_PLANS.pro,
      pricing: { ...DEFAULT_PLANS.pro.pricing },
      limits: { ...DEFAULT_PLANS.pro.limits },
    },
    enterprise: {
      ...DEFAULT_PLANS.enterprise,
      pricing: { ...DEFAULT_PLANS.enterprise.pricing },
      limits: { ...DEFAULT_PLANS.enterprise.limits },
    },
  };

  const plans = extractList(rawData);
  plans.forEach((plan) => {
    const key = normalizePlanKey(
      plan?.key || plan?.plan || plan?.slug || plan?.code || plan?.id || plan?.name
    );
    if (!merged[key]) return;

    const defaults = merged[key];
    merged[key] = {
      ...defaults,
      key,
      label: plan?.label || plan?.name || defaults.label,
      pricing: {
        monthly: toNumber(
          plan?.monthly_price ??
            plan?.price_monthly ??
            plan?.pricing?.monthly ??
            plan?.price?.monthly,
          defaults.pricing.monthly
        ),
        yearly: toNumber(
          plan?.yearly_price ??
            plan?.price_yearly ??
            plan?.pricing?.yearly ??
            plan?.price?.yearly,
          defaults.pricing.yearly
        ),
      },
      features:
        Array.isArray(plan?.features) && plan.features.length > 0
          ? plan.features
          : defaults.features,
      limits: {
        units: parseLimitValue(
          plan?.unit_limit ?? plan?.max_units ?? plan?.limits?.units,
          defaults.limits.units
        ),
        staff: parseLimitValue(
          plan?.staff_limit ?? plan?.max_staff ?? plan?.max_users ?? plan?.limits?.staff,
          defaults.limits.staff
        ),
        aiTokens: parseLimitValue(
          plan?.ai_token_budget ?? plan?.limits?.ai_tokens,
          defaults.limits.aiTokens
        ),
      },
    };
  });

  return merged;
}

function TabPanel({ value, index, children }) {
  if (value !== index) return null;
  return (
    <Box role="tabpanel" sx={{ pt: 2 }}>
      {children}
    </Box>
  );
}

function OrgSettings() {
  const theme = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const accent = "#7C5CFC";
  const { role, isOrgAdmin } = useUser();
  const { mode, toggleTheme } = useThemeMode();

  const [activeTab, setActiveTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [endpointWarnings, setEndpointWarnings] = useState([]);

  const [organization, setOrganization] = useState(null);
  const [unitsUsed, setUnitsUsed] = useState(0);
  const [members, setMembers] = useState([]);
  const [memberRoles, setMemberRoles] = useState({});
  const [plansMap, setPlansMap] = useState(DEFAULT_PLANS);
  const [aiUsage, setAiUsage] = useState(null);
  const [agentProfiles, setAgentProfiles] = useState([]);

  const [orgForm, setOrgForm] = useState({
    name: "",
    propertyTypesInput: "",
    propertyCountRange: "",
    slug: "",
    defaultFromName: "",
    defaultFromEmail: "",
    defaultReplyToEmail: "",
  });

  const [billingInterval, setBillingInterval] = useState("monthly");
  const [savingOrg, setSavingOrg] = useState(false);
  const [checkoutLoadingPlan, setCheckoutLoadingPlan] = useState("");
  const [portalLoading, setPortalLoading] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ email: "", role: "manager" });
  const [inviting, setInviting] = useState(false);

  const [memberActionLoadingId, setMemberActionLoadingId] = useState(null);
  const [memberRoleSavingId, setMemberRoleSavingId] = useState(null);

  const [deleteConfirmName, setDeleteConfirmName] = useState("");
  const [deleteActionLoading, setDeleteActionLoading] = useState(false);

  const [toast, setToast] = useState({ open: false, message: "", severity: "success" });
  const showBillingTab = role !== "manager";
  const canManageInvites = Boolean(isOrgAdmin) || role === "admin";
  const isDarkMode = mode === "dark";
  const visibleTabs = useMemo(
    () =>
      TAB_ITEMS.map((label, index) => ({ label, index })).filter(
        (item) => showBillingTab || item.label !== "Billing & Plan"
      ),
    [showBillingTab]
  );

  const currentPlanKey = normalizePlanKey(organization?.plan);
  const currentPlan = plansMap[currentPlanKey] || DEFAULT_PLANS[currentPlanKey];

  const staffMembers = useMemo(
    () =>
      members.filter((member) => {
        const role = String(member?.role || "").toLowerCase();
        if (role === "tenant") return false;
        if (member?.tenant_id) return false;
        return true;
      }),
    [members]
  );

  const staffCount = staffMembers.length;

  let unitLimit = currentPlan?.limits?.units;
  if (currentPlanKey === "basic") {
    unitLimit = parseLimitValue(organization?.max_units, unitLimit ?? 5);
  }
  const staffLimit = currentPlan?.limits?.staff;

  const aiMonth = aiUsage?.current_month || {};
  const totalTokens = toNumber(aiMonth.total_tokens, 0);
  const estimatedCost = toNumber(aiMonth.estimated_cost_usd, 0);
  const aiTokenBudget = currentPlan?.limits?.aiTokens ?? (currentPlanKey === "basic" ? null : 0);
  const budgetUsagePct = aiTokenBudget ? Math.min(100, (totalTokens / aiTokenBudget) * 100) : 0;
  const overBudget = Boolean(aiTokenBudget) && totalTokens > aiTokenBudget;

  const dailyUsageRows = useMemo(() => {
    const rows = Array.isArray(aiUsage?.daily_breakdown) ? aiUsage.daily_breakdown : [];
    return rows.map((row) => ({
      date: formatShortDate(row?.date),
      tokens: toNumber(row?.tokens, 0),
    }));
  }, [aiUsage]);

  const activeAgentChannels = useMemo(
    () => agentProfiles.filter((profile) => profile?.is_active),
    [agentProfiles]
  );

  const staffCountLabel =
    currentPlanKey === "basic" && Number.isFinite(staffLimit)
      ? `${staffCount} of ${staffLimit} staff users (Basic plan limit)`
      : `${staffCount} staff users`;

  const showToast = (message, severity = "success") => {
    setToast({ open: true, message, severity });
  };

  const handleThemeModeChange = (nextMode) => {
    if (nextMode !== mode) {
      toggleTheme();
    }
  };

  const hydrateOrganizationForm = (orgData) => {
    setOrgForm({
      name: orgData?.name || "",
      propertyTypesInput: Array.isArray(orgData?.property_types)
        ? orgData.property_types.join(", ")
        : "",
      propertyCountRange: orgData?.property_count_range || "",
      slug: orgData?.slug || "",
      defaultFromName: orgData?.default_from_name || "",
      defaultFromEmail: orgData?.default_from_email || "",
      defaultReplyToEmail: orgData?.default_reply_to_email || "",
    });
  };

  const hydrateMembers = (memberList) => {
    const parsedMembers = Array.isArray(memberList) ? memberList : [];
    setMembers(parsedMembers);
    const nextRoles = {};
    parsedMembers.forEach((member) => {
      nextRoles[member.id] = mapMemberRoleToUi(member?.role);
    });
    setMemberRoles(nextRoles);
  };

  useEffect(() => {
    const loadSettings = async () => {
      setLoading(true);
      setLoadError("");
      const warnings = [];

      const [orgRes, unitsRes, membersRes, plansRes, aiRes, agentsRes] = await Promise.allSettled([
        getOrganization(),
        getUnits(),
        getOrgMembers(),
        getPlans(),
        getAIUsageSummary(),
        getAgentProfiles(),
      ]);

      if (orgRes.status === "fulfilled") {
        const orgData = orgRes.value?.data || null;
        setOrganization(orgData);
        hydrateOrganizationForm(orgData);
      } else {
        setLoadError("Unable to load organization settings.");
      }

      if (unitsRes.status === "fulfilled") {
        setUnitsUsed(extractList(unitsRes.value).length);
      } else {
        warnings.push("Could not load unit usage.");
        setUnitsUsed(0);
      }

      if (membersRes.status === "fulfilled") {
        hydrateMembers(extractList(membersRes.value));
      } else {
        warnings.push("Could not load members.");
        hydrateMembers([]);
      }

      if (plansRes.status === "fulfilled") {
        setPlansMap(mergePlanCatalog(plansRes.value?.data));
      } else {
        warnings.push("Plan catalog endpoint is unavailable. Showing default plan metadata.");
        setPlansMap(DEFAULT_PLANS);
      }

      if (aiRes.status === "fulfilled") {
        setAiUsage(aiRes.value?.data || null);
      } else {
        warnings.push("AI usage endpoint is unavailable.");
        setAiUsage(null);
      }

      if (agentsRes.status === "fulfilled") {
        setAgentProfiles(extractList(agentsRes.value));
      } else {
        warnings.push("Agent profile endpoint is unavailable.");
        setAgentProfiles([]);
      }

      setEndpointWarnings(warnings);
      setLoading(false);
    };

    loadSettings();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const hasTabBilling = params.get("tab") === "billing";
    if (showBillingTab && hasTabBilling) {
      setActiveTab(1);
    }
    if (params.get("billing") !== "success") return;

    showToast("Plan upgraded successfully!");
    params.delete("billing");
    navigate(
      {
        pathname: location.pathname,
        search: params.toString() ? `?${params.toString()}` : "",
      },
      { replace: true }
    );
  }, [location.pathname, location.search, navigate, showBillingTab]);

  useEffect(() => {
    if (!showBillingTab && activeTab === 1) {
      setActiveTab(0);
    }
  }, [activeTab, showBillingTab]);

  const handleOrganizationSave = async () => {
    if (!orgForm.name.trim()) {
      showToast("Company name is required.", "error");
      return;
    }

    const propertyTypes = orgForm.propertyTypesInput
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .filter((value, index, array) => array.indexOf(value) === index);

    setSavingOrg(true);
    try {
      const response = await updateOrganization({
        name: orgForm.name.trim(),
        property_types: propertyTypes,
        property_count_range: orgForm.propertyCountRange,
        default_from_name: orgForm.defaultFromName.trim(),
        default_from_email: orgForm.defaultFromEmail.trim(),
        default_reply_to_email: orgForm.defaultReplyToEmail.trim(),
      });
      const updated = response?.data || null;
      setOrganization(updated);
      hydrateOrganizationForm(updated);
      showToast("Organization settings saved.");
    } catch (error) {
      showToast(error?.response?.data?.detail || "Unable to save organization settings.", "error");
    } finally {
      setSavingOrg(false);
    }
  };

  const handleUpgrade = async (planKey) => {
    setCheckoutLoadingPlan(planKey);
    try {
      const response = await createCheckoutSession({
        plan: planKey,
        interval: billingInterval,
      });
      const checkoutUrl = response?.data?.checkout_url || response?.data?.url;
      if (!checkoutUrl) {
        throw new Error("Checkout URL is missing.");
      }
      window.location.assign(checkoutUrl);
    } catch (error) {
      showToast(
        error?.response?.data?.detail ||
          `Unable to start ${planKey} checkout. Billing endpoints may not be enabled yet.`,
        "error"
      );
    } finally {
      setCheckoutLoadingPlan("");
    }
  };

  const handleManageSubscription = async () => {
    setPortalLoading(true);
    try {
      const response = await createCustomerPortal();
      const portalUrl = response?.data?.portal_url || response?.data?.url;
      if (!portalUrl) {
        throw new Error("Portal URL is missing.");
      }
      window.location.assign(portalUrl);
    } catch (error) {
      showToast(
        error?.response?.data?.detail ||
          "Unable to open billing portal. Billing endpoints may not be enabled yet.",
        "error"
      );
    } finally {
      setPortalLoading(false);
    }
  };

  const handleInviteSubmit = async () => {
    if (!canManageInvites) {
      showToast("Only organization admins can invite members.", "error");
      return;
    }
    const email = inviteForm.email.trim();
    if (!email) {
      showToast("Email is required.", "error");
      return;
    }

    setInviting(true);
    try {
      await inviteMember(email, mapUiRoleToApi(inviteForm.role));
      setInviteForm({ email: "", role: "manager" });
      setInviteOpen(false);
      showToast("Invitation sent.");
    } catch (error) {
      showToast(error?.response?.data?.detail || "Unable to send invitation.", "error");
    } finally {
      setInviting(false);
    }
  };

  const handleRoleChange = async (member, nextRole) => {
    if (!canManageInvites) {
      showToast("Only organization admins can change member roles.", "error");
      return;
    }
    const isOwner = member?.id === organization?.owner || String(member?.role || "").toLowerCase() === "owner";
    if (isOwner) return;

    const previousRole = memberRoles[member.id] || mapMemberRoleToUi(member?.role);
    setMemberRoles((current) => ({ ...current, [member.id]: nextRole }));
    setMemberRoleSavingId(member.id);

    try {
      await updateMemberRole(member.id, {
        role: mapUiRoleToApi(nextRole),
        member_role: nextRole,
        is_org_admin: nextRole === "admin",
      });
      setMembers((current) =>
        current.map((entry) =>
          entry.id === member.id
            ? { ...entry, role: mapUiRoleToApi(nextRole), is_org_admin: nextRole === "admin" }
            : entry
        )
      );
      showToast("Member role updated.");
    } catch (error) {
      setMemberRoles((current) => ({ ...current, [member.id]: previousRole }));
      showToast(
        error?.response?.data?.detail ||
          "Unable to update role. Member patch endpoint may not be enabled yet.",
        "error"
      );
    } finally {
      setMemberRoleSavingId(null);
    }
  };

  const handleRemoveMember = async (member) => {
    if (!canManageInvites) {
      showToast("Only organization admins can remove members.", "error");
      return;
    }
    const isOwner = member?.id === organization?.owner || String(member?.role || "").toLowerCase() === "owner";
    if (isOwner) return;

    const confirmed = window.confirm(`Remove ${formatName(member)} from this organization?`);
    if (!confirmed) return;

    setMemberActionLoadingId(member.id);
    try {
      await removeOrgMember(member.id);
      setMembers((current) => current.filter((entry) => entry.id !== member.id));
      showToast("Member removed.");
    } catch (error) {
      showToast(
        error?.response?.data?.detail ||
          "Unable to remove member. Member delete endpoint may not be enabled yet.",
        "error"
      );
    } finally {
      setMemberActionLoadingId(null);
    }
  };

  const handleDeleteOrganization = async () => {
    const orgName = organization?.name || "";
    if (!orgName || deleteConfirmName !== orgName) return;

    const confirmed = window.confirm(
      "This will permanently delete your organization and data. This action cannot be undone. Continue?"
    );
    if (!confirmed) return;

    setDeleteActionLoading(true);
    try {
      showToast("Delete organization endpoint is not enabled yet. Contact support for manual deletion.", "warning");
    } finally {
      setDeleteActionLoading(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: "grid", placeItems: "center", py: 8 }}>
        <CircularProgress size={24} sx={{ color: accent }} />
      </Box>
    );
  }

  const nextBillingDate = organization?.next_billing_date || organization?.billing_next_date;
  const nextBillingAmount = organization?.next_billing_amount || organization?.billing_next_amount;

  return (
    <Box sx={{ display: "grid", gap: 1.5 }}>
      <Box>
        <Typography sx={{ fontSize: 24, fontWeight: 700, color: "text.primary" }}>
          Settings & Admin
        </Typography>
        <Typography sx={{ fontSize: 13, color: "text.secondary" }}>
          Manage your organization profile, billing, team, AI usage, and security controls.
        </Typography>
      </Box>

      {loadError ? <Alert severity="error">{loadError}</Alert> : null}
      {endpointWarnings.length > 0 ? (
        <Alert severity="warning">{endpointWarnings.join(" ")}</Alert>
      ) : null}

      <Paper
        sx={{
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 2,
          overflow: "hidden",
          backgroundColor: "background.paper",
        }}
      >
        <Tabs
          value={activeTab}
          onChange={(_event, value) => setActiveTab(value)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            px: 1,
            borderBottom: "1px solid",
            borderColor: "divider",
            "& .MuiTab-root": { textTransform: "none", minHeight: 48, fontWeight: 600 },
            "& .Mui-selected": { color: accent },
            "& .MuiTabs-indicator": { backgroundColor: accent },
          }}
        >
          {visibleTabs.map((tabItem) => (
            <Tab key={tabItem.label} label={tabItem.label} value={tabItem.index} />
          ))}
        </Tabs>

        <Box sx={{ p: 2 }}>
          <TabPanel value={activeTab} index={0}>
            <Paper sx={{ p: 2, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
              <Box sx={{ display: "grid", gap: 1.2, maxWidth: 780 }}>
                <TextField
                  label="Company name"
                  value={orgForm.name}
                  onChange={(event) =>
                    setOrgForm((current) => ({ ...current, name: event.target.value }))
                  }
                  fullWidth
                />
                <TextField
                  label="Property types"
                  value={orgForm.propertyTypesInput}
                  onChange={(event) =>
                    setOrgForm((current) => ({
                      ...current,
                      propertyTypesInput: event.target.value,
                    }))
                  }
                  helperText="Comma-separated (example: multifamily, single_family, commercial)"
                  fullWidth
                />
                <FormControl fullWidth>
                  <InputLabel id="portfolio-size-label">Portfolio size range</InputLabel>
                  <Select
                    labelId="portfolio-size-label"
                    label="Portfolio size range"
                    value={orgForm.propertyCountRange}
                    onChange={(event) =>
                      setOrgForm((current) => ({
                        ...current,
                        propertyCountRange: event.target.value,
                      }))
                    }
                  >
                    {PORTFOLIO_SIZE_OPTIONS.map((option) => (
                      <MenuItem key={option} value={option}>
                        {option}
                    </MenuItem>
                  ))}
                  </Select>
                </FormControl>
                <TextField
                  label="Default sender name"
                  value={orgForm.defaultFromName}
                  onChange={(event) =>
                    setOrgForm((current) => ({ ...current, defaultFromName: event.target.value }))
                  }
                  helperText="Used as the display name for outgoing tenant and lease emails."
                  fullWidth
                />
                <TextField
                  label="Default sender email"
                  value={orgForm.defaultFromEmail}
                  onChange={(event) =>
                    setOrgForm((current) => ({ ...current, defaultFromEmail: event.target.value }))
                  }
                  helperText={
                    <>
                      Leave blank to use the platform default sender (settings.DEFAULT_FROM_EMAIL). For reliable
                      delivery from your own domain, configure and verify that sender domain in your email provider.
                    </>
                  }
                  fullWidth
                />
                <TextField
                  label="Default reply-to email"
                  value={orgForm.defaultReplyToEmail}
                  onChange={(event) =>
                    setOrgForm((current) => ({
                      ...current,
                      defaultReplyToEmail: event.target.value,
                    }))
                  }
                  helperText="Optional reply-to address for outgoing email copies."
                  fullWidth
                />
                <TextField label="Organization slug" value={orgForm.slug} fullWidth disabled />

                <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
                  <Button
                    variant="contained"
                    onClick={handleOrganizationSave}
                    disabled={savingOrg}
                    sx={{
                      textTransform: "none",
                      backgroundColor: accent,
                      "&:hover": { backgroundColor: "#6B4FD8" },
                    }}
                  >
                    {savingOrg ? <CircularProgress size={16} color="inherit" /> : "Save"}
                  </Button>
                </Box>
              </Box>
            </Paper>
          </TabPanel>

          {showBillingTab ? <TabPanel value={activeTab} index={1}>
            <Box sx={{ display: "grid", gap: 1.5 }}>
              <Box sx={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                <ToggleButtonGroup
                  size="small"
                  value={billingInterval}
                  exclusive
                  onChange={(_event, value) => {
                    if (value) setBillingInterval(value);
                  }}
                >
                  <ToggleButton value="monthly">Monthly</ToggleButton>
                  <ToggleButton value="yearly">Yearly</ToggleButton>
                </ToggleButtonGroup>
              </Box>

              {currentPlanKey !== "basic" ? (
                <Alert severity="info" sx={{ fontSize: 12 }}>
                  Paid subscription changes are managed in the Stripe Billing Portal (opened from the action button below).
                </Alert>
              ) : null}

              <Box
                sx={{
                  display: "grid",
                  gap: 1.2,
                  gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))" },
                  alignItems: "stretch",
                }}
              >
                {PLAN_ORDER.map((planKey) => {
                  const plan = plansMap[planKey] || DEFAULT_PLANS[planKey];
                  if (!plan) return null;
                  const isCurrentPlan = planKey === currentPlanKey;
                  const isPaidAccount = currentPlanKey !== "basic";
                  const currentPlanIndex = PLAN_ORDER.indexOf(currentPlanKey);
                  const planIndex = PLAN_ORDER.indexOf(planKey);
                  const isActionBusy = isPaidAccount ? portalLoading : checkoutLoadingPlan === plan.key;
                  const isUpgrade = planIndex > currentPlanIndex;
                  const actionLabel = isCurrentPlan
                    ? "Manage subscription"
                    : isPaidAccount
                      ? isUpgrade
                        ? `Upgrade to ${plan.label}`
                        : `Downgrade to ${plan.label}`
                      : `Upgrade to ${plan.label}`;

                  return (
                    <Paper
                      key={planKey}
                      sx={{
                        p: 1.6,
                        border: "1px solid",
                        borderColor: isCurrentPlan ? plan.color : "divider",
                        borderRadius: 2,
                        backgroundColor: "background.paper",
                      }}
                    >
                      <Box
                        sx={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 1,
                        }}
                      >
                        <Typography sx={{ fontSize: 16, fontWeight: 700 }}>{plan.label}</Typography>
                        {isCurrentPlan ? (
                          <Chip
                            label="Active"
                            size="small"
                            sx={{
                              color: "text.primary",
                              borderColor: alpha(plan.color || accent, 0.45),
                              backgroundColor: alpha(plan.color || accent, 0.12),
                            }}
                          />
                        ) : null}
                      </Box>

                      <Typography sx={{ fontSize: 13, color: "text.secondary", mb: 1 }}>
                        {billingInterval === "yearly"
                          ? `${formatCurrency(plan.pricing.yearly)}/mo billed yearly`
                          : `${formatCurrency(plan.pricing.monthly)}/mo`}
                      </Typography>

                      <Box
                        component="ul"
                        sx={{ mb: 1, mt: 0, pl: 2.4, display: "grid", gap: 0.4 }}
                      >
                        {(plan.features || []).map((feature) => (
                          <Box
                            component="li"
                            key={`${plan.key}-${feature}`}
                            sx={{ fontSize: 12.5, color: "text.secondary" }}
                          >
                            {feature}
                          </Box>
                        ))}
                      </Box>

                      <Typography sx={{ fontSize: 12, color: "text.secondary", mb: 1.1 }}>
                        Units: {plan.limits.units === null ? "Unlimited" : formatCount(plan.limits.units)} | Staff:{" "}
                        {plan.limits.staff === null ? "Unlimited" : formatCount(plan.limits.staff)} | AI budget:{" "}
                        {plan.limits.aiTokens === null ? "Unlimited" : formatCount(plan.limits.aiTokens)}
                      </Typography>

                      <Button
                        variant="contained"
                        onClick={() => {
                          if (isCurrentPlan) {
                            if (isPaidAccount) {
                              handleManageSubscription();
                            }
                            return;
                          }

                          if (isPaidAccount) {
                            handleManageSubscription();
                          } else {
                            handleUpgrade(plan.key);
                          }
                        }}
                        disabled={(isCurrentPlan && !isPaidAccount) || isActionBusy}
                        sx={{
                          textTransform: "none",
                          backgroundColor: accent,
                          "&:hover": { backgroundColor: "#6B4FD8" },
                        }}
                      >
                        {isActionBusy ? <CircularProgress size={16} color="inherit" /> : actionLabel}
                      </Button>
                    </Paper>
                  );
                })}
              </Box>
            </Box>
          </TabPanel> : null}

          <TabPanel value={activeTab} index={2}>
            <Box sx={{ display: "grid", gap: 1.2 }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, flexWrap: "wrap" }}>
                <Typography sx={{ fontSize: 13, color: "text.secondary" }}>{staffCountLabel}</Typography>
                {canManageInvites ? (
                  <Button
                    variant="contained"
                    onClick={() => setInviteOpen(true)}
                    sx={{
                      textTransform: "none",
                      backgroundColor: accent,
                      "&:hover": { backgroundColor: "#6B4FD8" },
                    }}
                  >
                    Invite Member
                  </Button>
                ) : (
                  <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
                    Only org admins can invite or modify members.
                  </Typography>
                )}
              </Box>

              <TableContainer
                component={Paper}
                sx={{
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 2,
                }}
              >
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Name</TableCell>
                      <TableCell>Email</TableCell>
                      <TableCell>Role</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell align="right">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {staffMembers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} sx={{ py: 3, color: "text.secondary" }}>
                          No staff users found.
                        </TableCell>
                      </TableRow>
                    ) : null}

                    {staffMembers.map((member) => {
                      const isOwner =
                        member.id === organization?.owner || String(member.role || "").toLowerCase() === "owner";
                      const currentRole = memberRoles[member.id] || mapMemberRoleToUi(member.role);
                      const isUpdatingRole = memberRoleSavingId === member.id;
                      const isRemoving = memberActionLoadingId === member.id;

                      return (
                        <TableRow key={member.id}>
                          <TableCell>{formatName(member)}</TableCell>
                          <TableCell>{member.email || "--"}</TableCell>
                          <TableCell sx={{ minWidth: 170 }}>
                            <FormControl size="small" fullWidth>
                              <Select
                                value={currentRole}
                                disabled={isOwner || isUpdatingRole || !canManageInvites}
                                onChange={(event) => handleRoleChange(member, event.target.value)}
                              >
                                {TEAM_ROLE_OPTIONS.map((roleOption) => (
                                  <MenuItem key={roleOption.value} value={roleOption.value}>
                                    {roleOption.label}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </TableCell>
                          <TableCell>
                            <Chip
                              size="small"
                              label={member.is_active === false ? "Inactive" : "Active"}
                              color={member.is_active === false ? "default" : "success"}
                            />
                          </TableCell>
                          <TableCell align="right">
                            <Button
                              size="small"
                              color="error"
                              onClick={() => handleRemoveMember(member)}
                              disabled={isOwner || isRemoving || !canManageInvites}
                              sx={{ textTransform: "none" }}
                            >
                              {isRemoving ? <CircularProgress size={14} color="inherit" /> : "Remove"}
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          </TabPanel>

          <TabPanel value={activeTab} index={3}>
            <Box sx={{ display: "grid", gap: 1.2 }}>
              <Paper sx={{ p: 1.6, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
                <Typography sx={{ fontSize: 15, fontWeight: 700 }}>AI usage this month</Typography>
                <Box
                  sx={{
                    mt: 1,
                    display: "grid",
                    gap: 1,
                    gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                  }}
                >
                  <Box>
                    <Typography sx={{ fontSize: 12, color: "text.secondary" }}>Total tokens</Typography>
                    <Typography sx={{ fontSize: 18, fontWeight: 700 }}>{formatCount(totalTokens)}</Typography>
                  </Box>
                  <Box>
                    <Typography sx={{ fontSize: 12, color: "text.secondary" }}>Estimated cost</Typography>
                    <Typography sx={{ fontSize: 18, fontWeight: 700 }}>{formatCurrency(estimatedCost)}</Typography>
                  </Box>
                </Box>

                <Box sx={{ mt: 1.4, height: 220 }}>
                  {dailyUsageRows.length === 0 ? (
                    <Alert severity="info">No AI usage has been recorded for this month yet.</Alert>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dailyUsageRows}>
                        <CartesianGrid strokeDasharray="3 3" stroke={alpha(theme.palette.text.primary, 0.15)} />
                        <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                        <YAxis tickFormatter={(value) => formatCount(value)} tick={{ fontSize: 12 }} />
                        <RechartsTooltip
                          formatter={(value) => [formatCount(value), "Tokens"]}
                          contentStyle={{
                            backgroundColor: theme.palette.background.paper,
                            borderColor: theme.palette.divider,
                          }}
                        />
                        <Bar dataKey="tokens" fill={accent} radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </Box>
              </Paper>

              <Paper sx={{ p: 1.6, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
                <Typography sx={{ fontSize: 15, fontWeight: 700, mb: 0.8 }}>Token budget</Typography>
                {aiTokenBudget === null ? (
                  <Alert severity="info">Unlimited</Alert>
                ) : (
                  <Box>
                    <Typography sx={{ fontSize: 13, color: "text.secondary", mb: 0.6 }}>
                      {formatCount(aiTokenBudget)} ({formatCount(totalTokens)} used)
                    </Typography>
                    <LinearProgress
                      variant="determinate"
                      value={budgetUsagePct}
                      sx={{ height: 8, borderRadius: 999 }}
                    />
                  </Box>
                )}

                {overBudget ? (
                  <Alert severity="warning" sx={{ mt: 1 }}>
                    You&apos;ve exceeded your monthly AI token budget. Overage charges apply.
                  </Alert>
                ) : null}
              </Paper>

              <Paper sx={{ p: 1.6, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
                <Typography sx={{ fontSize: 15, fontWeight: 700, mb: 1 }}>Active agent channels</Typography>
                {activeAgentChannels.length === 0 ? (
                  <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
                    No active channels found.
                  </Typography>
                ) : (
                  <Box sx={{ display: "grid", gap: 0.8 }}>
                    {activeAgentChannels.map((channel) => (
                      <Box
                        key={channel.id}
                        sx={{
                          border: "1px solid",
                          borderColor: "divider",
                          borderRadius: 1.4,
                          p: 1,
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 1,
                          flexWrap: "wrap",
                        }}
                      >
                        <Box>
                          <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
                            {channel.name || channel.channel || "Agent channel"}
                          </Typography>
                          <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
                            Channel: {String(channel.channel || "custom")}
                          </Typography>
                        </Box>
                        <Chip
                          size="small"
                          label={channel.ai_enhanced ? "AI Enhanced" : "Standard"}
                          color={channel.ai_enhanced ? "success" : "default"}
                        />
                      </Box>
                    ))}
                  </Box>
                )}

                <Box sx={{ mt: 1.2 }}>
                  <Button
                    component={RouterLink}
                    to="/dashboard"
                    variant="outlined"
                    sx={{ textTransform: "none", borderColor: "divider" }}
                  >
                    Manage agents in Dashboard
                  </Button>
                </Box>
              </Paper>
            </Box>
          </TabPanel>

          <TabPanel value={activeTab} index={4}>
            <Box sx={{ display: "grid", gap: 1.2 }}>
              <Paper sx={{ p: 1.6, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
                <Typography sx={{ fontSize: 15, fontWeight: 700, mb: 1 }}>Export data</Typography>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                  {["Export Properties (CSV)", "Export Tenants (CSV)", "Export Payments (CSV)"].map(
                    (label) => (
                      <Tooltip key={label} title="Coming soon">
                        <span>
                          <Button disabled variant="outlined" sx={{ textTransform: "none" }}>
                            {label}
                          </Button>
                        </span>
                      </Tooltip>
                    )
                  )}
                </Stack>
              </Paper>

              <Paper sx={{ p: 1.6, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
                <Typography sx={{ fontSize: 15, fontWeight: 700, mb: 1 }}>Appearance</Typography>
                <Typography sx={{ fontSize: 12, color: "text.secondary", mb: 1 }}>
                  Choose your preferred app theme for this session.
                </Typography>
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, flexWrap: "wrap" }}>
                  <Box sx={{ display: "grid", gap: 0.2 }}>
                    <Typography sx={{ fontSize: 14, fontWeight: 600 }}>Theme mode</Typography>
                    <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
                      {isDarkMode ? "Dark mode is enabled." : "Light mode is enabled."}
                    </Typography>
                  </Box>
                  <Switch
                    checked={isDarkMode}
                    onChange={(event) => handleThemeModeChange(event.target.checked ? "dark" : "light")}
                    color="primary"
                    inputProps={{ "aria-label": "Theme mode" }}
                  />
                </Box>
              </Paper>

              <Paper sx={{ p: 1.6, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
                <Typography sx={{ fontSize: 15, fontWeight: 700, mb: 1 }}>Import data</Typography>
                <Button
                  component={RouterLink}
                  to="/import"
                  variant="outlined"
                  sx={{ textTransform: "none" }}
                >
                  Import Data
                </Button>
              </Paper>

              <Paper
                sx={{
                  p: 1.6,
                  border: "1px solid",
                  borderColor: alpha(theme.palette.error.main, 0.4),
                  borderRadius: 2,
                }}
              >
                <Typography sx={{ fontSize: 15, fontWeight: 700, color: "error.main", mb: 0.8 }}>
                  Danger zone
                </Typography>
                <Typography sx={{ fontSize: 12, color: "text.secondary", mb: 1 }}>
                  Type your organization name to enable deletion.
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  value={deleteConfirmName}
                  onChange={(event) => setDeleteConfirmName(event.target.value)}
                  label={`Type "${organization?.name || "organization"}" to confirm`}
                  sx={{ mb: 1.1, maxWidth: 520 }}
                />
                <Box>
                  <Button
                    color="error"
                    variant="contained"
                    onClick={handleDeleteOrganization}
                    disabled={deleteConfirmName !== (organization?.name || "") || deleteActionLoading}
                    sx={{ textTransform: "none" }}
                  >
                    {deleteActionLoading ? <CircularProgress size={16} color="inherit" /> : "Delete Organization"}
                  </Button>
                </Box>
              </Paper>
            </Box>
          </TabPanel>
        </Box>
      </Paper>

      <Dialog open={inviteOpen} onClose={() => setInviteOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Invite Member</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.2, pt: "8px !important" }}>
          <TextField
            label="Email"
            type="email"
            value={inviteForm.email}
            onChange={(event) =>
              setInviteForm((current) => ({
                ...current,
                email: event.target.value,
              }))
            }
            fullWidth
          />

          <FormControl fullWidth>
            <InputLabel id="invite-role-label">Role</InputLabel>
            <Select
              labelId="invite-role-label"
              label="Role"
              value={inviteForm.role}
              onChange={(event) =>
                setInviteForm((current) => ({
                  ...current,
                  role: event.target.value,
                }))
              }
            >
              {TEAM_ROLE_OPTIONS.map((roleOption) => (
                <MenuItem key={roleOption.value} value={roleOption.value}>
                  {roleOption.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setInviteOpen(false)} sx={{ textTransform: "none" }}>
            Cancel
          </Button>
          <Button onClick={handleInviteSubmit} variant="contained" disabled={inviting} sx={{ textTransform: "none" }}>
            {inviting ? <CircularProgress size={16} color="inherit" /> : "Send Invite"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={toast.open}
        autoHideDuration={3600}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        onClose={() => setToast((current) => ({ ...current, open: false }))}
      >
        <Alert
          onClose={() => setToast((current) => ({ ...current, open: false }))}
          severity={toast.severity}
          variant="filled"
          sx={{ width: "100%" }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default OrgSettings;
