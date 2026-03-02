import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Chip,
  FormControl,
  FormControlLabel,
  FormGroup,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import BuildRoundedIcon from "@mui/icons-material/BuildRounded";
import RefreshIcon from "@mui/icons-material/Refresh";
import CollectionsBookmarkIcon from "@mui/icons-material/CollectionsBookmark";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";
import ScheduleIcon from "@mui/icons-material/Schedule";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import StorageIcon from "@mui/icons-material/Storage";
import EditIcon from "@mui/icons-material/Edit";
import FunctionsIcon from "@mui/icons-material/Functions";
import EmailIcon from "@mui/icons-material/Email";
import NotificationsIcon from "@mui/icons-material/Notifications";
import ChatIcon from "@mui/icons-material/Chat";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import NoteAddIcon from "@mui/icons-material/NoteAdd";
import CategoryIcon from "@mui/icons-material/Category";
import LeaderboardIcon from "@mui/icons-material/Leaderboard";
import SummarizeIcon from "@mui/icons-material/Summarize";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import TipsAndUpdatesIcon from "@mui/icons-material/TipsAndUpdates";
import HowToRegIcon from "@mui/icons-material/HowToReg";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import ScoreIcon from "@mui/icons-material/Score";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import FollowTheSignsIcon from "@mui/icons-material/FollowTheSigns";
import EventRepeatIcon from "@mui/icons-material/EventRepeat";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import ExitToAppIcon from "@mui/icons-material/ExitToApp";
import HandymanIcon from "@mui/icons-material/Handyman";
import EngineeringIcon from "@mui/icons-material/Engineering";
import PriceCheckIcon from "@mui/icons-material/PriceCheck";
import ChecklistIcon from "@mui/icons-material/Checklist";
import WarningIcon from "@mui/icons-material/Warning";
import MarkEmailReadIcon from "@mui/icons-material/MarkEmailRead";
import AccountTreeIcon from "@mui/icons-material/AccountTree";
import AnalyticsIcon from "@mui/icons-material/Analytics";
import ShieldIcon from "@mui/icons-material/Shield";
import FactCheckIcon from "@mui/icons-material/FactCheck";
import HealthAndSafetyIcon from "@mui/icons-material/HealthAndSafety";
import QuestionAnswerIcon from "@mui/icons-material/QuestionAnswer";
import ReviewsIcon from "@mui/icons-material/Reviews";
import GavelIcon from "@mui/icons-material/Gavel";
import PhotoCameraIcon from "@mui/icons-material/PhotoCamera";
import CompareArrowsIcon from "@mui/icons-material/CompareArrows";
import {
  createAgentProfile,
  deleteAgentProfile,
  deleteCustomSkill,
  getAgentActivityLog,
  getAgentProfiles,
  getCustomSkills,
  getSkillsLibrary,
  createCustomSkill,
  updateCustomSkill,
  scanAgentTasks,
  updateAgentProfile,
  getAgentTasks,
} from "../services/api";
import SkillBuilder from "../components/SkillBuilder";
import SkillsTab, { ERP_CHANNELS, ERP_CHANNEL_COLORS } from "../components/SkillsTab";

const AGENT_TEXT_BLACK = "#111118";
const AGENT_BLACK_HOVER = "#0F172A";
const AGENT_ACTIVE_BADGE_BG = "rgba(107,114,128,0.16)";
const AGENT_ACTIVE_BADGE_TEXT = "#6B7280";

const AGENT_CHANNEL_OPTIONS = [
  { value: "marketing", label: "Marketing", code: "MKT", icon: CampaignRoundedIcon },
  { value: "sales", label: "Sales", code: "SAL", icon: DescriptionRoundedIcon },
  { value: "operations", label: "Operations", code: "OPS", icon: BuildRoundedIcon },
  { value: "finance", label: "Finance", code: "FIN", icon: AccountBalanceWalletOutlinedIcon },
  { value: "hr", label: "HR", code: "HR", icon: HowToRegIcon },
  { value: "itsm", label: "ITSM", code: "IT", icon: HandymanIcon },
];

const CHANNEL_COLORS = {
  marketing: "#ec4899",
  sales: "#3b82f6",
  operations: "#10b981",
  finance: "#8b5cf6",
  hr: "#f43f5e",
  itsm: "#f59e0b",
};

const SCAN_FREQUENCY_OPTIONS = [
  { value: "manual", label: "Manual only" },
  { value: "15m", label: "Every 15 minutes" },
  { value: "30m", label: "Every 30 minutes" },
  { value: "1h", label: "Every hour" },
  { value: "4h", label: "Every 4 hours" },
  { value: "daily", label: "Once daily" },
];

const TRIGGER_MODE_OPTIONS = [
  { value: "manual", label: "Manual" },
  { value: "periodic", label: "Periodic" },
  { value: "always_on", label: "Always On" },
];

const AUTONOMY_LEVEL_OPTIONS = [
  { value: "full", label: "Full" },
  { value: "semi", label: "Semi" },
  { value: "approval_required", label: "Approval Required" },
];

const THINKING_LEVEL_OPTIONS = [
  { value: "fast", label: "Fast" },
  { value: "standard", label: "Standard" },
  { value: "deep", label: "Deep" },
];

const COMMUNICATION_GATE_OPTIONS = [
  { value: "none", label: "None" },
  { value: "external_only", label: "External Only" },
  { value: "legal_only", label: "Legal Only" },
  { value: "all", label: "All" },
];

const EVENT_OPTIONS_BY_CHANNEL = {
  finance: [
    "collections.overdue_rent",
    "collections.rent_due_reminder",
    "collections.payment_failed",
    "bookkeeping.missing_rent_charges",
    "bookkeeping.pending_imported_transactions",
    "bookkeeping.open_accounting_period",
    "payment.received",
  ],
  sales: [
    "leasing.lease_expiring_soon",
    "leasing.application_pending_review",
    "leasing.lease_signature_stale",
    "lease.signed",
  ],
  operations: [
    "maintenance.request_created",
    "maintenance.request_completed",
    "maintenance.request_unassigned",
    "maintenance.emergency_request_open",
    "maintenance.work_order_stalled",
  ],
  hr: [
    "compliance.lease_signature_stale",
    "compliance.missing_lease_document",
    "compliance.missing_screening_records",
  ],
  marketing: [
    "marketing.lead_followup_overdue",
    "marketing.stale_listing",
  ],
  itsm: [],
  custom: [],
};

const CHANNEL_DESCRIPTIONS = {
  marketing: "Track outreach, campaigns, listings, and promotion tasks.",
  sales: "Manage leads, leasing pipeline, proposals, and conversions.",
  operations: "Prioritize work orders, maintenance, scheduling, and assets.",
  finance: "Review bookkeeping, collections, billing, and reconciliation.",
  hr: "Monitor compliance, onboarding, certifications, and policies.",
  itsm: "Triage tickets, track SLAs, and manage IT assets.",
};

const AGENT_CHANNEL_ALIASES = {
  marketing: "marketing", mkt: "marketing",
  sales: "sales", sal: "sales",
  leasing: "sales", lease: "sales", lea: "sales",
  operations: "operations", ops: "operations",
  maintenance: "operations", mnt: "operations",
  finance: "finance", fin: "finance",
  collections: "finance", collection: "finance", col: "finance",
  bookkeeping: "finance", accounting: "finance", acc: "finance",
  hr: "hr",
  compliance: "hr", cmp: "hr",
  itsm: "itsm",
  custom: "custom",
};

const normalizeAgentChannelValue = (value) => {
  const raw = `${value || ""}`.trim();
  if (!raw) {
    return "custom";
  }
  return AGENT_CHANNEL_ALIASES[raw] || AGENT_CHANNEL_ALIASES[raw.toLowerCase()] || raw.toLowerCase();
};

const normalizeScanFrequency = (scanFrequency, scanInterval) => {
  const frequency = `${scanFrequency || ""}`.trim();
  if (frequency) {
    return frequency;
  }
  const interval = `${scanInterval || ""}`.trim();
  return {
    manual: "manual",
    "15min": "15m",
    "30m": "30m",
    "1hour": "1h",
    "4h": "4h",
    daily: "daily",
  }[interval] || "1h";
};

const scanFrequencyToInterval = (scanFrequency) => {
  const frequency = `${scanFrequency || ""}`.trim();
  return {
    manual: "manual",
    "15m": "15min",
    "30m": "30m",
    "1h": "1hour",
    "4h": "4h",
    daily: "daily",
  }[frequency] || "1hour";
};

const normalizeSubscribedEvents = (value) => {
  if (!Array.isArray(value)) {
    return [];
  }
  const seen = new Set();
  const normalized = [];
  value.forEach((entry) => {
    const next = `${entry || ""}`.trim();
    if (!next || seen.has(next)) {
      return;
    }
    seen.add(next);
    normalized.push(next);
  });
  return normalized;
};

const getChannelLabel = (value, options = AGENT_CHANNEL_OPTIONS) => {
  const option = options.find((entry) => entry.value === value);
  if (option) {
    return option.label;
  }
  const normalized = normalizeAgentChannelValue(value);
  const fallback = options.find((entry) => entry.value === normalized);
  if (fallback) {
    return fallback.label;
  }
  return `${`${normalized}`.charAt(0).toUpperCase()}${`${normalized}`.slice(1)}` || "Channel";
};

const CHANNEL_ICON_MAP = {
  marketing: CampaignRoundedIcon,
  sales: DescriptionRoundedIcon,
  operations: BuildRoundedIcon,
  finance: AccountBalanceWalletOutlinedIcon,
  hr: HowToRegIcon,
  itsm: HandymanIcon,
};

