import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Avatar,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Chip,
  MenuItem,
  Paper,
  Select,
  ToggleButton,
  ToggleButtonGroup,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { Star, StarBorder } from "@mui/icons-material";
import LaunchRoundedIcon from "@mui/icons-material/LaunchRounded";
import RateReviewIcon from "@mui/icons-material/RateReview";
import {
  getCustomers,
  getReviewSummary,
  getReviews,
  requestReview,
  respondToReview,
} from "../../services/api";

const PANEL_BG = "rgba(255,255,255,0.03)";
const PANEL_BORDER = "1px solid rgba(255,255,255,0.08)";
const SUBTLE_BORDER = "1px solid rgba(255,255,255,0.12)";
const MUTED_TEXT = "rgba(255,255,255,0.67)";
const STAR_COLOR = "#F59E0B";
const UNRESPONDED_WARNING = "#F59E0B";

const PLATFORM_META = {
  google: {
    label: "Google",
    icon: "G",
    chipBg: "rgba(66,133,244,0.18)",
    chipColor: "#93c5fd",
    chipBorder: "rgba(96,165,250,0.55)",
    bar: "#22c55e",
    accent: "#4285F4",
  },
  yelp: {
    label: "Yelp",
    icon: "Y",
    chipBg: "rgba(234,67,53,0.2)",
    chipColor: "#fecaca",
    chipBorder: "rgba(252,165,165,0.55)",
    bar: "#f97316",
    accent: "#D32323",
  },
  facebook: {
    label: "Facebook",
    icon: "f",
    chipBg: "rgba(24,119,242,0.2)",
    chipColor: "#bfdbfe",
    chipBorder: "rgba(147,197,253,0.55)",
    bar: "#2563eb",
    accent: "#1877f2",
  },
  unknown: {
    label: "Unknown",
    icon: "?",
    chipBg: "rgba(148,163,184,0.18)",
    chipColor: "#cbd5e1",
    chipBorder: "rgba(148,163,184,0.5)",
    bar: "#a1a1aa",
    accent: "#94a3b8",
  },
};

const DEFAULT_SUMMARY = {
  overallRating: 0,
  totalReviews: 0,
  unrespondedCount: 0,
  respondedCount: 0,
  googleRating: 0,
  yelpRating: 0,
  facebookRating: 0,
  distribution: {
    5: 0,
    4: 0,
    3: 0,
    2: 0,
    1: 0,
  },
};

const REQUEST_PREVIEW_TEMPLATE = {
  Email: {
    google:
      "Hi {name},\n\nThank you for choosing us. If you had a good experience, we’d be grateful if you could leave a quick review on Google to help more customers discover our services.\n\nThanks again!",
    yelp:
      "Hi {name},\n\nThank you for choosing us. If you had a good experience, we’d appreciate you leaving a review on Yelp.\n\nThanks again!",
    facebook:
      "Hi {name},\n\nThanks for being a customer. If you had a good experience, we’d appreciate a review on Facebook.",
  },
  SMS: {
    google: "Hi {name}, please leave us a review on Google when you can. It helps others find us.",
    yelp: "Hi {name}, please leave us a review on Yelp when you can. Thanks!",
    facebook: "Hi {name}, a quick review on our Facebook page would mean a lot. Thanks!",
  },
};

const RESPONSE_TEMPLATES = {
  positive: [
    {
      id: "positive-thank",
      label: "Thank and confirm",
      text:
        "Hi {name}, thank you for your review! We truly appreciate you taking the time to share your experience and we’re thrilled you had such a great one.",
    },
    {
      id: "positive-invite",
      label: "Thank you + Invite back",
      text: "Hi {name}, we appreciate the kind words and look forward to serving you again soon!",
    },
    {
      id: "positive-service-team",
      label: "Share praise with the team",
      text:
        "Hi {name}, thanks for sharing your feedback. Our team loves hearing what we did well—your kind words mean a lot to us.",
    },
  ],
  negative: [
    {
      id: "negative-apology",
      label: "Acknowledge + apologize",
      text:
        "Hi {name}, thank you for your honest review. I’m sorry your experience did not meet expectations—we take this seriously.",
    },
    {
      id: "negative-resolution",
      label: "Invite for resolution",
      text:
        "Hi {name}, thank you for the feedback on our {platform} experience. I’d like to make this right—please contact us so we can address this quickly.",
    },
    {
      id: "negative-followup",
      label: "Follow-up + ownership",
      text:
        "Hi {name}, I’m sorry we missed the mark and appreciate you telling us. Your feedback helps us improve and we’re working to make this better.",
    },
  ],
};

