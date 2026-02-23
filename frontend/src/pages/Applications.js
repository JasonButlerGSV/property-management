import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import CancelIcon from "@mui/icons-material/Cancel";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CloseIcon from "@mui/icons-material/Close";
import TimelineIcon from "@mui/icons-material/Timeline";
import DescriptionIcon from "@mui/icons-material/Description";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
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
  Avatar,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogTitle,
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
  getScreening,
  getApplications,
  getScreenings,
  runApplicationScreening,
  runScreening,
  updateApplication,
  sendScreeningConsent,
  updateScreening,
} from "../services/api";
import PageHeader from "../components/PageHeader";
import EmptyState from "../components/EmptyState";

const ACCENT = "#7C5CFC";
const MUTED = "text.secondary";
const SCREENING_TAB = 4;
const KPI_FILTER_AWAITING_CONSENT = "awaiting_consent";
const KPI_FILTER_SCREENING_COMPLETE = "screening_complete";

const normalizeValue = (value) => `${value || ""}`.toLowerCase();
const toNumericId = (value) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

const hasScreeningCoreData = (screening) => {
  if (!screening || typeof screening !== "object") return false;
  return Boolean(screening.id);
};

const getScreeningApplicationId = (screening) => {
  const direct = screening?.application || screening?.application_detail || screening?.rental_application;
  if (direct && typeof direct === "object") {
    return toNumericId(direct.id || direct.application_id || direct.application_detail_id);
  }
  return toNumericId(
    direct ||
      screening?.application_id ||
      screening?.rental_application_id ||
      screening?.rental_application?.id ||
      screening?.application?.id
  );
};

const scoreStyle = (score) => {
  if (score >= 750) {
    return { color: "#27ca40", label: "Excellent", bg: "rgba(39,202,64,0.15)" };
  }
  if (score >= 650) {
    return { color: "#f59e0b", label: "Good", bg: "rgba(245,158,11,0.15)" };
  }
  return { color: "#ef4444", label: "Fair", bg: "rgba(239,68,68,0.15)" };
};

const getConsentStatusMeta = (value) => {
  const normalized = normalizeValue(value);
  if (normalized === "pending" || normalized === "awaiting") {
    return { label: "Awaiting", bg: "rgba(245,158,11,0.15)", color: "#f59e0b" };
  }
  if (normalized === "consented") {
    return { label: "Consented", bg: "rgba(39,202,64,0.15)", color: "#27ca40" };
  }
  if (normalized === "declined" || normalized === "expired") {
    return { label: "Expired", bg: "rgba(239,68,68,0.15)", color: "#ef4444" };
  }
  return { label: "Unknown", bg: "rgba(156,163,175,0.15)", color: "#9ca3af" };
};

const getBackgroundMeta = (value) => {
  const normalized = normalizeValue(value);
  if (normalized === "clear") return { label: "Clear", color: "#27ca40", status: "clear" };
  if (normalized === "review_needed") return { label: "Review Needed", color: "#f59e0b", status: "review" };
  if (normalized === "flagged") return { label: "Flagged", color: "#ef4444", status: "flagged" };
  return { label: "-", color: "text.secondary", status: "pending" };
};

const getRecommendationMeta = (recommendation) => {
  const normalized = normalizeValue(recommendation);
  if (normalized === "approved") {
    return { label: "Approved", bg: "rgba(39,202,64,0.15)", color: "#27ca40" };
  }
  if (normalized === "conditional") {
    return { label: "Conditional", bg: "rgba(251,191,36,0.15)", color: "#fbbf24" };
  }
  if (normalized === "denied") {
    return { label: "Denied", bg: "rgba(239,68,68,0.15)", color: "#ef4444" };
  }
  return { label: "Pending", bg: "rgba(156,163,175,0.15)", color: "#9ca3af" };
};

const isScreeningConsentPending = (screening) => {
  const value = normalizeValue(screening?.consent_status);
  return value === "pending" || value === "awaiting";
};

const isScreeningComplete = (screening) => normalizeValue(screening?.status) === "completed";

const isScreeningConsented = (screening) => normalizeValue(screening?.consent_status) === "consented";

const isScreeningRecommendationFinal = (screening) => {
  const recommendation = normalizeValue(screening?.recommendation);
  return recommendation === "approved" || recommendation === "denied";
};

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

function getStatusDisplay(application) {
  const status = application?.status;

  if ((status === "approved" && application?.lease_id) || status === "lease_created") {
    return {
      label: "Lease Sent",
      sx: {
        backgroundColor: "rgba(124,92,252,0.16)",
        color: "#7C5CFC",
        fontWeight: 600,
        fontSize: "0.7rem",
        height: 22,
        textTransform: "capitalize",
      },
    };
  }

  const map = {
    submitted: { label: "New", sx: { backgroundColor: "rgba(158,158,158,0.16)", color: "#757575" } },
    pending: { label: "New", sx: { backgroundColor: "rgba(158,158,158,0.16)", color: "#757575" } },
    under_review: { label: "Screening", sx: { backgroundColor: "rgba(255,152,0,0.16)", color: "#ff9800" } },
    approved: { label: "Approved", sx: { backgroundColor: "rgba(76,175,80,0.16)", color: "#4caf50" } },
    denied: { label: "Denied", sx: { backgroundColor: "rgba(244,67,54,0.16)", color: "#f44336" } },
    lease_created: { label: "Lease Sent", sx: { backgroundColor: "rgba(124,92,252,0.16)", color: "#7C5CFC" } },
    withdrawn: { label: "Withdrawn", sx: { backgroundColor: "rgba(158,158,158,0.16)", color: "#9e9e9e" } },
  };

  const entry = map[status] || map.submitted;
  return {
    label: entry.label,
    sx: {
      ...entry.sx,
      fontWeight: 600,
      fontSize: "0.7rem",
      height: 22,
      textTransform: "capitalize",
    },
  };
}

function statusChipStyle(status) {
  return getStatusDisplay({ status }).sx;
}

