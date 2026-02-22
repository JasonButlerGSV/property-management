
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Collapse,
  Chip,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Snackbar,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  ListItemText,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import CloseIcon from "@mui/icons-material/Close";
import SettingsIcon from "@mui/icons-material/Settings";
import SyncIcon from "@mui/icons-material/Sync";
import {
  bulkUpdateSyndication,
  createSyndication,
  extractList,
  getUnit,
  getProperties,
  getSyndicationAnalytics,
  getSyndicationFeed,
  getSyndications,
  updateUnit,
  syncSyndication,
  updateSyndication,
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

const ACCENT = "#7C5CFC";
const MATRIX_LEFT_COLUMNS = {
  property: 300,
  listUnit: 104,
  bedBath: 94,
  rent: 96,
  vacancy: 96,
};
const ACTIVE_CHANNELS_STORAGE_KEY = "syndication_active_channels_v1";

function formatDateTime(value) {
  if (!value) return "Never";
  const valueDate = new Date(value);
  if (Number.isNaN(valueDate.getTime())) return "Never";
  return valueDate.toLocaleString();
}

function normalizeVacancyStatus(unit) {
  const raw = (unit?.vacancy_status || "").toString().trim();
  if (!raw) {
    if (typeof unit?.is_available === "boolean") {
      return unit.is_available ? "Vacant" : "Occupied";
    }
    return "Unknown";
  }

  const lower = raw.toLowerCase();
  if (lower === "not listed" || lower === "not_listed") {
    if (typeof unit?.is_available === "boolean") {
      return unit.is_available ? "Vacant" : "Occupied";
    }
    return unit?.is_listed ? "Occupied" : "Unknown";
  }

  if (["vacant", "available"].includes(lower)) {
    return "Vacant";
  }

  if (["occupied"].includes(lower)) {
    return "Occupied";
  }

  return raw;
}

function toSafeNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clamp(value, min, max) {
  if (Number.isNaN(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function getCellTooltip(cell) {
  if (!cell) {
    return "Inactive";
  }

  if (cell.status === "error") {
    return cell.error_message || "Error";
  }

  if (cell.status === "pending") {
    return "Pending";
  }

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

function SyndicationDashboard() {
  const navigate = useNavigate();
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
        properties: Array.isArray(payload.properties)
          ? payload.properties
          : [],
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
      .map((platform) => ({
        ...PLATFORM_BY_VALUE[platform.value],
        ...platform,
      }))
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

  const availableChannels = useMemo(() => {
    return matrixPlatforms.filter(
      (platform) => !activeChannelValues.includes(platform.value)
    );
  }, [matrixPlatforms, activeChannelValues]);

  const stickyOffsets = {
    property: 0,
    listUnit: MATRIX_LEFT_COLUMNS.property,
    bedBath: MATRIX_LEFT_COLUMNS.property + MATRIX_LEFT_COLUMNS.listUnit,
    rent:
      MATRIX_LEFT_COLUMNS.property +
      MATRIX_LEFT_COLUMNS.listUnit +
      MATRIX_LEFT_COLUMNS.bedBath,
    vacancy:
      MATRIX_LEFT_COLUMNS.property +
      MATRIX_LEFT_COLUMNS.listUnit +
      MATRIX_LEFT_COLUMNS.bedBath +
      MATRIX_LEFT_COLUMNS.rent,
  };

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
      // Ignore storage write failures in non-persistent environments.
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

    matrixPayload.properties.forEach((property) => {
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
      map[platform.value] = platform.label || PLATFORM_BY_VALUE[platform.value]?.label || platform.value;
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
      await syncSyndication({
        include_inactive: false,
      });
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
      const nextIsListed = !Boolean(unit.is_listed);
      const safeNumber = (value, fallback = 0) => {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : fallback;
      };

      await updateUnit(unit.unit_id, {
        property:
          unitPayload?.property?.id ||
          unitPayload?.property ||
          unit.property_id ||
          unitPayload?.property_id,
        unit_number: unitPayload?.unit_number || unit.unit_number || "",
        bedrooms: safeNumber(unitPayload?.bedrooms ?? unit.bedrooms, 0),
        bathrooms: safeNumber(unitPayload?.bathrooms ?? unit.bathrooms, 0),
        square_feet: safeNumber(unitPayload?.square_feet ?? unit.square_feet, 0),
        rent_amount: safeNumber(unitPayload?.rent_amount ?? unit.rent_amount, 0),
        is_available:
          typeof unitPayload?.is_available === "boolean"
            ? unitPayload.is_available
            : Boolean(unit.is_available),
        is_listed: nextIsListed,
      });
      await refreshAllData();
      showToast(
        "success",
        nextIsListed ? "Unit listed." : "Unit unlisted."
      );
    } catch (error) {
      showToast("error", "Unable to update listing status.");
    } finally {
      setLoadingAction(false);
    }
  };

  const computePropertyState = useCallback((property) => {
    let totalCells = 0;
    let activeCells = 0;

    (property.units || []).forEach((unit) => {
      activePlatforms.forEach((platform) => {
        const state = unit.platforms?.[platform.value];
        totalCells += 1;
        if (state?.is_active) {
          activeCells += 1;
        }
      });
    });

    return {
      totalCells,
      activeCells,
      allOn: totalCells > 0 && activeCells === totalCells,
      someOn: activeCells > 0,
    };
  }, [activePlatforms]);

  const handlePropertyToggleAll = async (property, targetState) => {
    const payload = [];

    (property.units || []).forEach((unit) => {
      activePlatforms.forEach((platform) => {
        const state = unit.platforms?.[platform.value];
        if (state || targetState) {
          payload.push({
            unit_id: unit.unit_id,
            platform: platform.value,
            is_active: targetState,
          });
        }
      });
    });

    if (payload.length === 0) {
      showToast("info", "No eligible unit/platform pairs found.");
      return;
    }

    setLoadingAction(true);
    try {
      const response = await bulkUpdateSyndication(payload);
      await refreshAllData();
      showToast(
        "success",
        `${response.data?.updated || 0} listing state${
          (response.data?.updated || 0) === 1 ? "" : "s"
        } updated.`
      );
    } catch (error) {
      showToast("error", "Unable to update property listings.");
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
      const isNumeric = [
        "views",
        "inquiries",
        "applications",
        "conversion_rate",
      ].includes(field);
      const left = isNumeric ? toSafeNumber(a[field]) : String(a[field] || "").toLowerCase();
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
    platform: "Platform",
    status: "Status",
    views: "Views",
    inquiries: "Inquiries",
    applications: "Applications",
    conversion_rate: "Conversion Rate",
    last_synced: "Last Synced",
  };

  const renderStateCell = (state, unit, platformValue) => {
    const tooltipLabel = getCellTooltip(state);

  return (
    <Tooltip title={tooltipLabel}>
      <span>
        <Switch
          size="small"
          checked={Boolean(state?.is_active)}
          disabled={loadingAction}
          onChange={() => handleCellToggle(unit, platformValue)}
          sx={{
            p: 0.25,
            "& .MuiSwitch-switchBase": {
              color: "rgba(148, 163, 184, 0.6)",
            },
            "& .MuiSwitch-thumb": {
              boxShadow: "none",
            },
            "& .MuiSwitch-switchBase.Mui-checked": {
              color: ACCENT,
            },
            "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
              backgroundColor: ACCENT,
            },
            "& .MuiSwitch-track": {
              opacity: 1,
            },
          }}
        />
      </span>
    </Tooltip>
  );
};

  const matrixEmptyState = useMemo(() => {
    if (loadingMatrix) {
      return <Typography color="text.secondary">Loading syndication matrix...</Typography>;
    }

    if (!hasProperties) {
      return (
        <Alert severity="info">
          Add properties and units to start syndicating your listings.
        </Alert>
      );
    }

    return null;
  }, [loadingMatrix, hasProperties]);

  const renderMatrixTab = () => {
    const visiblePlatformCount = activePlatforms.length;
    const activeChannelsView = (
      <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap" }}>
        {activePlatforms.map((platform) => (
          <Chip
            key={platform.value}
            size="small"
            label={platform.label || platform.value}
            onDelete={() =>
              setActiveChannelValues((current) =>
                current.filter((value) => value !== platform.value)
              )
            }
            deleteIcon={<CloseIcon />}
            sx={{
              backgroundColor: `${mapPlatformColor(platform.value)}22`,
              color: mapPlatformColor(platform.value),
            }}
          />
        ))}
      </Box>
    );

    return (
      <Paper
        sx={{
          p: 2,
          borderRadius: 2,
          display: "grid",
          gap: 2,
          backgroundColor: "transparent",
        }}
      >
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr",
              md: "1fr 1fr 220px auto 120px",
            },
            gap: 1.5,
            alignItems: "center",
          }}
        >
          <TextField
            select
            fullWidth
            size="small"
            label="Property"
            value={filters.property}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                property: event.target.value,
              }))
            }
          >
            <MenuItem value="">All Properties</MenuItem>
            {(properties || []).map((property) => (
              <MenuItem key={property.id} value={property.id}>
                {property.name}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            select
            fullWidth
            size="small"
            label="Status"
            value={filters.status}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                status: event.target.value,
              }))
            }
          >
            {STATUS_OPTIONS.map((statusOption) => (
              <MenuItem key={statusOption.value} value={statusOption.value}>
                {statusOption.label}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            select
            fullWidth
            size="small"
            label="Add Channel"
            value={pendingChannel}
            onChange={(event) =>
              setPendingChannel(event.target.value)
            }
            disabled={availableChannels.length === 0}
          >
            {availableChannels.length === 0 ? (
              <MenuItem value="" disabled>
                All channels added
              </MenuItem>
            ) : null}
            {availableChannels.map((platform) => (
              <MenuItem key={platform.value} value={platform.value}>
                <ListItemText primary={platform.label} />
              </MenuItem>
            ))}
          </TextField>

          <Button
            size="small"
            variant="outlined"
            startIcon={<AddCircleOutlineIcon />}
            onClick={() => {
              if (!pendingChannel) return;
              setActiveChannelValues((current) => {
                if (current.includes(pendingChannel)) return current;
                return [...current, pendingChannel];
              });
              setPendingChannel("");
            }}
            disabled={!pendingChannel}
          >
            Add Channel
          </Button>

          <Box
            sx={{
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
              gap: 1,
              flexWrap: "wrap",
            }}
            >
            <Button
              variant="outlined"
              size="small"
              startIcon={<SyncIcon />}
              onClick={handleSyncAll}
              disabled={loadingAction}
            >
              Sync All
            </Button>
          </Box>
        </Box>

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.8, minHeight: 28 }}>
          {activeChannelsView}
          {activePlatforms.length === 0 && (
            <Typography variant="caption" color="text.secondary">
              Add a channel to begin syndicating units.
            </Typography>
          )}
        </Box>

        {matrixEmptyState || (
          <TableContainer
            sx={{
              borderRadius: 2,
              border: 1,
              borderColor: "divider",
              maxHeight: "68vh",
              overflowX: "auto",
            }}
            component={Paper}
          >
            <Table
              size="small"
              stickyHeader
              sx={{
                borderCollapse: "separate",
                "& .MuiTableCell-root": {
                  borderColor: "divider",
                  whiteSpace: "nowrap",
                },
                "& .MuiTableRow-root:hover .MuiTableCell-root": {
                  backgroundColor: "rgba(255,255,255,0.03)",
                },
              }}
            >
              <TableHead>
                  <TableRow>
                    <TableCell
                      sx={{
                      minWidth: MATRIX_LEFT_COLUMNS.property,
                      width: MATRIX_LEFT_COLUMNS.property,
                      position: "sticky",
                      left: 0,
                      zIndex: 6,
                      backgroundColor: "background.paper",
                    }}
                  >
                    Property / Unit
                  </TableCell>
                    <TableCell
                      sx={{
                      minWidth: MATRIX_LEFT_COLUMNS.listUnit,
                      width: MATRIX_LEFT_COLUMNS.listUnit,
                      position: "sticky",
                      left: stickyOffsets.listUnit,
                      zIndex: 6,
                      backgroundColor: "background.paper",
                      px: 1,
                    }}
                    align="center"
                  >
                    List Unit
                  </TableCell>
                    <TableCell
                      sx={{
                      minWidth: MATRIX_LEFT_COLUMNS.bedBath,
                      width: MATRIX_LEFT_COLUMNS.bedBath,
                      position: "sticky",
                      left: stickyOffsets.bedBath,
                      zIndex: 6,
                      backgroundColor: "background.paper",
                      px: 1,
                    }}
                    align="center"
                  >
                    Bed / Bath
                  </TableCell>
                    <TableCell
                      sx={{
                      minWidth: MATRIX_LEFT_COLUMNS.rent,
                      width: MATRIX_LEFT_COLUMNS.rent,
                      position: "sticky",
                      left: stickyOffsets.rent,
                      zIndex: 6,
                      backgroundColor: "background.paper",
                      px: 1,
                    }}
                    align="right"
                  >
                    $Rent
                  </TableCell>
                    <TableCell
                      sx={{
                      minWidth: MATRIX_LEFT_COLUMNS.vacancy,
                      width: MATRIX_LEFT_COLUMNS.vacancy,
                      position: "sticky",
                      left: stickyOffsets.vacancy,
                      zIndex: 6,
                      backgroundColor: "background.paper",
                      px: 1,
                    }}
                  >
                    Vacancy
                  </TableCell>
                  {(activePlatforms || []).map((platform) => (
                    <TableCell
                      key={platform.value}
                      align="center"
                      sx={{ minWidth: 120, width: 120 }}
                    >
                      <Box
                        sx={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 0.3,
                        }}
                      >
                        <Chip
                          size="small"
                          label={platformLabelMap[platform.value] || platform.value}
                          sx={{
                            backgroundColor: `${mapPlatformColor(platform.value)}22`,
                            color: mapPlatformColor(platform.value),
                            height: 22,
                          }}
                        />
                        <Typography variant="caption" color="text.secondary">
                          {toSafeNumber(platformTotals[platform.value])} active
                        </Typography>
                      </Box>
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {matrixPayload.properties.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={visiblePlatformCount + 5}
                      sx={{ borderBottom: "none", py: 2 }}
                    >
                      <Alert severity="info" sx={{ mt: 1 }}>
                        No units available for this filter set.
                      </Alert>
                    </TableCell>
                  </TableRow>
                ) : null}

                {(matrixPayload.properties || []).flatMap((property) => {
                  const propertyUnits = (property.units || []).filter(
                    (unit) => unit?.unit_id
                  );
                  if (propertyUnits.length === 0) {
                    return [];
                  }

                  const propertyState = computePropertyState(property);
                  const rows = [];
                  const baseFrozenSpacerStyle = {
                    backgroundColor: "background.paper",
                    px: 1,
                    py: 1,
                  };

                    rows.push(
                      <TableRow key={`property-${property.property_id}`}>
                        <TableCell
                          sx={{
                            position: "sticky",
                            left: 0,
                            zIndex: 5,
                            backgroundColor: "rgba(124, 92, 252, 0.04)",
                            height: 56,
                            width: MATRIX_LEFT_COLUMNS.property,
                            minWidth: MATRIX_LEFT_COLUMNS.property,
                            borderRight: "1px solid",
                          borderRightColor: "divider",
                          px: 1,
                          py: 1,
                        }}
                      >
                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 1,
                            flexWrap: "nowrap",
                          }}
                        >
                          <Box
                            sx={{
                              display: "flex",
                              alignItems: "center",
                              gap: 0.5,
                              overflow: "hidden",
                              minWidth: 0,
                              flex: 1,
                            }}
                          >
                            <Typography fontWeight={700} noWrap>
                              {property.property_name || "Untitled Property"}
                            </Typography>
                            <Typography
                              component="span"
                              variant="body2"
                              color="text.secondary"
                              noWrap
                              sx={{ opacity: 0.8 }}
                            >
                              - {property.property_address || "No address"}
                            </Typography>
                          </Box>
                          <FormControlLabel
                            label="Select all"
                            sx={{
                              whiteSpace: "nowrap",
                              "& .MuiFormControlLabel-label": {
                                fontSize: 12,
                                color: "text.secondary",
                              },
                            }}
                            control={
                              <Switch
                                size="small"
                                checked={Boolean(propertyState.allOn)}
                                indeterminate={propertyState.someOn && !propertyState.allOn}
                                onChange={(event) =>
                                  handlePropertyToggleAll(
                                    property,
                                    event.target.checked
                                  )
                                }
                                disabled={!propertyState.totalCells || loadingAction}
                                sx={{
                                  "& .MuiSwitch-switchBase": {
                                    color: "rgba(148, 163, 184, 0.6)",
                                  },
                                  "& .MuiSwitch-thumb": {
                                    boxShadow: "none",
                                  },
                                  "& .MuiSwitch-switchBase.Mui-checked": {
                                    color: ACCENT,
                                  },
                                  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                                    backgroundColor: ACCENT,
                                  },
                                  "& .MuiSwitch-track": {
                                    opacity: 1,
                                  },
                                }}
                              />
                            }
                          />
                        </Box>
                       </TableCell>
                        <TableCell
                          sx={{
                            ...baseFrozenSpacerStyle,
                            position: "sticky",
                            left: stickyOffsets.listUnit,
                            zIndex: 5,
                            backgroundColor: "rgba(124, 92, 252, 0.04)",
                            borderRight: "1px solid",
                            borderRightColor: "divider",
                          minWidth: MATRIX_LEFT_COLUMNS.listUnit,
                          width: MATRIX_LEFT_COLUMNS.listUnit,
                        }}
                        align="center"
                      />
                        <TableCell
                          sx={{
                            ...baseFrozenSpacerStyle,
                            position: "sticky",
                            left: stickyOffsets.bedBath,
                            zIndex: 5,
                            backgroundColor: "rgba(124, 92, 252, 0.04)",
                            borderRight: "1px solid",
                            borderRightColor: "divider",
                          minWidth: MATRIX_LEFT_COLUMNS.bedBath,
                          width: MATRIX_LEFT_COLUMNS.bedBath,
                        }}
                        align="center"
                      />
                        <TableCell
                          sx={{
                            ...baseFrozenSpacerStyle,
                            position: "sticky",
                            left: stickyOffsets.rent,
                            zIndex: 5,
                            backgroundColor: "rgba(124, 92, 252, 0.04)",
                            borderRight: "1px solid",
                            borderRightColor: "divider",
                          minWidth: MATRIX_LEFT_COLUMNS.rent,
                          width: MATRIX_LEFT_COLUMNS.rent,
                        }}
                        align="right"
                      />
                        <TableCell
                          sx={{
                            ...baseFrozenSpacerStyle,
                            position: "sticky",
                            left: stickyOffsets.vacancy,
                            zIndex: 5,
                            backgroundColor: "rgba(124, 92, 252, 0.04)",
                            minWidth: MATRIX_LEFT_COLUMNS.vacancy,
                            width: MATRIX_LEFT_COLUMNS.vacancy,
                        }}
                        align="center"
                      />
                    </TableRow>
                  );

                  propertyUnits.forEach((unit) => {
                      const isListedUnit = Boolean(unit.is_listed);
                      const isNotListed = !isListedUnit;
                      const vacancyStatus = normalizeVacancyStatus(unit);
                      const vacancyIsVacant = ["vacant", "available"].includes(
                        (vacancyStatus || "").toLowerCase()
                      );
                    const unitRowKey = `${property.property_id}-${unit.unit_id}`;

                    rows.push(
                      <TableRow
                        hover={!isNotListed}
                        key={unitRowKey}
                        sx={{
                          height: 48,
                          opacity: isNotListed ? 0.55 : 1,
                        }}
                      >
                        <TableCell
                            sx={{
                              position: "sticky",
                              left: 0,
                              backgroundColor: "background.paper",
                              zIndex: 4,
                              width: MATRIX_LEFT_COLUMNS.property,
                            minWidth: MATRIX_LEFT_COLUMNS.property,
                            borderRight: "1px solid",
                            borderRightColor: "divider",
                            pl: 2,
                            py: 1,
                          }}
                        >
                          <Box sx={{ pl: 1 }}>
                            <Typography fontWeight={500}>Unit {unit.unit_number}</Typography>
                          </Box>
                        </TableCell>
                        <TableCell
                          align="center"
                            sx={{
                              width: MATRIX_LEFT_COLUMNS.listUnit,
                              minWidth: MATRIX_LEFT_COLUMNS.listUnit,
                              position: "sticky",
                              left: stickyOffsets.listUnit,
                              backgroundColor: "background.paper",
                              zIndex: 4,
                              py: 1,
                              px: 1,
                            }}
                        >
                          <Tooltip title="Set unit listing status">
                            <span>
                              <Switch
                                size="small"
                                checked={isListedUnit}
                                disabled={loadingAction}
                                onChange={() => handleUnitListingToggle(unit)}
                                sx={{
                                  "& .MuiSwitch-switchBase": {
                                    color: "rgba(148, 163, 184, 0.6)",
                                  },
                                  "& .MuiSwitch-thumb": {
                                    boxShadow: "none",
                                  },
                                  "& .MuiSwitch-switchBase.Mui-checked": {
                                    color: ACCENT,
                                  },
                                  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                                    backgroundColor: ACCENT,
                                  },
                                  "& .MuiSwitch-track": {
                                    opacity: 1,
                                  },
                                }}
                              />
                            </span>
                          </Tooltip>
                        </TableCell>
                        <TableCell
                          align="center"
                            sx={{
                              width: MATRIX_LEFT_COLUMNS.bedBath,
                              minWidth: MATRIX_LEFT_COLUMNS.bedBath,
                              position: "sticky",
                              left: stickyOffsets.bedBath,
                              backgroundColor: "background.paper",
                              zIndex: 4,
                              py: 1,
                              px: 1,
                            }}
                        >{`${unit.bedrooms}/${unit.bathrooms}`}</TableCell>
                        <TableCell
                          align="right"
                            sx={{
                              width: MATRIX_LEFT_COLUMNS.rent,
                              minWidth: MATRIX_LEFT_COLUMNS.rent,
                              position: "sticky",
                              left: stickyOffsets.rent,
                              backgroundColor: "background.paper",
                              zIndex: 4,
                              py: 1,
                              px: 1,
                            }}
                        >
                          {toSafeNumber(unit.rent_amount).toLocaleString("en-US", {
                            style: "currency",
                            currency: "USD",
                            maximumFractionDigits: 0,
                          })}
                        </TableCell>
                        <TableCell
                            sx={{
                              width: MATRIX_LEFT_COLUMNS.vacancy,
                              minWidth: MATRIX_LEFT_COLUMNS.vacancy,
                              position: "sticky",
                              left: stickyOffsets.vacancy,
                              backgroundColor: "background.paper",
                              zIndex: 4,
                              py: 1,
                              px: 1,
                            }}
                        >
                          <Chip
                            size="small"
                            label={vacancyStatus}
                            sx={{
                              height: 24,
                              minHeight: 24,
                              borderRadius: 1,
                              color: vacancyIsVacant ? "#10b981" : "text.secondary",
                              backgroundColor: vacancyIsVacant
                                ? "rgba(16, 185, 129, 0.2)"
                                : "rgba(107, 114, 128, 0.2)",
                              maxWidth: 120,
                            }}
                          />
                        </TableCell>
                        {(activePlatforms || []).map((platform) => {
                          const state = unit.platforms?.[platform.value] || null;
                          return (
                              <TableCell
                                key={`${unitRowKey}-${platform.value}`}
                                align="center"
                                sx={{
                                  width: 120,
                                  minWidth: 120,
                                  py: 0.75,
                                  opacity: isListedUnit ? 1 : 0.55,
                                }}
                              >
                                {renderStateCell(
                                  state,
                                  unit,
                                  platform.value
                                )}
                              </TableCell>
                            );
                        })}
                      </TableRow>
                    );
                  });

                  return rows;
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>
    );
  };

  const maxPlatformMetric = useMemo(() => {
    const rows = Array.isArray(analytics?.by_platform)
      ? analytics.by_platform
      : [];
    const maxActive = Math.max(1, ...rows.map((item) => toSafeNumber(item.active_listings)));
    const maxViews = Math.max(1, ...rows.map((item) => toSafeNumber(item.views)));
    return { maxActive, maxViews };
  }, [analytics]);

  const renderAnalyticsTab = () => {
    const rows = Array.isArray(analytics?.by_platform)
      ? analytics.by_platform
      : [];

    return (
      <Paper sx={{ p: 2, display: "grid", gap: 2 }}>
        {loadingAnalytics ? (
          <Typography color="text.secondary">Loading analytics...</Typography>
        ) : !analytics ? (
          <Alert severity="info">No analytics available.</Alert>
        ) : (
          <>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(2, 1fr)",
                  lg: "repeat(4, 1fr)",
                },
                gap: 2,
              }}
            >
              <Card variant="outlined">
                <CardContent>
                  <Typography variant="caption" color="text.secondary">
                    Total Active Listings
                  </Typography>
                  <Typography variant="h5" sx={{ mt: 0.5 }}>
                    {toSafeNumber(analytics.total_active_listings)}
                  </Typography>
                </CardContent>
              </Card>
              <Card variant="outlined">
                <CardContent>
                  <Typography variant="caption" color="text.secondary">
                    Total Views
                  </Typography>
                  <Typography variant="h5" sx={{ mt: 0.5 }}>
                    {toSafeNumber(analytics.total_views)}
                  </Typography>
                </CardContent>
              </Card>
              <Card variant="outlined">
                <CardContent>
                  <Typography variant="caption" color="text.secondary">
                    Total Inquiries
                  </Typography>
                  <Typography variant="h5" sx={{ mt: 0.5 }}>
                    {toSafeNumber(analytics.total_inquiries)}
                  </Typography>
                </CardContent>
              </Card>
              <Card variant="outlined">
                <CardContent>
                  <Typography variant="caption" color="text.secondary">
                    Total Applications
                  </Typography>
                  <Typography variant="h5" sx={{ mt: 0.5 }}>
                    {toSafeNumber(analytics.total_applications)}
                  </Typography>
                </CardContent>
              </Card>
            </Box>

            <Paper variant="outlined" sx={{ p: 2 }}>
              <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
                Platform Performance
              </Typography>
              {rows.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No platform data yet.
                </Typography>
              ) : (
                <Box sx={{ display: "grid", gap: 1.2 }}>
                  {rows.map((platform) => {
                    const activeValue = toSafeNumber(platform.active_listings);
                    const viewsValue = toSafeNumber(platform.views);
                    const activeWidth = (activeValue / maxPlatformMetric.maxActive) * 100;
                    const viewsWidth = (viewsValue / maxPlatformMetric.maxViews) * 100;
                    return (
                      <Box key={platform.platform}>
                        <Box
                          sx={{
                            display: "flex",
                            justifyContent: "space-between",
                            mb: 0.5,
                          }}
                        >
                          <Typography variant="caption">
                            {platformLabelMap[platform.platform] ||
                              PLATFORM_BY_VALUE[platform.platform]?.label ||
                              platform.platform}
                          </Typography>
                          <Typography variant="caption">
                            {activeValue} active / {viewsValue} views
                          </Typography>
                        </Box>
                        <Box sx={{ display: "grid", gap: 0.4 }}>
                          <Box>
                            <Typography variant="caption" color="text.secondary">
                              Active
                            </Typography>
                            <Box
                              sx={{
                                mt: 0.2,
                                height: 10,
                                borderRadius: 999,
                                backgroundColor: "action.hover",
                                overflow: "hidden",
                              }}
                            >
                              <Box
                                sx={{
                                  width: `${clamp(activeWidth, 0, 100)}%`,
                                  height: "100%",
                                  backgroundColor: ACCENT,
                                }}
                              />
                            </Box>
                          </Box>
                          <Box>
                            <Typography variant="caption" color="text.secondary">
                              Views
                            </Typography>
                            <Box
                              sx={{
                                mt: 0.2,
                                height: 10,
                                borderRadius: 999,
                                backgroundColor: "action.hover",
                                overflow: "hidden",
                              }}
                            >
                              <Box
                                sx={{
                                  width: `${clamp(viewsWidth, 0, 100)}%`,
                                  height: "100%",
                                  backgroundColor: "#94a3b8",
                                }}
                              />
                            </Box>
                          </Box>
                        </Box>
                      </Box>
                    );
                  })}
                </Box>
              )}
            </Paper>

            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>
                      <TableSortLabel
                        active={analyticsSort.field === "property"}
                        direction={analyticsSort.field === "property" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("property")}
                      >
                        {performanceFieldLabel.property}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={analyticsSort.field === "unit"}
                        direction={analyticsSort.field === "unit" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("unit")}
                      >
                        {performanceFieldLabel.unit}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={analyticsSort.field === "platform"}
                        direction={analyticsSort.field === "platform" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("platform")}
                      >
                        {performanceFieldLabel.platform}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={analyticsSort.field === "status"}
                        direction={analyticsSort.field === "status" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("status")}
                      >
                        {performanceFieldLabel.status}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">
                      <TableSortLabel
                        active={analyticsSort.field === "views"}
                        direction={analyticsSort.field === "views" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("views")}
                      >
                        {performanceFieldLabel.views}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">
                      <TableSortLabel
                        active={analyticsSort.field === "inquiries"}
                        direction={analyticsSort.field === "inquiries" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("inquiries")}
                      >
                        {performanceFieldLabel.inquiries}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">
                      <TableSortLabel
                        active={analyticsSort.field === "applications"}
                        direction={analyticsSort.field === "applications" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("applications")}
                      >
                        {performanceFieldLabel.applications}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">
                      <TableSortLabel
                        active={analyticsSort.field === "conversion_rate"}
                        direction={analyticsSort.field === "conversion_rate" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("conversion_rate")}
                      >
                        {performanceFieldLabel.conversion_rate}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>
                      <TableSortLabel
                        active={analyticsSort.field === "last_synced"}
                        direction={analyticsSort.field === "last_synced" ? analyticsSort.direction : "asc"}
                        onClick={() => handleSortAnalytics("last_synced")}
                      >
                        {performanceFieldLabel.last_synced}
                      </TableSortLabel>
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {analyticsRows.map((row) => {
                    const rowStatus = row.status || "draft";
                    return (
                      <TableRow
                        key={row.id}
                        hover
                        onClick={() => {
                          if (row.property_id && row.unit_id) {
                            navigate(`/properties/${row.property_id}/units/${row.unit_id}/edit`);
                          }
                        }}
                        sx={{ cursor: row.property_id && row.unit_id ? "pointer" : "default" }}
                      >
                        <TableCell>{row.property_label}</TableCell>
                        <TableCell>{row.unit_label}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={platformLabelMap[row.platform] || row.platform}
                            sx={{
                              backgroundColor: `${mapPlatformColor(row.platform)}22`,
                              color: mapPlatformColor(row.platform),
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={rowStatus}
                            sx={{
                              backgroundColor: `${STATUS_COLORS[rowStatus] || "#6b7280"}22`,
                              color: STATUS_COLORS[rowStatus] || "#6b7280",
                            }}
                          />
                        </TableCell>
                        <TableCell align="right">{toSafeNumber(row.views)}</TableCell>
                        <TableCell align="right">{toSafeNumber(row.inquiries)}</TableCell>
                        <TableCell align="right">{toSafeNumber(row.applications)}</TableCell>
                        <TableCell align="right">
                          {toSafeNumber(row.conversion_rate).toFixed(2)}%
                        </TableCell>
                        <TableCell>{formatDateTime(row.last_synced)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}
      </Paper>
    );
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, display: "grid", gap: 2 }}>
      <PageHeader
        title="Syndication"
        subtitle="Matrix distribution and analytics for live property syndication."
        actions={
          <Box
            sx={{ display: "flex", gap: 1, alignItems: "center" }}
          >
            <Button
              variant="outlined"
              size="small"
              onClick={handleCopyFeedUrl}
              startIcon={<ContentCopyIcon />}
            >
              Copy Feed URL
            </Button>
            <IconButton
              size="small"
              onClick={() => setFeedSettingsOpen((current) => !current)}
              title="Feed Settings"
            >
              <SettingsIcon />
            </IconButton>
          </Box>
        }
      />

      <Box sx={{ display: "flex", borderBottom: 1, borderColor: "divider" }}>
        <Button
          variant="text"
          onClick={() => setTab(0)}
          sx={{
            borderBottom: tab === 0 ? `2px solid ${ACCENT}` : "none",
            borderRadius: 0,
            color: tab === 0 ? ACCENT : "text.secondary",
            minWidth: 140,
          }}
        >
          Syndication
        </Button>
        <Button
          variant="text"
          onClick={() => setTab(1)}
          sx={{
            borderBottom: tab === 1 ? `2px solid ${ACCENT}` : "none",
            borderRadius: 0,
            color: tab === 1 ? ACCENT : "text.secondary",
            minWidth: 140,
          }}
        >
          Analytics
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

      {tab === 0 && renderMatrixTab()}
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