const DEFAULT_REQUEST_FORM = {
  customer: null,
  platform: "Google",
  sendMethod: "Email",
};

const parseList = (response) => {
  const payload = response?.data;
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
};

const parseNumber = (value, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toDecimal = (value) => parseNumber(value, 0).toFixed(1);

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const normalize = (value) => `${value || ""}`.trim().toLowerCase();

const formatDate = (value) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
};

const formatDateTime = (value) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(parsed);
};

const parsePlatform = (value) => {
  const normalized = normalize(value);
  if (["google", "yelp", "facebook"].includes(normalized)) {
    return normalized;
  }
  return "unknown";
};

const getPlatformMeta = (value) => PLATFORM_META[parsePlatform(value)] || PLATFORM_META.unknown;

const getReviewResponseText = (review = {}) => {
  const candidates = [
    review?.response_text,
    review?.responseText,
    review?.response,
    review?.reply_text,
    review?.owner_response,
    review?.admin_response,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string") {
      const trimmed = candidate.trim();
      if (trimmed) return trimmed;
    }
  }

  return "";
};

const getReviewDateValue = (review = {}) => {
  const value = review?.review_date || review?.created_at;
  if (!value) return Number.NaN;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? Number.NaN : parsed;
};

const getReviewResponseDate = (review = {}) => {
  const value = review?.response_date || review?.responded_at || review?.updated_at;
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return formatDateTime(parsed);
};

const buildReviewDateLabel = (review = {}) =>
  formatDate(review?.review_date || review?.created_at || "");

const hasResponse = (review) => Boolean(getReviewResponseText(review));

const parseCustomer = (review = {}) => {
  const customer = review?.customer;

  if (typeof customer === "object" && customer !== null) {
    const full = `${customer.first_name || ""} ${customer.last_name || ""}`.trim();
    return {
      id: customer.id || null,
      name: full || customer.company_name || customer.email || review?.customer_name || "Customer",
      email: customer.email || "",
    };
  }

  if (customer) {
    return {
      id: Number(customer),
      name: review?.customer_name || `Customer ${customer}`,
    };
  }

  if (review?.customer_name) {
    return {
      id: null,
      name: review.customer_name,
    };
  }

  return null;
};

const renderStars = (rating) => {
  const starCount = clamp(Math.round(parseNumber(rating, 0)), 0, 5);
  return (
    <Stack direction="row" spacing={0.2} alignItems="center">
      {Array.from({ length: 5 }).map((_, index) =>
        index < starCount ? (
          <Star key={`star-${index}`} sx={{ color: STAR_COLOR }} fontSize="small" />
        ) : (
          <StarBorder key={`star-empty-${index}`} sx={{ color: "rgba(255,255,255,0.35)" }} fontSize="small" />
        )
      )}
    </Stack>
  );
};

const fillTemplate = (template = "", review = {}) => {
  const customer = parseCustomer(review);
  const name = customer?.name || "there";
  const platformMeta = getPlatformMeta(review?.platform);
  return template
    .replaceAll("{name}", name)
    .replaceAll("{rating}", String(parseNumber(review?.rating, 0).toFixed(1)))
    .replaceAll("{platform}", platformMeta.label);
};

const parseNumberFromPayload = (payload, key, fallback = 0) =>
  Object.prototype.hasOwnProperty.call(payload, key) ? parseNumber(payload[key], fallback) : fallback;

const hasDistributionPayload = (payload = {}) =>
  ["five_star_count", "four_star_count", "three_star_count", "two_star_count", "one_star_count"].some((key) =>
    Object.prototype.hasOwnProperty.call(payload, key)
  );

const buildDistributionFromReviews = (reviews = []) => {
  const distribution = {
    5: 0,
    4: 0,
    3: 0,
    2: 0,
    1: 0,
  };

  reviews.forEach((review) => {
    const rating = clamp(Math.round(parseNumber(review?.rating, 0)), 1, 5);
    distribution[rating] += 1;
  });

  return distribution;
};

const buildPlatformAverage = (reviews = [], platform = "") => {
  const normalized = normalize(platform);
  const matching = reviews.filter((review) => parsePlatform(review?.platform) === normalized);
  if (!matching.length) return 0;
  const total = matching.reduce((sum, review) => sum + parseNumber(review?.rating, 0), 0);
  return total / matching.length;
};

