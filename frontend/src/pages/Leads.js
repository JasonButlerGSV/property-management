import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Alert,
  Avatar,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  FormControl,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  Chip,
} from "@mui/material";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import Add from "@mui/icons-material/Add";
import CalendarMonth from "@mui/icons-material/CalendarMonth";
import CheckCircle from "@mui/icons-material/CheckCircle";
import Close from "@mui/icons-material/Close";
import Edit from "@mui/icons-material/Edit";
import MoreVert from "@mui/icons-material/MoreVert";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import Save from "@mui/icons-material/Save";
import SendRounded from "@mui/icons-material/SendRounded";
import Visibility from "@mui/icons-material/Visibility";
import {
  addLeadActivity,
  completeTour,
  convertLeadToApplication,
  createLead,
  extractList,
  getLead,
  getLeads,
  getProperties,
  getUnits,
  markLeadLost,
  scheduleTour,
  sendLeadEmail,
  updateLead,
} from "../services/api";
import { useUser } from "../services/userContext";
import PageHeader from "../components/PageHeader";

const ACCENT = "#111118";
const PIPELINE_STAGES = [
  { key: "new", label: "New" },
  { key: "contacted", label: "Contacted" },
  { key: "touring", label: "Touring" },
  { key: "applied", label: "Applied" },
  { key: "lost", label: "Lost" },
];
const STAGE_COLORS = {
  new: "#3b82f6",
  contacted: "#8b5cf6",
  touring: "#f59e0b",
  applied: "#06b6d4",
  lost: "#94a3b8",
};
const PROGRESS_STEPS = [
  { key: "new", label: "New" },
  { key: "contacted", label: "Contacted" },
  { key: "tour", label: "Tour" },
  { key: "applied", label: "Applied" },
];
const SOURCE_LABELS = {
  listing: "Listing",
  zillow: "Zillow",
  referral: "Referral",
  phone: "Phone",
  "walk-in": "Walk-In",
  website: "Website",
  social: "Social",
  other: "Other",
};
const DEFAULT_SOURCES = Object.keys(SOURCE_LABELS);
const REASONS = [
  "Found another apartment",
  "Budget too high",
  "Bad credit",
  "Changed plans",
  "Unresponsive",
  "Other",
];

const parseList = (response) => {
  const payload = response?.data;
  if (Array.isArray(payload) || Array.isArray(payload?.results)) return extractList(payload);
  if (Array.isArray(payload?.items)) return payload.items;
  return [];
};

const normalize = (value) => (typeof value === "string" ? value.toLowerCase().trim() : `${value || ""}`);
const normalizeStage = (stage) => {
  const s = (stage || "").toLowerCase().trim();
  if (["new", "inquiry", "inbound", ""].includes(s)) return "new";
  if (["contacted", "follow_up", "follow-up", "followup", "reached_out", "responded"].includes(s)) return "contacted";
  if (["touring", "tour_scheduled", "tour-scheduled", "tour_completed", "showing", "visited"].includes(s)) return "touring";
  if (["applied", "application", "application_submitted", "screening", "approved"].includes(s)) return "applied";
  if (["lost", "rejected", "declined", "unresponsive", "dead", "archived", "disqualified"].includes(s)) return "lost";
  return "new";
};
const titleCase = (value = "") =>
  normalize(value)
    .split(" ")
    .filter(Boolean)
    .map((item) => item.charAt(0).toUpperCase() + item.slice(1))
    .join(" ");
const toTitle = (value = "") =>
  normalize(value)
    .split("_")
    .filter(Boolean)
    .map((item) => item.charAt(0).toUpperCase() + item.slice(1))
    .join(" ");
const toId = (value) => (value === null || value === undefined ? "" : `${value}`);

const formatDate = (value) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

const formatDateTime = (value) => {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
};

const formatRelative = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const delta = Math.max(0, Date.now() - parsed.getTime());
  const mins = Math.floor(delta / 60000);
  const hrs = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (days > 0) return `${days}d ago`;
  if (hrs > 0) return `${hrs}h ago`;
  if (mins > 0) return `${mins}m ago`;
  return "just now";
};

const toLocalDate = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const offset = parsed.getTimezoneOffset();
  return new Date(parsed.getTime() - offset * 60000).toISOString().slice(0, 10);
};

const toLocalDateTime = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const offset = parsed.getTimezoneOffset();
  return new Date(parsed.getTime() - offset * 60000).toISOString().slice(0, 16);
};

const toIso = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString();
};

const currency = (value) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(
    Math.max(0, Number(value || 0))
  );

const getLeadName = (lead = {}) => {
  const full = `${lead.first_name || ""} ${lead.last_name || ""}`.trim();
  if (full) return full;
  return lead.full_name || `Lead #${lead.id || ""}`;
};

const getLeadPropertyId = (lead = {}) => {
  if (lead.property_id) return toId(lead.property_id);
  if (lead.property?.id) return toId(lead.property.id);
  if (lead.property_detail?.id) return toId(lead.property_detail.id);
  return "";
};

const getLeadUnitId = (lead = {}) => {
  if (lead.unit_id) return toId(lead.unit_id);
  if (lead.unit?.id) return toId(lead.unit.id);
  if (lead.unit_detail?.id) return toId(lead.unit_detail.id);
  return "";
};

const getLeadPropertyName = (lead = {}) => {
  if (lead.property_name) return lead.property_name;
  if (lead.property?.name) return lead.property.name;
  if (lead.property_detail?.name) return lead.property_detail.name;
  return "";
};

const getLeadUnitName = (lead = {}) => {
  if (lead.unit_number) return `Unit ${lead.unit_number}`;
  if (lead.unit?.unit_number) return `Unit ${lead.unit.unit_number}`;
  if (lead.unit_detail?.unit_number) return `Unit ${lead.unit_detail.unit_number}`;
  return "";
};

const sourceLabel = (source = "") => {
  const normalized = normalize(source);
  if (!normalized) return "Other";
  return SOURCE_LABELS[normalized] || titleCase(normalized);
};

const getPriorityColor = (priority = "cold") => {
  const normalized = normalize(priority);
  if (normalized === "hot") return { backgroundColor: "rgba(239,68,68,0.15)", color: "#ef4444" };
  if (normalized === "warm") return { backgroundColor: "rgba(251,191,36,0.15)", color: "#fbbf24" };
  return { backgroundColor: "rgba(59,130,246,0.15)", color: "#3b82f6" };
};

const parseActivities = (lead = null) => {
  if (!lead) return [];
  const entries = Array.isArray(lead)
    ? lead
    : lead.activities || lead.activity_log || lead.lead_activities || [];
  if (!Array.isArray(entries)) return [];
  return parseList({ data: entries }).map((entry = {}, index) => {
    const type = normalize(entry.type || entry.activity_type || entry.action || "note");
    return {
      ...entry,
      id: entry.id || `activity-${index}`,
      type,
      description: entry.description || entry.note || entry.notes || entry.body || entry.subject || "",
      title: entry.title || "",
      label: titleCase(type),
      timestamp: entry.timestamp || entry.created_at || entry.occurred_at || entry.date,
    };
  }).sort((a, b) => new Date(a.timestamp || 0) - new Date(b.timestamp || 0));
};

const getActivityColor = (type = "note") => {
  const map = {
    email: "#3b82f6",
    call: "#22c55e",
    tour: "#fbbf24",
    stage_change: "#8b5cf6",
  };
  return map[normalize(type)] || "#94a3b8";
};

const getUnitsByProperty = (propertyId, units = []) =>
  units.filter((unit) => {
    const candidate = unit.property?.id || unit.property_id || unit.property?.property_id || unit.property;
    return toId(candidate) === toId(propertyId);
  });

const getApplicationRef = (lead = {}) => {
  if (lead.application && typeof lead.application === "object") return lead.application;
  if (lead.application_id) return { id: lead.application_id };
  return null;
};

const getTenantRef = (lead = {}) => {
  if (lead.tenant && typeof lead.tenant === "object") return lead.tenant;
  if (lead.tenant_id) return { id: lead.tenant_id };
  return null;
};

const getConversionHistory = (lead = null) => {
  if (!lead) return [];
  const history = lead.stage_history || lead.timeline;
  if (!Array.isArray(history) || !history.length) {
    return [
      { label: "New", date: lead.created_at },
      { label: "Contacted", date: lead.contacted_at },
      { label: "Tour Scheduled", date: lead.tour_scheduled_at || lead.tour_date },
      { label: "Tour Completed", date: lead.tour_completed_at },
      { label: "Applied", date: lead.applied_at },
    ].filter((entry) => entry.date);
  }

  return history
    .map((entry) => ({
      label: toTitle(entry?.stage || entry?.status || ""),
      date: entry?.timestamp || entry?.changed_at || entry?.created_at || entry?.date,
    }))
    .filter((entry) => entry.label && entry.date);
};

const getPriorityDotColor = (priority = "cold") => {
  const normalized = normalize(priority);
  if (normalized === "hot") return "#ef4444";
  if (normalized === "warm") return "#fbbf24";
  return "#cbd5e1";
};

const stageIndex = (stage = "new", steps = PIPELINE_STAGES) => {
  const normalized = normalizeStage(stage);
  return (steps || []).findIndex((step) => step.key === normalized);
};

const toApiStage = (boardStage = "") => {
  const normalized = normalizeStage(boardStage);
  if (normalized === "touring") return "tour_scheduled";
  if (["new", "contacted", "applied", "lost"].includes(normalized)) return normalized;
  return "new";
};

function TabPanel({ value, index, children }) {
  if (value !== index) return null;
  return <Box sx={{ mt: 1.5 }}>{children}</Box>;
}

