import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  IconButton,
  MenuItem,
  Select,
  Slider,
  Snackbar,
  Stack,
  TextField,
  Tooltip,
  Typography,
  InputAdornment,
  alpha,
  Switch,
} from "@mui/material";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import CloseIcon from "@mui/icons-material/Close";
import EditIcon from "@mui/icons-material/Edit";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import SearchIcon from "@mui/icons-material/Search";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import {
  extractList,
  deleteListingPhoto,
  getListingPhotos,
  getPropertyPhotos,
  getProperties,
  getUnits,
  uploadListingPhoto,
  updateUnit,
} from "../services/api";
import PageHeader from "../components/PageHeader";

function formatCurrency(value) {
  const amount = Number.parseFloat(value);
  if (Number.isNaN(amount)) return "$0";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Math.max(0, amount));
}

function getDaysListed(listing) {
  const dateValue = listing?.listed_date || listing?.created_at;
  if (!dateValue) return null;
  const created = new Date(dateValue);
  if (Number.isNaN(created.getTime())) return null;
  const now = new Date();
  const diff = Math.max(0, now.getTime() - created.getTime());
  return Math.floor(diff / (1000 * 60 * 60 * 24));
}

const ONYX_ACCENT = "#7C3AED";

const LIST_BEDROOM_OPTIONS = [
  { value: "", label: "Any" },
  { value: "1", label: "1 BR" },
  { value: "2", label: "2 BR" },
  { value: "3", label: "3 BR" },
  { value: "4+", label: "4+ BR" },
];

const SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "rent_high", label: "Rent: High → Low" },
  { value: "rent_low", label: "Rent: Low → High" },
];

const getPropertyIdFromListing = (listing) => {
  const property = listing?.property;
  if (property && typeof property === "object") {
    return `${property.id ?? ""}`;
  }
  return `${property ?? ""}`;
};

