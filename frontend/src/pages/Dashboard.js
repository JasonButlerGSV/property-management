import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import BuildRoundedIcon from "@mui/icons-material/BuildRounded";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import HowToRegIcon from "@mui/icons-material/HowToReg";
import HandymanIcon from "@mui/icons-material/Handyman";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import ReceiptOutlinedIcon from "@mui/icons-material/ReceiptOutlined";
import OnyxStone from "../components/OnyxStone";

import { useCommandCenter } from "../services/commandCenterContext";
import {
  dismissAgentTask,
  executeAgentTask,
  extractList,
  getAgentProfiles,
  getScheduleItems,
} from "../services/api";
import { normalizeAgentTask as normalizeAgentTaskShared, sortTasksByPriority } from "../agentTasks/taskUtils";
import { loadActionableTasks } from "../agentTasks/taskData";
import { loadChannelRegistry } from "../agentTasks/channelRegistry";
import "./Dashboard.css";

/* ─── Priority config ─── */
const PRIORITY_META = {
  urgent: {
    color: "#DC2626",
    bold: true,
    redText: true,
    rowBg: "#FEFBFB",
    order: 0,
  },
  high: {
    color: "#DC2626",
    bold: true,
    redText: false,
    rowBg: "transparent",
    order: 1,
  },
  medium: {
    color: "#EAB308",
    bold: false,
    redText: false,
    rowBg: "transparent",
    order: 2,
  },
  low: {
    color: "#3B82F6",
    bold: false,
    redText: false,
    rowBg: "transparent",
    order: 3,
  },
};

/* ─── Agent channels ─── */
const AGENT_CHANNEL_LABELS = {
  marketing: "Marketing",
  sales: "Sales",
  operations: "Operations",
  finance: "Finance",
  hr: "HR",
  itsm: "ITSM",
  collections: "Collections",
  leasing: "Leasing",
  maintenance: "Maintenance",
  bookkeeping: "Bookkeeping",
  compliance: "Compliance",
  custom: "Custom",
};

