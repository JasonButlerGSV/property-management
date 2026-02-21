import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Snackbar,
  TextField,
  Tooltip,
  Typography,
  InputAdornment,
  alpha,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DescriptionIcon from "@mui/icons-material/Description";
import EditIcon from "@mui/icons-material/Edit";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import PhotoCameraBackIcon from "@mui/icons-material/PhotoCameraBack";
import SearchIcon from "@mui/icons-material/Search";
import ShareIcon from "@mui/icons-material/Share";
import { bulkPublish, extractList, getUnits } from "../services/api";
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

function getAddress(listing) {
  const parts = [
    listing?.property_address_line1,
    listing?.property_address_line2,
    listing?.property_city,
    [listing?.property_state, listing?.property_zip_code].filter(Boolean).join(" "),
  ]
    .flatMap((item) => (Array.isArray(item) ? item : [item]))
    .filter(Boolean);

  if (parts.length > 0) {
    return parts.join(", ");
  }

  return listing.full_address || "";
}

const ONYX_ACCENT = "#7C3AED";

const SYNDICATION_PLATFORMS = [
  { value: "zillow", label: "Zillow" },
  { value: "apartments_com", label: "Apartments.com" },
  { value: "realtor_com", label: "Realtor.com" },
  { value: "facebook", label: "Facebook Marketplace" },
  { value: "craigslist", label: "Craigslist" },
];

