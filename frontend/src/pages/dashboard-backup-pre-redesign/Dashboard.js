
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  FormGroup,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Skeleton,
  Snackbar,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import DoneRoundedIcon from "@mui/icons-material/DoneRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import BuildRoundedIcon from "@mui/icons-material/BuildRounded";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import ReceiptOutlinedIcon from "@mui/icons-material/ReceiptOutlined";
import HowToRegIcon from "@mui/icons-material/HowToReg";
import HandymanIcon from "@mui/icons-material/Handyman";
import { useNavigate } from "react-router-dom";
import {
  createAgentProfile,
  deleteAgentProfile,
  dismissAgentTask,
  approveAgentTask,
  executeTaskAction,
  getAgentProfiles,
  getSkillsLibrary,
  getAIUsageSummary,
  getInboxMessages,
  getAgentTaskSummary,
  getAgentTasks,
  getMaintenanceRequests,
  getMyLease,
  getPaymentHistory,
  scanAgentTasks,
  sendAgentChat,
  updateAgentProfile,
} from "../../services/api";
import { useUser } from "../../services/userContext";
import { useThemeMode } from "../../services/themeContext";
import {
  getNeutral,
  getProduct,
  accentTint,
  neutral,
  priority,
  status,
  product,
} from "../../onyx-tokens";
import "./Dashboard.css";

const DASHBOARD_CHANNEL_ICON_MAP = {
  collections: ReceiptLongIcon,
  leasing: DescriptionRoundedIcon,
  maintenance: BuildRoundedIcon,
  bookkeeping: ReceiptOutlinedIcon,
  compliance: HowToRegIcon,
  marketing: CampaignRoundedIcon,
  sales: DescriptionRoundedIcon,
  operations: BuildRoundedIcon,
  finance: AccountBalanceWalletOutlinedIcon,
  hr: HowToRegIcon,
  itsm: HandymanIcon,
  custom: SmartToyIcon,
};

const CHANNEL_ICON_NAME_MAP = {
  campaignicon: CampaignRoundedIcon,
  campaignroundedicon: CampaignRoundedIcon,
  campaign: CampaignRoundedIcon,
  campaignrounded: CampaignRoundedIcon,
  handshakeicon: DescriptionRoundedIcon,
  handshake: DescriptionRoundedIcon,
  handshakerounded: DescriptionRoundedIcon,
  handshakeroundedicon: DescriptionRoundedIcon,
  descriptionicon: DescriptionRoundedIcon,
  description: DescriptionRoundedIcon,
  descriptionrounded: DescriptionRoundedIcon,
  descriptionroundedicon: DescriptionRoundedIcon,
  buildicon: BuildRoundedIcon,
  build: BuildRoundedIcon,
  buildrounded: BuildRoundedIcon,
  buildroundedicon: BuildRoundedIcon,
  accountbalanceicon: AccountBalanceWalletOutlinedIcon,
  accountbalance: AccountBalanceWalletOutlinedIcon,
  accountbalancewallet: AccountBalanceWalletOutlinedIcon,
  accountbalancewalletoutlined: AccountBalanceWalletOutlinedIcon,
  accountbalancewalletoutlinedicon: AccountBalanceWalletOutlinedIcon,
  howtoregicon: HowToRegIcon,
  howtoreg: HowToRegIcon,
  handymanicon: HandymanIcon,
  handyman: HandymanIcon,
};

const resolveChannelIconFromHint = (iconHint) => {
  if (typeof iconHint !== "string") {
    return null;
  }

  const normalized = `${iconHint}`.trim().replace(/[^a-z0-9]/gi, "").toLowerCase();
  if (!normalized) {
    return null;
  }

  const iconName = normalized.replace(/icon$/, "");
  return CHANNEL_ICON_NAME_MAP[iconName] || null;
};

const resolveDashboardChannelIcon = (value, code, iconHint = null) => {
  const fromName = resolveChannelIconFromHint(iconHint);
  if (fromName) {
    return fromName;
  }

  const channelKey = resolveDashboardChannelValue(value, code);
  return DASHBOARD_CHANNEL_ICON_MAP[channelKey] || DASHBOARD_CHANNEL_ICON_MAP.custom;
};

const CHANNEL_CODE_TO_VALUE = {
  COL: "collections",
  LEA: "leasing",
  MNT: "maintenance",
  ACC: "bookkeeping",
  CMP: "compliance",
  MKT: "marketing",
  SAL: "sales",
  OPS: "operations",
  FIN: "finance",
  HR: "hr",
  IT: "itsm",
};

const DashboardChannelIcon = ({ icon, color = "var(--dashboard-panel-neutral-icon)", size = 18 }) => {
  const safeColor = color || "var(--dashboard-panel-neutral-icon)";
  const IconComponent = typeof icon === "function" ? icon : SmartToyIcon;
  const iconSize = Math.max(10, Math.floor(size / 2));

  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: 1.5,
        flexShrink: 0,
        bgcolor: `${safeColor}14`,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
      }}
      aria-hidden="true"
    >
      <IconComponent
        size={iconSize}
        style={{ width: iconSize, height: iconSize, color: safeColor }}
      />
    </Box>
  );
};

const getTaskPriorityMeta = (raw) => {
  const key = `${raw || "medium"}`.toLowerCase();
  const normalizedKey = Object.prototype.hasOwnProperty.call(priority, key) ? key : "medium";
  return {
    ...priority[normalizedKey],
    key: normalizedKey,
    label: normalizedKey.toUpperCase(),
  };
};

const getPriorityLabel = (raw) => `${`${raw || "medium"}`.toUpperCase()}`;

const toHexAlpha = (hex = "", opacity = 0.1) => `${hex}${Math.round(opacity * 255).toString(16).padStart(2, "0")}`;

const getDashboardTokenValues = (mode, isFS) => {
  const isLightMode = `${mode}`.toLowerCase() === "light";
  const neutralMode = getNeutral(mode);
  const activeProduct = isFS ? getProduct("sp") : getProduct("pm");
  const accent = activeProduct.hex;
  const accentStrong = activeProduct.hover || accent;

  return {
    "--dashboard-bg-start": neutralMode.page,
    "--dashboard-bg-end": neutralMode.page,
    "--dashboard-surface-strong": neutralMode.surface,
    "--dashboard-surface-soft": neutralMode.surfaceHover,
    "--dashboard-surface-muted": neutralMode.surfaceActive,
    "--dashboard-panel-bg": neutralMode.muted,
    "--dashboard-panel-bg-hover": neutralMode.surfaceHover,
    "--dashboard-panel-bg-faint": neutralMode.borderSubtle,
    "--dashboard-panel-bg-quiet": neutralMode.border,
    "--dashboard-panel-bg-quieter": neutralMode.borderSubtle,
    "--dashboard-border-soft": neutralMode.border,
    "--dashboard-border-faint": neutralMode.borderSubtle,
    "--dashboard-border-subtle": neutralMode.borderSubtle,
    "--dashboard-border-ghost": neutralMode.borderSubtle,
    "--dashboard-text-primary": neutralMode.textPrimary,
    "--dashboard-text-strong": neutralMode.textPrimary,
    "--dashboard-text-base": neutralMode.textSecondary,
    "--dashboard-text-muted": neutralMode.textSecondary,
    "--dashboard-text-secondary": neutralMode.textSecondary,
    "--dashboard-text-tertiary": neutralMode.textTertiary,
    "--dashboard-text-faint": neutralMode.textDisabled,
    "--dashboard-text-dim": neutralMode.textTertiary,
    "--dashboard-text-quiet": neutralMode.textDisabled,
    "--dashboard-command-center-bg": isLightMode ? "#FFFFFF" : "#111114",
    "--dashboard-command-center-border": isLightMode ? "#E2E2EA" : "#222228",
    "--dashboard-command-center-shadow": isLightMode ? "0 1px 3px rgba(0,0,0,0.04)" : "none",
    "--dashboard-chat-input-bg": isLightMode ? "#FFFFFF" : "#18181D",
    "--dashboard-chat-input-border": isLightMode ? "#D4D4DC" : "#2E2E38",
    "--dashboard-chat-input-shadow": isLightMode ? "0 2px 8px rgba(0,0,0,0.06)" : "none",
    "--dashboard-chat-input-focus-shadow": "0 0 0 2px rgba(17,17,24,0.08)",
    "--dashboard-chat-input-focus-border": "#111118",
    "--dashboard-run-all-hover-bg": isLightMode ? "#111118" : "#E8E8EC",
    "--dashboard-run-all-hover-color": isLightMode ? "#FFFFFF" : "#111118",
    "--dashboard-run-all-hover-border": isLightMode ? "#111118" : "#E8E8EC",
    "--dashboard-input-placeholder": neutralMode.textDisabled,
    "--dashboard-toggle-off": toHexAlpha(neutralMode.textDisabled, 0.24),
    "--dashboard-toggle-on": activeProduct.hex,
    "--dashboard-knob": neutralMode.surface,
    "--dashboard-context-bg": toHexAlpha(accent, 0.05),
    "--dashboard-accent-primary": accent,
    "--dashboard-accent-foreground": accent,
    "--dashboard-accent-border-soft": accentTint(accent, 76),
    "--dashboard-accent-border-mid": accentTint(accent, 102),
    "--dashboard-accent-bg-soft": accentTint(accent, 20),
    "--dashboard-accent-bg-muted": accentTint(accent, 30),
    "--dashboard-accent-bg-subtle": accentTint(accent, 10),
    "--dashboard-accent-border-faint": accentTint(accent, 89),
    "--dashboard-accent-strong": accentStrong,
    "--dashboard-accent-fs-primary": product.sp.hex,
    "--dashboard-accent-fs-foreground": product.sp.hex,
    "--dashboard-accent-hover": accentStrong,
    "--dashboard-accent-foreground-muted": accentTint(accent, 80),
    "--dashboard-accent-bg-quiet": accentTint(accent, 4),
    "--dashboard-priority-urgent-bg-light": status.error.bg,
    "--dashboard-priority-urgent-bg-dark": `${status.error.color}0A`,
    "--dashboard-status-success": status.success.color,
    "--dashboard-status-warning": status.warning.color,
    "--dashboard-status-error": status.error.color,
    "--dashboard-status-info": status.info.color,
    "--dashboard-panel-neutral-icon": neutralMode.iconDefault,
    "--dashboard-panel-muted-icon": neutralMode.iconMuted,
    "--dashboard-analytics-neutral": neutralMode.textDisabled,
    "--dashboard-accent-status-completed": status.success.color,
    "--dashboard-accent-status-thinking": status.info.color,
  };
};

const AGENT_CHANNEL_ICON_DEFAULT = "var(--dashboard-panel-neutral-icon)";
const FS_PRIMARY = product.sp.hex;
const PM_PRIMARY = product.pm.hex;
const AGENT_CHANNEL_ICON_MUTED = "var(--dashboard-panel-muted-icon)";
const AGENT_CHANNEL_COLORS = {
  collections: AGENT_CHANNEL_ICON_DEFAULT,
  leasing: AGENT_CHANNEL_ICON_DEFAULT,
  maintenance: AGENT_CHANNEL_ICON_DEFAULT,
  bookkeeping: AGENT_CHANNEL_ICON_DEFAULT,
  compliance: AGENT_CHANNEL_ICON_DEFAULT,
  marketing: AGENT_CHANNEL_ICON_DEFAULT,
  sales: AGENT_CHANNEL_ICON_DEFAULT,
  operations: AGENT_CHANNEL_ICON_DEFAULT,
  finance: AGENT_CHANNEL_ICON_DEFAULT,
  hr: AGENT_CHANNEL_ICON_DEFAULT,
  itsm: AGENT_CHANNEL_ICON_DEFAULT,
};

const getAgentColorPresets = (neutralTokens, activeAccent) => [
  activeAccent,
  neutralTokens.iconDefault,
  neutralTokens.iconMuted,
  status.success.color,
  status.warning.color,
  status.error.color,
  status.info.color,
];

const TASK_FEED_PAGE_SIZE = 15;
const CHAT_FEED_TIMESTAMP_STYLE = {
  minWidth: "64px",
  display: "inline-flex",
  flex: "0 0 64px",
  whiteSpace: "nowrap",
  justifyContent: "flex-end",
  textAlign: "right",
};

const IconFrame = ({ children, size = 18, color = "currentColor", style = {} }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    style={{ width: `${size}px`, height: `${size}px`, display: "block", color, ...style }}
  >
    {children}
  </svg>
);

const IconSparkle = ({ size = 18, color, style }) => (
  <IconFrame size={size} color={color} style={style}>
    <path d="M12 2.25l2.1 4.9 5.25-.75-4 3.95.9 5.25-4.25-2.6-4.25 2.6.9-5.25L4.65 6.4l5.25.75L12 2.25z" />
  </IconFrame>
);

const IconArrow = (props) => (
  <IconFrame {...props}>
    <path d="M4 12h13" />
    <path d="m13 8 4 4-4 4" />
  </IconFrame>
);

const IconCollections = (props) => (
  <IconFrame {...props}>
    <path d="M12 3v18" />
    <path d="M7.5 7a4.5 4.5 0 109 0c0 4.2-3.9 4-4.5 8" />
  </IconFrame>
);

const IconLeasing = (props) => (
  <IconFrame {...props}>
    <path d="M3.5 15.5 8 9l5 5 6.7-6.7" />
    <path d="M20 20.5H4a1 1 0 01-1-1V8.7A1 1 0 014 7.7h5" />
    <circle cx="7" cy="7" r="1" />
    <circle cx="19" cy="7" r="1" />
  </IconFrame>
);

const IconMaintenance = (props) => (
  <IconFrame {...props}>
    <path d="M21 8.5a5.5 5.5 0 01-8.3 4.9L7.2 20.5 3.6 16.9l7.1-5.5A5.5 5.5 0 1116.8 8L21 6v2.5" />
    <path d="M16.9 7l1.8 1.8" />
    <path d="M15.2 9.7l2 2" />
  </IconFrame>
);

const IconBookkeeping = (props) => (
  <IconFrame {...props}>
    <path d="M3 3h18" />
    <path d="M4 4h16v17H4z" />
    <path d="M7 8h3v12H7zM12 4h3v12h-3zM17 11h3v7h-3z" />
  </IconFrame>
);

const IconCompliance = (props) => (
  <IconFrame {...props}>
    <path d="M5 4h8l1.5 2H19a1 1 0 011 1v13a1 1 0 01-1 1H5z" />
    <path d="M9 4v17" />
    <path d="M12 8h5M12 12h4" />
  </IconFrame>
);

const IconMarketing = (props) => (
  <IconFrame {...props}>
    <path d="M3 10 12 5.5 21 10 12 15z" />
    <path d="M5.8 10.5 5.8 16a6 6 0 0012.4 0V10.5" />
    <path d="M8 11h2M14 11h2M8 14h8" />
  </IconFrame>
);

const IconCreditCard = (props) => (
  <IconFrame {...props}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 9h18" />
    <path d="M7 14h4" />
    <path d="M15 14h1.5" />
  </IconFrame>
);

const IconFile = (props) => (
  <IconFrame {...props}>
    <path d="M14 3H8.5a2 2 0 00-2 2v14a2 2 0 002 2h7a2 2 0 002-2V8l-3.5-5z" />
    <path d="M14 3v4.5h4.5" />
    <path d="M7 10h10M7 14h8" />
  </IconFrame>
);

const IconUserPlus = (props) => (
  <IconFrame {...props}>
    <path d="M16 19v-1a4 4 0 00-8 0v1" />
    <path d="M12 11a3 3 0 100-6 3 3 0 000 6z" />
    <path d="M18 10v4M16 12h4" />
  </IconFrame>
);

const IconTool = (props) => (
  <IconFrame {...props}>
    <path d="M21 7.5 17 11.5l-2.5-.2 2-2.5-4.5-4.5-2.5 2-3.7-3.7a2.2 2.2 0 00-3.1 3.1l3.7 3.7L6.8 13l.1 2.5L3 20.5" />
  </IconFrame>
);

const IconBars = (props) => (
  <IconFrame {...props}>
    <path d="M4 6h10M4 12h16M4 18h12" />
    <path d="M16 18h4" />
  </IconFrame>
);

const IconCalendar = (props) => (
  <IconFrame {...props}>
    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
    <path d="M8 3v3M16 3v3M3 8h18" />
    <path d="M7 12h10" />
    <path d="M7 15h7" />
  </IconFrame>
);

const IconHome = (props) => (
  <IconFrame {...props}>
    <path d="M3 10.5l9-7 9 7" />
    <path d="M5 11v9h5v-5h6v5h5V11" />
  </IconFrame>
);

const PM_QUICK_ACTIONS = [
  { label: "Record Payment", icon: IconCreditCard, to: "/payments/new" },
  { label: "New Bill", icon: IconFile, to: "/accounting/expenses/new" },
  { label: "Add Tenant", icon: IconUserPlus, to: "/tenants/new" },
  { label: "New Request", icon: IconTool, to: "/maintenance/new" },
  { label: "Reports", icon: IconBars, to: "/accounting/reports" },
  { label: "View Properties", icon: IconHome, to: "/properties" },
];

const FS_QUICK_ACTIONS = [
  { label: "New Job", icon: IconTool, to: "/jobs" },
  { label: "New Estimate", icon: IconFile, to: "/estimates" },
  { label: "New Customer", icon: IconUserPlus, to: "/customers" },
  { label: "Schedule", icon: IconCalendar, to: "/schedule" },
  { label: "Dispatch", icon: IconBars, to: "/dispatch" },
  { label: "Pricebook", icon: IconBookkeeping, to: "/pricebook" },
];