const BOARD_COLUMNS = [
  { key: "new", label: "New", color: "#9e9e9e" },
  { key: "screening", label: "Screening", color: "#ff9800" },
  { key: "approved", label: "Approved", color: "#4caf50" },
  { key: "lease_sent", label: "Lease Sent", color: "#7C5CFC" },
  { key: "denied", label: "Denied", color: "#f44336" },
];

const BOARD_STATUS_BY_COLUMN = {
  new: "submitted",
  screening: "under_review",
  approved: "approved",
  denied: "denied",
};

function getColumnKey(application) {
  const status = application?.status;
  if (status === "submitted" || status === "pending") return "new";
  if (status === "under_review") return "screening";
  if (status === "lease_created") return "lease_sent";
  if (status === "approved") return application?.lease_id ? "lease_sent" : "approved";
  if (status === "denied") return "denied";
  if (status === "withdrawn") return "denied";
  return "new";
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

function getScreeningStatus(application, screening = application?.screening || {}) {
  const statusValue = application?.screening_status || screening?.status;
  const hasScreeningData = Boolean(
    application?.screening_id ||
      application?.screening ||
      application?.screening_status ||
      application?.credit_check_status ||
      application?.background_check_status ||
      application?.consent_status ||
      screening?.id ||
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

function KanbanCard({ application, onView, columnColor = "#cbd5e1", columnKey, onDragStart }) {
  const { propertyName, unitNumber, rentAmount } = getUnitMeta(application);
  const ratio = ratioMeta(application.monthly_income, rentAmount);

  return (
    <Box
      onClick={() => onView?.(application)}
      draggable
      onDragStart={(event) => {
        event.currentTarget.style.opacity = "0.5";
        if (onDragStart) onDragStart(event, application, columnKey);
      }}
      onDragEnd={(event) => {
        event.currentTarget.style.opacity = "1";
      }}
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
          backgroundColor: columnColor,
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
  const [screenings, setScreenings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [screeningError, setScreeningError] = useState("");
  const [screeningCache, setScreeningCache] = useState({});
  const [loadedScreeningTabId, setLoadedScreeningTabId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [kpiFilter, setKpiFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("desc");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState("kanban");
  const [selectedApp, setSelectedApp] = useState(null);
  const [selectedScreeningLoading, setSelectedScreeningLoading] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuRow, setMenuRow] = useState(null);
  const [actionLoading, setActionLoading] = useState("");
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const resolveLinkedScreening = useCallback(
    (application) => {
      if (!application) return null;

      const direct = application.screening;
      const directId =
        toNumericId(typeof direct === "object" ? direct?.id : direct) || toNumericId(application.screening_id);

      const cachedDirect = directId ? screeningCache[directId] : null;
      if (cachedDirect && hasScreeningCoreData(cachedDirect)) {
        return cachedDirect;
      }

      if (typeof direct === "object" && direct) {
        if (hasScreeningCoreData(direct)) {
          return direct;
        }
      }

      if (directId) {
        const listMatch = screenings.find((screening) => toNumericId(screening?.id) === directId);
        if (listMatch) return listMatch;
        return { id: directId };
      }

      const appId = toNumericId(application.id);
      if (!appId) return null;

      const fallback = screenings.find((screening) => getScreeningApplicationId(screening) === appId);
      if (fallback) {
        return screeningCache[toNumericId(fallback.id)] || fallback;
      }

      return null;

      return null;
    },
    [screeningCache, screenings]
  );

  const enrichApplicationWithScreening = useCallback(
    (application) => {
      if (!application) return application;
      const screening = resolveLinkedScreening(application);
      return screening ? { ...application, screening } : application;
    },
    [resolveLinkedScreening]
  );

  const getLinkedScreening = useCallback(
    (application) => {
      return enrichApplicationWithScreening(application)?.screening || null;
    },
    [enrichApplicationWithScreening]
  );

  const applicationsWithScreening = useMemo(
    () => applications.map((application) => enrichApplicationWithScreening(application)),
    [applications, enrichApplicationWithScreening]
  );
  const updateScreeningCache = useCallback((screeningRows) => {
    setScreeningCache((current) => {
      const next = { ...current };
      screeningRows.forEach((screening) => {
        const screeningId = toNumericId(screening?.id);
        if (screeningId) {
          next[screeningId] = screening;
        }
      });
      return next;
    });
  }, []);

  const upsertScreening = useCallback((screening) => {
    if (!screening || !screening.id) return;
    const screeningId = toNumericId(screening.id);
    if (!screeningId) return;

    setScreenings((current) => {
      const next = [...current];
      const index = next.findIndex((item) => toNumericId(item?.id) === screeningId);
      if (index === -1) {
        next.push(screening);
      } else {
        next[index] = screening;
      }
      return next;
    });

    setScreeningCache((current) => ({ ...current, [screeningId]: screening }));
  }, []);

  const loadApplications = useCallback(async () => {
    try {
      setLoading(true);
      setScreeningError("");
      const [applicationsResponse, screeningsResponse] = await Promise.all([
        getApplications(),
        getScreenings(),
      ]);
      const screeningRows = extractList(screeningsResponse?.data);
      const applicationRows = extractList(applicationsResponse?.data);
      setScreenings(screeningRows);
      updateScreeningCache(screeningRows);

      setApplications(applicationRows);
      setSelectedApp((current) => {
        if (!current?.id) return current;
        const refreshed = applicationRows.find(
          (application) => toNumericId(application.id) === toNumericId(current.id)
        );
        return refreshed || current;
      });
      setError("");
    } catch {
      setApplications([]);
      setScreenings([]);
      setError("Unable to load rental applications.");
      setScreeningError("Unable to load screening requests.");
    } finally {
      setLoading(false);
    }
  }, [updateScreeningCache]);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  useEffect(() => {
    if (!selectedApp || activeTab !== SCREENING_TAB) return;
    const selectedScreening = getLinkedScreening(selectedApp);
    const screeningId = toNumericId(selectedScreening?.id);
    if (!screeningId) return;
    if (selectedScreeningLoading) return;
    if (loadedScreeningTabId === screeningId) return;
    if (hasScreeningCoreData(selectedScreening) && selectedScreening?.report_data !== undefined) return;

    const loadScreeningDetail = async () => {
      try {
        setSelectedScreeningLoading(true);
        const response = await getScreening(screeningId);
        const fullScreening = response?.data || response;
        upsertScreening(fullScreening);
        setApplications((current) =>
          current.map((application) =>
            toNumericId(application.id) === toNumericId(selectedApp.id)
              ? enrichApplicationWithScreening({ ...application, screening: fullScreening })
              : application
          )
        );
        setSelectedApp((current) =>
          current && toNumericId(current.id) === toNumericId(selectedApp.id)
            ? enrichApplicationWithScreening({ ...current, screening: fullScreening })
            : current
        );
      } catch {
        setScreeningError("Unable to load screening details.");
      } finally {
        setSelectedScreeningLoading(false);
        setLoadedScreeningTabId(screeningId);
      }
    };

    loadScreeningDetail();
  }, [activeTab, enrichApplicationWithScreening, getLinkedScreening, loadedScreeningTabId, selectedApp, selectedScreeningLoading, upsertScreening]);

  const hasLinkedScreening = (application) => Boolean(toNumericId(getLinkedScreening(application)?.id));
  const isScreeningCompleteForApplication = (application) => {
    const screening = getLinkedScreening(application);
    return Boolean(screening?.credit_score && screening?.background_check);
  };
  const isConsentReceivedForApplication = (application) => {
    const screening = getLinkedScreening(application);
    return screening?.consent_status === "consented";
  };
  const canRunScreeningFromApplication = (application) => {
    const screening = getLinkedScreening(application);
    const status = normalizeValue(screening?.status);
    return (
      Boolean(screening?.id) &&
      isScreeningConsented(screening) &&
      status !== "completed" &&
      status !== "processing"
    );
  };
  const canResendConsent = (application) => {
    const screening = getLinkedScreening(application);
    return Boolean(screening?.id) && isScreeningConsentPending(screening);
  };
  const canApproveOrDenyScreening = (application) => {
    const screening = getLinkedScreening(application);
    return (
      Boolean(screening?.id) &&
      isScreeningComplete(screening) &&
      !isScreeningRecommendationFinal(screening)
    );
  };

  const filtered = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    const nowDate = new Date();
    const filteredRows = applicationsWithScreening.filter((application) => {
      if (statusFilter && statusFilter !== "all") {
        if (statusFilter === "approved") {
          if (!["approved", "lease_created"].includes(application.status)) return false;
        } else if (statusFilter === "submitted") {
          if (!["submitted", "pending"].includes(application.status)) return false;
        } else if (statusFilter === "screening") {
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
      if (kpiFilter === KPI_FILTER_AWAITING_CONSENT) {
        if (!isScreeningConsentPending(application.screening)) return false;
      }
      if (kpiFilter === KPI_FILTER_SCREENING_COMPLETE) {
        if (!isScreeningComplete(application.screening)) return false;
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
  }, [applicationsWithScreening, statusFilter, kpiFilter, sortOrder, search]);

  const filteredRows = filtered;

  const kanbanColumns = useMemo(
    () =>
      BOARD_COLUMNS.map((column) => ({
        ...column,
        items: filteredRows.filter((application) => getColumnKey(application) === column.key),
      })),
    [filteredRows]
  );

  const isStatusFilterActive = (filterValue) => {
    if (!filterValue || filterValue === "all") {
      return !statusFilter;
    }
    return statusFilter === filterValue;
  };

  const summaryStats = [
    {
      label: "Total Applications",
      value: applicationsWithScreening.length,
      icon: <DescriptionIcon sx={{ fontSize: 18, color: isStatusFilterActive("all") ? ACCENT : "text.secondary" }} />,
      color: isStatusFilterActive("all") ? ACCENT : "text.secondary",
      filter: "all",
      isActive: isStatusFilterActive("all"),
    },
    {
      label: "New",
      value: applicationsWithScreening.filter((application) =>
        ["submitted", "pending"].includes(application.status)
      ).length,
      icon: <DescriptionIcon sx={{ fontSize: 18, color: isStatusFilterActive("submitted") ? "#9e9e9e" : "text.secondary" }} />,
      color: isStatusFilterActive("submitted") ? "#9e9e9e" : "text.secondary",
      filter: "submitted",
      isActive: isStatusFilterActive("submitted"),
    },
    {
      label: "Screening",
      value: applicationsWithScreening.filter((application) => application.status === "under_review").length,
      icon: <SearchIcon sx={{ fontSize: 18, color: isStatusFilterActive("under_review") ? "#ff9800" : "text.secondary" }} />,
      color: isStatusFilterActive("under_review") ? "#ff9800" : "text.secondary",
      filter: "under_review",
      isActive: isStatusFilterActive("under_review"),
    },
    {
      label: "Approved",
      value: applicationsWithScreening.filter((application) =>
        ["approved", "lease_created"].includes(application.status)
      ).length,
      icon: <CheckCircleIcon sx={{ fontSize: 18, color: isStatusFilterActive("approved") ? "#4caf50" : "text.secondary" }} />,
      color: isStatusFilterActive("approved") ? "#4caf50" : "text.secondary",
      filter: "approved",
      isActive: isStatusFilterActive("approved"),
    },
    {
      label: "Denied",
      value: applicationsWithScreening.filter((application) => application.status === "denied").length,
      icon: <CancelIcon sx={{ fontSize: 18, color: isStatusFilterActive("denied") ? "#f44336" : "text.secondary" }} />,
      color: isStatusFilterActive("denied") ? "#f44336" : "text.secondary",
      filter: "denied",
      isActive: isStatusFilterActive("denied"),
    },
  ];

  const handleKPIClick = (filterValue) => {
    if (filterValue === "approved" || filterValue === "denied" || filterValue === "submitted" || filterValue === "under_review") {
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
      setStatusFilter("");
      setKpiFilter("this_month");
      return;
    }
    if (filterValue === KPI_FILTER_AWAITING_CONSENT) {
      setStatusFilter("");
      setKpiFilter(KPI_FILTER_AWAITING_CONSENT);
      return;
    }
    if (filterValue === KPI_FILTER_SCREENING_COMPLETE) {
      setStatusFilter("");
      setKpiFilter(KPI_FILTER_SCREENING_COMPLETE);
      return;
    }
    if (filterValue === "all") {
      setStatusFilter("");
      setKpiFilter("all");
      return;
    }
    setStatusFilter("");
    setKpiFilter("all");
  };

  const handleCardDragStart = (event, application, fromColumn) => {
    if (!event?.dataTransfer || !application?.id) return;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("applicationId", String(application.id));
    if (fromColumn) event.dataTransfer.setData("fromColumn", String(fromColumn));
  };

  const handleColumnDrop = async (applicationId, targetColumn) => {
    const newStatus = BOARD_STATUS_BY_COLUMN[targetColumn];
    const normalizedApplicationId = toNumericId(applicationId);
    if (!newStatus || !normalizedApplicationId) return;

    setApplications((previousApplications) =>
      previousApplications.map((application) =>
        String(application?.id) === String(applicationId)
          ? { ...application, status: newStatus }
          : application
      )
    );

    try {
      await updateApplication(normalizedApplicationId, { status: newStatus });
    } catch {
      await loadApplications();
      showSnackbar("Failed to move application", "error");
    }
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

  const openApplicationDialog = (application, tab = 0) => {
    setSelectedApp(application ? enrichApplicationWithScreening(application) : null);
    setActiveTab(tab);
    setLoadedScreeningTabId(null);
  };

  const closeApplicationDialog = () => {
    setSelectedApp(null);
    setLoadedScreeningTabId(null);
    setActiveTab(0);
  };

  const runActionById = async ({
    id,
    loadingKey,
    action,
    successMessage,
    closeOnSuccess = false,
  }) => {
    try {
      setActionLoading(`${loadingKey}-${id}`);
      await action(id);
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

  const handleRunScreeningFromScreening = (application) => {
    const screening = getLinkedScreening(application);
    if (!screening?.id) {
      showSnackbar("No linked screening found.", "error");
      return;
    }
    runActionById({
      id: screening.id,
      loadingKey: "screening-run",
      action: runScreening,
      successMessage: "Screening initiated",
    });
  };

  const handleResendConsent = (application) => {
    const screening = getLinkedScreening(application);
    if (!screening?.id) {
      showSnackbar("No linked screening found.", "error");
      return;
    }
    runActionById({
      id: screening.id,
      loadingKey: "screening-resend",
      action: sendScreeningConsent,
      successMessage: "Consent link resent",
    });
  };

  const handleApproveScreeningApplicant = (application) => {
    const screening = getLinkedScreening(application);
    if (!screening?.id) {
      showSnackbar("No linked screening found.", "error");
      return;
    }
    runActionById({
      id: screening.id,
      loadingKey: "screening-approve",
      action: async (id) => {
        await updateScreening(id, {
          recommendation: "approved",
          status: screening.status || "completed",
        });

        try {
          await updateApplication(toNumericId(application.id), {
            status: "approved",
          });
        } catch (err) {
          console.error("Failed to update application status:", err);
        }
      },
      successMessage: "Applicant approved",
      closeOnSuccess: true,
    });
  };

  const handleDenyScreeningApplicant = (application) => {
    const screening = getLinkedScreening(application);
    if (!screening?.id) {
      showSnackbar("No linked screening found.", "error");
      return;
    }
    runActionById({
      id: screening.id,
      loadingKey: "screening-deny",
      action: async (id) => {
        await updateScreening(id, {
          recommendation: "denied",
          status: screening.status || "completed",
        });

        try {
          await updateApplication(toNumericId(application.id), {
            status: "denied",
          });
        } catch (err) {
          console.error("Failed to update application status:", err);
        }
      },
      successMessage: "Applicant denied",
      closeOnSuccess: true,
    });
  };

  const handleCreateLease = (application) =>
    runAction(application, () => createLeaseFromApplication(application.id), {
      loadingKey: "lease",
      successMessage:
        "Lease created! Go to Leases to generate the document and send for signing.",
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

  const copyConsentLink = async (screening) => {
    if (!screening?.consent_token) return;
    const link = `${window.location.origin}/screening/consent/${screening.consent_token}`;
    try {
      await navigator.clipboard.writeText(link);
      showSnackbar("Consent link copied");
    } catch {
      showSnackbar("Unable to copy consent link.", "error");
    }
  };

  const renderScreeningReport = (application, loading = false) => {
    if (!application) return null;

    const screening = getLinkedScreening(application);
    if (!screening || !hasScreeningCoreData(screening)) {
      return (
        <Box sx={{ display: "grid", gap: 1 }}>
          <Typography sx={{ color: MUTED }}>No screening is linked to this application yet.</Typography>
          {canRunScreening(application.status) && !hasLinkedScreening(application) ? (
            <Button
              size="small"
              variant="contained"
              onClick={() => handleScreening(application)}
              disabled={actionLoading === `screening-${application.id}`}
              sx={{ alignSelf: "flex-start", backgroundColor: ACCENT, textTransform: "none" }}
            >
              Run Screening
            </Button>
          ) : null}
        </Box>
      );
    }

    const scoreValue = Number(screening.credit_score || 0);
    const scoreMeta = scoreValue
      ? scoreStyle(scoreValue)
      : { color: "text.secondary", label: "Pending", bg: "action.hover" };
    const backgroundMeta = getBackgroundMeta(screening.background_check);
    const recommendationMeta = getRecommendationMeta(screening.recommendation);
    const canRunScreeningAction = canRunScreeningFromApplication(application);
    const canResendConsentAction = canResendConsent(application);
    const canApproveOrDeny = canApproveOrDenyScreening(application);
    const timeline = [
      { label: "Screening requested", value: screening.created_at },
      { label: "Consent link sent", value: screening.updated_at },
      {
        label: "Consent received",
        value: screening.consent_status === "consented" ? screening.consent_date || screening.updated_at : null,
      },
      {
        label: "Screening initiated",
        value: ["processing", "completed"].includes(normalizeValue(screening.status))
          ? screening.run_started_at || screening.updated_at
          : null,
      },
      {
        label: "Results received",
        value: normalizeValue(screening.status) === "completed" ? screening.updated_at : null,
      },
    ];

    return (
      <Box sx={{ display: "grid", gap: 1.4 }}>
        {loading ? (
          <Box sx={{ display: "grid", placeItems: "center", py: 2 }}>
            <CircularProgress size={22} />
          </Box>
        ) : (
          <>
            <Box sx={{ display: "grid", gap: 1, gridTemplateColumns: "repeat(3, 1fr)" }}>
              <Card
                variant="outlined"
                sx={{
                  p: 1.5,
                  border: "1px solid",
                  borderColor: "divider",
                  backgroundColor: "background.paper",
                }}
              >
                <Typography sx={{ color: MUTED, fontSize: 11, mb: 0.6 }}>Credit Score</Typography>
                <Typography sx={{ color: scoreMeta.color, fontWeight: 700, fontSize: 23 }}>{screening.credit_score || "-"}</Typography>
                <Typography sx={{ color: scoreMeta.color, fontSize: 11, mt: 0.3 }}>{scoreMeta.label}</Typography>
              </Card>
              <Card
                variant="outlined"
                sx={{
                  p: 1.5,
                  border: "1px solid",
                  borderColor: "divider",
                  backgroundColor: "background.paper",
                }}
              >
                <Typography sx={{ color: MUTED, fontSize: 11, mb: 0.6 }}>Background</Typography>
                <Typography sx={{ color: backgroundMeta.color, fontWeight: 700, fontSize: 19 }}>
                  {backgroundMeta.label}
                </Typography>
              </Card>
              <Card
                variant="outlined"
                sx={{
                  p: 1.5,
                  border: "1px solid",
                  borderColor: "divider",
                  backgroundColor: "background.paper",
                }}
              >
                <Typography sx={{ color: MUTED, fontSize: 11, mb: 0.6 }}>Recommendation</Typography>
                <Chip
                  size="small"
                  label={recommendationMeta.label}
                  sx={{
                    bgcolor: recommendationMeta.bg,
                    color: recommendationMeta.color,
                    fontWeight: 600,
                  }}
                />
              </Card>
            </Box>

            <Paper
              sx={{
                p: 2,
                borderRadius: 2,
                border: "1px solid",
                borderColor: "divider",
                backgroundColor: "background.paper",
              }}
            >
              <Typography sx={{ color: MUTED, mb: 1 }}>Credit Report</Typography>
              <Box
                sx={{
                  display: "grid",
                  placeItems: "center",
                  height: 130,
                  borderRadius: 2,
                  border: "1px solid",
                  borderColor: "divider",
                  background: (theme) =>
                    screening?.credit_score
                      ? `conic-gradient(from 0deg, ${scoreStyle(screening.credit_score).color} 0deg, ${scoreStyle(screening.credit_score).color} ${(Number(screening.credit_score || 0) / 850) * 100}%, ${theme.palette.divider} ${(Number(screening.credit_score || 0) / 850) * 100}%, ${theme.palette.divider} 360deg)`
                      : theme.palette.mode === "dark"
                        ? "rgba(255,255,255,0.02)"
                        : "rgba(0,0,0,0.02)",
                }}
              >
                <Typography sx={{ fontWeight: 700, fontSize: 28, color: "text.primary" }}>
                  {screening.credit_score || "-"}
                </Typography>
              </Box>
              <Typography sx={{ mt: 1.2, color: MUTED }}>Poor | Fair | Good | Excellent</Typography>
              <Box sx={{ display: "flex", gap: 1.5, mt: 0.6, flexWrap: "wrap" }}>
                {[
                  { key: "Payment History" },
                  { key: "Credit Utilization" },
                  { key: "Account Age" },
                ].map((factor, i) => {
                  const detail = Array.isArray(screening?.report_data?.key_factors)
                    ? screening.report_data.key_factors[i]
                    : null;
                  return (
                    <Box key={factor.key} sx={{ flex: 1, minWidth: 120 }}>
                      <Typography sx={{ color: "text.secondary", fontSize: 11 }}>{factor.key}</Typography>
                      <Typography sx={{ color: "text.primary", fontWeight: 600 }}>{detail || "No details"}</Typography>
                    </Box>
                  );
                })}
              </Box>
            </Paper>

            <Paper
              sx={{
                p: 2,
                borderRadius: 2,
                border: "1px solid",
                borderColor: "divider",
                backgroundColor: "background.paper",
              }}
            >
              <Typography sx={{ color: MUTED, mb: 1 }}>Background Check</Typography>
              <Typography sx={{ mt: 0.7 }}>
                Criminal records: <Typography component="span" sx={{ color: screening?.report_data?.criminal_records?.length ? "#ef4444" : "#27ca40" }}>
                  {screening?.report_data?.criminal_records?.length ? "Review findings" : "No records found"}
                </Typography>
              </Typography>
              <Typography sx={{ mt: 0.8 }}>
                Eviction history: <Typography component="span" sx={{ color: screening?.eviction_history === "records_found" ? "#ef4444" : "#27ca40" }}>
                  {screening?.eviction_history === "records_found" ? "Records found" : "No evictions found"}
                </Typography>
              </Typography>
              <Typography sx={{ mt: 0.8 }}>
                Sex offender registry: <Typography component="span" sx={{ color: screening?.report_data?.sex_offender_clear === false ? "#ef4444" : "#27ca40" }}>
                  {screening?.report_data?.sex_offender_clear === false ? "Flagged" : "Clear"}
                </Typography>
              </Typography>
            </Paper>

            <Paper
              sx={{
                p: 2,
                borderRadius: 2,
                border: "1px solid",
                borderColor: "divider",
                backgroundColor: "background.paper",
              }}
            >
              <Typography sx={{ color: MUTED, mb: 1 }}>Consent & Timeline</Typography>
              {timeline.map((event, index, arr) => {
                const isLast = index === arr.length - 1;
                return (
                  <Box key={event.label} sx={{ display: "flex", alignItems: "flex-start", gap: 1.2, mb: isLast ? 0 : 1.2 }}>
                    <Box sx={{ position: "relative", display: "flex", justifyContent: "center", width: 12, mt: 0.4 }}>
                      <Avatar sx={{ width: 22, height: 22, bgcolor: "action.hover", color: "text.secondary" }}>
                        <TimelineIcon sx={{ fontSize: 14 }} />
                      </Avatar>
                      {!isLast ? <Box sx={{ width: 1.2, backgroundColor: "divider", mt: 0.4, flex: 1 }} /> : null}
                    </Box>
                    <Box>
                      <Typography sx={{ color: "text.primary", fontWeight: 600 }}>{event.label}</Typography>
                      <Typography sx={{ color: MUTED, fontSize: "0.75rem" }}>{event.value ? formatDate(event.value) : "Awaiting"}</Typography>
                    </Box>
                  </Box>
                );
              })}

              {screening?.consent_token ? (
                <Box sx={{ mt: 1.5, display: "flex", alignItems: "center", gap: 0.8 }}>
                  <Typography sx={{ color: MUTED, mb: 0.6, fontSize: 12 }}>Consent link</Typography>
                  <Button
                    size="small"
                    variant="outlined"
                    endIcon={<ContentCopyIcon />}
                    onClick={() => copyConsentLink(screening)}
                    sx={{ borderColor: "divider", color: "text.secondary", textTransform: "none" }}
                  >
                    Copy
                  </Button>
                </Box>
              ) : null}
            </Paper>

          </>
        )}
      </Box>
    );
  };

  return (
    <Box sx={{ maxWidth: 1320, mx: "auto", px: { xs: 2, md: 3 }, pt: 3, pb: 3, color: "text.primary" }}>
      <PageHeader
        title="Applications"
        subtitle="Review rental applications, track status, and start approvals."
      />
      <Box
        sx={{
          mb: 1.5,
          display: "grid",
          gap: 1,
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, minmax(0, 1fr))",
            lg: `repeat(${summaryStats.length}, minmax(0, 1fr))`,
          },
        }}
      >
        {summaryStats.map((stat) => (
          <Card
            key={stat.label}
            onClick={() => handleKPIClick(stat.filter)}
            sx={{
              minHeight: 48,
              height: 48,
              borderRadius: 1,
              px: 1.5,
              py: 1,
              bgcolor: "background.paper",
              border: "1px solid",
              borderWidth: stat.isActive ? 2 : 1,
              borderColor: stat.isActive ? "text.primary" : "divider",
              borderLeft: "3px solid",
              borderLeftColor: stat.color || "text.secondary",
              display: "flex",
              alignItems: "center",
              gap: 0.9,
              overflow: "hidden",
              cursor: "pointer",
              backgroundColor: stat.isActive ? "action.hover" : "background.paper",
              transition: "border-color 0.15s ease, transform 0.15s ease",
              "&:hover": {
                borderColor: stat.color || "primary.main",
                transform: "translateY(-1px)",
              },
            }}
          >
            <Box
              sx={{
                color: "text.secondary",
                width: 18,
                height: 18,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              {stat.icon}
            </Box>
            <Typography
              sx={{
                fontWeight: 700,
                color: stat.color || "text.primary",
                fontSize: "1.1rem",
                lineHeight: 1,
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              {stat.value}
            </Typography>
            <Typography
              sx={{
                color: "text.secondary",
                fontSize: "0.75rem",
                lineHeight: 1.2,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {stat.label}
            </Typography>
          </Card>
        ))}
      </Box>

      <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 1.5 }}>
        <TextField
          size="small"
          placeholder="Search by name or unit..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          inputProps={{ style: { fontSize: "0.8125rem" } }}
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
          displayEmpty
          renderValue={(value) => {
            if (!value) return "All Statuses";
            const labels = {
              submitted: "New",
              under_review: "Screening",
              approved: "Approved",
              lease_created: "Lease Sent",
              denied: "Denied",
            };
            return labels[value] || value;
          }}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setKpiFilter("all");
          }}
        >
            <MenuItem value="">All Statuses</MenuItem>
            <MenuItem value="submitted">New</MenuItem>
            <MenuItem value="under_review">Screening</MenuItem>
            <MenuItem value="approved">Approved</MenuItem>
            <MenuItem value="lease_created">Lease Sent</MenuItem>
            <MenuItem value="denied">Denied</MenuItem>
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
              ) : filteredRows.length === 0 ? (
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
                filteredRows.map((application) => {
                 const ratio = ratioMeta(application.monthly_income, getUnitMeta(application).rentAmount);
                 const screening = getLinkedScreening(application);
                 const screeningStatus = getScreeningStatus(application, screening);
                  const recommendationMeta = getRecommendationMeta(screening?.recommendation);
                  return (
                  <TableRow
                    key={application.id}
                    onClick={() => openApplicationDialog(application)}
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
                      {(() => {
                        const statusDisplay = getStatusDisplay(application);
                        return <Chip size="small" label={statusDisplay.label} sx={statusDisplay.sx} />;
                      })()}
                    </TableCell>

                  <TableCell
                    onClick={(event) => {
                      event.stopPropagation();
                      openApplicationDialog(application, SCREENING_TAB);
                    }}
                    sx={{ cursor: "pointer" }}
                  >
                    {!screeningStatus.hasScreeningData ? (
                     <Typography sx={{ color: "text.disabled", fontSize: 12 }}>—</Typography>
                    ) : screeningStatus.isComplete ? (
                      <Chip
                        size="small"
                        label="Complete"
                        sx={{
                          height: 22,
                          fontSize: "0.7rem",
                          fontWeight: 600,
                          bgcolor: "rgba(76,175,80,0.12)",
                          color: "#4caf50",
                        }}
                      />
                    ) : screeningStatus.consentDone ? (
                      <Chip
                        size="small"
                        label="Ready"
                        sx={{
                          height: 22,
                          fontSize: "0.7rem",
                          fontWeight: 600,
                          bgcolor: "rgba(124,92,252,0.12)",
                          color: "#7C5CFC",
                        }}
                      />
                    ) : (
                      <Chip
                        size="small"
                        label="Awaiting Consent"
                        sx={{
                          height: 22,
                          fontSize: "0.7rem",
                          fontWeight: 600,
                          bgcolor: "rgba(255,152,0,0.12)",
                          color: "#ff9800",
                        }}
                      />
                    )}
                    </TableCell>
                    <TableCell align="right" onClick={(event) => event.stopPropagation()}>
                      <Box sx={{ display: "inline-flex", alignItems: "center", gap: 0.4 }}>
                        {(() => {
                          const isSubmitted = application.status === "submitted";
                          const isApproved = application.status === "approved";
                          const hasLease = isApproved && Boolean(application.lease_id);
                          const hasLeaseSent = application.status === "lease_created";

                          return (
                            <>
                              <Tooltip title="Review">
                                <IconButton
                                  size="small"
                                  onClick={() => openApplicationDialog(application)}
                                  sx={{ color: "text.secondary" }}
                                >
                                  <VisibilityIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                              {isSubmitted ? (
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
                              {isApproved && !hasLease && (
                                <Tooltip title="Create Lease">
                                  <IconButton
                                    size="small"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleCreateLease(application);
                                    }}
                                    disabled={actionLoading === `lease-${application.id}`}
                                    sx={{ color: "#7C5CFC" }}
                                  >
                                    <DescriptionOutlinedIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              )}
                              {(hasLease || hasLeaseSent) ? (
                                <Tooltip title="View Lease">
                                  <IconButton
                                    size="small"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigate("/leases");
                                    }}
                                    sx={{ color: "#7C5CFC" }}
                                  >
                                    <DescriptionOutlinedIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              ) : null}
                            </>
                          );
                        })()}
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
                  onDragOver={(event) => {
                    if (column.key === "lease_sent") return;
                    event.preventDefault();
                    event.currentTarget.style.backgroundColor = "rgba(124,92,252,0.04)";
                  }}
                  onDragLeave={(event) => {
                    event.currentTarget.style.backgroundColor = "";
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    event.currentTarget.style.backgroundColor = "";
                    const applicationId = event.dataTransfer.getData("applicationId");
                    const fromColumn = event.dataTransfer.getData("fromColumn");
                    if (!applicationId || fromColumn === column.key) return;
                    if (!BOARD_STATUS_BY_COLUMN[column.key]) return;
                    handleColumnDrop(applicationId, column.key);
                  }}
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
                      <KanbanCard
                        key={application.id}
                        application={application}
                        onView={openApplicationDialog}
                        columnColor={column.color}
                        columnKey={column.key}
                        onDragStart={handleCardDragStart}
                      />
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
            if (menuRow) handleResendConsent(menuRow);
            closeMenu();
          }}
          disabled={!menuRow || !canResendConsent(menuRow)}
        >
          Resend Consent
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (menuRow) openApplicationDialog(menuRow, SCREENING_TAB);
            closeMenu();
          }}
          disabled={!menuRow}
        >
          View Screening Report
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (menuRow) openApplicationDialog(menuRow);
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

      <Dialog
        open={Boolean(selectedApp)}
        onClose={closeApplicationDialog}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            width: { xs: "100%", md: "600px" },
            backgroundColor: "background.paper",
            p: 0,
            overflow: "hidden",
          },
        }}
      >
        {selectedApp ? (
          <Box sx={{ display: "flex", flexDirection: "column", maxHeight: "85vh" }}>
            <DialogTitle sx={{ p: 3, pb: 2, borderBottom: "1px solid", borderColor: "divider" }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 1 }}>
                <Box>
                  <Typography variant="h5" sx={{ fontWeight: 700 }}>{getApplicantName(selectedApp)}</Typography>
                  <Typography sx={{ mt: 0.5, color: MUTED }}>Applied for: {unitLabel(selectedApp)}</Typography>
                  <Typography sx={{ mt: 0.5, color: "text.secondary" }}>Applied {formatDate(selectedApp.created_at)}</Typography>
                  {(() => {
                    const statusDisplay = getStatusDisplay(selectedApp);
                    return <Chip size="small" label={statusDisplay.label} sx={statusDisplay.sx} />;
                  })()}
                </Box>
                <IconButton onClick={closeApplicationDialog} sx={{ color: "text.secondary" }}>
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
                    <Typography sx={{ fontWeight: 700 }}>
                      {selectedApp.credit_score || getLinkedScreening(selectedApp)?.credit_score || "-"}
                    </Typography>
                    </Box>
                  </Box>
                );
              })()}
            </DialogTitle>

            {(() => {
              const screening = getLinkedScreening(selectedApp);
              const status = selectedApp.status;

              if (!screening || !screening.id) {
                if (status === "submitted" || status === "pending" || status === "under_review") {
                  return (
                    <Box
                      sx={{
                        mx: 3,
                        mb: 1,
                        p: 1.5,
                        borderRadius: 2,
                        bgcolor: "rgba(158,158,158,0.08)",
                        border: "1px solid rgba(158,158,158,0.2)",
                        display: "flex",
                        alignItems: "center",
                        gap: 1,
                      }}
                    >
                      <Typography sx={{ fontSize: 13, color: "text.secondary" }}>⚠️ No screening has been run for this applicant.</Typography>
                    </Box>
                  );
                }
                return null;
              }

              const isComplete = screening.credit_score && screening.background_check;
              const hasConsent = screening.consent_status === "consented";

              if (isComplete) {
                const recColor = {
                  approved: "#4caf50",
                  conditional: "#ff9800",
                  denied: "#f44336",
                }[normalizeValue(screening.recommendation)] || "#757575";

                return (
                  <Box
                    sx={{
                      mx: 3,
                      mb: 1,
                      p: 1.5,
                      borderRadius: 2,
                      bgcolor: "rgba(76,175,80,0.06)",
                      border: "1px solid rgba(76,175,80,0.2)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                      <Typography sx={{ fontSize: 13, fontWeight: 600 }}>Screening Complete</Typography>
                      <Chip
                        size="small"
                        label={`Score: ${screening.credit_score}`}
                        sx={{ height: 20, fontSize: "0.7rem", fontWeight: 600, bgcolor: "rgba(124,92,252,0.1)", color: "#7C5CFC" }}
                      />
                      <Chip
                        size="small"
                        label={`Background: ${screening.background_check}`}
                        sx={{ height: 20, fontSize: "0.7rem", fontWeight: 600, bgcolor: "rgba(76,175,80,0.1)", color: "#4caf50" }}
                      />
                      <Chip
                        size="small"
                        label={screening.recommendation || "Pending"}
                        sx={{ height: 20, fontSize: "0.7rem", fontWeight: 600, bgcolor: `${recColor}18`, color: recColor }}
                      />
                    </Box>
                  </Box>
                );
              }

              if (hasConsent) {
                return (
                  <Box
                    sx={{
                      mx: 3,
                      mb: 1,
                      p: 1.5,
                      borderRadius: 2,
                      bgcolor: "rgba(124,92,252,0.06)",
                      border: "1px solid rgba(124,92,252,0.2)",
                      display: "flex",
                      alignItems: "center",
                      gap: 1,
                    }}
                  >
                    <Typography sx={{ fontSize: 13, color: "#7C5CFC", fontWeight: 600 }}>
                      ✅ Tenant consent received — ready to run screening.
                    </Typography>
                  </Box>
                );
              }

              return (
                <Box
                  sx={{
                    mx: 3,
                    mb: 1,
                    p: 1.5,
                    borderRadius: 2,
                    bgcolor: "rgba(255,152,0,0.06)",
                    border: "1px solid rgba(255,152,0,0.2)",
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                  }}
                >
                   <Typography sx={{ fontSize: 13, color: "#ff9800", fontWeight: 600 }}>⏳ Awaiting tenant consent for screening.</Typography>
                 </Box>
              );
            })()}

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
                <Tab label="Screening" />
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
              <TabPanel value={activeTab} index={4}>
                {renderScreeningReport(selectedApp, selectedScreeningLoading)}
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
              {/* === FOOTER BUTTONS — ordered by workflow stage === */}

              {/* Stage: New — no screening yet */}
              {(selectedApp.status === "submitted" || selectedApp.status === "pending") && !hasLinkedScreening(selectedApp) && (
                <>
                  <Button
                    size="small"
                    variant="contained"
                    onClick={() => handleScreening(selectedApp)}
                    disabled={actionLoading === `screening-${selectedApp.id}`}
                    sx={{ backgroundColor: "#7C5CFC", textTransform: "none", "&:hover": { backgroundColor: "#6a4ee0" } }}
                  >
                    Run Screening
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => handleApprove(selectedApp)}
                    disabled={actionLoading === `approve-${selectedApp.id}`}
                    sx={{ color: "#4caf50", borderColor: "rgba(76,175,80,0.4)", textTransform: "none" }}
                  >
                    Approve
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => handleDeny(selectedApp)}
                    disabled={actionLoading === `deny-${selectedApp.id}`}
                    sx={{ color: "#ef4444", borderColor: "rgba(239,68,68,0.4)", textTransform: "none" }}
                  >
                    Deny
                  </Button>
                </>
              )}

              {/* Stage: Screening initiated, awaiting consent */}
              {selectedApp.status === "under_review" &&
                hasLinkedScreening(selectedApp) &&
                !isScreeningCompleteForApplication(selectedApp) &&
                !isConsentReceivedForApplication(selectedApp) && (
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => handleResendConsent(selectedApp)}
                    disabled={actionLoading === `screening-resend-${selectedApp.id}`}
                    sx={{ borderColor: "divider", color: "text.secondary", textTransform: "none" }}
                  >
                    Resend Consent
                  </Button>
                )}

              {/* Stage: Consent received, ready to run */}
              {selectedApp.status === "under_review" &&
                hasLinkedScreening(selectedApp) &&
                !isScreeningCompleteForApplication(selectedApp) &&
                isConsentReceivedForApplication(selectedApp) && (
                  <Button
                    size="small"
                    variant="contained"
                    onClick={() => handleRunScreeningFromScreening(selectedApp)}
                    disabled={actionLoading === `screening-run-${selectedApp.id}`}
                    sx={{ backgroundColor: "#7C5CFC", textTransform: "none" }}
                  >
                    Run Screening
                  </Button>
                )}

              {/* Stage: Screening complete — approve or deny */}
              {canApproveOrDenyScreening(selectedApp) && (
                <>
                  <Button
                    size="small"
                    variant="contained"
                    onClick={() => handleApproveScreeningApplicant(selectedApp)}
                    disabled={actionLoading === `screening-approve-${selectedApp.id}`}
                    sx={{ backgroundColor: "#27ca40", textTransform: "none", "&:hover": { backgroundColor: "#22a13a" } }}
                  >
                    Approve Applicant
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={() => handleDenyScreeningApplicant(selectedApp)}
                    disabled={actionLoading === `screening-deny-${selectedApp.id}`}
                    sx={{ color: "#ef4444", borderColor: "rgba(239,68,68,0.45)", textTransform: "none" }}
                  >
                    Deny Applicant
                  </Button>
                </>
              )}

               {/* Stage: Approved — create lease */}
              {selectedApp.status === "approved" && !selectedApp.lease_id && (
                <Button
                  size="small"
                  variant="contained"
                  onClick={() => handleCreateLease(selectedApp)}
                  disabled={actionLoading === `lease-${selectedApp.id}`}
                  sx={{ backgroundColor: "#7C5CFC", textTransform: "none" }}
                >
                  Create Lease
                </Button>
              )}

              {/* Stage: Lease created — view lease */}
              {selectedApp.status === "approved" && selectedApp.lease_id && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    setSelectedApp(null);
                    navigate("/leases");
                  }}
                  sx={{ borderColor: "#7C5CFC", color: "#7C5CFC", textTransform: "none" }}
                >
                   View Lease →
                </Button>
              )}
            </Box>
          </Box>
        ) : null}
      </Dialog>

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