const CHANNEL_ICON_NAME_MAP = {
  Campaign: CampaignRoundedIcon,
  CampaignRounded: CampaignRoundedIcon,
  Handshake: DescriptionRoundedIcon,
  DescriptionRounded: DescriptionRoundedIcon,
  Build: BuildRoundedIcon,
  BuildRounded: BuildRoundedIcon,
  AccountBalance: AccountBalanceWalletOutlinedIcon,
  AccountBalanceWalletOutlined: AccountBalanceWalletOutlinedIcon,
  HowToReg: HowToRegIcon,
  Handyman: HandymanIcon,
};

const resolveApiChannelIcon = (value, iconName) => {
  if (typeof iconName === "string" && CHANNEL_ICON_NAME_MAP[iconName]) {
    return CHANNEL_ICON_NAME_MAP[iconName];
  }
  return CHANNEL_ICON_MAP[value] || null;
};

const resolveChannelOptions = (channels) => {
  if (!Array.isArray(channels) || channels.length === 0) {
    return AGENT_CHANNEL_OPTIONS;
  }

  const fallbackByValue = AGENT_CHANNEL_OPTIONS.reduce((acc, option) => {
    acc[option.value] = option;
    return acc;
  }, {});

  const options = channels
    .map((channel) => {
      if (!channel || typeof channel !== "object") {
        return null;
      }
      const value = `${channel.value || ""}`.trim().toLowerCase();
      if (!value) {
        return null;
      }
      const normalized = normalizeAgentChannelValue(value);
      const fallback = fallbackByValue[normalized];
      return {
        value: normalized,
        label: `${channel.label || fallback?.label || normalized}`.trim(),
        code: `${channel.code || fallback?.code || value.substring(0, 3).toUpperCase()}`.trim(),
        icon: resolveApiChannelIcon(normalized, `${channel.icon || ""}`.trim()) || fallback?.icon || SmartToyIcon,
      };
    })
    .filter(Boolean);

  if (options.length === 0) {
    return AGENT_CHANNEL_OPTIONS;
  }

  const deduped = new Map();
  options.forEach((option) => {
    if (option?.value) {
      deduped.set(option.value, option);
    }
  });
  return Array.from(deduped.values());
};

const ChannelIconBox = ({ channel, size = 34, variant = "channel" }) => {
  const isNeutral = variant === "neutral";
  const color = isNeutral ? "text.disabled" : CHANNEL_COLORS[channel] || "#9ca3af";
  const boxBg = isNeutral ? "action.hover" : `${CHANNEL_COLORS[channel] || "#9ca3af"}12`;
  const IconComponent = CHANNEL_ICON_MAP[channel];
  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: 1.5,
        flexShrink: 0,
        bgcolor: boxBg,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {IconComponent ? <IconComponent sx={{ fontSize: size * 0.5, color }} /> : <SmartToyIcon sx={{ fontSize: size * 0.5, color: "text.disabled" }} />}
    </Box>
  );
};

const normalizeProfileSkills = (skills) => {
  if (!Array.isArray(skills)) {
    return [];
  }
  const seen = new Set();
  return skills
    .map((skill) => `${skill?.id ?? skill?.slug ?? skill?.code ?? skill?.key ?? skill?.name ?? ""}`)
    .map((key) => key.trim())
    .filter((key) => key && !seen.has(key) && seen.add(key));
};

const getSkillKey = (skill) => {
  if (skill === null || skill === undefined) return "";
  if (typeof skill === "string" || typeof skill === "number") {
    return `${skill}`.trim();
  }
  return `${skill.id || skill.slug || skill.code || skill.key || skill.name || ""}`.trim();
};

const getCanonicalSkillKey = (skill) => {
  const canonicalKey = getSkillKey(skill?.canonical_key);
  return canonicalKey || getSkillKey(skill);
};

const dedupeSkillsByCanonical = (skills = []) => {
  if (!Array.isArray(skills)) {
    return [];
  }
  const deduped = [];
  const seen = new Set();
  for (const skill of skills) {
    const key = getCanonicalSkillKey(skill);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    deduped.push(skill);
  }
  return deduped;
};

const getSkillName = (skill) => {
  if (skill === null || skill === undefined) return "Skill";
  if (typeof skill === "string" || typeof skill === "number") {
    return `${skill}`.trim();
  }
  return `${skill.name || skill.label || skill.title || skill.code || skill.slug || "Skill"}`;
};

const getSkillDescription = (skill) => {
  if (!skill || typeof skill !== "object") return "";
  return `${skill.description || skill.summary || skill.help_text || ""}`;
};

const getSkillLayer = (skill) => {
  const layer = `${skill?.layer || ""}`.trim().toLowerCase();
  if (layer) {
    return layer;
  }
  const type = `${skill?.type || ""}`.trim().toLowerCase();
  if (type === "primitive") {
    return "reasoning";
  }
  if (type === "industry") {
    return "industry";
  }
  return "tool_use";
};

const isCatalogSkillAvailable = (skill) => {
  if (!skill) return false;
  if (typeof skill.available === "boolean") {
    return skill.available;
  }
  return `${skill.status || ""}` === "active";
};

const isReasoningSkill = (skill) => getSkillLayer(skill) === "reasoning";

const extractList = (responseLike) => {
  const payload = responseLike?.data ?? responseLike;
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (payload && typeof payload === "object") {
    const firstArrayKey = Object.keys(payload).find((key) => Array.isArray(payload[key]));
    if (firstArrayKey) return payload[firstArrayKey];
  }
  return [];
};

const formatRelativeTime = (ts, relativeNow = Date.now()) => {
  if (!ts) return "--";
  const parsed = new Date(ts).getTime();
  if (Number.isNaN(parsed)) return "--";
  const diffSeconds = Math.max(0, Math.floor((relativeNow - parsed) / 1000));
  if (diffSeconds < 60) return "just now";
  if (diffSeconds < 3600) {
    const minutes = Math.floor(diffSeconds / 60);
    return `${minutes} min${minutes === 1 ? "" : "s"} ago`;
  }
  if (diffSeconds < 86400) {
    const hours = Math.floor(diffSeconds / 3600);
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }
  const days = Math.floor(diffSeconds / 86400);
  return `${days} day${days === 1 ? "" : "s"} ago`;
};

const formatTimeAgo = (dateStr) => {
  if (!dateStr) return "Never";
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
  if (diff < 1) return "Just now";
  if (diff < 60) return `${diff}m ago`;
  if (diff < 1440) return `${Math.floor(diff / 60)}h ago`;
  return `${Math.floor(diff / 1440)}d ago`;
};

/* ─── Section Header inside the config dialog ─── */
const ConfigSectionHeader = ({ icon: Icon, label }) => (
  <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 2.5, mb: 1.5 }}>
    {Icon && <Icon sx={{ fontSize: 16, color: "text.disabled" }} />}
    <Typography sx={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "text.disabled" }}>
      {label}
    </Typography>
    <Box sx={{ flex: 1, height: "1px", bgcolor: "divider", ml: 0.5 }} />
  </Box>
);

