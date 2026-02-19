import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Paper,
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
import {
  Add,
  Delete,
  Edit,
  Engineering,
  ExpandLess,
  ExpandMore,
} from "@mui/icons-material";
import {
  createVendor,
  deleteVendor,
  getVendors,
  getWorkOrders,
  updateVendor,
} from "../services/api";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";

const SPECIALTY_OPTIONS = [
  { value: "all", label: "All specialties" },
  { value: "general", label: "General Handyman" },
  { value: "plumbing", label: "Plumbing" },
  { value: "electrical", label: "Electrical" },
  { value: "hvac", label: "HVAC" },
  { value: "painting", label: "Painting" },
  { value: "landscaping", label: "Landscaping" },
  { value: "cleaning", label: "Cleaning" },
  { value: "roofing", label: "Roofing" },
  { value: "appliance", label: "Appliance Repair" },
  { value: "pest_control", label: "Pest Control" },
  { value: "other", label: "Other" },
];

const specialtyLabelMap = SPECIALTY_OPTIONS.reduce((map, option) => {
  map[option.value] = option.label;
  return map;
}, {});

const extractList = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const formatCurrency = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "-";
  return `$${amount.toFixed(2)}`;
};

const formatDate = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
};

const initialForm = {
  name: "",
  company: "",
  email: "",
  phone: "",
  specialty: "",
  hourly_rate: "",
  notes: "",
  is_active: true,
};

const statusChipSx = (isActive) =>
  isActive
    ? {
        backgroundColor: "rgba(34,197,94,0.18)",
        color: "#22c55e",
      }
    : {
        backgroundColor: "rgba(148,163,184,0.18)",
        color: "#94a3b8",
      };

const workOrderStatusChipSx = (status) => {
  const normalized = (status || "").toLowerCase();
  if (normalized === "completed") {
    return { backgroundColor: "rgba(76,175,80,0.16)", color: "#4caf50" };
  }
  if (normalized === "in_progress") {
    return { backgroundColor: "rgba(255,152,0,0.16)", color: "#ff9800" };
  }
  if (normalized === "assigned") {
    return { backgroundColor: "rgba(255,152,0,0.16)", color: "#ff9800" };
  }
  return { backgroundColor: "rgba(158,158,158,0.16)", color: "#9e9e9e" };
};

const tableHeaderCellSx = {
  backgroundColor: (theme) =>
    theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
  color: "text.secondary",
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  fontSize: "11px",
  fontWeight: 600,
  borderBottom: "1px solid",
  borderColor: "divider",
};

