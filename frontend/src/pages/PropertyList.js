import { useLocation, useNavigate } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  MenuItem,
  Snackbar,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import SearchIcon from "@mui/icons-material/Search";
import { extractList, getProperties, getUnits } from "../services/api";
import { useUser } from "../services/userContext";
import PropertyDialog from "../components/PropertyDialog";

const BASIC_UNIT_LIMIT = 10;
const BASIC_UNITS_BANNER_THRESHOLD = 8;
const BASIC_UNITS_BANNER_STORAGE_KEY = "property-basic-unit-limit-banner-dismissed";
const PROPERTY_TYPES = ["All Types", "Single Family", "Multifamily", "Commercial", "Self Storage", "Short-Term Rental"];
const TYPE_BADGE_COLORS = {
  "Single Family": "rgba(16,185,129,0.85)",
  "Multifamily": "rgba(59,130,246,0.85)",
  "Commercial": "rgba(168,85,247,0.85)",
  "Self Storage": "rgba(245,158,11,0.85)",
  "Short-Term Rental": "rgba(236,72,153,0.85)",
  "Residential": "rgba(16,185,129,0.85)",
};

const RESIDENCE_TYPE_FIELDS = ["unit_count", "unitCount", "total_units", "totalUnits", "units_count", "number_of_units"];
const VACANT_COUNT_FIELDS = [
  "vacant_count",
  "vacantCount",
  "vacant_units",
  "vacantUnits",
  "vacant_units_count",
  "vacantUnitsCount",
];
const OCCUPIED_COUNT_FIELDS = [
  "occupied_count",
  "occupiedCount",
  "occupied_units",
  "occupiedUnits",
  "occupied_units_count",
  "occupiedUnitsCount",
];

function toFiniteNumber(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return numeric;
}

function getPropertyTypeLabel(property) {
  return property?.property_type || property?.type || property?.category || property?.propertyType || "Residential";
}

function getPropertyUnitCount(property) {
  if (Array.isArray(property?.units)) {
    return property.units.length;
  }

  const raw = RESIDENCE_TYPE_FIELDS.map((field) => toFiniteNumber(property?.[field])).find((value) => value !== null);
  if (raw === null || raw === undefined) {
    return 0;
  }

  return Math.max(0, raw);
}

function getPropertyVacantCount(property) {
  if (Array.isArray(property?.units)) {
    return property.units.filter((unit) => unit?.is_available).length;
  }

  const raw = VACANT_COUNT_FIELDS.map((field) => toFiniteNumber(property?.[field])).find((value) => value !== null);
  if (raw === null || raw === undefined) {
    return null;
  }

  return Math.max(0, raw);
}

function getPropertyOccupiedCount(property) {
  const raw = OCCUPIED_COUNT_FIELDS.map((field) => toFiniteNumber(property?.[field])).find((value) => value !== null);
  if (raw === null || raw === undefined) {
    return null;
  }

  return Math.max(0, raw);
}

function getPropertyOccupancyFromRecord(property) {
  const unitCount = getPropertyUnitCount(property);

  if (Array.isArray(property?.units)) {
    const vacantCount = property.units.filter((unit) => unit?.is_available).length;
    const occupiedCount = Math.max(unitCount - vacantCount, 0);
    const occupancyPct = unitCount > 0 ? Math.round((occupiedCount / unitCount) * 100) : 0;
    return { unitCount, occupiedCount, vacantCount, occupancyPct };
  }

  const vacantFromRecord = getPropertyVacantCount(property);
  const occupiedFromRecord = getPropertyOccupiedCount(property);

  let occupiedCount = occupiedFromRecord;
  let vacantCount = vacantFromRecord;

  if (occupiedCount === null && vacantCount !== null && unitCount > 0) {
    occupiedCount = Math.max(unitCount - vacantCount, 0);
  } else if (vacantCount === null && occupiedCount !== null && unitCount > 0) {
    vacantCount = Math.max(unitCount - occupiedCount, 0);
  } else if (occupiedCount === null && vacantCount === null) {
    occupiedCount = 0;
    vacantCount = 0;
  }

  const cappedOccupied = unitCount > 0 ? Math.min(occupiedCount, unitCount) : occupiedCount;
  const cappedVacant = unitCount > 0 ? Math.min(vacantCount, unitCount - cappedOccupied) : vacantCount;
  const occupancyPct = unitCount > 0 ? Math.round((cappedOccupied / unitCount) * 100) : 0;

  return {
    unitCount,
    occupiedCount: Math.max(cappedOccupied, 0),
    vacantCount: Math.max(cappedVacant, 0),
    occupancyPct,
  };
}

