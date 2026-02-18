import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Avatar,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  FormGroup,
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
  Typography,
  TextField,
} from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { Star, StarBorder } from "@mui/icons-material";
import LaunchRoundedIcon from "@mui/icons-material/LaunchRounded";
import ReplyRoundedIcon from "@mui/icons-material/ReplyRounded";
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
const REQUEST_PLATFORMS = ["Google", "Yelp", "Facebook"];
const DEFAULT_REQUEST_FORM = {
  customer: null,
  email: "",
  platform: "Google",
  sendMethod: "Email",
  platforms: ["Google"],
  message: "",
};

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

const formatRelativeTime = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";

  const diffMinutes = Math.round((Date.now() - parsed.getTime()) / (1000 * 60));

  if (diffMinutes < 1) return "just now";
  if (diffMinutes < 60) return `${diffMinutes} minute${diffMinutes === 1 ? "" : "s"} ago`;

  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours === 1 ? "" : "s"} ago`;

  const diffDays = Math.round(diffHours / 24);
  if (diffDays < 30) return `${diffDays} day${diffDays === 1 ? "" : "s"} ago`;

  const diffMonths = Math.round(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths} month${diffMonths === 1 ? "" : "s"} ago`;

  const diffYears = Math.round(diffDays / 365);
  return `${diffYears} year${diffYears === 1 ? "" : "s"} ago`;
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
  (() => {
    const dateValue = review?.review_date || review?.created_at;
    const formatted = formatDate(dateValue);
    if (formatted === "—") return "—";
    const relative = formatRelativeTime(dateValue);
    return `${formatted}${relative ? ` · ${relative}` : ""}`;
  })();

