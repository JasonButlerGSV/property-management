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
  useTheme,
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

function AgentManager() {
  const theme = useTheme();

  const [activeTab, setActiveTab] = useState(0);
  const [agentProfiles, setAgentProfiles] = useState([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [skillsLibrary, setSkillsLibrary] = useState([]);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [customSkills, setCustomSkills] = useState([]);
  const [customSkillsLoading, setCustomSkillsLoading] = useState(true);
  const [agentDialogOpen, setAgentDialogOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState(null);
  const [agentForm, setAgentForm] = useState({
    name: "",
    channel: "collections",
    is_active: true,
    ai_enhanced: false,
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

  const channelOrder = useMemo(() => {
    return AGENT_CHANNEL_OPTIONS.reduce((acc, option, index) => {
      acc[option.value] = index;
      return acc;
    }, {});
  }, []);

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
    const mapped = CHANNEL_SKILL_MAP[normalized];
    return Array.isArray(mapped) ? new Set(mapped) : null;
  }, [agentForm.channel]);

  const filteredSkillsLibrary = useMemo(() => {
    if (!Array.isArray(skillsLibrary)) {
      return [];
    }
    if (!selectedChannelSkillSet) {
      return skillsLibrary;
    }
    return skillsLibrary.filter((skill) => {
      const key = getSkillKey(skill);
      return Boolean(key) && selectedChannelSkillSet.has(key);
    });
  }, [selectedChannelSkillSet, skillsLibrary]);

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
      setSkillsLibrary(extractList(response));
    } catch (error) {
      console.error("Failed to load skills library", error);
      setSkillsLibrary([]);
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
          is_active: Boolean(profile?.is_active),
          ai_enhanced: Boolean(profile?.ai_enhanced),
          skills: normalizeProfileSkills(profile?.skills),
        }
      : {
          name: "",
          channel: "collections",
          is_active: true,
          ai_enhanced: false,
          skills: CHANNEL_DEFAULT_SKILLS.collections,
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
    const allowedSkills = CHANNEL_SKILL_MAP[nextChannel];
    const defaults = Array.isArray(CHANNEL_DEFAULT_SKILLS[nextChannel]) ? CHANNEL_DEFAULT_SKILLS[nextChannel] : [];
    setAgentForm((previous) => {
      const current = Array.isArray(previous.skills) ? previous.skills : [];
      const normalizedCurrent = current.map((item) => `${item}`.trim()).filter(Boolean);
      const filtered = Array.isArray(allowedSkills)
        ? normalizedCurrent.filter((skill) => allowedSkills.includes(skill))
        : normalizedCurrent;
      const nextSkills = editingAgent ? filtered : defaults.filter((skill) => allowedSkills?.includes(skill));
      return {
        ...previous,
        channel: nextChannel,
        skills: normalizeProfileSkills(nextSkills),
      };
    });
  };

  const handleCreateAgent = async () => {
    const name = `${agentForm.name || ""}`.trim();
    if (!name) {
      setAgentFormError("Agent name is required.");
      return;
    }
    try {
      setAgentSaving(true);
      await createAgentProfile({
        name,
        channel: normalizeAgentChannelValue(agentForm.channel),
        is_active: Boolean(agentForm.is_active),
        ai_enhanced: Boolean(agentForm.ai_enhanced),
        skills: Array.isArray(agentForm.skills) ? agentForm.skills : [],
      });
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
      await updateAgentProfile(editingAgent.id, {
        name,
        channel: normalizeAgentChannelValue(agentForm.channel),
        is_active: Boolean(agentForm.is_active),
        ai_enhanced: Boolean(agentForm.ai_enhanced),
        skills: Array.isArray(agentForm.skills) ? agentForm.skills : [],
      });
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

  return (
    <Box sx={{ color: "text.primary", px: { xs: 2, md: 3 }, py: 2.5 }}>
      <Box sx={{ display: "flex", gap: 0, borderBottom: 1, borderColor: "divider", mb: 3 }}>
        {[
          { label: "Agents", count: agentProfiles.length },
          { label: "Skills", count: (skillsLibrary?.length || 0) + (customSkills?.length || 0) },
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
            onClick={activeTab === 1 ? handleOpenCreateSkill : () => setAgentDialogOpen(true)}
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

                return (
                  <Box
                    key={agent.id}
                    sx={{
                      p: 2,
                      borderRadius: "10px",
                      border: 1,
                      borderColor: "divider",
                      bgcolor: "background.paper",
                      cursor: "pointer",
                      transition: "all 0.15s",
                      opacity: agent.is_active ? 1 : 0.55,
                      "&:hover": { borderColor: "rgba(124,92,252,0.25)" },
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
                onClick={() => setAgentDialogOpen(true)}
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
          {customSkills.length > 0 && (
            <Box sx={{ mb: 3.5 }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
                <Typography sx={{ fontSize: "0.875rem", fontWeight: 700, color: "text.primary" }}>Custom Skills</Typography>
                <Chip label={customSkills.length} size="small" sx={{ height: 18, fontSize: "0.6rem", fontWeight: 700, bgcolor: "rgba(124,92,252,0.06)", color: "#7C5CFC" }} />
              </Box>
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
                        <Chip label={`v${skill.version || 1}`} size="small" sx={{ height: 18, fontSize: "0.58rem", fontWeight: 600, bgcolor: "rgba(124,92,252,0.06)", color: "#7C5CFC" }} />
                      </Box>
                    </Box>
                    <Typography sx={{ fontSize: "0.72rem", color: "text.secondary", lineHeight: 1.5 }}>{skill.description || "No description"}</Typography>
                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <Box sx={{ display: "flex", gap: 0.8 }}>
                        <Chip label={skill.trigger_type || "scan"} size="small" variant="outlined" sx={{ height: 18, fontSize: "0.6rem", fontWeight: 600, borderColor: "divider", color: "text.secondary", textTransform: "capitalize" }} />
                        {skill.channels && skill.channels.length > 0 && skill.channels.map(ch => (
                          <Chip key={ch} label={ch} size="small" sx={{ height: 18, fontSize: "0.6rem", fontWeight: 600, bgcolor: (CHANNEL_COLORS[ch] || "#9ca3af") + "10", color: CHANNEL_COLORS[ch] || "text.secondary", textTransform: "capitalize" }} />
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
            </Box>
          )}

          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
              <Typography sx={{ fontSize: "0.875rem", fontWeight: 700, color: "text.primary" }}>Stock Skills</Typography>
              <Chip label={skillsLibrary?.length || 0} size="small" sx={{ height: 18, fontSize: "0.6rem", fontWeight: 700, bgcolor: "action.hover", color: "text.disabled" }} />
            </Box>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, gap: 1.5 }}>
              {(skillsLibrary || []).map((skill, idx) => {
                const skillChannel = skill.channel || skill.channels?.[0] || "";
                const channelColor = CHANNEL_COLORS[skillChannel] || "#9ca3af";
                return (
                  <Box
                    key={idx}
                    sx={{
                      p: 1.8, borderRadius: "10px", bgcolor: "background.paper", border: 1, borderColor: "divider",
                      cursor: "pointer", transition: "all 0.15s", display: "flex", flexDirection: "column", gap: 1,
                      "&:hover": { borderColor: "rgba(124,92,252,0.25)" },
                    }}
                  >
                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                      <Typography sx={{ fontSize: "0.82rem", fontWeight: 700, color: "text.primary" }}>
                        {skill.name || skill.label || skill.key}
                      </Typography>
                      <Chip label="Stock" size="small" sx={{ height: 18, fontSize: "0.58rem", fontWeight: 600, bgcolor: "action.hover", color: "text.disabled" }} />
                    </Box>
                    <Typography sx={{ fontSize: "0.72rem", color: "text.secondary", lineHeight: 1.5 }}>
                      {skill.description || "Built-in skill"}
                    </Typography>
                    <Box sx={{ display: "flex", gap: 0.8 }}>
                      {skillChannel && (
                        <Chip label={skillChannel} size="small" sx={{ height: 18, fontSize: "0.6rem", fontWeight: 600, bgcolor: `${channelColor}10`, color: channelColor, textTransform: "capitalize" }} />
                      )}
                    </Box>
                  </Box>
                );
              })}
            </Box>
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
      <Dialog
        open={agentDialogOpen}
        onClose={closeAgentDialog}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{editingAgent ? "Edit Agent" : "Create Agent"}</DialogTitle>
        <DialogContent dividers>
          <TextField
            label="Agent name"
            value={agentForm.name}
            onChange={(event) => setAgentForm((prev) => ({ ...prev, name: event.target.value }))}
            fullWidth
            error={Boolean(agentFormError)}
            helperText={agentFormError}
            margin="dense"
          />
          <FormControl fullWidth margin="dense">
            <InputLabel id="agent-channel-select-label">Channel</InputLabel>
            <Select
              labelId="agent-channel-select-label"
              label="Channel"
              value={agentForm.channel}
              onChange={handleAgentChannelChange}
            >
              {AGENT_CHANNEL_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControlLabel
            control={<Switch checked={Boolean(agentForm.is_active)} onChange={(event) => setAgentForm((prev) => ({ ...prev, is_active: event.target.checked }))} />}
            label="Active"
          />
          <FormControlLabel
            control={<Switch checked={Boolean(agentForm.ai_enhanced)} onChange={(event) => setAgentForm((prev) => ({ ...prev, ai_enhanced: event.target.checked }))} />}
            label="AI Enhanced"
          />

          <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>
            Skills
          </Typography>
          {skillsLoading ? (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <CircularProgress size={16} />
              <Typography variant="body2" sx={{ color: "text.secondary" }}>Loading skills...</Typography>
            </Box>
          ) : filteredSkillsLibrary.length === 0 ? (
            <Typography sx={{ color: "text.secondary" }}>No skills available for this channel.</Typography>
          ) : (
            <FormGroup sx={{ maxHeight: 280, overflowY: "auto", pr: 0.5 }}>
              {filteredSkillsLibrary.map((skill, index) => {
                const key = getSkillKey(skill);
                if (!key) return null;
                const checked = (agentForm.skills || []).includes(key);
                return (
                  <Box key={key}>
                    <FormControlLabel
                      control={
                        <Checkbox
                          size="small"
                          checked={checked}
                          onChange={(event) => onToggleSkill(key, event.target.checked)}
                        />
                      }
                      label={
                        <Box>
                          <Typography>{getSkillName(skill)}</Typography>
                          <Typography variant="caption" sx={{ color: "text.secondary" }}>
                            {getSkillDescription(skill)}
                          </Typography>
                        </Box>
                      }
                    />
                    {index < filteredSkillsLibrary.length - 1 ? <Divider /> : null}
                  </Box>
                );
              })}
            </FormGroup>
          )}
        </DialogContent>
        <DialogActions sx={{ display: "flex", justifyContent: "space-between", gap: 1, px: 3, py: 2 }}>
          {editingAgent?.id ? (
            <Button color="error" onClick={handleDeleteAgent} disabled={agentSaving || agentDeleting}>
              {agentDeleting ? "Deleting..." : "Delete"}
            </Button>
          ) : (
            <Box />
          )}
          <Box sx={{ display: "inline-flex", gap: 1 }}>
            <Button onClick={closeAgentDialog} disabled={agentSaving || agentDeleting}>
              Cancel
            </Button>
            <Button
              variant="contained"
              onClick={editingAgent?.id ? handleUpdateAgent : handleCreateAgent}
              disabled={agentSaving || agentDeleting}
            >
              {agentSaving ? "Saving..." : editingAgent?.id ? "Update" : "Create"}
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