const AGENT_CHANNEL_ICON_MAP = {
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

const AGENT_CHANNEL_ALIASES = {
  marketing: "marketing",
  mkt: "marketing",
  sales: "sales",
  sal: "sales",
  operations: "operations",
  ops: "operations",
  maintenance: "maintenance",
  mnt: "maintenance",
  finance: "finance",
  fin: "finance",
  collections: "collections",
  collection: "collections",
  col: "collections",
  leasing: "leasing",
  lease: "leasing",
  lea: "leasing",
  bookkeeping: "bookkeeping",
  accounting: "bookkeeping",
  account: "bookkeeping",
  acc: "bookkeeping",
  hr: "hr",
  human_resources: "hr",
  compliance: "compliance",
  cmp: "compliance",
  itsm: "itsm",
  it: "itsm",
  custom: "custom",
};

const AGENT_CHANNEL_COLORS = {
  collections: "#3B82F6",
  leasing: "#6366F1",
  maintenance: "#10B981",
  bookkeeping: "#8B5CF6",
  compliance: "#F59E0B",
  marketing: "#EC4899",
  sales: "#3B82F6",
  operations: "#14B8A6",
  finance: "#A855F7",
  hr: "#F43F5E",
  itsm: "#0EA5E9",
  custom: "#64748B",
};

const ACTIVE_TASK_STATUSES = new Set(["pending", "awaiting_input", "approved", "executing", "running"]);

const normalizeDashboardChannelCode = (code) => {
  const normalized = `${code || ""}`.trim().toLowerCase();
  return AGENT_CHANNEL_ALIASES[normalized] || normalized || "custom";
};

const inferProfileChannelFromText = (profile) => {
  const text = `${profile?.name || ""} ${profile?.description || ""} ${profile?.channel || ""}`.toLowerCase();
  if (!text) {
    return "custom";
  }

  // Compliance should win when present in the name/description to avoid HR/other overlap.
  if (/\b(compliance|compliant|audit|license|certificate)\b/.test(text)) {
    return "compliance";
  }

  if (/\b(human\s*resources|hr)\b/.test(text)) {
    return "hr";
  }

  if (/\b(itsm|it\s*support|it)\b/.test(text)) {
    return "itsm";
  }

  if (/\b(accounting|bookkeeping|finance|billing|ledger|ledgering)\b/.test(text)) {
    return "bookkeeping";
  }

  if (/\b(collections?|collection)\b/.test(text)) {
    return "collections";
  }

  if (/\b(leasing|lease|tenant|rent)\b/.test(text)) {
    return "leasing";
  }

  if (/\b(maintenance|repair|work\s*order)\b/.test(text)) {
    return "maintenance";
  }

  if (/\b(marketing|ads?|campaign)\b/.test(text)) {
    return "marketing";
  }

  if (/\b(sales|lead|pipeline)\b/.test(text)) {
    return "sales";
  }

  if (/\b(operations|ops|operational)\b/.test(text)) {
    return "operations";
  }

  return "custom";
};

const inferTaskChannelFromText = (task) => {
  const text = `${task?.title || ""} ${task?.description || ""} ${task?.input_prompt || ""} ${task?.result?.summary || ""} ${task?.result?.message || ""}`.toLowerCase();
  if (!text) {
    return "custom";
  }

  if (/\b(compliance|compliant|audit|license|certificate)\b/.test(text)) {
    return "compliance";
  }

  if (/\b(human\s*resources|hr)\b/.test(text)) {
    return "hr";
  }

  if (/\b(collections?|collection|invoice|overdue|late|payment|collection)\b/.test(text)) {
    return "collections";
  }

  if (/\b(leasing|lease|tenant|renewal|rent|eviction|move|vacancy)\b/.test(text)) {
    return "leasing";
  }

  if (/\b(maintenance|repair|work\s*order|dispatch|vendor|plumbing|hvac|issue)\b/.test(text)) {
    return "maintenance";
  }

  if (/\b(marketing|campaign|ads?|promotion|lead)\b/.test(text)) {
    return "marketing";
  }

  if (/\b(bookkeeping|accounting|financial|ledger|balance|expense|invoice)\b/.test(text)) {
    return "bookkeeping";
  }

  if (/\b(operations|ops|operational|scheduling|dispatch|workflow)\b/.test(text)) {
    return "operations";
  }

  if (/\b(itsm|it\s*support|it)\b/.test(text)) {
    return "itsm";
  }

  return "custom";
};

const resolveCanonicalTaskChannel = (task) => {
  const candidates = [
    task?.task_channel_value,
    task?.task_channel_code,
    task?.channel,
    task?.channel_code,
    task?.channel_value,
    task?.task_channel,
    task?.task_icon_key,
    task?.skill_type,
    task?.skill?.skill_type,
  ].filter((value) => value);

  const rawChannel = candidates.find((value) => Boolean(normalizeDashboardChannelCode(value) !== "custom")) ?? "";
  const normalizedChannel = normalizeDashboardChannelCode(rawChannel || null);
  const inferredFromText = inferTaskChannelFromText(task);
  if (
    normalizedChannel === "custom" ||
    normalizedChannel === "hr" && inferredFromText === "compliance"
  ) {
    return inferredFromText || "custom";
  }
  return normalizedChannel;
};

const coerceBoolean = (value) => {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return value === 1;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on";
  }
  return Boolean(value);
};

const extractProfileChannel = (profile) => {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
    return `${profile || ""}`;
  }
  const raw =
    `${profile.channel || profile.channel_value || profile.channelCode || profile.code || profile.value || ""}`.trim() ||
    `${profile.name || ""}`.trim();
  return raw;
};

const cleanProfileLabel = (profileName) => {
  const raw = `${profileName || ""}`.trim();
  if (!raw) return "";
  return raw.replace(/\s+agent$/i, "").trim();
};

const isActiveProfile = (profile) => {
  const raw = profile?.is_active;
  return Boolean(raw) && coerceBoolean(raw);
};

const buildDisplayLabel = (rawChannel) => {
  const normalized = `${rawChannel || ""}`.trim().toLowerCase();
  return AGENT_CHANNEL_LABELS[normalized] || `${normalized.charAt(0).toUpperCase()}${normalized.slice(1)}` || "Channel";
};

const resolveDashboardChannelIcon = (value) => {
  const resolved = normalizeDashboardChannelCode(value);
  return AGENT_CHANNEL_ICON_MAP[resolved] || AGENT_CHANNEL_ICON_MAP.custom;
};

