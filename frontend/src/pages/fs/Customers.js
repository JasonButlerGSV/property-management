import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Avatar,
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
  Link,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Paper,
  Select,
  TableSortLabel,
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
  Tooltip,
  Typography,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import AttachMoneyRoundedIcon from "@mui/icons-material/AttachMoneyRounded";
import AddCircleOutlineRoundedIcon from "@mui/icons-material/AddCircleOutlineRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import MailOutlineRoundedIcon from "@mui/icons-material/MailOutlineRounded";
import MoreVertRoundedIcon from "@mui/icons-material/MoreVertRounded";
import PeopleRoundedIcon from "@mui/icons-material/People";
import PersonAddRoundedIcon from "@mui/icons-material/PersonAdd";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import VisibilityRoundedIcon from "@mui/icons-material/Visibility";
import WorkRoundedIcon from "@mui/icons-material/Work";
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

const CUSTOMER_FILTERS = [
  { value: "all", label: "All" },
  { value: "commercial", label: "Commercial" },
  { value: "residential", label: "Residential" },
  { value: "with_active_jobs", label: "With Active Jobs" },
  { value: "inactive", label: "Inactive" },
];

const SORT_PRESETS = [
  { value: "name_az", label: "Name A-Z", field: "name", direction: "asc" },
  { value: "newest_first", label: "Newest First", field: "created", direction: "desc" },
  { value: "most_jobs", label: "Most Jobs", field: "jobs", direction: "desc" },
  { value: "highest_revenue", label: "Highest Revenue", field: "revenue", direction: "desc" },
];

const INACTIVE_DAYS = 90;
const INACTIVE_WINDOW_MS = INACTIVE_DAYS * 24 * 60 * 60 * 1000;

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

const relativeTimeFormatter = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });

const formatRelativeDate = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";

  const diffSeconds = (parsed.getTime() - Date.now()) / 1000;
  const units = [
    ["year", 60 * 60 * 24 * 365],
    ["month", 60 * 60 * 24 * 30],
    ["day", 60 * 60 * 24],
    ["hour", 60 * 60],
    ["minute", 60],
    ["second", 1],
  ];

  for (const [unit, secondsInUnit] of units) {
    const amount = diffSeconds / secondsInUnit;
    if (Math.abs(amount) >= 1) {
      return relativeTimeFormatter.format(Math.round(amount), unit);
    }
  }

  return "just now";
};

const formatPhone = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";

  const normalized = digits.startsWith("1") ? digits.slice(1) : digits;
  if (normalized.length === 10) {
    return `(${normalized.slice(0, 3)}) ${normalized.slice(3, 6)}-${normalized.slice(6)}`;
  }

  if (normalized.length > 10) {
    return `+${normalized.slice(0, -10)} (${normalized.slice(-10, -7)}) ${normalized.slice(-7, -4)}-${normalized.slice(-4)}`;
  }

  return value ? String(value).trim() : "";
};

const avatarBgFromName = (value) => {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) return "hsl(220, 70%, 45%)";

  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) % 360;
  }
  return `hsl(${hash}, 65%, 45%)`;
};

const getSortValueForPreset = (field, direction) => {
  const preset = SORT_PRESETS.find((item) => item.field === field && item.direction === direction);
  return preset?.value || "name_az";
};

const getCustomerType = (customer) => normalize(customer.type || customer.customer_type || "");

const formatDate = (value) => {
  if (!value) return "�";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "�";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
};

