import { useMemo, useState } from "react";
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputAdornment,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import FiberManualRecordIcon from "@mui/icons-material/FiberManualRecord";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import SearchIcon from "@mui/icons-material/Search";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import BuildIcon from "@mui/icons-material/Build";
import CampaignIcon from "@mui/icons-material/Campaign";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import HandshakeIcon from "@mui/icons-material/Handshake";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import BuildRoundedIcon from "@mui/icons-material/BuildRounded";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import HowToRegIcon from "@mui/icons-material/HowToReg";
import HandymanIcon from "@mui/icons-material/Handyman";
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
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import ScoreIcon from "@mui/icons-material/Score";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import FollowTheSignsIcon from "@mui/icons-material/FollowTheSigns";
import EventRepeatIcon from "@mui/icons-material/EventRepeat";
import EngineeringIcon from "@mui/icons-material/Engineering";
import PriceCheckIcon from "@mui/icons-material/PriceCheck";
import ChecklistIcon from "@mui/icons-material/Checklist";
import ViewListIcon from "@mui/icons-material/ViewList";
import ViewModuleIcon from "@mui/icons-material/ViewModule";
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

// ─── ERP Channel Definitions ───
export const ERP_CHANNELS = [
  { value: "marketing", label: "Marketing", icon: CampaignRoundedIcon, color: "#ec4899" },
  { value: "sales", label: "Sales", icon: DescriptionRoundedIcon, color: "#3b82f6" },
  { value: "operations", label: "Operations", icon: BuildRoundedIcon, color: "#10b981" },
  { value: "finance", label: "Finance", icon: AccountBalanceWalletOutlinedIcon, color: "#8b5cf6" },
  { value: "hr", label: "HR", icon: HowToRegIcon, color: "#f43f5e" },
  { value: "itsm", label: "ITSM", icon: HandymanIcon, color: "#f59e0b" },
];

export const ERP_CHANNEL_COLORS = Object.fromEntries(
  ERP_CHANNELS.map((ch) => [ch.value, ch.color])
);

// ─── Skill Type Config ───
const TYPE_CONFIG = {
  primitive: {
    label: "Reasoning",
    shortLabel: "PRM",
    color: "#6b7280",
    bg: "rgba(107,114,128,0.08)",
    description: "Model capability",
  },
  erp: {
    label: "Tool Use",
    shortLabel: "ERP",
    color: "#7C5CFC",
    bg: "rgba(124,92,252,0.08)",
    description: "Tool-integrated capability",
  },
  industry: {
    label: "Industry Workflows",
    shortLabel: "IND",
    color: "#f59e0b",
    bg: "rgba(245,158,11,0.08)",
    description: "Vertical-specific workflow",
  },
  custom: {
    label: "Custom",
    shortLabel: "CST",
    color: "#06b6d4",
    bg: "rgba(6,182,212,0.08)",
    description: "Workspace-defined skill",
  },
};

// ─── Icon Map ───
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
  Handshake: HandshakeIcon,
  Build: BuildIcon,
  AccountBalance: AccountBalanceIcon,
  Handyman: HandymanIcon,
};

const TIER_FILTER_OPTIONS = [
  { value: "all", label: "All Tiers" },
  { value: "primitive", label: "Reasoning" },
  { value: "erp", label: "Tool Use" },
  { value: "industry", label: "Industry Workflows" },
  { value: "custom", label: "Custom" },
];

const CHANNEL_FILTER_OPTIONS = [
  { value: "all", label: "All Channels" },
  ...ERP_CHANNELS.map((channel) => ({
    value: channel.value,
    label: channel.label,
  })),
];

const VIEW_MODE_OPTIONS = [
  { value: "cards", label: "Cards", icon: ViewModuleIcon },
  { value: "table", label: "List", icon: ViewListIcon },
];

const SEARCH_SORTABLE_FIELDS = new Set(["name", "tier", "status", "used_by", "channels"]);

const normalizeSearchText = (value) => `${value === null || value === undefined ? "" : value}`.trim().toLowerCase();

const getStandardSkillSearchText = (skill) => {
  const fields = [
    normalizeSearchText(skill?.name),
    normalizeSearchText(skill?.description),
    normalizeSearchText(skill?.id),
    normalizeSearchText(skill?.slug),
    normalizeSearchText(skill?.code),
    normalizeSearchText(skill?.category),
    normalizeSearchText(skill?.layer),
    normalizeSearchText(skill?.type),
    normalizeSearchText(skill?.status),
    normalizeSearchText(getDisplaySkillTier(skill)),
    normalizeSearchText(skill?.vertical),
  ];

  if (Array.isArray(skill?.channels)) {
    fields.push(...skill.channels.map((channel) => normalizeSearchText(channel)));
  }

  if (normalizeSearchText(skill?.canonical_key)) {
    fields.push(normalizeSearchText(skill.canonical_key));
  }

  return fields.filter(Boolean).join(" ");
};