const normalizeSummary = (payload = {}, reviews = []) => {
  const parsed = {
    ...DEFAULT_SUMMARY,
  };

  const distributionPayload = {
    5: parseNumber(payload.five_star_count, null),
    4: parseNumber(payload.four_star_count, null),
    3: parseNumber(payload.three_star_count, null),
    2: parseNumber(payload.two_star_count, null),
    1: parseNumber(payload.one_star_count, null),
  };

  parsed.distribution = hasDistributionPayload(payload)
    ? {
        5: parseNumberFromPayload(distributionPayload, 5, 0),
        4: parseNumberFromPayload(distributionPayload, 4, 0),
        3: parseNumberFromPayload(distributionPayload, 3, 0),
        2: parseNumberFromPayload(distributionPayload, 2, 0),
        1: parseNumberFromPayload(distributionPayload, 1, 0),
      }
    : buildDistributionFromReviews(reviews);

  parsed.totalReviews =
    Object.prototype.hasOwnProperty.call(payload, "total_reviews") && Number.isFinite(parseNumber(payload.total_reviews, NaN))
      ? parseNumber(payload.total_reviews, 0)
      : reviews.length;

  parsed.overallRating = Object.prototype.hasOwnProperty.call(payload, "average_rating")
    ? parseNumber(payload.average_rating, 0)
    : reviews.length
      ? reviews.reduce((sum, review) => sum + parseNumber(review?.rating, 0), 0) / reviews.length
      : 0;

  parsed.unrespondedCount = Object.prototype.hasOwnProperty.call(payload, "new_count")
    ? parseNumber(payload.new_count, 0)
    : reviews.filter((review) => !hasResponse(review)).length;

  parsed.respondedCount = Object.prototype.hasOwnProperty.call(payload, "responded_count")
    ? parseNumber(payload.responded_count, 0)
    : reviews.filter((review) => hasResponse(review)).length;

  parsed.googleRating =
    payload?.platforms?.google?.avg !== undefined
      ? parseNumber(payload.platforms.google.avg, 0)
      : buildPlatformAverage(reviews, "google");

  parsed.yelpRating =
    payload?.platforms?.yelp?.avg !== undefined
      ? parseNumber(payload.platforms.yelp.avg, 0)
      : buildPlatformAverage(reviews, "yelp");

  parsed.facebookRating =
    payload?.platforms?.facebook?.avg !== undefined
      ? parseNumber(payload.platforms.facebook.avg, 0)
      : buildPlatformAverage(reviews, "facebook");

  return parsed;
};

const buildRequestPreview = (form, previewCustomer) => {
  const method = form.sendMethod;
  const platform = normalize(form.platform);
  const methodTemplate = REQUEST_PREVIEW_TEMPLATE[method] || REQUEST_PREVIEW_TEMPLATE.Email;
  const template = methodTemplate[platform] || methodTemplate.google;
  const customerName = previewCustomer?.name || "there";
  return template.replaceAll("{name}", customerName);
};

const parseApiError = (error) => {
  const payload = error?.response?.data;
  if (!payload) return "Request failed.";
  if (typeof payload === "string") return payload;
  if (typeof payload?.detail === "string") return payload.detail;
  if (typeof payload?.error === "string") return payload.error;
  if (Array.isArray(payload?.non_field_errors) && payload.non_field_errors.length > 0) {
    return payload.non_field_errors[0];
  }

  for (const value of Object.values(payload)) {
    if (typeof value === "string") return value;
    if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  }

  return "Request failed.";
};

