import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import CancelIcon from "@mui/icons-material/Cancel";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CloseIcon from "@mui/icons-material/Close";
import DescriptionIcon from "@mui/icons-material/Description";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import PendingActionsIcon from "@mui/icons-material/PendingActions";
import SearchIcon from "@mui/icons-material/Search";
import VisibilityIcon from "@mui/icons-material/Visibility";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Drawer,
  FormControl,
  IconButton,
  InputAdornment,
  Menu,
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
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  approveApplication,
  createLeaseFromApplication,
  denyApplication,
  extractList,
  getApplications,
  runApplicationScreening,
} from "../services/api";
import KPIDashboard from "../components/KPIDashboard";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";

const ACCENT = "#7C5CFC";
const MUTED = "text.secondary";

function formatDate(value) {
  return value
    ? new Date(value).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "-";
}

function formatCurrency(value) {
  const amount = Number(value || 0);
  if (!Number.isFinite(amount)) {
    return "$0";
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Math.max(0, amount));
}

function formatRelative(value) {
  if (!value) return "";
  const delta = Date.now() - new Date(value);
  const mins = Math.floor(delta / 60000);
  const hrs = Math.floor(delta / 3600000);
  const days = Math.floor(delta / 86400000);
  if (days > 0) return `${days} days ago`;
  if (hrs > 0) return `${hrs} hours ago`;
  if (mins > 0) return `${mins} minutes ago`;
  return "Just now";
}

function titleCase(value) {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function trimSafe(value) {
  return typeof value === "string" ? value.trim() : value;
}

function getApplicantName(application) {
  const full = `${application?.first_name || ""} ${application?.last_name || ""}`.trim();
  return full || application?.full_name || `Applicant #${application?.id}`;
}

function getUnitMeta(application) {
  const unitDetail = application?.unit_detail || application?.unit || {};
  const propertyName = trimSafe(
    unitDetail?.property_name ||
      unitDetail?.property?.name ||
      application?.property_name ||
      application?.property?.name ||
      application?.listing?.property_name ||
      ""
  );
  const unitNumber = trimSafe(
    unitDetail?.unit_number ||
      unitDetail?.unit?.unit_number ||
      unitDetail?.number ||
      application?.unit_number ||
      application?.unit?.unit_number ||
      ""
  );
  const rentAmount =
    unitDetail?.rent_amount ||
    unitDetail?.rent ||
    unitDetail?.monthly_rent ||
    application?.rent_amount ||
    application?.rent;
  return { propertyName, unitNumber, rentAmount };
}

function unitLabel(application) {
  const { propertyName, unitNumber } = getUnitMeta(application);
  if (propertyName && unitNumber) return `${propertyName} · Unit ${unitNumber}`;
  if (propertyName) return propertyName;
  if (unitNumber) return `Unit ${unitNumber}`;
  return "-";
}

function statusChipStyle(status) {
  const map = {
    submitted: { backgroundColor: "rgba(255,152,0,0.16)", color: "#ff9800" },
    pending: { backgroundColor: "rgba(255,152,0,0.16)", color: "#ff9800" },
    under_review: { backgroundColor: "rgba(255,152,0,0.16)", color: "#ff9800" },
    approved: { backgroundColor: "rgba(76,175,80,0.16)", color: "#4caf50" },
    denied: { backgroundColor: "rgba(244,67,54,0.16)", color: "#f44336" },
    lease_created: { backgroundColor: "rgba(76,175,80,0.16)", color: "#4caf50" },
    withdrawn: { backgroundColor: "rgba(158,158,158,0.16)", color: "#9e9e9e" },
  };
  const base = map[status] || map.submitted;
  return {
    ...base,
    fontWeight: 600,
    fontSize: "0.7rem",
    height: 22,
    textTransform: "capitalize",
  };
}

function ratioMeta(monthlyIncome, rentAmount) {
  const income = Number(monthlyIncome || 0);
  const rent = Number(rentAmount || 0);
  if (!income || !rent) return { value: null, color: "text.secondary", text: "0x rent" };
  const ratio = income / rent;
  if (ratio >= 3) return { value: ratio, color: "#27ca40", text: `${ratio.toFixed(1)}x rent ?` };
  if (ratio >= 2) return { value: ratio, color: "#fbbf24", text: `${ratio.toFixed(1)}x rent` };
  return { value: ratio, color: "#ef4444", text: `${ratio.toFixed(1)}x rent ?` };
}

function getScreeningStatus(application) {
  const screening = application?.screening || {};
  const statusValue = application?.screening_status || screening?.status;
  const hasScreeningData = Boolean(
    application?.screening_id ||
      application?.screening ||
      application?.screening_status ||
      application?.credit_check_status ||
      application?.background_check_status ||
      application?.consent_status ||
      screening?.credit_score ||
      screening?.background_check ||
      screening?.consent_status
  );

  const normalizedStatus = typeof statusValue === "string" ? statusValue.toLowerCase() : "";

  const creditDone = Boolean(application?.credit_check_status || screening?.credit_score);
  const backgroundCheckValue = application?.background_check_status || screening?.background_check;
  const backgroundDone =
    typeof backgroundCheckValue === "string"
      ? backgroundCheckValue.toLowerCase() !== "pending"
      : Boolean(backgroundCheckValue);
  const consentDone =
    application?.consent_status === "consented" || screening?.consent_status === "consented";

  const isComplete =
    normalizedStatus === "complete" ||
    normalizedStatus === "completed" ||
    normalizedStatus === "passed" ||
    normalizedStatus === "approved" ||
    (creditDone && backgroundDone && consentDone);

  return { hasScreeningData, isComplete, creditDone, backgroundDone, consentDone };
}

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

function DetailField({ label, value }) {
  const displayValue = value === null || value === undefined ? "" : String(value);
  const hasValue = displayValue.trim() !== "";
  return (
    <Box>
      <Typography
        sx={{
          fontSize: 12,
          color: MUTED,
          textTransform: "uppercase",
          letterSpacing: "0.04em",
        }}
      >
        {label}
      </Typography>
      {hasValue ? (
        <Typography sx={{ color: "text.primary" }}>{displayValue}</Typography>
      ) : (
        <Typography sx={{ color: "text.secondary", fontStyle: "italic" }}>Not provided</Typography>
      )}
    </Box>
  );
}

function DetailGrid({ rows }) {
  return (
    <Card variant="outlined" sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, backgroundColor: "background.paper" }}>
      <CardContent sx={{ p: 2 }}>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}>
          {rows.map((row) => (
            <DetailField key={row.label} label={row.label} value={row.value} />
          ))}
        </Box>
      </CardContent>
    </Card>
  );
}

