import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  Grid,
  Pagination,
  TextField,
  Typography,
} from "@mui/material";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import { formatBedroomLabel } from "../utils/unitDisplay";
import SEO from "../components/SEO";
import { extractList, getListings } from "../services/api";

const PRIMARY_TEXT = "text.primary";
const SECONDARY_TEXT = "text.secondary";
const BORDER_COLOR = "divider";

function formatCurrency(value) {
  const amount = Number.parseFloat(value);
  if (Number.isNaN(amount)) return "$0";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(Math.max(0, amount));
}

function ListingCard({ listing }) {
  const photo = listing?.listing_photos?.[0];
  const propertyName = listing.property_name || "Property";
  const unitLabel = listing.unit_number ? `Unit ${listing.unit_number}` : "";
  const title = listing.listing_title || `${propertyName}${unitLabel ? ` - ${unitLabel}` : ""}`;
  const address = listing.full_address || propertyName || "Listing";
  const details = `${formatBedroomLabel(listing?.bedrooms)} - ${listing?.bathrooms ?? "N/A"} ba - ${
    listing?.square_feet ?? "N/A"
  } sqft`;
  const listingUrl = `/listing/${listing.listing_slug}`;

  return (
    <Card
      component="a"
      href={listingUrl}
      sx={{
        height: "100%",
        border: "1px solid",
        borderColor: BORDER_COLOR,
        backgroundColor: "background.paper",
        color: PRIMARY_TEXT,
        borderRadius: 2,
        overflow: "hidden",
        textDecoration: "none",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        transition: "all 0.2s ease",
        "&:hover": {
          borderColor: "primary.main",
          transform: "translateY(-2px)",
          boxShadow: (theme) => theme.shadows[3],
        },
      }}
    >
      <Box>
        <Box
          sx={{
            width: "100%",
            height: 165,
            bgcolor: "background.default",
            display: "grid",
            placeItems: "center",
            borderBottom: "1px solid",
            borderColor: BORDER_COLOR,
            overflow: "hidden",
            position: "relative",
          }}
        >
          {photo ? (
            <img
              src={photo}
              alt={title}
              loading="lazy"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: "block",
              }}
            />
          ) : (
            <HomeWorkIcon sx={{ fontSize: 56, color: "text.disabled" }} />
          )}
        </Box>

        <CardContent sx={{ display: "flex", flexDirection: "column" }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 0.6, color: PRIMARY_TEXT }}>
            {title}
          </Typography>
          <Typography sx={{ fontSize: 13, color: SECONDARY_TEXT, mb: 0.6 }}>{address}</Typography>
          <Typography sx={{ fontWeight: 700, fontSize: 18, color: PRIMARY_TEXT, mb: 0.9 }}>
            {formatCurrency(listing.rent_amount)} / month
          </Typography>
          <Typography sx={{ fontSize: 12, color: SECONDARY_TEXT, mb: 0.8 }}>{details}</Typography>
          <Button
            fullWidth
            variant="outlined"
            component="span"
            sx={{
              mt: 1.4,
              backgroundColor: "background.paper",
              borderColor: BORDER_COLOR,
              color: PRIMARY_TEXT,
              textTransform: "none",
              borderRadius: "10px",
              fontWeight: 600,
              py: 1.05,
              "&:hover": {
                backgroundColor: "action.hover",
                borderColor: SECONDARY_TEXT,
              },
            }}
          >
            View Listing
          </Button>
        </CardContent>
      </Box>
    </Card>
  );
}

