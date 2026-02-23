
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
  Paper,
  Skeleton,
  Snackbar,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import BuildRoundedIcon from "@mui/icons-material/BuildRounded";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import HowToRegIcon from "@mui/icons-material/HowToReg";
import HandymanIcon from "@mui/icons-material/Handyman";
import { useNavigate } from "react-router-dom";
import {
  createAgentProfile,
  deleteAgentProfile,
  dismissAgentTask,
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
} from "../services/api";
import { useUser } from "../services/userContext";
import { useThemeMode } from "../services/themeContext";
import "./Dashboard.css";

const C = {
  bg: "#09090b",
  surface: "#111113",
  border: "#222225",
  borderSubtle: "#1f1f24",
  text: "#e4e4e7",
  textSub: "#71717a",
  purple: "#7c3aed",
  purpleDim: "rgba(124, 58, 237, 0.12)",
  purpleBorder: "rgba(124, 58, 237, 0.4)",
  green: "#10b981",
  amber: "#f59e0b",
  red: "#ef4444",
  blue: "#60a5fa",
};
const AGENT_CHANNEL_COLORS = {
  collections: "#f59e0b",
  leasing: "#3b82f6",
  maintenance: "#10b981",
  bookkeeping: "#8b5cf6",
  compliance: "#06b6d4",
  marketing: "#ec4899",
  sales: "#3b82f6",
  operations: "#10b981",
  finance: "#8b5cf6",
  hr: "#f43f5e",
  itsm: "#f59e0b",
};
const AGENT_CHANNEL_ICON_DEFAULT = "#9ca3af";
const DASHBOARD_CHANNEL_ICON_MAP = {
  collections: AccountBalanceWalletOutlinedIcon,
  leasing: DescriptionRoundedIcon,
  maintenance: BuildRoundedIcon,
  bookkeeping: AccountBalanceWalletOutlinedIcon,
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

const DashboardChannelIcon = ({ icon, color = AGENT_CHANNEL_ICON_DEFAULT, size = 18 }) => {
  const safeColor = color || AGENT_CHANNEL_ICON_DEFAULT;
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
const FS_PRIMARY = "#14b8a6";
const TASK_FEED_PAGE_SIZE = 15;
const CHAT_FEED_TIMESTAMP_STYLE = {
  minWidth: "64px",
  display: "inline-flex",
  flex: "0 0 64px",
  whiteSpace: "nowrap",
  justifyContent: "flex-end",
  textAlign: "right",
};
const AGENT_ACTIVATE_MS = 300;
const AGENT_CARD_ANIMATION_STYLE_PM = `
@keyframes agentActivate {
  0% { transform: translateX(0); border-color: rgba(255, 255, 255, 0.16); }
  15% { transform: translateX(-2px); border-color: rgba(124, 58, 237, 0.3); }
  30% { transform: translateX(2px); border-color: rgba(124, 58, 237, 0.3); }
  45% { transform: translateX(-1.5px); border-color: rgba(124, 58, 237, 0.3); }
  60% { transform: translateX(1.5px); border-color: rgba(124, 58, 237, 0.3); }
  75% { transform: translateX(-0.5px); border-color: rgba(124, 58, 237, 0.3); }
  100% { transform: translateX(0); border-color: rgba(255, 255, 255, 0.16); }
}

.agent-activate-flash {
  animation: agentActivate ${AGENT_ACTIVATE_MS}ms linear;
}
`;
const AGENT_CARD_ANIMATION_STYLE_FS = `
@keyframes agentActivate {
  0% { transform: translateX(0); border-color: rgba(255, 255, 255, 0.16); }
  15% { transform: translateX(-2px); border-color: rgba(20, 184, 166, 0.3); }
  30% { transform: translateX(2px); border-color: rgba(20, 184, 166, 0.3); }
  45% { transform: translateX(-1.5px); border-color: rgba(20, 184, 166, 0.3); }
  60% { transform: translateX(1.5px); border-color: rgba(20, 184, 166, 0.3); }
  75% { transform: translateX(-0.5px); border-color: rgba(20, 184, 166, 0.3); }
  100% { transform: translateX(0); border-color: rgba(255, 255, 255, 0.16); }
}

.agent-activate-flash {
  animation: agentActivate ${AGENT_ACTIVATE_MS}ms linear;
}
`;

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
      badgeBg: "rgba(245,158,11,0.16)",
      badgeBorder: "rgba(245,158,11,0.35)",
    },
    {
      code: "LEA",
      tabLabel: "LEA",
      badgeLabel: "LEA",
      matchers: ["leasing", "lease", "lea"],
      color: AGENT_CHANNEL_COLORS.leasing,
      badgeBg: "rgba(59,130,246,0.16)",
      badgeBorder: "rgba(59,130,246,0.35)",
    },
    {
      code: "MNT",
      tabLabel: "MNT",
      badgeLabel: "MNT",
      matchers: ["maintenance", "dispatch", "mnt"],
      color: AGENT_CHANNEL_COLORS.maintenance,
      badgeBg: "rgba(74,222,128,0.16)",
      badgeBorder: "rgba(74,222,128,0.35)",
    },
    {
      code: "ACC",
      tabLabel: "ACC",
      badgeLabel: "ACC",
      matchers: ["bookkeeping", "accounting", "acct"],
      color: AGENT_CHANNEL_COLORS.bookkeeping,
      badgeBg: "rgba(139,92,246,0.16)",
      badgeBorder: "rgba(139,92,246,0.35)",
    },
    {
      code: "CMP",
      tabLabel: "CMP",
      badgeLabel: "CMP",
      matchers: ["compliance", "license", "certificate"],
      color: AGENT_CHANNEL_COLORS.compliance,
      badgeBg: "rgba(6,182,212,0.16)",
      badgeBorder: "rgba(6,182,212,0.35)",
    },
    {
      code: "MKT",
      tabLabel: "MKT",
      badgeLabel: "MKT",
      matchers: ["marketing", "campaign", "promotion"],
      color: AGENT_CHANNEL_COLORS.marketing,
      badgeBg: "rgba(236,72,153,0.16)",
      badgeBorder: "rgba(236,72,153,0.35)",
    },
  ],
  runOrder: ["COL", "LEA", "MNT", "ACC", "CMP"],
  summaryCardAccentColor: C.purple,
};

