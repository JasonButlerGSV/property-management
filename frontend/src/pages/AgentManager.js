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
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWallet";
import DescriptionIcon from "@mui/icons-material/Description";
import RefreshIcon from "@mui/icons-material/Refresh";
import CollectionsBookmarkIcon from "@mui/icons-material/CollectionsBookmark";
import HandshakeIcon from "@mui/icons-material/Handshake";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import BuildIcon from "@mui/icons-material/Build";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";
import CampaignIcon from "@mui/icons-material/Campaign";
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
} from "../services/api";
import SkillBuilder from "../components/SkillBuilder";

const AGENT_CHANNEL_OPTIONS = [
  { value: "collections", label: "Collections", code: "COL", icon: CollectionsBookmarkIcon },
  { value: "leasing", label: "Leasing", code: "LEA", icon: HandshakeIcon },
  { value: "maintenance", label: "Maintenance", code: "MNT", icon: BuildIcon },
  { value: "bookkeeping", label: "Bookkeeping", code: "ACC", icon: ReceiptLongIcon },
  { value: "compliance", label: "Compliance", code: "CMP", icon: VerifiedUserIcon },
  { value: "marketing", label: "Marketing", code: "MKT", icon: CampaignIcon },
];

const CHANNEL_COLORS = {
  collections: "#f59e0b",
  leasing: "#3b82f6",
  maintenance: "#10b981",
  bookkeeping: "#8b5cf6",
  compliance: "#06b6d4",
  marketing: "#ec4899",
};

const SCAN_FREQUENCY_OPTIONS = [
  { value: "manual", label: "Manual only" },
  { value: "15m", label: "Every 15 minutes" },
  { value: "30m", label: "Every 30 minutes" },
  { value: "1h", label: "Every hour" },
  { value: "4h", label: "Every 4 hours" },
  { value: "daily", label: "Once daily" },
];

const CHANNEL_DESCRIPTIONS = {
  collections: "Review late payment follow ups and collection flow.",
  leasing: "Review lease changes and tenant onboarding tasks.",
  maintenance: "Prioritize maintenance requests and repairs.",
  bookkeeping: "Review bookkeeping and ledger completion tasks.",
  compliance: "Monitor compliance checks and required updates.",
  marketing: "Track outreach, campaign and promotion tasks.",
};

const AGENT_CHANNEL_ALIASES = {
  collections: "collections",
  collection: "collections",
  col: "collections",
  leasing: "leasing",
  lease: "leasing",
  lea: "leasing",
  maintenance: "maintenance",
  mnt: "maintenance",
  bookkeeping: "bookkeeping",
  accounting: "bookkeeping",
  account: "bookkeeping",
  acc: "bookkeeping",
  compliance: "compliance",
  cmp: "compliance",
  marketing: "marketing",
  mkt: "marketing",
  custom: "custom",
};

const normalizeAgentChannelValue = (value) => {
  const raw = `${value || ""}`.trim();
  if (!raw) {
    return "custom";
  }
  return AGENT_CHANNEL_ALIASES[raw] || AGENT_CHANNEL_ALIASES[raw.toLowerCase()] || raw.toLowerCase();
};

const getChannelLabel = (value) => {
  const option = AGENT_CHANNEL_OPTIONS.find((entry) => entry.value === value);
  if (option) {
    return option.label;
  }
  const normalized = normalizeAgentChannelValue(value);
  const fallback = AGENT_CHANNEL_OPTIONS.find((entry) => entry.value === normalized);
  if (fallback) {
    return fallback.label;
  }
  return `${`${normalized}`.charAt(0).toUpperCase()}${`${normalized}`.slice(1)}` || "Channel";
};

const CHANNEL_ICON_MAP = {
  collections: AccountBalanceWalletIcon,
  leasing: DescriptionIcon,
  maintenance: BuildIcon,
  bookkeeping: AccountBalanceIcon,
  compliance: VerifiedUserIcon,
  marketing: CampaignIcon,
};

