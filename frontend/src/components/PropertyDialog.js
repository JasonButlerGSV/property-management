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
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  alpha,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import AddPhotoAlternateIcon from "@mui/icons-material/AddPhotoAlternate";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CloudDownloadIcon from "@mui/icons-material/CloudDownload";
import CloseIcon from "@mui/icons-material/Close";
import DeleteIcon from "@mui/icons-material/DeleteForever";
import EditIcon from "@mui/icons-material/Edit";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import NoteAddIcon from "@mui/icons-material/NoteAdd";
import SaveIcon from "@mui/icons-material/Save";
import {
  createProperty,
  deleteProperty,
  deletePropertyPhoto,
  downloadDocument,
  extractList,
  getDocuments,
  getLeases,
  getPropertyPhotos,
  getTenants,
  getUnits,
  uploadPropertyPhoto,
  updateProperty,
  updateUnit,
} from "../services/api";

const ACCENT = "#111118";

const PROPERTY_TYPE_OPTIONS = [
  "Single Family",
  "Multifamily",
  "Commercial",
  "Mixed Use",
  "Industrial",
  "Self Storage",
  "Short-Term Rental",
  "HOA/Condo",
];

const OWNER_ENTITY_TYPES = ["Individual", "LLC", "Trust", "Corporation", "Partnership"];
const PRESET_AMENITIES = [
  "Pool",
  "Gym",
  "Laundry",
  "Parking",
  "Elevator",
  "Doorman",
  "Roof Deck",
  "Storage",
  "Pet Friendly",
  "EV Charging",
  "Central AC",
  "Dishwasher",
  "Hardwood Floors",
  "Balcony",
];

const UTILITY_TYPES = ["Water", "Electric", "Gas", "Trash", "Sewer", "Internet"];

const FORM_STEPS = ["Basics", "Physical Details", "Ownership", "Insurance & Tax", "Utilities & Notes"];

const STEP_NUMBER = {
  Basics: "1",
  "Physical Details": "2",
  Ownership: "3",
  "Insurance & Tax": "4",
  "Utilities & Notes": "5",
};

const TYPE_BADGE_COLORS = {
  "Single Family": "rgba(16,185,129,0.85)",
  Multifamily: "rgba(59,130,246,0.85)",
  Commercial: "rgba(168,85,247,0.85)",
  "Self Storage": "rgba(245,158,11,0.85)",
  "Short-Term Rental": "rgba(236,72,153,0.85)",
  Residential: "rgba(16,185,129,0.85)",
  "Mixed Use": "rgba(14,165,233,0.85)",
  Industrial: "rgba(107,114,128,0.85)",
  "HOA/Condo": "rgba(34,197,94,0.85)",
};

const RESIDENCE_TYPE_FIELDS = ["unit_count", "unitCount", "total_units", "totalUnits", "units_count", "number_of_units"];
const VACANT_COUNT_FIELDS = ["vacant_count", "vacantCount", "vacant_units", "vacantUnits", "vacant_units_count", "vacantUnitsCount"];
const OCCUPIED_COUNT_FIELDS = ["occupied_count", "occupiedCount", "occupied_units", "occupiedUnits", "occupied_units_count", "occupiedUnitsCount"];

function toFiniteNumber(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return numeric;
}

function toNumericOrNull(value) {
  if (value === "" || value === null || value === undefined) return null;
  const parsed = Number.parseFloat(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function normalizeType(value) {
  return String(value || "").trim().toLowerCase();
}

function formatTypeLabel(value) {
  const normalized = normalizeType(value);
  if (!normalized) return "";
  return normalized
    .split(/[\s_]+/)
    .map((chunk) => chunk.charAt(0).toUpperCase() + chunk.slice(1))
    .join(" ");
}

function formatAddress(item) {
  const cityStateZip = [item?.city || "", item?.state || "", item?.zip_code || ""].filter(Boolean).join(" ").trim();
  return [item?.address_line1, item?.address_line2, cityStateZip].filter(Boolean).join(", ");
}

function formatCurrency(value, withCents = false) {
  const amount = Number.parseFloat(value);
  if (Number.isNaN(amount)) return "--";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: withCents ? 2 : 0,
  }).format(Math.max(0, amount));
}