function ListingsIndex() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ min_rent: "", max_rent: "", bedrooms: "" });
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");

  const loadListings = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filters.min_rent) params.min_rent = filters.min_rent;
      if (filters.max_rent) params.max_rent = filters.max_rent;
      if (filters.bedrooms) params.bedrooms = filters.bedrooms;

      const response = await getListings(params);
      setListings(extractList(response.data));
      setError("");
    } catch {
      setError("Unable to load listings.");
      setListings([]);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    setPage(1);
    loadListings();
  }, [loadListings]);

  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(listings.length / pageSize) || 1);
  const visibleRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return listings.slice(start, start + pageSize);
  }, [listings, page]);

  return (
    <Box sx={{ px: 0, backgroundColor: "background.default", minHeight: "100vh", color: PRIMARY_TEXT }}>
      <Box sx={{ pt: "64px", px: { xs: 2, md: 3 } }}>
        <SEO
          title="Browse Listings"
          description="Browse available rental properties. Find apartments and homes with online applications, instant screening, and digital lease signing."
        />

        <Box
          sx={{
            mb: 1.6,
            fontSize: 13,
            color: SECONDARY_TEXT,
            display: "flex",
            alignItems: "center",
            gap: 0.8,
          }}
        >
          <Box
            component="a"
            href="/"
            sx={{ color: SECONDARY_TEXT, textDecoration: "underline", "&:hover": { color: PRIMARY_TEXT } }}
          >
            Home
          </Box>
          <span aria-hidden="true">?</span>
          <Box component="span" sx={{ color: PRIMARY_TEXT }}>Browse Listings</Box>
        </Box>

        <Typography variant="h4" sx={{ fontWeight: 700, color: PRIMARY_TEXT }}>
          Vacant Listings
        </Typography>
        <Typography sx={{ color: SECONDARY_TEXT, mb: 2 }}>Powered by Onyx PM</Typography>

        <Grid container spacing={1.5} sx={{ mb: 2, alignItems: "center" }}>
          <Grid item xs={12} sm={4} md={3}>
            <TextField
              fullWidth
              size="small"
              label="Min Rent"
              value={filters.min_rent}
              onChange={(event) => setFilters((prev) => ({ ...prev, min_rent: event.target.value }))}
              sx={{
                "& .MuiInputLabel-root": { color: SECONDARY_TEXT },
                "& .MuiOutlinedInput-root": {
                  backgroundColor: "background.paper",
                  borderRadius: "10px",
                  "& fieldset": { borderColor: BORDER_COLOR },
                  "&:hover fieldset": { borderColor: SECONDARY_TEXT },
                },
                "& .MuiInputBase-input": { color: PRIMARY_TEXT },
              }}
            />
          </Grid>
          <Grid item xs={12} sm={4} md={3}>
            <TextField
              fullWidth
              size="small"
              label="Max Rent"
              value={filters.max_rent}
              onChange={(event) => setFilters((prev) => ({ ...prev, max_rent: event.target.value }))}
              sx={{
                "& .MuiInputLabel-root": { color: SECONDARY_TEXT },
                "& .MuiOutlinedInput-root": {
                  backgroundColor: "background.paper",
                  borderRadius: "10px",
                  "& fieldset": { borderColor: BORDER_COLOR },
                  "&:hover fieldset": { borderColor: SECONDARY_TEXT },
                },
                "& .MuiInputBase-input": { color: PRIMARY_TEXT },
              }}
            />
          </Grid>
          <Grid item xs={12} sm={4} md={3}>
            <TextField
              fullWidth
              size="small"
              label="Bedrooms"
              value={filters.bedrooms}
              onChange={(event) => setFilters((prev) => ({ ...prev, bedrooms: event.target.value }))}
              sx={{
                "& .MuiInputLabel-root": { color: SECONDARY_TEXT },
                "& .MuiOutlinedInput-root": {
                  backgroundColor: "background.paper",
                  borderRadius: "10px",
                  "& fieldset": { borderColor: BORDER_COLOR },
                  "&:hover fieldset": { borderColor: SECONDARY_TEXT },
                },
                "& .MuiInputBase-input": { color: PRIMARY_TEXT },
              }}
            />
          </Grid>
        </Grid>

        {loading ? (
          <Typography sx={{ color: SECONDARY_TEXT }}>Loading listings...</Typography>
        ) : error ? (
          <Typography color="error">{error}</Typography>
        ) : listings.length === 0 ? (
          <Card
            sx={{
              border: "1px dashed",
              borderColor: BORDER_COLOR,
              borderRadius: 2,
              bgcolor: "background.paper",
              py: 4,
              textAlign: "center",
            }}
          >
            <Typography>No listings available yet.</Typography>
          </Card>
        ) : (
          <>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "repeat(1, minmax(0, 1fr))", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))" },
                gap: 1.5,
              }}
            >
              {visibleRows.map((listing) => (
                <Box key={listing.listing_slug || listing.id}>
                  <ListingCard listing={listing} />
                </Box>
              ))}
            </Box>
            {totalPages > 1 ? (
              <Box sx={{ mt: 2.5, display: "flex", justifyContent: "center" }}>
                <Pagination count={totalPages} page={page} onChange={(_, value) => setPage(value)} />
              </Box>
            ) : null}
          </>
        )}

        <Divider sx={{ mt: 3.5, mb: 2, borderColor: BORDER_COLOR }} />
        <Typography sx={{ color: SECONDARY_TEXT, fontSize: 12 }}>
          Search, compare, and apply to available units directly from your browser.
        </Typography>
      </Box>
    </Box>
  );
}

export default ListingsIndex;
