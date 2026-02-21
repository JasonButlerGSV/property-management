import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Menu,
  Paper,
  Select,
  Snackbar,
  Stack,
  SvgIcon,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import MoreVert from "@mui/icons-material/MoreVert";
import RefreshIcon from "@mui/icons-material/Refresh";
import Search from "@mui/icons-material/Search";
import Visibility from "@mui/icons-material/Visibility";
import WarningAmber from "@mui/icons-material/WarningAmber";
import {
  createWorkOrder,
  deleteWorkOrder,
  getMaintenanceRequests,
  getVendors,
  getWorkOrderSummary,
  getFSWorkOrders,
  updateWorkOrder,
} from "../../services/api";
import { useUser } from "../../services/userContext";

const statusOptions = [
  { value: "", label: "All" },
  { value: "assigned", label: "Assigned" },
  { value: "accepted", label: "Accepted" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
  { value: "rejected", label: "Rejected" },
];

const priorityOptions = [
  { value: "", label: "All" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "emergency", label: "Emergency" },
];

const parseList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const toInputDateTime = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 16);
};

const toPayloadDate = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString();
};

const toMoney = (value, fallback = 0) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback.toFixed(2);
  return number.toFixed(2);
};

const normalizeMoneyInput = (value) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return NaN;
  return parsed;
};

const asId = (value) => (typeof value === "object" && value && value !== null ? value.id : value);

const chipStyleByPriority = {
  emergency: { backgroundColor: "rgba(239,68,68,0.2)", color: "#f87171" },
  high: { backgroundColor: "rgba(251,146,60,0.2)", color: "#fdba74" },
  medium: { backgroundColor: "rgba(250,204,21,0.2)", color: "#fde047" },
  low: { backgroundColor: "rgba(148,163,184,0.2)", color: "#cbd5e1" },
};

const chipStyleByStatus = {
  assigned: { backgroundColor: "rgba(251,191,36,0.2)", color: "#fcd34d" },
  accepted: { backgroundColor: "rgba(147,197,253,0.2)", color: "#93c5fd" },
  in_progress: { backgroundColor: "rgba(56,189,248,0.2)", color: "#7dd3fc" },
  completed: { backgroundColor: "rgba(16,185,129,0.2)", color: "#6ee7b7" },
  rejected: { backgroundColor: "rgba(248,113,113,0.2)", color: "#fca5a5" },
};

const summaryFallback = {
  total_work_orders: 0,
  assigned: 0,
  in_progress: 0,
  completed_this_month: 0,
  total_cost_this_month: 0,
};

const baseForm = {
  maintenance_request: "",
  vendor: "",
  title: "",
  description: "",
  priority: "medium",
  scheduled_date: "",
  estimated_cost: "",
  status: "assigned",
  actual_cost: "",
  vendor_notes: "",
  landlord_notes: "",
};

const dateRangeOptions = [
  { value: "all_time", label: "All Time" },
  { value: "this_week", label: "This Week" },
  { value: "this_month", label: "This Month" },
];

const normalizeStatus = (status) => String(status || "").toLowerCase();

const toDisplayStatus = (status) => {
  const normalized = normalizeStatus(status);
  const map = {
    assigned: "Assigned",
    accepted: "Accepted",
    in_progress: "In Progress",
    completed: "Completed",
    rejected: "Rejected",
  };
  return map[normalized] || "Assigned";
};

const toDisplayPriority = (priority) =>
  String(priority || "low")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

const formatMoney = (value) => `$${toMoney(value, 0)}`;

const normalizeDate = (value) => {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatScheduledDate = (value) => {
  const parsed = normalizeDate(value);
  if (!parsed) return "Unscheduled";
  const now = new Date();
  const targetDay = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((targetDay - today) / (24 * 60 * 60 * 1000));

  if (diffDays === 0) {
    return `Today ${new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
    }).format(parsed)}`;
  }

  if (diffDays === -1) return "Yesterday";

  if (Math.abs(diffDays) <= 7) {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
    }).format(parsed);
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: parsed.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(parsed);
};

const getDateRangeBounds = (range) => {
  if (range === "all_time") return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (range === "this_week") {
    const start = new Date(today);
    const weekday = today.getDay();
    start.setDate(today.getDate() - ((weekday + 6) % 7));
    const end = new Date(start);
    end.setDate(start.getDate() + 7);
    return { start, end };
  }

  if (range === "this_month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return { start, end };
  }

  return null;
};

