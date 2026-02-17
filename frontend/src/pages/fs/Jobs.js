import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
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
  InputLabel,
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
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import RefreshIcon from "@mui/icons-material/Refresh";
import {
  createWorkOrder,
  deleteWorkOrder,
  getMaintenanceRequests,
  getVendors,
  getWorkOrderSummary,
  getWorkOrders,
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

const formatDate = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
};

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
  const [error, setError] = useState("");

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
      const jobsRes = await getWorkOrders(params);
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
    if (!search.trim()) return jobs;
    const key = search.trim().toLowerCase();
    return jobs.filter((job) => {
      const vendorName = String(job.vendor_name || "").toLowerCase();
      const jobTitle = String(job.title || "").toLowerCase();
      const requestLabel = String(job.maintenance_request || "").toLowerCase();
      const description = String(job.description || "").toLowerCase();
      const location = String(`${job.property_name || ""} ${job.unit_number || ""}`).toLowerCase();
      const status = String(job.status || "").toLowerCase();
      const priority = String(job.priority || "").toLowerCase();
      return (
        vendorName.includes(key) ||
        jobTitle.includes(key) ||
        requestLabel.includes(key) ||
        description.includes(key) ||
        location.includes(key) ||
        status.includes(key) ||
        priority.includes(key)
      );
    });
  }, [jobs, search]);

  const quickStatusOptions = (status) => {
    if (status === "completed" || status === "rejected") return [];
    if (status === "assigned") {
      return [
        { label: "Accept", value: "accepted" },
        { label: "Start", value: "in_progress" },
        { label: "Complete", value: "completed" },
        { label: "Reject", value: "rejected" },
      ];
    }
    if (status === "accepted") {
      return [
        { label: "Start", value: "in_progress" },
        { label: "Complete", value: "completed" },
        { label: "Reject", value: "rejected" },
      ];
    }
    return [
      { label: "Complete", value: "completed" },
      { label: "Reject", value: "rejected" },
    ];
  };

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
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Total Jobs
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "white", fontWeight: 700 }}>
            {summaryLoading ? <CircularProgress size={18} /> : summary.total_work_orders}
          </Typography>
        </Paper>
        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(251,191,36,0.35)", backgroundColor: "rgba(251,191,36,0.08)" }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Assigned
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "#fbbf24", fontWeight: 700 }}>
            {summaryLoading ? <CircularProgress size={18} /> : summary.assigned}
          </Typography>
        </Paper>
        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(56,189,248,0.35)", backgroundColor: "rgba(56,189,248,0.08)" }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            In Progress
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "#38bdf8", fontWeight: 700 }}>
            {summaryLoading ? <CircularProgress size={18} /> : summary.in_progress}
          </Typography>
        </Paper>
        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(16,185,129,0.35)", backgroundColor: "rgba(16,185,129,0.08)" }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Completed This Month
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "#34d399", fontWeight: 700 }}>
            {summaryLoading ? <CircularProgress size={18} /> : summary.completed_this_month}
          </Typography>
        </Paper>
        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(139,92,246,0.35)", backgroundColor: "rgba(139,92,246,0.08)" }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Cost This Month
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "#a78bfa", fontWeight: 700 }}>
            {summaryLoading ? <CircularProgress size={18} /> : `$${toMoney(summary.total_cost_this_month, 0)}`}
          </Typography>
        </Paper>
      </Stack>

      <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
          <TextField
            fullWidth
            size="small"
            label="Search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search title, vendor, request, location..."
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
              <TableCell>Job / Description</TableCell>
              <TableCell>Request</TableCell>
              <TableCell>Technician</TableCell>
              <TableCell>Priority</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Scheduled</TableCell>
              <TableCell>Costs</TableCell>
              <TableCell sx={{ width: 280 }}>Actions</TableCell>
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
              filteredJobs.map((job) => (
                <TableRow key={job.id} hover>
                  <TableCell>
                    <Typography sx={{ fontWeight: 600, color: "text.primary" }}>
                      {job.title || `Work Order #${job.id}`}
                    </Typography>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {job.description || "No description"}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography sx={{ color: "text.primary" }}>
                      {String(job.maintenance_request_detail?.title || requestOptions.find((request) => request.id === asId(job.maintenance_request))?.label || `Request #${job.maintenance_request || "-"}`)}
                    </Typography>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {job.property_name ? `${job.property_name}${job.unit_number ? ` · ${job.unit_number}` : ""}` : "Location unavailable"}
                    </Typography>
                  </TableCell>
                  <TableCell>{job.vendor_name || `Vendor #${job.vendor || "-"}`}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={(job.priority || "low").replace("_", " ").toUpperCase()}
                      sx={{ ...chipStyleByPriority[job.priority || "low"] }}
                    />
                  </TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={(job.status || "assigned").replace("_", " ").toUpperCase()}
                      sx={{ ...chipStyleByStatus[job.status || "assigned"] }}
                    />
                  </TableCell>
                  <TableCell>{formatDate(job.scheduled_date) || "Unscheduled"}</TableCell>
                  <TableCell>
                    <Typography variant="body2">Est: ${toMoney(job.estimated_cost, 0)}</Typography>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      Actual: ${toMoney(job.actual_cost, 0)}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1} flexWrap="wrap">
                      <IconButton size="small" onClick={() => openEdit(job)} disabled={!canMutate}>
                        <EditIcon />
                      </IconButton>
                      <IconButton
                        size="small"
                        onClick={() => removeJob(job.id)}
                        disabled={!canMutate || deletingId === job.id}
                      >
                        <DeleteIcon />
                      </IconButton>
                      {canMutate
                        ? quickStatusOptions(job.status).map((option) => (
                            <Button
                              size="small"
                              variant="outlined"
                              key={`${job.id}-${option.value}`}
                              onClick={() => updateStatus(job.id, option.value)}
                            >
                              {option.label}
                            </Button>
                          ))
                        : null}
                    </Stack>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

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
