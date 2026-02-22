import { useMemo, useState } from "react";
import {
  Box,
  Button,
  Chip,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import BuildIcon from "@mui/icons-material/Build";
import CampaignIcon from "@mui/icons-material/Campaign";
import HandshakeIcon from "@mui/icons-material/Handshake";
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
  { value: "marketing", label: "Marketing", icon: CampaignIcon, color: "#ec4899" },
  { value: "sales", label: "Sales", icon: HandshakeIcon, color: "#3b82f6" },
  { value: "operations", label: "Operations", icon: BuildIcon, color: "#10b981" },
  { value: "finance", label: "Finance", icon: AccountBalanceIcon, color: "#8b5cf6" },
  { value: "hr", label: "HR", icon: HowToRegIcon, color: "#f43f5e" },
  { value: "itsm", label: "ITSM", icon: HandymanIcon, color: "#f59e0b" },
];

export const ERP_CHANNEL_COLORS = Object.fromEntries(
  ERP_CHANNELS.map((ch) => [ch.value, ch.color])
);

// ─── Skill Type Config ───
const TYPE_CONFIG = {
  primitive: {
    label: "Primitive",
    shortLabel: "PRM",
    color: "#6b7280",
    bg: "rgba(107,114,128,0.08)",
    description: "Base LLM capability",
  },
  erp: {
    label: "ERP",
    shortLabel: "ERP",
    color: "#7C5CFC",
    bg: "rgba(124,92,252,0.08)",
    description: "Cross-vertical business skill",
  },
  industry: {
    label: "Industry",
    shortLabel: "IND",
    color: "#f59e0b",
    bg: "rgba(245,158,11,0.08)",
    description: "Vertical-specific workflow",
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
  const [activeChannel, setActiveChannel] = useState("all");

  const primitives = useMemo(
    () => (Array.isArray(skillsData?.primitives) ? skillsData.primitives : []),
    [skillsData]
  );

  const erpSkills = useMemo(
    () => (Array.isArray(skillsData?.erp_skills) ? skillsData.erp_skills : []),
    [skillsData]
  );

  const industrySkills = useMemo(
    () => (Array.isArray(skillsData?.industry_skills) ? skillsData.industry_skills : []),
    [skillsData]
  );

  const allSkills = useMemo(
    () => [...primitives, ...erpSkills, ...industrySkills],
    [primitives, erpSkills, industrySkills]
  );

  // Filter by active channel tab
  const filteredByChannel = useMemo(() => {
    if (activeChannel === "all") return { primitives, erp: erpSkills, industry: industrySkills };

    return {
      // Primitives always show (they're channel-agnostic base layer)
      primitives: primitives,
      erp: erpSkills.filter(
        (s) => Array.isArray(s?.channels) && s.channels.includes(activeChannel)
      ),
      industry: industrySkills.filter(
        (s) => Array.isArray(s?.channels) && s.channels.includes(activeChannel)
      ),
    };
  }, [activeChannel, primitives, erpSkills, industrySkills]);

  // Count skills per channel for badge numbers
  const channelCounts = useMemo(() => {
    const counts = { all: allSkills.length };
    ERP_CHANNELS.forEach((ch) => {
      const erp = erpSkills.filter(
        (s) => Array.isArray(s?.channels) && s.channels.includes(ch.value)
      ).length;
      const ind = industrySkills.filter(
        (s) => Array.isArray(s?.channels) && s.channels.includes(ch.value)
      ).length;
      counts[ch.value] = primitives.length + erp + ind;
    });
    return counts;
  }, [allSkills, primitives, erpSkills, industrySkills]);

  const totalVisible =
    filteredByChannel.primitives.length +
    filteredByChannel.erp.length +
    filteredByChannel.industry.length;

  const renderSkillCard = (skill) => {
    const Icon = getSkillIcon(skill?.icon);
    const channels = Array.isArray(skill?.channels) ? skill.channels : [];
    const isComingSoon = `${skill?.status}` === "coming_soon";
    const type = skill?.type || "erp";
    const typeConfig = TYPE_CONFIG[type] || TYPE_CONFIG.erp;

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
          opacity: isComingSoon ? 0.7 : 1,
          position: "relative",
          transition: "all 0.15s",
          "&:hover": {
            borderColor: `${typeConfig.color}40`,
            boxShadow: `0 0 0 1px ${typeConfig.color}10`,
          },
          // Subtle left accent stripe for layer identification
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
      {/* ── Channel Tabs ── */}
      <Box
        sx={{
          display: "flex",
          gap: 0,
          borderBottom: 1,
          borderColor: "divider",
          mb: 2.5,
          overflowX: "auto",
          "&::-webkit-scrollbar": { display: "none" },
        }}
      >
        {/* All tab */}
        <Box
          onClick={() => setActiveChannel("all")}
          sx={{
            px: 2,
            py: 1,
            cursor: "pointer",
            borderBottom: activeChannel === "all" ? "2px solid #7C5CFC" : "2px solid transparent",
            mb: "-1px",
            transition: "all 0.15s",
            display: "flex",
            alignItems: "center",
            gap: 0.6,
            flexShrink: 0,
          }}
        >
          <Typography
            sx={{
              fontSize: "0.78rem",
              fontWeight: activeChannel === "all" ? 700 : 500,
              color: activeChannel === "all" ? "#7C5CFC" : "text.disabled",
            }}
          >
            All
          </Typography>
          <Chip
            label={channelCounts.all}
            size="small"
            sx={{
              height: 16,
              fontSize: "0.56rem",
              fontWeight: 700,
              minWidth: 20,
              bgcolor: activeChannel === "all" ? "rgba(124,92,252,0.08)" : "action.hover",
              color: activeChannel === "all" ? "#7C5CFC" : "text.disabled",
            }}
          />
        </Box>

        {ERP_CHANNELS.map((channel) => {
          const isActive = activeChannel === channel.value;
          const ChannelIcon = channel.icon;
          const count = channelCounts[channel.value] || 0;
          return (
            <Box
              key={channel.value}
              onClick={() => setActiveChannel(channel.value)}
              sx={{
                px: 1.8,
                py: 1,
                cursor: "pointer",
                borderBottom: isActive ? `2px solid ${channel.color}` : "2px solid transparent",
                mb: "-1px",
                transition: "all 0.15s",
                display: "flex",
                alignItems: "center",
                gap: 0.5,
                flexShrink: 0,
                "&:hover": {
                  bgcolor: `${channel.color}06`,
                },
              }}
            >
              <ChannelIcon
                sx={{
                  fontSize: 14,
                  color: isActive ? channel.color : "text.disabled",
                  transition: "color 0.15s",
                }}
              />
              <Typography
                sx={{
                  fontSize: "0.78rem",
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? channel.color : "text.disabled",
                  transition: "color 0.15s",
                }}
              >
                {channel.label}
              </Typography>
              <Chip
                label={count}
                size="small"
                sx={{
                  height: 16,
                  fontSize: "0.56rem",
                  fontWeight: 700,
                  minWidth: 20,
                  bgcolor: isActive ? `${channel.color}12` : "action.hover",
                  color: isActive ? channel.color : "text.disabled",
                }}
              />
            </Box>
          );
        })}
      </Box>

      {/* ── Skills count ── */}
      <Typography sx={{ fontSize: "0.72rem", color: "text.disabled", mb: 2 }}>
        {totalVisible} skill{totalVisible !== 1 ? "s" : ""}
        {activeChannel !== "all" && ` in ${ERP_CHANNELS.find((c) => c.value === activeChannel)?.label || activeChannel}`}
        {` · ${primitives.length} primitives · ${erpSkills.length} ERP · ${industrySkills.length} industry`}
      </Typography>

      {/* ── Layered Skill Grid ── */}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)" },
          gap: 1.5,
        }}
      >
        {/* Layer 1 — Primitives (only on "All" tab to avoid repetition) */}
        {activeChannel === "all" && filteredByChannel.primitives.length > 0 && (
          <>
            <LayerHeader type="primitive" count={filteredByChannel.primitives.length} />
            {filteredByChannel.primitives.map(renderSkillCard)}
          </>
        )}

        {/* Layer 2 — ERP */}
        {filteredByChannel.erp.length > 0 && (
          <>
            <LayerHeader type="erp" count={filteredByChannel.erp.length} />
            {filteredByChannel.erp.map(renderSkillCard)}
          </>
        )}

        {/* Layer 3 — Industry */}
        {filteredByChannel.industry.length > 0 && (
          <>
            <LayerHeader type="industry" count={filteredByChannel.industry.length} />
            {filteredByChannel.industry.map(renderSkillCard)}
          </>
        )}
      </Box>

      {totalVisible === 0 && (
        <Box sx={{ py: 4, textAlign: "center" }}>
          <Typography sx={{ color: "text.disabled", fontSize: "0.82rem" }}>
            No skills available for this channel yet.
          </Typography>
        </Box>
      )}

      {/* ── Custom Skills Section ── */}
      <Box sx={{ mt: 4 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
          <Typography sx={{ fontSize: "0.875rem", fontWeight: 700, color: "text.primary" }}>
            Custom Skills
          </Typography>
          <Chip
            label={customSkills.length}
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
          {customSkills.map((skill) => (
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
        {customSkills.length === 0 && (
          <Typography sx={{ mt: 1.1, fontSize: "0.72rem", color: "text.disabled" }}>
            Create custom skills for your workspace.
          </Typography>
        )}
      </Box>
    </Box>
  );
}