const getReviewerInitial = (name = "") => {
  const initial = `${name || ""}`.trim();
  return initial ? initial.charAt(0).toUpperCase() : "?";
};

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
  const requestCustomerPreview = useMemo(() => {
    if (requestForm.customer) return parseCustomer(requestForm.customer);
    if (requestForm.email) return { name: requestForm.email, email: requestForm.email };
    return null;
  }, [requestForm.customer, requestForm.email]);
  const activeRequestPlatforms = useMemo(
    () => (requestForm.platforms?.length ? requestForm.platforms : [requestForm.platform]),
    [requestForm.platform, requestForm.platforms]
  );
  const requestText = useMemo(
    () =>
      buildRequestPreview(
        { ...requestForm, platform: activeRequestPlatforms[0] || requestForm.platform },
        requestCustomerPreview
      ),
    [requestForm.platforms, requestForm.platform, requestForm.sendMethod, requestCustomerPreview]
  );
  const requestMessageValue = requestForm.message || "";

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
    setRequestForm(DEFAULT_REQUEST_FORM);
    setRequestOpen(true);
    await loadRequestCustomers();
  }, [loadRequestCustomers]);

  const closeRequestDialog = () => {
    setRequestOpen(false);
    setRequestForm(DEFAULT_REQUEST_FORM);
  };

  const requestCustomerLabel = (customer) => {
    const full = `${customer?.first_name || ""} ${customer?.last_name || ""}`.trim();
    if (full) return `${full}${customer?.email ? ` (${customer.email})` : ""}`;
    if (customer?.company_name) {
      return `${customer.company_name}${customer?.email ? ` (${customer.email})` : ""}`;
    }
    return customer?.email || `Customer ${customer?.id || ""}`;
  };

  const handleRequestPlatformToggle = (platform) => {
    const normalized = platform;
    setRequestForm((previous) => {
      const current = previous.platforms || [];
      const next = current.includes(normalized)
        ? current.filter((value) => value !== normalized)
        : [...current, normalized];

      return {
        ...previous,
        platforms: next.length ? next : [platform],
      };
    });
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
    if (!requestForm.customer && !requestForm.email?.trim()) {
      setSnackbar({
        open: true,
        severity: "error",
        message: "Select a customer or enter an email.",
      });
      return;
    }

    if (!activeRequestPlatforms.length) {
      setSnackbar({
        open: true,
        severity: "error",
        message: "Select at least one platform.",
      });
      return;
    }

    const message = requestMessageValue.trim() || requestText;
    const basePayload = {
      send_method: normalize(requestForm.sendMethod),
      message,
    };

    if (requestForm.customer?.id || requestForm.customer) {
      basePayload.customer_id = requestForm.customer?.id || requestForm.customer;
    } else {
      basePayload.customer_email = requestForm.email.trim();
    }

    setSendingRequest(true);
    try {
      for (const platform of activeRequestPlatforms) {
        await requestReview({
          ...basePayload,
          platform: normalize(platform),
          message: requestMessageValue.trim() ? message : buildRequestPreview({ ...requestForm, platform }, requestCustomerPreview),
        });
      }

      setSnackbar({
        open: true,
        severity: "success",
        message:
          activeRequestPlatforms.length === 1
            ? "Review request queued."
            : `${activeRequestPlatforms.length} review requests queued.`,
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

  const reviewStats = useMemo(() => {
    const platformCounts = reviews.reduce(
      (accumulator, review) => {
        const platform = parsePlatform(review?.platform);
        if (accumulator[platform] !== undefined) {
          accumulator[platform] += 1;
        }
        return accumulator;
      },
      { google: 0, yelp: 0, facebook: 0 }
    );

    const totalReviews = parseNumber(summary.totalReviews, reviews.length);
    const unrespondedCount = Number.isFinite(summary.unrespondedCount)
      ? summary.unrespondedCount
      : reviews.filter((review) => !hasResponse(review)).length;
    const respondedCount = Number.isFinite(summary.respondedCount)
      ? summary.respondedCount
      : reviews.filter((review) => hasResponse(review)).length;

    const possibleWeeklyKeys = [
      "reviews_this_week",
      "reviewsThisWeek",
      "weekly_reviews",
      "this_week_count",
      "this_week_reviews",
    ];
    const weeklyCountFromSummary = possibleWeeklyKeys.find((key) =>
      Object.prototype.hasOwnProperty.call(summary, key)
    )
      ? parseNumber(summary[possibleWeeklyKeys.find((key) => Object.prototype.hasOwnProperty.call(summary, key))], 0)
      : Number.NaN;

    const weeklyCount = Number.isFinite(weeklyCountFromSummary)
      ? weeklyCountFromSummary
      : reviews.filter((review) => {
          const reviewDate = getReviewDateValue(review);
          if (Number.isNaN(reviewDate)) return false;
          return reviewDate >= Date.now() - 7 * 24 * 60 * 60 * 1000;
        }).length;

    return {
      counts: {
        all: totalReviews,
        new: unrespondedCount,
        responded: respondedCount,
        google: platformCounts.google,
        yelp: platformCounts.yelp,
        facebook: platformCounts.facebook,
      },
      weeklyCount,
      platformCounts,
    };
  }, [reviews, summary]);

  const { counts: tabCounts, weeklyCount, platformCounts } = reviewStats;
  const facebookRatingDisplay = platformCounts.facebook > 0 ? toDecimal(summary.facebookRating) : "N/A";
  const overallWeeklyTrend = `↑ ${weeklyCount} this week`;

  const unrespondedHighlight = tabCounts.new > 0;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2, py: 2, px: { xs: 2, md: 3 }, maxWidth: 1400, mx: "auto" }}>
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
          </Box>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 1 }}>
            <Typography sx={{ color: STAR_COLOR, fontSize: 32, lineHeight: 1.1, fontWeight: 700 }}>
              {toDecimal(summary.overallRating)}
            </Typography>
            {renderStars(summary.overallRating)}
          </Stack>
          <Typography sx={{ mt: 0.3, color: MUTED_TEXT }}>out of 5</Typography>
        </Paper>

        <Paper sx={{ flex: 1, p: 2, border: "1px solid rgba(148,163,184,0.24)", backgroundColor: "rgba(59,130,246,0.08)" }}>
          <Typography sx={{ color: MUTED_TEXT }}>Total Reviews</Typography>
          <Typography sx={{ color: "#bfdbfe", mt: 1, fontSize: 32, lineHeight: 1.1, fontWeight: 700 }}>
            {summary.totalReviews}
          </Typography>
          <Typography sx={{ mt: 0.3, color: MUTED_TEXT }}>{overallWeeklyTrend}</Typography>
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
            }}
          >
            {tabCounts.new}
          </Typography>
        </Paper>

        <Paper
          sx={{
            flex: 1,
            p: 2,
            border: "1px solid rgba(34, 197, 94, 0.25)",
            backgroundColor: "rgba(34,197,94,0.08)",
            position: "relative",
          }}
        >
          <Box
            sx={{
              width: 22,
              height: 22,
              borderRadius: "50%",
              position: "absolute",
              top: 10,
              right: 10,
              display: "grid",
              placeItems: "center",
              fontSize: 11,
              fontWeight: 700,
              color: PLATFORM_META.google.chipColor,
              backgroundColor: PLATFORM_META.google.chipBg,
            }}
          >
            {PLATFORM_META.google.icon}
          </Box>
          <Typography sx={{ color: MUTED_TEXT }}>Google Rating</Typography>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 1 }}>
            <Typography sx={{ color: "#86efac", fontSize: 32, lineHeight: 1.1, fontWeight: 700 }}>
              {toDecimal(summary.googleRating)}
            </Typography>
            {renderStars(summary.googleRating)}
          </Stack>
        </Paper>

        <Paper
          sx={{
            flex: 1,
            p: 2,
            border: "1px solid rgba(239, 68, 68, 0.25)",
            backgroundColor: "rgba(239,68,68,0.08)",
            position: "relative",
          }}
        >
          <Box
            sx={{
              width: 22,
              height: 22,
              borderRadius: "50%",
              position: "absolute",
              top: 10,
              right: 10,
              display: "grid",
              placeItems: "center",
              fontSize: 11,
              fontWeight: 700,
              color: PLATFORM_META.yelp.chipColor,
              backgroundColor: PLATFORM_META.yelp.chipBg,
            }}
          >
            {PLATFORM_META.yelp.icon}
          </Box>
          <Typography sx={{ color: MUTED_TEXT }}>Yelp Rating</Typography>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 1 }}>
            <Typography sx={{ color: "#fca5a5", fontSize: 32, lineHeight: 1.1, fontWeight: 700 }}>
              {toDecimal(summary.yelpRating)}
            </Typography>
            {renderStars(summary.yelpRating)}
          </Stack>
        </Paper>

        <Paper
          sx={{
            flex: 1,
            p: 2,
            border: "1px solid rgba(24, 119, 242, 0.25)",
            backgroundColor: "rgba(24,119,242,0.06)",
            position: "relative",
          }}
        >
          <Box
            sx={{
              width: 22,
              height: 22,
              borderRadius: "50%",
              position: "absolute",
              top: 10,
              right: 10,
              display: "grid",
              placeItems: "center",
              fontSize: 11,
              fontWeight: 700,
              color: PLATFORM_META.facebook.chipColor,
              backgroundColor: PLATFORM_META.facebook.chipBg,
            }}
          >
            {PLATFORM_META.facebook.icon}
          </Box>
          <Typography sx={{ color: MUTED_TEXT }}>Facebook Rating</Typography>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 1 }}>
            <Typography sx={{ color: "#93c5fd", fontSize: 32, lineHeight: 1.1, fontWeight: 700 }}>
              {facebookRatingDisplay}
            </Typography>
            {platformCounts.facebook > 0 ? renderStars(summary.facebookRating) : null}
          </Stack>
          {platformCounts.facebook === 0 ? (
            <Typography sx={{ mt: 0.3, color: MUTED_TEXT }}>N/A</Typography>
          ) : null}
        </Paper>
      </Stack>

      <Paper sx={{ p: 2, border: PANEL_BORDER, backgroundColor: PANEL_BG, borderRadius: 2 }}>
        <Typography sx={{ mb: 1.5, fontWeight: 600, color: "text.primary" }}>Rating Distribution</Typography>
        <Stack spacing={1.2}>
          {distributionRows.map((row) => (
            <Box
              key={`distribution-${row.value}`}
              sx={{
                display: "grid",
                gridTemplateColumns: "40px 1fr auto",
                alignItems: "center",
                gap: 1,
              }}
            >
              <Typography sx={{ width: 40, color: "text.secondary", fontWeight: 600 }}>{row.value} ★</Typography>
              <Box sx={{ borderRadius: "10px", height: 20, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.08)" }}>
                <Box
                  sx={{
                    width: `${row.width}%`,
                    height: "100%",
                    minWidth: row.count ? 4 : 0,
                    borderRadius: "10px",
                    backgroundColor: row.color,
                    transition: "width 0.3s ease",
                  }}
                />
              </Box>
              <Typography sx={{ color: MUTED_TEXT, textAlign: "right", minWidth: 52 }}>
                {row.percent}%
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
            <Tab label={`All (${tabCounts.all})`} value="all" />
            <Tab label={`New (${tabCounts.new})`} value="new" />
            <Tab label={`Responded (${tabCounts.responded})`} value="responded" />
            <Tab label={`Google (${tabCounts.google})`} value="google" />
            <Tab label={`Yelp (${tabCounts.yelp})`} value="yelp" />
            <Tab label={`Facebook (${tabCounts.facebook})`} value="facebook" />
          </Tabs>
          <ToggleButtonGroup
            size="small"
            value={sortNewestFirst ? "newest" : "oldest"}
            exclusive
            onChange={handleSortChange}
            sx={{
              alignSelf: "flex-start",
              borderRadius: 2,
              border: "1px solid rgba(255,255,255,0.14)",
              overflow: "hidden",
              backgroundColor: "rgba(255,255,255,0.03)",
              "& .MuiToggleButton-root": {
                border: 0,
                color: "text.secondary",
                textTransform: "none",
                px: 1.5,
              },
              "& .MuiToggleButton-root.Mui-selected": {
                color: "text.primary",
                backgroundColor: "rgba(255,255,255,0.12)",
              },
            }}
          >
            <ToggleButton value="newest" sx={{ textTransform: "none", px: 1.5 }}>
              Newest First
            </ToggleButton>
            <ToggleButton value="oldest" sx={{ textTransform: "none", px: 1.5 }}>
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
              const reviewResponseText = getReviewResponseText(review);
              const hasDifferentCustomer = Boolean(
                customerName &&
                  reviewerName &&
                  normalize(customerName) !== normalize(reviewerName)
              );

              return (
                <Paper
                  key={review.id}
                  sx={{
                    p: 2,
                    border: PANEL_BORDER,
                    borderLeft: `4px solid ${platformMeta.accent}`,
                    backgroundColor: "rgba(255,255,255,0.02)",
                    position: "relative",
                    overflow: "hidden",
                    transition: "transform 0.16s ease, border-color 0.16s ease",
                    "&:hover": {
                      transform: "translateY(-1px)",
                      borderColor: "rgba(255,255,255,0.22)",
                    },
                  }}
                >
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1.5}>
                    <Avatar
                      sx={{
                        width: 36,
                        height: 36,
                        fontSize: 14,
                        fontWeight: 600,
                        bgcolor: "rgba(255,255,255,0.14)",
                        color: "text.primary",
                        textTransform: "uppercase",
                      }}
                    >
                      {getReviewerInitial(reviewerName)}
                    </Avatar>

                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap">
                        <Typography sx={{ color: "text.primary", fontWeight: 600 }}>{reviewerName}</Typography>
                        <Typography variant="caption" sx={{ color: MUTED_TEXT }}>
                          {buildReviewDateLabel(review)}
                        </Typography>
                        <Chip
                          size="small"
                          label={platformMeta.label}
                          sx={{
                            borderRadius: 2,
                            height: 22,
                            backgroundColor: "rgba(255,255,255,0.06)",
                            border: `1px solid ${platformMeta.chipBorder}`,
                            color: platformMeta.chipColor,
                          }}
                        />
                      </Stack>
                      {hasDifferentCustomer ? (
                        <Typography sx={{ mt: 0.2, color: MUTED_TEXT, fontSize: 12 }}>
                          {customerName}
                        </Typography>
                      ) : null}
                    </Box>

                    {renderStars(review.rating)}
                  </Stack>

                  <Typography sx={{ color: "text.primary", mt: 1.1, whiteSpace: "pre-wrap", fontSize: 14, lineHeight: 1.6 }}>
                    {review.review_text || "—"}
                  </Typography>

                  {customer?.id ? (
                    <Box sx={{ mt: 1.25 }}>
                      <Chip
                        size="small"
                        clickable
                        component={RouterLink}
                        to={customerPath}
                        icon={<LaunchRoundedIcon sx={{ fontSize: 14 }} />}
                        label={`View Customer: ${customerName}`}
                        sx={{
                          borderRadius: 2,
                          color: platformMeta.chipColor,
                          borderColor: platformMeta.chipBorder,
                          backgroundColor: "rgba(255,255,255,0.05)",
                        }}
                      />
                    </Box>
                  ) : null}

                  {reviewResponseText ? (
                    <>
                      <Divider sx={{ borderColor: "rgba(255,255,255,0.12)", my: 1.2 }} />
                      <Box
                        sx={{
                          border: "1px solid rgba(255,255,255,0.12)",
                          borderLeft: `3px solid ${platformMeta.accent}`,
                          borderRadius: 2,
                          p: 1.25,
                          mt: 1,
                          ml: 0.75,
                          backgroundColor: "rgba(255,255,255,0.03)",
                        }}
                      >
                        <Typography sx={{ fontWeight: 600, color: "text.primary", fontSize: 13, display: "flex", alignItems: "center", gap: 0.5 }}>
                          ↪ Response
                        </Typography>
                        <Typography sx={{ mt: 0.4, color: "text.secondary", whiteSpace: "pre-wrap" }}>
                          {reviewResponseText || "—"}
                        </Typography>
                        <Typography variant="caption" sx={{ color: MUTED_TEXT, display: "block", mt: 0.3 }}>
                          {getReviewResponseDate(review)}
                        </Typography>
                      </Box>
                    </>
                  ) : null}

                  <Box sx={{ mt: 1.2, display: "flex", justifyContent: "flex-end" }}>
                    <Button
                      size="small"
                      variant="outlined"
                      startIcon={<ReplyRoundedIcon sx={{ fontSize: 16 }} />}
                      onClick={() => openResponseDialog(review)}
                    >
                      {reviewResponseText ? "Edit Response" : "Respond"}
                    </Button>
                  </Box>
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
                  label="Customer (optional)"
                  InputProps={{ ...inputProps.InputProps, sx: { color: "white" } }}
                />
              )}
            />

          <TextField
            label="Customer email (optional)"
            value={requestForm.email || ""}
            onChange={(event) => setRequestForm((prev) => ({ ...prev, email: event.target.value }))}
            size="small"
            fullWidth
            InputProps={{ sx: { color: "white" } }}
          />

          <Typography sx={{ color: MUTED_TEXT, mb: -1 }}>Platform preference</Typography>
          <FormControl fullWidth size="small">
            <FormGroup row sx={{ gap: 1 }}>
              {REQUEST_PLATFORMS.map((platform) => (
                <FormControlLabel
                  key={platform}
                  control={
                    <Checkbox
                      checked={(requestForm.platforms || []).includes(platform)}
                      onChange={() => handleRequestPlatformToggle(platform)}
                      sx={{ py: 0, color: "rgba(255,255,255,0.8)", "&.Mui-checked": { color: STAR_COLOR } }}
                    />
                  }
                  label={platform}
                  sx={{ m: 0, color: "white" }}
                />
              ))}
            </FormGroup>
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

          <Typography sx={{ color: MUTED_TEXT }}>Custom message (optional)</Typography>
          <TextField
            multiline
            minRows={5}
            fullWidth
            value={requestMessageValue}
            placeholder={requestText}
            onChange={(event) => setRequestForm((prev) => ({ ...prev, message: event.target.value }))}
            InputProps={{ sx: { color: "white" } }}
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
