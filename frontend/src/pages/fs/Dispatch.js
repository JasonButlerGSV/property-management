import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Avatar,
  Badge,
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
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  TextField,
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

const formatDateLabel = (value) => {
  const date = parseDateFromInput(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
};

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

const priorityChipStyle = (priority) => {
  const color = PRIORITY_COLORS[priority] || "#6b7280";
  return {
    backgroundColor: `${color}26`,
    color,
  };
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
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
};

const jobAddress = (job) => {
  const parts = [
    job.job_address,
    job.job_address_line1,
    job.job_address_line2,
    job.job_city,
    job.job_state,
    job.job_zip_code,
  ].filter(Boolean);

  return parts.length ? parts.join(", ") : "No address provided";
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

  const [snack, setSnack] = useState({ open: false, message: "", severity: "success" });
  const intervalRef = useRef(null);

  const unassignedJobs = useMemo(() => sortJobs(dispatch.unassigned || []), [dispatch.unassigned]);

  const techColumns = useMemo(() =>
    (dispatch.technicians || []).map((technician) => {
      const jobs = sortJobs(technician.jobs || []);
      const allOnTrack = jobs.every((job) => job.status !== "cancelled" && job.status !== "rejected");
      return { ...technician, jobs, allOnTrack };
    }),
    [dispatch.technicians]
  );

  const allAssignedJobs = useMemo(() => techColumns.flatMap((tech) => tech.jobs), [techColumns]);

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

  const adjustDate = (days) => {
    const next = parseDateFromInput(selectedDate);
    next.setDate(next.getDate() + days);
    setSelectedDate(parseDateInput(next));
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

  const openAssignDialog = (job) => {
    setAssignJob(job);
    setAssignForm({
      assigned_to: "",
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
      <Stack spacing={3}>
        <Stack spacing={2}>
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
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={2}
              alignItems={{ xs: "stretch", sm: "center" }}
              justifyContent="space-between"
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <IconButton
                  sx={{ color: "#93c5fd" }}
                  onClick={() => adjustDate(-1)}
                  size="small"
                >
                  <ArrowBackIosNewIcon fontSize="small" />
                </IconButton>
                <TextField
                  type="date"
                  size="small"
                  value={selectedDate}
                  onChange={(event) => setSelectedDate(parseDateInput(event.target.value))}
                  sx={{ width: { xs: 150, sm: 180 }, input: { color: "#e2e8f0" } }}
                />
                <Typography color="#cbd5e1" minWidth={165}>
                  {formatDateLabel(selectedDate)}
                </Typography>
                <IconButton
                  sx={{ color: "#93c5fd" }}
                  onClick={() => adjustDate(1)}
                  size="small"
                >
                  <ArrowForwardIosIcon fontSize="small" />
                </IconButton>
                <Button
                  color="secondary"
                  variant="contained"
                  startIcon={loading ? <CircularProgress size={16} color="inherit" /> : <RefreshIcon />}
                  onClick={loadBoard}
                  disabled={loading}
                  sx={{ backgroundColor: "#334155", color: "#e2e8f0", ":hover": { backgroundColor: "#1e293b" } }}
                >
                  Refresh
                </Button>
              </Stack>
            </Stack>
          </Paper>

          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <Paper
              sx={{
                flex: 1,
                p: 2,
                borderRadius: 2,
                border: "1px solid #1e293b",
                background: "linear-gradient(120deg, #0f172a 0%, #1e293b 100%)",
              }}
            >
              <Typography color="#94a3b8">Total Jobs</Typography>
              <Typography variant="h4" fontWeight="600" color="#f8fafc">
                {stats.total}
              </Typography>
            </Paper>
            <Paper
              sx={{
                flex: 1,
                p: 2,
                borderRadius: 2,
                border: "1px solid #1e293b",
                background: "linear-gradient(120deg, #0f172a 0%, #1e293b 100%)",
              }}
            >
              <Typography color="#94a3b8">Unassigned</Typography>
              <Typography
                variant="h4"
                fontWeight="600"
                sx={{ color: stats.unassigned > 0 ? "#ef4444" : "#22c55e" }}
              >
                {stats.unassigned}
              </Typography>
            </Paper>
            <Paper
              sx={{
                flex: 1,
                p: 2,
                borderRadius: 2,
                border: "1px solid #1e293b",
                background: "linear-gradient(120deg, #0f172a 0%, #1e293b 100%)",
              }}
            >
              <Typography color="#94a3b8">In Progress</Typography>
              <Typography variant="h4" fontWeight="600" color="#f8fafc">
                {stats.inProgress}
              </Typography>
            </Paper>
            <Paper
              sx={{
                flex: 1,
                p: 2,
                borderRadius: 2,
                border: "1px solid #1e293b",
                background: "linear-gradient(120deg, #0f172a 0%, #1e293b 100%)",
              }}
            >
              <Typography color="#94a3b8">Completed Today</Typography>
              <Typography variant="h4" fontWeight="600" color="#22c55e">
                {stats.completed}
              </Typography>
            </Paper>
          </Stack>
        </Stack>

        <Stack direction={{ xs: "column", lg: "row" }} spacing={2} alignItems="stretch">
          <Paper
            sx={{
              width: { xs: "100%", lg: 280 },
              p: 2,
              borderRadius: 2,
              border: "1px solid #1e293b",
              minHeight: 520,
              backgroundColor: "#0b1220",
            }}
          >
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" mb={2}>
              <Stack direction="row" spacing={1} alignItems="center">
                <DoneAllIcon sx={{ color: "#22c55e" }} />
                <Typography fontWeight="600">Unassigned</Typography>
              </Stack>
              <Badge
                badgeContent={unassignedJobs.length}
                color={unassignedJobs.length > 0 ? "error" : "success"}
              />
            </Stack>

            <Stack spacing={1.5}>
              {loading ? (
                <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
                  <CircularProgress size={24} color="secondary" />
                </Box>
              ) : unassignedJobs.length === 0 ? (
                <Paper
                  variant="outlined"
                  sx={{
                    px: 2,
                    py: 4,
                    borderRadius: 2,
                    textAlign: "center",
                    borderColor: "#22c55e",
                    backgroundColor: "#052e16",
                  }}
                >
                  <Stack spacing={1} alignItems="center">
                    <DoneAllIcon sx={{ color: "#22c55e" }} />
                    <Typography color="#22c55e">All jobs assigned</Typography>
                  </Stack>
                </Paper>
              ) : (
                unassignedJobs.map((job) => (
                  <Card
                    key={job.id}
                    onClick={() => openJobDetails(job)}
                    sx={{
                      borderRadius: 2,
                      backgroundColor: "#111827",
                      border: "1px solid #1f2937",
                      cursor: "pointer",
                    }}
                  >
                    <CardContent sx={{ pb: 1 }}>
                      <Stack spacing={1.2}>
                        <Stack direction="row" justifyContent="space-between" alignItems="center">
                          <Typography fontWeight="600" color="#f1f5f9">
                            {getJobName(job)}
                          </Typography>
                          <Chip
                            size="small"
                            label={timeWindow(job)}
                            sx={{
                              backgroundColor: "#0b1220",
                              color: "#cbd5e1",
                              border: "1px solid #334155",
                              fontSize: "0.72rem",
                            }}
                          />
                        </Stack>

                        <Typography variant="body2" color="#94a3b8">
                          {getCustomerName(job)}
                        </Typography>
                        <Typography variant="caption" color="#94a3b8">
                          {jobAddress(job)}
                        </Typography>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Chip
                            size="small"
                            label={getJobTypeChipLabel(job)}
                            sx={{
                              backgroundColor: "#172554",
                              color: "#93c5fd",
                            }}
                          />
                          <Chip
                            size="small"
                            label={job.priority || "medium"}
                            sx={priorityChipStyle(job.priority || "medium")}
                          />
                        </Stack>
                      </Stack>
                    </CardContent>
                    <CardActions>
                      <Button
                        size="small"
                        startIcon={<AssignmentIndIcon fontSize="small" />}
                        variant="contained"
                        onClick={(event) => {
                          event.stopPropagation();
                          openAssignDialog(job);
                        }}
                        sx={{ color: "#e2e8f0", backgroundColor: "#334155", textTransform: "none" }}
                      >
                        Assign
                      </Button>
                      <Button
                        size="small"
                        startIcon={<VisibilityIcon fontSize="small" />}
                        onClick={(event) => {
                          event.stopPropagation();
                          openJobDetails(job);
                        }}
                        sx={{ color: "#94a3e8", textTransform: "none" }}
                      >
                        View
                      </Button>
                    </CardActions>
                  </Card>
                ))
              )}
            </Stack>
          </Paper>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Paper
              sx={{
                p: 2,
                borderRadius: 2,
                border: "1px solid #1e293b",
                backgroundColor: "#0b1220",
                minHeight: 520,
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                <Typography variant="h6" color="#f8fafc">
                  Technician Board
                </Typography>
                <Stack direction="row" spacing={1} alignItems="center">
                  <PersonIcon sx={{ color: "#94a3b8" }} />
                  <Typography variant="body2" color="#94a3b8">
                    {techColumns.length} technicians
                  </Typography>
                </Stack>
              </Stack>

              <Box sx={{ display: "flex", gap: 2, overflowX: "auto", pb: 1 }}>
                {loading ? (
                  <Box sx={{ display: "flex", justifyContent: "center", width: "100%", py: 8 }}>
                    <CircularProgress />
                  </Box>
                ) : techColumns.length === 0 ? (
                  <Paper
                    variant="outlined"
                    sx={{
                      minWidth: 280,
                      borderRadius: 2,
                      borderColor: "#334155",
                      p: 3,
                      backgroundColor: "#111827",
                    }}
                  >
                    <Stack spacing={1} alignItems="center">
                      <PersonIcon sx={{ color: "#94a3b8", fontSize: 34 }} />
                      <Typography color="#94a3b8">No technicians available</Typography>
                    </Stack>
                  </Paper>
                ) : (
                  techColumns.map((technician) => (
                    <Paper
                      key={technician.id}
                      sx={{
                        minWidth: 320,
                        maxWidth: 320,
                        flex: "0 0 320px",
                        borderRadius: 2,
                        border: "1px solid #1e293b",
                        backgroundColor: "#0f172a",
                      }}
                    >
                      <Box
                        sx={{
                          p: 2,
                          borderBottom: "1px solid #1e293b",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <Stack direction="row" spacing={1.5} alignItems="center">
                          <Avatar
                            sx={{
                              width: 30,
                              height: 30,
                              fontSize: "0.75rem",
                              bgcolor: "#334155",
                            }}
                          >
                            {initials(getTechName(technician)) || "T"}
                          </Avatar>
                          <Stack spacing={0}>
                            <Typography fontWeight="600" color="#f8fafc">
                              {getTechName(technician)}
                            </Typography>
                            <Typography variant="caption" color="#94a3b8">
                              {technician.role || technician.type || "Technician"}
                            </Typography>
                          </Stack>
                        </Stack>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Badge
                            color="primary"
                            badgeContent={technician.jobs.length}
                            sx={{
                              "& .MuiBadge-badge": {
                                backgroundColor: "#1e293b",
                                color: "#e2e8f0",
                              },
                            }}
                          >
                            <Chip
                              label="Jobs"
                              size="small"
                              sx={{ backgroundColor: "#1f2937", color: "#94a3b8" }}
                            />
                          </Badge>
                          <Box
                            sx={{
                              width: 10,
                              height: 10,
                              borderRadius: "50%",
                              bgcolor: technician.allOnTrack ? "#22c55e" : "#f59e0b",
                            }}
                          />
                        </Stack>
                      </Box>

                      <Stack spacing={1.5} sx={{ p: 2 }}>
                        {technician.jobs.length === 0 ? (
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
                            <Typography color="#64748b">No jobs scheduled</Typography>
                          </Paper>
                        ) : (
                          technician.jobs.map((job) => {
                            const isActioning = actioningId === job.id;
                            return (
                              <Card
                                key={job.id}
                                onClick={() => openJobDetails(job)}
                                sx={{
                                  borderRadius: 2,
                                  border: "1px solid #374151",
                                  backgroundColor: "#111827",
                                  cursor: "pointer",
                                }}
                              >
                                <CardContent sx={{ pb: 1 }}>
                                  <Stack spacing={1}>
                                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                                      <Typography fontWeight="600" color="#f8fafc">
                                        {timeWindow(job)}
                                      </Typography>
                                      <Chip
                                        size="small"
                                        label={humanizeStatus(job.status)}
                                        sx={{ ...statusChipStyle(job.status) }}
                                      />
                                    </Stack>
                                    <Typography fontWeight="600" color="#f8fafc">
                                      {getJobName(job)}
                                    </Typography>
                                    <Typography variant="body2" color="#94a3b8">
                                      {getCustomerName(job)}
                                    </Typography>
                                    <Typography variant="caption" color="#94a3b8">
                                      {jobAddress(job)}
                                    </Typography>
                                    <Stack direction="row" spacing={1}>
                                      <Chip
                                        size="small"
                                        label={getJobTypeChipLabel(job)}
                                        sx={{ backgroundColor: "#172554", color: "#93c5fd" }}
                                      />
                                      <Chip
                                        size="small"
                                        label={job.priority || "medium"}
                                        sx={priorityChipStyle(job.priority || "medium")}
                                      />
                                    </Stack>
                                  </Stack>
                                </CardContent>
                                <CardActions>
                                  <Button
                                    size="small"
                                    startIcon={<AssignmentIndIcon fontSize="small" />}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      openAssignDialog(job);
                                    }}
                                    sx={{ color: "#93c5fd", textTransform: "none" }}
                                  >
                                    Reassign
                                  </Button>

                                  {canStartWork(job.status) && (
                                    <Button
                                      size="small"
                                      variant="contained"
                                      startIcon={<PlayArrowIcon fontSize="small" />}
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        startJob(job);
                                      }}
                                      disabled={isActioning}
                                      sx={{ backgroundColor: "#3b82f6", textTransform: "none" }}
                                    >
                                      Start
                                    </Button>
                                  )}

                                  {canCompleteWork(job.status) && (
                                    <Button
                                      size="small"
                                      variant="contained"
                                      startIcon={<CheckCircleIcon fontSize="small" />}
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        completeJobAction(job);
                                      }}
                                      disabled={isActioning}
                                      sx={{ backgroundColor: "#22c55e", textTransform: "none" }}
                                    >
                                      Complete
                                    </Button>
                                  )}

                                  <Button
                                    size="small"
                                    startIcon={<VisibilityIcon fontSize="small" />}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      openJobDetails(job);
                                    }}
                                    sx={{ color: "#cbd5e1", textTransform: "none" }}
                                  >
                                    View
                                  </Button>
                                </CardActions>
                              </Card>
                            );
                          })
                        )}
                      </Stack>
                    </Paper>
                  ))
                )}
              </Box>
            </Paper>
          </Box>
        </Stack>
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
                  {jobAddress(detailJob)}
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
                  Scheduled: {formatDateTime(detailJob.scheduled_date)} · Window: {timeWindow(detailJob)}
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