function FSReviewsReputation() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState(DEFAULT_SUMMARY);
  const [activeTab, setActiveTab] = useState("all");
  const [sortNewestFirst, setSortNewestFirst] = useState(true);

  const [responseOpen, setResponseOpen] = useState(false);
  const [activeReview, setActiveReview] = useState(null);
  const [responseText, setResponseText] = useState("");
  const [responseTemplateId, setResponseTemplateId] = useState("");
  const [responding, setResponding] = useState(false);

  const [requestOpen, setRequestOpen] = useState(false);
  const [requestForm, setRequestForm] = useState(DEFAULT_REQUEST_FORM);
  const [requestCustomers, setRequestCustomers] = useState([]);
  const [requestCustomersLoading, setRequestCustomersLoading] = useState(false);
  const [requestCustomersLoaded, setRequestCustomersLoaded] = useState(false);
  const [sendingRequest, setSendingRequest] = useState(false);

  const responseTemplates = useMemo(() => {
    const rating = parseNumber(activeReview?.rating, 0);
    return rating >= 4 ? RESPONSE_TEMPLATES.positive : RESPONSE_TEMPLATES.negative;
  }, [activeReview]);
  const requestCustomerPreview = useMemo(() => parseCustomer(requestForm.customer || {}), [requestForm.customer]);

  const requestText = useMemo(
    () => buildRequestPreview(requestForm, requestCustomerPreview),
    [requestForm, requestCustomerPreview]
  );

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError("");

    let reviewRows = [];

    try {
      const reviewsRes = await getReviews();
      reviewRows = parseList(reviewsRes);
      setReviews(reviewRows);
    } catch (fetchError) {
      const message = parseApiError(fetchError);
      setError(message);
      setReviews([]);
      reviewRows = [];
    }

    try {
      const summaryRes = await getReviewSummary();
      setSummary(normalizeSummary(summaryRes?.data || {}, reviewRows));
    } catch {
      setSummary(normalizeSummary({}, reviewRows));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const filteredReviews = useMemo(() => {
    const filter = normalize(activeTab);

    return reviews
      .filter((review) => {
        if (filter === "all") return true;
        if (filter === "new") return !hasResponse(review);
        if (filter === "responded") return hasResponse(review);
        return parsePlatform(review?.platform) === filter;
      })
      .sort((a, b) => {
        const aDate = getReviewDateValue(a);
        const bDate = getReviewDateValue(b);

        if (Number.isNaN(aDate) && Number.isNaN(bDate)) return 0;
        if (Number.isNaN(aDate)) return sortNewestFirst ? 1 : -1;
        if (Number.isNaN(bDate)) return sortNewestFirst ? -1 : 1;
        return sortNewestFirst ? bDate - aDate : aDate - bDate;
      });
  }, [activeTab, reviews, sortNewestFirst]);

  const distributionRows = useMemo(() => {
    const distribution = summary.distribution || DEFAULT_SUMMARY.distribution;
    const total = Object.values(distribution).reduce((sum, count) => sum + parseNumber(count, 0), 0);
    const rows = [5, 4, 3, 2, 1].map((value) => ({
      value,
      count: parseNumber(distribution[value], 0),
      color:
        value >= 4
          ? "#22c55e"
          : value === 3
          ? "#facc15"
          : value === 2
          ? "#fb923c"
          : "#ef4444",
    }));

    const maxCount = Math.max(...rows.map((row) => row.count), 0);

    return rows.map((row) => ({
      ...row,
      percent: total > 0 ? Math.round((row.count / total) * 100) : 0,
      width: maxCount > 0 ? (row.count / maxCount) * 100 : 0,
    }));
  }, [summary.distribution]);

  const loadRequestCustomers = useCallback(async () => {
    if (requestCustomersLoaded) return;

    setRequestCustomersLoading(true);
    try {
      const response = await getCustomers();
      setRequestCustomers(parseList(response));
      setRequestCustomersLoaded(true);
    } catch (customerError) {
      setSnackbar({
        open: true,
        severity: "error",
        message: parseApiError(customerError),
      });
    } finally {
      setRequestCustomersLoading(false);
    }
  }, [requestCustomersLoaded]);

  const openRequestDialog = useCallback(async () => {
    setRequestOpen(true);
    await loadRequestCustomers();
  }, [loadRequestCustomers]);

  const closeRequestDialog = () => {
    setRequestOpen(false);
  };

  const requestCustomerLabel = (customer) => {
    const full = `${customer?.first_name || ""} ${customer?.last_name || ""}`.trim();
    if (full) return `${full}${customer?.email ? ` (${customer.email})` : ""}`;
    if (customer?.company_name) {
      return `${customer.company_name}${customer?.email ? ` (${customer.email})` : ""}`;
    }
    return customer?.email || `Customer ${customer?.id || ""}`;
  };

  const openResponseDialog = (review) => {
    const templates = (parseNumber(review?.rating, 0) >= 4
      ? RESPONSE_TEMPLATES.positive
      : RESPONSE_TEMPLATES.negative);
    const baseTemplate = templates[0];
    setActiveReview(review);
    setResponseTemplateId(baseTemplate?.id || "");
    setResponseText(baseTemplate ? fillTemplate(baseTemplate.text, review) : "");
    setResponseOpen(true);
  };

  const closeResponseDialog = () => {
    setResponseOpen(false);
    setActiveReview(null);
    setResponseTemplateId("");
    setResponseText("");
  };

  const handleResponseTemplateChange = (event) => {
    const selectedTemplate = responseTemplates.find((template) => template.id === event.target.value);
    setResponseTemplateId(event.target.value);
    if (selectedTemplate) {
      setResponseText(fillTemplate(selectedTemplate.text, activeReview || {}));
    }
  };

  const saveResponse = async () => {
    if (!activeReview?.id) {
      setSnackbar({
        open: true,
        severity: "error",
        message: "Select a review first.",
      });
      return;
    }

    if (!responseText.trim()) {
      setSnackbar({
        open: true,
        severity: "error",
        message: "Response text is required.",
      });
      return;
    }

    setResponding(true);
    try {
      await respondToReview(activeReview.id, { response_text: responseText.trim() });
      setSnackbar({
        open: true,
        severity: "success",
        message: "Response saved.",
      });
      closeResponseDialog();
      await loadReviews();
    } catch (responseError) {
      setSnackbar({
        open: true,
        severity: "error",
        message: parseApiError(responseError),
      });
    } finally {
      setResponding(false);
    }
  };

  const submitRequest = async () => {
    if (!requestForm.customer) {
      setSnackbar({
        open: true,
        severity: "error",
        message: "Please select a customer.",
      });
      return;
    }

    setSendingRequest(true);
    try {
      const payload = {
        customer_id: requestForm.customer?.id || requestForm.customer,
        platform: normalize(requestForm.platform),
        send_method: normalize(requestForm.sendMethod),
        message: requestText,
      };

      await requestReview(payload);
      setSnackbar({
        open: true,
        severity: "success",
        message: "Review request queued.",
      });
      setRequestOpen(false);
      setRequestForm(DEFAULT_REQUEST_FORM);
    } catch (requestError) {
      setSnackbar({
        open: true,
        severity: "error",
        message: parseApiError(requestError),
      });
    } finally {
      setSendingRequest(false);
    }
  };

  const closeSnackbar = () => {
    setSnackbar((previous) => ({ ...previous, open: false }));
  };

  const handleSortChange = (_event, value) => {
    if (value === "newest" || value === "oldest") {
      setSortNewestFirst(value === "newest");
    }
  };

  const unrespondedHighlight = summary.unrespondedCount > 0;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2, py: 2 }}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ xs: "stretch", sm: "center" }}
        spacing={1.5}
      >
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700, color: "text.primary" }}>
            Reviews & Reputation
          </Typography>
          <Typography sx={{ mt: 0.5, color: MUTED_TEXT }}>Monitor and manage your online reviews</Typography>
        </Box>
        <Button variant="contained" onClick={openRequestDialog}>
          Request Review
        </Button>
      </Stack>

      <Stack direction={{ xs: "column", md: "row" }} spacing={1.5}>
        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(245, 158, 11, 0.22)", backgroundColor: "rgba(245, 158, 11, 0.08)" }}>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Typography sx={{ color: MUTED_TEXT }}>Overall Rating</Typography>
            <RateReviewIcon sx={{ color: STAR_COLOR }} />
          </Box>
          <Typography sx={{ color: STAR_COLOR, mt: 1, fontSize: 32, lineHeight: 1.1, fontWeight: 700 }}>
            {toDecimal(summary.overallRating)} ★
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(148,163,184,0.24)", backgroundColor: "rgba(59,130,246,0.08)" }}>
          <Typography sx={{ color: MUTED_TEXT }}>Total Reviews</Typography>
          <Typography sx={{ color: "#bfdbfe", mt: 1, fontSize: 32, lineHeight: 1.1, fontWeight: 700 }}>
            {summary.totalReviews}
          </Typography>
        </Paper>

        <Paper
          sx={{
            flex: 1,
            p: 2,
            border: `1px solid rgba(250, 204, 21, ${unrespondedHighlight ? "0.5" : "0.24"})`,
            backgroundColor: unrespondedHighlight ? "rgba(250,204,21,0.1)" : "rgba(148,163,184,0.06)",
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
            <Typography sx={{ color: MUTED_TEXT }}>New / Unresponded</Typography>
            {unrespondedHighlight ? (
              <Chip
                size="small"
                label="Action needed"
                variant="outlined"
                sx={{
                  color: UNRESPONDED_WARNING,
                  borderColor: `${UNRESPONDED_WARNING}77`,
                  backgroundColor: "rgba(245, 158, 11, 0.08)",
                  fontWeight: 600,
                }}
              />
            ) : null}
          </Stack>
          <Typography
            sx={{
              color: unrespondedHighlight ? UNRESPONDED_WARNING : "#d1d5db",
              mt: 1,
              fontSize: 32,
              lineHeight: 1.1,
              fontWeight: 700,
              animation: unrespondedHighlight ? "warningPulse 1.8s ease-in-out infinite" : "none",
              "@keyframes warningPulse": {
                "0%, 100%": {
                  filter: "brightness(1)",
                },
                "50%": {
                  filter: "brightness(1.2)",
                },
              },
            }}
          >
            {summary.unrespondedCount}
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(34, 197, 94, 0.25)", backgroundColor: "rgba(34,197,94,0.08)" }}>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Typography sx={{ color: MUTED_TEXT }}>Google Rating</Typography>
            <Box
              sx={{
                width: 22,
                height: 22,
                borderRadius: "50%",
                display: "grid",
                placeItems: "center",
                fontSize: 11,
                fontWeight: 700,
                color: PLATFORM_META.google.chipColor,
                backgroundColor: PLATFORM_META.google.chipBg,
              }}
            >
              G
            </Box>
          </Box>
          <Typography sx={{ color: "#86efac", mt: 1, fontSize: 32, lineHeight: 1.1, fontWeight: 700 }}>
            {toDecimal(summary.googleRating)} ★
          </Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(239, 68, 68, 0.25)", backgroundColor: "rgba(239,68,68,0.08)" }}>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Typography sx={{ color: MUTED_TEXT }}>Yelp Rating</Typography>
            <Box
              sx={{
                width: 22,
                height: 22,
                borderRadius: "50%",
                display: "grid",
                placeItems: "center",
                fontSize: 11,
                fontWeight: 700,
                color: PLATFORM_META.yelp.chipColor,
                backgroundColor: PLATFORM_META.yelp.chipBg,
              }}
            >
              Y
            </Box>
          </Box>
          <Typography sx={{ color: "#fca5a5", mt: 1, fontSize: 32, lineHeight: 1.1, fontWeight: 700 }}>
            {toDecimal(summary.yelpRating)} ★
          </Typography>
        </Paper>
      </Stack>

      <Paper sx={{ p: 2, border: PANEL_BORDER, backgroundColor: PANEL_BG }}>
        <Typography sx={{ mb: 1.5, fontWeight: 600, color: "text.primary" }}>Rating Distribution</Typography>
        <Stack spacing={1.2}>
          {distributionRows.map((row) => (
            <Box
              key={`distribution-${row.value}`}
              sx={{
                display: "grid",
                gridTemplateColumns: "48px 1fr 52px",
                alignItems: "center",
                gap: 1,
              }}
            >
              <Typography sx={{ color: "text.secondary", fontWeight: 600 }}>{row.value} ★</Typography>
              <Box sx={{ borderRadius: 999, height: 16, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.08)" }}>
                <Box
                  sx={{
                    width: `${row.width}%`,
                    height: "100%",
                    minWidth: row.count ? 4 : 0,
                    borderRadius: 999,
                    backgroundColor: row.color,
                    transition: "width 0.3s ease",
                  }}
                />
              </Box>
              <Typography sx={{ color: MUTED_TEXT, textAlign: "right" }}>
                {row.count} ({row.percent}%)
              </Typography>
            </Box>
          ))}
        </Stack>
      </Paper>

      <Paper sx={{ p: 2, border: PANEL_BORDER, backgroundColor: PANEL_BG }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          justifyContent="space-between"
          alignItems={{ xs: "stretch", sm: "center" }}
          spacing={1}
          sx={{ mb: 2 }}
        >
          <Tabs
            value={activeTab}
            onChange={(event, value) => setActiveTab(value)}
            variant="scrollable"
            scrollButtons="auto"
            sx={{ borderBottom: "1px solid rgba(255,255,255,0.12)", minHeight: 36 }}
          >
            <Tab label="All" value="all" />
            <Tab label="New" value="new" />
            <Tab label="Responded" value="responded" />
            <Tab label="Google" value="google" />
            <Tab label="Yelp" value="yelp" />
            <Tab label="Facebook" value="facebook" />
          </Tabs>
          <ToggleButtonGroup
            size="small"
            value={sortNewestFirst ? "newest" : "oldest"}
            exclusive
            onChange={handleSortChange}
            sx={{ alignSelf: "flex-start", borderRadius: 1, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.02)" }}
          >
            <ToggleButton value="newest" color="primary" sx={{ textTransform: "none", px: 1.5 }}>
              Newest First
            </ToggleButton>
            <ToggleButton value="oldest" color="primary" sx={{ textTransform: "none", px: 1.5 }}>
              Oldest First
            </ToggleButton>
          </ToggleButtonGroup>
        </Stack>

        {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}

        {loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
            <CircularProgress size={24} sx={{ color: STAR_COLOR }} />
          </Box>
        ) : filteredReviews.length === 0 ? (
          <Typography sx={{ color: MUTED_TEXT, py: 6, textAlign: "center" }}>No reviews found in this view.</Typography>
        ) : (
          <Stack spacing={1.5}>
              {filteredReviews.map((review) => {
                const platformMeta = getPlatformMeta(review?.platform);
                const customer = parseCustomer(review);
                const customerName = customer?.name || "Customer";
                const customerPath = customer?.id ? `/fs/customers?customer=${customer.id}` : "/fs/customers";
                const reviewerName = `${review?.reviewer_name || customerName}`.trim();
                const formattedReviewDate = buildReviewDateLabel(review);
                const hasDifferentCustomer = Boolean(
                  customerName &&
                    reviewerName &&
                    normalize(customerName) !== normalize(reviewerName)
                );
                const responseText = getReviewResponseText(review);
                const subtitleText = hasDifferentCustomer
                  ? `${customerName} · ${formattedReviewDate}`
                  : `${formattedReviewDate}`;

              return (
                <Paper
                  key={review.id}
                  sx={{
                    p: 1.75,
                    border: PANEL_BORDER,
                    borderLeft: `4px solid ${platformMeta.accent}`,
                    backgroundColor: "rgba(255,255,255,0.02)",
                    position: "relative",
                    overflow: "hidden",
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1} sx={{ mb: 0.8 }}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Chip
                        size="small"
                        avatar={
                          <Avatar
                            sx={{
                              width: 19,
                              height: 19,
                              fontSize: 11,
                              backgroundColor: platformMeta.chipBg,
                              color: platformMeta.chipColor,
                            }}
                          >
                            {platformMeta.icon}
                          </Avatar>
                        }
                        label={platformMeta.label}
                        sx={{
                          borderRadius: 1,
                          backgroundColor: "rgba(255,255,255,0.06)",
                          border: `1px solid ${platformMeta.chipBorder}`,
                          color: platformMeta.chipColor,
                          textTransform: "capitalize",
                        }}
                      />

                      <Typography sx={{ color: "text.primary", fontWeight: 600 }}>{reviewerName}</Typography>
                    </Stack>
                    {renderStars(review.rating)}
                  </Stack>

                  <Typography variant="caption" sx={{ color: "rgba(255,255,255,0.55)" }}>
                    {subtitleText}
                  </Typography>

                  <Typography sx={{ color: "text.primary", mt: 1.25, whiteSpace: "pre-wrap" }}>
                    {review.review_text || "—"}
                  </Typography>

                    {customer?.id ? (
                    <Box sx={{ mt: 1.25 }}>
                      <Button
                        size="small"
                        component={RouterLink}
                        to={customerPath}
                        startIcon={<LaunchRoundedIcon sx={{ fontSize: 16 }} />}
                        sx={{ color: "#60a5fa", p: 0 }}
                      >
                        View Customer: {customerName}
                      </Button>
                    </Box>
                  ) : null}

                  <Divider sx={{ borderColor: "rgba(255,255,255,0.12)", my: 1.2 }} />

                  {hasResponse(review) ? (
                    <Box
                      sx={{
                        border: "1px solid rgba(255,255,255,0.12)",
                        borderLeft: `3px solid ${platformMeta.accent}`,
                        borderRadius: 2,
                        p: 1,
                        ml: 1.5,
                        mt: 1,
                        backgroundColor: "rgba(255,255,255,0.03)",
                      }}
                    >
                      <Typography sx={{ fontWeight: 600, color: "text.primary", fontSize: 13 }}>
                        Your Response
                      </Typography>
                      <Typography sx={{ mt: 0.4, color: "text.secondary", whiteSpace: "pre-wrap" }}>
                        {responseText || "—"}
                      </Typography>
                      <Typography variant="caption" sx={{ color: MUTED_TEXT, display: "block", mt: 0.3 }}>
                        {getReviewResponseDate(review)}
                      </Typography>
                    </Box>
                  ) : (
                    <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
                      <Button size="small" variant="contained" onClick={() => openResponseDialog(review)}>
                        Respond
                      </Button>
                    </Box>
                  )}
                </Paper>
              );
            })}
          </Stack>
        )}
      </Paper>

      <Dialog
        open={responseOpen}
        onClose={closeResponseDialog}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            backgroundColor: "rgba(17,24,39,0.98)",
            border: "1px solid rgba(255,255,255,0.08)",
          },
        }}
      >
        <DialogTitle sx={{ color: "white" }}>Respond to Review</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.5, color: "white" }}>
          <Typography sx={{ color: MUTED_TEXT }}>Review text</Typography>
          <Paper
            sx={{ p: 1.5, border: SUBTLE_BORDER, backgroundColor: PANEL_BG, whiteSpace: "pre-wrap" }}
          >
            <Typography sx={{ color: "text.primary", whiteSpace: "pre-wrap" }}>
              {activeReview?.review_text || "No review text."}
            </Typography>
          </Paper>

          <FormControl fullWidth size="small">
            <Select
              value={responseTemplateId}
              onChange={handleResponseTemplateChange}
              displayEmpty
              sx={{ color: "white" }}
            >
              {responseTemplates.map((template) => (
                <MenuItem value={template.id} key={template.id}>
                  {template.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField
            multiline
            minRows={6}
            fullWidth
            size="small"
            label="Response"
            value={responseText}
            onChange={(event) => setResponseText(event.target.value)}
            InputProps={{ sx: { color: "white" } }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button onClick={closeResponseDialog}>Cancel</Button>
          <Button variant="contained" onClick={saveResponse} disabled={responding}>
            {responding ? "Saving..." : "Save"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={requestOpen}
        onClose={closeRequestDialog}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            backgroundColor: "rgba(17,24,39,0.98)",
            border: "1px solid rgba(255,255,255,0.08)",
          },
        }}
      >
        <DialogTitle sx={{ color: "white" }}>Request Review</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 1.5, color: "white" }}>
          <Autocomplete
            options={requestCustomers}
            loading={requestCustomersLoading}
            value={requestForm.customer}
            onChange={(event, value) => setRequestForm((prev) => ({ ...prev, customer: value }))}
            getOptionLabel={requestCustomerLabel}
            isOptionEqualToValue={(option, value) => option.id === value?.id}
            renderInput={(inputProps) => (
              <TextField
                {...inputProps}
                fullWidth
                size="small"
                label="Customer"
                InputProps={{ ...inputProps.InputProps, sx: { color: "white" } }}
              />
            )}
          />

          <FormControl fullWidth size="small">
            <Select
              value={requestForm.platform}
              onChange={(event) => setRequestForm((prev) => ({ ...prev, platform: event.target.value }))}
              sx={{ color: "white" }}
            >
              <MenuItem value="Google">Google</MenuItem>
              <MenuItem value="Yelp">Yelp</MenuItem>
              <MenuItem value="Facebook">Facebook</MenuItem>
            </Select>
          </FormControl>

          <FormControl fullWidth size="small">
            <Select
              value={requestForm.sendMethod}
              onChange={(event) => setRequestForm((prev) => ({ ...prev, sendMethod: event.target.value }))}
              sx={{ color: "white" }}
            >
              <MenuItem value="Email">Email</MenuItem>
              <MenuItem value="SMS">SMS</MenuItem>
            </Select>
          </FormControl>

          <Typography sx={{ color: MUTED_TEXT }}>Message Preview</Typography>
          <TextField
            multiline
            minRows={5}
            fullWidth
            value={requestText}
            InputProps={{ readOnly: true, sx: { color: "white" } }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button onClick={closeRequestDialog}>Cancel</Button>
          <Button variant="contained" onClick={submitRequest} disabled={sendingRequest}>
            {sendingRequest ? "Sending..." : "Send"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={closeSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert onClose={closeSnackbar} severity={snackbar.severity} sx={{ width: "100%" }}>
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default FSReviewsReputation;