const PropertyCard = ({ property, onOpen }) => {
  const occupancy = getPropertyOccupancyFromRecord(property);
  const { unitCount, occupiedCount, vacantCount, occupancyPct } = occupancy;
  const propertyType = getTypeLabel(getPropertyTypeLabel(property));
  const typeBadgeColor =
    TYPE_BADGE_COLORS[propertyType] || TYPE_BADGE_COLORS.Residential;
  const propertyPhoto =
    Array.isArray(property?.photos) && property.photos.length > 0
      ? property.photos[0]?.url || property.photos[0]?.image
      : null;

  return (
    <Box
      onClick={() => onOpen(property)}
      sx={{
        borderRadius: "12px",
        overflow: "hidden",
        border: 1,
        borderColor: "divider",
        bgcolor: "background.paper",
        cursor: "pointer",
        transition: "all 0.2s ease",
        display: "flex",
        flexDirection: "column",
        "&:hover": {
          borderColor: "rgba(0,0,0,0.15)",
          transform: "translateY(-2px)",
          boxShadow: "0 8px 24px rgba(0,0,0,0.06)",
        },
      }}
    >
      <Box sx={{ height: 130, position: "relative", overflow: "hidden" }}>
        {propertyPhoto ? (
          <Box
            component="img"
            src={propertyPhoto}
            alt={property.name}
            sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        ) : (
            <Box
              sx={{
                width: "100%",
                height: "100%",
                background: "linear-gradient(135deg, #4B4B5F 0%, #2a2a35 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
            <HomeWorkIcon sx={{ fontSize: 28, color: "text.disabled" }} />
          </Box>
        )}
        <Box
          sx={{
            position: "absolute",
            top: 8,
            left: 8,
            fontSize: "0.625rem",
            fontWeight: 700,
            letterSpacing: "0.04em",
            px: 1,
            py: 0.25,
            borderRadius: "4px",
            bgcolor: typeBadgeColor,
            color: "common.white",
            textTransform: "uppercase",
            backdropFilter: "blur(4px)",
          }}
        >
          {propertyType}
        </Box>
        {vacantCount > 0 ? (
          <Box
            sx={{
              position: "absolute",
              top: 8,
              right: 8,
              fontSize: "0.625rem",
              fontWeight: 700,
              px: 1,
              py: 0.25,
              borderRadius: "4px",
              bgcolor: "rgba(245,158,11,0.9)",
              color: "common.white",
              backdropFilter: "blur(4px)",
            }}
          >
            {vacantCount} vacant
          </Box>
        ) : null}
      </Box>

      <Box sx={{ px: 1.8, pt: 1.5, flex: 1 }}>
        <Typography
          sx={{
            fontSize: "0.875rem",
            fontWeight: 700,
            color: "text.primary",
            lineHeight: 1.3,
            mb: 0.25,
          }}
        >
          {property.name}
        </Typography>
        <Typography sx={{ fontSize: "0.72rem", color: "text.disabled", lineHeight: 1.4 }}>
          {formatAddress(property)}
        </Typography>
      </Box>

      <Box sx={{ px: 1.8, pb: 1.5, pt: 1 }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.6 }}>
          <Typography sx={{ fontSize: "0.7rem", color: "text.secondary" }}>
            <Box component="span" sx={{ fontWeight: 700, color: "text.primary" }}>
              {occupiedCount}
            </Box>
            <Box component="span" sx={{ color: "text.disabled" }}>
              {" "}
              / {unitCount} units
            </Box>
          </Typography>
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, width: "100%" }}>
          <Box sx={{ flex: 1, height: 3, bgcolor: "action.hover", borderRadius: 4, overflow: "hidden" }}>
            <Box
              sx={{
                width: `${occupancyPct}%`,
                height: "100%",
                borderRadius: 4,
                bgcolor: occupancyColor(occupancyPct),
                transition: "width 0.3s ease",
              }}
            />
          </Box>
          <Typography
            sx={{
              fontSize: "0.66rem",
              fontWeight: 600,
              minWidth: 28,
              textAlign: "right",
              color: occupancyColor(occupancyPct),
            }}
          >
            {occupancyPct}%
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};

