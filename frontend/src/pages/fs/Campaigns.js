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
  FormControlLabel,
  IconButton,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  Switch,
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
import PeopleOutlineIcon from "@mui/icons-material/PeopleOutline";
import SendRoundedIcon from "@mui/icons-material/Send";
import {
  createCampaign,
  deleteCampaign,
  duplicateCampaign,
  getCampaigns,
  getCampaignSummary,
  getCampaignTemplates,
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
  { value: "recent_customers", label: "Recent" },
  { value: "inactive_customers", label: "Inactive" },
  { value: "agreement_holders", label: "Agreement Holders" },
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

const normalizeTemplates = (response) => parseList(response);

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

const buildRateBar = (rateValue, currentValue, totalValue, barColor = "#22c55e") => {
  const percent = Math.max(0, Math.min(100, Math.round(toNum(rateValue))));
  const filledCount = Math.max(0, Math.min(10, Math.round((percent / 100) * 10)));
  const current = toNum(currentValue);
  const total = toNum(totalValue);
  return {
    labelPercent: percent,
    filled: "█".repeat(filledCount),
    empty: "░".repeat(10 - filledCount),
    current,
    total,
    barColor,
  };
};

function FSCampaigns() {
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState([]);
  const [summary, setSummary] = useState(DEFAULT_SUMMARY);
  const [templates, setTemplates] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [agreements, setAgreements] = useState([]);

  const [activeTab, setActiveTab] = useState("all");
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
      const [campaignRes, summaryRes, templateRes, customerRes, agreementRes] = await Promise.all([
        getCampaigns(),
        getCampaignSummary(),
        getCampaignTemplates(),
        getCustomers(),
        getServiceAgreements(),
      ]);

      setCampaigns(parseList(campaignRes));
      setSummary(normalizeSummary(summaryRes));
      setTemplates(normalizeTemplates(templateRes));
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

  const renderRateLine = useCallback((label, rateValue, currentValue, totalValue, barColor) => {
    const data = buildRateBar(rateValue, currentValue, totalValue, barColor);
    return (
      <Typography
        component="div"
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          fontSize: 12,
          fontFamily: "monospace",
          color: "rgba(226,232,240,0.9)",
          lineHeight: 1.4,
          whiteSpace: "nowrap",
        }}
      >
        <Box component="span">{`${label}: ${data.labelPercent}%`}</Box>
        <Box component="span" sx={{ fontSize: 11, letterSpacing: 0.2 }}>
          <Box component="span" sx={{ color: data.barColor }}>
            {data.filled}
          </Box>
          <Box component="span" sx={{ color: "rgba(148,163,184,0.45)" }}>
            {data.empty}
          </Box>
        </Box>
        <Box component="span">{`(${data.current}/${data.total})`}</Box>
      </Typography>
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

  const applyTemplate = useCallback(
    (key) => {
      if (!key) {
        updateFormField("template", "custom");
        return;
      }
      const found = templates.find((entry) => entry?.key === key);
      updateFormField("template", key);
      if (!found) return;
      if (found.subject !== undefined) {
        updateFormField("subject", found.subject);
      }
      if (found.body !== undefined) {
        updateFormField("body", found.body);
      }
    },
    [templates, updateFormField]
  );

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
    <Box
      sx={{
        minHeight: "calc(100vh - 92px)",
        px: { xs: 1.5, md: 2.5 },
        py: 2.5,
      }}
    >
      <Box sx={{ maxWidth: 1240, mx: "auto", display: "grid", gap: 2.25 }}>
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
              bgcolor: "rgba(245,158,11,0.86)",
              fontWeight: 700,
              whiteSpace: "nowrap",
              "&:hover": { bgcolor: "rgba(245,158,11,0.98)" },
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
            <Typography sx={{ mt: 1.4, fontSize: 30, fontWeight: 700 }}>{summary.total}</Typography>
          </Paper>
          <Paper sx={{ p: 2, borderRadius: 2, background: PANEL, border: PANEL_BORDER }}>
            <Typography sx={{ color: TEXT_MUTED, fontSize: 12 }}>Sent This Month</Typography>
            <Typography sx={{ mt: 1.4, fontSize: 30, fontWeight: 700 }}>{sentThisMonth}</Typography>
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
            <Typography sx={{ mt: 1.4, fontSize: 30, fontWeight: 700 }}>{openRate.toFixed(1)}%</Typography>
          </Paper>
          <Paper sx={{ p: 2, borderRadius: 2, background: PANEL, border: PANEL_BORDER }}>
            <Typography sx={{ color: TEXT_MUTED, fontSize: 12 }}>Total Customers Reached</Typography>
            <Typography sx={{ mt: 1.4, fontSize: 30, fontWeight: 700 }}>{totalReached}</Typography>
          </Paper>
        </Box>

        <Paper sx={{ borderRadius: 2, background: PANEL, border: PANEL_BORDER }}>
          <Tabs
            value={activeTab}
            onChange={(_, value) => setActiveTab(value)}
            TabIndicatorProps={{ sx: { backgroundColor: "rgba(245,158,11,0.95)" } }}
            sx={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}
          >
            {TAB_OPTIONS.map((tab) => (
              <Tab key={tab} value={tab} label={TAB_LABELS[tab]} />
            ))}
          </Tabs>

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
                  gap: 1.5,
                }}
              >
                {filteredCampaigns.length === 0 ? (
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

                {filteredCampaigns.map((campaign) => {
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
                        "&:hover": { borderColor: "rgba(255,255,255,0.2)" },
                        cursor: isSent ? "pointer" : "default",
                      }}
                      >
                        <CardContent sx={{ p: 1.2, "&:last-child": { pb: 1 } }}>
                          <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                          <Chip
                            size="small"
                            label={meta.label}
                            sx={{
                              height: 24,
                              fontWeight: 700,
                              backgroundColor: meta.chip,
                              color: meta.chipText,
                            }}
                          />
                          <Chip
                            size="small"
                            label={campaignTypeLabel(campaign.campaign_type)}
                            sx={{
                              height: 24,
                              backgroundColor: "rgba(148,163,184,0.18)",
                              color: "#e2e8f0",
                              border: "1px solid rgba(148,163,184,0.35)",
                              fontWeight: 700,
                            }}
                          />
                        </Stack>

                        <Typography sx={{ mt: 1.2, fontSize: 18, fontWeight: 700 }}>
                          {campaign.name || "Untitled campaign"}
                        </Typography>
                        <Stack direction="row" alignItems="center" spacing={0.5} sx={{ color: TEXT_MUTED, mt: 0.5 }}>
                          <PeopleOutlineIcon sx={{ fontSize: 14 }} />
                          <Typography component="span" sx={{ fontSize: 13 }}>
                            Audience: {audienceCount} customers
                          </Typography>
                        </Stack>

                        <Box sx={{ mt: 1.2 }}>
                          {isSent ? (
                            <Box sx={{ display: "grid", gap: 0.2 }}>
                              {renderRateLine(
                                "Open Rate",
                                openRateValue,
                                toNum(campaign.opened_count),
                                sentCount,
                                "#22c55e"
                              )}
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
                            <Typography sx={{ color: "rgba(226,232,240,0.9)" }}>
                              Scheduled for {formatDateLong(campaign.scheduled_date)}
                            </Typography>
                          ) : null}
                          {isDraft ? (
                            <Typography sx={{ color: "rgba(226,232,240,0.9)" }}>
                              Last edited {formatDateLong(campaign.updated_at)}
                            </Typography>
                          ) : null}
                          {activeTab === "all" && !isDraft && !isScheduled && !isSent ? (
                            <Typography sx={{ color: "rgba(226,232,240,0.9)" }}>
                              Last edited {formatDateLong(campaign.updated_at)}
                            </Typography>
                          ) : null}
                        </Box>
                      </CardContent>

                      <Divider sx={{ borderColor: "rgba(255,255,255,0.1)" }} />
                      <CardActions sx={{ justifyContent: "flex-end", gap: 0.7, p: 1 }}>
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
                            variant="outlined"
                            size="small"
                            startIcon={<SendRoundedIcon />}
                            onClick={(event) => {
                              event.stopPropagation();
                              openSendConfirm(campaign);
                            }}
                            disabled={actioningId === `${campaign.id}:send`}
                            sx={subtleActionButton("#38bdf8")}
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
                          sx={subtleActionButton("#f59e0b")}
                        >
                          {actionLabel(campaign.id, "duplicate", "Duplicate")}
                        </Button>

                        {isDraft ? (
                          <Button
                            variant="outlined"
                            size="small"
                            startIcon={<DeleteRoundedIcon />}
                            onClick={(event) => {
                              event.stopPropagation();
                              openDeleteConfirm(campaign);
                            }}
                            disabled={actioningId === `${campaign.id}:delete`}
                            sx={subtleActionButton("#f87171")}
                          >
                            {actionLabel(campaign.id, "delete", "Delete")}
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

          <FormControl fullWidth>
            <Typography sx={{ color: TEXT_MUTED, fontSize: 13, mb: 0.8 }}>Type</Typography>
            <Select
              value={form.campaign_type}
              onChange={(event) => {
                const value = event.target.value;
                updateFormField("campaign_type", value);
                if (value === "sms") {
                  updateFormField("subject", "");
                }
              }}
              sx={{ color: "#f8fafc" }}
            >
              {TYPE_OPTIONS.map((entry) => (
                <MenuItem key={entry.value} value={entry.value}>
                  {entry.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl fullWidth>
            <Typography sx={{ color: TEXT_MUTED, fontSize: 13, mb: 0.8 }}>Template</Typography>
            <Select
              value={form.template || "custom"}
              onChange={(event) => {
                const value = event.target.value === "custom" ? "" : event.target.value;
                applyTemplate(value);
              }}
              sx={{ color: "#f8fafc" }}
            >
              <MenuItem value="custom">Custom</MenuItem>
              {templates.map((template) => (
                <MenuItem key={template?.key} value={template?.key}>
                  {template?.name || "Template"}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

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
            minRows={5}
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
          <Typography sx={{ color: TEXT_MUTED, mt: -1 }}>
            {labelForAudience(form.audience_type)}: {dialogAudienceCount} customers
          </Typography>

          <Box>
            <FormControlLabel
              label={form.schedule ? "Scheduled" : "Draft"}
              control={
                <Switch
                  checked={form.schedule}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    updateFormField("schedule", checked);
                    if (!checked) {
                      updateFormField("scheduled_date", "");
                    }
                  }}
                />
              }
            />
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
            sx={{ color: "rgba(245,158,11,0.95)", borderColor: "rgba(245,158,11,0.6)" }}
          >
            Save as Draft
          </Button>
          <Button
            variant="outlined"
            onClick={() => submitCampaign("schedule")}
            disabled={submitting || !form.schedule}
            sx={{ color: "#38bdf8", borderColor: "rgba(56,189,248,0.6)" }}
          >
            Schedule
          </Button>
          <Button
            variant="contained"
            onClick={() => submitCampaign("send")}
            disabled={submitting}
            sx={{ bgcolor: "#22c55e", "&:hover": { bgcolor: "#16a34a" }, fontWeight: 700 }}
          >
            Send Now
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
            Are you sure you want to send this campaign to{" "}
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
            Send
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
            Delete this campaign? This action can&apos;t be undone.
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
            sx={{ bgcolor: "rgba(245,158,11,0.86)", color: "#0b1220", fontWeight: 700, "&:hover": { bgcolor: "rgba(245,158,11,1)" } }}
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