const isInDateRange = (value, range) => {
  const bounds = getDateRangeBounds(range);
  if (!bounds) return true;
  const parsed = normalizeDate(value);
  if (!parsed) return false;
  return parsed >= bounds.start && parsed < bounds.end;
};

const getTechnicianName = (job) => String(job.assigned_to_name || job.vendor_name || "").trim();

const getTechnicianInitials = (name) =>
  name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase())
    .filter(Boolean)
    .slice(0, 2)
    .join("");

const getJobType = (job) => String(job.job_type || job.service_type || job.type || "").trim();

const getJobTypeChipLabel = (job) => {
  const label = getJobType(job).replace(/_/g, " ").replace(/-/g, " ").trim();
  return label ? label.replace(/\b\w/g, (char) => char.toUpperCase()) : "";
};

const getCustomerName = (job) =>
  String(
    job.customer_name ||
      (job.customer && (job.customer.full_name || job.customer.name)) ||
      job.customer_name ||
      "—",
  ).trim();

const getCustomerLocation = (job) => {
  const city = String(job.job_city || job.city || job.job_address_city || "").trim();
  const state = String(job.job_state || job.state || job.job_address_state || "").trim();
  if (!city && !state) return "";
  return [city, state].filter(Boolean).join(", ");
};

const getCustomerAddress = (job) =>
  String(
    [
      job.job_address,
      job.job_address_line1,
      job.job_address_line2,
      job.job_city || job.city,
      job.job_state || job.state,
      job.job_zip_code || job.zip_code,
    ]
      .filter(Boolean)
      .join(", "),
  ).trim();

const getCostDisplay = (job) => {
  const estimated = Number(job.estimated_cost);
  const actual = Number(job.actual_cost);
  const estValue = Number.isFinite(estimated) ? estimated : 0;
  const hasActual = Number.isFinite(actual) && actual > 0;

  if (!hasActual || estValue === actual) {
    return ` ${formatMoney(estValue)}`.trim();
  }

  return `Est: ${formatMoney(estValue)} → Actual: ${formatMoney(actual)}`;
};

const getSortableCost = (job) => {
  const estimated = Number(job.estimated_cost);
  const actual = Number(job.actual_cost);
  if (Number.isFinite(actual) && actual > 0) return actual;
  return Number.isFinite(estimated) ? estimated : 0;
};

const getPrimaryAction = (status) => ({
  assigned: { label: "Start", value: "in_progress" },
  accepted: { label: "Start", value: "in_progress" },
  in_progress: { label: "Complete", value: "completed" },
}[normalizeStatus(status)] || null);

const getOverflowActions = (status) =>
  ({
    assigned: [
      { label: "Accept", value: "accepted" },
      { label: "Reject", value: "rejected" },
      { label: "Complete", value: "completed" },
    ],
    accepted: [
      { label: "Complete", value: "completed" },
      { label: "Reject", value: "rejected" },
    ],
    in_progress: [{ label: "Reject", value: "rejected" }],
  }[normalizeStatus(status)] || []);

const statusSortOrder = {
  assigned: 0,
  accepted: 1,
  in_progress: 2,
  completed: 3,
  rejected: 4,
};

const LucideBriefcase = (props) => (
  <SvgIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}>
    <path d="M2 7h20" />
    <path d="M4 7v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7" />
    <path d="M6 7V5a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v2" />
    <path d="M8 11h8" />
  </SvgIcon>
);

const LucideUsers = (props) => (
  <SvgIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}>
    <path d="M16 21a4 4 0 0 0-8 0" />
    <circle cx="9" cy="7" r="4" />
    <circle cx="17" cy="8" r="3" />
    <path d="M2 21a7 7 0 0 1 14 0" />
  </SvgIcon>
);

const LucideClock = (props) => (
  <SvgIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}>
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </SvgIcon>
);

const LucideCheckCircle = (props) => (
  <SvgIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}>
    <circle cx="12" cy="12" r="10" />
    <path d="m9 12 2 2 4-4" />
  </SvgIcon>
);

const LucideDollar = (props) => (
  <SvgIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}>
    <path d="M12 1v22" />
    <path d="M17 5H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H7" />
  </SvgIcon>
);

