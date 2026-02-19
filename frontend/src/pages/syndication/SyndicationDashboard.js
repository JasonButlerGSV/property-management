import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Step,
  StepLabel,
  Stepper,
  Switch,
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
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import PauseCircleOutlineIcon from "@mui/icons-material/PauseCircleOutline";
import PlayCircleOutlineIcon from "@mui/icons-material/PlayCircleOutline";
import PublishIcon from "@mui/icons-material/Publish";
import ShareIcon from "@mui/icons-material/Share";
import {
  activateSyndication,
  bulkPublish,
  deleteSyndication,
  extractList,
  getProperties,
  getSyndicationAnalytics,
  getSyndicationFeed,
  getSyndications,
  getUnits,
  pauseSyndication,
} from "../../services/api";
import PageHeader from "../../components/PageHeader";
import EmptyState from "../../components/EmptyState";

const PLATFORM_OPTIONS = [
  { value: "zillow", label: "Zillow", color: "#006AFF" },
  { value: "apartments_com", label: "Apartments.com", color: "#8B2BE2" },
  { value: "realtor_com", label: "Realtor.com", color: "#D92228" },
  { value: "facebook", label: "Facebook Marketplace", color: "#1877F2" },
  { value: "craigslist", label: "Craigslist", color: "#5A0C8C" },
];

const STATUS_COLORS = {
  draft: "#6B7280",
  active: "#059669",
  paused: "#D97706",
  expired: "#B91C1C",
};

const PUBLISH_STEPS = ["Select Units", "Select Platforms", "Review & Publish"];

function formatDateTime(value) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Never";
  return date.toLocaleString();
}

