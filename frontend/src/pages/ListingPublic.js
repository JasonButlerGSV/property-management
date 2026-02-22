import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Grid,
  Stack,
  Typography,
} from "@mui/material";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import PetsIcon from "@mui/icons-material/Pets";
import ScheduleIcon from "@mui/icons-material/Schedule";
import SEO from "../components/SEO";
import { getListingBySlug } from "../services/api";
import { formatBedroomLabel } from "../utils/unitDisplay";

const PRIMARY_TEXT = "#1a1a2e";
const SECONDARY_TEXT = "#6b7280";
const MUTED_TEXT = "#9ca3af";
const BORDER_COLOR = "#e5e7eb";
const SUBTLE_BG = "#f8f9fb";
const SUBTLE_ACCENT_BG = "#f3f4f6";
const ACCENT = "#4f46e5";
const CTA_SUCCESS = "#059669";

function formatCurrency(value) {
  const amount = Number.parseFloat(value);
  if (Number.isNaN(amount)) return "$0";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Math.max(0, amount));
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function ListingPublic() {
  const { slug } = useParams();
  const [listing, setListing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadListing = useCallback(async () => {
    setLoading(true);
    try {
      const response = await getListingBySlug(slug);
      setListing(response.data || null);
      setError("");
    } catch {
      setListing(null);
      setError("Listing not found");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    loadListing();
  }, [loadListing]);

  const photos = useMemo(() => {
    if (!listing || !Array.isArray(listing.listing_photos)) return [];
    return listing.listing_photos.filter(Boolean);
  }, [listing]);

  const amenities = useMemo(() => {
    if (!listing || !Array.isArray(listing.listing_amenities)) return [];
    return listing.listing_amenities.filter(Boolean);
  }, [listing]);

  const listingTitle = listing?.listing_title
    ? listing.listing_title
    : listing?.unit_number
      ? `${listing.property_name || "Property"} - Unit ${listing.unit_number}`
      : "Listing";
  const addressLine = listing?.full_address || listing?.property_name || "";
  const applyUrl = listing?.listing_slug ? `/listing/${listing.listing_slug}/apply` : `/listing/${slug}/apply`;
  const listingUrl = listing?.listing_slug
    ? `https://www.onyx-pm.com/listing/${listing.listing_slug}`
    : "https://www.onyx-pm.com/listing/" + encodeURIComponent(slug || "");

  const seoTitle = listing
    ? `${listingTitle} | ${addressLine ? `${addressLine} | ` : ""}for rent`
    : "Listing not found";
  const seoDescription = listing
    ? `${listingTitle} for ${formatCurrency(listing?.rent_amount)} in ${addressLine || "this location"}. ${formatBedroomLabel(
        listing?.bedrooms
      )} / ${listing?.bathrooms ?? "N/A"} bath, ${listing?.square_feet ?? "N/A"} sqft. Apply online and explore this listing now.`
    : "This listing is no longer available.";

  const leaseTerm = listing?.listing_lease_term || "12 months";
  const availableText = listing?.listing_available_date ? formatDate(listing.listing_available_date) : "Immediately";
  const securityDeposit =
    listing?.listing_deposit === 0 || listing?.listing_deposit
      ? formatCurrency(listing.listing_deposit)
      : "Contact manager";
  const petPolicy = listing?.pet_policy || "Contact manager";

  const bedroomLabel = formatBedroomLabel(listing?.bedrooms);

  const specs = [
    { label: "Bedrooms", value: bedroomLabel },
    { label: "Bathrooms", value: listing?.bathrooms ?? "N/A" },
    { label: "Sq Ft", value: listing?.square_feet ? `${listing.square_feet}` : "N/A" },
  ];

  const contactEmail = listing?.listing_contact_email;
  const contactPhone = listing?.listing_contact_phone;

  const heroSidePhotos = [
    photos[1] || null,
    photos[2] || null,
  ];

  const apartmentJsonLd = listing
    ? {
        "@context": "https://schema.org",
        "@type": "Apartment",
        name: `${listingTitle} at ${addressLine}`,
          description: `${bedroomLabel} / ${listing?.bathrooms ?? "N/A"} bath, ${
            listing?.square_feet ?? "N/A"
          } sqft for ${formatCurrency(listing?.rent_amount)} at ${addressLine}.`,
        floorSize: {
          "@type": "QuantitativeValue",
          value: listing?.square_feet ? `${listing.square_feet}` : "0",
          unitCode: "FTK",
        },
        numberOfBedrooms: listing?.bedrooms ?? 0,
        numberOfBathroomsTotal: listing?.bathrooms ?? 0,
        address: {
          "@type": "PostalAddress",
          streetAddress: addressLine,
        },
        offers: {
          "@type": "Offer",
          price: `${listing?.rent_amount ?? "0"}`,
          priceCurrency: "USD",
          availability: "https://schema.org/InStock",
        },
      }
    : null;

  const utilityBar = (
    <Box
      sx={{
        position: "sticky",
        top: 0,
        zIndex: 1100,
        height: 48,
        backgroundColor: "#ffffff",
        borderBottom: `1px solid ${BORDER_COLOR}`,
        display: "flex",
        alignItems: "center",
      }}
    >
      <Box
        sx={{
          width: "100%",
          maxWidth: 1100,
          px: { xs: 2, sm: 3 },
          mx: "auto",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Button
          component={Link}
          to="/browse-listings"
          size="small"
          sx={{
            color: SECONDARY_TEXT,
            fontWeight: 600,
            textTransform: "none",
            minWidth: "auto",
          }}
        >
          {"\u2190"} Back to listings
        </Button>

        <Button
          component={Link}
          to={applyUrl}
          size="small"
          variant="contained"
          sx={{
            backgroundColor: ACCENT,
            color: "#fff",
            textTransform: "none",
            px: 2,
            borderRadius: "10px",
            fontWeight: 600,
            boxShadow: "none",
            "&:hover": {
              backgroundColor: "#4338ca",
              boxShadow: "none",
            },
          }}
        >
          Apply Now
        </Button>
      </Box>
    </Box>
  );

  if (loading) {
    return (
      <>
        <SEO title="Rental listing details" description="View available rental unit details and apply online." url={`/listing/${slug}`} />
        <Box sx={{ backgroundColor: "#ffffff", minHeight: "100vh", color: PRIMARY_TEXT }}>
          {utilityBar}
          <Box
            sx={{
              minHeight: "calc(100vh - 48px)",
              display: "grid",
              placeItems: "center",
              color: SECONDARY_TEXT,
            }}
          >
            <CircularProgress sx={{ color: ACCENT }} />
          </Box>
        </Box>
      </>
    );
  }

  if (error || !listing) {
    return (
      <>
        <SEO title="Listing not found" description={seoDescription} url={`/listing/${slug}`} />
        <Box sx={{ backgroundColor: "#ffffff", minHeight: "100vh", color: PRIMARY_TEXT }}>
          {utilityBar}
          <Box sx={{ maxWidth: 1100, mx: "auto", px: { xs: 2, sm: 3 }, py: 4 }}>
            <Alert severity="error" sx={{ mb: 2 }}>
              Listing not found
            </Alert>
            <Button
              component={Link}
              to="/browse-listings"
              size="small"
              sx={{ color: ACCENT, fontWeight: 600, textTransform: "none", p: 0 }}
            >
              {"\u2190"} Back to listings
            </Button>
          </Box>
        </Box>
      </>
    );
  }

  return (
    <>
      <SEO
        title={seoTitle}
        description={seoDescription}
        url={listingUrl}
        jsonLd={apartmentJsonLd}
      />
      <Box sx={{ backgroundColor: "#ffffff", minHeight: "100vh", color: PRIMARY_TEXT }}>
        {utilityBar}

        <Box sx={{ maxWidth: 1100, mx: "auto" }}>
          <Box
            id="listing-photos"
            sx={{
              position: "relative",
              mb: 4,
            }}
          >
            {photos.length === 0 ? (
              <Box
                sx={{
                  height: { xs: 320, sm: 420, md: 480 },
                  width: "100%",
                  background: "linear-gradient(145deg, #eef2ff 0%, #f8f9fa 100%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <HomeWorkIcon sx={{ fontSize: 88, color: "#c7d2fe" }} />
              </Box>
            ) : photos.length === 1 ? (
              <Box
                component="img"
                src={photos[0]}
                alt={`${listingTitle} photo`}
                loading="eager"
                sx={{
                  width: "100%",
                  height: { xs: 320, sm: 420, md: 480 },
                  maxHeight: 480,
                  objectFit: "cover",
                  display: "block",
                }}
              />
            ) : (
              <Box sx={{ position: "relative" }}>
                <Grid container spacing={1} sx={{ height: { xs: 420, md: 480 } }}>
                  <Grid item xs={12} md={8} sx={{ height: { xs: 320, md: 480 } }}>
                    <Box
                      component="img"
                      src={photos[0]}
                      alt={`${listingTitle} photo 1`}
                      loading="eager"
                      sx={{
                        width: "100%",
                        height: "100%",
                        maxHeight: 480,
                        objectFit: "cover",
                        display: "block",
                      }}
                    />
                  </Grid>
                  <Grid item xs={12} md={4} sx={{ display: { xs: "none", md: "block" }, height: { md: 480 } }}>
                    <Box sx={{ height: "100%", display: "grid", gridTemplateRows: "1fr 1fr", gap: 1 }}>
                      {heroSidePhotos.map((photo, index) =>
                        photo ? (
                          <Box
                            key={`${photo}-${index}`}
                            component="img"
                            src={photo}
                            alt={`${listingTitle} photo ${index + 2}`}
                            loading="lazy"
                            sx={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                              display: "block",
                            }}
                          />
                        ) : (
                          <Box
                            key={`hero-placeholder-${index}`}
                            sx={{
                              background: "linear-gradient(145deg, #eef2ff 0%, #f8f9fa 100%)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <HomeWorkIcon sx={{ color: "#d1d5db", fontSize: 48 }} />
                          </Box>
                        )
                      )}
                    </Box>
                  </Grid>
                </Grid>

                {photos.length >= 3 ? (
                  <Button
                    component="a"
                    href="#listing-photos"
                    size="small"
                    sx={{
                      position: "absolute",
                      right: 12,
                      bottom: 12,
                      color: "#ffffff",
                      backgroundColor: "rgba(0,0,0,0.48)",
                      textTransform: "none",
                      fontWeight: 600,
                      boxShadow: "none",
                      "&:hover": {
                        backgroundColor: "rgba(0,0,0,0.62)",
                        boxShadow: "none",
                      },
                    }}
                  >
                    View all {photos.length} photos
                  </Button>
                ) : null}
              </Box>
            )}
          </Box>

          <Box sx={{ px: { xs: 2, md: 3 }, pb: 4 }}>
            <Grid container spacing={4}>
              <Grid item xs={12} md={8}>
                <Typography
                  component="h1"
                  variant="h4"
                  sx={{ fontWeight: 800, color: PRIMARY_TEXT, lineHeight: 1.2 }}
                >
                  {listingTitle}
                </Typography>
                <Typography variant="body1" sx={{ mt: 0.5, color: SECONDARY_TEXT }}>
                  {addressLine}
                </Typography>

                <Box
                  sx={{
                    mt: 3,
                    borderRadius: 2,
                    backgroundColor: SUBTLE_BG,
                    py: 2,
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    position: "relative",
                  }}
                >
                  {specs.map((item, index) => (
                    <Box
                      key={item.label}
                      sx={{
                        px: 1,
                        position: "relative",
                        textAlign: "center",
                      }}
                    >
                      <Typography
                        variant="h6"
                        component="span"
                        sx={{
                          color: PRIMARY_TEXT,
                          fontWeight: 700,
                          fontSize: "1.45rem",
                          lineHeight: 1.1,
                        }}
                      >
                        {item.value}
                      </Typography>
                      <Typography
                        variant="caption"
                        component="div"
                        sx={{ color: SECONDARY_TEXT, mt: 0.5, display: "block" }}
                      >
                        {item.label}
                      </Typography>

                      {index < specs.length - 1 ? (
                        <Divider
                          orientation="vertical"
                          flexItem
                          sx={{
                            position: "absolute",
                            right: 0,
                            top: 8,
                            height: "calc(100% - 16px)",
                            borderColor: BORDER_COLOR,
                          }}
                        />
                      ) : null}
                    </Box>
                  ))}
                </Box>

                <Typography
                  variant="h5"
                  sx={{
                    mt: 4,
                    mb: 1.5,
                    color: PRIMARY_TEXT,
                    fontWeight: 700,
                    fontSize: "1.2rem",
                    lineHeight: 1.35,
                  }}
                >
                  About This Unit
                </Typography>
                <Typography
                  sx={{
                    color: "#4b5563",
                    lineHeight: 1.9,
                    fontSize: "1rem",
                    maxWidth: 860,
                  }}
                >
                  {listing.listing_description ||
                    "Contact the property manager for more details about this unit."}
                </Typography>

                {amenities.length > 0 ? (
                  <Box sx={{ mt: 4 }}>
                    <Typography
                      variant="h5"
                      sx={{
                        mb: 1.5,
                        color: PRIMARY_TEXT,
                        fontWeight: 700,
                        fontSize: "1.2rem",
                        lineHeight: 1.35,
                      }}
                    >
                      Features & Amenities
                    </Typography>

                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                      {amenities.map((item) => (
                        <Chip
                          key={item}
                          size="small"
                          icon={<CheckCircleIcon sx={{ color: MUTED_TEXT, fontSize: 16 }} />}
                          label={item}
                          sx={{
                            backgroundColor: SUBTLE_ACCENT_BG,
                            border: `1px solid ${BORDER_COLOR}`,
                            color: SECONDARY_TEXT,
                            borderRadius: "999px",
                            "& .MuiChip-label": {
                              fontSize: "0.82rem",
                            },
                          }}
                        />
                      ))}
                    </Box>
                  </Box>
                ) : null}

                <Box sx={{ mt: 4 }}>
                  <Typography
                    variant="h5"
                    sx={{
                      mb: 1.5,
                      color: PRIMARY_TEXT,
                      fontWeight: 700,
                      fontSize: "1.2rem",
                      lineHeight: 1.35,
                    }}
                  >
                    Lease Details
                  </Typography>

                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={6}>
                      <Typography
                        variant="caption"
                        sx={{ color: SECONDARY_TEXT, display: "block", mb: 0.5 }}
                      >
                        Available
                      </Typography>
                      <Typography sx={{ color: PRIMARY_TEXT }}>{availableText}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography
                        variant="caption"
                        sx={{ color: SECONDARY_TEXT, display: "block", mb: 0.5 }}
                      >
                        Lease Term
                      </Typography>
                      <Typography sx={{ color: PRIMARY_TEXT }}>{leaseTerm}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography
                        variant="caption"
                        sx={{ color: SECONDARY_TEXT, display: "block", mb: 0.5 }}
                      >
                        Security Deposit
                      </Typography>
                      <Typography sx={{ color: PRIMARY_TEXT }}>{securityDeposit}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography
                        variant="caption"
                        sx={{ color: SECONDARY_TEXT, display: "block", mb: 0.5 }}
                      >
                        Pet Policy
                      </Typography>
                      <Typography sx={{ color: PRIMARY_TEXT }}>{petPolicy}</Typography>
                    </Grid>
                  </Grid>
                </Box>
              </Grid>

              <Grid item xs={12} md={4}>
                <Box
                  sx={{
                    position: { xs: "static", md: "sticky" },
                    top: 80,
                    border: `1px solid ${BORDER_COLOR}`,
                    borderRadius: 2,
                    p: 3,
                    backgroundColor: "#ffffff",
                    boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
                  }}
                >
                  <Stack spacing={2}>
                    <Box>
                      <Box component="span" sx={{ color: ACCENT, fontSize: "2.2rem", fontWeight: 800 }}>
                        {formatCurrency(listing.rent_amount)}
                      </Box>
                      <Typography component="span" sx={{ color: SECONDARY_TEXT, fontSize: "1rem", ml: 0.6 }}>
                        /month
                      </Typography>
                    </Box>

                    <Divider />

                    <Box sx={{ color: SECONDARY_TEXT, display: "flex", flexDirection: "column", gap: 1 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <CalendarMonthIcon fontSize="small" />
                        <Typography sx={{ color: PRIMARY_TEXT, fontSize: "0.96rem" }}>
                          Available: {availableText}
                        </Typography>
                      </Box>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <ScheduleIcon fontSize="small" />
                        <Typography sx={{ color: PRIMARY_TEXT, fontSize: "0.96rem" }}>
                          Lease Term: {leaseTerm}
                        </Typography>
                      </Box>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <PetsIcon fontSize="small" />
                        <Typography sx={{ color: PRIMARY_TEXT, fontSize: "0.96rem" }}>
                          Pet Policy: {petPolicy}
                        </Typography>
                      </Box>
                    </Box>

                    <Divider />

                    <Button
                      component={Link}
                      to={applyUrl}
                      fullWidth
                      variant="contained"
                      sx={{
                        backgroundColor: CTA_SUCCESS,
                        color: "#fff",
                        borderRadius: "12px",
                        py: 1.5,
                        fontWeight: 600,
                        fontSize: "1rem",
                        textTransform: "none",
                        "&:hover": {
                          backgroundColor: "#047857",
                        },
                      }}
                    >
                      Apply Now
                    </Button>

                    <Typography sx={{ color: MUTED_TEXT, fontSize: "0.8rem", textAlign: "center" }}>
                      Free to apply · Takes about 10 minutes
                    </Typography>

                    {(contactEmail || contactPhone) ? (
                      <>
                        <Divider />
                        <Typography variant="subtitle2" sx={{ color: PRIMARY_TEXT, fontWeight: 600 }}>
                          Questions?
                        </Typography>
                        {contactEmail ? (
                          <Box
                            component="a"
                            href={`mailto:${contactEmail}`}
                            sx={{
                              color: ACCENT,
                              textDecoration: "none",
                              display: "inline-block",
                              mt: 0.4,
                              fontSize: "0.95rem",
                            }}
                          >
                            {contactEmail}
                          </Box>
                        ) : null}
                        {contactPhone ? (
                          <Box
                            component="a"
                            href={`tel:${contactPhone}`}
                            sx={{
                              color: ACCENT,
                              textDecoration: "none",
                              display: "inline-block",
                              mt: 0.4,
                              fontSize: "0.95rem",
                            }}
                          >
                            {contactPhone}
                          </Box>
                        ) : null}
                      </>
                    ) : null}
                  </Stack>
                </Box>
              </Grid>
            </Grid>
          </Box>
        </Box>

        <Box
          sx={{
            mt: 2,
            py: 2.5,
            backgroundColor: SUBTLE_BG,
          }}
        >
          <Box
            sx={{
              maxWidth: 1100,
              mx: "auto",
              px: { xs: 2, md: 3 },
              display: "flex",
              alignItems: "center",
              justifyContent: { xs: "center", md: "space-between" },
              flexWrap: "wrap",
              gap: 1.5,
              textAlign: { xs: "center", md: "left" },
            }}
          >
            <Typography sx={{ color: PRIMARY_TEXT, fontWeight: 600, fontSize: "1.05rem" }}>
              Interested in this unit?
            </Typography>
            <Button
              component={Link}
              to={applyUrl}
              size="small"
              variant="contained"
              sx={{
                backgroundColor: CTA_SUCCESS,
                color: "#fff",
                borderRadius: "12px",
                px: 2.2,
                py: 1,
                fontWeight: 600,
                textTransform: "none",
                "&:hover": {
                  backgroundColor: "#047857",
                },
              }}
            >
              Apply Now
            </Button>
          </Box>
        </Box>

        <Box
          component="footer"
          sx={{
            borderTop: `1px solid ${BORDER_COLOR}`,
            py: 3,
          }}
        >
          <Box
            sx={{
              color: MUTED_TEXT,
              maxWidth: 1100,
              mx: "auto",
              px: { xs: 2, md: 3 },
              textAlign: "center",
              fontSize: "0.75rem",
              lineHeight: 1.6,
            }}
          >
            Powered by {" "}
            <Box
              component="a"
              href="https://www.onyx-pm.com"
              target="_blank"
              rel="noopener noreferrer"
              sx={{ color: PRIMARY_TEXT, textDecoration: "none", fontWeight: 600 }}
            >
              Onyx PM
            </Box>
          </Box>
        </Box>
      </Box>
    </>
  );
}

export default ListingPublic;
