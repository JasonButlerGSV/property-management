import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  Checkbox,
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
  Tab,
  Tabs,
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
import { Link } from "react-router-dom";
import Add from "@mui/icons-material/Add";
import Search from "@mui/icons-material/Search";
import Visibility from "@mui/icons-material/Visibility";
import MoreVert from "@mui/icons-material/MoreVert";
import Delete from "@mui/icons-material/Delete";
import Close from "@mui/icons-material/Close";
import {
  addEstimateLine,
  createCustomer,
  createEstimate,
  updateEstimate,
  getCustomers,
  getEstimate,
  getEstimates,
  getPricebookItems,
  removeEstimateLine,
  deleteEstimate,
  approveEstimate,
  declineEstimate,
  convertEstimateToJob,
  sendEstimate,
} from "../../services/api";

const ACCENT = "#7C5CFC";
const MUTED = "rgba(255,255,255,0.55)";
const PANEL_BG = "rgba(255,255,255,0.03)";
const PANEL_BORDER = "1px solid rgba(255,255,255,0.06)";

const STATUS_COLORS = {
  draft: "#6b7280",
  sent: "#3b82f6",
  viewed: "#14B8A6",
  approved: "#22c55e",
  declined: "#ef4444",
  expired: "#f59e0b",
  converted: "#06b6d4",
};

const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "viewed", label: "Viewed" },
  { value: "approved", label: "Approved" },
  { value: "declined", label: "Declined" },
  { value: "expired", label: "Expired" },
  { value: "converted", label: "Converted" },
];

const ADD_FORM_DEFAULT = {
  title: "",
  validUntil: "",
  customerMessage: "",
  internalNotes: "",
  jobSiteLine1: "",
  jobSiteCity: "",
  jobSiteState: "",
  jobSiteZip: "",
};

const DETAIL_FORM_DEFAULT = {
  title: "",
  customerMessage: "",
  internalNotes: "",
  validUntil: "",
  jobSiteLine1: "",
  jobSiteCity: "",
  jobSiteState: "",
  jobSiteZip: "",
};

const QUICK_CUSTOMER_DEFAULT = {
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
};