const buildDashboardChannel = (profile, registryByKey = {}) => {
  const profileChannelKey = normalizeDashboardChannelCode(profile?.channel_key || profile?.channelKey || "");
  const channel = extractProfileChannel(profile);
  const normalized = normalizeDashboardChannelCode(channel);
  const inferredChannel = inferProfileChannelFromText(profile);
  const resolvedChannel =
    profileChannelKey !== "custom"
      ? profileChannelKey
      : normalized === "custom" || (normalized === "hr" && inferredChannel === "compliance")
      ? inferredChannel
      : normalized;
  const registryEntry = registryByKey[resolvedChannel];
  const profileLabel = registryEntry?.label || buildDisplayLabel(resolvedChannel);
  const nameLabel = cleanProfileLabel(profile?.name);
  const profileColor = profile?.icon_color || "";
  return {
    code: `profile:${profile?.id}`,
    channel_key: resolvedChannel || "custom",
    label: nameLabel || profileLabel,
    icon: resolveDashboardChannelIcon(resolvedChannel),
    color:
      registryEntry?.color ||
      profileColor ||
      AGENT_CHANNEL_COLORS[resolvedChannel] ||
      AGENT_CHANNEL_COLORS[normalized] ||
      "#64748b",
    profileId: profile?.id,
  };
};

const parseTaskText = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return `${value}`.trim();
  if (typeof value === "number") return `${value}`;
  if (Array.isArray(value)) {
    return value
      .map((entry) => parseTaskText(entry))
      .filter(Boolean)
      .join(" ");
  }
  if (typeof value === "object") {
    return parseTaskText(value.summary || value.message || value.text || "");
  }
  return "";
};

const isTaskFromAi = (task) => {
  const source = `${task?.source || ""}`.toLowerCase();
  const metadata = task?.metadata;
  return (
    source === "ai" ||
    source === "gpt" ||
    source === "llm" ||
    (metadata && typeof metadata === "object" && (metadata.ai_generated || metadata.generated_by || metadata?.source === "ai"))
  );
};

const pickTaskActionLabel = (payload, fallback = "Execute") => {
  if (Array.isArray(payload) && payload.length > 0) {
    return pickTaskActionLabel(payload[0], fallback);
  }

  if (typeof payload === "string") {
    return parseTaskText(payload) || fallback;
  }

  if (!payload || typeof payload !== "object") {
    return fallback;
  }

  return parseTaskText(payload.label || payload.action_label || payload.title || payload.name || fallback) || fallback;
};

const pickTaskActionType = (proposedAction, task) => {
  if (Array.isArray(proposedAction) && proposedAction.length > 0) {
    return pickTaskActionType(proposedAction[0], task);
  }
  if (typeof proposedAction === "string") {
    return parseTaskText(proposedAction);
  }
  if (proposedAction && typeof proposedAction === "object") {
    return parseTaskText(
      proposedAction.action_type || proposedAction.type || proposedAction.id || proposedAction.key
    );
  }
  return parseTaskText(task?.skill_type);
};

const pickRecommendedAction = (task) => {
  const proposedAction = task?.proposed_action;
  if (Array.isArray(task?.suggested_actions) && task.suggested_actions.length > 0) {
    const firstAction = task.suggested_actions[0];
    const firstText = parseTaskText(firstAction?.description || firstAction?.label || firstAction?.text);
    if (firstText) {
      return firstText;
    }
  }

  return (
    parseTaskText(task?.proposed_action?.description) ||
    parseTaskText(task?.proposed_action?.summary) ||
    parseTaskText(proposedAction?.title) ||
    parseTaskText(task?.result?.summary) ||
    parseTaskText(task?.result?.message) ||
    parseTaskText(task?.description) ||
    ""
  );
};

const normalizeAgentTask = (task) => {
  if (!task || typeof task !== "object") {
    return null;
  }

  const status = `${task.status || "pending"}`.toLowerCase();
  if (status && !ACTIVE_TASK_STATUSES.has(status)) {
    return null;
  }

  const channel = resolveCanonicalTaskChannel(task);
  const proposedAction = task?.proposed_action;
  const context = parseTaskText(task.result?.summary || task.result?.message || task.result);

  return {
    id: `${task.id}`,
    status,
    priority: normalizePriority(task.priority),
    channel_code: channel,
    title: parseTaskText(task.title) || "Untitled task",
    subtitle: parseTaskText(task.description || task.input_prompt),
    context: context || parseTaskText(task.description || task.input_prompt),
    recommended_action: pickRecommendedAction(task),
    action_label: pickTaskActionLabel(proposedAction, "Execute"),
    action_type: pickTaskActionType(proposedAction, task),
    ai_generated: isTaskFromAi(task),
    created_at: task.created_at || task.createdAt || new Date().toISOString(),
    _raw: task,
  };
};

