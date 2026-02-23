import AutorenewRoundedIcon from "@mui/icons-material/AutorenewRounded";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import CompareArrowsIcon from "@mui/icons-material/CompareArrows";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import WarningAmberRoundedIcon from "@mui/icons-material/WarningAmberRounded";
import {
  IconButton,
  Alert,
  Box,
  Button,
  Card,
  Chip,
  Checkbox,
  CircularProgress,
  Dialog,
  Divider,
  Drawer,
  Menu,
  MenuItem,
  Paper,
  DialogActions,
  DialogContent,
  DialogTitle,
  Select,
  Snackbar,
  Stack,
  Step,
  StepConnector,
  StepLabel,
  Stepper,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from "@mui/material";
import { CheckCircle, Search as SearchIcon, VerifiedUser } from "@mui/icons-material";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  bulkLeaseAction,
  deleteLease,
  downloadDocument,
  extractList,
  getDocumentTemplates,
  generateLeaseDocument,
  getLeases,
  getPayments,
  getProperties,
  getTenants,
  getUnits,
  offerLeaseRenewal,
  sendLeaseForSigning,
  updateLease,
} from "../services/api";
import api from "../services/api";
import BulkActionBar from "../components/BulkActionBar";
import KPIDashboard from "../components/KPIDashboard";
import PageHeader from "../components/PageHeader";

const ACCENT = "#7C5CFC";
const MUTED = "text.secondary";
const STEP_LABELS = [
  "Created",
  "Document Generated",
  "Sent for Signing",
  "Tenant Signed",
  "Landlord Signed",
  "Lease Active",
];
const STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All Statuses" },
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending" },
  { value: "draft", label: "Draft" },
  { value: "expiring60", label: "Expiring Soon" },
  { value: "expired", label: "Expired" },
  { value: "terminated", label: "Terminated" },
];
const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "rent_high", label: "Rent (high to low)" },
  { value: "rent_low", label: "Rent (low to high)" },
  { value: "expiring", label: "Expiring soonest" },
];

const tableHeaderSx = {
  backgroundColor: (theme) =>
    theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
  color: "text.secondary",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  fontSize: 11,
  fontWeight: 600,
  borderBottom: "1px solid",
  borderColor: "divider",
};

const formatDate = (value) => {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const formatMonthYear = (value) => {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
};

const formatCurrency = (value) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));