const formatDateTime = (value) => {
  if (!value) return "�";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "�";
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

const monthYearFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
});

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
  customerType: "",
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
  const [customerFilter, setCustomerFilter] = useState("all");
  const [sortBy, setSortBy] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [sortPreset, setSortPreset] = useState("name_az");

  const [actionMenuAnchor, setActionMenuAnchor] = useState(null);
  const [actionMenuCustomer, setActionMenuCustomer] = useState(null);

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

  const customerRows = useMemo(() => {
    const now = Date.now();
    return customers.map((customer) => {
      const customerId = asId(customer.id);
      const customerJobs = jobsByCustomer[customerId] || [];
      const jobCount = customerJobs.length;
      const lastService = getLastServiceDate(customerJobs);
      const lastServiceDate = lastService ? new Date(lastService) : null;
      const hasLastService = Boolean(lastServiceDate && !Number.isNaN(lastServiceDate.getTime()));
      const activeJobs = customerJobs.some((job) => ACTIVE_JOB_STATES.has(normalize(job.status)));
      const revenue = customerJobs.reduce(
        (sum, job) => sum + (normalize(job.status) === "completed" ? Number(job.actual_cost ?? job.estimated_cost ?? 0) : 0),
        0
      );
      const jobRevenueTotal = customerJobs.reduce(
        (sum, job) => sum + Number(job.actual_cost ?? job.estimated_cost ?? 0),
        0
      );

      const createdAt = new Date(customer.created_at || 0);
      const isCreatedAtValid = !Number.isNaN(createdAt.getTime());
      const displayName = fullName(customer);
      const companyName = String(customer.company_name || "").trim();
      const customerType = getCustomerType(customer);
      const isInactive = !activeJobs && (!hasLastService || lastServiceDate.getTime() < now - INACTIVE_WINDOW_MS);

      return {
        ...customer,
        _id: customerId,
        _jobs: customerJobs,
        _jobCount: jobCount,
        _activeJobs: activeJobs,
        _revenue: revenue,
        _jobRevenueTotal: jobRevenueTotal,
        _lastService: lastService,
        _customerType: customerType,
        _lastServiceDate: hasLastService ? lastServiceDate : null,
        _displayName: displayName,
        _companyName: companyName,
        _hasNoService: !hasLastService,
        _isInactive: isInactive,
        _isCommercial: customerType === "commercial",
        _isResidential: customerType === "residential",
        _cityState: formatCityState(customer),
        _fullAddress: formatAddress(customer),
        _createdAt: isCreatedAtValid ? createdAt : null,
      };
    });
  }, [customers, jobsByCustomer]);

  const stats = useMemo(() => {
    const totalCustomers = customerRows.length;
    const newThisMonth = customers.filter((customer) => isCurrentMonth(customer.created_at)).length;
    const withActiveJobs = customerRows.filter((row) => row._activeJobs).length;
    const totalRevenue = customerRows.reduce((sum, row) => sum + row._revenue, 0);
    const jobsWithRevenueData = customerRows.reduce((sum, row) => sum + row._jobCount, 0);
    const revenueTotalAcrossJobs = customerRows.reduce((sum, row) => sum + row._jobRevenueTotal, 0);

    return {
      totalCustomers,
      newThisMonth,
      withActiveJobs,
      totalRevenue,
      avgJobValue: jobsWithRevenueData ? revenueTotalAcrossJobs / jobsWithRevenueData : null,
    };
  }, [customerRows, customers]);

  const visibleRows = useMemo(() => {
    const term = normalize(search);
    const filtered = customerRows.filter((row) => {
      if (sourceFilter && normalize(row.source) !== normalize(sourceFilter)) return false;

      if (customerFilter === "commercial") {
        if (!row._isCommercial) return false;
      } else if (customerFilter === "residential") {
        if (!row._isResidential) return false;
      } else if (customerFilter === "with_active_jobs") {
        if (!row._activeJobs) return false;
      } else if (customerFilter === "inactive") {
        if (!row._isInactive) return false;
      }

      if (!term) return true;

      const values = [
        row._displayName,
        row._companyName,
        row.email,
        row.phone,
        row.city,
        row.state,
        row.zip_code,
        row.source,
        String(row.notes || ""),
        Array.isArray(row.tags) ? row.tags.join(" ") : "",
        row._customerType,
      ];

      const haystack = values
        .filter(Boolean)
        .map((value) => normalize(value))
        .join(" ");

      return haystack.includes(term);
    });

    const sortOrder = [...filtered].sort((a, b) => {
      let result = 0;

      switch (sortBy) {
        case "name": {
          result = a._displayName.localeCompare(b._displayName);
          break;
        }
        case "company": {
          result = a._companyName.localeCompare(b._companyName);
          break;
        }
        case "email": {
          result = normalize(a.email).localeCompare(normalize(b.email));
          break;
        }
        case "phone": {
          result = normalize(a.phone).localeCompare(normalize(b.phone));
          break;
        }
        case "address": {
          result = a._cityState.localeCompare(b._cityState);
          break;
        }
        case "jobs": {
          result = a._jobCount - b._jobCount;
          break;
        }
        case "lastService": {
          const left = a._lastServiceDate ? a._lastServiceDate.getTime() : 0;
          const right = b._lastServiceDate ? b._lastServiceDate.getTime() : 0;
          result = left - right;
          break;
        }
        case "source": {
          result = normalize(a.source).localeCompare(normalize(b.source));
          break;
        }
        case "created": {
          const left = a._createdAt ? a._createdAt.getTime() : 0;
          const right = b._createdAt ? b._createdAt.getTime() : 0;
          result = left - right;
          break;
        }
        case "revenue": {
          result = a._revenue - b._revenue;
          break;
        }
        default: {
          result = a._displayName.localeCompare(b._displayName);
        }
      }

      if (result === 0) {
        return a._displayName.localeCompare(b._displayName);
      }

      return sortDirection === "asc" ? result : -result;
    });

    return sortOrder;
  }, [customerRows, customerFilter, search, sourceFilter, sortBy, sortDirection]);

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

  const navigateToCustomerJobs = (customer) => {
    const customerId = asId(customer?.id);
    if (!customerId) return;
    window.location.assign(`/jobs?customer=${encodeURIComponent(customerId)}`);
  };

  const handleSortPresetChange = (event) => {
    const value = event.target.value;
    const preset = SORT_PRESETS.find((item) => item.value === value);
    if (!preset) return;

    setSortPreset(value);
    setSortBy(preset.field);
    setSortDirection(preset.direction);
  };

  const handleSortField = (field, defaultDirection = "asc") => {
    setSortDirection((currentDirection) => {
      const nextDirection = sortBy === field ? (currentDirection === "asc" ? "desc" : "asc") : defaultDirection;

      setSortBy(field);
      setSortPreset(getSortValueForPreset(field, nextDirection));
      return nextDirection;
    });
  };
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
      customerType: getCustomerType(customer),
      notes: customer.notes || "",
      tags: Array.isArray(customer.tags) ? customer.tags.join(", ") : "",
    });
    setFormErrors({});
    setDialogOpen(true);
    setDetailOpen(false);
  };

  const openActionMenu = (event, customer) => {
    event.stopPropagation();
    setActionMenuAnchor(event.currentTarget);
    setActionMenuCustomer(customer);
  };

  const closeActionMenu = () => {
    setActionMenuAnchor(null);
    setActionMenuCustomer(null);
  };

  const handleMenuAction = (action) => () => {
    if (!actionMenuCustomer) {
      closeActionMenu();
      return;
    }

    if (action === "view") {
      closeActionMenu();
      openCustomerDetails(actionMenuCustomer);
      return;
    }

    if (action === "edit") {
      closeActionMenu();
      openEdit(actionMenuCustomer);
      return;
    }

    if (action === "create_job") {
      closeActionMenu();
      const customerId = asId(actionMenuCustomer?.id);
      if (!customerId) return;
      window.location.assign(`/jobs/new?customer=${encodeURIComponent(customerId)}`);
      return;
    }

    if (action === "message") {
      closeActionMenu();
      if (!actionMenuCustomer.email) {
        showSnack("No email on file for this customer.", "warning");
        return;
      }
      window.location.href = `mailto:${actionMenuCustomer.email}`;
      return;
    }

    if (action === "delete") {
      closeActionMenu();
      showSnack("Delete action not implemented in this version.", "warning");
      return;
    }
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
    const normalizedType = getCustomerType(form);
    if (normalizedType) {
      payload.type = normalizedType;
    }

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

  const newThisMonthScope = monthYearFormatter.format(new Date());
  const tableRows = visibleRows;
  const tableRowCount = tableRows.length;
  const totalCustomerCount = customerRows.length;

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
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
            <PeopleRoundedIcon sx={{ fontSize: 20, color: "text.secondary" }} />
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              Total Customers
            </Typography>
          </Stack>
          <Typography sx={{ mt: 1, fontSize: 24, color: "white", fontWeight: 700 }}>
            {stats.totalCustomers}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(251,191,36,0.35)", backgroundColor: "rgba(251,191,36,0.08)" }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
            <PersonAddRoundedIcon sx={{ fontSize: 20, color: "text.secondary" }} />
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              New This Month
            </Typography>
          </Stack>
          <Typography sx={{ mt: 1, fontSize: 24, color: "#fbbf24", fontWeight: 700 }}>
            {stats.newThisMonth}
          </Typography>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            {newThisMonthScope}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(56,189,248,0.35)", backgroundColor: "rgba(56,189,248,0.08)" }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
            <WorkRoundedIcon sx={{ fontSize: 20, color: "text.secondary" }} />
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              With Active Jobs
            </Typography>
          </Stack>
          <Typography
            sx={{
              mt: 1,
              fontSize: 24,
              color: stats.withActiveJobs === 0 ? "warning.main" : "text.primary",
              fontWeight: 700,
            }}
          >
            {stats.withActiveJobs}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(16,185,129,0.35)", backgroundColor: "rgba(16,185,129,0.08)" }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
            <AttachMoneyRoundedIcon sx={{ fontSize: 20, color: "text.secondary" }} />
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              Total Revenue
            </Typography>
          </Stack>
          <Typography
            sx={{
              mt: 1,
              fontSize: 24,
              color: stats.totalRevenue > 0 ? "success.main" : "text.secondary",
              fontWeight: 700,
            }}
          >
            {stats.totalRevenue > 0 ? formatCurrency(stats.totalRevenue) : formatCurrency(0)}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(148,163,184,0.35)", backgroundColor: "rgba(148,163,184,0.08)" }}>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
            <AttachMoneyRoundedIcon sx={{ fontSize: 20, color: "text.secondary" }} />
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              Avg. Job Value
            </Typography>
          </Stack>
          <Typography sx={{ mt: 1, fontSize: 24, color: "text.primary", fontWeight: 700 }}>
            {stats.avgJobValue === null ? "�" : formatCurrency(stats.avgJobValue)}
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
          <FormControl sx={{ minWidth: 220 }} size="small">
            <InputLabel>Sort</InputLabel>
            <Select value={sortPreset} label="Sort" onChange={handleSortPresetChange}>
              {SORT_PRESETS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>
        <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ mt: 1.2 }}>
          {CUSTOMER_FILTERS.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              clickable
              variant={customerFilter === option.value ? "filled" : "outlined"}
              onClick={() => setCustomerFilter(option.value)}
              size="small"
            />
          ))}
        </Stack>
      </Paper>

      {error ? <Alert severity="error">{error}</Alert> : null}

      <Paper sx={{ border: "1px solid rgba(148,163,184,0.2)" }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === "name"}
                    direction={sortBy === "name" ? sortDirection : "asc"}
                    onClick={() => handleSortField("name", "asc")}
                  >
                    Name
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === "company"}
                    direction={sortBy === "company" ? sortDirection : "asc"}
                    onClick={() => handleSortField("company", "asc")}
                  >
                    Company
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === "email"}
                    direction={sortBy === "email" ? sortDirection : "asc"}
                    onClick={() => handleSortField("email", "asc")}
                  >
                    Email
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === "phone"}
                    direction={sortBy === "phone" ? sortDirection : "asc"}
                    onClick={() => handleSortField("phone", "asc")}
                  >
                    Phone
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === "address"}
                    direction={sortBy === "address" ? sortDirection : "asc"}
                    onClick={() => handleSortField("address", "asc")}
                  >
                    Address
                  </TableSortLabel>
                </TableCell>
                <TableCell align="center">
                  <TableSortLabel
                    active={sortBy === "jobs"}
                    direction={sortBy === "jobs" ? sortDirection : "asc"}
                    onClick={() => handleSortField("jobs", "desc")}
                  >
                    Jobs
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === "lastService"}
                    direction={sortBy === "lastService" ? sortDirection : "asc"}
                    onClick={() => handleSortField("lastService", "desc")}
                  >
                    Last Service Date
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={sortBy === "source"}
                    direction={sortBy === "source" ? sortDirection : "asc"}
                    onClick={() => handleSortField("source", "asc")}
                  >
                    Source
                  </TableSortLabel>
                </TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 6 }}>
                    <CircularProgress size={22} />
                  </TableCell>
                </TableRow>
              ) : tableRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 6, color: "text.secondary" }}>
                    No customers found.
                  </TableCell>
                </TableRow>
              ) : (
                tableRows.map((customer, rowIndex) => {
                  const customerId = asId(customer.id);
                  const count = customer._jobCount;
                  const lastService = customer._lastService;
                  const companyName = customer._companyName || "�";
                  const showCompany = normalize(companyName) !== normalize(customer._displayName);
                  const phoneValue = formatPhone(customer.phone);
                  const emailValue = String(customer.email || "").trim();
                  const cityState = customer._cityState || "�";
                  const inactiveByRules = customer._jobCount === 0 && customer._hasNoService;

                  return (
                    <TableRow
                      key={customerId || `customer-${rowIndex}`}
                      hover
                      onClick={() => openCustomerDetails(customer)}
                      sx={{
                        cursor: "pointer",
                        backgroundColor: rowIndex % 2 === 1 ? "action.hover" : "transparent",
                        opacity: inactiveByRules ? 0.8 : 1,
                      }}
                    >
                      <TableCell>
                        <Stack direction="row" spacing={1.2} alignItems="center">
                          <Avatar
                            sx={{ width: 32, height: 32, bgcolor: avatarBgFromName(customer._displayName), fontSize: 14, fontWeight: 600 }}
                          >
                            {(customer._displayName || "?").charAt(0).toUpperCase()}
                          </Avatar>
                          <Link
                            component="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              openCustomerDetails(customer);
                            }}
                            color="text.primary"
                            underline="none"
                            sx={{ fontSize: "14px", fontWeight: 600, color: "text.primary" }}
                          >
                            {customer._displayName}
                          </Link>
                        </Stack>
                      </TableCell>
                       <TableCell>
                         <Typography color="text.secondary" sx={{ fontSize: "0.875rem" }}>
                           {showCompany ? companyName : "�"}
                         </Typography>
                       </TableCell>
                      <TableCell sx={{ minWidth: 190 }}>
                        {emailValue ? (
                          <Tooltip title={emailValue}>
                            <Link
                              href={`mailto:${emailValue}`}
                              onClick={(event) => event.stopPropagation()}
                              underline="none"
                              sx={{ color: "text.primary", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "block", maxWidth: 180, fontSize: "0.875rem", "&:hover": { textDecoration: "underline" } }}
                            >
                              {emailValue}
                            </Link>
                          </Tooltip>
                        ) : (
                          <Typography color="text.secondary">�</Typography>
                        )}
                      </TableCell>
                      <TableCell>{phoneValue || "�"}</TableCell>
                      <Tooltip title={customer._fullAddress || cityState}>
                        <TableCell>
                          <Typography noWrap sx={{ maxWidth: 160 }}>
                            {cityState}
                          </Typography>
                        </TableCell>
                      </Tooltip>
                      <TableCell align="center">
                        {count > 0 ? (
                          <Link
                            component="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              navigateToCustomerJobs(customer);
                            }}
                            color="text.primary"
                            underline="none"
                            onMouseDown={(event) => event.stopPropagation()}
                            sx={{ textDecoration: "underline", "&:hover": { textDecoration: "none" } }}
                          >
                            <Chip size="small" label={count} variant="outlined" clickable />
                          </Link>
                        ) : (
                          <Typography variant="body2" color="text.disabled">
                            �
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        {customer._hasNoService ? (
                          <Typography variant="caption" color="text.disabled" sx={{ fontStyle: "italic" }}>
                            No service yet
                          </Typography>
                        ) : (
                          <Tooltip title={formatDate(customer._lastService)}>
                            <Typography variant="body2" color="text.secondary">
                              {formatRelativeDate(customer._lastService)}
                            </Typography>
                          </Tooltip>
                        )}
                      </TableCell>
                      <TableCell>
                          <Chip
                            size="small"
                            label={formatSourceLabel(customer.source || "direct")}
                            variant="outlined"
                            sx={{
                              borderRadius: "12px",
                              padding: "3px 10px",
                              textTransform: "capitalize",
                            }}
                          />
                        </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={0.5} justifyContent="flex-end" onClick={(event) => event.stopPropagation()}>
                          <IconButton
                            size="small"
                            onClick={() => openCustomerDetails(customer)}
                            title="View details"
                            sx={{ color: "text.secondary" }}
                          >
                            <VisibilityRoundedIcon fontSize="small" />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={() => openEdit(customer)}
                            title="Edit customer"
                            sx={{ color: "text.secondary" }}
                          >
                            <EditRoundedIcon fontSize="small" />
                          </IconButton>
                          <IconButton
                            size="small"
                            onClick={(event) => openActionMenu(event, customer)}
                            title="More actions"
                            sx={{ color: "text.secondary" }}
                          >
                            <MoreVertRoundedIcon fontSize="small" />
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

      <Typography variant="body2" color="text.secondary" sx={{ alignSelf: "flex-end" }}>
        Showing {tableRowCount} of {totalCustomerCount} customers
      </Typography>

      <Menu
        anchorEl={actionMenuAnchor}
        open={Boolean(actionMenuAnchor)}
        onClose={closeActionMenu}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
      >
        <MenuItem onClick={handleMenuAction("view")}>
          <ListItemIcon>
            <VisibilityRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="View Details" />
        </MenuItem>
        <MenuItem onClick={handleMenuAction("edit")}>
          <ListItemIcon>
            <EditRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Edit" />
        </MenuItem>
        <MenuItem onClick={handleMenuAction("create_job")}>
          <ListItemIcon>
            <AddCircleOutlineRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Create Job" />
        </MenuItem>
        <MenuItem onClick={handleMenuAction("message")}>
          <ListItemIcon>
            <MailOutlineRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Send Message" />
        </MenuItem>
        <MenuItem onClick={handleMenuAction("delete")} sx={{ color: "error.main" }}>
          <ListItemIcon>
            <DeleteOutlineRoundedIcon fontSize="small" />
          </ListItemIcon>
          <ListItemText primary="Delete" />
        </MenuItem>
      </Menu>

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
            <FormControl fullWidth size="small">
              <InputLabel>Type</InputLabel>
              <Select
                value={form.customerType}
                label="Type"
                onChange={(event) => setForm((prev) => ({ ...prev, customerType: event.target.value }))}
              >
                <MenuItem value="">Not set</MenuItem>
                <MenuItem value="commercial">Commercial</MenuItem>
                <MenuItem value="residential">Residential</MenuItem>
              </Select>
            </FormControl>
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
          </Stack>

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