const PM_SUGGESTIONS = [
  "Scan all agents",
  "What's my vacancy rate?",
  "Show overdue tenants",
  "Record a payment",
  "Send lease renewals",
  "Show revenue summary",
  "Run maintenance report",
];
const FS_SUGGESTIONS = [
  "What jobs are scheduled today?",
  "Show unassigned jobs",
  "Customer follow-ups due",
  "Weekly schedule summary",
];

const PM_TABS = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "COL", label: "Collections" },
  { key: "LEA", label: "Leasing" },
  { key: "MNT", label: "Maintenance" },
  { key: "ACC", label: "Accounting" },
];

const FS_TABS = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "COL", label: "Schedule" },
  { key: "LEA", label: "Jobs" },
  { key: "MNT", label: "Estimates" },
  { key: "ACC", label: "Customers" },
];

export const PM_AGENT_FEED_CONFIG = {
  agentTypes: [
    {
      code: "COL",
      tabLabel: "COL",
      badgeLabel: "COL",
      matchers: ["collections", "invoice", "payment", "col"],
      color: AGENT_CHANNEL_COLORS.collections,
      badgeBg: "transparent",
      badgeBorder: "transparent",
    },
    {
      code: "LEA",
      tabLabel: "LEA",
      badgeLabel: "LEA",
      matchers: ["leasing", "lease", "lea"],
      color: AGENT_CHANNEL_COLORS.leasing,
      badgeBg: "transparent",
      badgeBorder: "transparent",
    },
    {
      code: "MNT",
      tabLabel: "MNT",
      badgeLabel: "MNT",
      matchers: ["maintenance", "dispatch", "mnt"],
      color: AGENT_CHANNEL_COLORS.maintenance,
      badgeBg: "transparent",
      badgeBorder: "transparent",
    },
    {
      code: "ACC",
      tabLabel: "ACC",
      badgeLabel: "ACC",
      matchers: ["bookkeeping", "accounting", "acct"],
      color: AGENT_CHANNEL_COLORS.bookkeeping,
      badgeBg: "transparent",
      badgeBorder: "transparent",
    },
    {
      code: "CMP",
      tabLabel: "CMP",
      badgeLabel: "CMP",
      matchers: ["compliance", "license", "certificate"],
      color: AGENT_CHANNEL_COLORS.compliance,
      badgeBg: "transparent",
      badgeBorder: "transparent",
    },
    {
      code: "MKT",
      tabLabel: "MKT",
      badgeLabel: "MKT",
      matchers: ["marketing", "campaign", "promotion"],
      color: AGENT_CHANNEL_COLORS.marketing,
      badgeBg: "transparent",
      badgeBorder: "transparent",
    },
  ],
  runOrder: ["COL", "LEA", "MNT", "ACC", "CMP"],
  summaryCardAccentColor: PM_PRIMARY,
};

export const FS_AGENT_FEED_CONFIG = {
  agentTypes: [
    {
      code: "COL",
      tabLabel: "Customer Follow-up",
      badgeLabel: "COL",
      matchers: ["collections", "invoice", "payment", "follow-up", "follow up"],
      color: AGENT_CHANNEL_COLORS.collections,
      badgeBg: "transparent",
      badgeBorder: "transparent",
      summary: "Track customer communications and follow-ups",
    },
    {
      code: "ACC",
      tabLabel: "Bookkeeping",
      badgeLabel: "ACC",
      matchers: ["bookkeeping", "expenses", "invoices", "financial", "report"],
      label: "Bookkeeping",
      summary: "Track expenses, invoices, and financial reports",
      color: AGENT_CHANNEL_COLORS.bookkeeping,
      badgeBg: "transparent",
      badgeBorder: "transparent",
    },
    {
      code: "LEA",
      tabLabel: "Estimates",
      badgeLabel: "LEA",
      matchers: ["estimate", "estimates", "quote", "proposal"],
      label: "Estimates",
      summary: "Generate and manage customer estimates",
      color: AGENT_CHANNEL_COLORS.leasing,
      badgeBg: "transparent",
      badgeBorder: "transparent",
    },
    {
      code: "CMP",
      tabLabel: "Job Scheduling",
      badgeLabel: "CMP",
      matchers: ["scheduling", "dispatch", "job", "jobs", "technician", "route", "appointment"],
      color: AGENT_CHANNEL_COLORS.operations,
      badgeBg: "transparent",
      badgeBorder: "transparent",
      summary: "Optimize scheduling and dispatch operations",
    },
    {
      code: "MNT",
      tabLabel: "Reviews",
      badgeLabel: "MNT",
      matchers: ["reviews", "review", "rating", "feedback", "customer feedback"],
      label: "Reviews",
      summary: "Monitor and respond to customer reviews",
      color: AGENT_CHANNEL_COLORS.finance,
      badgeBg: "transparent",
      badgeBorder: "transparent",
    },
    {
      code: "MKT",
      tabLabel: "Marketing",
      badgeLabel: "MKT",
      matchers: ["marketing", "campaign", "promotion", "social"],
      label: "Marketing",
      summary: "Plan and track marketing campaigns",
      color: AGENT_CHANNEL_COLORS.itsm,
      badgeBg: "transparent",
      badgeBorder: "transparent",
    },
  ],
  runOrder: ["MKT", "LEA", "CMP", "MNT", "ACC", "COL"],
  summaryCardAccentColor: FS_PRIMARY,
};

const AGENT_LIBRARY = {
  COL: {
    code: "COL",
    label: "Collections",
    icon: DASHBOARD_CHANNEL_ICON_MAP.collections,
    color: AGENT_CHANNEL_COLORS.collections,
    summary: "Review late payment follow ups and collection flow.",
  },
  LEA: {
    code: "LEA",
    label: "Leasing",
    icon: DASHBOARD_CHANNEL_ICON_MAP.leasing,
    color: AGENT_CHANNEL_COLORS.leasing,
    summary: "Review lease changes and tenant onboarding tasks.",
  },
  MNT: {
    code: "MNT",
    label: "Maintenance",
    icon: DASHBOARD_CHANNEL_ICON_MAP.maintenance,
    color: AGENT_CHANNEL_COLORS.maintenance,
    summary: "Prioritize maintenance requests and repairs.",
  },
  ACC: {
    code: "ACC",
    label: "Bookkeeping",
    icon: DASHBOARD_CHANNEL_ICON_MAP.bookkeeping,
    color: AGENT_CHANNEL_COLORS.bookkeeping,
    summary: "Review bookkeeping and ledger completion tasks.",
  },
  CMP: {
    code: "CMP",
    label: "Compliance",
    icon: DASHBOARD_CHANNEL_ICON_MAP.compliance,
    color: AGENT_CHANNEL_COLORS.compliance,
    summary: "Monitor compliance checks and required updates.",
  },
  MKT: {
    code: "MKT",
    label: "Marketing",
    icon: DASHBOARD_CHANNEL_ICON_MAP.marketing,
    color: AGENT_CHANNEL_COLORS.marketing,
    summary: "Track outreach, campaign and promotion tasks.",
  },
  SAL: {
    code: "SAL",
    label: "Sales",
    icon: DASHBOARD_CHANNEL_ICON_MAP.sales,
    color: AGENT_CHANNEL_COLORS.sales,
    summary: "Manage sales leads, pipeline, and conversions.",
  },
  OPS: {
    code: "OPS",
    label: "Operations",
    icon: DASHBOARD_CHANNEL_ICON_MAP.operations,
    color: AGENT_CHANNEL_COLORS.operations,
    summary: "Coordinate operations, maintenance, and work assignments.",
  },
  FIN: {
    code: "FIN",
    label: "Finance",
    icon: DASHBOARD_CHANNEL_ICON_MAP.finance,
    color: AGENT_CHANNEL_COLORS.finance,
    summary: "Review bookkeeping, billing, and financial operations.",
  },
  HR: {
    code: "HR",
    label: "HR",
    icon: DASHBOARD_CHANNEL_ICON_MAP.hr,
    color: AGENT_CHANNEL_COLORS.hr,
    summary: "Track onboarding, compliance checks, and HR workflows.",
  },
  IT: {
    code: "IT",
    label: "ITSM",
    icon: DASHBOARD_CHANNEL_ICON_MAP.itsm,
    color: AGENT_CHANNEL_COLORS.itsm,
    summary: "Monitor IT tickets, SLAs, and service requests.",
  },
};

const getAgentLibraryForVertical = (isFS = false) => {
  if (!isFS) {
    return AGENT_LIBRARY;
  }

  return {
    ...AGENT_LIBRARY,
    ACC: {
      ...AGENT_LIBRARY.ACC,
      color: FS_PRIMARY,
    },
    MKT: {
      ...AGENT_LIBRARY.MKT,
      color: FS_PRIMARY,
    },
  };
};

const SKILL_TO_CODE = {
  collections: "COL",
  leasing: "LEA",
  maintenance: "MNT",
  bookkeeping: "ACC",
  compliance: "CMP",
  marketing: "MKT",
  sales: "SAL",
  operations: "OPS",
  finance: "FIN",
  hr: "HR",
  itsm: "IT",
};

