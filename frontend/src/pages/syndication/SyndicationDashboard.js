import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Collapse,
  IconButton,
  MenuItem,
  Paper,
  Snackbar,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import CloseIcon from "@mui/icons-material/Close";
import SettingsIcon from "@mui/icons-material/Settings";
import SyncIcon from "@mui/icons-material/Sync";
import {
  createSyndication,
  extractList,
  getProperties,
  getSyndicationAnalytics,
  getSyndicationFeed,
  getSyndications,
  getUnit,
  syncSyndication,
  updateSyndication,
  updateUnit,
} from "../../services/api";
import PageHeader from "../../components/PageHeader";

const PLATFORM_OPTIONS = [
  { value: "zillow", label: "Zillow", color: "#006AFF" },
  { value: "apartments_com", label: "Apartments.com", color: "#8B5CF6" },
  { value: "realtor_com", label: "Realtor.com", color: "#D22B2B" },
  { value: "zumper", label: "Zumper", color: "#10B981" },
  { value: "facebook", label: "Facebook Marketplace", color: "#1877F2" },
  { value: "craigslist", label: "Craigslist", color: "#5A2D82" },
];

const PLATFORM_BY_VALUE = Object.fromEntries(
  PLATFORM_OPTIONS.map((platform) => [platform.value, platform])
);

const STATUS_OPTIONS = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "error", label: "Error" },
];

const STATUS_COLORS = {
  active: "#10b981",
  pending: "#f59e0b",
  error: "#ef4444",
  draft: "#6b7280",
  paused: "#6b7280",
  expired: "#6b7280",
};

const BRAND_BLACK = "#111118";
const TEXT_SECONDARY = "#4B4B5F";
const BORDER_COLOR = "#E2E2EA";
const MATRIX_LEFT_COLUMNS = {
  property: 300,
  listUnit: 92,
  bedBath: 86,
  rent: 90,
  vacancy: 94,
};
const MATRIX_CHANNEL_WIDTH = 110;
const ACTIVE_CHANNELS_STORAGE_KEY = "syndication_active_channels_v1";

function formatDateTime(value) {
  if (!value) return "Never";
  const valueDate = new Date(value);
  if (Number.isNaN(valueDate.getTime())) return "Never";
  return valueDate.toLocaleString();
}

function normalizeVacancyStatus(unit) {
  const raw = (unit?.vacancy_status || "").toString().trim().toLowerCase();
  if (!raw) {
    if (typeof unit?.is_available === "boolean") {
      return unit.is_available ? "Vacant" : "Occupied";
    }
    return "Unknown";
  }

  if (raw === "not listed" || raw === "not_listed") {
    if (typeof unit?.is_available === "boolean") {
      return unit.is_available ? "Vacant" : "Occupied";
    }
    return unit?.is_listed ? "Occupied" : "Unknown";
  }

  if (["vacant", "available"].includes(raw)) {
    return "Vacant";
  }

  if (raw === "occupied") {
    return "Occupied";
  }

  return raw;
}

function toSafeNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function toBoolValue(value) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (["true", "1", "yes", "on", "y"].includes(normalized)) return true;
    if (["false", "0", "no", "off", "n", ""].includes(normalized)) return false;
    return false;
  }
  return Boolean(value);
}