const getCustomSkillSearchText = (skill) => {
  const fields = [
    normalizeSearchText(skill?.name),
    normalizeSearchText(skill?.description),
    normalizeSearchText(skill?.id),
    normalizeSearchText(skill?.slug),
    normalizeSearchText(skill?.version),
    normalizeSearchText(skill?.trigger_type),
    normalizeSearchText(skill?.status),
    skill?.is_active ? "active" : "inactive",
  ];

  if (Array.isArray(skill?.channels)) {
    fields.push(...skill.channels.map((channel) => normalizeSearchText(channel)));
  }

  return fields.filter(Boolean).join(" ");
};

const getChannelsForDisplay = (channels) => {
  if (!Array.isArray(channels)) {
    return [];
  }

  return channels
    .map((channel) => `${channel || ""}`.trim().toLowerCase())
    .filter(Boolean);
};

const getUsedByCount = (skill = {}) => {
  const count = Number(skill.used_by_count);
  return Number.isFinite(count) ? count : 0;
};

const getStatusForSkill = (skill, isCustom = false) => {
  if (isCustom) {
    return skill?.is_active ? "Active" : "Inactive";
  }
  return isSkillAvailable(skill) ? "Active" : "Coming Soon";
};

const getSortValue = (row, field) => {
  if (!SEARCH_SORTABLE_FIELDS.has(field)) {
    return "";
  }

  if (field === "used_by") {
    return Number(row.usedByCount) || 0;
  }

  if (field === "name") {
    return `${row.name || ""}`.toLowerCase();
  }

  if (field === "tier") {
    return `${row.tierLabel || ""}`.toLowerCase();
  }

  if (field === "status") {
    return `${row.statusLabel || ""}`.toLowerCase();
  }

  if (field === "channels") {
    return `${row.channelsLabel || ""}`.toLowerCase();
  }

  return "";
};

const toTitleCase = (value) => {
  if (!value) return value;
  return `${String(value).charAt(0).toUpperCase()}${String(value).slice(1)}`;
};

const getCategoryBucket = (category = "") => {
  const normalized = String(category || "").toLowerCase();
  if (["communication", "marketing"].includes(normalized)) return "communication";
  if (["finance", "accounting"].includes(normalized)) return "finance";
  if (["operations", "maintenance"].includes(normalized)) return "operations";
  if (["sales", "leasing"].includes(normalized)) return "sales";
  return "default";
};

const getCanonicalSkillKey = (skill) => {
  if (!skill || typeof skill !== "object") {
    return `${skill || ""}`.trim();
  }
  const canonical = `${skill?.canonical_key || ""}`.trim();
  return canonical || `${skill?.id || ""}`.trim();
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

const getDisplaySkillTier = (skill) => {
  const layer = getSkillLayer(skill);
  if (layer === "reasoning") return "primitive";
  if (layer === "tool_use") return "erp";
  return layer;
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

const getCapabilities = (skill) => {
  const items = [];

  if (skill?.requires_ai) {
    items.push("Requires AI/LLM connection");
  }

  if (Array.isArray(skill?.channels) && skill.channels.length > 0) {
    items.push(`Available in: ${skill.channels.map(toTitleCase).join(", ")}`);
  }

  if (skill?.vertical) {
    items.push(`Industry vertical: ${String(skill.vertical).toUpperCase()}`);
  }

  const isAvailable = typeof skill?.available === "boolean" ? skill.available : `${skill?.status}` === "active";

  if (isAvailable) {
    items.push("Status: Live — fully functional");
  } else {
    items.push("Status: Coming Soon — not yet implemented");
  }

  return items;
};

const getDependencyItems = (skill) => {
  const skillLayer = getSkillLayer(skill);
  if (skillLayer === "reasoning") {
    return ["No dependencies — base capability"];
  }

  const categoryBucket = getCategoryBucket(skill?.category);
  const dependencies = [];

  if (categoryBucket === "communication") {
    dependencies.push("Reasoning used: summarize, query_records (reasoning)");
  } else if (categoryBucket === "finance") {
    dependencies.push("Reasoning used: query_records, calculate (data)");
  } else if (categoryBucket === "operations") {
    dependencies.push("Reasoning used: query_records, calculate (data)");
  } else if (categoryBucket === "sales") {
    dependencies.push("Reasoning used: summarize, classify (reasoning)");
    dependencies.push("Reasoning used: query_records, calculate (data)");
  } else {
    dependencies.push("Reasoning used: query_records, calculate (data)");
  }

  if (skillLayer === "industry") {
    const extendsLabel =
      categoryBucket === "communication"
        ? "send_message, create_notification"
        : categoryBucket === "finance"
        ? "query_records, calculate, generate_rent_charges, apply_late_fee"
        : categoryBucket === "operations"
        ? "assign_vendor, review_vendor_work"
        : categoryBucket === "sales"
        ? "create_work_order, create_listing, assign_vendor"
        : "core ERP workflows";
    dependencies.push(`Extends: ${extendsLabel}`);
  }

  return dependencies;
};

const getExternalServiceText = (skill) => {
  const skillId = String(skill?.id || "").toLowerCase();
  const noExternalServiceIds = new Set([
    "send_message",
    "create_notification",
    "assign_vendor",
    "approve_application",
    "apply_late_fee",
    "generate_rent_charges",
    "flag_for_review",
  ]);
  const noExternalPrefixes = ["get_", "update_", "create_work", "create_listing", "create_journal"];

  if (["email", "notice", "reminder", "screening_consent", "lease_document", "renewal"].some((token) =>
    skillId.includes(token)
  )) {
    return "Uses backend email delivery; messages are sent from Django email sender (DEFAULT_FROM_EMAIL).";
  }

  if (skillId.includes("payment")) {
    return "Requires: Stripe for payment processing";
  }

  if (noExternalServiceIds.has(skillId) || noExternalPrefixes.some((prefix) => skillId.startsWith(prefix))) {
    return "No external services — runs entirely within Onyx";
  }

  if (!isSkillAvailable(skill)) {
    return "Dependencies will be determined during implementation";
  }

  return "Dependencies will be determined during implementation";
};

const isSkillAvailable = (skill) => {
  if (!skill) {
    return false;
  }
  if (typeof skill.available === "boolean") {
    return skill.available;
  }
  return `${skill.status}` === "active";
};

const getSkillIcon = (iconName) => SKILL_ICON_MAP[iconName] || SmartToyIcon;

// ─── Type Badge ───
const TypeBadge = ({ type }) => {
  const config = TYPE_CONFIG[type] || TYPE_CONFIG.erp;
  return (
    <Chip
      label={config.label}
      size="small"
      sx={{
        height: 18,
        fontSize: "0.56rem",
        fontWeight: 700,
        letterSpacing: "0.03em",
        bgcolor: config.bg,
        color: config.color,
        borderRadius: "4px",
        flexShrink: 0,
      }}
    />
  );
};

// ─── Layer Section Header ───
const LayerHeader = ({ type, count }) => {
  const config = TYPE_CONFIG[type] || TYPE_CONFIG.erp;
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 2.5, mb: 1.5, gridColumn: "1 / -1" }}>
      <Box
        sx={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          bgcolor: config.color,
          flexShrink: 0,
        }}
      />
      <Typography
        sx={{
          fontSize: "0.68rem",
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          color: config.color,
        }}
      >
        {config.label}
      </Typography>
      <Chip
        label={count}
        size="small"
        sx={{
          height: 16,
          fontSize: "0.56rem",
          fontWeight: 700,
          bgcolor: config.bg,
          color: config.color,
        }}
      />
      <Typography
        sx={{
          fontSize: "0.62rem",
          color: "text.disabled",
          fontStyle: "italic",
        }}
      >
        {config.description}
      </Typography>
      <Box sx={{ flex: 1, height: "1px", bgcolor: "divider" }} />
    </Box>
  );
};