const AGENT_CHANNEL_OPTIONS = [
  { value: "collections", label: "Collections", code: "COL" },
  { value: "leasing", label: "Leasing", code: "LEA" },
  { value: "maintenance", label: "Maintenance", code: "MNT" },
  { value: "bookkeeping", label: "Bookkeeping", code: "ACC" },
  { value: "compliance", label: "Compliance", code: "CMP" },
  { value: "marketing", label: "Marketing", code: "MKT" },
  { value: "sales", label: "Sales", code: "SAL" },
  { value: "operations", label: "Operations", code: "OPS" },
  { value: "finance", label: "Finance", code: "FIN" },
  { value: "hr", label: "HR", code: "HR" },
  { value: "itsm", label: "ITSM", code: "IT" },
  { value: "custom", label: "Custom", code: null },
];
const AGENT_SCAN_INTERVAL_OPTIONS = [
  { value: "manual", label: "Manual only" },
  { value: "5min", label: "Every 5 minutes" },
  { value: "15min", label: "Every 15 minutes" },
  { value: "1hour", label: "Every hour" },
  { value: "6hour", label: "Every 6 hours" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
];

const CHANNEL_VALUE_TO_CODE = AGENT_CHANNEL_OPTIONS.reduce((acc, option) => {
  if (option.code) {
    acc[option.value] = option.code;
  }
  return acc;
}, {});

const CHANNEL_VALUE_ALIASES = {
  collections: "collections",
  collection: "collections",
  col: "collections",
  COL: "collections",
  leasing: "leasing",
  lease: "leasing",
  lea: "leasing",
  LEA: "leasing",
  sales: "sales",
  sale: "sales",
  sal: "sales",
  SAL: "sales",
  salesChannel: "sales",
  operations: "operations",
  operation: "operations",
  ops: "operations",
  OPS: "operations",
  opsChannel: "operations",
  operationChannel: "operations",
  maintenance: "maintenance",
  mnt: "maintenance",
  MNT: "maintenance",
  bookkeeping: "bookkeeping",
  accounting: "bookkeeping",
  account: "bookkeeping",
  acc: "bookkeeping",
  ACC: "bookkeeping",
  financial: "finance",
  FIN: "finance",
  finance: "finance",
  financeChannel: "finance",
  fin: "finance",
  hr: "hr",
  compliance: "compliance",
  cmp: "compliance",
  CMP: "compliance",
  complianceChannel: "compliance",
  human_resources: "hr",
  HR: "hr",
  humanresources: "hr",
  marketing: "marketing",
  mkt: "marketing",
  MKT: "marketing",
  itsm: "itsm",
  ITSM: "itsm",
  IT: "itsm",
  it: "itsm",
  ITSMChannel: "itsm",
  custom: "custom",
};

const CHANNEL_CANONICAL_VALUES = {
  collections: "finance",
  bookkeeping: "finance",
  leasing: "sales",
  maintenance: "operations",
  compliance: "hr",
};

const CHANNEL_MATCHERS = {
  collections: ["collections", "collection", "invoice", "payment"],
  leasing: ["leasing", "lease", "showing", "tour"],
  maintenance: ["maintenance", "repair", "work order", "dispatch"],
  bookkeeping: ["bookkeeping", "accounting", "ledger", "expense", "invoice"],
  compliance: ["compliance", "license", "certificate", "permit"],
  marketing: ["marketing", "campaign", "promotion", "lead"],
  sales: ["sales", "deal", "pipeline", "lead", "follow-up", "follow up"],
  operations: ["operations", "maintenance", "dispatch", "work order", "workorder", "routing"],
  finance: ["finance", "accounting", "billing", "invoice", "payment", "journal", "transaction"],
  hr: ["hr", "human resources", "onboarding", "employee", "compliance", "policy"],
  itsm: ["itsm", "it", "ticket", "sla", "incident", "service", "support"],
  custom: ["custom"],
};

const CHANNEL_ICON_MAP = {
  collections: DASHBOARD_CHANNEL_ICON_MAP.collections,
  leasing: DASHBOARD_CHANNEL_ICON_MAP.leasing,
  maintenance: DASHBOARD_CHANNEL_ICON_MAP.maintenance,
  bookkeeping: DASHBOARD_CHANNEL_ICON_MAP.bookkeeping,
  compliance: DASHBOARD_CHANNEL_ICON_MAP.compliance,
  marketing: DASHBOARD_CHANNEL_ICON_MAP.marketing,
  sales: DASHBOARD_CHANNEL_ICON_MAP.sales,
  operations: DASHBOARD_CHANNEL_ICON_MAP.operations,
  finance: DASHBOARD_CHANNEL_ICON_MAP.finance,
  hr: DASHBOARD_CHANNEL_ICON_MAP.hr,
  itsm: DASHBOARD_CHANNEL_ICON_MAP.itsm,
  custom: DASHBOARD_CHANNEL_ICON_MAP.custom,
};

const CHANNEL_SKILL_MAP = {
  collections: ["send_notice", "apply_late_fee", "record_payment", "get_overdue_tenants", "send_message", "email_tenants"],
  leasing: ["approve_application", "send_renewal_offer", "send_message", "email_tenants"],
  maintenance: ["assign_vendor", "send_message", "email_tenants"],
  bookkeeping: ["get_revenue_summary", "generate_rent_charges", "record_payment", "get_property_summary"],
  compliance: ["get_property_summary", "send_notice", "send_message", "email_tenants"],
  marketing: ["get_vacancy_rate", "email_tenants", "send_message", "get_property_summary"],
  custom: null,
};

const CHANNEL_DEFAULT_SKILLS = {
  collections: ["send_notice", "apply_late_fee", "get_overdue_tenants", "record_payment"],
  leasing: ["approve_application", "send_renewal_offer", "send_message"],
  maintenance: ["assign_vendor", "send_message"],
  bookkeeping: ["get_revenue_summary", "generate_rent_charges", "record_payment"],
  compliance: ["get_property_summary"],
  marketing: ["get_vacancy_rate", "email_tenants"],
  custom: [],
};


const normalizeAgentChannelValue = (value) => {
  const channelInput =
    value && typeof value === "object" && !Array.isArray(value)
      ? `${value?.value || value?.channel || value?.name || value?.label || ""}`
      : `${value || ""}`;
  const raw = `${channelInput}`.trim();
  if (!raw) {
    return "custom";
  }
  if (CHANNEL_VALUE_ALIASES[raw]) {
    return CHANNEL_VALUE_ALIASES[raw];
  }
  const normalized = raw.toLowerCase();
  if (CHANNEL_VALUE_ALIASES[normalized]) {
    return CHANNEL_VALUE_ALIASES[normalized];
  }
  return normalized;
};

const normalizeDashboardChannelValue = (value) => {
  const canonical = CHANNEL_CANONICAL_VALUES[normalizeAgentChannelValue(value)];
  return canonical || normalizeAgentChannelValue(value);
};

const normalizeDashboardChannelCode = (value) => {
  const canonicalValue = normalizeDashboardChannelValue(value);
  return CHANNEL_VALUE_TO_CODE[canonicalValue] || `${canonicalValue}`.toUpperCase();
};

const resolveDashboardChannelValue = (value, code) => {
  const normalizedValue = normalizeAgentChannelValue(value);
  if (CHANNEL_ICON_MAP[normalizedValue]) {
    return normalizedValue;
  }

  const normalizedCode = `${code || ""}`.toUpperCase();
  if (CHANNEL_CODE_TO_VALUE[normalizedCode]) {
    return CHANNEL_CODE_TO_VALUE[normalizedCode];
  }

  return normalizedValue;
};

const getAgentChannelLabel = (value) => {
  const normalized = normalizeAgentChannelValue(value);
  const option = AGENT_CHANNEL_OPTIONS.find((item) => item.value === normalized);
  if (option) {
    return option.label;
  }
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
};

const getSkillKey = (skill) => {
  if (skill === null || skill === undefined) {
    return "";
  }
  if (typeof skill === "string" || typeof skill === "number") {
    return String(skill);
  }
  return String(
    skill.id ??
    skill.skill_id ??
    skill.slug ??
    skill.code ??
    skill.key ??
    skill.name ??
    ""
  );
};

const getSkillName = (skill) => {
  if (skill === null || skill === undefined) {
    return "Skill";
  }
  if (typeof skill === "string") {
    return skill;
  }
  return `${skill.name || skill.title || skill.label || skill.code || "Skill"}`;
};

const getSkillDescription = (skill) => {
  if (!skill || typeof skill !== "object") {
    return "";
  }
  return `${skill.description || skill.summary || skill.help_text || ""}`;
};

const normalizeProfileSkills = (skills) => {
  if (!Array.isArray(skills)) {
    return [];
  }
  const dedupe = new Set();
  return skills
    .map((item) => getSkillKey(item))
    .filter((key) => {
      if (!key || dedupe.has(key)) {
        return false;
      }
      dedupe.add(key);
      return true;
    });
};

const getProfileLastScan = (profile) => profile?.last_scanned_at || null;

const normalizeAgentConfig = (agentFeedConfig = PM_AGENT_FEED_CONFIG) => {
  const base = PM_AGENT_FEED_CONFIG;
  const config = agentFeedConfig || base;
  const agentTypes =
    Array.isArray(config.agentTypes) && config.agentTypes.length > 0
      ? config.agentTypes
      : base.agentTypes;

  return {
    ...base,
    ...config,
    agentTypes,
    runOrder: Array.isArray(config.runOrder) && config.runOrder.length > 0
      ? config.runOrder
      : agentTypes.map((agentType) => agentType.code),
    summaryCardAccentColor: config.summaryCardAccentColor || base.summaryCardAccentColor,
  };
};

export const buildAgentDisplayConfig = (agentFeedConfig = PM_AGENT_FEED_CONFIG, isFS = false) => {
  const normalized = normalizeAgentConfig(agentFeedConfig);
  const library = getAgentLibraryForVertical(isFS);
  const baseAccent = isFS ? FS_PRIMARY : PM_PRIMARY;
  return normalized.agentTypes.map((agentType) => {
    const base = library[agentType.code] || {
      code: agentType.code,
      label: agentType.tabLabel || agentType.badgeLabel || "Agent",
      icon: DASHBOARD_CHANNEL_ICON_MAP.bookkeeping,
      color: baseAccent,
      summary: "Operational agent channel.",
    };

    return {
      ...base,
      ...agentType,
      badgeBg: agentType.badgeBg || "rgba(255,255,255,0.1)",
      badgeBorder: agentType.badgeBorder || "rgba(255,255,255,0.2)",
      matchers: Array.isArray(agentType.matchers) ? agentType.matchers : [],
    };
  });
};

const normalizeTaskStatus = (raw) => {
  const status = `${raw || ""}`.toLowerCase();
  if (status === "needs_input") return "awaiting_input";
  if (status === "approved" || status === "executing") return "running";
  if (status === "dismissed") return "dismissed";
  return status || "pending";
};

const formatTime = (value) => {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "--:--";
  return parsed.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

const isPendingTaskStatus = (status) =>
  status === "pending" || status === "awaiting_input" || status === "running";

const isCompletedTask = (status) =>
  status === "completed" || status === "dismissed" || status === "failed";

const resolveTaskProfileId = (task) => task?.agent_profile_id
  || task?.agentProfileId
  || task?.agent_profile?.id
  || task?.agentProfile?.id
  || task?.agent_id
  || task?.agentId
  || task?.profile_id
  || task?.profileId
  || task?.agent?.id;

const resolveActionLabel = (action) => `${action?.label || action?.title || action?.name || action?.action || action?.skill || ""}`.trim();

const resolveRecommendationTone = (label) => {
  const normalized = `${label || ""}`.toLowerCase();
  if (normalized.includes("urgent") || normalized.includes("high")) return "recommended";
  if (normalized.includes("recommend")) return "recommended";
  if (normalized.includes("suggest")) return "suggested";
  return "consider";
};

const isDismissActionLabel = (action) => /dismiss|ignore|skip|mark as done|mark done|resolve/i.test(resolveActionLabel(action));
const INTERNAL_DATA_CHIP_FIELDS = new Set([
  "id",
  "lead_id",
  "task_id",
  "agent_id",
  "profile_id",
  "created_at",
  "updated_at",
]);

const isInternalDataChipField = (label) => {
  if (label === null || label === undefined) {
    return true;
  }
  const normalizedLabel = `${label}`.trim().toLowerCase();
  if (!normalizedLabel) {
    return true;
  }
  if (INTERNAL_DATA_CHIP_FIELDS.has(normalizedLabel)) {
    return true;
  }
  return /_id$/.test(normalizedLabel);
};

const formatDataChipLabel = (label) => {
  const normalizedLabel = `${label ?? ""}`.replace(/_/g, " ").trim().toLowerCase();
  if (!normalizedLabel) {
    return "";
  }
  return normalizedLabel
    .split(/\s+/)
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(" ");
};

const resolveChipTarget = (target) => {
  if (typeof target !== "string") {
    return null;
  }
  const normalizedTarget = target.trim();
  if (!normalizedTarget) {
    return null;
  }
  if (
    normalizedTarget.startsWith("http://")
    || normalizedTarget.startsWith("https://")
    || normalizedTarget.startsWith("/")
  ) {
    return normalizedTarget;
  }
  return null;
};

const isValidChipTarget = (target) => resolveChipTarget(target) !== null;

const getActionLabel = (action) => resolveActionLabel(action) || "Action";


const formatToolResultLine = (toolResult) => {
  if (!toolResult || typeof toolResult !== "object") {
    return "";
  }

  if (!toolResult.success) {
    const skill = toolResult.skill || "action";
    return `Could not execute ${skill}: ${toolResult.error || "Unknown error."}`;
  }

  const payload = toolResult.result && typeof toolResult.result === "object" ? toolResult.result : {};
  if (payload.message) {
    return `? ${payload.message}`;
  }

  if (toolResult.skill === "get_vacancy_rate") {
    return `Vacancy rate: ${payload.vacancy_rate ?? 0}% (${payload.vacant_units ?? 0} / ${payload.total_units ?? 0} units vacant)`;
  }

  if (toolResult.skill === "get_revenue_summary") {
    return `Revenue (${payload.month || "current"}): charged $${payload.rent_charged || "0.00"}, collected $${payload.collected || "0.00"}`;
  }

  return `? Executed ${toolResult.skill || "tool"}`;
};

const normalizeChatFeedAction = (action) => {
  if (!action || typeof action !== "object") {
    return null;
  }

  const labelSource = action.label || action.title || action.name || action.action || action.skill;
  const label = `${labelSource || "Run action"}`.trim() || "Run action";

  const taskId = action.task_id ?? action.taskId;
  const actionIndexRaw = action.action_index ?? action.actionIndex;
  const parsedActionIndex = Number(actionIndexRaw);
  if (
    taskId !== undefined &&
    taskId !== null &&
    Number.isInteger(parsedActionIndex) &&
    parsedActionIndex >= 0
  ) {
    return {
      type: "task-action",
      label,
      taskId: String(taskId),
      actionIndex: parsedActionIndex,
    };
  }

  const prompt =
    (typeof action.prompt === "string" && action.prompt.trim()) ||
    (typeof action.follow_up_prompt === "string" && action.follow_up_prompt.trim()) ||
    (typeof action.chat_prompt === "string" && action.chat_prompt.trim()) ||
    (typeof action.command === "string" && action.command.trim()) ||
    "";
  if (prompt) {
    return {
      type: "chat-prompt",
      label,
      prompt,
    };
  }

  return null;
};

const extractChatFeedActions = (toolResults) => {
  const normalizedResults = Array.isArray(toolResults) ? toolResults : [];
  const actionCandidates = [];

  normalizedResults.forEach((result) => {
    if (!result || typeof result !== "object") {
      return;
    }

    const candidateArrays = [
      result.executable_actions,
      result.actions,
      result.suggested_actions,
      result?.result?.executable_actions,
      result?.result?.actions,
      result?.result?.suggested_actions,
    ];

    candidateArrays.forEach((candidate) => {
      if (Array.isArray(candidate)) {
        actionCandidates.push(...candidate);
      }
    });

    if (result.executable_action && typeof result.executable_action === "object") {
      actionCandidates.push(result.executable_action);
    }
    if (result?.result?.executable_action && typeof result.result.executable_action === "object") {
      actionCandidates.push(result.result.executable_action);
    }
  });

  const dedupe = new Set();
  return actionCandidates
    .map((action) => normalizeChatFeedAction(action))
    .filter((action) => {
      if (!action) {
        return false;
      }
      const key = JSON.stringify(action);
      if (dedupe.has(key)) {
        return false;
      }
      dedupe.add(key);
      return true;
    });
};

const parseInlineBold = (text) => {
  const source = `${text || ""}`;
  const segments = [];
  const regex = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(source)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", value: source.slice(lastIndex, match.index) });
    }
    segments.push({ type: "bold", value: match[1] || "" });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < source.length) {
    segments.push({ type: "text", value: source.slice(lastIndex) });
  }

  if (segments.length === 0) {
    segments.push({ type: "text", value: source });
  }

  return segments;
};

const renderRichText = (text) => {
  const lines = `${text || ""}`.split(/\r?\n/);
  return lines.map((line, lineIndex) => (
      <span key={`line-${lineIndex}`} style={{ display: "block" }}>
      {parseInlineBold(line).map((segment, segmentIndex) =>
        segment.type === "bold" ? (
          <strong key={`${lineIndex}-${segmentIndex}`}>{segment.value}</strong>
        ) : (
          <span key={`${lineIndex}-${segmentIndex}`}>{segment.value}</span>
        )
      )}
    </span>
  ));
};

const resolveAgentType = (name, type, configItems) => {
  const channelCandidate = `${type || name || ""}`.trim();
  const channelCanonical = normalizeAgentChannelValue(channelCandidate);
  if (CHANNEL_VALUE_TO_CODE[channelCanonical]) {
    return CHANNEL_VALUE_TO_CODE[channelCanonical];
  }
  const normalized = `${channelCandidate}`.toLowerCase();
  if (SKILL_TO_CODE[normalized]) {
    return SKILL_TO_CODE[normalized];
  }
  if (Array.isArray(configItems)) {
    for (const item of configItems) {
      const matchers = item?.matchers || [];
      if (matchers.some((matcher) => normalized.includes(matcher))) {
        return item.code;
      }
    }
  }

  return "ACC";
};

const toSafeTaskText = (value, fallback = "") => {
  if (value === null || value === undefined) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
};

export function normalizeTasksToLogEntries(tasks, messages, filterKey, activeChannels = []) {
  const normalizedTasks = Array.isArray(tasks) ? tasks : [];
  const normalizedMessages = Array.isArray(messages) ? messages : [];
  const activeChannelList = Array.isArray(activeChannels) ? activeChannels : [];
  const normalizedFilter = `${filterKey || "all"}`.toLowerCase();
  const selectedChannel = activeChannelList.find((channel) => {
    const tabKeys = [];
    if (channel?.id !== null && channel?.id !== undefined) {
      tabKeys.push(`${channel.id}`.toLowerCase());
    }
    if (channel?.code) {
      tabKeys.push(`${channel.code}`.toLowerCase());
      tabKeys.push(`${normalizeDashboardChannelCode(channel.code)}`.toLowerCase());
    }
    return tabKeys.includes(normalizedFilter);
  });

  const filteredTasks = normalizedTasks.filter((task) => {
    if (task?.isChat) return true;
    if (normalizedFilter === "all" || !normalizedFilter) return true;
    if (normalizedFilter === "active") return isPendingTaskStatus(task.status);
    if (!selectedChannel) return false;

    const taskCode = normalizeDashboardChannelCode(task?.agentType);
    const channelCode = normalizeDashboardChannelCode(selectedChannel?.code);
    if (channelCode && taskCode && taskCode !== channelCode) {
      return false;
    }

    if (selectedChannel.id === null || selectedChannel.id === undefined) {
      return true;
    }

    const taskProfileId = resolveTaskProfileId(task);
    if (taskProfileId === null || taskProfileId === undefined || `${taskProfileId}` === "") {
      return true;
    }
    return `${taskProfileId}` === `${selectedChannel.id}`;
  });

  const chatRows = filteredTasks
    .filter((entry) => entry?.isChat)
    .map((entry) => ({ ...entry, entryType: "agent-task" }))
    .sort((a, b) => {
      const timeA = new Date(a.createdAt || a.created_at || 0).getTime();
      const timeB = new Date(b.createdAt || b.created_at || 0).getTime();
      return timeB - timeA;
    });

  const rows = [
    ...filteredTasks
      .filter((entry) => !entry?.isChat)
      .map((entry) => ({ ...entry, entryType: "agent-task" })),
    ...normalizedMessages,
  ];

  const getSortGroup = (entry) => {
    if (entry.entryType === "system-message") return 0;
    if (entry.entryType === "agent-task") {
      if (isCompletedTask(entry.status)) return 4;
      if (isPendingTaskStatus(entry.status) && entry.priority === "urgent") return 1;
      if (isPendingTaskStatus(entry.status) && entry.priority === "high") return 2;
      if (isPendingTaskStatus(entry.status)) return 3;
      return 3;
    }
    if (
      entry.entryType === "user-message" ||
      entry.entryType === "agent-response" ||
      entry.entryType === "thinking" ||
      entry.entryType === "agent-thinking"
    ) return 3;
    return 4;
  };

  const sortedRows = rows.sort((a, b) => {
    const priorityA = getSortGroup(a);
    const priorityB = getSortGroup(b);
    if (priorityA !== priorityB) return priorityA - priorityB;

    const timeA = new Date(a.createdAt || a.created_at || Date.now()).getTime();
    const timeB = new Date(b.createdAt || b.created_at || Date.now()).getTime();
    return timeA - timeB;
  });

  return [...chatRows, ...sortedRows];
}

export function resolveDemoResponse(query) {
  const input = `${query || ""}`.toLowerCase();

  if (input.includes("approve all") || input.includes("run all")) {
    return {
      command: "approve_all",
      text: "**Approve all**: I will mark every pending task in the command center as complete.",
    };
  }

  if (input.includes("vacancy")) {
    return {
      command: "vacancy",
      text: "**Vacancy**: **7.4%** across active inventory. Average vacancy age is **8 days**.",
    };
  }

  if (input.includes("outstanding") || input.includes("overdue")) {
    return {
      command: "ar",
      text: "**Outstanding AR** is approximately **$12,120**.\n**Overdue** accounts: **4** with **$2,060** past due.",
    };
  }

  if (input.includes("scan") || input.includes("run")) {
    return {
      command: "scan",
      text: "**Agent scan summary**: Collections, Leasing, Maintenance, and Bookkeeping each reported current pending activity.",
    };
  }

  if (input.includes("revenue") || input.includes("collected")) {
    return {
      command: "revenue",
      text: "**Revenue snapshot**: This month collected **$74,260**, with **82%** auto-pay capture.",
    };
  }

  if (input.includes("lease expir")) {
    return {
      command: "lease",
      text: "**Lease expirations**: 3 leases expire in 14 days, 2 in 30 days. One renewal requires follow-up.",
    };
  }

  return {
    command: "ack",
    text: "I captured that request. Ask another operational query and I will respond.",
  };
}

const initialMessages = [];

const TENANT_CARD_SX = {
  height: "100%",
  borderRadius: 2,
  bgcolor: "background.paper",
  border: "1px solid",
  borderColor: "divider",
  boxShadow: "none",
};

const TENANT_LABEL_SX = {
  color: "text.secondary",
  fontSize: 11,
  letterSpacing: "0.06em",
  textTransform: "uppercase",
};

const TENANT_VALUE_SX = {
  color: "text.primary",
  fontSize: 15,
  fontWeight: 600,
};

const TENANT_CLOSED_REQUEST_STATUSES = new Set([
  "completed",
  "cancelled",
  "closed",
  "resolved",
]);

const TENANT_SKELETON_SX = {
  bgcolor: "action.hover",
};

const parseTenantDate = (value) => {
  if (!value) {
    return null;
  }
  const source =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? `${value}T00:00:00`
      : value;
  const parsed = new Date(source);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatTenantDate = (value) => {
  const parsed = parseTenantDate(value);
  if (!parsed) {
    return "-";
  }
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const parseList = (payload) => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.results)) return payload.results;
  if (payload && typeof payload === "object") {
    for (const key of Object.keys(payload)) {
      if (key !== "errors" && Array.isArray(payload[key])) {
        return payload[key];
      }
    }
  }
  return [];
};

const formatTenantCurrency = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    return "-";
  }
  return amount.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });
};

const toTenantTitle = (value = "") =>
  value
    .toString()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (chunk) => chunk.toUpperCase());

const TenantSummaryRow = ({ label, value }) => (
  <Box sx={{ display: "flex", flexDirection: "column", gap: 0.12 }}>
    <Typography sx={TENANT_LABEL_SX}>{label}</Typography>
    <Typography sx={TENANT_VALUE_SX}>{value || "-"}</Typography>
  </Box>
);

const TenantCardSkeleton = () => (
  <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
    <Skeleton variant="text" width="56%" height={28} sx={TENANT_SKELETON_SX} />
    <Skeleton variant="text" width="74%" height={24} sx={TENANT_SKELETON_SX} />
    <Skeleton variant="text" width="68%" height={24} sx={TENANT_SKELETON_SX} />
    <Skeleton variant="rounded" width={126} height={34} sx={{ ...TENANT_SKELETON_SX, mt: 1 }} />
  </Box>
);