function formatAddress(item) {
  const cityStateZip = [item?.city || "", item?.state || "", item?.zip_code || ""].filter(Boolean).join(" ").trim();
  return [item?.address_line1, item?.address_line2, cityStateZip]
    .filter(Boolean)
    .join(", ");
}

function normalizeType(value) {
  return String(value || "").trim().toLowerCase();
}

function getTypeLabel(value) {
  const valueLower = normalizeType(value);
  if (!valueLower) return "";
  return `${valueLower.charAt(0).toUpperCase()}${valueLower.slice(1)}`;
}

function occupancyColor(occupancyPct) {
  if (occupancyPct === 100) return "#22c55e";
  if (occupancyPct >= 75) return "#f59e0b";
  return "#ef4444";
}

const isUnitOccupied = (unit) => {
  if (!unit) return false;
  if (normalizeType(unit?.lease_status) === "active") return true;
  if (unit?.current_tenant) return true;
  return unit?.is_available === false;
};

const getOccupancyStatsForUnits = (propertyUnits) => {
  const total = propertyUnits.length;
  const occupied = propertyUnits.filter(isUnitOccupied).length;
  const vacant = total - occupied;
  const occupancyPct = total > 0 ? Math.round((occupied / total) * 100) : 0;
  const monthlyRevenue = propertyUnits
    .filter(isUnitOccupied)
    .reduce((sum, unit) => sum + Number.parseFloat(unit?.rent_amount || 0), 0);

  return { total, occupied, vacant, occupancyPct, monthlyRevenue };
};