function formatDate(value) {
  if (!value) return "--";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDateInput(value) {
  if (!value) return "";
  return String(value).slice(0, 10);
}

function occupancyColor(occupancyPct) {
  if (occupancyPct === 100) return "#22c55e";
  if (occupancyPct >= 75) return "#f59e0b";
  return "#ef4444";
}

function getUnitSpecs(unit) {
  const specs = [];
  if (unit?.bedrooms !== null && unit?.bedrooms !== undefined) specs.push(`${unit.bedrooms} BD`);
  if (unit?.bathrooms !== null && unit?.bathrooms !== undefined) specs.push(`${unit.bathrooms} BA`);
  if (unit?.square_feet !== null && unit?.square_feet !== undefined) specs.push(`${unit.square_feet} sqft`);
  return specs.length > 0 ? specs.join(" • ") : "Specs coming soon";
}

function normalizeUtilityKey(value) {
  return String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function normalizeUtilities(raw = {}) {
  const normalized = {};
  UTILITY_TYPES.forEach((utility) => {
    const key = normalizeUtilityKey(utility);
    const value =
      raw?.[key] ||
      raw?.[utility] ||
      raw?.[normalizeUtilityKey(utility.replace("/", "_") )];
    normalized[key] = value === "landlord" ? "landlord" : "tenant";
  });
  return normalized;
}

function getDefaultUtilities() {
  return UTILITY_TYPES.reduce((acc, utility) => {
    acc[normalizeUtilityKey(utility)] = "tenant";
    return acc;
  }, {});
}

function emptyForm() {
  return {
    name: "",
    property_type: "",
    address_line1: "",
    address_line2: "",
    city: "",
    state: "",
    zip_code: "",
    year_built: "",
    description: "",
    total_building_sqft: "",
    lot_size_sqft: "",
    stories: "",
    parking_spaces: "",
    amenities: [],
    customAmenity: "",
    owner_name: "",
    owner_entity_type: "",
    owner_email: "",
    owner_phone: "",
    management_fee_pct: "",
    management_start_date: "",
    management_end_date: "",
    insurance_provider: "",
    insurance_policy_number: "",
    insurance_expiration: "",
    insurance_coverage_amount: "",
    insurance_annual_premium: "",
    tax_parcel_number: "",
    tax_assessed_value: "",
    tax_annual_amount: "",
    utilities_config: getDefaultUtilities(),
    internal_notes: "",
  };
}

function formFromProperty(property = null) {
  if (!property) return emptyForm();
  return {
    ...emptyForm(),
    name: property.name || "",
    property_type: formatTypeLabel(property.property_type || ""),
    address_line1: property.address_line1 || "",
    address_line2: property.address_line2 || "",
    city: property.city || "",
    state: property.state || "",
    zip_code: property.zip_code || "",
    year_built: property.year_built ? String(property.year_built) : "",
    description: property.description || "",
    total_building_sqft: property.total_building_sqft ? String(property.total_building_sqft) : "",
    lot_size_sqft: property.lot_size_sqft ? String(property.lot_size_sqft) : "",
    stories: property.stories ? String(property.stories) : "",
    parking_spaces: property.parking_spaces ? String(property.parking_spaces) : "",
    amenities: Array.isArray(property.amenities) ? property.amenities.map((value) => String(value || "").trim()).filter(Boolean) : [],
    owner_name: property.owner_name || "",
    owner_entity_type: formatTypeLabel(property.owner_entity_type || ""),
    owner_email: property.owner_email || "",
    owner_phone: property.owner_phone || "",
    management_fee_pct: property.management_fee_pct === null || property.management_fee_pct === undefined ? "" : String(property.management_fee_pct),
    management_start_date: formatDateInput(property.management_start_date),
    management_end_date: formatDateInput(property.management_end_date),
    insurance_provider: property.insurance_provider || "",
    insurance_policy_number: property.insurance_policy_number || "",
    insurance_expiration: formatDateInput(property.insurance_expiration),
    insurance_coverage_amount:
      property.insurance_coverage_amount === null || property.insurance_coverage_amount === undefined
        ? ""
        : String(property.insurance_coverage_amount),
    insurance_annual_premium:
      property.insurance_annual_premium === null || property.insurance_annual_premium === undefined
        ? ""
        : String(property.insurance_annual_premium),
    tax_parcel_number: property.tax_parcel_number || "",
    tax_assessed_value:
      property.tax_assessed_value === null || property.tax_assessed_value === undefined ? "" : String(property.tax_assessed_value),
    tax_annual_amount:
      property.tax_annual_amount === null || property.tax_annual_amount === undefined ? "" : String(property.tax_annual_amount),
    utilities_config: normalizeUtilities(property.utilities_config || {}),
    internal_notes: property.internal_notes || "",
  };
}

function toPayload(formData) {
  const utilities = {};
  UTILITY_TYPES.forEach((utility) => {
    const key = normalizeUtilityKey(utility);
    utilities[key] = formData?.utilities_config?.[key] === "landlord" ? "landlord" : "tenant";
  });
  return {
    name: String(formData.name || "").trim(),
    property_type: String(formData.property_type || "").trim(),
    address_line1: String(formData.address_line1 || "").trim(),
    address_line2: String(formData.address_line2 || "").trim(),
    city: String(formData.city || "").trim(),
    state: String(formData.state || "").trim(),
    zip_code: String(formData.zip_code || "").trim(),
    year_built: toNumericOrNull(formData.year_built),
    description: String(formData.description || "").trim(),
    lot_size_sqft: toNumericOrNull(formData.lot_size_sqft),
    total_building_sqft: toNumericOrNull(formData.total_building_sqft),
    stories: toNumericOrNull(formData.stories),
    parking_spaces: toNumericOrNull(formData.parking_spaces),
    amenities: Array.isArray(formData.amenities)
      ? Array.from(new Set(formData.amenities.map((item) => String(item || "").trim()).filter(Boolean)))
      : [],
    owner_name: String(formData.owner_name || "").trim(),
    owner_entity_type: String(formData.owner_entity_type || "").trim(),
    owner_email: String(formData.owner_email || "").trim(),
    owner_phone: String(formData.owner_phone || "").trim(),
    management_fee_pct: toNumericOrNull(formData.management_fee_pct),
    management_start_date: formData.management_start_date || null,
    management_end_date: formData.management_end_date || null,
    insurance_provider: String(formData.insurance_provider || "").trim(),
    insurance_policy_number: String(formData.insurance_policy_number || "").trim(),
    insurance_expiration: formData.insurance_expiration || null,
    insurance_coverage_amount: toNumericOrNull(formData.insurance_coverage_amount),
    insurance_annual_premium: toNumericOrNull(formData.insurance_annual_premium),
    tax_parcel_number: String(formData.tax_parcel_number || "").trim(),
    tax_assessed_value: toNumericOrNull(formData.tax_assessed_value),
    tax_annual_amount: toNumericOrNull(formData.tax_annual_amount),
    utilities_config: utilities,
    internal_notes: String(formData.internal_notes || "").trim(),
  };
}

function getPropertyFieldCount(property, fields) {
  return fields.map((field) => toFiniteNumber(property?.[field])).find((value) => value !== null) ?? null;
}

function getPropertyOccupancyFromRecord(property) {
  const unitCount = Array.isArray(property?.units)
    ? property.units.length
    : getPropertyFieldCount(property, RESIDENCE_TYPE_FIELDS) || 0;

  let occupiedCount = Array.isArray(property?.units)
    ? Math.max(unitCount - (getPropertyFieldCount(property, VACANT_COUNT_FIELDS) || 0), 0)
    : getPropertyFieldCount(property, OCCUPIED_COUNT_FIELDS);
  let vacantCount = getPropertyFieldCount(property, VACANT_COUNT_FIELDS);

  if (occupiedCount === null && vacantCount !== null && unitCount > 0) {
    occupiedCount = Math.max(unitCount - vacantCount, 0);
  }
  if (vacantCount === null && occupiedCount !== null && unitCount > 0) {
    vacantCount = Math.max(unitCount - occupiedCount, 0);
  }
  if (occupiedCount === null && vacantCount === null) {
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

function getActiveLeaseForUnit(leases = [], unitId) {
  return leases.find((lease) => Number(lease?.unit) === Number(unitId) && lease?.is_active);
}

function computeOccupancy(units = [], leaseMap = {}) {
  const total = units.length;
  const occupied = units.filter((unit) => {
    if (normalizeType(unit?.lease_status) === "active") return true;
    if (unit?.current_tenant) return true;
    if (leaseMap[Number(unit?.id)]) return true;
    if (unit?.is_available === false) return true;
    return false;
  }).length;
  const vacant = total - occupied;
  const occupancyPct = total > 0 ? Math.round((occupied / total) * 100) : 0;
  const monthlyRevenue = units
    .filter((unit) => {
      if (normalizeType(unit?.lease_status) === "active") return true;
      if (unit?.current_tenant) return true;
      if (leaseMap[Number(unit?.id)]) return true;
      return unit?.is_available === false;
    })
    .reduce((sum, unit) => sum + Number.parseFloat(unit?.rent_amount || 0), 0);
  return { total, occupied, vacant, occupancyPct, monthlyRevenue };
}

function insuranceStatus(expirationDate) {
  if (!expirationDate) return null;
  const date = new Date(expirationDate);
  if (Number.isNaN(date.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.floor((date.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return { label: "Expired", severity: "error" };
  if (diffDays <= 30) return { label: "Expiring soon", severity: "warning" };
  return null;
}

function PropertyDialog({ open, onClose, mode, property, onSaved }) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const navigate = useNavigate();

  const [dialogMode, setDialogMode] = useState(mode);
  const [activeTab, setActiveTab] = useState(0);
  const [activeStep, setActiveStep] = useState(0);
  const [formData, setFormData] = useState(emptyForm());
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [units, setUnits] = useState([]);
  const [leases, setLeases] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [unitsLoaded, setUnitsLoaded] = useState(false);
  const [documentsLoaded, setDocumentsLoaded] = useState(false);
  const [photosLoaded, setPhotosLoaded] = useState(false);
  const [propertyUnitsLoading, setPropertyUnitsLoading] = useState(false);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [photosUploading, setPhotosUploading] = useState(false);
  const [toggleBusyUnitId, setToggleBusyUnitId] = useState(null);
  const [expandedUnitId, setExpandedUnitId] = useState(null);
  const [downloadingDocumentId, setDownloadingDocumentId] = useState(null);
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const showSnackbar = useCallback((message, severity = "success") => {
    setSnackbar({ open: true, message, severity });
  }, []);

  const tenantsById = useMemo(() => {
    const map = {};
    tenants.forEach((tenant) => {
      map[Number(tenant?.id)] = tenant;
    });
    return map;
  }, [tenants]);

  const occupancyFallback = useMemo(() => getPropertyOccupancyFromRecord(property || {}), [property]);

  const leaseMap = useMemo(() => {
    const map = {};
    leases.forEach((lease) => {
      const unitId = Number(lease?.unit);
      if (!unitId || !lease?.is_active) return;
      map[unitId] = lease;
    });
    return map;
  }, [leases]);

  const occupancyStats = useMemo(() => {
    if (unitsLoaded && units.length > 0) {
      return computeOccupancy(units, leaseMap);
    }
    return occupancyFallback;
  }, [unitsLoaded, units, leaseMap, occupancyFallback]);

  const clearTransientState = useCallback(() => {
    setUnits([]);
    setLeases([]);
    setTenants([]);
    setDocuments([]);
    setPhotos([]);
    setUnitsLoaded(false);
    setDocumentsLoaded(false);
    setPhotosLoaded(false);
    setPropertyUnitsLoading(false);
    setDocumentsLoading(false);
    setPhotosLoading(false);
    setPhotosUploading(false);
    setToggleBusyUnitId(null);
    setExpandedUnitId(null);
    setDownloadingDocumentId(null);
    setFormErrors({});
  }, []);

  useEffect(() => {
    if (!open) return;
    clearTransientState();
    setDialogMode(mode);
    setActiveTab(0);
    setActiveStep(0);
    if (mode === "create") {
      setFormData(emptyForm());
    } else {
      setFormData(formFromProperty(property));
    }
  }, [open, mode, property?.id, clearTransientState]);

  const loadUnitsTabData = useCallback(async () => {
    if (!property?.id) return;
    try {
      setPropertyUnitsLoading(true);
      const [unitsRes, leasesRes, tenantsRes] = await Promise.all([getUnits({ property_id: property.id }), getLeases(), getTenants()]);
      setUnits(extractList(unitsRes.data));
      setLeases(extractList(leasesRes.data));
      setTenants(extractList(tenantsRes.data));
      setUnitsLoaded(true);
    } catch (error) {
      showSnackbar("Unable to load unit information.", "error");
    } finally {
      setPropertyUnitsLoading(false);
    }
  }, [property?.id, showSnackbar]);

  const loadDocumentsData = useCallback(async () => {
    if (!property?.id) return;
    try {
      setDocumentsLoading(true);
      const docsRes = await getDocuments({ property_id: property.id });
      setDocuments(extractList(docsRes.data));
      setDocumentsLoaded(true);
    } catch (error) {
      showSnackbar("Unable to load documents.", "error");
    } finally {
      setDocumentsLoading(false);
    }
  }, [property?.id, showSnackbar]);

  const loadPhotosData = useCallback(async () => {
    if (!property?.id) return;
    try {
      setPhotosLoading(true);
      const photosRes = await getPropertyPhotos(property.id);
      setPhotos(extractList(photosRes.data));
      setPhotosLoaded(true);
    } catch (error) {
      showSnackbar("Unable to load photos.", "error");
    } finally {
      setPhotosLoading(false);
    }
  }, [property?.id, showSnackbar]);

  useEffect(() => {
    if (!open || dialogMode !== "view") return;
    if (activeTab === 1 && !unitsLoaded) loadUnitsTabData();
    if (activeTab === 4 && !documentsLoaded) loadDocumentsData();
    if (activeTab === 4 && !photosLoaded) loadPhotosData();
  }, [activeTab, open, dialogMode, unitsLoaded, documentsLoaded, photosLoaded, loadUnitsTabData, loadDocumentsData, loadPhotosData]);

  const managementFeePct = toFiniteNumber(property?.management_fee_pct);
  const hasOwnerInfo = useMemo(() => {
    return Boolean(
      (property?.owner_name || "").trim() ||
        (property?.owner_entity_type || "").trim() ||
        (property?.owner_email || "").trim() ||
        (property?.owner_phone || "").trim()
    );
  }, [property]);

  const hasInsuranceTaxInfo = useMemo(() => {
    const insuranceCoverageAmount = toFiniteNumber(property?.insurance_coverage_amount);
    const insurancePremium = toFiniteNumber(property?.insurance_annual_premium);
    const assessedValue = toFiniteNumber(property?.tax_assessed_value);
    const annualTax = toFiniteNumber(property?.tax_annual_amount);
    return Boolean(
      (property?.insurance_provider || "").trim() ||
      (property?.insurance_policy_number || "").trim() ||
      (property?.insurance_expiration || "").trim() ||
      insuranceCoverageAmount !== null ||
      insurancePremium !== null ||
      (property?.tax_parcel_number || "").trim() ||
      assessedValue !== null ||
      annualTax !== null
    );
  }, [property]);

  const validateStep0 = () => {
    const nextErrors = {};
    if (!formData.name.trim()) nextErrors.name = "Name is required";
    if (!formData.property_type.trim()) nextErrors.property_type = "Property type is required";
    if (!formData.address_line1.trim()) nextErrors.address_line1 = "Address is required";
    if (!formData.city.trim()) nextErrors.city = "City is required";
    if (!formData.state.trim()) nextErrors.state = "State is required";
    if (!formData.zip_code.trim()) nextErrors.zip_code = "Zip code is required";

    if (Object.keys(nextErrors).length > 0) {
      setFormErrors(nextErrors);
      showSnackbar("Please complete the required fields.", "error");
      return false;
    }
    setFormErrors({});
    return true;
  };

  const nextStep = () => {
    if (activeStep === 0 && !validateStep0()) return;
    if (activeStep === FORM_STEPS.length - 1) {
      submitForm();
      return;
    }
    setActiveStep((prev) => Math.min(prev + 1, FORM_STEPS.length - 1));
  };

  const previousStep = () => {
    setActiveStep((prev) => Math.max(0, prev - 1));
  };

  const submitForm = async () => {
    if (!validateStep0()) {
      setActiveStep(0);
      return;
    }
    try {
      setSaving(true);
      const payload = toPayload(formData);
      if (dialogMode === "create") {
        await createProperty(payload);
        showSnackbar("Property created.", "success");
      } else {
        await updateProperty(property?.id, payload);
        showSnackbar("Property saved.", "success");
      }
      onSaved();
      onClose();
    } catch (error) {
      showSnackbar("Unable to save property.", "error");
    } finally {
      setSaving(false);
    }
  };

  const switchToEdit = () => {
    setDialogMode("edit");
    setActiveTab(0);
    setActiveStep(0);
    setFormData(formFromProperty(property));
  };

  const deleteCurrentProperty = async () => {
    if (!property?.id) return;
    try {
      setDeleting(true);
      await deleteProperty(property.id);
      showSnackbar("Property deleted.", "success");
      setConfirmDeleteOpen(false);
      onSaved();
      onClose();
    } catch (error) {
      showSnackbar("Unable to delete property.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const addCustomAmenity = () => {
    const value = String(formData.customAmenity || "").trim();
    if (!value) return;
    setFormData((prev) => {
      const list = new Set(prev.amenities.map((item) => String(item || "").trim()));
      list.add(value);
      return { ...prev, amenities: Array.from(list), customAmenity: "" };
    });
  };

  const toggleAmenity = (amenity) => {
    setFormData((prev) => {
      const set = new Set(prev.amenities);
      if (set.has(amenity)) set.delete(amenity);
      else set.add(amenity);
      return { ...prev, amenities: Array.from(set) };
    });
  };

  const updateUtility = (utility, value) => {
    if (!value) return;
    const key = normalizeUtilityKey(utility);
    setFormData((prev) => ({
      ...prev,
      utilities_config: {
        ...prev.utilities_config,
        [key]: value,
      },
    }));
  };

  const handleUnitToggleListing = async (unit) => {
    try {
      setToggleBusyUnitId(unit.id);
      const payload = buildUnitPayload(unit, { is_listed: !unit.is_listed });
      await updateUnit(unit.id, payload);
      await loadUnitsTabData();
      showSnackbar(unit.is_listed ? "Unit unlisted." : "Unit listed.");
    } catch (error) {
      showSnackbar("Unable to update unit listing status.", "error");
    } finally {
      setToggleBusyUnitId(null);
    }
  };

  const handleDeletePhoto = async (photoId) => {
    if (!photoId) return;
    try {
      await deletePropertyPhoto(photoId);
      showSnackbar("Photo removed.");
      await loadPhotosData();
    } catch (error) {
      showSnackbar("Unable to remove photo.", "error");
    }
  };

  const handleUploadPhotoFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    if (!property?.id || files.length === 0) return;
    try {
      setPhotosUploading(true);
      await Promise.all(files.map((file) => uploadPropertyPhoto(property.id, file, "", false)));
      await loadPhotosData();
      showSnackbar("Photos uploaded.");
    } catch (error) {
      showSnackbar("Unable to upload photo(s).", "error");
    } finally {
      if (event.target) event.target.value = "";
      setPhotosUploading(false);
    }
  };

  const handleDownloadDocument = async (doc) => {
    if (!doc?.id) return;
    try {
      setDownloadingDocumentId(doc.id);
      const response = await downloadDocument(doc.id);
      const url = window.URL.createObjectURL(response.data);
      const link = window.document.createElement("a");
      link.href = url;
      link.download = doc.file || doc.name || `document-${doc.id}`;
      window.document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      showSnackbar("Unable to download document.", "error");
    } finally {
      setDownloadingDocumentId(null);
    }
  };

  const renderStepIndicator = () => (
    <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mb: 2 }}>
      {FORM_STEPS.map((label, index) => {
        const completed = index < activeStep;
        const active = index === activeStep;
        return (
          <Stack key={label} direction="row" alignItems="center" spacing={1}>
            <Box
              sx={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                border: `2px solid ${active || completed ? ACCENT : "text.disabled"}`,
                backgroundColor: completed ? ACCENT : "transparent",
                color: active || completed ? "common.white" : "text.disabled",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              {completed ? <CheckCircleIcon sx={{ fontSize: 14 }} /> : STEP_NUMBER[label]}
            </Box>
            <Typography variant="caption" sx={{ color: active || completed ? ACCENT : "text.secondary", fontWeight: active ? 700 : 600 }}>
              {label}
            </Typography>
            {index < FORM_STEPS.length - 1 ? <Box sx={{ width: 18, height: 1, backgroundColor: completed ? ACCENT : "divider", mt: 1.2 }} /> : null}
          </Stack>
        );
      })}
    </Stack>
  );

  const renderPropertyForm = () => (
    <Box>
      {renderStepIndicator()}
      <Card variant="outlined" sx={{ borderColor: "divider", mb: 2 }}>
        <CardContent>
          {activeStep === 0 ? (
            <Stack spacing={2}>
              <TextField
                required
                label="Name"
                value={formData.name}
                onChange={(event) => setFormData((prev) => ({ ...prev, name: event.target.value }))}
                error={Boolean(formErrors.name)}
                helperText={formErrors.name}
              />
              <TextField
                required
                select
                label="Property type"
                value={formData.property_type}
                onChange={(event) => setFormData((prev) => ({ ...prev, property_type: event.target.value }))}
                error={Boolean(formErrors.property_type)}
                helperText={formErrors.property_type}
              >
                {PROPERTY_TYPE_OPTIONS.map((type) => (
                  <MenuItem key={type} value={type}>
                    {type}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                required
                label="Address line 1"
                value={formData.address_line1}
                onChange={(event) => setFormData((prev) => ({ ...prev, address_line1: event.target.value }))}
                error={Boolean(formErrors.address_line1)}
                helperText={formErrors.address_line1}
              />
              <TextField
                label="Address line 2"
                value={formData.address_line2}
                onChange={(event) => setFormData((prev) => ({ ...prev, address_line2: event.target.value }))}
              />
              <TextField
                required
                label="City"
                value={formData.city}
                onChange={(event) => setFormData((prev) => ({ ...prev, city: event.target.value }))}
                error={Boolean(formErrors.city)}
                helperText={formErrors.city}
              />
              <TextField
                required
                label="State"
                value={formData.state}
                onChange={(event) => setFormData((prev) => ({ ...prev, state: event.target.value }))}
                error={Boolean(formErrors.state)}
                helperText={formErrors.state}
              />
              <TextField
                required
                label="Zip code"
                value={formData.zip_code}
                onChange={(event) => setFormData((prev) => ({ ...prev, zip_code: event.target.value }))}
                error={Boolean(formErrors.zip_code)}
                helperText={formErrors.zip_code}
              />
              <TextField
                type="number"
                label="Year built"
                value={formData.year_built}
                onChange={(event) => setFormData((prev) => ({ ...prev, year_built: event.target.value }))}
              />
              <TextField
                label="Description"
                value={formData.description}
                onChange={(event) => setFormData((prev) => ({ ...prev, description: event.target.value }))}
                multiline
                minRows={3}
              />
            </Stack>
          ) : null}

          {activeStep === 1 ? (
            <Stack spacing={2}>
              <TextField
                type="number"
                label="Total building sqft"
                value={formData.total_building_sqft}
                onChange={(event) => setFormData((prev) => ({ ...prev, total_building_sqft: event.target.value }))}
              />
              <TextField
                type="number"
                label="Lot size sqft"
                value={formData.lot_size_sqft}
                onChange={(event) => setFormData((prev) => ({ ...prev, lot_size_sqft: event.target.value }))}
              />
              <TextField type="number" label="Stories" value={formData.stories} onChange={(event) => setFormData((prev) => ({ ...prev, stories: event.target.value }))} />
              <TextField
                type="number"
                label="Parking spaces"
                value={formData.parking_spaces}
                onChange={(event) => setFormData((prev) => ({ ...prev, parking_spaces: event.target.value }))}
              />
              <Typography sx={{ mt: 1, color: "text.primary", fontWeight: 600 }}>Amenities</Typography>
              <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
                {PRESET_AMENITIES.map((amenity) => (
                  <Chip
                    key={amenity}
                    label={amenity}
                    size="small"
                    onClick={() => toggleAmenity(amenity)}
                    onDelete={formData.amenities.includes(amenity) ? () => toggleAmenity(amenity) : undefined}
                    color={formData.amenities.includes(amenity) ? "primary" : "default"}
                    sx={{
                      color: formData.amenities.includes(amenity) ? "common.white" : "text.primary",
                      bgcolor: formData.amenities.includes(amenity) ? ACCENT : "transparent",
                      borderColor: "divider",
                    }}
                  />
                ))}
              </Stack>
              <Stack direction="row" spacing={1} alignItems="center">
                <TextField
                  size="small"
                  label="Add custom amenity"
                  value={formData.customAmenity}
                  onChange={(event) => setFormData((prev) => ({ ...prev, customAmenity: event.target.value }))}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addCustomAmenity();
                    }
                  }}
                  sx={{ maxWidth: 320 }}
                />
                <Button variant="outlined" onClick={addCustomAmenity}>
                  Add
                </Button>
              </Stack>
            </Stack>
          ) : null}

          {activeStep === 2 ? (
            <Stack spacing={2}>
              <TextField
                label="Owner name"
                value={formData.owner_name}
                onChange={(event) => setFormData((prev) => ({ ...prev, owner_name: event.target.value }))}
              />
              <TextField
                select
                label="Owner entity type"
                value={formData.owner_entity_type}
                onChange={(event) => setFormData((prev) => ({ ...prev, owner_entity_type: event.target.value }))}
              >
                {OWNER_ENTITY_TYPES.map((type) => (
                  <MenuItem key={type} value={type}>
                    {type}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Owner email"
                value={formData.owner_email}
                onChange={(event) => setFormData((prev) => ({ ...prev, owner_email: event.target.value }))}
              />
              <TextField
                label="Owner phone"
                value={formData.owner_phone}
                onChange={(event) => setFormData((prev) => ({ ...prev, owner_phone: event.target.value }))}
              />
              <TextField
                type="number"
                label="Management fee %"
                value={formData.management_fee_pct}
                onChange={(event) => setFormData((prev) => ({ ...prev, management_fee_pct: event.target.value }))}
              />
              <TextField
                type="date"
                label="Management start date"
                value={formData.management_start_date}
                onChange={(event) => setFormData((prev) => ({ ...prev, management_start_date: event.target.value }))}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                type="date"
                label="Management end date"
                value={formData.management_end_date}
                onChange={(event) => setFormData((prev) => ({ ...prev, management_end_date: event.target.value }))}
                InputLabelProps={{ shrink: true }}
              />
            </Stack>
          ) : null}

          {activeStep === 3 ? (
            <Stack spacing={2}>
              <TextField
                label="Insurance provider"
                value={formData.insurance_provider}
                onChange={(event) => setFormData((prev) => ({ ...prev, insurance_provider: event.target.value }))}
              />
              <TextField
                label="Policy number"
                value={formData.insurance_policy_number}
                onChange={(event) => setFormData((prev) => ({ ...prev, insurance_policy_number: event.target.value }))}
              />
              <TextField
                type="date"
                label="Insurance expiration"
                value={formData.insurance_expiration}
                onChange={(event) => setFormData((prev) => ({ ...prev, insurance_expiration: event.target.value }))}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                type="number"
                label="Coverage amount"
                value={formData.insurance_coverage_amount}
                onChange={(event) => setFormData((prev) => ({ ...prev, insurance_coverage_amount: event.target.value }))}
              />
              <TextField
                type="number"
                label="Annual premium"
                value={formData.insurance_annual_premium}
                onChange={(event) => setFormData((prev) => ({ ...prev, insurance_annual_premium: event.target.value }))}
              />
              <TextField
                label="Tax parcel number"
                value={formData.tax_parcel_number}
                onChange={(event) => setFormData((prev) => ({ ...prev, tax_parcel_number: event.target.value }))}
              />
              <TextField
                type="number"
                label="Assessed value"
                value={formData.tax_assessed_value}
                onChange={(event) => setFormData((prev) => ({ ...prev, tax_assessed_value: event.target.value }))}
              />
              <TextField
                type="number"
                label="Annual tax amount"
                value={formData.tax_annual_amount}
                onChange={(event) => setFormData((prev) => ({ ...prev, tax_annual_amount: event.target.value }))}
              />
            </Stack>
          ) : null}

          {activeStep === 4 ? (
            <Stack spacing={3}>
              <Box>
                <Typography sx={{ color: "text.primary", fontWeight: 600, mb: 1 }}>
                  Utilities
                </Typography>
                <Stack spacing={1}>
                  {UTILITY_TYPES.map((utility) => {
                    const key = normalizeUtilityKey(utility);
                    const value = formData.utilities_config[key] || "tenant";
                    return (
                      <Stack key={utility} direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                        <Typography sx={{ minWidth: 120 }}>{utility}</Typography>
                        <ToggleButtonGroup
                          size="small"
                          exclusive
                          value={value}
                          onChange={(event, newValue) => {
                            if (!newValue) return;
                            updateUtility(utility, newValue);
                          }}
                        >
                          <ToggleButton value="landlord">Landlord</ToggleButton>
                          <ToggleButton value="tenant">Tenant</ToggleButton>
                        </ToggleButtonGroup>
                      </Stack>
                    );
                  })}
                </Stack>
              </Box>
              <TextField
                label="Internal notes"
                value={formData.internal_notes}
                onChange={(event) => setFormData((prev) => ({ ...prev, internal_notes: event.target.value }))}
                multiline
                minRows={4}
              />
            </Stack>
          ) : null}
        </CardContent>
      </Card>

      <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2 }}>
        <Button
          variant="outlined"
          onClick={previousStep}
          disabled={activeStep === 0 || saving}
          startIcon={<ArrowBackIcon />}
        >
          Back
        </Button>
        <Button
          variant="contained"
          onClick={nextStep}
          disabled={saving}
          endIcon={<SaveIcon />}
        >
          {activeStep === FORM_STEPS.length - 1 ? (dialogMode === "create" ? "Create Property" : "Save Changes") : "Next"}
        </Button>
      </Box>
    </Box>
  );

  const renderOverviewTab = () => {
    if (!property) return <Alert severity="info">No property selected.</Alert>;
    const occupancy = occupancyStats;
    const occupancyPct = occupancy?.occupancyPct || 0;
    const occupancyBarColor = occupancyColor(occupancyPct);
    const propertyAmenities = Array.isArray(property?.amenities)
      ? property.amenities.filter((value) => Boolean(String(value || "").trim()))
      : [];
    const utilities = normalizeUtilities(property?.utilities_config || {});

    return (
      <Stack spacing={3}>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Property
            </Typography>
            <Typography sx={{ mt: 0.5, color: "text.primary", fontWeight: 700 }}>{property?.name || "—"}</Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Address
            </Typography>
            <Typography sx={{ mt: 0.5, color: "text.primary" }}>{formatAddress(property)}</Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Property type
            </Typography>
            <Typography sx={{ mt: 0.5, color: "text.primary" }}>{property?.property_type || "—"}</Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Year built
            </Typography>
            <Typography sx={{ mt: 0.5, color: "text.primary" }}>{property?.year_built || "—"}</Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Stories
            </Typography>
            <Typography sx={{ mt: 0.5, color: "text.primary" }}>{property?.stories ?? "—"}</Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Parking spaces
            </Typography>
            <Typography sx={{ mt: 0.5, color: "text.primary" }}>{property?.parking_spaces ?? "—"}</Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Lot size sqft
            </Typography>
            <Typography sx={{ mt: 0.5, color: "text.primary" }}>
              {property?.lot_size_sqft ? `${formatCurrency(property.lot_size_sqft, true)}` : "—"}
            </Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Total building sqft
            </Typography>
            <Typography sx={{ mt: 0.5, color: "text.primary" }}>
              {property?.total_building_sqft ? `${formatCurrency(property.total_building_sqft, true)}` : "—"}
            </Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Description
            </Typography>
            <Typography sx={{ mt: 0.5, color: "text.primary" }}>
              {property?.description || "No description provided."}
            </Typography>
          </Card>
        </Box>

        <Card variant="outlined" sx={{ borderColor: "divider", p: 2 }}>
          <Typography variant="subtitle1" sx={{ color: "text.primary", fontWeight: 700, mb: 1 }}>
            Occupancy
          </Typography>
          <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, gap: 2, mb: 1.5 }}>
            <Typography variant="body2" sx={{ color: "text.primary" }}>
              Total units: {occupancy?.unitCount ?? 0}
            </Typography>
            <Typography variant="body2" sx={{ color: "text.primary" }}>
              Occupied: {occupancy?.occupiedCount ?? 0}
            </Typography>
            <Typography variant="body2" sx={{ color: "text.primary" }}>
              Vacant: {occupancy?.vacantCount ?? 0}
            </Typography>
            <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 600 }}>
              Occupancy: {occupancyPct}%
            </Typography>
          </Box>
          <Box sx={{ mt: 1 }}>
            <Box
              sx={{
                height: 10,
                borderRadius: 999,
                overflow: "hidden",
                backgroundColor: alpha(theme.palette.text.primary, 0.12),
                position: "relative",
              }}
            >
              <Box
                sx={{
                  height: "100%",
                  width: `${occupancyPct}%`,
                  backgroundColor: occupancyBarColor,
                  transition: "width 220ms ease",
                }}
              />
            </Box>
          </Box>
          <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 1 }}>
            Monthly revenue: {formatCurrency(occupancy?.monthlyRevenue || 0)}/mo
          </Typography>
        </Card>

        <Card variant="outlined" sx={{ borderColor: "divider", p: 2 }}>
          <Typography variant="subtitle1" sx={{ color: "text.primary", fontWeight: 700, mb: 1 }}>
            Amenities
          </Typography>
          {propertyAmenities.length > 0 ? (
            <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
              {propertyAmenities.map((item) => (
                <Chip
                  key={item}
                  size="small"
                  label={item}
                  variant="outlined"
                  sx={{ borderColor: "divider", color: "text.primary" }}
                />
              ))}
            </Stack>
          ) : (
            <Typography sx={{ color: "text.secondary" }}>No amenities listed</Typography>
          )}
        </Card>

        <Card variant="outlined" sx={{ borderColor: "divider", p: 2 }}>
          <Typography variant="subtitle1" sx={{ color: "text.primary", fontWeight: 700, mb: 1 }}>
            Utilities
          </Typography>
          <Stack spacing={1}>
            {UTILITY_TYPES.map((name) => {
              const value = utilities[normalizeUtilityKey(name)] || "tenant";
              return (
                <Box
                  key={name}
                  sx={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    py: 0.5,
                    borderBottom: 1,
                    borderColor: "divider",
                  }}
                >
                  <Typography sx={{ color: "text.primary" }}>{name}</Typography>
                  <Chip size="small" label={formatTypeLabel(value)} />
                </Box>
              );
            })}
            {Object.keys(property?.utilities_config || {}).length === 0 ? (
              <Typography sx={{ color: "text.secondary" }}>Not configured</Typography>
            ) : null}
          </Stack>
        </Card>

        <Paper variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
          <Typography variant="subtitle2" sx={{ color: "text.primary", fontWeight: 700, mb: 1 }}>
            Internal notes
          </Typography>
          <Typography sx={{ color: property?.internal_notes ? "text.primary" : "text.secondary" }}>
            {property?.internal_notes || "No notes"}
          </Typography>
        </Paper>
      </Stack>
    );
  };

  const renderUnitsTab = () => {
    if (!property?.id) return <Alert severity="info">No property selected.</Alert>;
    if (propertyUnitsLoading) {
      return (
        <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: 200 }}>
          <CircularProgress size={22} sx={{ color: ACCENT }} />
        </Box>
      );
    }

    const sortedUnits = [...units].sort((a, b) => {
      const aNum = Number(a?.unit_number || 0);
      const bNum = Number(b?.unit_number || 0);
      return aNum - bNum;
    });

    return (
      <Box>
        <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 2 }}>
          <Button
            variant="contained"
            sx={{ backgroundColor: ACCENT }}
            onClick={() => navigate(`/properties/${property.id}/units/new`)}
          >
            Add Unit
          </Button>
        </Box>

        {sortedUnits.length === 0 ? (
          <Alert severity="info">No units found for this property.</Alert>
        ) : (
          <Stack spacing={1.5}>
            {sortedUnits.map((unit) => {
              const activeLease = getActiveLeaseForUnit(leases, unit.id);
              const tenant = activeLease
                ? tenantsById[Number(activeLease?.tenant)] || tenantsById[Number(activeLease?.tenant_id)] || null
                : null;
              const isOccupied = Boolean(activeLease);
              const tenantName = tenant?.full_name || tenant?.name || activeLease?.tenant_name || activeLease?.tenant_label || "Vacant";
              const statusColor = isOccupied ? "success" : "warning";
              const isExpanded = Number(expandedUnitId) === Number(unit.id);

              return (
                <Card
                  key={unit.id}
                  variant="outlined"
                  sx={{ borderColor: "divider", cursor: "pointer", transition: "all 120ms ease" }}
                  onClick={() => setExpandedUnitId(isExpanded ? null : unit.id)}
                >
                  <CardContent>
                    <Stack direction={{ xs: "column", md: "row" }} alignItems="flex-start" spacing={1.5}>
                      <Box sx={{ flex: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 700, color: "text.primary" }}>
                          Unit {unit.unit_number || "—"}
                        </Typography>
                        <Typography variant="caption" sx={{ color: "text.secondary" }}>
                          {getUnitSpecs(unit)}
                        </Typography>
                      </Box>
                      <Box sx={{ minWidth: 120 }}>
                        <Typography variant="body2" sx={{ color: isOccupied ? "text.primary" : "text.secondary" }}>
                          {isOccupied ? tenantName : "Vacant"}
                        </Typography>
                        <Typography variant="caption" sx={{ color: "text.secondary" }}>
                          {isOccupied ? "Tenant" : "No active lease"}
                        </Typography>
                      </Box>
                      <Box sx={{ minWidth: 120, textAlign: "right" }}>
                        <Typography variant="body2" sx={{ fontWeight: 700, color: "text.primary" }}>
                          {formatCurrency(unit?.rent_amount)}/mo
                        </Typography>
                        <Chip
                          size="small"
                          label={isOccupied ? "Occupied" : "Vacant"}
                          color={statusColor}
                          sx={{ mt: 0.4 }}
                        />
                      </Box>
                      <Box sx={{ minWidth: 160 }}>
                        <Typography variant="caption" sx={{ color: "text.secondary" }}>
                          Listing: {unit?.is_listed ? "Active" : "Off"}
                        </Typography>
                        <Typography variant="caption" sx={{ color: "text.secondary" }}>
                          {unit?.is_available ? "Available" : "Unavailable"}
                        </Typography>
                      </Box>
                      <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
                        <Button
                          size="small"
                          onClick={(event) => {
                            event.stopPropagation();
                            navigate(`/properties/${property.id}/units/${unit.id}/edit`);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          size="small"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleUnitToggleListing(unit);
                          }}
                          disabled={toggleBusyUnitId === unit.id}
                        >
                          {toggleBusyUnitId === unit.id ? <CircularProgress size={14} /> : unit?.is_listed ? "Unlist" : "List"}
                        </Button>
                        {!isOccupied ? (
                          <Button
                            size="small"
                            onClick={(event) => {
                              event.stopPropagation();
                              navigate(`/leases/new?unit_id=${unit.id}`);
                            }}
                            startIcon={<NoteAddIcon fontSize="small" />}
                          >
                            Create Lease
                          </Button>
                        ) : null}
                      </Box>
                    </Stack>

                    <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                      <Divider sx={{ my: 2 }} />
                      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
                        <Typography variant="body2" sx={{ color: "text.primary" }}>
                          Status: {activeLease ? "Active lease" : "Vacant"}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.primary" }}>
                          Tenant contact: {activeLease?.tenant_email || "No tenant on file"}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Lease start: {formatDate(activeLease?.start_date)}
                        </Typography>
                        <Typography variant="body2" sx={{ color: "text.secondary" }}>
                          Lease end: {formatDate(activeLease?.end_date)}
                        </Typography>
                      </Box>
                    </Collapse>
                  </CardContent>
                </Card>
              );
            })}
          </Stack>
        )}
      </Box>
    );
  };

  const renderFinancialsTab = () => {
    const hasAnyFinancialFields =
      toFiniteNumber(property?.management_fee_pct) !== null ||
      toFiniteNumber(property?.insurance_annual_premium) !== null ||
      toFiniteNumber(property?.tax_annual_amount) !== null;

    const revenue = occupancyStats?.monthlyRevenue || 0;
    const mgmtFee = managementFeePct !== null ? (revenue * managementFeePct) / 100 : null;
    const insurance = toFiniteNumber(property?.insurance_annual_premium);
    const tax = toFiniteNumber(property?.tax_annual_amount);
    const hasOperatingCosts = insurance !== null && tax !== null;
    const operatingCost = hasOperatingCosts ? insurance + tax : null;
    const noi = hasOperatingCosts ? revenue * 12 - operatingCost : null;

    return (
      <Stack spacing={2}>
        {!hasAnyFinancialFields && <Alert severity="warning">Add property details to see financial projections</Alert>}
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, gap: 2 }}>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Monthly revenue
            </Typography>
            <Typography variant="h6" sx={{ mt: 0.5, color: "text.primary", fontWeight: 700 }}>
              {hasAnyFinancialFields ? formatCurrency(revenue) : "--"}/mo
            </Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Management fee
            </Typography>
            <Typography variant="h6" sx={{ mt: 0.5, color: "text.primary", fontWeight: 700 }}>
              {managementFeePct !== null ? `${managementFeePct}%` : "--"}
            </Typography>
            <Typography variant="body2" sx={{ color: "text.secondary" }}>
              {mgmtFee !== null ? `${formatCurrency(mgmtFee)}/mo` : "--"}
            </Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Annual insurance premium
            </Typography>
            <Typography variant="h6" sx={{ mt: 0.5, color: "text.primary", fontWeight: 700 }}>
              {insurance !== null ? formatCurrency(insurance) : "--"}
            </Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Annual tax
            </Typography>
            <Typography variant="h6" sx={{ mt: 0.5, color: "text.primary", fontWeight: 700 }}>
              {tax !== null ? formatCurrency(tax) : "--"}
            </Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              Annual operating cost estimate
            </Typography>
            <Typography variant="h6" sx={{ mt: 0.5, color: "text.primary", fontWeight: 700 }}>
              {hasAnyFinancialFields ? formatCurrency(operatingCost) : "--"}
            </Typography>
          </Card>
          <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
            <Typography variant="caption" sx={{ color: "text.secondary" }}>
              NOI estimate
            </Typography>
            <Typography variant="h6" sx={{ mt: 0.5, color: "text.primary", fontWeight: 700 }}>
              {noi !== null ? formatCurrency(noi) : "--"}
            </Typography>
          </Card>
        </Box>
      </Stack>
    );
  };

  const renderOwnershipTab = () => {
    if (!hasOwnerInfo) {
      return (
        <Box>
          <Alert
            severity="info"
            action={<Button color="inherit" size="small" onClick={switchToEdit}>Edit Property</Button>}
          >
            No owner information on file
          </Alert>
        </Box>
      );
    }

    return (
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
        <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
          <Typography variant="subtitle1" sx={{ color: "text.primary", fontWeight: 700, mb: 1 }}>
            Owner info
          </Typography>
          <Stack spacing={0.8}>
            <Typography variant="body2">Name: {property?.owner_name || "—"}</Typography>
            <Typography variant="body2">Entity type: {formatTypeLabel(property?.owner_entity_type || "—")}</Typography>
            <Typography variant="body2">Email: {property?.owner_email || "—"}</Typography>
            <Typography variant="body2">Phone: {property?.owner_phone || "—"}</Typography>
          </Stack>
        </Card>

        <Card variant="outlined" sx={{ p: 2, borderColor: "divider" }}>
          <Typography variant="subtitle1" sx={{ color: "text.primary", fontWeight: 700, mb: 1 }}>
            Management agreement
          </Typography>
          <Stack spacing={0.8}>
            <Typography variant="body2">Fee: {formatTypeLabel(property?.management_fee_pct?.toString?.() || "—")}%</Typography>
            <Typography variant="body2">Start: {formatDate(property?.management_start_date)}</Typography>
            <Typography variant="body2">End: {formatDate(property?.management_end_date)}</Typography>
          </Stack>
        </Card>
      </Box>
    );
  };

  const renderDocumentsTab = () => {
    if (!property?.id) return <Alert severity="info">No property selected.</Alert>;

    return (
      <Stack spacing={2}>
        <Stack direction="row" justifyContent="flex-end">
          <Button
            component="label"
            variant="contained"
            sx={{ backgroundColor: ACCENT }}
            startIcon={photosUploading ? <CircularProgress size={14} color="inherit" /> : <AddPhotoAlternateIcon />}
            disabled={photosUploading}
          >
            Add Photos
            <input hidden type="file" accept="image/*" multiple onChange={handleUploadPhotoFiles} />
          </Button>
        </Stack>

        <Box>
          <Typography variant="subtitle1" sx={{ mb: 1, color: "text.primary", fontWeight: 700 }}>
            Documents
          </Typography>
          {documentsLoading && !documentsLoaded ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
              <CircularProgress size={20} sx={{ color: ACCENT }} />
            </Box>
          ) : (
            <TableContainer component={Paper} variant="outlined" sx={{ borderColor: "divider" }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Name</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {documents.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={4} sx={{ color: "text.secondary", textAlign: "center" }}>
                        No documents
                      </TableCell>
                    </TableRow>
                  ) : (
                    documents.map((doc) => (
                      <TableRow key={doc.id}>
                        <TableCell sx={{ color: "text.primary" }}>{doc?.name || doc?.file || `document-${doc.id}`}</TableCell>
                        <TableCell sx={{ color: "text.secondary" }}>{doc?.document_type || doc?.type || "General"}</TableCell>
                        <TableCell sx={{ color: "text.secondary" }}>{formatDate(doc?.uploaded_at || doc?.created_at)}</TableCell>
                        <TableCell align="right">
                          <Button
                            size="small"
                            startIcon={<CloudDownloadIcon />}
                            onClick={() => handleDownloadDocument(doc)}
                            disabled={downloadingDocumentId === doc.id}
                          >
                            {downloadingDocumentId === doc.id ? "Downloading..." : "Download"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Box>

        <Box>
          <Typography variant="subtitle1" sx={{ mb: 1, color: "text.primary", fontWeight: 700 }}>
            Photo gallery
          </Typography>
          {photosLoading && !photosLoaded ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
              <CircularProgress size={20} sx={{ color: ACCENT }} />
            </Box>
          ) : photos.length === 0 ? (
            <Typography sx={{ color: "text.secondary" }}>No photos</Typography>
          ) : (
            <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "repeat(2, 1fr)", md: "repeat(4, 1fr)" } }}>
              {photos.map((photo) => {
                const photoUrl = photo?.image || photo?.photo || photo?.file || photo?.url || "";
                return (
                  <Paper key={photo.id} variant="outlined" sx={{ p: 1, borderColor: "divider" }}>
                    <Box
                      component="img"
                      src={photoUrl}
                      alt={photo?.caption || "Property photo"}
                      sx={{ width: "100%", height: 130, objectFit: "cover", borderRadius: 1, mb: 1 }}
                    />
                    <Stack direction="row" justifyContent="flex-end" spacing={1}>
                      <Button size="small" color="error" onClick={() => handleDeletePhoto(photo.id)} startIcon={<DeleteIcon />}>
                        Remove
                      </Button>
                    </Stack>
                  </Paper>
                );
              })}
            </Box>
          )}
        </Box>

        {documents.length === 0 && photos.length === 0 ? <Alert severity="info">No documents or photos for this property.</Alert> : null}
      </Stack>
    );
  };

  const renderInsuranceTaxTab = () => {
    if (!hasInsuranceTaxInfo) {
      return (
        <Box>
          <Alert
            severity="info"
            action={<Button color="inherit" size="small" onClick={switchToEdit}>Edit Property</Button>}
          >
            No insurance or tax details on file
          </Alert>
        </Box>
      );
    }

    const insuranceBadge = insuranceStatus(property?.insurance_expiration);

    return (
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
        <Card variant="outlined" sx={{ borderColor: "divider", p: 2 }}>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
            <Typography variant="h6" sx={{ color: "text.primary", fontWeight: 700 }}>
              Insurance
            </Typography>
            {insuranceBadge ? (
              <Chip size="small" label={insuranceBadge.label} color={insuranceBadge.severity} variant="outlined" icon={<ErrorOutlineIcon />} />
            ) : null}
          </Stack>
          <Stack spacing={0.8} sx={{ mt: 1 }}>
            <Typography variant="body2">Provider: {property?.insurance_provider || "—"}</Typography>
            <Typography variant="body2">Policy number: {property?.insurance_policy_number || "—"}</Typography>
            <Typography variant="body2">Expiration: {formatDate(property?.insurance_expiration)}</Typography>
            <Typography variant="body2">Coverage amount: {formatCurrency(property?.insurance_coverage_amount)}</Typography>
            <Typography variant="body2">Annual premium: {formatCurrency(property?.insurance_annual_premium)}</Typography>
          </Stack>
        </Card>

        <Card variant="outlined" sx={{ borderColor: "divider", p: 2 }}>
          <Typography variant="h6" sx={{ color: "text.primary", fontWeight: 700, mb: 1 }}>
            Tax
          </Typography>
          <Stack spacing={0.8}>
            <Typography variant="body2">Parcel number: {property?.tax_parcel_number || "—"}</Typography>
            <Typography variant="body2">Assessed value: {formatCurrency(property?.tax_assessed_value)}</Typography>
            <Typography variant="body2">Annual tax amount: {formatCurrency(property?.tax_annual_amount)}</Typography>
          </Stack>
        </Card>
      </Box>
    );
  };

  const renderViewMode = () => {
    const typeLabel = property?.property_type || "Residential";

    return (
      <Box>
        <Box
          sx={{
            position: "sticky",
            top: 0,
            zIndex: 2,
            borderBottom: 1,
            borderColor: "divider",
            p: 2,
            backgroundColor: "background.default",
          }}
        >
          <Stack spacing={1.5}>
            <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={2}>
              <Box>
                <Typography variant="h5" sx={{ color: "text.primary", fontWeight: 700 }}>
                  {property?.name || "Property"}
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {formatAddress(property)}
                </Typography>
              </Box>
              <Stack direction="row" spacing={1}>
                <Chip
                  size="small"
                  label={typeLabel}
                  sx={{
                    bgcolor: "#111118",
                    color: "#fff",
                    fontWeight: 600,
                    fontSize: "0.7rem",
                    height: 24,
                    textTransform: "capitalize",
                    borderRadius: "6px",
                    px: 1.2,
                  }}
                />
              </Stack>
            </Stack>

            <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
              <Box />
              <Stack direction="row" spacing={1}>
                <IconButton size="small" onClick={switchToEdit} sx={{ color: ACCENT }}>
                  <EditIcon fontSize="small" />
                </IconButton>
                <IconButton size="small" onClick={() => setConfirmDeleteOpen(true)} sx={{ color: "error.main" }}>
                  <DeleteIcon fontSize="small" />
                </IconButton>
                <IconButton size="small" onClick={onClose} sx={{ color: "text.secondary" }}>
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Stack>
            </Stack>

            <Tabs
              value={activeTab}
              onChange={(event, nextValue) => setActiveTab(nextValue)}
              variant="scrollable"
              scrollButtons="auto"
              TabIndicatorProps={{ sx: { backgroundColor: "#111118" } }}
              sx={{
                minHeight: 0,
                "& .MuiTab-root": { textTransform: "none", fontWeight: 600, fontSize: "0.85rem", color: "text.secondary" },
                "& .Mui-selected": { color: "text.primary" },
              }}
            >
              <Tab label="Overview" />
              <Tab label="Units" />
              <Tab label="Financials" />
              <Tab label="Ownership" />
              <Tab label="Documents" />
              <Tab label="Insurance & Tax" />
            </Tabs>
          </Stack>
        </Box>

        <Box sx={{ p: 3 }}>
          {activeTab === 0 ? renderOverviewTab() : null}
          {activeTab === 1 ? renderUnitsTab() : null}
          {activeTab === 2 ? renderFinancialsTab() : null}
          {activeTab === 3 ? renderOwnershipTab() : null}
          {activeTab === 4 ? renderDocumentsTab() : null}
          {activeTab === 5 ? renderInsuranceTaxTab() : null}
        </Box>
      </Box>
    );
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        maxWidth="lg"
        fullWidth
        fullScreen={isMobile}
        PaperProps={{ sx: { minHeight: "70vh", backgroundColor: "background.default" } }}
        BackdropProps={{ sx: { backdropFilter: "blur(4px)" } }}
      >
        <DialogContent
          sx={{
            p: 0,
            "& .MuiOutlinedInput-root": {
              "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                borderColor: "#6B6B80",
              },
              "&:hover .MuiOutlinedInput-notchedOutline": {
                borderColor: "#6B6B80",
              },
            },
            "& .MuiInputLabel-root.Mui-focused": { color: "#6B6B80" },
            "& .MuiButton-contained": {
              bgcolor: "#111118",
              color: "#fff",
              "&:hover": { bgcolor: "#2a2a35" },
            },
            "& .MuiButton-outlined": {
              borderColor: "divider",
              color: "text.primary",
              "&:hover": { borderColor: "text.secondary", bgcolor: "transparent" },
            },
          }}
        >
          {dialogMode === "view" ? (
            renderViewMode()
          ) : (
            <Box sx={{ p: 3 }}>
              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                <Typography variant="h5" sx={{ color: "text.primary", fontWeight: 700 }}>
                  {dialogMode === "create" ? "Create Property" : "Edit Property"}
                </Typography>
                <IconButton onClick={onClose}>
                  <CloseIcon />
                </IconButton>
              </Stack>
              {renderPropertyForm()}
            </Box>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDeleteOpen} onClose={() => setConfirmDeleteOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete property?</DialogTitle>
        <DialogContent>
          <Typography>Are you sure you want to delete this property? This action cannot be undone.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmDeleteOpen(false)} color="inherit" disabled={deleting}>
            Cancel
          </Button>
          <Button onClick={deleteCurrentProperty} color="error" disabled={deleting} startIcon={<DeleteIcon />}>
            {deleting ? <CircularProgress size={16} color="inherit" /> : "Delete"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={3000}
        onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}
      >
        <Alert severity={snackbar.severity} onClose={() => setSnackbar((prev) => ({ ...prev, open: false }))}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </>
  );
}

export default PropertyDialog;