function FSJobs() {
  const { role } = useUser();
  const canMutate = role && role !== "tenant";

  const [jobs, setJobs] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [requests, setRequests] = useState([]);
  const [summary, setSummary] = useState(summaryFallback);
  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [dateRangeFilter, setDateRangeFilter] = useState("all_time");
  const [error, setError] = useState("");
  const [tableSort, setTableSort] = useState({ key: "title", direction: "asc" });
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuJobId, setMenuJobId] = useState(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingJobId, setEditingJobId] = useState(null);
  const [form, setForm] = useState(baseForm);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [snack, setSnack] = useState({ open: false, message: "", severity: "success" });

  const showSnack = useCallback((message, severity = "success") => {
    setSnack({ open: true, message, severity });
  }, []);

  const requestOptions = useMemo(() => {
    return requests.map((request) => {
      const title = request.title || `Request #${request.id}`;
      const property = request.unit_detail?.property_name || request.property_name || request.property?.name;
      const unit = request.unit_detail?.unit_number || request.unit_number;
      const suffix = [property, unit].filter(Boolean).join(" · ");
      return {
        id: asId(request.id),
        label: suffix ? `${title} (${suffix})` : title,
      };
    });
  }, [requests]);

  const vendorOptions = useMemo(
    () =>
      vendors.map((vendor) => ({
        id: asId(vendor.id),
        label: vendor.name || vendor.business_name || `Vendor #${vendor.id}`,
      })),
    [vendors],
  );

  const loadLookups = useCallback(async () => {
    try {
      const [vendorRes, requestRes] = await Promise.all([getVendors(), getMaintenanceRequests()]);
      setVendors(parseList(vendorRes.data || vendorRes));
      setRequests(parseList(requestRes.data || requestRes));
    } catch (err) {
      setError("Could not load technicians/vendors or maintenance requests.");
      console.error(err);
    }
  }, []);

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const summaryRes = await getWorkOrderSummary();
      const payload = summaryRes.data || summaryRes;
      setSummary({
        total_work_orders: Number(payload.total_work_orders || payload.total || 0),
        assigned: Number(payload.assigned || 0),
        in_progress: Number(payload.in_progress || 0),
        completed_this_month: Number(payload.completed_this_month || 0),
        total_cost_this_month: Number(payload.total_cost_this_month || 0),
      });
    } catch (err) {
      setSummary(summaryFallback);
      console.error(err);
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = {};
    if (statusFilter) params.status = statusFilter;
    if (priorityFilter) params.priority = priorityFilter;
    try {
      const jobsRes = await getFSWorkOrders(params);
      setJobs(parseList(jobsRes.data || jobsRes));
    } catch (err) {
      console.error(err);
      setError("Unable to load work orders.");
      setJobs([]);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter]);

  useEffect(() => {
    loadLookups();
    loadJobs();
    loadSummary();
  }, [loadJobs, loadLookups, loadSummary]);

  const filteredJobs = useMemo(() => {
    const key = search.trim().toLowerCase();
    const scopedJobs = jobs.filter((job) => {
      if (!isInDateRange(job.scheduled_date, dateRangeFilter)) return false;
      if (!key) return true;

      const vendorName = String(job.vendor_name || "").toLowerCase();
      const jobTitle = String(job.title || "").toLowerCase();
      const jobType = String(getJobType(job) || "").toLowerCase();
      const requestLabel = String(job.maintenance_request || "").toLowerCase();
      const location = String(
        `${job.property_name || ""} ${job.unit_number || ""} ${job.job_city || ""} ${job.job_state || ""}`,
      ).toLowerCase();
      const status = String(job.status || "").toLowerCase();
      const priority = String(job.priority || "").toLowerCase();

      return (
        vendorName.includes(key) ||
        jobTitle.includes(key) ||
        jobType.includes(key) ||
        requestLabel.includes(key) ||
        location.includes(key) ||
        status.includes(key) ||
        priority.includes(key)
      );
    });

    return [...scopedJobs].sort((left, right) => {
      const multiplier = tableSort.direction === "asc" ? 1 : -1;

      if (tableSort.key === "title") {
        return String(left.title || "").localeCompare(String(right.title || "")) * multiplier;
      }

      if (tableSort.key === "status") {
        const leftWeight = statusSortOrder[normalizeStatus(left.status)] ?? 99;
        const rightWeight = statusSortOrder[normalizeStatus(right.status)] ?? 99;
        if (leftWeight !== rightWeight) return (leftWeight - rightWeight) * multiplier;
        return normalizeStatus(left.status).localeCompare(normalizeStatus(right.status)) * multiplier;
      }

      if (tableSort.key === "scheduled_date") {
        const leftDate = normalizeDate(left.scheduled_date)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const rightDate = normalizeDate(right.scheduled_date)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        return (leftDate - rightDate) * multiplier;
      }

      if (tableSort.key === "cost") {
        return (getSortableCost(left) - getSortableCost(right)) * multiplier;
      }

      return 0;
    });
  }, [jobs, search, dateRangeFilter, tableSort]);

  const selectedActionJob = useMemo(
    () => filteredJobs.find((job) => String(job.id) === String(menuJobId)),
    [filteredJobs, menuJobId],
  );

  const openCreate = () => {
    setEditingJobId(null);
    setForm(baseForm);
    setFormErrors({});
    setDialogOpen(true);
  };

  const openEdit = (job) => {
    setEditingJobId(job.id);
    setForm({
      maintenance_request: String(asId(job.maintenance_request || "")),
      vendor: String(asId(job.vendor || "")),
      title: job.title || "",
      description: job.description || "",
      priority: job.priority || "medium",
      scheduled_date: toInputDateTime(job.scheduled_date),
      estimated_cost: job.estimated_cost != null ? String(job.estimated_cost) : "",
      status: job.status || "assigned",
      actual_cost: job.actual_cost != null ? String(job.actual_cost) : "",
      vendor_notes: job.vendor_notes || "",
      landlord_notes: job.landlord_notes || "",
    });
    setFormErrors({});
    setDialogOpen(true);
  };

  const closeDialog = () => setDialogOpen(false);

  const validate = () => {
    const errors = {};
    if (!String(form.maintenance_request).trim()) {
      errors.maintenance_request = "Maintenance request is required.";
    }
    if (!String(form.vendor).trim()) {
      errors.vendor = "Technician/vendor is required.";
    }
    if (form.estimated_cost && Number.isNaN(normalizeMoneyInput(form.estimated_cost))) {
      errors.estimated_cost = "Estimated cost must be numeric.";
    }
    if (form.actual_cost && Number.isNaN(normalizeMoneyInput(form.actual_cost))) {
      errors.actual_cost = "Actual cost must be numeric.";
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const upsertJob = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = {
        maintenance_request: Number(form.maintenance_request),
        vendor: Number(form.vendor),
        title: form.title,
        description: form.description,
        priority: form.priority,
      };
      const scheduled = toPayloadDate(form.scheduled_date);
      if (scheduled) payload.scheduled_date = scheduled;
      const estimated = normalizeMoneyInput(form.estimated_cost);
      if (estimated !== "") payload.estimated_cost = estimated;

      if (editingJobId) {
        payload.status = form.status;
        const actual = normalizeMoneyInput(form.actual_cost);
        if (actual !== "") payload.actual_cost = actual;
        payload.vendor_notes = form.vendor_notes;
        payload.landlord_notes = form.landlord_notes;
        await updateWorkOrder(editingJobId, payload);
        showSnack("Work order updated.");
      } else {
        await createWorkOrder(payload);
        showSnack("Work order created.");
      }

      closeDialog();
      await Promise.all([loadJobs(), loadSummary()]);
    } catch (err) {
      console.error(err);
      showSnack("Could not save work order.", "error");
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (id, status) => {
    try {
      await updateWorkOrder(id, { status });
      showSnack("Work order status updated.");
      await Promise.all([loadJobs(), loadSummary()]);
    } catch (err) {
      console.error(err);
      showSnack("Could not update status.", "error");
    }
  };

  const removeJob = async (id) => {
    if (!window.confirm("Delete this work order?")) return;
    setDeletingId(id);
    try {
      await deleteWorkOrder(id);
      showSnack("Work order deleted.");
      await Promise.all([loadJobs(), loadSummary()]);
    } catch (err) {
      console.error(err);
      showSnack("Could not delete work order.", "error");
    } finally {
      setDeletingId(null);
    }
  };

  const refreshAll = async () => {
    await Promise.all([loadJobs(), loadSummary()]);
  };

  const updateTableSort = (key) => {
    setTableSort((previous) => {
      if (previous.key === key) {
        return { key, direction: previous.direction === "asc" ? "desc" : "asc" };
      }
      return { key, direction: "asc" };
    });
  };

  const openActionMenu = (event, job) => {
    setMenuAnchor(event.currentTarget);
    setMenuJobId(job.id);
  };

  const closeActionMenu = () => {
    setMenuAnchor(null);
    setMenuJobId(null);
  };

  const executeAction = (job, nextStatus) => {
    closeActionMenu();
    updateStatus(job.id, nextStatus);
  };

  const handleMenuEdit = () => {
    closeActionMenu();
    if (!selectedActionJob) return;
    openEdit(selectedActionJob);
  };

  const handleMenuDelete = () => {
    if (!selectedActionJob) return;
    closeActionMenu();
    removeJob(selectedActionJob.id);
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2, py: 2 }}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        justifyContent="space-between"
        alignItems={{ xs: "stretch", sm: "center" }}
      >
        <Typography variant="h5" sx={{ fontWeight: 700, color: "text.primary" }}>
          Jobs
        </Typography>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={refreshAll}>
            Refresh
          </Button>
          <Button
            variant="contained"
            startIcon={<AddRoundedIcon />}
            onClick={openCreate}
            disabled={!canMutate}
          >
            New Job
          </Button>
        </Stack>
      </Stack>

      <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(96,165,250,0.35)", backgroundColor: "rgba(59,130,246,0.08)" }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
            <Box sx={{ width: 28, height: 28, borderRadius: "6px", display: "grid", placeItems: "center", color: "#93c5fd" }}>
              <LucideBriefcase sx={{ fontSize: 16 }} />
            </Box>
            <Box>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Total Jobs
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                All Time
              </Typography>
            </Box>
          </Stack>
          <Typography sx={{ mt: 0.25, fontSize: 24, color: "white", fontWeight: 700 }}>
            {summaryLoading ? <CircularProgress size={18} /> : summary.total_work_orders}
          </Typography>
        </Paper>
        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(251,191,36,0.35)", backgroundColor: "rgba(251,191,36,0.08)" }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
            <Box sx={{ width: 28, height: 28, borderRadius: "6px", display: "grid", placeItems: "center", color: "#fbbf24" }}>
              <LucideUsers sx={{ fontSize: 16 }} />
            </Box>
            <Box>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Assigned
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                Active
              </Typography>
            </Box>
          </Stack>
          <Typography sx={{ mt: 0.25, fontSize: 24, color: "#fbbf24", fontWeight: 700 }}>
            {summaryLoading ? <CircularProgress size={18} /> : summary.assigned}
          </Typography>
        </Paper>
        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(56,189,248,0.35)", backgroundColor: "rgba(56,189,248,0.08)" }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
            <Box sx={{ width: 28, height: 28, borderRadius: "6px", display: "grid", placeItems: "center", color: "#38bdf8" }}>
              <LucideClock sx={{ fontSize: 16 }} />
            </Box>
            <Box>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                In Progress
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                Active
              </Typography>
            </Box>
          </Stack>
          <Typography sx={{ mt: 0.25, fontSize: 24, color: "#38bdf8", fontWeight: 700 }}>
            {summaryLoading ? <CircularProgress size={18} /> : summary.in_progress}
          </Typography>
        </Paper>
        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(16,185,129,0.35)", backgroundColor: "rgba(16,185,129,0.08)" }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
            <Box sx={{ width: 28, height: 28, borderRadius: "6px", display: "grid", placeItems: "center", color: "#34d399" }}>
              <LucideCheckCircle sx={{ fontSize: 16 }} />
            </Box>
            <Box>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Completed This Month
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                This Month
              </Typography>
            </Box>
          </Stack>
          <Typography sx={{ mt: 0.25, fontSize: 24, color: "#34d399", fontWeight: 700 }}>
            {summaryLoading ? <CircularProgress size={18} /> : summary.completed_this_month}
          </Typography>
        </Paper>
        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(20,184,166,0.35)", backgroundColor: "rgba(20,184,166,0.08)" }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
            <Box sx={{ width: 28, height: 28, borderRadius: "6px", display: "grid", placeItems: "center", color: "#14b8a6" }}>
              <LucideDollar sx={{ fontSize: 16 }} />
            </Box>
            <Box>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                Cost This Month
              </Typography>
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                This Month
              </Typography>
            </Box>
          </Stack>
          <Typography sx={{ mt: 0.25, fontSize: 24, color: "#14b8a6", fontWeight: 700 }}>
            {summaryLoading ? <CircularProgress size={18} /> : formatMoney(summary.total_cost_this_month)}
          </Typography>
        </Paper>
      </Stack>

      <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
          <TextField
            sx={{ flex: 1, maxWidth: 360 }}
            size="small"
            label="Search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search title, vendor, request, location..."
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search />
                </InputAdornment>
              ),
            }}
          />
          <FormControl sx={{ minWidth: 180 }} size="small">
            <InputLabel>Status</InputLabel>
            <Select
              value={statusFilter}
              label="Status"
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              {statusOptions.map((option) => (
                <MenuItem key={option.value || "all"} value={option.value}>
                    {option.label}
                  </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl sx={{ minWidth: 180 }} size="small">
            <InputLabel>Priority</InputLabel>
            <Select
              value={priorityFilter}
              label="Priority"
              onChange={(event) => setPriorityFilter(event.target.value)}
            >
              {priorityOptions.map((option) => (
                <MenuItem key={option.value || "all"} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl sx={{ minWidth: 180 }} size="small">
            <InputLabel>Date Range</InputLabel>
            <Select
              value={dateRangeFilter}
              label="Date Range"
              onChange={(event) => setDateRangeFilter(event.target.value)}
            >
              {dateRangeOptions.map((option) => (
                <MenuItem key={option.value || "all"} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>
      </Paper>

      {error ? <Alert severity="error">{error}</Alert> : null}
      {!canMutate ? (
        <Alert severity="warning">
          This route is read-only for your current role. Create, edit, and delete actions are disabled.
        </Alert>
      ) : null}

      <TableContainer component={Paper} sx={{ border: "1px solid rgba(148,163,184,0.2)" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>
                <TableSortLabel
                  active={tableSort.key === "title"}
                  direction={tableSort.key === "title" ? tableSort.direction : "asc"}
                  onClick={() => updateTableSort("title")}
                >
                  Job / Type
                </TableSortLabel>
              </TableCell>
              <TableCell>Customer</TableCell>
              <TableCell>Technician</TableCell>
              <TableCell>
                Priority
              </TableCell>
              <TableCell>
                <TableSortLabel
                  active={tableSort.key === "status"}
                  direction={tableSort.key === "status" ? tableSort.direction : "asc"}
                  onClick={() => updateTableSort("status")}
                >
                  Status
                </TableSortLabel>
              </TableCell>
              <TableCell>
                <TableSortLabel
                  active={tableSort.key === "scheduled_date"}
                  direction={tableSort.key === "scheduled_date" ? tableSort.direction : "asc"}
                  onClick={() => updateTableSort("scheduled_date")}
                >
                  Scheduled
                </TableSortLabel>
              </TableCell>
              <TableCell align="right">
                <TableSortLabel
                  active={tableSort.key === "cost"}
                  direction={tableSort.key === "cost" ? tableSort.direction : "asc"}
                  onClick={() => updateTableSort("cost")}
                >
                  Cost
                </TableSortLabel>
              </TableCell>
              <TableCell sx={{ width: 120, minWidth: 120, maxWidth: 120, whiteSpace: "nowrap" }}>
                Actions
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                  <CircularProgress size={24} />
                </TableCell>
              </TableRow>
            ) : filteredJobs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} align="center" sx={{ py: 6, color: "text.secondary" }}>
                  No jobs found.
                </TableCell>
              </TableRow>
            ) : (
                filteredJobs.map((job, index) => {
                  const jobTypeLabel = getJobTypeChipLabel(job);
                  const technicianName = getTechnicianName(job);
                  const customerName = getCustomerName(job);
                  const customerLocation = getCustomerLocation(job);
                  const customerAddress = getCustomerAddress(job);
                  const statusKey = normalizeStatus(job.status);
                  const statusLabel = toDisplayStatus(statusKey);
                  const priorityLabel = toDisplayPriority(job.priority);
                  const priorityStyle = chipStyleByPriority[job.priority || "low"] || {};
                  const statusStyle = chipStyleByStatus[statusKey || "assigned"] || {};
                  const primaryAction = getPrimaryAction(job.status);
                  const showOverflow = canMutate && statusKey !== "completed";
                  const priorityColor = priorityStyle.color || "rgba(148,163,184,0.8)";
                  const statusColor = statusStyle.color || "rgba(59,130,246,0.8)";
                  const statusBackground = statusStyle.backgroundColor || "rgba(59,130,246,0.18)";

                return (
                  <TableRow
                    key={job.id}
                    hover
                    sx={{
                      backgroundColor: index % 2 === 1 ? "rgba(255,255,255,0.02)" : "transparent",
                      "&:hover": {
                        backgroundColor: "rgba(255,255,255,0.05)",
                      },
                    }}
                  >
                    <TableCell>
                      <Typography sx={{ fontWeight: 600, color: "text.primary", fontSize: 14 }}>
                        {job.title || `Work Order #${job.id}`}
                      </Typography>
                      {jobTypeLabel ? (
                        <Chip
                          size="small"
                          label={jobTypeLabel}
                          variant="outlined"
                          sx={{
                            mt: 0.4,
                            height: 20,
                            borderRadius: "999px",
                            px: "6px",
                            fontSize: "0.72rem",
                          }}
                        />
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Tooltip title={customerAddress || "No address on file"}>
                        <Box>
                          <Typography sx={{ fontSize: 13, fontWeight: 600, color: "text.primary" }}>
                            {customerName}
                          </Typography>
                          <Typography sx={{ fontSize: 11, color: "text.secondary" }}>
                            {customerLocation || "—"}
                          </Typography>
                        </Box>
                      </Tooltip>
                    </TableCell>
                    <TableCell>
                      {technicianName ? (
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Avatar sx={{ width: 24, height: 24, bgcolor: "rgba(148,163,184,0.35)", fontSize: 11 }}>
                            {getTechnicianInitials(technicianName)}
                          </Avatar>
                          <Typography sx={{ fontWeight: 600, color: "text.primary" }}>{technicianName}</Typography>
                        </Stack>
                      ) : (
                        <Stack direction="row" spacing={0.6} alignItems="center">
                          <WarningAmber sx={{ color: "warning.main", fontSize: 16 }} />
                          <Typography sx={{ color: "warning.main", fontWeight: 600, fontSize: 13 }}>
                            Unassigned
                          </Typography>
                        </Stack>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={priorityLabel}
                        sx={{
                          height: "auto",
                          px: "10px",
                          py: "3px",
                          borderRadius: "999px",
                          border: `1px solid ${priorityColor}`,
                          color: priorityColor,
                          fontWeight: 600,
                          fontSize: "0.72rem",
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={statusLabel}
                        sx={{
                          height: "auto",
                          px: "10px",
                          py: "3px",
                          borderRadius: "999px",
                          backgroundColor: statusBackground,
                          color: statusColor,
                          fontWeight: 600,
                          fontSize: "0.72rem",
                        }}
                      />
                    </TableCell>
                    <TableCell>{formatScheduledDate(job.scheduled_date)}</TableCell>
                    <TableCell align="right">
                      <Typography sx={{ fontFamily: "monospace", fontSize: 13 }}>{getCostDisplay(job)}</Typography>
                    </TableCell>
                    <TableCell sx={{ width: 120, minWidth: 120, maxWidth: 120, whiteSpace: "nowrap" }}>
                      {statusKey === "completed" ? (
                        <IconButton
                          size="small"
                          onClick={() => openEdit(job)}
                          sx={{ color: "text.primary", width: 28, height: 28 }}
                        >
                          <Visibility />
                        </IconButton>
                      ) : (
                        <Stack direction="row" spacing={0.6} alignItems="center">
                          {canMutate && primaryAction ? (
                            <Button
                              size="small"
                              variant="contained"
                              onClick={() => updateStatus(job.id, primaryAction.value)}
                              sx={{
                                minHeight: "auto",
                                minWidth: 0,
                                px: "10px",
                                py: "4px",
                                fontSize: "11px",
                                textTransform: "none",
                              }}
                            >
                              {primaryAction.label}
                            </Button>
                          ) : null}
                          {showOverflow ? (
                            <IconButton
                              size="small"
                              sx={{ width: 28, height: 28 }}
                              onClick={(event) => openActionMenu(event, job)}
                              aria-label="More job actions"
                            >
                              <MoreVert />
                            </IconButton>
                          ) : null}
                        </Stack>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={closeActionMenu}
        PaperProps={{ sx: { minWidth: 160 } }}
      >
        {selectedActionJob ? (
          <>
            {getOverflowActions(selectedActionJob.status).map((action) => (
              <MenuItem key={action.value} onClick={() => executeAction(selectedActionJob, action.value)}>
                <ListItemText>{action.label}</ListItemText>
              </MenuItem>
            ))}
            <MenuItem onClick={handleMenuEdit}>
              <ListItemIcon>
                <EditIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText>Edit</ListItemText>
            </MenuItem>
            <MenuItem onClick={handleMenuDelete} disabled={deletingId === selectedActionJob.id}>
              <ListItemIcon>
                <DeleteIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText>Delete</ListItemText>
            </MenuItem>
          </>
        ) : null}
      </Menu>

      <Dialog
        open={dialogOpen}
        onClose={closeDialog}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>{editingJobId ? "Edit Work Order" : "Create Work Order"}</DialogTitle>
        <DialogContent>
          <Box
            component="form"
            sx={{
              mt: 1,
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
              <FormControl fullWidth size="small" error={Boolean(formErrors.maintenance_request)}>
                <InputLabel>Maintenance Request</InputLabel>
                <Select
                  value={String(form.maintenance_request)}
                  label="Maintenance Request"
                  onChange={(event) => setForm((previous) => ({ ...previous, maintenance_request: event.target.value }))}
                  disabled={Boolean(editingJobId)}
                >
                  {requestOptions.map((request) => (
                    <MenuItem key={request.id} value={String(request.id)}>
                      {request.label}
                    </MenuItem>
                  ))}
                </Select>
                {formErrors.maintenance_request ? <Typography sx={{ color: "#f87171", fontSize: 12 }}>{formErrors.maintenance_request}</Typography> : null}
              </FormControl>
              <FormControl fullWidth size="small" error={Boolean(formErrors.vendor)}>
                <InputLabel>Technician / Vendor</InputLabel>
                <Select
                  value={String(form.vendor)}
                  label="Technician / Vendor"
                  onChange={(event) => setForm((previous) => ({ ...previous, vendor: event.target.value }))}
                >
                  {vendorOptions.map((vendor) => (
                    <MenuItem key={vendor.id} value={String(vendor.id)}>
                      {vendor.label}
                    </MenuItem>
                  ))}
                </Select>
                {formErrors.vendor ? <Typography sx={{ color: "#f87171", fontSize: 12 }}>{formErrors.vendor}</Typography> : null}
              </FormControl>
            </Stack>

            <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
              <TextField
                fullWidth
                size="small"
                label="Title"
                value={form.title}
                onChange={(event) => setForm((previous) => ({ ...previous, title: event.target.value }))}
              />
              <FormControl size="small" fullWidth>
                <InputLabel>Priority</InputLabel>
                <Select
                  value={form.priority}
                  label="Priority"
                  onChange={(event) => setForm((previous) => ({ ...previous, priority: event.target.value }))}
                >
                  {priorityOptions
                    .filter((option) => option.value)
                    .map((priority) => (
                      <MenuItem key={priority.value} value={priority.value}>
                        {priority.label}
                      </MenuItem>
                    ))}
                </Select>
              </FormControl>
            </Stack>

            <TextField
              fullWidth
              label="Description"
              multiline
              minRows={3}
              value={form.description}
              onChange={(event) => setForm((previous) => ({ ...previous, description: event.target.value }))}
            />

            <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
              <TextField
                fullWidth
                size="small"
                label="Scheduled Date"
                type="datetime-local"
                InputLabelProps={{ shrink: true }}
                value={form.scheduled_date}
                onChange={(event) => setForm((previous) => ({ ...previous, scheduled_date: event.target.value }))}
              />
              <TextField
                fullWidth
                size="small"
                label="Estimated Cost"
                value={form.estimated_cost}
                onChange={(event) => setForm((previous) => ({ ...previous, estimated_cost: event.target.value }))}
                error={Boolean(formErrors.estimated_cost)}
                helperText={formErrors.estimated_cost}
              />
              <TextField
                fullWidth
                size="small"
                label="Actual Cost"
                value={form.actual_cost}
                onChange={(event) => setForm((previous) => ({ ...previous, actual_cost: event.target.value }))}
                error={Boolean(formErrors.actual_cost)}
                helperText={formErrors.actual_cost}
                disabled={!editingJobId}
              />
            </Stack>

            <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
              <FormControl size="small" fullWidth>
                <InputLabel>Status</InputLabel>
                <Select
                  value={form.status}
                  label="Status"
                  onChange={(event) => setForm((previous) => ({ ...previous, status: event.target.value }))}
                  disabled={!editingJobId}
                >
                  {statusOptions
                    .filter((option) => option.value)
                    .map((status) => (
                      <MenuItem key={status.value} value={status.value}>
                        {status.label}
                      </MenuItem>
                    ))}
                </Select>
              </FormControl>
              <TextField
                fullWidth
                size="small"
                label="Vendor Notes"
                value={form.vendor_notes}
                onChange={(event) => setForm((previous) => ({ ...previous, vendor_notes: event.target.value }))}
                multiline
                minRows={2}
                disabled={!editingJobId}
              />
              <TextField
                fullWidth
                size="small"
                label="Landlord Notes"
                value={form.landlord_notes}
                onChange={(event) => setForm((previous) => ({ ...previous, landlord_notes: event.target.value }))}
                multiline
                minRows={2}
                disabled={!editingJobId}
              />
            </Stack>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog}>Cancel</Button>
          <Button variant="contained" onClick={upsertJob} disabled={saving}>
            {editingJobId ? "Save Changes" : "Create Job"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snack.open}
        autoHideDuration={4500}
        onClose={() => setSnack((previous) => ({ ...previous, open: false }))}
      >
        <Alert
          severity={snack.severity}
          onClose={() => setSnack((previous) => ({ ...previous, open: false }))}
          variant="filled"
        >
          {snack.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default FSJobs;



