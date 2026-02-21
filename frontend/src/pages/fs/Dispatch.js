import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Avatar,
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
  DialogTitle,
  Divider,
  IconButton,
  Link,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  SvgIcon,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowBackIosNewIcon from "@mui/icons-material/ArrowBackIosNew";
import ArrowForwardIosIcon from "@mui/icons-material/ArrowForwardIos";
import RefreshIcon from "@mui/icons-material/Refresh";
import AssignmentIndIcon from "@mui/icons-material/AssignmentInd";
import VisibilityIcon from "@mui/icons-material/Visibility";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import PersonIcon from "@mui/icons-material/Person";
import DoneAllIcon from "@mui/icons-material/DoneAll";
import TimerIcon from "@mui/icons-material/Timer";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import { Link as RouterLink } from "react-router-dom";

import {
  addWorkOrderNote,
  assignWorkOrder,
  completeWorkOrder,
  getDispatchBoard,
  getFSWorkOrders,
  getTechnicians,
  getWorkOrder,
  startWorkOrder,
} from "../../services/api";

const STATUS_COLORS = {
  scheduled: "#3b82f6",
  assigned: "#3b82f6",
  accepted: "#3b82f6",
  in_progress: "#f59e0b",
  completed: "#22c55e",
  cancelled: "#64748b",
  rejected: "#64748b",
};

const PRIORITY_COLORS = {
  low: "#6b7280",
  medium: "#3b82f6",
  high: "#f59e0b",
  emergency: "#ef4444",
};

const STATUS_LABELS = {
  scheduled: "Scheduled",
  assigned: "Assigned",
  accepted: "Accepted",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
  rejected: "Rejected",
};

const TIMELINE_STEPS = ["scheduled", "assigned", "accepted", "in_progress", "completed"];

const DURATION_OPTIONS = [
  { value: 30, label: "30min" },
  { value: 60, label: "1hr" },
  { value: 90, label: "1.5hr" },
  { value: 120, label: "2hr" },
  { value: 180, label: "3hr" },
  { value: 240, label: "4hr" },
];