function AgentManager() {
  const [activeTab, setActiveTab] = useState(0);
  const [agentProfiles, setAgentProfiles] = useState([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [skillsData, setSkillsData] = useState({
    primitives: [],
    erp_skills: [],
    industry_skills: [],
    channel_skill_map: {},
    channels: [],
  });
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [customSkills, setCustomSkills] = useState([]);
  const [customSkillsLoading, setCustomSkillsLoading] = useState(true);
  const [agentDialogOpen, setAgentDialogOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState(null);
  const [agentForm, setAgentForm] = useState({
    name: "",
    channel: "finance",
    icon_color: CHANNEL_COLORS.finance,
    description: "",
    is_active: true,
    scan_frequency: "1h",
    auto_execute: false,
    trigger_mode: "periodic",
    autonomy_level: "approval_required",
    thinking_level: "standard",
    communication_gate: "external_only",
    approval_threshold_amount: "",
    subscribed_events: [],
    skills: [],
  });
  const [agentFormError, setAgentFormError] = useState("");
  const [agentSaving, setAgentSaving] = useState(false);
  const [agentDeleting, setAgentDeleting] = useState(false);
  const [runAllLoading, setRunAllLoading] = useState(false);
  const [busyByAgentId, setBusyByAgentId] = useState({});
  const [relativeNow, setRelativeNow] = useState(Date.now());
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });
  const [skillBuilderOpen, setSkillBuilderOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState(null);
  const [skillSaving, setSkillSaving] = useState(false);
  const [activityLog, setActivityLog] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityFilter, setActivityFilter] = useState("all");
  const [justActivatedId, setJustActivatedId] = useState(null);
  const [agentPendingTaskCounts, setAgentPendingTaskCounts] = useState({});
  const isAgentsTab = activeTab === 0;
  const isSkillsTab = activeTab === 1;
  const tabHeader = isAgentsTab
    ? {
        title: "Agent Manager",
        subtitle: "Configure agent channels, skills, and automation rules",
      }
    : isSkillsTab
      ? {
          title: "Skills Library",
          subtitle: "Browse and manage agent capabilities across all tiers",
        }
      : {
          title: "Activity Log",
          subtitle: "Monitor agent scans, task creation, and skill execution",
        };
  const channelOptions = useMemo(() => {
    return resolveChannelOptions(skillsData.channels);
  }, [skillsData.channels]);

  const channelOrder = useMemo(() => {
    return channelOptions.reduce((acc, option, index) => {
      acc[option.value] = index;
      return acc;
    }, {});
  }, [channelOptions]);

  const allSkills = useMemo(() => {
    return dedupeSkillsByCanonical([
      ...(Array.isArray(skillsData.primitives) ? skillsData.primitives : []),
      ...(Array.isArray(skillsData.erp_skills) ? skillsData.erp_skills : []),
      ...(Array.isArray(skillsData.industry_skills) ? skillsData.industry_skills : []),
    ]);
  }, [skillsData]);

  const allSkillsByKey = useMemo(() => {
    const map = {};
    for (const skill of allSkills) {
      const key = getSkillKey(skill);
      if (key && !map[key]) {
        map[key] = skill;
      }
      const canonicalKey = getSkillKey(skill?.canonical_key);
      if (canonicalKey && !map[canonicalKey]) {
        map[canonicalKey] = skill;
      }
    }
    return map;
  }, [allSkills]);

  const getDefaultSkillsForChannel = (channel) => {
    const normalized = normalizeAgentChannelValue(channel);
    const defaults = [];
    const seen = new Set();

    for (const skill of allSkills) {
      const isReasoning = isReasoningSkill(skill);
      const key = getCanonicalSkillKey(skill);
      if (!key) {
        continue;
      }

      if (seen.has(key)) {
        continue;
      }

      const isAvailable = isReasoning
        ? true
        : isCatalogSkillAvailable(skill)
        && ( !Array.isArray(skill?.channels)
          || skill.channels.length === 0
          || skill.channels.includes(normalized));

      if (!isAvailable) {
        continue;
      }

      seen.add(key);
      defaults.push(key);
    }

    return defaults;
  };

  const getProfileTaskCount = (profile) => {
    const candidates = [
      profile?.task_count,
      profile?.pending_task_count,
      profile?.pending_tasks,
      profile?.tasks_count,
      profile?.tasks?.length,
      profile?.stats?.pending_tasks,
    ];
    for (const candidate of candidates) {
      const parsed = Number(candidate);
      if (Number.isFinite(parsed)) {
        return Math.max(0, parsed);
      }
    }
    return 0;
  };

  const getProfileSkillCount = (profile) => {
    return normalizeProfileSkills(profile?.skills).length;
  };

  const getProfilesForTaskCountLoad = (profiles = []) => {
    return Array.isArray(profiles) ? profiles : [];
  };

  const loadAgentTaskCounts = async (profiles = []) => {
    const sourceProfiles = getProfilesForTaskCountLoad(profiles);
    const channels = [...new Set(
      sourceProfiles
        .map((agent) => normalizeAgentChannelValue(agent?.channel))
        .filter((value) => value)
    )];
    if (channels.length === 0) {
      setAgentPendingTaskCounts({});
      return;
    }

    const nextCounts = {};
    const fetchStatusCount = async (channel, status) => {
      try {
        const response = await getAgentTasks({
          status,
          channel,
          page_size: 1,
        });
        const payload = response?.data ?? response;
        const rawCount = payload?.count;
        const parsed = Number(rawCount);
        return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
      } catch (error) {
        console.error(`Failed to load ${status} task count for agent channel`, { channel, error });
        return 0;
      }
    };

    await Promise.all(
      channels.map(async (channel) => {
        try {
          const [pendingCount, awaitingInputCount] = await Promise.all([
            fetchStatusCount(channel, "pending"),
            fetchStatusCount(channel, "awaiting_input"),
          ]);
          nextCounts[channel] = Math.max(0, pendingCount + awaitingInputCount);
        } catch (error) {
          console.error("Failed to load pending task count for agent channel", { channel, error });
          nextCounts[channel] = 0;
        }
      })
    );

    setAgentPendingTaskCounts(nextCounts);
  };

  const filteredSkillsLibrary = useMemo(() => {
    if (!Array.isArray(allSkills) || allSkills.length === 0) return [];
    const channel = normalizeAgentChannelValue(agentForm.channel);
    if (!channel || channel === "custom") return allSkills;
    const seen = new Set();
    return allSkills.filter((skill) => {
      const key = getCanonicalSkillKey(skill);
      if (!key || seen.has(key)) return false;
      const layer = getSkillLayer(skill);
      if (layer === "reasoning") {
        seen.add(key);
        return true;
      }
      const channels = Array.isArray(skill?.channels) ? skill.channels : [];
      const isMatch = channels.length === 0 || channels.includes(channel);
      if (isMatch) seen.add(key);
      return isMatch;
    });
  }, [allSkills, agentForm.channel]);

  const dialogPrimitiveSkills = useMemo(() => {
    return filteredSkillsLibrary.filter((skill) => getSkillLayer(skill) === "reasoning");
  }, [filteredSkillsLibrary]);

  const dialogErpSkills = useMemo(() => {
    return filteredSkillsLibrary.filter((skill) => getSkillLayer(skill) === "tool_use");
  }, [filteredSkillsLibrary]);

  const dialogIndustrySkills = useMemo(() => {
    return filteredSkillsLibrary.filter((skill) => getSkillLayer(skill) === "industry");
  }, [filteredSkillsLibrary]);

  const activeCount = (agentForm.skills || []).filter((key) => {
    const skill = allSkillsByKey[`${key || ""}`.trim()] || filteredSkillsLibrary.find((s) => getSkillKey(s) === key);
    return isCatalogSkillAvailable(skill);
  }).length;
  const totalSelected = (agentForm.skills || []).length;
  const totalAvailable = filteredSkillsLibrary.length;
  const availableEventOptions = useMemo(() => {
    const channel = normalizeAgentChannelValue(agentForm.channel);
    return EVENT_OPTIONS_BY_CHANNEL[channel] || [];
  }, [agentForm.channel]);

  const activeAgentProfiles = useMemo(() => {
    const normalized = [...(Array.isArray(agentProfiles) ? agentProfiles : [])].map((profile) => {
      const normalizedChannel = normalizeAgentChannelValue(profile?.channel);
      return {
        ...profile,
        normalizedChannel,
      };
    });
    return normalized.sort((a, b) => {
      const aOrder = channelOrder[a.normalizedChannel] ?? channelOptions.length;
      const bOrder = channelOrder[b.normalizedChannel] ?? channelOptions.length;
      if (aOrder !== bOrder) {
        return aOrder - bOrder;
      }
      return `${a?.name || ""}`.localeCompare(`${b?.name || ""}`);
    });
  }, [agentProfiles, channelOrder]);

  const loadProfiles = async () => {
    setProfilesLoading(true);
    try {
      const response = await getAgentProfiles();
      const profiles = extractList(response);
      setAgentProfiles(profiles);
      await loadAgentTaskCounts(profiles);
    } catch (error) {
      console.error("Failed to load agent profiles", error);
      setAgentProfiles([]);
      setAgentPendingTaskCounts({});
      setSnackbar({ open: true, message: "Failed to load agent profiles.", severity: "error" });
    } finally {
      setProfilesLoading(false);
    }
  };

  const loadSkillsLibrary = async () => {
    setSkillsLoading(true);
    try {
      const response = await getSkillsLibrary();
      const data = response?.data ?? response ?? {};
      setSkillsData({
        primitives: Array.isArray(data.primitives) ? data.primitives : [],
        erp_skills: Array.isArray(data.erp_skills) ? data.erp_skills : [],
        industry_skills: Array.isArray(data.industry_skills) ? data.industry_skills : [],
        channel_skill_map: data.channel_skill_map && typeof data.channel_skill_map === "object" ? data.channel_skill_map : {},
        channels: Array.isArray(data.channels) ? data.channels : [],
      });
    } catch (error) {
      console.error("Failed to load skills library", error);
      setSkillsData({
        primitives: [],
        erp_skills: [],
        industry_skills: [],
        channel_skill_map: {},
        channels: [],
      });
      setSnackbar({ open: true, message: "Failed to load skills library.", severity: "error" });
    } finally {
      setSkillsLoading(false);
    }
  };

  const loadCustomSkills = async () => {
    try {
      setCustomSkillsLoading(true);
      const res = await getCustomSkills();
      setCustomSkills(Array.isArray(res?.data) ? res.data : res?.data?.results || []);
    } catch (err) {
      setCustomSkills([]);
    } finally {
      setCustomSkillsLoading(false);
    }
  };

  const loadActivityLog = async () => {
    try {
      setActivityLoading(true);
      const params = {};
      if (activityFilter !== "all") params.event_type = activityFilter;
      const res = await getAgentActivityLog(params);
      setActivityLog(Array.isArray(res.data) ? res.data : res.data?.results || []);
    } catch (err) {
      setActivityLog([]);
    } finally {
      setActivityLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 2) {
      void loadActivityLog();
    }
  }, [activeTab, activityFilter]);

  useEffect(() => {
    void Promise.all([loadProfiles(), loadSkillsLibrary(), loadCustomSkills()]);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setRelativeNow(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const showSnackbar = (message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  };

  const handleCloseSnackbar = (_, reason) => {
    if (reason === "clickaway") return;
    setSnackbar((previous) => ({ ...previous, open: false }));
  };

  const resetAgentForm = (profile = null) => {
  const base = profile
    ? {
        name: `${profile?.name || ""}`,
        channel: normalizeAgentChannelValue(profile?.channel),
        icon_color: profile?.icon_color || CHANNEL_COLORS[normalizeAgentChannelValue(profile?.channel)] || CHANNEL_COLORS.finance,
        description: `${profile?.description || ""}`,
        is_active: Boolean(profile?.is_active),
        scan_frequency: normalizeScanFrequency(profile?.scan_frequency, profile?.scan_interval),
        auto_execute: Boolean(profile?.auto_execute),
        trigger_mode: `${profile?.trigger_mode || "periodic"}`,
        autonomy_level: `${profile?.autonomy_level || "approval_required"}`,
        thinking_level: `${profile?.thinking_level || "standard"}`,
        communication_gate: `${profile?.communication_gate || "external_only"}`,
        approval_threshold_amount: profile?.approval_threshold_amount === null || profile?.approval_threshold_amount === undefined
          ? ""
          : `${profile.approval_threshold_amount}`,
        subscribed_events: normalizeSubscribedEvents(profile?.subscribed_events),
        skills: normalizeProfileSkills(profile?.skills),
      }
    : {
        name: "",
        channel: "finance",
        icon_color: CHANNEL_COLORS.finance,
        description: CHANNEL_DESCRIPTIONS.finance,
        is_active: true,
        scan_frequency: "1h",
        auto_execute: false,
        trigger_mode: "periodic",
        autonomy_level: "approval_required",
        thinking_level: "standard",
        communication_gate: "external_only",
        approval_threshold_amount: "",
        subscribed_events: [],
        skills: getDefaultSkillsForChannel("finance"),
      };
  setEditingAgent(profile);
  setAgentForm(base);
  setAgentFormError("");
};

  const handleOpenCreate = () => {
    resetAgentForm(null);
    setAgentDialogOpen(true);
  };

  const handleOpenEdit = (profile) => {
    resetAgentForm(profile);
    setAgentDialogOpen(true);
  };

  const handleOpenCreateSkill = () => {
    setEditingSkill(null);
    setSkillBuilderOpen(true);
  };

  const handleOpenEditSkill = (skill) => {
    setEditingSkill(skill);
    setSkillBuilderOpen(true);
  };

  const closeAgentDialog = () => {
    if (agentSaving || agentDeleting) return;
    setAgentDialogOpen(false);
    setEditingAgent(null);
    setAgentFormError("");
  };

  const onToggleSkill = (skillKey, checked) => {
    const nextSkillKey = `${skillKey || ""}`.trim();
    setAgentForm((previous) => {
      const current = Array.isArray(previous.skills)
        ? previous.skills
            .map((value) => `${value || ""}`.trim())
            .filter(Boolean)
        : [];
    if (checked) {
      if (current.includes(nextSkillKey)) {
        return previous;
      }
        return { ...previous, skills: [...new Set([...current, nextSkillKey])] };
      }
      return { ...previous, skills: current.filter((skill) => skill !== nextSkillKey) };
    });
  };

  const handleAgentChannelChange = (event) => {
    const nextChannel = normalizeAgentChannelValue(event.target.value);
    const allowedSkills = Array.isArray(skillsData.channel_skill_map?.[nextChannel]) ? skillsData.channel_skill_map[nextChannel] : null;
    const isAllowedForChannel = (skillKey) => {
      const catalogSkill = allSkillsByKey[`${skillKey || ""}`.trim()];
      if (!catalogSkill) {
        return false;
      }
      if (isReasoningSkill(catalogSkill)) {
        return true;
      }
      if (!isCatalogSkillAvailable(catalogSkill)) {
        return false;
      }
      if (allowedSkills && allowedSkills.length > 0) {
        const canonical = getCanonicalSkillKey(catalogSkill);
        return allowedSkills.includes(skillKey) || (canonical && allowedSkills.includes(canonical));
      }
      const channels = Array.isArray(catalogSkill?.channels) ? catalogSkill.channels : [];
      return channels.length === 0 || channels.includes(nextChannel);
    };
    const defaults = getDefaultSkillsForChannel(nextChannel);
    const nextColor = CHANNEL_COLORS[nextChannel] || CHANNEL_COLORS.finance;
    setAgentForm((previous) => {
      const current = Array.isArray(previous.skills) ? previous.skills : [];
      const normalizedCurrent = current.map((item) => `${item}`.trim()).filter(Boolean);
      const filtered = normalizedCurrent.filter(isAllowedForChannel);
      const nextSkills = editingAgent ? filtered : defaults;
      const nextDescription = editingAgent
        ? previous.description
        : CHANNEL_DESCRIPTIONS[nextChannel] || "";
      return {
        ...previous,
        channel: nextChannel,
        icon_color: editingAgent ? (previous.icon_color || nextColor) : nextColor,
        description: nextDescription,
        skills: normalizeProfileSkills(nextSkills),
      };
    });
  };

  const buildAgentPayload = () => {
    const name = `${agentForm.name || ""}`.trim();
    const thresholdRaw = `${agentForm.approval_threshold_amount || ""}`.trim();
    return {
      name,
      channel: normalizeAgentChannelValue(agentForm.channel),
      icon_color: `${agentForm.icon_color || CHANNEL_COLORS[normalizeAgentChannelValue(agentForm.channel)] || CHANNEL_COLORS.finance}`,
      description: `${agentForm.description || ""}`.trim(),
      is_active: Boolean(agentForm.is_active),
      scan_frequency: agentForm.scan_frequency || "1h",
      scan_interval: scanFrequencyToInterval(agentForm.scan_frequency),
      auto_execute: Boolean(agentForm.auto_execute),
      trigger_mode: `${agentForm.trigger_mode || "periodic"}`,
      autonomy_level: `${agentForm.autonomy_level || "approval_required"}`,
      thinking_level: `${agentForm.thinking_level || "standard"}`,
      communication_gate: `${agentForm.communication_gate || "external_only"}`,
      approval_threshold_amount: thresholdRaw === "" ? null : thresholdRaw,
      subscribed_events: normalizeSubscribedEvents(agentForm.subscribed_events),
      skills: Array.isArray(agentForm.skills) ? agentForm.skills : [],
    };
  };

  const handleCreateAgent = async () => {
    const name = `${agentForm.name || ""}`.trim();
    if (!name) {
      setAgentFormError("Agent name is required.");
      return;
    }
    try {
      setAgentSaving(true);
      await createAgentProfile(buildAgentPayload());
      await loadProfiles();
      setAgentDialogOpen(false);
      setEditingAgent(null);
      showSnackbar("Agent created.");
    } catch (error) {
      console.error("Failed to create agent", error);
      showSnackbar("Failed to create agent.", "error");
    } finally {
      setAgentSaving(false);
    }
  };

  const handleUpdateAgent = async () => {
    if (!editingAgent?.id) {
      return;
    }
    const name = `${agentForm.name || ""}`.trim();
    if (!name) {
      setAgentFormError("Agent name is required.");
      return;
    }
    try {
      setAgentSaving(true);
      await updateAgentProfile(editingAgent.id, buildAgentPayload());
      await loadProfiles();
      setAgentDialogOpen(false);
      setEditingAgent(null);
      showSnackbar("Agent updated.");
    } catch (error) {
      console.error("Failed to update agent", error);
      showSnackbar("Failed to update agent.", "error");
    } finally {
      setAgentSaving(false);
    }
  };

  const handleDeleteAgent = async () => {
    if (!editingAgent?.id) {
      return;
    }
    const confirmed = window.confirm(`Delete ${editingAgent.name || "this agent"}?`);
    if (!confirmed) return;
    try {
      setAgentDeleting(true);
      await deleteAgentProfile(editingAgent.id);
      await loadProfiles();
      setAgentDialogOpen(false);
      setEditingAgent(null);
      showSnackbar("Agent deleted.");
    } catch (error) {
      console.error("Failed to delete agent", error);
      showSnackbar("Failed to delete agent.", "error");
    } finally {
      setAgentDeleting(false);
    }
  };

  const setAgentBusy = (id, busy) => {
    const profileId = Number(id);
    if (!profileId) return;
    setBusyByAgentId((prev) => ({ ...prev, [profileId]: Boolean(busy) }));
  };

  const handleToggleActive = async (agent, checked) => {
    if (!agent?.id) return;
    const profileId = Number(agent.id);
    const previousProfiles = [...agentProfiles];
    setAgentProfiles((previous) =>
      previous.map((entry) => (entry?.id === agent.id ? { ...entry, is_active: Boolean(checked) } : entry))
    );
    setAgentBusy(profileId, true);
    try {
      await updateAgentProfile(agent.id, { is_active: Boolean(checked) });
    } catch (error) {
      console.error("Failed to update agent active state", error);
      setAgentProfiles(previousProfiles);
      showSnackbar("Failed to update agent status.", "error");
    } finally {
      setAgentBusy(profileId, false);
    }
  };

  const handleToggleAgent = async (agent) => {
    const checked = Boolean(agent?.is_active) ? false : true;
    if (checked) {
      const id = `${agent?.id ?? ""}`;
      setJustActivatedId(id);
      setTimeout(() => setJustActivatedId(null), 400);
    }
    await handleToggleActive(agent, checked);
  };

  const handleScanAgent = async (agent) => {
    if (!agent?.id) return;
    const profileId = Number(agent.id);
    setAgentBusy(profileId, true);
    try {
      const channel = normalizeAgentChannelValue(agent.channel);
      const response = await scanAgentTasks(channel || "all");
      const now = new Date().toISOString();
      setAgentProfiles((previous) =>
        previous.map((entry) => (entry?.id === profileId ? { ...entry, last_scanned_at: now } : entry))
      );
      const count = Number(response?.data?.new_tasks || 0);
      showSnackbar(`Scan complete: ${count} new task${count === 1 ? "" : "s"} found for ${agent.name || "agent"}.`);
    } catch (error) {
      console.error("Failed to run agent scan", error);
      showSnackbar("Failed to scan this agent.", "error");
    } finally {
      setAgentBusy(profileId, false);
      await loadProfiles();
    }
  };

  const handleScanAll = async () => {
    const activeAgents = activeAgentProfiles.filter((agent) => Boolean(agent.is_active) && Number(agent.id));
    if (activeAgents.length === 0) {
      showSnackbar("No active agents to scan.", "warning");
      return;
    }

    activeAgents.forEach((agent) => setAgentBusy(agent.id, true));
    setRunAllLoading(true);
    try {
      const response = await scanAgentTasks("all");
      const now = new Date().toISOString();
      const activeIds = activeAgents.map((agent) => Number(agent.id));
      setAgentProfiles((previous) =>
        previous.map((agent) => {
          if (!activeIds.includes(Number(agent.id))) return agent;
          return { ...agent, last_scanned_at: now };
        })
      );
      const count = Number(response?.data?.new_tasks || 0);
      showSnackbar(`Scan complete: ${count} new task${count === 1 ? "" : "s"} found across all active agents.`);
    } catch (error) {
      console.error("Failed to scan all agents", error);
      showSnackbar("Failed to scan all agents.", "error");
    } finally {
      activeAgents.forEach((agent) => setAgentBusy(agent.id, false));
      setRunAllLoading(false);
      await loadProfiles();
    }
  };

  const handleRunAll = handleScanAll;

  const handleSaveSkill = async (formData) => {
    try {
      setSkillSaving(true);
      if (editingSkill) {
        await updateCustomSkill(editingSkill.id, formData);
      } else {
        await createCustomSkill(formData);
      }
      setSkillBuilderOpen(false);
      setEditingSkill(null);
      await loadCustomSkills();
    } catch (err) {
      // Could add error snackbar here
    } finally {
      setSkillSaving(false);
    }
  };

  /* ─── Dialog header with channel icon + color accent ─── */
  const renderDialogHeader = () => {
    const channel = normalizeAgentChannelValue(agentForm.channel);
    const color = CHANNEL_COLORS[channel] || AGENT_TEXT_BLACK;
    const isEditing = Boolean(editingAgent?.id);

    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
        <ChannelIconBox channel={channel} size={38} />
        <Box>
          <Typography sx={{ fontSize: "1rem", fontWeight: 700, color: "text.primary" }}>
            {isEditing ? "Configure Agent" : "Create Agent"}
          </Typography>
          {isEditing && (
            <Typography sx={{ fontSize: "0.72rem", color: "text.disabled" }}>
              {getChannelLabel(channel, channelOptions)} channel · Last scan {formatTimeAgo(editingAgent?.last_scan || editingAgent?.last_scanned_at)}
            </Typography>
          )}
        </Box>
      </Box>
    );
  };

  return (
    <Box sx={{ color: "text.primary", px: { xs: 2, md: 3 }, py: 2.5 }}>
      <Box sx={{ display: "flex", gap: 0, borderBottom: 1, borderColor: "divider", mb: 3 }}>
        {[
          { label: "Agents", count: agentProfiles.length },
          { label: "Skills", count: (skillsData.primitives?.length || 0) + (skillsData.erp_skills?.length || 0) + (skillsData.industry_skills?.length || 0) + (customSkills?.length || 0) },
          { label: "Activity", count: activityLog?.length || 0 },
        ].map((tab, index) => (
          <Box
            key={tab.label}
            onClick={() => setActiveTab(index)}
            sx={{
              px: 2.5,
              py: 1.2,
              cursor: "pointer",
              borderBottom: activeTab === index ? `2px solid ${AGENT_TEXT_BLACK}` : "2px solid transparent",
              mb: "-1px",
              transition: "all 0.15s",
              display: "flex",
              alignItems: "center",
              gap: 0.8,
            }}
          >
            <Typography sx={{
              fontSize: "0.82rem",
              fontWeight: activeTab === index ? 700 : 500,
              color: activeTab === index ? AGENT_TEXT_BLACK : "text.disabled",
            }}>
              {tab.label}
            </Typography>
            <Chip
              label={tab.count}
              size="small"
              sx={{
                height: 18,
                fontSize: "0.6rem",
                fontWeight: 700,
                minWidth: 24,
                bgcolor: activeTab === index ? AGENT_ACTIVE_BADGE_BG : "action.hover",
                color: activeTab === index ? AGENT_TEXT_BLACK : "text.disabled",
              }}
            />
          </Box>
        ))}
      </Box>

      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", mb: 3 }}>
        <Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.2, mb: 0.5 }}>
            <Typography variant="h5" sx={{ fontWeight: 700, color: "text.primary", fontSize: "1.25rem" }}>
              {tabHeader.title}
            </Typography>
            {isAgentsTab && (
              <Chip
                label={`${agentProfiles.filter(p => p?.is_active).length} ACTIVE`}
                size="small"
                sx={{ height: 20, fontSize: "0.625rem", fontWeight: 700, letterSpacing: "0.05em", bgcolor: AGENT_ACTIVE_BADGE_BG, color: AGENT_ACTIVE_BADGE_TEXT }}
              />
            )}
          </Box>
          <Typography variant="body2" sx={{ color: "text.secondary", fontSize: "0.78rem" }}>
            {tabHeader.subtitle}
          </Typography>
        </Box>
        <Box sx={{ display: "flex", gap: 1 }}>
          {isAgentsTab && (
            <Button
              variant="outlined"
              size="small"
              startIcon={<RefreshIcon sx={{ fontSize: 16 }} />}
              onClick={handleRunAll}
              disabled={runAllLoading}
              sx={{
                textTransform: "none", fontWeight: 600, fontSize: "0.82rem",
                borderColor: "divider", color: "text.primary", borderRadius: "8px", px: 2,
                "&:hover": { borderColor: "text.secondary", bgcolor: "action.hover", color: "text.primary" },
              }}
            >
              {runAllLoading ? "Scanning..." : "Scan All"}
            </Button>
          )}
          {isAgentsTab ? (
            <Button
              variant="contained"
              size="small"
              startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={handleOpenCreate}
              sx={{
                textTransform: "none", fontWeight: 600, fontSize: "0.82rem",
                bgcolor: AGENT_TEXT_BLACK, borderRadius: "8px", px: 2, boxShadow: "none",
                "&:hover": { bgcolor: AGENT_BLACK_HOVER, boxShadow: "none" },
              }}
            >
              New Agent
            </Button>
          ) : isSkillsTab ? (
            <Button
              variant="contained"
              size="small"
              startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
              onClick={handleOpenCreateSkill}
              sx={{
                textTransform: "none", fontWeight: 600, fontSize: "0.82rem",
                bgcolor: AGENT_TEXT_BLACK, borderRadius: "8px", px: 2, boxShadow: "none",
                "&:hover": { bgcolor: AGENT_BLACK_HOVER, boxShadow: "none" },
              }}
            >
              New Skill
            </Button>
          ) : null}
        </Box>
      </Box>

      {activeTab === 0 ? (
        <>
          {profilesLoading && activeAgentProfiles.length === 0 ? (
            <Box sx={{ display: "grid", placeItems: "center", py: 6 }}>
              <CircularProgress />
            </Box>
           ) : (
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, gap: 1.8 }}>
                {activeAgentProfiles.map((agent) => {
                  const isBusy = Boolean(busyByAgentId[Number(agent.id)]);
                  const isActive = Boolean(agent.is_active);
                  const channel = normalizeAgentChannelValue(agent.channel);
                  const lastScan = agent?.last_scan || agent?.last_scanned_at || agent?.lastScanAt;
                  const profileTaskCount = getProfileTaskCount(agent);
                  const channelTaskCount = agentPendingTaskCounts[channel];
                  const pendingTasks = Number.isFinite(Number(channelTaskCount))
                    ? Math.max(0, Number(channelTaskCount))
                    : profileTaskCount;
                  const skillCount = getProfileSkillCount(agent);
                  const channelLabel = getChannelLabel(channel, channelOptions);
                  const hasPendingTasks = pendingTasks > 0;
                  const hasSkills = skillCount > 0;
                  const hasLastScan = Boolean(lastScan);
                  const lastScanLabel = hasLastScan ? formatTimeAgo(lastScan) : "No scan yet";

                  return (
                      <Box
                        key={agent.id}
                      onClick={() => handleOpenEdit(agent)}
                    sx={{
                      p: 2,
                      borderRadius: "10px",
                      border: 1,
                      borderColor: "divider",
                      bgcolor: "background.paper",
                      cursor: "pointer",
                      transition: "all 0.15s",
                      animation: justActivatedId === `${agent.id}` ? "agentCardActivateVibrate 0.35s linear" : "none",
                      opacity: agent.is_active ? 1 : 0.55,
                      "@keyframes agentCardActivateVibrate": {
                        "0%": { transform: "translateX(0)" },
                        "12%": { transform: "translateX(-2px)" },
                        "24%": { transform: "translateX(2px)" },
                        "36%": { transform: "translateX(-1.5px)" },
                        "48%": { transform: "translateX(1.5px)" },
                        "60%": { transform: "translateX(-1px)" },
                        "72%": { transform: "translateX(1px)" },
                        "100%": { transform: "translateX(0)" },
                      },
                      "&:hover": {
                        borderColor: "text.secondary",
                        boxShadow: (theme) => `0 0 0 1px ${alpha(theme.palette.text.secondary, theme.palette.mode === "dark" ? 0.32 : 0.14)}`,
                      },
                    }}
                    >
                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", mb: 1 }}>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 1.2 }}>
                            <ChannelIconBox channel={channel} variant="neutral" />
                            <Box>
                              <Box sx={{ display: "flex", alignItems: "center", gap: 0.6 }}>
                                <Typography sx={{ fontSize: "0.85rem", fontWeight: 700, color: "text.primary" }}>
                                  {agent.name}
                                </Typography>
                              </Box>
                              <Typography sx={{ fontSize: "0.65rem", mt: 0.2, color: "text.disabled" }}>
                                {channelLabel} channel
                              </Typography>
                            </Box>
                          </Box>
                      <Switch
                        size="small"
                        checked={isActive}
                        disabled={isBusy}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => handleToggleAgent(agent)}
                        sx={{
                          width: 32,
                          height: 18,
                          padding: 0,
                          "& .MuiSwitch-switchBase": {
                            padding: "2px",
                            "&.Mui-checked": {
                              transform: "translateX(14px)",
                              color: "#fff",
                              "& + .MuiSwitch-track": { backgroundColor: "#22c55e", opacity: 1 },
                            },
                            "&.Mui-checked.Mui-disabled": {
                              color: "text.disabled",
                              "& + .MuiSwitch-track": {
                                backgroundColor: (theme) => (theme.palette.mode === "dark" ? "rgba(255,255,255,0.15)" : "#d1d5db"),
                              },
                            },
                            "&.Mui-disabled": {
                              color: "text.disabled",
                              "& + .MuiSwitch-track": {
                                backgroundColor: (theme) => (theme.palette.mode === "dark" ? "rgba(255,255,255,0.15)" : "#d1d5db"),
                              },
                            },
                          },
                          "& .MuiSwitch-thumb": { width: 14, height: 14, boxShadow: "none" },
                          "& .MuiSwitch-track": {
                            borderRadius: 9,
                            bgcolor: (theme) => theme.palette.mode === "dark" ? "rgba(255,255,255,0.15)" : "#d1d5db",
                            opacity: 1,
                          },
                        }}
                      />
                    </Box>

                    <Typography sx={{ fontSize: "0.75rem", color: "text.secondary", lineHeight: 1.5, mb: 1.5 }}>
                      {agent.description}
                    </Typography>

                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <Box sx={{ display: "flex", gap: 1.5 }}>
                        <Typography sx={{ fontSize: "0.7rem", color: hasPendingTasks ? "text.primary" : "text.secondary" }}>
                          <Box component="span" sx={{ fontWeight: 700, color: hasPendingTasks ? "text.primary" : "text.secondary" }}>
                            {pendingTasks}
                          </Box> tasks
                        </Typography>
                        <Typography sx={{ fontSize: "0.7rem", color: hasSkills ? "text.primary" : "text.disabled" }}>
                          <Box component="span" sx={{ fontWeight: 600, color: hasSkills ? "text.primary" : "text.disabled" }}>{skillCount}</Box> skill
                          {skillCount !== 1 ? "s" : ""}
                        </Typography>
                      </Box>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                        <Box sx={{ width: 5, height: 5, borderRadius: "50%", bgcolor: isActive ? "#22c55e" : "text.disabled" }} />
                        <Typography sx={{ fontSize: "0.65rem", color: hasLastScan ? "text.secondary" : "text.disabled" }}>
                          {lastScanLabel}
                        </Typography>
                      </Box>
                    </Box>
                  </Box>
                );
              })}
              <Box
                onClick={handleOpenCreate}
                sx={{
                  borderRadius: "10px", border: "2px dashed", borderColor: "divider", bgcolor: "background.paper",
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                  gap: 0.8, cursor: "pointer", transition: "all 0.15s", minHeight: 120,
                  "&:hover": { borderColor: "rgba(17,17,24,0.2)", bgcolor: "rgba(17,17,24,0.03)" },
                }}
              >
                <Box sx={{
                  width: 32, height: 32, borderRadius: "50%", bgcolor: "rgba(17,17,24,0.08)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <AddRoundedIcon sx={{ fontSize: 16, color: AGENT_TEXT_BLACK }} />
                </Box>
                <Typography sx={{ fontSize: "0.78rem", fontWeight: 600, color: "text.secondary" }}>New Agent</Typography>
              </Box>
              </Box>
          )}
        </>
      ) : activeTab === 1 ? (
        <SkillsTab
          skillsData={skillsData}
          customSkills={customSkills}
          onCreateSkill={handleOpenCreateSkill}
          onEditSkill={handleOpenEditSkill}
        />
      ) : (
        <Box>
          <Box sx={{ display: "flex", gap: 0.8, mb: 2 }}>
            {[
              "all", "skill_triggered", "scan_completed", "task_created", "action_executed", "action_failed"
            ].map((type) => {
              const isActive = activityFilter === type;
              const labels = {
                all: "All",
                skill_triggered: "Skill Triggered",
                scan_completed: "Scan Complete",
                task_created: "Task Created",
                action_executed: "Action Executed",
                action_failed: "Action Failed",
              };
              return (
                <Chip
                  key={type}
                  label={labels[type] || type}
                  size="small"
                  clickable
                  onClick={() => setActivityFilter(type)}
                  sx={{
                    fontSize: "0.72rem", fontWeight: 600, borderRadius: "6px",
                    bgcolor: isActive ? AGENT_TEXT_BLACK : "background.paper",
                    color: isActive ? "#fff" : "text.secondary",
                    border: isActive ? "none" : 1,
                    borderColor: isActive ? "transparent" : "divider",
                    "&:hover": { bgcolor: isActive ? AGENT_BLACK_HOVER : "action.hover" },
                  }}
                />
              );
            })}
          </Box>

          {activityLoading ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
              <CircularProgress size={28} />
            </Box>
          ) : activityLog.length === 0 ? (
            <Box sx={{ bgcolor: "background.paper", border: 1, borderColor: "divider", borderRadius: "12px", p: 4, textAlign: "center" }}>
              <Typography sx={{ color: "text.secondary", fontSize: "0.82rem" }}>No activity logged yet.</Typography>
              <Typography sx={{ color: "text.disabled", fontSize: "0.75rem", mt: 0.5 }}>Activity will appear here as agents scan and execute tasks.</Typography>
            </Box>
          ) : (
            <Box sx={{ bgcolor: "background.paper", border: 1, borderColor: "divider", borderRadius: "12px", px: 2.5, py: 0.5 }}>
              {activityLog.map((entry) => {
                const eventType = `${entry?.event_type || ""}`;
                const failed = eventType.includes("failed");
                const success = eventType.includes("completed") || eventType.includes("executed");
                const started = eventType.includes("started") || eventType.includes("created");
                const triggered = eventType.includes("triggered");
                const toneColor = failed
                  ? "#ef4444"
                  : success
                    ? "#22c55e"
                    : started
                      ? "#3b82f6"
                      : triggered
                        ? "#f59e0b"
                        : "text.disabled";

                return (
                  <Box
                    key={entry.id}
                    sx={{
                      display: "flex", gap: 1.8, py: 1.2,
                      borderBottom: 1, borderColor: "divider",
                      "&:last-child": { borderBottom: 0 },
                      alignItems: "flex-start",
                    }}
                  >
                    <Typography sx={{ fontSize: "0.7rem", color: "text.disabled", minWidth: 56, fontWeight: 500, pt: 0.2, fontVariantNumeric: "tabular-nums" }}>
                      {new Date(entry.created_at).toLocaleString("en-US", { hour: "numeric", minute: "2-digit" })}
                    </Typography>
                    <Box sx={{
                      width: 7,
                      height: 7,
                      borderRadius: "50%",
                      mt: 0.7,
                      flexShrink: 0,
                      bgcolor: eventType.includes("failed")
                        ? "#ef4444"
                        : eventType.includes("completed") || eventType.includes("executed")
                          ? "#22c55e"
                          : eventType.includes("started") || eventType.includes("created")
                            ? "#3b82f6"
                            : eventType.includes("triggered")
                              ? "#f59e0b"
                              : "text.disabled",
                    }} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.8, mb: 0.2, flexWrap: "wrap" }}>
                        <Chip
                          label={eventType.replace(/_/g, " ") || "event"}
                          size="small"
                          sx={{
                            height: 18, fontSize: "0.58rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.04em",
                            bgcolor: `${toneColor}12`,
                            color: toneColor,
                          }}
                        />
                        <Typography sx={{ fontSize: "0.78rem", fontWeight: 600, color: "text.primary" }}>
                          {entry.actor || "System"}
                        </Typography>
                        {entry.target_type && (
                          <>
                            <Typography sx={{ fontSize: "0.7rem", color: "text.disabled" }}>→</Typography>
                            <Typography sx={{ fontSize: "0.78rem", color: "text.secondary" }}>
                              {entry.target_type}{entry.target_id ? ` #${entry.target_id}` : ""}
                            </Typography>
                          </>
                        )}
                      </Box>
                      {entry.metadata && Object.keys(entry.metadata).length > 0 && (
                        <Typography sx={{ fontSize: "0.72rem", color: "text.disabled", lineHeight: 1.5 }}>
                          {Object.entries(entry.metadata).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(" · ")}
                        </Typography>
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Box>
          )}
        </Box>
      )}

      {/* ─── Agent Configuration Dialog ─── */}
      <Dialog
        open={agentDialogOpen}
        onClose={closeAgentDialog}
        fullWidth
        maxWidth="sm"
        PaperProps={{
          sx: {
            borderRadius: "14px",
            bgcolor: "background.paper",
            backgroundImage: "none",
          },
        }}
      >
        <DialogTitle sx={{ pb: 1 }}>
          {renderDialogHeader()}
        </DialogTitle>
        <DialogContent dividers sx={{ px: 3, py: 0 }}>

          {/* ── General ── */}
          <ConfigSectionHeader icon={SmartToyIcon} label="General" />

          <TextField
            label="Agent name"
            value={agentForm.name}
            onChange={(event) => setAgentForm((prev) => ({ ...prev, name: event.target.value }))}
            fullWidth
            error={Boolean(agentFormError)}
            helperText={agentFormError}
            size="small"
            margin="dense"
          />

          <TextField
            label="Description"
            value={agentForm.description}
            onChange={(event) => setAgentForm((prev) => ({ ...prev, description: event.target.value }))}
            fullWidth
            multiline
            minRows={2}
            maxRows={4}
            size="small"
            margin="dense"
            placeholder="What does this agent do?"
            sx={{ mt: 1 }}
          />

          <FormControl fullWidth margin="dense" size="small" sx={{ mt: 1 }}>
            <InputLabel id="agent-channel-select-label">Channel</InputLabel>
            <Select
              labelId="agent-channel-select-label"
              label="Channel"
              value={agentForm.channel}
              onChange={handleAgentChannelChange}
            >
              {channelOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: CHANNEL_COLORS[option.value] || "#9ca3af" }} />
                    {option.label}
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Box sx={{ display: "flex", gap: 3, mt: 1.5 }}>
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={Boolean(agentForm.is_active)}
                  onChange={(event) => setAgentForm((prev) => ({ ...prev, is_active: event.target.checked }))}
                />
              }
              label={<Typography sx={{ fontSize: "0.82rem" }}>Active</Typography>}
            />
          </Box>

          {/* ── Scan & Automation ── */}
          <ConfigSectionHeader icon={ScheduleIcon} label="Scan & Automation" />

          <FormControl fullWidth margin="dense" size="small">
            <InputLabel id="scan-freq-label">Scan frequency</InputLabel>
            <Select
              labelId="scan-freq-label"
              label="Scan frequency"
              value={agentForm.scan_frequency}
              onChange={(e) => setAgentForm((prev) => ({ ...prev, scan_frequency: e.target.value }))}
            >
              {SCAN_FREQUENCY_OPTIONS.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl fullWidth margin="dense" size="small" sx={{ mt: 1 }}>
            <InputLabel id="trigger-mode-label">Trigger mode</InputLabel>
            <Select
              labelId="trigger-mode-label"
              label="Trigger mode"
              value={agentForm.trigger_mode}
              onChange={(event) => setAgentForm((prev) => ({ ...prev, trigger_mode: event.target.value }))}
            >
              {TRIGGER_MODE_OPTIONS.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl fullWidth margin="dense" size="small" sx={{ mt: 1 }}>
            <InputLabel id="autonomy-level-label">Autonomy</InputLabel>
            <Select
              labelId="autonomy-level-label"
              label="Autonomy"
              value={agentForm.autonomy_level}
              onChange={(event) => setAgentForm((prev) => ({ ...prev, autonomy_level: event.target.value }))}
            >
              {AUTONOMY_LEVEL_OPTIONS.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl fullWidth margin="dense" size="small" sx={{ mt: 1 }}>
            <InputLabel id="thinking-level-label">Thinking</InputLabel>
            <Select
              labelId="thinking-level-label"
              label="Thinking"
              value={agentForm.thinking_level}
              onChange={(event) => setAgentForm((prev) => ({ ...prev, thinking_level: event.target.value }))}
            >
              {THINKING_LEVEL_OPTIONS.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField
            label="Approval threshold amount"
            value={agentForm.approval_threshold_amount}
            onChange={(event) => setAgentForm((prev) => ({ ...prev, approval_threshold_amount: event.target.value }))}
            fullWidth
            size="small"
            margin="dense"
            type="number"
            inputProps={{ min: 0, step: "0.01" }}
            placeholder="Leave blank for no threshold"
            sx={{ mt: 1 }}
          />

          <FormControl fullWidth margin="dense" size="small" sx={{ mt: 1 }}>
            <InputLabel id="communication-gate-label">Communication gate</InputLabel>
            <Select
              labelId="communication-gate-label"
              label="Communication gate"
              value={agentForm.communication_gate}
              onChange={(event) => setAgentForm((prev) => ({ ...prev, communication_gate: event.target.value }))}
            >
              {COMMUNICATION_GATE_OPTIONS.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {agentForm.trigger_mode === "always_on" && (
            <FormControl fullWidth margin="dense" size="small" sx={{ mt: 1 }}>
              <InputLabel id="event-subscriptions-label">Event subscriptions</InputLabel>
              <Select
                labelId="event-subscriptions-label"
                label="Event subscriptions"
                multiple
                value={Array.isArray(agentForm.subscribed_events) ? agentForm.subscribed_events : []}
                onChange={(event) => {
                  const next = Array.isArray(event.target.value) ? event.target.value : [];
                  setAgentForm((prev) => ({
                    ...prev,
                    subscribed_events: normalizeSubscribedEvents(next),
                  }));
                }}
                renderValue={(selected) => {
                  const normalized = normalizeSubscribedEvents(selected);
                  if (normalized.length === 0) {
                    return "All events";
                  }
                  return normalized.join(", ");
                }}
              >
                {availableEventOptions.map((eventType) => (
                  <MenuItem key={eventType} value={eventType}>
                    <Checkbox size="small" checked={(agentForm.subscribed_events || []).includes(eventType)} />
                    <Typography sx={{ fontSize: "0.8rem" }}>{eventType}</Typography>
                  </MenuItem>
                ))}
              </Select>
              <Typography sx={{ mt: 0.6, fontSize: "0.7rem", color: "text.disabled" }}>
                {(agentForm.subscribed_events || []).length === 0
                  ? "No events selected means all events in this channel."
                  : "Only selected events will trigger tasks."}
              </Typography>
              {availableEventOptions.length === 0 && (
                <Typography sx={{ mt: 0.4, fontSize: "0.7rem", color: "text.disabled" }}>
                  No predefined events for this channel yet.
                </Typography>
              )}
            </FormControl>
          )}

          <Box
            sx={{
              mt: 1.5,
              p: 1.5,
              borderRadius: "8px",
              border: 1,
              borderColor: agentForm.auto_execute ? "rgba(124,92,252,0.25)" : "divider",
              bgcolor: agentForm.auto_execute ? "rgba(124,92,252,0.03)" : "transparent",
              transition: "all 0.15s",
            }}
          >
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={Boolean(agentForm.auto_execute)}
                  onChange={(event) => setAgentForm((prev) => ({ ...prev, auto_execute: event.target.checked }))}
                />
              }
              label={
                <Box>
                  <Typography sx={{ fontSize: "0.82rem", fontWeight: 600 }}>Auto-execute tasks</Typography>
                  <Typography sx={{ fontSize: "0.7rem", color: "text.disabled", lineHeight: 1.4, mt: 0.2 }}>
                    When enabled, low-risk tasks will execute automatically without requiring manual approval.
                  </Typography>
                </Box>
              }
              sx={{ alignItems: "flex-start", m: 0, "& .MuiFormControlLabel-label": { ml: 0.5 } }}
            />
          </Box>

          {/* ── Skills ── */}
          <ConfigSectionHeader icon={PlayArrowIcon} label="Skills" />

          {skillsLoading ? (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 1 }}>
              <CircularProgress size={16} />
              <Typography variant="body2" sx={{ color: "text.secondary" }}>Loading skills...</Typography>
            </Box>
          ) : filteredSkillsLibrary.length === 0 ? (
            <Box sx={{ py: 1.5, px: 1, borderRadius: "8px", bgcolor: "action.hover" }}>
              <Typography sx={{ color: "text.secondary", fontSize: "0.78rem" }}>No skills available for this channel.</Typography>
            </Box>
          ) : (
            <>
              <Box sx={{ display: "flex", gap: 1, mb: 0.5 }}>
                <Typography
                  onClick={() => {
                    const activeKeys = [];
                    const seenActive = new Set();
                    filteredSkillsLibrary.forEach((s) => {
                      if (!isCatalogSkillAvailable(s)) {
                        return;
                      }
                      const key = getCanonicalSkillKey(s);
                      if (!key || seenActive.has(key)) {
                        return;
                      }
                      seenActive.add(key);
                      activeKeys.push(key);
                    });
                    setAgentForm((prev) => ({ ...prev, skills: [...new Set([...(prev.skills || []), ...activeKeys])] }));
                  }}
                  sx={{ fontSize: "0.68rem", color: "#7C5CFC", cursor: "pointer", fontWeight: 600, "&:hover": { textDecoration: "underline" } }}
                >
                  Select all active
                </Typography>
                <Typography sx={{ fontSize: "0.68rem", color: "text.disabled" }}>|</Typography>
                <Typography
                  onClick={() => setAgentForm((prev) => ({ ...prev, skills: [] }))}
                  sx={{ fontSize: "0.68rem", color: "text.disabled", cursor: "pointer", fontWeight: 600, "&:hover": { textDecoration: "underline" } }}
                >
                  Clear all
                </Typography>
              </Box>
              <Box sx={{ maxHeight: 260, overflowY: "auto", pr: 0.5 }}>
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {dialogPrimitiveSkills.length > 0 && (
                  <Box>
                    <Typography sx={{ fontSize: "0.68rem", fontWeight: 700, color: "text.secondary", mb: 0.6, px: 0.2 }}>
                      Reasoning · {dialogPrimitiveSkills.length}
                    </Typography>
                      <FormGroup>
                      {dialogPrimitiveSkills.map((skill, index) => {
                           const key = getSkillKey(skill);
                           const canonicalKey = getCanonicalSkillKey(skill);
                           if (!key) return null;
                           const checked = (agentForm.skills || []).some((skillId) => {
                             const normalized = `${skillId || ""}`.trim();
                             return Boolean(normalized) && (normalized === key || normalized === canonicalKey);
                           });
                           const storageKey = canonicalKey || key;
                           const isActiveSkill = isCatalogSkillAvailable(skill);
                            return (
                          <Box
                            key={key}
                            sx={{
                              py: 0.6,
                              px: 1,
                              borderRadius: "6px",
                              opacity: isActiveSkill ? 1 : 0.55,
                              transition: "background 0.1s",
                              "&:hover": { bgcolor: "action.hover" },
                            }}
                          >
                            <FormControlLabel
                              control={
                                    <Checkbox
                                      size="small"
                                      checked={checked}
                                      onChange={(event) => onToggleSkill(storageKey, event.target.checked)}
                                      sx={{
                                        color: "text.disabled",
                                        "&.Mui-checked": { color: "#7C5CFC" },
                                      }}
                                  />
                              }
                              label={
                                <Box sx={{ ml: 0.3 }}>
                                  <Box sx={{ display: "flex", alignItems: "center" }}>
                                    <Typography sx={{ fontSize: "0.82rem", fontWeight: checked ? 600 : 400 }}>
                                      {getSkillName(skill)}
                                    </Typography>
                                    {!isActiveSkill && (
                                      <Chip
                                        label="Soon"
                                        size="small"
                                        sx={{
                                          height: 14,
                                          fontSize: "0.5rem",
                                          fontWeight: 600,
                                          ml: 0.5,
                                          bgcolor: "action.hover",
                                          color: "text.disabled",
                                          borderRadius: "3px",
                                          verticalAlign: "middle",
                                        }}
                                      />
                                    )}
                                  </Box>
                                  {getSkillDescription(skill) && (
                                    <Typography sx={{ fontSize: "0.7rem", color: "text.disabled", lineHeight: 1.4 }}>
                                      {getSkillDescription(skill)}
                                    </Typography>
                                  )}
                                  {!isActiveSkill && (
                                    <Typography sx={{ mt: 0.3, fontSize: "0.68rem", color: "text.disabled" }}>Not yet implemented</Typography>
                                  )}
                                </Box>
                              }
                              sx={{ m: 0, alignItems: "flex-start", "& .MuiFormControlLabel-label": { pt: 0.3 } }}
                            />
                            {index < dialogPrimitiveSkills.length - 1 && <Divider sx={{ mt: 0.6 }} />}
                          </Box>
                        );
                      })}
                    </FormGroup>
                  </Box>
                )}
                {dialogPrimitiveSkills.length > 0 && (dialogErpSkills.length > 0 || dialogIndustrySkills.length > 0) && <Divider sx={{ my: 1 }} />}
                {dialogErpSkills.length > 0 && (
                  <Box>
                    <Typography sx={{ fontSize: "0.68rem", fontWeight: 700, color: "text.secondary", mb: 0.6, px: 0.2 }}>
                      Tool Use · {dialogErpSkills.length}
                    </Typography>
                    <FormGroup>
                        {dialogErpSkills.map((skill, index) => {
                          const key = getSkillKey(skill);
                          const canonicalKey = getCanonicalSkillKey(skill);
                          if (!key) return null;
                          const checked = (agentForm.skills || []).some((skillId) => {
                            const normalized = `${skillId || ""}`.trim();
                            return Boolean(normalized) && (normalized === key || normalized === canonicalKey);
                          });
                          const storageKey = canonicalKey || key;
                          const isActiveSkill = isCatalogSkillAvailable(skill);
                          return (
                          <Box
                            key={key}
                            sx={{
                              py: 0.6,
                              px: 1,
                              borderRadius: "6px",
                              opacity: isActiveSkill ? 1 : 0.55,
                              transition: "background 0.1s",
                              "&:hover": { bgcolor: "action.hover" },
                            }}
                          >
                            <FormControlLabel
                              control={
                                    <Checkbox
                                      size="small"
                                      checked={checked}
                                      onChange={(event) => onToggleSkill(storageKey, event.target.checked)}
                                      sx={{
                                        color: "text.disabled",
                                        "&.Mui-checked": { color: "#7C5CFC" },
                                      }}
                                  />
                              }
                              label={
                                <Box sx={{ ml: 0.3 }}>
                                  <Box sx={{ display: "flex", alignItems: "center" }}>
                                    <Typography sx={{ fontSize: "0.82rem", fontWeight: checked ? 600 : 400 }}>
                                      {getSkillName(skill)}
                                    </Typography>
                                    {!isActiveSkill && (
                                      <Chip
                                        label="Soon"
                                        size="small"
                                        sx={{
                                          height: 14,
                                          fontSize: "0.5rem",
                                          fontWeight: 600,
                                          ml: 0.5,
                                          bgcolor: "action.hover",
                                          color: "text.disabled",
                                          borderRadius: "3px",
                                          verticalAlign: "middle",
                                        }}
                                      />
                                    )}
                                  </Box>
                                  {getSkillDescription(skill) && (
                                    <Typography sx={{ fontSize: "0.7rem", color: "text.disabled", lineHeight: 1.4 }}>
                                      {getSkillDescription(skill)}
                                    </Typography>
                                  )}
                                   {!isActiveSkill && (
                                     <Typography sx={{ mt: 0.3, fontSize: "0.68rem", color: "text.disabled" }}>Not yet implemented</Typography>
                                   )}
                                </Box>
                              }
                              sx={{ m: 0, alignItems: "flex-start", "& .MuiFormControlLabel-label": { pt: 0.3 } }}
                            />
                            {index < dialogErpSkills.length - 1 && <Divider sx={{ mt: 0.6 }} />}
                          </Box>
                        );
                      })}
                    </FormGroup>
                  </Box>
                )}
                {(dialogPrimitiveSkills.length > 0 || dialogErpSkills.length > 0) && dialogIndustrySkills.length > 0 && <Divider sx={{ my: 1 }} />}
                {dialogIndustrySkills.length > 0 && (
                  <Box>
                    <Typography sx={{ fontSize: "0.68rem", fontWeight: 700, color: "text.secondary", mb: 0.6, px: 0.2 }}>
                      Industry · {dialogIndustrySkills.length}
                    </Typography>
                    <FormGroup>
                        {dialogIndustrySkills.map((skill, index) => {
                          const key = getSkillKey(skill);
                          const canonicalKey = getCanonicalSkillKey(skill);
                           if (!key) return null;
                          const checked = (agentForm.skills || []).some((skillId) => {
                            const normalized = `${skillId || ""}`.trim();
                            return Boolean(normalized) && (normalized === key || normalized === canonicalKey);
                          });
                          const storageKey = canonicalKey || key;
                           const isActiveSkill = isCatalogSkillAvailable(skill);
                          return (
                          <Box
                            key={key}
                            sx={{
                              py: 0.6,
                              px: 1,
                              borderRadius: "6px",
                              opacity: isActiveSkill ? 1 : 0.55,
                              transition: "background 0.1s",
                              "&:hover": { bgcolor: "action.hover" },
                            }}
                          >
                            <FormControlLabel
                              control={
                                    <Checkbox
                                      size="small"
                                      checked={checked}
                                      onChange={(event) => onToggleSkill(storageKey, event.target.checked)}
                                      sx={{
                                        color: "text.disabled",
                                        "&.Mui-checked": { color: "#7C5CFC" },
                                      }}
                                  />
                              }
                              label={
                                <Box sx={{ ml: 0.3 }}>
                                  <Box sx={{ display: "flex", alignItems: "center" }}>
                                    <Typography sx={{ fontSize: "0.82rem", fontWeight: checked ? 600 : 400 }}>
                                      {getSkillName(skill)}
                                    </Typography>
                                    {!isActiveSkill && (
                                      <Chip
                                        label="Soon"
                                        size="small"
                                        sx={{
                                          height: 14,
                                          fontSize: "0.5rem",
                                          fontWeight: 600,
                                          ml: 0.5,
                                          bgcolor: "action.hover",
                                          color: "text.disabled",
                                          borderRadius: "3px",
                                          verticalAlign: "middle",
                                        }}
                                      />
                                    )}
                                  </Box>
                                  {getSkillDescription(skill) && (
                                    <Typography sx={{ fontSize: "0.7rem", color: "text.disabled", lineHeight: 1.4 }}>
                                      {getSkillDescription(skill)}
                                    </Typography>
                                  )}
                                   {!isActiveSkill && (
                                     <Typography sx={{ mt: 0.3, fontSize: "0.68rem", color: "text.disabled" }}>Not yet implemented</Typography>
                                   )}
                                </Box>
                              }
                              sx={{ m: 0, alignItems: "flex-start", "& .MuiFormControlLabel-label": { pt: 0.3 } }}
                            />
                            {index < dialogIndustrySkills.length - 1 && <Divider sx={{ mt: 0.6 }} />}
                          </Box>
                        );
                      })}
                    </FormGroup>
                  </Box>
                )}
              </Box>
            </Box>
            </>
          )}

          {/* Skill count summary */}
          {filteredSkillsLibrary.length > 0 && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.8, mt: 1.5, mb: 1 }}>
              <Chip
                label={`${activeCount} active / ${totalSelected} selected of ${totalAvailable}`}
                size="small"
                sx={{
                  height: 20,
                  fontSize: "0.65rem",
                  fontWeight: 600,
                  bgcolor: "rgba(124,92,252,0.06)",
                  color: "#7C5CFC",
                }}
              />
              {(agentForm.skills || []).length === 0 && (
                <Typography sx={{ fontSize: "0.7rem", color: "warning.main" }}>
                  Agent needs at least one skill to scan.
                </Typography>
              )}
            </Box>
          )}

        </DialogContent>
        <DialogActions sx={{ display: "flex", justifyContent: "space-between", gap: 1, px: 3, py: 2 }}>
          {editingAgent?.id ? (
            <Button
              color="error"
              onClick={handleDeleteAgent}
              disabled={agentSaving || agentDeleting}
              size="small"
              sx={{ textTransform: "none", fontWeight: 600 }}
            >
              {agentDeleting ? "Deleting..." : "Delete Agent"}
            </Button>
          ) : (
            <Box />
          )}
          <Box sx={{ display: "inline-flex", gap: 1 }}>
            <Button
              onClick={closeAgentDialog}
              disabled={agentSaving || agentDeleting}
              size="small"
              sx={{ textTransform: "none", fontWeight: 600 }}
            >
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={editingAgent?.id ? handleUpdateAgent : handleCreateAgent}
              disabled={agentSaving || agentDeleting}
              size="small"
              sx={{
                textTransform: "none",
                fontWeight: 600,
                bgcolor: AGENT_TEXT_BLACK,
                "&:hover": { bgcolor: AGENT_BLACK_HOVER },
                boxShadow: "none",
                px: 2.5,
              }}
            >
              {agentSaving ? "Saving..." : editingAgent?.id ? "Save Changes" : "Create Agent"}
            </Button>
          </Box>
        </DialogActions>
      </Dialog>

      <SkillBuilder
        open={skillBuilderOpen}
        onClose={() => {
          setSkillBuilderOpen(false);
          setEditingSkill(null);
        }}
        onSave={handleSaveSkill}
        skill={editingSkill}
        saving={skillSaving}
      />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3500}
        onClose={handleCloseSnackbar}
        message={snackbar.message}
      />
    </Box>
  );
}

export default AgentManager;