const parseList = (response) => {
  const payload = response?.data;
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const normalize = (value) => `${value || ""}`.trim().toLowerCase();

const num = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const toTitle = (value = "") =>
  normalize(value)
    .split(/[_\s-]+/g)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");

const currency = (value) => {
  const parsed = num(value);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(parsed);
};

const formatDate = (value) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const formatDateTime = (value) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const toDateInputValue = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const getEstimateLines = (estimate) =>
  Array.isArray(estimate?.lines) ? estimate.lines : Array.isArray(estimate?.line_items) ? estimate.line_items : [];

const getCustomerFromEstimate = (estimate = {}) => estimate?.customer || {};

const getEstimateJobLink = (estimate = {}) => {
  if (!estimate) return "/fs/jobs";
  const jobId = estimate.job_id || estimate.job?.id || estimate.job_detail?.id;
  if (jobId) return `/fs/jobs/${jobId}`;
  const workOrderId = estimate.work_order_id || estimate.work_order?.id || estimate.work_order_detail?.id;
  if (workOrderId) return `/work-orders/${workOrderId}`;
  return "/fs/jobs";
};

const parseApiError = (error) => {
  const payload = error?.response?.data;
  if (!payload) return "Request failed.";
  if (typeof payload === "string") return payload;
  if (typeof payload?.detail === "string") return payload.detail;
  if (typeof payload?.error === "string") return payload.error;
  if (Array.isArray(payload?.non_field_errors) && payload.non_field_errors.length) {
    return `${payload.non_field_errors[0]}`;
  }
  for (const value of Object.values(payload)) {
    if (Array.isArray(value) && value.length) {
      const first = value[0];
      if (typeof first === "string") return first;
      if (first && typeof first === "object") {
        const nested = Object.values(first);
        if (nested.length && typeof nested[0] === "string") return nested[0];
      }
    }
    if (typeof value === "string") return value;
  }
  return "Request failed.";
};

const getStatusColor = (status = "draft") => {
  const color = STATUS_COLORS[normalize(status)] || "#6b7280";
  return {
    backgroundColor: `${color}26`,
    color,
    border: `1px solid ${color}66`,
    textTransform: "capitalize",
    fontWeight: 700,
    height: 22,
    fontSize: "0.7rem",
  };
};

const customerLabel = (customer = {}) => {
  const first = String(customer.first_name || "").trim();
  const last = String(customer.last_name || "").trim();
  const full = `${first} ${last}`.trim();
  if (full) return full;
  if (customer.company_name) return customer.company_name;
  if (customer.name) return customer.name;
  return customer.email || "Customer";
};

const customerAddress = (customer = {}) =>
  [customer.address_line1, customer.city, customer.state, customer.zip_code].filter(Boolean).join(", ");

const getCustomerAddress = (customer = {}) => ({
  line1: customer.address_line1 || "",
  city: customer.city || "",
  state: customer.state || "",
  zip: customer.zip_code || "",
});

const getEstimateCustomerName = (estimate = {}) => {
  if (estimate.customer_name) return estimate.customer_name;
  if (estimate.customer?.name) return estimate.customer.name;
  const full = `${estimate.customer?.first_name || ""} ${estimate.customer?.last_name || ""}`.trim();
  return full || estimate.customer?.company_name || "Unknown Customer";
};

const getEstimateNumber = (estimate = {}) => {
  if (estimate.estimate_number) return estimate.estimate_number;
  if (estimate.number) return estimate.number;
  if (estimate.id) return `EST-${estimate.id}`;
  return "—";
};

const getEstimateLinesCount = (estimate = {}) => {
  if (Number.isFinite(Number(estimate.line_count))) return Number(estimate.line_count);
  if (Array.isArray(estimate.lines)) return estimate.lines.length;
  if (Array.isArray(estimate.line_items)) return estimate.line_items.length;
  return 0;
};

const createLineItem = () => ({
  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  description: "",
  qty: "1",
  unit_price: "0",
  tax_rate: "0",
  is_taxable: true,
  pricebook_item: "",
});

function TabPanel({ value, index, children }) {
  if (value !== index) return null;
  return <Box sx={{ mt: 1.5 }}>{children}</Box>;
}

function StatCard({ label, value, color }) {
  return (
    <Card
      sx={{
        backgroundColor: PANEL_BG,
        border: PANEL_BORDER,
        borderRadius: 3,
        p: 2,
        minWidth: 150,
        flex: 1,
        display: "flex",
        flexDirection: "column",
        color: "#fff",
      }}
    >
      <Typography variant="h4" sx={{ fontWeight: 700, color }}>
        {value}
      </Typography>
      <Typography variant="caption" sx={{ color: MUTED, mt: 0.5 }}>
        {label}
      </Typography>
    </Card>
  );
}

function FSEstimates() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [estimates, setEstimates] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [selectedEstimate, setSelectedEstimate] = useState(null);
  const [selectedEstimateDetail, setSelectedEstimateDetail] = useState(null);
  const [selectedEstimateLoading, setSelectedEstimateLoading] = useState(false);
  const [selectedEstimateError, setSelectedEstimateError] = useState("");
  const [openAdd, setOpenAdd] = useState(false);
  const [activeDetailTab, setActiveDetailTab] = useState(0);
  const [drawerActionLoading, setDrawerActionLoading] = useState("");
  const [isEditingEstimate, setIsEditingEstimate] = useState(false);
  const [detailForm, setDetailForm] = useState(DETAIL_FORM_DEFAULT);
  const [detailSaving, setDetailSaving] = useState(false);
  const [pricebookMode, setPricebookMode] = useState("create");
  const [pricebookQty, setPricebookQty] = useState("1");
  const [lineAddAnchor, setLineAddAnchor] = useState(null);
  const [drawerCustomLineOpen, setDrawerCustomLineOpen] = useState(false);
  const [drawerCustomLine, setDrawerCustomLine] = useState(createLineItem());

  const [customers, setCustomers] = useState([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  const [quickAdd, setQuickAdd] = useState(false);
  const [quickCreateLoading, setQuickCreateLoading] = useState(false);
  const [quickCustomer, setQuickCustomer] = useState(QUICK_CUSTOMER_DEFAULT);

  const [form, setForm] = useState(ADD_FORM_DEFAULT);
  const [lineItems, setLineItems] = useState([createLineItem()]);

  const [pricebookItems, setPricebookItems] = useState([]);
  const [pricebookOpen, setPricebookOpen] = useState(false);
  const [pricebookLoading, setPricebookLoading] = useState(false);
  const [pricebookSelection, setPricebookSelection] = useState(null);

  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuEstimate, setMenuEstimate] = useState(null);
  const [saving, setSaving] = useState(false);

  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const showSnackbar = useCallback((message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  }, []);

  const closeSnackbar = () => {
    setSnackbar((current) => ({ ...current, open: false }));
  };

  const stats = useMemo(() => {
    const statusCounts = {
      draft: 0,
      sent: 0,
      viewed: 0,
      approved: 0,
      declined: 0,
      expired: 0,
      converted: 0,
    };

    estimates.forEach((estimate) => {
      const status = normalize(estimate.status);
      if (statusCounts[status] !== undefined) {
        statusCounts[status] += 1;
      }
    });

    const sentLikeCount = statusCounts.sent + statusCounts.viewed;
    const conversionRate = statusCounts.sent > 0 ? ((statusCounts.approved / statusCounts.sent) * 100).toFixed(1) : "0.0";

    return {
      total: estimates.length,
      draft: statusCounts.draft,
      sentOrPending: sentLikeCount,
      approved: statusCounts.approved,
      conversionRate: `${conversionRate}%`,
    };
  }, [estimates]);

  const filteredEstimates = useMemo(() => {
    const filterValue = normalize(searchTerm);
    const statusValue = normalize(statusFilter);

    return estimates.filter((estimate) => {
      const estimateNumber = normalize(getEstimateNumber(estimate));
      const customerName = normalize(getEstimateCustomerName(estimate));
      const matchesSearch =
        !filterValue ||
        estimateNumber.includes(filterValue) ||
        customerName.includes(filterValue);
      const estimateStatus = normalize(estimate.status || "draft");
      const matchesStatus = statusValue === "all" || estimateStatus === statusValue;
      return matchesSearch && matchesStatus;
    });
  }, [estimates, searchTerm, statusFilter]);

  const lineTotals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;

    lineItems.forEach((line) => {
      const quantity = num(line.qty);
      const unitPrice = num(line.unit_price);
      const rawTaxRate = num(line.tax_rate);
      const lineSubtotal = quantity * unitPrice;
      const taxRate = rawTaxRate > 1 ? rawTaxRate / 100 : rawTaxRate;
      const lineTax = line.is_taxable ? lineSubtotal * taxRate : 0;

      subtotal += lineSubtotal;
      tax += lineTax;
    });

    return {
      subtotal,
      tax,
      total: subtotal + tax,
    };
  }, [lineItems]);

  const loadEstimates = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await getEstimates();
      setEstimates(parseList(response));
    } catch (fetchError) {
      const message = parseApiError(fetchError);
      setError(message);
      showSnackbar(message, "error");
    } finally {
      setLoading(false);
    }
  }, [showSnackbar]);

  const loadCustomers = useCallback(async () => {
    setCustomersLoading(true);
    try {
      const response = await getCustomers();
      setCustomers(parseList(response));
    } catch (customerError) {
      const message = parseApiError(customerError);
      showSnackbar(message, "error");
    } finally {
      setCustomersLoading(false);
    }
  }, [showSnackbar]);

  const loadPricebookItems = useCallback(async () => {
    setPricebookLoading(true);
    try {
      const response = await getPricebookItems();
      setPricebookItems(parseList(response));
    } catch (priceError) {
      const message = parseApiError(priceError);
      showSnackbar(message, "error");
    } finally {
      setPricebookLoading(false);
    }
  }, [showSnackbar]);

  useEffect(() => {
    loadEstimates();
  }, [loadEstimates]);

  const selectedEstimateDetails = selectedEstimateDetail || selectedEstimate || null;
  const selectedEstimateLines = getEstimateLines(selectedEstimateDetails);
  const selectedEstimateLineTotals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;

    selectedEstimateLines.forEach((line) => {
      const quantity = num(line.quantity);
      const unitPrice = num(line.unit_price);
      const rawTaxRate = num(line.tax_rate);
      const lineSubtotal = quantity * unitPrice;
      const taxRate = rawTaxRate > 1 ? rawTaxRate / 100 : rawTaxRate;
      const lineTax = line.is_taxable ? lineSubtotal * taxRate : 0;
      subtotal += lineSubtotal;
      tax += lineTax;
    });

    const discount = num(selectedEstimateDetails?.discount_amount ?? selectedEstimateDetails?.discount ?? 0);
    return {
      subtotal,
      tax,
      discount,
      total: subtotal + tax - discount,
    };
  }, [selectedEstimateLines, selectedEstimateDetails]);

  const selectedEstimateTimeline = useMemo(() => {
    if (!selectedEstimateDetails) return [];
    return [
      { label: "Created", key: "created", date: selectedEstimateDetails.created_at, color: "#6b7280" },
      { label: "Sent", key: "sent", date: selectedEstimateDetails.sent_at, color: "#3b82f6" },
      { label: "Viewed", key: "viewed", date: selectedEstimateDetails.viewed_at, color: "#14B8A6" },
      { label: "Approved", key: "approved", date: selectedEstimateDetails.approved_at, color: "#22c55e" },
      { label: "Declined", key: "declined", date: selectedEstimateDetails.declined_at, color: "#ef4444" },
      { label: "Expired", key: "expired", date: selectedEstimateDetails.expired_at, color: "#f59e0b" },
      { label: "Converted", key: "converted", date: selectedEstimateDetails.converted_at, color: "#06b6d4" },
    ].filter((entry) => Boolean(entry.date));
  }, [selectedEstimateDetails]);

  const openPricebookDialog = (mode) => {
    setPricebookMode(mode);
    setPricebookQty("1");
    setPricebookSelection(null);
    setPricebookOpen(true);
    loadPricebookItems();
  };

  const loadEstimateDetails = useCallback(async () => {
    if (!selectedEstimate?.id) return;
    setSelectedEstimateLoading(true);
    setSelectedEstimateError("");
    setDrawerCustomLine(createLineItem());
    try {
      const response = await getEstimate(selectedEstimate.id);
      const detail = response?.data || {};
      setSelectedEstimateDetail(detail);
      setActiveDetailTab(0);
      setIsEditingEstimate(false);
      setDetailForm({
        title: detail.title || "",
        customerMessage: detail.customer_message || "",
        internalNotes: detail.notes || "",
        validUntil: toDateInputValue(detail.valid_until || ""),
        jobSiteLine1: detail.job_address_line1 || "",
        jobSiteCity: detail.job_city || detail.job_address_city || "",
        jobSiteState: detail.job_state || detail.job_address_state || "",
        jobSiteZip: detail.job_zip_code || detail.job_address_zip || "",
      });
      setSelectedEstimateError("");
    } catch (detailError) {
      const message = parseApiError(detailError);
      setSelectedEstimateError(message);
      showSnackbar(message, "error");
      setSelectedEstimateDetail(selectedEstimate);
    } finally {
      setSelectedEstimateLoading(false);
    }
  }, [selectedEstimate?.id, showSnackbar]);

  const syncMainListAndSelection = useCallback(async () => {
    await loadEstimates();
    if (selectedEstimate?.id) {
      await loadEstimateDetails();
    }
  }, [loadEstimates, loadEstimateDetails, selectedEstimate?.id]);

  useEffect(() => {
    if (openAdd) {
      loadCustomers();
    }
  }, [openAdd, loadCustomers]);

  const resetAddForm = useCallback(() => {
    setSelectedCustomer(null);
    setQuickAdd(false);
    setQuickCreateLoading(false);
    setQuickCustomer(QUICK_CUSTOMER_DEFAULT);
    setForm(ADD_FORM_DEFAULT);
    setLineItems([createLineItem()]);
    setPricebookSelection(null);
    setPricebookOpen(false);
  }, []);

  useEffect(() => {
    if (selectedEstimate) {
      loadEstimateDetails();
    } else {
      setSelectedEstimateDetail(null);
      setActiveDetailTab(0);
      setSelectedEstimateLoading(false);
      setIsEditingEstimate(false);
      setSelectedEstimateError("");
      setLineAddAnchor(null);
      setDrawerCustomLineOpen(false);
      setDrawerCustomLine(createLineItem());
    }
  }, [selectedEstimate?.id, loadEstimateDetails, selectedEstimate]);

  const closeEstimateDrawer = () => {
    setSelectedEstimate(null);
    setSelectedEstimateDetail(null);
    setActiveDetailTab(0);
    setDrawerActionLoading("");
  };

  const closeMenu = () => {
    setMenuAnchor(null);
    setMenuEstimate(null);
  };

  const openMenu = (event, estimate) => {
    event.stopPropagation();
    setMenuAnchor(event.currentTarget);
    setMenuEstimate(estimate);
  };

  const closeAddDialog = () => {
    setOpenAdd(false);
    resetAddForm();
  };

  const openAddDialog = () => {
    resetAddForm();
    setOpenAdd(true);
  };

  const updateForm = (field, value) => {
    setForm((previous) => ({ ...previous, [field]: value }));
  };

  const handleCreateQuickCustomer = async () => {
    const firstName = quickCustomer.first_name.trim();
    const lastName = quickCustomer.last_name.trim();
    const email = quickCustomer.email.trim();

    if (!firstName && !lastName && !email && !quickCustomer.phone.trim()) {
      showSnackbar("Enter at least a name, email, or phone.", "error");
      return;
    }

    setQuickCreateLoading(true);
    try {
      const response = await createCustomer({
        first_name: firstName,
        last_name: lastName,
        email,
        phone: quickCustomer.phone.trim(),
      });
      const createdCustomer = response?.data;
      if (!createdCustomer) {
        throw new Error("No response from server.");
      }
      setCustomers((previous) => {
        const withoutDuplicate = previous.filter((customer) => customer.id !== createdCustomer.id);
        return [createdCustomer, ...withoutDuplicate];
      });
      setSelectedCustomer(createdCustomer);
      setQuickAdd(false);
      setQuickCustomer(QUICK_CUSTOMER_DEFAULT);
      showSnackbar("Customer created.");
    } catch (quickError) {
      const message = parseApiError(quickError);
      showSnackbar(message, "error");
    } finally {
      setQuickCreateLoading(false);
    }
  };

  const addCustomLineItem = () => {
    setLineItems((previous) => [...previous, createLineItem()]);
  };

  const hydrateEstimateDetailForm = useCallback((estimate) => {
    setDetailForm({
      title: estimate?.title || "",
      customerMessage: estimate?.customer_message || "",
      internalNotes: estimate?.notes || "",
      validUntil: toDateInputValue(estimate?.valid_until || ""),
      jobSiteLine1: estimate?.job_address_line1 || "",
      jobSiteCity: estimate?.job_city || estimate?.job_address_city || "",
      jobSiteState: estimate?.job_state || estimate?.job_address_state || "",
      jobSiteZip: estimate?.job_zip_code || estimate?.job_address_zip || "",
    });
  }, []);

  const addPricebookLine = async () => {
    if (!pricebookSelection) return;
    const quantity = num(pricebookQty);
    if (quantity <= 0) {
      showSnackbar("Quantity must be greater than zero.", "error");
      return;
    }

    const line = createLineItem();
    const description =
      pricebookSelection.description?.trim() ||
      pricebookSelection.name?.trim() ||
      "";

    const linePayload = {
      description,
      quantity,
      unit_price: num(pricebookSelection.unit_price),
      tax_rate: num(pricebookSelection.tax_rate),
      is_taxable: Boolean(pricebookSelection.is_taxable),
    };
    if (pricebookSelection.id) {
      linePayload.pricebook_item = pricebookSelection.id;
    }

    if (pricebookMode === "create") {
      setLineItems((previous) => [
        ...previous,
        {
          ...line,
          description: linePayload.description,
          qty: `${linePayload.quantity}`,
          unit_price: `${linePayload.unit_price}`,
          tax_rate: `${linePayload.tax_rate}`,
          is_taxable: linePayload.is_taxable,
          pricebook_item: linePayload.pricebook_item || "",
        },
      ]);

      setPricebookOpen(false);
      setPricebookSelection(null);
      setPricebookQty("1");
      showSnackbar("Pricebook item added.");
      return;
    }

    if (!selectedEstimate?.id) {
      showSnackbar("Select an estimate first.", "error");
      return;
    }

    setDrawerActionLoading("add-pricebook");
    try {
      await addEstimateLine(selectedEstimate.id, linePayload);
      showSnackbar("Pricebook line added.");
      await syncMainListAndSelection();
    } catch (addError) {
      const message = parseApiError(addError);
      showSnackbar(message, "error");
      console.error(addError);
    } finally {
      setDrawerActionLoading("");
      setPricebookOpen(false);
      setPricebookSelection(null);
      setPricebookQty("1");
    }
  };

  const addCustomLineItemToEstimate = async () => {
    if (!selectedEstimate?.id) return;
    const payload = linePayload(drawerCustomLine);
    if (!payload) {
      showSnackbar("Enter a valid custom line and quantity.", "error");
      return;
    }

    setDrawerActionLoading("add-custom-line");
    try {
      await addEstimateLine(selectedEstimate.id, payload);
      setDrawerCustomLine(createLineItem());
      setDrawerCustomLineOpen(false);
      showSnackbar("Line added.");
      await syncMainListAndSelection();
    } catch (addError) {
      const message = parseApiError(addError);
      showSnackbar(message, "error");
      console.error(addError);
    } finally {
      setDrawerActionLoading("");
    }
  };

  const removeEstimateLineItem = async (lineId) => {
    if (!selectedEstimate?.id) return;
    if (!lineId) return;

    setDrawerActionLoading(`remove-line-${lineId}`);
    try {
      await removeEstimateLine(selectedEstimate.id, lineId);
      showSnackbar("Line removed.");
      await syncMainListAndSelection();
    } catch (removeError) {
      const message = parseApiError(removeError);
      showSnackbar(message, "error");
      console.error(removeError);
    } finally {
      setDrawerActionLoading("");
    }
  };

  const removeLineItem = (lineId) => {
    setLineItems((previous) => previous.filter((line) => line.id !== lineId));
  };

  const updateDrawerCustomLine = (field, value) => {
    setDrawerCustomLine((previous) => ({ ...previous, [field]: value }));
  };

  const executeEstimateAction = async (action, message, options = {}) => {
    if (!selectedEstimate?.id) return;
    const key = `action-${action}`;
    setDrawerActionLoading(key);
    try {
      await action();
      if (message) showSnackbar(message);
      await syncMainListAndSelection();
      if (options.closeOnSuccess) {
        closeEstimateDrawer();
      }
    } catch (actionError) {
      const errorMessage = parseApiError(actionError);
      showSnackbar(errorMessage, "error");
      console.error(actionError);
    } finally {
      setDrawerActionLoading("");
    }
  };

  const updateEstimateDetails = async () => {
    if (!selectedEstimate?.id) return;
    setDetailSaving(true);
    try {
      const payload = {
        title: detailForm.title.trim(),
        customer_message: detailForm.customerMessage.trim(),
        notes: detailForm.internalNotes.trim(),
        valid_until: detailForm.validUntil || null,
        job_address_line1: detailForm.jobSiteLine1.trim(),
        job_city: detailForm.jobSiteCity.trim(),
        job_state: detailForm.jobSiteState.trim(),
        job_zip_code: detailForm.jobSiteZip.trim(),
      };
      await updateEstimate(selectedEstimate.id, payload);
      showSnackbar("Estimate details updated.");
      setIsEditingEstimate(false);
      await syncMainListAndSelection();
    } catch (detailError) {
      const message = parseApiError(detailError);
      showSnackbar(message, "error");
      console.error(detailError);
    } finally {
      setDetailSaving(false);
    }
  };

  const cancelEstimateDetailsEdit = () => {
    hydrateEstimateDetailForm(selectedEstimateDetail);
    setIsEditingEstimate(false);
  };

  const drawerEstimateActions = useMemo(() => {
    if (!selectedEstimateDetails) return [];
    const status = normalize(selectedEstimateDetails.status);
    const actions = [];

    if (status === "draft") {
      actions.push(
        {
          key: "send",
          label: "Send to Customer",
          onClick: () => executeEstimateAction(() => sendEstimate(selectedEstimateDetails.id), "Estimate sent."),
          disabled: Boolean(drawerActionLoading),
          sx: { backgroundColor: "#3b82f6", "&:hover": { backgroundColor: "#1d4ed8" }, textTransform: "none" },
        },
        {
          key: "delete",
          label: "Delete",
          variant: "outlined",
          onClick: () => executeEstimateAction(() => deleteEstimate(selectedEstimateDetails.id), "Estimate deleted.", {
            closeOnSuccess: true,
          }),
          sx: { borderColor: "#ef4444", color: "#ef4444", textTransform: "none" },
        }
      );
    }

    if (status === "sent") {
      actions.push(
        {
          key: "approve",
          label: "Mark Approved",
          onClick: () => executeEstimateAction(() => approveEstimate(selectedEstimateDetails.id), "Estimate marked approved."),
          sx: { backgroundColor: "#22c55e", "&:hover": { backgroundColor: "#16a34a" }, textTransform: "none" },
        },
        {
          key: "decline",
          label: "Mark Declined",
          onClick: () => executeEstimateAction(() => declineEstimate(selectedEstimateDetails.id), "Estimate marked declined."),
          variant: "outlined",
          sx: { borderColor: "#ef4444", color: "#ef4444", textTransform: "none" },
        }
      );
    }

    if (status === "approved") {
      actions.push({
        key: "convert",
        label: "Convert to Job",
        onClick: () => executeEstimateAction(() => convertEstimateToJob(selectedEstimateDetails.id), "Estimate converted to job."),
        sx: { backgroundColor: ACCENT, "&:hover": { backgroundColor: "#6b4fd8" }, textTransform: "none" },
      });
    }

    if (status === "converted") {
      actions.push({
        key: "view-job",
        label: "View Job",
        onClick: () => null,
        component: Link,
        to: getEstimateJobLink(selectedEstimateDetails),
        sx: {
          backgroundColor: ACCENT,
          color: "#fff",
          textTransform: "none",
          "&:hover": { backgroundColor: "#6b4fd8" },
        },
      });
    }

    return actions;
  }, [selectedEstimateDetails, drawerActionLoading, executeEstimateAction]);

  const updateLineItem = (lineId, field, value) => {
    setLineItems((previous) =>
      previous.map((line) => {
        if (line.id !== lineId) return line;
        return { ...line, [field]: value };
      })
    );
  };

  const applyCustomerAddress = () => {
    if (!selectedCustomer) return;

    const address = getCustomerAddress(selectedCustomer);
    setForm((previous) => ({
      ...previous,
      jobSiteLine1: address.line1,
      jobSiteCity: address.city,
      jobSiteState: address.state,
      jobSiteZip: address.zip,
    }));
  };

  const linePayload = (line) => {
    const description = String(line.description || "").trim();
    const quantity = num(line.qty ?? line.quantity);
    const payload = {
      description,
      quantity,
      unit_price: num(line.unit_price),
      tax_rate: num(line.tax_rate),
      is_taxable: Boolean(line.is_taxable),
    };

    if (line.pricebook_item) {
      payload.pricebook_item = line.pricebook_item;
    }

    if (!description || quantity <= 0) {
      return null;
    }

    return payload;
  };

  const handleSaveEstimate = async (sendAfterCreate) => {
    if (saving) return;

    if (!selectedCustomer?.id) {
      showSnackbar("Please select a customer.", "error");
      return;
    }

    setSaving(true);
    try {
      const response = await createEstimate({
        customer: selectedCustomer.id,
        title: form.title.trim(),
        status: "draft",
        customer_message: form.customerMessage.trim(),
        notes: form.internalNotes.trim(),
        job_address_line1: form.jobSiteLine1.trim(),
        job_city: form.jobSiteCity.trim(),
        job_state: form.jobSiteState.trim(),
        job_zip_code: form.jobSiteZip.trim(),
        valid_until: form.validUntil || null,
      });

      const estimateId = response?.data?.id;
      if (!estimateId) {
        throw new Error("Missing estimate id.");
      }

      const preparedLines = lineItems.map(linePayload).filter(Boolean);
      for (const line of preparedLines) {
        await addEstimateLine(estimateId, line);
      }

      if (sendAfterCreate) {
        try {
          await sendEstimate(estimateId);
          showSnackbar("Estimate saved and sent.");
        } catch (sendError) {
          showSnackbar("Estimate saved, but sending failed. You can send it later.", "error");
          console.error(sendError);
        }
      } else {
        showSnackbar("Estimate saved as draft.");
      }

      await loadEstimates();
      closeAddDialog();
    } catch (createError) {
      const message = parseApiError(createError);
      showSnackbar(message, "error");
      console.error(createError);
    } finally {
      setSaving(false);
    }
  };

  const renderPricebookLabel = (item) => {
    const name = item.name || item.description || "Item";
    const price = item.unit_price === 0 || item.unit_price ? currency(item.unit_price) : "$0.00";
    return `${name} (${price})`;
  };

  return (
    <Box sx={{ minHeight: "calc(100vh - 92px)" }}>
      <Box sx={{ mb: 2 }}>
        <Typography variant="h4" sx={{ color: "#fff", fontWeight: 700 }}>
          Estimates
        </Typography>
        <Typography sx={{ color: MUTED, mt: 0.5 }}>
          Create, send, and track estimates for your customers
        </Typography>
      </Box>

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          flexWrap: "wrap",
          mb: 2,
        }}
      >
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
          <Button
            variant="contained"
            startIcon={<Add />}
            onClick={openAddDialog}
            sx={{
              backgroundColor: ACCENT,
              textTransform: "none",
              "&:hover": { backgroundColor: "#6B4FD8" },
            }}
          >
            + New Estimate
          </Button>
        </Stack>
      </Box>

      {loading ? (
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "45vh" }}>
          <CircularProgress sx={{ color: ACCENT }} />
        </Box>
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : (
        <>
          <Box sx={{ display: "flex", gap: 2, mb: 2, flexWrap: "wrap" }}>
            <StatCard label="Total Estimates" value={stats.total} color="#7c5cfc" />
            <StatCard label="Draft" value={stats.draft} color="#6b7280" />
            <StatCard label="Sent/Pending" value={stats.sentOrPending} color="#3b82f6" />
            <StatCard label="Approved" value={stats.approved} color="#22c55e" />
            <StatCard label="Conversion Rate" value={stats.conversionRate} color="#2DD4BF" />
          </Box>

          <Paper
            sx={{
              p: 2,
              mb: 2,
              backgroundColor: PANEL_BG,
              border: PANEL_BORDER,
            }}
          >
            <Box sx={{ display: "flex", gap: 2, alignItems: "center", flexWrap: "wrap" }}>
              <TextField
                size="small"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search by estimate # or customer..."
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search sx={{ color: "rgba(255,255,255,0.4)" }} />
                    </InputAdornment>
                  ),
                }}
                sx={{ minWidth: 240, maxWidth: 340, color: "#fff" }}
              />
              <FormControl size="small" sx={{ minWidth: 190 }}>
                <Select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  sx={{ color: "#fff", ".MuiSelect-icon": { color: "#fff" } }}
                >
                  {STATUS_OPTIONS.map((option) => (
                    <MenuItem key={option.value} value={option.value}>
                      {option.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>
          </Paper>

          {!filteredEstimates.length ? (
            <Box
              sx={{
                p: 5,
                borderRadius: 2,
                textAlign: "center",
                backgroundColor: PANEL_BG,
                border: PANEL_BORDER,
              }}
            >
              <Typography variant="h6" sx={{ color: "#fff", mb: 1 }}>
                No estimates yet
              </Typography>
              <Typography sx={{ color: "rgba(255,255,255,0.6)", mb: 2 }}>
                Create your first estimate to get started.
              </Typography>
              <Button
                variant="contained"
                startIcon={<Add />}
                onClick={openAddDialog}
                sx={{
                  backgroundColor: ACCENT,
                  textTransform: "none",
                  "&:hover": { backgroundColor: "#6B4FD8" },
                }}
              >
                + New Estimate
              </Button>
            </Box>
          ) : (
            <TableContainer
              component={Paper}
              sx={{
                borderRadius: 2,
                border: "1px solid rgba(255,255,255,0.06)",
                backgroundColor: "rgba(255,255,255,0.01)",
                overflowX: "auto",
              }}
            >
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Estimate #</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Customer</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Title</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Status</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Lines</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Total</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Created</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Valid Until</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }} align="right">
                      Actions
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredEstimates.map((estimate) => {
                    const estimateStatus = estimate.status || "draft";
                    return (
                      <TableRow
                        key={estimate.id}
                        hover
                        sx={{ cursor: "pointer" }}
                        onClick={() => setSelectedEstimate(estimate)}
                      >
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "#fff" }}>
                            {getEstimateNumber(estimate)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "#fff" }}>
                            {getEstimateCustomerName(estimate)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.8)" }}>
                            {estimate.title || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={toTitle(estimateStatus)}
                            sx={getStatusColor(estimateStatus)}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.8)" }}>
                            {getEstimateLinesCount(estimate)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.8)" }}>
                            {currency(estimate.total)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.8)" }}>
                            {formatDate(estimate.created_at)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.8)" }}>
                            {formatDate(estimate.valid_until)}
                          </Typography>
                        </TableCell>
                        <TableCell align="right" onClick={(event) => event.stopPropagation()}>
                          <IconButton
                            size="small"
                            onClick={() => setSelectedEstimate(estimate)}
                            sx={{ color: "#fff", mr: 0.4 }}
                          >
                            <Visibility />
                          </IconButton>
                          <IconButton size="small" onClick={(event) => openMenu(event, estimate)} sx={{ color: "rgba(255,255,255,0.75)" }}>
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

      <Drawer
        anchor="right"
        open={Boolean(selectedEstimate)}
        onClose={closeEstimateDrawer}
        PaperProps={{
          sx: {
            width: { xs: "100%", sm: 650 },
            backgroundColor: "rgba(17,24,39,0.98)",
            borderLeft: "1px solid rgba(255,255,255,0.08)",
            display: "flex",
            flexDirection: "column",
          },
        }}
      >
        <Box
          sx={{
            p: 2,
            borderBottom: "1px solid rgba(255,255,255,0.08)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 1,
          }}
        >
          <Box>
            <Typography variant="h5" sx={{ color: "#fff", fontWeight: 700 }}>
              {getEstimateNumber(selectedEstimateDetails || selectedEstimate || {})}
            </Typography>
            <Chip
              size="small"
              label={toTitle((selectedEstimateDetails || selectedEstimate || {}).status || "draft")}
              sx={getStatusColor((selectedEstimateDetails || selectedEstimate || {}).status || "draft")}
            />
            <Typography sx={{ color: MUTED, mt: 0.5 }}>
              {getEstimateCustomerName(selectedEstimateDetails || selectedEstimate || {})}
            </Typography>
          </Box>
          <IconButton onClick={closeEstimateDrawer} size="small" sx={{ color: "#fff" }}>
            <Close />
          </IconButton>
        </Box>

        {selectedEstimateLoading ? (
          <Box sx={{ minHeight: 280, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <CircularProgress sx={{ color: ACCENT }} />
          </Box>
        ) : selectedEstimateError ? (
          <Box sx={{ p: 2 }}>
            <Alert severity="error">{selectedEstimateError}</Alert>
          </Box>
        ) : (
          <Box sx={{ p: 2, display: "flex", flexDirection: "column", gap: 1.5, minHeight: 0, flex: 1 }}>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
              {drawerEstimateActions.map((action) => {
                const isLoading = Boolean(
                  drawerActionLoading &&
                    (action.key === "send" ||
                      action.key === "approve" ||
                      action.key === "decline" ||
                      action.key === "convert" ||
                      action.key === "delete" ||
                      action.key === "view-job")
                );
                const isLoadingRow = action.component === Link ? false : isLoading;
                if (action.component === Link) {
                  return (
                    <Button
                      key={action.key}
                      size="small"
                      variant={action.variant || "contained"}
                      component={Link}
                      to={action.to}
                      sx={action.sx}
                      onClick={action.onClick}
                    >
                      {action.label}
                    </Button>
                  );
                }

                return (
                  <Button
                    key={action.key}
                    size="small"
                    variant={action.variant || "contained"}
                    onClick={action.onClick}
                    disabled={isLoading || Boolean(action.disabled)}
                    sx={{
                      ...action.sx,
                      color: action.variant === "outlined" ? action.sx?.color || "#fff" : "#fff",
                    }}
                  >
                    {isLoading ? "..." : action.label}
                  </Button>
                );
              })}
            </Box>

            <Divider sx={{ borderColor: "rgba(255,255,255,0.08)" }} />

            <Tabs
              value={activeDetailTab}
              onChange={(event, nextTab) => setActiveDetailTab(nextTab)}
              sx={{
                minHeight: 36,
                "& .MuiTab-root": {
                  color: "rgba(255,255,255,0.7)",
                  textTransform: "none",
                },
              }}
            >
              <Tab label="Line Items" />
              <Tab label="Details" />
              <Tab label="Activity" />
            </Tabs>

            <TabPanel value={activeDetailTab} index={0}>
              <Box
                sx={{
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 1,
                  p: 1.5,
                }}
              >
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1.5 }}>
                  <Typography variant="subtitle1" sx={{ color: "#fff", fontWeight: 600 }}>
                    Line Items
                  </Typography>
                  <Button size="small" variant="outlined" onClick={(event) => setLineAddAnchor(event.currentTarget)} sx={{ color: "#fff", borderColor: "rgba(255,255,255,0.24)" }}>
                    + Add Line
                  </Button>
                  <Menu anchorEl={lineAddAnchor} open={Boolean(lineAddAnchor)} onClose={() => setLineAddAnchor(null)}>
                    <MenuItem
                      onClick={() => {
                        setLineAddAnchor(null);
                        openPricebookDialog("drawer");
                      }}
                    >
                      Add from Pricebook
                    </MenuItem>
                    <MenuItem
                      onClick={() => {
                        setLineAddAnchor(null);
                        setDrawerCustomLineOpen(true);
                      }}
                    >
                      Add Custom Item
                    </MenuItem>
                  </Menu>
                </Box>

                {drawerCustomLineOpen ? (
                  <Paper
                    variant="outlined"
                    sx={{
                      p: 1.5,
                      borderColor: "rgba(255,255,255,0.24)",
                      mb: 1.5,
                    }}
                  >
                    <Box sx={{ display: "grid", gridTemplateColumns: "2fr 0.75fr 1fr", gap: 1, mb: 1 }}>
                      <TextField
                        size="small"
                        label="Description"
                        value={drawerCustomLine.description}
                        onChange={(event) => updateDrawerCustomLine("description", event.target.value)}
                        InputProps={{ sx: { color: "#fff" } }}
                      />
                      <TextField
                        size="small"
                        label="Qty"
                        type="number"
                        value={drawerCustomLine.qty}
                        onChange={(event) => updateDrawerCustomLine("qty", event.target.value)}
                        inputProps={{ min: 0.01, step: "0.01" }}
                        InputProps={{ sx: { color: "#fff" } }}
                      />
                      <TextField
                        size="small"
                        label="Unit Price"
                        type="number"
                        value={drawerCustomLine.unit_price}
                        onChange={(event) => updateDrawerCustomLine("unit_price", event.target.value)}
                        inputProps={{ min: 0, step: "0.01" }}
                        InputProps={{ sx: { color: "#fff" } }}
                      />
                    </Box>
                    <Stack direction="row" spacing={1} justifyContent="flex-end">
                      <Button size="small" onClick={() => setDrawerCustomLineOpen(false)}>
                        Cancel
                      </Button>
                      <Button
                        size="small"
                        variant="contained"
                        onClick={addCustomLineItemToEstimate}
                        disabled={Boolean(drawerActionLoading)}
                        sx={{ backgroundColor: ACCENT, textTransform: "none" }}
                      >
                        Add
                      </Button>
                    </Stack>
                  </Paper>
                ) : null}

                <TableContainer component={Paper} sx={{ borderRadius: 1, border: "1px solid rgba(255,255,255,0.12)" }}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Description</TableCell>
                        <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Qty</TableCell>
                        <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Unit Price</TableCell>
                        <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Line Total</TableCell>
                        <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Tax</TableCell>
                        <TableCell sx={{ color: "rgba(255,255,255,0.7)" }} align="right">Remove</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {selectedEstimateLines.map((line) => {
                        const lineId = line?.id || line?.line_id;
                        const quantity = num(line.quantity);
                        const unitPrice = num(line.unit_price);
                        const rawTaxRate = num(line.tax_rate);
                        const taxRate = rawTaxRate > 1 ? rawTaxRate / 100 : rawTaxRate;
                        const lineTotal = quantity * unitPrice;
                        const taxTotal = line.is_taxable ? lineTotal * taxRate : 0;

                        return (
                          <TableRow key={lineId || lineId === 0 ? lineId : `${line.description}-${lineTotal}`}>
                            <TableCell sx={{ color: "#fff" }}>{line.description || line.name || "—"}</TableCell>
                            <TableCell sx={{ color: "#fff" }}>{quantity || "0"}</TableCell>
                            <TableCell sx={{ color: "#fff" }}>{currency(unitPrice)}</TableCell>
                            <TableCell sx={{ color: "#fff" }}>{currency(lineTotal)}</TableCell>
                            <TableCell sx={{ color: "#fff" }}>{currency(taxTotal)}</TableCell>
                            <TableCell align="right">
                              <IconButton
                                size="small"
                                onClick={() => removeEstimateLineItem(lineId)}
                                disabled={Boolean(drawerActionLoading) || !lineId}
                                sx={{ color: "#ef4444" }}
                              >
                                <Delete fontSize="small" />
                              </IconButton>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
                <Box sx={{ mt: 1.5, display: "flex", justifyContent: "flex-end" }}>
                  <Box sx={{ width: { xs: "100%", sm: 280 } }}>
                    <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.4 }}>
                      <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="body2">
                        Subtotal
                      </Typography>
                      <Typography sx={{ color: "#fff" }} variant="body2">
                        {currency(selectedEstimateLineTotals.subtotal)}
                      </Typography>
                    </Box>
                    <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.4 }}>
                      <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="body2">
                        Tax
                      </Typography>
                      <Typography sx={{ color: "#fff" }} variant="body2">
                        {currency(selectedEstimateLineTotals.tax)}
                      </Typography>
                    </Box>
                    <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.4 }}>
                      <Typography sx={{ color: "rgba(255,255,255,0.7)" }} variant="body2">
                        Discount
                      </Typography>
                      <Typography sx={{ color: "#fff" }} variant="body2">
                        {currency(selectedEstimateLineTotals.discount)}
                      </Typography>
                    </Box>
                    <Divider sx={{ borderColor: "rgba(255,255,255,0.16)", mb: 0.5 }} />
                    <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                      <Typography sx={{ color: "#fff" }} variant="subtitle2">
                        Total
                      </Typography>
                      <Typography sx={{ color: "#fff", fontWeight: 700 }} variant="subtitle2">
                        {currency(selectedEstimateLineTotals.total)}
                      </Typography>
                    </Box>
                  </Box>
                </Box>
              </Box>
            </TabPanel>

            <TabPanel value={activeDetailTab} index={1}>
              <Box
                sx={{
                  border: "1px solid rgba(255,255,255,0.08)",
                  borderRadius: 1,
                  p: 1.5,
                }}
              >
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1.5 }}>
                  <Typography variant="subtitle1" sx={{ color: "#fff", fontWeight: 600 }}>
                    Estimate Details
                  </Typography>
                  {isEditingEstimate ? (
                    <Stack direction="row" spacing={1}>
                      <Button size="small" variant="outlined" onClick={cancelEstimateDetailsEdit} sx={{ textTransform: "none" }}>
                        Cancel
                      </Button>
                      <Button
                        size="small"
                        variant="contained"
                        onClick={updateEstimateDetails}
                        disabled={detailSaving}
                        sx={{ textTransform: "none", backgroundColor: ACCENT }}
                      >
                        Save
                      </Button>
                    </Stack>
                  ) : (
                    <Button size="small" variant="outlined" onClick={() => setIsEditingEstimate(true)} sx={{ color: "#fff", borderColor: "rgba(255,255,255,0.45)", textTransform: "none" }}>
                      Edit
                    </Button>
                  )}
                </Box>

                <Stack spacing={1.5}>
                  <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.75)" }}>
                    Customer: {getEstimateCustomerName(selectedEstimateDetails || {})}
                  </Typography>
                  <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.75)" }}>
                    Email: {getCustomerFromEstimate(selectedEstimateDetails).email || "—"}
                  </Typography>
                  <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.75)" }}>
                    Phone: {getCustomerFromEstimate(selectedEstimateDetails).phone || "—"}
                  </Typography>
                  <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.75)" }}>
                    Customer Address: {customerAddress(getCustomerFromEstimate(selectedEstimateDetails))}
                  </Typography>

                  <Divider sx={{ borderColor: "rgba(255,255,255,0.12)" }} />

                  {isEditingEstimate ? (
                    <>
                      <TextField
                        size="small"
                        label="Title"
                        value={detailForm.title}
                        onChange={(event) => setDetailForm((previous) => ({ ...previous, title: event.target.value }))}
                        InputProps={{ sx: { color: "#fff" } }}
                      />
                      <TextField
                        size="small"
                        label="Valid Until"
                        type="date"
                        value={detailForm.validUntil}
                        onChange={(event) => setDetailForm((previous) => ({ ...previous, validUntil: event.target.value }))}
                        InputLabelProps={{ shrink: true }}
                        InputProps={{ sx: { color: "#fff" } }}
                      />
                      <TextField
                        size="small"
                        label="Customer Message"
                        multiline
                        minRows={3}
                        value={detailForm.customerMessage}
                        onChange={(event) => setDetailForm((previous) => ({ ...previous, customerMessage: event.target.value }))}
                        InputProps={{ sx: { color: "#fff" } }}
                      />
                      <TextField
                        size="small"
                        label="Internal Notes"
                        multiline
                        minRows={3}
                        value={detailForm.internalNotes}
                        onChange={(event) => setDetailForm((previous) => ({ ...previous, internalNotes: event.target.value }))}
                        InputProps={{ sx: { color: "#fff" } }}
                      />
                      <TextField
                        size="small"
                        label="Job Site Address"
                        value={detailForm.jobSiteLine1}
                        onChange={(event) => setDetailForm((previous) => ({ ...previous, jobSiteLine1: event.target.value }))}
                        InputProps={{ sx: { color: "#fff" } }}
                      />
                      <Box sx={{ display: "flex", gap: 1 }}>
                        <TextField
                          size="small"
                          label="City"
                          value={detailForm.jobSiteCity}
                          onChange={(event) => setDetailForm((previous) => ({ ...previous, jobSiteCity: event.target.value }))}
                          InputProps={{ sx: { color: "#fff" } }}
                        />
                        <TextField
                          size="small"
                          label="State"
                          value={detailForm.jobSiteState}
                          onChange={(event) => setDetailForm((previous) => ({ ...previous, jobSiteState: event.target.value }))}
                          InputProps={{ sx: { color: "#fff" } }}
                        />
                        <TextField
                          size="small"
                          label="Zip"
                          value={detailForm.jobSiteZip}
                          onChange={(event) => setDetailForm((previous) => ({ ...previous, jobSiteZip: event.target.value }))}
                          InputProps={{ sx: { color: "#fff" } }}
                        />
                      </Box>
                    </>
                  ) : (
                    <>
                      <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.75)" }}>
                        Title: {selectedEstimateDetails?.title || "—"}
                      </Typography>
                      <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.75)" }}>
                        Valid Until: {formatDate(selectedEstimateDetails?.valid_until)}
                      </Typography>
                      <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.75)" }}>
                        Customer Message: {selectedEstimateDetails?.customer_message || "—"}
                      </Typography>
                      <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.75)" }}>
                        Internal Notes: {selectedEstimateDetails?.notes || "—"}
                      </Typography>
                      <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.75)" }}>
                        Job Address:
                        {` ${selectedEstimateDetails?.job_address_line1 || ""} ${selectedEstimateDetails?.job_city || selectedEstimateDetails?.job_address_city || ""} ${selectedEstimateDetails?.job_state || selectedEstimateDetails?.job_address_state || ""} ${selectedEstimateDetails?.job_zip_code || selectedEstimateDetails?.job_address_zip || ""}`}
                      </Typography>
                    </>
                  )}
                </Stack>
              </Box>
            </TabPanel>

            <TabPanel value={activeDetailTab} index={2}>
              <Box sx={{ border: "1px solid rgba(255,255,255,0.08)", borderRadius: 1, p: 1.5 }}>
                {selectedEstimateTimeline.length ? (
                  <Stack spacing={1.5}>
                    {selectedEstimateTimeline.map((entry, index) => (
                      <Box
                        key={entry.key}
                        sx={{ display: "flex", gap: 2, alignItems: "flex-start", position: "relative" }}
                      >
                        <Box sx={{ width: 24, display: "flex", justifyContent: "center", position: "relative" }}>
                          <Box
                            sx={{
                              width: 10,
                              height: 10,
                              borderRadius: "50%",
                              mt: 0.45,
                              position: "relative",
                              zIndex: 2,
                              backgroundColor: entry.color,
                            }}
                          />
                          {index < selectedEstimateTimeline.length - 1 ? (
                            <Box
                              sx={{
                                position: "absolute",
                                top: 14,
                                bottom: -20,
                                width: 1.5,
                                backgroundColor: "rgba(255,255,255,0.12)",
                                zIndex: 1,
                              }}
                            />
                          ) : null}
                        </Box>
                        <Paper
                          sx={{
                            flex: 1,
                            p: 1.2,
                            backgroundColor: "rgba(255,255,255,0.03)",
                            border: "1px solid rgba(255,255,255,0.06)",
                            borderRadius: 1.5,
                          }}
                        >
                          <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}>
                            <Typography variant="body2" sx={{ color: "#fff", fontWeight: 600 }}>
                              {entry.label}
                            </Typography>
                            <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.4)" }}>
                              {formatDateTime(entry.date)}
                            </Typography>
                          </Box>
                        </Paper>
                      </Box>
                    ))}
                  </Stack>
                ) : (
                  <Typography sx={{ color: MUTED }}>No activity yet.</Typography>
                )}
              </Box>
            </TabPanel>
          </Box>
        )}
      </Drawer>

      <Dialog open={openAdd} onClose={closeAddDialog} fullWidth maxWidth="md">
        <DialogTitle sx={{ color: "#fff" }}>New Estimate</DialogTitle>
        <DialogContent sx={{ backgroundColor: "#0f172a" }}>
          <Box>
            <Typography variant="subtitle1" sx={{ color: "#fff", fontWeight: 600, mb: 1 }}>
              Customer
            </Typography>
            <Autocomplete
              fullWidth
              options={customers}
              loading={customersLoading}
              value={selectedCustomer}
              onChange={(event, value) => setSelectedCustomer(value)}
              getOptionLabel={customerLabel}
              isOptionEqualToValue={(option, value) => option.id === value?.id}
              renderInput={(params) => (
                <TextField
                  {...params}
                  size="small"
                  label="Search or select customer"
                  sx={{
                    "& .MuiInputBase-root": { color: "#fff" },
                    "& .MuiInputLabel-root": { color: "rgba(255,255,255,0.7)" },
                  }}
                />
              )}
            />

            <Box sx={{ mt: 1 }}>
              <Typography
                variant="body2"
                sx={{
                  color: ACCENT,
                  fontWeight: 600,
                  cursor: "pointer",
                  textDecoration: "underline",
                  textUnderlineOffset: 3,
                }}
                onClick={() => setQuickAdd((previous) => !previous)}
              >
                {quickAdd ? "Hide Quick Add" : "Quick Add"}
              </Typography>
            </Box>

            {quickAdd ? (
              <Paper
                elevation={0}
                sx={{
                  mt: 1,
                  p: 1.5,
                  border: "1px dashed rgba(255,255,255,0.2)",
                  backgroundColor: PANEL_BG,
                }}
              >
                <Stack spacing={1.5} direction={{ xs: "column", sm: "row" }}>
                  <TextField
                    size="small"
                    label="First Name"
                    value={quickCustomer.first_name}
                    onChange={(event) => setQuickCustomer((previous) => ({ ...previous, first_name: event.target.value }))}
                    sx={{ minWidth: 180 }}
                    InputProps={{
                      sx: { color: "#fff" },
                    }}
                  />
                  <TextField
                    size="small"
                    label="Last Name"
                    value={quickCustomer.last_name}
                    onChange={(event) => setQuickCustomer((previous) => ({ ...previous, last_name: event.target.value }))}
                    sx={{ minWidth: 180 }}
                    InputProps={{
                      sx: { color: "#fff" },
                    }}
                  />
                  <TextField
                    size="small"
                    label="Email"
                    value={quickCustomer.email}
                    onChange={(event) => setQuickCustomer((previous) => ({ ...previous, email: event.target.value }))}
                    sx={{ minWidth: 180 }}
                    InputProps={{
                      sx: { color: "#fff" },
                    }}
                  />
                  <TextField
                    size="small"
                    label="Phone"
                    value={quickCustomer.phone}
                    onChange={(event) => setQuickCustomer((previous) => ({ ...previous, phone: event.target.value }))}
                    sx={{ minWidth: 180 }}
                    InputProps={{
                      sx: { color: "#fff" },
                    }}
                  />
                </Stack>
                <Box sx={{ mt: 1.5 }}>
                  <Button
                    size="small"
                    variant="contained"
                    onClick={handleCreateQuickCustomer}
                    disabled={quickCreateLoading}
                    sx={{ backgroundColor: ACCENT, textTransform: "none" }}
                  >
                    {quickCreateLoading ? "Saving..." : "Create Customer"}
                  </Button>
                </Box>
              </Paper>
            ) : null}

            {selectedCustomer ? (
              <Box
                sx={{
                  mt: 1.5,
                  p: 1.5,
                  borderRadius: 1.5,
                  border: "1px solid rgba(255,255,255,0.12)",
                  backgroundColor: PANEL_BG,
                }}
              >
                <Typography variant="subtitle2" sx={{ color: "#fff" }}>
                  {customerLabel(selectedCustomer)}
                </Typography>
                <Typography variant="caption" sx={{ color: MUTED, display: "block" }}>
                  {selectedCustomer.email || "No email"}
                </Typography>
                <Typography variant="caption" sx={{ color: MUTED, display: "block" }}>
                  {customerAddress(selectedCustomer) || "No address"}
                </Typography>
              </Box>
            ) : null}
          </Box>

          <Divider sx={{ my: 3, borderColor: "rgba(255,255,255,0.12)" }} />

          <Box>
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: { xs: "flex-start", sm: "center" },
                flexWrap: "wrap",
                gap: 1,
                mb: 1.5,
              }}
            >
              <Typography variant="subtitle1" sx={{ color: "#fff", fontWeight: 600 }}>
                Line Items
              </Typography>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => openPricebookDialog("create")}
                  sx={{ borderColor: "rgba(255,255,255,0.24)", color: "#fff" }}
                >
                  + Add from Pricebook
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={addCustomLineItem}
                  sx={{ borderColor: "rgba(255,255,255,0.24)", color: "#fff" }}
                >
                  + Add Custom Item
                </Button>
              </Box>
            </Box>
            <TableContainer
              component={Paper}
              sx={{ borderRadius: 1.5, border: "1px solid rgba(255,255,255,0.12)" }}
            >
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Description</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Qty</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Unit Price</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Line Total</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }}>Taxable</TableCell>
                    <TableCell sx={{ color: "rgba(255,255,255,0.7)" }} align="right">
                      Remove
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {lineItems.map((line) => {
                    const total = num(line.qty) * num(line.unit_price);
                    return (
                      <TableRow key={line.id}>
                        <TableCell>
                          <TextField
                            fullWidth
                            size="small"
                            value={line.description}
                            onChange={(event) => updateLineItem(line.id, "description", event.target.value)}
                            InputProps={{ sx: { color: "#fff" } }}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            type="number"
                            size="small"
                            value={line.qty}
                            onChange={(event) => updateLineItem(line.id, "qty", event.target.value)}
                            inputProps={{ min: 0, step: "0.01" }}
                            InputProps={{ sx: { color: "#fff" } }}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            type="number"
                            size="small"
                            value={line.unit_price}
                            onChange={(event) => updateLineItem(line.id, "unit_price", event.target.value)}
                            inputProps={{ min: 0, step: "0.01" }}
                            InputProps={{ sx: { color: "#fff" } }}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: "#fff" }}>
                            {currency(total)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Checkbox
                            checked={Boolean(line.is_taxable)}
                            onChange={(event) => updateLineItem(line.id, "is_taxable", event.target.checked)}
                            sx={{ color: "rgba(255,255,255,0.7)" }}
                          />
                        </TableCell>
                        <TableCell align="right">
                          <IconButton
                            size="small"
                            onClick={() => removeLineItem(line.id)}
                            sx={{ color: "rgba(239,68,68,0.85)" }}
                          >
                            <Delete fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>

            <Box sx={{ mt: 1.5, display: "flex", justifyContent: "flex-end" }}>
              <Box sx={{ width: { xs: "100%", sm: 260 } }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
                  <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.7)" }}>
                    Subtotal
                  </Typography>
                  <Typography variant="body2" sx={{ color: "#fff" }}>
                    {currency(lineTotals.subtotal)}
                  </Typography>
                </Box>
                <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.5 }}>
                  <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.7)" }}>
                    Tax
                  </Typography>
                  <Typography variant="body2" sx={{ color: "#fff" }}>
                    {currency(lineTotals.tax)}
                  </Typography>
                </Box>
                <Box sx={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid rgba(255,255,255,0.16)", pt: 1 }}>
                  <Typography variant="subtitle2" sx={{ color: "#fff" }}>
                    Total
                  </Typography>
                  <Typography variant="subtitle2" sx={{ color: "#fff", fontWeight: 700 }}>
                    {currency(lineTotals.total)}
                  </Typography>
                </Box>
              </Box>
            </Box>
          </Box>

          <Divider sx={{ my: 3, borderColor: "rgba(255,255,255,0.12)" }} />

          <Box>
            <Typography variant="subtitle1" sx={{ color: "#fff", fontWeight: 600, mb: 1 }}>
              Details
            </Typography>
            <Stack spacing={1.5}>
              <TextField
                fullWidth
                size="small"
                label="Title"
                value={form.title}
                onChange={(event) => updateForm("title", event.target.value)}
                InputProps={{ sx: { color: "#fff" } }}
              />
              <TextField
                fullWidth
                size="small"
                type="date"
                label="Valid Until"
                value={form.validUntil}
                onChange={(event) => updateForm("validUntil", event.target.value)}
                InputLabelProps={{ shrink: true }}
                InputProps={{ sx: { color: "#fff" } }}
              />
              <TextField
                fullWidth
                multiline
                minRows={3}
                size="small"
                label="Customer Message"
                value={form.customerMessage}
                onChange={(event) => updateForm("customerMessage", event.target.value)}
                InputProps={{ sx: { color: "#fff" } }}
              />
              <TextField
                fullWidth
                multiline
                minRows={3}
                size="small"
                label="Internal Notes"
                value={form.internalNotes}
                onChange={(event) => updateForm("internalNotes", event.target.value)}
                InputProps={{ sx: { color: "#fff" } }}
              />

              <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mt: 0.5 }}>
                <Typography variant="body2" sx={{ color: "#fff", fontWeight: 600 }}>
                  Job Site Address
                </Typography>
                <Button size="small" variant="text" onClick={applyCustomerAddress} sx={{ color: ACCENT, p: 0 }}>
                  Use customer address
                </Button>
              </Box>

              <TextField
                fullWidth
                size="small"
                label="Line 1"
                value={form.jobSiteLine1}
                onChange={(event) => updateForm("jobSiteLine1", event.target.value)}
                InputProps={{ sx: { color: "#fff" } }}
              />
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <TextField
                  size="small"
                  label="City"
                  value={form.jobSiteCity}
                  onChange={(event) => updateForm("jobSiteCity", event.target.value)}
                  InputProps={{ sx: { color: "#fff" } }}
                  sx={{ flex: 1, minWidth: 180 }}
                />
                <TextField
                  size="small"
                  label="State"
                  value={form.jobSiteState}
                  onChange={(event) => updateForm("jobSiteState", event.target.value)}
                  InputProps={{ sx: { color: "#fff" } }}
                  sx={{ minWidth: 140 }}
                />
                <TextField
                  size="small"
                  label="Zip"
                  value={form.jobSiteZip}
                  onChange={(event) => updateForm("jobSiteZip", event.target.value)}
                  InputProps={{ sx: { color: "#fff" } }}
                  sx={{ minWidth: 120 }}
                />
              </Box>
            </Stack>
          </Box>
        </DialogContent>

        <DialogActions sx={{ p: 2 }}>
          <Button onClick={closeAddDialog} sx={{ color: "rgba(255,255,255,0.8)" }}>
            Cancel
          </Button>
          <Button
            variant="outlined"
            disabled={saving || !selectedCustomer}
            onClick={() => handleSaveEstimate(false)}
            sx={{ borderColor: "rgba(255,255,255,0.28)", color: "#fff", textTransform: "none" }}
          >
            {saving ? "Saving..." : "Save as Draft"}
          </Button>
          <Button
            variant="contained"
            disabled={saving || !selectedCustomer}
            onClick={() => handleSaveEstimate(true)}
            sx={{ backgroundColor: ACCENT, textTransform: "none", "&:hover": { backgroundColor: "#6B4FD8" } }}
          >
            {saving ? "Saving..." : "Save & Send"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={pricebookOpen}
        onClose={() => setPricebookOpen(false)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle sx={{ color: "#fff" }}>Add from Pricebook</DialogTitle>
        <DialogContent sx={{ backgroundColor: "#0f172a" }}>
          {pricebookLoading ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
              <CircularProgress size={26} sx={{ color: ACCENT }} />
            </Box>
          ) : (
            <Autocomplete
              fullWidth
              options={pricebookItems}
              value={pricebookSelection}
              onChange={(event, value) => setPricebookSelection(value)}
              getOptionLabel={renderPricebookLabel}
              isOptionEqualToValue={(option, value) => option.id === value?.id}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Search pricebook item"
                  size="small"
                  InputProps={{
                    ...params.InputProps,
                    sx: { color: "#fff" },
                  }}
                />
              )}
            />
        )}
          <TextField
            size="small"
            type="number"
            label="Quantity"
            value={pricebookQty}
            onChange={(event) => setPricebookQty(event.target.value)}
            inputProps={{ min: 1, step: "0.01" }}
            sx={{ mt: 1.5 }}
            InputProps={{ sx: { color: "#fff" } }}
          />
          {pricebookSelection ? (
            <Box sx={{ mt: 1.5, p: 1.5, border: "1px solid rgba(255,255,255,0.14)", borderRadius: 1, backgroundColor: PANEL_BG }}>
              <Typography variant="body2" sx={{ color: "#fff", fontWeight: 600 }}>
                {pricebookSelection.name || pricebookSelection.description || "Item"}
              </Typography>
              <Typography variant="caption" sx={{ color: MUTED }}>
                Unit price: {currency(pricebookSelection.unit_price)}
              </Typography>
              <Typography variant="caption" sx={{ color: MUTED, display: "block" }}>
                Tax: {num(pricebookSelection.tax_rate)}% · Taxable: {pricebookSelection.is_taxable ? "Yes" : "No"}
              </Typography>
            </Box>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPricebookOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={addPricebookLine}
            disabled={!pricebookSelection || Boolean(drawerActionLoading) || num(pricebookQty) <= 0}
            sx={{ backgroundColor: ACCENT, textTransform: "none", "&:hover": { backgroundColor: "#6B4FD8" } }}
          >
            Add
          </Button>
        </DialogActions>
      </Dialog>

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={closeMenu}>
        <MenuItem
          onClick={() => {
            if (menuEstimate) {
              setSelectedEstimate(menuEstimate);
            }
            closeMenu();
          }}
        >
          View
        </MenuItem>
      </Menu>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={closeSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert severity={snackbar.severity} onClose={closeSnackbar} sx={{ width: "100%" }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default FSEstimates;