export const FS_AGENT_FEED_CONFIG = {
  agentTypes: [
    {
      code: "COL",
      tabLabel: "Customer Follow-up",
      badgeLabel: "COL",
      matchers: ["collections", "invoice", "payment", "follow-up", "follow up"],
      color: C.amber,
      badgeBg: "rgba(251,191,36,0.1)",
      badgeBorder: "rgba(251,191,36,0.15)",
      summary: "Track customer communications and follow-ups",
    },
    {
      code: "ACC",
      tabLabel: "Bookkeeping",
      badgeLabel: "ACC",
      matchers: ["bookkeeping", "expenses", "invoices", "financial", "report"],
      label: "Bookkeeping",
      summary: "Track expenses, invoices, and financial reports",
      color: FS_PRIMARY,
      badgeBg: "rgba(20, 184, 166, 0.1)",
      badgeBorder: "rgba(20, 184, 166, 0.15)",
    },
    {
      code: "LEA",
      tabLabel: "Estimates",
      badgeLabel: "LEA",
      matchers: ["estimate", "estimates", "quote", "proposal"],
      label: "Estimates",
      summary: "Generate and manage customer estimates",
      color: C.blue,
      badgeBg: "rgba(96,165,250,0.1)",
      badgeBorder: "rgba(96,165,250,0.15)",
    },
    {
      code: "CMP",
      tabLabel: "Job Scheduling",
      badgeLabel: "CMP",
      matchers: ["scheduling", "dispatch", "job", "jobs", "technician", "route", "appointment"],
      color: C.red,
      badgeBg: "rgba(248,113,113,0.1)",
      badgeBorder: "rgba(248,113,113,0.25)",
      summary: "Optimize scheduling and dispatch operations",
    },
    {
      code: "MNT",
      tabLabel: "Reviews",
      badgeLabel: "MNT",
      matchers: ["reviews", "review", "rating", "feedback", "customer feedback"],
      label: "Reviews",
      summary: "Monitor and respond to customer reviews",
      color: AGENT_CHANNEL_COLORS.maintenance,
      badgeBg: "rgba(74,222,128,0.1)",
      badgeBorder: "rgba(74,222,128,0.15)",
    },
    {
      code: "MKT",
      tabLabel: "Marketing",
      badgeLabel: "MKT",
      matchers: ["marketing", "campaign", "promotion", "social"],
      label: "Marketing",
      summary: "Plan and track marketing campaigns",
      color: FS_PRIMARY,
      badgeBg: "rgba(20, 184, 166, 0.16)",
      badgeBorder: "rgba(20, 184, 166, 0.35)",
    },
  ],
  runOrder: ["MKT", "LEA", "CMP", "MNT", "ACC", "COL"],
  summaryCardAccentColor: C.amber,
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
    color: C.green,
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
  ITSMChannel: "itsm",
  custom: "custom",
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

const AGENT_COLOR_PRESETS = [
  "#7c3aed",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#3b82f6",
  "#ec4899",
  "#14b8a6",
  "#f97316",
];

const normalizeAgentChannelValue = (value) => {
  const raw = `${value || ""}`.trim();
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
  return normalized.agentTypes.map((agentType) => {
    const base = library[agentType.code] || {
      code: agentType.code,
      label: agentType.tabLabel || agentType.badgeLabel || "Agent",
      icon: DASHBOARD_CHANNEL_ICON_MAP.bookkeeping,
      color: C.blue,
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

const PRIORITY_META = {
  urgent: {
    key: "urgent",
    label: "URGENT",
    color: "#9F1239",
    backgroundLight: "#FFF1F2",
    backgroundDark: "rgba(159,18,57,0.10)",
  },
  high: {
    key: "high",
    label: "HIGH",
    color: "#B45309",
    backgroundLight: "#FFFBEB",
    backgroundDark: "rgba(180,83,9,0.10)",
  },
  medium: {
    key: "medium",
    label: "MED",
    color: "#A16207",
    backgroundLight: "#FEFCE8",
    backgroundDark: "rgba(161,98,7,0.10)",
  },
  low: {
    key: "low",
    label: "LOW",
    color: "#15803D",
    backgroundLight: "#F0FDF4",
    backgroundDark: "rgba(21,128,61,0.10)",
  },
};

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

const getActionLabel = (action) => resolveActionLabel(action) || "Action";

const getPriorityMeta = (priority) => PRIORITY_META[`${priority || "medium"}`.toLowerCase()] || PRIORITY_META.medium;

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
  const normalized = `${type || name || ""}`.toLowerCase();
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
    }
    return tabKeys.includes(normalizedFilter);
  });

  const filteredTasks = normalizedTasks.filter((task) => {
    if (task?.isChat) return true;
    if (normalizedFilter === "all" || !normalizedFilter) return true;
    if (normalizedFilter === "active") return isPendingTaskStatus(task.status);
    if (!selectedChannel) return false;

    const taskCode = `${task?.agentType || ""}`.toLowerCase();
    const channelCode = `${selectedChannel?.code || ""}`.toLowerCase();
    if (channelCode && taskCode !== channelCode) {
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
  const accentColor = isFS ? FS_PRIMARY : C.purple;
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
      backgroundColor: isFS ? "#0f766e" : "#6d28d9",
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
                      <CheckCircleRoundedIcon sx={{ color: C.green, fontSize: 18 }} />
                    ) : (
                      <WarningAmberRoundedIcon sx={{ color: C.amber, fontSize: 18 }} />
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

function Dashboard({ agentFeedConfig = PM_AGENT_FEED_CONFIG } = {}) {
  const { mode } = useThemeMode();
  const { isFS, isLandlord, isTenant, role, user, organization, loading: userLoading } = useUser();
  const navigate = useNavigate();
  const isLight = mode === "light";
  const dashboardTextColor = isLight ? "#111118" : C.text;
  const dashboardMutedTextColor = isLight ? "#555566" : C.textSub;
  const fsAccent = isFS ? FS_PRIMARY : C.purple;
  const agentColorPresets = useMemo(
    () =>
      isFS
        ? [fsAccent, ...AGENT_COLOR_PRESETS.filter((color) => color.toLowerCase() !== fsAccent.toLowerCase())]
        : AGENT_COLOR_PRESETS,
    [isFS, fsAccent]
  );
  const agentCardAnimationStyle = isFS ? AGENT_CARD_ANIMATION_STYLE_FS : AGENT_CARD_ANIMATION_STYLE_PM;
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
  const [justActivatedChannel, setJustActivatedChannel] = useState(null);
  const [channelBusy, setChannelBusy] = useState({});
  const [chatInput, setChatInput] = useState("");
  const [chatThinking, setChatThinking] = useState(false);
  const [agentDialogOpen, setAgentDialogOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState(null);
  const [agentForm, setAgentForm] = useState({
    name: "",
    channel: "collections",
    icon_color: AGENT_COLOR_PRESETS[0],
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
  const formatRelativeTime = (ts, now) => {
    if (!ts) return "--";
    const parsed = new Date(ts).getTime();
    if (Number.isNaN(parsed)) return "--";
    const diff = Math.max(0, Math.floor((now - parsed) / 1000));
    if (diff < 60) return "just now";
    if (diff < 3600) {
      const minutes = Math.floor(diff / 60);
      return `${minutes} min${minutes === 1 ? "" : "s"} ago`;
    }
    if (diff < 86400) {
      const hours = Math.floor(diff / 3600);
      return `${hours} hour${hours === 1 ? "" : "s"} ago`;
    }
    const days = Math.floor(diff / 86400);
    return `${days} day${days === 1 ? "" : "s"} ago`;
  };
  const CHAT_ERROR_MESSAGE = "Sorry, I couldn't process that command. Please try again.";
  const [relativeNow, setRelativeNow] = useState(Date.now());
  const activateTimerRef = useRef(null);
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
        const aChannel = normalizeAgentChannelValue(a?.channel);
        const bChannel = normalizeAgentChannelValue(b?.channel);
        const aOrder = sortOrder[aChannel] ?? AGENT_CHANNEL_OPTIONS.length;
        const bOrder = sortOrder[bChannel] ?? AGENT_CHANNEL_OPTIONS.length;
        if (aOrder !== bOrder) {
          return aOrder - bOrder;
        }
        return `${a?.name || ""}`.localeCompare(`${b?.name || ""}`);
      });

      return sortedProfiles.map((profile) => {
        const channelValue = normalizeAgentChannelValue(profile?.channel);
        const code =
          CHANNEL_VALUE_TO_CODE[channelValue] ||
          resolveAgentType(profile?.name, channelValue, displayConfig);
        const channelValueCanonical = resolveDashboardChannelValue(profile?.channel, code);
        const base = agentLibrary[code] || agentLibrary.ACC;
        const icon = resolveDashboardChannelIcon(channelValueCanonical, code, profile?.icon);
        return {
          id: profile?.id,
          code,
          channelValue: channelValueCanonical,
          label: profile?.name || getAgentChannelLabel(channelValue),
          icon,
          color: AGENT_CHANNEL_COLORS[channelValueCanonical] || profile?.icon_color || base.color || AGENT_CHANNEL_ICON_DEFAULT,
          summary: profile?.description || base.summary || "Operational agent channel.",
          is_active: Boolean(profile?.is_active),
          ai_enhanced: Boolean(profile?.ai_enhanced),
          is_default: Boolean(profile?.is_default),
          lastScanAt: getProfileLastScan(profile),
          profile,
        };
      });
    },
    [agentProfiles, displayConfig, fsAccent]
  );

  const commandCenterTabs = useMemo(() => {
    const baseTabs = [
      { key: "all", label: "All" },
      { key: "active", label: "Active" },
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

    const taskCode = `${entry?.agentType || ""}`.toUpperCase();
    const candidateChannels = activeAgentChannels.filter((channel) => `${channel?.code || ""}`.toUpperCase() === taskCode);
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
    return () => {
      if (activateTimerRef.current) {
        clearTimeout(activateTimerRef.current);
      }
    };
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
      const channel = `${task?.channel || task?.skill_type || ""}`.toLowerCase();
      const agentType = resolveAgentType(task?.skill_name, channel || task?.skill_type, displayConfig);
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
        agentType,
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

  const onAgentChannelToggle = async (agentCard, checked) => {
    if (!agentCard?.id) {
      return;
    }
    setChannelBusy((prev) => ({ ...prev, [agentCard.id]: true }));
    try {
      await updateAgentProfile(agentCard.id, { is_active: checked });
      setAgentProfiles((previous) =>
        previous.map((profile) =>
          profile?.id !== agentCard.id
            ? profile
            : {
                ...profile,
                is_active: checked,
              }
        )
      );
      if (!checked) {
        setJustActivatedChannel((current) => (current === agentCard.id ? null : current));
        return;
      }
      if (activateTimerRef.current) {
        clearTimeout(activateTimerRef.current);
      }
      setJustActivatedChannel(agentCard.id);
      activateTimerRef.current = setTimeout(() => {
        setJustActivatedChannel((current) => (current === agentCard.id ? null : current));
        activateTimerRef.current = null;
      }, AGENT_ACTIVATE_MS);
    } catch (error) {
      console.error("Failed to toggle agent profile", error);
      setToastMessage("Failed to update agent status.");
    } finally {
      setChannelBusy((prev) => ({ ...prev, [agentCard.id]: false }));
    }
  };

  const handleToggleAgent = (agent) => {
    return onAgentChannelToggle(agent, !agent?.is_active);
  };

  const getChannelTaskCount = useCallback(
    (agentCard) => {
      const channelValue = normalizeAgentChannelValue(agentCard?.channelValue);
      const matchers = CHANNEL_MATCHERS[channelValue] || [channelValue];
      const code = agentCard?.code;
      return (Array.isArray(tasks) ? tasks : []).reduce((count, task) => {
        if (!task || task.isChat) {
          return count;
        }
        const taskChannel = `${task.channel || task.skill_type || ""}`.toLowerCase();
        const matchesCode = Boolean(code) && task.agentType === code;
        const matchesChannel = matchers.some((matcher) => taskChannel.includes(matcher));
        return matchesCode || matchesChannel ? count + 1 : count;
      }, 0);
    },
    [tasks]
  );

  const pendingCount =
    Number(summary.pending || 0) + Number(summary.awaiting_input || 0);

  const onlineAgentChannels = useMemo(
    () =>
      activeAgentChannels.reduce(
        (count, channel) => count + (channel.is_active ? 1 : 0),
        0
      ),
    [activeAgentChannels]
  );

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
    return 0;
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
      if (label == null || `${value ?? ""}` === "") {
        return;
      }
      chips.push({
        label,
        value: `${value}`,
        target: target || null,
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
    if (actionIndex < 0) return;
    if (entry.isChat) {
      const action = actions[actionIndex];
      if (action) {
        void executeChatFeedAction(entry, action, actionIndex);
      }
      return;
    }
    void executeSuggestedAction(entry, actionIndex);
  }, [executeChatFeedAction, executeSuggestedAction, getPrimaryTaskActionIndex, getTaskActions]);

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
    if (!commandCenterTabs.some((tab) => tab.key === taskFilter)) {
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
        setSelectedTaskIndex((previous) => Math.min(previous + 1, agentTaskRows.length - 1));
        return;
      }

      if (isBackward) {
        event.preventDefault();
        setSelectedTaskIndex((previous) => Math.max(previous - 1, 0));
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
      data-quick-action-count={quickActions.length}
    >
       <style>{agentCardAnimationStyle}</style>
      <Box className="dashboard-command-center">
        <Box className="dashboard-command-header">
          <Box className="dashboard-command-header-top">
            <Box className="dashboard-command-title-row">
              <span className="dashboard-command-dot" />
              <Typography className="dashboard-command-heading">Command Center</Typography>
            </Box>
            <Box className="dashboard-command-pill-group">
              <Box className="dashboard-command-pill dashboard-command-pill-resolved">
                <span className="dashboard-command-pill-count">✔ {Number(summary.completed_today || 0)}</span>
                <span className="dashboard-command-pill-label">resolved today</span>
              </Box>
              <Box className="dashboard-command-pill dashboard-command-pill-pending">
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
            <Typography component="div" sx={{ color: isFS ? fsAccent : C.purple, fontSize: "12px" }}>
              AI token budget exceeded for this month.{" "}
              <Button
                size="small"
                onClick={() => navigate("/settings?tab=billing")}
                sx={{ minWidth: 0, p: 0, ml: 0.3, color: isFS ? fsAccent : C.purple, fontWeight: 600 }}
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
                const taskChannelKey = resolveDashboardChannelValue(
                  matchingChannel?.channelValue || matchingChannel?.value || entry?.channel || entry?.agentType,
                  matchingChannel?.code || entry?.agentType,
                );
                const fallbackChannelConfig = agentLibrary?.[`${entry?.agentType}`] || null;
                const channelLabel = isChatEntry
                  ? "Chat"
                  : `${matchingChannel?.label || fallbackChannelConfig?.label || entry.agentType || "General"}`
                    .replace(/\s*Agent\s*/gi, "")
                    .trim() || entry.agentType || "General";
                const channelColor = isChatEntry
                  ? dashboardTextColor
                  : matchingChannel?.color
                    || AGENT_CHANNEL_COLORS[taskChannelKey]
                    || fallbackChannelConfig?.color
                    || dashboardTextColor;
                const taskChannelIcon = resolveDashboardChannelIcon(
                  matchingChannel?.channelValue || matchingChannel?.value || entry?.channel || entry?.agentType,
                  matchingChannel?.code || entry?.agentType,
                  matchingChannel?.icon || entry?.icon
                );
                const channelIcon = isChatEntry
                  ? IconSparkle
                  : taskChannelIcon
                    || DASHBOARD_CHANNEL_ICON_MAP[taskChannelKey]
                    || DASHBOARD_CHANNEL_ICON_MAP.bookkeeping;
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
                const recommendationTone = resolveRecommendationTone(entry.suggestion || "consider");
                const fallbackRecommendation = (() => {
                  const agentLabel = channelLabel || "Operations";
                  const priorityLabel = priorityMeta?.label || "MEDIUM";
                  if (entry.priority === "urgent") {
                    return `This is a ${priorityLabel} priority ${agentLabel.toLowerCase()} item that requires immediate attention. Review the details and take the recommended action promptly.`;
                  }
                  if (entry.priority === "high") {
                    return `This ${agentLabel.toLowerCase()} task is marked ${priorityLabel} priority. Review and address at your earliest convenience.`;
                  }
                  return `Review this ${agentLabel.toLowerCase()} item and take the recommended action when ready.`;
                })();
                const recommendationText = isDone
                  ? (entry.actionTaken || entry.suggestion || "--")
                  : (entry.suggestion && entry.suggestion !== "Review this item and take the recommended action."
                      ? entry.suggestion
                      : fallbackRecommendation);
                const priorityClass = priorityMeta?.key || "medium";
                const isResolving = resolvingTaskId === entry.id;
                const isDismissing = dismissingTaskId === entry.id;
                const ChannelIcon = typeof channelIcon === "function" ? channelIcon : DASHBOARD_CHANNEL_ICON_MAP.bookkeeping;
                const priorityStyle = {
                  backgroundColor: isLight ? priorityMeta.backgroundLight : priorityMeta.backgroundDark,
                  color: priorityMeta.color,
                  borderColor: `${priorityMeta.color}55`,
                };
                const primaryAction = taskActionIndex >= 0 ? suggestedActions[taskActionIndex] : null;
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
                const relatedContext = dataChips.some((chip) => Boolean(chip.target));

                return (
                  <Box
                    key={entry.id || `${entry.createdAt}-${index}`}
                    className="log-task-wrapper"
                    style={{ animationDelay: `${index * 45}ms` }}
                  >
                      <Box
                       className={`log-entry log-entry-task ${isDone ? "done" : "pending"}${isTaskSelected ? " task-row-selected" : ""}${isResolving ? " task-row-resolving" : ""}${isDismissing ? " task-row-dismissing" : ""}`}
                       onClick={() => selectTaskRow(entry, taskRow)}
                       sx={{ cursor: canToggle ? "pointer" : "default" }}
                     >
                      <Typography className="task-time" style={CHAT_FEED_TIMESTAMP_STYLE}>
                        {formatTime(entry.createdAt || entry.created_at)}
                      </Typography>
                    <Box className="task-channel-col">
                        <span
                          className={`task-dot ${isPending || isAiEnhanced ? "pulse" : ""}`}
                          style={{
                            backgroundColor: isDone ? "transparent" : isAiEnhanced ? `${channelColor}66` : "var(--dashboard-text-faint)",
                            borderColor: isDone ? "transparent" : `${channelColor}aa`,
                        }}
                          />
                        <Box className="task-agent-chip-wrap">
                          <span className="task-agent-icon" style={{ color: channelColor }}>
                            <ChannelIcon size={11} style={{ color: channelColor }} />
                          </span>
                          <span
                            className="task-agent-chip"
                            style={{
                              color: channelColor,
                              backgroundColor: `${channelColor}14`,
                              borderColor: `${channelColor}33`,
                            }}
                            title={channelLabel}
                          >
                            {channelLabel}
                          </span>
                        </Box>
                      </Box>
                        <Box className="task-summary" title={summaryText}>
                          <Box sx={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                            <Typography className="task-title">{summaryText}</Typography>
                            {isAiEnhanced ? <span className="task-ai-badge">✦ AI</span> : null}
                          </Box>
                          {subtitleText ? <Typography className="task-subtitle">{subtitleText}</Typography> : null}
                        </Box>
                      {isChatEntry ? (
                        <Box
                          className={`task-status-badge${isChatThinking ? " badge-thinking" : ""}${isChatCompleted ? " badge-completed-chat" : ""}`}
                          style={
                            isChatThinking
                              ? {
                                  background: "var(--dashboard-accent-bg-subtle)",
                                  color: dashboardMutedTextColor,
                                }
                              : !isChatCompleted
                                ? {
                                    background: "var(--dashboard-border-faint)",
                                    color: dashboardMutedTextColor,
                                  }
                                : undefined
                          }
                        >
                          {isChatThinking ? "Thinking..." : "COMPLETED"}
                        </Box>
                      ) : isDone ? (
                        <Typography className="task-action" title={entry.actionTaken}>
                          {entry.actionTaken}
                        </Typography>
                      ) : (
                        <Box
                          className={`task-status-badge task-priority-${priorityClass}`}
                          style={priorityStyle}
                          title={priorityMeta.label}
                        >
                          {priorityMeta.label}
                        </Box>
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
                              <Box className="task-briefing-hints">
                                <span><kbd>R</kbd> Run</span>
                                <span><kbd>D</kbd> Dismiss</span>
                                <span><kbd>↑↓</kbd> Navigate</span>
                                <span><kbd>↵</kbd> Expand</span>
                                </Box>
                              </>
                            ) : (
                              <>
                                <Typography className="task-briefing-situation" component="p">
                                  {entry.details && entry.details !== entry.summary
                                    ? entry.details
                                    : entry.content && entry.content !== entry.summary
                                      ? entry.content
                                      : entry.summary}
                                </Typography>
                          {entry.metadata && typeof entry.metadata === "object" && Object.keys(entry.metadata).length > 0 && !dataChips.length ? (
                            <Box className="task-data-chips" sx={{ mt: 1 }}>
                              {Object.entries(entry.metadata).slice(0, 6).map(([metaKey, metaValue]) => {
                                if (metaValue === null || metaValue === undefined || typeof metaValue === "object") return null;
                                const isEmphasis = /amount|total|rent|balance|overdue|days/i.test(metaKey);
                                return (
                                  <Box
                                    key={`${entry.id}-meta-${metaKey}`}
                                    className={`task-data-chip ${isEmphasis ? "task-data-chip-emphasis" : ""}`}
                                  >
                                    <span className="task-data-chip-label">
                                      {metaKey.replace(/_/g, " ")}
                                    </span>
                                    <span className="task-data-chip-value">{String(metaValue)}</span>
                                  </Box>
                                );
                              })}
                            </Box>
                          ) : null}
                          {dataChips.length > 0 ? (
                            <Box className="task-data-chips">
                              {dataChips.map((chip) => (
                                <Box
                                  key={`${entry.id}-chip-${chip.label}`}
                                  className={`task-data-chip ${chip.emphasized ? "task-data-chip-emphasis" : ""} ${chip.target ? "task-data-chip-has-target" : ""}`}
                                >
                                  <span className="task-data-chip-label">{chip.label}</span>
                                  <span className="task-data-chip-value">{chip.value}</span>
                                  {chip.target ? <span className="task-data-chip-nav">↗</span> : null}
                                </Box>
                              ))}
                            </Box>
                          ) : null}
                           <Box className="task-recommendation-block">
                             <svg className="task-recommendation-diamond" viewBox="0 0 24 24" aria-hidden="true">
                              <defs>
                                <linearGradient id={`command-recommendation-gradient-${entry.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                                  <stop offset="0%" stopColor="var(--dashboard-accent-foreground)" />
                                  <stop offset="100%" stopColor="var(--dashboard-accent-primary)" />
                                </linearGradient>
                              </defs>
                              <path
                                d="M12 2 L22 12 L12 22 L2 12 Z"
                                fill={`url(#command-recommendation-gradient-${entry.id})`}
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
                              <span className="task-related-context-icon">🔗</span>
                              <Typography variant="caption">Cross-referenced context available</Typography>
                            </Box>
                          ) : null}
                          <Box className="task-briefing-actions">
                            {primaryAction ? (
                              <Button
                                className="task-action-primary"
                                disabled={Boolean(rowBusy[`${entry.id}-action-${taskActionIndex}`]) || taskBusy}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  executeSuggestedAction(entry, taskActionIndex);
                                }}
                              >
                                {Boolean(rowBusy[`${entry.id}-action-${taskActionIndex}`]) || taskBusy ? "Running..." : getActionLabel(primaryAction)}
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
                                className="task-action-secondary"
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
                                sx={{
                                  color: "#ef4444",
                                  border: "1px solid rgba(239,68,68,0.3)",
                                  textTransform: "none",
                                  fontSize: "0.75rem",
                                  minWidth: 0,
                                  px: 1.5,
                                  py: 0.4,
                                  "&:hover": { borderColor: "#ef4444", backgroundColor: "rgba(239,68,68,0.08)" },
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
                              <Box className="task-briefing-hints">
                                <span><kbd>R</kbd> Run</span>
                                <span><kbd>D</kbd> Dismiss</span>
                                <span><kbd>↑↓</kbd> Navigate</span>
                                <span><kbd>↵</kbd> Expand</span>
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
              borderTop: isFS
                ? "1px solid rgba(20,184,166,0.18)"
                : "1px solid rgba(124,58,237,0.18)",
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
                  fill="var(--dashboard-accent-foreground)"
                  opacity="0.4"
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
              {!chatInput.trim() ? <span className="dashboard-chat-shortcut"><kbd>/</kbd></span> : null}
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
        </Box>
      </Box>

      <Paper className="dashboard-agent-channels" elevation={0}>
        <Box className="dashboard-agent-channels-header">
          <Typography className="dashboard-agent-channels-title">Agent Channels</Typography>
          <Typography className="dashboard-agent-channels-count">
            {onlineAgentChannels} of {activeAgentChannels.length} online
          </Typography>
        </Box>

        {profilesLoading ? (
          <Typography className="dashboard-agent-loading">Loading agent channels...</Typography>
        ) : (
          <>
              <Box className="dashboard-agent-grid">
                {activeAgentChannels.map((agent) => {
                  const pendingTasks = getChannelTaskCount(agent);
                  const lastScan = agent?.lastScanAt;
                  const cardKey = agent?.id || `${agent?.label || "agent"}-${agent?.channelValue}`;
                const isActive = Boolean(agent?.is_active);
                const isScanning = Boolean(agent?.id && channelBusy[agent.id]);
                const isSelected = justActivatedChannel === agent?.id;
                const cardClass = [
                  "dashboard-agent-card",
                  !isActive ? "offline" : "",
                  isScanning ? "scanning" : "",
                  isSelected ? "selected" : "",
                ]
                .filter(Boolean)
                .join(" ");

                const channelKey = resolveDashboardChannelValue(agent?.channelValue, agent?.code);
                const channelIcon = resolveDashboardChannelIcon(agent?.channelValue, agent?.code, agent?.icon);
                const iconColor = AGENT_CHANNEL_COLORS[channelKey] || agent?.color || AGENT_CHANNEL_ICON_DEFAULT;

                return (
                  <Box key={cardKey} className={cardClass} role="button">
                    <Box className="dashboard-agent-card-top">
                      <DashboardChannelIcon icon={channelIcon} color={iconColor} size={34} />
                      <Typography
                        sx={{
                          fontSize: "0.85rem",
                          fontWeight: 700,
                          color: "text.primary",
                          lineHeight: 1.2,
                        }}
                      >
                        {agent?.label || "Agent"}
                      </Typography>
                      {agent?.ai_enhanced ? <span className="task-ai-badge">AI</span> : null}
                    <span className="agent-pending-badge">{pendingTasks}</span>
                    <button
                        type="button"
                        className={`dashboard-agent-toggle${isActive ? " on" : ""}`}
                        onClick={() => handleToggleAgent(agent?.profile || agent)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            handleToggleAgent(agent?.profile || agent);
                          }
                        }}
                        disabled={Boolean(isScanning)}
                        aria-pressed={isActive}
                        aria-label={`Toggle ${agent?.label || "agent"} channel`}
                      >
                        <span className="dashboard-agent-toggle-knob" />
                      </button>
                    </Box>

                    <Typography
                      className="agent-card-summary"
                      sx={{
                        fontSize: "0.75rem",
                        lineHeight: 1.5,
                        color: "text.secondary",
                      }}
                    >
                      {agent?.summary || "No description."}
                    </Typography>
                    <Box className="agent-card-status">
                      <span
                        className={`agent-status-dot ${isActive ? "pulse" : ""}`}
                        aria-hidden="true"
                      />
                      <Typography
                        sx={{
                          fontSize: "0.65rem",
                          color: "text.disabled",
                        }}
                      >
                        Last scan: {lastScan ? formatRelativeTime(lastScan, Date.now()) : "Never"}
                      </Typography>
                    </Box>
                  </Box>
                );
              })}
            </Box>
            <Box sx={{ display: "flex", justifyContent: "flex-end", mt: 1.5 }}>
              <Typography
                onClick={() => navigate("/agents")}
                sx={{
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  color: "#7C5CFC",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: 0.5,
                  "&:hover": { textDecoration: "underline" },
                }}
              >
                Manage Agents
                <ArrowForwardIcon sx={{ fontSize: 14 }} />
              </Typography>
            </Box>
          </>
        )}
      </Paper>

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