function ListingCard({ listing, onCopy, onSyndicate }) {
  const photo = listing?.listing_photos?.[0];
  const propertyName = listing?.property_name || "Property";
  const unitLabel = listing?.unit_number ? `Unit ${listing.unit_number}` : "Unit";
  const title = `${propertyName} ${unitLabel}`;
  const rent = formatCurrency(listing?.rent_amount);
  const statusLabel = listing?.is_listed ? "Listed" : "Unlisted";
  const publicUrl = listing?.listing_slug
    ? `${window.location.origin}/listing/${listing.listing_slug}`
    : "";
  const daysListed = getDaysListed(listing);
  const editPath = listing?.property ? `/properties/${listing.property}/units/${listing.id}/edit` : "/properties";
  const address = getAddress(listing);
  const specs = [];
  if (listing?.bedrooms !== null && listing?.bedrooms !== undefined) {
    specs.push(`${listing.bedrooms} BR`);
  }
  if (listing?.bathrooms !== null && listing?.bathrooms !== undefined) {
    specs.push(`${listing.bathrooms} BA`);
  }
  if (listing?.square_feet !== null && listing?.square_feet !== undefined) {
    specs.push(`${listing.square_feet} sqft`);
  }
  const hasApplicationMetric =
    listing?.application_count !== undefined || listing?.applications_count !== undefined;
  const applicationCount = Number(listing?.application_count ?? listing?.applications_count ?? 0);
  const propertyTypeGradient = (theme) =>
    theme.palette.mode === "dark"
      ? "linear-gradient(145deg, rgba(30,30,40,0.9) 0%, rgba(20,20,28,0.95) 100%)"
      : `linear-gradient(145deg, ${alpha(ONYX_ACCENT, 0.2)} 0%, rgba(236, 238, 255, 0.72) 100%)`;

  const copyToClipboard = async () => {
    if (!publicUrl) return;
    await navigator.clipboard.writeText(publicUrl);
    onCopy(publicUrl);
  };

  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        backgroundColor: "background.paper",
        border: (theme) => `1px solid ${theme.palette.divider}`,
        borderRadius: "16px",
        overflow: "hidden",
        transition: "all 0.2s",
        "&:hover": {
          border: "1px solid rgba(124,92,237,0.35)",
          transform: "translateY(-2px)",
          boxShadow: (theme) =>
            theme.palette.mode === "dark"
              ? "0 8px 24px rgba(0,0,0,0.3)"
              : "0 8px 24px rgba(124,92,237,0.16)",
        },
      }}
    >
      <Box
        sx={{
          height: 200,
          position: "relative",
          overflow: "hidden",
              background: (theme) => propertyTypeGradient(theme),
        }}
      >
        {photo ? (
          <Box
            component="img"
            src={photo}
            alt={title}
            sx={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
            }}
          />
        ) : null}
        <Chip
          size="small"
          label={statusLabel}
          sx={{
            position: "absolute",
            zIndex: 3,
            top: 10,
            left: 10,
            height: 20,
            borderRadius: "6px",
            fontWeight: 600,
            fontSize: "0.64rem",
            bgcolor: (theme) =>
              listing?.is_listed
                ? "rgba(34,197,94,0.14)"
                : theme.palette.mode === "dark"
                ? "rgba(255,255,255,0.14)"
                : "rgba(15,23,42,0.06)",
            color: (theme) =>
              listing?.is_listed
                ? theme.palette.mode === "dark"
                  ? "success.light"
                  : "success.main"
                : theme.palette.text.primary,
            border: (theme) =>
              listing?.is_listed
                ? "1px solid rgba(21,128,61,0.35)"
                : theme.palette.mode === "dark"
                ? "1px solid rgba(255,255,255,0.3)"
                : "1px solid rgba(15,23,42,0.12)",
          }}
        />
        <Chip
          size="small"
          label={`${rent}/mo`}
          sx={{
            position: "absolute",
            zIndex: 3,
            top: 12,
            right: 12,
            height: 22,
            borderRadius: "8px",
            px: 1.2,
            fontWeight: 700,
            fontSize: "0.78rem",
            color: "text.primary",
            bgcolor: (theme) => (theme.palette.mode === "dark" ? "rgba(12,12,18,0.76)" : "rgba(255,255,255,0.94)"),
            border: (theme) =>
              theme.palette.mode === "dark" ? "1px solid rgba(255,255,255,0.14)" : "1px solid rgba(15,23,42,0.12)",
            backdropFilter: "blur(4px)",
          }}
        />
        {!photo ? (
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              height: 200,
              width: "100%",
              background:
                (theme) =>
                  theme.palette.mode === "dark"
                    ? "linear-gradient(160deg, rgba(26,26,38,0.95) 0%, rgba(18,18,30,0.96) 48%, rgba(124,58,237,0.28) 100%)"
                    : "linear-gradient(160deg, rgba(246,244,255,0.95) 0%, rgba(233,232,255,0.96) 48%, rgba(124,58,237,0.28) 100%)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              p: 2,
            }}
          >
            <Box sx={{ alignSelf: "flex-end" }}>
              <PhotoCameraBackIcon sx={{ fontSize: 26, color: "rgba(255,255,255,0.38)" }} />
            </Box>
            <Box sx={{ mt: "auto" }}>
              <Typography sx={{ color: "rgba(255,255,255,0.94)", fontWeight: 700, fontSize: "1.05rem", lineHeight: 1.2 }}>
                {propertyName}
              </Typography>
              <Typography sx={{ color: "rgba(255,255,255,0.72)", fontSize: "0.82rem", mt: 0.2 }}>
                {unitLabel}
              </Typography>
              <Button
                size="small"
                component={Link}
                to={editPath}
                startIcon={<PhotoCameraBackIcon sx={{ fontSize: 15 }} />}
                sx={{
                  mt: 1.2,
                  textTransform: "none",
                  borderRadius: "7px",
                  px: 1.2,
                  py: 0.45,
                  minHeight: 0,
                  color: "common.white",
                  border: "1px solid rgba(124,58,237,0.45)",
                  backgroundColor: "rgba(124,58,237,0.2)",
                  "&:hover": {
                    backgroundColor: "rgba(124,58,237,0.28)",
                    borderColor: "rgba(124,58,237,0.65)",
                  },
                }}
              >
                Add Photo
              </Button>
            </Box>
          </Box>
        ) : null}
      </Box>

      <Box sx={{ p: 2.5, display: "flex", flexDirection: "column", flex: 1 }}>
        <Typography variant="h6" sx={{ color: "text.primary", fontWeight: 700, fontSize: "1.05rem", lineHeight: 1.25 }}>
          {propertyName}
        </Typography>
        <Typography sx={{ mt: 0.35, color: "text.secondary", fontSize: "0.84rem", fontWeight: 500 }}>
          {unitLabel}
        </Typography>
        <Typography sx={{ mt: 0.3, color: "text.secondary", fontSize: "0.82rem" }}>
          {address || "Address unavailable"}
        </Typography>
        <Typography sx={{ mt: 1, color: "text.secondary", fontSize: "0.84rem" }}>
          {specs.length > 0 ? specs.join(" · ") : "Specs coming soon"}
        </Typography>
        <Typography sx={{ mt: 2, color: "text.secondary", fontSize: "0.74rem", display: "flex", alignItems: "center", gap: 1 }}>
          {daysListed !== null ? (
            <>
              <CalendarTodayIcon sx={{ fontSize: 15 }} />
              {daysListed} days listed
            </>
          ) : null}
          {hasApplicationMetric ? (
            <>
              <DescriptionIcon sx={{ fontSize: 15, ml: 1.5 }} />
              {applicationCount} applications
            </>
          ) : null}
        </Typography>

        <Box
          sx={{
            px: 2.5,
            pb: 2,
            pt: 1,
            mt: "auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            borderTop: (theme) => `1px solid ${theme.palette.divider}`,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <IconButton
              size="small"
              component={Link}
              to={editPath}
              aria-label="Edit unit"
              sx={{ color: "text.secondary" }}
            >
              <EditIcon fontSize="small" />
            </IconButton>
            <Tooltip title="Copy link" arrow>
              <IconButton
                size="small"
                onClick={copyToClipboard}
                aria-label="Copy public link"
                sx={{ color: "text.secondary" }}
              >
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            {listing?.is_listed ? (
              <Button
                variant="outlined"
                size="small"
                startIcon={<ShareIcon fontSize="small" />}
                onClick={() => onSyndicate(listing)}
                sx={{
                  borderColor: "rgba(124,58,237,0.5)",
                  color: ONYX_ACCENT,
                  borderRadius: "8px",
                  textTransform: "none",
                  "&:hover": {
                    borderColor: ONYX_ACCENT,
                    backgroundColor: "rgba(124,58,237,0.12)",
                  },
                }}
              >
                Syndicate
              </Button>
            ) : null}
            <Button
              variant="outlined"
              component={publicUrl ? "a" : "button"}
              href={publicUrl || undefined}
              target="_blank"
              rel="noreferrer"
              size="small"
              disabled={!publicUrl}
              sx={{
                borderColor: "rgba(124,58,237,0.5)",
                color: ONYX_ACCENT,
                borderRadius: "8px",
                textTransform: "none",
                "&:hover": {
                  borderColor: ONYX_ACCENT,
                  backgroundColor: "rgba(124,58,237,0.08)",
                },
              }}
            >
              View Listing
            </Button>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

function MyListings() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [snackbarMessage, setSnackbarMessage] = useState("");
  const [syndicateDialogOpen, setSyndicateDialogOpen] = useState(false);
  const [syndicateListing, setSyndicateListing] = useState(null);
  const [selectedPlatforms, setSelectedPlatforms] = useState(["zillow"]);
  const [publishingSyndication, setPublishingSyndication] = useState(false);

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
    loadListings();
  }, [loadListings]);

  const filteredListings = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    return listings
      .filter((listing) => {
        if (statusFilter === "Listed") return Boolean(listing?.is_listed);
        if (statusFilter === "Unlisted") return !Boolean(listing?.is_listed);
        return true;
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
      });
  }, [listings, searchTerm, statusFilter]);

  const countLabel = `${filteredListings.length} active listings`;

  const handleCopy = () => {
    setSnackbarMessage("Public listing link copied");
    window.setTimeout(() => {
      setSnackbarMessage("");
    }, 1200);
  };

  const openSyndicationDialog = (listing) => {
    setSyndicateListing(listing);
    setSelectedPlatforms(["zillow"]);
    setSyndicateDialogOpen(true);
  };

  const togglePlatform = (platform) => {
    setSelectedPlatforms((current) =>
      current.includes(platform)
        ? current.filter((item) => item !== platform)
        : [...current, platform]
    );
  };

  const publishSyndication = async () => {
    if (!syndicateListing?.id || selectedPlatforms.length === 0) return;
    setPublishingSyndication(true);
    try {
      const response = await bulkPublish({
        unit_ids: [syndicateListing.id],
        platforms: selectedPlatforms,
      });
      const created = Number(response.data?.created || 0);
      const skipped = Number(response.data?.skipped || 0);
      setSnackbarMessage(
        `Syndication complete: ${created} created${skipped ? `, ${skipped} skipped` : ""}`
      );
      setSyndicateDialogOpen(false);
      setSyndicateListing(null);
      window.setTimeout(() => {
        setSnackbarMessage("");
      }, 2200);
    } catch (err) {
      setSnackbarMessage("Unable to syndicate this listing right now.");
      window.setTimeout(() => {
        setSnackbarMessage("");
      }, 2200);
    } finally {
      setPublishingSyndication(false);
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
                component={Link}
                to="/properties"
                size="small"
                variant="contained"
                startIcon={<AddIcon />}
                sx={{
                  textTransform: "none",
                  borderRadius: "8px",
                  backgroundColor: ONYX_ACCENT,
                  "&:hover": { backgroundColor: "#6d50ea" },
                  px: 3,
                  whiteSpace: "nowrap",
                }}
              >
                List a Unit
              </Button>
            </>
          )}
        />

        <Box sx={{ mb: 2, display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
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
          <Typography sx={{ ml: "auto", color: "text.secondary", fontSize: "0.9rem" }}>
            {countLabel}
          </Typography>
        </Box>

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
            <Button component={Link} to="/properties" variant="contained" sx={{ borderRadius: "8px" }}>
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
                onSyndicate={openSyndicationDialog}
              />
            ))}
          </Box>
        )}
      </Box>

      <Dialog
        open={syndicateDialogOpen}
        onClose={() => setSyndicateDialogOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Syndicate Listing</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 1.5, fontSize: "0.9rem", color: "text.secondary" }}>
            {syndicateListing?.property_name || "Property"} Unit {syndicateListing?.unit_number || ""}
          </Typography>
          <Box sx={{ display: "grid", gap: 0.5 }}>
            {SYNDICATION_PLATFORMS.map((platform) => (
              <FormControlLabel
                key={platform.value}
                control={
                  <Checkbox
                    checked={selectedPlatforms.includes(platform.value)}
                    onChange={() => togglePlatform(platform.value)}
                  />
                }
                label={platform.label}
              />
            ))}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSyndicateDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={publishSyndication}
            disabled={publishingSyndication || selectedPlatforms.length === 0}
          >
            Publish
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