const parseDateInput = (value) => {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const parseIso = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const parseDateFromInput = (value) => {
  if (!value) return new Date();
  if (value instanceof Date) return value;
  const [year, month, day] = String(value).split("-").map((part) => Number(part));
  if ([year, month, day].some((part) => Number.isNaN(part))) {
    const fallback = parseIso(value);
    return fallback || new Date();
  }
  return new Date(year, month - 1, day);
};

const toIso = (value) => {
  const date = parseIso(value);
  return date ? date.toISOString() : "";
};

const toDateTimeInputValue = (value) => {
  const date = parseIso(value);
  if (!date) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const h = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d}T${h}:${min}`;
};

const formatDateTime = (value) => {
  const date = parseIso(value);
  if (!date) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
};

const formatLongDateLabel = (value) => {
  const date = parseDateFromInput(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
};

const formatCurrentTimeLabel = (value) =>
  new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(value);

const formatCurrency = (value) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(Number(value)) ? Number(value) : 0);

const pluralize = (count, singular, plural) => `${count} ${count === 1 ? singular : plural}`;

const getJobRevenueEstimate = (job) => {
  const candidates = [
    job.price,
    job.quoted_price,
    job.estimated_price,
    job.estimated_cost,
    job.total_amount,
    job.amount,
    job.charge_amount,
  ];
  for (const candidate of candidates) {
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 0;
};

const LucideBriefcase = (props) => (
  <SvgIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}>
    <path d="M2 7h20" />
    <path d="M4 7v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7" />
    <path d="M6 7V5a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v2" />
    <path d="M8 11h8" />
  </SvgIcon>
);

const LucideAlertCircle = (props) => (
  <SvgIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}>
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="8" x2="12" y2="12" />
    <path d="M12 16h.01" />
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

const normalizeList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const sortJobs = (jobs = []) =>
  [...jobs].sort((left, right) => {
    const leftDate = parseIso(left.scheduled_date)?.getTime() || 0;
    const rightDate = parseIso(right.scheduled_date)?.getTime() || 0;
    return leftDate - rightDate;
  });

const humanizeStatus = (status) => STATUS_LABELS[status] || "Scheduled";

const statusChipStyle = (status) => {
  const color = STATUS_COLORS[status] || "#64748b";
  return {
    backgroundColor: `${color}26`,
    color,
  };
};

const jobStatusDisplay = (status) => {
  const statusMap = {
    scheduled: { label: "Scheduled", color: "#f59e0b" },
    assigned: { label: "Assigned", color: "#f59e0b" },
    accepted: { label: "Accepted", color: "#f59e0b" },
    in_progress: { label: "In Progress", color: "#3b82f6" },
    completed: { label: "Completed", color: "#22c55e" },
    en_route: { label: "En Route", color: "#14b8a6" },
    cancelled: { label: "Cancelled", color: "#64748b" },
    rejected: { label: "Rejected", color: "#64748b" },
  };
  return statusMap[status] || { label: humanizeStatus(status), color: "#3b82f6" };
};

const priorityChipStyle = (priority) => {
  const color = PRIORITY_COLORS[priority] || "#6b7280";
  return {
    backgroundColor: `${color}26`,
    color,
  };
};

const priorityDotColor = (priority) => {
  const normalized = (priority || "medium").toLowerCase();
  if (normalized.includes("high") || normalized === "emergency") return "#ef4444";
  if (normalized === "medium") return "#f59e0b";
  return "#22c55e";
};

const parseTechnicianStatus = (technician) => {
  if (!technician) return { label: "Off Duty", color: "#94a3b8", tone: "off" };
  if (technician.status === "off_duty" || technician.status === "off-duty" || technician.availability === "off") {
    return { label: "Off Duty", color: "#64748b", tone: "off" };
  }
  const jobs = Array.isArray(technician.jobs) ? technician.jobs : [];
  if (jobs.some((job) => ["in_progress", "accepted", "assigned", "scheduled"].includes(job.status))) {
    return { label: "On Job", color: "#3b82f6", tone: "on" };
  }
  if (jobs.length > 0) {
    return { label: "Available", color: "#22c55e", tone: "available" };
  }
  return { label: "Available", color: "#22c55e", tone: "available" };
};

const parseHourMinute = (value) => {
  if (!value) return null;
  if (!/^\d{1,2}:\d{2}/.test(value)) return parseIso(value);
  const [hour, minute] = value.split(":").map((n) => Number(n));
  const now = new Date();
  now.setHours(Number(hour) || 0, Number(minute) || 0, 0, 0);
  return now;
};

const formatClock = (value) => {
  const date = parseIso(value);
  if (!date) return "";
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
};

const getJobAddress = (job) => {
  if (job.job_address) return job.job_address;
  const parts = [job.job_address_line1, job.job_city, job.job_state, job.job_zip_code].filter(Boolean);
  return parts.join(", ") || "";
};

const getCustomerName = (job) =>
  job.customer_name || job.customer?.full_name || job.customer_name_display || "Unassigned";

const getJobName = (job) => job.title || job.description || "Untitled job";

const getJobTypeChipLabel = (job) => (job.job_type ? job.job_type.replace(/_/g, " ") : "service");

const timeWindow = (job) => {
  const scheduledStart = parseIso(job.scheduled_date);
  const scheduledEnd = parseIso(job.scheduled_end);
  const from = formatClock(scheduledStart);

  if (from) {
    const fallbackEnd =
      scheduledEnd ||
      (job.estimated_duration_minutes
        ? new Date(scheduledStart.getTime() + Number(job.estimated_duration_minutes || 0) * 60 * 1000)
        : null);
    return `${from} - ${formatClock(fallbackEnd) || "TBD"}`.trim();
  }

  const windowStart = formatClock(parseHourMinute(job.time_window_start));
  const windowEnd = formatClock(parseHourMinute(job.time_window_end));

  if (!windowStart && !windowEnd) {
    return "Time window not set";
  }
  if (windowStart && windowEnd) {
    return `${windowStart} - ${windowEnd}`;
  }
  return `${windowStart || "TBD"} - ${windowEnd || "TBD"}`;
};

const getTimeline = (status) => {
  const currentIndex = TIMELINE_STEPS.indexOf(status);
  return TIMELINE_STEPS.map((step, index) => ({
    label: humanizeStatus(step),
    complete: index < currentIndex,
    current: index === currentIndex,
  }));
};

const canStartWork = (status) => ["scheduled", "assigned", "accepted"].includes(status);
const canCompleteWork = (status) => status === "in_progress";

function FSDispatch() {
  const [selectedDate, setSelectedDate] = useState(parseDateInput(new Date()));
  const [dispatch, setDispatch] = useState({ technicians: [], unassigned: [], date: "", total_jobs: 0 });
  const [completedToday, setCompletedToday] = useState(0);
  const [technicians, setTechnicians] = useState([]);
  const [loading, setLoading] = useState(false);

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignJob, setAssignJob] = useState(null);
  const [assignForm, setAssignForm] = useState({
    assigned_to: "",
    scheduled_date: "",
    estimated_duration_minutes: 60,
  });
  const [assignSaving, setAssignSaving] = useState(false);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailJob, setDetailJob] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [completionNotes, setCompletionNotes] = useState("");
  const [newNoteText, setNewNoteText] = useState("");
  const [actioningId, setActioningId] = useState(null);
  const [noteSaving, setNoteSaving] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [hoveredJobId, setHoveredJobId] = useState(null);
  const [isUnassignedCollapsed, setIsUnassignedCollapsed] = useState(false);

  const [snack, setSnack] = useState({ open: false, message: "", severity: "success" });
  const intervalRef = useRef(null);
  const tickerRef = useRef(null);

  const unassignedJobs = useMemo(() => sortJobs(dispatch.unassigned || []), [dispatch.unassigned]);

  const techColumns = useMemo(() =>
    (dispatch.technicians || []).map((technician) => {
      const jobs = sortJobs(technician.jobs || []);
      const availability = parseTechnicianStatus({ ...technician, jobs });
      return { ...technician, jobs, availability };
    }),
    [dispatch.technicians]
  );

  const allAssignedJobs = useMemo(() => techColumns.flatMap((tech) => tech.jobs), [techColumns]);
  const allBoardJobs = useMemo(() => {
    const jobs = [...unassignedJobs, ...allAssignedJobs];
    const indexed = new Map();
    jobs.forEach((job) => {
      if (job?.id != null) {
        indexed.set(String(job.id), job);
      }
    });
    return Array.from(indexed.values());
  }, [allAssignedJobs, unassignedJobs]);
  const hasUnassignedJobs = unassignedJobs.length > 0;
  const hasTechnicians = techColumns.length > 0;
  const hasJobsToday = allBoardJobs.length > 0 || completedToday > 0;
  const upcomingJobs = allBoardJobs.filter(
    (job) => !["completed", "cancelled", "rejected", "in_progress"].includes(job.status)
  ).length;
  const estimatedRevenue = allBoardJobs.reduce((accumulator, job) => accumulator + getJobRevenueEstimate(job), 0);

  const stats = useMemo(() => {
    const inProgress = allAssignedJobs.filter((job) => job.status === "in_progress").length;
    return {
      total: unassignedJobs.length + allAssignedJobs.length + completedToday,
      unassigned: unassignedJobs.length,
      inProgress,
      completed: completedToday,
    };
  }, [allAssignedJobs, completedToday, unassignedJobs]);

  const showSnack = useCallback((message, severity = "success") => {
    setSnack({ open: true, message, severity });
  }, []);

  const loadJobDetails = useCallback(async (id) => {
    const response = await getWorkOrder(id);
    return response?.data || response;
  }, []);

  const loadBoard = useCallback(async () => {
    setLoading(true);
    try {
      const [dispatchResponse, completedResponse, techResponse] = await Promise.all([
        getDispatchBoard({ date: selectedDate }),
        getFSWorkOrders({ status: "completed" }),
        getTechnicians(),
      ]);

      const dispatchPayload = dispatchResponse?.data || {};
      const completedPayload = normalizeList(completedResponse?.data);
      const completedForDay = completedPayload.filter((job) => parseDateInput(job.scheduled_date) === selectedDate);

      setDispatch({
        technicians: Array.isArray(dispatchPayload.technicians)
          ? dispatchPayload.technicians
          : [],
        unassigned: normalizeList(dispatchPayload.unassigned || dispatchPayload?.technicians?.flatMap((tech) => [])),
        total_jobs: Number(dispatchPayload.total_jobs || 0),
        date: dispatchPayload.date || selectedDate,
      });
      setCompletedToday(completedForDay.length);
      setTechnicians(normalizeList(techResponse?.data));
    } catch (error) {
    showSnack(error?.response?.data?.detail || "Failed to load dispatch board", "error");
    } finally {
      setLoading(false);
    }
  }, [selectedDate, showSnack]);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  useEffect(() => {
    intervalRef.current = window.setInterval(() => {
      loadBoard();
    }, 30000);

    return () => {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
      }
    };
  }, [loadBoard]);

  useEffect(() => {
    tickerRef.current = window.setInterval(() => {
      setCurrentTime(new Date());
    }, 10000);
    return () => {
      if (tickerRef.current) {
        window.clearInterval(tickerRef.current);
      }
    };
  }, []);

  const adjustDate = (days) => {
    const next = parseDateFromInput(selectedDate);
    next.setDate(next.getDate() + days);
    setSelectedDate(parseDateInput(next));
  };

  const goToday = () => {
    setSelectedDate(parseDateInput(new Date()));
  };

  const getTechValue = (technician) => {
    if (!technician) return "";
    if (typeof technician.id === "string") return technician.id;
    return String(technician.id);
  };

  const getTechName = (technician) => {
    if (!technician?.name) return "Unknown";
    return technician.name;
  };

  const openAssignDialog = (job, preselectedTechnician = "") => {
    setAssignJob(job);
    setAssignForm({
      assigned_to: preselectedTechnician || "",
      scheduled_date: toDateTimeInputValue(job.scheduled_date || `${selectedDate}T09:00`),
      estimated_duration_minutes: Number(job.estimated_duration_minutes || 60),
    });
    setAssignOpen(true);
  };

  const closeAssignDialog = () => {
    setAssignOpen(false);
    setAssignJob(null);
    setAssignForm({ assigned_to: "", scheduled_date: "", estimated_duration_minutes: 60 });
  };

  const openJobDetails = async (job) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setCompletionNotes("");
    setNewNoteText("");

    try {
      const details = await loadJobDetails(job.id);
      setDetailJob(details || job);
    } catch (error) {
      setDetailJob(job);
      showSnack(error?.response?.data?.detail || "Failed to load job details", "error");
    } finally {
      setDetailLoading(false);
    }
  };

  const closeJobDetails = () => {
    setDetailOpen(false);
    setDetailJob(null);
    setCompletionNotes("");
    setNewNoteText("");
    setActioningId(null);
  };

  const saveAssignment = async () => {
    if (!assignJob || !assignForm.assigned_to) {
      showSnack("Select a technician before saving", "warning");
      return;
    }

    const value = String(assignForm.assigned_to);
    const assignedTo = value.startsWith("vendor-") ? null : Number(value);
    const vendorId = value.startsWith("vendor-") ? Number(value.replace("vendor-", "")) : null;

    if (!assignedTo && !vendorId) {
      showSnack("Invalid technician selected", "warning");
      return;
    }

    setAssignSaving(true);
    try {
      const payload = {
        scheduled_date: assignForm.scheduled_date ? toIso(assignForm.scheduled_date) : "",
        estimated_duration_minutes: Number(assignForm.estimated_duration_minutes || 60),
      };
      if (assignedTo) {
        payload.assigned_to = assignedTo;
      }
      if (vendorId) {
        payload.vendor = vendorId;
      }

      await assignWorkOrder(assignJob.id, payload);
      showSnack("Job assigned");
      closeAssignDialog();
      await loadBoard();
      if (detailOpen && detailJob?.id === assignJob.id) {
        const updated = await loadJobDetails(assignJob.id);
        setDetailJob(updated);
      }
    } catch (error) {
      showSnack(error?.response?.data?.detail || "Failed to assign job", "error");
    } finally {
      setAssignSaving(false);
    }
  };

  const startJob = async (job) => {
    setActioningId(job.id);
    try {
      await startWorkOrder(job.id);
      showSnack("Work started");
      await loadBoard();
      if (detailOpen && detailJob?.id === job.id) {
        const updated = await loadJobDetails(job.id);
        setDetailJob(updated);
      }
    } catch (error) {
      showSnack(error?.response?.data?.detail || "Failed to start work", "error");
    } finally {
      setActioningId(null);
    }
  };

  const completeJobAction = async (job, completionMessage = "") => {
    setActioningId(job.id);
    try {
      await completeWorkOrder(job.id, { completion_notes: completionMessage || "" });
      showSnack("Work completed");
      await loadBoard();
      if (detailOpen && detailJob?.id === job.id) {
        const updated = await loadJobDetails(job.id);
        setDetailJob(updated);
        setCompletionNotes("");
      }
    } catch (error) {
      showSnack(error?.response?.data?.detail || "Failed to complete work", "error");
    } finally {
      setActioningId(null);
    }
  };

  const saveNote = async () => {
    if (!detailJob) return;

    const message = newNoteText.trim();
    if (!message) {
      showSnack("Enter a note before saving", "warning");
      return;
    }

    setNoteSaving(true);
    try {
      await addWorkOrderNote(detailJob.id, { message });
      showSnack("Note added");
      setNewNoteText("");
      const updated = await loadJobDetails(detailJob.id);
      setDetailJob(updated);
    } catch (error) {
      showSnack(error?.response?.data?.message || "Failed to add note", "error");
    } finally {
      setNoteSaving(false);
    }
  };

  const initials = (name) =>
    String(name || "")
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("");

  return (
    <Box
      sx={{
        minHeight: "100vh",
        p: { xs: 2, md: 3 },
        background: "linear-gradient(180deg, #020617 0%, #0f172a 100%)",
        color: "#e2e8f0",
      }}
    >
      <Stack spacing={2.25}>
        <Stack spacing={0.5}>
          <Typography variant="h4" fontWeight="700" color="#f8fafc">
            Dispatch Board
          </Typography>
          <Typography color="#94a3b8">Manage today's field operations</Typography>
        </Stack>

        <Paper
          sx={{
            p: 2,
            borderRadius: 2,
            border: "1px solid #1e293b",
            backgroundColor: "#0b1220",
          }}
        >
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between">
            <Stack direction="row" spacing={1} alignItems="center">
              <Tooltip title="Previous day">
                <IconButton
                  sx={{
                    color: "#93c5fd",
                    border: "1px solid transparent",
                    "&:hover": {
                      backgroundColor: "rgba(59, 130, 246, 0.12)",
                      borderColor: "rgba(147, 197, 253, 0.35)",
                    },
                  }}
                  onClick={() => adjustDate(-1)}
                  size="small"
                >
                  <ArrowBackIosNewIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Typography color="#e2e8f0" fontSize={16} fontWeight={600} minWidth={235}>
                {formatLongDateLabel(selectedDate)}
              </Typography>
              <Tooltip title="Next day">
                <IconButton
                  sx={{
                    color: "#93c5fd",
                    border: "1px solid transparent",
                    "&:hover": {
                      backgroundColor: "rgba(59, 130, 246, 0.12)",
                      borderColor: "rgba(147, 197, 253, 0.35)",
                    },
                  }}
                  onClick={() => adjustDate(1)}
                  size="small"
                >
                  <ArrowForwardIosIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Button
                variant="outlined"
                size="small"
                onClick={goToday}
                sx={{ borderColor: "#334155", color: "#cbd5e1", textTransform: "none" }}
              >
                Today
              </Button>
            </Stack>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Typography color="#94a3b8" variant="body2">
                Current time: {formatCurrentTimeLabel(currentTime)}
              </Typography>
              <Tooltip title="Refresh">
                <span>
                  <IconButton onClick={loadBoard} disabled={loading} sx={{ color: "#93c5fd" }} size="small">
                    {loading ? <CircularProgress size={16} color="inherit" /> : <RefreshIcon />}
                  </IconButton>
                </span>
              </Tooltip>
            </Stack>
          </Stack>
        </Paper>

        <Stack direction={{ xs: "column", lg: "row" }} spacing={2}>
          {[
            { label: "Total", value: stats.total, Icon: LucideBriefcase, color: "#14b8a6" },
            { label: "Unassigned", value: stats.unassigned, Icon: LucideAlertCircle, color: "#f59e0b" },
            { label: "In Progress", value: stats.inProgress, Icon: LucideClock, color: "#3b82f6" },
            { label: "Completed", value: stats.completed, Icon: LucideCheckCircle, color: "#22c55e" },
          ].map((card) => {
            const CardIcon = card.Icon;
            return (
              <Paper
                key={card.label}
                sx={{
                  flex: 1,
                  p: 2,
                  borderRadius: 2,
                  border: "1px solid #1e293b",
                  borderTop: `4px solid ${card.color}`,
                  background: "linear-gradient(120deg, #0f172a 0%, #1e293b 100%)",
                }}
              >
                <Stack direction="row" spacing={1.25} alignItems="center" mb={1}>
                  <CardIcon sx={{ color: card.color, fontSize: 18 }} />
                  <Typography color="#94a3b8">{card.label}</Typography>
                </Stack>
                <Typography sx={{ fontSize: "28px", lineHeight: 1.1, fontWeight: 700, color: "#f8fafc" }}>
                  {card.value}
                </Typography>
              </Paper>
            );
          })}
        </Stack>

        <Stack direction={{ xs: "column", lg: "row" }} spacing={2} alignItems="stretch">
          <Paper
            sx={{
              flex: 1,
              minWidth: 0,
              borderRadius: 2,
              border: "1px solid #1e293b",
              backgroundColor: "#0b1220",
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="center" p={2}>
              <Stack direction="row" spacing={1} alignItems="center">
                <PersonIcon sx={{ color: "#94a3b8" }} />
                <Typography fontWeight="600">Technician Board</Typography>
              </Stack>
              <Typography color="#94a3b8">
                {techColumns.length} {techColumns.length === 1 ? "Technician" : "Technicians"}
              </Typography>
            </Stack>

            <Stack spacing={1.25} sx={{ p: 2, pt: 0 }}>
              {loading ? (
                <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
                  <CircularProgress />
                </Box>
              ) : !hasTechnicians ? (
                <Paper
                  variant="outlined"
                  sx={{
                    p: 3,
                    borderRadius: 2,
                    borderColor: "#334155",
                    backgroundColor: "#111827",
                    textAlign: "center",
                  }}
                >
                  <Stack spacing={1.5} alignItems="center">
                    <PersonIcon sx={{ color: "#94a3b8", fontSize: 34 }} />
                    <Typography color="#94a3b8">No technicians available</Typography>
                    <Button
                      variant="contained"
                      size="small"
                      component={RouterLink}
                      to="/fs/technicians"
                      sx={{ textTransform: "none", backgroundColor: "#334155" }}
                    >
                      Add Technician
                    </Button>
                  </Stack>
                </Paper>
              ) : !hasJobsToday ? (
                <Paper
                  variant="outlined"
                  sx={{
                    p: 4,
                    borderRadius: 2,
                    borderColor: "#334155",
                    backgroundColor: "#111827",
                  }}
                >
                  <Stack alignItems="center" spacing={1.5}>
                    <CalendarMonthIcon sx={{ color: "#94a3b8", fontSize: 30 }} />
                    <Typography align="center" color="#94a3b8">
                      No jobs scheduled for today
                    </Typography>
                    <Link component={RouterLink} to="/fs/schedule" underline="hover">
                      View Schedule
                    </Link>
                  </Stack>
                </Paper>
              ) : (
                techColumns.map((technician) => (
                  <Paper
                    key={technician.id}
                    sx={{
                      borderRadius: 2,
                      border: "1px solid #1e293b",
                      backgroundColor: "#0f172a",
                      display: "flex",
                      overflow: "hidden",
                    }}
                  >
                    <Stack
                      sx={{
                        width: 250,
                        p: 1.5,
                        borderRight: "1px solid #1e293b",
                      }}
                      justifyContent="space-between"
                    >
                      <Stack direction="row" spacing={1.2} alignItems="center">
                        <Avatar sx={{ width: 40, height: 40, fontSize: "1rem", bgcolor: "#334155" }}>
                          {initials(getTechName(technician)) || "T"}
                        </Avatar>
                        <Stack spacing={0.15} minWidth={0}>
                          <Typography color="#f8fafc" fontSize={14} fontWeight={600} noWrap>
                            {getTechName(technician)}
                          </Typography>
                          <Typography color="#94a3b8" fontSize={12} noWrap>
                            {technician.role || technician.type || "Technician"}
                          </Typography>
                        </Stack>
                      </Stack>

                      <Stack direction="row" spacing={1} alignItems="center" mt={1.5} justifyContent="space-between">
                        <Chip
                          size="small"
                          label={pluralize(technician.jobs.length, "job", "jobs")}
                          sx={{ backgroundColor: "#1f2937", color: "#94a3b8" }}
                        />
                        <Stack direction="row" spacing={0.5} alignItems="center">
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              bgcolor: technician.availability.color,
                            }}
                          />
                          <Typography
                            fontSize={12}
                            color={technician.availability.tone === "off" ? "#94a3b8" : "#94a3e8"}
                          >
                            {technician.availability.label}
                          </Typography>
                        </Stack>
                      </Stack>
                    </Stack>

                    <Box sx={{ flex: 1, minWidth: 0, p: 1.5 }}>
                      <Box sx={{ display: "flex", alignItems: "stretch", gap: 1.5, overflowX: "auto", pb: 1 }}>
                        {technician.jobs.length === 0 ? (
                          <Paper
                            variant="outlined"
                            sx={{
                              width: 240,
                              minHeight: 120,
                              borderRadius: 2,
                              borderColor: "#334155",
                              backgroundColor: "#111827",
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "center",
                              alignItems: "center",
                              gap: 1.5,
                            }}
                          >
                            <Typography color="#64748b" fontSize={13}>
                              No jobs assigned
                            </Typography>
                            <Button
                              component={RouterLink}
                              to="/fs/schedule"
                              size="small"
                              variant="outlined"
                              sx={{ textTransform: "none", color: "#94a3b8", borderColor: "#334155" }}
                            >
                              + Assign Job
                            </Button>
                          </Paper>
                        ) : (
                          technician.jobs.map((job) => {
                            const isActioning = actioningId === job.id;
                            const jobStatus = jobStatusDisplay(job.status);
                            return (
                              <Card
                                key={job.id}
                                onMouseEnter={() => setHoveredJobId(job.id)}
                                onMouseLeave={() => setHoveredJobId(null)}
                                onClick={() => openJobDetails(job)}
                                sx={{
                                  position: "relative",
                                  width: 200,
                                  minHeight: 120,
                                  borderRadius: 2,
                                  border: "1px solid #334155",
                                  borderLeft: `5px solid ${jobStatus.color}`,
                                  backgroundColor: "#111827",
                                  boxShadow: "0 14px 30px rgba(2, 6, 23, 0.35)",
                                  cursor: "pointer",
                                  overflow: "hidden",
                                }}
                              >
                                <CardContent sx={{ pb: 1 }}>
                                  <Chip
                                    size="small"
                                    label={jobStatus.label}
                                    sx={{
                                      position: "absolute",
                                      top: 8,
                                      right: 8,
                                      backgroundColor: `${jobStatus.color}20`,
                                      color: jobStatus.color,
                                      height: 22,
                                      "& .MuiChip-label": { px: 1, fontSize: "0.72rem" },
                                    }}
                                  />
                                  <Typography fontWeight={600} color="#e2e8f0" fontSize={13}>
                                    {timeWindow(job)}
                                  </Typography>
                                  <Stack direction="row" spacing={0.5} alignItems="center" mt={0.75}>
                                    <Box
                                      sx={{
                                        width: 8,
                                        height: 8,
                                        borderRadius: "50%",
                                        bgcolor: priorityDotColor(job.priority),
                                      }}
                                    />
                                    <Typography
                                      fontWeight={600}
                                      fontSize={14}
                                      color="#f8fafc"
                                      sx={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                                    >
                                      {getJobName(job)}
                                    </Typography>
                                  </Stack>
                                  <Typography
                                    fontSize={12}
                                    color="#94a3b8"
                                    mt={0.5}
                                    sx={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                                  >
                                    {getCustomerName(job)}
                                  </Typography>
                                  <Typography
                                    fontSize={11}
                                    color="#94a3b8"
                                    mt={0.5}
                                    sx={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                                  >
                                    {getJobAddress(job)}
                                  </Typography>
                                </CardContent>

                                <Box
                                  sx={{
                                    position: "absolute",
                                    left: 0,
                                    right: 0,
                                    bottom: 0,
                                    display: "flex",
                                    justifyContent: "flex-end",
                                    gap: 0.25,
                                    p: 0.5,
                                    borderTop: "1px solid rgba(148, 163, 184, 0.2)",
                                    bgcolor: "rgba(2, 6, 23, 0.85)",
                                    opacity: hoveredJobId === job.id ? 1 : 0,
                                    transform: hoveredJobId === job.id ? "translateY(0)" : "translateY(8px)",
                                    pointerEvents: hoveredJobId === job.id ? "auto" : "none",
                                    transition: "opacity 160ms ease, transform 160ms ease",
                                  }}
                                >
                                  <Tooltip title="Reassign">
                                    <IconButton
                                      size="small"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        openAssignDialog(job);
                                      }}
                                      sx={{ color: "#cbd5e1" }}
                                    >
                                      <AssignmentIndIcon fontSize="small" />
                                    </IconButton>
                                  </Tooltip>
                                  {canStartWork(job.status) && (
                                    <Tooltip title="Start">
                                      <IconButton
                                        size="small"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          startJob(job);
                                        }}
                                        disabled={isActioning}
                                        sx={{ color: "#93c5fd" }}
                                      >
                                        <PlayArrowIcon fontSize="small" />
                                      </IconButton>
                                    </Tooltip>
                                  )}
                                  {canCompleteWork(job.status) && (
                                    <Tooltip title="Complete">
                                      <IconButton
                                        size="small"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          completeJobAction(job);
                                        }}
                                        disabled={isActioning}
                                        sx={{ color: "#22c55e" }}
                                      >
                                        <CheckCircleIcon fontSize="small" />
                                      </IconButton>
                                    </Tooltip>
                                  )}
                                  <Tooltip title="View">
                                    <IconButton
                                      size="small"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        openJobDetails(job);
                                      }}
                                      sx={{ color: "#94a3b8" }}
                                    >
                                      <VisibilityIcon fontSize="small" />
                                    </IconButton>
                                  </Tooltip>
                                </Box>
                              </Card>
                            );
                          })
                        )}
                      </Box>
                    </Box>
                  </Paper>
                ))
              )}
            </Stack>
          </Paper>

          <Paper
            sx={{
              width: hasUnassignedJobs ? (isUnassignedCollapsed ? 58 : 250) : 58,
              borderRadius: 2,
              border: "1px solid #1e293b",
              backgroundColor: "#0b1220",
              transition: "width 150ms ease",
              flexShrink: 0,
            }}
          >
            {hasUnassignedJobs ? (
              isUnassignedCollapsed ? (
                <Stack alignItems="center" spacing={1.5} sx={{ py: 2 }}>
                  <Tooltip title="Expand unassigned">
                    <IconButton
                      size="small"
                      onClick={() => setIsUnassignedCollapsed(false)}
                      sx={{ color: "#93c5fd" }}
                    >
                      <ChevronLeftIcon />
                    </IconButton>
                  </Tooltip>
                  <Typography
                    fontSize={11}
                    color="#94a3b8"
                    sx={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
                  >
                    Unassigned ({unassignedJobs.length})
                  </Typography>
                </Stack>
              ) : (
                <Stack spacing={1.2} sx={{ p: 1.5 }}>
                  <Stack direction="row" spacing={0.75} alignItems="center" justifyContent="space-between">
                    <Stack direction="row" spacing={0.75} alignItems="center">
                      <DoneAllIcon sx={{ color: "#f59e0b", fontSize: 18 }} />
                      <Typography fontWeight={600} sx={{ fontSize: 14 }}>
                        Unassigned ({unassignedJobs.length})
                      </Typography>
                    </Stack>
                    <Tooltip title="Collapse">
                      <IconButton
                        size="small"
                        onClick={() => setIsUnassignedCollapsed(true)}
                        sx={{ color: "#94a3b8" }}
                      >
                        <ChevronRightIcon />
                      </IconButton>
                    </Tooltip>
                  </Stack>

                  <Stack spacing={1}>
                    {loading ? (
                      <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
                        <CircularProgress size={20} />
                      </Box>
                    ) : (
                      unassignedJobs.map((job) => {
                        const priorityColor = priorityDotColor(job.priority);
                        return (
                          <Card
                            key={job.id}
                            variant="outlined"
                            onClick={() => openJobDetails(job)}
                            sx={{
                              p: 1,
                              borderRadius: 2,
                              borderColor: "#1e293b",
                              cursor: "grab",
                              backgroundColor: "#111827",
                              "&:hover": {
                                borderColor: "#3b82f6",
                                backgroundColor: "#1a243a",
                              },
                            }}
                          >
                            <Stack spacing={0.6}>
                              <Stack direction="row" spacing={0.5} alignItems="center">
                                <DragIndicatorIcon fontSize="small" sx={{ color: "#64748b" }} />
                                <Typography fontSize={13} fontWeight={600} sx={{ whiteSpace: "nowrap" }}>
                                  {getJobName(job)}
                                </Typography>
                              </Stack>
                              <Typography
                                color="#94a3b8"
                                fontSize={12}
                                sx={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                              >
                                {getCustomerName(job)}
                              </Typography>
                              <Stack direction="row" spacing={0.5} alignItems="center">
                                <Box
                                  sx={{
                                    width: 8,
                                    height: 8,
                                    borderRadius: "50%",
                                    backgroundColor: priorityColor,
                                  }}
                                />
                                <Typography fontSize={12} color="#94a3b8">
                                  {job.priority || "medium"}
                                </Typography>
                              </Stack>
                              <Button
                                size="small"
                                startIcon={<AssignmentIndIcon fontSize="small" />}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  openAssignDialog(job);
                                }}
                                sx={{ textTransform: "none", alignSelf: "flex-start", color: "#e2e8f0", px: 1 }}
                              >
                                Assign
                              </Button>
                            </Stack>
                          </Card>
                        );
                      })
                    )}
                  </Stack>
                </Stack>
              )
            ) : (
              <Stack alignItems="center" spacing={1} sx={{ py: 2.5, px: 1 }}>
                <DoneAllIcon sx={{ color: "#22c55e", fontSize: 20 }} />
                <Typography fontSize={12} color="#22c55e">
                  All jobs assigned
                </Typography>
              </Stack>
            )}
          </Paper>
        </Stack>

        <Paper
          sx={{
            p: 1.25,
            borderRadius: 2,
            border: "1px solid #1e293b",
            background: "linear-gradient(120deg, #0f172a 0%, #1e293b 100%)",
          }}
        >
          <Typography color="#94a3b8" fontSize={13}>
            {stats.total} jobs today · {stats.completed} completed · {stats.inProgress} in progress · {upcomingJobs} upcoming · Est. revenue: {formatCurrency(estimatedRevenue)}
          </Typography>
        </Paper>
      </Stack>
      <Dialog
        open={assignOpen}
        onClose={closeAssignDialog}
        fullWidth
        maxWidth="sm"
        PaperProps={{
          sx: {
            backgroundColor: "#0f172a",
            color: "#e2e8f0",
          },
        }}
      >
        <DialogTitle>Assign Job</DialogTitle>
        <Divider sx={{ borderColor: "#1e293b" }} />
        <DialogContent sx={{ pt: 2 }}>
          <Stack spacing={2}>
            <TextField
              select
              fullWidth
              label="Technician"
              value={assignForm.assigned_to}
              onChange={(event) => setAssignForm((prev) => ({ ...prev, assigned_to: event.target.value }))}
            >
              {technicians.length === 0 ? (
                <MenuItem value="" disabled>
                  No technicians available
                </MenuItem>
              ) : (
                technicians.map((technician) => {
                  const technicianValue = getTechValue(technician);
                  const isVendor = String(technicianValue).startsWith("vendor-");
                  return (
                    <MenuItem key={technician.id} value={technicianValue}>
                      <Stack spacing={0.3}>
                        <Typography>{getTechName(technician)}</Typography>
                        <Typography variant="caption" color="#94a3b8">
                          {isVendor ? "Vendor" : technician.role || "Member"}
                        </Typography>
                      </Stack>
                    </MenuItem>
                  );
                })
              )}
            </TextField>
            <TextField
              type="datetime-local"
              fullWidth
              label="Scheduled Date"
              value={assignForm.scheduled_date}
              onChange={(event) =>
                setAssignForm((prev) => ({ ...prev, scheduled_date: event.target.value }))
              }
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              select
              fullWidth
              label="Estimated duration"
              value={assignForm.estimated_duration_minutes}
              onChange={(event) =>
                setAssignForm((prev) => ({ ...prev, estimated_duration_minutes: Number(event.target.value) }))
              }
            >
              {DURATION_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeAssignDialog} sx={{ color: "#94a3b8" }}>
            Cancel
          </Button>
          <Button
            onClick={saveAssignment}
            variant="contained"
            disabled={assignSaving || !assignForm.assigned_to}
            sx={{ backgroundColor: "#3b82f6", textTransform: "none" }}
          >
            {assignSaving ? <CircularProgress size={16} /> : "Save"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={detailOpen}
        onClose={closeJobDetails}
        fullWidth
        maxWidth="md"
        PaperProps={{
          sx: {
            backgroundColor: "#0f172a",
            color: "#e2e8f0",
          },
        }}
      >
        <DialogTitle>Job Details</DialogTitle>
        <Divider sx={{ borderColor: "#1e293b" }} />
        <DialogContent sx={{ pt: 2 }}>
          {detailLoading ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
              <CircularProgress />
            </Box>
          ) : detailJob ? (
            <Stack spacing={2.5}>
              <Stack spacing={1}>
                <Stack
                  direction={{ xs: "column", sm: "row" }}
                  justifyContent="space-between"
                  alignItems={{ xs: "flex-start", sm: "center" }}
                  spacing={1}
                >
                  <Stack>
                    <Typography variant="h6" color="#f8fafc">
                      {getJobName(detailJob)}
                    </Typography>
                    <Typography color="#94a3b8">Customer: {getCustomerName(detailJob)}</Typography>
                  </Stack>
                  <Chip
                    label={humanizeStatus(detailJob.status)}
                    sx={{ ...statusChipStyle(detailJob.status), alignSelf: { xs: "flex-start", sm: "center" } }}
                  />
                </Stack>

                <Typography variant="body2" color="#94a3b8">
                  {getJobAddress(detailJob)}
                </Typography>

                <Stack direction="row" spacing={1}>
                  <Chip
                    label={`Type: ${getJobTypeChipLabel(detailJob)}`}
                    sx={{ backgroundColor: "#172554", color: "#93c5fd" }}
                  />
                  <Chip
                    label={`Priority: ${detailJob.priority || "medium"}`}
                    sx={priorityChipStyle(detailJob.priority || "medium")}
                  />
                </Stack>

                <Typography color="#94a3b8">
                  Scheduled: {formatDateTime(detailJob.scheduled_date)} Â· Window: {timeWindow(detailJob)}
                </Typography>
              </Stack>

              <Paper
                variant="outlined"
                sx={{ p: 2, borderColor: "#334155", backgroundColor: "#111827" }}
              >
                <Typography fontWeight="600" gutterBottom>
                  Description
                </Typography>
                <Typography color="#cbd5e1" variant="body2">
                  {detailJob.description || "No description provided."}
                </Typography>
              </Paper>

              <Paper
                variant="outlined"
                sx={{ p: 2, borderColor: "#334155", backgroundColor: "#111827" }}
              >
                <Typography fontWeight="600" gutterBottom>
                  Status timeline
                </Typography>
                <Stack direction="row" spacing={1} flexWrap="wrap">
                  {getTimeline(detailJob.status).map((step) => (
                    <Chip
                      key={step.label}
                      size="small"
                      label={step.label}
                      sx={{
                        backgroundColor: step.complete || step.current ? "#16a34a30" : "#33415530",
                        color: step.complete || step.current ? "#86efac" : "#94a3b8",
                        mb: 1,
                      }}
                    />
                  ))}
                </Stack>
              </Paper>

              <Paper
                variant="outlined"
                sx={{ p: 2, borderColor: "#334155", backgroundColor: "#111827" }}
              >
                <Typography fontWeight="600" gutterBottom>
                  Notes
                </Typography>
                <Stack spacing={1}>
                  {normalizeList(detailJob.notes).length === 0 ? (
                    <Typography color="#94a3b8">No notes yet.</Typography>
                  ) : (
                    normalizeList(detailJob.notes).map((note) => (
                      <Paper
                        key={note.id || `${note.created_at}-${note.message}`}
                        sx={{
                          p: 1,
                          borderRadius: 2,
                          border: "1px solid #1f2937",
                          backgroundColor: "#0b1220",
                        }}
                      >
                        <Stack direction="row" justifyContent="space-between" alignItems="center">
                          <Typography fontWeight="600" color="#cbd5e1">
                            {note.author_name || "Team"}
                          </Typography>
                          <Typography variant="caption" color="#64748b">
                            {formatDateTime(note.created_at)}
                          </Typography>
                        </Stack>
                        <Typography variant="body2" color="#e2e8f0" sx={{ mt: 0.5 }}>
                          {note.message}
                        </Typography>
                      </Paper>
                    ))
                  )}
                </Stack>

                <Divider sx={{ my: 2, borderColor: "#1f2937" }} />

                <Stack spacing={1.5}>
                  <TextField
                    fullWidth
                    multiline
                    minRows={2}
                    label="Add note"
                    value={newNoteText}
                    onChange={(event) => setNewNoteText(event.target.value)}
                  />
                  <Stack direction="row" justifyContent="flex-end">
                    <Button
                      variant="contained"
                      startIcon={noteSaving ? <CircularProgress size={14} /> : <TimerIcon />}
                      onClick={saveNote}
                      disabled={noteSaving || !newNoteText.trim()}
                      sx={{ textTransform: "none", backgroundColor: "#3b82f6" }}
                    >
                      Add Note
                    </Button>
                  </Stack>
                </Stack>
              </Paper>

              <Paper
                variant="outlined"
                sx={{ p: 2, borderColor: "#334155", backgroundColor: "#111827" }}
              >
                <Typography fontWeight="600" gutterBottom>
                  Actions
                </Typography>
                <Stack spacing={1}>
                  {canStartWork(detailJob.status) && (
                    <Button
                      variant="contained"
                      startIcon={<PlayArrowIcon />}
                      onClick={() => startJob(detailJob)}
                      disabled={actioningId === detailJob.id}
                      sx={{ width: "fit-content", backgroundColor: "#3b82f6", textTransform: "none" }}
                    >
                      Start Work
                    </Button>
                  )}

                  {canCompleteWork(detailJob.status) && (
                    <>
                      <TextField
                        fullWidth
                        multiline
                        minRows={2}
                        label="Completion notes"
                        value={completionNotes}
                        onChange={(event) => setCompletionNotes(event.target.value)}
                      />
                      <Button
                        variant="contained"
                        startIcon={<CheckCircleIcon />}
                        onClick={() => completeJobAction(detailJob, completionNotes)}
                        disabled={actioningId === detailJob.id}
                        sx={{ width: "fit-content", backgroundColor: "#22c55e", textTransform: "none" }}
                      >
                        Complete
                      </Button>
                    </>
                  )}

                  {!canStartWork(detailJob.status) && !canCompleteWork(detailJob.status) && (
                    <Typography color="#94a3b8">No direct actions available.</Typography>
                  )}
                </Stack>
              </Paper>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeJobDetails} sx={{ color: "#94a3b8" }}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snack.open}
        autoHideDuration={3500}
        onClose={() => setSnack((previous) => ({ ...previous, open: false }))}
      >
        <Alert
          onClose={() => setSnack((previous) => ({ ...previous, open: false }))}
          severity={snack.severity}
          sx={{ width: "100%" }}
        >
          {snack.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default FSDispatch;


