import { useCallback, useEffect, useMemo, useState } from "react";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Drawer,
  FormControl,
  IconButton,
  InputAdornment,
  Link as MuiLink,
  Menu,
  MenuItem,
  Paper,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Select,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Stack,
  Typography,
} from "@mui/material";
import Add from "@mui/icons-material/Add";
import AttachMoney from "@mui/icons-material/AttachMoney";
import Receipt from "@mui/icons-material/Receipt";
import ReceiptLong from "@mui/icons-material/ReceiptLong";
import CreditCard from "@mui/icons-material/CreditCard";
import AccountBalance from "@mui/icons-material/AccountBalance";
import Search from "@mui/icons-material/Search";
import MoreVert from "@mui/icons-material/MoreVert";
import Close from "@mui/icons-material/Close";
import ContentCopy from "@mui/icons-material/ContentCopy";
import FileDownload from "@mui/icons-material/FileDownload";
import {
  deletePayment,
  extractList,
  createPayment,
  getPayments,
  getProperties,
  getLeases,
  getTenants,
  getTransactions,
} from "../services/api";
import { useUser } from "../services/userContext";
import KPIDashboard from "../components/KPIDashboard";
import PageHeader from "../components/PageHeader";

const STATUS_STYLES = {
  completed: { backgroundColor: "rgba(76,175,80,0.16)", color: "#4caf50" },
  pending: { backgroundColor: "rgba(255,152,0,0.16)", color: "#ff9800" },
  processing: { backgroundColor: "rgba(255,152,0,0.16)", color: "#ff9800" },
  failed: { backgroundColor: "rgba(244,67,54,0.16)", color: "#f44336" },
  refunded: { backgroundColor: "rgba(158,158,158,0.16)", color: "#9e9e9e" },
};

const METHOD_OPTIONS = {
  bank_transfer: { label: "Bank Transfer", icon: <AccountBalance fontSize="small" /> },
  credit_card: { label: "Credit Card", icon: <CreditCard fontSize="small" /> },
  check: { label: "Check", icon: <ReceiptLong fontSize="small" /> },
  cash: { label: "Cash", icon: <AttachMoney fontSize="small" /> },
  other: { label: "Other", icon: <Receipt fontSize="small" /> },
};

const PAYMENT_METHOD_OPTIONS = [
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "credit_card", label: "Credit Card" },
  { value: "check", label: "Check" },
  { value: "cash", label: "Cash" },
  { value: "other", label: "Other" },
];

const PAYMENT_STATUS_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "completed", label: "Completed" },
  { value: "failed", label: "Failed" },
  { value: "refunded", label: "Refunded" },
];

const defaultRecordPaymentDate = () => new Date().toISOString().slice(0, 10);
const emptyRecordPaymentValues = () => ({
  lease: "",
  amount: "",
  payment_date: defaultRecordPaymentDate(),
  payment_method: "",
  status: "",
  notes: "",
});

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "completed", label: "Completed" },
  { value: "pending", label: "Pending" },
  { value: "failed", label: "Failed" },
  { value: "refunded", label: "Refunded" },
];

const METHOD_FILTERS = [
  { value: "all", label: "All Methods" },
  { value: "credit_card", label: "Credit Card" },
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "check", label: "Check" },
  { value: "cash", label: "Cash" },
];

const DATE_PRESETS = [
  { value: "all", label: "All Time" },
  { value: "this_month", label: "This Month" },
  { value: "last_month", label: "Last Month" },
  { value: "last_90_days", label: "Last 90 Days" },
  { value: "this_year", label: "This Year" },
];

const AVATAR_COLORS = ["#7c5cfc", "#3b82f6", "#22c55e", "#eab308", "#ef4444", "#8b5cf6", "#06b6d4", "#ec4899"];

const parseList = (payload) => {
  const extracted = extractList(payload);
  if (extracted.length > 0 || Array.isArray(payload)) {
    return extracted;
  }
  if (Array.isArray(payload?.rows)) {
    return payload.rows;
  }
  if (Array.isArray(payload?.data)) {
    return payload.data;
  }
  return [];
};

const parseAmount = (value) => {
  const amount = Number(value);
  return Number.isNaN(amount) ? 0 : amount;
};

const formatMoney = (value) =>
  parseAmount(value).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });

