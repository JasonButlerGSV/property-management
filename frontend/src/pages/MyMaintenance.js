import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Grid,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SendIcon from "@mui/icons-material/Send";
import BuildIcon from "@mui/icons-material/Build";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import { Navigate as Redirect } from "react-router-dom";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addMaintenanceComment,
  getMyMaintenance,
  submitMaintenance,
} from "../services/api";
import { useUser } from "../services/userContext";

const CATEGORY_OPTIONS = [
  { value: "general", label: "General" },
  { value: "plumbing", label: "Plumbing" },
  { value: "electrical", label: "Electrical" },
  { value: "hvac", label: "HVAC" },
  { value: "cleaning", label: "Cleaning" },
  { value: "other", label: "Other" },
];

const PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "emergency", label: "Emergency" },
];

const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  { value: "submitted", label: "Submitted" },
  { value: "acknowledged", label: "Acknowledged" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
];

const statusMeta = {
  submitted: { label: "Submitted", color: "default" },
  acknowledged: { label: "Acknowledged", color: "info" },
  in_progress: { label: "In Progress", color: "warning" },
  completed: { label: "Completed", color: "success" },
  cancelled: { label: "Cancelled", color: "default" },
  comment: { label: "Comment", color: "default" },
};

const priorityMeta = {
  low: { label: "Low", color: "success" },
  medium: { label: "Medium", color: "warning" },
  high: { label: "High", color: "error" },
  emergency: { label: "Emergency", color: "error" },
};

const normalize = (value) => String(value || "").toLowerCase();

const formatDate = (value) =>
  value
    ? new Date(value).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "-";

const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "-";

const eventColor = (status) => {
  const normalized = normalize(status);
  if (normalized === "comment" || normalized === "acknowledged") {
    return "#38bdf8";
  }
  if (normalized === "completed") {
    return "#22c55e";
  }
  if (normalized === "in_progress") {
    return "#f59e0b";
  }
  if (normalized === "submitted") {
    return "#9ca3af";
  }
  return "#9ca3af";
};

