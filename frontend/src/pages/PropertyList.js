import { useLocation, useNavigate } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  alpha,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  Drawer,
  FormControlLabel,
  IconButton,
  MenuItem,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import ArrowBack from "@mui/icons-material/ArrowBack";
import CloseIcon from "@mui/icons-material/Close";
import AddPhotoAlternateIcon from "@mui/icons-material/AddPhotoAlternate";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import SearchIcon from "@mui/icons-material/Search";
import { formatBedroomLabel } from "../utils/unitDisplay";
import {
  createLease,
  deleteProperty,
  extractList,
  getLeases,
  getProperties,
  getPropertyPhotos,
  getTenants,
  getUnits,
  uploadPropertyPhoto,
  deletePropertyPhoto,
  updateUnit,
} from "../services/api";
import { useUser } from "../services/userContext";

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
          borderColor: "rgba(124,92,252,0.25)",
          transform: "translateY(-2px)",
          boxShadow: "0 8px 24px rgba(124,92,252,0.07)",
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
                background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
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

function formatCurrency(value) {
  const amount = Number.parseFloat(value);
  if (Number.isNaN(amount)) return "$0";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Math.max(0, amount));
}

function formatCurrencyWithCents(value) {
  const amount = Number.parseFloat(value);
  if (Number.isNaN(amount)) return "$0.00";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Math.max(0, amount));
}