const getBedroomCount = (value) => {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

function ListingCard({ listing, onCopy, onToggleListing, onEdit }) {
  const primaryPhoto = (() => {
    // Unit listing photos (URL strings stored on unit)
    if (Array.isArray(listing?.listing_photos) && listing.listing_photos.length > 0) {
      return listing.listing_photos[0];
    }
    // Property photos (from UnitSerializer join)
    if (Array.isArray(listing?.property_photos) && listing.property_photos.length > 0) {
      const primary = listing.property_photos.find((photo) => photo?.is_primary);
      const selected = primary || listing.property_photos[0];
      return selected?.url;
    }
    return null;
  })();
  const propertyName = listing?.property_name || "Property";
  const unitLabel = listing?.unit_number ? `Unit ${listing.unit_number}` : "—";
  const rent = formatCurrency(listing?.rent_amount);
  const publicUrl = listing?.listing_slug
    ? `${window.location.origin}/listing/${listing.listing_slug}`
    : "";
  const daysListed = getDaysListed(listing);
  const address =
    listing?.full_address ||
    [listing?.property_address_line1, listing?.property_city, listing?.property_state, listing?.property_zip_code]
      .filter(Boolean)
      .join(", ") ||
    "Address unavailable";
  const specs = [];
  if (listing?.bedrooms !== null && listing?.bedrooms !== undefined) {
    const bedrooms = Number(listing?.bedrooms);
    if (Number.isFinite(bedrooms)) {
      specs.push(`${bedrooms} BR`);
    }
  }
  if (listing?.bathrooms !== null && listing?.bathrooms !== undefined) {
    const bathrooms = Number(listing?.bathrooms);
    if (Number.isFinite(bathrooms)) {
      specs.push(`${bathrooms.toFixed(1)} BA`);
    }
  }
  if (listing?.square_feet !== null && listing?.square_feet !== undefined) {
    const squareFeet = Number(listing?.square_feet);
    if (Number.isFinite(squareFeet)) {
      specs.push(`${squareFeet.toLocaleString("en-US")} sqft`);
    }
  }

  const copyToClipboard = async () => {
    if (!publicUrl) return;
    await navigator.clipboard.writeText(publicUrl);
    onCopy(publicUrl);
  };

  return (
    <Box
      sx={{
        borderRadius: "12px",
        overflow: "hidden",
        border: 1,
        borderColor: "divider",
        bgcolor: "background.paper",
        transition: "all 0.2s ease",
        display: "flex",
        flexDirection: "column",
        cursor: "pointer",
        "&:hover": {
          borderColor: "rgba(124,92,252,0.25)",
          transform: "translateY(-2px)",
          boxShadow: "0 8px 24px rgba(124,92,252,0.08)",
        },
      }}
    >
      <Box
        sx={{
          height: 200,
          position: "relative",
          overflow: "hidden",
          background: (theme) =>
            theme.palette.mode === "dark"
              ? "linear-gradient(145deg, rgba(30,30,40,0.9) 0%, rgba(20,20,28,0.95) 100%)"
              : `linear-gradient(145deg, ${alpha(ONYX_ACCENT, 0.2)} 0%, rgba(236, 238, 255, 0.72) 100%)`,
        }}
      >
        {primaryPhoto ? (
          <Box
            component="img"
            src={primaryPhoto}
            alt={listing.property_name || "Property"}
            sx={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
            }}
          />
        ) : (
          <Box
            sx={{
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
              color: "#fff",
            }}
          >
            <HomeWorkIcon sx={{ fontSize: 40, mb: 1, opacity: 0.7 }} />
            <Typography sx={{ fontSize: "0.8rem", fontWeight: 600, opacity: 0.8 }}>
              {listing.property_name || "Property"}
            </Typography>
            <Typography sx={{ fontSize: "0.7rem", opacity: 0.6 }}>Unit {listing.unit_number || "—"}</Typography>
          </Box>
        )}
        <Box
          sx={{
            position: "absolute",
            top: 12,
            left: 12,
            fontSize: "0.68rem",
            fontWeight: 700,
            letterSpacing: "0.04em",
            px: 1.2,
            py: 0.3,
            borderRadius: "6px",
            bgcolor: listing?.is_listed ? "#22c55e" : "rgba(0,0,0,0.5)",
            color: "#fff",
            textTransform: "uppercase",
          }}
        >
          {listing?.is_listed ? "Live" : "Draft"}
        </Box>
        <Box
          sx={{
            position: "absolute",
            top: 12,
            right: 12,
            fontSize: "0.875rem",
            fontWeight: 700,
            px: 1.8,
            py: 0.6,
            borderRadius: "8px",
            color: "#1a1a2e",
            bgcolor: "rgba(255,255,255,0.95)",
            backdropFilter: "blur(8px)",
            boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
          }}
        >
          {rent}/mo
        </Box>
      </Box>

      <Box sx={{ p: 2, display: "flex", flexDirection: "column", flex: 1 }}>
        <Typography sx={{ fontSize: "0.94rem", fontWeight: 700, color: "text.primary", lineHeight: 1.3 }}>
          {propertyName}
        </Typography>
        <Typography sx={{ fontSize: "0.78rem", color: "text.secondary", mt: 0.1 }}>
          {unitLabel}
        </Typography>
        <Typography sx={{ fontSize: "0.75rem", color: "text.disabled", mt: 0.25 }}>
          {address}
        </Typography>
        <Typography sx={{ fontSize: "0.78rem", color: "text.secondary", fontWeight: 500, letterSpacing: "0.01em", mt: 1.2 }}>
          {specs.length > 0 ? specs.join(" · ") : "Specs coming soon"}
        </Typography>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.8, mt: 1, pb: 1.5, fontSize: "0.72rem", color: "text.disabled" }}>
          <CalendarTodayIcon sx={{ fontSize: 13 }} />
          {`${daysListed ?? 0} day${(daysListed ?? 0) === 1 ? "" : "s"} listed`}
        </Box>

        <Box
          sx={{
            px: 2,
            mt: "auto",
            py: 1.2,
            borderTop: 1,
            borderColor: "divider",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Switch
              size="small"
              checked={Boolean(listing?.is_listed)}
              onChange={(event) => {
                event.stopPropagation();
                onToggleListing(listing);
              }}
              sx={{
                width: 38,
                height: 20,
                padding: 0,
                "& .MuiSwitch-switchBase": {
                  padding: "2px",
                  "&.Mui-checked": {
                    transform: "translateX(18px)",
                    color: "#fff",
                    "& + .MuiSwitch-track": {
                      backgroundColor: "#7C5CFC",
                      opacity: 1,
                    },
                  },
                },
                "& .MuiSwitch-thumb": {
                  width: 16,
                  height: 16,
                  boxShadow: "none",
                },
                "& .MuiSwitch-track": {
                  borderRadius: 10,
                  backgroundColor: (theme) =>
                    theme.palette.mode === "dark" ? "rgba(255,255,255,0.15)" : "#d1d5db",
                  opacity: 1,
                },
              }}
            />
            <Typography
              sx={{
                fontSize: "0.72rem",
                fontWeight: 600,
                color: listing?.is_listed ? "#7C5CFC" : "text.disabled",
                letterSpacing: "0.02em",
              }}
            >
              {listing?.is_listed ? "Live" : "Off"}
            </Typography>
          </Box>

          <Box sx={{ display: "flex", alignItems: "center", gap: 0 }}>
            <Tooltip title="Edit listing" arrow>
              <IconButton
                size="small"
                onClick={(event) => {
                  event.stopPropagation();
                  onEdit(listing);
                }}
                sx={{
                  color: "text.disabled",
                  p: 0.75,
                  borderRadius: "6px",
                  "&:hover": { color: "#7C5CFC", bgcolor: "rgba(124,92,252,0.06)" },
                }}
              >
                <EditIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
            <Tooltip title="Copy link" arrow>
              <IconButton
                size="small"
                onClick={(event) => {
                  event.stopPropagation();
                  copyToClipboard();
                }}
                disabled={!publicUrl}
                sx={{
                  color: "text.disabled",
                  p: 0.75,
                  borderRadius: "6px",
                  "&:hover": { color: "#7C5CFC", bgcolor: "rgba(124,92,252,0.06)" },
                }}
              >
                <ContentCopyIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
            {listing?.is_listed && publicUrl ? (
              <Tooltip title="View public listing" arrow>
                <IconButton
                  size="small"
                  component="a"
                  href={publicUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(event) => event.stopPropagation()}
                  sx={{
                    color: "#7C5CFC",
                    p: 0.75,
                    borderRadius: "6px",
                    "&:hover": { bgcolor: "rgba(124,92,252,0.06)" },
                  }}
                >
                  <OpenInNewIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            ) : null}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

function MyListings() {
  const navigate = useNavigate();
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [propertyFilter, setPropertyFilter] = useState("");
  const [bedroomFilter, setBedroomFilter] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [rentRange, setRentRange] = useState([0, 0]);
  const [snackbarMessage, setSnackbarMessage] = useState("");
  const [properties, setProperties] = useState([]);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderMode, setBuilderMode] = useState("create");
  const [builderPropertyId, setBuilderPropertyId] = useState("");
  const [builderUnitId, setBuilderUnitId] = useState("");
  const [builderForm, setBuilderForm] = useState({
    listing_title: "",
    listing_description: "",
    listing_amenities: [],
    listing_available_date: "",
    listing_lease_term: "12 months",
    listing_deposit: "",
    listing_contact_email: "",
    listing_contact_phone: "",
  });
  const [builderPhotos, setBuilderPhotos] = useState([]);
  const [propertyPhotos, setPropertyPhotos] = useState([]);
  const [builderNewFiles, setBuilderNewFiles] = useState([]);
  const [builderSaving, setBuilderSaving] = useState(false);
  const [builderUploading, setBuilderUploading] = useState(false);

  const loadProperties = useCallback(async () => {
    try {
      const response = await getProperties();
      setProperties(extractList(response.data));
    } catch (err) {
      // noop
    }
  }, []);

  const loadListings = useCallback(async () => {
    setLoading(true);
    try {
      const response = await getUnits();
      setListings(extractList(response.data));
      setError("");
    } catch (err) {
      setListings([]);
      setError("Unable to load your listings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProperties();
    loadListings();
  }, [loadListings, loadProperties]);

  const builderPropertyUnits = useMemo(() => {
    if (!builderPropertyId) return [];
    return listings.filter((u) => String(u.property) === String(builderPropertyId));
  }, [listings, builderPropertyId]);

  const builderSelectedUnit = useMemo(() => {
    if (!builderUnitId) return null;
    return listings.find((unit) => String(unit.id) === String(builderUnitId)) || null;
  }, [listings, builderUnitId]);

  const builderSelectedProperty = useMemo(() => {
    if (!builderPropertyId) return null;
    return properties.find((property) => String(property.id) === String(builderPropertyId)) || null;
  }, [builderPropertyId, properties]);

  const loadPhotosForUnit = async (unitId) => {
    try {
      const response = await getListingPhotos(unitId);
      setBuilderPhotos(extractList(response.data));
    } catch (err) {
      setBuilderPhotos([]);
    }
  };

  useEffect(() => {
    if (!builderPropertyId) {
      setPropertyPhotos([]);
      return;
    }

    const loadPropPhotos = async () => {
      try {
        const response = await getPropertyPhotos(builderPropertyId);
        setPropertyPhotos(Array.isArray(response?.data) ? response.data : response?.data?.results || []);
      } catch (err) {
        setPropertyPhotos([]);
      }
    };

    loadPropPhotos();
  }, [builderPropertyId]);

  const openBuilderForCreate = () => {
    setBuilderMode("create");
    setBuilderPropertyId("");
    setBuilderUnitId("");
    setBuilderForm({
      listing_title: "",
      listing_description: "",
      listing_amenities: [],
      listing_available_date: "",
      listing_lease_term: "12 months",
      listing_deposit: "",
      listing_contact_email: "",
      listing_contact_phone: "",
    });
    setBuilderPhotos([]);
    setPropertyPhotos([]);
    setBuilderNewFiles([]);
    setBuilderOpen(true);
  };

  const openBuilderForEdit = (listing) => {
    setBuilderMode("edit");
    const listingPropertyId =
      listing?.property && typeof listing.property === "object" ? listing.property?.id : listing?.property;
    setBuilderPropertyId(String(listingPropertyId || ""));
    setBuilderUnitId(String(listing.id || ""));
    setBuilderForm({
      listing_title: listing.listing_title || "",
      listing_description: listing.listing_description || "",
      listing_amenities: listing.listing_amenities || [],
      listing_available_date: listing.listing_available_date || "",
      listing_lease_term: listing.listing_lease_term || "12 months",
      listing_deposit: listing.listing_deposit || "",
      listing_contact_email: listing.listing_contact_email || "",
      listing_contact_phone: listing.listing_contact_phone || "",
    });
    setBuilderNewFiles([]);
    loadPhotosForUnit(listing.id);
    setBuilderOpen(true);
  };

  useEffect(() => {
    if (builderMode !== "create" || !builderUnitId) return;
    const unit = listings.find((unit) => String(unit.id) === String(builderUnitId));
    if (!unit) return;

    setBuilderForm((prev) => ({
      ...prev,
      listing_title: prev.listing_title || `${unit.property_name || "Property"} - Unit ${unit.unit_number || ""}`,
      listing_deposit: prev.listing_deposit || String(unit.rent_amount || ""),
    }));
    loadPhotosForUnit(unit.id);
  }, [builderMode, builderUnitId, listings]);

  const handlePhotoFileSelect = (event) => {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;
    setBuilderNewFiles((prev) => [...prev, ...files]);
  };

  const removeNewFile = (index) => {
    setBuilderNewFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleDeleteExistingPhoto = async (photoId) => {
    try {
      await deleteListingPhoto(photoId);
      setBuilderPhotos((prev) => prev.filter((photo) => photo.id !== photoId));
    } catch (err) {
      setSnackbarMessage("Unable to delete photo");
      setTimeout(() => setSnackbarMessage(""), 1500);
    }
  };

  const handleBuilderSave = async () => {
    if (!builderUnitId) return;
    const unit = listings.find((unit) => String(unit.id) === String(builderUnitId));
    if (!unit) return;

    try {
      setBuilderSaving(true);

      if (builderNewFiles.length > 0) {
        setBuilderUploading(true);
        for (const file of builderNewFiles) {
          await uploadListingPhoto(builderUnitId, file);
        }
      }

      const photosRes = await getListingPhotos(builderUnitId);
      const allPhotos = extractList(photosRes.data);
      const photoUrls = allPhotos.map((photo) => photo.url).filter(Boolean);

      const payload = {
        property: unit.property,
        unit_number: unit.unit_number || "",
        bedrooms: unit.bedrooms ?? 0,
        bathrooms: unit.bathrooms ?? 0,
        square_feet: unit.square_feet ?? 0,
        rent_amount: unit.rent_amount ?? 0,
        is_available: unit.is_available ?? true,
        is_listed: true,
        listing_title: builderForm.listing_title,
        listing_description: builderForm.listing_description,
        listing_photos: photoUrls,
        listing_amenities: builderForm.listing_amenities,
        listing_available_date: builderForm.listing_available_date || null,
        listing_lease_term: builderForm.listing_lease_term,
        listing_deposit: builderForm.listing_deposit || null,
        listing_contact_email: builderForm.listing_contact_email,
        listing_contact_phone: builderForm.listing_contact_phone,
      };
      await updateUnit(builderUnitId, payload);
      setBuilderOpen(false);
      setSnackbarMessage(builderMode === "create" ? "Unit listed successfully" : "Listing updated");
      setTimeout(() => setSnackbarMessage(""), 1500);
      loadListings();
    } catch (err) {
      setSnackbarMessage("Unable to save listing");
      setTimeout(() => setSnackbarMessage(""), 2000);
    } finally {
      setBuilderSaving(false);
      setBuilderUploading(false);
    }
  };

  const uniqueProperties = useMemo(() => {
    const map = new Map();
    listings.forEach((listing) => {
      const propertyId = getPropertyIdFromListing(listing);
      const propertyName = listing?.property_name;
      if (!propertyId || !propertyName) {
        return;
      }
      if (!map.has(propertyId)) {
        map.set(propertyId, propertyName);
      }
    });
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [listings]);

  const rentAmountRange = useMemo(() => {
    const rents = (Array.isArray(listings) ? listings : [])
      .map((listing) => Number.parseFloat(listing?.rent_amount))
      .filter((amount) => Number.isFinite(amount));
    if (rents.length === 0) {
      return [0, 0];
    }
    return [Math.min(...rents), Math.max(...rents)];
  }, [listings]);

  useEffect(() => {
    setRentRange(rentAmountRange);
  }, [rentAmountRange]);

  useEffect(() => {
    if (propertyFilter && !uniqueProperties.some((property) => property.id === propertyFilter)) {
      setPropertyFilter("");
    }
  }, [propertyFilter, uniqueProperties]);

  const filteredListings = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    return listings
      .filter((listing) => {
        if (statusFilter === "Listed") return Boolean(listing?.is_listed);
        if (statusFilter === "Unlisted") return !Boolean(listing?.is_listed);
        return true;
      })
      .filter((listing) => {
        if (!propertyFilter) return true;
        return getPropertyIdFromListing(listing) === propertyFilter;
      })
      .filter((listing) => {
        if (!bedroomFilter) return true;
        const bedrooms = getBedroomCount(listing?.bedrooms);
        if (bedroomFilter === "4+") {
          return Number.isFinite(bedrooms) && bedrooms >= 4;
        }
        const selectedBedrooms = Number.parseInt(bedroomFilter, 10);
        return bedrooms === selectedBedrooms;
      })
      .filter((listing) => {
        if (rentRange[0] === rentRange[1] && rentRange[0] === 0) return true;
        const rent = Number.parseFloat(listing?.rent_amount);
        if (!Number.isFinite(rent)) return true;
        return rent >= rentRange[0] && rent <= rentRange[1];
      })
      .filter((listing) => {
        if (!normalizedSearch) return true;
        const haystack = [
          listing?.property_name,
          listing?.unit_number,
          listing?.listing_title,
          listing?.listing_description,
        ]
          .map((value) => String(value || "").toLowerCase())
          .join(" ");
        return haystack.includes(normalizedSearch);
      })
      .slice()
      .sort((a, b) => {
        if (sortBy === "rent_high") {
          return Number(b?.rent_amount || 0) - Number(a?.rent_amount || 0);
        }
        if (sortBy === "rent_low") {
          return Number(a?.rent_amount || 0) - Number(b?.rent_amount || 0);
        }
        if (sortBy === "oldest") {
          return new Date(a?.created_at || 0).getTime() - new Date(b?.created_at || 0).getTime();
        }
        if (sortBy === "bedrooms") {
          const bedroomsA = getBedroomCount(a?.bedrooms) || 0;
          const bedroomsB = getBedroomCount(b?.bedrooms) || 0;
          return bedroomsB - bedroomsA;
        }
        const createdAtA = new Date(a?.created_at || 0).getTime();
        const createdAtB = new Date(b?.created_at || 0).getTime();
        return createdAtB - createdAtA;
      });
  }, [listings, searchTerm, statusFilter, propertyFilter, bedroomFilter, rentRange, sortBy]);

  const countLabel = `${filteredListings.length} active listings`;

  const handleCopy = () => {
    setSnackbarMessage("Public listing link copied");
    window.setTimeout(() => {
      setSnackbarMessage("");
    }, 1200);
  };

  const handleToggleListing = async (listing) => {
    try {
      const payload = {
        property: listing.property,
        unit_number: listing.unit_number || "",
        bedrooms: listing.bedrooms ?? 0,
        bathrooms: listing.bathrooms ?? 0,
        square_feet: listing.square_feet ?? 0,
        rent_amount: listing.rent_amount ?? 0,
        is_available: listing.is_available ?? true,
        is_listed: !listing.is_listed,
        listing_title: listing.listing_title || "",
        listing_description: listing.listing_description || "",
        listing_photos: listing.listing_photos || [],
        listing_amenities: listing.listing_amenities || [],
        listing_available_date: listing.listing_available_date || null,
        listing_lease_term: listing.listing_lease_term || "",
        listing_deposit: listing.listing_deposit || null,
        listing_contact_email: listing.listing_contact_email || "",
        listing_contact_phone: listing.listing_contact_phone || "",
      };
      await updateUnit(listing.id, payload);
      setSnackbarMessage(listing.is_listed ? "Unit unlisted" : "Unit listed");
      setTimeout(() => setSnackbarMessage(""), 1500);
      loadListings();
    } catch (err) {
      setSnackbarMessage("Unable to update listing status");
      setTimeout(() => setSnackbarMessage(""), 2000);
    }
  };

  return (
    <Box sx={{ backgroundColor: "background.default", minHeight: "100vh", px: { xs: 2, md: 3 }, py: 3 }}>
      <Box sx={{ maxWidth: 1200, mx: "auto" }}>
        <PageHeader
          title="Listings"
          subtitle="Manage your rental listings."
          actions={(
            <>
              <TextField
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                size="small"
                placeholder="Search listings..."
                InputProps={{
                  startAdornment: (
                  <InputAdornment position="start">
                      <SearchIcon sx={{ color: "text.secondary" }} />
                    </InputAdornment>
                  ),
                }}
                sx={{
                  width: 250,
                  "& .MuiOutlinedInput-root": {
                    backgroundColor: (theme) => alpha(theme.palette.text.primary, theme.palette.mode === "dark" ? 0.04 : 0.03),
                    borderRadius: "999px",
                    color: "text.primary",
                  },
                }}
              />
              <Button
                onClick={openBuilderForCreate}
                size="small"
                variant="contained"
                startIcon={<AddRoundedIcon />}
                sx={{
                  bgcolor: "#7C5CFC",
                  color: "#fff",
                  fontWeight: 600,
                  textTransform: "none",
                  borderRadius: "10px",
                  px: 3,
                  py: 1.2,
                  fontSize: "0.875rem",
                  boxShadow: "none",
                  "&:hover": {
                    bgcolor: "#6a4de0",
                    boxShadow: "none",
                  },
                  whiteSpace: "nowrap",
                }}
              >
                List a Unit
              </Button>
            </>
          )}
        />

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, alignItems: "center", mb: 2 }}>
          <Chip
            label="All"
            onClick={() => setStatusFilter("All")}
            sx={{
              color: statusFilter === "All" ? "common.white" : "text.secondary",
              borderColor: statusFilter === "All" ? ONYX_ACCENT : "divider",
              bgcolor: statusFilter === "All" ? ONYX_ACCENT : "transparent",
              borderRadius: "999px",
              "& .MuiChip-label": { px: 0.6 },
            }}
            variant={statusFilter === "All" ? "filled" : "outlined"}
          />
          <Chip
            label="Listed"
            onClick={() => setStatusFilter("Listed")}
            sx={{
              color: statusFilter === "Listed" ? "success.main" : "text.secondary",
              borderColor:
                statusFilter === "Listed" ? "success.main" : "divider",
              bgcolor: statusFilter === "Listed" ? (theme) => alpha(theme.palette.success.main, 0.18) : "transparent",
              borderRadius: "999px",
              "& .MuiChip-label": { px: 0.6 },
            }}
            variant={statusFilter === "Listed" ? "filled" : "outlined"}
          />
          <Chip
            label="Unlisted"
            onClick={() => setStatusFilter("Unlisted")}
            sx={{
              color: statusFilter === "Unlisted" ? "text.primary" : "text.secondary",
              borderColor:
                statusFilter === "Unlisted" ? "text.secondary" : "divider",
              bgcolor: statusFilter === "Unlisted" ? (theme) => alpha(theme.palette.text.primary, 0.08) : "transparent",
              borderRadius: "999px",
              "& .MuiChip-label": { px: 0.6 },
            }}
            variant={statusFilter === "Unlisted" ? "filled" : "outlined"}
          />
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel id="property-filter-label">Property</InputLabel>
            <Select
              labelId="property-filter-label"
              value={propertyFilter}
              label="Property"
              onChange={(event) => setPropertyFilter(event.target.value)}
            >
              <MenuItem value="">All Properties</MenuItem>
              {uniqueProperties.map((property) => (
                <MenuItem key={property.id} value={property.id}>
                  {property.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Box sx={{ display: "inline-flex", gap: 0.75, flexWrap: "wrap" }}>
            {LIST_BEDROOM_OPTIONS.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                onClick={() => setBedroomFilter(option.value)}
                sx={{
                  color: bedroomFilter === option.value ? "common.white" : "text.secondary",
                  borderColor: bedroomFilter === option.value ? ONYX_ACCENT : "divider",
                  bgcolor: bedroomFilter === option.value ? ONYX_ACCENT : "transparent",
                  borderRadius: "999px",
                  "& .MuiChip-label": { px: 0.6 },
                }}
                variant={bedroomFilter === option.value ? "filled" : "outlined"}
              />
            ))}
          </Box>

          <FormControl size="small" sx={{ minWidth: 220 }}>
            <InputLabel id="listings-sort-label">Sort</InputLabel>
            <Select
              labelId="listings-sort-label"
              value={sortBy}
              label="Sort"
              onChange={(event) => setSortBy(event.target.value)}
            >
              {SORT_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Box sx={{ maxWidth: 200, minWidth: 140, ml: 3 }}>
            <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 0.4, fontSize: "0.72rem" }}>
              Rent Range
            </Typography>
            <Slider
              size="small"
              min={rentAmountRange[0]}
              max={rentAmountRange[1] || 1}
              step={25}
              value={rentRange}
              onChange={(_, nextValue) => setRentRange(nextValue)}
              valueLabelDisplay="auto"
              disabled={rentAmountRange[0] === rentAmountRange[1]}
              marks={
                rentAmountRange[0] === rentAmountRange[1]
                  ? []
                  : [
                      { value: rentAmountRange[0], label: formatCurrency(rentAmountRange[0]) },
                      { value: rentAmountRange[1], label: formatCurrency(rentAmountRange[1]) },
                    ]
              }
              sx={{ "& .MuiSlider-markLabel": { fontSize: "0.72rem" } }}
            />
          </Box>
        </Box>
        <Typography sx={{ color: "text.secondary", fontSize: "0.9rem", mb: 2 }}>
          {countLabel}
        </Typography>

        {loading ? (
          <Typography sx={{ color: "text.secondary" }}>Loading listings...</Typography>
        ) : error ? (
          <Alert severity="error">{error}</Alert>
        ) : filteredListings.length === 0 ? (
          <Box
            sx={{
              p: 6,
              textAlign: "center",
              border: "1px dashed",
              borderRadius: "16px",
              borderColor: "divider",
              backgroundColor: (theme) => alpha(theme.palette.background.paper, 0.8),
            }}
          >
            <HomeWorkIcon sx={{ fontSize: 64, color: "text.secondary", mb: 1.2 }} />
            <Typography variant="h6" sx={{ color: "text.primary", mb: 1.2 }}>
              No listings yet
            </Typography>
            <Typography sx={{ color: "text.secondary", mb: 2.2 }}>
              List your first unit to start attracting tenants
            </Typography>
              <Button onClick={openBuilderForCreate} variant="contained" sx={{ borderRadius: "8px" }}>
                + List a Unit
              </Button>
          </Box>
        ) : (
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                sm: "repeat(2, 1fr)",
                lg: "repeat(3, 1fr)",
              },
              gap: 3,
            }}
          >
            {filteredListings.map((listing) => (
              <ListingCard
                key={listing.id || listing.listing_slug}
                listing={listing}
                onCopy={handleCopy}
                onToggleListing={handleToggleListing}
                onEdit={openBuilderForEdit}
              />
            ))}
          </Box>
        )}
      </Box>

      <Dialog open={builderOpen} onClose={() => setBuilderOpen(false)} fullWidth maxWidth="md" scroll="paper">
        <DialogTitle sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            {builderMode === "create" ? "List a Unit" : "Edit Listing"}
          </Typography>
          <IconButton onClick={() => setBuilderOpen(false)} size="small">
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
            {builderMode === "create" ? (
              <Box>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: "text.primary" }}>
                  Select Property & Unit
                </Typography>
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <TextField
                    select
                    label="Property"
                    value={builderPropertyId}
                    onChange={(event) => {
                      setBuilderPropertyId(event.target.value);
                      setBuilderUnitId("");
                    }}
                    fullWidth
                  >
                    <MenuItem value="">Select a property...</MenuItem>
                    {properties.map((property) => (
                      <MenuItem key={property.id} value={String(property.id)}>
                        {property.name}
                      </MenuItem>
                    ))}
                  </TextField>
                  <TextField
                    select
                    label="Unit"
                    value={builderUnitId}
                    onChange={(event) => setBuilderUnitId(event.target.value)}
                    fullWidth
                    disabled={!builderPropertyId}
                  >
                    <MenuItem value="">Select a unit...</MenuItem>
                    {builderPropertyUnits.map((unit) => (
                      <MenuItem key={unit.id} value={String(unit.id)}>
                        Unit {unit.unit_number} — {unit.bedrooms}BR / {unit.bathrooms}BA — $
                        {Number(unit.rent_amount || 0).toLocaleString()}/mo
                      </MenuItem>
                    ))}
                  </TextField>
                </Stack>
              </Box>
            ) : null}

            {builderSelectedProperty ? (
              <Box
                sx={{
                  p: 2,
                  borderRadius: 2,
                  bgcolor: (theme) =>
                    theme.palette.mode === "dark" ? "rgba(124,58,237,0.08)" : "rgba(124,58,237,0.04)",
                  border: "1px solid",
                  borderColor: (theme) =>
                    theme.palette.mode === "dark" ? "rgba(124,58,237,0.2)" : "rgba(124,58,237,0.12)",
                }}
              >
                <Typography
                  variant="caption"
                  sx={{
                    color: "text.secondary",
                    fontWeight: 600,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                  }}
                >
                  Property Details (auto-filled)
                </Typography>
                <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 600, color: "text.primary" }}>
                  {builderSelectedProperty.name}
                </Typography>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {[
                    builderSelectedProperty.address_line1,
                    builderSelectedProperty.city,
                    builderSelectedProperty.state,
                    builderSelectedProperty.zip_code,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </Typography>
                {builderSelectedUnit ? (
                  <Typography variant="body2" sx={{ mt: 0.5, color: "text.secondary" }}>
                    Unit {builderSelectedUnit.unit_number} · {builderSelectedUnit.bedrooms} BR ·{" "}
                    {builderSelectedUnit.bathrooms} BA · {builderSelectedUnit.square_feet} sqft · $
                    {Number(builderSelectedUnit.rent_amount || 0).toLocaleString()}/mo
                  </Typography>
                ) : null}
              </Box>
            ) : null}

            {builderUnitId ? (
              <>
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: "text.primary" }}>
                    Listing Details
                  </Typography>
                  <Stack spacing={2}>
                    <TextField
                      label="Listing Title"
                      value={builderForm.listing_title}
                      onChange={(e) => setBuilderForm((prev) => ({ ...prev, listing_title: e.target.value }))}
                      fullWidth
                      placeholder="e.g. Spacious 2BR with Mountain Views"
                    />
                    <TextField
                      label="Description"
                      value={builderForm.listing_description}
                      onChange={(e) => setBuilderForm((prev) => ({ ...prev, listing_description: e.target.value }))}
                      fullWidth
                      multiline
                      minRows={4}
                      placeholder="Describe the unit highlights, neighborhood, nearby amenities..."
                    />
                    <TextField
                      label="Amenities (comma separated)"
                      value={
                        Array.isArray(builderForm.listing_amenities)
                          ? builderForm.listing_amenities.join(", ")
                          : ""
                      }
                      onChange={(e) =>
                        setBuilderForm((prev) => ({
                          ...prev,
                          listing_amenities: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        }))
                      }
                      fullWidth
                      placeholder="Parking, Washer/Dryer, Pool, Gym, Central AC..."
                    />
                  </Stack>
                </Box>

                <Box>
                  {propertyPhotos.length > 0 ? (
                    <Box sx={{ mb: 2 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1, color: "text.primary" }}>
                        Property Photos (inherited)
                      </Typography>
                      <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mb: 1 }}>
                        These photos are shared across all units in this property. Manage them on the Properties page.
                      </Typography>
                      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 1, mb: 2 }}>
                        {propertyPhotos.map((photo) => (
                          <Box
                            key={photo.id}
                            sx={{
                              borderRadius: 1.5,
                              overflow: "hidden",
                              aspectRatio: "4/3",
                              opacity: 0.85,
                            }}
                          >
                            <Box
                              component="img"
                              src={photo.url || photo.image}
                              alt={photo.caption || "Property photo"}
                              sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                            />
                          </Box>
                        ))}
                      </Box>
                    </Box>
                  ) : null}

                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: "text.primary" }}>
                    Photos
                  </Typography>

                  {builderPhotos.length > 0 ? (
                    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 1, mb: 2 }}>
                      {builderPhotos.map((photo) => (
                        <Box
                          key={photo.id}
                          sx={{
                            position: "relative",
                            borderRadius: 1.5,
                            overflow: "hidden",
                            aspectRatio: "4/3",
                          }}
                        >
                          <Box
                            component="img"
                            src={photo.url || photo.image}
                            alt={photo.caption || "Listing photo"}
                            sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                          />
                          <IconButton
                            size="small"
                            onClick={() => handleDeleteExistingPhoto(photo.id)}
                            sx={{
                              position: "absolute",
                              top: 4,
                              right: 4,
                              bgcolor: "rgba(0,0,0,0.6)",
                              color: "#fff",
                              "&:hover": { bgcolor: "rgba(220,38,38,0.8)" },
                              width: 24,
                              height: 24,
                            }}
                          >
                            <CloseIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                        </Box>
                      ))}
                    </Box>
                  ) : null}

                  {builderNewFiles.length > 0 ? (
                    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 1, mb: 2 }}>
                      {builderNewFiles.map((file, index) => (
                        <Box
                          key={`new-${index}`}
                          sx={{
                            position: "relative",
                            borderRadius: 1.5,
                            overflow: "hidden",
                            aspectRatio: "4/3",
                            border: "2px dashed",
                            borderColor: "primary.main",
                          }}
                        >
                          <Box
                            component="img"
                            src={URL.createObjectURL(file)}
                            alt={file.name}
                            sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                          />
                          <IconButton
                            size="small"
                            onClick={() => removeNewFile(index)}
                            sx={{
                              position: "absolute",
                              top: 4,
                              right: 4,
                              bgcolor: "rgba(0,0,0,0.6)",
                              color: "#fff",
                              "&:hover": { bgcolor: "rgba(220,38,38,0.8)" },
                              width: 24,
                              height: 24,
                            }}
                          >
                            <CloseIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                          <Chip
                            label="New"
                            size="small"
                            sx={{
                              position: "absolute",
                              bottom: 4,
                              left: 4,
                              bgcolor: "primary.main",
                              color: "#fff",
                              fontSize: "0.65rem",
                              height: 18,
                            }}
                          />
                        </Box>
                      ))}
                    </Box>
                  ) : null}

                  <Button
                    variant="outlined"
                    component="label"
                    startIcon={<AddRoundedIcon />}
                    sx={{
                      borderStyle: "dashed",
                      borderColor: "divider",
                      color: "text.secondary",
                      textTransform: "none",
                    }}
                  >
                    Add Photos
                    <input type="file" hidden multiple accept="image/*" onChange={handlePhotoFileSelect} />
                  </Button>
                </Box>

                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: "text.primary" }}>
                    Lease Terms & Contact
                  </Typography>
                  <Stack spacing={2}>
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                      <TextField
                        label="Available Date"
                        type="date"
                        value={builderForm.listing_available_date}
                        onChange={(e) =>
                          setBuilderForm((prev) => ({
                            ...prev,
                            listing_available_date: e.target.value,
                          }))
                        }
                        fullWidth
                        InputLabelProps={{ shrink: true }}
                      />
                      <TextField
                        label="Lease Term"
                        value={builderForm.listing_lease_term}
                        onChange={(e) => setBuilderForm((prev) => ({ ...prev, listing_lease_term: e.target.value }))}
                        fullWidth
                        placeholder="12 months"
                      />
                    </Stack>
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                      <TextField
                        label="Security Deposit"
                        type="number"
                        value={builderForm.listing_deposit}
                        onChange={(e) =>
                          setBuilderForm((prev) => ({ ...prev, listing_deposit: e.target.value }))
                        }
                        fullWidth
                      />
                      <TextField
                        label="Contact Email"
                        value={builderForm.listing_contact_email}
                        onChange={(e) =>
                          setBuilderForm((prev) => ({ ...prev, listing_contact_email: e.target.value }))
                        }
                        fullWidth
                      />
                    </Stack>
                    <TextField
                      label="Contact Phone"
                      value={builderForm.listing_contact_phone}
                      onChange={(e) =>
                        setBuilderForm((prev) => ({ ...prev, listing_contact_phone: e.target.value }))
                      }
                      fullWidth
                    />
                  </Stack>
                </Box>
              </>
            ) : null}
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setBuilderOpen(false)} sx={{ color: "text.secondary" }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleBuilderSave}
            disabled={builderSaving || !builderUnitId}
            sx={{ minWidth: 140 }}
          >
            {builderSaving
              ? builderUploading
                ? "Uploading photos..."
                : "Saving..."
              : builderMode === "create"
              ? "Publish Listing"
              : "Save Changes"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(snackbarMessage)}
        autoHideDuration={2200}
        onClose={() => setSnackbarMessage("")}
        message={snackbarMessage}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </Box>
  );
}

export default MyListings;