const SKILL_ICON_MAP = {
  Storage: StorageIcon,
  Edit: EditIcon,
  Functions: FunctionsIcon,
  Email: EmailIcon,
  Notifications: NotificationsIcon,
  Chat: ChatIcon,
  Description: DescriptionOutlinedIcon,
  NoteAdd: NoteAddIcon,
  Category: CategoryIcon,
  Leaderboard: LeaderboardIcon,
  Summarize: SummarizeIcon,
  AutoAwesome: AutoAwesomeIcon,
  TipsAndUpdates: TipsAndUpdatesIcon,
  HowToReg: HowToRegIcon,
  AutoFixHigh: AutoFixHighIcon,
  Score: ScoreIcon,
  TrendingUp: TrendingUpIcon,
  FollowTheSigns: FollowTheSignsIcon,
  EventRepeat: EventRepeatIcon,
  MenuBook: MenuBookIcon,
  ExitToApp: ExitToAppIcon,
  Handyman: HandymanIcon,
  Engineering: EngineeringIcon,
  PriceCheck: PriceCheckIcon,
  Checklist: ChecklistIcon,
  Warning: WarningIcon,
  MarkEmailRead: MarkEmailReadIcon,
  AccountTree: AccountTreeIcon,
  Analytics: AnalyticsIcon,
  Shield: ShieldIcon,
  FactCheck: FactCheckIcon,
  HealthAndSafety: HealthAndSafetyIcon,
  QuestionAnswer: QuestionAnswerIcon,
  Reviews: ReviewsIcon,
  Gavel: GavelIcon,
  PhotoCamera: PhotoCameraIcon,
  CompareArrows: CompareArrowsIcon,
  Campaign: CampaignIcon,
};

const getSkillIcon = (iconName) => SKILL_ICON_MAP[iconName] || SmartToyIcon;

const SKILL_CATEGORY_COLORS = {
  Data: "#06b6d4",
  Communication: "#3b82f6",
  Document: "#f59e0b",
  Reasoning: "#a855f7",
  Leasing: "#3b82f6",
  "Lease Management": "#8b5cf6",
  Maintenance: "#10b981",
  Collections: "#f59e0b",
  Bookkeeping: "#8b5cf6",
  Compliance: "#06b6d4",
  Marketing: "#ec4899",
};

const getSkillCategoryColor = (skill) => {
  const category = `${skill?.category || "General"}`.trim();
  return SKILL_CATEGORY_COLORS[category] || "text.secondary";
};

const ChannelIconBox = ({ channel, size = 34 }) => {
  const color = CHANNEL_COLORS[channel] || "#9ca3af";
  const IconComponent = CHANNEL_ICON_MAP[channel];
  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: 1.5,
        flexShrink: 0,
        bgcolor: `${color}12`,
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

const CategoryHeader = ({ label, count }) => (
  <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 3, mb: 1.5, gridColumn: "1 / -1" }}>
    <Typography sx={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", color: "text.disabled" }}>
      {label}
    </Typography>
    <Chip
      label={count}
      size="small"
      sx={{ height: 18, fontSize: "0.6rem", fontWeight: 700, bgcolor: "action.hover", color: "text.disabled" }}
    />
    <Box sx={{ flex: 1, height: "1px", bgcolor: "divider" }} />
  </Box>
);