function TenantDashboard({ isFS = false }) {
  const navigate = useNavigate();
  const activeProduct = isFS ? product.sp : product.pm;
  const accentColor = activeProduct.hex;
  const [loading, setLoading] = useState(true);
  const [leaseState, setLeaseState] = useState({ data: null, error: false });
  const [paymentState, setPaymentState] = useState({ data: [], error: false });
  const [maintenanceState, setMaintenanceState] = useState({ data: [], error: false });
  const [messageState, setMessageState] = useState({ data: [], error: false });

  useEffect(() => {
    let mounted = true;

    const loadTenantSummary = async () => {
      setLoading(true);
      const [leaseResult, paymentResult, maintenanceResult, messageResult] =
        await Promise.allSettled([
          getMyLease(),
          getPaymentHistory(),
          getMaintenanceRequests(),
          getInboxMessages(),
        ]);

      if (!mounted) {
        return;
      }

      if (leaseResult.status === "fulfilled") {
        setLeaseState({
          data: leaseResult.value?.data || null,
          error: false,
        });
      } else {
        setLeaseState({ data: null, error: true });
      }

      if (paymentResult.status === "fulfilled") {
        setPaymentState({
          data: parseList(paymentResult.value?.data),
          error: false,
        });
      } else {
        setPaymentState({ data: [], error: true });
      }

      if (maintenanceResult.status === "fulfilled") {
        setMaintenanceState({
          data: parseList(maintenanceResult.value?.data),
          error: false,
        });
      } else {
        setMaintenanceState({ data: [], error: true });
      }

      if (messageResult.status === "fulfilled") {
        setMessageState({
          data: parseList(messageResult.value?.data),
          error: false,
        });
      } else {
        setMessageState({ data: [], error: true });
      }

      setLoading(false);
    };

    loadTenantSummary();

    return () => {
      mounted = false;
    };
  }, []);

  const lease = leaseState.data || null;
  const hasLease = Boolean(lease && lease.has_lease !== false);

  const paymentMetrics = useMemo(() => {
    const entries = (Array.isArray(paymentState.data) ? paymentState.data : [])
      .map((payment) => ({
        payment,
        date:
          parseTenantDate(payment?.payment_date) ||
          parseTenantDate(payment?.date) ||
          parseTenantDate(payment?.created_at),
      }))
      .filter((entry) => entry.date)
      .sort((a, b) => b.date.getTime() - a.date.getTime());

    const now = new Date();
    const currentMonthPaid = entries.some((entry) => {
      const status = `${entry.payment?.status || ""}`.toLowerCase();
      return (
        status === "completed" &&
        entry.date.getFullYear() === now.getFullYear() &&
        entry.date.getMonth() === now.getMonth()
      );
    });

    const lastCompleted = entries.find(
      (entry) => `${entry.payment?.status || ""}`.toLowerCase() === "completed"
    );
    const lastEntry = lastCompleted || entries[0] || null;

    return {
      currentMonthPaid,
      lastPayment: lastEntry?.payment || null,
      lastPaymentDate: lastEntry?.date || null,
    };
  }, [paymentState.data]);

  const maintenanceMetrics = useMemo(() => {
    const entries = (Array.isArray(maintenanceState.data) ? maintenanceState.data : [])
      .map((request) => ({
        request,
        date: parseTenantDate(request?.updated_at) || parseTenantDate(request?.created_at),
      }))
      .sort((a, b) => {
        const aTime = a.date ? a.date.getTime() : 0;
        const bTime = b.date ? b.date.getTime() : 0;
        return bTime - aTime;
      });

    const openCount = entries.filter((entry) => {
      const status = `${entry.request?.status || ""}`.toLowerCase();
      return !TENANT_CLOSED_REQUEST_STATUSES.has(status);
    }).length;

    return {
      openCount,
      mostRecent: entries[0]?.request || null,
    };
  }, [maintenanceState.data]);

  const unreadMessageCount = useMemo(
    () =>
      (Array.isArray(messageState.data) ? messageState.data : []).filter(
        (message) => message?.is_read === false
      ).length,
    [messageState.data]
  );

  const nextDueDate = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 1);
  }, []);

  const dueAmount = hasLease
    ? formatTenantCurrency(lease?.monthly_rent)
    : paymentMetrics.lastPayment
      ? formatTenantCurrency(paymentMetrics.lastPayment.amount)
      : "-";
  const leaseStatus = `${lease?.status || ""}`.toLowerCase() === "active" ? "Active" : "Expired";
  const buttonSx = {
    mt: 2,
    textTransform: "none",
    fontWeight: 600,
    borderRadius: 1.25,
    px: 1.8,
    backgroundColor: accentColor,
    "&:hover": {
      backgroundColor: isFS ? activeProduct.hover : activeProduct.hover,
    },
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
        Quick overview of your lease, payments, maintenance, and messages.
      </Typography>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={TENANT_CARD_SX}>
            <CardContent sx={{ p: 2.2 }}>
              <Typography sx={{ color: "text.primary", fontWeight: 700, mb: 1.6 }}>Lease Summary</Typography>
              {loading ? (
                <TenantCardSkeleton />
              ) : leaseState.error ? (
                <Typography sx={{ color: "text.secondary", fontSize: 14 }}>Unable to load.</Typography>
              ) : !hasLease ? (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 0.8 }}>
                  <Typography sx={{ color: "text.primary", fontWeight: 600, fontSize: 15 }}>
                    No active lease found.
                  </Typography>
                  <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
                    Contact your property manager if this appears incorrect.
                  </Typography>
                </Box>
              ) : (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 0.95 }}>
                  <TenantSummaryRow label="Property" value={lease.property_name || "Property"} />
                  <TenantSummaryRow label="Unit" value={lease.unit_number ? `Unit ${lease.unit_number}` : "-"} />
                  <TenantSummaryRow label="Status" value={leaseStatus} />
                  <TenantSummaryRow
                    label="Lease Term"
                    value={`${formatTenantDate(lease.start_date)} - ${formatTenantDate(lease.end_date)}`}
                  />
                  <TenantSummaryRow label="Monthly Rent" value={formatTenantCurrency(lease.monthly_rent)} />
                </Box>
              )}
              <Button variant="contained" sx={buttonSx} onClick={() => navigate("/my-lease")}>
                View Lease
              </Button>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={TENANT_CARD_SX}>
            <CardContent sx={{ p: 2.2 }}>
              <Typography sx={{ color: "text.primary", fontWeight: 700, mb: 1.6 }}>Payment Status</Typography>
              {loading ? (
                <TenantCardSkeleton />
              ) : paymentState.error ? (
                <Typography sx={{ color: "text.secondary", fontSize: 14 }}>Unable to load.</Typography>
              ) : (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.7 }}>
                    {paymentMetrics.currentMonthPaid ? (
                      <CheckCircleRoundedIcon sx={{ color: status.success.color, fontSize: 18 }} />
                    ) : (
                      <WarningAmberRoundedIcon sx={{ color: status.warning.color, fontSize: 18 }} />
                    )}
                    <Typography sx={{ color: "text.primary", fontSize: 13 }}>
                      {paymentMetrics.currentMonthPaid ? "Current month paid" : "Current month not paid"}
                    </Typography>
                  </Box>
                  <TenantSummaryRow label="Next Due Date" value={formatTenantDate(nextDueDate)} />
                  <TenantSummaryRow label="Amount Due" value={dueAmount} />
                  <TenantSummaryRow
                    label="Last Payment"
                    value={
                      paymentMetrics.lastPayment
                        ? `${formatTenantDate(paymentMetrics.lastPaymentDate)} (${formatTenantCurrency(
                            paymentMetrics.lastPayment.amount
                          )})`
                        : "No payment history"
                    }
                  />
                </Box>
              )}
              <Button variant="contained" sx={buttonSx} onClick={() => navigate("/pay-rent")}>
                Pay Rent
              </Button>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={TENANT_CARD_SX}>
            <CardContent sx={{ p: 2.2 }}>
              <Typography sx={{ color: "text.primary", fontWeight: 700, mb: 1.6 }}>
                Maintenance Requests
              </Typography>
              {loading ? (
                <TenantCardSkeleton />
              ) : maintenanceState.error ? (
                <Typography sx={{ color: "text.secondary", fontSize: 14 }}>Unable to load.</Typography>
              ) : (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 0.95 }}>
                  <TenantSummaryRow label="Open Requests" value={`${maintenanceMetrics.openCount}`} />
                  <TenantSummaryRow
                    label="Most Recent"
                    value={maintenanceMetrics.mostRecent?.title || "No requests submitted yet"}
                  />
                  <TenantSummaryRow
                    label="Latest Status"
                    value={toTenantTitle(maintenanceMetrics.mostRecent?.status || "not available")}
                  />
                </Box>
              )}
              <Button variant="contained" sx={buttonSx} onClick={() => navigate("/maintenance")}>
                View Requests
              </Button>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 6 }}>
          <Card sx={TENANT_CARD_SX}>
            <CardContent sx={{ p: 2.2 }}>
              <Typography sx={{ color: "text.primary", fontWeight: 700, mb: 1.6 }}>Messages</Typography>
              {loading ? (
                <TenantCardSkeleton />
              ) : messageState.error ? (
                <Typography sx={{ color: "text.secondary", fontSize: 14 }}>Unable to load.</Typography>
              ) : (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 0.95 }}>
                  <TenantSummaryRow label="Unread Messages" value={`${unreadMessageCount}`} />
                  <Typography sx={{ color: unreadMessageCount > 0 ? "text.primary" : "text.secondary", fontSize: 13 }}>
                    {unreadMessageCount > 0
                      ? "You have unread messages."
                      : "You are all caught up."}
                  </Typography>
                </Box>
              )}
              <Button variant="contained" sx={buttonSx} onClick={() => navigate("/messages")}>
                View Messages
              </Button>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}

const getPriorityMeta = (p) => {
  const key = (p || "medium").toLowerCase();
  const map = {
    urgent: { key: "urgent", label: "URGENT", color: priority.urgent.color, bar: priority.urgent.bar },
    high: { key: "high", label: "HIGH", color: priority.high.color, bar: priority.high.bar },
    medium: { key: "medium", label: "MED", color: priority.medium.color, bar: priority.medium.bar },
    low: { key: "low", label: "LOW", color: priority.low.color, bar: priority.low.bar },
  };
  return map[key] || map.medium;
};