function toSafeNumber(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function platformLabel(platform) {
  const match = PLATFORM_OPTIONS.find((item) => item.value === platform);
  return match ? match.label : platform;
}

function platformColor(platform) {
  const match = PLATFORM_OPTIONS.find((item) => item.value === platform);
  return match ? match.color : "#6B7280";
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

function SyndicationDashboard() {
  const [tab, setTab] = useState(0);
  const [loadingListings, setLoadingListings] = useState(true);
  const [loadingUnits, setLoadingUnits] = useState(true);
  const [loadingAnalytics, setLoadingAnalytics] = useState(true);

  const [syndications, setSyndications] = useState([]);
  const [properties, setProperties] = useState([]);
  const [units, setUnits] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [feedPreview, setFeedPreview] = useState([]);

  const [publishStep, setPublishStep] = useState(0);
  const [selectedUnitIds, setSelectedUnitIds] = useState([]);
  const [selectedPlatforms, setSelectedPlatforms] = useState([
    PLATFORM_OPTIONS[0].value,
  ]);
  const [showListedOnly, setShowListedOnly] = useState(true);
  const [publishing, setPublishing] = useState(false);

  const [filters, setFilters] = useState({
    platform: "",
    status: "",
    propertyId: "",
  });
  const [snackbar, setSnackbar] = useState({
    open: false,
    severity: "success",
    message: "",
  });

  const apiFeedUrl = feedApiUrl();

  const propertyMap = useMemo(() => {
    const map = {};
    properties.forEach((property) => {
      map[property.id] = property.name;
    });
    return map;
  }, [properties]);

  const showToast = useCallback((severity, message) => {
    setSnackbar({ open: true, severity, message });
  }, []);

  const loadSyndications = useCallback(async () => {
    setLoadingListings(true);
    try {
      const params = {};
      if (filters.platform) params.platform = filters.platform;
      if (filters.status) params.status = filters.status;
      if (filters.propertyId) params.property_id = filters.propertyId;
      const response = await getSyndications(params);
      setSyndications(extractList(response.data));
    } catch (error) {
      setSyndications([]);
      showToast("error", "Unable to load syndication records.");
    } finally {
      setLoadingListings(false);
    }
  }, [filters.platform, filters.status, filters.propertyId, showToast]);

  const loadProperties = useCallback(async () => {
    try {
      const response = await getProperties();
      setProperties(extractList(response.data));
    } catch (error) {
      setProperties([]);
    }
  }, []);

  const loadUnits = useCallback(async () => {
    setLoadingUnits(true);
    try {
      const params = showListedOnly ? { is_listed: true } : {};
      const response = await getUnits(params);
      setUnits(extractList(response.data));
    } catch (error) {
      setUnits([]);
      showToast("error", "Unable to load units for publishing.");
    } finally {
      setLoadingUnits(false);
    }
  }, [showListedOnly, showToast]);

  const loadAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    try {
      const response = await getSyndicationAnalytics();
      setAnalytics(response.data || null);
    } catch (error) {
      setAnalytics(null);
      showToast("error", "Unable to load syndication analytics.");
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
    loadProperties();
  }, [loadProperties]);

  useEffect(() => {
    loadSyndications();
  }, [loadSyndications]);

  useEffect(() => {
    loadUnits();
  }, [loadUnits]);

  useEffect(() => {
    loadAnalytics();
    loadFeedPreview();
  }, [loadAnalytics, loadFeedPreview]);

  const selectedUnits = useMemo(
    () => units.filter((unit) => selectedUnitIds.includes(unit.id)),
    [units, selectedUnitIds]
  );

  const handlePause = async (item) => {
    try {
      await pauseSyndication(item.id);
      showToast("success", "Listing paused.");
      await Promise.all([loadSyndications(), loadAnalytics()]);
    } catch (error) {
      showToast("error", "Unable to pause listing.");
    }
  };

  const handleActivate = async (item) => {
    try {
      await activateSyndication(item.id);
      showToast("success", "Listing activated.");
      await Promise.all([loadSyndications(), loadAnalytics(), loadFeedPreview()]);
    } catch (error) {
      showToast("error", "Unable to activate listing.");
    }
  };

  const handleRemove = async (item) => {
    try {
      await deleteSyndication(item.id);
      showToast("success", "Syndication removed.");
      await Promise.all([loadSyndications(), loadAnalytics(), loadFeedPreview()]);
    } catch (error) {
      showToast("error", "Unable to remove syndication.");
    }
  };

  const handleCopyFeedUrl = async () => {
    try {
      await navigator.clipboard.writeText(apiFeedUrl);
      showToast("success", "Feed URL copied.");
    } catch (error) {
      showToast("error", "Unable to copy feed URL.");
    }
  };

  const handleToggleUnit = (unitId) => {
    setSelectedUnitIds((current) =>
      current.includes(unitId)
        ? current.filter((id) => id !== unitId)
        : [...current, unitId]
    );
  };

  const handleTogglePlatform = (platform) => {
    setSelectedPlatforms((current) =>
      current.includes(platform)
        ? current.filter((item) => item !== platform)
        : [...current, platform]
    );
  };

  const canContinue = useMemo(() => {
    if (publishStep === 0) return selectedUnitIds.length > 0;
    if (publishStep === 1) return selectedPlatforms.length > 0;
    return true;
  }, [publishStep, selectedUnitIds.length, selectedPlatforms.length]);

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const response = await bulkPublish({
        unit_ids: selectedUnitIds,
        platforms: selectedPlatforms,
      });
      const created = toSafeNumber(response.data?.created);
      const skipped = toSafeNumber(response.data?.skipped);
      showToast(
        "success",
        `Published ${created} syndications${
          skipped ? `, skipped ${skipped} existing` : ""
        }.`
      );
      setPublishStep(0);
      setSelectedUnitIds([]);
      await Promise.all([loadSyndications(), loadAnalytics(), loadFeedPreview()]);
    } catch (error) {
      showToast("error", "Bulk publish failed.");
    } finally {
      setPublishing(false);
    }
  };

  const platformTotals = analytics?.by_platform || [];
  const maxPlatformListings = Math.max(
    1,
    ...platformTotals.map((item) => toSafeNumber(item.active_listings))
  );

  const renderActiveListingsTab = () => (
    <Paper sx={{ p: 2 }}>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" },
          gap: 2,
          mb: 2,
        }}
      >
        <FormControl fullWidth size="small">
          <InputLabel id="syndication-filter-platform-label">Platform</InputLabel>
          <Select
            labelId="syndication-filter-platform-label"
            label="Platform"
            value={filters.platform}
            onChange={(event) =>
              setFilters((current) => ({ ...current, platform: event.target.value }))
            }
          >
            <MenuItem value="">All</MenuItem>
            {PLATFORM_OPTIONS.map((item) => (
              <MenuItem key={item.value} value={item.value}>
                {item.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl fullWidth size="small">
          <InputLabel id="syndication-filter-property-label">Property</InputLabel>
          <Select
            labelId="syndication-filter-property-label"
            label="Property"
            value={filters.propertyId}
            onChange={(event) =>
              setFilters((current) => ({
                ...current,
                propertyId: event.target.value,
              }))
            }
          >
            <MenuItem value="">All</MenuItem>
            {properties.map((property) => (
              <MenuItem key={property.id} value={property.id}>
                {property.name}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl fullWidth size="small">
          <InputLabel id="syndication-filter-status-label">Status</InputLabel>
          <Select
            labelId="syndication-filter-status-label"
            label="Status"
            value={filters.status}
            onChange={(event) =>
              setFilters((current) => ({ ...current, status: event.target.value }))
            }
          >
            <MenuItem value="">All</MenuItem>
            <MenuItem value="draft">Draft</MenuItem>
            <MenuItem value="active">Active</MenuItem>
            <MenuItem value="paused">Paused</MenuItem>
            <MenuItem value="expired">Expired</MenuItem>
          </Select>
        </FormControl>
      </Box>

      {loadingListings ? (
        <Typography color="text.secondary">Loading syndications...</Typography>
      ) : syndications.length === 0 ? (
        filters.platform || filters.status || filters.propertyId ? (
          <Alert severity="info">No syndication records match the selected filters.</Alert>
        ) : (
          <EmptyState
            icon={<ShareIcon />}
            title="No syndicated listings"
            description="Publish your listings to Zillow, Apartments.com, and other platforms to reach more renters."
            actionLabel="Publish Listings"
            onAction={() => setTab(1)}
            actionVariant="contained"
            actionSx={{ backgroundColor: "#7c3aed" }}
            minHeight={260}
          />
        )
      ) : (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Property</TableCell>
                <TableCell>Unit</TableCell>
                <TableCell>Platform</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Views</TableCell>
                <TableCell align="right">Inquiries</TableCell>
                <TableCell>Last Synced</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {syndications.map((item) => (
                <TableRow key={item.id} hover>
                  <TableCell>{item.property_name || "-"}</TableCell>
                  <TableCell>{item.unit_number || "-"}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={item.platform_label || platformLabel(item.platform)}
                      sx={{
                        bgcolor: `${platformColor(item.platform)}22`,
                        color: platformColor(item.platform),
                      }}
                    />
                  </TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={item.status_label || item.status}
                      sx={{
                        bgcolor: `${STATUS_COLORS[item.status] || "#6B7280"}22`,
                        color: STATUS_COLORS[item.status] || "#6B7280",
                      }}
                    />
                  </TableCell>
                  <TableCell align="right">{toSafeNumber(item.views)}</TableCell>
                  <TableCell align="right">{toSafeNumber(item.inquiries)}</TableCell>
                  <TableCell>{formatDateTime(item.last_synced)}</TableCell>
                  <TableCell align="right">
                    {item.status === "active" ? (
                      <IconButton
                        size="small"
                        title="Pause"
                        onClick={() => handlePause(item)}
                      >
                        <PauseCircleOutlineIcon fontSize="small" />
                      </IconButton>
                    ) : (
                      <IconButton
                        size="small"
                        title="Activate"
                        onClick={() => handleActivate(item)}
                      >
                        <PlayCircleOutlineIcon fontSize="small" />
                      </IconButton>
                    )}
                    <IconButton
                      size="small"
                      title="Remove"
                      onClick={() => handleRemove(item)}
                    >
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Paper>
  );

  const renderPublishTab = () => (
    <Paper sx={{ p: 2 }}>
      <Stepper activeStep={publishStep} sx={{ mb: 3 }}>
        {PUBLISH_STEPS.map((step) => (
          <Step key={step}>
            <StepLabel>{step}</StepLabel>
          </Step>
        ))}
      </Stepper>

      {publishStep === 0 ? (
        <Box>
          <FormControlLabel
            control={
              <Switch
                checked={showListedOnly}
                onChange={(event) => setShowListedOnly(event.target.checked)}
              />
            }
            label="Only show currently listed units"
            sx={{ mb: 1.5 }}
          />
          {loadingUnits ? (
            <Typography color="text.secondary">Loading units...</Typography>
          ) : units.length === 0 ? (
            <Alert severity="info">No units available for publishing.</Alert>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox" />
                    <TableCell>Property</TableCell>
                    <TableCell>Unit</TableCell>
                    <TableCell align="right">Rent</TableCell>
                    <TableCell align="right">Beds/Baths</TableCell>
                    <TableCell>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {units.map((unit) => (
                    <TableRow key={unit.id} hover>
                      <TableCell padding="checkbox">
                        <Checkbox
                          checked={selectedUnitIds.includes(unit.id)}
                          onChange={() => handleToggleUnit(unit.id)}
                        />
                      </TableCell>
                      <TableCell>
                        {propertyMap[unit.property] || `Property #${unit.property}`}
                      </TableCell>
                      <TableCell>{unit.unit_number}</TableCell>
                      <TableCell align="right">
                        {Number(unit.rent_amount || 0).toLocaleString("en-US", {
                          style: "currency",
                          currency: "USD",
                          maximumFractionDigits: 0,
                        })}
                      </TableCell>
                      <TableCell align="right">
                        {unit.bedrooms}/{unit.bathrooms}
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={unit.is_listed ? "Listed" : "Unlisted"}
                          color={unit.is_listed ? "success" : "default"}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Box>
      ) : null}

      {publishStep === 1 ? (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)" },
            gap: 2,
          }}
        >
          {PLATFORM_OPTIONS.map((platform) => {
            const checked = selectedPlatforms.includes(platform.value);
            return (
              <Card
                key={platform.value}
                variant="outlined"
                sx={{
                  borderColor: checked ? `${platform.color}66` : "divider",
                }}
              >
                <CardContent
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 1.5,
                  }}
                >
                  <Box>
                    <Typography sx={{ fontWeight: 600 }}>{platform.label}</Typography>
                    <Chip
                      size="small"
                      label="Feed Ready"
                      sx={{
                        mt: 0.8,
                        bgcolor: `${platform.color}22`,
                        color: platform.color,
                      }}
                    />
                  </Box>
                  <Checkbox
                    checked={checked}
                    onChange={() => handleTogglePlatform(platform.value)}
                  />
                </CardContent>
              </Card>
            );
          })}
        </Box>
      ) : null}

      {publishStep === 2 ? (
        <Box sx={{ display: "grid", gap: 2 }}>
          <Alert severity="info">
            You are publishing {selectedUnitIds.length} unit(s) to{" "}
            {selectedPlatforms.length} platform(s).
          </Alert>

          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Selected Units
            </Typography>
            {selectedUnits.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No units selected.
              </Typography>
            ) : (
              selectedUnits.map((unit) => (
                <Typography variant="body2" key={unit.id}>
                  {propertyMap[unit.property] || `Property #${unit.property}`} -
                  Unit {unit.unit_number}
                </Typography>
              ))
            )}
          </Paper>

          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Selected Platforms
            </Typography>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
              {selectedPlatforms.map((platform) => (
                <Chip
                  key={platform}
                  label={platformLabel(platform)}
                  sx={{
                    bgcolor: `${platformColor(platform)}22`,
                    color: platformColor(platform),
                  }}
                />
              ))}
            </Box>
          </Paper>

          <TextField
            fullWidth
            size="small"
            label="Feed URL"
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
        </Box>
      ) : null}

      <Box sx={{ display: "flex", justifyContent: "space-between", mt: 3 }}>
        <Button
          disabled={publishStep === 0 || publishing}
          onClick={() => setPublishStep((step) => Math.max(0, step - 1))}
        >
          Back
        </Button>

        {publishStep < PUBLISH_STEPS.length - 1 ? (
          <Button
            variant="contained"
            disabled={!canContinue || publishing}
            onClick={() =>
              setPublishStep((step) =>
                Math.min(PUBLISH_STEPS.length - 1, step + 1)
              )
            }
          >
            Next
          </Button>
        ) : (
          <Button
            variant="contained"
            startIcon={<PublishIcon />}
            disabled={
              publishing ||
              selectedUnitIds.length === 0 ||
              selectedPlatforms.length === 0
            }
            onClick={handlePublish}
          >
            Publish to Selected Platforms
          </Button>
        )}
      </Box>
    </Paper>
  );

  const renderAnalyticsTab = () => (
    <Paper sx={{ p: 2 }}>
      {loadingAnalytics ? (
        <Typography color="text.secondary">Loading analytics...</Typography>
      ) : !analytics ? (
        <Alert severity="info">No analytics available yet.</Alert>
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
              mb: 3,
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

          <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
            <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
              Listings by Platform
            </Typography>
            {platformTotals.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No platform data yet.
              </Typography>
            ) : (
              <Box sx={{ display: "grid", gap: 1.2 }}>
                {platformTotals.map((row) => {
                  const value = toSafeNumber(row.active_listings);
                  const widthPercent = `${(value / maxPlatformListings) * 100}%`;
                  return (
                    <Box key={row.platform}>
                      <Box
                        sx={{
                          display: "flex",
                          justifyContent: "space-between",
                          mb: 0.4,
                          fontSize: 12,
                        }}
                      >
                        <Typography variant="caption">
                          {platformLabel(row.platform)}
                        </Typography>
                        <Typography variant="caption">{value}</Typography>
                      </Box>
                      <Box
                        sx={{
                          height: 10,
                          borderRadius: 999,
                          bgcolor: "action.hover",
                          overflow: "hidden",
                        }}
                      >
                        <Box
                          sx={{
                            width: widthPercent,
                            height: "100%",
                            bgcolor: platformColor(row.platform),
                          }}
                        />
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
                  <TableCell>Unit</TableCell>
                  <TableCell>Platform</TableCell>
                  <TableCell align="right">Views</TableCell>
                  <TableCell align="right">Inquiries</TableCell>
                  <TableCell align="right">Applications</TableCell>
                  <TableCell align="right">Conversion Rate</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(analytics.performance || []).slice(0, 20).map((item) => (
                  <TableRow key={item.id} hover>
                    <TableCell>
                      {item.property_name || "Property"} - Unit{" "}
                      {item.unit_number || "-"}
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={platformLabel(item.platform)}
                        sx={{
                          bgcolor: `${platformColor(item.platform)}22`,
                          color: platformColor(item.platform),
                        }}
                      />
                    </TableCell>
                    <TableCell align="right">{toSafeNumber(item.views)}</TableCell>
                    <TableCell align="right">{toSafeNumber(item.inquiries)}</TableCell>
                    <TableCell align="right">{toSafeNumber(item.applications)}</TableCell>
                    <TableCell align="right">
                      {toSafeNumber(item.conversion_rate).toFixed(1)}%
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
    </Paper>
  );

  const renderFeedSettingsTab = () => (
    <Paper sx={{ p: 2, display: "grid", gap: 2 }}>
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

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          Submission Instructions
        </Typography>
        <Typography variant="body2" sx={{ mb: 0.6 }}>
          Zillow: Submit your feed URL at Zillow Rental Manager.
        </Typography>
        <Typography variant="body2" sx={{ mb: 0.6 }}>
          Apartments.com: Contact partnerships@apartments.com with your feed URL.
        </Typography>
        <Typography variant="body2" sx={{ mb: 0.6 }}>
          Realtor.com: Request rental feed onboarding and provide your URL.
        </Typography>
        <Typography variant="body2" sx={{ mb: 0.6 }}>
          Facebook Marketplace: Use feed ingestion or manual publishing tools.
        </Typography>
        <Typography variant="body2">
          Craigslist: Use manual posting workflow and keep listing details in sync.
        </Typography>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2 }}>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          Feed Preview (First 3 Listings)
        </Typography>
        {feedPreview.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No active listings available in feed preview.
          </Typography>
        ) : (
          <Box
            component="pre"
            sx={{
              m: 0,
              p: 1.5,
              borderRadius: 1,
              bgcolor: "background.default",
              fontSize: 12,
              overflow: "auto",
            }}
          >
            {JSON.stringify({ listings: feedPreview.slice(0, 3) }, null, 2)}
          </Box>
        )}
      </Paper>
    </Paper>
  );

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <PageHeader
        title="Listing Syndication"
        subtitle="Manage external publishing, monitor performance, and share feed data."
        actions={(
          <Button
            variant="outlined"
            onClick={handleCopyFeedUrl}
            startIcon={<ContentCopyIcon />}
          >
            Copy Feed URL
          </Button>
        )}
      />

      <Tabs
        value={tab}
        onChange={(_event, next) => setTab(next)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{ mb: 2 }}
      >
        <Tab label="Active Listings" />
        <Tab label="Publish New" />
        <Tab label="Analytics" />
        <Tab label="Feed Settings" />
      </Tabs>

      {tab === 0 ? renderActiveListingsTab() : null}
      {tab === 1 ? renderPublishTab() : null}
      {tab === 2 ? renderAnalyticsTab() : null}
      {tab === 3 ? renderFeedSettingsTab() : null}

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
