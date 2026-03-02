import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputAdornment,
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
import {
  Add,
  Delete,
  Edit,
  Engineering,
  ExpandLess,
  ExpandMore,
} from "@mui/icons-material";
import SearchIcon from "@mui/icons-material/Search";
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

const neutralInputSx = {
  "& .MuiOutlinedInput-root": {
    "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: "#6B6B80" },
    "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "#6B6B80" },
  },
  "& .MuiInputLabel-root.Mui-focused": { color: "#6B6B80" },
};

const neutralSelectProps = {
  MenuProps: {
    PaperProps: {
      sx: {
        "& .MuiMenuItem-root": {
          fontSize: "0.8125rem",
          "&.Mui-selected": {
            backgroundColor: (t) =>
              t.palette.mode === "dark" ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
            "&:hover": {
              backgroundColor: (t) =>
                t.palette.mode === "dark" ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)",
            },
          },
        },
      },
    },
  },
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

const tableHeaderCellSx = {
  backgroundColor: "transparent",
  color: "text.secondary",
  textTransform: "none",
  letterSpacing: "0",
  fontSize: "0.75rem",
  fontWeight: 500,
  borderBottom: "1px solid",
  borderColor: "divider",
  py: 1.2,
};

function Vendors() {
  const [vendors, setVendors] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [specialtyFilter, setSpecialtyFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilterValue, setStatusFilterValue] = useState("all");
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
      const [vendorsRes, workOrdersRes] = await Promise.allSettled([
        getVendors(vendorParams),
        getWorkOrders(
          { ordering: "-created_at", page_size: 500 },
          { suppressGlobalError: true }
        ),
      ]);
      if (vendorsRes.status !== "fulfilled") {
        throw vendorsRes.reason || new Error("Unable to load vendors.");
      }

      setVendors(extractList(vendorsRes.value?.data));

      if (workOrdersRes.status === "fulfilled") {
        setWorkOrders(extractList(workOrdersRes.value?.data));
      } else {
        console.warn("Failed to load work orders for vendor history", workOrdersRes.reason);
        setWorkOrders([]);
        setSnackbar({
          open: true,
          severity: "warning",
          message: "Work order history is temporarily unavailable.",
        });
      }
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

  const filteredVendors = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return vendors.filter((vendor) => {
      if (statusFilterValue === "active" && !vendor.is_active) return false;
      if (statusFilterValue === "inactive" && vendor.is_active) return false;
      if (q) {
        const hay = [vendor.name, vendor.company, vendor.email, vendor.phone, vendor.specialty]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [vendors, searchTerm, statusFilterValue]);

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
    <Box
      sx={{
        maxWidth: 1320,
        mx: "auto",
        px: { xs: 2, md: 3 },
        pt: 3,
        pb: 3,
        color: "text.primary",
      }}
    >
      <PageHeader
        title="Vendors"
        subtitle="Manage vendor relationships and assignment history."
        actions={
          <Button
            variant="contained"
            size="small"
            startIcon={<Add />}
            onClick={openCreateDialog}
            sx={{
              bgcolor: "#111118",
              textTransform: "none",
              "&:hover": { bgcolor: "#2a2a35" },
            }}
          >
            Add Vendor
          </Button>
        }
      />

      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 1.5 }}>
        <FormControl size="small" sx={{ minWidth: 200, ...neutralInputSx }}>
          <Select
            value={specialtyFilter}
            displayEmpty
            renderValue={(v) => (v === "all" ? "All Specialties" : (specialtyLabelMap[v] || v))}
            onChange={(event) => setSpecialtyFilter(event.target.value)}
            {...neutralSelectProps}
          >
            {SPECIALTY_OPTIONS.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <FormControl size="small" sx={{ minWidth: 160, ...neutralInputSx }}>
          <Select
            value={statusFilterValue}
            displayEmpty
            renderValue={(v) =>
              v === "all" ? "All Statuses" : v === "active" ? "Active" : "Inactive"
            }
            onChange={(event) => setStatusFilterValue(event.target.value)}
            {...neutralSelectProps}
          >
            <MenuItem value="all">All Statuses</MenuItem>
            <MenuItem value="active">Active</MenuItem>
            <MenuItem value="inactive">Inactive</MenuItem>
          </Select>
        </FormControl>

        <TextField
          size="small"
          placeholder="Search vendors..."
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          inputProps={{ style: { fontSize: "0.8125rem" } }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ color: "text.secondary", fontSize: 18 }} />
              </InputAdornment>
            ),
          }}
          sx={{ minWidth: 240, ...neutralInputSx }}
        />
      </Box>

      {loading ? (
        <Box sx={{ py: 10, display: "flex", justifyContent: "center" }}>
          <CircularProgress size={28} />
        </Box>
      ) : filteredVendors.length === 0 ? (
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
            actionSx={{
              backgroundColor: "#111118",
              "&:hover": { backgroundColor: "#2a2a35" },
            }}
            minHeight={260}
          />
        </Paper>
      ) : (
        <TableContainer
          component={Paper}
          sx={{
            bgcolor: "background.paper",
          }}
        >
          <Table>
            <TableHead>
              <TableRow>
                <TableCell sx={tableHeaderCellSx} />
                <TableCell sx={tableHeaderCellSx}>Name</TableCell>
                <TableCell sx={tableHeaderCellSx}>Specialty</TableCell>
                <TableCell sx={tableHeaderCellSx}>Phone</TableCell>
                <TableCell sx={tableHeaderCellSx}>Email</TableCell>
                <TableCell sx={tableHeaderCellSx}>Work Orders</TableCell>
                <TableCell sx={tableHeaderCellSx}>Status</TableCell>
                <TableCell align="right" sx={tableHeaderCellSx}>
                  Actions
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredVendors.map((vendor) => {
                const history = workOrdersByVendor.get(vendor.id) || [];
                const expanded = expandedVendorId === vendor.id;

                return (
                  <Fragment key={vendor.id}>
                    <TableRow
                      hover={false}
                      sx={{
                        cursor: "pointer",
                        "& td": {
                          borderBottom: "1px solid",
                          borderColor: "divider",
                          fontSize: "0.8125rem",
                          color: "text.primary",
                          py: 1.1,
                          verticalAlign: "middle",
                        },
                        "&:hover": {
                          backgroundColor: (theme) =>
                            theme.palette.mode === "dark"
                              ? "rgba(255,255,255,0.05)"
                              : "rgba(0,0,0,0.04)",
                        },
                      }}
                    >
                      <TableCell width={32}>
                        <IconButton
                          size="small"
                          onClick={() => toggleExpanded(vendor.id)}
                          sx={{
                            color: "text.disabled",
                            "&:hover": { color: "text.primary", bgcolor: "transparent" },
                          }}
                        >
                          {expanded ? <ExpandLess sx={{ fontSize: 16 }} /> : <ExpandMore sx={{ fontSize: 16 }} />}
                        </IconButton>
                      </TableCell>

                      <TableCell sx={{ fontWeight: 600 }}>{vendor.name || "-"}</TableCell>
                      <TableCell>{specialtyLabelMap[vendor.specialty] || "-"}</TableCell>
                      <TableCell>{vendor.phone || "-"}</TableCell>
                      <TableCell>{vendor.email || "-"}</TableCell>
                      <TableCell>
                        {(() => {
                          const orders = workOrdersByVendor.get(vendor.id) || [];
                          const active = orders.filter((order) =>
                            ["assigned", "in_progress", "scheduled"].includes((order.status || "").toLowerCase())
                          ).length;
                          const total = orders.length;
                          if (total === 0) {
                            return (
                              <Typography sx={{ color: "text.disabled", fontSize: "0.8125rem" }}>-</Typography>
                            );
                          }
                          return (
                            <Typography sx={{ fontSize: "0.8125rem", color: "text.primary" }}>
                              {active > 0 ? (
                                <>
                                  <Typography component="span" sx={{ fontWeight: 600, color: "text.primary" }}>
                                    {active} active
                                  </Typography>
                                  {" / "}
                                  {total} total
                                </>
                              ) : (
                                `${total} total`
                              )}
                            </Typography>
                          );
                        })()}
                      </TableCell>
                      <TableCell>
                        {(() => {
                          const active = vendor.is_active;
                          const color = active ? "#16A34A" : "#6B7280";
                          const bg = active
                            ? "rgba(22,163,74,0.08)"
                            : "rgba(107,114,128,0.08)";
                          const label = active ? "Active" : "Inactive";
                          return (
                            <Box
                              sx={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 0.75,
                                px: 1,
                                py: 0.3,
                                borderRadius: 1,
                                backgroundColor: bg,
                                border: `1px solid ${color}18`,
                              }}
                            >
                              <Box
                                sx={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: "50%",
                                  backgroundColor: color,
                                  flexShrink: 0,
                                }}
                              />
                              <Typography sx={{ fontSize: "0.72rem", fontWeight: 600, color }}>
                                {label}
                              </Typography>
                            </Box>
                          );
                        })()}
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                          <IconButton
                            size="small"
                            onClick={() => openEditDialog(vendor)}
                            sx={{
                              color: "text.disabled",
                              "&:hover": { color: "text.primary", bgcolor: "transparent" },
                            }}
                          >
                            <Edit sx={{ fontSize: 16 }} />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => removeVendor(vendor)}
                            sx={{
                              color: "text.disabled",
                              "&:hover": { color: "error.main", bgcolor: "transparent" },
                            }}
                          >
                            <Delete sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Stack>
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell colSpan={8} sx={{ py: 0 }}>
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
                                      {(() => {
                                        const s = (order.status || "").toLowerCase();
                                        const config = {
                                          completed: {
                                            color: "#16A34A",
                                            bg: "rgba(22,163,74,0.08)",
                                            label: "Completed",
                                          },
                                          in_progress: {
                                            color: "#EA580C",
                                            bg: "rgba(234,88,12,0.08)",
                                            label: "In Progress",
                                          },
                                          assigned: {
                                            color: "#2563EB",
                                            bg: "rgba(37,99,235,0.08)",
                                            label: "Assigned",
                                          },
                                          scheduled: {
                                            color: "#2563EB",
                                            bg: "rgba(37,99,235,0.08)",
                                            label: "Scheduled",
                                          },
                                          cancelled: {
                                            color: "#6B7280",
                                            bg: "rgba(107,114,128,0.08)",
                                            label: "Cancelled",
                                          },
                                        };
                                        const c =
                                          config[s] || {
                                            color: "#6B7280",
                                            bg: "rgba(107,114,128,0.08)",
                                            label: order.status || "Unknown",
                                          };
                                        return (
                                          <Box
                                            sx={{
                                              display: "inline-flex",
                                              alignItems: "center",
                                              gap: 0.75,
                                              px: 1,
                                              py: 0.3,
                                              borderRadius: 1,
                                              backgroundColor: c.bg,
                                              border: `1px solid ${c.color}18`,
                                            }}
                                          >
                                            <Box
                                              sx={{
                                                width: 6,
                                                height: 6,
                                                borderRadius: "50%",
                                                backgroundColor: c.color,
                                              }}
                                            />
                                            <Typography
                                              sx={{
                                                fontSize: "0.72rem",
                                                fontWeight: 600,
                                                color: c.color,
                                              }}
                                            >
                                              {c.label}
                                            </Typography>
                                          </Box>
                                        );
                                      })()}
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

      <Dialog
        open={dialogOpen}
        onClose={closeDialog}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            backgroundColor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 3,
          },
        }}
      >
        <DialogTitle>{editingVendor ? "Edit Vendor" : "Add Vendor"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Name"
              value={vendorForm.name}
              onChange={(event) => setVendorForm((prev) => ({ ...prev, name: event.target.value }))}
              fullWidth
              required
              sx={neutralInputSx}
            />
            <TextField
              label="Company"
              value={vendorForm.company}
              onChange={(event) => setVendorForm((prev) => ({ ...prev, company: event.target.value }))}
              fullWidth
              sx={neutralInputSx}
            />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="Email"
                type="email"
                value={vendorForm.email}
                onChange={(event) => setVendorForm((prev) => ({ ...prev, email: event.target.value }))}
                fullWidth
                sx={neutralInputSx}
              />
              <TextField
                label="Phone"
                value={vendorForm.phone}
                onChange={(event) => setVendorForm((prev) => ({ ...prev, phone: event.target.value }))}
                fullWidth
                sx={neutralInputSx}
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                select
                label="Specialty"
                value={vendorForm.specialty}
                onChange={(event) =>
                  setVendorForm((prev) => ({ ...prev, specialty: event.target.value }))
                }
                fullWidth
                sx={neutralInputSx}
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
                sx={neutralInputSx}
              />
            </Stack>
            <TextField
              label="Notes"
              value={vendorForm.notes}
              onChange={(event) => setVendorForm((prev) => ({ ...prev, notes: event.target.value }))}
              fullWidth
              multiline
              minRows={3}
              sx={neutralInputSx}
            />
            <TextField
              select
              label="Status"
              value={vendorForm.is_active ? "active" : "inactive"}
              onChange={(event) =>
                setVendorForm((prev) => ({ ...prev, is_active: event.target.value === "active" }))
              }
              fullWidth
              sx={neutralInputSx}
            >
              <MenuItem value="active">Active</MenuItem>
              <MenuItem value="inactive">Inactive</MenuItem>
            </TextField>
            {formError ? <Alert severity="error">{formError}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={closeDialog}
            disabled={saving}
            sx={{ color: "text.secondary", textTransform: "none" }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={saveVendor}
            disabled={saving}
            sx={{
              bgcolor: "#111118",
              textTransform: "none",
              "&:hover": { bgcolor: "#2a2a35" },
            }}
          >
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