function PropertyList() {
  const { organization, user } = useUser();
  const [properties, setProperties] = useState([]);
  const [units, setUnits] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All Types");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState("view");
  const [dialogProperty, setDialogProperty] = useState(null);

  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });
  const [basicUnitsBannerDismissed, setBasicUnitsBannerDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.sessionStorage.getItem(BASIC_UNITS_BANNER_STORAGE_KEY) === "1";
  });

  const location = useLocation();
  const navigate = useNavigate();

  const loadPortfolio = async () => {
    try {
      setError("");
      const [propertiesRes, unitsRes] = await Promise.all([
        getProperties(),
        getUnits(),
      ]);
      setProperties(extractList(propertiesRes.data));
      setUnits(extractList(unitsRes.data));
    } catch (err) {
      setError("Unable to load property portfolio.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortfolio();
  }, []);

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

  const unitsByProperty = useMemo(() => {
    const map = {};
    units.forEach((unit) => {
      const propertyId = Number(unit?.property);
      if (!Number.isFinite(propertyId)) return;
      if (!map[propertyId]) map[propertyId] = [];
      map[propertyId].push(unit);
    });
    return map;
  }, [units]);

  const getPropertyUnits = (propertyId) => unitsByProperty[Number(propertyId)] || [];

  const propertiesWithUnits = useMemo(() => {
    if (properties.length === 0) return [];
    return properties.map((property) => {
      const propertyUnits = getPropertyUnits(property.id);
      if (!Array.isArray(propertyUnits) || propertyUnits.length === 0) return property;
      return { ...property, units: propertyUnits };
    });
  }, [properties, getPropertyUnits]);

  const filteredProperties = useMemo(() => {
    const query = search.trim().toLowerCase();
    return propertiesWithUnits.filter((property) => {
      if (typeFilter !== "All Types") {
        const propertyType = String(getPropertyTypeLabel(property)).trim().toLowerCase();
        if (propertyType !== String(typeFilter).trim().toLowerCase()) return false;
      }
      if (!query) return true;
      const haystack = [
        property?.name,
        property?.city,
        property?.address_line1,
        property?.address_line2,
        property?.state,
        property?.zip_code,
      ]
        .map((value) => String(value || "").toLowerCase())
        .join(" ");
      return haystack.includes(query);
    });
  }, [propertiesWithUnits, search, typeFilter]);

  const totalUnits = propertiesWithUnits.reduce((sum, property) => sum + getPropertyUnitCount(property), 0);
  const totalVacant = propertiesWithUnits.reduce(
    (sum, property) => sum + getPropertyOccupancyFromRecord(property).vacantCount,
    0
  );
  const planRaw =
    organization?.plan_name ||
    organization?.plan?.name ||
    organization?.plan ||
    user?.organization?.plan_name ||
    user?.organization?.plan?.name ||
    user?.organization?.plan ||
    "";
  const lowerPlan = String(planRaw || "").trim().toLowerCase();
  const shouldShowBasicUnitsBanner =
    lowerPlan === "basic" &&
    totalUnits >= BASIC_UNITS_BANNER_THRESHOLD &&
    !basicUnitsBannerDismissed;

  const handleCloseSnackbar = (_, reason) => {
    if (reason === "clickaway") return;
    setSnackbar((prev) => ({ ...prev, open: false }));
  };

  const dismissBasicUnitsBanner = () => {
    setBasicUnitsBannerDismissed(true);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(BASIC_UNITS_BANNER_STORAGE_KEY, "1");
    }
  };
  const openPropertyDialog = (property) => {
    setDialogProperty(property);
    setDialogMode("view");
    setDialogOpen(true);
  };

  const openCreatePropertyDialog = () => {
    setDialogProperty(null);
    setDialogMode("create");
    setDialogOpen(true);
  };

  if (loading) {
    return (
      <Box sx={{ minHeight: "70vh", display: "grid", placeItems: "center" }}>
        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1.2 }}>
          <CircularProgress />
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            Loading...
          </Typography>
        </Box>
      </Box>
    );
  }

  return (
    <Box sx={{ color: "text.primary", px: { xs: 2, md: 3 }, py: 2.5 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2.5 }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700, color: "text.primary", fontSize: "1.25rem" }}>
            Properties
          </Typography>
          <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.25, fontSize: "0.78rem" }}>
            {properties.length} properties {"\u00B7"} {totalUnits} units {"\u00B7"}{" "}
            {totalVacant > 0 ? (
              <Box component="span" sx={{ color: "#f59e0b", fontWeight: 600 }}>
                {totalVacant} vacant
              </Box>
            ) : (
              <Box component="span" sx={{ color: "#22c55e", fontWeight: 600 }}>
                All occupied
              </Box>
            )}
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={openCreatePropertyDialog}
          sx={{
            bgcolor: "#111118",
            color: "common.white",
            fontWeight: 600,
            textTransform: "none",
            borderRadius: "10px",
            px: 2.5,
            py: 1.2,
            fontSize: "0.85rem",
            boxShadow: "none",
              "&:hover": { bgcolor: "#2a2a35", boxShadow: "none" },
          }}
        >
          Add Property
        </Button>
      </Box>

      {shouldShowBasicUnitsBanner ? (
        <Box
          sx={{
            mb: 2.2,
            px: 1.2,
            py: 0.9,
            borderRadius: "10px",
            border: 1,
            borderColor: "divider",
            backgroundColor: "action.selected",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 0.8,
            flexWrap: "wrap",
          }}
        >
          <Typography sx={{ color: "text.secondary", fontSize: 12.5 }}>
            You're using {totalUnits} of {BASIC_UNIT_LIMIT} units on the Basic plan. Upgrade to Pro for unlimited
            units.
          </Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.25, ml: "auto" }}>
            <Button
              size="small"
              onClick={() => navigate("/settings?tab=billing")}
              sx={{
                color: "text.secondary",
                fontWeight: 600,
                textTransform: "none",
                minWidth: "auto",
                px: 0.8,
              }}
            >
              Upgrade
            </Button>
            <IconButton
              size="small"
              onClick={dismissBasicUnitsBanner}
              sx={{ color: "text.secondary", p: 0.4 }}
              aria-label="Dismiss unit plan banner"
            >
              <CloseIcon sx={{ fontSize: 16 }} />
            </IconButton>
          </Box>
        </Box>
      ) : null}
      {error ? (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      ) : null}

      <Box sx={{ display: "flex", gap: 1.2, mb: 2.5, alignItems: "center" }}>
        <TextField
          placeholder="Search properties..."
          size="small"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          sx={{
            flex: "1 1 auto",
            maxWidth: 300,
            "& .MuiOutlinedInput-root": {
              borderRadius: "8px",
              fontSize: "0.82rem",
                "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                  borderColor: "#6B6B80",
                },
                "&:hover .MuiOutlinedInput-notchedOutline": {
                  borderColor: "#6B6B80",
                },
            },
          }}
          InputProps={{
            startAdornment: <SearchIcon sx={{ color: "text.disabled", fontSize: 18, mr: 0.5 }} />,
          }}
        />
        <TextField
          select
          size="small"
          value={typeFilter}
          onChange={(event) => setTypeFilter(event.target.value)}
          sx={{
            minWidth: 160,
            "& .MuiOutlinedInput-root": {
              borderRadius: "8px",
              fontSize: "0.82rem",
                "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                  borderColor: "#6B6B80",
                },
                "&:hover .MuiOutlinedInput-notchedOutline": {
                  borderColor: "#6B6B80",
                },
            },
          }}
        >
          {PROPERTY_TYPES.map((type) => (
            <MenuItem key={type} value={type} sx={{ fontSize: "0.82rem" }}>
              {type !== "All Types" && (
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    mr: 1,
                    flexShrink: 0,
                    bgcolor: TYPE_BADGE_COLORS[type] || "text.disabled",
                    display: "inline-block",
                  }}
                />
              )}
              {type}
            </MenuItem>
          ))}
        </TextField>

        <Typography sx={{ ml: "auto", fontSize: "0.75rem", color: "text.disabled" }}>
          {filteredProperties.length} propert{filteredProperties.length !== 1 ? "ies" : "y"}
        </Typography>
      </Box>

      {properties.length === 0 ? (
        <Box
          sx={{
            border: 1,
            borderColor: "divider",
            borderRadius: 3,
            p: 8,
            textAlign: "center",
            backgroundColor: "action.hover",
          }}
        >
          <HomeWorkIcon sx={{ fontSize: 64, color: "text.disabled", mb: 2 }} />
          <Typography variant="h6" sx={{ color: "text.primary", mb: 1 }}>
            No properties yet
          </Typography>
          <Typography sx={{ color: "text.secondary", mb: 3 }}>
            Add your first property to start building your portfolio
          </Typography>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={openCreatePropertyDialog}
            sx={{
              bgcolor: "#111118",
              color: "common.white",
              fontWeight: 600,
              textTransform: "none",
              borderRadius: "10px",
              px: 2.5,
              py: 1.2,
            fontSize: "0.85rem",
            boxShadow: "none",
            "&:hover": { bgcolor: "#2a2a35", boxShadow: "none" },
          }}
        >
            Add Property
          </Button>
        </Box>
      ) : filteredProperties.length === 0 ? (
        <Alert severity="info" sx={{ borderRadius: 2 }}>
          No properties match this search or type filter.
        </Alert>
      ) : (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(3, 1fr)", lg: "repeat(4, 1fr)" },
            gap: 2,
          }}
        >
          {filteredProperties.map((property) => (
            <PropertyCard key={property.id} property={property} onOpen={openPropertyDialog} />
          ))}
          <Box
            onClick={openCreatePropertyDialog}
            sx={{
              borderRadius: "12px",
              border: "2px dashed",
              borderColor: "divider",
              bgcolor: "background.paper",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
                minHeight: 0,
                height: "100%",
                cursor: "pointer",
              transition: "all 0.2s",
              gap: 1,
              "&:hover": {
                borderColor: "rgba(0,0,0,0.2)",
                bgcolor: "rgba(0,0,0,0.02)",
              },
            }}
          >
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: "50%",
                bgcolor: "rgba(0,0,0,0.06)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <AddIcon sx={{ color: "#6B6B80", fontSize: 20 }} />
            </Box>
            <Typography sx={{ fontSize: "0.82rem", fontWeight: 600, color: "text.secondary" }}>
              Add Property
            </Typography>
          </Box>
        </Box>
      )}

      <PropertyDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        mode={dialogMode}
        property={dialogProperty}
        onSaved={() => {
          setDialogOpen(false);
          loadPortfolio();
        }}
      />

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3500}
        onClose={handleCloseSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert onClose={handleCloseSnackbar} severity={snackbar.severity} sx={{ width: "100%" }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default PropertyList;