function clamp(value, min, max) {
  if (Number.isNaN(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function getCellTooltip(cell) {
  if (!cell) return "Inactive";
  if (cell.status === "error") return cell.error_message || "Error";
  if (cell.status === "pending") return "Pending";
  return cell.is_active ? "Active" : "Inactive";
}

function feedApiUrl() {
  const configuredBase =
    process.env.REACT_APP_API_URL || `${window.location.origin}/api/`;
  try {
    return new URL("syndication/feed/", configuredBase).toString();
  } catch (error) {
    return `${window.location.origin}/api/syndication/feed/`;
  }
}

function buildInstructions() {
  return [
    "Zillow: Submit your feed URL in Zillow Rental Manager and enable XML import.",
    "Apartments.com: Provide this feed URL via their partner feed onboarding flow.",
    "Realtor.com: Share the feed URL with your account representative.",
    "Zumper: Connect through the feed endpoint in your Zumper portal.",
    "Facebook Marketplace: Use feed ingestion or manual import flows.",
    "Craigslist: Use your XML feed and keep listing details synchronized.",
  ];
}

function mapPlatformColor(platform) {
  return PLATFORM_BY_VALUE[platform]?.color || "#6b7280";
}

function MatrixToggle({ checked, disabled, onChange, size = 16, activeColor = BRAND_BLACK }) {
  const trackWidth = 28;
  const trackHeight = 16;
  const thumbSize = 12;
  const thumbShift = checked ? trackWidth - thumbSize - 2 : 2;

  const handleClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!disabled) onChange(!checked);
  };

    return (
        <button
          type="button"
          onClick={handleClick}
          disabled={disabled}
          aria-pressed={checked}
          style={{
            width: trackWidth,
            height: trackHeight,
            borderRadius: 999,
            border: 0,
            padding: 0,
            margin: 0,
            position: "relative",
            cursor: disabled ? "default" : "pointer",
            background: checked ? activeColor : "rgba(148,163,184,0.3)",
            transition: "background 160ms ease",
            opacity: disabled ? 0.5 : 1,
            flexShrink: 0,
            outline: "none",
      }}
    >
      <span
        style={{
          position: "absolute",
          left: thumbShift,
          top: Math.max((trackHeight - thumbSize) / 2, 0),
          width: thumbSize,
          height: thumbSize,
          borderRadius: "50%",
          background: "#ffffff",
          transition: "left 160ms ease",
          boxShadow: "none",
        }}
      />
    </button>
  );
}

function InlineBar({ value, max, color = BRAND_BLACK, width = 72 }) {
  const safeValue = toSafeNumber(value);
  const safeMax = Math.max(1, toSafeNumber(max));
  const pct = clamp((safeValue / safeMax) * 100, 0, 100);

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <span
        style={{
          minWidth: 28,
          textAlign: "right",
          fontSize: 12,
          fontWeight: 600,
          color: "inherit",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {safeValue}
      </span>
      <span
        style={{
          width,
          height: 6,
          borderRadius: 999,
          background: "rgba(148,163,184,0.2)",
          display: "inline-block",
          overflow: "hidden",
          position: "relative",
        }}
      >
        <span
          style={{
            position: "absolute",
            inset: 0,
            width: `${pct}%`,
            background: color,
            borderRadius: 999,
            transition: "width 180ms ease",
          }}
        />
      </span>
    </span>
  );
}

function SyndicationDashboard() {
  const navigate = useNavigate();
  const theme = useTheme();

  const [loadingMatrix, setLoadingMatrix] = useState(false);
  const [loadingAnalytics, setLoadingAnalytics] = useState(true);
  const [tab, setTab] = useState(0);
  const [properties, setProperties] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [matrixPayload, setMatrixPayload] = useState({
    platforms: PLATFORM_OPTIONS.map(({ value }) => ({ value })),
    properties: [],
  });
  const [feedPreview, setFeedPreview] = useState([]);
  const [filters, setFilters] = useState({
    property: "",
    status: "all",
  });
  const [activeChannelValues, setActiveChannelValues] = useState(() => {
    try {
      if (typeof localStorage === "undefined") return [];
      const persisted = localStorage.getItem(ACTIVE_CHANNELS_STORAGE_KEY);
      if (!persisted) return [];
      const parsed = JSON.parse(persisted);
      if (!Array.isArray(parsed)) return [];
      return Array.from(new Set(parsed.filter((value) => PLATFORM_BY_VALUE[value])));
    } catch (error) {
      return [];
    }
  });
  const [pendingChannel, setPendingChannel] = useState("");
  const [loadingAction, setLoadingAction] = useState(false);
  const [isAddingChannel, setIsAddingChannel] = useState(false);
  const [feedSettingsOpen, setFeedSettingsOpen] = useState(false);
  const [analyticsSort, setAnalyticsSort] = useState({
    field: "property",
    direction: "asc",
  });
  const [snackbar, setSnackbar] = useState({
    open: false,
    severity: "success",
    message: "",
  });

  const apiFeedUrl = feedApiUrl();

  const showToast = useCallback((severity, message) => {
    setSnackbar({ open: true, severity, message });
  }, []);

  const loadProperties = useCallback(async () => {
    try {
      const response = await getProperties();
      setProperties(extractList(response.data));
    } catch (error) {
      setProperties([]);
      showToast("error", "Unable to load properties.");
    }
  }, [showToast]);

  const loadMatrix = useCallback(async () => {
    setLoadingMatrix(true);
    try {
      const params = {
        matrix: true,
        include_all_units: true,
      };
      if (filters.property) params.property_id = filters.property;
      if (filters.status && filters.status !== "all") params.status = filters.status;

      const response = await getSyndications(params);
      const payload = response.data || {};
      setMatrixPayload({
        platforms: Array.isArray(payload.platforms)
          ? payload.platforms
          : PLATFORM_OPTIONS.map(({ value, label }) => ({ value, label })),
        properties: Array.isArray(payload.properties) ? payload.properties : [],
      });
    } catch (error) {
      setMatrixPayload({ platforms: PLATFORM_OPTIONS, properties: [] });
      showToast("error", "Unable to load syndication matrix.");
    } finally {
      setLoadingMatrix(false);
    }
  }, [filters.property, filters.status, showToast]);

  const matrixPlatforms = useMemo(() => {
    const payloadPlatforms = Array.isArray(matrixPayload.platforms)
      ? matrixPayload.platforms
      : [];

    const mergedPlatforms = payloadPlatforms
      .filter((platform) => platform?.value)
      .map((platform) => ({ ...PLATFORM_BY_VALUE[platform.value], ...platform }))
      .filter(
        (platform, index, items) =>
          items.findIndex((entry) => entry.value === platform.value) === index
      );

    PLATFORM_OPTIONS.forEach((platform) => {
      if (!mergedPlatforms.some((entry) => entry.value === platform.value)) {
        mergedPlatforms.push(platform);
      }
    });

    return mergedPlatforms;
  }, [matrixPayload.platforms]);

  const activePlatforms = useMemo(() => {
    const selected = new Set(
      activeChannelValues.filter((value) => PLATFORM_BY_VALUE[value])
    );
    return matrixPlatforms.filter((platform) => selected.has(platform.value));
  }, [matrixPlatforms, activeChannelValues]);

  const availableChannels = useMemo(
    () => matrixPlatforms.filter((platform) => !activeChannelValues.includes(platform.value)),
    [matrixPlatforms, activeChannelValues]
  );

  const loadAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    try {
      const response = await getSyndicationAnalytics();
      setAnalytics(response.data || null);
    } catch (error) {
      setAnalytics(null);
      showToast("error", "Unable to load analytics.");
    } finally {
      setLoadingAnalytics(false);
    }
  }, [showToast]);

  const loadFeedPreview = useCallback(async () => {
    try {
      const response = await getSyndicationFeed({ format: "json" });
      setFeedPreview(extractList(response.data?.listings || []));
    } catch (error) {
      setFeedPreview([]);
    }
  }, []);

  useEffect(() => {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(
        ACTIVE_CHANNELS_STORAGE_KEY,
        JSON.stringify(activeChannelValues)
      );
    } catch (error) {
      // Ignore storage write failures.
    }
  }, [activeChannelValues]);

  useEffect(() => {
    loadProperties();
    loadFeedPreview();
  }, [loadProperties, loadFeedPreview]);

  useEffect(() => {
    loadMatrix();
    loadAnalytics();
  }, [loadMatrix, loadAnalytics]);

  const platformTotals = useMemo(() => {
    const totals = {};
    (activePlatforms || []).forEach((platform) => {
      totals[platform.value] = 0;
    });

    (matrixPayload.properties || []).forEach((property) => {
      (property.units || []).forEach((unit) => {
        (activePlatforms || []).forEach((platform) => {
          const state = unit.platforms?.[platform.value];
          if (state?.is_active && state.status !== "error") {
            totals[platform.value] = (totals[platform.value] || 0) + 1;
          }
        });
      });
    });

    return totals;
  }, [activePlatforms, matrixPayload.properties]);

  const platformLabelMap = useMemo(() => {
    const map = {};
    matrixPlatforms.forEach((platform) => {
      map[platform.value] =
        platform.label || PLATFORM_BY_VALUE[platform.value]?.label || platform.value;
    });
    return map;
  }, [matrixPlatforms]);

  const hasProperties = properties.length > 0;

  const handleCopyFeedUrl = async () => {
    try {
      await navigator.clipboard.writeText(apiFeedUrl);
      showToast("success", "Feed URL copied to clipboard.");
    } catch (error) {
      showToast("error", "Unable to copy feed URL.");
    }
  };

  const handleSyncAll = async () => {
    setLoadingAction(true);
    try {
      await syncSyndication({ include_inactive: false });
      await Promise.all([loadMatrix(), loadAnalytics(), loadFeedPreview()]);
      showToast("success", "Sync requested for active listings.");
    } catch (error) {
      showToast("error", "Unable to start sync.");
    } finally {
      setLoadingAction(false);
    }
  };

  const refreshAllData = useCallback(async () => {
    await Promise.all([loadMatrix(), loadAnalytics(), loadFeedPreview()]);
  }, [loadAnalytics, loadFeedPreview, loadMatrix]);

  const handleCellToggle = async (unit, platform) => {
    const state = unit.platforms?.[platform] || null;

    setLoadingAction(true);
    try {
      if (!state) {
        await createSyndication({
          unit_id: unit.unit_id,
          platform,
          is_active: true,
        });
        await refreshAllData();
        showToast("success", "Listing enabled.");
        return;
      }

      const nextActive = !state.is_active;
      await updateSyndication(state.listing_id, {
        is_active: nextActive,
      });
      await refreshAllData();
      showToast("success", `Listing is now ${nextActive ? "on" : "off"}.`);
    } catch (error) {
      showToast("error", "Unable to update listing state.");
    } finally {
      setLoadingAction(false);
    }
  };

  const handleUnitListingToggle = async (unit) => {
    setLoadingAction(true);
    try {
      const unitResponse = await getUnit(unit.unit_id);
      const unitPayload = unitResponse?.data || {};
      const isListed = toBoolValue(
        unit?.is_listed ??
          unit?.listed ??
          unit?.is_list ??
          unit?.is_active ??
          unitPayload?.is_listed ??
          unitPayload?.listed ??
          unitPayload?.is_list ??
          unitPayload?.is_active
      );
      const nextIsListed = !isListed;

      await updateUnit(unit.unit_id, {
        property:
          unitPayload?.property?.id ||
          unitPayload?.property ||
          unit.property_id ||
          unitPayload?.property_id,
        unit_number: unitPayload?.unit_number || unit.unit_number || "",
        bedrooms: toSafeNumber(unitPayload?.bedrooms ?? unit.bedrooms, 0),
        bathrooms: toSafeNumber(unitPayload?.bathrooms ?? unit.bathrooms, 0),
        square_feet: toSafeNumber(unitPayload?.square_feet ?? unit.square_feet, 0),
        rent_amount: toSafeNumber(unitPayload?.rent_amount ?? unit.rent_amount, 0),
        is_available:
          typeof unitPayload?.is_available === "boolean"
            ? unitPayload.is_available
            : Boolean(unit.is_available),
        is_listed: nextIsListed,
      });

      await refreshAllData();
      showToast("success", nextIsListed ? "Unit listed." : "Unit unlisted.");
    } catch (error) {
      showToast("error", "Unable to update listing status.");
    } finally {
      setLoadingAction(false);
    }
  };

  const analyticsRows = useMemo(() => {
    const rows = Array.isArray(analytics?.performance)
      ? analytics.performance.map((item) => ({
          ...item,
          property_label: item.property_name || "Unknown Property",
          unit_label: item.unit_number || "-",
        }))
      : [];

    const { field, direction } = analyticsSort;
    const copy = [...rows];

    copy.sort((a, b) => {
      const numericFields = ["views", "inquiries", "applications", "conversion_rate"];
      const isNumeric = numericFields.includes(field);
      const left = isNumeric
        ? toSafeNumber(a[field])
        : String(a[field] || "").toLowerCase();
      const right = isNumeric
        ? toSafeNumber(b[field])
        : String(b[field] || "").toLowerCase();

      if (isNumeric) {
        return direction === "asc" ? left - right : right - left;
      }
      if (left < right) return direction === "asc" ? -1 : 1;
      if (left > right) return direction === "asc" ? 1 : -1;
      return 0;
    });

    return copy;
  }, [analytics, analyticsSort]);

  const handleSortAnalytics = (field) => {
    setAnalyticsSort((current) => ({
      field,
      direction:
        current.field === field
          ? current.direction === "asc"
            ? "desc"
            : "asc"
          : "asc",
    }));
  };

  const performanceFieldLabel = {
    property: "Property",
    unit: "Unit",
    platform: "Channel",
    status: "Status",
    views: "Views",
    inquiries: "Inquiries",
    applications: "Applications",
    conversion_rate: "Conversion",
    last_synced: "Last Synced",
  };

  const matrixToggleActiveColor =
    theme.palette.mode === "dark" ? "#E8E8EC" : BRAND_BLACK;

  const renderStateCell = (state, unit, platformValue) => {
    const unitListed = toBoolValue(
      unit?.is_listed ??
        unit?.listed ??
        unit?.is_list ??
        unit?.is_active ??
        false
    );
    const tooltipLabel = getCellTooltip(state);
    return (
      <Tooltip title={tooltipLabel}>
        <span>
          <MatrixToggle
            checked={Boolean(state?.is_active)}
            disabled={loadingAction || !unitListed}
            onChange={() => handleCellToggle(unit, platformValue)}
            activeColor={matrixToggleActiveColor}
          />
        </span>
      </Tooltip>
    );
  };

  const matrixEmptyState = useMemo(() => {
    if (loadingMatrix) {
      return <Typography color="text.secondary">Loading syndication matrix...</Typography>;
    }

    if (!hasProperties || (matrixPayload.properties || []).length === 0) {
      return (
        <Alert severity="info">
          Add properties and units to start syndicating your listings.
        </Alert>
      );
    }

    if (activePlatforms.length === 0) {
      return (
        <Box sx={{ py: 6, textAlign: "center" }}>
          <Typography
            sx={{
              fontSize: "0.9rem",
              fontWeight: 600,
              color: "text.secondary",
              mb: 0.5,
            }}
          >
            No syndication channels configured
          </Typography>
          <Typography sx={{ fontSize: "0.78rem", color: "text.disabled" }}>
            Click "+ Channel" above to connect Zillow, Realtor.com, Craigslist, or other listing platforms.
          </Typography>
        </Box>
      );
    }

    return null;
  }, [loadingMatrix, hasProperties, matrixPayload.properties, activePlatforms.length]);

  const matrixLeftWidth =
    MATRIX_LEFT_COLUMNS.property +
    MATRIX_LEFT_COLUMNS.listUnit +
    MATRIX_LEFT_COLUMNS.bedBath +
    MATRIX_LEFT_COLUMNS.rent +
    MATRIX_LEFT_COLUMNS.vacancy;

  const matrixLeftTemplate = `${MATRIX_LEFT_COLUMNS.property}px ${MATRIX_LEFT_COLUMNS.listUnit}px ${MATRIX_LEFT_COLUMNS.bedBath}px ${MATRIX_LEFT_COLUMNS.rent}px ${MATRIX_LEFT_COLUMNS.vacancy}px`;

  const handleAddChannel = (nextChannel = pendingChannel) => {
    if (!nextChannel) {
      setIsAddingChannel(false);
      setPendingChannel("");
      return;
    }
    if (activeChannelValues.includes(nextChannel)) {
      setPendingChannel("");
      setIsAddingChannel(false);
      return;
    }
    setActiveChannelValues((current) => [...current, nextChannel]);
    setPendingChannel("");
    setIsAddingChannel(false);
    showToast("success", `${platformLabelMap[nextChannel] || nextChannel} channel added.`);
  };

  const matrixRows = (matrixPayload.properties || []).filter((property) =>
    Array.isArray(property.units) && property.units.length > 0
  );

  const renderMatrixTab = () => {
    const hasAnyUnits = matrixRows.some((property) =>
      Array.isArray(property.units) && property.units.length > 0
    );

    return (
      <Paper
        sx={{
          borderRadius: "8px",
          border: "1px solid rgba(148,163,184,0.12)",
          p: 0,
          display: "grid",
          gap: 0,
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            gap: "6px",
            alignItems: "center",
            px: 1.5,
            py: 0.25,
          }}
        >
          {(activePlatforms || []).map((platform) => {
            const count = toSafeNumber(platformTotals[platform.value]);
            return (
              <Box
                key={platform.value}
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  borderRadius: 20,
                  border: "1px solid",
                  borderColor: `${platform.color || "#64748b"}30`,
                  padding: "2px 8px 2px 8px",
                  gap: 0.4,
                  minHeight: 22,
                  backgroundColor: `${platform.color || "#64748b"}0D`,
                  color: platform.color,
                  fontSize: 11,
                  fontWeight: 500,
                }}
              >
                <Box
                  component="span"
                  sx={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    backgroundColor: platform.color,
                    opacity: 0.8,
                  }}
                />
                <Box component="span">{platform.label || platform.value}</Box>
                <Box
                  component="span"
                  sx={{
                    opacity: 0.6,
                    fontSize: 10,
                    fontWeight: 400,
                    marginLeft: 2,
                  }}
                >
                  {count} active
                </Box>
                <IconButton
                  size="small"
                  onClick={() =>
                    setActiveChannelValues((current) =>
                      current.filter((value) => value !== platform.value)
                    )
                  }
                  onMouseDown={(event) => event.stopPropagation()}
                  sx={{
                    p: 0,
                    color: platform.color,
                    opacity: 0.4,
                    ml: 0.5,
                    lineHeight: 1,
                    minWidth: 0,
                    "&:hover": {
                      opacity: 0.65,
                    },
                  }}
                  title={`Remove ${platform.label}`}
                >
                  <CloseIcon sx={{ fontSize: 13 }} />
                </IconButton>
              </Box>
            );
          })}

          {isAddingChannel ? (
            <TextField
              select
              size="small"
              open
              value={pendingChannel}
              onChange={(event) => {
                const next = event.target.value;
                handleAddChannel(next);
              }}
              onClose={() => {
                setIsAddingChannel(false);
                setPendingChannel("");
              }}
              onBlur={() => {
                setIsAddingChannel(false);
                setPendingChannel("");
              }}
              autoFocus
              sx={{
                minWidth: 156,
                height: 22,
                backgroundColor: theme.palette.background.paper,
                "& .MuiInputBase-root": {
                  height: 22,
                  minHeight: 22,
                  fontSize: 11,
                  padding: 0,
                },
                "& .MuiSelect-select": {
                  padding: "2px 8px",
                  fontSize: 11,
                  lineHeight: 1.2,
                },
                "& .MuiOutlinedInput-notchedOutline": {
                  borderColor: "rgba(148,163,184,0.3)",
                },
              }}
            >
              <MenuItem value="">Select channel</MenuItem>
              {availableChannels.map((platform) => (
                <MenuItem key={platform.value} value={platform.value}>
                  {platform.label || platform.value}
                </MenuItem>
              ))}
            </TextField>
          ) : (
            <Button
              variant="outlined"
              size="small"
              disabled={!availableChannels.length}
              onClick={() => {
                setPendingChannel("");
                setIsAddingChannel(true);
              }}
              sx={{
                fontSize: "0.78rem",
                fontWeight: 600,
                color: BRAND_BLACK,
                borderColor: BORDER_COLOR,
                borderRadius: "8px",
                textTransform: "none",
                "&:hover": {
                  borderColor: BRAND_BLACK,
                  bgcolor: "rgba(17, 17, 24, 0.04)",
                },
              }}
            >
              + Channel
            </Button>
          )}
        </Box>

        {matrixEmptyState || (
          <>
            <Box
              sx={{
                display: "flex",
                border: 0,
                borderColor: "divider",
                borderRadius: "8px",
                overflow: "hidden",
                minHeight: 360,
              }}
            >
              <Box
                sx={{
                  minWidth: matrixLeftWidth,
                  borderRight: "2px solid",
                  borderColor: "divider",
                }}
              >
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: matrixLeftTemplate,
                    alignItems: "center",
                    minHeight: 32,
                    height: 32,
                    borderBottom: 1,
                    borderColor: "divider",
                    px: 1.5,
                    backgroundColor: alpha(theme.palette.text.primary, 0.03),
                    fontSize: 9,
                    color: "text.secondary",
                    fontWeight: 600,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                  }}
                >
                  <Box>Property / Unit</Box>
                  <Box align="center">List</Box>
                  <Box align="center">Bd/Ba</Box>
                  <Box align="center">Rent</Box>
                  <Box align="center">Status</Box>
                </Box>

                {!hasAnyUnits ? (
                  <Box sx={{ p: 3, textAlign: "center", color: "text.secondary" }}>
                    No units available for current filters.
                  </Box>
                ) : null}

                {(matrixRows || []).map((property) => {
                  const propertyUnits = (property.units || []).filter((unit) => unit?.unit_id);
                  if (propertyUnits.length === 0) return null;
                  const unitCount = propertyUnits.length;
                  return (
                    <Box key={`left-${property.property_id || property.id}`}>
                      <Box
                        sx={{
                        display: "grid",
                        gridTemplateColumns: matrixLeftTemplate,
                        alignItems: "center",
                        minHeight: 36,
                        height: 36,
                        borderBottom: 1,
                        borderColor: "divider",
                        backgroundColor: alpha(theme.palette.text.primary, 0.04),
                        px: 1.5,
                        fontSize: 12,
                        color: "text.primary",
                        fontWeight: 600,
                      }}
                    >
                        <Box
                          sx={{
                            gridColumn: "1 / -1",
                            display: "flex",
                            alignItems: "center",
                            gap: 1,
                          }}
                        >
                           <Box
                             component="span"
                                sx={{
                                fontSize: 12,
                                fontWeight: 700,
                                color: "text.primary",
                              }}
                            >
                              {property.property_name || property.name || "Untitled Property"}
                            </Box>
                            <Box
                               component="span"
                               sx={{
                                 color: "#94a3b8",
                                 fontWeight: 400,
                                 fontSize: 10,
                                 marginLeft: 2,
                               }}
                             >
                               - {property.property_address || property.address || "No address"}
                            </Box>
                            <Box
                              component="span"
                              sx={{
                                marginLeft: "auto",
                                fontSize: 9,
                                color: "text.secondary",
                                padding: "1px 6px",
                                borderRadius: "3px",
                                backgroundColor: alpha(theme.palette.text.secondary, 0.08),
                              }}
                            >
                              {unitCount} units
                            </Box>
                        </Box>
                      </Box>

                      {propertyUnits.map((unit) => {
                        const isListed = toBoolValue(
                          unit?.is_listed ??
                            unit?.listed ??
                            unit?.is_list ??
                            unit?.is_active ??
                            false
                        );
                        const status = normalizeVacancyStatus(unit);
                        const isVacant = ["vacant", "available"].includes(
                          (status || "").toLowerCase()
                        );
                        const unitRowKey = `${property.property_id || property.id}-${unit.unit_id}`;
                        return (
                          <Box
                            key={unitRowKey}
                            sx={{
                              display: "grid",
                              gridTemplateColumns: matrixLeftTemplate,
                              alignItems: "center",
                              minHeight: 38,
                              height: 38,
                              borderBottom: 1,
                              borderColor: "divider",
                              opacity: isListed ? 1 : 0.5,
                              px: 1.5,
                              fontSize: 12,
                              gap: 0.4,
                            }}
                          >
                              <Box
                                sx={{
                                  fontSize: 12,
                                  fontWeight: 500,
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  paddingLeft: "32px",
                                }}
                            >
                              {unit.unit_number || unit.number || "-"}
                            </Box>
                            <Box align="center">
                              <MatrixToggle
                                checked={isListed}
                                onChange={() => handleUnitListingToggle(unit)}
                                disabled={loadingAction}
                              />
                            </Box>
                            <Box
                              align="center"
                              sx={{
                                color: "text.secondary",
                                fontSize: 11,
                                fontVariantNumeric: "tabular-nums",
                              }}
                            >
                              {toSafeNumber(unit.bedrooms)}/{toSafeNumber(unit.bathrooms)}
                            </Box>
                            <Box
                              align="right"
                              sx={{
                                color: "text.primary",
                                fontSize: 11,
                                fontWeight: 600,
                                fontVariantNumeric: "tabular-nums",
                              }}
                            >
                              {toSafeNumber(unit.rent_amount).toLocaleString("en-US", {
                                style: "currency",
                                currency: "USD",
                                maximumFractionDigits: 0,
                              })}
                            </Box>
                            <Box
                              align="center"
                              sx={{
                                padding: "1px 6px",
                                borderRadius: "3px",
                                width: "fit-content",
                                fontSize: 10,
                                color: isVacant
                                  ? theme.palette.success.main
                                  : theme.palette.text.secondary,
                                fontWeight: 600,
                                backgroundColor: isVacant
                                  ? alpha(theme.palette.success.main, 0.15)
                                  : alpha(theme.palette.text.secondary, 0.12),
                              }}
                            >
                              {status}
                            </Box>
                          </Box>
                        );
                      })}
                    </Box>
                  );
                })}
              </Box>

              <Box sx={{ overflowX: "auto", minWidth: 0, flex: 1 }}>
                <Box
                  sx={{
                    minWidth: Math.max(activePlatforms.length, 1) * MATRIX_CHANNEL_WIDTH,
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: `repeat(${activePlatforms.length}, ${MATRIX_CHANNEL_WIDTH}px)`,
                    height: 32,
                    borderBottom: 1,
                    borderColor: "divider",
                    backgroundColor: alpha(theme.palette.text.primary, 0.03),
                  }}
                >
                    {activePlatforms.map((platform) => (
                      <Box
                      key={`header-${platform.value}`}
                      sx={{
                           height: 32,
                           px: 1,
                           display: "flex",
                           flexDirection: "column",
                           alignItems: "center",
                           justifyContent: "center",
                           gap: 0.1,
                           textAlign: "center",
                         }}
                       >
                        <Box
                          component="span"
                          sx={{
                             fontWeight: 600,
                             color: platform.color,
                             fontSize: 10,
                             whiteSpace: "nowrap",
                             overflow: "hidden",
                             textOverflow: "ellipsis",
                          }}
                        >
                          {platform.label || platform.value}
                        </Box>
                        <Box
                          component="span"
                          sx={{ fontSize: 8, color: "text.secondary", lineHeight: 1.2 }}
                        >
                          {platformTotals[platform.value] || 0} active
                        </Box>
                      </Box>
                    ))}
                  </Box>

                  {(matrixRows || []).map((property) => {
                    const propertyUnits = (property.units || []).filter((unit) => unit?.unit_id);
                    if (propertyUnits.length === 0) return null;
                      return (
                       <Box key={`right-${property.property_id || property.id}`}>
                         <Box
                            sx={{
                              height: 36,
                              borderBottom: 1,
                              borderColor: "divider",
                            }}
                          />
                          {propertyUnits.map((unit) => {
                          const isListed = toBoolValue(
                            unit?.is_listed ??
                              unit?.listed ??
                              unit?.is_list ??
                              unit?.is_active ??
                              false
                          );
                          return (
                            <Box
                              key={`${property.property_id || property.id}-${unit.unit_id}`}
                              sx={{
                                display: "grid",
                                gridTemplateColumns: `repeat(${Math.max(
                                  activePlatforms.length,
                                  1
                                )}, ${MATRIX_CHANNEL_WIDTH}px)`,
                                height: 38,
                                borderBottom: 1,
                                borderColor: "divider",
                                  opacity: isListed ? 1 : 0.5,
                              }}
                            >
                              {activePlatforms.map((platform) => {
                                const state = unit.platforms?.[platform.value] || null;
                                return (
                                  <Box
                                    key={`${property.property_id || property.id}-${unit.unit_id}-${platform.value}`}
                                    sx={{
                                      display: "flex",
                                      justifyContent: "center",
                                      alignItems: "center",
                                    }}
                                  >
                                    {renderStateCell(state, unit, platform.value)}
                                  </Box>
                                );
                              })}
                            </Box>
                          );
                        })}
                      </Box>
                    );
                  })}
                </Box>
              </Box>
            </Box>
          </>
        )}
      </Paper>
    );
  };

  const analyticsBorder = `1px solid ${theme.palette.divider}`;
  const platformSummaryRows = useMemo(() => {
    const rows = Array.isArray(analytics?.by_platform) ? analytics.by_platform : [];
    return rows
      .map((row) => ({
        ...row,
        label:
          platformLabelMap[row.platform] ||
          PLATFORM_BY_VALUE[row.platform]?.label ||
          row.platform,
      }))
      .filter((row) => row.platform);
  }, [analytics, platformLabelMap]);

  const maxPerformanceMetric = useMemo(() => {
    const rows = Array.isArray(analytics?.performance)
      ? analytics.performance
      : [];
    const maxViews = Math.max(1, ...rows.map((row) => toSafeNumber(row.views)));
    const maxInquiries = Math.max(1, ...rows.map((row) => toSafeNumber(row.inquiries)));
    return { maxViews, maxInquiries };
  }, [analytics]);

  const renderAnalyticsTab = () => {
    return (
      <Paper sx={{ display: "grid", gap: 1.25, p: 2 }}>
        {loadingAnalytics ? (
          <Typography color="text.secondary">Loading analytics...</Typography>
        ) : !analytics ? (
          <Alert severity="info">No analytics available.</Alert>
        ) : (
          <>
            <Box
              sx={{
                display: "grid",
                gap: 1,
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(2, minmax(0, 1fr))",
                  lg: "repeat(4, minmax(0, 1fr))",
                },
              }}
            >
              {platformSummaryRows.map((platform) => {
                const activeCount = toSafeNumber(platform.active_listings);
                const totalViews = toSafeNumber(platform.views);
                return (
                  <Paper
                    key={platform.platform}
                    variant="outlined"
                    sx={{ p: 1.4, minHeight: 72 }}
                  >
                    <Typography
                      variant="caption"
                      sx={{ color: "text.secondary", display: "block" }}
                    >
                      {platform.label}
                    </Typography>
                    <Typography variant="subtitle1" sx={{ fontWeight: 600, mt: 0.5 }}>
                      {activeCount} active
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {totalViews.toLocaleString()} views
                    </Typography>
                  </Paper>
                );
              })}
            </Box>

            <Box sx={{ overflowX: "auto" }}>
              <Box
                component="table"
                sx={{
                  minWidth: 900,
                  width: "100%",
                  borderCollapse: "collapse",
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 1,
                  overflow: "hidden",
                  mt: 0.2,
                }}
              >
                <thead>
                  <tr style={{ background: alpha(theme.palette.text.primary, 0.05) }}>
                    {[
                      "property",
                      "unit",
                      "platform",
                      "status",
                      "views",
                      "inquiries",
                      "applications",
                      "conversion_rate",
                      "last_synced",
                    ].map((field) => (
                      <th
                        key={field}
                        onClick={() => handleSortAnalytics(field)}
                        style={{
                          textAlign: "left",
                          padding: "10px 12px",
                          fontSize: 11,
                          color: theme.palette.text.secondary,
                          fontWeight: 600,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          whiteSpace: "nowrap",
                          cursor: "pointer",
                          userSelect: "none",
                        }}
                      >
                        {performanceFieldLabel[field]}
                            <span style={{ opacity: 0.55, marginLeft: 4 }}>
                          {analyticsSort.field === field
                            ? analyticsSort.direction === "asc"
                              ? " ↑"
                              : " ↓"
                            : ""}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {analyticsRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ padding: 14, color: theme.palette.text.secondary }}>
                        No performance data yet.
                      </td>
                    </tr>
                  ) : (
                    analyticsRows.map((row) => {
                      const rowStatus = row.status || "draft";
                      return (
                        <tr
                          key={row.id}
                          onClick={() => {
                            if (row.property_id && row.unit_id) {
                              navigate(
                                `/properties/${row.property_id}/units/${row.unit_id}/edit`
                              );
                            }
                          }}
                          style={{
                            cursor:
                              row.property_id && row.unit_id ? "pointer" : "default",
                          }}
                        >
                          <td style={{ padding: "10px 12px", borderTop: analyticsBorder }}>
                            {row.property_label}
                          </td>
                          <td style={{ padding: "10px 12px", borderTop: analyticsBorder }}>
                            {row.unit_label}
                          </td>
                          <td style={{ padding: "10px 12px", borderTop: analyticsBorder }}>
                            <span
                              style={{
                                fontSize: 12,
                                padding: "2px 8px",
                                borderRadius: 4,
                                color: mapPlatformColor(row.platform),
                                backgroundColor: `${mapPlatformColor(row.platform)}1a`,
                                fontWeight: 600,
                                whiteSpace: "nowrap",
                              }}
                            >
                              {platformLabelMap[row.platform] || row.platform}
                            </span>
                          </td>
                          <td style={{ padding: "10px 12px", borderTop: analyticsBorder }}>
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 600,
                                color: STATUS_COLORS[rowStatus] || theme.palette.text.secondary,
                                backgroundColor: `${STATUS_COLORS[rowStatus] || "#6b7280"}1a`,
                                padding: "2px 8px",
                                borderRadius: 999,
                                whiteSpace: "nowrap",
                              }}
                            >
                              {rowStatus}
                            </span>
                          </td>
                          <td style={{ padding: "10px 12px", borderTop: analyticsBorder }}>
                          <InlineBar
                            value={row.views}
                            max={maxPerformanceMetric.maxViews}
                            width={72}
                            color={BRAND_BLACK}
                          />
                          </td>
                          <td style={{ padding: "10px 12px", borderTop: analyticsBorder }}>
                            <InlineBar
                              value={row.inquiries}
                              max={maxPerformanceMetric.maxInquiries}
                              width={72}
                              color="#0ea5e9"
                            />
                          </td>
                          <td
                            align="right"
                            style={{
                              padding: "10px 12px",
                              borderTop: analyticsBorder,
                              color: theme.palette.text.primary,
                              fontVariantNumeric: "tabular-nums",
                              textAlign: "right",
                            }}
                          >
                            {toSafeNumber(row.applications)}
                          </td>
                          <td
                            style={{
                              padding: "10px 12px",
                              borderTop: analyticsBorder,
                              color: theme.palette.text.secondary,
                              fontVariantNumeric: "tabular-nums",
                            }}
                          >
                            {toSafeNumber(row.conversion_rate).toFixed(2)}%
                          </td>
                          <td style={{ padding: "10px 12px", borderTop: analyticsBorder }}>
                            {formatDateTime(row.last_synced)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </Box>
            </Box>
          </>
        )}
      </Paper>
    );
  };

  return (
    <Box
      sx={{
        px: "20px",
        py: "16px",
        maxWidth: "1280px",
        mx: "auto",
        display: "grid",
        gap: 0,
      }}
    >
      <Box sx={{ mb: 2 }}>
        <PageHeader
          title="Syndication"
          subtitle="Distribute and monitor listings across channels."
          titleTypographyProps={{ sx: { fontSize: "1.25rem", fontWeight: 700 } }}
          subtitleTypographyProps={{
            sx: { fontSize: "0.85rem", color: "text.secondary" },
          }}
          actions={
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", ml: "auto" }}>
              <Button
                variant="outlined"
                size="small"
                onClick={handleCopyFeedUrl}
                startIcon={<ContentCopyIcon />}
                sx={{
                  fontSize: "11px",
                  padding: "5px 10px",
                  minHeight: "unset",
                  color: TEXT_SECONDARY,
                  borderColor: BORDER_COLOR,
                  "&:hover": {
                    borderColor: BRAND_BLACK,
                    bgcolor: "rgba(17, 17, 24, 0.04)",
                  },
                }}
              >
                Copy Feed URL
              </Button>
              <IconButton
                size="small"
                onClick={() => setFeedSettingsOpen((current) => !current)}
                title="Feed Settings"
                sx={{ width: 28, height: 28 }}
              >
                <SettingsIcon />
              </IconButton>
            </Box>
          }
        />
      </Box>
      <Box
        sx={{
          display: "flex",
          gap: "10px",
          alignItems: "center",
        }}
      >
        <Box
          sx={{
            display: "flex",
            gap: 0,
            borderBottom: 1,
            borderColor: "divider",
            mb: 2.5,
          }}
        >
          {[
            { label: "Matrix", value: 0 },
            { label: "Analytics", value: 1 },
          ].map((t) => (
            <Box
              key={t.value}
              onClick={() => setTab(t.value)}
                sx={{
                  px: 2.5,
                  py: 1.2,
                  cursor: "pointer",
                  borderBottom:
                    tab === t.value ? `2px solid ${BRAND_BLACK}` : "2px solid transparent",
                  mb: "-1px",
                  transition: "all 0.15s",
                  display: "flex",
                  alignItems: "center",
                  gap: 0.6,
              }}
            >
              <Typography
                sx={{
                  fontSize: "0.85rem",
                  fontWeight: tab === t.value ? 700 : 500,
                  color: tab === t.value ? BRAND_BLACK : "text.disabled",
                }}
              >
                {t.label}
              </Typography>
            </Box>
          ))}
        </Box>

          <TextField
            select
            size="small"
            displayEmpty
            value={filters.property || ""}
            renderValue={(selectedValue) => {
              if (!selectedValue) return "All Properties";
              const selected = (properties || []).find(
                (property) =>
                  String(property.id || property.property_id) === String(selectedValue)
              );
              return selected?.name || selected?.property_name || "All Properties";
            }}
            onChange={(event) =>
              setFilters((current) => ({ ...current, property: event.target.value }))
            }
            sx={{
              minWidth: 120,
              height: 30,
              maxHeight: 30,
              "& .MuiInputBase-root": {
                height: 30,
                minHeight: 30,
                fontSize: 11,
                padding: 0,
                borderRadius: "5px",
              },
              "& .MuiSelect-select": { padding: "4px 8px", minHeight: 0 },
              "& .MuiOutlinedInput-notchedOutline": {
                borderRadius: "5px",
              },
              "& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline": {
                borderColor: "#111118",
              },
              "& .MuiInputLabel-root.Mui-focused": {
                color: "#111118",
              },
            }}
          >
          <MenuItem value="">All Properties</MenuItem>
          {(properties || []).map((property) => (
            <MenuItem key={property.id || property.property_id} value={property.id || property.property_id}>
              {property.name || property.property_name}
            </MenuItem>
          ))}
        </TextField>

          <TextField
            select
            size="small"
            value={filters.status}
            onChange={(event) =>
              setFilters((current) => ({ ...current, status: event.target.value }))
            }
            sx={{
              minWidth: 120,
              height: 30,
              maxHeight: 30,
              borderRadius: "5px",
              "& .MuiInputBase-root": {
                height: 30,
                minHeight: 30,
              fontSize: 11,
              padding: 0,
            },
            "& .MuiSelect-select": { padding: "4px 8px", minHeight: 0 },
            "& .MuiOutlinedInput-notchedOutline": {
              borderRadius: "5px",
            },
              "& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline": {
                borderColor: "#111118",
              },
              "& .MuiInputLabel-root.Mui-focused": {
                color: "#111118",
              },
          }}
        >
          {STATUS_OPTIONS.map((status) => (
            <MenuItem key={status.value} value={status.value}>
              {status.label}
            </MenuItem>
          ))}
        </TextField>

          <Button
            variant="outlined"
            size="small"
            startIcon={<SyncIcon />}
            onClick={handleSyncAll}
            disabled={loadingAction}
            sx={{
              padding: "5px 12px",
              height: 30,
              minHeight: 30,
              maxHeight: 30,
              fontSize: 11,
              textTransform: "none",
              marginLeft: "auto",
              borderRadius: "6px",
              color: TEXT_SECONDARY,
              borderColor: BORDER_COLOR,
              "&:hover": {
                borderColor: BRAND_BLACK,
                bgcolor: "rgba(17, 17, 24, 0.04)",
              },
              "& .MuiSvgIcon-root": { color: "inherit" },
          }}
        >
          {loadingAction ? "Syncing..." : "Sync All"}
        </Button>
      </Box>

      <Collapse in={feedSettingsOpen} timeout="auto" unmountOnExit>
        <Paper sx={{ p: 2, display: "grid", gap: 2 }}>
          <Typography variant="subtitle1">Feed Settings</Typography>
          <TextField
            fullWidth
            size="small"
            label="Public Feed URL"
            value={apiFeedUrl}
            InputProps={{
              readOnly: true,
              endAdornment: (
                <IconButton size="small" onClick={handleCopyFeedUrl}>
                  <ContentCopyIcon fontSize="small" />
                </IconButton>
              ),
            }}
          />

          <Card variant="outlined">
            <CardContent sx={{ display: "grid", gap: 1 }}>
              <Typography variant="subtitle2">Submission Instructions</Typography>
              {buildInstructions().map((item) => (
                <Typography key={item} variant="body2">
                  {item}
                </Typography>
              ))}
            </CardContent>
          </Card>

          <Card variant="outlined">
            <CardContent>
              <Typography variant="subtitle2">Feed Preview (First 3 Listings)</Typography>
              {feedPreview.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No active feed items yet.
                </Typography>
              ) : (
                <Box
                  component="pre"
                  sx={{
                    m: 0,
                    p: 1.5,
                    borderRadius: 1,
                    bgcolor: "action.hover",
                    overflow: "auto",
                    fontSize: 12,
                  }}
                >
                  {JSON.stringify({ listings: feedPreview.slice(0, 3) }, null, 2)}
                </Box>
              )}
            </CardContent>
          </Card>
        </Paper>
      </Collapse>

      {tab === 0 && (
        <>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              px: 2,
              py: 1,
                mb: 2,
                borderRadius: "8px",
                bgcolor: "rgba(37, 99, 235, 0.04)",
                border: "1px solid rgba(37, 99, 235, 0.12)",
              }}
            >
              <Typography sx={{ fontSize: "0.72rem", color: "text.secondary" }}>
                <strong style={{ color: "#2563EB" }}>Beta:</strong>{" "}
                Syndication tracking is active. Direct publishing to listing platforms
              (Zillow, Realtor.com, etc.) will be available in a future update.
              Currently, use the <strong>Feed URL</strong> to share your listings.
            </Typography>
          </Box>
          {renderMatrixTab()}
        </>
      )}
      {tab === 1 && renderAnalyticsTab()}

      <Snackbar
        open={snackbar.open}
        autoHideDuration={2400}
        onClose={() => setSnackbar((current) => ({ ...current, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          severity={snackbar.severity}
          onClose={() => setSnackbar((current) => ({ ...current, open: false }))}
          variant="filled"
          sx={{ width: "100%" }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default SyndicationDashboard;