function MyMaintenance() {
  const { role, loading } = useUser();
  const [statusFilter, setStatusFilter] = useState("all");
  const [requests, setRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [requestForm, setRequestForm] = useState({
    title: "",
    category: "general",
    priority: "medium",
    description: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [commentDrafts, setCommentDrafts] = useState({});
  const [savingCommentFor, setSavingCommentFor] = useState(null);
  const [expanded, setExpanded] = useState({});

  const loadRequests = useCallback(async () => {
    setLoadingRequests(true);
    setError("");
    try {
      const response = await getMyMaintenance(
        statusFilter === "all" ? {} : { status: statusFilter }
      );
      const payload = response.data || {};
      const values = payload.results || [];
      setRequests(values);
      setExpanded((previous) => {
        const next = { ...previous };
        values.forEach((item) => {
          if (next[item.id] === undefined) {
            next[item.id] = !["completed", "cancelled"].includes(item.status);
          }
        });
        return next;
      });
    } catch (loadError) {
      setError("Unable to load maintenance requests.");
      setRequests([]);
    } finally {
      setLoadingRequests(false);
    }
  }, [statusFilter]);

  const submitRequest = async (event) => {
    event.preventDefault();
    const title = requestForm.title.trim();
    const description = requestForm.description.trim();

    if (!title || !description) {
      setError("Title and description are required.");
      return;
    }

    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const response = await submitMaintenance(requestForm);
      const created = response.data;
      if (created) {
        setRequests((previous) => [created, ...previous]);
      } else {
        await loadRequests();
      }
      setRequestForm({
        title: "",
        category: "general",
        priority: "medium",
        description: "",
      });
      setMessage("Request submitted.");
    } catch (submitError) {
      setError(
        submitError?.response?.data?.detail ||
          submitError?.response?.data?.message ||
          "Unable to submit request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const submitComment = async (requestId) => {
    const comment = (commentDrafts[requestId] || "").trim();
    if (!comment || savingCommentFor) {
      return;
    }
    setSavingCommentFor(requestId);
    setError("");
    setMessage("");

    try {
      const response = await addMaintenanceComment(requestId, comment);
      const updated = response.data;
      setRequests((previous) =>
        previous.map((request) => (request.id === requestId ? updated : request))
      );
      setCommentDrafts((previous) => ({ ...previous, [requestId]: "" }));
      setMessage("Comment added.");
    } catch (commentError) {
      setError(commentError?.response?.data?.detail || "Unable to add comment.");
    } finally {
      setSavingCommentFor(null);
    }
  };

  const toggleExpanded = (requestId) => {
    setExpanded((previous) => ({ ...previous, [requestId]: !previous[requestId] }));
  };

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const sortedAndFormattedRequests = useMemo(
    () =>
      requests.map((request) => ({
        ...request,
        timelineEvents: Array.isArray(request.timeline)
          ? [...request.timeline].sort((left, right) => {
              const leftTime = new Date(left.created_at || left.date || 0).getTime();
              const rightTime = new Date(right.created_at || right.date || 0).getTime();
              return rightTime - leftTime;
            })
          : [],
      })),
    [requests]
  );

  if (!loading && role !== "tenant") {
    return <Redirect to="/dashboard" replace />;
  }

  return (
    <Box>
      <Typography sx={{ fontSize: 24, fontWeight: 700, color: "text.primary", mb: 0.5 }}>
        Maintenance
      </Typography>
      <Typography sx={{ color: "text.secondary", mb: 1.5 }}>
        Submit a new request and track responses.
      </Typography>

      {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}
      {message ? <Alert severity="success" sx={{ mb: 1.5 }}>{message}</Alert> : null}

      <Card sx={{ borderRadius: 2, mb: 2 }}>
        <CardContent>
          <Typography sx={{ fontWeight: 700, mb: 1 }}>Submit Maintenance Request</Typography>
          <form onSubmit={submitRequest}>
            <Grid container spacing={2}>
              <Grid size={12} md={6}>
                <TextField
                  fullWidth
                  label="Title"
                  value={requestForm.title}
                  onChange={(event) =>
                    setRequestForm((previous) => ({ ...previous, title: event.target.value }))
                  }
                  required
                />
              </Grid>
              <Grid size={12} md={3}>
                <Select
                  fullWidth
                  value={requestForm.category}
                  onChange={(event) =>
                    setRequestForm((previous) => ({ ...previous, category: event.target.value }))
                  }
                  displayEmpty
                >
                  {CATEGORY_OPTIONS.map((item) => (
                    <MenuItem key={item.value} value={item.value}>
                      {item.label}
                    </MenuItem>
                  ))}
                </Select>
              </Grid>
              <Grid size={12} md={3}>
                <Select
                  fullWidth
                  value={requestForm.priority}
                  onChange={(event) =>
                    setRequestForm((previous) => ({ ...previous, priority: event.target.value }))
                  }
                  displayEmpty
                >
                  {PRIORITY_OPTIONS.map((item) => (
                    <MenuItem key={item.value} value={item.value}>
                      {item.label}
                    </MenuItem>
                  ))}
                </Select>
              </Grid>
              <Grid size={12}>
                <TextField
                  fullWidth
                  multiline
                  minRows={4}
                  label="Description"
                  value={requestForm.description}
                  onChange={(event) =>
                    setRequestForm((previous) => ({ ...previous, description: event.target.value }))
                  }
                  required
                />
              </Grid>
              <Grid size={12}>
                <Button type="submit" variant="contained" disabled={submitting}>
                  {submitting ? <CircularProgress size={16} /> : "Submit Request"}
                </Button>
              </Grid>
            </Grid>
          </form>
        </CardContent>
      </Card>

      <Card sx={{ borderRadius: 2 }}>
        <CardContent>
          <Typography sx={{ fontWeight: 700, mb: 1 }}>My Requests</Typography>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", mb: 1.5 }} useFlexGap>
            {STATUS_OPTIONS.map((status) => (
              <Chip
                key={status.value}
                label={status.label}
                clickable
                color={statusFilter === status.value ? "primary" : "default"}
                variant={statusFilter === status.value ? "filled" : "outlined"}
                onClick={() => setStatusFilter(status.value)}
              />
            ))}
          </Stack>

          {loadingRequests ? (
            <Box sx={{ py: 5, textAlign: "center" }}>
              <CircularProgress size={24} />
            </Box>
          ) : null}

          {!loadingRequests && sortedAndFormattedRequests.length === 0 ? (
            <Typography color="text.secondary">No maintenance requests found.</Typography>
          ) : null}

          {!loadingRequests &&
            sortedAndFormattedRequests.map((request) => {
              const canAddComment = request.can_add_comment !== false;
              const statusText = statusMeta[request.status] || {
                label: request.status,
                color: "default",
              };
              const priorityText = priorityMeta[request.priority] || {
                label: request.priority,
                color: "default",
              };

              return (
                <Accordion
                  key={request.id}
                  expanded={Boolean(expanded[request.id])}
                  onChange={() => toggleExpanded(request.id)}
                  sx={{ mt: 1 }}
                >
                  <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                    <Box sx={{ width: "100%" }}>
                      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                          <BuildIcon fontSize="small" sx={{ color: "text.secondary" }} />
                          <Typography sx={{ fontWeight: 600 }}>{request.title}</Typography>
                        </Box>
                        <Stack direction="row" spacing={1}>
                          <Chip size="small" label={statusText.label} color={statusText.color} />
                          <Chip size="small" label={priorityText.label} color={priorityText.color} />
                        </Stack>
                      </Box>
                      <Typography color="text.secondary" variant="body2">
                        Unit {request.unit || "-"} · {request.property || "Unknown property"} ·{" "}
                        {formatDate(request.updated_at)}
                      </Typography>
                    </Box>
                  </AccordionSummary>
                  <AccordionDetails>
                    <Box sx={{ px: 0.5 }}>
                      <Typography sx={{ fontWeight: 600, mb: 1 }}>Timeline</Typography>
                      <Paper sx={{ borderRadius: 2, p: 1.5, mb: 1.5 }}>
                        {request.timelineEvents.length === 0 ? (
                          <Typography color="text.secondary">No timeline updates yet.</Typography>
                        ) : null}
                        {request.timelineEvents.map((event, index) => (
                          <Box
                            key={`${request.id}-${event.status}-${index}-${event.created_at || ""}`}
                            sx={{
                              display: "flex",
                              alignItems: "flex-start",
                              position: "relative",
                              pl: 3,
                              pb: 1.5,
                              borderLeft:
                                index === request.timelineEvents.length - 1
                                  ? "none"
                                  : "1px solid rgba(148, 163, 184, 0.35)",
                              ml: 1.5,
                            }}
                          >
                            <Box
                              sx={{
                                position: "absolute",
                                left: 0,
                                top: 2,
                                width: 10,
                                height: 10,
                                borderRadius: "50%",
                                backgroundColor: eventColor(event.status),
                                transform: "translateX(-50%)",
                              }}
                            />
                            <Box sx={{ pb: 0.8 }}>
                              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                {statusMeta[event.status]?.label || event.status}
                              </Typography>
                              <Typography color="text.secondary" variant="body2">
                                {formatDateTime(event.created_at)}
                              </Typography>
                              <Typography variant="body2">{event.note || "-"}</Typography>
                            </Box>
                          </Box>
                        ))}
                      </Paper>

                      {canAddComment ? (
                        <Box>
                          <Typography sx={{ fontWeight: 600, mb: 0.8 }}>
                            Add a comment
                          </Typography>
                          <TextField
                            fullWidth
                            size="small"
                            multiline
                            minRows={2}
                            value={commentDrafts[request.id] || ""}
                            onChange={(event) =>
                              setCommentDrafts((previous) => ({
                                ...previous,
                                [request.id]: event.target.value,
                              }))
                            }
                            placeholder="Any updates on this request?"
                          />
                          <Box sx={{ mt: 1 }}>
                            <Button
                              size="small"
                              onClick={() => submitComment(request.id)}
                              endIcon={<SendIcon />}
                              disabled={!commentDrafts[request.id]?.trim() || savingCommentFor === request.id}
                              variant="contained"
                            >
                              {savingCommentFor === request.id ? <CircularProgress size={14} /> : "Send"}
                            </Button>
                          </Box>
                        </Box>
                      ) : (
                        <Stack direction="row" spacing={1} alignItems="center">
                          <CheckCircleIcon fontSize="small" color="success" />
                          <Typography color="text.secondary" variant="body2">
                            This request is closed.
                          </Typography>
                        </Stack>
                      )}
                    </Box>
                  </AccordionDetails>
                  <Divider />
                </Accordion>
              );
            })}
        </CardContent>
      </Card>
    </Box>
  );
}

export default MyMaintenance;
