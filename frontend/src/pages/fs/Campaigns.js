import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  LinearProgress,
  MenuItem,
  Paper,
  ToggleButton,
  ToggleButtonGroup,
  Select,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CampaignIcon from "@mui/icons-material/Campaign";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopy";
import DeleteRoundedIcon from "@mui/icons-material/Delete";
import EditRoundedIcon from "@mui/icons-material/Edit";
import AccessTimeRoundedIcon from "@mui/icons-material/AccessTimeRounded";
import CalendarMonthRoundedIcon from "@mui/icons-material/CalendarMonthRounded";
import PeopleOutlineIcon from "@mui/icons-material/PeopleOutline";
import SendRoundedIcon from "@mui/icons-material/Send";
import {
  createCampaign,
  deleteCampaign,
  duplicateCampaign,
  getCampaigns,
  getCampaignSummary,
  getCustomers,
  getServiceAgreements,
  sendCampaign,
  updateCampaign,
} from "../../services/api";

const PANEL = "rgba(255,255,255,0.03)";
const PANEL_BORDER = "1px solid rgba(255,255,255,0.08)";
const TEXT_MUTED = "rgba(255,255,255,0.63)";

const TAB_OPTIONS = ["all", "drafts", "scheduled", "sent"];
const TAB_LABELS = {
  all: "All",
  drafts: "Drafts",
  scheduled: "Scheduled",
  sent: "Sent",
};
const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
];

const STAT_TREND_LABELS = {
  total: "↑ 2 from last month",
  sentThisMonth: "↑ 1 from last month",
  avgOpen: "↑ 2.4% from last month",
  reached: "↑ 6 from last month",
};

const STATUS_STYLES = {
  draft: { label: "Draft", chip: "rgba(148,163,184,0.2)", chipText: "#cbd5e1", border: "#666" },
  scheduled: {
    label: "Scheduled",
    chip: "rgba(33,150,243,0.2)",
    chipText: "#93c5fd",
    border: "#2196F3",
  },
  sent: { label: "Sent", chip: "rgba(76,175,80,0.2)", chipText: "#86efac", border: "#4CAF50" },
  sending: { label: "Sending", chip: "rgba(255,152,0,0.22)", chipText: "#fde047", border: "#FF9800" },
};

const TYPE_OPTIONS = [
  { value: "email", label: "Email" },
  { value: "sms", label: "SMS" },
  { value: "email_sms", label: "Both" },
];

const AUDIENCE_OPTIONS = [
  { value: "all_customers", label: "All Customers" },
  { value: "recent_customers", label: "Recent Customers" },
  { value: "inactive_customers", label: "Inactive Customers" },
  { value: "agreement_holders", label: "Agreement Holders" },
  { value: "custom", label: "Custom" },
];

const DEFAULT_SUMMARY = {
  total: 0,
  drafts: 0,
  scheduled: 0,
  sent: 0,
  total_sent: 0,
  total_opened: 0,
  total_clicked: 0,
  avg_open_rate: 0,
};

const EMPTY_FORM = {
  name: "",
  campaign_type: "email",
  template: "custom",
  subject: "",
  body: "",
  audience_type: "all_customers",
  schedule: false,
  scheduled_date: "",
};

const toNum = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const parseList = (response) => {
  const payload = response?.data;
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const parseError = (error) => {
  const payload = error?.response?.data;
  if (!payload) return "Request failed.";
  if (typeof payload === "string") return payload;
  if (typeof payload?.detail === "string") return payload.detail;
  if (typeof payload?.error === "string") return payload.error;
  const entries = Object.values(payload || {});
  for (const value of entries) {
    if (typeof value === "string") return value;
    if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  }
  return "Request failed.";
};

const toInputDateTime = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const toIsoDateTime = (value) => {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
};

const formatDateLong = (value) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
};

const formatDateWithTime = (value) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
};

const formatDateMonthDay = (value) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(parsed);
};

const formatDateMonthDayTime = (value) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  const date = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
  return `${date} at ${time}`;
};

const isDateInCurrentMonth = (value) => {
  if (!value) return false;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  const now = new Date();
  return parsed.getFullYear() === now.getFullYear() && parsed.getMonth() === now.getMonth();
};

const isWithinDays = (value, days) => {
  if (!value) return false;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  return Date.now() - parsed.getTime() >= 0 && Date.now() - parsed.getTime() <= days * 86400000;
};

const isOlderThanDays = (value, days) => {
  if (!value) return false;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  return Date.now() - parsed.getTime() >= days * 86400000;
};

const normalizeSummary = (response) => {
  const payload = response?.data || {};
  const totalSent = toNum(payload.total_sent);
  const totalOpened = toNum(payload.total_opened);
  return {
    total: toNum(payload.total),
    drafts: toNum(payload.drafts),
    scheduled: toNum(payload.scheduled),
    sent: toNum(payload.sent),
    total_sent: totalSent,
    total_opened: totalOpened,
    total_clicked: toNum(payload.total_clicked),
    avg_open_rate:
      payload.avg_open_rate === 0 || payload.avg_open_rate
        ? toNum(payload.avg_open_rate)
        : totalSent
          ? Math.round((totalOpened / totalSent) * 10000) / 100
          : 0,
  };
};

const campaignStatus = (value = "draft") => String(value || "draft").toLowerCase();

const idFromValue = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return String(value.id || "");
  return String(value);
};

const percentFromCounts = (num, den) => {
  if (!den) return 0;
  return Math.min(100, Math.max(0, Math.round((toNum(num) / toNum(den)) * 10000) / 100));
};

const buildRateBar = (rateValue, currentValue, totalValue) => {
  const percent = Math.max(0, Math.min(100, Math.round(toNum(rateValue))));
  const current = toNum(currentValue);
  const total = toNum(totalValue);
  return {
    labelPercent: percent,
    current,
    total,
  };
};

