
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Button,
  CircularProgress,
  Snackbar,
  Typography,
} from "@mui/material";
import { Navigate, useNavigate } from "react-router-dom";
import {
  approveAgentTask,
  dismissAgentTask,
  executeAgentTask,
  agentChat,
  getAgentSkills,
  getAgentTaskSummary,
  getAgentTasks,
  provideAgentTaskInput,
  runAgentSkill,
} from "../services/api";
import { useUser } from "../services/userContext";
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
const CHAT_FEED_TIMESTAMP_STYLE = {
  minWidth: "65px",
  display: "inline-flex",
  flex: "0 0 65px",
  whiteSpace: "nowrap",
};
const CHAT_ERROR_MESSAGE = "Sorry, I couldn't process that request.";

const AGENT_ACTIVATE_MS = 300;
const AGENT_CARD_ANIMATION_STYLE = `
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

const IconStar = (props) => (
  <IconFrame {...props}>
    <path d="m12 17.27 4.15 2.26-.79-4.61L19 10.97l-4.6-.4L12 6l-2.4 4.57-4.6.4 3.64 3.95-.79 4.62L12 17.27z" />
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

const PM_SUGGESTIONS = ["Scan all agents", "What's my vacancy rate?", "Approve all", "Show overdue tenants"];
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

const CHANNEL_DISPLAY_ORDER = ["MKT", "LEA", "CMP", "MNT", "ACC", "COL", "BOK", "SLS", "DSP"];

export const PM_AGENT_FEED_CONFIG = {
  agentTypes: [
    {
      code: "COL",
      tabLabel: "COL",
      badgeLabel: "COL",
      matchers: ["collections", "invoice", "payment", "col"],
      color: C.amber,
      badgeBg: "rgba(251,191,36,0.16)",
      badgeBorder: "rgba(251,191,36,0.35)",
    },
    {
      code: "LEA",
      tabLabel: "LEA",
      badgeLabel: "LEA",
      matchers: ["leasing", "lease", "lea"],
      color: C.blue,
      badgeBg: "rgba(96,165,250,0.16)",
      badgeBorder: "rgba(96,165,250,0.35)",
    },
    {
      code: "MNT",
      tabLabel: "MNT",
      badgeLabel: "MNT",
      matchers: ["maintenance", "dispatch", "mnt"],
      color: C.green,
      badgeBg: "rgba(74,222,128,0.16)",
      badgeBorder: "rgba(74,222,128,0.35)",
    },
    {
      code: "ACC",
      tabLabel: "ACC",
      badgeLabel: "ACC",
      matchers: ["bookkeeping", "accounting", "acct"],
      color: C.purple,
      badgeBg: C.purpleDim,
      badgeBorder: C.purpleBorder,
    },
    {
      code: "CMP",
      tabLabel: "CMP",
      badgeLabel: "CMP",
      matchers: ["compliance", "license", "certificate"],
      color: C.red,
      badgeBg: "rgba(248,113,113,0.16)",
      badgeBorder: "rgba(248,113,113,0.35)",
    },
    {
      code: "MKT",
      tabLabel: "MKT",
      badgeLabel: "MKT",
      matchers: ["marketing", "campaign", "promotion"],
      color: "#a78bfa",
      badgeBg: "rgba(167,139,250,0.16)",
      badgeBorder: "rgba(167,139,250,0.35)",
    },
  ],
  runOrder: ["COL", "LEA", "MNT", "ACC", "CMP"],
  summaryCardAccentColor: C.purple,
};

export const FS_AGENT_FEED_CONFIG = {
  agentTypes: [
    {
      code: "SLS",
      tabLabel: "Sales Agent",
      badgeLabel: "SLS",
      matchers: ["sales", "quote", "estimate", "follow-up", "follow up", "lea"],
      color: C.blue,
      badgeBg: "rgba(96,165,250,0.1)",
      badgeBorder: "rgba(96,165,250,0.15)",
    },
    {
      code: "DSP",
      tabLabel: "Dispatch Agent",
      badgeLabel: "DSP",
      matchers: ["dispatch", "maintenance", "sched", "technician"],
      color: C.green,
      badgeBg: "rgba(74,222,128,0.1)",
      badgeBorder: "rgba(74,222,128,0.15)",
    },
    {
      code: "COL",
      tabLabel: "Collections Agent",
      badgeLabel: "COL",
      matchers: ["collections", "invoice", "payment"],
      color: C.amber,
      badgeBg: "rgba(251,191,36,0.1)",
      badgeBorder: "rgba(251,191,36,0.15)",
    },
    {
      code: "BOK",
      tabLabel: "Bookkeeping Agent",
      badgeLabel: "BOK",
      matchers: ["bookkeeping", "accounting", "transaction", "reconcil"],
      color: C.purple,
      badgeBg: "rgba(139,92,246,0.1)",
      badgeBorder: "rgba(139,92,246,0.15)",
    },
    {
      code: "CMP",
      tabLabel: "Compliance Agent",
      badgeLabel: "CMP",
      matchers: ["compliance", "license", "insurance", "certif"],
      color: C.red,
      badgeBg: "rgba(248,113,113,0.1)",
      badgeBorder: "rgba(248,113,113,0.25)",
    },
  ],
  runOrder: ["SLS", "DSP", "COL", "BOK", "CMP"],
  summaryCardAccentColor: C.amber,
};

const AGENT_LIBRARY = {
  COL: {
    code: "COL",
    label: "Collections",
    icon: IconCollections,
    color: C.amber,
    summary: "Review late payment follow ups and collection flow.",
  },
  LEA: {
    code: "LEA",
    label: "Leasing",
    icon: IconLeasing,
    color: C.blue,
    summary: "Review lease changes and tenant onboarding tasks.",
  },
  MNT: {
    code: "MNT",
    label: "Maintenance",
    icon: IconMaintenance,
    color: C.green,
    summary: "Prioritize maintenance requests and repairs.",
  },
  ACC: {
    code: "ACC",
    label: "Bookkeeping",
    icon: IconBookkeeping,
    color: C.purple,
    summary: "Review bookkeeping and ledger completion tasks.",
  },
  CMP: {
    code: "CMP",
    label: "Compliance",
    icon: IconCompliance,
    color: C.red,
    summary: "Monitor compliance checks and required updates.",
  },
  MKT: {
    code: "MKT",
    label: "Marketing",
    icon: IconMarketing,
    color: "#a78bfa",
    summary: "Track outreach, campaign and promotion tasks.",
  },
  BOK: {
    code: "BOK",
    label: "Bookkeeping",
    icon: IconBookkeeping,
    color: C.purple,
    summary: "Track expenses, invoices, and financial reports",
  },
  SLS: {
    code: "SLS",
    label: "Estimates",
    icon: IconFile,
    color: C.blue,
    summary: "Generate and manage customer estimates",
  },
  DSP: {
    code: "DSP",
    label: "Reviews",
    icon: IconStar,
    color: C.amber,
    summary: "Monitor and respond to customer reviews",
  },
};

const SKILL_TO_CODE = {
  collections: "COL",
  leasing: "LEA",
  maintenance: "MNT",
  bookkeeping: "ACC",
  compliance: "CMP",
};

const CODE_TO_SKILL = {
  COL: "collections",
  LEA: "leasing",
  MNT: "maintenance",
  ACC: "bookkeeping",
  CMP: "compliance",
  MKT: "marketing",
};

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

export const buildAgentDisplayConfig = (agentFeedConfig = PM_AGENT_FEED_CONFIG) => {
  const normalized = normalizeAgentConfig(agentFeedConfig);
  return normalized.agentTypes.map((agentType) => {
    const base = AGENT_LIBRARY[agentType.code] || {
      code: agentType.code,
      label: agentType.tabLabel || agentType.badgeLabel || "Agent",
      icon: IconBookkeeping,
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

const parseList = (payload) => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.results)) return payload.results;
  return [];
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

const buildSummaryFromSkillBucket = (bucket) => {
  if (!bucket) {
    return { pending: 0, awaitingInput: 0, completed: 0, failed: 0, total: 0 };
  }

  return {
    pending: Number(bucket.pending || 0),
    awaitingInput: Number(bucket.awaiting_input || 0),
    completed: Number(bucket.completed || 0),
    failed: Number(bucket.failed || 0),
    total: Number(bucket.total || 0),
  };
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

export function normalizeTasksToLogEntries(tasks, messages, filterKey) {
  const normalizedTasks = Array.isArray(tasks) ? tasks : [];
  const normalizedMessages = Array.isArray(messages) ? messages : [];

  const filteredTasks = normalizedTasks.filter((task) => {
    if (filterKey === "all" || !filterKey) return true;
    if (filterKey === "active") return isPendingTaskStatus(task.status);
    return task.agentType === filterKey;
  });

  const rows = [...filteredTasks.map((entry) => ({ ...entry, entryType: "agent-task" })), ...normalizedMessages];

  const getSortGroup = (entry) => {
    if (entry.entryType === "system-message") return 0;
    if (entry.entryType === "agent-task") {
      if (isCompletedTask(entry.status)) return 4;
      if (isPendingTaskStatus(entry.status) && entry.priority === "high") return 1;
      if (isPendingTaskStatus(entry.status)) return 2;
      return 3;
    }
    if (entry.entryType === "user-message" || entry.entryType === "agent-response") return 3;
    return 4;
  };

  return rows.sort((a, b) => {
    const priorityA = getSortGroup(a);
    const priorityB = getSortGroup(b);
    if (priorityA !== priorityB) return priorityA - priorityB;

    const timeA = new Date(a.createdAt || Date.now()).getTime();
    const timeB = new Date(b.createdAt || Date.now()).getTime();
    return timeA - timeB;
  });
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

const initialMessages = [
  {
    id: "system-boot",
    entryType: "system-message",
    createdAt: new Date().toISOString(),
    text: "System connected. Command center is ready for input.",
  },
];

function Dashboard({ agentFeedConfig = PM_AGENT_FEED_CONFIG } = {}) {
  const navigate = useNavigate();
  const { isFS, isLandlord, isTenant, role, loading: userLoading } = useUser();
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

        if (agentType.code === "BOK") {
          return {
            ...agentType,
            label: "Bookkeeping",
            summary: "Track expenses, invoices, and financial reports",
            icon: IconBookkeeping,
          };
        }

        if (agentType.code === "SLS") {
          return {
            ...agentType,
            label: "Estimates",
            summary: "Generate and manage customer estimates",
            icon: IconFile,
          };
        }

        if (agentType.code === "DSP") {
          return {
            ...agentType,
            label: "Reviews",
            summary: "Monitor and respond to customer reviews",
            icon: IconStar,
          };
        }

        return agentType;
      }),
    };
  }, [agentFeedConfig, isFS]);
  const displayConfig = useMemo(() => buildAgentDisplayConfig(dashboardConfig), [dashboardConfig]);
  const tabs = isFS ? FS_TABS : PM_TABS;
  const quickActions = isFS ? FS_QUICK_ACTIONS : PM_QUICK_ACTIONS;
  const suggestions = isFS ? FS_SUGGESTIONS : PM_SUGGESTIONS;

  const [tasks, setTasks] = useState([]);
  const [skills, setSkills] = useState([]);
  const [summary, setSummary] = useState({
    pending: 0,
    awaiting_input: 0,
    completed_today: 0,
    total_active: 0,
    by_skill: {},
  });
  const [messages, setMessages] = useState(initialMessages);
  const [taskLoading, setTaskLoading] = useState(true);
  const [runAllLoading, setRunAllLoading] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatThinking, setChatThinking] = useState(false);
  const [taskFilter, setTaskFilter] = useState("all");
  const [rowBusy, setRowBusy] = useState({});
  const [expandedTasks, setExpandedTasks] = useState({});
  const [toastMessage, setToastMessage] = useState("");
  const [channelScan, setChannelScan] = useState({
    COL: null,
    LEA: null,
    MNT: null,
    ACC: null,
    CMP: null,
    MKT: null,
    BOK: null,
    SLS: null,
    DSP: null,
  });
  const [channelEnabled, setChannelEnabled] = useState({
    COL: true,
    LEA: true,
    MNT: true,
    ACC: true,
    CMP: true,
    MKT: true,
    BOK: true,
    SLS: true,
    DSP: true,
  });
  const [justActivatedChannel, setJustActivatedChannel] = useState(null);
  const activateTimerRef = useRef(null);
  const activeAgentChannels = useMemo(
    () => {
      const byCode = new Map(displayConfig.map((item) => [item.code, item]));
      return CHANNEL_DISPLAY_ORDER.map((code) => byCode.get(code)).filter(Boolean);
    },
    [displayConfig]
  );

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
  const normalizeTask = useCallback(
    (task) => {
      const normalizedStatus = normalizeTaskStatus(task?.status);
      const agentType = resolveAgentType(task?.skill_name, task?.skill_type, displayConfig);
      const base = AGENT_LIBRARY[agentType] || AGENT_LIBRARY.ACC;

      return {
        ...task,
        id: task?.id ?? `${Math.random()}`,
        status: normalizedStatus,
        agentType,
        priority: `${task?.priority || "medium"}`.toLowerCase(),
        summary: task?.title || task?.description || "Untitled task",
        details: task?.description || task?.input_prompt || "No details yet.",
        suggestion:
          task?.result?.suggestion ||
          task?.proposed_action?.title ||
          "Validate the context and execute only after confirming dependent objects.",
        actionTaken:
          task?.result?.message ||
          task?.result?.action ||
          "No action text yet.",
        createdAt: task?.created_at || task?.updated_at || new Date().toISOString(),
        updatedAt: task?.updated_at || task?.created_at || new Date().toISOString(),
        icon: base.icon,
      };
    },
    [displayConfig]
  );

  const loadTasks = useCallback(async () => {
    try {
      const [taskResponse, summaryResponse] = await Promise.all([
        getAgentTasks(),
        getAgentTaskSummary(),
      ]);

      const loaded = parseList(taskResponse.data).map(normalizeTask);
      setTasks(loaded);

      const nextSummary = summaryResponse?.data || {};
      setSummary({
        pending: Number(nextSummary.pending || 0),
        awaiting_input: Number(nextSummary.awaiting_input || 0),
        completed_today: Number(nextSummary.completed_today || 0),
        total_active: Number(nextSummary.total_active || 0),
        by_skill: nextSummary.by_skill || {},
      });
    } catch (error) {
      console.error("Failed to load tasks", error);
      setTasks([]);
    } finally {
      setTaskLoading(false);
    }
  }, [normalizeTask]);

  const loadSkills = useCallback(async () => {
    try {
      const response = await getAgentSkills();
      const list = parseList(response.data);
      setSkills(list);
      return list;
    } catch (error) {
      console.error("Failed to load skills", error);
      return [];
    }
  }, []);

  const loadDashboardData = useCallback(async () => {
    setTaskLoading(true);
    await Promise.all([loadTasks(), loadSkills()]);
  }, [loadSkills, loadTasks]);

  useEffect(() => {
    if (!isLandlord) return;
    loadDashboardData();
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

  const completeTask = async (task) => {
    if (!task?.id) return;
    setBusy(task.id, true);
    markTaskDoneLocal(task.id, "Completed via command action");
    try {
      await approveAgentTask(task.id);
      await executeAgentTask(task.id);
      await loadTasks();
    } catch (error) {
      console.error("Failed to run task", error);
      await loadTasks();
      setToastMessage("Task could not be run. Re-synced after fallback.");
    } finally {
      setBusy(task.id, false);
    }
  };

  const completeTaskWithInput = async (task) => {
    if (!task?.id) return;
    setBusy(task.id, true);
    markTaskDoneLocal(task.id, "Completed with manual input");
    try {
      await provideAgentTaskInput(task.id, {
        input: "Executed from command center. Confirming completion.",
      });
      await executeAgentTask(task.id);
      await loadTasks();
    } catch (error) {
      console.error("Failed to provide input", error);
      await loadTasks();
      setToastMessage("Could not send input + execute.");
    } finally {
      setBusy(task.id, false);
    }
  };

  const dismissTask = async (task) => {
    if (!task?.id) return;
    setBusy(task.id, true);
    markTaskDoneLocal(task.id, "Dismissed from command panel");
    try {
      await dismissAgentTask(task.id);
      await loadTasks();
    } catch (error) {
      console.error("Failed to dismiss", error);
      await loadTasks();
      setToastMessage("Could not dismiss task.");
    } finally {
      setBusy(task.id, false);
    }
  };

  const executePanelAction = (task, action) => {
    setExpandedTasks((prev) => ({ ...prev, [task.id]: false }));

    if (action === "run") {
      return completeTask(task);
    }

    if (action === "input") {
      return completeTaskWithInput(task);
    }

    return dismissTask(task);
  };

  const toggleTaskExpansion = (taskId) => {
    setExpandedTasks((prev) => ({ ...prev, [taskId]: !prev[taskId] }));
  };

  const runAll = async () => {
    if (runAllLoading) return;
    setRunAllLoading(true);
    setToastMessage("");

    try {
      const loadedSkills = skills.length ? skills : await loadSkills();
      const byCode = {};
      parseList(loadedSkills).forEach((skill) => {
        const code = resolveAgentType(skill?.name, skill?.skill_type, displayConfig);
        if (code && !byCode[code]) {
          byCode[code] = skill;
        }
      });

      const errors = [];
      const now = new Date().toISOString();

      for (const code of dashboardConfig.runOrder) {
        if (channelEnabled[code] === false) {
          continue;
        }

        const skill = byCode[code];
        if (!skill?.id) {
          errors.push(code);
          continue;
        }

        try {
          await runAgentSkill(skill.id);
          setChannelScan((prev) => ({ ...prev, [code]: now }));
        } catch (error) {
          console.error(`Failed to run ${code} scan`, error);
          errors.push(code);
        }
      }

      await loadTasks();
      if (errors.length > 0) {
        setToastMessage(`Scan attempted with issues: ${errors.join(", ")}`);
      } else {
        setToastMessage("All enabled channels scanned.");
      }
    } catch (error) {
      console.error("Failed run all", error);
      setToastMessage("Scan failed. Retry in a moment.");
    } finally {
      setRunAllLoading(false);
    }
  };

  const activePendingTasks = useMemo(
    () => tasks.filter((task) => isPendingTaskStatus(task.status)),
    [tasks]
  );

  const approveAllPending = async () => {
    const pending = activePendingTasks;
    if (!pending.length) {
      return "No pending tasks to approve.";
    }

    for (const task of pending) {
      setBusy(task.id, true);
      markTaskDoneLocal(task.id, "Approved via batch command");
      try {
        await approveAgentTask(task.id);
        await executeAgentTask(task.id);
      } catch (error) {
        console.error("Batch task error", error);
      } finally {
        setBusy(task.id, false);
      }
    }

    await loadTasks();
    return `${pending.length} tasks marked complete.`;
  };

  const onSendMessage = async () => {
    const trimmed = chatInput.trim();
    if (!trimmed) return;

    const now = new Date();
    const userMessageId = `user-${now.toISOString()}`;
    const thinkingMessageId = `thinking-${now.getTime()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: userMessageId,
        entryType: "user-message",
        createdAt: now,
        text: trimmed,
      },
      {
        id: thinkingMessageId,
        entryType: "thinking",
        createdAt: new Date().toISOString(),
        text: "Onyx is thinking...",
      },
    ]);
    setChatInput("");
    setChatThinking(true);

    try {
      const response = await agentChat(trimmed);
      const reply = (response?.data?.response || "").trim();
      const responseText = reply || CHAT_ERROR_MESSAGE;

      setMessages((prev) => [
        ...prev.filter((entry) => entry.id !== thinkingMessageId),
        {
          id: `agent-${new Date().toISOString()}`,
          entryType: "response",
          createdAt: new Date().toISOString(),
          text: responseText,
        },
      ]);
    } catch (error) {
      console.error("Failed to get Onyx response", error);
      const isNetworkError = !error?.response;
      const resolved = isNetworkError ? resolveDemoResponse(trimmed) : null;
      const fallbackText = isNetworkError
        ? resolved?.command === "approve_all"
          ? `${resolved.text}\n${await approveAllPending()}`
          : resolved?.text || CHAT_ERROR_MESSAGE
        : CHAT_ERROR_MESSAGE;

      setMessages((prev) => [
        ...prev.filter((entry) => entry.id !== thinkingMessageId),
        {
          id: `agent-${new Date().toISOString()}`,
          entryType: "response",
          createdAt: new Date().toISOString(),
          text: fallbackText,
        },
      ]);
    } finally {
      setChatThinking(false);
    }
  };

  const onKeyDown = async (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      if (chatThinking) return;
      event.preventDefault();
      await onSendMessage();
    }
  };

  const onSuggestion = (text) => {
    setChatInput(text);
  };

  const onAgentChannelToggle = (code, checked) => {
    setChannelEnabled((previous) => ({
      ...previous,
      [code]: checked,
    }));

    if (!checked) {
      setJustActivatedChannel((current) => (current === code ? null : current));
      return;
    }

    if (activateTimerRef.current) {
      clearTimeout(activateTimerRef.current);
    }

    setJustActivatedChannel(code);

    activateTimerRef.current = setTimeout(() => {
      setJustActivatedChannel((current) => (current === code ? null : current));
      activateTimerRef.current = null;
    }, AGENT_ACTIVATE_MS);
  };

  const getChannelCounts = (code) => {
    const skillType = CODE_TO_SKILL[code];
    const bucket = skillType ? summary.by_skill?.[skillType] : null;
    const parsed = buildSummaryFromSkillBucket(bucket) || {
      pending: 0,
      awaitingInput: 0,
      completed: 0,
      failed: 0,
      total: 0,
    };
    return {
      pending: parsed.pending + parsed.awaitingInput,
      statusText:
        parsed.failed > 0
          ? `Failed ${parsed.failed}`
          : `Active ${parsed.pending + parsed.awaitingInput}`,
    };
  };

  const pendingCount =
    Number(summary.pending || 0) + Number(summary.awaiting_input || 0);

  const onlineAgentChannels = useMemo(
    () =>
      activeAgentChannels.reduce(
        (count, channel) => count + (channelEnabled[channel.code] ? 1 : 0),
        0
      ),
    [activeAgentChannels, channelEnabled]
  );

  const logRows = useMemo(
    () => normalizeTasksToLogEntries(tasks, messages, taskFilter),
    [tasks, messages, taskFilter]
  );

  if (userLoading) {
    return (
      <Box className="dashboard-loading-state">
        <CircularProgress size={20} sx={{ color: C.purple }} />
      </Box>
    );
  }

  if (!isLandlord && (isTenant || role === "tenant")) {
    return <Navigate to="/my-lease" replace />;
  }

  return (
    <Box className="dashboard-page">
      <style>{AGENT_CARD_ANIMATION_STYLE}</style>
      <Box className="dashboard-top-row">
        <Typography className="dashboard-page-title">Command Center</Typography>
      </Box>
      <Box className="dashboard-command-center">
        <Box className="dashboard-command-header" sx={{ display: "flex", flexDirection: "column", gap: 1, alignItems: "stretch" }}>
          <Box className="dashboard-command-header-row" sx={{ display: "flex", alignItems: "center", width: "100%", gap: 0.75 }}>
            <Box
              className="dashboard-command-filters"
              sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, flex: "1 1 auto", minWidth: 0, overflowX: "auto" }}
            >
              {tabs.map((tab) => (
                <Button
                  key={tab.key}
                  size="small"
                  className={`dashboard-filter-chip ${taskFilter === tab.key ? "selected" : ""}`}
                  onClick={() => setTaskFilter(tab.key)}
                >
                  {tab.label}
                </Button>
              ))}
            </Box>
            <Box sx={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 0.5 }}>
              <Typography className="dashboard-pending-pill">{`${pendingCount} pending`}</Typography>
            </Box>
          </Box>
        </Box>

        <Box className="dashboard-scroll dashboard-scroll-area" aria-live="polite">
          {taskLoading && !tasks.length ? (
            <Box className="dashboard-empty-log">
              <CircularProgress size={18} sx={{ color: C.purple }} />
            </Box>
          ) : logRows.length === 0 ? (
            <Box className="dashboard-empty-log">No entries in this view</Box>
          ) : (
            logRows.map((entry, index) => {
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
                      <span className="log-entry-icon log-entry-user-icon">â–¸</span>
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

              const isPending = isPendingTaskStatus(entry.status);
              const isDone = isCompletedTask(entry.status);
              const IconComponent = entry.icon || IconBookkeeping;
              const config = displayConfig.find((item) => item.code === entry.agentType);
              const isUrgent = isPending && entry.priority === "high";
              const urgentColor = isUrgent ? "#EF4444" : "#7C3AED";

                return (
                  <Box
                    key={entry.id || `${entry.createdAt}-${index}`}
                    className="log-task-wrapper"
                    style={{ animationDelay: `${index * 45}ms` }}
                  >
                    <Box
                      className={`log-entry log-entry-task ${isDone ? "done" : "pending"}`}
                      onClick={() => isPending && toggleTaskExpansion(entry.id)}
                      sx={{ cursor: isPending ? "pointer" : "default" }}
                    >
                    <Typography className="task-time" style={CHAT_FEED_TIMESTAMP_STYLE}>
                      {formatTime(entry.createdAt)}
                    </Typography>
                    <span
                      className={`task-dot ${isPending ? "pulse" : ""}`}
                      style={{
                        borderColor: isDone
                          ? "#10B981"
                          : isPending
                            ? "#F59E0B"
                            : "transparent",
                        backgroundColor: isDone
                          ? "#10B981"
                          : isPending
                            ? "#F59E0B"
                          : "#6B6B80",
                      }}
                    />
                    <span className="task-icon" style={{ color: config?.color || C.text }}>
                      <IconComponent size={13} />
                    </span>
                    <Typography className="task-agent-name">{config?.label || entry.agentType}</Typography>
                    <Typography
                      className="task-summary"
                      sx={{
                        color: isDone ? "#6B6B80" : "#B8B8CC",
                        opacity: isDone ? 0.6 : 1,
                      }}
                      title={entry.summary}
                    >
                      {entry.summary}
                    </Typography>

                    {isDone ? (
                      <Typography className="task-action" title={entry.actionTaken}>
                        {entry.actionTaken}
                      </Typography>
                    ) : (
                      <Box
                        className={`task-status-badge ${isUrgent ? "urgent" : "input"}`}
                        style={{
                          background: isUrgent ? "rgba(239,68,68,0.12)" : "rgba(245,158,11,0.12)",
                          color: isUrgent ? "#EF4444" : "#F59E0B",
                        }}
                      >
                        {isUrgent ? "Urgent" : "Input Needed"}
                      </Box>
                    )}
                  </Box>

                  {expandedTasks[entry.id] && isPending ? (
                    <Box className="task-context" style={{ borderLeft: `3px solid ${urgentColor}` }}>
                      <Typography className="task-context-block">{entry.content || entry.summary}</Typography>
                      <Box className="task-context-suggestion">
                        <IconSparkle size={11} />
                        <Typography className="task-context-text" sx={{ fontStyle: "italic" }}>
                          {entry.suggestion}
                        </Typography>
                      </Box>
                      <Box className="task-context-actions">
                        <Button
                          className="context-action-primary"
                          disabled={Boolean(rowBusy[entry.id])}
                          onClick={(event) => {
                            event.stopPropagation();
                            executePanelAction(entry, "run");
                          }}
                        >
                          Execute
                        </Button>
                        <Button
                          className="context-action-outline"
                          disabled={Boolean(rowBusy[entry.id])}
                          onClick={(event) => {
                            event.stopPropagation();
                            executePanelAction(entry, "input");
                          }}
                        >
                          Add Input
                        </Button>
                        <Button
                          className="context-action-outline"
                          disabled={Boolean(rowBusy[entry.id])}
                          onClick={(event) => {
                            event.stopPropagation();
                            executePanelAction(entry, "dismiss");
                          }}
                        >
                          Dismiss
                        </Button>
                      </Box>
                    </Box>
                  ) : null}
                </Box>
              );
            })
          )}
        </Box>

        <Box className="dashboard-chat-box">
          <Box className="dashboard-chat-input-row">
            <span className="dashboard-chat-icon"><IconSparkle size={14} /></span>
            <span className="dashboard-chat-input-wrap">
              <input
                className="dashboard-chat-input"
                value={chatInput}
                placeholder="Ask Onyx anything or give a command..."
                onChange={(event) => setChatInput(event.target.value)}
                onKeyDown={onKeyDown}
              />
            </span>
            <Button
              className={`dashboard-send-btn ${chatInput.trim() ? "active" : ""}`}
              disabled={!chatInput.trim() || chatThinking}
              onClick={onSendMessage}
            >
              Send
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

      <Box className="dashboard-quick-grid">
        {quickActions.map((action) => (
          <Button
            key={action.label}
            className="dashboard-quick-btn"
            onClick={() => navigate(action.to)}
            variant="text"
            disableRipple
            sx={{
              color: C.text,
              border: "none",
              backgroundColor: "transparent",
              boxShadow: "none",
              minWidth: 0,
              borderRadius: 0,
              textTransform: "none",
              justifyContent: "flex-start",
              "&:hover": {
                backgroundColor: "transparent",
                borderColor: "transparent",
                boxShadow: "none",
              },
              "&:focus-visible": {
                outline: "none",
              },
              "& .MuiTouchRipple-root": {
                display: "none",
              },
            }}
          >
            <span className="dashboard-quick-icon">
              <action.icon size={14} />
            </span>
            <span>{action.label}</span>
          </Button>
        ))}
      </Box>

      <Box className="dashboard-agent-channels">
        <Box className="dashboard-agent-channels-header">
          <Typography className="dashboard-agent-channels-title">Agent Channels</Typography>
          <Typography className="dashboard-agent-channels-count">{`${onlineAgentChannels} of ${activeAgentChannels.length} online`}</Typography>
        </Box>
          <Box
            className="dashboard-agent-grid"
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: "8px",
              "@media (max-width: 900px)": {
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
              },
              "@media (max-width: 600px)": {
                gridTemplateColumns: "1fr",
              },
            }}
          >
          {activeAgentChannels.map((channel) => {
              const safeChannel = {
                code: channel?.code,
                label: channel?.label || "Operational agent channel.",
                summary: channel?.summary || "Operational agent channel.",
                icon: channel?.icon || IconBookkeeping,
                color: channel?.color || C.purple,
              };
              const counts = getChannelCounts(safeChannel.code);
              const isEnabled = channelEnabled[safeChannel.code];
              const scanValue = channelScan[safeChannel.code];
              const isActivated = justActivatedChannel === safeChannel.code;
              const ariaLabel = `Toggle ${safeChannel.label} channel`;

              return (
              <Box
                key={safeChannel.code}
                className={`dashboard-agent-card ${isEnabled ? "" : "offline"} ${isActivated ? "agent-activate-flash" : ""}`}
                sx={{ transition: isActivated ? "border-color 220ms ease" : undefined }}
              >
                <Box className="dashboard-agent-card-top">
                  <span className="dashboard-agent-card-icon" style={{ color: safeChannel.color }}>
                    <safeChannel.icon size={13} />
                  </span>
                  <Typography>{safeChannel.label}</Typography>
                  {counts.pending > 0 ? <Box className="agent-pending-badge">{counts.pending}</Box> : null}
                  <button
                    type="button"
                    className={`dashboard-agent-toggle ${isEnabled ? "on" : "off"}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onAgentChannelToggle(safeChannel.code, !isEnabled);
                    }}
                    aria-label={ariaLabel}
                  >
                    <span className="dashboard-agent-toggle-knob" />
                  </button>
                </Box>
                <Typography className="agent-card-summary">{safeChannel.summary}</Typography>
                <Box className="agent-card-status">
                  <span className="agent-status-dot" style={{ backgroundColor: isEnabled ? C.green : C.textSub }} />
                  <Typography>
                    {isEnabled
                      ? scanValue
                        ? `Last scan: ${formatTime(scanValue)}`
                        : "Last scan: --"
                      : "Offline"}
                  </Typography>
                </Box>
              </Box>
            );
            })}
        </Box>
      </Box>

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