const QUICK_ACTIONS = [
  "What's my vacancy rate?",
  "Show overdue tenants",
  "Revenue summary",
  "Scan all agents",
];

const LEASE_ROWS = [
  { unit: "9C Maple Ridge", tenant: "Sarah Chen", expires: "Mar 2", daysRemaining: 5, status: "Renewal sent" },
  { unit: "15A Sunset Villas", tenant: "Marcus Johnson", expires: "Mar 8", daysRemaining: 11, status: "No response" },
  { unit: "22B Oakwood", tenant: "Priya Sharma", expires: "Mar 14", daysRemaining: 17, status: "Negotiating" },
];

const TODAY_SCHEDULE_TYPES = ["tour", "work_order", "maintenance_request"];
const SCHEDULE_KIND_META = {
  tour: {
    label: "Tour",
    Icon: CalendarMonthOutlinedIcon,
  },
  work_order: {
    label: "Work Order",
    Icon: BuildRoundedIcon,
  },
  maintenance_request: {
    label: "Request",
    Icon: HandymanIcon,
  },
  default: {
    label: "Item",
    Icon: CalendarMonthOutlinedIcon,
  },
};

/* ─── Helpers ─── */
const formatRelativeTime = (isoDate) => {
  try {
    const diff = Date.now() - new Date(isoDate).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  } catch {
    return "";
  }
};

const startOfDay = (value = new Date()) => {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
};

const endOfDay = (value = new Date()) => {
  const date = new Date(value);
  date.setHours(23, 59, 59, 999);
  return date;
};

const normalizeScheduleKind = (value) => `${value || "item"}`.trim().toLowerCase();
const formatScheduleTime = (value) => {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(date);
};

const getScheduleKindMeta = (kind) => SCHEDULE_KIND_META[normalizeScheduleKind(kind)] || SCHEDULE_KIND_META.default;

const parseNextPage = (value) => {
  if (!value || typeof value !== "string") {
    return null;
  }
  const match = value.match(/[?&]page=(\d+)/);
  if (!match) {
    return null;
  }
  const nextPage = Number.parseInt(match[1], 10);
  return Number.isNaN(nextPage) || nextPage <= 0 ? null : nextPage;
};

const greetingForTime = () => {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
};

function normalizePriority(raw) {
  const v = `${raw || "medium"}`.toLowerCase();
  return PRIORITY_META[v] ? v : "medium";
}