const parseDate = (value) => {
  if (!value) return null;
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

function monthDiff(startDate, endDate) {
  const start = parseDate(startDate);
  const end = parseDate(endDate);
  if (!start || !end) return "";
  const diff = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  return `${Math.max(diff, 1)} months`;
}

function parseDaysUntil(date) {
  if (!date) return null;
  const target = parseDate(date);
  if (!target) return null;
  const today = new Date();
  const normalized = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = target.getTime() - normalized.getTime();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function leaseStatusMeta(status) {
  const map = {
    active: {
      label: "Active",
      bg: "rgba(76,175,80,0.16)",
      color: "#4caf50",
      border: "rgba(76,175,80,0.35)",
    },
    pending_signature: {
      label: "Pending Signature",
      bg: "rgba(255,152,0,0.16)",
      color: "#ff9800",
      border: "rgba(255,152,0,0.35)",
    },
    draft: {
      label: "Draft",
      bg: "rgba(158,158,158,0.16)",
      color: "#9e9e9e",
      border: "rgba(158,158,158,0.35)",
    },
    expired: {
      label: "Expired",
      bg: "rgba(244,67,54,0.16)",
      color: "#f44336",
      border: "rgba(244,67,54,0.35)",
    },
    terminated: {
      label: "Terminated",
      bg: "rgba(244,67,54,0.16)",
      color: "#f44336",
      border: "rgba(244,67,54,0.35)",
    },
  };
  return map[status] || map.draft;
}

function renewalStatusMeta(status) {
  const normalized = `${status || "none"}`.toLowerCase();
  const map = {
    none: {
      label: "No Renewal",
      bg: "rgba(158,158,158,0.16)",
      color: "#9e9e9e",
      border: "rgba(158,158,158,0.35)",
    },
    eligible: {
      label: "Eligible",
      bg: "rgba(158,158,158,0.16)",
      color: "#9e9e9e",
      border: "rgba(158,158,158,0.35)",
    },
    requested: {
      label: "Requested",
      bg: "rgba(255,152,0,0.16)",
      color: "#ff9800",
      border: "rgba(255,152,0,0.35)",
    },
    offered: {
      label: "Offered",
      bg: "rgba(255,152,0,0.16)",
      color: "#ff9800",
      border: "rgba(255,152,0,0.35)",
    },
    accepted: {
      label: "Accepted",
      bg: "rgba(76,175,80,0.16)",
      color: "#4caf50",
      border: "rgba(76,175,80,0.35)",
    },
    declined: {
      label: "Declined",
      bg: "rgba(244,67,54,0.16)",
      color: "#f44336",
      border: "rgba(244,67,54,0.35)",
    },
    renewed: {
      label: "Renewed",
      bg: "rgba(76,175,80,0.16)",
      color: "#4caf50",
      border: "rgba(76,175,80,0.35)",
    },
  };
  return map[normalized] || map.none;
}

function resolveLeaseStatus(lease) {
  const endDate = parseDate(lease.end_date);
  const active = Boolean(lease.is_active);
  const signatureStatus = `${lease.signature_status || ""}`.toLowerCase();
  const hasDocument = Boolean(lease.lease_document);
  const tenantSigned = Boolean(lease.tenant_signature);
  const landlordSigned = Boolean(lease.landlord_signature);
  const isExpired = endDate ? endDate < new Date(new Date().toDateString()) : false;

  if (signatureStatus === "signed" && tenantSigned && landlordSigned && !isExpired) return "active";

  if (tenantSigned && !landlordSigned && !isExpired) return "pending_signature";

  if (!active) {
    if (isExpired) return "expired";
    return "terminated";
  }
  if (signatureStatus === "sent" || signatureStatus === "viewed") return "pending_signature";
  if (signatureStatus === "draft" && !hasDocument) return "draft";
  if (tenantSigned && !landlordSigned) return "pending_signature";
  if (isExpired) return "expired";
  return "pending_signature";
}

function expirationMeta(lease) {
  const status = resolveLeaseStatus(lease);
  const endDate = parseDate(lease.end_date);
  if (!endDate || !["active", "pending_signature", "draft"].includes(status)) {
    return { label: status === "active" ? "-" : "-", color: MUTED };
  }

  const days = parseDaysUntil(lease.end_date);
  if (days < 0) {
    return { label: `Expired ${formatDate(endDate)}`, color: "#ef4444", urgent: true, icon: <WarningAmberRoundedIcon sx={{ fontSize: 14 }} /> };
  }
  if (days <= 30) {
    return {
      label: `Expires in ${days} days`,
      color: "#f59e0b",
      icon: <WarningAmberRoundedIcon sx={{ fontSize: 14, color: "#f59e0b" }} />,
      urgent: true,
    };
  }
  if (days <= 60) {
    return { label: `Expires in ${days} days`, color: "#f59e0b" };
  }
  return { label: `Ends ${formatDate(endDate)}`, color: "text.secondary" };
}

function isExpiringSoon(lease, maxDays = 60) {
  const status = resolveLeaseStatus(lease);
  const days = parseDaysUntil(lease.end_date);
  return status === "active" && Number.isFinite(days) && days >= 0 && days <= maxDays;
}

function workflowMeta(lease) {
  const hasDocument = Boolean(lease.lease_document);
  const status = `${lease.signature_status || ""}`.toLowerCase();
  const tenantSigned = Boolean(lease.tenant_signature);
  const landlordSigned = Boolean(lease.landlord_signature);
  const sent = ["sent", "viewed", "tenant_signed", "signed"].includes(status);
  const steps = [
    true,
    hasDocument,
    sent,
    tenantSigned,
    landlordSigned,
    tenantSigned && landlordSigned,
  ];
  const activeStep = steps.findIndex((value) => !value);
  let current = activeStep === -1 ? steps.length - 1 : activeStep;

  if (tenantSigned && !landlordSigned) {
    current = 3;
  }
  if (status === "signed" || (tenantSigned && landlordSigned)) {
    current = steps.length - 1;
  }
  return { steps, activeStep: current };
}

const StepIcon = ({ active, completed }) => {
  if (completed) {
    return <CheckCircleIcon sx={{ color: "#27ca40", fontSize: 18 }} />;
  }
  if (active) {
    return <CompareArrowsIcon sx={{ color: ACCENT, fontSize: 18, animation: "pulseDot 1.5s ease-in-out infinite" }} />;
  }
  return <Box sx={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: "divider" }} />;
};

function TabPanel({ value, index, children }) {
  if (value !== index) return null;
  return <Box sx={{ mt: 2.5 }}>{children}</Box>;
}

function LeaseList() {
  const navigate = useNavigate();
  const theme = useTheme();
  const isDialogMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const [leases, setLeases] = useState([]);
  const [units, setUnits] = useState([]);
  const [properties, setProperties] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [payments, setPayments] = useState([]);
  const [templateOptions, setTemplateOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [propertyFilter, setPropertyFilter] = useState("all");
  const [sortOption, setSortOption] = useState("newest");
  const [showExpiringOnly, setShowExpiringOnly] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedLeaseIds, setSelectedLeaseIds] = useState([]);
  const [drawerTab, setDrawerTab] = useState(0);
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuLease, setMenuLease] = useState(null);
  const [actionLoading, setActionLoading] = useState("");
  const [generateDialogOpen, setGenerateDialogOpen] = useState(false);
  const [generateLease, setGenerateLease] = useState(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [landlordSignature, setLandlordSignature] = useState("");
  const [countersigning, setCountersigning] = useState(false);

  const [offerOpen, setOfferOpen] = useState(false);
  const [offerLeaseId, setOfferLeaseId] = useState(null);
  const [offerValues, setOfferValues] = useState({ renewal_rent: "", renewal_term_months: "12", renewal_notes: "" });
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [leaseRes, propertyRes, unitRes, tenantRes, paymentRes, templateRes] = await Promise.all([
        getLeases(),
        getProperties(),
        getUnits(),
        getTenants(),
        getPayments(),
        getDocumentTemplates(),
      ]);
      const leaseRows = extractList(leaseRes.data);
      setLeases(leaseRows);
      setSelectedLeaseIds((previous) =>
        previous.filter((id) => leaseRows.some((lease) => lease.id === id))
      );
      setProperties(extractList(propertyRes.data));
      setUnits(extractList(unitRes.data));
      setTenants(extractList(tenantRes.data));
      setPayments(extractList(paymentRes.data));
      setTemplateOptions(extractList(templateRes.data));
      setError("");
    } catch (err) {
      setError("Unable to load lease data.");
      setLeases([]);
      setProperties([]);
      setUnits([]);
      setTenants([]);
      setPayments([]);
      setTemplateOptions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const propertyMap = useMemo(() => {
    const map = {};
    properties.forEach((property) => {
      map[property.id] = property;
    });
    return map;
  }, [properties]);

  const unitMap = useMemo(() => {
    const map = {};
    units.forEach((unit) => {
      map[unit.id] = unit;
    });
    return map;
  }, [units]);

  const enriched = useMemo(() => {
    return leases.map((lease) => {
      const unit = lease.unit_detail || unitMap[lease.unit] || {};
      const property = propertyMap[unit.property] || {};
      const propertyName = property.name || property.property_name || "Unknown Property";
      const tenant = lease.tenant_detail || {};
      const status = resolveLeaseStatus(lease);
      const meta = leaseStatusMeta(status);
      const renewalMeta = renewalStatusMeta(lease.renewal_status);
      return {
        ...lease,
        _unit: unit,
        _propertyName: propertyName,
        _unitNumber: unit.unit_number || "",
        _applicationId: lease.application || lease.application_id,
        _tenantDisplayName: `${tenant.first_name || ""} ${tenant.last_name || ""}`.trim() || `Tenant #${tenant.id || lease.tenant || "-"}`,
        _tenantEmail: tenant.email || "-",
        _status: status,
        _statusMeta: meta,
        _statusChip: meta,
        _renewalMeta: renewalMeta,
        _expiration: expirationMeta(lease),
        _workflow: workflowMeta(lease),
        _expiring60: isExpiringSoon(lease, 60),
      };
    });
  }, [leases, propertyMap, unitMap]);

  const propertyOptions = useMemo(() => {
    const set = new Set(["all"]);
    enriched.forEach((lease) => set.add(lease._propertyName));
    return Array.from(set);
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let result = [...enriched];

    if (statusFilter !== "all") {
      result = result.filter((lease) => {
        if (statusFilter === "pending") return lease._status === "pending_signature";
        if (statusFilter === "draft") return lease._status === "draft";
        if (statusFilter === "expiring60") {
          const days = parseDaysUntil(lease.end_date);
          return (
            lease._status === "active" &&
            Number.isFinite(days) &&
            days >= 0 &&
            days <= 60
          );
        }
        return lease._status === statusFilter;
      });
    }

    if (propertyFilter !== "all") {
      result = result.filter((lease) => lease._propertyName === propertyFilter);
    }

    if (showExpiringOnly) {
      result = result.filter((lease) => {
        const days = parseDaysUntil(lease.end_date);
        return lease._status === "active" && Number.isFinite(days) && days <= 30;
      });
    }

    if (q) {
      result = result.filter((lease) => {
        const propertyText = `${lease._propertyName || ""}`.toLowerCase();
        const unitText = `${lease._unitNumber || ""}`.toLowerCase();
        const tenantText = `${lease._tenantDisplayName || ""}`.toLowerCase();
        return propertyText.includes(q) || unitText.includes(q) || tenantText.includes(q);
      });
    }

    if (sortOption === "newest") {
      result.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    }
    if (sortOption === "oldest") {
      result.sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
    }
    if (sortOption === "rent_high") {
      result.sort((a, b) => Number(b.monthly_rent || 0) - Number(a.monthly_rent || 0));
    }
    if (sortOption === "rent_low") {
      result.sort((a, b) => Number(a.monthly_rent || 0) - Number(b.monthly_rent || 0));
    }
    if (sortOption === "expiring") {
      result.sort((a, b) => {
        const aDate = parseDate(a.end_date)?.getTime() || Number.MAX_SAFE_INTEGER;
        const bDate = parseDate(b.end_date)?.getTime() || Number.MAX_SAFE_INTEGER;
        return aDate - bDate;
      });
    }

    return result;
  }, [enriched, statusFilter, propertyFilter, showExpiringOnly, search, sortOption]);

  const filteredLeaseIds = filtered.map((lease) => lease.id);
  const allFilteredSelected =
    filteredLeaseIds.length > 0 &&
    filteredLeaseIds.every((id) => selectedLeaseIds.includes(id));

  const toggleSelectAllFiltered = (checked) => {
    if (checked) {
      setSelectedLeaseIds((previous) =>
        Array.from(new Set([...previous, ...filteredLeaseIds]))
      );
      return;
    }
    setSelectedLeaseIds((previous) =>
      previous.filter((id) => !filteredLeaseIds.includes(id))
    );
  };

  const toggleSelectLease = (leaseId, checked) => {
    setSelectedLeaseIds((previous) => {
      if (checked) return Array.from(new Set([...previous, leaseId]));
      return previous.filter((id) => id !== leaseId);
    });
  };

  const handleBulkLeaseAction = async (actionName, successMessage) => {
    if (!selectedLeaseIds.length) return;
    try {
      setActionLoading(`bulk-${actionName}`);
      const response = await bulkLeaseAction({
        lease_ids: selectedLeaseIds,
        action: actionName,
      });
      await loadData();
      setSelectedLeaseIds([]);
      const result = response?.data || {};
      showSnackbar(
        `${successMessage} Succeeded: ${result.succeeded || 0}, Failed: ${result.failed || 0}.`
      );
    } catch {
      showSnackbar("Bulk lease action failed", "error");
    } finally {
      setActionLoading("");
    }
  };

  const statCards = useMemo(() => {
    const total = enriched.length;
    const active = enriched.filter((lease) => lease._status === "active").length;
    const expiring60 = enriched.filter((lease) => lease._expiring60).length;
    const pending = enriched.filter((lease) => ["pending_signature", "draft"].includes(lease._status)).length;
    const expired = enriched.filter((lease) => lease._status === "expired").length;
    const monthlyRevenue = enriched
      .filter((lease) => lease._status === "active")
      .reduce((sum, lease) => sum + Number(lease.monthly_rent || 0), 0);

    return [
      { label: "Total Leases", value: total, icon: DescriptionRoundedIcon, filter: "all" },
      { label: "Active", value: active, icon: CheckCircleIcon, color: "#4caf50", filter: "active" },
      { label: "Expiring in 60 Days", value: expiring60, icon: WarningAmberRoundedIcon, color: "#ff9800", filter: "expiring60" },
      { label: "Pending Signature", value: pending, icon: SearchIcon, color: "#ff9800", filter: "pending" },
      { label: "Monthly Revenue", value: formatCurrency(monthlyRevenue), icon: AutorenewRoundedIcon, color: "#4caf50", filter: null },
    ];
  }, [enriched]);

  const handleLeaseKPIClick = (filter) => {
    if (!filter || filter === "all") {
      setStatusFilter("all");
      setShowExpiringOnly(false);
      return;
    }
    if (filter === "active") {
      setStatusFilter("active");
      setShowExpiringOnly(false);
      return;
    }
    if (filter === "pending") {
      setStatusFilter("pending");
      setShowExpiringOnly(false);
      return;
    }
    if (filter === "expiring60") {
      setStatusFilter("expiring60");
      setShowExpiringOnly(false);
      return;
    }
  };

  const expiringCount = useMemo(() => {
    return enriched.filter((lease) => {
      const days = parseDaysUntil(lease.end_date);
      return lease._status === "active" && Number.isFinite(days) && days <= 30 && days >= 0;
    }).length;
  }, [enriched]);

  const selectedLease = useMemo(() => {
    return enriched.find((lease) => lease.id === selectedId) || null;
  }, [enriched, selectedId]);

  const resolveApiBaseUrl = () => `${(api.defaults?.baseURL || process.env.REACT_APP_API_URL || "http://localhost:8000/api/").replace(/\/?$/, "/")}`;

  const leaseAgreementTemplates = useMemo(
    () => templateOptions.filter((template) => template.template_type === "lease_agreement"),
    [templateOptions]
  );

  const canPreviewDocument = (lease) => {
    if (!lease) return false;
    const signatureStatus = `${lease.signature_status || ""}`.toLowerCase();
    return Boolean(lease.lease_document) || !["", "draft"].includes(signatureStatus);
  };

  const openGenerateDialog = (lease) => {
    setGenerateLease(lease || null);
    setSelectedTemplateId("");
    setGenerateDialogOpen(true);
  };

  const closeGenerateDialog = () => {
    setGenerateDialogOpen(false);
    setGenerateLease(null);
    setSelectedTemplateId("");
  };

  const executeGenerateLeaseDocument = async () => {
    if (!generateLease) return;
    try {
      setActionLoading(`generate-${generateLease.id}`);
      const payload = {};
      if (selectedTemplateId) {
        payload.template_id = Number(selectedTemplateId);
      }
      await generateLeaseDocument(generateLease.id, payload);
      await loadData();
      showSnackbar("Document generated successfully");
      closeGenerateDialog();
    } catch (err) {
      showSnackbar(
        err?.response?.data?.detail || "Document generation failed",
        "error"
      );
    } finally {
      setActionLoading("");
    }
  };

  const previewLeaseDocument = async (lease) => {
    if (!canPreviewDocument(lease)) {
      showSnackbar("No lease document available to preview", "error");
      return;
    }

    try {
      const response = await api.get(`leases/${lease.id}/preview-document/`, {
        responseType: "text",
        headers: { Accept: "text/html" },
      });
      const blob = new Blob([response.data || ""], { type: "text/html;charset=utf-8" });
      const objectUrl = window.URL.createObjectURL(blob);
      window.open(objectUrl, "_blank", "noopener,noreferrer");
      setTimeout(() => {
        window.URL.revokeObjectURL(objectUrl);
      }, 30000);
      return;
    } catch (error) {
      if (lease?.signing_token) {
        const baseUrl = resolveApiBaseUrl();
        window.open(
          `${baseUrl}lease/sign/${lease.signing_token}/document/`,
          "_blank",
          "noopener,noreferrer"
        );
        return;
      }
      console.error("Preview failed:", error);
      showSnackbar("Unable to preview document.", "error");
    }
  };

  const showSnackbar = useCallback((message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  }, []);

  const closeSnackbar = useCallback(() => {
    setSnackbar((prev) => ({ ...prev, open: false }));
  }, []);

  const statusChip = (lease) => {
    return (
      <Chip
        size="small"
        label={lease._statusMeta.label}
        sx={{
          fontSize: "0.72rem",
          fontWeight: 600,
          backgroundColor: lease._statusMeta.bg,
          color: lease._statusMeta.color,
          border: `1px solid ${lease._statusMeta.border}`,
          height: 24,
        }}
      />
    );
  };

  const renewalChip = (lease) => {
    return (
      <Chip
        size="small"
        label={lease._renewalMeta.label}
        sx={{
          fontSize: "0.72rem",
          fontWeight: 600,
          backgroundColor: lease._renewalMeta.bg,
          color: lease._renewalMeta.color,
          border: `1px solid ${lease._renewalMeta.border}`,
          height: 24,
        }}
      />
    );
  };

  const selectedLeasePayments = useMemo(() => {
    if (!selectedLease) return [];
    return payments
      .filter((payment) => {
        const paymentLease = payment.lease || payment.lease_detail?.id || payment.lease_id;
        return paymentLease === selectedLease.id;
      })
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  }, [payments, selectedLease]);

  const paymentSummary = useMemo(() => {
    if (!selectedLease) {
      return { paidCount: 0, paidTotal: 0, expectedToDate: 0, outstanding: 0, onTimeRate: 0, totalCount: 0 };
    }
    const paidItems = selectedLeasePayments.filter((payment) => `${payment.status}`.toLowerCase() === "completed");
    const paidTotal = paidItems.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    // Calculate months elapsed since lease start
    const monthlyRent = Number(selectedLease.monthly_rent || 0);
    const startDate = selectedLease.start_date ? new Date(`${selectedLease.start_date}T00:00:00`) : null;
    const now = new Date();
    let monthsElapsed = 0;

    if (startDate && !isNaN(startDate.getTime())) {
      monthsElapsed = (now.getFullYear() - startDate.getFullYear()) * 12 + (now.getMonth() - startDate.getMonth());
      if (now.getDate() < startDate.getDate()) {
        monthsElapsed = monthsElapsed - 1;
      }
      monthsElapsed = Math.max(0, monthsElapsed + 1);
    }

    const expectedToDate = monthlyRent * monthsElapsed;
    return {
      paidCount: paidItems.length,
      paidTotal,
      expectedToDate,
      outstanding: Math.max(expectedToDate - paidTotal, 0),
      onTimeRate: paidItems.length && selectedLeasePayments.length ? Math.round((paidItems.length / selectedLeasePayments.length) * 100) : 0,
      totalCount: selectedLeasePayments.length,
    };
  }, [selectedLeasePayments, selectedLease]);

  const tenantById = useMemo(() => {
    const map = {};
    tenants.forEach((tenant) => {
      map[tenant.id] = tenant;
    });
    return map;
  }, [tenants]);

  const closeDrawer = () => {
    setDrawerOpen(false);
    setSelectedId(null);
    setDrawerTab(0);
    setLandlordSignature("");
    setCountersigning(false);
  };

  const openDrawer = (lease) => {
    setSelectedId(lease.id);
    setDrawerTab(0);
    setDrawerOpen(true);
    setLandlordSignature("");
    setCountersigning(false);
  };

  const closeMenu = () => {
    setMenuAnchor(null);
    setMenuLease(null);
  };

  const tenantLink = (lease) => {
    const tenant = tenantById[lease.tenant] || lease.tenant_detail;
    if (tenant?.id) {
      return `/tenants/${tenant.id}/edit`;
    }
    return "/tenants";
  };

  const workflowMessage = (lease) => {
    if (!lease) return "";
    if (lease.tenant_signature && lease.landlord_signature) {
      return "Lease is active and in good standing.";
    }
    if (lease.tenant_signature) return "Awaiting landlord signature.";
    if (lease.signature_status === "sent" || lease.signature_status === "viewed") {
      return `Awaiting tenant signature - sent ${formatDate(lease.updated_at)}`;
    }
    if (lease.lease_document) return "Lease document generated; awaiting tenant signing.";
    return "Draft lease not yet generated.";
  };

  const ensureLeasePayload = (lease) => ({
    unit: lease.unit,
    tenant: lease.tenant,
    start_date: lease.start_date || "",
    end_date: lease.end_date || "",
    monthly_rent: lease.monthly_rent || 0,
    security_deposit: lease.security_deposit || 0,
    is_active: lease.is_active,
    signature_status: lease.signature_status || "draft",
  });

  const submitOfferRenewal = async () => {
    const targetLease = enriched.find((lease) => lease.id === offerLeaseId) || selectedLease;
    if (!targetLease) return;
    try {
      setActionLoading("renewal_offer");
      await offerLeaseRenewal(targetLease.id, {
        renewal_rent: Number(offerValues.renewal_rent || 0),
        renewal_term_months: Number(offerValues.renewal_term_months || 0),
        renewal_notes: offerValues.renewal_notes || "",
      });
      showSnackbar("Renewal offer sent");
      setOfferOpen(false);
      setOfferLeaseId(null);
      await loadData();
    } catch (err) {
      showSnackbar(err?.response?.data?.detail || "Unable to send renewal offer", "error");
    } finally {
      setActionLoading("");
    }
  };

  const openOfferDialog = (lease) => {
    setOfferLeaseId(lease.id);
    setOfferValues({
      renewal_rent: String(lease.monthly_rent || ""),
      renewal_term_months: String(lease.renewal_term_months || 12),
      renewal_notes: lease.renewal_notes || "",
    });
    setOfferOpen(true);
  };

  const actionGenerate = async (lease) => {
    openGenerateDialog(lease);
  };

  const actionSendSigning = async (lease) => {
    try {
      setActionLoading(`send-${lease.id}`);
      await sendLeaseForSigning(lease.id);
      await loadData();
      showSnackbar("Signing link sent to tenant");
    } catch {
      showSnackbar("Unable to send signing link", "error");
    } finally {
      setActionLoading("");
    }
  };

  const handleCountersign = async () => {
    if (!selectedLease) return;
    const signature = landlordSignature.trim();
    if (!signature) {
      showSnackbar("Please enter landlord signature before countersigning", "error");
      return;
    }

    try {
      setCountersigning(true);
      await api.post(`leases/${selectedLease.id}/landlord-sign/`, { signature });
      showSnackbar("Lease countersigned and activated!");

      await loadData();
      const response = await api.get(`leases/${selectedLease.id}/`);
      const refreshed = response?.data?.lease || response?.data;
      if (refreshed?.id) {
        setLeases((previous) =>
          previous.map((lease) => (lease.id === refreshed.id ? { ...lease, ...refreshed } : lease))
        );
      }
      setLandlordSignature("");
    } catch (error) {
      const detail = error?.response?.data?.detail || "Unable to countersign lease.";
      showSnackbar(detail, "error");
    } finally {
      setCountersigning(false);
    }
  };

  const actionDownload = async (lease) => {
    if (!lease.lease_document) {
      showSnackbar("No lease document available", "error");
      return;
    }
    try {
      setActionLoading(`download-${lease.id}`);
      const response = await downloadDocument(lease.lease_document);
      const file = new Blob([response.data]);
      const url = window.URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `lease-${lease.id}.pdf`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch {
      showSnackbar("Unable to download document", "error");
    } finally {
      setActionLoading("");
    }
  };

  const actionDelete = async (lease) => {
    if (!window.confirm("Delete this lease?")) return;
    try {
      setActionLoading(`delete-${lease.id}`);
      await deleteLease(lease.id);
      await loadData();
      showSnackbar("Lease deleted");
      if (selectedId === lease.id) closeDrawer();
    } catch {
      showSnackbar("Unable to delete lease", "error");
    } finally {
      setActionLoading("");
    }
  };

  const actionTerminate = async (lease) => {
    if (!window.confirm("Terminate this lease?")) return;
    try {
      setActionLoading(`terminate-${lease.id}`);
      const payload = ensureLeasePayload(lease);
      payload.is_active = false;
      await updateLease(lease.id, payload);
      await loadData();
      showSnackbar("Lease terminated");
      if (selectedId === lease.id) closeDrawer();
    } catch {
      showSnackbar("Unable to terminate lease", "error");
    } finally {
      setActionLoading("");
    }
  };

  const copySigningLink = (lease) => {
    if (!lease.signing_token) {
      showSnackbar("No signing link available");
      return;
    }
    navigator.clipboard.writeText(`${window.location.origin}/lease/sign/${lease.signing_token}`);
    showSnackbar("Signing link copied");
  };

  const menuItemsForLease = (lease) => {
    const menu = [
      { action: "view_tenant", label: "View Tenant" },
      { action: "download", label: "Download Lease" },
    ];

    if (!lease.lease_document) {
      menu.push({ action: "generate", label: "Generate Document" });
    }
    if (lease.lease_document && !["sent", "viewed", "signed"].includes(`${lease.signature_status || ""}`.toLowerCase())) {
      menu.push({ action: "send_signing", label: "Send for Signing" });
    }
    if (["sent", "viewed", "signed"].includes(`${lease.signature_status || ""}`.toLowerCase()) && !lease.tenant_signature) {
      menu.push({ action: "resend", label: "Send Reminder" });
    }
    if (`${lease.renewal_status || ""}`.toLowerCase() === "requested") {
      menu.push({ action: "send_offer", label: "Send Offer" });
    }
    if (lease._status === "active") {
      menu.push({ action: "terminate", label: "Terminate Lease" });
    }
    menu.push({ action: "delete", label: "Delete" });
    return menu;
  };

  const runMenuAction = async (action, lease) => {
    closeMenu();
    if (!lease) return;
    if (action === "view_tenant") {
      navigate(tenantLink(lease));
      return;
    }
    if (action === "download") {
      await actionDownload(lease);
      return;
    }
    if (action === "generate") {
      await actionGenerate(lease);
      return;
    }
    if (action === "send_signing") {
      await actionSendSigning(lease);
      return;
    }
    if (action === "resend") {
      await actionSendSigning(lease);
      return;
    }
    if (action === "send_offer") {
      openOfferDialog(lease);
      return;
    }
    if (action === "terminate") {
      await actionTerminate(lease);
      return;
    }
    if (action === "delete") {
      await actionDelete(lease);
    }
  };

  const quickActionButtons = (lease) => {
    const status = lease._status;
    const buttons = [];

    if (status === "draft") {
      buttons.push(
        <Button key="draft_generate" size="small" variant="outlined" onClick={() => actionGenerate(lease)}>
          Generate Document
        </Button>,
        <Button key="draft_edit" size="small" variant="outlined" onClick={() => navigate(`/leases/${lease.id}/edit`)}>
          Edit
        </Button>,
      );
    }

    if (status !== "draft" && !lease.lease_document) {
      buttons.push(
        <Button key="doc_generate" size="small" variant="contained" onClick={() => actionGenerate(lease)} sx={{ backgroundColor: ACCENT }}>
          Generate Document
        </Button>,
      );
    }

    if (["sent", "viewed", "signed"].includes(`${lease.signature_status || ""}`.toLowerCase()) && !lease.tenant_signature) {
      buttons.push(
        <Button key="send" size="small" variant="contained" onClick={() => actionSendSigning(lease)} sx={{ backgroundColor: ACCENT }}>
          Send for Signing
        </Button>,
      );
    }

    if (lease.tenant_signature && !lease.landlord_signature) {
      buttons.push(
        <Button key="resend" size="small" variant="outlined" onClick={() => actionSendSigning(lease)}>
          Resend Signing Link
        </Button>,
      );
    }

    if (lease._status === "active") {
      buttons.push(
        <Button key="tenant" size="small" variant="outlined" onClick={() => navigate(tenantLink(lease))}>
          View Tenant
        </Button>,
      );
      if (`${lease.renewal_status || ""}`.toLowerCase() === "requested") {
        buttons.push(
          <Button
            key="send_offer"
            size="small"
            variant="contained"
            onClick={() => openOfferDialog(lease)}
            sx={{ backgroundColor: ACCENT }}
          >
            Send Offer
          </Button>,
        );
      }
      buttons.push(
        <Button key="terminate" size="small" variant="outlined" color="error" onClick={() => actionTerminate(lease)}>
          Terminate
        </Button>,
      );
    }

    buttons.push(
      <Button
        key="delete"
        size="small"
        variant="outlined"
        color="error"
        onClick={() => actionDelete(lease)}
        startIcon={<DeleteOutlineIcon />}
      >
        Delete
      </Button>,
    );

    return buttons;
  };

  const historyRows = useMemo(() => {
    if (!selectedLease) return [];
    const signatureStatus = `${selectedLease.signature_status || ""}`.toLowerCase();
    const events = [
      { text: "Lease created", date: selectedLease.created_at, seq: 1 },
      selectedLease.lease_document ? { text: "Lease document generated", date: selectedLease.updated_at, seq: 2 } : null,
      ["sent", "viewed", "tenant_signed", "signed"].includes(signatureStatus)
        ? { text: "Sent for tenant signing", date: selectedLease.updated_at, seq: 3 }
        : null,
      selectedLease.tenant_signature
        ? { text: "Tenant signed", date: selectedLease.tenant_signed_date || selectedLease.updated_at, seq: 4 }
        : null,
      selectedLease.landlord_signature
        ? {
            text: "Landlord signed - lease active",
            date: selectedLease.landlord_signed_date || selectedLease.updated_at,
            seq: 5,
          }
        : null,
      ...selectedLeasePayments.slice(0, 2).map((payment, i) => ({
        text: `Payment received - ${formatCurrency(payment.amount)}`,
        date: payment.payment_date,
        seq: 10 + i,
      })),
      selectedLease._status === "active" && isExpiringSoon(selectedLease, 30)
        ? {
            text: `Lease expiring in ${parseDaysUntil(selectedLease.end_date)} days`,
            date: selectedLease.end_date,
            seq: 20,
          }
        : null,
    ].filter(Boolean);

    return events.sort((a, b) => {
      const dateDiff = new Date(a.date || 0) - new Date(b.date || 0);
      if (dateDiff !== 0) return dateDiff;
      return (a.seq || 0) - (b.seq || 0);
    });
  }, [selectedLease, selectedLeasePayments]);

  if (loading) {
    return (
      <Box sx={{ minHeight: "100vh", backgroundColor: "background.default", color: "text.primary", display: "grid", placeItems: "center" }}>
        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1.2 }}>
          <CircularProgress sx={{ color: ACCENT }} />
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Loading...
          </Typography>
        </Box>
      </Box>
    );
  }

  return (
    <Box sx={{ minHeight: "100vh", backgroundColor: "background.default", color: "text.primary" }}>
      <Box sx={{ maxWidth: 1320, mx: "auto", px: { xs: 2, md: 3 }, pt: 3, pb: 3 }}>
        <PageHeader
          title="Leases"
          subtitle="Manage contracts, renewals, and signature workflows."
        />

        {error ? (
          <Alert severity="error" sx={{ mt: 3 }}>
            {error}
          </Alert>
        ) : null}

        <KPIDashboard
          items={statCards.map((item) => ({
            label: item.label,
            value: item.value,
            icon: item.icon,
            color: item.color,
            onClick: item.filter ? () => handleLeaseKPIClick(item.filter) : null,
          }))}
        />

        {expiringCount > 0 && (
          <Box
            sx={{
              mt: 3,
              borderRadius: 2,
              border: "1px solid",
              borderColor: "warning.main",
              backgroundColor: "rgba(251,191,36,0.08)",
              color: "warning.main",
              p: 2,
              display: "flex",
              alignItems: "center",
              gap: 2,
              justifyContent: "space-between",
              flexWrap: "wrap",
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <WarningAmberRoundedIcon sx={{ color: "warning.main" }} />
              <Typography variant="body2" sx={{ color: "warning.main" }}>
                {expiringCount} lease(s) expiring within 30 days. Review and renew to avoid vacancies.
              </Typography>
            </Box>
            <Button
              size="small"
              variant="outlined"
              sx={{ borderColor: "warning.main", color: "warning.main" }}
                onClick={() => {
                  setShowExpiringOnly((value) => !value);
                }}
              >
              View Expiring
            </Button>
          </Box>
        )}

        <Paper
          sx={{ mt: 3, border: "1px solid", borderColor: "divider", p: 2, backgroundColor: "background.paper" }}
          elevation={0}
        >
          <Box
            sx={{
              display: "flex",
              flexDirection: { xs: "column", lg: "row" },
              gap: 2,
              alignItems: { xs: "stretch", lg: "center" },
            }}
          >
            <TextField
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              size="small"
              placeholder="Search by tenant, property, or unit..."
              fullWidth
              InputProps={{
                startAdornment: (
                  <Box component="span" sx={{ display: "inline-flex", mr: 1, color: MUTED }}>
                    <SearchIcon fontSize="small" />
                  </Box>
                ),
              }}
            />
            <Select
              size="small"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              sx={{ minWidth: 180 }}
            >
              {STATUS_FILTER_OPTIONS.map((option) => (
                <MenuItem value={option.value} key={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>

            <Select
              size="small"
              value={propertyFilter}
              onChange={(event) => setPropertyFilter(event.target.value)}
              sx={{ minWidth: 240 }}
            >
              <MenuItem value="all">All Properties</MenuItem>
              {propertyOptions
                .filter((name) => name !== "all")
                .map((name) => (
                  <MenuItem key={name} value={name}>
                    {name}
                  </MenuItem>
                ))}
            </Select>

            <Select
              size="small"
              value={sortOption}
              onChange={(event) => setSortOption(event.target.value)}
              sx={{ minWidth: 220 }}
            >
              {SORT_OPTIONS.map((option) => (
                <MenuItem value={option.value} key={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </Box>
        </Paper>
      </Box>

      <Box sx={{ maxWidth: 1320, mx: "auto", px: { xs: 2, md: 3 }, py: 3 }}>
        <BulkActionBar
          selectedCount={selectedLeaseIds.length}
          onClear={() => setSelectedLeaseIds([])}
          actions={[
            {
              label: "Send Renewal Notices",
              onClick: () =>
                handleBulkLeaseAction(
                  "send_renewal_notice",
                  "Bulk renewal notices processed."
                ),
              disabled: !selectedLeaseIds.length || actionLoading.startsWith("bulk-"),
            },
            {
              label: "Generate Documents",
              onClick: () =>
                handleBulkLeaseAction(
                  "generate_documents",
                  "Bulk document generation processed."
                ),
              disabled: !selectedLeaseIds.length || actionLoading.startsWith("bulk-"),
            },
          ]}
        />

        {filtered.length === 0 ? (
          <Paper
            sx={{
              py: 8,
              border: "1px solid",
              borderColor: "divider",
              borderRadius: 2,
              backgroundColor: "background.paper",
              textAlign: "center",
            }}
            elevation={0}
          >
            <VerifiedUser sx={{ fontSize: 64, color: "text.disabled" }} />
            <Typography variant="h6" sx={{ mt: 2 }}>
              No leases yet
            </Typography>
            <Typography variant="body2" sx={{ mt: 1, color: MUTED, maxWidth: 500, mx: "auto" }}>
              Create your first lease from an approved application or add one manually.
            </Typography>
            <Button
              variant="contained"
              sx={{ mt: 3, backgroundColor: ACCENT }}
              onClick={() => navigate("/leases/new")}
            >
              + Add Lease
            </Button>
          </Paper>
        ) : (
          <TableContainer
            component={Paper}
            sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, backgroundColor: "background.paper", overflowX: "auto" }}
            elevation={0}
          >
            <Table size="small">
               <TableHead>
                 <TableRow>
                   <TableCell padding="checkbox" sx={tableHeaderSx}>
                     <Checkbox
                       checked={allFilteredSelected}
                       indeterminate={
                         !allFilteredSelected &&
                         selectedLeaseIds.some((id) => filteredLeaseIds.includes(id))
                       }
                       onChange={(event) => toggleSelectAllFiltered(event.target.checked)}
                        sx={{ color: "text.secondary" }}
                      />
                   </TableCell>
                   <TableCell sx={tableHeaderSx}>Property - Unit</TableCell>
                   <TableCell sx={tableHeaderSx}>Tenant</TableCell>
                   <TableCell sx={{ ...tableHeaderSx, display: { xs: "none", md: "table-cell" } }}>Term</TableCell>
                   <TableCell sx={tableHeaderSx}>Rent</TableCell>
                    <TableCell sx={{ ...tableHeaderSx, display: { xs: "none", md: "table-cell" } }}>Expiration</TableCell>
                    <TableCell sx={tableHeaderSx}>Status</TableCell>
                    <TableCell sx={tableHeaderSx}>Renewal</TableCell>
                   <TableCell sx={{ ...tableHeaderSx, textAlign: "right" }}>Actions</TableCell>
                 </TableRow>
               </TableHead>
              <TableBody>
                {filtered.map((lease) => {
                  const expiration = lease._expiration;
                  const term = monthDiff(lease.start_date, lease.end_date);
                  return (
                    <TableRow
                      key={lease.id}
                      sx={{
                        borderBottom: "1px solid",
                        borderColor: "divider",
                        cursor: "pointer",
                        "&:hover": {
                          backgroundColor: (theme) =>
                            theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                        },
                      }}
                      onClick={() => openDrawer(lease)}
                    >
                      <TableCell
                        padding="checkbox"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <Checkbox
                          checked={selectedLeaseIds.includes(lease.id)}
                          onChange={(event) =>
                            toggleSelectLease(lease.id, event.target.checked)
                          }
                          sx={{ color: "text.secondary" }}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 600, color: "text.primary" }}>
                          {lease._propertyName}
                        </Typography>
                        <Typography variant="caption" sx={{ color: MUTED }}>
                          Unit {lease._unitNumber || "-"}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 600, color: "text.primary" }}>
                          {lease._tenantDisplayName || "Unassigned"}
                        </Typography>
                        <Typography
                          variant="caption"
                          sx={{ color: MUTED, fontStyle: lease._tenantDisplayName ? "normal" : "italic", display: { xs: "none", md: "block" } }}
                        >
                          {lease._tenantDisplayName ? lease._tenantEmail : "Unassigned"}
                        </Typography>
                        {lease._applicationId ? (
                          <Chip
                            size="small"
                            label="From Application"
                            variant="outlined"
                            onClick={(event) => {
                              event.stopPropagation();
                              navigate(`/applications?highlight=${lease._applicationId}`);
                            }}
                            sx={{
                              mt: 0.3,
                              fontSize: "0.65rem",
                              height: 18,
                              cursor: "pointer",
                              borderColor: "divider",
                              color: "text.secondary",
                            }}
                          />
                        ) : null}
                      </TableCell>
                      <TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>
                          <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 600 }}>
                            {formatMonthYear(lease.start_date)} - {formatMonthYear(lease.end_date)}
                          </Typography>
                          <Typography variant="caption" sx={{ color: MUTED }}>
                            {term || "-"}
                          </Typography>
                        </TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 600 }}>
                          {formatCurrency(lease.monthly_rent)}
                        </Typography>
                        <Typography variant="caption" sx={{ color: MUTED, display: { xs: "none", md: "block" } }}>
                          ~{formatCurrency(Number(lease.monthly_rent || 0) * 12)} /yr
                        </Typography>
                      </TableCell>
                       <TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>
                          <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.7, color: expiration.color }}>
                            {expiration.icon}
                            <Typography variant="body2" sx={{ color: expiration.color, lineHeight: 1.4 }}>
                              {expiration.label}
                            </Typography>
                          </Box>
                        </TableCell>
                       <TableCell>{statusChip(lease)}</TableCell>
                       <TableCell>{renewalChip(lease)}</TableCell>
                      <TableCell align="right">
                          <Box
                            sx={{
                              display: "inline-flex",
                              gap: { xs: 0.25, sm: 0.5 },
                              justifyContent: "flex-end",
                              flexWrap: "nowrap",
                            }}
                          >
                            {`${lease.renewal_status || ""}`.toLowerCase() === "requested" ? (
                              <Tooltip title="Send Offer">
                                <IconButton
                                  size="small"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    openOfferDialog(lease);
                                  }}
                                  sx={{ color: "#f59e0b" }}
                                  aria-label={`Send renewal offer for lease ${lease.id}`}
                                >
                                  <SendRoundedIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            ) : null}
                            <Tooltip title="View">
                              <IconButton
                                size="small"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  openDrawer(lease);
                                }}
                                sx={{ color: "text.secondary" }}
                                aria-label={`View lease ${lease.id}`}
                              >
                                <VisibilityRoundedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Edit">
                              <IconButton
                                size="small"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  navigate(`/leases/${lease.id}/edit`);
                                }}
                                sx={{ color: "text.secondary" }}
                                aria-label={`Edit lease ${lease.id}`}
                              >
                                <EditRoundedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="More">
                              <IconButton
                                size="small"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setMenuAnchor(event.currentTarget);
                                  setMenuLease(lease);
                                }}
                                sx={{ color: "text.secondary" }}
                                aria-label={`More actions for lease ${lease.id}`}
                              >
                                <MoreVertIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                           </Box>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Box>

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor && menuLease)}
        onClose={closeMenu}
        PaperProps={{
          sx: {
            backgroundColor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
            color: "text.primary",
          },
        }}
      >
        {(menuLease ? menuItemsForLease(menuLease) : []).map((entry) => (
          <MenuItem
            key={entry.action}
            onClick={() => runMenuAction(entry.action, menuLease)}
            sx={{ color: "text.primary" }}
          >
            {entry.label}
          </MenuItem>
        ))}
      </Menu>

      <Drawer
        anchor="right"
        open={drawerOpen}
        onClose={closeDrawer}
        PaperProps={{
          sx: {
            width: { xs: "100%", md: 600 },
            backgroundColor: "background.paper",
            color: "text.primary",
            borderLeft: "1px solid",
            borderColor: "divider",
            display: "flex",
            flexDirection: "column",
          },
        }}
      >
        {selectedLease ? (
          <>
            <Box sx={{ px: 3, py: 2.5, borderBottom: "1px solid", borderColor: "divider" }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, alignItems: "flex-start" }}>
                <Box>
                  <Typography variant="h5" sx={{ fontWeight: 700 }}>
                    {selectedLease._propertyName}
                  </Typography>
                  <Typography variant="body2" sx={{ color: MUTED, mt: 0.5 }}>
                    Unit {selectedLease._unitNumber || "-"}
                  </Typography>
                  <Typography variant="caption" sx={{ color: MUTED }}>
                    {selectedLease._tenantDisplayName || "Unassigned"}
                  </Typography>
                </Box>
                <Button size="small" onClick={closeDrawer}>
                  Close
                </Button>
              </Box>

              <Box sx={{ mt: 1.5, display: "inline-flex", alignItems: "center", gap: 1 }}>
                {statusChip(selectedLease)}
                <Typography variant="caption" sx={{ color: MUTED }}>
                  {workflowMessage(selectedLease)}
                </Typography>
              </Box>
            </Box>

            <Box
              sx={{
                px: 3,
                py: 2,
                backgroundColor: "background.paper",
                borderBottom: "1px solid",
                borderColor: "divider",
              }}
            >
              {(() => {
                const { activeStep } = selectedLease._workflow;
                return (
                  <Stepper
                    nonLinear
                    activeStep={Math.min(activeStep, STEP_LABELS.length - 1)}
                    alternativeLabel
                    connector={<StepConnector sx={{ "& .MuiStepConnector-line": { borderColor: "divider" } }} />}
                  >
                    {STEP_LABELS.map((label) => (
                      <Step key={label}>
                        <StepLabel StepIconComponent={StepIcon}>
                          <Typography variant="caption" sx={{ color: MUTED }}>
                            {label}
                          </Typography>
                        </StepLabel>
                      </Step>
                    ))}
                  </Stepper>
                );
              })()}
            </Box>

            <Box sx={{ px: 2.5, pb: 2, flex: 1, overflow: "auto" }}>
              <Tabs
                value={drawerTab}
                onChange={(event, newTab) => setDrawerTab(newTab)}
                variant="fullWidth"
                sx={{
                  minHeight: "auto",
                  "& .MuiTab-root": { textTransform: "none", color: "text.secondary" },
                  "& .Mui-selected": { color: "text.primary" },
                }}
                TabIndicatorProps={{ sx: { backgroundColor: ACCENT } }}
              >
                <Tab label="Details" />
                <Tab label="Documents" />
                <Tab label="Financials" />
                <Tab label="History" />
              </Tabs>

              <TabPanel value={drawerTab} index={0}>
                <Box
                  sx={{
                    mt: 2,
                    display: "grid",
                    gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
                    gap: 2,
                  }}
                >
                  {[
                    { label: "Property", value: selectedLease._propertyName },
                    { label: "Unit", value: selectedLease._unitNumber || "-" },
                    {
                      label: "Tenant",
                      value: selectedLease._tenantDisplayName || "Unassigned",
                      sub: selectedLease._tenantEmail,
                    },
                    { label: "Monthly Rent", value: formatCurrency(selectedLease.monthly_rent) },
                    {
                      label: "Tenant Phone",
                      value: selectedLease.tenant_detail?.phone || selectedLease._unit?.tenant_phone || "-",
                    },
                    { label: "Security Deposit", value: formatCurrency(selectedLease.security_deposit || 0) },
                    { label: "Start Date", value: formatDate(selectedLease.start_date) },
                    { label: "End Date", value: formatDate(selectedLease.end_date) },
                    {
                      label: "Lease Term",
                      value: monthDiff(selectedLease.start_date, selectedLease.end_date) || "-",
                    },
                    { label: "", value: "" },
                  ].map((entry) => (
                    <Box key={entry.label}>
                      <Typography variant="caption" sx={{ color: MUTED }}>
                        {entry.label}
                      </Typography>
                      <Typography variant="body2" sx={{ color: "text.primary", mt: 0.3, fontWeight: 600 }}>
                        {entry.value}
                      </Typography>
                      {entry.sub ? (
                        <Typography variant="caption" sx={{ color: MUTED }}>
                          {entry.sub}
                        </Typography>
                      ) : null}
                    </Box>
                  ))}
                </Box>
              </TabPanel>

                <TabPanel value={drawerTab} index={1}>
                  <Box sx={{ mt: 2, display: "flex", flexDirection: "column", gap: 2 }}>
                    <Box
                      sx={{
                      borderRadius: 2,
                      border: "1px solid",
                      borderColor: "divider",
                      p: 2,
                      backgroundColor: "background.paper",
                    }}
                    >
                      <Typography variant="subtitle2" sx={{ color: "text.primary", fontWeight: 700 }}>
                        Lease Document
                      </Typography>
                      {selectedLease.lease_document ? (
                        <>
                          <Typography variant="caption" sx={{ color: MUTED, display: "block", mt: 0.5 }}>
                            Generated on {formatDate(selectedLease.updated_at)}
                          </Typography>
                          <Stack direction="row" spacing={1} mt={1.5} flexWrap="wrap">
                            <Button
                              size="small"
                              variant="outlined"
                              sx={{ borderColor: ACCENT, color: ACCENT }}
                              onClick={() => actionDownload(selectedLease)}
                            >
                              <DownloadRoundedIcon fontSize="small" />
                              &nbsp;Download
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              sx={{ borderColor: ACCENT, color: ACCENT }}
                              onClick={() => previewLeaseDocument(selectedLease)}
                            >
                              Preview Document
                            </Button>
                          </Stack>
                        </>
                      ) : (
                        <>
                          <Typography variant="body2" sx={{ color: MUTED, mt: 1 }}>
                            No document generated.
                          </Typography>
                        <Button
                          size="small"
                          variant="contained"
                          sx={{ mt: 1.5, backgroundColor: ACCENT }}
                          onClick={() => actionGenerate(selectedLease)}
                        >
                          <DescriptionRoundedIcon fontSize="small" />
                          &nbsp;Generate Document
                        </Button>
                        </>
                      )}
                    </Box>

                    <Box
                      sx={{
                        borderRadius: 2,
                        border: "1px solid",
                      borderColor: "divider",
                      p: 2,
                      backgroundColor: "background.paper",
                    }}
                  >
                    <Typography variant="subtitle2" sx={{ color: "text.primary", fontWeight: 700 }}>
                      Signing Status
                    </Typography>
                    <Box sx={{ display: "flex", justifyContent: "space-between", mt: 1.5 }}>
                      <Typography variant="body2" sx={{ color: MUTED }}>
                        Tenant
                      </Typography>
                      <Chip
                        size="small"
                        label={selectedLease.tenant_signature ? "Signed" : "Not yet signed"}
                        sx={{
                          height: 20,
                          backgroundColor: selectedLease.tenant_signature
                            ? "rgba(39,202,64,0.15)"
                            : "rgba(156,163,175,0.15)",
                          color: selectedLease.tenant_signature ? "#27ca40" : "#9ca3af",
                        }}
                      />
                    </Box>
                    <Box sx={{ display: "flex", justifyContent: "space-between", mt: 1 }}>
                      <Typography variant="body2" sx={{ color: MUTED }}>
                        Landlord
                      </Typography>
                      <Chip
                        size="small"
                        label={selectedLease.landlord_signature ? "Signed" : "Not yet signed"}
                        sx={{
                          height: 20,
                          backgroundColor: selectedLease.landlord_signature
                            ? "rgba(39,202,64,0.15)"
                            : "rgba(156,163,175,0.15)",
                          color: selectedLease.landlord_signature ? "#27ca40" : "#9ca3af",
                        }}
                      />
                    </Box>
                  </Box>

                  {selectedLease.signing_token &&
                  selectedLease.signature_status &&
                  !(selectedLease.tenant_signature && selectedLease.landlord_signature) && (
                    <Box
                      sx={{
                        borderRadius: 2,
                        border: "1px solid",
                        borderColor: "divider",
                        p: 2,
                        backgroundColor: "background.paper",
                      }}
                    >
                      <Typography variant="subtitle2" sx={{ color: "text.primary", fontWeight: 700 }}>
                        Signing Link
                      </Typography>
                      <Typography variant="caption" sx={{ color: MUTED, display: "block", mt: 0.5 }}>
                        {`${window.location.origin}/lease/sign/${selectedLease.signing_token}`}
                      </Typography>
                      <Stack direction="row" spacing={1} mt={1.5}>
                        <Button size="small" variant="outlined" onClick={() => copySigningLink(selectedLease)}>
                          <ContentCopyIcon fontSize="small" />
                          &nbsp;Copy
                        </Button>
                        <Button size="small" variant="outlined" onClick={() => actionSendSigning(selectedLease)}>
                          Resend Link
                        </Button>
                      </Stack>
                    </Box>
                  )}
                </Box>
              </TabPanel>

              <TabPanel value={drawerTab} index={2}>
                <Box sx={{ mt: 2, display: "flex", flexDirection: "column", gap: 2 }}>
                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)" },
                      gap: 2,
                    }}
                  >
                    <Box
                      sx={{
                        border: "1px solid",
                        borderColor: "divider",
                        borderRadius: 2,
                        p: 2,
                        backgroundColor: "background.paper",
                      }}
                    >
                      <Typography variant="caption" sx={{ color: MUTED }}>
                        Payments received
                      </Typography>
                      <Typography variant="h6" sx={{ color: "text.primary", mt: 1 }}>
                        {paymentSummary.paidCount} / {selectedLeasePayments.length}
                      </Typography>
                    </Box>
                    <Box
                      sx={{
                        border: "1px solid",
                        borderColor: "divider",
                        borderRadius: 2,
                        p: 2,
                        backgroundColor: "background.paper",
                      }}
                    >
                      <Typography variant="caption" sx={{ color: MUTED }}>
                        Outstanding to date
                      </Typography>
                      <Typography variant="h6" sx={{ color: "text.primary", mt: 1 }}>
                        {formatCurrency(paymentSummary.outstanding)}
                      </Typography>
                    </Box>
                  </Box>

                  <Box
                    sx={{
                      border: "1px solid",
                      borderColor: "divider",
                      borderRadius: 2,
                      p: 2,
                      backgroundColor: "background.paper",
                    }}
                  >
                    <Typography variant="subtitle2" sx={{ color: "text.primary", fontWeight: 700 }}>
                      Recent Payments
                    </Typography>
                    {selectedLeasePayments.length === 0 ? (
                      <Typography variant="body2" sx={{ color: MUTED, mt: 1.5 }}>
                        No payment records found.
                      </Typography>
                    ) : (
                      <Stack spacing={1.2} sx={{ mt: 1.5 }}>
                        {selectedLeasePayments.slice(0, 6).map((payment) => (
                          <Box key={payment.id} sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <Box>
                              <Typography variant="body2" sx={{ color: "text.primary" }}>
                                {formatDate(payment.payment_date)}
                              </Typography>
                              <Typography variant="caption" sx={{ color: MUTED }}>
                                {payment.method || "-"}
                              </Typography>
                            </Box>
                            <Box sx={{ textAlign: "right" }}>
                              <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 600 }}>
                                {formatCurrency(payment.amount)}
                              </Typography>
                              <Chip
                                size="small"
                                label={payment.status || "pending"}
                                sx={{
                                  mt: 0.5,
                                  backgroundColor:
                                    `${
                                      `${String(payment.status || "")}`.toLowerCase() === "completed"
                                        ? "rgba(39,202,64,0.15)"
                                        : `${String(payment.status || "")}`.toLowerCase() === "failed"
                                          ? "rgba(239,68,68,0.15)"
                                          : "rgba(156,163,175,0.15)"
                                    }`,
                                  color:
                                    `${
                                      `${String(payment.status || "")}`.toLowerCase() === "completed"
                                        ? "#27ca40"
                                        : `${String(payment.status || "")}`.toLowerCase() === "failed"
                                          ? "#ef4444"
                                          : "#9ca3af"
                                    }`,
                                  height: 20,
                                }}
                              />
                            </Box>
                          </Box>
                        ))}
                      </Stack>
                    )}
                    <Button size="small" sx={{ mt: 1.5 }} component={Link} to="/accounting">
                      View all payments
                    </Button>
                  </Box>
                </Box>
              </TabPanel>

              <TabPanel value={drawerTab} index={3}>
                <Box sx={{ mt: 2, display: "flex", flexDirection: "column", gap: 2 }}>
                  {historyRows.map((event, index) => (
                    <Box key={`${event.text}-${index}`} sx={{ display: "flex", gap: 1.5 }}>
                      <Box sx={{ width: 18, position: "relative", display: "flex", justifyContent: "center" }}>
                        <Box
                          sx={{
                            width: 10,
                            height: 10,
                            borderRadius: "50%",
                            mt: 0.7,
                            backgroundColor: ACCENT,
                          }}
                        />
                        {index < historyRows.length - 1 && (
                          <Box
                            sx={{
                              position: "absolute",
                              left: "50%",
                              top: 16,
                              width: 1,
                              borderLeft: "1px solid rgba(124,92,252,0.35)",
                              height: "calc(100% - 8px)",
                              transform: "translateX(-50%)",
                            }}
                          />
                        )}
                      </Box>
                      <Box>
                        <Typography variant="body2" sx={{ color: "text.primary" }}>
                          {event.text}
                        </Typography>
                        <Typography variant="caption" sx={{ color: MUTED }}>
                          {formatDate(event.date)}
                        </Typography>
                      </Box>
                    </Box>
                  ))}
                  {historyRows.length === 0 && (
                    <Typography variant="body2" sx={{ color: MUTED }}>
                      No activity yet.
                    </Typography>
                  )}
                </Box>
              </TabPanel>
            </Box>

            <Box
              sx={{
                mt: "auto",
                p: 2,
                borderTop: "1px solid",
                borderColor: "divider",
                display: "flex",
                flexWrap: "wrap",
                gap: 1,
              }}
            >
              {(selectedLease?.tenant_signature && selectedLease?.landlord_signature) ? (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1.5,
                    width: "100%",
                    flexWrap: "wrap",
                  }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Box
                      sx={{
                        width: "100%",
                        p: 1.5,
                        borderRadius: 1.5,
                        backgroundColor: "rgba(39, 202, 64, 0.06)",
                        border: "1px solid rgba(39, 202, 64, 0.2)",
                        display: "flex",
                        alignItems: "center",
                        gap: 1.5,
                      }}
                    >
                      <CheckCircleIcon sx={{ color: "#27ca40", fontSize: 20 }} />
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography sx={{ fontSize: 13, fontWeight: 600, color: "text.primary" }}>
                          Lease fully executed
                        </Typography>
                        <Typography sx={{ fontSize: 11, color: "text.secondary", mt: 0.25 }}>
                          Tenant: {selectedLease.tenant_signature} · {selectedLease.tenant_signed_date ? new Date(selectedLease.tenant_signed_date).toLocaleDateString() : ""}
                          {' — '}
                          Landlord: {selectedLease.landlord_signature} · {selectedLease.landlord_signed_date ? new Date(selectedLease.landlord_signed_date).toLocaleDateString() : ""}
                        </Typography>
                      </Box>
                    </Box>
                  </Box>
                  {selectedLease._status === "active" ? (
                    <Button
                      size="small"
                      variant="text"
                      color="error"
                      onClick={() => actionTerminate(selectedLease)}
                      sx={{
                        textTransform: "none",
                        fontSize: 12,
                        fontWeight: 500,
                        minHeight: "auto",
                        py: 0.5,
                        px: 1.5,
                      }}
                    >
                      Terminate
                    </Button>
                  ) : null}
                </Box>
              ) : null}

              {(selectedLease?.tenant_signature && !selectedLease?.landlord_signature) ? (
                <>
                  <Alert severity="info" sx={{ mb: 1.5, fontSize: 13 }}>
                    Tenant signed on {selectedLease.tenant_signed_date ? new Date(selectedLease.tenant_signed_date).toLocaleDateString() : "N/A"}.
                    Review and countersign to activate.
                  </Alert>
                  <TextField
                    fullWidth
                    size="small"
                    label="Landlord Signature"
                    placeholder="Type your full legal name"
                    value={landlordSignature}
                    onChange={(e) => setLandlordSignature(e.target.value)}
                    sx={{ mb: 1 }}
                  />
                  <Box sx={{ display: "flex", gap: 1 }}>
                    <Button
                      variant="contained"
                      disabled={!landlordSignature.trim() || countersigning}
                      onClick={handleCountersign}
                      sx={{ textTransform: "none" }}
                    >
                      {countersigning ? "Countersigning..." : "Countersign Lease"}
                    </Button>
                    <Button variant="outlined" onClick={() => previewLeaseDocument(selectedLease)} sx={{ textTransform: "none" }}>
                      Preview Document
                    </Button>
                  </Box>
                </>
              ) : (
                <>
                  {selectedLease._status === "draft" ? (
                    <>
                      <Button size="small" variant="contained" sx={{ backgroundColor: ACCENT }} onClick={() => actionGenerate(selectedLease)}>
                        Generate Document
                      </Button>
                      <Button size="small" variant="outlined" onClick={() => navigate(`/leases/${selectedLease.id}/edit`)}>
                        Edit
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        color="error"
                        startIcon={<DeleteOutlineIcon />}
                        onClick={() => actionDelete(selectedLease)}
                      >
                        Delete
                      </Button>
                    </>
                  ) : null}

                  {selectedLease.lease_document && !selectedLease.tenant_signature &&
                  ["draft", "pending_signature", "terminated"].includes(selectedLease._status) ? (
                    <Button size="small" variant="contained" sx={{ backgroundColor: ACCENT }} onClick={() => actionSendSigning(selectedLease)}>
                      Send for Signing
                    </Button>
                  ) : null}

                  {selectedLease._status === "active" &&
                  `${selectedLease.renewal_status || ""}`.toLowerCase() === "requested" ? (
                    <Button size="small" variant="text" onClick={() => openOfferDialog(selectedLease)}>
                      Offer Renewal
                    </Button>
                  ) : null}

                  {selectedLease._status === "active" &&
                  !(selectedLease.tenant_signature && selectedLease.landlord_signature) ? (
                    <Button size="small" variant="outlined" color="error" onClick={() => actionTerminate(selectedLease)}>
                      Terminate
                    </Button>
                  ) : null}
                </>
              )}
            </Box>
          </>
        ) : null}
      </Drawer>

      <Dialog
        open={generateDialogOpen}
        onClose={closeGenerateDialog}
        fullWidth
        maxWidth="sm"
        PaperProps={{ sx: { backgroundColor: "background.paper", color: "text.primary", border: "1px solid", borderColor: "divider" } }}
      >
        <DialogTitle sx={{ color: "text.primary" }}>
          Generate Lease Document
        </DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
          <Typography variant="body2" sx={{ color: MUTED }}>
            Choose a lease agreement template to use. Leaving this blank will use the default template.
          </Typography>
          <Select
            value={selectedTemplateId}
            onChange={(event) => setSelectedTemplateId(event.target.value)}
            fullWidth
            size="small"
            displayEmpty
          >
            <MenuItem value="">{`Default lease template`}</MenuItem>
            {leaseAgreementTemplates.map((template) => (
              <MenuItem key={template.id} value={String(template.id)}>
                {template.name || `Template ${template.id}`}
              </MenuItem>
            ))}
          </Select>
          {leaseAgreementTemplates.length === 0 ? (
            <Typography variant="caption" sx={{ color: MUTED }}>
              Using default lease template.
            </Typography>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={closeGenerateDialog} sx={{ color: MUTED }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            sx={{ backgroundColor: ACCENT }}
            onClick={executeGenerateLeaseDocument}
            disabled={actionLoading === `generate-${generateLease?.id || "pending"}`}
          >
            Generate
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        fullScreen={isDialogMobile}
        open={offerOpen}
        onClose={() => setOfferOpen(false)}
        PaperProps={{ sx: { backgroundColor: "background.paper", color: "text.primary", border: "1px solid", borderColor: "divider" } }}
      >
        <Box sx={{ p: 2.5 }}>
          <Typography variant="h6" sx={{ color: "text.primary", fontWeight: 700 }}>
            Send Renewal Offer
          </Typography>
          <Stack spacing={2} sx={{ mt: 1.5 }}>
            <TextField
              label="New rent"
              type="number"
              value={offerValues.renewal_rent}
              onChange={(event) => setOfferValues((previous) => ({ ...previous, renewal_rent: event.target.value }))}
              fullWidth
              size="small"
            />
            <TextField
              select
              label="Term (months)"
              value={offerValues.renewal_term_months}
              onChange={(event) => setOfferValues((previous) => ({ ...previous, renewal_term_months: event.target.value }))}
              fullWidth
              size="small"
            >
              {[6, 12, 18, 24].map((months) => (
                <MenuItem key={`offer-term-${months}`} value={String(months)}>
                  {months} months
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Notes"
              value={offerValues.renewal_notes}
              onChange={(event) => setOfferValues((previous) => ({ ...previous, renewal_notes: event.target.value }))}
              multiline
              minRows={3}
              fullWidth
              size="small"
            />
          </Stack>
          <Box sx={{ mt: 2.5, display: "flex", justifyContent: "flex-end", gap: 1 }}>
            <Button onClick={() => setOfferOpen(false)}>Cancel</Button>
            <Button
              variant="contained"
              sx={{ backgroundColor: ACCENT }}
              onClick={submitOfferRenewal}
              disabled={actionLoading === "renewal_offer"}
            >
              Send Offer
            </Button>
          </Box>
        </Box>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4200}
        onClose={closeSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert onClose={closeSnackbar} severity={snackbar.severity}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default LeaseList;