function AgentManager() {
  const [activeTab, setActiveTab] = useState(0);
  const [agentProfiles, setAgentProfiles] = useState([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [skillsData, setSkillsData] = useState({
    primitives: [],
    industry_skills: [],
    channel_skill_map: {},
  });
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [customSkills, setCustomSkills] = useState([]);
  const [customSkillsLoading, setCustomSkillsLoading] = useState(true);
  const [agentDialogOpen, setAgentDialogOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState(null);
  const [agentForm, setAgentForm] = useState({
    name: "",
    channel: "collections",
    icon_color: CHANNEL_COLORS.collections,
    description: "",
    is_active: true,
    ai_enhanced: false,
    scan_frequency: "1h",
    auto_execute: false,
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
  const [skillChannelFilter, setSkillChannelFilter] = useState("all");
  const [skillTypeFilter, setSkillTypeFilter] = useState("all");

  const channelOrder = useMemo(() => {
    return AGENT_CHANNEL_OPTIONS.reduce((acc, option, index) => {
      acc[option.value] = index;
      return acc;
    }, {});
  }, []);

  const allSkills = useMemo(() => {
    return [...(Array.isArray(skillsData.primitives) ? skillsData.primitives : []), ...(Array.isArray(skillsData.industry_skills) ? skillsData.industry_skills : [])];
  }, [skillsData]);

  const filteredSkills = useMemo(() => {
    let result = allSkills;

    if (skillTypeFilter === "primitive") {
      result = result.filter((skill) => `${skill?.type || ""}`.trim() === "primitive");
    } else if (skillTypeFilter === "industry") {
      result = result.filter((skill) => `${skill?.type || ""}`.trim() === "industry");
    }

    if (skillChannelFilter !== "all") {
      result = result.filter((skill) => Array.isArray(skill?.channels) && skill.channels.includes(skillChannelFilter));
    }

    return result;
  }, [allSkills, skillChannelFilter, skillTypeFilter]);

  const groupedSkills = useMemo(() => {
    const groups = {};
    filteredSkills.forEach((skill) => {
      const category = `${skill?.category || "Other"}`.trim() || "Other";
      if (!Array.isArray(groups[category])) {
        groups[category] = [];
      }
      groups[category].push(skill);
    });
    return Object.entries(groups).sort(([categoryA], [categoryB]) => categoryA.localeCompare(categoryB));
  }, [filteredSkills]);

  const totalCatalogSkills = Array.isArray(allSkills) ? allSkills.length : 0;
  const hasActiveSkillFilter = skillChannelFilter !== "all" || skillTypeFilter !== "all";

  const getDefaultSkillsForChannel = (channel) => {
    const normalized = normalizeAgentChannelValue(channel);
    return allSkills
      .filter((skill) => Array.isArray(skill?.channels) && skill.channels.includes(normalized) && skill.status === "active")
      .map((skill) => getSkillKey(skill));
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

  const selectedChannelSkillSet = useMemo(() => {
    const normalized = normalizeAgentChannelValue(agentForm.channel);
    const mapped = skillsData.channel_skill_map?.[normalized];
    return Array.isArray(mapped) ? new Set(mapped) : null;
  }, [agentForm.channel, skillsData.channel_skill_map]);

  const filteredSkillsLibrary = useMemo(() => {
    if (!Array.isArray(allSkills)) {
      return [];
    }
    if (!selectedChannelSkillSet) {
      return allSkills;
    }
    return allSkills.filter((skill) => {
      const key = getSkillKey(skill);
      return Boolean(key) && selectedChannelSkillSet.has(key);
    });
  }, [selectedChannelSkillSet, allSkills]);

  const dialogCoreSkills = useMemo(() => {
    return filteredSkillsLibrary.filter((skill) => `${skill?.type || ""}`.trim() === "primitive");
  }, [filteredSkillsLibrary]);

  const dialogIndustrySkills = useMemo(() => {
    return filteredSkillsLibrary.filter((skill) => `${skill?.type || ""}`.trim() === "industry");
  }, [filteredSkillsLibrary]);

  const activeAgentProfiles = useMemo(() => {
    const normalized = [...(Array.isArray(agentProfiles) ? agentProfiles : [])].map((profile) => {
      const normalizedChannel = normalizeAgentChannelValue(profile?.channel);
      return {
        ...profile,
        normalizedChannel,
      };
    });
    return normalized.sort((a, b) => {
      const aOrder = channelOrder[a.normalizedChannel] ?? AGENT_CHANNEL_OPTIONS.length;
      const bOrder = channelOrder[b.normalizedChannel] ?? AGENT_CHANNEL_OPTIONS.length;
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
      setAgentProfiles(extractList(response));
    } catch (error) {
      console.error("Failed to load agent profiles", error);
      setAgentProfiles([]);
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
        industry_skills: Array.isArray(data.industry_skills) ? data.industry_skills : [],
        channel_skill_map: data.channel_skill_map && typeof data.channel_skill_map === "object" ? data.channel_skill_map : {},
      });
    } catch (error) {
      console.error("Failed to load skills library", error);
      setSkillsData({
        primitives: [],
        industry_skills: [],
        channel_skill_map: {},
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
          icon_color: profile?.icon_color || CHANNEL_COLORS[normalizeAgentChannelValue(profile?.channel)] || CHANNEL_COLORS.collections,
          description: `${profile?.description || ""}`,
          is_active: Boolean(profile?.is_active),
          ai_enhanced: Boolean(profile?.ai_enhanced),
          scan_frequency: `${profile?.scan_frequency || "1h"}`,
          auto_execute: Boolean(profile?.auto_execute),
          skills: normalizeProfileSkills(profile?.skills),
        }
      : {
          name: "",
          channel: "collections",
          icon_color: CHANNEL_COLORS.collections,
          description: CHANNEL_DESCRIPTIONS.collections,
          is_active: true,
          ai_enhanced: false,
          scan_frequency: "1h",
          auto_execute: false,
          skills: getDefaultSkillsForChannel("collections"),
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
    setAgentForm((previous) => {
      const current = Array.isArray(previous.skills) ? previous.skills : [];
      if (checked) {
        if (current.includes(skillKey)) {
          return previous;
        }
        return { ...previous, skills: [...current, skillKey] };
      }
      return { ...previous, skills: current.filter((skill) => skill !== skillKey) };
    });
  };

  const handleAgentChannelChange = (event) => {
    const nextChannel = normalizeAgentChannelValue(event.target.value);
    const allowedSkills = Array.isArray(skillsData.channel_skill_map?.[nextChannel]) ? skillsData.channel_skill_map[nextChannel] : null;
    const defaults = getDefaultSkillsForChannel(nextChannel);
    const nextColor = CHANNEL_COLORS[nextChannel] || CHANNEL_COLORS.collections;
    setAgentForm((previous) => {
      const current = Array.isArray(previous.skills) ? previous.skills : [];
      const normalizedCurrent = current.map((item) => `${item}`.trim()).filter(Boolean);
      const filtered = Array.isArray(allowedSkills)
        ? normalizedCurrent.filter((skill) => allowedSkills.includes(skill))
        : normalizedCurrent;
      const nextSkills = editingAgent ? filtered : defaults.filter((skill) => !allowedSkills || allowedSkills.includes(skill));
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
    return {
      name,
      channel: normalizeAgentChannelValue(agentForm.channel),
      icon_color: `${agentForm.icon_color || CHANNEL_COLORS[normalizeAgentChannelValue(agentForm.channel)] || CHANNEL_COLORS.collections}`,
      description: `${agentForm.description || ""}`.trim(),
      is_active: Boolean(agentForm.is_active),
      ai_enhanced: Boolean(agentForm.ai_enhanced),
      scan_frequency: agentForm.scan_frequency || "1h",
      auto_execute: Boolean(agentForm.auto_execute),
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
    const color = CHANNEL_COLORS[channel] || "#7C5CFC";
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
              {getChannelLabel(channel)} channel · Last scan {formatTimeAgo(editingAgent?.last_scan || editingAgent?.last_scanned_at)}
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
          { label: "Skills", count: (skillsData.primitives?.length || 0) + (skillsData.industry_skills?.length || 0) + (customSkills?.length || 0) },
          { label: "Activity", count: activityLog?.length || 0 },
        ].map((tab, index) => (
          <Box
            key={tab.label}
            onClick={() => setActiveTab(index)}
            sx={{
              px: 2.5,
              py: 1.2,
              cursor: "pointer",
              borderBottom: activeTab === index ? "2px solid #7C5CFC" : "2px solid transparent",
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
              color: activeTab === index ? "#7C5CFC" : "text.disabled",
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
                bgcolor: activeTab === index ? "rgba(124,92,252,0.06)" : "action.hover",
                color: activeTab === index ? "#7C5CFC" : "text.disabled",
              }}
            />
          </Box>
        ))}
      </Box>

      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", mb: 3 }}>
        <Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.2, mb: 0.5 }}>
            <Typography variant="h5" sx={{ fontWeight: 700, color: "text.primary", fontSize: "1.25rem" }}>
              Agent Manager
            </Typography>
            <Chip
              label={`${agentProfiles.filter(p => p?.is_active).length} ACTIVE`}
              size="small"
              sx={{ height: 20, fontSize: "0.625rem", fontWeight: 700, letterSpacing: "0.05em", bgcolor: "rgba(124,92,252,0.06)", color: "#7C5CFC" }}
            />
          </Box>
          <Typography variant="body2" sx={{ color: "text.secondary", fontSize: "0.78rem" }}>
            Configure agent channels, skills, and automation rules
          </Typography>
        </Box>
        <Box sx={{ display: "flex", gap: 1 }}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<RefreshIcon sx={{ fontSize: 16 }} />}
            onClick={handleRunAll}
            disabled={runAllLoading}
            sx={{
              textTransform: "none", fontWeight: 600, fontSize: "0.82rem",
              borderColor: "divider", color: "text.primary", borderRadius: "8px", px: 2,
              "&:hover": { borderColor: "text.secondary" },
            }}
          >
            {runAllLoading ? "Scanning..." : "Scan All"}
          </Button>
          <Button
            variant="contained"
            size="small"
            startIcon={<AddRoundedIcon sx={{ fontSize: 16 }} />}
            onClick={activeTab === 1 ? handleOpenCreateSkill : handleOpenCreate}
            sx={{
              textTransform: "none", fontWeight: 600, fontSize: "0.82rem",
              bgcolor: "#7C5CFC", borderRadius: "8px", px: 2, boxShadow: "none",
              "&:hover": { bgcolor: "#6a4de0", boxShadow: "none" },
            }}
          >
            {activeTab === 1 ? "New Skill" : "New Agent"}
          </Button>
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
                const pendingTasks = Number(agent?.pending_tasks || 0);
                const channel = normalizeAgentChannelValue(agent.channel);
                const lastScan = agent?.last_scan || agent?.last_scanned_at || agent?.lastScanAt;
                const skillCount = normalizeProfileSkills(agent?.skills).length;
                const scanFreq = agent?.scan_frequency || "";
                const scanLabel = SCAN_FREQUENCY_OPTIONS.find(o => o.value === scanFreq)?.label || "";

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
                      opacity: agent.is_active ? 1 : 0.55,
                      "&:hover": { borderColor: "rgba(124,92,252,0.25)", boxShadow: "0 0 0 1px rgba(124,92,252,0.08)" },
                    }}
                  >
                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", mb: 1 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1.2 }}>
                        <ChannelIconBox channel={channel} />
                        <Box>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.6 }}>
                            <Typography sx={{ fontSize: "0.85rem", fontWeight: 700, color: "text.primary" }}>
                              {agent.name}
                            </Typography>
                            {agent.ai_enhanced && (
                              <Chip
                                label="AI"
                                size="small"
                                sx={{ height: 18, fontSize: "0.58rem", fontWeight: 700, bgcolor: "rgba(124,92,252,0.06)", color: "#7C5CFC" }}
                              />
                            )}
                          </Box>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mt: 0.2 }}>
                            <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: "#22c55e" }} />
                            <Typography sx={{ fontSize: "0.65rem", color: "text.disabled", fontWeight: 500 }}>100%</Typography>
                          </Box>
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
                        <Typography sx={{ fontSize: "0.7rem", color: "text.disabled" }}>
                          <Box component="span" sx={{ fontWeight: 700, color: pendingTasks > 0 ? "#7C5CFC" : "text.disabled" }}>
                            {pendingTasks}
                          </Box> tasks
                        </Typography>
                        <Typography sx={{ fontSize: "0.7rem", color: "text.disabled" }}>
                          <Box component="span" sx={{ fontWeight: 600 }}>{skillCount}</Box> skills
                        </Typography>
                      </Box>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                        <Box sx={{ width: 5, height: 5, borderRadius: "50%", bgcolor: isActive ? "#22c55e" : "text.disabled" }} />
                        <Typography sx={{ fontSize: "0.65rem", color: "text.disabled" }}>
                          {lastScan ? formatTimeAgo(lastScan) : "Never"}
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
                  "&:hover": { borderColor: "rgba(124,92,252,0.3)", bgcolor: "rgba(124,92,252,0.03)" },
                }}
              >
                <Box sx={{
                  width: 32, height: 32, borderRadius: "50%", bgcolor: "rgba(124,92,252,0.08)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <AddRoundedIcon sx={{ fontSize: 16, color: "#7C5CFC" }} />
                </Box>
                <Typography sx={{ fontSize: "0.78rem", fontWeight: 600, color: "text.secondary" }}>New Agent</Typography>
              </Box>
            </Box>
          )}
        </>
      ) : activeTab === 1 ? (
        <Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 2 }}>
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel id="skill-channel-filter-label">Channel</InputLabel>
              <Select
                labelId="skill-channel-filter-label"
                label="Channel"
                value={skillChannelFilter}
                onChange={(e) => setSkillChannelFilter(e.target.value)}
                sx={{
                  fontSize: "0.82rem",
                  borderRadius: "8px",
                  "& .MuiSelect-select": { py: 0.9 },
                }}
              >
                <MenuItem value="all">
                  <Typography sx={{ fontSize: "0.82rem" }}>All Channels</Typography>
                </MenuItem>
                {AGENT_CHANNEL_OPTIONS.map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                      <Box
                        sx={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          bgcolor: CHANNEL_COLORS[option.value] || "#9ca3af",
                          flexShrink: 0,
                        }}
                      />
                      <Typography sx={{ fontSize: "0.82rem" }}>{option.label}</Typography>
                    </Box>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl size="small" sx={{ minWidth: 140 }}>
              <InputLabel id="skill-type-filter-label">Type</InputLabel>
              <Select
                labelId="skill-type-filter-label"
                label="Type"
                value={skillTypeFilter}
                onChange={(e) => setSkillTypeFilter(e.target.value)}
                sx={{
                  fontSize: "0.82rem",
                  borderRadius: "8px",
                  "& .MuiSelect-select": { py: 0.9 },
                }}
              >
                <MenuItem value="all">
                  <Typography sx={{ fontSize: "0.82rem" }}>All Types</Typography>
                </MenuItem>
                <MenuItem value="primitive">
                  <Typography sx={{ fontSize: "0.82rem" }}>Primitive</Typography>
                </MenuItem>
                <MenuItem value="industry">
                  <Typography sx={{ fontSize: "0.82rem" }}>Industry</Typography>
                </MenuItem>
              </Select>
            </FormControl>

            {hasActiveSkillFilter && (
              <Button
                size="small"
                onClick={() => {
                  setSkillChannelFilter("all");
                  setSkillTypeFilter("all");
                }}
                sx={{
                  textTransform: "none",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  color: "text.secondary",
                  minWidth: "auto",
                  px: 1,
                  "&:hover": { color: "text.primary" },
                }}
              >
                Clear filters
              </Button>
            )}

            <Typography sx={{ fontSize: "0.72rem", color: "text.disabled", ml: "auto" }}>
              Showing {filteredSkills.length} of {totalCatalogSkills} skills
            </Typography>
          </Box>

          {groupedSkills.length === 0 ? (
            <Box sx={{ py: 2, color: "text.disabled", fontSize: "0.78rem" }}>No skills match this filter.</Box>
          ) : (
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)" },
                gap: 1.5,
              }}
            >
              {groupedSkills.flatMap(([category, skills]) => [
                <CategoryHeader key={`${category}-header`} label={category} count={skills.length} />,
                ...skills.map((skill) => {
                  const Icon = getSkillIcon(skill?.icon);
                  const channels = Array.isArray(skill?.channels) ? skill.channels : [];
                  const isComingSoon = `${skill?.status}` === "coming_soon";
                  const categoryColor = getSkillCategoryColor(skill);
                  return (
                    <Box
                      key={skill.id}
                      sx={{
                        p: 2,
                        borderRadius: "10px",
                        border: 1,
                        borderColor: "divider",
                        bgcolor: "background.paper",
                        display: "flex",
                        flexDirection: "column",
                        gap: 0.75,
                        opacity: isComingSoon ? 0.75 : 1,
                      }}
                    >
                      <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 0.75 }}>
                        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 0.7, minWidth: 0 }}>
                          <Icon sx={{ fontSize: 20, color: categoryColor, mt: 0.2 }} />
                          <Typography sx={{ fontSize: "0.82rem", fontWeight: 700, color: "text.primary", lineHeight: 1.35 }}>
                            {skill.name}
                          </Typography>
                        </Box>
                          {isComingSoon && (
                            <Chip
                              label="Coming Soon"
                              size="small"
                              sx={{
                                height: 18,
                                fontSize: "0.58rem",
                                fontWeight: 600,
                                bgcolor: "action.hover",
                                color: "text.disabled",
                                flexShrink: 0,
                              }}
                            />
                          )}
                      </Box>
                      <Typography
                        sx={{
                          fontSize: "0.72rem",
                          color: "text.secondary",
                          lineHeight: 1.45,
                          display: "-webkit-box",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                        }}
                      >
                        {skill.description}
                      </Typography>
                      <Box sx={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 0.8, mt: "auto" }}>
                        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.6, minWidth: 0 }}>
                          {channels.map((ch) => (
                            <Chip
                              key={ch}
                              label={ch}
                              size="small"
                              sx={{
                                height: 18,
                                fontSize: "0.6rem",
                                fontWeight: 600,
                                bgcolor: `${CHANNEL_COLORS[ch] || "#9ca3af"}12`,
                                color: CHANNEL_COLORS[ch] || "text.secondary",
                                textTransform: "capitalize",
                              }}
                            />
                          ))}
                        </Box>
                        {Boolean(skill.requires_ai) ? (
                          <Chip
                            label="AI"
                            size="small"
                            sx={{
                              height: 18,
                              fontSize: "0.58rem",
                              fontWeight: 700,
                              bgcolor: "rgba(124,92,252,0.08)",
                              color: "#7C5CFC",
                            }}
                          />
                        ) : null}
                      </Box>
                    </Box>
                  );
                }),
              ])}
            </Box>
           )}

           <Box sx={{ mt: 3.2 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
              <Typography sx={{ fontSize: "0.875rem", fontWeight: 700, color: "text.primary" }}>Custom Skills</Typography>
              <Chip
                label={customSkills.length}
                size="small"
                sx={{ height: 18, fontSize: "0.6rem", fontWeight: 700, bgcolor: "rgba(124,92,252,0.06)", color: "#7C5CFC" }}
              />
            </Box>
            <Typography sx={{ fontSize: "0.72rem", color: "text.secondary", mb: 1.5 }}>
              Skills you've created
            </Typography>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, gap: 1.5 }}>
              {customSkills.map((skill) => (
                <Box
                  key={skill.id}
                  onClick={() => handleOpenEditSkill(skill)}
                  sx={{
                    p: 1.8, borderRadius: "10px", bgcolor: "background.paper", border: 1, borderColor: "divider",
                    cursor: "pointer", transition: "all 0.15s", display: "flex", flexDirection: "column", gap: 1,
                    "&:hover": { borderColor: "rgba(124,92,252,0.25)" },
                  }}
                >
                  <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.8 }}>
                      <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: skill.icon_color || "#7C5CFC", flexShrink: 0 }} />
                      <Typography sx={{ fontSize: "0.82rem", fontWeight: 700, color: "text.primary" }}>{skill.name}</Typography>
                    </Box>
                    <Box sx={{ display: "flex", gap: 0.5 }}>
                      <Chip
                        label={skill.is_active ? "Active" : "Inactive"}
                        size="small"
                        sx={{
                          height: 18, fontSize: "0.58rem", fontWeight: 600,
                          bgcolor: skill.is_active ? "rgba(34,197,94,0.08)" : "action.hover",
                          color: skill.is_active ? "#22c55e" : "text.disabled",
                        }}
                      />
                      <Chip
                        label={`v${skill.version || 1}`}
                        size="small"
                        sx={{ height: 18, fontSize: "0.58rem", fontWeight: 600, bgcolor: "rgba(124,92,252,0.06)", color: "#7C5CFC" }}
                      />
                    </Box>
                  </Box>
                  <Typography sx={{ fontSize: "0.72rem", color: "text.secondary", lineHeight: 1.5 }}>{skill.description || "No description"}</Typography>
                  <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <Box sx={{ display: "flex", gap: 0.8, flexWrap: "wrap" }}>
                      <Chip label={skill.trigger_type || "scan"} size="small" variant="outlined" sx={{ height: 18, fontSize: "0.6rem", fontWeight: 600, borderColor: "divider", color: "text.secondary", textTransform: "capitalize" }} />
                      {skill.channels && skill.channels.length > 0 && skill.channels.map((ch) => (
                        <Chip
                          key={ch}
                          label={ch}
                          size="small"
                          sx={{
                            height: 18, fontSize: "0.6rem", fontWeight: 600,
                            bgcolor: (CHANNEL_COLORS[ch] || "#9ca3af") + "10",
                            color: CHANNEL_COLORS[ch] || "text.secondary",
                            textTransform: "capitalize",
                          }}
                        />
                      ))}
                    </Box>
                    <Typography sx={{ fontSize: "0.62rem", color: "text.disabled" }}>
                      {skill.used_by_count > 0 ? `${skill.used_by_count} agent${skill.used_by_count !== 1 ? "s" : ""}` : "Unassigned"}
                    </Typography>
                  </Box>
                </Box>
              ))}
              <Box
                onClick={handleOpenCreateSkill}
                sx={{
                  borderRadius: "10px", border: "2px dashed", borderColor: "divider", bgcolor: "background.paper",
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                  gap: 0.8, cursor: "pointer", transition: "all 0.15s", minHeight: 100,
                  "&:hover": { borderColor: "rgba(124,92,252,0.3)", bgcolor: "rgba(124,92,252,0.03)" },
                }}
              >
                <Box sx={{ width: 32, height: 32, borderRadius: "50%", bgcolor: "rgba(124,92,252,0.08)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <AddRoundedIcon sx={{ fontSize: 16, color: "#7C5CFC" }} />
                </Box>
                <Typography sx={{ fontSize: "0.78rem", fontWeight: 600, color: "text.secondary" }}>Create Skill</Typography>
              </Box>
            </Box>
            {customSkills.length === 0 && (
              <Typography sx={{ mt: 1.1, fontSize: "0.72rem", color: "text.disabled" }}>
                Create custom skills for this property management workspace.
              </Typography>
            )}
          </Box>
        </Box>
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
                    bgcolor: isActive ? "#7C5CFC" : "background.paper",
                    color: isActive ? "#fff" : "text.secondary",
                    border: isActive ? "none" : 1,
                    borderColor: isActive ? "transparent" : "divider",
                    "&:hover": { bgcolor: isActive ? "#6a4de0" : "action.hover" },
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
              {AGENT_CHANNEL_OPTIONS.map((option) => (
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
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={Boolean(agentForm.ai_enhanced)}
                  onChange={(event) => setAgentForm((prev) => ({ ...prev, ai_enhanced: event.target.checked }))}
                />
              }
              label={<Typography sx={{ fontSize: "0.82rem" }}>AI Enhanced</Typography>}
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
                    {agentForm.auto_execute
                      ? "Tasks found by this agent will be executed automatically without manual approval."
                      : "Tasks will be queued for your review before execution."}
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
            <Box sx={{ maxHeight: 260, overflowY: "auto", pr: 0.5 }}>
              <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {dialogCoreSkills.length > 0 && (
                  <Box>
                    <Typography sx={{ fontSize: "0.68rem", fontWeight: 700, color: "text.secondary", mb: 0.6, px: 0.2 }}>
                      Core
                    </Typography>
                    <FormGroup>
                        {dialogCoreSkills.map((skill, index) => {
                          const key = getSkillKey(skill);
                          if (!key) return null;
                          const checked = (agentForm.skills || []).includes(key);
                          return (
                          <Box
                            key={key}
                            sx={{
                              py: 0.6,
                              px: 1,
                              borderRadius: "6px",
                              transition: "background 0.1s",
                              "&:hover": { bgcolor: "action.hover" },
                            }}
                          >
                            <FormControlLabel
                              control={
                                  <Checkbox
                                    size="small"
                                    checked={checked}
                                    onChange={(event) => onToggleSkill(key, event.target.checked)}
                                    sx={{
                                      color: "text.disabled",
                                      "&.Mui-checked": { color: "#7C5CFC" },
                                    }}
                                  />
                              }
                              label={
                                <Box sx={{ ml: 0.3 }}>
                                  <Typography sx={{ fontSize: "0.82rem", fontWeight: checked ? 600 : 400 }}>
                                    {getSkillName(skill)}
                                  </Typography>
                                  {getSkillDescription(skill) && (
                                    <Typography sx={{ fontSize: "0.7rem", color: "text.disabled", lineHeight: 1.4 }}>
                                      {getSkillDescription(skill)}
                                    </Typography>
                                  )}
                                </Box>
                              }
                              sx={{ m: 0, alignItems: "flex-start", "& .MuiFormControlLabel-label": { pt: 0.3 } }}
                            />
                            {index < dialogCoreSkills.length - 1 && <Divider sx={{ mt: 0.6 }} />}
                          </Box>
                        );
                      })}
                    </FormGroup>
                  </Box>
                )}
                {dialogCoreSkills.length > 0 && dialogIndustrySkills.length > 0 && <Divider sx={{ my: 1 }} />}
                {dialogIndustrySkills.length > 0 && (
                  <Box>
                    <Typography sx={{ fontSize: "0.68rem", fontWeight: 700, color: "text.secondary", mb: 0.6, px: 0.2 }}>
                      Industry
                    </Typography>
                    <FormGroup>
                        {dialogIndustrySkills.map((skill, index) => {
                          const key = getSkillKey(skill);
                          if (!key) return null;
                          const checked = (agentForm.skills || []).includes(key);
                          return (
                          <Box
                            key={key}
                            sx={{
                              py: 0.6,
                              px: 1,
                              borderRadius: "6px",
                              transition: "background 0.1s",
                              "&:hover": { bgcolor: "action.hover" },
                            }}
                          >
                            <FormControlLabel
                              control={
                                  <Checkbox
                                    size="small"
                                    checked={checked}
                                    onChange={(event) => onToggleSkill(key, event.target.checked)}
                                    sx={{
                                      color: "text.disabled",
                                      "&.Mui-checked": { color: "#7C5CFC" },
                                    }}
                                  />
                              }
                              label={
                                <Box sx={{ ml: 0.3 }}>
                                  <Typography sx={{ fontSize: "0.82rem", fontWeight: checked ? 600 : 400 }}>
                                    {getSkillName(skill)}
                                  </Typography>
                                  {getSkillDescription(skill) && (
                                    <Typography sx={{ fontSize: "0.7rem", color: "text.disabled", lineHeight: 1.4 }}>
                                      {getSkillDescription(skill)}
                                    </Typography>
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
          )}

          {/* Skill count summary */}
          {filteredSkillsLibrary.length > 0 && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.8, mt: 1.5, mb: 1 }}>
              <Chip
                label={`${(agentForm.skills || []).length} / ${filteredSkillsLibrary.length} selected`}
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
                bgcolor: "#7C5CFC",
                "&:hover": { bgcolor: "#6a4de0" },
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