function LeadCard({ lead, onClick }) {
  const source = normalize(lead.source || lead.source_name || "other");
  const priorityDot = getPriorityDotColor(lead.priority || "cold");
  const propertyLabel = getLeadPropertyName(lead) || sourceLabel(source);
  const unitLabel = getLeadUnitName(lead);
  const isOverdue = Boolean(lead.is_overdue);
  const tourDate = lead.tour_date;

  return (
    <Box
      onClick={() => onClick(lead)}
      sx={{
        p: "9px 11px 8px",
        borderRadius: 2,
        border: "1px solid",
        borderColor: "rgba(0,0,0,0.06)",
        backgroundColor: "background.paper",
        cursor: "pointer",
        transition: "all 0.12s ease",
        "&:hover": {
          borderColor: "rgba(0,0,0,0.15)",
          backgroundColor: "rgba(0,0,0,0.02)",
        },
      }}
    >
      {/* Name + priority dot */}
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            sx={{
              fontSize: "0.78rem",
              fontWeight: 650,
              color: "text.primary",
              lineHeight: 1.15,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {getLeadName(lead)}
          </Typography>
          <Typography
            sx={{
              fontSize: "0.66rem",
              color: "text.secondary",
              mt: 0.25,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {propertyLabel}{unitLabel ? ` · ${unitLabel}` : ""}
          </Typography>
        </Box>
        <Box
          sx={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            backgroundColor: priorityDot,
            flexShrink: 0,
            mt: 0.4,
            ml: 0.75,
          }}
        />
      </Box>

      {/* Footer: source badge + tour pill + time */}
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mt: 0.75, flexWrap: "wrap" }}>
        <Typography
          sx={{
            fontSize: "0.56rem",
            fontWeight: 650,
            px: 0.6,
            py: "1px",
            borderRadius: 0.5,
            backgroundColor: (theme) =>
              theme.palette.mode === "dark" ? "rgba(255,255,255,0.06)" : "#f3f4f6",
            color: "text.secondary",
            letterSpacing: "0.01em",
          }}
        >
          {sourceLabel(source)}
        </Typography>
        {tourDate ? (
          <Typography
            sx={{
              fontSize: "0.56rem",
              fontWeight: 650,
              px: 0.6,
              py: "1px",
              borderRadius: 0.5,
              backgroundColor: "rgba(245,158,11,0.08)",
              color: "#b45309",
            }}
          >
            Tour
          </Typography>
        ) : null}
        {isOverdue ? (
          <Typography
            sx={{
              fontSize: "0.56rem",
              fontWeight: 650,
              px: 0.6,
              py: "1px",
              borderRadius: 0.5,
              backgroundColor: "rgba(239,68,68,0.08)",
              color: "#ef4444",
            }}
          >
            Overdue
          </Typography>
        ) : null}
        <Typography
          sx={{
            fontSize: "0.6rem",
            ml: "auto",
            color: isOverdue ? "#ef4444" : "text.disabled",
            fontWeight: isOverdue ? 600 : 400,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {formatRelative(lead.last_activity_at || lead.updated_at || lead.created_at)}
        </Typography>
      </Box>
    </Box>
  );
}

function Leads() {
  const navigate = useNavigate();
  const { isFS } = useUser();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [viewMode, setViewMode] = useState("kanban");
  const [leads, setLeads] = useState([]);
  const [properties, setProperties] = useState([]);
  const [units, setUnits] = useState([]);
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [tempFilter, setTempFilter] = useState("all");
  const [propertyFilter, setPropertyFilter] = useState("all");
  const [selectedLead, setSelectedLead] = useState(null);
  const [activeTab, setActiveTab] = useState(0);
  const [selectedLoading, setSelectedLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState("");
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuLead, setMenuLead] = useState(null);
  const [activityMode, setActivityMode] = useState("");
  const [activityExpanded, setActivityExpanded] = useState({});
  const [activitySubject, setActivitySubject] = useState("");
  const [activityBody, setActivityBody] = useState("");
  const [isEditingLead, setIsEditingLead] = useState(false);
  const [leadForm, setLeadForm] = useState({});
  const [leadSaving, setLeadSaving] = useState(false);
  const [openAdd, setOpenAdd] = useState(false);
  const [openSchedule, setOpenSchedule] = useState(false);
  const [openLost, setOpenLost] = useState(false);
  const [addForm, setAddForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    source: "listing",
    priority: "cold",
    property: "",
    unit: "",
    desired_move_in_date: "",
    budget_min: "",
    budget_max: "",
    bedrooms_needed: "",
    notes: "",
  });
  const [scheduleForm, setScheduleForm] = useState({
    leadId: "",
    tourDate: "",
    notes: "",
    propertyId: "",
    unitId: "",
  });
  const [lostForm, setLostForm] = useState({
    leadId: "",
    reason: "",
    notes: "",
  });
  const [inFlight, setInFlight] = useState(false);

  const leadSubtitle = isFS
    ? "Track inquiries and convert prospects to customers"
    : "Track inquiries, schedule tours, and convert prospects to tenants";

  const sourceFilterOptions = useMemo(() => {
    if (!leads) return [];
    const values = new Set(DEFAULT_SOURCES);
    leads.forEach((lead) => {
      const value = normalize(lead.source || lead.source_name);
      if (value) values.add(value);
    });
    return ["all", ...Array.from(values)].map((value) => ({ value, label: value === "all" ? "All Sources" : sourceLabel(value) }));
  }, [leads]);

  const sources = useMemo(() => sourceFilterOptions.filter((item) => item.value !== "all").map((item) => item.value), [sourceFilterOptions]);

  const loadBase = useCallback(async () => {
    const leadResponse = await getLeads();
    setLeads(parseList(leadResponse));

    const [propertyResponse, unitResponse] = await Promise.all([
      getProperties().catch(() => ({ data: [] })),
      getUnits().catch(() => ({ data: [] })),
    ]);
    setProperties(parseList(propertyResponse));
    setUnits(parseList(unitResponse));
  }, []);

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      await loadBase();
      setError("");
    } catch {
      setLeads([]);
      setProperties([]);
      setUnits([]);
      setError("Unable to load leads.");
    } finally {
      setLoading(false);
    }
  }, [loadBase]);

  const refreshLeads = useCallback(async () => {
    try {
      const response = await getLeads();
      setLeads(parseList(response));
    } catch {
      setError("Unable to refresh leads.");
    }
  }, []);

  const showSnackbar = useCallback((message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  }, []);

  const closeLead = useCallback(() => {
    setSelectedLead(null);
    setIsEditingLead(false);
    setActivityMode("");
    setLeadForm({});
  }, []);

  const openLead = useCallback(async (lead) => {
    setSelectedLead(lead);
    setActiveTab(0);
    setIsEditingLead(false);
    setActionLoading("");
    setActivityMode("");
    setActivitySubject("");
    setActivityBody("");
    setActivityExpanded({});
    const safeLead = lead || {};
    setSelectedLoading(true);
    try {
      const leadResponse = safeLead?.id ? await getLead(safeLead.id) : null;
      const payload = leadResponse?.data || safeLead;
      setSelectedLead(payload);
      setLeadForm({
        first_name: payload.first_name || "",
        last_name: payload.last_name || "",
        email: payload.email || "",
        phone: payload.phone || payload.phone_number || "",
        source: normalize(payload.source || "listing") || "listing",
        priority: normalize(payload.priority || "cold"),
        property: toId(getLeadPropertyId(payload)),
        unit: toId(getLeadUnitId(payload)),
        bedrooms_needed: payload.bedrooms_needed || "",
        budget_min: payload.budget_min || "",
        budget_max: payload.budget_max || "",
        desired_move_in_date: toLocalDate(payload.desired_move_in_date || payload.move_in_date),
        next_follow_up: toLocalDateTime(payload.next_follow_up),
        notes: payload.notes || "",
        stage: normalizeStage(payload.stage || "new"),
        assigned_to: payload.assigned_to || "",
        lost_reason: payload.lost_reason || "",
      });
    } catch {
      showSnackbar("Unable to load lead details.", "error");
      closeLead();
    } finally {
      setSelectedLoading(false);
    }
  }, [closeLead, showSnackbar]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filtered = useMemo(() => {
    if (!leads) return [];
    const normalizedSearch = search.toLowerCase().trim();
    return leads.filter((lead) => {
      const stage = normalizeStage(lead.stage || "new");
      const source = normalize(lead.source || lead.source_name || "other");
      const priority = normalize(lead.priority || "cold");
      const propertyId = toId(getLeadPropertyId(lead));
      const name = getLeadName(lead).toLowerCase();
      const email = normalize(lead.email || "").toLowerCase();
      const phone = normalize(lead.phone || lead.phone_number || "").toLowerCase();
      const property = getLeadPropertyName(lead).toLowerCase();
      const unit = getLeadUnitName(lead).toLowerCase();
      if (sourceFilter !== "all" && source !== sourceFilter) return false;
      if (tempFilter !== "all" && priority !== tempFilter) return false;
      if (propertyFilter !== "all" && propertyId !== propertyFilter) return false;
      if (normalizedSearch) {
        const haystack = `${name} ${email} ${phone} ${property} ${unit} ${source} ${stage}`;
        if (!haystack.includes(normalizedSearch)) return false;
      }
      return true;
    });
  }, [leads, search, sourceFilter, tempFilter, propertyFilter]);

  const grouped = useMemo(() => {
    if (!filtered) return {};
    const buckets = PIPELINE_STAGES.reduce((acc, step) => {
      acc[step.key] = [];
      return acc;
    }, {});
    const fallbackStage = PIPELINE_STAGES[0]?.key || "new";
    filtered.forEach((lead) => {
      const stage = normalizeStage(lead.stage || "new");
      if (buckets[stage]) buckets[stage].push(lead);
      else if (buckets[fallbackStage]) buckets[fallbackStage].push(lead);
    });
    return buckets;
  }, [filtered]);

  const newCount = useMemo(
    () => filtered.filter((lead) => normalizeStage(lead.stage || "new") === "new").length,
    [filtered]
  );
  const overdueCount = useMemo(() => filtered.filter((lead) => Boolean(lead.is_overdue)).length, [filtered]);
  const conversionRate = useMemo(() => {
    if (!filtered.length) return 0;
    const converted = filtered.filter((lead) => {
      const stage = normalizeStage(lead.stage || "new");
      return stage === "applied";
    }).length;
    return Math.round((converted / filtered.length) * 100);
  }, [filtered]);

  const progressIndex = useCallback((lead) => {
    const stage = normalizeStage(lead.stage);
    return stageIndex(stage, PIPELINE_STAGES);
  }, []);

  const onDragEnd = useCallback(async (result) => {
    const { source, destination, draggableId } = result || {};
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;

    const leadId = draggableId;
    const boardStage = destination.droppableId;
    const newStage = toApiStage(boardStage);
    const stageLabel = PIPELINE_STAGES.find((step) => step.key === boardStage)?.label || boardStage;

    setLeads((prev) =>
      prev.map((lead) =>
        String(lead.id) === String(leadId) ? { ...lead, stage: newStage } : lead
      )
    );

    try {
      await updateLead(leadId, { stage: newStage });
      await refreshLeads();
      showSnackbar(`Lead moved to ${stageLabel}`);
    } catch {
      await refreshLeads();
      showSnackbar("Failed to update lead stage.", "error");
    }
  }, [refreshLeads, showSnackbar]);

  const runAction = useCallback(
    async (key, fn, successMessage, failMessage = "Action failed") => {
      try {
        setActionLoading(key);
        await fn();
        await refreshLeads();
        if (selectedLead?.id) {
          const refreshed = await getLead(selectedLead?.id);
          if (refreshed?.data) {
            setSelectedLead(refreshed.data);
            setLeadForm((current) => ({ ...current }));
          }
        }
        showSnackbar(successMessage, "success");
      } catch {
        showSnackbar(failMessage, "error");
      } finally {
        setActionLoading("");
      }
    },
    [refreshLeads, selectedLead, showSnackbar]
  );

  const closeSnackbar = () => setSnackbar((state) => ({ ...state, open: false }));

  const openAddLead = () => setOpenAdd(true);
  const closeAddLead = () => setOpenAdd(false);

  const openScheduleDialog = (lead) => {
    setScheduleForm({
      leadId: lead.id,
      tourDate: toLocalDateTime(lead.tour_date),
      notes: "",
      propertyId: getLeadPropertyId(lead),
      unitId: getLeadUnitId(lead),
    });
    setOpenSchedule(true);
  };

  const closeScheduleDialog = () => setOpenSchedule(false);

  const openLostDialog = (lead) => {
    setLostForm({ leadId: lead.id, reason: "", notes: "" });
    setOpenLost(true);
  };
  const closeLostDialog = () => setOpenLost(false);

  const openMenu = (event, lead) => {
    setMenuAnchor(event.currentTarget);
    setMenuLead(lead);
  };
  const closeMenu = () => {
    setMenuAnchor(null);
    setMenuLead(null);
  };

  const submitAddLead = async () => {
    try {
      setInFlight(true);
      await createLead({
        first_name: addForm.first_name,
        last_name: addForm.last_name,
        email: addForm.email,
        phone: addForm.phone,
        source: addForm.source,
        priority: addForm.priority,
        property: addForm.property || null,
        unit: addForm.unit || null,
        desired_move_in_date: addForm.desired_move_in_date ? toIso(`${addForm.desired_move_in_date}T00:00:00`) : null,
        budget_min: addForm.budget_min || null,
        budget_max: addForm.budget_max || null,
        bedrooms_needed: addForm.bedrooms_needed || null,
        notes: addForm.notes,
      });
      await refreshLeads();
      setOpenAdd(false);
      showSnackbar("Lead added.");
    } catch {
      showSnackbar("Unable to add lead.", "error");
    } finally {
      setInFlight(false);
    }
  };

  const submitScheduleTour = async () => {
    try {
      setInFlight(true);
      await scheduleTour(scheduleForm.leadId, {
        tour_date: scheduleForm.tourDate ? toIso(scheduleForm.tourDate) : null,
        notes: scheduleForm.notes,
        property: scheduleForm.propertyId || null,
        unit: scheduleForm.unitId || null,
      });
      closeScheduleDialog();
      showSnackbar("Tour scheduled.");
      await refreshLeads();
      if (selectedLead?.id) {
        const refreshed = await getLead(selectedLead?.id);
        setSelectedLead(refreshed.data || selectedLead);
      }
    } catch {
      showSnackbar("Unable to schedule tour.", "error");
    } finally {
      setInFlight(false);
    }
  };

  const submitLost = async () => {
    if (!lostForm.leadId || !lostForm.reason) return;
    try {
      setInFlight(true);
      await markLeadLost(lostForm.leadId, {
        reason: lostForm.reason,
        notes: lostForm.notes,
      });
      closeLostDialog();
      showSnackbar("Lead marked as lost.");
      await refreshLeads();
      closeLead();
    } catch {
      showSnackbar("Unable to mark lead lost.", "error");
    } finally {
      setInFlight(false);
    }
  };

  const submitActivity = async () => {
    if (!selectedLead?.id || !activityMode) return;
    if (!activityBody.trim() && !activitySubject.trim()) return;
    try {
      setActionLoading(`activity-${selectedLead?.id || ""}`);
      const payload = {
        type: activityMode,
        notes: activityBody,
        body: activityBody,
      };
      await addLeadActivity(selectedLead?.id, payload);
      const refreshed = await getLead(selectedLead?.id);
      setSelectedLead(refreshed?.data || selectedLead);
      await refreshLeads();
      setActivityMode("");
      setActivityBody("");
      setActivitySubject("");
      showSnackbar("Activity added.");
    } catch {
      showSnackbar("Unable to add activity.", "error");
    } finally {
      setActionLoading("");
    }
  };

  const submitEmail = async () => {
    if (!selectedLead?.id || !selectedLead?.email) return;
    if (!activitySubject.trim() || !activityBody.trim()) return;
    try {
      setActionLoading(`email-${selectedLead.id}`);
      await sendLeadEmail(selectedLead.id, {
        subject: activitySubject.trim(),
        body: activityBody.trim(),
      });
      const refreshed = await getLead(selectedLead.id);
      setSelectedLead(refreshed?.data || selectedLead);
      await refreshLeads();
      setActivityMode("");
      setActivityBody("");
      setActivitySubject("");
      showSnackbar("Email sent successfully.");
    } catch (err) {
      const msg = err?.response?.data?.error || "Failed to send email.";
      showSnackbar(msg, "error");
    } finally {
      setActionLoading("");
    }
  };

  const saveLead = async () => {
    try {
      setLeadSaving(true);
      if (!selectedLead?.id) return;
      await updateLead(selectedLead?.id, {
        first_name: leadForm.first_name,
        last_name: leadForm.last_name,
        email: leadForm.email,
        phone: leadForm.phone,
        source: leadForm.source,
        priority: leadForm.priority,
        property: leadForm.property || null,
        unit: leadForm.unit || null,
        bedrooms_needed: leadForm.bedrooms_needed || null,
        budget_min: leadForm.budget_min || null,
        budget_max: leadForm.budget_max || null,
        desired_move_in_date: leadForm.desired_move_in_date ? toIso(`${leadForm.desired_move_in_date}T00:00:00`) : null,
        next_follow_up: leadForm.next_follow_up ? toIso(leadForm.next_follow_up) : null,
        notes: leadForm.notes,
        stage: leadForm.stage,
        assigned_to: leadForm.assigned_to,
        lost_reason: leadForm.lost_reason,
      });
      const refreshed = await getLead(selectedLead?.id);
      setSelectedLead(refreshed?.data || selectedLead);
      setIsEditingLead(false);
      await refreshLeads();
      showSnackbar("Lead details updated.");
    } catch {
      showSnackbar("Unable to save lead details.", "error");
    } finally {
      setLeadSaving(false);
    }
  };

  const footerActions = useMemo(() => {
    if (!selectedLead) return [];
    const rawStage = normalize(selectedLead?.stage);
    const stage = normalizeStage(selectedLead?.stage);
    const application = getApplicationRef(selectedLead);
    const list = [];

    if (stage === "new") {
      list.push({
        key: "contacted",
        label: "Mark Contacted",
        onClick: () => runAction("contacted", () => updateLead(selectedLead?.id, { stage: "contacted" }), "Marked contacted."),
        sx: { backgroundColor: "#3b82f6", textTransform: "none", "&:hover": { backgroundColor: "#2563eb" } },
      });
      list.push({
        key: "schedule",
        label: "Schedule Tour",
        onClick: () => openScheduleDialog(selectedLead),
        sx: { backgroundColor: "#fbbf24", color: "#000", textTransform: "none", "&:hover": { backgroundColor: "#d97706" } },
      });
    } else if (stage === "contacted") {
      list.push({
        key: "schedule",
        label: "Schedule Tour",
        onClick: () => openScheduleDialog(selectedLead),
        sx: { backgroundColor: "#fbbf24", color: "#000", textTransform: "none", "&:hover": { backgroundColor: "#d97706" } },
      });
    } else if (stage === "touring") {
      list.push({
        key: "complete-tour",
        label: "Complete Tour",
        onClick: () =>
          runAction(
            "complete-tour",
            () => completeTour(selectedLead?.id, {}),
            "Tour marked completed."
          ),
        sx: { backgroundColor: "#27ca40", textTransform: "none", "&:hover": { backgroundColor: "#22c55e" } },
      });
      if (rawStage !== "tour_scheduled") {
        list.push({
          key: "convert",
          label: "Convert to Applicant",
          onClick: () =>
            runAction(
              "convert",
              () => convertLeadToApplication(selectedLead?.id),
              "Lead converted to application."
            ),
          sx: { backgroundColor: ACCENT, textTransform: "none" },
        });
      }
      list.push({
        key: "reschedule",
        label: "Reschedule",
        onClick: () => openScheduleDialog(selectedLead),
        variant: "outlined",
        sx: { borderColor: ACCENT, color: ACCENT, textTransform: "none" },
      });
    } else if (stage === "applied") {
      if (application?.id) {
        list.push({
          key: "view-application",
          label: "View Application",
          onClick: () => navigate(`/applications?highlight=${application.id}`),
          variant: "outlined",
          sx: { borderColor: ACCENT, color: ACCENT, textTransform: "none" },
        });
      }
    } else if (stage === "lost") {
      list.push({
        key: "reopen",
        label: "Reopen",
        onClick: () =>
          runAction(
            "reopen",
            () => updateLead(selectedLead?.id, { stage: "new", lost_reason: "" }),
            "Lead reopened."
          ),
        variant: "outlined",
        sx: { borderColor: "#60a5fa", color: "#60a5fa", textTransform: "none" },
      });
    }

    if (stage !== "lost") {
      list.push({
        key: "mark-lost",
        label: "Mark Lost",
        onClick: () => openLostDialog(selectedLead),
        variant: "outlined",
        sx: {
          borderColor: "rgba(239,68,68,0.4)",
          color: "#ef4444",
          textTransform: "none",
          "&:hover": { borderColor: "rgba(239,68,68,0.7)" },
        },
      });
    }

    return list;
  }, [navigate, runAction, selectedLead]);

  const addUnits = useMemo(() => {
    if (!units) return [];
    return getUnitsByProperty(addForm.property, units);
  }, [addForm.property, units]);
  const detailUnits = useMemo(() => {
    if (!units) return [];
    return getUnitsByProperty(leadForm.property, units);
  }, [leadForm.property, units]);
  const scheduleUnits = useMemo(() => {
    if (!units) return [];
    return getUnitsByProperty(scheduleForm.propertyId, units);
  }, [scheduleForm.propertyId, units]);
  const timelineEntries = useMemo(() => {
    if (!selectedLead) return [];
    return parseActivities(selectedLead);
  }, [selectedLead]);
  const conversionHistory = useMemo(() => {
    if (!selectedLead) return [];
    return getConversionHistory(selectedLead);
  }, [selectedLead]);
  const canConvert = useMemo(() => {
    if (!selectedLead) return false;
    const idx = progressIndex(selectedLead);
    return idx >= 0 && idx < 3;
  }, [progressIndex, selectedLead]);

  return (
    <Box sx={{ maxWidth: 1320, mx: "auto", px: { xs: 2, md: 3 }, pt: 3, pb: 3, color: "text.primary" }}>
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      ) : null}
      <PageHeader
        title="Leads"
        subtitle={leadSubtitle}
        actions={(
          <Button
            variant="contained"
            startIcon={<Add />}
            onClick={openAddLead}
            sx={{
              backgroundColor: "#111118",
              textTransform: "none",
              "&:hover": { backgroundColor: "#2a2a35" },
            }}
          >
            Add Lead
          </Button>
        )}
      />

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "45vh" }}>
          <CircularProgress size={24} />
        </Box>
      ) : (
        <>
          <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 1.5 }}>
            <FormControl size="small" sx={{ minWidth: 130 }}>
              <Select
                value={tempFilter}
                displayEmpty
                renderValue={(value) => {
                  if (value === "all") return "All";
                  const labels = { hot: "Hot", warm: "Warm", cold: "Cold" };
                  return labels[value] || value;
                }}
                onChange={(event) => setTempFilter(event.target.value)}
              >
                <MenuItem value="all">All</MenuItem>
                <MenuItem value="hot">Hot</MenuItem>
                <MenuItem value="warm">Warm</MenuItem>
                <MenuItem value="cold">Cold</MenuItem>
              </Select>
            </FormControl>

            <FormControl size="small" sx={{ minWidth: 150 }}>
              <Select
                value={sourceFilter}
                displayEmpty
                renderValue={(value) => {
                  if (value === "all") return "All Sources";
                  return sourceLabel(value);
                }}
                onChange={(event) => setSourceFilter(event.target.value)}
              >
                <MenuItem value="all">All Sources</MenuItem>
                {sources.map((source) => (
                  <MenuItem key={source} value={source}>
                    {sourceLabel(source)}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl size="small" sx={{ minWidth: 160 }}>
              <Select
                value={propertyFilter}
                displayEmpty
                renderValue={(value) => {
                  if (value === "all") return "All Properties";
                  const match = properties.find((p) => toId(p.id) === value);
                  return match?.name || value;
                }}
                onChange={(event) => setPropertyFilter(event.target.value)}
              >
                <MenuItem value="all">All Properties</MenuItem>
                {properties.map((property) => (
                  <MenuItem key={property.id} value={toId(property.id)}>
                    {property.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField
              size="small"
              placeholder="Search leads..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              inputProps={{ style: { fontSize: "0.8125rem" } }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchOutlined sx={{ color: "text.secondary", fontSize: 18 }} />
                  </InputAdornment>
                ),
              }}
              sx={{ minWidth: 220 }}
            />

            <Box
              sx={{
                ml: "auto",
                display: "flex",
                borderRadius: 2,
                overflow: "hidden",
                border: "1px solid",
                borderColor: (theme) =>
                  theme.palette.mode === "dark" ? "rgba(255,255,255,0.1)" : "#e0e0e0",
              }}
            >
              {[{ value: "kanban", label: "BOARD" }, { value: "table", label: "TABLE" }].map((m) => (
                <Box
                  key={m.value}
                  onClick={() => setViewMode(m.value)}
                  sx={{
                    px: 2,
                    py: 0.7,
                fontSize: "0.72rem",
                fontWeight: 650,
                letterSpacing: "0.03em",
                cursor: "pointer",
                backgroundColor: viewMode === m.value ? "#111118" : "background.paper",
                color: viewMode === m.value ? "#fff" : "text.secondary",
                transition: "all 0.1s",
                userSelect: "none",
              }}
            >
                  {m.label}
                </Box>
              ))}
            </Box>
          </Box>

          {filtered.length === 0 ? (
            <Box
              sx={{
                p: 5,
                borderRadius: 2,
                textAlign: "center",
                backgroundColor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
              }}
            >
              <Typography variant="h6" sx={{ color: "text.primary", mb: 1 }}>
                No leads yet
              </Typography>
              <Typography sx={{ color: "text.secondary", mb: 2 }}>
                Leads will appear here as prospects inquire about your listings
              </Typography>
              <Button variant="contained" onClick={openAddLead} startIcon={<Add />} sx={{ backgroundColor: ACCENT }}>
                Add Lead
              </Button>
            </Box>
          ) : viewMode === "kanban" ? (
            <DragDropContext onDragEnd={onDragEnd}>
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: "repeat(5, 1fr)",
                  gap: 1.5,
                }}
              >
                {PIPELINE_STAGES.map((stage) => {
                  const stageLeads = grouped[stage.key] || [];
                  return (
                    <Box
                      key={stage.key}
                      sx={{
                        display: "flex",
                        flexDirection: "column",
                        backgroundColor: "background.paper",
                        border: "1px solid",
                        borderColor: (theme) =>
                          theme.palette.mode === "dark" ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.08)",
                        borderRadius: 2.5,
                        minHeight: 300,
                        maxHeight: "calc(100vh - 280px)",
                        overflow: "hidden",
                      }}
                    >
                            <Box
                sx={{
                  p: "9px 11px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  borderBottom: "2px solid",
                  borderBottomColor: stageLeads.length > 0
                    ? (STAGE_COLORS[stage.key] || "#94a3b8") + "28"
                    : "divider",
                  background: stageLeads.length > 0
                    ? `linear-gradient(180deg, ${STAGE_COLORS[stage.key] || "#94a3b8"}05 0%, transparent 100%)`
                    : "transparent",
                }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                  <Box
                    sx={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      backgroundColor: STAGE_COLORS[stage.key] || "#94a3b8",
                    }}
                  />
                  <Typography sx={{ fontSize: "0.72rem", fontWeight: 700, color: "text.primary" }}>
                    {stage.label}
                  </Typography>
                </Box>
                <Typography
                  sx={{
                    fontSize: "0.62rem",
                    fontWeight: 700,
                    color: stageLeads.length > 0 ? (STAGE_COLORS[stage.key] || "#94a3b8") : "text.disabled",
                    backgroundColor: stageLeads.length > 0
                      ? (STAGE_COLORS[stage.key] || "#94a3b8") + "10"
                      : (theme) => theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "#f3f4f6",
                    px: 0.9,
                    py: "1px",
                    borderRadius: 1.5,
                    minWidth: 16,
                    textAlign: "center",
                  }}
                >
                  {stageLeads.length}
                </Typography>
              </Box>
                      <Droppable droppableId={stage.key}>
                        {(provided, snapshot) => (
                          <Box
                            ref={provided.innerRef}
                            {...provided.droppableProps}
                    sx={{
                      flex: 1,
                      overflowY: "auto",
                              p: 0.75,
                              display: "flex",
                              flexDirection: "column",
                              gap: 1,
                      borderTop: "1px solid",
                      borderColor: "divider",
                      backgroundColor: snapshot.isDraggingOver ? "rgba(0,0,0,0.03)" : "transparent",
                    }}
                  >
                            {stageLeads.map((lead, index) => (
                              <Draggable key={lead.id} draggableId={String(lead.id)} index={index}>
                                {(provided, snapshot) => (
                                  <Box
                                    ref={provided.innerRef}
                                    {...provided.draggableProps}
                                    {...provided.dragHandleProps}
                                    style={{
                                      ...provided.draggableProps.style,
                                      transform: snapshot.isDragging
                                        ? `${provided.draggableProps.style?.transform || ""} rotate(2deg)`.trim()
                                        : provided.draggableProps.style?.transform,
                                    }}
                                    sx={{
                                      opacity: snapshot.isDragging ? 0.85 : 1,
                                      transition: snapshot.isDragging ? "none" : "transform 0.15s ease",
                                    }}
                                  >
                                    <LeadCard lead={lead} onClick={openLead} />
                                  </Box>
                                )}
                              </Draggable>
                            ))}
                            {stageLeads.length === 0 && !snapshot.isDraggingOver ? (
                              <Box
                                sx={{
                                  py: 2,
                                  textAlign: "center",
                                  color: "text.secondary",
                                  fontSize: 11,
                                }}
                              >
                                No leads
                              </Box>
                            ) : null}
                            {provided.placeholder}
                          </Box>
                        )}
                      </Droppable>
                    </Box>
                  );
                })}
              </Box>
            </DragDropContext>
          ) : (
            <TableContainer
              component={Paper}
              sx={{
                backgroundColor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
                "& .MuiTableBody-root .MuiTableRow-root:hover": {
                  backgroundColor: (theme) =>
                    theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                },
                "& .MuiTableBody-root .MuiTableCell-root": { color: "text.primary" },
              }}
            >
              <Table size="small">
                <TableHead>
                <TableRow>
                  <TableCell
                    sx={{
                      backgroundColor: "transparent",
                      color: "text.secondary",
                      textTransform: "none",
                      letterSpacing: "0",
                      fontSize: "0.75rem",
                      fontWeight: 500,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      py: 1.2,
                    }}
                  >
                    Lead
                  </TableCell>
                  <TableCell
                    sx={{
                      backgroundColor: "transparent",
                      color: "text.secondary",
                      textTransform: "none",
                      letterSpacing: "0",
                      fontSize: "0.75rem",
                      fontWeight: 500,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      py: 1.2,
                    }}
                  >
                    Source
                  </TableCell>
                  <TableCell
                    sx={{
                      backgroundColor: "transparent",
                      color: "text.secondary",
                      textTransform: "none",
                      letterSpacing: "0",
                      fontSize: "0.75rem",
                      fontWeight: 500,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      py: 1.2,
                    }}
                  >
                    Interested In
                  </TableCell>
                  <TableCell
                    sx={{
                      backgroundColor: "transparent",
                      color: "text.secondary",
                      textTransform: "none",
                      letterSpacing: "0",
                      fontSize: "0.75rem",
                      fontWeight: 500,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      py: 1.2,
                    }}
                  >
                    Stage
                  </TableCell>
                  <TableCell
                    sx={{
                      backgroundColor: "transparent",
                      color: "text.secondary",
                      textTransform: "none",
                      letterSpacing: "0",
                      fontSize: "0.75rem",
                      fontWeight: 500,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      py: 1.2,
                    }}
                  >
                    Priority
                  </TableCell>
                  <TableCell
                    sx={{
                      backgroundColor: "transparent",
                      color: "text.secondary",
                      textTransform: "none",
                      letterSpacing: "0",
                      fontSize: "0.75rem",
                      fontWeight: 500,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      py: 1.2,
                    }}
                  >
                    Tour Date
                  </TableCell>
                  <TableCell
                    sx={{
                      backgroundColor: "transparent",
                      color: "text.secondary",
                      textTransform: "none",
                      letterSpacing: "0",
                      fontSize: "0.75rem",
                      fontWeight: 500,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      py: 1.2,
                    }}
                  >
                    Follow-up
                  </TableCell>
                  <TableCell
                    sx={{
                      backgroundColor: "transparent",
                      color: "text.secondary",
                      textTransform: "none",
                      letterSpacing: "0",
                      fontSize: "0.75rem",
                      fontWeight: 500,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      py: 1.2,
                    }}
                  >
                    Days
                  </TableCell>
                  <TableCell
                    sx={{
                      backgroundColor: "transparent",
                      color: "text.secondary",
                      textTransform: "none",
                      letterSpacing: "0",
                      fontSize: "0.75rem",
                      fontWeight: 500,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      py: 1.2,
                    }}
                  >
                    Actions
                  </TableCell>
                </TableRow>
                </TableHead>
                <TableBody>
                  {filtered.map((lead) => {
                    const initials = getLeadName(lead)
                      .split(" ")
                      .map((part) => part.charAt(0))
                      .join("")
                      .substring(0, 2)
                      .toUpperCase();
                    const propertyLabel = getLeadPropertyName(lead) || "General inquiry";
                    const unitLabel = getLeadUnitName(lead);
                    const isFollowUpOverdue = Boolean(lead.is_overdue);
                    return (
                  <TableRow
                    hover
                    key={lead.id}
                    sx={{
                      cursor: "pointer",
                      "& td": {
                        borderBottom: "1px solid",
                        borderColor: "divider",
                        fontSize: 13,
                        color: "text.primary",
                      },
                      "&:hover": {
                        backgroundColor: (theme) =>
                          theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                      },
                    }}
                    onClick={() => openLead(lead)}
                  >
                        <TableCell>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 1.2 }}>
                            <Avatar
                              sx={{ width: 34, height: 34, fontSize: 12, backgroundColor: ACCENT }}
                            >
                              {initials}
                            </Avatar>
                            <Box>
                              <Typography variant="body2" sx={{ fontWeight: 600, color: "text.primary" }}>
                                {getLeadName(lead)}
                              </Typography>
                              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                                {lead.email}
                              </Typography>
                            </Box>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={sourceLabel(lead.source || "other")}
                            size="small"
                            sx={{
                              backgroundColor: (theme) =>
                                theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                              color: "text.secondary",
                              border: "1px solid", borderColor: "divider",
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "text.primary" }}>
                            {propertyLabel}
                            {unitLabel ? ` · ${unitLabel}` : ""}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={toTitle(normalizeStage(lead.stage || "new"))}
                             sx={{
                               height: 20,
                               fontSize: "0.62rem",
                               fontWeight: 650,
                               backgroundColor:
                                 (STAGE_COLORS[normalizeStage(lead.stage || "new")] || "#94a3b8") + "12",
                               color: STAGE_COLORS[normalizeStage(lead.stage || "new")] || "#94a3b8",
                               border: "none",
                             }}
                          />
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                            <Box
                              sx={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                backgroundColor: getPriorityDotColor(lead.priority || "cold"),
                              }}
                            />
                            <Typography variant="body2" sx={{ color: "text.primary" }}>
                              {titleCase(lead.priority || "cold")}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "text.primary" }}>
                            {lead.tour_date ? formatDateTime(lead.tour_date) : "-"}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography
                            variant="body2"
                            sx={{
                              color: isFollowUpOverdue ? "#f87171" : "text.primary",
                              fontWeight: isFollowUpOverdue ? 600 : 400,
                            }}
                          >
                            {lead.next_follow_up ? formatDateTime(lead.next_follow_up) : "-"}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "text.primary" }}>
                            {lead.days_in_pipeline || 0}
                          </Typography>
                        </TableCell>
                        <TableCell onClick={(event) => event.stopPropagation()}>
                          <IconButton size="small" onClick={() => openLead(lead)} sx={{ color: "text.primary" }}>
                            <Visibility />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => openScheduleDialog(lead)}
                            sx={{ color: "#fbbf24" }}
                          >
                            <CalendarMonth />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={(event) => openMenu(event, lead)}
                            sx={{ color: "text.secondary" }}
                          >
                            <MoreVert />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </>
      )}

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={closeMenu}>
        <MenuItem
          onClick={() => {
            openLead(menuLead);
            closeMenu();
          }}
        >
          View
        </MenuItem>
        <MenuItem
          onClick={() => {
            openScheduleDialog(menuLead || {});
            closeMenu();
          }}
        >
          Schedule Tour
        </MenuItem>
        <MenuItem
          onClick={() => {
            openLostDialog(menuLead || {});
            closeMenu();
          }}
        >
          Mark Lost
        </MenuItem>
      </Menu>

      <Drawer
        anchor="right"
        open={Boolean(selectedLead)}
        onClose={closeLead}
        PaperProps={{
          sx: {
            width: { xs: "100%", md: "600px" },
            backgroundColor: "background.paper",
            color: "text.primary",
            borderLeft: "1px solid",
            borderColor: "divider",
          },
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
          {selectedLoading ? (
            <Box sx={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", p: 3 }}>
              <CircularProgress sx={{ color: ACCENT }} />
            </Box>
          ) : selectedLead ? (
            <>
              <Box sx={{ p: 3, borderBottom: "1px solid", borderColor: "divider" }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                  <Box sx={{ display: "flex", gap: 1.5 }}>
                    <Avatar
                      sx={{
                        width: 48,
                        height: 48,
                        backgroundColor: ACCENT,
                        fontWeight: 700,
                      }}
                    >
                      {getLeadName(selectedLead)
                        .split(" ")
                        .map((part) => part.charAt(0))
                        .join("")
                        .substring(0, 2)
                        .toUpperCase()}
                    </Avatar>
                    <Box>
                      <Typography variant="h5" sx={{ fontWeight: 700, lineHeight: 1.1, color: "text.primary" }}>
                        {getLeadName(selectedLead)}
                      </Typography>
                      <Box sx={{ display: "flex", gap: 1, mt: 1, alignItems: "center" }}>
                        <Chip
                          label={toTitle(normalizeStage(selectedLead?.stage || "new"))}
                          size="small"
                           sx={{
                             height: 20,
                             fontSize: "0.62rem",
                             fontWeight: 650,
                             backgroundColor:
                               (STAGE_COLORS[normalizeStage(selectedLead?.stage || "new")] || "#94a3b8") + "12",
                             color: STAGE_COLORS[normalizeStage(selectedLead?.stage || "new")] || "#94a3b8",
                             border: "none",
                           }}
                        />
                        <Chip
                          size="small"
                          label={titleCase(selectedLead?.priority || "cold")}
                          sx={{
                            height: 20,
                            fontSize: "0.65rem",
                            fontWeight: 700,
                            ...getPriorityColor(selectedLead?.priority || "cold"),
                          }}
                        />
                      </Box>
                    </Box>
                  </Box>
                  <IconButton size="small" onClick={closeLead} sx={{ color: "text.primary" }}>
                    <Close />
                  </IconButton>
                </Box>
                <Typography variant="body2" sx={{ color: "text.secondary", mt: 1.5 }}>
                  {selectedLead?.email || ""}
                </Typography>
                {selectedLead?.phone ? (
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    {selectedLead?.phone || ""}
                  </Typography>
                ) : null}
                <Chip
                  label={sourceLabel(selectedLead?.source || "other")}
                  size="small"
                  sx={{ mt: 1.5, backgroundColor: "action.hover", color: "text.primary" }}
                />

                <Box sx={{ mt: 2 }}>
                  {(() => {
                    const stepIndex = progressIndex(selectedLead || {});
                    return (
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        {PROGRESS_STEPS.map((step, index) => {
                          const reached = index <= stepIndex;
                          return (
                            <Box key={step.key} sx={{ display: "flex", alignItems: "center", minWidth: 0, flex: 1 }}>
                              <Box
                                sx={{
                                  width: 10,
                                  height: 10,
                                  borderRadius: "50%",
                                  backgroundColor: reached ? "#22c55e" : "divider",
                                }}
                              />
                              <Typography
                                variant="caption"
                                sx={{
                                  ml: 0.8,
                                  color: reached ? "text.primary" : "text.secondary",
                                  fontSize: "0.68rem",
                                  fontWeight: 700,
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {step.label}
                              </Typography>
                              {index < PROGRESS_STEPS.length - 1 ? (
                                <Divider
                                  sx={{
                                    flex: 1,
                                    ml: 0.7,
                                    borderColor: index < stepIndex ? "#22c55e" : "divider",
                                  }}
                                />
                              ) : null}
                            </Box>
                          );
                        })}
                      </Box>
                    );
                  })()}
                </Box>

                <Box sx={{ display: "flex", mt: 2, gap: 1, flexWrap: "wrap" }}>
                  <Paper sx={{ flex: 1, backgroundColor: "background.paper", border: "1px solid", borderColor: "divider", p: 1.2 }}>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      Days in Pipeline
                    </Typography>
                    <Typography variant="h6" sx={{ color: "text.primary" }}>
                      {selectedLead?.days_in_pipeline || 0}
                    </Typography>
                  </Paper>
                  <Paper sx={{ flex: 1, backgroundColor: "background.paper", border: "1px solid", borderColor: "divider", p: 1.2 }}>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      Interested In
                    </Typography>
                    <Typography variant="body2" sx={{ color: "text.primary", mt: 0.5 }}>
                      {getLeadPropertyName(selectedLead) || "General"}
                      {getLeadUnitName(selectedLead) ? ` · ${getLeadUnitName(selectedLead)}` : ""}
                    </Typography>
                  </Paper>
                  <Paper sx={{ flex: 1, backgroundColor: "background.paper", border: "1px solid", borderColor: "divider", p: 1.2 }}>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      Budget
                    </Typography>
                    <Typography variant="body2" sx={{ color: "text.primary", mt: 0.5 }}>
                      {selectedLead?.budget_min || selectedLead?.budget_max
                        ? `${currency(selectedLead?.budget_min || 0)} - ${currency(selectedLead?.budget_max || 0)}`
                        : "-"}
                    </Typography>
                  </Paper>
                  <Paper sx={{ flex: 1, backgroundColor: "background.paper", border: "1px solid", borderColor: "divider", p: 1.2 }}>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      Move-in
                    </Typography>
                    <Typography variant="body2" sx={{ color: "text.primary", mt: 0.5 }}>
                      {formatDate(selectedLead?.desired_move_in_date || selectedLead?.move_in_date || "")}
                    </Typography>
                  </Paper>
                </Box>
              </Box>

                <Box sx={{ display: "flex", px: 3, borderBottom: "1px solid", borderColor: "divider" }}>
                  {["Activity", "Details", "Conversion"].map((label, i) => (
                    <Box
                      key={label}
                      onClick={() => setActiveTab(i)}
                      sx={{
                        px: 1.75,
                        py: 1.1,
                        fontSize: "0.75rem",
                        fontWeight: activeTab === i ? 700 : 500,
                        color: activeTab === i ? "#4B4B5F" : "text.secondary",
                        borderBottom: "2px solid",
                        borderBottomColor: activeTab === i ? "#6B6B80" : "transparent",
                        cursor: "pointer",
                        mb: "-1px",
                        transition: "all 0.12s",
                        userSelect: "none",
                      }}
                    >
                      {label}
                    </Box>
                  ))}
                </Box>
              <Box sx={{ flex: 1, overflowY: "auto", px: 3, py: 1.5 }}>
                <TabPanel value={activeTab} index={0}>
                  <Box sx={{ display: "flex", gap: 1, mb: 1.5, flexWrap: "wrap" }}>
                    <Button
                      size="small"
                      onClick={() => setActivityMode("note")}
                      variant={activityMode === "note" ? "contained" : "outlined"}
                      sx={{
                        textTransform: "none",
                        fontWeight: 600,
                        fontSize: "0.78rem",
                        borderColor: activityMode === "note" ? "transparent" : "divider",
                        color: activityMode === "note" ? "#fff" : "text.primary",
                        bgcolor: activityMode === "note" ? "#111118" : "transparent",
                        "&:hover": { bgcolor: activityMode === "note" ? "#2a2a35" : "action.hover" },
                      }}
                    >
                      Add Note
                    </Button>
                    <Button
                      size="small"
                      onClick={() => setActivityMode("call")}
                      variant={activityMode === "call" ? "contained" : "outlined"}
                      sx={{
                        textTransform: "none",
                        fontWeight: 600,
                        fontSize: "0.78rem",
                        borderColor: activityMode === "call" ? "transparent" : "divider",
                        color: activityMode === "call" ? "#fff" : "text.primary",
                        bgcolor: activityMode === "call" ? "#111118" : "transparent",
                        "&:hover": { bgcolor: activityMode === "call" ? "#2a2a35" : "action.hover" },
                      }}
                    >
                      Log Call
                    </Button>
                    <Button
                      size="small"
                      onClick={() => setActivityMode("email")}
                      variant={activityMode === "email" ? "contained" : "outlined"}
                      startIcon={activityMode === "email" ? null : <SendRounded sx={{ fontSize: 14 }} />}
                      sx={{
                        textTransform: "none",
                        fontWeight: 600,
                        fontSize: "0.78rem",
                        borderColor: activityMode === "email" ? "transparent" : "#111118",
                        color: activityMode === "email" ? "#fff" : "#111118",
                        bgcolor: activityMode === "email" ? "#111118" : "transparent",
                        "&:hover": { bgcolor: activityMode === "email" ? "#2a2a35" : "rgba(17,17,24,0.04)" },
                      }}
                    >
                      Send Email
                    </Button>
                  </Box>

                  {activityMode ? (
                    <Paper
                      elevation={0}
                      sx={{
                        p: 2,
                        mb: 2,
                        bgcolor: "background.paper",
                        border: 1,
                        borderColor: activityMode === "email" ? "rgba(17,17,24,0.2)" : "divider",
                        borderRadius: 2,
                      }}
                    >
                      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1.5 }}>
                        <Typography sx={{ fontSize: "0.82rem", fontWeight: 700, color: "text.primary" }}>
                          {activityMode === "note"
                            ? "Add Note"
                            : activityMode === "call"
                              ? "Log Call"
                              : "Compose Email"}
                        </Typography>
                        {activityMode === "email" && selectedLead?.email && (
                          <Typography sx={{ fontSize: "0.72rem", color: "text.disabled" }}>
                            To: {selectedLead.email}
                          </Typography>
                        )}
                      </Box>

                      {activityMode === "email" && !selectedLead?.email && (
                        <Alert severity="warning" sx={{ mb: 1.5, fontSize: "0.78rem" }}>
                          This lead has no email address. Add one in the Details tab first.
                        </Alert>
                      )}

                      {activityMode === "email" && (
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="Subject"
                          value={activitySubject}
                          onChange={(event) => setActivitySubject(event.target.value)}
                          sx={{ mb: 1.2 }}
                          InputProps={{
                            sx: { fontSize: "0.85rem" },
                          }}
                        />
                      )}

                      <TextField
                        fullWidth
                        multiline
                        minRows={activityMode === "email" ? 6 : 3}
                        placeholder={
                          activityMode === "email"
                            ? "Write your email message..."
                            : activityMode === "call"
                              ? "Summarize the call..."
                              : "Write a note..."
                        }
                        value={activityBody}
                        onChange={(event) => setActivityBody(event.target.value)}
                        sx={{
                          mb: 1.5,
                          "& .MuiInputBase-root": { fontSize: "0.85rem" },
                        }}
                      />

                      <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
                        <Button
                          size="small"
                          onClick={() => {
                            setActivityMode("");
                            setActivityBody("");
                            setActivitySubject("");
                          }}
                          sx={{ color: "text.secondary", textTransform: "none", fontSize: "0.78rem" }}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="small"
                          variant="contained"
                          onClick={activityMode === "email" ? submitEmail : submitActivity}
                          disabled={
                            actionLoading === `activity-${selectedLead?.id || ""}` ||
                            actionLoading === `email-${selectedLead?.id || ""}` ||
                            (!activityBody.trim() && !activitySubject.trim()) ||
                            (activityMode === "email" && !selectedLead?.email)
                          }
                          startIcon={activityMode === "email" ? <SendRounded sx={{ fontSize: 14 }} /> : null}
                      sx={{
                            bgcolor: "#111118",
                            textTransform: "none",
                            fontWeight: 600,
                            fontSize: "0.78rem",
                            "&:hover": { bgcolor: "#2a2a35" },
                          }}
                        >
                          {activityMode === "email"
                            ? (actionLoading === `email-${selectedLead?.id || ""}` ? "Sending..." : "Send Email")
                            : "Save"}
                        </Button>
                      </Box>
                    </Paper>
                  ) : null}

                  <Box sx={{ display: "flex", flexDirection: "column", gap: 0 }}>
                    {timelineEntries.map((activity, index) => {
                      const type = normalize(activity.type || activity.activity_type || "note");
                      const isEmail = type === "email" || type === "email_sent";
                      const isCall = type === "call" || type === "phone_call";
                      const isTour = type.includes("tour");
                      const isStageChange = type === "stage_change";

                      const dotColor = isEmail
                        ? "#3b82f6"
                        : isCall
                          ? "#22c55e"
                          : isTour
                            ? "#f59e0b"
                            : isStageChange
                              ? "#8b5cf6"
                              : "#94a3b8";

                      const typeLabel = isEmail
                        ? "Email Sent"
                        : isCall
                          ? "Phone Call"
                          : isTour
                            ? "Tour"
                            : isStageChange
                              ? "Stage Changed"
                              : type === "note"
                                ? "Note"
                                : titleCase(type.replace(/_/g, " "));

                      const expanded = Boolean(activityExpanded[activity.id]);

                      return (
                        <Box key={activity.id} sx={{ display: "flex", gap: 1.8 }}>
                          <Box
                            sx={{
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              width: 20,
                              flexShrink: 0,
                            }}
                          >
                            <Box
                              sx={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                bgcolor: dotColor,
                                mt: 0.7,
                                flexShrink: 0,
                                zIndex: 2,
                              }}
                            />
                            {index < timelineEntries.length - 1 ? (
                              <Box sx={{ width: 1.5, flex: 1, bgcolor: "divider", mt: 0.3, mb: 0 }} />
                            ) : null}
                          </Box>
                          <Box sx={{ flex: 1, pb: 2, minWidth: 0 }}>
                            <Box
                              sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.3 }}
                            >
                              <Box sx={{ display: "flex", alignItems: "center", gap: 0.8 }}>
                                <Chip
                                  label={typeLabel}
                                  size="small"
                                  sx={{
                                    height: 20,
                                    fontSize: "0.62rem",
                                    fontWeight: 700,
                                    bgcolor: `${dotColor}14`,
                                    color: dotColor,
                                    textTransform: "uppercase",
                                    letterSpacing: "0.03em",
                                  }}
                                />
                                {activity.created_by_name && (
                                  <Typography sx={{ fontSize: "0.72rem", color: "text.secondary", fontWeight: 500 }}>
                                    {activity.created_by_name}
                                  </Typography>
                                )}
                              </Box>
                              <Typography sx={{ fontSize: "0.68rem", color: "text.disabled", fontVariantNumeric: "tabular-nums" }}>
                                {formatRelative(activity.timestamp)}
                              </Typography>
                            </Box>

                            {activity.description && (
                              <Typography sx={{ fontSize: "0.8rem", color: "text.primary", lineHeight: 1.5, mt: 0.3 }}>
                                {activity.description}
                              </Typography>
                            )}

                            {isEmail && (activity.subject || activity.body) && (
                              <Box
                                sx={{
                                  mt: 0.8,
                                  p: 1.2,
                                  borderRadius: 1.5,
                                  border: 1,
                                  borderColor: "divider",
                                  bgcolor: (theme) => (theme.palette.mode === "dark" ? "rgba(255,255,255,0.02)" : "rgba(59,130,246,0.03)"),
                                }}
                              >
                                {activity.subject && (
                                  <Typography sx={{ fontSize: "0.75rem", fontWeight: 600, color: "text.primary", mb: 0.3 }}>
                                    {activity.subject}
                                  </Typography>
                                )}
                                {activity.body && (
                                  <>
                                    <Typography
                                      sx={{
                                        fontSize: "0.75rem",
                                        color: "text.secondary",
                                        lineHeight: 1.5,
                                        ...(expanded
                                          ? {}
                                          : {
                                            display: "-webkit-box",
                                            WebkitLineClamp: 2,
                                            WebkitBoxOrient: "vertical",
                                            overflow: "hidden",
                                          }),
                                      }}
                                    >
                                      {activity.body}
                                    </Typography>
                                    {activity.body.length > 120 && (
                                      <Button
                                        size="small"
                                        onClick={() =>
                                          setActivityExpanded((current) => ({
                                            ...current,
                                            [activity.id]: !current[activity.id],
                                          }))
                                        }
                                        sx={{ mt: 0.3, p: 0, minWidth: 0, textTransform: "none", color: "#3b82f6", fontSize: "0.7rem" }}
                                      >
                                        {expanded ? "Show less" : "Show more"}
                                      </Button>
                                    )}
                                  </>
                                )}
                              </Box>
                            )}
                          </Box>
                        </Box>
                      );
                    })}
                    {timelineEntries.length === 0 && (
                      <Box sx={{ textAlign: "center", py: 3 }}>
                        <Typography sx={{ color: "text.disabled", fontSize: "0.82rem" }}>
                          No activity yet.
                        </Typography>
                        <Typography sx={{ color: "text.disabled", fontSize: "0.72rem", mt: 0.5 }}>
                          Add a note, log a call, or send an email to get started.
                        </Typography>
                      </Box>
                    )}
                  </Box>
                </TabPanel>

                <TabPanel value={activeTab} index={1}>
                  <Stack spacing={1.5}>
                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <Typography variant="h6" sx={{ color: "text.primary" }}>
                        Contact
                      </Typography>
                      {!isEditingLead ? (
                        <Button
                          size="small"
                          startIcon={<Edit />}
                          onClick={() => setIsEditingLead(true)}
                          sx={{ textTransform: "none", color: ACCENT }}
                        >
                          Edit
                        </Button>
                      ) : (
                        <Box sx={{ display: "flex", gap: 1 }}>
                          <Button
                            size="small"
                            onClick={() => setIsEditingLead(false)}
                            sx={{ color: "text.secondary", textTransform: "none" }}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="small"
                            variant="contained"
                            onClick={saveLead}
                            disabled={leadSaving}
                            startIcon={<Save />}
                            sx={{ backgroundColor: ACCENT, textTransform: "none" }}
                          >
                            Save
                          </Button>
                        </Box>
                      )}
                    </Box>
                    {isEditingLead ? (
                      <>
                        <Box sx={{ display: "flex", gap: 1.5 }}>
                          <TextField
                            size="small"
                            label="First Name"
                            value={leadForm.first_name || ""}
                            onChange={(event) => setLeadForm((current) => ({ ...current, first_name: event.target.value }))}
                          />
                          <TextField
                            size="small"
                            label="Last Name"
                            value={leadForm.last_name || ""}
                            onChange={(event) => setLeadForm((current) => ({ ...current, last_name: event.target.value }))}
                          />
                        </Box>
                        <TextField
                          size="small"
                          label="Email"
                          value={leadForm.email || ""}
                          onChange={(event) => setLeadForm((current) => ({ ...current, email: event.target.value }))}
                        />
                        <TextField
                          size="small"
                          label="Phone"
                          value={leadForm.phone || ""}
                          onChange={(event) => setLeadForm((current) => ({ ...current, phone: event.target.value }))}
                        />
                        <Typography variant="h6" sx={{ color: "text.primary", mt: 1.5 }}>
                          Interest
                        </Typography>
                        <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
                          <FormControl fullWidth size="small">
                            <Select
                              value={leadForm.property}
                              onChange={(event) =>
                                setLeadForm((current) => ({ ...current, property: event.target.value, unit: "" }))
                              }
                              displayEmpty
                            >
                              <MenuItem value="">No property</MenuItem>
                              {properties.map((property) => (
                                <MenuItem key={property.id} value={toId(property.id)}>
                                  {property.name}
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                          <FormControl fullWidth size="small">
                            <Select
                              value={leadForm.unit}
                              onChange={(event) => setLeadForm((current) => ({ ...current, unit: event.target.value }))}
                              displayEmpty
                              disabled={!leadForm.property}
                            >
                              <MenuItem value="">No unit</MenuItem>
                              {detailUnits.map((unit) => (
                                <MenuItem key={unit.id} value={toId(unit.id)}>
                                  Unit {unit.unit_number}
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                          <TextField
                            size="small"
                            type="number"
                            label="Bedrooms Needed"
                            value={leadForm.bedrooms_needed || ""}
                            onChange={(event) => setLeadForm((current) => ({ ...current, bedrooms_needed: event.target.value }))}
                          />
                          <TextField
                            size="small"
                            type="number"
                            label="Budget Min"
                            value={leadForm.budget_min || ""}
                            onChange={(event) => setLeadForm((current) => ({ ...current, budget_min: event.target.value }))}
                          />
                          <TextField
                            size="small"
                            type="number"
                            label="Budget Max"
                            value={leadForm.budget_max || ""}
                            onChange={(event) => setLeadForm((current) => ({ ...current, budget_max: event.target.value }))}
                          />
                          <TextField
                            size="small"
                            label="Desired Move-in"
                            type="date"
                            value={leadForm.desired_move_in_date || ""}
                            onChange={(event) =>
                              setLeadForm((current) => ({ ...current, desired_move_in_date: event.target.value }))
                            }
                            InputLabelProps={{ shrink: true }}
                          />
                          <TextField
                            size="small"
                            label="Next Follow-up"
                            type="datetime-local"
                            value={leadForm.next_follow_up || ""}
                            onChange={(event) =>
                              setLeadForm((current) => ({ ...current, next_follow_up: event.target.value }))
                            }
                            InputLabelProps={{ shrink: true }}
                          />
                        </Box>
                        <Typography variant="h6" sx={{ color: "text.primary", mt: 1.5 }}>
                          Pipeline
                        </Typography>
                        <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
                          <FormControl fullWidth size="small">
                            <Select
                              value={leadForm.source || "listing"}
                              onChange={(event) => setLeadForm((current) => ({ ...current, source: event.target.value }))}
                            >
                              {DEFAULT_SOURCES.map((source) => (
                                <MenuItem key={source} value={source}>
                                  {sourceLabel(source)}
                                </MenuItem>
                              ))}
                              <MenuItem value="website">Website</MenuItem>
                              <MenuItem value="social">Social</MenuItem>
                              <MenuItem value="other">Other</MenuItem>
                            </Select>
                          </FormControl>
                          <FormControl fullWidth size="small">
                            <Select
                              value={leadForm.stage || "new"}
                              onChange={(event) => setLeadForm((current) => ({ ...current, stage: event.target.value }))}
                            >
                              {PIPELINE_STAGES.map((step) => (
                                <MenuItem key={step.key} value={step.key}>
                                  {step.label}
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                          <FormControl fullWidth size="small">
                            <Select
                              value={leadForm.priority || "cold"}
                              onChange={(event) => setLeadForm((current) => ({ ...current, priority: event.target.value }))}
                            >
                              <MenuItem value="hot">Hot</MenuItem>
                              <MenuItem value="warm">Warm</MenuItem>
                              <MenuItem value="cold">Cold</MenuItem>
                            </Select>
                          </FormControl>
                          <TextField
                            size="small"
                            label="Assigned To"
                            value={leadForm.assigned_to || ""}
                            onChange={(event) => setLeadForm((current) => ({ ...current, assigned_to: event.target.value }))}
                          />
                        </Box>
                        <TextField
                          size="small"
                          label="Notes"
                          multiline
                          minRows={2}
                          value={leadForm.notes || ""}
                          onChange={(event) => setLeadForm((current) => ({ ...current, notes: event.target.value }))}
                        />
                        {normalize(leadForm.stage) === "lost" ? (
                          <TextField
                            size="small"
                            label="Lost Reason"
                            value={leadForm.lost_reason || ""}
                            onChange={(event) => setLeadForm((current) => ({ ...current, lost_reason: event.target.value }))}
                          />
                        ) : null}
                      </>
                    ) : (
                      <>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          {selectedLead?.email || ""}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          {selectedLead?.phone || "No phone"}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary", mt: 1 }}>
                          Source: {sourceLabel(selectedLead?.source || "other")}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Property: {getLeadPropertyName(selectedLead) || "General"}{" "}
                          {getLeadUnitName(selectedLead) ? ` · ${getLeadUnitName(selectedLead)}` : ""}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Bedrooms needed: {selectedLead?.bedrooms_needed || "-"}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Budget: {selectedLead?.budget_min || selectedLead?.budget_max
                            ? `${currency(selectedLead?.budget_min || 0)} - ${currency(selectedLead?.budget_max || 0)}`
                            : "Not set"}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Move-in: {formatDate(selectedLead?.desired_move_in_date || selectedLead?.move_in_date || "")}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Stage: {toTitle(normalizeStage(selectedLead?.stage || "new"))}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Notes: {selectedLead?.notes || "-"}
                        </Typography>
                        {selectedLead?.lost_reason ? (
                          <Typography variant="body2" sx={{ color: "text.secondary" }}>
                            Lost reason: {selectedLead?.lost_reason || ""}
                          </Typography>
                        ) : null}
                      </>
                    )}
                  </Stack>
                </TabPanel>

                <TabPanel value={activeTab} index={2}>
                  <Box sx={{ mt: 1, display: "flex", flexDirection: "column", gap: 1.5 }}>
                    {canConvert ? (
                      <Button
                        variant="contained"
                        onClick={() =>
                          runAction(
                            "convert-inline",
                            () => convertLeadToApplication(selectedLead?.id),
                            "Lead converted to applicant."
                          )
                        }
                        sx={{ alignSelf: "flex-start", backgroundColor: ACCENT, textTransform: "none" }}
                      >
                        Convert to Applicant
                      </Button>
                    ) : null}
                    <Alert severity="info" sx={{ backgroundColor: (theme) => theme.palette.mode === "dark" ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.02)", color: "text.primary" }}>
                      This will mark the lead as &apos;Applied&apos;. Create the full application from the Applications page.
                    </Alert>
                    {getApplicationRef(selectedLead)?.id ? (
                    <Button
                      variant="outlined"
                      component={Link}
                        to={`/applications?highlight=${getApplicationRef(selectedLead).id}`}
                      sx={{ alignSelf: "flex-start", borderColor: ACCENT, color: ACCENT, textTransform: "none" }}
                    >
                        View Application
                      </Button>
                    ) : null}
                    {getTenantRef(selectedLead)?.id ? (
                      <Button
                        variant="outlined"
                        component={Link}
                        to={`/tenants/${getTenantRef(selectedLead).id}`}
                        sx={{
                          alignSelf: "flex-start",
                          borderColor: "divider",
                          color: "text.primary",
                          textTransform: "none",
                        }}
                      >
                        View Tenant
                      </Button>
                    ) : null}

                    <Typography variant="subtitle2" sx={{ color: "text.secondary", mt: 1 }}>
                      Conversion timeline
                    </Typography>
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                      {conversionHistory.map((entry) => (
                        <Box key={`${entry.label}-${entry.date}`} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                          <CheckCircle sx={{ fontSize: 14, color: "#22c55e" }} />
                          <Typography variant="body2" sx={{ color: "text.primary" }}>
                            {entry.label}
                          </Typography>
                          <Typography variant="caption" sx={{ color: "text.secondary" }}>
                            {formatDateTime(entry.date)}
                          </Typography>
                        </Box>
                      ))}
                    </Box>
                  </Box>
                </TabPanel>
              </Box>

              <Box
                sx={{
                  mt: "auto",
                  px: 2.5,
                  py: 2,
                  borderTop: "1px solid",
                  borderColor: "divider",
                  display: "flex",
                  gap: 1,
                  alignItems: "center",
                  flexWrap: "wrap",
                }}
              >
                {footerActions.map((action) => (
                  <Button
                    key={action.key}
                    size="small"
                    variant={action.variant || "contained"}
                    onClick={action.onClick}
                    disabled={actionLoading === action.key}
                    sx={{
                      textTransform: "none",
                      ...(action.sx || {}),
                    }}
                  >
                    {action.label}
                  </Button>
                ))}
              </Box>
            </>
          ) : null}
        </Box>
      </Drawer>
      <Dialog open={openAdd} onClose={closeAddLead} fullWidth maxWidth="sm">
        <DialogTitle sx={{ color: "text.primary" }}>Add Lead</DialogTitle>
        <DialogContent sx={{ bgcolor: "background.paper", color: "text.primary" }}>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
              <TextField
                size="small"
                label="First Name"
                value={addForm.first_name}
                onChange={(event) => setAddForm((current) => ({ ...current, first_name: event.target.value }))}
              />
              <TextField
                size="small"
                label="Last Name"
                value={addForm.last_name}
                onChange={(event) => setAddForm((current) => ({ ...current, last_name: event.target.value }))}
              />
            </Box>
            <TextField
              size="small"
              label="Email"
              value={addForm.email}
              onChange={(event) => setAddForm((current) => ({ ...current, email: event.target.value }))}
            />
            <TextField
              size="small"
              label="Phone"
              value={addForm.phone}
              onChange={(event) => setAddForm((current) => ({ ...current, phone: event.target.value }))}
            />
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
              <FormControl size="small" fullWidth>
                <Select
                  value={addForm.source}
                  onChange={(event) => setAddForm((current) => ({ ...current, source: event.target.value }))}
                >
                  {sourceFilterOptions.slice(1).map((source) => (
                    <MenuItem key={source.value} value={source.value}>
                      {source.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" fullWidth>
                <Select
                  value={addForm.priority}
                  onChange={(event) => setAddForm((current) => ({ ...current, priority: event.target.value }))}
                >
                  <MenuItem value="hot">Hot</MenuItem>
                  <MenuItem value="warm">Warm</MenuItem>
                  <MenuItem value="cold">Cold</MenuItem>
                </Select>
              </FormControl>
            </Box>
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
              <FormControl size="small" fullWidth>
                <Select
                  value={addForm.property}
                  onChange={(event) =>
                    setAddForm((current) => ({
                      ...current,
                      property: event.target.value,
                      unit: "",
                    }))
                  }
                  displayEmpty
                >
                  <MenuItem value="">No Property</MenuItem>
                  {properties.map((property) => (
                    <MenuItem key={property.id} value={toId(property.id)}>
                      {property.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" fullWidth>
                <Select
                  value={addForm.unit}
                  onChange={(event) => setAddForm((current) => ({ ...current, unit: event.target.value }))}
                  displayEmpty
                  disabled={!addForm.property}
                >
                  <MenuItem value="">No Unit</MenuItem>
                  {addUnits.map((unit) => (
                    <MenuItem key={unit.id} value={toId(unit.id)}>
                      Unit {unit.unit_number}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 1.5 }}>
              <TextField
                size="small"
                label="Desired Move-in"
                type="date"
                value={addForm.desired_move_in_date}
                onChange={(event) => setAddForm((current) => ({ ...current, desired_move_in_date: event.target.value }))}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                size="small"
                type="number"
                label="Bedrooms Needed"
                value={addForm.bedrooms_needed}
                onChange={(event) => setAddForm((current) => ({ ...current, bedrooms_needed: event.target.value }))}
              />
              <TextField
                size="small"
                type="number"
                label="Budget Min"
                value={addForm.budget_min}
                onChange={(event) => setAddForm((current) => ({ ...current, budget_min: event.target.value }))}
              />
            </Box>
            <TextField
              size="small"
              type="number"
              label="Budget Max"
              value={addForm.budget_max}
              onChange={(event) => setAddForm((current) => ({ ...current, budget_max: event.target.value }))}
            />
            <TextField
              size="small"
              multiline
              minRows={2}
              label="Notes"
              value={addForm.notes}
              onChange={(event) => setAddForm((current) => ({ ...current, notes: event.target.value }))}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ backgroundColor: "background.paper" }}>
          <Button onClick={closeAddLead} sx={{ textTransform: "none", color: "text.secondary" }}>
            Cancel
          </Button>
          <Button
            onClick={submitAddLead}
            variant="contained"
            sx={{ backgroundColor: ACCENT, textTransform: "none" }}
            disabled={inFlight}
          >
            Add Lead
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={openSchedule} onClose={closeScheduleDialog} fullWidth maxWidth="sm">
        <DialogTitle sx={{ color: "text.primary" }}>Schedule Tour</DialogTitle>
        <DialogContent sx={{ bgcolor: "background.paper", color: "text.primary" }}>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <TextField
              type="datetime-local"
              size="small"
              label="Tour Date"
              value={scheduleForm.tourDate}
              onChange={(event) => setScheduleForm((current) => ({ ...current, tourDate: event.target.value }))}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              size="small"
              multiline
              minRows={3}
              label="Notes"
              value={scheduleForm.notes}
              onChange={(event) => setScheduleForm((current) => ({ ...current, notes: event.target.value }))}
            />
            <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
              <FormControl size="small" fullWidth>
                <Select
                  value={scheduleForm.propertyId}
                  onChange={(event) =>
                    setScheduleForm((current) => ({ ...current, propertyId: event.target.value, unitId: "" }))
                  }
                  displayEmpty
                >
                  <MenuItem value="">No Property</MenuItem>
                  {properties.map((property) => (
                    <MenuItem key={property.id} value={toId(property.id)}>
                      {property.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" fullWidth>
                <Select
                  value={scheduleForm.unitId}
                  onChange={(event) => setScheduleForm((current) => ({ ...current, unitId: event.target.value }))}
                  displayEmpty
                  disabled={!scheduleForm.propertyId}
                >
                  <MenuItem value="">No Unit</MenuItem>
                  {scheduleUnits.map((unit) => (
                    <MenuItem key={unit.id} value={toId(unit.id)}>
                      Unit {unit.unit_number}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ backgroundColor: "background.paper" }}>
          <Button onClick={closeScheduleDialog} sx={{ textTransform: "none", color: "text.secondary" }}>
            Cancel
          </Button>
          <Button
            onClick={submitScheduleTour}
            variant="contained"
            sx={{ backgroundColor: ACCENT, textTransform: "none" }}
            disabled={inFlight}
          >
            Schedule
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={openLost} onClose={closeLostDialog} fullWidth maxWidth="sm">
        <DialogTitle sx={{ color: "text.primary" }}>Mark Lead Lost</DialogTitle>
        <DialogContent sx={{ bgcolor: "background.paper", color: "text.primary" }}>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <FormControl size="small" fullWidth>
              <Select
                value={lostForm.reason}
                onChange={(event) => setLostForm((current) => ({ ...current, reason: event.target.value }))}
                displayEmpty
              >
                <MenuItem value="">Select reason</MenuItem>
                {REASONS.map((reason) => (
                  <MenuItem key={reason} value={reason}>
                    {reason}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              multiline
              minRows={3}
              label="Notes"
              value={lostForm.notes}
              onChange={(event) => setLostForm((current) => ({ ...current, notes: event.target.value }))}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ backgroundColor: "background.paper" }}>
          <Button onClick={closeLostDialog} sx={{ textTransform: "none", color: "text.secondary" }}>
            Cancel
          </Button>
          <Button
            onClick={submitLost}
            variant="contained"
            sx={{ backgroundColor: "#ef4444", textTransform: "none" }}
            disabled={inFlight || !lostForm.reason}
          >
            Mark Lost
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={2200}
        onClose={closeSnackbar}
        message={snackbar.message}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        sx={{
          "& .MuiSnackbarContent-root": {
            backgroundColor: snackbar.severity === "error" ? "#7f1d1d" : "#14532d",
          },
        }}
      />
    </Box>
  );
}

export default Leads;