/**
 * SkillsTab — Channel tabs with layered skill cards.
 *
 * Props:
 *   skillsData    — { primitives, erp_skills, industry_skills } from API
 *   customSkills  — user-created custom skills array
 *   onCreateSkill — callback to open skill builder (create mode)
 *   onEditSkill   — callback to open skill builder (edit mode)
 */
export default function SkillsTab({
  skillsData,
  customSkills = [],
  onCreateSkill,
  onEditSkill,
}) {
  const [tierFilter, setTierFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState("cards");
  const [sortBy, setSortBy] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [selectedSkill, setSelectedSkill] = useState(null);
  const [detailOpen, setDetailOpen] = useState(false);

  const primitives = useMemo(
    () => dedupeSkillsByCanonical(Array.isArray(skillsData?.primitives) ? skillsData.primitives : []),
    [skillsData]
  );

  const erpSkills = useMemo(
    () => dedupeSkillsByCanonical(Array.isArray(skillsData?.erp_skills) ? skillsData.erp_skills : []),
    [skillsData]
  );

  const industrySkills = useMemo(
    () =>
      dedupeSkillsByCanonical(
        Array.isArray(skillsData?.industry_skills) ? skillsData.industry_skills : []
      ),
    [skillsData]
  );

  const filteredSkillsBase = useMemo(() => {
    const filterByChannel = (skills) => {
      if (channelFilter === "all") return skills;
      return skills.filter(
        (skill) => Array.isArray(skill?.channels) && skill.channels.includes(channelFilter)
      );
    };

    if (tierFilter === "primitive") {
      return { primitives, erp: [], industry: [] };
    }

    if (tierFilter === "erp") {
      return { primitives: [], erp: filterByChannel(erpSkills), industry: [] };
    }

    if (tierFilter === "industry") {
      return { primitives: [], erp: [], industry: filterByChannel(industrySkills) };
    }

    if (tierFilter === "custom") {
      return { primitives: [], erp: [], industry: [] };
    }

    return {
      primitives,
      erp: filterByChannel(erpSkills),
      industry: filterByChannel(industrySkills),
    };
  }, [tierFilter, channelFilter, primitives, erpSkills, industrySkills]);

  const normalizedSearchQuery = normalizeSearchText(searchQuery);

  const filteredSkills = useMemo(() => {
    const filterBySearch = (skills) => {
      if (!normalizedSearchQuery) {
        return skills;
      }
      return skills.filter((skill) => getStandardSkillSearchText(skill).includes(normalizedSearchQuery));
    };

    return {
      primitives: filterBySearch(filteredSkillsBase.primitives),
      erp: filterBySearch(filteredSkillsBase.erp),
      industry: filterBySearch(filteredSkillsBase.industry),
    };
  }, [filteredSkillsBase, normalizedSearchQuery]);

  const showCustomSkills = tierFilter === "all" || tierFilter === "custom";
  const showStandardGrid = tierFilter !== "custom";
  const filteredCustomSkills = useMemo(() => {
    if (!showCustomSkills) {
      return [];
    }
    if (!normalizedSearchQuery) {
      return customSkills;
    }
    return customSkills.filter((skill) => getCustomSkillSearchText(skill).includes(normalizedSearchQuery));
  }, [customSkills, normalizedSearchQuery, showCustomSkills]);

  const totalVisible = filteredSkills.primitives.length + filteredSkills.erp.length + filteredSkills.industry.length;
  const hasVisibleSkills = totalVisible > 0 || filteredCustomSkills.length > 0;
  const summaryVisible = totalVisible + filteredCustomSkills.length;

  const tableRows = useMemo(() => {
    const standardRows = [
      ...filteredSkills.primitives.map((skill) => {
        const type = getDisplaySkillTier(skill);
        const typeConfig = TYPE_CONFIG[type] || TYPE_CONFIG.erp;
        const channels = getChannelsForDisplay(skill.channels);
        return {
          id: skill.id || getCanonicalSkillKey(skill),
          name: skill.name || "Untitled skill",
          tierLabel: typeConfig.label || "Library",
          channels,
          channelsLabel: channels.length > 0 ? channels.join(", ") : "all channels",
          statusLabel: getStatusForSkill(skill),
          usedByCount: getUsedByCount(skill),
          rawSkill: skill,
          isCustom: false,
        };
      }),
      ...filteredSkills.erp.map((skill) => {
        const type = getDisplaySkillTier(skill);
        const typeConfig = TYPE_CONFIG[type] || TYPE_CONFIG.erp;
        const channels = getChannelsForDisplay(skill.channels);
        return {
          id: skill.id || getCanonicalSkillKey(skill),
          name: skill.name || "Untitled skill",
          tierLabel: typeConfig.label || "Library",
          channels,
          channelsLabel: channels.length > 0 ? channels.join(", ") : "all channels",
          statusLabel: getStatusForSkill(skill),
          usedByCount: getUsedByCount(skill),
          rawSkill: skill,
          isCustom: false,
        };
      }),
      ...filteredSkills.industry.map((skill) => {
        const type = getDisplaySkillTier(skill);
        const typeConfig = TYPE_CONFIG[type] || TYPE_CONFIG.erp;
        const channels = getChannelsForDisplay(skill.channels);
        return {
          id: skill.id || getCanonicalSkillKey(skill),
          name: skill.name || "Untitled skill",
          tierLabel: typeConfig.label || "Library",
          channels,
          channelsLabel: channels.length > 0 ? channels.join(", ") : "all channels",
          statusLabel: getStatusForSkill(skill),
          usedByCount: getUsedByCount(skill),
          rawSkill: skill,
          isCustom: false,
        };
      }),
    ];

    const customRows = showCustomSkills
      ? filteredCustomSkills.map((skill) => {
          const channels = getChannelsForDisplay(skill.channels);
          return {
            id: skill.id || getCanonicalSkillKey(skill),
            name: skill.name || "Untitled custom skill",
            tierLabel: "Custom",
            channels,
            channelsLabel: channels.length > 0 ? channels.join(", ") : "all channels",
            statusLabel: getStatusForSkill(skill, true),
            usedByCount: getUsedByCount(skill),
            rawSkill: skill,
            isCustom: true,
          };
        })
      : [];

    return [...standardRows, ...customRows];
  }, [filteredSkills, filteredCustomSkills, showCustomSkills]);

  const sortedTableRows = useMemo(() => {
    if (!tableRows.length) {
      return [];
    }

    const direction = sortDirection === "asc" ? 1 : -1;
    return [...tableRows].sort((a, b) => {
      const valueA = getSortValue(a, sortBy);
      const valueB = getSortValue(b, sortBy);

      if (typeof valueA === "number" && typeof valueB === "number") {
        if (valueA === valueB) {
          return `${a.name || ""}`.localeCompare(`${b.name || ""}`) * direction;
        }
        return (valueA - valueB) * direction;
      }

      const compare = `${valueA}`.localeCompare(`${valueB}`);
      if (compare === 0) {
        return `${a.name || ""}`.localeCompare(`${b.name || ""}`) * direction;
      }
      return compare * direction;
    });
  }, [tableRows, sortBy, sortDirection]);

  const handleSortRequest = (field) => {
    if (!SEARCH_SORTABLE_FIELDS.has(field)) {
      return;
    }
    if (sortBy === field) {
      setSortDirection((value) => (value === "asc" ? "desc" : "asc"));
      return;
    }
    setSortBy(field);
    setSortDirection("asc");
  };

  const handleSkillRowClick = (row) => {
    if (row.isCustom) {
      onEditSkill?.(row.rawSkill);
      return;
    }
    openSkillDetail(row.rawSkill);
  };

  const openSkillDetail = (skill) => {
    setSelectedSkill(skill);
    setDetailOpen(true);
  };

  const closeSkillDetail = () => {
    setDetailOpen(false);
    setSelectedSkill(null);
  };

  const renderSkillCard = (skill) => {
    const Icon = getSkillIcon(skill?.icon);
    const channels = Array.isArray(skill?.channels) ? skill.channels : [];
    const isAvailable = isSkillAvailable(skill);
    const isComingSoon = !isAvailable;
    const type = getDisplaySkillTier(skill);
    const typeConfig = TYPE_CONFIG[type] || TYPE_CONFIG.erp;

    return (
      <Box
        key={skill.id}
        onClick={() => openSkillDetail(skill)}
        role="button"
        tabIndex={0}
        sx={{
          p: 2,
          borderRadius: "10px",
          border: 1,
          borderColor: "divider",
          bgcolor: "background.paper",
          display: "flex",
          flexDirection: "column",
          gap: 0.75,
          opacity: isComingSoon ? 0.7 : 1,
          position: "relative",
          transition: "all 0.15s",
          cursor: "pointer",
          "&:hover": {
            borderColor: `${typeConfig.color}40`,
            boxShadow: `0 0 0 1px ${typeConfig.color}10`,
          },
          "&::before": {
            content: '""',
            position: "absolute",
            left: 0,
            top: 8,
            bottom: 8,
            width: 3,
            borderRadius: "0 2px 2px 0",
            bgcolor: typeConfig.color,
            opacity: 0.5,
          },
        }}
      >
        <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 0.75 }}>
          <Box sx={{ display: "flex", alignItems: "flex-start", gap: 0.7, minWidth: 0, pl: 0.5 }}>
            <Icon sx={{ fontSize: 18, color: typeConfig.color, mt: 0.2, flexShrink: 0 }} />
            <Typography sx={{ fontSize: "0.82rem", fontWeight: 700, color: "text.primary", lineHeight: 1.35 }}>
              {skill.name}
            </Typography>
          </Box>
          <Box sx={{ display: "flex", gap: 0.5, flexShrink: 0 }}>
            <TypeBadge type={type} />
            {isComingSoon && (
              <Chip
                label="Soon"
                size="small"
                sx={{
                  height: 18,
                  fontSize: "0.56rem",
                  fontWeight: 600,
                  bgcolor: "action.hover",
                  color: "text.disabled",
                  borderRadius: "4px",
                }}
              />
            )}
          </Box>
        </Box>

        <Typography
          sx={{
            fontSize: "0.72rem",
            color: "text.secondary",
            lineHeight: 1.45,
            pl: 0.5,
            display: "-webkit-box",
            overflow: "hidden",
            textOverflow: "ellipsis",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
          }}
        >
          {skill.description}
        </Typography>

        <Box sx={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 0.8, mt: "auto", pl: 0.5 }}>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, minWidth: 0 }}>
            {channels.length > 0
              ? channels.map((ch) => (
                  <Chip
                    key={ch}
                    label={ch}
                    size="small"
                    sx={{
                      height: 16,
                      fontSize: "0.56rem",
                      fontWeight: 600,
                      bgcolor: `${ERP_CHANNEL_COLORS[ch] || "#9ca3af"}12`,
                      color: ERP_CHANNEL_COLORS[ch] || "text.secondary",
                      textTransform: "capitalize",
                    }}
                  />
                ))
              : (
                <Chip
                  label="all channels"
                  size="small"
                  sx={{
                    height: 16,
                    fontSize: "0.56rem",
                    fontWeight: 600,
                    bgcolor: "action.hover",
                    color: "text.disabled",
                  }}
                />
              )}
            {skill.vertical && (
              <Chip
                label={skill.vertical.toUpperCase()}
                size="small"
                sx={{
                  height: 16,
                  fontSize: "0.52rem",
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  bgcolor: "rgba(245,158,11,0.08)",
                  color: "#f59e0b",
                }}
              />
            )}
          </Box>
          {skill.requires_ai && (
            <Chip
              label="AI"
              size="small"
              sx={{
                height: 16,
                fontSize: "0.56rem",
                fontWeight: 700,
                bgcolor: "rgba(124,92,252,0.08)",
                color: "#7C5CFC",
              }}
            />
          )}
        </Box>
      </Box>
    );
  };

  return (
    <Box>
      {/* Filter Controls */}
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          gap: 1,
          alignItems: "flex-end",
          mb: 1.5,
        }}
      >
        <TextField
          size="small"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search skills..."
          sx={{ minWidth: 280, flex: 1 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ fontSize: 16, color: "text.secondary" }} />
              </InputAdornment>
            ),
          }}
        />

        <FormControl size="small" sx={{ minWidth: 170 }}>
          <InputLabel
            id="skill-tier-filter-label"
            sx={{
              color: "text.secondary",
              fontSize: "0.68rem",
              "&.Mui-focused": {
                color: "text.secondary",
              },
            }}
          >
            Skill Tier
          </InputLabel>
          <Select
            value={tierFilter}
            label="Skill Tier"
            labelId="skill-tier-filter-label"
            onChange={(event) => setTierFilter(event.target.value)}
            sx={{
              color: "text.primary",
              fontSize: "0.72rem",
              "& .MuiOutlinedInput-notchedOutline": { borderColor: "divider" },
              "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "text.secondary" },
              "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: "text.secondary" },
              "& .MuiSelect-icon": { color: "text.secondary" },
            }}
          >
            {TIER_FILTER_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <FormControl size="small" sx={{ minWidth: 190 }}>
          <InputLabel
            id="skill-channel-filter-label"
            sx={{
              color: "text.secondary",
              fontSize: "0.68rem",
              "&.Mui-focused": {
                color: "text.secondary",
              },
            }}
          >
            Agent Channel
          </InputLabel>
          <Select
            value={channelFilter}
            label="Agent Channel"
            labelId="skill-channel-filter-label"
            onChange={(event) => setChannelFilter(event.target.value)}
            sx={{
              color: "text.primary",
              fontSize: "0.72rem",
              "& .MuiOutlinedInput-notchedOutline": { borderColor: "divider" },
              "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "text.secondary" },
              "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: "text.secondary" },
              "& .MuiSelect-icon": { color: "text.secondary" },
            }}
          >
            {CHANNEL_FILTER_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <ToggleButtonGroup
          size="small"
          exclusive
          value={viewMode}
          onChange={(event, nextMode) => {
            if (nextMode) {
              setViewMode(nextMode);
            }
          }}
          aria-label="skills view mode"
          sx={{
            "& .MuiToggleButton-root": {
              borderColor: "divider",
              color: "text.secondary",
              textTransform: "none",
            },
          }}
        >
          {VIEW_MODE_OPTIONS.map((option) => (
            <ToggleButton key={option.value} value={option.value} aria-label={option.label} sx={{ px: 1.5 }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 0.4 }}>
                <option.icon sx={{ fontSize: 16 }} />
                <Typography sx={{ fontSize: "0.7rem" }}>{option.label}</Typography>
              </Box>
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>

      <Typography sx={{ fontSize: "0.72rem", color: "text.disabled", mb: 2 }}>
        {`Showing ${summaryVisible} skills`}
        {` · ${filteredSkills.primitives.length} reasoning`}
        {` · ${filteredSkills.erp.length} tool use`}
        {` · ${filteredSkills.industry.length} industry workflows`}
        {showCustomSkills ? ` · ${filteredCustomSkills.length} custom` : ""}
      </Typography>

      {!hasVisibleSkills && (
        <Box sx={{ py: 4, textAlign: "center" }}>
          <Typography sx={{ color: "text.disabled", fontSize: "0.82rem" }}>No skills match your filters.</Typography>
        </Box>
      )}

      {hasVisibleSkills && viewMode === "cards" && showStandardGrid && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)" },
            gap: 1.5,
            mb: 2,
          }}
        >
          {filteredSkills.primitives.length > 0 && (
            <>
              <LayerHeader type="primitive" count={filteredSkills.primitives.length} />
              {filteredSkills.primitives.map(renderSkillCard)}
            </>
          )}

          {filteredSkills.erp.length > 0 && (
            <>
              <LayerHeader type="erp" count={filteredSkills.erp.length} />
              {filteredSkills.erp.map(renderSkillCard)}
            </>
          )}

          {filteredSkills.industry.length > 0 && (
            <>
              <LayerHeader type="industry" count={filteredSkills.industry.length} />
              {filteredSkills.industry.map(renderSkillCard)}
            </>
          )}
        </Box>
      )}

      {hasVisibleSkills && viewMode === "table" && (
        <TableContainer
          sx={{
            border: 1,
            borderColor: "divider",
            borderRadius: "10px",
            overflowX: "auto",
          }}
        >
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === "name"}
                    direction={sortBy === "name" ? sortDirection : "asc"}
                    onClick={() => handleSortRequest("name")}
                  >
                    Name
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === "tier"}
                    direction={sortBy === "tier" ? sortDirection : "asc"}
                    onClick={() => handleSortRequest("tier")}
                  >
                    Tier
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === "channels"}
                    direction={sortBy === "channels" ? sortDirection : "asc"}
                    onClick={() => handleSortRequest("channels")}
                  >
                    Channels
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === "status"}
                    direction={sortBy === "status" ? sortDirection : "asc"}
                    onClick={() => handleSortRequest("status")}
                  >
                    Status
                  </TableSortLabel>
                </TableCell>
                <TableCell align="right">
                  <TableSortLabel
                    active={sortBy === "used_by"}
                    direction={sortBy === "used_by" ? sortDirection : "asc"}
                    onClick={() => handleSortRequest("used_by")}
                  >
                    Used by
                  </TableSortLabel>
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {sortedTableRows.map((row) => (
                <TableRow
                  key={row.id}
                  hover
                  onClick={() => handleSkillRowClick(row)}
                  sx={{
                    cursor: "pointer",
                    "&:last-child td, &:last-child th": { borderBottom: 0 },
                  }}
                >
                  <TableCell>
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.3 }}>
                      <Typography sx={{ fontSize: "0.78rem", fontWeight: 600 }}>{row.name}</Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography sx={{ fontSize: "0.75rem" }}>{row.tierLabel}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography sx={{ fontSize: "0.72rem", color: "text.primary", textTransform: "capitalize" }}>
                      {row.channels.length > 0 ? row.channels.join(", ") : "all channels"}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography sx={{ fontSize: "0.75rem" }}>{row.statusLabel}</Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Typography sx={{ fontSize: "0.75rem" }}>
                      {row.usedByCount > 0 ? row.usedByCount : "Unassigned"}
                    </Typography>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {selectedSkill && (
        <Dialog
          open={detailOpen}
          onClose={closeSkillDetail}
          maxWidth="sm"
          fullWidth
          PaperProps={{
            sx: {
              bgcolor: "background.paper",
              border: 1,
              borderColor: "divider",
            },
          }}
        >
          <DialogTitle
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1.2,
              pb: 1.8,
              borderBottom: 1,
              borderColor: "divider",
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.2, minWidth: 0 }}>
              <Box
                sx={{
                  width: 34,
                  height: 34,
                  borderRadius: "8px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  bgcolor: `${TYPE_CONFIG[getDisplaySkillTier(selectedSkill)].color}10`,
                  color: TYPE_CONFIG[getDisplaySkillTier(selectedSkill)].color,
                  flexShrink: 0,
                }}
              >
                {(() => {
                  const Icon = getSkillIcon(selectedSkill?.icon);
                  return <Icon sx={{ fontSize: 20 }} />;
                })()}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: "1.05rem", fontWeight: 700, color: "text.primary" }}>
                  {selectedSkill.name}
                </Typography>
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.7, mt: 0.35 }}>
                   <TypeBadge type={getDisplaySkillTier(selectedSkill)} />
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.3 }}>
                    <FiberManualRecordIcon
                      sx={{
                        color: isSkillAvailable(selectedSkill) ? "#22c55e" : "#9ca3af",
                        fontSize: 10,
                      }}
                    />
                    <Typography sx={{ fontSize: "0.68rem", color: "text.secondary", fontWeight: 600 }}>
                      {isSkillAvailable(selectedSkill) ? "Active" : "Coming Soon"}
                    </Typography>
                  </Box>
                </Box>
              </Box>
            </Box>
            <IconButton onClick={closeSkillDetail} size="small" aria-label="Close skill detail">
              <CloseIcon fontSize="small" />
            </IconButton>
          </DialogTitle>

          <DialogContent sx={{ pt: 2, pb: 1.2 }}>
            <Box sx={{ mb: 1.8 }}>
              <Typography
                sx={{
                  fontSize: "0.72rem",
                  color: "text.secondary",
                  mb: 0.6,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                }}
              >
                Description
              </Typography>
              <Typography sx={{ fontSize: "0.8rem", color: "text.primary", lineHeight: 1.5 }}>
                {selectedSkill?.description || "No description available."}
              </Typography>
            </Box>

            <Box sx={{ mb: 1.8 }}>
              <Typography
                sx={{
                  fontSize: "0.72rem",
                  color: "text.secondary",
                  mb: 0.6,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                }}
              >
                Capabilities
              </Typography>
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.6,
                  display: "flex",
                  flexDirection: "column",
                  gap: 0.4,
                }}
              >
                {getCapabilities(selectedSkill).map((item) => (
                  <Typography
                    component="li"
                    key={item}
                    sx={{ fontSize: "0.74rem", color: "text.primary", lineHeight: 1.5 }}
                  >
                    {item}
                  </Typography>
                ))}
              </Box>
            </Box>

            <Box sx={{ mb: 1.8 }}>
              <Typography
                sx={{
                  fontSize: "0.72rem",
                  color: "text.secondary",
                  mb: 0.6,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                }}
              >
                Dependencies
              </Typography>
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.6,
                  display: "flex",
                  flexDirection: "column",
                  gap: 0.4,
                }}
              >
                {getDependencyItems(selectedSkill).map((item) => (
                  <Typography
                    component="li"
                    key={item}
                    sx={{ fontSize: "0.74rem", color: "text.primary", lineHeight: 1.5 }}
                  >
                    {item}
                  </Typography>
                ))}
              </Box>
            </Box>

            <Box>
              <Typography
                sx={{
                  fontSize: "0.72rem",
                  color: "text.secondary",
                  mb: 0.6,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                }}
              >
                External Services
              </Typography>
              <Typography sx={{ fontSize: "0.74rem", color: "text.primary", lineHeight: 1.5 }}>
                {getExternalServiceText(selectedSkill)}
              </Typography>
            </Box>
          </DialogContent>

            <DialogActions sx={{ px: 2.2, py: 1.6, gap: 1 }}>
              <Button onClick={closeSkillDetail} size="small" variant="text">
                Close
              </Button>
              {!isSkillAvailable(selectedSkill) && (
                <Tooltip title="Coming soon — run skills from the Command Center" arrow>
                  <span>
                    <Button size="small" variant="outlined" disabled>
                      Run Skill
                    </Button>
                  </span>
                </Tooltip>
              )}
            </DialogActions>
          </Dialog>
        )}

      {/* Custom Skills Section */}
      {showCustomSkills && viewMode === "cards" && (
        <Box sx={{ mt: 4 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
          <Typography sx={{ fontSize: "0.875rem", fontWeight: 700, color: "text.primary" }}>
            Custom Skills
          </Typography>
          <Chip
            label={filteredCustomSkills.length}
            size="small"
            sx={{
              height: 18,
              fontSize: "0.6rem",
              fontWeight: 700,
              bgcolor: "rgba(124,92,252,0.06)",
              color: "#7C5CFC",
            }}
          />
        </Box>
        <Typography sx={{ fontSize: "0.72rem", color: "text.secondary", mb: 1.5 }}>
          Skills you've created for your workspace
        </Typography>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" }, gap: 1.5 }}>
          {filteredCustomSkills.map((skill) => (
            <Box
              key={skill.id}
              onClick={() => onEditSkill?.(skill)}
              sx={{
                p: 1.8,
                borderRadius: "10px",
                bgcolor: "background.paper",
                border: 1,
                borderColor: "divider",
                cursor: "pointer",
                transition: "all 0.15s",
                display: "flex",
                flexDirection: "column",
                gap: 1,
                "&:hover": { borderColor: "rgba(124,92,252,0.25)" },
              }}
            >
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.8 }}>
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      bgcolor: skill.icon_color || "#7C5CFC",
                      flexShrink: 0,
                    }}
                  />
                  <Typography sx={{ fontSize: "0.82rem", fontWeight: 700, color: "text.primary" }}>
                    {skill.name}
                  </Typography>
                </Box>
                <Box sx={{ display: "flex", gap: 0.5 }}>
                  <Chip
                    label={skill.is_active ? "Active" : "Inactive"}
                    size="small"
                    sx={{
                      height: 18,
                      fontSize: "0.58rem",
                      fontWeight: 600,
                      bgcolor: skill.is_active ? "rgba(34,197,94,0.08)" : "action.hover",
                      color: skill.is_active ? "#22c55e" : "text.disabled",
                    }}
                  />
                  <Chip
                    label={`v${skill.version || 1}`}
                    size="small"
                    sx={{
                      height: 18,
                      fontSize: "0.58rem",
                      fontWeight: 600,
                      bgcolor: "rgba(124,92,252,0.06)",
                      color: "#7C5CFC",
                    }}
                  />
                </Box>
              </Box>
              <Typography sx={{ fontSize: "0.72rem", color: "text.secondary", lineHeight: 1.5 }}>
                {skill.description || "No description"}
              </Typography>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <Box sx={{ display: "flex", gap: 0.8, flexWrap: "wrap" }}>
                  <Chip
                    label={skill.trigger_type || "scan"}
                    size="small"
                    variant="outlined"
                    sx={{
                      height: 18,
                      fontSize: "0.6rem",
                      fontWeight: 600,
                      borderColor: "divider",
                      color: "text.secondary",
                      textTransform: "capitalize",
                    }}
                  />
                  {skill.channels &&
                    skill.channels.map((ch) => (
                      <Chip
                        key={ch}
                        label={ch}
                        size="small"
                        sx={{
                          height: 18,
                          fontSize: "0.6rem",
                          fontWeight: 600,
                          bgcolor: `${ERP_CHANNEL_COLORS[ch] || "#9ca3af"}10`,
                          color: ERP_CHANNEL_COLORS[ch] || "text.secondary",
                          textTransform: "capitalize",
                        }}
                      />
                    ))}
                </Box>
                <Typography sx={{ fontSize: "0.62rem", color: "text.disabled" }}>
                  {skill.used_by_count > 0
                    ? `${skill.used_by_count} agent${skill.used_by_count !== 1 ? "s" : ""}`
                    : "Unassigned"}
                </Typography>
              </Box>
            </Box>
          ))}
          <Box
            onClick={() => onCreateSkill?.()}
            sx={{
              borderRadius: "10px",
              border: "2px dashed",
              borderColor: "divider",
              bgcolor: "background.paper",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 0.8,
              cursor: "pointer",
              transition: "all 0.15s",
              minHeight: 100,
              "&:hover": {
                borderColor: "rgba(124,92,252,0.3)",
                bgcolor: "rgba(124,92,252,0.03)",
              },
            }}
          >
            <Box
              sx={{
                width: 32,
                height: 32,
                borderRadius: "50%",
                bgcolor: "rgba(124,92,252,0.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <AddRoundedIcon sx={{ fontSize: 16, color: "#7C5CFC" }} />
            </Box>
            <Typography sx={{ fontSize: "0.78rem", fontWeight: 600, color: "text.secondary" }}>
              Create Skill
            </Typography>
          </Box>
        </Box>
        {filteredCustomSkills.length === 0 && (
          <Typography sx={{ mt: 1.1, fontSize: "0.72rem", color: "text.disabled" }}>
            Create custom skills for your workspace.
          </Typography>
        )}
        </Box>
      )}
    </Box>
  );
}
