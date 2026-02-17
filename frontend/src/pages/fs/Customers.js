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
  Divider,
  Drawer,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  Tab,
  Tabs,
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
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import {
  createCustomer,
  getCustomers,
  getEstimates,
  getVendorInvoices,
  getWorkOrders,
  updateCustomer,
} from "../../services/api";

const ACTIVE_JOB_STATES = new Set(["assigned", "accepted", "in_progress"]);

const statusStyleByState = {
  assigned: { backgroundColor: "rgba(251,191,36,0.2)", color: "#fcd34d" },
  accepted: { backgroundColor: "rgba(147,197,253,0.2)", color: "#93c5fd" },
  in_progress: { backgroundColor: "rgba(56,189,248,0.2)", color: "#7dd3fc" },
  completed: { backgroundColor: "rgba(16,185,129,0.2)", color: "#6ee7b7" },
  rejected: { backgroundColor: "rgba(239,68,68,0.2)", color: "#fca5a5" },
  draft: { backgroundColor: "rgba(148,163,184,0.2)", color: "#cbd5e1" },
  sent: { backgroundColor: "rgba(251,191,36,0.2)", color: "#fde68a" },
  viewed: { backgroundColor: "rgba(147,197,253,0.2)", color: "#93c5fd" },
  approved: { backgroundColor: "rgba(16,185,129,0.2)", color: "#86efac" },
  declined: { backgroundColor: "rgba(239,68,68,0.2)", color: "#fca5a5" },
  converted: { backgroundColor: "rgba(139,92,246,0.2)", color: "#c4b5fd" },
};

const sourceChoices = [
  "direct",
  "website",
  "referral",
  "phone",
  "walk-in",
  "social",
  "partner",
  "other",
];

const parseList = (response) => {
  const payload = response?.data;
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const asId = (value) => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return String(value.id ?? "");
  return String(value);
};

const normalize = (value) => (typeof value === "string" ? value.trim().toLowerCase() : "");

const toTitle = (value = "") => {
  const normalized = normalize(value);
  if (!normalized) return "";
  return normalized
    .split(/[\s_-]+/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
};

const formatSourceLabel = (value = "") => {
  const normalized = normalize(value);
  if (!normalized) return "Direct";
  if (normalized === "walk-in") return "Walk-In";
  return toTitle(normalized);
};

const formatCurrency = (value) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const formatDate = (value) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
};