/* ─── TaskRow component ─── */
function TaskRow({
  task,
  expanded,
  onToggle,
  onExecute,
  onDismiss,
  onDiscuss,
  isFading,
  isExecuting,
}) {
  const pri = normalizePriority(task.priority);
  const meta = PRIORITY_META[pri];
  const isUrgent = pri === "urgent";
  const contentRef = useRef(null);
  const [contentHeight, setContentHeight] = useState(0);

  useEffect(() => {
    if (expanded && contentRef.current) {
      setContentHeight(contentRef.current.scrollHeight);
    } else {
      setContentHeight(0);
    }
  }, [expanded]);

  const displayChannelCode = (task.channel_code || "GEN").toUpperCase();

  return (
    <div
      className={`tr ${expanded ? "tr-expanded" : ""} ${isFading ? "tr-fading" : ""} ${isExecuting ? "tr-executing" : ""}`}
      role="button"
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) {
          return;
        }
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle();
        }
      }}
      style={{
        background: isExecuting
          ? "rgba(34,197,94,.08)"
          : meta.rowBg,
      }}
    >
      {/* Collapsed row — always visible */}
      <div className="tr-main">
        <span className={`tr-dot ${isUrgent ? "tr-dot-urgent" : ""}`} style={{ background: meta.color }}>
          {isUrgent && <span className="tr-dot-pulse" style={{ background: meta.color }} />}
        </span>
          <span className="tr-code">{displayChannelCode}</span>
        <span className="tr-title" style={{ color: meta.redText ? meta.color : "#18181B", fontWeight: meta.bold ? 700 : 500 }}>
          {task.title}
        </span>
        {task.ai_generated && (
          <span className="tr-ai-badge">
            <AutoAwesomeRoundedIcon sx={{ fontSize: 8 }} />
            AI
          </span>
        )}
        <span className="tr-time">{formatRelativeTime(task.created_at)}</span>
        <ExpandMoreRoundedIcon
          className={`tr-chevron ${expanded ? "tr-chevron-up" : ""}`}
          sx={{ fontSize: 16, color: "#A1A1AA" }}
        />
      </div>

      {/* Expandable detail panel */}
      <div
        className="tr-detail"
        style={{
          maxHeight: expanded ? contentHeight : 0,
          opacity: expanded ? 1 : 0,
        }}
      >
        <div ref={contentRef} className="tr-detail-inner">
          <div className="tr-section">
            <span className="tr-section-label">CONTEXT</span>
            <p className="tr-context-text">{task.context}</p>
          </div>

          <div className="tr-section">
            <span className="tr-section-label">
              <AutoAwesomeRoundedIcon sx={{ fontSize: 9, color: "#18181B" }} />
              RECOMMENDED ACTION
            </span>
            <p className="tr-action-card">{task.recommended_action}</p>
          </div>

          <div className="tr-actions">
            <button
              className="tr-btn tr-btn-primary"
              onClick={(e) => { e.stopPropagation(); onExecute(task.id); }}
              disabled={isFading}
            >
              <CheckRoundedIcon sx={{ fontSize: 13 }} />
              {task.action_label || "Execute"}
            </button>
            <button
              className="tr-btn tr-btn-dismiss"
              onClick={(e) => { e.stopPropagation(); onDismiss(task.id); }}
              disabled={isFading}
            >
              Dismiss
            </button>
            <button
              className="tr-btn tr-btn-discuss"
              onClick={(e) => { e.stopPropagation(); onDiscuss(task); }}
              disabled={isFading}
            >
              <OnyxStone color="#18181B" size={10} />
              Discuss with Onyx
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── Main Dashboard ─── */
export default function Dashboard() {
  const { openCommandCenter, runCommandInCenter } = useCommandCenter();

  const [now, setNow] = useState(() => new Date());
  const [activeAgentFilter, setActiveAgentFilter] = useState(null);
  const [activeProfileChannels, setActiveProfileChannels] = useState([]);
  const [channelRegistryByKey, setChannelRegistryByKey] = useState({});
  const [tasks, setTasks] = useState([]);
  const [taskLoading, setTaskLoading] = useState(false);
  const [taskError, setTaskError] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [executingId, setExecutingId] = useState(null);
  const [fadingId, setFadingId] = useState(null);
  const [todayTab, setTodayTab] = useState("leases");
  const [todayScheduleItems, setTodayScheduleItems] = useState([]);
  const [todayScheduleLoading, setTodayScheduleLoading] = useState(false);
  const [todayScheduleError, setTodayScheduleError] = useState("");

  // Clock update
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  // Esc to collapse
  useEffect(() => {
    if (!expandedId) return;
    const handler = (e) => { if (e.key === "Escape") setExpandedId(null); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [expandedId]);

  const loadActiveProfileChannels = useCallback(async () => {
    try {
      const [response, registry] = await Promise.all([getAgentProfiles(), loadChannelRegistry()]);
      const profiles = extractList(response);
      setChannelRegistryByKey(registry?.byKey || {});
      const activeProfiles = Array.isArray(profiles)
        ? profiles.filter(isActiveProfile)
        : [];
      const next = activeProfiles
        .map((profile) => buildDashboardChannel(profile, registry?.byKey || {}))
        .filter((entry) => entry && Boolean(entry.code))
        .sort((a, b) => {
          const labelA = `${a.label || ""}`.toLowerCase();
          const labelB = `${b.label || ""}`.toLowerCase();
          return labelA.localeCompare(labelB);
        });

      setActiveProfileChannels(next);
    } catch (error) {
      console.error("Failed to load active agent channels", error);
      setActiveProfileChannels([]);
    }
  }, []);

  const loadActiveTasks = useCallback(async () => {
    setTaskLoading(true);
    setTaskError("");
    try {
      const normalizedTasks = await loadActionableTasks({ pageSize: 100 });
      setTasks(normalizedTasks);
    } catch (error) {
      console.error("Failed to load agent tasks", error);
      setTaskError("Unable to load agent tasks right now.");
      setTasks([]);
    } finally {
      setTaskLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadActiveProfileChannels();
  }, [loadActiveProfileChannels]);

  useEffect(() => {
    void loadActiveTasks();
  }, [loadActiveTasks]);

  useEffect(() => {
    if (!activeAgentFilter) return;
    const valid = activeProfileChannels.some((channel) => channel.code === activeAgentFilter);
    if (!valid) {
      setActiveAgentFilter(null);
    }
  }, [activeProfileChannels, activeAgentFilter]);

  const loadTodayScheduleItems = useCallback(async () => {
    setTodayScheduleLoading(true);
    setTodayScheduleError("");
    const requestStart = startOfDay(new Date());
    const requestEnd = endOfDay(new Date());

    try {
      let page = 1;
      let totalCalls = 0;
      const allItems = [];
      const pageSize = 250;
      const requestParams = {
        start: requestStart,
        end: requestEnd,
        types: TODAY_SCHEDULE_TYPES,
        page_size: pageSize,
      };

      while (true) {
        totalCalls += 1;
        if (totalCalls > 128) {
          throw new Error("Pagination cap exceeded while loading today's schedule.");
        }

        const response = await getScheduleItems({ ...requestParams, page });
        const batch = Array.isArray(response?.results) ? response.results : [];
        allItems.push(...batch);

        const doneByCount =
          typeof response?.count === "number" &&
          typeof response?.page_size === "number" &&
          allItems.length >= response.count;

        const nextPage = parseNextPage(response?.next);
        if (nextPage && nextPage > page) {
          page = nextPage;
          continue;
        }

        if (!doneByCount && batch.length === requestParams.page_size) {
          page += 1;
          continue;
        }
        break;
      }

      const normalizedItems = allItems
        .map((item) => {
          if (!item || !item.start_at) return null;
          const start = new Date(item.start_at);
          if (Number.isNaN(start.getTime())) return null;
          return { ...item, _startAt: start };
        })
        .filter(Boolean)
        .sort((left, right) => left._startAt.getTime() - right._startAt.getTime());

      setTodayScheduleItems(normalizedItems);
    } catch (error) {
      console.error("Failed to load today's schedule", error);
      setTodayScheduleError("Unable to load today’s schedule right now.");
      setTodayScheduleItems([]);
    } finally {
      setTodayScheduleLoading(false);
    }
  }, []);

  useEffect(() => {
    if (todayTab === "schedule") {
      void loadTodayScheduleItems();
    }
  }, [loadTodayScheduleItems, todayTab]);

  const greeting = useMemo(() => greetingForTime(), [now]);
  const dateStr = now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const timeStr = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true });

  const profileCounts = useMemo(() => {
    const counts = {};
    activeProfileChannels.forEach((ch) => { counts[ch.code] = 0; });
    tasks.forEach((t) => {
      const profileId = t?.agentProfileId;
      if (profileId === null || profileId === undefined || Number.isNaN(Number(profileId))) {
        return;
      }
      const profileKey = `profile:${Number(profileId)}`;
      if (counts[profileKey] !== undefined) {
        counts[profileKey] += 1;
      }
    });
    return counts;
  }, [activeProfileChannels, tasks]);

  const visibleTasks = useMemo(() => {
    let filtered = tasks.filter((task) => ACTIVE_TASK_STATUSES.has(`${task.status || "pending"}`.toLowerCase()));
    if (activeAgentFilter && activeAgentFilter.startsWith("profile:")) {
      const selectedId = Number.parseInt(activeAgentFilter.split(":")[1], 10);
      filtered = filtered.filter((t) => Number(t?.agentProfileId) === selectedId);
    }
    filtered.sort((a, b) => PRIORITY_META[a.priority].order - PRIORITY_META[b.priority].order);
    return filtered;
  }, [tasks, activeAgentFilter]);

  const urgentCount = visibleTasks.filter((t) => t.priority === "urgent").length;

  const onOpenCC = useCallback(() => {
    openCommandCenter?.() || runCommandInCenter?.("");
  }, [openCommandCenter, runCommandInCenter]);

  const onRunPrompt = useCallback((prompt) => {
    runCommandInCenter?.(prompt.trim());
  }, [runCommandInCenter]);

  const onDiscuss = useCallback((task) => {
    const prompt = [
      `I need your advice on this ${task.channel_code || "pending"} task:`,
      "",
      `Title: ${task.title || "Untitled task"}`,
      task.context ? `Context: ${task.context}` : "",
      task.recommended_action ? `Suggested action: ${task.recommended_action}` : "",
      "",
      "What should I do about this? Explain the situation, the risk of inaction, and your recommended next step. Do NOT execute any actions — just advise me.",
    ]
      .filter(Boolean)
      .join("\n");
    runCommandInCenter?.(prompt);
  }, [runCommandInCenter]);

  const onExecute = useCallback(async (taskId) => {
    if (!taskId || executingId || fadingId) return;
    setExecutingId(taskId);
    try {
      await executeAgentTask(taskId);
      setTimeout(() => {
        setFadingId(taskId);
      }, 220);
      setTimeout(() => {
        setTasks((prev) => prev.filter((task) => task.id !== taskId));
        setFadingId((current) => (current === taskId ? null : current));
        setExpandedId((current) => (current === taskId ? null : current));
      }, 520);
    } catch (error) {
      console.error("Failed to execute task", error);
    } finally {
      setExecutingId(null);
    }
  }, [executingId, fadingId]);

  const onDismiss = useCallback(async (taskId) => {
    if (!taskId || fadingId || executingId) return;
    try {
      await dismissAgentTask(taskId);
      setFadingId(taskId);
      setTimeout(() => {
        setTasks((prev) => prev.filter((task) => task.id !== taskId));
        setFadingId((current) => (current === taskId ? null : current));
        setExpandedId((current) => (current === taskId ? null : current));
      }, 260);
    } catch (error) {
      console.error("Failed to dismiss task", error);
      setFadingId(null);
      setExpandedId((current) => (current === taskId ? null : current));
    }
  }, [fadingId, executingId]);

  return (
    <div className="ox-dashboard">
      {/* ═══ HERO ═══ */}
      <div className="ox-hero">
        <div className="ox-hero-bg" />
        <div className="ox-hero-content">
          <h1 className="ox-greeting">{greeting}</h1>
          <p className="ox-date">{dateStr} · {timeStr}</p>

          <button className="ox-search-bar" onClick={onOpenCC} type="button">
            <OnyxStone color="#111118" size={17} />
            <span className="ox-search-text">Ask Onyx anything or give a command…</span>
            <kbd className="ox-kbd">/</kbd>
          </button>

          <div className="ox-chips">
            {QUICK_ACTIONS.map((q) => (
              <button key={q} className="ox-chip" onClick={() => onRunPrompt(q)} type="button">{q}</button>
            ))}
          </div>
        </div>
      </div>

      {/* ═══ AGENT ROW ═══ */}
      <div className="ox-agent-row">
        {activeProfileChannels.map((ch) => {
          const Icon = ch.icon;
          const active = activeAgentFilter === ch.code;
          const count = profileCounts[ch.code] || 0;
          return (
            <button
              key={ch.code}
              className={`ox-agent ${active ? "ox-agent-active" : ""}`}
              onClick={() => setActiveAgentFilter((p) => (p === ch.code ? null : ch.code))}
              type="button"
            >
              <div
                className="ox-agent-icon"
                style={{
                  background: active ? `${ch.color}0C` : "#F4F4F5",
                  borderColor: active ? `${ch.color}28` : "transparent",
                }}
              >
                <Icon sx={{ fontSize: 17, color: active ? ch.color : "#A1A1AA" }} />
                {count > 0 && (
                  <span className="ox-agent-badge" style={{ background: active ? ch.color : "#52525B" }}>
                    {count}
                  </span>
                )}
              </div>
              <span className="ox-agent-label" style={{ color: active ? "#18181B" : "#71717A" }}>
                {ch.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* ═══ PANELS ═══ */}
      <div className="ox-panels">
        {/* Agent Scanner */}
        <div className="ox-panel">
          <div className="ox-panel-header">
            <div className="ox-panel-header-left">
              <h2 className="ox-panel-title">Agent Scanner</h2>
              <span className="ox-panel-count">{visibleTasks.length}</span>
              {urgentCount > 0 && <span className="ox-panel-urgent">{urgentCount} urgent</span>}
            </div>
            <div className="ox-panel-header-right">
              {activeAgentFilter && (
                <button className="ox-filter-clear" onClick={() => setActiveAgentFilter(null)} type="button">
                  Clear ×
                </button>
              )}
            </div>
          </div>

          <div className="ox-task-feed">
            {taskLoading ? (
              <div className="ox-empty">
                <CheckRoundedIcon sx={{ fontSize: 18, color: "#71717A" }} />
                <span>Loading live agent tasks...</span>
              </div>
            ) : taskError ? (
              <div className="ox-empty">
                <span style={{ color: "#DC2626" }}>{taskError}</span>
              </div>
            ) : visibleTasks.length === 0 ? (
              <div className="ox-empty">
                <CheckRoundedIcon sx={{ fontSize: 18, color: "#22C55E" }} />
                <span>All clear — no pending tasks{activeAgentFilter ? " for this agent" : ""}.</span>
              </div>
            ) : (
              visibleTasks.slice(0, 10).map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  expanded={expandedId === task.id}
                  onToggle={() => setExpandedId((p) => (p === task.id ? null : task.id))}
                  onExecute={onExecute}
                  onDismiss={onDismiss}
                  onDiscuss={onDiscuss}
                  isFading={fadingId === task.id}
                  isExecuting={executingId === task.id}
                />
              ))
            )}
          </div>
        </div>

        {/* Today panel */}
        <div className="ox-panel ox-panel-today">
          <div className="ox-panel-header">
            <div className="ox-panel-header-left">
              <CalendarMonthOutlinedIcon sx={{ fontSize: 14, color: "#71717A" }} />
              <h2 className="ox-panel-title">Today</h2>
            </div>
            <div className="ox-today-tabs">
              <button
                className={`ox-tab ${todayTab === "schedule" ? "ox-tab-active" : ""}`}
                onClick={() => setTodayTab("schedule")}
                type="button"
              >
                Schedule
              </button>
              <button
                className={`ox-tab ${todayTab === "leases" ? "ox-tab-active" : ""}`}
                onClick={() => setTodayTab("leases")}
                type="button"
              >
                Leases
              </button>
            </div>
          </div>

          {todayTab === "schedule" ? (
            <div className="ox-schedule-list">
              {todayScheduleLoading ? (
                <div className="ox-empty">
                  <CheckRoundedIcon sx={{ fontSize: 18, color: "#71717A" }} />
                  <span>Loading today’s schedule...</span>
                </div>
              ) : todayScheduleError ? (
                <div className="ox-empty">
                  <span style={{ color: "#DC2626" }}>{todayScheduleError}</span>
                </div>
              ) : todayScheduleItems.length === 0 ? (
                <div className="ox-schedule-empty">
                  <CalendarMonthOutlinedIcon sx={{ fontSize: 18, color: "#A1A1AA" }} />
                  <span>Nothing scheduled for today</span>
                </div>
              ) : (
                todayScheduleItems.map((item) => {
                  const kindMeta = getScheduleKindMeta(item.kind);
                  const Icon = kindMeta.Icon;
                  return (
                    <div className="ox-schedule-item" key={item.id}>
                      <span className="ox-schedule-time">{formatScheduleTime(item._startAt)}</span>
                      <span className="ox-schedule-type">
                        <Icon sx={{ fontSize: 14, color: "#A1A1AA" }} />
                        {kindMeta.label}
                      </span>
                      <div className="ox-schedule-info">
                        <div className="ox-schedule-item-title" title={item.title}>{item.title || "Schedule item"}</div>
                        <div className="ox-schedule-meta">
                          {item.property_name || "Unassigned property"}
                          {item.unit ? ` • Unit ${item.unit}` : ""}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <div className="ox-leases">
              <div className="ox-lease-header">
                <span className="ox-lease-h" style={{ flex: 1.4 }}>Unit / Tenant</span>
                <span className="ox-lease-h" style={{ flex: 0.7 }}>Expires</span>
                <span className="ox-lease-h" style={{ flex: 0.9 }}>Status</span>
              </div>
              {LEASE_ROWS.map((row, i) => (
                <div className="ox-lease-row" key={i}>
                  <div style={{ flex: 1.4 }}>
                    <div className="ox-lease-unit">{row.unit}</div>
                    <div className="ox-lease-tenant">{row.tenant}</div>
                  </div>
                  <div style={{ flex: 0.7 }}>
                    <div className="ox-lease-exp">{row.expires}</div>
                    <div className={`ox-lease-days ${row.daysRemaining <= 7 ? "ox-lease-days-urgent" : ""}`}>
                      {row.daysRemaining}d left
                    </div>
                  </div>
                  <div style={{ flex: 0.9 }}>
                    <span className={`ox-lease-status ${row.status === "No response" ? "ox-lease-status-warn" : ""}`}>
                      {row.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