function Vendors() {
  const [vendors, setVendors] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [specialtyFilter, setSpecialtyFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState(null);
  const [vendorForm, setVendorForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [expandedVendorId, setExpandedVendorId] = useState(null);
  const [formError, setFormError] = useState("");
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: "",
    severity: "success",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const vendorParams = specialtyFilter === "all" ? {} : { specialty: specialtyFilter };
      const [vendorsRes, workOrdersRes] = await Promise.all([
        getVendors(vendorParams),
        getWorkOrders({ ordering: "-created_at", page_size: 500 }),
      ]);
      setVendors(extractList(vendorsRes?.data));
      setWorkOrders(extractList(workOrdersRes?.data));
    } catch (err) {
      console.error("Failed to load vendors", err);
      setVendors([]);
      setWorkOrders([]);
      setSnackbar({
        open: true,
        severity: "error",
        message: "Unable to load vendors.",
      });
    } finally {
      setLoading(false);
    }
  }, [specialtyFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const workOrdersByVendor = useMemo(() => {
    const map = new Map();
    workOrders.forEach((order) => {
      const vendorId = order?.vendor_id || order?.vendor?.id || order?.vendor;
      if (!vendorId) return;
      if (!map.has(vendorId)) map.set(vendorId, []);
      map.get(vendorId).push(order);
    });
    return map;
  }, [workOrders]);

  const openCreateDialog = () => {
    setEditingVendor(null);
    setVendorForm(initialForm);
    setFormError("");
    setDialogOpen(true);
  };

  const openEditDialog = (vendor) => {
    setEditingVendor(vendor);
    setVendorForm({
      name: vendor?.name || "",
      company: vendor?.company || "",
      email: vendor?.email || "",
      phone: vendor?.phone || "",
      specialty: vendor?.specialty || "",
      hourly_rate: vendor?.hourly_rate ?? "",
      notes: vendor?.notes || "",
      is_active: Boolean(vendor?.is_active),
    });
    setFormError("");
    setDialogOpen(true);
  };

  const closeDialog = () => {
    if (saving) return;
    setDialogOpen(false);
    setFormError("");
  };

  const saveVendor = async () => {
    const name = vendorForm.name.trim();
    if (!name) {
      setFormError("Vendor name is required.");
      return;
    }

    const payload = {
      name,
      company: vendorForm.company.trim(),
      email: vendorForm.email.trim(),
      phone: vendorForm.phone.trim(),
      specialty: vendorForm.specialty,
      notes: vendorForm.notes.trim(),
      is_active: Boolean(vendorForm.is_active),
    };

    const hourlyRate = vendorForm.hourly_rate;
    if (hourlyRate !== "" && hourlyRate !== null && hourlyRate !== undefined) {
      const normalized = Number(hourlyRate);
      if (!Number.isFinite(normalized) || normalized < 0) {
        setFormError("Hourly rate must be a valid non-negative number.");
        return;
      }
      payload.hourly_rate = normalized;
    } else {
      payload.hourly_rate = null;
    }

    setSaving(true);
    setFormError("");
    try {
      if (editingVendor?.id) {
        await updateVendor(editingVendor.id, payload);
      } else {
        await createVendor(payload);
      }
      setDialogOpen(false);
      await loadData();
      setSnackbar({
        open: true,
        severity: "success",
        message: editingVendor ? "Vendor updated." : "Vendor created.",
      });
    } catch (err) {
      const detail =
        err?.response?.data?.detail ||
        err?.response?.data?.name?.[0] ||
        "Unable to save vendor.";
      setFormError(detail);
    } finally {
      setSaving(false);
    }
  };

  const removeVendor = async (vendor) => {
    if (!vendor?.id) return;
    const confirmed = window.confirm(`Delete vendor '${vendor.name || "this vendor"}'?`);
    if (!confirmed) return;

    try {
      await deleteVendor(vendor.id);
      if (expandedVendorId === vendor.id) {
        setExpandedVendorId(null);
      }
      await loadData();
      setSnackbar({
        open: true,
        severity: "success",
        message: "Vendor deleted.",
      });
    } catch (err) {
      setSnackbar({
        open: true,
        severity: "error",
        message: err?.response?.data?.detail || "Unable to delete vendor.",
      });
    }
  };

  const toggleExpanded = (vendorId) => {
    setExpandedVendorId((current) => (current === vendorId ? null : vendorId));
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <PageHeader
        title="Vendors"
        subtitle="Manage vendor relationships and assignment history."
        actions={(
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.2}>
            <TextField
              select
              size="small"
              value={specialtyFilter}
              onChange={(event) => setSpecialtyFilter(event.target.value)}
              sx={{ minWidth: 220 }}
              label="Specialty"
            >
              {SPECIALTY_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </TextField>
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={openCreateDialog}
              sx={{ textTransform: "none" }}
            >
              Add Vendor
            </Button>
          </Stack>
        )}
      />

      {loading ? (
        <Box sx={{ py: 10, display: "flex", justifyContent: "center" }}>
          <CircularProgress size={28} />
        </Box>
      ) : vendors.length === 0 ? (
        <Paper
          sx={{
            borderRadius: 2,
            border: "1px dashed",
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
        >
          <EmptyState
            icon={<Engineering />}
            title="No vendors yet"
            description="Add your trusted contractors and service providers to assign them to maintenance work orders."
            actionLabel="Add Vendor"
            onAction={openCreateDialog}
            actionVariant="contained"
            actionSx={{ backgroundColor: "#7c3aed" }}
            minHeight={260}
          />
        </Paper>
      ) : (
        <TableContainer
          component={Paper}
          sx={{
            bgcolor: "background.paper",
            "& .MuiTableBody-root .MuiTableCell-root": { color: "text.primary" },
            "& .MuiTableBody-root .MuiTableRow-root:hover": {
              backgroundColor: (theme) =>
                theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
            },
          }}
        >
          <Table>
            <TableHead>
              <TableRow>
                <TableCell sx={tableHeaderCellSx} />
                <TableCell sx={tableHeaderCellSx}>Name</TableCell>
                <TableCell sx={tableHeaderCellSx}>Company</TableCell>
                <TableCell sx={tableHeaderCellSx}>Specialty</TableCell>
                <TableCell sx={tableHeaderCellSx}>Phone</TableCell>
                <TableCell sx={tableHeaderCellSx}>Email</TableCell>
                <TableCell sx={tableHeaderCellSx}>Hourly Rate</TableCell>
                <TableCell sx={tableHeaderCellSx}>Status</TableCell>
                <TableCell align="right" sx={tableHeaderCellSx}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {vendors.map((vendor) => {
                const history = workOrdersByVendor.get(vendor.id) || [];
                const expanded = expandedVendorId === vendor.id;

                return (
                  <Fragment key={vendor.id}>
                    <TableRow hover>
                      <TableCell width={32}>
                        <IconButton size="small" onClick={() => toggleExpanded(vendor.id)}>
                          {expanded ? <ExpandLess fontSize="small" /> : <ExpandMore fontSize="small" />}
                        </IconButton>
                      </TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>{vendor.name || "-"}</TableCell>
                      <TableCell>{vendor.company || "-"}</TableCell>
                      <TableCell>{specialtyLabelMap[vendor.specialty] || "-"}</TableCell>
                      <TableCell>{vendor.phone || "-"}</TableCell>
                      <TableCell>{vendor.email || "-"}</TableCell>
                      <TableCell>{formatCurrency(vendor.hourly_rate)}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={vendor.is_active ? "Active" : "Inactive"}
                          sx={statusChipSx(vendor.is_active)}
                        />
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                          <IconButton size="small" onClick={() => openEditDialog(vendor)}>
                            <Edit fontSize="small" />
                          </IconButton>
                          <IconButton size="small" onClick={() => removeVendor(vendor)}>
                            <Delete fontSize="small" />
                          </IconButton>
                        </Stack>
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell colSpan={9} sx={{ py: 0 }}>
                        <Collapse in={expanded} timeout="auto" unmountOnExit>
                          <Box
                            sx={{
                              p: 2.2,
                              backgroundColor: (theme) =>
                                theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                            }}
                          >
                            <Typography sx={{ fontWeight: 600, mb: 1 }}>Work Order History</Typography>
                            {history.length === 0 ? (
                              <Typography sx={{ color: "text.secondary", fontSize: 14 }}>
                                No work orders for this vendor yet.
                              </Typography>
                            ) : (
                              <Stack spacing={1}>
                                {history.map((order) => (
                                  <Paper
                                    key={order.id}
                                    variant="outlined"
                                    sx={{
                                      p: 1.5,
                                      borderColor: "divider",
                                      backgroundColor: "background.paper",
                                    }}
                                  >
                                    <Stack
                                      direction={{ xs: "column", sm: "row" }}
                                      justifyContent="space-between"
                                      spacing={1}
                                    >
                                      <Box>
                                        <Typography sx={{ fontWeight: 600 }}>
                                          {order.title || "Work Order"}
                                        </Typography>
                                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                                          Scheduled: {formatDate(order.scheduled_date)} | Est: {formatCurrency(order.estimated_cost)} | Actual: {formatCurrency(order.actual_cost)}
                                        </Typography>
                                      </Box>
                                      <Chip
                                        size="small"
                                        label={(order.status || "unknown").replace("_", " ")}
                                        sx={workOrderStatusChipSx(order.status)}
                                      />
                                    </Stack>
                                  </Paper>
                                ))}
                              </Stack>
                            )}
                          </Box>
                        </Collapse>
                      </TableCell>
                    </TableRow>
                  </Fragment>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={dialogOpen} onClose={closeDialog} maxWidth="sm" fullWidth>
        <DialogTitle>{editingVendor ? "Edit Vendor" : "Add Vendor"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Name"
              value={vendorForm.name}
              onChange={(event) => setVendorForm((prev) => ({ ...prev, name: event.target.value }))}
              fullWidth
              required
            />
            <TextField
              label="Company"
              value={vendorForm.company}
              onChange={(event) => setVendorForm((prev) => ({ ...prev, company: event.target.value }))}
              fullWidth
            />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="Email"
                type="email"
                value={vendorForm.email}
                onChange={(event) => setVendorForm((prev) => ({ ...prev, email: event.target.value }))}
                fullWidth
              />
              <TextField
                label="Phone"
                value={vendorForm.phone}
                onChange={(event) => setVendorForm((prev) => ({ ...prev, phone: event.target.value }))}
                fullWidth
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                select
                label="Specialty"
                value={vendorForm.specialty}
                onChange={(event) => setVendorForm((prev) => ({ ...prev, specialty: event.target.value }))}
                fullWidth
              >
                <MenuItem value="">Not set</MenuItem>
                {SPECIALTY_OPTIONS.filter((option) => option.value !== "all").map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Hourly Rate"
                type="number"
                value={vendorForm.hourly_rate}
                onChange={(event) =>
                  setVendorForm((prev) => ({ ...prev, hourly_rate: event.target.value }))
                }
                fullWidth
                inputProps={{ min: 0, step: 0.01 }}
              />
            </Stack>
            <TextField
              label="Notes"
              value={vendorForm.notes}
              onChange={(event) => setVendorForm((prev) => ({ ...prev, notes: event.target.value }))}
              fullWidth
              multiline
              minRows={3}
            />
            <TextField
              select
              label="Status"
              value={vendorForm.is_active ? "active" : "inactive"}
              onChange={(event) =>
                setVendorForm((prev) => ({ ...prev, is_active: event.target.value === "active" }))
              }
              fullWidth
            >
              <MenuItem value="active">Active</MenuItem>
              <MenuItem value="inactive">Inactive</MenuItem>
            </TextField>
            {formError ? <Alert severity="error">{formError}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={saveVendor} disabled={saving}>
            {saving ? "Saving..." : editingVendor ? "Update" : "Create"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3500}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert
          severity={snackbar.severity}
          onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
          sx={{ width: "100%" }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default Vendors;