const formatDateTime = (value) => {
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

const formatAddress = (customer) => {
  const values = [
    customer.address_line1,
    customer.address_line2,
    customer.city,
    customer.state,
    customer.zip_code,
  ].map((value) => String(value || "").trim());
  return values.filter(Boolean).join(", ");
};

const formatCityState = (customer) => [customer.city, customer.state].filter(Boolean).join(", ");

const fullName = (customer) => {
  const first = String(customer.first_name || "").trim();
  const last = String(customer.last_name || "").trim();
  const full = `${first} ${last}`.trim();
  return full || `Customer #${customer.id || "Unknown"}`;
};

const getLastServiceDate = (jobs) => {
  if (!Array.isArray(jobs) || jobs.length === 0) return "";
  const candidate = jobs
    .map((job) => new Date(job?.completed_date || job?.updated_at || job?.created_at || 0))
    .filter((value) => !Number.isNaN(value.getTime()))
    .sort((a, b) => b - a)[0];
  return candidate ? candidate.toISOString() : "";
};

const isCurrentMonth = (value) => {
  if (!value) return false;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  const now = new Date();
  return parsed.getUTCFullYear() === now.getUTCFullYear() && parsed.getUTCMonth() === now.getUTCMonth();
};

const baseForm = {
  first_name: "",
  last_name: "",
  company_name: "",
  email: "",
  phone: "",
  address_line1: "",
  address_line2: "",
  city: "",
  state: "",
  zip_code: "",
  source: "direct",
  notes: "",
  tags: "",
};

function FSCustomers() {
  const [customers, setCustomers] = useState([]);
  const [workOrders, setWorkOrders] = useState([]);
  const [estimates, setEstimates] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState("");

  const [detailOpen, setDetailOpen] = useState(false);
  const [activeCustomer, setActiveCustomer] = useState(null);
  const [detailTab, setDetailTab] = useState(0);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState(null);
  const [form, setForm] = useState(baseForm);
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [snack, setSnack] = useState({ open: false, message: "", severity: "success" });

  const customerSourceOptions = useMemo(() => {
    const seen = new Set(sourceChoices);
    customers.forEach((customer) => {
      const source = normalize(customer.source);
      if (source) seen.add(source);
    });

    return [
      { value: "", label: "All Sources" },
      ...Array.from(seen)
        .filter(Boolean)
        .sort()
        .map((source) => ({ value: source, label: formatSourceLabel(source) })),
    ];
  }, [customers]);

  const dialogSourceOptions = useMemo(() => {
    const currentSource = normalize(form.source);
    const options = new Set(sourceChoices);
    if (currentSource) options.add(currentSource);

    const order = [];
    options.forEach((source) => {
      if (source) {
        order.push({ value: source, label: formatSourceLabel(source) });
      }
    });

    return order.sort((a, b) => a.label.localeCompare(b.label));
  }, [form.source]);

  const showSnack = useCallback((message, severity = "success") => {
    setSnack({ open: true, message, severity });
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [customersRes, estimatesRes, workOrdersRes] = await Promise.all([
        getCustomers(),
        getEstimates(),
        getWorkOrders(),
      ]);
      setCustomers(parseList(customersRes));
      setEstimates(parseList(estimatesRes));
      setWorkOrders(parseList(workOrdersRes));

      try {
        const invoicesRes = await getVendorInvoices();
        setInvoices(parseList(invoicesRes));
      } catch (invoiceErr) {
        console.error("Vendor invoice endpoint unavailable", invoiceErr);
        setInvoices([]);
      }
    } catch (err) {
      console.error(err);
      setError("Unable to load customers.");
      setCustomers([]);
      setWorkOrders([]);
      setEstimates([]);
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const jobsByCustomer = useMemo(() => {
    const workOrderById = {};
    workOrders.forEach((order) => {
      if (order?.id) workOrderById[asId(order.id)] = order;
    });

    const byCustomer = {};
    const seen = new Set();

    estimates.forEach((estimate) => {
      const customerId = asId(estimate.customer?.id || estimate.customer);
      if (!customerId) return;
      const converted = estimate.converted_job;
      if (!converted) return;

      const jobId = asId(converted);
      if (!jobId) return;
      const key = `${customerId}:${jobId}`;
      if (seen.has(key)) return;
      seen.add(key);

      const jobFromEstimate = workOrderById[jobId] || converted;
      const job = {
        id: jobId,
        ...jobFromEstimate,
      };

      if (!byCustomer[customerId]) byCustomer[customerId] = [];
      byCustomer[customerId].push(job);
    });

    return byCustomer;
  }, [estimates, workOrders]);

  const estimatesByCustomer = useMemo(() => {
    const byCustomer = {};
    estimates.forEach((estimate) => {
      const customerId = asId(estimate.customer?.id || estimate.customer);
      if (!customerId) return;
      if (!byCustomer[customerId]) byCustomer[customerId] = [];
      byCustomer[customerId].push(estimate);
    });
    return byCustomer;
  }, [estimates]);

  const invoicesByJobId = useMemo(() => {
    const byJob = {};
    invoices.forEach((invoice) => {
      const jobId = asId(invoice.work_order?.id || invoice.work_order);
      if (!jobId) return;
      if (!byJob[jobId]) byJob[jobId] = [];
      byJob[jobId].push(invoice);
    });
    return byJob;
  }, [invoices]);

  const stats = useMemo(() => {
    const totalCustomers = customers.length;
    const newThisMonth = customers.filter((customer) => isCurrentMonth(customer.created_at)).length;

    let withActiveJobs = 0;
    let totalRevenue = 0;

    customers.forEach((customer) => {
      const jobList = jobsByCustomer[asId(customer.id)] || [];
      if (jobList.some((job) => ACTIVE_JOB_STATES.has(normalize(job.status)))) {
        withActiveJobs += 1;
      }

      jobList.forEach((job) => {
        if (normalize(job.status) === "completed") {
          totalRevenue += Number(job.actual_cost ?? job.estimated_cost ?? 0);
        }
      });
    });

    return {
      totalCustomers,
      newThisMonth,
      withActiveJobs,
      totalRevenue,
    };
  }, [customers, jobsByCustomer]);

  const customerRows = useMemo(() => {
    const term = normalize(search);

    return customers.filter((customer) => {
      if (sourceFilter && normalize(customer.source) !== normalize(sourceFilter)) return false;
      if (!term) return true;

      const values = [
        fullName(customer),
        customer.company_name,
        customer.email,
        customer.phone,
        customer.city,
        customer.state,
        customer.zip_code,
        customer.source,
        String(customer.notes || ""),
        Array.isArray(customer.tags) ? customer.tags.join(" ") : "",
      ];

      const haystack = values
        .filter(Boolean)
        .map((value) => normalize(value))
        .join(" ");

      return haystack.includes(term);
    });
  }, [customers, sourceFilter, search]);

  const activeCustomerJobs = useMemo(() => {
    if (!activeCustomer) return [];
    return jobsByCustomer[asId(activeCustomer.id)] || [];
  }, [activeCustomer, jobsByCustomer]);

  const activeCustomerEstimates = useMemo(() => {
    if (!activeCustomer) return [];
    return estimatesByCustomer[asId(activeCustomer.id)] || [];
  }, [activeCustomer, estimatesByCustomer]);

  const activeCustomerInvoices = useMemo(() => {
    if (!activeCustomer || activeCustomerJobs.length === 0) return [];

    const jobIds = new Set(activeCustomerJobs.map((job) => asId(job.id)));
    const ids = Array.from(jobIds);
    return ids.flatMap((jobId) => invoicesByJobId[jobId] || []);
  }, [activeCustomer, activeCustomerJobs, invoicesByJobId]);

  const openCreate = () => {
    setEditingCustomerId(null);
    setForm(baseForm);
    setFormErrors({});
    setDialogOpen(true);
  };

  const openEdit = (customer) => {
    setEditingCustomerId(customer.id);
    setForm({
      first_name: customer.first_name || "",
      last_name: customer.last_name || "",
      company_name: customer.company_name || "",
      email: customer.email || "",
      phone: customer.phone || "",
      address_line1: customer.address_line1 || "",
      address_line2: customer.address_line2 || "",
      city: customer.city || "",
      state: customer.state || "",
      zip_code: customer.zip_code || "",
      source: customer.source || "direct",
      notes: customer.notes || "",
      tags: Array.isArray(customer.tags) ? customer.tags.join(", ") : "",
    });
    setFormErrors({});
    setDialogOpen(true);
    setDetailOpen(false);
  };

  const openCustomerDetails = (customer) => {
    setActiveCustomer(customer);
    setDetailTab(0);
    setDetailOpen(true);
  };

  const closeCustomerDetails = () => {
    setDetailOpen(false);
    setActiveCustomer(null);
    setDetailTab(0);
  };

  const validate = () => {
    const errors = {};
    if (!normalize(form.first_name)) errors.first_name = "First name is required.";
    if (!normalize(form.last_name)) errors.last_name = "Last name is required.";
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(form.email).trim())) {
      errors.email = "Enter a valid email address.";
    }
    if (form.phone && String(form.phone).trim().length < 6) {
      errors.phone = "Enter a valid phone number.";
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const submitCustomer = async () => {
    if (!validate()) return;

    setSaving(true);
    const payload = {
      first_name: String(form.first_name).trim(),
      last_name: String(form.last_name).trim(),
      company_name: String(form.company_name).trim(),
      email: String(form.email).trim(),
      phone: String(form.phone).trim(),
      address_line1: String(form.address_line1).trim(),
      address_line2: String(form.address_line2).trim(),
      city: String(form.city).trim(),
      state: String(form.state).trim(),
      zip_code: String(form.zip_code).trim(),
      source: String(form.source || "direct").trim(),
      notes: String(form.notes).trim(),
      tags: String(form.tags)
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    };

    try {
      if (editingCustomerId) {
        await updateCustomer(editingCustomerId, payload);
        showSnack("Customer updated.");
      } else {
        await createCustomer(payload);
        showSnack("Customer added.");
      }
      setDialogOpen(false);
      await loadData();
    } catch (err) {
      console.error(err);
      showSnack("Could not save customer.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2, py: 2 }}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "stretch", sm: "center" }}
        spacing={1.5}
      >
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700, color: "text.primary" }}>
            Customers
          </Typography>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Manage your customer database and service history
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={openCreate}>
          + Add Customer
        </Button>
      </Stack>

      <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(96,165,250,0.35)", backgroundColor: "rgba(59,130,246,0.08)" }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Total Customers
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "white", fontWeight: 700 }}>
            {stats.totalCustomers}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(251,191,36,0.35)", backgroundColor: "rgba(251,191,36,0.08)" }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            New This Month
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "#fbbf24", fontWeight: 700 }}>
            {stats.newThisMonth}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(56,189,248,0.35)", backgroundColor: "rgba(56,189,248,0.08)" }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            With Active Jobs
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "#38bdf8", fontWeight: 700 }}>
            {stats.withActiveJobs}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(16,185,129,0.35)", backgroundColor: "rgba(16,185,129,0.08)" }}>
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Total Revenue
          </Typography>
          <Typography sx={{ mt: 1, fontSize: 24, color: "#6ee7b7", fontWeight: 700 }}>
            {formatCurrency(stats.totalRevenue)}
          </Typography>
        </Paper>
      </Stack>

      <Paper sx={{ p: 2 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} sx={{ alignItems: "stretch" }}>
          <TextField
            fullWidth
            size="small"
            label="Search"
            placeholder="Search by name, email, phone, city, state..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon sx={{ color: "text.secondary", fontSize: 18 }} />
                </InputAdornment>
              ),
            }}
          />
          <FormControl sx={{ minWidth: 220 }} size="small">
            <InputLabel>Source</InputLabel>
            <Select value={sourceFilter} label="Source" onChange={(event) => setSourceFilter(event.target.value)}>
              {customerSourceOptions.map((option) => (
                <MenuItem key={option.value || "all"} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>
      </Paper>

      {error ? <Alert severity="error">{error}</Alert> : null}

      <Paper sx={{ border: "1px solid rgba(148,163,184,0.2)" }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Company</TableCell>
                <TableCell>Email</TableCell>
                <TableCell>Phone</TableCell>
                <TableCell>Address</TableCell>
                <TableCell align="center">Jobs</TableCell>
                <TableCell>Last Service Date</TableCell>
                <TableCell>Source</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                    <CircularProgress size={22} />
                  </TableCell>
                </TableRow>
              ) : customerRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 6, color: "text.secondary" }}>
                    No customers found.
                  </TableCell>
                </TableRow>
              ) : (
                customerRows.map((customer) => {
                  const customerId = asId(customer.id);
                  const customerJobs = jobsByCustomer[customerId] || [];
                  const count = customerJobs.length;
                  const lastService = getLastServiceDate(customerJobs);

                  return (
                    <TableRow
                      key={customerId || `customer-${count}`}
                      hover
                      onClick={() => openCustomerDetails(customer)}
                      sx={{ cursor: "pointer" }}
                    >
                      <TableCell sx={{ color: "text.primary", fontWeight: 600 }}>{fullName(customer)}</TableCell>
                      <TableCell>{customer.company_name || "—"}</TableCell>
                      <TableCell>{customer.email || "—"}</TableCell>
                      <TableCell>{customer.phone || "—"}</TableCell>
                      <TableCell>{formatCityState(customer) || "—"}</TableCell>
                      <TableCell align="center">{count}</TableCell>
                      <TableCell>{formatDate(lastService)}</TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={formatSourceLabel(customer.source || "direct")}
                          sx={{ backgroundColor: "rgba(139,92,246,0.16)", color: "#c4b5fd", textTransform: "capitalize" }}
                        />
                      </TableCell>
                      <TableCell align="right">
                        <Stack
                          direction="row"
                          spacing={0.5}
                          justifyContent="flex-end"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <IconButton
                            size="small"
                            onClick={() => openEdit(customer)}
                            title="Edit customer"
                            sx={{ color: "text.secondary" }}
                          >
                            <EditRoundedIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>{editingCustomerId ? "Edit Customer" : "Add Customer"}</DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 1.5, pt: 1.5 }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <TextField
              label="First Name"
              fullWidth
              size="small"
              value={form.first_name}
              onChange={(event) => setForm((prev) => ({ ...prev, first_name: event.target.value }))}
              error={Boolean(formErrors.first_name)}
              helperText={formErrors.first_name}
            />
            <TextField
              label="Last Name"
              fullWidth
              size="small"
              value={form.last_name}
              onChange={(event) => setForm((prev) => ({ ...prev, last_name: event.target.value }))}
              error={Boolean(formErrors.last_name)}
              helperText={formErrors.last_name}
            />
          </Stack>

          <TextField
            label="Company Name"
            fullWidth
            size="small"
            value={form.company_name}
            onChange={(event) => setForm((prev) => ({ ...prev, company_name: event.target.value }))}
          />

          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <TextField
              label="Email"
              type="email"
              fullWidth
              size="small"
              value={form.email}
              onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
              error={Boolean(formErrors.email)}
              helperText={formErrors.email}
            />
            <TextField
              label="Phone"
              fullWidth
              size="small"
              value={form.phone}
              onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))}
              error={Boolean(formErrors.phone)}
              helperText={formErrors.phone}
            />
          </Stack>

          <TextField
            label="Address Line 1"
            fullWidth
            size="small"
            value={form.address_line1}
            onChange={(event) => setForm((prev) => ({ ...prev, address_line1: event.target.value }))}
          />
          <TextField
            label="Address Line 2"
            fullWidth
            size="small"
            value={form.address_line2}
            onChange={(event) => setForm((prev) => ({ ...prev, address_line2: event.target.value }))}
          />

          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <TextField
              label="City"
              fullWidth
              size="small"
              value={form.city}
              onChange={(event) => setForm((prev) => ({ ...prev, city: event.target.value }))}
            />
            <TextField
              label="State"
              fullWidth
              size="small"
              value={form.state}
              onChange={(event) => setForm((prev) => ({ ...prev, state: event.target.value }))}
            />
            <TextField
              label="ZIP"
              fullWidth
              size="small"
              value={form.zip_code}
              onChange={(event) => setForm((prev) => ({ ...prev, zip_code: event.target.value }))}
            />
          </Stack>

          <FormControl fullWidth size="small">
            <InputLabel>Source</InputLabel>
            <Select
              value={form.source || "direct"}
              label="Source"
              onChange={(event) => setForm((prev) => ({ ...prev, source: event.target.value }))}
            >
              {dialogSourceOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField
            label="Notes"
            multiline
            minRows={3}
            fullWidth
            size="small"
            value={form.notes}
            onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
          />
          <TextField
            label="Tags (comma-separated)"
            fullWidth
            size="small"
            value={form.tags}
            onChange={(event) => setForm((prev) => ({ ...prev, tags: event.target.value }))}
            placeholder="Residential, Commercial, Roof repair"
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2, pt: 1 }}>
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button variant="contained" onClick={submitCustomer} disabled={saving}>
            {saving ? <CircularProgress size={16} /> : "Save Customer"}
          </Button>
        </DialogActions>
      </Dialog>

      <Drawer
        anchor="right"
        open={detailOpen}
        onClose={closeCustomerDetails}
        PaperProps={{ sx: { width: { xs: "100%", md: 520 }, borderLeft: "1px solid rgba(148,163,184,0.2)" } }}
      >
        {activeCustomer ? (
          <Box sx={{ height: "100%", display: "flex", flexDirection: "column" }}>
            <Box sx={{ p: 2.5, borderBottom: "1px solid rgba(148,163,184,0.2)", position: "relative" }}>
              <IconButton
                onClick={closeCustomerDetails}
                size="small"
                sx={{ position: "absolute", right: 8, top: 8, color: "text.secondary" }}
              >
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
              <Typography variant="h6" sx={{ pr: 4, color: "text.primary", fontWeight: 700 }}>
                {fullName(activeCustomer)}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                {activeCustomer.company_name || "No company name"}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ mt: 1.5, flexWrap: "wrap", rowGap: 0.5 }}>
                {activeCustomer.email ? <Chip size="small" label={activeCustomer.email} /> : null}
                {activeCustomer.phone ? <Chip size="small" label={activeCustomer.phone} /> : null}
                {activeCustomer.source ? <Chip size="small" label={formatSourceLabel(activeCustomer.source)} /> : null}
              </Stack>
              <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 1 }}>
                {formatAddress(activeCustomer) || "No address on file"}
              </Typography>
              <Button
                size="small"
                sx={{ mt: 1.5 }}
                startIcon={<EditRoundedIcon />}
                onClick={() => openEdit(activeCustomer)}
              >
                Edit Customer
              </Button>
            </Box>

            <Tabs
              value={detailTab}
              onChange={(_, next) => setDetailTab(next)}
              variant="fullWidth"
              sx={{ borderBottom: "1px solid rgba(148,163,184,0.2)" }}
            >
              <Tab label="Overview" />
              <Tab label="Jobs" />
              <Tab label="Estimates" />
              <Tab label="Invoices" />
            </Tabs>

            <Box
              sx={{ p: 2.5, flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 1.8 }}
            >
              {detailTab === 0 ? (
                <>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600, color: "text.primary" }}>
                    Address
                  </Typography>
                  <Typography sx={{ color: "text.secondary" }}>{formatAddress(activeCustomer) || "No address on file."}</Typography>

                  <Divider />

                  <Typography variant="subtitle2" sx={{ fontWeight: 600, color: "text.primary" }}>
                    Notes
                  </Typography>
                  <Typography sx={{ color: "text.secondary", lineHeight: 1.7 }}>
                    {activeCustomer.notes || "No notes yet."}
                  </Typography>

                  <Divider />

                  <Typography variant="subtitle2" sx={{ fontWeight: 600, color: "text.primary" }}>
                    Tags
                  </Typography>
                  <Stack direction="row" spacing={0.8} flexWrap="wrap">
                    {Array.isArray(activeCustomer.tags) && activeCustomer.tags.length > 0 ? (
                      activeCustomer.tags.map((tag) => (
                        <Chip key={`${activeCustomer.id}-tag-${tag}`} size="small" label={String(tag)} />
                      ))
                    ) : (
                      <Typography sx={{ color: "text.secondary" }}>No tags set.</Typography>
                    )}
                  </Stack>
                </>
              ) : null}

              {detailTab === 1 ? (
                !activeCustomerJobs.length ? (
                  <Typography color="text.secondary">No jobs found for this customer.</Typography>
                ) : (
                  <TableContainer component={Paper} sx={{ border: "1px solid rgba(148,163,184,0.2)" }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Job</TableCell>
                          <TableCell>Status</TableCell>
                          <TableCell align="right">Amount</TableCell>
                          <TableCell>Last Update</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {activeCustomerJobs
                          .slice()
                          .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
                          .map((job) => (
                            <TableRow key={job.id}>
                              <TableCell>{job.title || `Job #${job.id}`}</TableCell>
                              <TableCell>
                                <Chip
                                  size="small"
                                  label={job.status || "draft"}
                                  sx={{
                                    ...statusStyleByState[job.status || "draft"],
                                    textTransform: "capitalize",
                                    fontSize: "0.7rem",
                                    height: 20,
                                    fontWeight: 600,
                                  }}
                                />
                              </TableCell>
                              <TableCell align="right">{formatCurrency(job.actual_cost ?? job.estimated_cost ?? 0)}</TableCell>
                              <TableCell>{formatDateTime(job.updated_at || job.created_at)}</TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )
              ) : null}

              {detailTab === 2 ? (
                !activeCustomerEstimates.length ? (
                  <Typography color="text.secondary">No estimates found for this customer.</Typography>
                ) : (
                  <TableContainer component={Paper} sx={{ border: "1px solid rgba(148,163,184,0.2)" }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Estimate</TableCell>
                          <TableCell>Status</TableCell>
                          <TableCell align="right">Total</TableCell>
                          <TableCell>Created</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {activeCustomerEstimates
                          .slice()
                          .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
                          .map((estimate) => (
                            <TableRow key={estimate.id}>
                              <TableCell>{estimate.estimate_number || `EST-${estimate.id}`}</TableCell>
                              <TableCell>
                                <Chip
                                  size="small"
                                  label={estimate.status || "draft"}
                                  sx={{
                                    ...statusStyleByState[estimate.status || "draft"],
                                    textTransform: "capitalize",
                                    fontSize: "0.7rem",
                                    height: 20,
                                    fontWeight: 600,
                                  }}
                                />
                              </TableCell>
                              <TableCell align="right">{formatCurrency(estimate.total || 0)}</TableCell>
                              <TableCell>{formatDate(estimate.created_at)}</TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )
              ) : null}

              {detailTab === 3 ? (
                !activeCustomerInvoices.length ? (
                  <Typography color="text.secondary">No invoices found for this customer.</Typography>
                ) : (
                  <TableContainer component={Paper} sx={{ border: "1px solid rgba(148,163,184,0.2)" }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Invoice</TableCell>
                          <TableCell>Status</TableCell>
                          <TableCell align="right">Amount</TableCell>
                          <TableCell>Submitted</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {activeCustomerInvoices
                          .slice()
                          .sort((a, b) => new Date(b.submitted_at || 0) - new Date(a.submitted_at || 0))
                          .map((invoice) => (
                            <TableRow key={invoice.id}>
                              <TableCell>{invoice.invoice_number || `Invoice ${invoice.id}`}</TableCell>
                              <TableCell>
                                <Chip
                                  size="small"
                                  label={invoice.status || "submitted"}
                                  sx={{
                                    ...statusStyleByState[invoice.status || "submitted"],
                                    textTransform: "capitalize",
                                    fontSize: "0.7rem",
                                    height: 20,
                                    fontWeight: 600,
                                  }}
                                />
                              </TableCell>
                              <TableCell align="right">{formatCurrency(invoice.amount || 0)}</TableCell>
                              <TableCell>{formatDate(invoice.submitted_at || invoice.created_at)}</TableCell>
                            </TableRow>
                          ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )
              ) : null}
            </Box>
          </Box>
        ) : null}
      </Drawer>

      <Snackbar
        open={snack.open}
        autoHideDuration={3000}
        onClose={() => setSnack((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert severity={snack.severity} sx={{ width: "100%" }}>
          {snack.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default FSCustomers;