function Dashboard({ agentFeedConfig = PM_AGENT_FEED_CONFIG } = {}) {
  const { mode } = useThemeMode();
  const { isFS, isLandlord, isTenant, role, user, organization, loading: userLoading } = useUser();
  const navigate = useNavigate();
  const isLight = mode === "light";
  const neutralTokens = getNeutral(mode);
  const activeProduct = isFS ? product.sp : product.pm;
  const fsAccent = activeProduct.hex;
  const dashboardTextColor = isLight ? neutral.light.textPrimary : neutral.dark.textPrimary;
  const dashboardMutedTextColor = neutralTokens.textTertiary;
  const dashboardTokens = useMemo(() => getDashboardTokenValues(mode, isFS), [mode, isFS]);
  const agentColorPresets = useMemo(() => getAgentColorPresets(neutralTokens, fsAccent), [neutralTokens, fsAccent]);
  const agentLibrary = useMemo(() => getAgentLibraryForVertical(isFS), [isFS]);
  const dashboardConfig = useMemo(() => {
    const normalized = normalizeAgentConfig(agentFeedConfig);
    if (!isFS) {
      return normalized;
    }

    return {
      ...normalized,
      agentTypes: normalized.agentTypes.map((agentType) => {
        if (agentType.code === "CMP") {
          return {
            ...agentType,
            label: "Job Scheduling",
            summary: "Optimize scheduling and dispatch operations",
          };
        }

        if (agentType.code === "COL") {
          return {
            ...agentType,
            label: "Customer Follow-up",
            summary: "Track customer communications and follow-ups",
          };
        }

        return agentType;
      }),
    };
  }, [agentFeedConfig, isFS]);
  const displayConfig = useMemo(() => buildAgentDisplayConfig(dashboardConfig, isFS), [dashboardConfig, isFS]);
  const commandInputRef = useRef(null);
  const commandCenterKeyHandlerRef = useRef(false);
  const quickActions = isFS ? FS_QUICK_ACTIONS : PM_QUICK_ACTIONS;
  const suggestions = isFS ? FS_SUGGESTIONS : PM_SUGGESTIONS;

  const [tasks, setTasks] = useState([]);
  const [summary, setSummary] = useState({
    pending: 0,
    awaiting_input: 0,
    completed_today: 0,
    total_active: 0,
    by_skill: {},
  });
  const [messages] = useState(initialMessages);
  const [taskLoading, setTaskLoading] = useState(true);
  const [taskPage, setTaskPage] = useState(1);
  const [taskTotalCount, setTaskTotalCount] = useState(0);
  const [hasMoreTasks, setHasMoreTasks] = useState(false);
  const [isLoadingMoreTasks, setIsLoadingMoreTasks] = useState(false);
  const [runAllLoading, setRunAllLoading] = useState(false);
  const [taskFilter, setTaskFilter] = useState("all");
  const [taskSort, setTaskSort] = useState("priority");
  const [selectedTaskIndex, setSelectedTaskIndex] = useState(0);
  const [rowBusy, setRowBusy] = useState({});
  const [expandedTasks, setExpandedTasks] = useState({});
  const [resolvingTaskId, setResolvingTaskId] = useState(null);
  const [dismissingTaskId, setDismissingTaskId] = useState(null);
  const [toastMessage, setToastMessage] = useState("");
  const [agentProfiles, setAgentProfiles] = useState([]);
  const [profilesLoading, setProfilesLoading] = useState(true);
  const [channelScan, setChannelScan] = useState({});
  const [channelBusy, setChannelBusy] = useState({});
  const [chatInput, setChatInput] = useState("");
  const [chatThinking, setChatThinking] = useState(false);
  const [agentDialogOpen, setAgentDialogOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState(null);
  const [agentForm, setAgentForm] = useState({
    name: "",
    channel: "collections",
    icon_color: fsAccent,
    description: "",
    scan_interval: "1hour",
    ai_enhanced: false,
    skills: [],
  });
  const [agentFormError, setAgentFormError] = useState("");
  const [skillsLibrary, setSkillsLibrary] = useState([]);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [agentSaving, setAgentSaving] = useState(false);
  const [agentDeleting, setAgentDeleting] = useState(false);
  const [aiBudgetExceeded, setAiBudgetExceeded] = useState(false);
  const [showAiBudgetPrompt, setShowAiBudgetPrompt] = useState(true);
  const selectedChannelSkillMap = useMemo(() => {
    const normalizedChannel = normalizeAgentChannelValue(agentForm.channel);
    const mappedSkills = CHANNEL_SKILL_MAP[normalizedChannel];
    return Array.isArray(mappedSkills) ? new Set(mappedSkills) : null;
  }, [agentForm.channel]);
  const filteredSkillsLibrary = useMemo(() => {
    if (!Array.isArray(skillsLibrary)) {
      return [];
    }
    if (!selectedChannelSkillMap) {
      return skillsLibrary;
    }
    return skillsLibrary.filter((skill) => {
      const skillKey = getSkillKey(skill);
      return Boolean(skillKey) && selectedChannelSkillMap.has(skillKey);
    });
  }, [skillsLibrary, selectedChannelSkillMap]);
  const skillsChannelIconHints = useMemo(() => {
    const map = {};
    if (!Array.isArray(skillsLibrary)) {
      return map;
    }

    for (const skill of skillsLibrary) {
      const channels = Array.isArray(skill?.channels) ? skill.channels : [];
      for (const channel of channels) {
        const rawChannel = typeof channel === "string" ? channel : `${channel?.value || ""}`;
        if (!rawChannel) {
          continue;
        }

        const normalizedChannel = normalizeAgentChannelValue(rawChannel);
        if (!normalizedChannel) {
          continue;
        }

        const iconHint = `${typeof channel === "object" ? channel?.icon || "" : ""}`.trim();
        if (iconHint) {
          map[normalizedChannel] = iconHint;
        }
      }
    }

    return map;
  }, [skillsLibrary]);
  const CHAT_ERROR_MESSAGE = "Sorry, I couldn't process that command. Please try again.";
  const [relativeNow, setRelativeNow] = useState(Date.now());
  const hasLoadedDashboardRef = useRef(false);
  const dashboardLoadInFlightRef = useRef(false);
  const taskLoadInFlightRef = useRef(false);
  const taskLoadMoreInFlightRef = useRef(false);
  const buildAgentFormState = useCallback(
    (profile) => {
      const normalizedChannel = normalizeAgentChannelValue(profile?.channel);
      const fallbackCode = CHANNEL_VALUE_TO_CODE[normalizedChannel] || "ACC";
      const fallbackColor = agentLibrary[fallbackCode]?.color || fsAccent;
      return {
        name: `${profile?.name || ""}`,
        channel: normalizedChannel,
        icon_color: profile?.icon_color || fallbackColor,
        description: `${profile?.description || ""}`,
        scan_interval: profile?.scan_interval || "1hour",
        ai_enhanced: Boolean(profile?.ai_enhanced),
        skills: normalizeProfileSkills(profile?.skills),
      };
    },
    [fsAccent]
  );
  const activeAgentChannels = useMemo(
    () => {
      const sortOrder = AGENT_CHANNEL_OPTIONS.reduce((acc, option, index) => {
        acc[option.value] = index;
        return acc;
      }, {});

      const sortedProfiles = [...(Array.isArray(agentProfiles) ? agentProfiles : [])].sort((a, b) => {
        const aChannel = normalizeDashboardChannelValue(a?.channel);
        const bChannel = normalizeDashboardChannelValue(b?.channel);
        const aOrder = sortOrder[aChannel] ?? AGENT_CHANNEL_OPTIONS.length;
        const bOrder = sortOrder[bChannel] ?? AGENT_CHANNEL_OPTIONS.length;
        if (aOrder !== bOrder) {
          return aOrder - bOrder;
        }
        return `${a?.name || ""}`.localeCompare(`${b?.name || ""}`);
      });

      return sortedProfiles.map((profile) => {
        const channelValue = normalizeDashboardChannelValue(profile?.channel);
        const resolvedCode =
          CHANNEL_VALUE_TO_CODE[channelValue] ||
          resolveAgentType(profile?.name, channelValue, displayConfig);
        const code = normalizeDashboardChannelCode(resolvedCode);
        const channelIconHint = profile?.icon || skillsChannelIconHints[channelValue];
        const base = agentLibrary[code] || agentLibrary.ACC;
        const icon = resolveDashboardChannelIcon(channelValue, code, channelIconHint);
        return {
          id: profile?.id,
          code,
          channelValue,
          label: profile?.name || getAgentChannelLabel(channelValue),
          icon,
          color: AGENT_CHANNEL_COLORS[channelValue] || profile?.icon_color || base.color || AGENT_CHANNEL_ICON_DEFAULT,
          summary: profile?.description || base.summary || "Operational agent channel.",
          is_active: Boolean(profile?.is_active),
          ai_enhanced: Boolean(profile?.ai_enhanced),
          is_default: Boolean(profile?.is_default),
          lastScanAt: getProfileLastScan(profile),
          profile,
        };
      });
    },
    [agentProfiles, displayConfig, fsAccent, skillsChannelIconHints]
  );

  const commandCenterTabs = useMemo(() => {
    const baseTabs = [
      { key: "all", label: "All" },
    ];

    if (profilesLoading || !Array.isArray(activeAgentChannels) || activeAgentChannels.length === 0) {
      return baseTabs;
    }

    const codeCounts = activeAgentChannels.reduce((counts, channel) => {
      const code = `${channel?.code || "custom"}`.toUpperCase();
      counts[code] = (counts[code] || 0) + 1;
      return counts;
    }, {});

    return [
      ...baseTabs,
      ...activeAgentChannels.map((channel, index) => {
        const code = `${channel?.code || "custom"}`.toUpperCase();
        const hasDuplicateCode = codeCounts[code] > 1;
        const hasId = channel?.id !== null && channel?.id !== undefined;
        return {
          key: hasDuplicateCode ? (hasId ? `${channel.id}` : `${code}-${index}`) : code,
          label: channel?.label || code,
          code,
          channelId: channel?.id,
          source: channel,
        };
      }),
    ];
  }, [activeAgentChannels, profilesLoading]);

  const getTaskAgentChannel = useCallback((entry) => {
    if (!entry || entry.isChat) {
      return null;
    }

    const taskCode = normalizeDashboardChannelCode(entry?.agentType);
    const candidateChannels = activeAgentChannels.filter((channel) => normalizeDashboardChannelCode(channel?.code) === taskCode);
    if (!candidateChannels.length) {
      return null;
    }

    const taskProfileId = resolveTaskProfileId(entry);
    if (taskProfileId !== null && taskProfileId !== undefined && `${taskProfileId}` !== "") {
      const channelByProfile = candidateChannels.find((channel) => `${channel?.id}` === `${taskProfileId}`);
      if (channelByProfile) {
        return channelByProfile;
      }
    }

    return candidateChannels[0];
  }, [activeAgentChannels]);

  useEffect(() => {
    if (document.getElementById("onyx-dashboard-fonts")) {
      return;
    }
    const link = document.createElement("link");
    link.id = "onyx-dashboard-fonts";
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600;700&display=swap";
    document.head.appendChild(link);
  }, []);

  useEffect(() => {
    let active = true;

    const loadAiBudgetState = async () => {
      if (!isLandlord) {
        return;
      }

      const explicitExceeded = Boolean(
        organization?.ai_token_budget_exceeded ??
        organization?.ai_budget_exceeded ??
        organization?.token_budget_exceeded ??
        user?.ai_token_budget_exceeded ??
        user?.ai_budget_exceeded ??
        false
      );
      if (explicitExceeded) {
        if (active) setAiBudgetExceeded(true);
        return;
      }

      const configuredBudget = Number(
        organization?.ai_token_budget ??
        organization?.ai_token_monthly_budget ??
        user?.ai_token_budget ??
        user?.ai_token_monthly_budget
      );
      if (!Number.isFinite(configuredBudget) || configuredBudget <= 0) {
        if (active) setAiBudgetExceeded(false);
        return;
      }

      try {
        const response = await getAIUsageSummary();
        const monthTokens = Number(response?.data?.current_month?.total_tokens || 0);
        if (active) {
          setAiBudgetExceeded(monthTokens >= configuredBudget);
        }
      } catch {
        if (active) setAiBudgetExceeded(false);
      }
    };

    void loadAiBudgetState();
    return () => {
      active = false;
    };
  }, [
    organization?.ai_budget_exceeded,
    organization?.ai_token_budget,
    organization?.ai_token_budget_exceeded,
    organization?.ai_token_monthly_budget,
    organization?.token_budget_exceeded,
    user?.ai_budget_exceeded,
    user?.ai_token_budget,
    user?.ai_token_budget_exceeded,
    isLandlord,
    user?.ai_token_monthly_budget,
  ]);

  useEffect(() => {
    if (aiBudgetExceeded) {
      setShowAiBudgetPrompt(true);
    }
  }, [aiBudgetExceeded]);

  const normalizeTask = useCallback(
    (task) => {
      const normalizedStatus = normalizeTaskStatus(task?.status);
      const taskChannelCodeFromPayload = task?.task_channel_code || "";
      const taskChannelValueFromPayload = normalizeAgentChannelValue(
        task?.task_channel_value || task?.channel || ""
      );
      const taskChannelValueFromName = normalizeAgentChannelValue(task?.skill_type || "");
      const channel = taskChannelValueFromPayload || taskChannelValueFromName;
      const agentType = resolveAgentType(
        task?.skill_name,
        channel,
        displayConfig
      );
      const normalizedAgentType = normalizeDashboardChannelCode(agentType);
      const taskChannelValue = resolveDashboardChannelValue(
        taskChannelValueFromPayload || taskChannelValueFromName || "",
        taskChannelCodeFromPayload
      );
      const taskChannelCode =
        taskChannelCodeFromPayload ||
        CHANNEL_VALUE_TO_CODE[taskChannelValue] ||
        null;
      const base = agentLibrary[agentType] || agentLibrary.ACC;
      const suggestedActions = Array.isArray(task?.suggested_actions) ? task.suggested_actions : [];
      const actionMessage = toSafeTaskText(
        task?.result?.result?.message ?? task?.result?.message ?? task?.result?.action,
        "No action text yet."
      );
      const actionTaken = normalizedStatus === "dismissed"
        ? "Dismissed"
        : normalizedStatus === "completed"
          ? "Ran"
          : actionMessage;

      return {
        ...task,
        id: task?.id ?? `${Math.random()}`,
        status: normalizedStatus,
        agentType: normalizedAgentType,
        taskChannelValue,
        taskChannelCode,
        channel,
        agentProfileId: resolveTaskProfileId(task),
        priority: `${task?.priority || "medium"}`.toLowerCase(),
        summary: toSafeTaskText(task?.title ?? task?.description, "Untitled task"),
        details: toSafeTaskText(task?.description ?? task?.input_prompt, "No details yet."),
        metadata: task?.metadata || task?.meta || task?.task_metadata,
        suggestedActions,
        suggestion: toSafeTaskText(
          task?.result?.suggestion ?? task?.proposed_action?.title,
          "Review this item and take the recommended action."
        ),
        actionTaken,
        createdAt: task?.created_at || task?.updated_at || new Date().toISOString(),
        updatedAt: task?.updated_at || task?.created_at || new Date().toISOString(),
        icon: base.icon,
      };
    },
    [displayConfig]
  );

  const loadTasks = useCallback(
    async ({ page = 1, append = false, includeSummary = true } = {}) => {
      if (append) {
        if (taskLoadMoreInFlightRef.current) return;
        taskLoadMoreInFlightRef.current = true;
        setIsLoadingMoreTasks(true);
      } else {
        if (taskLoadInFlightRef.current) return;
        taskLoadInFlightRef.current = true;
        setTaskLoading(true);
      }

      try {
        const requestParams = {
          page,
          page_size: TASK_FEED_PAGE_SIZE,
        };

        const responses = includeSummary
          ? await Promise.all([getAgentTasks(requestParams), getAgentTaskSummary()])
          : await Promise.all([getAgentTasks(requestParams)]);

        const taskResponse = responses[0];
        const summaryResponse = includeSummary ? responses[1] : null;
        const taskPayload = taskResponse?.data || {};
        const loaded = parseList(taskPayload).map(normalizeTask);
        const nextTotal = Number(taskPayload.count);
        const taskTotal = Number.isFinite(nextTotal) ? nextTotal : loaded.length;
        const nextHasMore = Boolean(taskPayload.next);

        setTasks((previous) => {
          const chatEntries = (Array.isArray(previous) ? previous : []).filter((task) => task?.isChat);
          if (append) {
            const nonChatTasks = (Array.isArray(previous) ? previous : []).filter((task) => !task?.isChat);
            return [...chatEntries, ...nonChatTasks, ...loaded];
          }
          return [...chatEntries, ...loaded];
        });

        setTaskPage(page);
        setTaskTotalCount(taskTotal);
        setHasMoreTasks(nextHasMore);

        if (includeSummary) {
          const currentSummary = summaryResponse?.data || {};
          setSummary({
            pending: Number(currentSummary.pending || 0),
            awaiting_input: Number(currentSummary.awaiting_input || 0),
            completed_today: Number(currentSummary.completed_today || 0),
            total_active: Number(currentSummary.total_active || 0),
            by_skill: currentSummary.by_skill || {},
          });
        }
      } catch (error) {
        console.error("Failed to load tasks", error);
        if (!append) {
          setTasks((previous) => (Array.isArray(previous) ? previous.filter((task) => task?.isChat) : []));
        }
      } finally {
        if (append) {
          taskLoadMoreInFlightRef.current = false;
          setIsLoadingMoreTasks(false);
        } else {
          taskLoadInFlightRef.current = false;
          setTaskLoading(false);
        }
      }
    },
    [normalizeTask]
  );

  const loadMoreTasks = useCallback(async () => {
    if (!hasMoreTasks || isLoadingMoreTasks || !isLandlord) return;

    const nextPage = taskPage + 1;
    await loadTasks({
      page: nextPage,
      append: true,
      includeSummary: false,
    });
  }, [hasMoreTasks, isLoadingMoreTasks, isLandlord, taskPage, loadTasks]);

  const loadAgentProfiles = useCallback(async () => {
    setProfilesLoading(true);
    try {
      const response = await getAgentProfiles();
      setAgentProfiles(parseList(response?.data));
    } catch (error) {
      console.error("Failed to load agent profiles", error);
      setToastMessage("Failed to load agent profiles.");
      setAgentProfiles([]);
    } finally {
      setProfilesLoading(false);
    }
  }, []);

  const loadDashboardData = useCallback(async () => {
    if (!isLandlord || hasLoadedDashboardRef.current || dashboardLoadInFlightRef.current) {
      return;
    }

    dashboardLoadInFlightRef.current = true;
    setTaskLoading(true);
    setProfilesLoading(true);

    try {
      const [taskResponse, summaryResponse, profilesResponse] = await Promise.all([
        getAgentTasks({
          page: 1,
          page_size: TASK_FEED_PAGE_SIZE,
        }),
        getAgentTaskSummary(),
        getAgentProfiles(),
      ]);

      const taskPayload = taskResponse?.data || {};
      const normalizedLoaded = parseList(taskPayload).map(normalizeTask);
      const nextTotal = Number(taskPayload.count);
      const taskTotal = Number.isFinite(nextTotal) ? nextTotal : normalizedLoaded.length;

      setTasks(normalizedLoaded);
      setTaskPage(1);
      setTaskTotalCount(taskTotal);
      setHasMoreTasks(Boolean(taskPayload.next));

      const nextSummary = summaryResponse?.data || {};
      setSummary({
        pending: Number(nextSummary.pending || 0),
        awaiting_input: Number(nextSummary.awaiting_input || 0),
        completed_today: Number(nextSummary.completed_today || 0),
        total_active: Number(nextSummary.total_active || 0),
        by_skill: nextSummary.by_skill || {},
      });

      setAgentProfiles(parseList(profilesResponse?.data));
      hasLoadedDashboardRef.current = true;
    } catch (error) {
      console.error("Failed to load dashboard data", error);
      setTaskTotalCount(0);
      setTasks([]);
      setSummary({
        pending: 0,
        awaiting_input: 0,
        completed_today: 0,
        total_active: 0,
        by_skill: {},
      });
      setAgentProfiles([]);
    } finally {
      dashboardLoadInFlightRef.current = false;
      setTaskLoading(false);
      setProfilesLoading(false);
    }
  }, [isLandlord, normalizeTask]);

  useEffect(() => {
    if (!isLandlord) return;
    void loadDashboardData();
  }, [isLandlord, loadDashboardData]);

  useEffect(() => {
    if (!isLandlord) return;
    const timer = setInterval(() => loadTasks(), 30000);
    return () => clearInterval(timer);
  }, [isLandlord, loadTasks]);

  useEffect(() => {
    if (!isLandlord) return;
    const onUpdated = () => loadTasks();
    window.addEventListener("onyx-tasks-updated", onUpdated);
    return () => window.removeEventListener("onyx-tasks-updated", onUpdated);
  }, [isLandlord, loadTasks]);

  useEffect(() => {
    const timer = setInterval(() => {
      setRelativeNow(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!agentDialogOpen) {
      return;
    }
    let cancelled = false;
    const fetchSkills = async () => {
      setSkillsLoading(true);
      try {
        const response = await getSkillsLibrary();
        if (!cancelled) {
          setSkillsLibrary(parseList(response?.data));
        }
      } catch (error) {
        console.error("Failed to load skills library", error);
        if (!cancelled) {
          setSkillsLibrary([]);
          setToastMessage("Failed to load skills library.");
        }
      } finally {
        if (!cancelled) {
          setSkillsLoading(false);
        }
      }
    };
    fetchSkills();
    return () => {
      cancelled = true;
    };
  }, [agentDialogOpen]);

  const setBusy = (id, busy) => {
    setRowBusy((previous) => {
      if (busy) {
        return { ...previous, [id]: true };
      }
      const next = { ...previous };
      delete next[id];
      return next;
    });
  };

  const markTaskDoneLocal = (taskId, actionText) => {
    setTasks((prev) =>
      prev.map((task) =>
        task.id !== taskId
          ? task
          : {
              ...task,
              status: "completed",
              actionTaken: actionText,
              updatedAt: new Date().toISOString(),
            }
      )
    );
  };

  const markTaskDismissedLocal = (taskId) => {
    setDismissingTaskId(taskId);
    setTimeout(() => {
      setTasks((prev) =>
        prev.map((task) =>
          task.id !== taskId
            ? task
            : { ...task, status: "dismissed", updatedAt: new Date().toISOString() }
        )
      );
      setDismissingTaskId(null);
    }, 450);
  };

  const executeSuggestedAction = async (task, actionIndex) => {
    if (!task?.id) return;
    setBusy(task.id, true);
    setExpandedTasks((prev) => ({ ...prev, [task.id]: false }));
    setResolvingTaskId(task.id);
    try {
      const response = await executeTaskAction(task.id, actionIndex);
      const actionMessage =
        response?.data?.result?.result?.message ||
        response?.data?.result?.message ||
        "Action executed.";
      markTaskDoneLocal(task.id, `? ${actionMessage}`);
      setToastMessage(`? ${actionMessage}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
      setSummary((prev) => ({
        ...prev,
        completed_today: Number(prev.completed_today || 0) + 1,
      }));
      setTasks((previous) => (Array.isArray(previous) ? previous.filter((entry) => entry.id !== task.id) : []));
      await loadTasks();
    } catch (error) {
      console.error("Failed to execute suggested action", error);
      await loadTasks();
      const detail =
        error?.response?.data?.result?.error ||
        error?.response?.data?.error ||
        "Action failed. Please try again.";
      setToastMessage(detail);
    } finally {
      setBusy(task.id, false);
      setResolvingTaskId(null);
    }
  };

  const executeFallbackPrimaryTaskAction = async (task) => {
    if (!task?.id || task.isChat) {
      return;
    }
    setBusy(task.id, true);
    setExpandedTasks((prev) => ({ ...prev, [task.id]: false }));
    setResolvingTaskId(task.id);
    try {
      let response = null;
      try {
        response = await approveAgentTask(task.id);
      } catch (approveError) {
        console.error("Failed to approve task, falling back to executeTaskAction", approveError);
        response = await executeTaskAction(task.id, 0);
      }
      const actionMessage =
        response?.data?.result?.result?.message ||
        response?.data?.result?.message ||
        response?.data?.message ||
        "Task approved.";
      markTaskDoneLocal(task.id, `? ${actionMessage}`);
      setToastMessage(`? ${actionMessage}`);
      await new Promise((resolve) => setTimeout(resolve, 500));
      setSummary((prev) => ({
        ...prev,
        completed_today: Number(prev.completed_today || 0) + 1,
      }));
      setTasks((previous) => (Array.isArray(previous) ? previous.filter((entry) => entry.id !== task.id) : []));
      await loadTasks();
    } catch (error) {
      console.error("Failed to execute task", error);
      await loadTasks();
      const detail =
        error?.response?.data?.result?.error ||
        error?.response?.data?.error ||
        "Action failed. Please try again.";
      setToastMessage(detail);
    } finally {
      setBusy(task.id, false);
      setResolvingTaskId(null);
    }
  };

  const toggleTaskExpansion = (taskId) => {
    setExpandedTasks((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const runAll = async () => {
    if (runAllLoading) return;
    setRunAllLoading(true);
    setToastMessage("");

    const enabledProfileIds = activeAgentChannels
      .filter((channel) => channel.is_active && channel.id !== null && channel.id !== undefined)
      .map((channel) => channel.id);
    if (enabledProfileIds.length === 0) {
      setToastMessage("No active agents to scan.");
      setRunAllLoading(false);
      return;
    }
    const busyMap = { ...channelBusy };
    enabledProfileIds.forEach((profileId) => {
      busyMap[profileId] = true;
    });
    setChannelBusy(busyMap);

    try {
      const response = await scanAgentTasks("all");
      const now = new Date().toISOString();
      setChannelScan((prev) => {
        const next = { ...prev };
        enabledProfileIds.forEach((profileId) => {
          next[profileId] = now;
        });
        return next;
      });
      await Promise.all([loadTasks(), loadAgentProfiles()]);
      const count = Number(response?.data?.new_tasks || 0);
      setToastMessage(`Scan complete: ${count} new task${count === 1 ? "" : "s"} found`);
    } catch (error) {
      console.error("Failed run all", error);
      setToastMessage("Scan failed. Retry in a moment.");
    } finally {
      setChannelBusy((prev) => {
        const next = { ...prev };
        enabledProfileIds.forEach((profileId) => {
          next[profileId] = false;
        });
        return next;
      });
      setRunAllLoading(false);
    }
  };

  const submitChatMessage = async (rawText = "") => {
    const messageText = `${rawText || chatInput}`.trim();
    if (!messageText || chatThinking) {
      return;
    }

    const chatEntryId = `chat-${Date.now()}`;
    const createdAt = new Date().toISOString();

    setTasks((previous) => [
      {
        id: chatEntryId,
        title: messageText,
        summary: messageText,
        channel: "chat",
        priority: "medium",
        status: "thinking",
        created_at: createdAt,
        createdAt,
        updated_at: createdAt,
        updatedAt: createdAt,
        isChat: true,
        content: "",
        details: "",
        chatActions: [],
        toolResults: [],
      },
      ...previous,
    ]);
    setExpandedTasks((previous) => {
      const next = { ...previous };
      const chatEntryIds = new Set(
        (Array.isArray(tasks) ? tasks : [])
          .filter((task) => task?.isChat && task?.id)
          .map((task) => task.id)
      );
      chatEntryIds.forEach((taskId) => {
        delete next[taskId];
      });
      next[chatEntryId] = true;
      return next;
    });
    setChatInput("");
    setChatThinking(true);

    try {
      const response = await sendAgentChat(messageText);
      const assistantText =
        response?.data?.message ||
        response?.data?.response ||
        CHAT_ERROR_MESSAGE;
      const toolResults = Array.isArray(response?.data?.tool_results) ? response.data.tool_results : [];
      const toolLines = toolResults.map((result) => formatToolResultLine(result)).filter(Boolean);
      const responseText = toSafeTaskText(assistantText, toolLines.join("\n") || CHAT_ERROR_MESSAGE);
      const chatActions = extractChatFeedActions(toolResults);
      const updatedAt = new Date().toISOString();

      setTasks((previous) =>
        previous.map((task) =>
          task.id !== chatEntryId
            ? task
            : {
                ...task,
                status: "completed",
                content: responseText,
                details: responseText,
                chatActions,
                toolResults,
                updated_at: updatedAt,
                updatedAt,
              }
        )
      );

      if (toolResults.length > 0 || chatActions.length > 0) {
        await loadTasks();
      }
    } catch (error) {
      console.error("Failed to send agent chat", error);
      const failureText = error?.response?.data?.detail || CHAT_ERROR_MESSAGE;
      const updatedAt = new Date().toISOString();
      setTasks((previous) =>
        previous.map((task) =>
          task.id !== chatEntryId
            ? task
            : {
                ...task,
                status: "completed",
                content: failureText,
                details: failureText,
                chatActions: [],
                toolResults: [],
                updated_at: updatedAt,
                updatedAt,
              }
        )
      );
    } finally {
      setChatThinking(false);
    }
  };

  const onSuggestion = (text) => {
    const normalized = `${text || ""}`.trim();
    if (!normalized) {
      return;
    }
    if (normalized.toLowerCase() === "scan all agents") {
      runAll();
      return;
    }
    setChatInput(normalized);
    submitChatMessage(normalized);
  };

  const executeChatFeedAction = async (entry, action, actionIndex) => {
    if (!entry?.id || !action) {
      return;
    }

    const busyKey = `${entry.id}-chat-action-${actionIndex}`;
    setBusy(busyKey, true);
    try {
      if (action.type === "task-action") {
        const response = await executeTaskAction(action.taskId, action.actionIndex);
        const actionMessage =
          response?.data?.result?.result?.message ||
          response?.data?.result?.message ||
          "Action executed.";
        setToastMessage(`? ${actionMessage}`);
        await loadTasks();
        return;
      }

      if (action.type === "chat-prompt") {
        await submitChatMessage(action.prompt);
        return;
      }

      setToastMessage("Action is not supported.");
    } catch (error) {
      console.error("Failed to execute chat action", error);
      const detail =
        error?.response?.data?.result?.error ||
        error?.response?.data?.error ||
        error?.response?.data?.detail ||
        "Action failed. Please try again.";
      setToastMessage(detail);
    } finally {
      setBusy(busyKey, false);
    }
  };

  const openCreateAgentDialog = () => {
    setEditingAgent(null);
    setAgentForm({
      name: "",
      channel: "collections",
      icon_color: AGENT_CHANNEL_COLORS.collections,
      description: "",
      scan_interval: "1hour",
      ai_enhanced: false,
      skills: [],
    });
    setAgentFormError("");
    setAgentDialogOpen(true);
  };

  const openEditAgentDialog = (profile) => {
    if (!profile) {
      return;
    }
    setEditingAgent(profile);
    setAgentForm(buildAgentFormState(profile));
    setAgentFormError("");
    setAgentDialogOpen(true);
  };

  const closeAgentDialog = () => {
    if (agentSaving || agentDeleting) {
      return;
    }
    setAgentDialogOpen(false);
    setEditingAgent(null);
    setAgentFormError("");
  };

  const onToggleSkill = (skillKey, checked) => {
    setAgentForm((previous) => {
      const current = Array.isArray(previous.skills) ? previous.skills : [];
      if (checked) {
        if (current.includes(skillKey)) {
          return previous;
        }
        return { ...previous, skills: [...current, skillKey] };
      }
      return { ...previous, skills: current.filter((item) => item !== skillKey) };
    });
  };

  const onAgentChannelChange = (event) => {
    const nextChannel = normalizeAgentChannelValue(event.target.value);
    const allowedSkills = CHANNEL_SKILL_MAP[nextChannel];
    const defaults = Array.isArray(CHANNEL_DEFAULT_SKILLS[nextChannel])
      ? CHANNEL_DEFAULT_SKILLS[nextChannel]
      : [];
    const nextColor = AGENT_CHANNEL_COLORS[nextChannel] || AGENT_CHANNEL_COLORS.collections;

    setAgentForm((previous) => {
      const current = Array.isArray(previous.skills) ? previous.skills : [];
      const filteredCurrent = Array.isArray(allowedSkills)
        ? current.filter((skill) => allowedSkills.includes(skill))
        : current;
      let nextSkills = filteredCurrent;
      if (!editingAgent) {
        nextSkills = Array.isArray(allowedSkills)
          ? defaults.filter((skill) => allowedSkills.includes(skill))
          : defaults;
      }

      return {
        ...previous,
        channel: nextChannel,
        icon_color: editingAgent ? (previous.icon_color || nextColor) : nextColor,
        skills: normalizeProfileSkills(nextSkills),
      };
    });
  };

  const handleSaveAgent = async () => {
    const isSystemAgent = Boolean(editingAgent?.is_default);
    const name = `${agentForm.name || ""}`.trim();
    if (!isSystemAgent && !name) {
      setAgentFormError("Agent name is required.");
      return;
    }
    setAgentSaving(true);
    setAgentFormError("");
    const payload = isSystemAgent
      ? {
          ai_enhanced: Boolean(agentForm.ai_enhanced),
          skills: Array.isArray(agentForm.skills) ? agentForm.skills : [],
        }
      : {
          name,
          channel: normalizeAgentChannelValue(agentForm.channel),
          icon_color: agentForm.icon_color,
          description: `${agentForm.description || ""}`.trim(),
          scan_interval: `${agentForm.scan_interval || "1hour"}`.trim() || "1hour",
          ai_enhanced: Boolean(agentForm.ai_enhanced),
          skills: Array.isArray(agentForm.skills) ? agentForm.skills : [],
        };

    try {
      if (editingAgent?.id) {
        await updateAgentProfile(editingAgent.id, payload);
      } else {
        await createAgentProfile(payload);
      }
      await loadAgentProfiles();
      setAgentDialogOpen(false);
      setEditingAgent(null);
      setToastMessage(editingAgent?.id ? "Agent updated." : "Agent created.");
    } catch (error) {
      console.error("Failed to save agent profile", error);
      setToastMessage("Failed to save agent.");
    } finally {
      setAgentSaving(false);
    }
  };

  const handleDeleteAgent = async () => {
    if (!editingAgent?.id) {
      return;
    }
    const confirmed = window.confirm(
      editingAgent?.is_default
        ? "This is a default agent. Deleting it will remove it and all its tasks. You can recreate it later. Continue?"
        : "Are you sure you want to delete this agent?"
    );
    if (!confirmed) {
      return;
    }
    setAgentDeleting(true);
    try {
      await deleteAgentProfile(editingAgent.id);
      await loadAgentProfiles();
      setAgentDialogOpen(false);
      setEditingAgent(null);
      setToastMessage("Agent deleted.");
    } catch (error) {
      console.error("Failed to delete agent profile", error);
      setToastMessage("Failed to delete agent.");
    } finally {
      setAgentDeleting(false);
    }
  };

  const pendingCount =
    Number(summary.pending || 0) + Number(summary.awaiting_input || 0);

  const logRows = useMemo(() => {
    const rows = normalizeTasksToLogEntries(tasks, messages, taskFilter, activeAgentChannels);
    if (taskSort === "time") {
      return rows.slice().sort((a, b) => {
        const timeA = new Date(a.createdAt || a.created_at || 0).getTime();
        const timeB = new Date(b.createdAt || b.created_at || 0).getTime();
        return timeB - timeA;
      });
    }
    return rows;
  }, [tasks, messages, taskFilter, activeAgentChannels, taskSort]);
  const taskFeedRows = useMemo(
    () => logRows.filter((entry) => entry.entryType === "agent-task"),
    [logRows]
  );
  const agentTaskRows = taskFeedRows;
  const visibleTaskCount = taskFeedRows.length;
  const taskFeedTotal = Number.isFinite(taskTotalCount) && taskTotalCount > 0 ? taskTotalCount : visibleTaskCount;
  const selectedTaskEntry = agentTaskRows[selectedTaskIndex] || null;
  const selectedTaskIsExpanded = selectedTaskEntry ? Boolean(expandedTasks[selectedTaskEntry.id]) : false;

  const canToggleTask = useCallback((entry) => {
    if (!entry) return false;
    return Boolean(entry.isChat || isPendingTaskStatus(entry.status));
  }, []);

  const getTaskActions = useCallback((entry) => {
    if (entry?.isChat) {
      return Array.isArray(entry.chatActions) ? entry.chatActions : [];
    }
    return Array.isArray(entry.suggestedActions) ? entry.suggestedActions : [];
  }, []);

  const getPrimaryTaskActionIndex = useCallback((actions) => {
    if (!Array.isArray(actions) || actions.length === 0) return -1;
    return actions.findIndex((action) => !isDismissActionLabel(action));
  }, []);

  const getDismissTaskActionIndex = useCallback((actions) => {
    if (!Array.isArray(actions)) return -1;
    const index = actions.findIndex((action) => isDismissActionLabel(action));
    if (index >= 0) return index;
    return actions.findIndex((action, actionIndex) => actionIndex > 0 && /dismiss|ignore|skip|resolve/i.test(getActionLabel(action)));
  }, []);

  const getDataChips = useCallback((entry) => {
    const chips = [];
    const pushChip = (label, value, target, emphasized = false) => {
      if (isInternalDataChipField(label)) {
        return;
      }
      const formattedLabel = formatDataChipLabel(label);
      if (!formattedLabel || `${value ?? ""}` === "") {
        return;
      }
      chips.push({
        label: formattedLabel,
        value: `${value}`,
        target: resolveChipTarget(target),
        emphasized,
      });
    };

    const structuredSources = [];
    if (Array.isArray(entry?.toolResults)) {
      entry.toolResults.forEach((result) => {
        const payload = result?.result || result;
        if (payload && typeof payload === "object" && !Array.isArray(payload)) {
          structuredSources.push(payload);
        }
      });
    }
    if (entry?.metadata && typeof entry.metadata === "object" && !Array.isArray(entry.metadata)) {
      structuredSources.push(entry.metadata);
    }
    if (entry?.task_metadata && typeof entry.task_metadata === "object" && !Array.isArray(entry.task_metadata)) {
      structuredSources.push(entry.task_metadata);
    }
    if (entry?.details && typeof entry.details === "object" && !Array.isArray(entry.details)) {
      structuredSources.push(entry.details);
    }

    structuredSources.forEach((source) => {
      Object.entries(source).forEach(([key, rawValue]) => {
        if (rawValue === null || rawValue === undefined) {
          return;
        }
        if (typeof rawValue === "object" && rawValue !== null && !Array.isArray(rawValue)) {
          Object.entries(rawValue).forEach(([innerKey, innerValue]) => {
            pushChip(innerKey, innerValue, innerValue?.url || innerValue?.href || innerValue?.link);
          });
          return;
        }
        pushChip(
          key,
          typeof rawValue === "object" ? JSON.stringify(rawValue) : rawValue,
          rawValue?.url || rawValue?.href || rawValue?.link,
          /amount|total|rent|balance|score|confidence|count/i.test(key)
        );
      });
    });

    return chips.slice(0, 8);
  }, []);

  const selectTaskRow = useCallback((entry, taskIndex) => {
    setSelectedTaskIndex(taskIndex);
    if (!entry || typeof taskIndex !== "number") {
      return;
    }
    if (canToggleTask(entry)) {
      toggleTaskExpansion(entry.id);
    }
  }, [canToggleTask]);

  const triggerPrimaryTaskAction = useCallback((entry) => {
    if (!entry) {
      return;
    }
    const actions = getTaskActions(entry);
    const actionIndex = getPrimaryTaskActionIndex(actions);
    if (actionIndex < 0) {
      void executeFallbackPrimaryTaskAction(entry);
      return;
    }
    if (entry.isChat) {
      const action = actions[actionIndex];
      if (action) {
        void executeChatFeedAction(entry, action, actionIndex);
      }
      return;
    }
    void executeSuggestedAction(entry, actionIndex);
  }, [
    executeChatFeedAction,
    executeFallbackPrimaryTaskAction,
    executeSuggestedAction,
    getPrimaryTaskActionIndex,
    getTaskActions,
  ]);

  const dismissTaskAction = useCallback(
    async (entry) => {
      if (!entry || !entry.id) {
        return;
      }
      try {
        await dismissAgentTask(entry.id);
        loadTasks();
      } catch (err) {
        console.error("Failed to dismiss task", err);
      }
    },
    [loadTasks]
  );

  const triggerDismissTaskAction = useCallback(async (entry) => {
    if (!entry) {
      return;
    }
    setDismissingTaskId(entry.id);
    try {
      const actions = getTaskActions(entry);
      const actionIndex = getDismissTaskActionIndex(actions);
      if (actionIndex < 0) {
        await dismissTaskAction(entry);
        return;
      }
      if (entry.isChat) {
        const action = actions[actionIndex];
        if (action) {
          await executeChatFeedAction(entry, action, actionIndex);
        }
        return;
      }
      await executeSuggestedAction(entry, actionIndex);
    } finally {
      setTimeout(() => {
        setDismissingTaskId(null);
      }, 500);
    }
  }, [dismissTaskAction, executeChatFeedAction, executeSuggestedAction, getDismissTaskActionIndex, getTaskActions]);

  useEffect(() => {
    const normalizedFilter = `${taskFilter || "all"}`.toLowerCase();
    const normalizedTabKeys = commandCenterTabs.flatMap((tab) => ([
      `${tab?.key || ""}`.toLowerCase(),
      `${normalizeDashboardChannelCode(tab?.key)}`.toLowerCase(),
    ]));
    if (!normalizedTabKeys.includes(normalizedFilter) && normalizedFilter !== "active") {
      setTaskFilter("all");
    }
  }, [commandCenterTabs, taskFilter]);

  useEffect(() => {
    setSelectedTaskIndex((previous) => {
      if (!agentTaskRows.length) {
        return 0;
      }
      if (previous < 0) {
        return 0;
      }
      if (previous > agentTaskRows.length - 1) {
        return agentTaskRows.length - 1;
      }
      return previous;
    });
  }, [agentTaskRows.length]);

  useEffect(() => {
    const onKeyDown = (event) => {
      const key = event.key;
      if (!agentTaskRows.length) {
        return;
      }
      if (document.activeElement && commandInputRef.current && document.activeElement === commandInputRef.current) {
        return;
      }

      const isForward = key === "ArrowDown" || key === "j" || key === "J";
      const isBackward = key === "ArrowUp" || key === "k" || key === "K";
      const isExecute = key.toLowerCase() === "r";
      const isDismiss = key.toLowerCase() === "d";
      const isEnter = key === "Enter";

      if (!isForward && !isBackward && !isExecute && !isDismiss && !isEnter) {
        return;
      }

      if (isForward) {
        event.preventDefault();
        const nextIndex = Math.min(selectedTaskIndex + 1, agentTaskRows.length - 1);
        setSelectedTaskIndex(nextIndex);
        const el = document.querySelector(`[data-task-index="${nextIndex}"]`);
        if (el) {
          el.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
        return;
      }

      if (isBackward) {
        event.preventDefault();
        const nextIndex = Math.max(selectedTaskIndex - 1, 0);
        setSelectedTaskIndex(nextIndex);
        const el = document.querySelector(`[data-task-index="${nextIndex}"]`);
        if (el) {
          el.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
        return;
      }

      const selectedEntry = agentTaskRows[selectedTaskIndex];
      if (!selectedEntry) {
        return;
      }
      if (isEnter) {
        event.preventDefault();
        if (canToggleTask(selectedEntry)) {
          toggleTaskExpansion(selectedEntry.id);
        }
        return;
      }

      if (isExecute) {
        if (!selectedTaskIsExpanded) {
          return;
        }
        event.preventDefault();
        if (selectedEntry.isChat || canToggleTask(selectedEntry)) {
          triggerPrimaryTaskAction(selectedEntry);
        }
        return;
      }

      if (isDismiss) {
        if (!selectedTaskIsExpanded) {
          return;
        }
        event.preventDefault();
        triggerDismissTaskAction(selectedEntry);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [agentTaskRows, selectedTaskIndex, selectedTaskIsExpanded, canToggleTask, triggerPrimaryTaskAction, triggerDismissTaskAction]);

  if (userLoading) {
    return (
      <Box
        className="dashboard-loading-state"
        sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1.2 }}
      >
        <CircularProgress size={20} sx={{ color: fsAccent }} />
        <Typography variant="body2" sx={{ color: dashboardMutedTextColor }}>
          Loading...
        </Typography>
      </Box>
    );
  }

  if (!isLandlord && (isTenant || role === "tenant")) {
    return <TenantDashboard isFS={isFS} />;
  }

  if (isLandlord && (taskLoading || profilesLoading) && !tasks.length && !agentProfiles.length) {
    return (
      <Box
        className="dashboard-loading-state"
        sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1.2 }}
      >
        <CircularProgress size={20} sx={{ color: fsAccent }} />
        <Typography variant="body2" sx={{ color: dashboardMutedTextColor }}>
          Loading...
        </Typography>
      </Box>
    );
  }

  return (
    <Box
      className={`dashboard-page${isFS ? " dashboard-page-fs" : ""}${isLight ? " dashboard-page-light" : ""}`}
      style={dashboardTokens}
      data-quick-action-count={quickActions.length}
    >
      <Box className="dashboard-command-center">
        <Box className="dashboard-command-header">
          <Box className="dashboard-command-header-top">
            <Box className="dashboard-command-title-row">
              <span className="dashboard-command-dot" />
              <Typography className="dashboard-command-heading">Command Center</Typography>
            </Box>
            <Box className="dashboard-command-pill-group">
              <Box
                className="dashboard-command-pill dashboard-command-pill-resolved"
                sx={{
                  background: Number(summary.completed_today || 0) > 0 ? "#F0FDF4" : "#F3F3F8",
                  border: Number(summary.completed_today || 0) > 0 ? "1px solid #BBF7D0" : "1px solid #E2E2EA",
                  color: Number(summary.completed_today || 0) > 0 ? "#16A34A" : "#7B7B90",
                }}
              >
                <span className="dashboard-command-pill-count">{Number(summary.completed_today || 0)}</span>
                <span className="dashboard-command-pill-label">resolved today</span>
              </Box>
              <Box
                className="dashboard-command-pill dashboard-command-pill-pending"
                sx={{
                  background: pendingCount > 0 ? "#FEF2F2" : "#F3F3F8",
                  border: pendingCount > 0 ? "1px solid #FECACA" : "1px solid #E2E2EA",
                  color: pendingCount > 0 ? "#DC2626" : "#7B7B90",
                  fontWeight: pendingCount > 0 ? 700 : 400,
                }}
              >
                <span className="dashboard-command-pill-count">{pendingCount}</span>
                <span className="dashboard-command-pill-label">pending</span>
              </Box>
              <Button
                size="small"
                className="dashboard-run-all"
                onClick={runAll}
                disabled={runAllLoading}
              >
                {runAllLoading ? "Scanning..." : "Scan all agents"}
              </Button>
            </Box>
          </Box>
          <Box className="dashboard-command-filters">
            <Box className="dashboard-filter-tabs-row">
              {commandCenterTabs.map((tab) => (
                <Button
                  key={tab.key}
                  size="small"
                  className={`dashboard-filter-chip ${taskFilter === tab.key ? "selected" : ""}`}
                  onClick={() => {
                    setTaskFilter(tab.key);
                    setSelectedTaskIndex(0);
                  }}
                >
                  {tab.label}
                </Button>
              ))}
            </Box>
            <Box className="dashboard-sort-controls">
              <button
                type="button"
                className={`dashboard-sort-btn ${taskSort === "priority" ? "active" : ""}`}
                onClick={() => setTaskSort("priority")}
                title="Sort by priority"
              >
                Priority
              </button>
              <button
                type="button"
                className={`dashboard-sort-btn ${taskSort === "time" ? "active" : ""}`}
                onClick={() => setTaskSort("time")}
                title="Sort by time"
              >
                Newest
              </button>
            </Box>
          </Box>
        </Box>
        {aiBudgetExceeded && showAiBudgetPrompt ? (
          <Box className="dashboard-budget-alert">
            <Typography component="div" sx={{ color: isFS ? fsAccent : activeProduct.hex, fontSize: "12px" }}>
              AI token budget exceeded for this month.{" "}
              <Button
                size="small"
                onClick={() => navigate("/settings?tab=billing")}
                sx={{
                  minWidth: 0,
                  p: 0,
                  ml: 0.3,
                  color: isFS ? fsAccent : activeProduct.hex,
                  fontWeight: 600,
                }}
              >
                Manage plan &rarr;
              </Button>
            </Typography>
            <Button
              size="small"
              onClick={() => setShowAiBudgetPrompt(false)}
              sx={{ minWidth: 0, color: dashboardMutedTextColor }}
            >
              Dismiss
            </Button>
          </Box>
        ) : null}

        <Box className="dashboard-scroll dashboard-scroll-area" aria-live="polite">
          {taskLoading && !tasks.length ? (
            <Box className="dashboard-empty-log">
              <CircularProgress size={18} sx={{ color: fsAccent }} />
            </Box>
          ) : logRows.length === 0 ? (
            <Box className="dashboard-empty-log">No entries in this view</Box>
          ) : (
            <>
              {logRows.map((entry, index) => {
                if (entry.entryType === "system-message") {
                  return (
                    <Box
                      className="log-entry log-entry-system"
                      key={entry.id || `${entry.createdAt}-${index}`}
                      style={{ animationDelay: `${index * 45}ms` }}
                    >
                      <span className="log-entry-time log-entry-time-system" style={CHAT_FEED_TIMESTAMP_STYLE}>
                        {formatTime(entry.createdAt)}
                      </span>
                      <span className="log-entry-icon log-entry-system-icon"><IconSparkle size={11} /></span>
                      <Typography className="log-entry-text-system">{entry.text}</Typography>
                    </Box>
                  );
                }

                if (entry.entryType === "thinking" || entry.entryType === "agent-thinking") {
                  return (
                    <Box
                      className="log-entry log-entry-agent log-entry-thinking"
                      key={entry.id || `${entry.createdAt}-${index}`}
                      style={{ animationDelay: `${index * 45}ms` }}
                    >
                      <span className="log-entry-time" style={CHAT_FEED_TIMESTAMP_STYLE}>
                        {formatTime(entry.createdAt)}
                      </span>
                      <span className="log-entry-icon log-entry-thinking-icon">
                        <IconSparkle size={11} />
                      </span>
                      <Typography className="log-entry-text-agent log-entry-text-thinking">
                        Onyx is thinking<span className="thinking-dots">
                          <span className="thinking-dot">.</span>
                          <span className="thinking-dot">.</span>
                          <span className="thinking-dot">.</span>
                        </span>
                      </Typography>
                    </Box>
                  );
                }

                if (entry.entryType === "user-message") {
                  return (
                    <Box
                      className="log-entry log-entry-user"
                      key={entry.id || `${entry.createdAt}-${index}`}
                      style={{ animationDelay: `${index * 45}ms` }}
                    >
                      <span className="log-entry-time log-entry-time-user" style={CHAT_FEED_TIMESTAMP_STYLE}>
                        {formatTime(entry.createdAt)}
                      </span>
                      <span className="log-entry-icon log-entry-user-icon">{">"}</span>
                      <Typography className="log-entry-text-user">{entry.text}</Typography>
                    </Box>
                  );
                }

                if (entry.entryType === "response" || entry.entryType === "agent-response") {
                  return (
                    <Box
                      className="log-entry log-entry-agent"
                      key={entry.id || `${entry.createdAt}-${index}`}
                      style={{ animationDelay: `${index * 45}ms` }}
                    >
                      <span className="log-entry-time" style={CHAT_FEED_TIMESTAMP_STYLE}>
                        {formatTime(entry.createdAt)}
                      </span>
                      <span className="log-entry-icon"><IconSparkle size={11} /></span>
                      <Typography className="log-entry-text-agent">
                        {renderRichText(entry.text)}
                      </Typography>
                    </Box>
                  );
                }

                const taskRow = entry.entryType === "agent-task" ? agentTaskRows.findIndex((task) => task.id === entry.id) : -1;
                const isChatEntry = Boolean(entry.isChat);
                const isChatThinking = isChatEntry && entry.status === "thinking";
                const isChatCompleted = isChatEntry && entry.status === "completed";
                const isPending = isPendingTaskStatus(entry.status) || isChatThinking;
                const isDone = isCompletedTask(entry.status);
                const canToggle = isChatEntry || isPending;
                const isTaskSelected = taskRow === selectedTaskIndex;
                const matchingChannel = getTaskAgentChannel(entry);
                const taskChannelValue = resolveDashboardChannelValue(
                  entry?.task_channel_value || entry?.taskChannelValue || entry?.channel || "",
                  entry?.task_channel_code || entry?.taskChannelCode || "",
                );
                const taskChannelCode =
                  entry?.task_channel_code ||
                  entry?.taskChannelCode ||
                  CHANNEL_VALUE_TO_CODE[taskChannelValue] ||
                  null;
                const taskIconHint = `${entry?.task_icon_key || ""}`.trim();
                const taskChannelIconFromHint = resolveChannelIconFromHint(taskIconHint);
                const taskChannelIcon =
                  taskChannelIconFromHint ||
                  DASHBOARD_CHANNEL_ICON_MAP[taskChannelValue] ||
                  DASHBOARD_CHANNEL_ICON_MAP[`${taskChannelCode}`];
                const hasReliableTaskChannel = Boolean(
                  taskIconHint ||
                    (
                      taskChannelValue !== "custom" &&
                      (
                        Object.prototype.hasOwnProperty.call(CHANNEL_VALUE_TO_CODE, taskChannelValue) ||
                        Object.prototype.hasOwnProperty.call(DASHBOARD_CHANNEL_ICON_MAP, taskChannelValue)
                      )
                    )
                );
                const channelIcon = isChatEntry
                  ? IconSparkle
                  : hasReliableTaskChannel
                    ? taskChannelIcon
                    : null;
                const fallbackChannelConfig = agentLibrary?.[`${entry?.agentType}`] || null;
                const channelLabel = isChatEntry
                  ? "Chat"
                  : `${matchingChannel?.label || fallbackChannelConfig?.label || getAgentChannelLabel(taskChannelValue) || entry?.agentType || "General"}`
                    .replace(/\s*Agent\s*/gi, "")
                    .trim() || entry.agentType || "General";
                const channelColor = isChatEntry
                  ? dashboardTextColor
                  : matchingChannel?.color
                    || AGENT_CHANNEL_COLORS[taskChannelValue]
                    || AGENT_CHANNEL_COLORS[taskChannelCode]
                    || fallbackChannelConfig?.color
                    || dashboardTextColor;
                const isAiEnhanced = Boolean(matchingChannel?.ai_enhanced);
                const priorityMeta = getPriorityMeta(entry.priority);
                const suggestedActions = getTaskActions(entry);
                const chatActions = getTaskActions(entry);
                const toolResults = Array.isArray(entry.toolResults) ? entry.toolResults : [];
                const hasToolExecution = toolResults.length > 0 || chatActions.length > 0;
                const taskBusy = Boolean(rowBusy[entry.id]);
                const summaryText = entry.summary || entry.title || "Untitled task";
                const subtitleText = toSafeTaskText(entry.details || entry.content, "");
                const chatResponseText = toSafeTaskText(entry.content || entry.details, CHAT_ERROR_MESSAGE);
                const taskActionIndex = getPrimaryTaskActionIndex(suggestedActions);
                const dismissActionIndex = getDismissTaskActionIndex(suggestedActions);
                const dataChips = getDataChips(entry);
                const briefingSituationText = toSafeTaskText(
                  entry.details && entry.details !== entry.summary
                    ? entry.details
                    : entry.content && entry.content !== entry.summary
                      ? entry.content
                      : entry.summary
                );
                const summaryTextSafe = toSafeTaskText(summaryText, "").trim();
                const subtitleTextSafe = toSafeTaskText(subtitleText, "").trim();
                const briefingSituationTextSafe = briefingSituationText.trim();
                const primaryAction = taskActionIndex >= 0 ? suggestedActions[taskActionIndex] : null;
                const primaryActionLabel = primaryAction ? getActionLabel(primaryAction) : "";
                const recommendationTone = primaryAction ? "recommended" : "consider";
                const fallbackSuggestionText = toSafeTaskText(
                  entry?.result?.suggestion || entry?.suggestion,
                  ""
                );
                const recommendationContext = toSafeTaskText(
                  [entry.details, entry.content, entry.summary, entry.description, entry.suggestion].find((value) => `${value ?? ""}`.trim()) || summaryTextSafe,
                  ""
                );
                const fallbackSuggestionTextSafe = fallbackSuggestionText.trim();
                const fallbackSuggestionAvailable = fallbackSuggestionTextSafe
                  && !/review this item and take the recommended action\\.?/i.test(fallbackSuggestionTextSafe);
                const recommendationText = isDone
                  ? (entry.actionTaken || entry.suggestion || "--")
                  : primaryAction
                    ? `${primaryActionLabel}. ${recommendationContext}`
                    : (fallbackSuggestionAvailable
                      ? fallbackSuggestionTextSafe
                      : `Consider ${summaryTextSafe || "this task".toLowerCase()}.`);
                const normalizedBriefingSituationText = briefingSituationTextSafe
                  .replace(/\s+/g, " ")
                  .trim()
                  .toLowerCase();
                const normalizedSubtitleText = subtitleTextSafe
                  .replace(/\s+/g, " ")
                  .trim()
                  .toLowerCase();
                const normalizedSummaryText = summaryTextSafe
                  .replace(/\s+/g, " ")
                  .trim()
                  .toLowerCase();
                const shouldRenderBriefingSituation = Boolean(
                  briefingSituationTextSafe &&
                    normalizedBriefingSituationText !== normalizedSubtitleText &&
                    normalizedBriefingSituationText !== normalizedSummaryText
                );
                const isResolving = resolvingTaskId === entry.id;
                const isDismissing = dismissingTaskId === entry.id;
                const ChannelIcon = typeof channelIcon === "function" ? channelIcon : null;
                const isUrgentPriority = priorityMeta?.key === "urgent";
                const isHighPriority = priorityMeta?.key === "high";
                const shouldPulsePriorityDot = isUrgentPriority || isHighPriority;
                const hasSuggestedActions = Array.isArray(suggestedActions) && suggestedActions.length > 0;
                const allSuggestedActionsAreDismiss = hasSuggestedActions
                  ? suggestedActions.every((action) => isDismissActionLabel(action))
                  : false;
                const hasFallbackPrimaryAction = !isDone
                  && !primaryAction
                  && (!hasSuggestedActions || allSuggestedActionsAreDismiss);
                const fallbackPrimaryActionLabel = hasFallbackPrimaryAction ? "Approve & Execute" : "Run";
                const secondaryActionIndexes = suggestedActions
                  .map((action, actionIndex) => ({
                    action,
                    actionIndex,
                  }))
                  .filter(
                    ({ actionIndex }) =>
                      actionIndex !== taskActionIndex && actionIndex !== dismissActionIndex
                  )
                  .slice(0, 3);
                const relatedContext = dataChips.some((chip) => isValidChipTarget(chip.target));

                return (
                  <Box
                    key={entry.id || `${entry.createdAt}-${index}`}
                    className="log-task-wrapper"
                    style={{ animationDelay: `${index * 45}ms` }}
                  >
                    <Box
                     data-task-index={taskRow}
                      className={`log-entry log-entry-task ${isDone ? "done" : "pending"}${isTaskSelected ? " task-row-selected" : ""}${isResolving ? " task-row-resolving" : ""}${isDismissing ? " task-row-dismissing" : ""}`}
                      onClick={() => selectTaskRow(entry, taskRow)}
                      sx={{ cursor: canToggle ? "pointer" : "default" }}
                      style={{
                      backgroundColor: isUrgentPriority && !isTaskSelected
                        ? isLight
                          ? "#FEFBFB"
                          : "rgba(220, 38, 38, 0.02)"
                        : undefined,
                    }}
                  >
                      <Typography className="task-time" style={CHAT_FEED_TIMESTAMP_STYLE}>
                        {formatTime(entry.createdAt || entry.created_at)}
                      </Typography>
                    <Box className="task-channel-col">
                        <span
                          className={`task-dot ${shouldPulsePriorityDot ? "pulse" : ""}`}
                          style={{
                            backgroundColor: isDone
                              ? "transparent"
                              : priorityMeta?.color || "var(--dashboard-text-faint)",
                        }}
                          />
                        <Box className="task-agent-chip-wrap">
                            {ChannelIcon ? (
                              <span className="task-agent-icon" style={{ color: channelColor }}>
                                <ChannelIcon size={11} style={{ color: channelColor }} />
                              </span>
                            ) : null}
                            <span
                              className="task-agent-chip"
                              title={channelLabel}
                            >
                              {channelLabel}
                            </span>
                          </Box>
                      </Box>
                        <Box className="task-summary" title={summaryText}>
                          <Box sx={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                            <Typography
                              className="task-title"
                              style={{
                                fontWeight: priorityMeta?.bar === 3 ? 700 : undefined,
                                color: isUrgentPriority ? priorityMeta.color : undefined,
                              }}
                            >
                              {summaryText}
                          </Typography>
                            {isAiEnhanced ? <span className="task-ai-badge">âœ¦ AI</span> : null}
                          </Box>
                          {subtitleText ? <Typography className="task-subtitle">{subtitleText}</Typography> : null}
                        </Box>
                        {isChatEntry ? (
                          isChatThinking ? (
                            <Box
                              className="task-status-badge badge-thinking"
                              style={{
                                background: "var(--dashboard-accent-bg-subtle)",
                                color: dashboardMutedTextColor,
                              }}
                            >
                              Thinking...
                            </Box>
                          ) : null
                        ) : isDone ? (
                        <Typography className="task-action" title={entry.actionTaken}>
                          {entry.actionTaken}
                        </Typography>
                      ) : (
                          null
                       )}
                    </Box>

                        {expandedTasks[entry.id] && canToggle ? (
                          <Box className="task-briefing-card">
                            {isChatEntry ? (
                              <>
                              {isChatThinking ? (
                                <Box className="task-briefing-situation" sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
                                  <CircularProgress size={13} sx={{ color: "var(--dashboard-text-quiet)" }} />
                                  <span>Onyx is thinking...</span>
                                </Box>
                              ) : (
                                <>
                                  <Typography className="task-briefing-situation" component="p" sx={{ whiteSpace: "pre-wrap", display: "inline-flex", alignItems: "flex-start", gap: 7 }}>
                                    {isChatCompleted && hasToolExecution ? (
                                      <CheckCircleRoundedIcon className="task-context-success-icon" />
                                    ) : null}
                                    {chatResponseText}
                                  </Typography>
                                  {chatActions.length > 0 ? (
                                    <Box className="task-briefing-actions">
                                      {chatActions.map((action, actionIndex) => (
                                        <Button
                                          key={`${entry.id}-chat-feed-action-${actionIndex}`}
                                          className={actionIndex === 0 ? "task-action-primary" : "task-action-secondary"}
                                          disabled={Boolean(rowBusy[`${entry.id}-chat-action-${actionIndex}`]) || chatThinking}
                                          onClick={(event) => {
                                            event.stopPropagation();
                                            executeChatFeedAction(entry, action, actionIndex);
                                          }}
                                        >
                                          {Boolean(rowBusy[`${entry.id}-chat-action-${actionIndex}`]) || chatThinking
                                            ? "Running..."
                                            : action?.label || `Action ${actionIndex + 1}`}
                                        </Button>
                                      ))}
                                    </Box>
                                  ) : null}
                                </>
                               )}

                               </>
                             ) : (
                             <>
                               {dataChips.length > 0 ? (
                                 <Box className="task-data-chips">
                                   {dataChips.map((chip) => {
                                     const hasChipTarget = isValidChipTarget(chip.target);
                                     return (
                                       <Box
                                         key={`${entry.id}-chip-${chip.label}`}
                                         className={`task-data-chip ${chip.emphasized ? "task-data-chip-emphasis" : ""} ${hasChipTarget ? "task-data-chip-has-target" : ""}`}
                                       >
                                         <span className="task-data-chip-label">{chip.label}</span>
                                         <span className="task-data-chip-value">{chip.value}</span>
                                         {hasChipTarget ? <span className="task-data-chip-nav">â†—</span> : null}
                                       </Box>
                                     );
                                   })}
                                 </Box>
                               ) : entry.metadata && typeof entry.metadata === "object" && Object.keys(entry.metadata).length > 0 ? (
                                 <Box className="task-data-chips" sx={{ mt: 1 }}>
                                   {Object.entries(entry.metadata).slice(0, 6).map(([metaKey, metaValue]) => {
                                     if (isInternalDataChipField(metaKey)) {
                                       return null;
                                     }
                                     if (metaValue === null || metaValue === undefined || typeof metaValue === "object") return null;
                                     const isEmphasis = /amount|total|rent|balance|overdue|days/i.test(metaKey);
                                     return (
                                       <Box
                                         key={`${entry.id}-meta-${metaKey}`}
                                         className={`task-data-chip ${isEmphasis ? "task-data-chip-emphasis" : ""}`}
                                       >
                                         <span className="task-data-chip-label">
                                         {formatDataChipLabel(metaKey)}
                                         </span>
                                         <span className="task-data-chip-value">{String(metaValue)}</span>
                                       </Box>
                                     );
                                   })}
                                 </Box>
                               ) : null}

                                <Box className="task-recommendation-block">
                                  <svg className="task-recommendation-diamond" viewBox="0 0 24 24" aria-hidden="true">
                                    <path
                                      d="M12 2 L22 12 L12 22 L2 12 Z"
                                      fill="#111118"
                                    />
                                  </svg>
                                 <Box className="task-recommendation-text-block">
                                   <span className={`task-recommendation-confidence confidence-${recommendationTone}`}>
                                     {recommendationTone === "recommended" ? "Recommended" : recommendationTone === "suggested" ? "Suggested" : "Consider"}
                                   </span>
                                   <Typography className="task-recommendation-content">{recommendationText}</Typography>
                                 </Box>
                               </Box>

                               {relatedContext ? (
                                 <Box className="task-related-context">
                                   <span className="task-related-context-icon">ðŸ”—</span>
                                   <Typography variant="caption">Cross-referenced context available</Typography>
                                 </Box>
                               ) : null}

                               <Box className="task-briefing-actions">
                                 {(!isDone && (primaryAction || !hasSuggestedActions || allSuggestedActionsAreDismiss)) ? (
                                   <Button
                                     className="task-action-primary"
                                     disabled={taskBusy}
                                     onClick={(event) => {
                                       event.stopPropagation();
                                       if (hasFallbackPrimaryAction) {
                                         void executeFallbackPrimaryTaskAction(entry);
                                       } else {
                                         triggerPrimaryTaskAction(entry);
                                       }
                                     }}
                                   >
                                     {taskBusy ? "Running..." : (primaryAction ? getActionLabel(primaryAction) : fallbackPrimaryActionLabel)}
                                   </Button>
                                 ) : null}
                                 {secondaryActionIndexes.map(({ action, actionIndex }) => {
                                   const secondaryBusy = Boolean(rowBusy[`${entry.id}-action-${actionIndex}`]) || taskBusy;
                                   return (
                                     <Button
                                       key={`${entry.id}-action-${actionIndex}`}
                                       className="task-action-secondary"
                                       disabled={secondaryBusy}
                                       onClick={(event) => {
                                         event.stopPropagation();
                                         executeSuggestedAction(entry, actionIndex);
                                       }}
                                     >
                                       {secondaryBusy ? "Running..." : getActionLabel(action)}
                                     </Button>
                                   );
                                 })}
                                 {dismissActionIndex < 0 ? (
                                   <Button
                                     className="task-action-dismiss"
                                     disabled={taskBusy}
                                     onClick={async (event) => {
                                       event.stopPropagation();
                                       setDismissingTaskId(entry.id);
                                       try {
                                         await dismissAgentTask(entry.id);
                                         markTaskDismissedLocal(entry.id);
                                         loadTasks();
                                       } catch (err) {
                                         console.error("Failed to dismiss task", err);
                                       }
                                     }}
                                   >
                                     Dismiss
                                   </Button>
                                 ) : null}
                                 {dismissActionIndex >= 0 ? (
                                   <Button
                                     className="task-action-dismiss"
                                     onClick={(event) => {
                                       event.stopPropagation();
                                       executeSuggestedAction(entry, dismissActionIndex);
                                     }}
                                     disabled={taskBusy}
                                   >
                                     {taskBusy ? "Running..." : "Dismiss"}
                                   </Button>
                                 ) : null}
                               </Box>
                             </>
)}
                        </Box>
                      ) : null}
                    </Box>
                  );
                })}
            </>
          )}
            <Box
              sx={{
                mt: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
                borderTop: "1px solid var(--dashboard-command-center-border, #E2E2EA)",
                paddingTop: 1,
              }}
            >
            <Typography variant="body2" sx={{ color: dashboardMutedTextColor }}>
              {`Showing ${visibleTaskCount} of ${taskFeedTotal} tasks`}
            </Typography>
            {hasMoreTasks ? (
              <Button
                size="small"
                variant="outlined"
                className="dashboard-run-all"
                onClick={() => void loadMoreTasks()}
                disabled={isLoadingMoreTasks || !isLandlord}
              >
                {isLoadingMoreTasks ? "Loading..." : "Load more"}
              </Button>
            ) : null}
          </Box>
        </Box>

        <Box className="dashboard-chat-box">
          <Box className="dashboard-chat-input-row">
                <span className="dashboard-chat-icon">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      d="M12 2 L22 12 L12 22 L2 12 Z"
                      fill="#111118"
                    />
                  </svg>
                </span>
            <span className="dashboard-chat-input-wrap">
              <input
                ref={commandInputRef}
                className="dashboard-chat-input"
                value={chatInput}
                placeholder="Ask Onyx anything or give a command..."
                onChange={(event) => setChatInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    submitChatMessage();
                  }
                }}
              />
              </span>
            <Button
              className={`dashboard-send-btn ${chatInput.trim() && !chatThinking ? "active" : ""}`}
              onClick={() => submitChatMessage()}
              disabled={!chatInput.trim() || chatThinking}
            >
              {chatThinking ? "Thinking..." : "Send"}
            </Button>
          </Box>
          <Box className="dashboard-suggestion-chips">
            {suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => onSuggestion(suggestion)}
                className="dashboard-suggestion-chip"
              >
                {suggestion}
              </button>
            ))}
          </Box>
          <Box className="task-briefing-hints">
            <span><kbd>/</kbd> Focus command bar</span>
            <span><kbd>&uarr;</kbd><kbd>&darr;</kbd> Navigate</span>
            <span><kbd>Enter</kbd> Expand</span>
            <span><kbd>R</kbd> Run</span>
            <span><kbd>D</kbd> Dismiss</span>
          </Box>
        </Box>
      </Box>

      <Dialog
        open={agentDialogOpen}
        onClose={closeAgentDialog}
        fullWidth
        maxWidth="sm"
        PaperProps={{ className: "agent-builder-dialog" }}
      >
        <DialogTitle>{editingAgent ? "Edit Agent" : "Create Custom Agent"}</DialogTitle>
        <DialogContent dividers className="agent-builder-dialog-content">
          <TextField
            label="Agent Name"
            value={agentForm.name}
            onChange={(event) => setAgentForm((prev) => ({ ...prev, name: event.target.value }))}
            required
            fullWidth
            error={Boolean(agentFormError)}
            helperText={agentFormError || " "}
            disabled={Boolean(editingAgent?.is_default)}
            margin="dense"
          />

          <FormControl fullWidth margin="dense">
            <InputLabel id="agent-channel-select-label">Channel</InputLabel>
            <Select
              labelId="agent-channel-select-label"
              label="Channel"
              value={agentForm.channel}
              onChange={onAgentChannelChange}
              disabled={Boolean(editingAgent?.is_default)}
            >
              {AGENT_CHANNEL_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Box className="agent-builder-color-section">
            <Typography className="agent-builder-field-label">Icon Color</Typography>
            <Box className="agent-color-presets">
              {agentColorPresets.map((color) => {
                const selected = agentForm.icon_color === color;
                return (
                  <button
                    key={color}
                    type="button"
                    className={`agent-color-swatch ${selected ? "selected" : ""}`}
                    style={{ backgroundColor: color }}
                    onClick={() => setAgentForm((prev) => ({ ...prev, icon_color: color }))}
                    aria-label={`Select ${color} color`}
                    disabled={Boolean(editingAgent?.is_default)}
                  >
                    {selected ? <span className="agent-color-check">?</span> : null}
                  </button>
                );
              })}
            </Box>
          </Box>

          <TextField
            label="Description"
            value={agentForm.description}
            onChange={(event) => setAgentForm((prev) => ({ ...prev, description: event.target.value }))}
            fullWidth
            multiline
            rows={2}
            disabled={Boolean(editingAgent?.is_default)}
            margin="dense"
          />

          <FormControl fullWidth margin="dense">
            <InputLabel id="agent-scan-interval-label">Scan Frequency</InputLabel>
            <Select
              labelId="agent-scan-interval-label"
              label="Scan Frequency"
              value={agentForm.scan_interval || "1hour"}
              onChange={(event) => setAgentForm((prev) => ({ ...prev, scan_interval: event.target.value }))}
              disabled={Boolean(editingAgent?.is_default)}
            >
              {AGENT_SCAN_INTERVAL_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Box sx={{ marginTop: 1, marginBottom: 1 }}>
            <FormControlLabel
              control={(
                <Switch
                  checked={Boolean(agentForm.ai_enhanced)}
                  onChange={(event) =>
                    setAgentForm((prev) => ({ ...prev, ai_enhanced: event.target.checked }))
                  }
                />
              )}
              label="AI Enhanced Scanning"
            />
            <Typography variant="caption" sx={{ display: "block", color: "var(--dashboard-text-quiet)" }}>
              Uses AI to analyze scan results and provide smarter, contextual recommendations. Consumes API tokens.
            </Typography>
          </Box>

          <Box className="agent-builder-skills-section">
            <Typography className="agent-builder-field-label">Skills</Typography>
            {skillsLoading ? (
              <Box className="agent-skills-loading">
                <CircularProgress size={16} sx={{ color: "var(--dashboard-accent-foreground)" }} />
              </Box>
            ) : filteredSkillsLibrary.length === 0 ? (
              <Typography className="agent-skills-empty">No skills available.</Typography>
            ) : (
              <FormGroup className="agent-skills-checklist">
                {filteredSkillsLibrary.map((skill, index) => {
                  const skillKey = getSkillKey(skill);
                  if (!skillKey) {
                    return null;
                  }
                  const checked = (agentForm.skills || []).includes(skillKey);
                  return (
                    <Box key={skillKey} className="agent-skill-item">
                      <FormControlLabel
                        control={(
                          <Checkbox
                            size="small"
                            checked={checked}
                            onChange={(event) => onToggleSkill(skillKey, event.target.checked)}
                          />
                        )}
                        label={(
                          <Box className="agent-skill-label-wrap">
                            <Typography className="agent-skill-label">{getSkillName(skill)}</Typography>
                            <Typography className="agent-skill-description">{getSkillDescription(skill)}</Typography>
                          </Box>
                        )}
                      />
                      {index < filteredSkillsLibrary.length - 1 ? <Divider className="agent-skill-divider" /> : null}
                    </Box>
                  );
                })}
              </FormGroup>
            )}
          </Box>
        </DialogContent>
        <DialogActions className="agent-builder-dialog-actions">
          {editingAgent?.id ? (
            <Button
              className="agent-delete-btn"
              color="error"
              onClick={handleDeleteAgent}
              disabled={agentDeleting || agentSaving}
            >
              {agentDeleting ? "Deleting..." : "Delete Agent"}
            </Button>
          ) : (
            <Box />
          )}
          <Box sx={{ marginLeft: "auto", display: "inline-flex", gap: 1 }}>
            <Button onClick={closeAgentDialog} disabled={agentSaving || agentDeleting}>
              Cancel
            </Button>
            <Button variant="contained" onClick={handleSaveAgent} disabled={agentSaving || agentDeleting}>
              {agentSaving ? "Saving..." : "Save"}
            </Button>
          </Box>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(toastMessage)}
        autoHideDuration={2200}
        message={toastMessage}
        onClose={() => setToastMessage("")}
      />
    </Box>
  );
}

export default Dashboard;