const parseDate = (value) => {
  if (!value) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const parsePaymentDate = (payment) => {
  if (!payment) {
    return null;
  }
  if (payment.payment_date) {
    return parseDate(payment.payment_date);
  }
  return parseDate(payment.created_at || payment.date);
};

const formatDate = (value) =>
  value
    ? value.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "-";

const formatDateTime = (value) =>
  value
    ? value.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "-";

const relativeTime = (value) => {
  if (!value) {
    return "";
  }
  const diffMs = Date.now() - value.getTime();
  const diffSeconds = Math.floor(diffMs / 1000);
  if (diffSeconds < 60) {
    return "just now";
  }
  const minutes = Math.floor(diffSeconds / 60);
  if (minutes < 60) {
    return minutes + " min ago";
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return hours + " hr ago";
  }
  const days = Math.floor(hours / 24);
  if (days < 30) {
    return days + " day" + (days === 1 ? "" : "s") + " ago";
  }
  const months = Math.floor(days / 30);
  if (months < 12) {
    return months + " month" + (months === 1 ? "" : "s") + " ago";
  }
  const years = Math.floor(months / 12);
  return years + " year" + (years === 1 ? "" : "s") + " ago";
};

const normalize = (value) => String(value || "").toLowerCase();

const statusLabel = (status) => {
  const normalized = normalize(status);
  return (
    {
      completed: "Completed",
      pending: "Pending",
      processing: "Processing",
      failed: "Failed",
      refunded: "Refunded",
    }[normalized] || "Unknown"
  );
};

const statusStyle = (status) => STATUS_STYLES[normalize(status)] || STATUS_STYLES.processing;

const getMethodMeta = (value) => METHOD_OPTIONS[normalize(value)] || { label: normalize(value).replace(/_/g, " "), icon: <Receipt fontSize="small" /> };

const initialsFrom = (text) => {
  const parts = String(text || "").split(" ");
  const first = parts[0] ? parts[0][0] : "";
  const second = parts[1] ? parts[1][0] : "";
  return (first + second).toUpperCase();
};

const avatarColorFor = (text) => {
  if (!text) {
    return AVATAR_COLORS[0];
  }
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = text.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
};

const getTenant = (payment) => {
  const tenant = payment?.lease_detail?.tenant_detail;
  if (!tenant) {
    return null;
  }
  return {
    id: tenant.id || payment.lease_detail?.tenant,
    name: ((tenant.first_name || "") + " " + (tenant.last_name || "")).trim() || "N/A",
    email: tenant.email || "",
  };
};

const getUnit = (payment) => payment?.lease_detail?.unit_detail || null;

const getPropertyName = (payment, propertyMap) => {
  const unit = getUnit(payment);
  if (!unit) {
    return "N/A";
  }
  if (unit.property_name) {
    return unit.property_name;
  }
  if (payment?.lease_detail?.property_name) {
    return payment.lease_detail.property_name;
  }
  const propertyId = unit.property;
  if (propertyId && propertyMap?.[propertyId]) {
    return propertyMap[propertyId];
  }
  if (propertyId) {
    return "Property #" + propertyId;
  }
  return "N/A";
};

const getUnitLabel = (payment) => {
  const unit = getUnit(payment);
  if (!unit) {
    return "-";
  }
  return unit.unit_number || unit.number || unit.unit || "-";
};

const computeMonthlyTotals = (items) => {
  const now = new Date();
  const totals = [];
  for (let i = 5; i >= 0; i -= 1) {
    const point = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const targetYear = point.getFullYear();
    const targetMonth = point.getMonth();
    const total = items
      .filter((payment) => {
        if (normalize(payment.status) !== "completed") {
          return false;
        }
        const date = parsePaymentDate(payment);
        return date && date.getFullYear() === targetYear && date.getMonth() === targetMonth;
      })
      .reduce((sum, payment) => sum + parseAmount(payment.amount), 0);
    totals.push({
      label: point.toLocaleDateString("en-US", { month: "short" }),
      total,
    });
  }
  return totals;
};

const dateRangeForPreset = (preset) => {
  const now = new Date();
  const start = new Date(now);
  const end = new Date(now);

  if (preset === "all") {
    return null;
  }

  if (preset === "this_month") {
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    end.setMonth(end.getMonth() + 1, 0);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  if (preset === "last_month") {
    start.setMonth(start.getMonth() - 1, 1);
    start.setHours(0, 0, 0, 0);
    end.setMonth(end.getMonth(), 0);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  if (preset === "last_90_days") {
    start.setDate(start.getDate() - 89);
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  if (preset === "this_year") {
    start.setMonth(0, 1);
    start.setHours(0, 0, 0, 0);
    end.setMonth(11, 31);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  return null;
};

const toMonospace = (value) => String(value || "");

const resolveForeignId = (value) => {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number") {
    return Number.isNaN(value) ? null : value;
  }
  if (typeof value === "object") {
    return resolveForeignId(value.id);
  }
  const number = Number(value);
  return Number.isNaN(number) ? null : number;
};

function PaymentsList() {
  const { role } = useUser();
  const navigate = useNavigate();
  const location = useLocation();

  const [payments, setPayments] = useState([]);
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [methodFilter, setMethodFilter] = useState("all");
  const [datePreset, setDatePreset] = useState("all");

  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuPaymentId, setMenuPaymentId] = useState(null);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTransactions, setDrawerTransactions] = useState([]);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [recordPaymentOpen, setRecordPaymentOpen] = useState(false);
  const [recordPaymentValues, setRecordPaymentValues] = useState(emptyRecordPaymentValues());
  const [recordPaymentErrors, setRecordPaymentErrors] = useState({});
  const [recordPaymentLeases, setRecordPaymentLeases] = useState([]);
  const [recordPaymentLeaseLoading, setRecordPaymentLeaseLoading] = useState(false);
  const [recordPaymentSubmitting, setRecordPaymentSubmitting] = useState(false);

  const showSnackbar = (message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  };

  const loadPayments = useCallback(async () => {
    setLoading(true);
    try {
      const requests =
        role === "tenant"
          ? [getPayments(), getProperties(), getTenants()]
          : [getPayments(), getProperties()];
      const [paymentsRes, propertiesRes, tenantsRes] = await Promise.all(requests);
      const rawPayments = extractList(paymentsRes?.data);
      const rawProperties = extractList(propertiesRes?.data);
      const tenantId =
        role === "tenant"
          ? resolveForeignId(tenantsRes?.data && extractList(tenantsRes?.data)[0]?.id)
          : null;

      const tenantFilteredPayments =
        role === "tenant" && tenantId
          ? rawPayments.filter((payment) => {
              const paymentTenantId = resolveForeignId(payment?.lease_detail?.tenant_detail?.id);
              if (paymentTenantId) {
                return paymentTenantId === tenantId;
              }
              return resolveForeignId(payment?.lease_detail?.tenant) === tenantId;
            })
          : rawPayments;

      setPayments(tenantFilteredPayments);
      setProperties(rawProperties);
      setError("");
    } catch (err) {
      setError("Unable to load payments.");
      showSnackbar("Unable to load payments.", "error");
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments]);

  useEffect(() => {
    if (location.state?.snackbar?.message) {
      setSnackbar({
        open: true,
        message: location.state.snackbar.message,
        severity: location.state.snackbar.severity || "success",
      });
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.pathname, location.state, navigate]);

  const propertyMap = useMemo(() => {
    const map = {};
    properties.forEach((property) => {
      map[property.id] = property.name;
    });
    return map;
  }, [properties]);

  const now = useMemo(() => new Date(), []);

  const completedPayments = useMemo(() => payments.filter((payment) => normalize(payment.status) === "completed"), [payments]);
  const pendingCount = useMemo(
    () => payments.filter((payment) => ["pending", "processing"].includes(normalize(payment.status))).length,
    [payments]
  );
  const failedCount = useMemo(
    () => payments.filter((payment) => normalize(payment.status) === "failed").length,
    [payments]
  );
  const totalCollected = useMemo(
    () => completedPayments.reduce((sum, payment) => sum + parseAmount(payment.amount), 0),
    [completedPayments]
  );

  const thisMonthCollected = useMemo(() => {
    return completedPayments.reduce((sum, payment) => {
      const d = parsePaymentDate(payment);
      if (!d) {
        return sum;
      }
      if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) {
        return sum + parseAmount(payment.amount);
      }
      return sum;
    }, 0);
  }, [completedPayments, now]);

  const avgPayment = useMemo(
    () =>
      completedPayments.length
        ? completedPayments.reduce((sum, payment) => sum + parseAmount(payment.amount), 0) /
          completedPayments.length
        : 0,
    [completedPayments]
  );

  const statCards = useMemo(
    () => [
      {
        label: "Total Collected",
        value: formatMoney(totalCollected),
        icon: <AttachMoney sx={{ fontSize: 18, color: "text.secondary" }} />,
      },
      {
        label: "This Month",
        value: formatMoney(thisMonthCollected),
        color: "#4caf50",
        icon: <AttachMoney sx={{ fontSize: 18, color: "text.secondary" }} />,
      },
      {
        label: "Pending",
        value: String(pendingCount),
        color: "#ff9800",
        icon: <Search sx={{ fontSize: 18, color: "text.secondary" }} />,
      },
      {
        label: "Failed",
        value: String(failedCount),
        color: "#f44336",
        icon: <Close sx={{ fontSize: 18, color: "text.secondary" }} />,
      },
      {
        label: "Avg Payment",
        value: formatMoney(avgPayment),
        icon: <AttachMoney sx={{ fontSize: 18, color: "text.secondary" }} />,
      },
    ],
    [totalCollected, thisMonthCollected, pendingCount, failedCount, avgPayment]
  );

  const filteredPayments = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    const range = dateRangeForPreset(datePreset);

    return payments.filter((payment) => {
      const tenant = getTenant(payment);
      const propertyName = getPropertyName(payment, propertyMap);
      const unit = getUnitLabel(payment);
      const method = normalize(payment.payment_method);
      const status = normalize(payment.status);
      const date = parsePaymentDate(payment);
      const searchAmount = parseAmount(payment.amount);

      if (statusFilter !== "all" && status !== statusFilter) {
        return false;
      }
      if (methodFilter !== "all" && method !== methodFilter) {
        return false;
      }

      if (range && date) {
        if (date < range.start || date > range.end) {
          return false;
        }
      }

      if (!normalizedSearch) {
        return true;
      }

      const haystack = [
        tenant?.name,
        tenant?.email,
        propertyName,
        unit,
        getMethodMeta(method).label,
        formatMoney(searchAmount),
      ]
        .join(" ")
        .toLowerCase();

      if (haystack.includes(normalizedSearch)) {
        return true;
      }

      return String(searchAmount).toLowerCase().includes(normalizedSearch);
    });
  }, [datePreset, methodFilter, methodFilter, payments, propertyMap, searchTerm, statusFilter]);

  const monthlyTotals = useMemo(() => computeMonthlyTotals(payments), [payments]);
  const maxMonthTotal = useMemo(() => {
    const max = monthlyTotals.map((item) => item.total);
    return Math.max(...max, 1);
  }, [monthlyTotals]);

  const menuPayment = useMemo(
    () => filteredPayments.find((payment) => payment.id === menuPaymentId) || null,
    [filteredPayments, menuPaymentId]
  );

  const handleCopy = async (value, message) => {
    if (!value) {
      return;
    }
    try {
      await navigator.clipboard.writeText(String(value));
      showSnackbar(message || "Copied to clipboard", "success");
    } catch (error) {
      showSnackbar("Unable to copy value", "error");
    }
  };

  const getAmountColor = (status) => {
    const normalized = normalize(status);
    if (normalized === "pending" || normalized === "processing") {
      return "#fbbf24";
    }
    if (normalized === "failed") {
      return "#ef4444";
    }
    if (normalized === "refunded") {
      return "#9ca3af";
    }
    return "#27ca40";
  };

  const loadDrawerTransactions = useCallback(async (payment) => {
    if (!payment) {
      setDrawerTransactions([]);
      setDrawerLoading(false);
      return;
    }

    try {
      const txRes = await getTransactions();
      const allTransactions = parseList(txRes?.data);
      const targetPaymentId = resolveForeignId(payment.id);
      const targetLeaseId = resolveForeignId(payment.lease || payment.lease_detail?.id);
      const matches = allTransactions.filter((transaction) => {
        const txPaymentId = resolveForeignId(transaction.payment);
        if (targetPaymentId !== null && txPaymentId !== null) {
          return txPaymentId === targetPaymentId;
        }
        const txLeaseId = resolveForeignId(transaction.lease);
        if (targetLeaseId !== null && txLeaseId !== null) {
          return txLeaseId === targetLeaseId;
        }
        return false;
      });
      setDrawerTransactions(matches);
    } catch (error) {
      setDrawerTransactions([]);
    } finally {
      setDrawerLoading(false);
    }
  }, []);

  const openDrawer = (payment) => {
    setSelectedPayment(payment);
    setDrawerOpen(true);
    setDrawerLoading(true);
    setDrawerTransactions([]);
    loadDrawerTransactions(payment);
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setSelectedPayment(null);
    setDrawerTransactions([]);
  };

  const openMenu = (event, payment) => {
    event.stopPropagation();
    setMenuAnchor(event.currentTarget);
    setMenuPaymentId(payment.id);
  };

  const closeMenu = () => {
    setMenuAnchor(null);
    setMenuPaymentId(null);
  };

  const handleDelete = async () => {
    if (!menuPayment) {
      return;
    }
    if (!window.confirm("Delete this payment?")) {
      return;
    }
    try {
      await deletePayment(menuPayment.id);
      showSnackbar("Payment deleted successfully", "success");
      closeMenu();
      setDrawerOpen(false);
      setSelectedPayment(null);
      loadPayments();
    } catch (error) {
      showSnackbar("Unable to delete payment", "error");
    }
  };

  const handleMenuAction = (action) => {
    if (!menuPayment) {
      closeMenu();
      return;
    }

    const tenant = getTenant(menuPayment);
    const leaseId = menuPayment.lease || menuPayment.lease_detail?.id;
    const paymentId = menuPayment.id;

    if (action === "tenant") {
      closeMenu();
      if (tenant?.id) {
        navigate("/tenants/" + tenant.id);
      } else {
        showSnackbar("Tenant details are unavailable.", "error");
      }
      return;
    }

    if (action === "lease") {
      closeMenu();
      if (leaseId) {
        navigate("/leases/" + leaseId);
      } else {
        showSnackbar("Lease details are unavailable.", "error");
      }
      return;
    }

    if (action === "refund") {
      closeMenu();
      showSnackbar("Opening payment for refund update.", "info");
      navigate("/payments/" + paymentId + "/edit");
      return;
    }

    if (action === "retry") {
      closeMenu();
      showSnackbar("Retry flow started. If needed, create a matching payment manually.", "info");
      navigate("/payments/new", { state: { sourcePaymentId: paymentId, retry: true } });
      return;
    }

    if (action === "delete") {
      handleDelete();
      return;
    }
  };

  const getRecordPaymentLeaseLabel = (lease) => {
    if (!lease) {
      return "";
    }
    const tenantName = lease.tenant_detail
      ? `${lease.tenant_detail.first_name || ""} ${lease.tenant_detail.last_name || ""}`.trim() || `Tenant #${lease.tenant || ""}`
      : `Tenant #${lease.tenant || ""}`;
    const unit = lease.unit_detail;
    const propertyName = unit?.property_detail?.name || propertyMap[unit?.property] || `Property #${unit?.property || ""}`;
    const unitName = unit ? `Unit ${unit.unit_number || ""}` : `Unit #${lease.unit || ""}`;
    return `${tenantName} - ${propertyName} - ${unitName}`.trim();
  };

  const closeRecordPaymentDialog = () => {
    setRecordPaymentOpen(false);
    setRecordPaymentErrors({});
    setRecordPaymentValues(emptyRecordPaymentValues());
  };

  const openRecordPaymentDialog = async () => {
    setRecordPaymentErrors({});
    setRecordPaymentValues(emptyRecordPaymentValues());
    setRecordPaymentOpen(true);
    if (recordPaymentLeases.length > 0) {
      return;
    }
    setRecordPaymentLeaseLoading(true);
    try {
      const leasesRes = await getLeases();
      setRecordPaymentLeases(extractList(leasesRes?.data));
    } catch (error) {
      showSnackbar("Unable to load leases for manual payment.", "error");
      setRecordPaymentLeases([]);
    } finally {
      setRecordPaymentLeaseLoading(false);
    }
  };

  const updateRecordPaymentField = (field) => (event) => {
    setRecordPaymentValues((prev) => ({ ...prev, [field]: event.target.value }));
    if (recordPaymentErrors[field]) {
      setRecordPaymentErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const validateRecordPayment = () => {
    const nextErrors = {};
    if (!String(recordPaymentValues.lease || "").trim()) {
      nextErrors.lease = "This field is required.";
    }
    const amount = Number(recordPaymentValues.amount);
    if (!recordPaymentValues.amount || Number.isNaN(amount) || amount <= 0) {
      nextErrors.amount = "Amount must be greater than 0.";
    }
    if (!String(recordPaymentValues.payment_date || "").trim()) {
      nextErrors.payment_date = "This field is required.";
    }
    if (!String(recordPaymentValues.payment_method || "").trim()) {
      nextErrors.payment_method = "This field is required.";
    }
    if (!String(recordPaymentValues.status || "").trim()) {
      nextErrors.status = "This field is required.";
    }
    return nextErrors;
  };

  const submitRecordPayment = async () => {
    const nextErrors = validateRecordPayment();
    if (Object.keys(nextErrors).length > 0) {
      setRecordPaymentErrors(nextErrors);
      return;
    }

    setRecordPaymentSubmitting(true);
    try {
      const payload = {
        lease: Number(recordPaymentValues.lease),
        amount: Number(recordPaymentValues.amount),
        payment_date: recordPaymentValues.payment_date,
        payment_method: recordPaymentValues.payment_method,
        status: recordPaymentValues.status,
        notes: recordPaymentValues.notes || "",
      };
      await createPayment(payload);
      showSnackbar("Payment recorded and posted to accounting.", "success");
      setRecordPaymentOpen(false);
      setRecordPaymentValues(emptyRecordPaymentValues());
      await loadPayments();
    } catch (error) {
      showSnackbar("Unable to record payment.", "error");
    } finally {
      setRecordPaymentSubmitting(false);
    }
  };

  const selectedTenant = useMemo(() => {
    if (!selectedPayment) {
      return null;
    }
    return getTenant(selectedPayment);
  }, [selectedPayment]);

  const selectedLeaseId = useMemo(() => {
    if (!selectedPayment) {
      return "";
    }
    return selectedPayment.lease || selectedPayment.lease_detail?.id || "";
  }, [selectedPayment]);

  const selectedProperty = useMemo(() => {
    if (!selectedPayment) {
      return "N/A";
    }
    return getPropertyName(selectedPayment, propertyMap);
  }, [selectedPayment, propertyMap]);

  const selectedUnit = useMemo(() => {
    if (!selectedPayment) {
      return "-";
    }
    return getUnitLabel(selectedPayment);
  }, [selectedPayment]);

  const selectedMethod = useMemo(() => {
    if (!selectedPayment) {
      return METHOD_OPTIONS.other;
    }
    return getMethodMeta(selectedPayment.payment_method);
  }, [selectedPayment]);

  const selectedDate = useMemo(() => {
    if (!selectedPayment) {
      return null;
    }
    return parsePaymentDate(selectedPayment) || parseDate(selectedPayment.created_at);
  }, [selectedPayment]);

  const selectedStatus = useMemo(() => {
    if (!selectedPayment) {
      return "";
    }
    return statusLabel(selectedPayment.status);
  }, [selectedPayment]);

  const selectedTransactionId = useMemo(() => {
    if (!selectedPayment) {
      return "";
    }

    const directId = selectedPayment.transaction_id;
    if (directId) {
      return toMonospace(directId);
    }

    if (selectedPayment.transaction) {
      if (typeof selectedPayment.transaction === "object") {
        return toMonospace(selectedPayment.transaction.id || "");
      }
      return toMonospace(selectedPayment.transaction);
    }

    if (selectedPayment.transactions && selectedPayment.transactions.length > 0) {
      const firstTransaction = selectedPayment.transactions[0];
      return toMonospace(firstTransaction.id || firstTransaction.transaction_id || "");
    }

    if (drawerTransactions.length > 0) {
      return toMonospace(drawerTransactions[0].id || "");
    }

    return "";
  }, [drawerTransactions, selectedPayment]);

  const selectedStripeId = useMemo(() => {
    if (!selectedPayment) {
      return "";
    }
    return toMonospace(selectedPayment.stripe_payment_intent_id || "");
  }, [selectedPayment]);

  const selectedHasAccounting = useMemo(() => {
    if (!selectedPayment) {
      return false;
    }
    if (selectedPayment.journal_entry || selectedPayment.journal_entry_id || selectedPayment.transaction || selectedPayment.transaction_id) {
      return true;
    }
    return drawerTransactions.length > 0;
  }, [drawerTransactions.length, selectedPayment]);

  const drawerEntryTransaction = useMemo(() => {
    if (!selectedPayment) {
      return null;
    }
    if (selectedPayment.transactions && selectedPayment.transactions.length > 0) {
      return selectedPayment.transactions[0];
    }
    if (drawerTransactions.length > 0) {
      return drawerTransactions[0];
    }
    return null;
  }, [drawerTransactions, selectedPayment]);

  const drawerStatusColor = useMemo(() => {
    if (!selectedPayment) {
      return "#27ca40";
    }
    const normalized = normalize(selectedPayment.status);
    if (normalized === "pending" || normalized === "processing") {
      return "#fbbf24";
    }
    if (normalized === "failed") {
      return "#ef4444";
    }
    return "#27ca40";
  }, [selectedPayment]);

  const drawerStatusText = useMemo(() => {
    if (!selectedPayment) {
      return "";
    }
    const normalized = normalize(selectedPayment.status);
    if (normalized === "completed") {
      return "Payment completed";
    }
    if (normalized === "pending" || normalized === "processing") {
      return "Payment pending";
    }
    if (normalized === "failed") {
      return "Payment failed";
    }
    if (normalized === "refunded") {
      return "Payment refunded";
    }
    return "Payment status unknown";
  }, [selectedPayment]);

  const postedDate = useMemo(() => {
    if (!selectedPayment) {
      return null;
    }
    return parseDate(selectedPayment.updated_at) || parseDate(selectedPayment.created_at) || parseDate(selectedPayment.payment_date);
  }, [selectedPayment]);

  const debitLine = useMemo(() => {
    if (!selectedPayment) {
      return "";
    }
    const source = drawerEntryTransaction;
    const categoryCode =
      source?.category_detail?.account_code ||
      (selectedPayment.journal_entry && selectedPayment.journal_entry?.debit_account_code) ||
      "1020";
    const categoryName =
      source?.category_detail?.name ||
      selectedPayment.journal_entry?.debit_account_name ||
      "Cash";
    return "Debit: " + categoryName + " (" + categoryCode + ") � " + formatMoney(selectedPayment.amount);
  }, [selectedPayment, drawerEntryTransaction]);

  const creditLine = useMemo(() => {
    if (!selectedPayment) {
      return "";
    }
    const source = drawerEntryTransaction;
    const categoryCode =
      source?.category_detail?.account_code ||
      (selectedPayment.journal_entry && selectedPayment.journal_entry?.credit_account_code) ||
      "4100";
    const categoryName =
      source?.category_detail?.name ||
      selectedPayment.journal_entry?.credit_account_name ||
      "Rental Income";
    return "Credit: " + categoryName + " (" + categoryCode + ") � " + formatMoney(selectedPayment.amount);
  }, [selectedPayment, drawerEntryTransaction]);

  return (
    <Box sx={{ p: 3, color: "text.primary" }}>
      <PageHeader
        title="Payments"
        subtitle="Track payment activity and statuses."
        actions={(
          <Button
            variant="contained"
            startIcon={<Add />}
            onClick={openRecordPaymentDialog}
            sx={{ backgroundColor: "#7c5cfc", textTransform: "none", px: 2 }}
          >
            Record Payment
          </Button>
        )}
      />

      {error ? (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      ) : null}

      <KPIDashboard items={statCards} />

      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 2,
          mb: 3,
          flexWrap: "wrap",
        }}
      >
        <TextField
          value={searchTerm}
          onChange={(event) => setSearchTerm(event.target.value)}
          placeholder="Search by tenant, property, or unit..."
          size="small"
          sx={{ maxWidth: { xs: "100%", sm: 300 }, width: "100%" }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search sx={{ color: "rgba(255,255,255,0.5)" }} />
              </InputAdornment>
            ),
          }}
        />

        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          {STATUS_FILTERS.map((status) => {
            const active = statusFilter === status.value;
            return (
              <Chip
                key={status.value}
                label={status.label}
                onClick={() => setStatusFilter(status.value)}
                size="small"
                sx={{
                  borderRadius: 12,
                  backgroundColor: (theme) =>
                    active
                      ? "#7C5CFC"
                      : theme.palette.mode === "dark"
                      ? "rgba(255,255,255,0.03)"
                      : "rgba(0,0,0,0.04)",
                  color: (theme) => (active ? "#fff" : theme.palette.text.secondary),
                  border: (theme) =>
                    active
                      ? "none"
                      : `1px solid ${
                          theme.palette.mode === "dark" ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.14)"
                        }`,
                  textTransform: "none",
                  fontWeight: 600,
                  cursor: "pointer",
                  "&:hover": {
                    backgroundColor: (theme) =>
                      active
                        ? "#6d4de8"
                        : theme.palette.mode === "dark"
                        ? "rgba(255,255,255,0.06)"
                        : "rgba(0,0,0,0.08)",
                  },
                }}
              />
            );
          })}
        </Box>

        <FormControl size="small" sx={{ minWidth: 170 }}>
          <Select
            native
            value={methodFilter}
            onChange={(event) => setMethodFilter(event.target.value)}
            sx={{
              color: "text.primary",
              backgroundColor: (theme) =>
                theme.palette.mode === "dark" ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)",
            }}
          >
            {METHOD_FILTERS.map((method) => (
              <option style={{ color: "inherit" }} key={method.value} value={method.value}>
                {method.label}
              </option>
            ))}
          </Select>
        </FormControl>

        <FormControl size="small" sx={{ minWidth: 170 }}>
          <Select
            native
            value={datePreset}
            onChange={(event) => setDatePreset(event.target.value)}
            sx={{
              color: "text.primary",
              backgroundColor: (theme) =>
                theme.palette.mode === "dark" ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)",
            }}
          >
            {DATE_PRESETS.map((preset) => (
              <option style={{ color: "inherit" }} key={preset.value} value={preset.value}>
                {preset.label}
              </option>
            ))}
          </Select>
        </FormControl>
      </Box>

      <Paper
        sx={{
          p: 2,
          mb: 3,
          borderRadius: 2,
          border: (theme) =>
            theme.palette.mode === "dark" ? "1px solid rgba(255,255,255,0.06)" : "1px solid rgba(0,0,0,0.08)",
          backgroundColor: (theme) =>
            theme.palette.mode === "dark" ? "rgba(255,255,255,0.01)" : "rgba(0,0,0,0.01)",
        }}
      >
        <Typography variant="caption" sx={{ color: "text.primary", mb: 1.5, display: "block" }}>
          Collections (Last 6 months)
        </Typography>
        <Box
          sx={{
            position: "relative",
            display: "flex",
            alignItems: "flex-end",
            gap: 1,
            height: 120,
            mb: 0,
            px: 1,
          }}
        >
          {Array.from({ length: 4 }).map((_, index) => {
            const ratio = ((index + 1) / 4) * 100;
            return (
              <Box
                key={`gridline-${index}`}
                sx={{
                  position: "absolute",
                  left: 8,
                  right: 8,
                  top: `${100 - ratio}%`,
                  borderTop: (theme) =>
                    theme.palette.mode === "dark" ? "1px solid rgba(255,255,255,0.08)" : "1px solid rgba(0,0,0,0.08)",
                  pointerEvents: "none",
                }}
              />
            );
          })}
          {monthlyTotals.map((month, index) => (
            <Box
              key={index}
              sx={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
              }}
            >
              <Typography
                variant="caption"
                sx={{
                  color: "text.primary",
                  mb: 0.5,
                  fontSize: "0.6rem",
                }}
              >
                {month.total > 0 ? `${(month.total / 1000).toFixed(1)}k` : "�"}
              </Typography>
              <Box
                sx={{
                  width: "100%",
                  maxWidth: 48,
                  height: month.total > 0 ? Math.max((month.total / maxMonthTotal) * 82, 10) : 4,
                  backgroundColor: index === monthlyTotals.length - 1 ? "#7C5CFC" : "rgba(124,92,252,0.3)",
                  borderRadius: "4px 4px 0 0",
                  transition: "height 0.3s",
                  borderTop: (theme) =>
                    month.total > 0
                      ? "1px solid rgba(124,92,252,0.35)"
                      : theme.palette.mode === "dark"
                      ? "1px solid rgba(255,255,255,0.18)"
                      : "1px solid rgba(0,0,0,0.18)",
                  backgroundImage:
                    month.total > 0
                      ? "linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0))"
                      : "none",
                }}
              />
              <Typography
                variant="caption"
                sx={{
                  color: "text.primary",
                  mt: 0.5,
                  fontSize: "0.6rem",
                }}
              >
                {month.label}
              </Typography>
            </Box>
          ))}
        </Box>
      </Paper>

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", py: 12 }}>
          <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1.2 }}>
            <CircularProgress sx={{ color: "#7c5cfc" }} />
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              Loading...
            </Typography>
          </Box>
        </Box>
      ) : filteredPayments.length === 0 ? (
        <Box sx={{ textAlign: "center", py: 12 }}>
          <AttachMoney sx={{ fontSize: 64, color: "rgba(255,255,255,0.15)", mb: 1 }} />
          <Typography variant="h6" sx={{ color: "rgba(255,255,255,0.3)", mb: 1 }}>
            No payments recorded
          </Typography>
          <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.25)" }}>
            Payments will appear here when tenants pay rent or you record manual payments
          </Typography>
          <Button
            variant="contained"
            startIcon={<Add />}
            onClick={openRecordPaymentDialog}
            sx={{ mt: 2, backgroundColor: "#7C5CFC" }}
          >
            + Record Payment
          </Button>
        </Box>
      ) : (
        <TableContainer
          component={Paper}
          sx={{
            border: (theme) =>
              theme.palette.mode === "dark" ? "1px solid rgba(255,255,255,0.08)" : "1px solid rgba(0,0,0,0.08)",
            borderRadius: 2,
            overflowX: "auto",
            overflowY: "hidden",
            backgroundColor: (theme) =>
              theme.palette.mode === "dark" ? "rgba(255,255,255,0.01)" : "rgba(0,0,0,0.01)",
          }}
        >
          <Table>
            <TableHead>
              <TableRow
                sx={{
                  backgroundColor: (theme) =>
                    theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                }}
              >
                <TableCell
                  sx={{
                    color: "text.secondary",
                    fontWeight: 600,
                    textTransform: "uppercase",
                    fontSize: "0.7rem",
                    letterSpacing: "0.05em",
                  }}
                >
                  Tenant
                </TableCell>
                <TableCell
                  sx={{
                    display: { xs: "none", md: "table-cell" },
                    color: "text.secondary",
                    fontWeight: 600,
                    textTransform: "uppercase",
                    fontSize: "0.7rem",
                    letterSpacing: "0.05em",
                  }}
                >
                  Property � Unit
                </TableCell>
                <TableCell
                  sx={{
                    color: "text.secondary",
                    fontWeight: 600,
                    textTransform: "uppercase",
                    fontSize: "0.7rem",
                    letterSpacing: "0.05em",
                  }}
                >
                  Amount
                </TableCell>
                <TableCell
                  sx={{
                    display: { xs: "none", md: "table-cell" },
                    color: "text.secondary",
                    fontWeight: 600,
                    textTransform: "uppercase",
                    fontSize: "0.7rem",
                    letterSpacing: "0.05em",
                  }}
                >
                  Date
                </TableCell>
                <TableCell
                  sx={{
                    color: "text.secondary",
                    fontWeight: 600,
                    textTransform: "uppercase",
                    fontSize: "0.7rem",
                    letterSpacing: "0.05em",
                  }}
                >
                  Status
                </TableCell>
                <TableCell
                  align="right"
                  sx={{
                    color: "text.secondary",
                    fontWeight: 600,
                    textTransform: "uppercase",
                    fontSize: "0.7rem",
                    letterSpacing: "0.05em",
                  }}
                >
                  Actions
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredPayments.map((payment) => {
                const tenant = getTenant(payment);
                const propertyName = getPropertyName(payment, propertyMap);
                const unitNumber = getUnitLabel(payment);
                const method = getMethodMeta(payment.payment_method);
                const paymentDate = parsePaymentDate(payment);
                const status = statusLabel(payment.status);
                const statusKey = normalize(payment.status);

                return (
                  <TableRow
                    key={payment.id}
                    onClick={() => openDrawer(payment)}
                    sx={{
                      cursor: "pointer",
                      "&:hover": {
                        backgroundColor: (theme) =>
                          theme.palette.mode === "dark" ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.03)",
                      },
                      borderBottom: (theme) =>
                        theme.palette.mode === "dark" ? "1px solid rgba(255,255,255,0.04)" : "1px solid rgba(0,0,0,0.06)",
                    }}
                  >
                    <TableCell>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                        <Box
                          sx={{
                            width: 36,
                            height: 36,
                            borderRadius: "50%",
                            backgroundColor: avatarColorFor(tenant?.name),
                            display: { xs: "none", md: "flex" },
                            alignItems: "center",
                            justifyContent: "center",
                            color: "#fff",
                            fontWeight: 700,
                            fontSize: "0.8rem",
                          }}
                        >
                          {initialsFrom(tenant?.name)}
                        </Box>
                        <Box>
                          <Typography
                            variant="body2"
                            sx={{ color: "text.primary", fontWeight: 700, lineHeight: 1.2 }}
                          >
                            {tenant?.name || "N/A"}
                          </Typography>
                          <Typography
                            variant="caption"
                            sx={{ color: "text.secondary", display: { xs: "none", md: "block" } }}
                          >
                            {tenant?.email || "-"}
                          </Typography>
                        </Box>
                      </Box>
                    </TableCell>

                    <TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>
                      <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 600 }}>
                        {propertyName}
                      </Typography>
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        Unit {unitNumber}
                      </Typography>
                    </TableCell>

                    <TableCell>
                      <Typography variant="h6" sx={{ color: "text.primary", fontWeight: 700 }}>
                        {formatMoney(payment.amount)}
                      </Typography>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mt: 0.4 }}>
                        <Box sx={{ color: "text.secondary" }}>{method.icon}</Box>
                        <Typography variant="caption" sx={{ color: "text.secondary" }}>
                          {method.label}
                        </Typography>
                      </Box>
                    </TableCell>

                    <TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>
                      <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 600 }}>
                        {formatDate(paymentDate)}
                      </Typography>
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        {relativeTime(paymentDate)}
                      </Typography>
                    </TableCell>

                    <TableCell>
                      <Chip
                        label={status}
                        size="small"
                        sx={{
                          ...statusStyle(statusKey),
                          fontWeight: 600,
                          textTransform: "none",
                          borderRadius: "8px",
                        }}
                      />
                    </TableCell>

                    <TableCell align="right" onClick={(event) => event.stopPropagation()}>
                      <Stack direction="row" spacing={0.5} justifyContent="flex-end" sx={{ whiteSpace: "nowrap" }}>
                        <IconButton
                          size="small"
                          onClick={() => openDrawer(payment)}
                          sx={{ color: "text.secondary" }}
                        >
                          <Receipt />
                        </IconButton>
                        <IconButton
                          size="small"
                          onClick={(event) => openMenu(event, payment)}
                          sx={{ color: "text.secondary" }}
                        >
                          <MoreVert />
                        </IconButton>
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Drawer
        anchor="right"
        open={drawerOpen}
        onClose={closeDrawer}
        PaperProps={{
          sx: {
            width: { xs: "100%", md: 500 },
            borderLeft: "1px solid rgba(255,255,255,0.12)",
            bgcolor: "background.paper",
            color: "text.primary",
          },
        }}
      >
        {selectedPayment ? (
          <Box sx={{ display: "flex", flexDirection: "column", minHeight: "100%" }}>
            <Box
              sx={{
                p: 3,
                borderBottom: "1px solid rgba(255,255,255,0.08)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 1,
              }}
            >
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 700, color: "#fff" }}>
                  Payment Details
                </Typography>
                <Chip
                  label={selectedStatus}
                  size="small"
                  sx={{
                    mt: 1,
                    ...statusStyle(normalize(selectedPayment.status)),
                    textTransform: "none",
                    fontWeight: 600,
                    borderRadius: "8px",
                  }}
                />
              </Box>
              <IconButton onClick={closeDrawer} sx={{ color: "rgba(255,255,255,0.7)" }}>
                <Close />
              </IconButton>
            </Box>

            <Box
              sx={{
                p: 3,
                py: 3,
                textAlign: "center",
                backgroundColor: "rgba(255,255,255,0.02)",
              }}
            >
              <Typography
                variant="h4"
                sx={{ fontWeight: 800, color: drawerStatusColor, lineHeight: 1.2 }}
              >
                {formatMoney(selectedPayment.amount)}
              </Typography>
              <Typography
                variant="body2"
                sx={{ color: "rgba(255,255,255,0.5)", mt: 1, textTransform: "none" }}
              >
                {drawerStatusText}
              </Typography>
            </Box>

            <Box sx={{ p: 3, flexGrow: 1 }}>
              <Box sx={{ mb: 2 }}>
                <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.5)" }}>
                  Tenant
                </Typography>
                {selectedTenant?.id ? (
                  <MuiLink
                    component={RouterLink}
                    to={"/tenants/" + selectedTenant.id}
                    sx={{
                      display: "block",
                      color: "#fff",
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    {selectedTenant.name}
                  </MuiLink>
                ) : (
                  <Typography variant="body2" sx={{ color: "#fff", fontWeight: 700 }}>
                    {selectedTenant?.name || "N/A"}
                  </Typography>
                )}
              </Box>

              <Box sx={{ mb: 2 }}>
                <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.5)" }}>
                  Property
                </Typography>
                <Typography variant="body2" sx={{ color: "#fff", mb: 0.5 }}>
                  {selectedProperty}
                </Typography>
              </Box>

              <Box sx={{ mb: 2 }}>
                <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.5)" }}>
                  Unit
                </Typography>
                <Typography variant="body2" sx={{ color: "#fff", mb: 0.5 }}>
                  {selectedUnit}
                </Typography>
              </Box>

              <Box sx={{ mb: 2 }}>
                <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.5)" }}>
                  Amount
                </Typography>
                <Typography variant="body2" sx={{ color: "#fff", mb: 0.5, fontWeight: 700 }}>
                  {formatMoney(selectedPayment.amount)}
                </Typography>
              </Box>

              <Box sx={{ mb: 2 }}>
                <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.5)" }}>
                  Method
                </Typography>
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                  <Box sx={{ color: "rgba(255,255,255,0.75)" }}>{selectedMethod.icon}</Box>
                  <Typography variant="body2" sx={{ color: "#fff", fontWeight: 700 }}>
                    {selectedMethod.label}
                  </Typography>
                </Box>
              </Box>

              <Box sx={{ mb: 2 }}>
                <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.5)" }}>
                  Date
                </Typography>
                <Typography variant="body2" sx={{ color: "#fff", fontWeight: 600 }}>
                  {formatDateTime(selectedDate)}
                </Typography>
              </Box>

              <Box sx={{ mb: 2 }}>
                <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.5)" }}>
                  Status
                </Typography>
                <Box sx={{ mt: 0.5 }}>
                  <Chip
                    label={selectedStatus}
                    size="small"
                    sx={{
                      ...statusStyle(normalize(selectedPayment.status)),
                      textTransform: "none",
                      fontWeight: 600,
                    }}
                  />
                </Box>
              </Box>

              {selectedTransactionId ? (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.5)" }}>
                    Transaction ID
                  </Typography>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography
                      variant="body2"
                      sx={{
                        color: "rgba(255,255,255,0.85)",
                        fontFamily: "monospace",
                        fontSize: "0.85rem",
                        flex: 1,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {selectedTransactionId}
                    </Typography>
                    <IconButton
                      size="small"
                      onClick={() => handleCopy(selectedTransactionId, "Transaction ID copied")}
                      sx={{ color: "rgba(255,255,255,0.7)" }}
                    >
                      <ContentCopy fontSize="small" />
                    </IconButton>
                  </Stack>
                </Box>
              ) : null}

              {selectedStripeId ? (
                <Box sx={{ mb: 2 }}>
                  <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.5)" }}>
                    Stripe Payment ID
                  </Typography>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Typography
                      variant="body2"
                      sx={{
                        color: "rgba(255,255,255,0.85)",
                        fontFamily: "monospace",
                        fontSize: "0.85rem",
                        flex: 1,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {selectedStripeId}
                    </Typography>
                    <IconButton
                      size="small"
                      onClick={() => handleCopy(selectedStripeId, "Stripe Payment ID copied")}
                      sx={{ color: "rgba(255,255,255,0.7)" }}
                    >
                      <ContentCopy fontSize="small" />
                    </IconButton>
                  </Stack>
                </Box>
              ) : null}

              <Divider sx={{ borderColor: "rgba(255,255,255,0.08)", my: 2 }} />

              <Typography variant="subtitle2" sx={{ color: "rgba(255,255,255,0.9)", fontWeight: 600, mb: 1.2 }}>
                Accounting Entry
              </Typography>
              {selectedHasAccounting ? (
                <Box>
                  <Typography
                    variant="body2"
                    sx={{ color: "rgba(255,255,255,0.9)", fontWeight: 500, mb: 0.5 }}
                  >
                    {debitLine}
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{ color: "rgba(255,255,255,0.9)", fontWeight: 500, mb: 1 }}
                  >
                    {creditLine}
                  </Typography>
                  <Chip
                    label={`Posted ${formatDate(postedDate)}`}
                    size="small"
                    sx={{
                      borderRadius: 8,
                      backgroundColor: "rgba(34,197,94,0.15)",
                      color: "#4ade80",
                    }}
                  />
                </Box>
              ) : (
                <Typography variant="body2" sx={{ color: "rgba(255,255,255,0.45)" }}>
                  No journal entry linked
                </Typography>
              )}
            </Box>

            <Box
              sx={{
                p: 3,
                mt: "auto",
                display: "flex",
                gap: 1,
                borderTop: "1px solid rgba(255,255,255,0.08)",
                position: "sticky",
                bottom: 0,
                backgroundColor: "background.paper",
              }}
            >
              <Button
                fullWidth
                variant="outlined"
                onClick={() => {
                  if (selectedTenant?.id) {
                    navigate("/tenants/" + selectedTenant.id);
                  } else {
                    showSnackbar("Tenant details unavailable.", "error");
                  }
                }}
              >
                View Tenant
              </Button>
              <Button
                fullWidth
                variant="outlined"
                onClick={() => {
                  if (selectedLeaseId) {
                    navigate("/leases/" + selectedLeaseId);
                  } else {
                    showSnackbar("Lease details unavailable.", "error");
                  }
                }}
              >
                View Lease
              </Button>
              <Button
                fullWidth
                variant="contained"
                startIcon={<FileDownload />}
                onClick={() => {
                  showSnackbar("Receipt download coming soon", "info");
                }}
                sx={{ backgroundColor: "#7C5CFC" }}
              >
                Download Receipt
              </Button>
            </Box>
          </Box>
        ) : null}
      </Drawer>

      <Dialog open={recordPaymentOpen} onClose={closeRecordPaymentDialog} maxWidth="sm" fullWidth>
        <DialogTitle>Record Payment</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 1, display: "grid", gap: 1.6 }}>
            <TextField
              select
              fullWidth
              size="small"
              label="Lease"
              value={recordPaymentValues.lease}
              onChange={updateRecordPaymentField("lease")}
              error={Boolean(recordPaymentErrors.lease)}
              helperText={recordPaymentErrors.lease}
              required
            >
              <MenuItem value="" disabled>
                {recordPaymentLeaseLoading ? "Loading leases..." : "Select a lease"}
              </MenuItem>
              {recordPaymentLeases.map((lease) => (
                <MenuItem key={lease.id} value={lease.id}>
                  {getRecordPaymentLeaseLabel(lease)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              fullWidth
              size="small"
              label="Amount"
              type="number"
              inputProps={{ min: 0.01, step: "0.01" }}
              value={recordPaymentValues.amount}
              onChange={updateRecordPaymentField("amount")}
              error={Boolean(recordPaymentErrors.amount)}
              helperText={recordPaymentErrors.amount}
              required
            />
            <TextField
              fullWidth
              size="small"
              type="date"
              label="Payment Date"
              value={recordPaymentValues.payment_date}
              onChange={updateRecordPaymentField("payment_date")}
              InputLabelProps={{ shrink: true }}
              error={Boolean(recordPaymentErrors.payment_date)}
              helperText={recordPaymentErrors.payment_date}
              required
            />
            <TextField
              select
              fullWidth
              size="small"
              label="Payment Method"
              value={recordPaymentValues.payment_method}
              onChange={updateRecordPaymentField("payment_method")}
              error={Boolean(recordPaymentErrors.payment_method)}
              helperText={recordPaymentErrors.payment_method}
              required
            >
              <MenuItem value="" disabled>
                Select method
              </MenuItem>
              {PAYMENT_METHOD_OPTIONS.map((method) => (
                <MenuItem key={method.value} value={method.value}>
                  {method.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              fullWidth
              size="small"
              label="Status"
              value={recordPaymentValues.status}
              onChange={updateRecordPaymentField("status")}
              error={Boolean(recordPaymentErrors.status)}
              helperText={recordPaymentErrors.status}
              required
            >
              <MenuItem value="" disabled>
                Select status
              </MenuItem>
              {PAYMENT_STATUS_OPTIONS.map((status) => (
                <MenuItem key={status.value} value={status.value}>
                  {status.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              fullWidth
              size="small"
              label="Notes"
              multiline
              minRows={3}
              value={recordPaymentValues.notes}
              onChange={updateRecordPaymentField("notes")}
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeRecordPaymentDialog} color="inherit">
            Cancel
          </Button>
          <Button
            variant="contained"
            sx={{ backgroundColor: "#7C5CFC" }}
            onClick={submitRecordPayment}
            disabled={recordPaymentSubmitting || recordPaymentLeaseLoading}
            startIcon={
              recordPaymentSubmitting ? <CircularProgress color="inherit" size={14} thickness={6} /> : null
            }
          >
            {recordPaymentSubmitting ? "Processing..." : "Record Payment"}
          </Button>
        </DialogActions>
      </Dialog>

      <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={closeMenu}>
        <MenuItem onClick={() => handleMenuAction("tenant")}>View Tenant</MenuItem>
        <MenuItem onClick={() => handleMenuAction("lease")}>View Lease</MenuItem>
        {menuPayment && normalize(menuPayment.status) === "completed" ? (
          <MenuItem onClick={() => handleMenuAction("refund")}>Record Refund</MenuItem>
        ) : null}
        {menuPayment && normalize(menuPayment.status) === "failed" ? (
          <MenuItem onClick={() => handleMenuAction("retry")}>Retry</MenuItem>
        ) : null}
        <MenuItem onClick={() => handleMenuAction("delete")}>Delete</MenuItem>
      </Menu>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={2600}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
      >
        <Alert
          severity={snackbar.severity}
          variant="filled"
          onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
          sx={{
            color: "#fff",
            backgroundColor:
              snackbar.severity === "error"
                ? "rgba(239,68,68,0.9)"
                : snackbar.severity === "info"
                ? "rgba(59,130,246,0.9)"
                : "rgba(39,202,64,0.9)",
          }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default PaymentsList;