function SubtleCardList({ items, title }) {
  if (!items.length) {
    return <Typography sx={{ color: MUTED, fontStyle: "italic" }}>No {title} provided.</Typography>;
  }

  return (
    <Stack spacing={1.2}>
      {items.map((item, index) => {
        const titleText = item?.title === null || item?.title === undefined ? "" : String(item.title);
        const descriptionText =
          item?.description === null || item?.description === undefined ? "" : String(item.description);
        return (
          <Card key={`${titleText || index}`} variant="outlined" sx={{ p: 1.4, border: "1px solid", borderColor: "divider", backgroundColor: "background.paper" }}>
            <Typography sx={{ color: "text.primary", fontWeight: 600 }}>{titleText}</Typography>
            <Typography sx={{ color: MUTED, fontSize: "0.8rem" }}>{descriptionText}</Typography>
          </Card>
        );
      })}
    </Stack>
  );
}

function KanbanCard({ application, onView }) {
  const { propertyName, unitNumber, rentAmount } = getUnitMeta(application);
  const ratio = ratioMeta(application.monthly_income, rentAmount);
  const hasScreening = Boolean(application.screening_id || application.screening);
  const screeningDotColor = hasScreening ? "#27ca40" : "#cbd5e1";

  return (
    <Box
      onClick={() => onView?.(application)}
      sx={{
        p: "9px 11px 8px",
        borderRadius: 2,
        border: "1px solid",
        borderColor: "rgba(0,0,0,0.06)",
        backgroundColor: "background.paper",
        cursor: "pointer",
        transition: "all 0.12s ease",
        "&:hover": {
          borderColor: "rgba(124,92,252,0.25)",
          backgroundColor: "rgba(124,92,252,0.02)",
        },
      }}
    >
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            sx={{
              fontSize: "0.78rem",
              fontWeight: 650,
              color: "text.primary",
              lineHeight: 1.15,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {getApplicantName(application)}
          </Typography>
          <Typography
            sx={{
              fontSize: "0.66rem",
              color: "text.secondary",
              mt: 0.25,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {propertyName && unitNumber ? `${propertyName} · Unit ${unitNumber}` : propertyName || "-"}
          </Typography>
        </Box>
        <Box
          sx={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            backgroundColor: screeningDotColor,
            flexShrink: 0,
            mt: 0.4,
            ml: 0.75,
          }}
        />
      </Box>

      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, mt: 0.75, flexWrap: "wrap" }}>
        {ratio.value ? (
          <Typography
            sx={{
              fontSize: "0.56rem",
              fontWeight: 650,
              px: 0.6,
              py: "1px",
              borderRadius: 0.5,
              backgroundColor: (theme) =>
                theme.palette.mode === "dark" ? "rgba(255,255,255,0.06)" : "#f3f4f6",
              color: ratio.color,
              letterSpacing: "0.01em",
            }}
          >
            {ratio.text.replace(" ?", "")}
          </Typography>
        ) : null}
        {hasScreening ? (
          <Typography
            sx={{
              fontSize: "0.56rem",
              fontWeight: 650,
              px: 0.6,
              py: "1px",
              borderRadius: 0.5,
              backgroundColor: "rgba(124,92,252,0.08)",
              color: "#7C5CFC",
            }}
          >
            Screened
          </Typography>
        ) : null}
        <Typography
          sx={{
            fontSize: "0.6rem",
            ml: "auto",
            color: "text.disabled",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {formatRelative(application.created_at)}
        </Typography>
      </Box>
    </Box>
  );
}

function TabPanel({ value, index, children }) {
  if (value !== index) return null;
  return <Box sx={{ mt: 1.5 }}>{children}</Box>;
}

function Applications() {
  const navigate = useNavigate();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [kpiFilter, setKpiFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("desc");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState("table");
  const [selectedApp, setSelectedApp] = useState(null);
  const [activeTab, setActiveTab] = useState(0);
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuRow, setMenuRow] = useState(null);
  const [actionLoading, setActionLoading] = useState("");
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const loadApplications = useCallback(async () => {
    try {
      setLoading(true);
      const response = await getApplications();
      setApplications(extractList(response.data));
      setError("");
    } catch {
      setApplications([]);
      setError("Unable to load rental applications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const filtered = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    const nowDate = new Date();
    const filteredRows = applications.filter((application) => {
      if (statusFilter !== "all") {
        if (statusFilter === "screening") {
          if (!["under_review", "pending"].includes(application.status)) return false;
        } else if (statusFilter === "screened") {
          if (application.status !== "screened") return false;
        } else if (application.status !== statusFilter) {
          return false;
        }
      }
      if (kpiFilter === "pending_review") {
        if (!["submitted", "pending", "under_review"].includes(application.status)) return false;
      }
      if (kpiFilter === "this_month") {
        if (!application.created_at) return false;
        const created = new Date(application.created_at);
        if (
          created.getMonth() !== nowDate.getMonth() ||
          created.getFullYear() !== nowDate.getFullYear()
        ) {
          return false;
        }
      }
      if (!normalized) return true;

      const unit = getUnitMeta(application);
      const haystack = [
        getApplicantName(application),
        application.email,
        unit.propertyName,
        unit.unitNumber,
        unit.unitNumber ? `unit ${unit.unitNumber}` : null,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalized);
    });

    filteredRows.sort((a, b) => {
      return sortOrder === "asc"
        ? new Date(a.created_at || 0) - new Date(b.created_at || 0)
        : new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });

    return filteredRows;
  }, [applications, statusFilter, kpiFilter, sortOrder, search]);

  const kanbanColumns = useMemo(
    () => [
      {
        key: "submitted",
        label: "Submitted",
        color: "#ff9800",
        items: filtered.filter((application) => application.status === "submitted"),
      },
      {
        key: "screening",
        label: "Screening",
        color: "#7C5CFC",
        items: filtered.filter((application) => ["under_review", "pending"].includes(application.status)),
      },
      {
        key: "screened",
        label: "Reviewed",
        color: "#3b82f6",
        items: filtered.filter((application) => application.status === "screened"),
      },
      {
        key: "approved",
        label: "Approved",
        color: "#27ca40",
        items: filtered.filter((application) => application.status === "approved"),
      },
      {
        key: "denied",
        label: "Denied",
        color: "#ef4444",
        items: filtered.filter((application) => application.status === "denied"),
      },
    ],
    [filtered]
  );

  const now = new Date();
  const thisMonthCount = applications.filter((application) => {
    if (!application.created_at) return false;
    const created = new Date(application.created_at);
    return created.getMonth() === now.getMonth() && created.getFullYear() === now.getFullYear();
  }).length;

  const summaryStats = [
    {
      label: "Total Applications",
      value: applications.length,
      icon: <DescriptionIcon sx={{ fontSize: 18, color: "text.secondary" }} />,
      filter: "all",
    },
    {
      label: "Pending Review",
      value: applications.filter((application) => ["submitted", "pending", "under_review"].includes(application.status)).length,
      icon: <PendingActionsIcon sx={{ fontSize: 18, color: "text.secondary" }} />,
      color: "#ff9800",
      filter: "pending_review",
    },
    {
      label: "Approved",
      value: applications.filter((application) => application.status === "approved").length,
      icon: <CheckCircleIcon sx={{ fontSize: 18, color: "text.secondary" }} />,
      color: "#4caf50",
      filter: "approved",
    },
    {
      label: "Denied",
      value: applications.filter((application) => application.status === "denied").length,
      icon: <CancelIcon sx={{ fontSize: 18, color: "text.secondary" }} />,
      color: "#f44336",
      filter: "denied",
    },
    {
      label: "This Month",
      value: thisMonthCount,
      icon: <CalendarTodayIcon sx={{ fontSize: 18, color: "text.secondary" }} />,
      filter: "this_month",
    },
  ];

  const handleKPIClick = (filterValue) => {
    if (filterValue === "approved" || filterValue === "denied") {
      setStatusFilter(filterValue);
      setKpiFilter("all");
      return;
    }
    if (filterValue === "pending_review") {
      setStatusFilter("screening");
      setKpiFilter("all");
      return;
    }
    if (filterValue === "this_month") {
      setStatusFilter("all");
      setKpiFilter("this_month");
      return;
    }
    setStatusFilter("all");
    setKpiFilter("all");
  };

  const canTakeAction = (status) => ["submitted", "pending", "under_review"].includes(String(status));
  const canRunScreening = (status) => ["submitted", "pending"].includes(String(status));
  const canCreateLease = (status) => String(status) === "approved";

  const showSnackbar = (message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  };

  const closeSnackbar = () => {
    setSnackbar((prev) => ({ ...prev, open: false }));
  };

  const openDrawer = (application) => {
    setSelectedApp(application);
    setActiveTab(0);
  };

  const closeDrawer = () => {
    setSelectedApp(null);
  };

  const runAction = async (application, action, options) => {
    const { loadingKey, successMessage, closeOnSuccess = false } = options;
    if (!application?.id) return;

    try {
      setActionLoading(`${loadingKey}-${application.id}`);
      await action(application.id);
      await loadApplications();
      showSnackbar(successMessage);
      if (closeOnSuccess) {
        setSelectedApp(null);
      }
    } catch {
      showSnackbar("Unable to complete action.", "error");
    } finally {
      setActionLoading("");
    }
  };

  const handleApprove = (application) =>
    runAction(application, () => approveApplication(application.id), {
      loadingKey: "approve",
      successMessage: "Application approved",
      closeOnSuccess: true,
    });

  const handleDeny = (application) =>
    runAction(application, () => denyApplication(application.id), {
      loadingKey: "deny",
      successMessage: "Application denied",
      closeOnSuccess: true,
    });

  const handleScreening = (application) =>
    runAction(application, () => runApplicationScreening(application.id), {
      loadingKey: "screening",
      successMessage: "Screening initiated",
    });

  const handleCreateLease = (application) =>
    runAction(application, () => createLeaseFromApplication(application.id), {
      loadingKey: "lease",
      successMessage: "Lease created",
      closeOnSuccess: true,
    });

  const openMenu = (event, application) => {
    setMenuAnchor(event.currentTarget);
    setMenuRow(application);
  };

  const closeMenu = () => {
    setMenuAnchor(null);
    setMenuRow(null);
  };

  const buildResidenceList = (application) => {
    const list = [];
    const history = application.previous_addresses || application.residence_history;
    if (Array.isArray(history)) {
      history.forEach((entry) => {
        if (!entry) return;
        const entryTitle = entry.address || entry.unit || entry.title || "Residence entry";
        const entryDesc = [
          entry.unit && `Unit ${entry.unit}`,
          entry.dates || entry.date_range,
          entry.landlord,
          entry.reason_for_leaving,
        ]
          .filter(Boolean)
          .join(" · ");
        list.push({ title: entryTitle, description: entryDesc || "Residence details provided." });
      });
    }

    if (application.current_landlord || application.current_landlord_name) {
      list.push({
        title: "Current Landlord",
        description: [
          application.current_landlord_name || application.current_landlord,
          application.current_landlord_phone,
        ]
          .filter(Boolean)
          .join(" · "),
      });
    }

    if (application.reason_for_leaving) {
      list.push({
        title: "Reason for Leaving",
        description: application.reason_for_leaving,
      });
    }

    if (application.current_address || application.current_city || application.current_state || application.current_zip) {
      list.push({
        title: "Current Address",
        description: [
          application.current_address,
          application.current_city,
          application.current_state,
          application.current_zip,
        ]
          .filter(Boolean)
          .join(", "),
      });
    }

    return list;
  };

  const buildReferenceList = (application) => {
    const list = [];
    if (Array.isArray(application.references)) {
      application.references.forEach((reference, index) => {
        if (!reference) return;
        list.push({
          title: reference.name || reference.reference_name || `Reference ${index + 1}`,
          description: [reference.relationship || reference.reference_relationship, reference.phone || reference.reference_phone]
            .filter(Boolean)
            .join(" · "),
        });
      });
    } else if (application.reference_name || application.reference_phone || application.reference_relationship) {
      list.push({
        title: application.reference_name || "Reference",
        description: [application.reference_relationship, application.reference_phone].filter(Boolean).join(" · "),
      });
    }

    return list;
  };

  const personalRows = (application) => [
    { label: "Full Name", value: getApplicantName(application) },
    { label: "Email", value: application.email },
    { label: "Phone", value: application.phone || application.phone_number },
    { label: "Date of Birth", value: formatDate(application.date_of_birth) },
    {
      label: "Current Address",
      value: [
        application.current_address,
        application.current_city,
        application.current_state,
        application.current_zip,
      ]
        .filter(Boolean)
        .join(", "),
    },
  ];

  const employmentRows = (application) => [
    { label: "Employer Name", value: application.employer_name || application.employer },
    { label: "Job Title", value: application.job_title || application.position },
    { label: "Monthly Income", value: formatCurrency(application.monthly_income) },
    { label: "Annual Income", value: formatCurrency(application.annual_income) },
    { label: "Employment Length", value: application.employment_length || application.years_employed },
    { label: "Employer Phone", value: application.employer_phone },
  ];

  return (
    <Box sx={{ color: "text.primary", p: 1 }}>
      <PageHeader
        title="Applications"
        subtitle="Review rental applications, track status, and start approvals."
      />
      <KPIDashboard items={summaryStats.map((stat) => ({ ...stat, onClick: () => handleKPIClick(stat.filter) }))} />

      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 1.3 }}>
        <TextField
          size="small"
          placeholder="Search by name or unit..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon sx={{ color: "text.secondary", fontSize: 18 }} />
              </InputAdornment>
            ),
          }}
          sx={{ minWidth: 260 }}
        />

        <FormControl size="small" sx={{ minWidth: 180 }}>
          <Select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setKpiFilter("all");
            }}
          >
            <MenuItem value="all">All Statuses</MenuItem>
            <MenuItem value="submitted">Submitted</MenuItem>
            <MenuItem value="screening">Screening</MenuItem>
            <MenuItem value="screened">Reviewed</MenuItem>
            <MenuItem value="approved">Approved</MenuItem>
            <MenuItem value="denied">Denied</MenuItem>
            <MenuItem value="lease_created">Lease Created</MenuItem>
            <MenuItem value="withdrawn">Withdrawn</MenuItem>
          </Select>
        </FormControl>

          <FormControl size="small" sx={{ minWidth: 180 }}>
            <Select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}>
              <MenuItem value="desc">Newest first</MenuItem>
              <MenuItem value="asc">Oldest first</MenuItem>
            </Select>
          </FormControl>

          <Box
            sx={{
              ml: "auto",
              display: "flex",
              borderRadius: 2,
              overflow: "hidden",
              border: "1px solid",
              borderColor: (theme) =>
                theme.palette.mode === "dark" ? "rgba(255,255,255,0.1)" : "#e0e0e0",
            }}
          >
            {[{ value: "kanban", label: "BOARD" }, { value: "table", label: "TABLE" }].map((m) => (
              <Box
                key={m.value}
                onClick={() => setViewMode(m.value)}
                sx={{
                  px: 2,
                  py: 0.7,
                  fontSize: "0.72rem",
                  fontWeight: 650,
                  letterSpacing: "0.03em",
                  cursor: "pointer",
                  backgroundColor: viewMode === m.value ? "#7C5CFC" : "background.paper",
                  color: viewMode === m.value ? "#fff" : "text.secondary",
                  transition: "all 0.1s",
                  userSelect: "none",
                }}
              >
                {m.label}
              </Box>
            ))}
          </Box>
        </Box>

      {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}

      {viewMode === "table" ? (
        <TableContainer
          component={Paper}
          sx={{
            borderRadius: 2,
            border: "1px solid",
            borderColor: "divider",
            bgcolor: "background.paper",
          }}
      >
        <Table>
          <TableHead>
            <TableRow>
              <TableCell sx={tableHeaderSx}>Applicant</TableCell>
              <TableCell sx={tableHeaderSx}>Unit</TableCell>
              <TableCell sx={tableHeaderSx}>Applied</TableCell>
              <TableCell sx={tableHeaderSx}>Income</TableCell>
              <TableCell sx={tableHeaderSx}>Status</TableCell>
              <TableCell sx={tableHeaderSx}>Screening</TableCell>
              <TableCell sx={tableHeaderSx} align="right">Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} sx={{ borderBottom: "none", py: 8 }}>
                  <Box sx={{ display: "grid", placeItems: "center" }}>
                    <CircularProgress size={24} />
                  </Box>
                </TableCell>
              </TableRow>
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} sx={{ borderBottom: "none", py: 8 }}>
                  <EmptyState
                    icon={<DescriptionIcon />}
                    title="No applications yet"
                    description="Applications will appear here when tenants apply to your listings."
                    actionLabel="Open Listings"
                    onAction={() => navigate("/listings")}
                    minHeight={220}
                  />
                </TableCell>
              </TableRow>
            ) : null}

            {!loading &&
              filtered.map((application) => {
                const ratio = ratioMeta(application.monthly_income, getUnitMeta(application).rentAmount);
                const screeningStatus = getScreeningStatus(application);
                return (
                  <TableRow
                    key={application.id}
                    onClick={() => openDrawer(application)}
                    sx={{
                      cursor: "pointer",
                      "& td": {
                        borderBottom: "1px solid",
                        borderColor: "divider",
                        fontSize: 13,
                        color: "text.primary",
                      },
                      "&:hover": {
                        backgroundColor: (theme) =>
                          theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)",
                      },
                    }}
                  >
                    <TableCell>
                      <Typography sx={{ fontWeight: 600 }}>{getApplicantName(application)}</Typography>
                      <Typography sx={{ color: MUTED, fontSize: "0.75rem" }}>{application.email || "-"}</Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ color: "text.primary" }}>
                        {unitLabel(application)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography>{formatDate(application.created_at)}</Typography>
                      <Typography sx={{ color: MUTED, fontSize: "0.75rem" }}>{formatRelative(application.created_at)}</Typography>
                    </TableCell>
                    <TableCell>
                      <Typography sx={{ color: "text.primary" }}>{formatCurrency(application.monthly_income)}</Typography>
                      {ratio.value ? (
                        <Typography variant="caption" sx={{ color: ratio.color }}>{ratio.text}</Typography>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={titleCase(application.status)} sx={statusChipStyle(application.status)} />
                      {application.status === "approved" && application.lease_id ? (
                        <Chip
                          size="small"
                          label="Lease →"
                          variant="outlined"
                          onClick={(event) => {
                            event.stopPropagation();
                            navigate(`/leases/${application.lease_id}/edit`);
                          }}
                          sx={{
                            ml: 0.5,
                            fontSize: "0.65rem",
                            height: 20,
                            cursor: "pointer",
                            borderColor: "#7C5CFC",
                            color: "#7C5CFC",
                          }}
                        />
                      ) : null}
                      {application.screening_id ? (
                        <Chip
                          size="small"
                          label="Screening"
                          variant="outlined"
                          onClick={(event) => {
                            event.stopPropagation();
                            navigate(`/screenings/${application.screening_id}`);
                          }}
                          sx={{
                            ml: 0.5,
                            fontSize: "0.65rem",
                            height: 20,
                            cursor: "pointer",
                            borderColor: "divider",
                            color: "text.secondary",
                          }}
                        />
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {!screeningStatus.hasScreeningData ? (
                        <Typography sx={{ color: "text.disabled", fontSize: 12, fontStyle: "italic" }}>
                          —
                        </Typography>
                      ) : screeningStatus.isComplete ? (
                        <Chip
                          size="small"
                          label="Complete"
                          sx={{
                            height: 20,
                            fontSize: "0.65rem",
                            bgcolor: "rgba(39,202,64,0.12)",
                            color: "#27ca40",
                          }}
                        />
                      ) : (
                        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.3 }}>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                            <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: screeningStatus.creditDone ? "#27ca40" : "#ff9800" }} />
                            <Typography sx={{ fontSize: 11, color: "text.secondary" }}>Credit</Typography>
                          </Box>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                            <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: screeningStatus.backgroundDone ? "#27ca40" : "#ff9800" }} />
                            <Typography sx={{ fontSize: 11, color: "text.secondary" }}>Background</Typography>
                          </Box>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                            <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: screeningStatus.consentDone ? "#27ca40" : "#ff9800" }} />
                            <Typography sx={{ fontSize: 11, color: "text.secondary" }}>Consent</Typography>
                          </Box>
                        </Box>
                      )}
                    </TableCell>
                    <TableCell align="right" onClick={(event) => event.stopPropagation()}>
                      <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.4 }}>
                        <Tooltip title="Review">
                          <IconButton
                            size="small"
                            onClick={() => openDrawer(application)}
                            sx={{ color: "text.secondary" }}
                          >
                            <VisibilityIcon sx={{ fontSize: 16 }} />
                          </IconButton>
                        </Tooltip>
                        {canTakeAction(application.status) ? (
                          <>
                            <Tooltip title="Approve">
                              <IconButton
                                size="small"
                                onClick={() => handleApprove(application)}
                                disabled={actionLoading === `approve-${application.id}`}
                                sx={{ color: "#27ca40" }}
                              >
                                <CheckCircleIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Deny">
                              <IconButton
                                size="small"
                                onClick={() => handleDeny(application)}
                                disabled={actionLoading === `deny-${application.id}`}
                                sx={{ color: "#ef4444" }}
                              >
                                <CancelIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            </Tooltip>
                          </>
                        ) : null}
                        <Tooltip title="More">
                          <IconButton
                            size="small"
                            onClick={(event) => openMenu(event, application)}
                            sx={{ color: "text.secondary" }}
                          >
                            <MoreVertIcon sx={{ fontSize: 16 }} />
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
      ) : (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(5, 1fr)",
            gap: 1.5,
          }}
        >
          {loading ? (
            <Box
              sx={{
                gridColumn: "1 / -1",
                borderRadius: 2,
                border: "1px solid",
                borderColor: "divider",
                backgroundColor: "background.paper",
                minHeight: "calc(100vh - 280px)",
                display: "grid",
                placeItems: "center",
              }}
            >
              <CircularProgress size={24} />
            </Box>
          ) : (
            kanbanColumns.map((column) => {
              const hasItems = column.items.length > 0;

              return (
                <Box
                  key={column.key}
                  sx={{
                    backgroundColor: "background.paper",
                    border: "1px solid",
                    borderColor: (theme) =>
                      theme.palette.mode === "dark" ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.08)",
                    borderRadius: 2.5,
                    minHeight: 300,
                    maxHeight: "calc(100vh - 280px)",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <Box
                    sx={{
                      p: "9px 11px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      borderBottom: "2px solid",
                      borderBottomColor: hasItems ? `${column.color}28` : "divider",
                      background: hasItems
                        ? `linear-gradient(180deg, ${column.color}05 0%, transparent 100%)`
                        : "transparent",
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                      <Box
                        sx={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: column.color }}
                      />
                      <Typography sx={{ fontSize: "0.72rem", fontWeight: 700, color: "text.primary" }}>
                        {column.label}
                      </Typography>
                    </Box>
                    <Typography
                      sx={{
                        fontSize: "0.62rem",
                        fontWeight: 700,
                        color: hasItems ? column.color : "text.disabled",
                        backgroundColor: hasItems
                          ? `${column.color}10`
                          : (theme) =>
                              theme.palette.mode === "dark" ? "rgba(255,255,255,0.05)" : "#f3f4f6",
                        px: 0.9,
                        py: "1px",
                        borderRadius: 1.5,
                        minWidth: 16,
                        textAlign: "center",
                      }}
                    >
                      {column.items.length}
                    </Typography>
                  </Box>

                  <Box
                    sx={{
                      flex: 1,
                      overflowY: "auto",
                      p: 0.75,
                      display: "flex",
                      flexDirection: "column",
                      gap: 1,
                      borderTop: "1px solid",
                      borderColor: "divider",
                    }}
                  >
                    {column.items.map((application) => (
                      <KanbanCard key={application.id} application={application} onView={openDrawer} />
                    ))}
                    {column.items.length === 0 && (
                      <Box sx={{ py: 2, textAlign: "center", color: "text.secondary", fontSize: 11 }}>
                        No applications
                      </Box>
                    )}
                  </Box>
                </Box>
              );
            })
          )}
        </Box>
      )}

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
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
        <MenuItem
          onClick={() => {
            if (menuRow) handleScreening(menuRow);
            closeMenu();
          }}
          disabled={!menuRow || !canRunScreening(menuRow?.status)}
        >
          Run Screening
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (menuRow) openDrawer(menuRow);
            closeMenu();
          }}
        >
          View Detail
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (menuRow) handleCreateLease(menuRow);
            closeMenu();
          }}
          disabled={!menuRow || !canCreateLease(menuRow?.status)}
        >
          Create Lease
        </MenuItem>
        <MenuItem
          onClick={() => {
            window.alert("Message applicant feature coming soon.");
            closeMenu();
          }}
        >
          Message Applicant
        </MenuItem>
      </Menu>

      <Drawer
        anchor="right"
        open={Boolean(selectedApp)}
        onClose={closeDrawer}
        PaperProps={{
          sx: {
            width: { xs: "100%", md: "600px" },
            backgroundColor: "background.paper",
            p: 0,
          },
        }}
      >
        {selectedApp ? (
          <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
            <Box sx={{ p: 3, borderBottom: "1px solid", borderColor: "divider" }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 1 }}>
                <Box>
                  <Typography variant="h5" sx={{ fontWeight: 700 }}>{getApplicantName(selectedApp)}</Typography>
                  <Typography sx={{ mt: 0.5, color: MUTED }}>Applied for: {unitLabel(selectedApp)}</Typography>
                  <Typography sx={{ mt: 0.5, color: "text.secondary" }}>Submitted {formatDate(selectedApp.created_at)}</Typography>
                  <Chip
                    size="small"
                    label={titleCase(selectedApp.status)}
                    sx={{ mt: 1.2, ...statusChipStyle(selectedApp.status) }}
                  />
                </Box>
                <IconButton onClick={closeDrawer} sx={{ color: "text.secondary" }}>
                  <CloseIcon />
                </IconButton>
              </Box>

              {(() => {
                const ratio = ratioMeta(selectedApp.monthly_income, getUnitMeta(selectedApp).rentAmount);
                return (
                  <Box
                    sx={{
                      mt: 2,
                      p: 2,
                      borderRadius: 2,
                      backgroundColor: "background.paper",
                      border: "1px solid",
                      borderColor: "divider",
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gap: 1.5,
                    }}
                  >
                    <Box>
                      <Typography sx={{ color: MUTED, fontSize: 12 }}>Monthly Income</Typography>
                      <Typography sx={{ fontWeight: 700 }}>{formatCurrency(selectedApp.monthly_income)}</Typography>
                    </Box>
                    <Box>
                      <Typography sx={{ color: MUTED, fontSize: 12 }}>Income Ratio</Typography>
                      <Typography sx={{ fontWeight: 700, color: ratio.color }}>{ratio.value ? `${ratio.value.toFixed(1)}x` : "-"}</Typography>
                    </Box>
                    <Box>
                      <Typography sx={{ color: MUTED, fontSize: 12 }}>Credit Score</Typography>
                      <Typography sx={{ fontWeight: 700 }}>{selectedApp.credit_score || "-"}</Typography>
                    </Box>
                  </Box>
                );
              })()}
            </Box>

            <Box sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
              <Tabs
                value={activeTab}
                onChange={(event, next) => setActiveTab(next)}
                sx={{
                  px: 1,
                  "& .MuiTab-root": { textTransform: "none", color: "text.secondary" },
                  "& .Mui-selected": { color: "text.primary" },
                }}
              >
                <Tab label="Personal Info" />
                <Tab label="Residence History" />
                <Tab label="Employment" />
                <Tab label="References" />
              </Tabs>
            </Box>

            <Box sx={{ flex: 1, overflowY: "auto", p: 2 }}>
              <TabPanel value={activeTab} index={0}>
                <DetailGrid rows={personalRows(selectedApp)} />
              </TabPanel>
              <TabPanel value={activeTab} index={1}>
                {buildResidenceList(selectedApp).length ? (
                  <SubtleCardList title="residence history" items={buildResidenceList(selectedApp)} />
                ) : (
                  <Typography sx={{ color: MUTED }}>Residence history not available for this application.</Typography>
                )}
              </TabPanel>
              <TabPanel value={activeTab} index={2}>
                <DetailGrid rows={employmentRows(selectedApp)} />
              </TabPanel>
              <TabPanel value={activeTab} index={3}>
                {buildReferenceList(selectedApp).length ? (
                  <SubtleCardList title="references" items={buildReferenceList(selectedApp)} />
                ) : (
                  <Typography sx={{ color: MUTED }}>No references provided.</Typography>
                )}
              </TabPanel>
            </Box>

            <Box
              sx={{
                position: "sticky",
                bottom: 0,
                p: 2.2,
                borderTop: "1px solid",
                borderColor: "divider",
                display: "flex",
                gap: 1,
                flexWrap: "wrap",
                backgroundColor: "background.paper",
              }}
            >
              {canTakeAction(selectedApp.status) ? (
                <>
                  <Button
                    size="small"
                    variant="contained"
                    onClick={() => handleApprove(selectedApp)}
                    disabled={actionLoading === `approve-${selectedApp.id}`}
                    sx={{ backgroundColor: "#27ca40", textTransform: "none", "&:hover": { backgroundColor: "#22a13a" } }}
                  >
                    Approve
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => handleDeny(selectedApp)}
                    disabled={actionLoading === `deny-${selectedApp.id}`}
                    sx={{
                      color: "#ef4444",
                      borderColor: "rgba(239,68,68,0.4)",
                      textTransform: "none",
                      "&:hover": { borderColor: "rgba(239,68,68,0.7)" },
                    }}
                  >
                    Deny
                  </Button>
                </>
              ) : null}

              {canRunScreening(selectedApp.status) ? (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => handleScreening(selectedApp)}
                  disabled={actionLoading === `screening-${selectedApp.id}`}
                  sx={{ borderColor: "#7C5CFC", color: "#7C5CFC", textTransform: "none" }}
                >
                  Run Screening
                </Button>
              ) : null}

              {canCreateLease(selectedApp.status) ? (
                <Button
                  size="small"
                  variant="contained"
                  onClick={() => handleCreateLease(selectedApp)}
                  disabled={actionLoading === `lease-${selectedApp.id}`}
                  sx={{ backgroundColor: "#7C5CFC", textTransform: "none" }}
                >
                  Create Lease
                </Button>
              ) : null}
            </Box>
          </Box>
        ) : null}
      </Drawer>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={2500}
        onClose={closeSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert onClose={closeSnackbar} severity={snackbar.severity} sx={{ width: "100%" }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default Applications;