function formatDate(value) {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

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

function getUnitSpecs(unit) {
  const specs = [];
  specs.push(formatBedroomLabel(unit?.bedrooms));
  if (unit?.bathrooms !== null && unit?.bathrooms !== undefined) specs.push(`${unit.bathrooms} BA`);
  if (unit?.square_feet !== null && unit?.square_feet !== undefined) specs.push(`${unit.square_feet} sqft`);
  return specs.length > 0 ? specs.join(" \u2022 ") : "Specs coming soon";
}

function buildUnitPayload(unit, updates = {}) {
  return {
    property: unit?.property,
    unit_number: String(updates.unit_number ?? unit?.unit_number ?? ""),
    bedrooms: Number(updates.bedrooms ?? unit?.bedrooms ?? 0),
    bathrooms: Number(updates.bathrooms ?? unit?.bathrooms ?? 0),
    square_feet: Number(updates.square_feet ?? unit?.square_feet ?? 0),
    rent_amount: Number(updates.rent_amount ?? unit?.rent_amount ?? 0),
    is_available: Boolean(updates.is_available ?? unit?.is_available ?? true),
    is_listed: Boolean(updates.is_listed ?? unit?.is_listed ?? false),
    listing_title: String(updates.listing_title ?? unit?.listing_title ?? ""),
    listing_description: String(updates.listing_description ?? unit?.listing_description ?? ""),
    listing_photos: Array.isArray(updates.listing_photos ?? unit?.listing_photos)
      ? updates.listing_photos ?? unit?.listing_photos
      : [],
    listing_amenities: Array.isArray(updates.listing_amenities ?? unit?.listing_amenities)
      ? updates.listing_amenities ?? unit?.listing_amenities
      : [],
    listing_available_date: updates.listing_available_date ?? unit?.listing_available_date ?? null,
    listing_lease_term: String(updates.listing_lease_term ?? unit?.listing_lease_term ?? ""),
    listing_deposit: updates.listing_deposit ?? unit?.listing_deposit ?? null,
    listing_contact_email: String(updates.listing_contact_email ?? unit?.listing_contact_email ?? ""),
    listing_contact_phone: String(updates.listing_contact_phone ?? unit?.listing_contact_phone ?? ""),
  };
}

function occupancyColor(occupancyPct) {
  if (occupancyPct === 100) return "#22c55e";
  if (occupancyPct >= 75) return "#f59e0b";
  return "#ef4444";
}

function PropertyList() {
  const { organization, user } = useUser();
  const [properties, setProperties] = useState([]);
  const [units, setUnits] = useState([]);
  const [leases, setLeases] = useState([]);
  const [tenants, setTenants] = useState([]);

  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All Types");

  const [selectedProperty, setSelectedProperty] = useState(null);
  const [selectedUnitId, setSelectedUnitId] = useState(null);
  const [drawerMode, setDrawerMode] = useState("units");
  const [propertyPhotos, setPropertyPhotos] = useState([]);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);

  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });
  const [basicUnitsBannerDismissed, setBasicUnitsBannerDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.sessionStorage.getItem(BASIC_UNITS_BANNER_STORAGE_KEY) === "1";
  });
  const [editUnitOpen, setEditUnitOpen] = useState(false);
  const [editUnitSaving, setEditUnitSaving] = useState(false);
  const [editUnitData, setEditUnitData] = useState({
    unit_number: "",
    bedrooms: "",
    bathrooms: "",
    square_feet: "",
    rent_amount: "",
    is_available: true,
    is_listed: false,
  });

  const [createLeaseOpen, setCreateLeaseOpen] = useState(false);
  const [leaseSaving, setLeaseSaving] = useState(false);
  const [leaseForm, setLeaseForm] = useState({
    tenant: "",
    start_date: "",
    end_date: "",
    monthly_rent: "",
    security_deposit: "",
    is_active: true,
  });

  const location = useLocation();
  const navigate = useNavigate();

  const loadPortfolio = async () => {
    try {
      setError("");
      const [propertiesRes, unitsRes, leasesRes, tenantsRes] = await Promise.all([
        getProperties(),
        getUnits(),
        getLeases(),
        getTenants(),
      ]);
      setProperties(extractList(propertiesRes.data));
      setUnits(extractList(unitsRes.data));
      setLeases(extractList(leasesRes.data));
      setTenants(extractList(tenantsRes.data));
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

  const activeLeasesByUnit = useMemo(() => {
    const map = {};
    leases.forEach((lease) => {
      const unitId = Number(lease?.unit);
      if (!unitId || !lease?.is_active) return;
      if (!map[unitId]) map[unitId] = [];
      map[unitId].push(lease);
    });
    Object.keys(map).forEach((unitId) => {
      map[unitId] = map[unitId].sort((a, b) => {
        const aUpdated = Date.parse(a?.updated_at || a?.created_at || "");
        const bUpdated = Date.parse(b?.updated_at || b?.created_at || "");
        if (Number.isNaN(aUpdated) && Number.isNaN(bUpdated)) return 0;
        if (Number.isNaN(aUpdated)) return 1;
        if (Number.isNaN(bUpdated)) return -1;
        return bUpdated - aUpdated;
      });
    });
    return map;
  }, [leases]);

  const tenantsById = useMemo(() => {
    const map = {};
    tenants.forEach((tenant) => {
      map[Number(tenant?.id)] = tenant;
    });
    return map;
  }, [tenants]);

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

  const getActiveLease = (unitId) => {
    return (activeLeasesByUnit[Number(unitId)] || [])[0] || null;
  };

  const isUnitOccupied = (unit) => {
    if (!unit) return false;
    if (normalizeType(unit?.lease_status) === "active") return true;
    if (unit?.current_tenant) return true;
    if (getActiveLease(unit?.id)) return true;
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

  const filteredProperties = useMemo(() => {
    const query = search.trim().toLowerCase();
    return properties.filter((property) => {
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
  }, [properties, search, typeFilter]);

  const resolvedSelectedProperty = useMemo(() => {
    if (!selectedProperty) return null;
    return properties.find((property) => String(property.id) === String(selectedProperty.id)) || selectedProperty;
  }, [properties, selectedProperty]);

  const selectedPropertyStats = useMemo(() => {
    if (!resolvedSelectedProperty) return null;
    return getOccupancyStatsForUnits(getPropertyUnits(resolvedSelectedProperty.id));
  }, [getOccupancyStatsForUnits, getPropertyUnits, resolvedSelectedProperty]);

  const selectedPropertyUnits = useMemo(() => {
    if (!resolvedSelectedProperty) return [];
    return getPropertyUnits(resolvedSelectedProperty.id);
  }, [getPropertyUnits, resolvedSelectedProperty]);

  const selectedUnit = useMemo(() => {
    if (!selectedUnitId) return null;
    return units.find((unit) => String(unit.id) === String(selectedUnitId)) || null;
  }, [selectedUnitId, units]);

  const selectedUnitLease = useMemo(() => {
    if (!selectedUnit) return null;
    return getActiveLease(selectedUnit.id);
  }, [getActiveLease, selectedUnit]);

  const selectedUnitTenant = useMemo(() => {
    if (!selectedUnitLease) return null;
    return (
      selectedUnitLease.tenant_detail ||
      tenantsById[Number(selectedUnitLease.tenant)] ||
      null
    );
  }, [selectedUnitLease, tenantsById]);

  const totalUnits = properties.reduce((sum, property) => sum + getPropertyUnitCount(property), 0);
  const totalVacant = properties.reduce(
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

  const showSnackbar = (message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  };

  const handleCloseSnackbar = (_, reason) => {
    if (reason === "clickaway") return;
    setSnackbar((prev) => ({ ...prev, open: false }));
  };

  const loadPropertyPhotos = async (propertyId) => {
    if (!propertyId) {
      setPropertyPhotos([]);
      return;
    }
    try {
      setPhotosLoading(true);
      const response = await getPropertyPhotos(propertyId);
      setPropertyPhotos(Array.isArray(response.data) ? response.data : response.data?.results || []);
    } catch (err) {
      setPropertyPhotos([]);
    } finally {
      setPhotosLoading(false);
    }
  };

  const dismissBasicUnitsBanner = () => {
    setBasicUnitsBannerDismissed(true);
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(BASIC_UNITS_BANNER_STORAGE_KEY, "1");
    }
  };

  const openDrawerForProperty = (property) => {
    setSelectedProperty(property);
    setSelectedUnitId(null);
    setDrawerMode("units");
    loadPropertyPhotos(property?.id);
  };

  const closeDrawer = () => {
    setSelectedProperty(null);
    setSelectedUnitId(null);
    setDrawerMode("units");
    setPropertyPhotos([]);
  };

  const handleUploadPropertyPhoto = async (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0 || !resolvedSelectedProperty) return;

    try {
      setPhotoUploading(true);
      for (const file of files) {
        await uploadPropertyPhoto(resolvedSelectedProperty.id, file);
      }
      showSnackbar("Photos uploaded successfully.");
      loadPropertyPhotos(resolvedSelectedProperty.id);
    } catch (err) {
      showSnackbar("Failed to upload photos.", "error");
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleDeletePropertyPhoto = async (photoId) => {
    try {
      await deletePropertyPhoto(photoId);
      setPropertyPhotos((previousPhotos) =>
        previousPhotos.filter((photo) => photo.id !== photoId)
      );
      showSnackbar("Photo deleted.");
    } catch (err) {
      showSnackbar("Failed to delete photo.", "error");
    }
  };

  const openUnitDetail = (unit, event) => {
    event?.stopPropagation?.();
    setSelectedUnitId(unit?.id);
    setDrawerMode("unit");
  };

  const goBackToUnits = () => {
    setSelectedUnitId(null);
    setDrawerMode("units");
  };

  const handleDeleteProperty = async (propertyId) => {
    try {
      setActionBusy(true);
      await deleteProperty(propertyId);
      if (resolvedSelectedProperty?.id === propertyId) closeDrawer();
      await loadPortfolio();
      showSnackbar("Property deleted successfully.", "success");
    } catch (err) {
      showSnackbar("Failed to delete property.", "error");
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenEditProperty = (property, event) => {
    event?.stopPropagation?.();
    navigate(`/properties/${property.id}/edit`);
  };

  const handleOpenEditUnit = (event) => {
    event?.stopPropagation?.();
    if (!selectedUnit) return;
    setEditUnitData({
      unit_number: selectedUnit.unit_number || "",
      bedrooms: String(selectedUnit.bedrooms ?? ""),
      bathrooms: String(selectedUnit.bathrooms ?? ""),
      square_feet: String(selectedUnit.square_feet ?? ""),
      rent_amount: String(selectedUnit.rent_amount ?? ""),
      is_available: Boolean(selectedUnit.is_available),
      is_listed: Boolean(selectedUnit.is_listed),
    });
    setEditUnitOpen(true);
  };

  const handleSaveUnit = async () => {
    if (!selectedUnit) return;
    try {
      setEditUnitSaving(true);
      const payload = buildUnitPayload(selectedUnit, {
        unit_number: editUnitData.unit_number,
        bedrooms: editUnitData.bedrooms,
        bathrooms: editUnitData.bathrooms,
        square_feet: editUnitData.square_feet,
        rent_amount: editUnitData.rent_amount,
        is_available: editUnitData.is_available,
        is_listed: editUnitData.is_listed,
      });
      await updateUnit(selectedUnit.id, payload);
      setEditUnitOpen(false);
      await loadPortfolio();
      showSnackbar("Unit updated successfully.");
    } catch (err) {
      showSnackbar("Unable to update unit.", "error");
    } finally {
      setEditUnitSaving(false);
    }
  };

  const handleToggleListing = async () => {
    if (!selectedUnit) return;
    try {
      setActionBusy(true);
      const payload = buildUnitPayload(selectedUnit, { is_listed: !selectedUnit.is_listed });
      await updateUnit(selectedUnit.id, payload);
      showSnackbar(selectedUnit.is_listed ? "Unit unlisted." : "Unit listed.");
      await loadPortfolio();
    } catch (err) {
      showSnackbar("Unable to update listing status.", "error");
    } finally {
      setActionBusy(false);
    }
  };

  const handleOpenCreateLease = () => {
    if (!selectedUnit) return;
    setLeaseForm({
      tenant: "",
      start_date: "",
      end_date: "",
      monthly_rent: String(selectedUnit.rent_amount || ""),
      security_deposit: "",
      is_active: true,
    });
    setCreateLeaseOpen(true);
  };

  const handleCreateLease = async () => {
    if (!selectedUnit) return;
    if (!leaseForm.tenant || !leaseForm.start_date || !leaseForm.end_date) {
      showSnackbar("Select tenant and lease dates before saving.", "error");
      return;
    }

    try {
      setLeaseSaving(true);
      await createLease({
        unit: selectedUnit.id,
        tenant: Number(leaseForm.tenant),
        start_date: leaseForm.start_date,
        end_date: leaseForm.end_date,
        monthly_rent: Number(leaseForm.monthly_rent || selectedUnit.rent_amount || 0),
        security_deposit: Number(leaseForm.security_deposit || 0),
        is_active: Boolean(leaseForm.is_active),
      });
      setCreateLeaseOpen(false);
      await loadPortfolio();
      showSnackbar("Lease created successfully.");
      goBackToUnits();
    } catch (err) {
      showSnackbar("Unable to create lease.", "error");
    } finally {
      setLeaseSaving(false);
    }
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
            {properties.length} properties {"·"} {totalUnits} units {"·"}{" "}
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
          onClick={() => navigate("/properties/add")}
          sx={{
            bgcolor: "#7C5CFC",
            color: "common.white",
            fontWeight: 600,
            textTransform: "none",
            borderRadius: "10px",
            px: 2.5,
            py: 1.2,
            fontSize: "0.85rem",
            boxShadow: "none",
              "&:hover": { bgcolor: "#6a4de0", boxShadow: "none" },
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
          <Typography sx={{ color: "primary.main", fontSize: 12.5 }}>
            You're using {totalUnits} of {BASIC_UNIT_LIMIT} units on the Basic plan. Upgrade to Pro for unlimited
            units.
          </Typography>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.25, ml: "auto" }}>
            <Button
              size="small"
              onClick={() => navigate("/settings?tab=billing")}
              sx={{
                color: "primary.main",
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
              sx={{ color: "primary.main", p: 0.4 }}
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
            onClick={() => navigate("/properties/add")}
            sx={{
              bgcolor: "#7C5CFC",
              color: "common.white",
              fontWeight: 600,
              textTransform: "none",
              borderRadius: "10px",
              px: 2.5,
              py: 1.2,
            fontSize: "0.85rem",
            boxShadow: "none",
            "&:hover": { bgcolor: "#6a4de0", boxShadow: "none" },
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
            <PropertyCard key={property.id} property={property} onOpen={openDrawerForProperty} />
          ))}
          <Box
            onClick={() => navigate("/properties/add")}
            sx={{
              borderRadius: "12px",
              border: "2px dashed",
              borderColor: "divider",
              bgcolor: "background.paper",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
                minHeight: 260,
                cursor: "pointer",
              transition: "all 0.2s",
              gap: 1,
              "&:hover": {
                borderColor: "rgba(124,92,252,0.3)",
                bgcolor: "rgba(124,92,252,0.03)",
              },
            }}
          >
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: "50%",
                bgcolor: "rgba(124,92,252,0.08)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <AddIcon sx={{ color: "#7C5CFC", fontSize: 20 }} />
            </Box>
            <Typography sx={{ fontSize: "0.82rem", fontWeight: 600, color: "text.secondary" }}>
              Add Property
            </Typography>
          </Box>
        </Box>
      )}

      <Drawer
        anchor="right"
        open={Boolean(resolvedSelectedProperty)}
        onClose={closeDrawer}
        PaperProps={{
          sx: {
            width: { xs: "100%", md: "600px" },
            backgroundColor: "background.default",
            color: "text.primary",
          },
        }}
      >
        {resolvedSelectedProperty ? (
          <Box>
            <Box sx={{ p: 3, borderBottom: 1, borderBottomColor: "divider" }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 1 }}>
                <Box>
                  <Typography variant="h5" sx={{ color: "text.primary", fontWeight: 700 }}>
                    {resolvedSelectedProperty.name}
                  </Typography>
                  <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
                    {formatAddress(resolvedSelectedProperty)}
                  </Typography>
                  <Chip
                    size="small"
                    label={getTypeLabel(resolvedSelectedProperty.property_type) || "Type"}
                    sx={{
                      mt: 1,
                      backgroundColor: TYPE_BADGE_COLORS[getTypeLabel(getPropertyTypeLabel(resolvedSelectedProperty))] || TYPE_BADGE_COLORS.Residential,
                      color: "common.white",
                      fontWeight: 600,
                    }}
                  />
                  <IconButton onClick={closeDrawer} sx={{ mt: -0.75, color: "text.secondary" }}>
                    <CloseIcon />
                  </IconButton>
                  </Box>
                </Box>
              </Box>

            {selectedPropertyStats ? (
              <>
                <Box sx={{ px: 3, py: 2, backgroundColor: "action.hover" }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
                    Property Stats
                  </Typography>
                  <Stack direction="row" spacing={2} flexWrap="wrap">
                    <Box sx={{ flex: 1, minWidth: 130 }}>
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        Total Units
                      </Typography>
                      <Typography variant="body1" sx={{ color: "text.primary", fontWeight: 700 }}>
                        {selectedPropertyStats.total}
                      </Typography>
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 130 }}>
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        Occupied
                      </Typography>
                      <Typography variant="body1" sx={{ color: "#22c55e", fontWeight: 700 }}>
                        {selectedPropertyStats.occupied}
                      </Typography>
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 130 }}>
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        Vacant
                      </Typography>
                      <Typography variant="body1" sx={{ color: "#f59e0b", fontWeight: 700 }}>
                        {selectedPropertyStats.vacant}
                      </Typography>
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 130 }}>
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        Monthly Revenue
                      </Typography>
                      <Typography variant="body1" sx={{ color: "primary.main", fontWeight: 700 }}>
                        {formatCurrency(selectedPropertyStats.monthlyRevenue)}
                      </Typography>
                    </Box>
                  </Stack>

                  <Box sx={{ mt: 2 }}>
                    <Box
                      sx={{
                        width: "100%",
                        height: 6,
                        backgroundColor: (theme) => alpha(theme.palette.divider, 0.3),
                        borderRadius: 2,
                      }}
                    >
                      <Box
                        sx={{
                          width: `${selectedPropertyStats.occupancyPct}%`,
                          height: "100%",
                          backgroundColor: occupancyColor(selectedPropertyStats.occupancyPct),
                          borderRadius: 2,
                          transition: "width 0.3s",
                        }}
                      />
                    </Box>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {selectedPropertyStats.occupancyPct}% occupied
                    </Typography>
                  </Box>
                </Box>

                <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider" }}>
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      mb: 1.5,
                    }}
                  >
                    <Typography variant="subtitle2" sx={{ fontWeight: 600, color: "text.primary" }}>
                      Property Photos
                    </Typography>
                    <Button
                      variant="outlined"
                      component="label"
                      size="small"
                      startIcon={photoUploading ? <CircularProgress size={14} /> : <AddPhotoAlternateIcon sx={{ fontSize: 16 }} />}
                      disabled={photoUploading}
                      sx={{
                        borderStyle: "dashed",
                        borderColor: "divider",
                        color: "text.secondary",
                        textTransform: "none",
                        fontSize: "0.75rem",
                        "&:hover": { borderColor: "primary.main", color: "primary.main" },
                      }}
                    >
                      {photoUploading ? "Uploading..." : "Add Photos"}
                      <input
                        type="file"
                        hidden
                        multiple
                        accept="image/*"
                        onChange={handleUploadPropertyPhoto}
                      />
                    </Button>
                  </Box>
                  {photosLoading ? (
                    <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
                      <CircularProgress size={24} />
                    </Box>
                  ) : propertyPhotos.length > 0 ? (
                    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1 }}>
                      {propertyPhotos.map((photo) => (
                        <Box
                          key={photo.id}
                          sx={{
                            position: "relative",
                            borderRadius: 1.5,
                            overflow: "hidden",
                            aspectRatio: "4/3",
                            border: 1,
                            borderColor: "divider",
                            backgroundColor: "background.paper",
                          }}
                        >
                          <Box
                            component="img"
                            src={photo.url || photo.image}
                            alt={photo.caption || "Property photo"}
                            sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                          />
                          <IconButton
                            size="small"
                            onClick={() => handleDeletePropertyPhoto(photo.id)}
                            sx={{
                              position: "absolute",
                              top: 4,
                              right: 4,
                              bgcolor: "background.paper",
                              color: "text.primary",
                              width: 22,
                              height: 22,
                              "&:hover": { bgcolor: "primary.main", color: "background.paper" },
                            }}
                          >
                            <CloseIcon sx={{ fontSize: 13 }} />
                          </IconButton>
                          {photo.is_primary ? (
                            <Box
                              sx={{
                                position: "absolute",
                                bottom: 4,
                                left: 4,
                                bgcolor: "primary.main",
                                color: "background.paper",
                                fontSize: "0.6rem",
                                fontWeight: 700,
                                px: 0.8,
                                py: 0.15,
                                borderRadius: 0.5,
                              }}
                            >
                              Primary
                            </Box>
                          ) : null}
                        </Box>
                      ))}
                    </Box>
                  ) : (
                    <Box sx={{ py: 2, textAlign: "center" }}>
                      <Typography variant="body2" sx={{ color: "text.secondary", fontSize: "0.8rem" }}>
                        No photos yet. Add photos to show on all unit listings.
                      </Typography>
                    </Box>
                  )}
                </Box>

                <Box sx={{ px: 3, py: 2 }}>
                  <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
                    <Typography variant="subtitle2" sx={{ color: "text.primary", fontWeight: 600 }}>
                      Units
                    </Typography>
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {selectedPropertyUnits.length} total
                    </Typography>
                  </Box>

                  {drawerMode === "units" ? (
                    <>
                      {selectedPropertyUnits.length === 0 ? (
                        <Typography sx={{ color: "text.secondary" }}>No units found for this property.</Typography>
                      ) : (
                        <Box>
                          {selectedPropertyUnits.map((unit) => {
                            const occupied = isUnitOccupied(unit);
                            const unitLease = getActiveLease(unit.id);
                            const tenant =
                              unit.current_tenant_detail ||
                              (unitLease
                                ? unitLease.tenant_detail || tenantsById[Number(unitLease?.tenant)]
                                : null);

                            const statusLabel = occupied ? "Occupied" : unit.is_listed ? "Listed" : "Vacant";
                            const statusColor = occupied ? "success" : unit.is_listed ? "info" : "warning";

                            return (
                              <Box
                                key={unit.id}
                                onClick={(event) => openUnitDetail(unit, event)}
                                sx={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  p: 2,
                                  mb: 1,
                                  borderRadius: "12px",
                                  backgroundColor: "action.hover",
                                  border: 1,
                                  borderColor: "divider",
                                  cursor: "pointer",
                                  '&:hover': {
                                    backgroundColor: "action.selected",
                                  },
                                }}
                              >
                                <Box>
                                  <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 700 }}>
                                    Unit {unit.unit_number}
                                  </Typography>
                                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                                    {getUnitSpecs(unit)}
                                  </Typography>
                                </Box>

                                <Box sx={{ maxWidth: 160 }}>
                                  <Typography
                                    variant="body2"
                                    sx={{
                                      color: occupied ? "text.primary" : "#f59e0b",
                                      fontStyle: occupied ? "normal" : "italic",
                                    }}
                                  >
                                    {occupied
                                      ? tenant?.full_name || tenant?.name || "Occupied"
                                      : "Vacant"}
                                  </Typography>
                                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                                    {occupied ? "Tenant" : "No active lease"}
                                  </Typography>
                                </Box>

                                <Box sx={{ textAlign: "right" }}>
                                  <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 600 }}>
                                    {formatCurrencyWithCents(unit.rent_amount)}/mo
                                  </Typography>
                                  <Chip size="small" color={statusColor} label={statusLabel} />
                                </Box>
                              </Box>
                            );
                          })}
                        </Box>
                      )}
                    </>
                  ) : (
                    <Box>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
                        <Button
                          size="small"
                          startIcon={<ArrowBack />}
                          onClick={goBackToUnits}
                          sx={{ color: "text.secondary" }}
                        >
                          Back to {resolvedSelectedProperty.name}
                        </Button>
                      </Box>

                      {selectedUnit ? (
                        <>
                          <Typography variant="h6" sx={{ color: "text.primary", fontWeight: 700, mb: 0.5 }}>
                            Unit {selectedUnit.unit_number}
                          </Typography>
                          <Typography variant="caption" sx={{ color: "text.secondary", mb: 2, display: "block" }}>
                            {getUnitSpecs(selectedUnit)}
                          </Typography>

                          <Typography variant="h5" sx={{ color: "#7C5CFC", fontWeight: 700, mb: 1 }}>
                            {formatCurrencyWithCents(selectedUnit.rent_amount)}/mo
                          </Typography>

                          <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
                            <Chip
                              size="small"
                              color={isUnitOccupied(selectedUnit) ? "success" : "warning"}
                              label={isUnitOccupied(selectedUnit) ? "Occupied" : "Vacant"}
                            />
                            <Chip
                              size="small"
                              color={selectedUnit.is_listed ? "info" : "default"}
                              label={selectedUnit.is_listed ? "Listed" : "Unlisted"}
                            />
                          </Stack>

                          {selectedUnitTenant ? (
                            <Box sx={{ mt: 2 }}>
                            <Typography variant="subtitle2" sx={{ color: "text.primary", fontWeight: 600 }}>
                              Tenant
                            </Typography>
                            <Typography sx={{ color: "text.primary" }}>
                              {selectedUnitTenant.full_name || selectedUnitTenant.name}
                            </Typography>
                            {selectedUnitTenant.email ? (
                              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                                {selectedUnitTenant.email}
                              </Typography>
                            ) : null}
                            {selectedUnitTenant.phone ? (
                              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                                {selectedUnitTenant.phone}
                              </Typography>
                            ) : null}
                              <Button
                                size="small"
                                onClick={() => navigate("/tenants")}
                                sx={{ mt: 1, color: "primary.main" }}
                              >
                                View Full Tenant Profile
                              </Button>
                            </Box>
                          ) : (
                            <Typography sx={{ color: "text.secondary", mt: 2 }}>No active lease</Typography>
                          )}

                          <Box sx={{ mt: 3 }}>
                          <Typography variant="subtitle2" sx={{ color: "text.primary", fontWeight: 600, mb: 1 }}>
                            Lease
                          </Typography>
                          {selectedUnitLease ? (
                            <Box
                              sx={{
                                border: 1,
                                borderColor: "divider",
                                borderRadius: 2,
                                p: 2,
                                backgroundColor: "action.hover",
                              }}
                            >
                              <Typography variant="body2" sx={{ color: "text.primary", mb: 0.5 }}>
                                {formatDate(selectedUnitLease.start_date)} ? {formatDate(selectedUnitLease.end_date)}
                              </Typography>
                              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                                Monthly: {formatCurrencyWithCents(selectedUnitLease.monthly_rent)}
                              </Typography>
                              <Typography variant="body2" sx={{ color: "text.secondary", mb: 0.5 }}>
                                Term: {selectedUnitLease.term || "N/A"}
                              </Typography>
                              <Chip
                                  size="small"
                                  color={selectedUnitLease.is_active ? "success" : "default"}
                                  label={selectedUnitLease.is_active ? "Active" : "Inactive"}
                                />
                            </Box>
                          ) : (
                            <Typography sx={{ color: "text.secondary" }}>No active lease</Typography>
                          )}
                          </Box>

                          <Stack direction="row" spacing={1.5} sx={{ mt: 3, flexWrap: "wrap" }}>
                            <Button variant="outlined" size="small" onClick={handleOpenEditUnit}>
                              Edit Unit
                            </Button>
                            <Button variant="outlined" size="small" onClick={handleToggleListing} disabled={actionBusy}>
                              {selectedUnit.is_listed ? "Unlist Unit" : "List Unit"}
                            </Button>
                            {!isUnitOccupied(selectedUnit) ? (
                              <Button variant="contained" size="small" onClick={handleOpenCreateLease}>
                                Create Lease
                              </Button>
                            ) : null}
                          </Stack>
                        </>
                      ) : null}
                    </Box>
                  )}
                </Box>
              </>
            ) : null}
          </Box>
        ) : null}
      </Drawer>

      <Dialog open={editUnitOpen} onClose={() => setEditUnitOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Edit Unit</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>Update unit details for this property.</DialogContentText>
          <Stack spacing={2}>
            <TextField
              label="Unit number"
              value={editUnitData.unit_number}
              onChange={(event) =>
                setEditUnitData((prev) => ({
                  ...prev,
                  unit_number: event.target.value,
                }))
              }
              fullWidth
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="Bedrooms"
                type="number"
                value={editUnitData.bedrooms}
                onChange={(event) =>
                  setEditUnitData((prev) => ({
                    ...prev,
                    bedrooms: event.target.value,
                  }))
                }
                fullWidth
              />
              <TextField
                label="Bathrooms"
                type="number"
                value={editUnitData.bathrooms}
                onChange={(event) =>
                  setEditUnitData((prev) => ({
                    ...prev,
                    bathrooms: event.target.value,
                  }))
                }
                fullWidth
              />
            </Stack>
            <Stack direction="row" spacing={2}>
              <TextField
                label="Square feet"
                type="number"
                value={editUnitData.square_feet}
                onChange={(event) =>
                  setEditUnitData((prev) => ({
                    ...prev,
                    square_feet: event.target.value,
                  }))
                }
                fullWidth
              />
              <TextField
                label="Monthly rent"
                type="number"
                value={editUnitData.rent_amount}
                onChange={(event) =>
                  setEditUnitData((prev) => ({
                    ...prev,
                    rent_amount: event.target.value,
                  }))
                }
                fullWidth
              />
            </Stack>
            <FormControlLabel
              control={<Checkbox checked={editUnitData.is_available} onChange={(event) => setEditUnitData((prev) => ({ ...prev, is_available: event.target.checked }))} />}
              label="Available"
            />
            <FormControlLabel
              control={<Checkbox checked={editUnitData.is_listed} onChange={(event) => setEditUnitData((prev) => ({ ...prev, is_listed: event.target.checked }))} />}
              label="Listed"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditUnitOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveUnit} disabled={editUnitSaving}>
            {editUnitSaving ? "Saving..." : "Save"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={createLeaseOpen} onClose={() => setCreateLeaseOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Create Lease</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            Create a lease for {selectedUnit ? `Unit ${selectedUnit.unit_number}` : "the selected unit"}.
          </DialogContentText>
          <Stack spacing={2}>
            <TextField
              select
              label="Tenant"
              value={leaseForm.tenant}
              onChange={(event) => setLeaseForm((prev) => ({ ...prev, tenant: event.target.value }))}
              fullWidth
            >
              {tenants.map((tenant) => (
                <MenuItem key={tenant.id} value={tenant.id}>
                  {tenant.full_name || tenant.name || `Tenant #${tenant.id}`}
                </MenuItem>
              ))}
            </TextField>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="Lease start"
                type="date"
                value={leaseForm.start_date}
                onChange={(event) => setLeaseForm((prev) => ({ ...prev, start_date: event.target.value }))}
                fullWidth
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                label="Lease end"
                type="date"
                value={leaseForm.end_date}
                onChange={(event) => setLeaseForm((prev) => ({ ...prev, end_date: event.target.value }))}
                fullWidth
                InputLabelProps={{ shrink: true }}
              />
            </Stack>
            <TextField
              label="Monthly rent"
              type="number"
              value={leaseForm.monthly_rent}
              onChange={(event) => setLeaseForm((prev) => ({ ...prev, monthly_rent: event.target.value }))}
              fullWidth
            />
            <TextField
              label="Security deposit"
              type="number"
              value={leaseForm.security_deposit}
              onChange={(event) => setLeaseForm((prev) => ({ ...prev, security_deposit: event.target.value }))}
              fullWidth
            />
            <FormControlLabel
              control={<Checkbox checked={leaseForm.is_active} onChange={(event) => setLeaseForm((prev) => ({ ...prev, is_active: event.target.checked }))} />}
              label="Active"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateLeaseOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={handleCreateLease} disabled={leaseSaving}>
            {leaseSaving ? "Creating..." : "Create Lease"}
          </Button>
        </DialogActions>
      </Dialog>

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