function FSCampaigns() {
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState([]);
  const [summary, setSummary] = useState(DEFAULT_SUMMARY);
  const [customers, setCustomers] = useState([]);
  const [agreements, setAgreements] = useState([]);

  const [activeTab, setActiveTab] = useState("all");
  const [campaignSortMode, setCampaignSortMode] = useState("newest");
  const [searchTerm, setSearchTerm] = useState("");
  const [error, setError] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [activeCampaign, setActiveCampaign] = useState(null);
  const [editingCampaignId, setEditingCampaignId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const [submitting, setSubmitting] = useState(false);
  const [actioningId, setActioningId] = useState(null);
  const [confirmSendCampaign, setConfirmSendCampaign] = useState(null);
  const [confirmDeleteCampaign, setConfirmDeleteCampaign] = useState(null);

  const [snack, setSnack] = useState({ open: false, message: "", severity: "success" });

  const showSnack = useCallback((message, severity = "success") => {
    setSnack({ open: true, message, severity });
  }, []);

  const loadCampaignData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [campaignRes, summaryRes, customerRes, agreementRes] = await Promise.all([
        getCampaigns(),
        getCampaignSummary(),
        getCustomers(),
        getServiceAgreements(),
      ]);

      setCampaigns(parseList(campaignRes));
      setSummary(normalizeSummary(summaryRes));
      setCustomers(parseList(customerRes));
      setAgreements(parseList(agreementRes));
    } catch (apiError) {
      setError(parseError(apiError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCampaignData();
  }, [loadCampaignData]);

  const sentThisMonth = useMemo(
    () => campaigns.filter((campaign) => isDateInCurrentMonth(campaign.sent_date)).length,
    [campaigns]
  );

  const openRate = useMemo(() => {
    if (summary.avg_open_rate) return summary.avg_open_rate;
    if (!summary.total_sent) return 0;
    return percentFromCounts(summary.total_opened, summary.total_sent);
  }, [summary]);

  const totalReached = useMemo(() => toNum(summary.total_sent), [summary.total_sent]);

  const filteredCampaigns = useMemo(() => {
    if (activeTab === "all") return campaigns;
    if (activeTab === "drafts") return campaigns.filter((entry) => campaignStatus(entry.status) === "draft");
    if (activeTab === "scheduled") return campaigns.filter((entry) => campaignStatus(entry.status) === "scheduled");
    return campaigns.filter((entry) => campaignStatus(entry.status) === "sent");
  }, [activeTab, campaigns]);

  const campaignCounts = useMemo(
    () =>
      campaigns.reduce(
        (acc, campaign) => {
          acc.all += 1;
          const status = campaignStatus(campaign.status);
          if (status === "draft") acc.drafts += 1;
          if (status === "scheduled") acc.scheduled += 1;
          if (status === "sent") acc.sent += 1;
          return acc;
        },
        { all: 0, drafts: 0, scheduled: 0, sent: 0 }
      ),
    [campaigns]
  );

  const searchedCampaigns = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return filteredCampaigns;

    return filteredCampaigns.filter((campaign) => {
      const haystack = `${campaign?.name || ""} ${campaign?.audience_type || ""} ${campaign?.campaign_type || ""}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [filteredCampaigns, searchTerm]);

  const sortedCampaigns = useMemo(() => {
    const list = [...searchedCampaigns];
    const toTimestamp = (value) => {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
    };

    const campaignDate = (campaign) => {
      const candidates = [
        campaign?.updated_at,
        campaign?.created_at,
        campaign?.sent_date,
        campaign?.scheduled_date,
      ];

      for (const candidate of candidates) {
        const value = toTimestamp(candidate);
        if (value) return value;
      }

      return 0;
    };

    list.sort((a, b) => {
      const aTime = campaignDate(a);
      const bTime = campaignDate(b);
      return campaignSortMode === "oldest" ? aTime - bTime : bTime - aTime;
    });

    return list;
  }, [campaignSortMode, searchedCampaigns]);

  const agreementCustomerIds = useMemo(() => {
    const ids = new Set();
    agreements.forEach((agreement) => {
      const found = idFromValue(agreement?.customer || agreement?.customer_id);
      if (found) ids.add(found);
    });
    return ids;
  }, [agreements]);

  const audienceCountByType = useMemo(() => {
    const inactiveCount = customers.filter((customer) =>
      isOlderThanDays(customer.updated_at || customer.created_at, 90)
    ).length;
    return {
      all_customers: customers.length,
      recent_customers: customers.filter((customer) =>
        isWithinDays(customer.updated_at || customer.created_at, 30)
      ).length,
      inactive_customers: inactiveCount,
      agreement_holders: customers.filter((customer) => agreementCustomerIds.has(idFromValue(customer.id))).length,
    };
  }, [agreementCustomerIds, customers]);

  const dialogAudienceCount = useMemo(
    () => audienceCountByType[form.audience_type] || audienceCountByType.all_customers,
    [audienceCountByType, form.audience_type]
  );

  const statusMeta = useCallback((value) => {
    return STATUS_STYLES[campaignStatus(value)] || STATUS_STYLES.draft;
  }, []);

  const statusLabel = useCallback((value) => {
    if (!value) return "Draft";
    const normalized = campaignStatus(value);
    return STATUS_STYLES[normalized]?.label || "Draft";
  }, []);

  const getCampaignAudienceCount = useCallback(
    (campaign) => {
      if (!campaign) return 0;
      return toNum(
        campaign.audience_count ||
          audienceCountByType[campaign.audience_type] ||
          audienceCountByType.all_customers
      );
    },
    [audienceCountByType]
  );

  const handleSearchChange = useCallback((event) => {
    setSearchTerm(event.target.value || "");
  }, []);

  const handleSortModeChange = useCallback((_, nextValue) => {
    if (!nextValue) return;
    setCampaignSortMode(nextValue);
  }, []);

  const renderRateLine = useCallback((label, rateValue, currentValue, totalValue, barColor) => {
    const data = buildRateBar(rateValue, currentValue, totalValue);
    return (
      <Box
        sx={{
          display: "grid",
          gap: 0.6,
          width: "100%",
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ width: "100%" }}>
          <Typography sx={{ color: "rgba(226,232,240,0.9)", fontWeight: 600, fontSize: 12 }}>
            {`${label}: ${data.labelPercent}%`}
          </Typography>
          <Typography sx={{ color: "rgba(226,232,240,0.72)", fontSize: 12 }}>
            {`(${data.current}/${data.total})`}
          </Typography>
        </Stack>
        <Box
          sx={{
            width: "100%",
            height: 8,
            borderRadius: 999,
            backgroundColor: "rgba(255,255,255,0.1)",
            overflow: "hidden",
          }}
        >
          <Box
            sx={{
              width: `${data.labelPercent}%`,
              height: "100%",
              borderRadius: 999,
              backgroundColor: barColor,
            }}
          />
        </Box>
      </Box>
    );
  }, []);

  const renderOpenRateRing = useCallback((value) => {
    const radius = 17;
    const circumference = Math.PI * 2 * radius;
    const percent = Math.max(0, Math.min(100, Math.round(toNum(value))));

    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography sx={{ color: "#f8fafc", fontSize: 28, fontWeight: 700 }}>{percent}%</Typography>
        <Box sx={{ position: "relative", width: 40, height: 40 }}>
          <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
            <circle cx="20" cy="20" r={radius} fill="none" stroke="rgba(148,163,184,0.25)" strokeWidth="4" />
            <circle
              cx="20"
              cy="20"
              r={radius}
              fill="none"
              stroke="#22c55e"
              strokeWidth="4"
              strokeLinecap="round"
              transform="rotate(-90 20 20)"
              strokeDasharray={`${circumference} ${circumference}`}
              strokeDashoffset={circumference - (percent / 100) * circumference}
            />
          </svg>
        </Box>
      </Box>
    );
  }, []);

  const subtleActionButton = useCallback(
    (color) => ({
      minWidth: "auto",
      px: 1.1,
      borderColor: `${color}80`,
      color,
      "&:hover": {
        backgroundColor: `${color}18`,
        borderColor: color,
      },
    }),
    []
  );


  const resetForm = useCallback(() => {
    setEditingCampaignId(null);
    setForm(EMPTY_FORM);
  }, []);

  const openCreateDialog = useCallback(() => {
    resetForm();
    setDialogOpen(true);
  }, [resetForm]);

  const openEditDialog = useCallback(
    (campaign) => {
      setEditingCampaignId(campaign?.id || null);
      setForm({
        name: campaign?.name || "",
        campaign_type: campaign?.campaign_type || "email",
        template: campaign?.template || "custom",
        subject: campaign?.subject || "",
        body: campaign?.body || "",
        audience_type: campaign?.audience_type || "all_customers",
        schedule: campaignStatus(campaign?.status) === "scheduled",
        scheduled_date: toInputDateTime(campaign?.scheduled_date || ""),
      });
      setDialogOpen(true);
    },
    []
  );

  const openDetailDialog = useCallback((campaign) => {
    setActiveCampaign(campaign);
    setDetailOpen(true);
  }, []);

  const closeDialogs = useCallback(() => {
    setDialogOpen(false);
    setDetailOpen(false);
    setActiveCampaign(null);
    resetForm();
  }, [resetForm]);

  const updateFormField = useCallback((key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  }, []);

  const buildPayload = useCallback(
    (statusOverride) => {
      const scheduledStatus = statusOverride === "scheduled";
      return {
        name: String(form.name || "").trim(),
        campaign_type: form.campaign_type || "email",
        template: form.template === "custom" ? "" : form.template || "",
        subject: form.campaign_type === "sms" ? "" : String(form.subject || "").trim(),
        body: String(form.body || "").trim(),
        audience_type: form.audience_type || "all_customers",
        audience_count: dialogAudienceCount,
        status: scheduledStatus ? "scheduled" : "draft",
        scheduled_date: scheduledStatus ? toIsoDateTime(form.scheduled_date) : null,
      };
    },
    [dialogAudienceCount, form]
  );

  const submitCampaign = useCallback(
    async (mode) => {
      if (!form.name.trim()) {
        showSnack("Campaign name is required.", "error");
        return;
      }

      if (form.campaign_type !== "sms" && !form.subject.trim()) {
        showSnack("Subject line is required for email campaigns.", "error");
        return;
      }

      if (mode === "schedule" && !form.schedule) {
        showSnack("Enable the schedule toggle before scheduling this campaign.", "error");
        return;
      }

      if ((mode === "schedule" || form.schedule) && !form.scheduled_date) {
        showSnack("Pick a scheduled date and time.", "error");
        return;
      }

      setSubmitting(true);
      try {
        const payload = buildPayload(mode);

        if (editingCampaignId) {
          await updateCampaign(editingCampaignId, payload);
          if (mode === "send") {
            await sendCampaign(editingCampaignId);
            showSnack("Campaign sent.");
          } else {
            showSnack(mode === "schedule" ? "Campaign scheduled." : "Campaign updated.");
          }
        } else {
          const response = await createCampaign(payload);
          const created = response?.data || {};
          if (mode === "send") {
            await sendCampaign(created.id);
            showSnack("Campaign sent.");
          } else {
            showSnack(mode === "schedule" ? "Campaign scheduled." : "Campaign saved.");
          }
        }

        await loadCampaignData();
        closeDialogs();
      } catch (apiError) {
        showSnack(parseError(apiError), "error");
      } finally {
        setSubmitting(false);
      }
    },
    [buildPayload, closeDialogs, createCampaign, editingCampaignId, form, loadCampaignData, sendCampaign, showSnack, updateCampaign]
  );

  const openSendConfirm = useCallback((campaign) => {
    if (!campaign?.id) return;
    setConfirmSendCampaign(campaign);
  }, []);

  const closeSendConfirm = useCallback(() => {
    setConfirmSendCampaign(null);
  }, []);

  const confirmSend = useCallback(async () => {
    if (!confirmSendCampaign?.id) return;
    setActioningId(`${confirmSendCampaign.id}:send`);
    try {
      await sendCampaign(confirmSendCampaign.id);
      showSnack("Campaign sent.");
      await loadCampaignData();
      closeSendConfirm();
    } catch (apiError) {
      showSnack(parseError(apiError), "error");
    } finally {
      setActioningId(null);
    }
  }, [closeSendConfirm, confirmSendCampaign, loadCampaignData, sendCampaign, showSnack]);

  const openDeleteConfirm = useCallback((campaign) => {
    if (!campaign?.id) return;
    setConfirmDeleteCampaign(campaign);
  }, []);

  const closeDeleteConfirm = useCallback(() => {
    setConfirmDeleteCampaign(null);
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!confirmDeleteCampaign?.id) return;
    setActioningId(`${confirmDeleteCampaign.id}:delete`);
    try {
      await deleteCampaign(confirmDeleteCampaign.id);
      showSnack("Campaign deleted.");
      await loadCampaignData();
      closeDeleteConfirm();
    } catch (apiError) {
      showSnack(parseError(apiError), "error");
    } finally {
      setActioningId(null);
    }
  }, [closeDeleteConfirm, confirmDeleteCampaign, deleteCampaign, loadCampaignData, showSnack]);

  const handleDuplicate = useCallback(
    async (campaign) => {
      if (!campaign?.id) return;
      setActioningId(`${campaign.id}:duplicate`);
      try {
        await duplicateCampaign(campaign.id);
        showSnack("Campaign duplicated.");
        await loadCampaignData();
      } catch (apiError) {
        showSnack(parseError(apiError), "error");
      } finally {
        setActioningId(null);
      }
    },
    [duplicateCampaign, loadCampaignData, openEditDialog, showSnack]
  );

  const handleDuplicateFromDetail = useCallback(async () => {
    if (!activeCampaign?.id) return;
    await handleDuplicate(activeCampaign);
    setDetailOpen(false);
  }, [activeCampaign, handleDuplicate]);

  const actionLabel = useCallback((id, action, label) => {
    return actioningId === `${id}:${action}` ? `${label}...` : label;
  }, [actioningId]);

  const campaignTypeLabel = useCallback((value) => {
    const option = TYPE_OPTIONS.find((entry) => entry.value === value);
    return option?.label || "Email";
  }, []);

  const labelForAudience = useCallback((value) => {
    const option = AUDIENCE_OPTIONS.find((entry) => entry.value === value);
    return option?.label || "All Customers";
  }, []);

  return (
    <Box sx={{ minHeight: "calc(100vh - 92px)", px: { xs: 1.5, md: 2.5 }, py: 2.5 }}>
      <Box sx={{ maxWidth: 1400, mx: "auto", display: "grid", gap: 2 }}>
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: { xs: "flex-start", md: "center" },
            gap: 2,
            flexWrap: "wrap",
          }}
        >
          <Box>
            <Typography sx={{ color: "text.primary", fontWeight: 700, fontSize: 30, letterSpacing: "0.01em" }}>
              Campaigns
            </Typography>
            <Typography sx={{ color: TEXT_MUTED, mt: 0.3 }}>
              Email & SMS marketing to your customer base
            </Typography>
          </Box>
          <Button
            startIcon={<AddRoundedIcon />}
            variant="contained"
            onClick={openCreateDialog}
              sx={{
                color: "#0b1220",
                bgcolor: "rgba(20,184,166,0.86)",
                fontWeight: 700,
                whiteSpace: "nowrap",
                "&:hover": { bgcolor: "rgba(20,184,166,0.98)" },
              }}
          >
            + New Campaign
          </Button>
        </Box>

        {error ? <Alert severity="error">{error}</Alert> : null}

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "repeat(4, 1fr)" },
            gap: 2,
          }}
        >
          <Paper sx={{ p: 2, borderRadius: 2, background: PANEL, border: PANEL_BORDER }}>
            <Typography sx={{ color: TEXT_MUTED, fontSize: 12 }}>Total Campaigns</Typography>
            <Typography sx={{ mt: 1.2, fontSize: 28, fontWeight: 700 }}>{summary.total}</Typography>
            <Typography sx={{ mt: 1, color: "rgba(226,232,240,0.72)", fontSize: 11 }}>{STAT_TREND_LABELS.total}</Typography>
          </Paper>
          <Paper sx={{ p: 2, borderRadius: 2, background: PANEL, border: PANEL_BORDER }}>
            <Typography sx={{ color: TEXT_MUTED, fontSize: 12 }}>Sent This Month</Typography>
            <Typography sx={{ mt: 1.2, fontSize: 28, fontWeight: 700 }}>{sentThisMonth}</Typography>
            <Typography sx={{ mt: 1, color: "rgba(226,232,240,0.72)", fontSize: 11 }}>
              {STAT_TREND_LABELS.sentThisMonth}
            </Typography>
          </Paper>
          <Paper
            sx={{
              p: 2,
              borderRadius: 2,
              background: PANEL,
              border: PANEL_BORDER,
              borderLeft: `4px solid ${openRate > 50 ? "#22c55e" : "#f59e0b"}`,
            }}
          >
            <Typography sx={{ color: TEXT_MUTED, fontSize: 12 }}>Avg Open Rate</Typography>
            <Box sx={{ mt: 1.2 }}>
              {renderOpenRateRing(openRate)}
            </Box>
            <Typography sx={{ mt: 1, color: "rgba(226,232,240,0.72)", fontSize: 11 }}>{STAT_TREND_LABELS.avgOpen}</Typography>
          </Paper>
          <Paper sx={{ p: 2, borderRadius: 2, background: PANEL, border: PANEL_BORDER }}>
            <Typography sx={{ color: TEXT_MUTED, fontSize: 12 }}>Total Customers Reached</Typography>
            <Typography sx={{ mt: 1.2, fontSize: 28, fontWeight: 700 }}>{totalReached}</Typography>
            <Typography sx={{ mt: 1, color: "rgba(226,232,240,0.72)", fontSize: 11 }}>{STAT_TREND_LABELS.reached}</Typography>
          </Paper>
        </Box>

        <Paper sx={{ borderRadius: 2, background: PANEL, border: PANEL_BORDER }}>
          <Box
            sx={{
              borderBottom: "1px solid rgba(255,255,255,0.06)",
              px: 1.5,
              pt: 1,
              pb: 0.5,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 1.5,
              flexWrap: "wrap",
            }}
          >
              <Tabs
                value={activeTab}
                onChange={(_, value) => setActiveTab(value)}
                TabIndicatorProps={{ sx: { backgroundColor: "rgba(20,184,166,0.95)" } }}
                sx={{ minHeight: 40 }}
              >
                {TAB_OPTIONS.map((tab) => {
                  const label =
                    tab === "all"
                      ? `${TAB_LABELS[tab]} (${campaignCounts.all})`
                      : `${TAB_LABELS[tab]} (${campaignCounts[tab]})`;
                  return <Tab key={tab} value={tab} label={label} />;
                })}
              </Tabs>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ ml: "auto" }}>
                <ToggleButtonGroup
                  value={campaignSortMode}
                  exclusive
                  size="small"
                  onChange={handleSortModeChange}
                  sx={{
                    border: "1px solid rgba(148,163,184,0.35)",
                    borderRadius: 1.4,
                    p: 0.15,
                    "& .MuiToggleButtonGroup-grouped": {
                      border: "none",
                    },
                    "& .MuiToggleButton-root": {
                      px: 1.5,
                      py: 0.4,
                      borderRadius: 1,
                      textTransform: "none",
                      fontWeight: 600,
                      color: "rgba(226,232,240,0.84)",
                    },
                    "& .MuiToggleButton-root.Mui-selected": {
                      backgroundColor: "rgba(20,184,166,0.18)",
                      color: "#f8fafc",
                      fontWeight: 700,
                    },
                  }}
                >
                  {SORT_OPTIONS.map((entry) => (
                    <ToggleButton key={entry.value} value={entry.value}>
                      {entry.label}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
                <TextField
                  value={searchTerm}
                  onChange={handleSearchChange}
                  size="small"
                  placeholder="Search campaigns..."
                  sx={{ width: 200 }}
                />
              </Stack>
            </Box>

          <Box sx={{ p: 2 }}>
            {loading ? (
              <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
                <CircularProgress size={28} />
              </Box>
            ) : (
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)" },
                  gap: 2,
                  alignItems: "stretch",
                }}
              >
                {sortedCampaigns.length === 0 ? (
                  <Paper
                    sx={{
                      p: 4,
                      borderRadius: 2,
                      background: "rgba(15,23,42,0.6)",
                      border: PANEL_BORDER,
                    gridColumn: { md: "span 2" },
                    }}
                  >
                    <Typography sx={{ color: TEXT_MUTED, textAlign: "center" }}>No campaigns to show.</Typography>
                  </Paper>
                ) : null}

                {sortedCampaigns.map((campaign) => {
                  const currentStatus = campaignStatus(campaign.status);
                  const isDraft = currentStatus === "draft";
                  const isScheduled = currentStatus === "scheduled";
                  const isSent = currentStatus === "sent";
                  const meta = statusMeta(currentStatus);
                  const sentCount = toNum(campaign.sent_count);
                  const openRateValue = toNum(campaign.open_rate || percentFromCounts(campaign.opened_count, sentCount));
                  const clickRateValue = toNum(campaign.click_rate || percentFromCounts(campaign.clicked_count, sentCount));
                  const audienceCount = getCampaignAudienceCount(campaign);

                  return (
                      <Card
                        key={campaign.id}
                        onClick={() => {
                          if (isSent) {
                            openDetailDialog(campaign);
                          }
                      }}
                        sx={{
                          borderRadius: 2,
                          border: "1px solid rgba(255,255,255,0.1)",
                          background: "rgba(15,23,42,0.68)",
                          borderTop: `4px solid ${meta.border}`,
                          transition: "all 140ms ease",
                          "&:hover": { borderColor: "rgba(255,255,255,0.28)", transform: "translateY(-1px)" },
                          cursor: isSent ? "pointer" : "default",
                          display: "flex",
                          flexDirection: "column",
                          height: "100%",
                        }}
                      >
                        <CardContent sx={{ p: 2, "&:last-child": { pb: 2 }, display: "grid", gap: 1.2, flex: 1 }}>
                          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 0.8 }}>
                            <Chip
                              size="small"
                              label={meta.label}
                              sx={{
                                px: 1.5,
                                py: 0.5,
                                height: "auto",
                                fontSize: 12,
                                fontWeight: 700,
                                backgroundColor: meta.chip,
                                color: meta.chipText,
                                borderColor: meta.chipText,
                                borderWidth: 1,
                                borderStyle: "solid",
                              }}
                            />
                          <Chip
                            size="small"
                            variant="outlined"
                            label={campaignTypeLabel(campaign.campaign_type)}
                            sx={{
                              height: 26,
                              px: 1.2,
                              borderRadius: "999px",
                              color: "#e2e8f0",
                              borderColor: "rgba(148,163,184,0.45)",
                              fontSize: 12,
                              fontWeight: 700,
                            }}
                          />
                        </Box>
                        <Typography
                          sx={{
                            fontSize: 16,
                            fontWeight: 700,
                            lineHeight: 1.2,
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {campaign.name || "Untitled campaign"}
                        </Typography>
                        <Stack direction="row" alignItems="center" spacing={0.5} sx={{ color: TEXT_MUTED }}>
                          <PeopleOutlineIcon sx={{ fontSize: 16 }} />
                          <Typography component="span" sx={{ fontSize: 13 }}>
                            {audienceCount} customers
                          </Typography>
                        </Stack>

                        <Box sx={{ display: "grid", gap: 0.8 }}>
                          {isSent ? (
                            <Box sx={{ display: "grid", gap: 0.8 }}>
                              {renderRateLine("Open Rate", openRateValue, toNum(campaign.opened_count), sentCount, "#22c55e")}
                              {renderRateLine(
                                "Click Rate",
                                clickRateValue,
                                toNum(campaign.clicked_count),
                                sentCount,
                                "#2196F3"
                              )}
                            </Box>
                          ) : null}
                          {isScheduled ? (
                            <Stack direction="row" alignItems="center" spacing={0.5} sx={{ color: "rgba(226,232,240,0.82)" }}>
                              <CalendarMonthRoundedIcon sx={{ fontSize: 16 }} />
                              <Typography component="span" sx={{ fontSize: 13 }}>
                                Scheduled for {formatDateMonthDayTime(campaign.scheduled_date)}
                              </Typography>
                            </Stack>
                          ) : null}
                          {isDraft || (activeTab === "all" && !isSent && !isScheduled) ? (
                            <Stack direction="row" alignItems="center" spacing={0.5} sx={{ color: "rgba(226,232,240,0.82)" }}>
                              <AccessTimeRoundedIcon sx={{ fontSize: 16 }} />
                              <Typography component="span" sx={{ fontSize: 13 }}>
                                Last edited {formatDateMonthDay(campaign.updated_at)}
                              </Typography>
                            </Stack>
                          ) : null}
                        </Box>
                      </CardContent>

                        <CardActions
                          sx={{
                            justifyContent: "flex-end",
                            gap: 1,
                            p: 2,
                            pt: 1.2,
                            borderTop: "1px solid rgba(255,255,255,0.08)",
                          }}
                        >
                        {isDraft ? (
                          <Button
                            variant="outlined"
                            size="small"
                            startIcon={<EditRoundedIcon />}
                            onClick={(event) => {
                              event.stopPropagation();
                              openEditDialog(campaign);
                            }}
                            sx={subtleActionButton("#cbd5e1")}
                          >
                            Edit
                          </Button>
                        ) : null}

                        {(isDraft || isScheduled) ? (
                          <Button
                            variant="contained"
                            size="small"
                            startIcon={<SendRoundedIcon />}
                            onClick={(event) => {
                              event.stopPropagation();
                              openSendConfirm(campaign);
                            }}
                            disabled={actioningId === `${campaign.id}:send`}
                              sx={{
                                color: "#0b1220",
                                bgcolor: "#22c55e",
                                fontWeight: 700,
                                "&:hover": { bgcolor: "#16a34a" },
                              }}
                          >
                            {actionLabel(campaign.id, "send", "Send")}
                          </Button>
                        ) : null}

                        <Button
                          variant="outlined"
                          size="small"
                          startIcon={<ContentCopyRoundedIcon />}
                          onClick={(event) => {
                            event.stopPropagation();
                            handleDuplicate(campaign);
                          }}
                          disabled={actioningId === `${campaign.id}:duplicate`}
                          sx={subtleActionButton("#14B8A6")}
                        >
                          {actionLabel(campaign.id, "duplicate", "Duplicate")}
                        </Button>

                        {isDraft ? (
                          <Button
                            variant="outlined"
                            size="small"
                            onClick={(event) => {
                              event.stopPropagation();
                              openDeleteConfirm(campaign);
                            }}
                            disabled={actioningId === `${campaign.id}:delete`}
                            sx={subtleActionButton("#f87171")}
                            aria-label="Delete"
                          >
                            <DeleteRoundedIcon fontSize="small" />
                          </Button>
                        ) : null}
                      </CardActions>
                    </Card>
                  );
                })}
              </Box>
            )}
          </Box>
        </Paper>
      </Box>

      <Dialog
        open={dialogOpen}
        onClose={closeDialogs}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 2,
            background: "#0f172a",
            backgroundImage: "linear-gradient(140deg, rgba(30,41,59,0.85), rgba(15,23,42,0.9))",
            border: "1px solid rgba(255,255,255,0.1)",
          },
        }}
      >
        <DialogTitle sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Typography sx={{ color: "#f8fafc", fontWeight: 700 }}>
            {editingCampaignId ? "Edit Campaign" : "New Campaign"}
          </Typography>
          <IconButton onClick={closeDialogs} size="small" sx={{ color: "rgba(255,255,255,0.6)" }}>
            <CloseRoundedIcon />
          </IconButton>
        </DialogTitle>
        <Divider sx={{ borderColor: "rgba(255,255,255,0.09)" }} />
        <DialogContent sx={{ pt: 2.4, display: "grid", gap: 2 }}>
          <TextField
            label="Campaign name"
            value={form.name}
            onChange={(event) => updateFormField("name", event.target.value)}
            fullWidth
            InputLabelProps={{ sx: { color: TEXT_MUTED } }}
            InputProps={{ sx: { color: "#f8fafc" } }}
          />

          <Box>
            <Typography sx={{ color: TEXT_MUTED, fontSize: 13, mb: 0.8 }}>Type</Typography>
            <ToggleButtonGroup
              value={form.campaign_type}
              exclusive
              onChange={(_, nextValue) => {
                if (!nextValue) return;
                updateFormField("campaign_type", nextValue);
                if (nextValue === "sms") {
                  updateFormField("subject", "");
                }
              }}
              size="small"
              sx={{
                width: "100%",
                "& .MuiToggleButton-root": {
                  minWidth: 112,
                  flex: 1,
                  color: "rgba(226,232,240,0.92)",
                  borderColor: "rgba(148,163,184,0.32)",
                  textTransform: "none",
                  fontWeight: 600,
                },
                "& .MuiToggleButton-root.Mui-selected": {
                  color: "#f8fafc",
                  fontWeight: 700,
                  backgroundColor: "rgba(20,184,166,0.16)",
                },
              }}
            >
              {TYPE_OPTIONS.map((entry) => (
                <ToggleButton key={entry.value} value={entry.value}>
                  {entry.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>

          {form.campaign_type !== "sms" ? (
            <TextField
              label="Subject line"
              value={form.subject}
              onChange={(event) => updateFormField("subject", event.target.value)}
              fullWidth
              InputLabelProps={{ sx: { color: TEXT_MUTED } }}
              InputProps={{ sx: { color: "#f8fafc" } }}
            />
          ) : null}

          <TextField
            label="Body"
            value={form.body}
            onChange={(event) => updateFormField("body", event.target.value)}
            fullWidth
            multiline
            minRows={4}
            InputLabelProps={{ sx: { color: TEXT_MUTED } }}
            InputProps={{ sx: { color: "#f8fafc" } }}
          />

          <FormControl fullWidth>
            <Typography sx={{ color: TEXT_MUTED, fontSize: 13, mb: 0.8 }}>Audience</Typography>
            <Select
              value={form.audience_type}
              onChange={(event) => updateFormField("audience_type", event.target.value)}
              sx={{ color: "#f8fafc" }}
            >
              {AUDIENCE_OPTIONS.map((entry) => (
                <MenuItem key={entry.value} value={entry.value}>
                  {entry.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Typography sx={{ color: TEXT_MUTED }}>
            ~{dialogAudienceCount} customers will receive this campaign
          </Typography>

          <Box>
            <Typography sx={{ color: TEXT_MUTED, fontSize: 13, mb: 0.8 }}>Schedule</Typography>
            <ToggleButtonGroup
              value={form.schedule ? "scheduled" : "immediate"}
              exclusive
              onChange={(_, nextValue) => {
                if (!nextValue) return;
                const scheduled = nextValue === "scheduled";
                updateFormField("schedule", scheduled);
                if (!scheduled) {
                  updateFormField("scheduled_date", "");
                }
              }}
              size="small"
              sx={{
                "& .MuiToggleButton-root": {
                  flex: 1,
                  color: "rgba(226,232,240,0.92)",
                  borderColor: "rgba(148,163,184,0.32)",
                  textTransform: "none",
                  fontWeight: 600,
                },
                "& .MuiToggleButton-root.Mui-selected": {
                  color: "#f8fafc",
                  fontWeight: 700,
                  backgroundColor: "rgba(20,184,166,0.16)",
                },
              }}
            >
              <ToggleButton value="immediate">Send immediately</ToggleButton>
              <ToggleButton value="scheduled">Schedule for later</ToggleButton>
            </ToggleButtonGroup>

            {form.schedule ? (
              <TextField
                type="datetime-local"
                value={form.scheduled_date}
                onChange={(event) => updateFormField("scheduled_date", event.target.value)}
                label="Date and time"
                fullWidth
                InputLabelProps={{ shrink: true }}
                InputProps={{ sx: { color: "#f8fafc" } }}
                sx={{ mt: 1 }}
              />
            ) : null}
          </Box>
        </DialogContent>

        <DialogActions sx={{ px: 2.5, pb: 2.2, justifyContent: "flex-end", gap: 1 }}>
          <Button onClick={closeDialogs} sx={{ color: "#cbd5e1" }}>
            Cancel
          </Button>
          <Button
            variant="outlined"
            onClick={() => submitCampaign("draft")}
            disabled={submitting}
            sx={{ color: "rgba(20,184,166,0.95)", borderColor: "rgba(20,184,166,0.6)" }}
          >
            Save as Draft
          </Button>
          <Button
            variant="contained"
            onClick={() => (form.schedule ? submitCampaign("schedule") : submitCampaign("send"))}
            disabled={submitting || (form.schedule && !form.scheduled_date)}
            sx={{ bgcolor: "#22c55e", "&:hover": { bgcolor: "#16a34a" }, fontWeight: 700 }}
          >
            {form.schedule ? "Schedule" : "Send"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(confirmSendCampaign)}
        onClose={closeSendConfirm}
        maxWidth="xs"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 2,
            background: "#0f172a",
            border: "1px solid rgba(255,255,255,0.12)",
          },
        }}
      >
        <DialogTitle>Send campaign</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ color: "rgba(255,255,255,0.72)" }}>
            Are you sure you want to send {confirmSendCampaign?.name || "this campaign"} to{" "}
            {getCampaignAudienceCount(confirmSendCampaign)} customers?
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2, justifyContent: "flex-end", gap: 0.8 }}>
          <Button onClick={closeSendConfirm} sx={{ color: "#cbd5e1" }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={confirmSend}
            disabled={actioningId === (confirmSendCampaign ? `${confirmSendCampaign.id}:send` : undefined)}
            sx={{ bgcolor: "#22c55e", "&:hover": { bgcolor: "#16a34a" } }}
          >
            Confirm Send
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(confirmDeleteCampaign)}
        onClose={closeDeleteConfirm}
        maxWidth="xs"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 2,
            background: "#0f172a",
            border: "1px solid rgba(255,255,255,0.12)",
          },
        }}
      >
        <DialogTitle>Delete campaign</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ color: "rgba(255,255,255,0.72)" }}>
            Delete {confirmDeleteCampaign?.name || "this campaign"}? This cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2, justifyContent: "flex-end", gap: 0.8 }}>
          <Button onClick={closeDeleteConfirm} sx={{ color: "#cbd5e1" }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={confirmDelete}
            disabled={actioningId === (confirmDeleteCampaign ? `${confirmDeleteCampaign.id}:delete` : undefined)}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 2,
            background: "#0f172a",
            border: "1px solid rgba(255,255,255,0.12)",
            backgroundImage: "linear-gradient(145deg, rgba(30,41,59,0.85), rgba(15,23,42,0.92))",
          },
        }}
      >
        <DialogTitle sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Typography sx={{ color: "#f8fafc", fontWeight: 700 }}>Campaign Detail</Typography>
          <IconButton onClick={() => setDetailOpen(false)} size="small" sx={{ color: "rgba(255,255,255,0.64)" }}>
            <CloseRoundedIcon />
          </IconButton>
        </DialogTitle>
        <Divider sx={{ borderColor: "rgba(255,255,255,0.08)" }} />
        <DialogContent sx={{ pt: 2, display: "grid", gap: 2 }}>
          {!activeCampaign ? (
            <Typography sx={{ color: TEXT_MUTED }}>No campaign selected.</Typography>
          ) : (
            <>
              <Paper
                sx={{
                  p: 2,
                  borderRadius: 2,
                  background: "rgba(255,255,255,0.02)",
                  border: "1px solid rgba(255,255,255,0.12)",
                }}
              >
                <Typography sx={{ fontSize: 20, color: "#f8fafc", fontWeight: 700 }}>
                  {activeCampaign.name}
                </Typography>
                <Typography sx={{ color: TEXT_MUTED, mt: 0.8 }}>
                  Status: {statusLabel(activeCampaign.status)}
                </Typography>
                <Typography sx={{ color: TEXT_MUTED }}>
                  Type: {campaignTypeLabel(activeCampaign.campaign_type)}
                </Typography>
                <Typography sx={{ color: TEXT_MUTED }}>
                  Audience: {labelForAudience(activeCampaign.audience_type)} ({toNum(activeCampaign.audience_count)} customers)
                </Typography>
                {activeCampaign.subject ? (
                  <Typography sx={{ color: TEXT_MUTED }}>Subject: {activeCampaign.subject}</Typography>
                ) : null}
                <Typography sx={{ color: TEXT_MUTED }}>Scheduled: {formatDateLong(activeCampaign.scheduled_date)}</Typography>
                <Typography sx={{ color: TEXT_MUTED }}>Sent: {formatDateWithTime(activeCampaign.sent_date)}</Typography>
              </Paper>

              <Paper
                sx={{
                  p: 2,
                  borderRadius: 2,
                  background: "rgba(255,255,255,0.02)",
                  border: "1px solid rgba(255,255,255,0.12)",
                }}
              >
                <Typography sx={{ fontWeight: 700, color: "#f8fafc" }}>Message</Typography>
                <Typography sx={{ color: TEXT_MUTED, mt: 0.8, whiteSpace: "pre-wrap" }}>
                  {activeCampaign.body || "No body content provided."}
                </Typography>
              </Paper>

              <Paper
                sx={{
                  p: 2,
                  borderRadius: 2,
                  background: "rgba(255,255,255,0.02)",
                  border: "1px solid rgba(255,255,255,0.12)",
                }}
              >
                <Typography sx={{ color: "#f8fafc", fontWeight: 700, mb: 1 }}>
                  Stats
                </Typography>
                <Typography sx={{ color: TEXT_MUTED }}>Sent: {toNum(activeCampaign.sent_count)}</Typography>
                <Box sx={{ mt: 1.4 }}>
                  <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                    <Typography sx={{ color: TEXT_MUTED }}>Open rate</Typography>
                    <Typography sx={{ color: "#e2e8f0" }}>{toNum(activeCampaign.open_rate)}%</Typography>
                  </Stack>
                  <LinearProgress
                    variant="determinate"
                    value={toNum(activeCampaign.open_rate)}
                    sx={{
                      height: 9,
                      borderRadius: 8,
                      backgroundColor: "rgba(255,255,255,0.1)",
                      "& .MuiLinearProgress-bar": { backgroundColor: "#22c55e" },
                    }}
                  />
                </Box>
                <Box sx={{ mt: 1.3 }}>
                  <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                    <Typography sx={{ color: TEXT_MUTED }}>Click rate</Typography>
                    <Typography sx={{ color: "#e2e8f0" }}>{toNum(activeCampaign.click_rate)}%</Typography>
                  </Stack>
                  <LinearProgress
                    variant="determinate"
                    value={toNum(activeCampaign.click_rate)}
                    sx={{
                      height: 9,
                      borderRadius: 8,
                      backgroundColor: "rgba(255,255,255,0.1)",
                      "& .MuiLinearProgress-bar": { backgroundColor: "#38bdf8" },
                    }}
                  />
                </Box>
              </Paper>
            </>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2, justifyContent: "space-between" }}>
          <Button onClick={() => setDetailOpen(false)} sx={{ color: "#cbd5e1" }}>
            Close
          </Button>
          <Button
            onClick={handleDuplicateFromDetail}
            variant="contained"
            startIcon={<CampaignIcon />}
            disabled={actioningId === (activeCampaign ? `${activeCampaign.id}:duplicate` : undefined)}
            sx={{ bgcolor: "rgba(20,184,166,0.86)", color: "#0b1220", fontWeight: 700, "&:hover": { bgcolor: "rgba(20,184,166,1)" } }}
          >
            Duplicate
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snack.open}
        autoHideDuration={4200}
        onClose={() => setSnack((prev) => ({ ...prev, open: false }))}
      >
        <Alert severity={snack.severity} onClose={() => setSnack((prev) => ({ ...prev, open: false }))}>
          {snack.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default FSCampaigns;


