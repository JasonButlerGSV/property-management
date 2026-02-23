import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import PrintIcon from "@mui/icons-material/Print";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Divider,
  FormControlLabel,
  Paper,
  TextField,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../services/api";

const resolveApiBaseUrl = () => {
  return `${(api.defaults?.baseURL || process.env.REACT_APP_API_URL || "http://localhost:8000/api/").replace(
    /\/?$/,
    "/"
  )}`;
};

function formatCurrency(value) {
  const amount = Number.parseFloat(value || 0);
  if (Number.isNaN(amount)) return "$0.00";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

function pickLeaseContent(source) {
  const candidates = [
    source?.content,
    source?.document_content,
    source?.lease_content,
    source?.lease_document?.content,
    source?.document?.content,
  ];
  return candidates.find((value) => typeof value === "string" && value.trim()) || "";
}

function extractRenderableLeaseHtml(rawContent) {
  if (typeof rawContent !== "string") {
    return "";
  }

  let content = rawContent;
  const trimmed = content.trim();
  if (!trimmed) {
    return "";
  }

  if (trimmed.startsWith("&lt;") && typeof window !== "undefined" && window.document) {
    const decoder = document.createElement("textarea");
    decoder.innerHTML = trimmed;
    content = decoder.value || content;
  }

  const safeContent = content.trim();
  if (
    typeof window !== "undefined" &&
    typeof DOMParser !== "undefined" &&
    (safeContent.toLowerCase().startsWith("<html") || safeContent.toLowerCase().startsWith("<!doctype"))
  ) {
    const parsed = new DOMParser().parseFromString(safeContent, "text/html");
    const bodyHtml = parsed?.body?.innerHTML;
    if (typeof bodyHtml === "string" && bodyHtml.trim()) {
      return bodyHtml;
    }
  }

  return content;
}

function LeaseSigning() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lease, setLease] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [signature, setSignature] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const leaseContent = extractRenderableLeaseHtml(pickLeaseContent(lease));
  const normalizeLeasePayload = (payload = {}) => {
    const content = pickLeaseContent(payload);
    return {
      ...(payload || {}),
      ...(content ? { content } : {}),
    };
  };

  useEffect(() => {
    const load = async () => {
      try {
        const response = await api.get(`lease/sign/${token}/`);
        const next = response?.data || null;
        setLease(next);
        if (next?.tenant_signature) {
          setSignature(next.tenant_signature);
        }
      } catch {
        setError("Signing link is invalid or has expired.");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [token]);

  const dateText = (value) => (value ? new Date(value).toLocaleDateString() : "Not signed");

  const hasHtmlLeaseContent =
    typeof leaseContent === "string" &&
    leaseContent.trim() !== "" &&
    leaseContent !== "No lease content available." &&
    leaseContent.indexOf("This lease was generated as a PDF document.") === -1;

  const handleDownload = () => {
    window.open(`${resolveApiBaseUrl()}lease/sign/${token}/document/`, "_blank", "noopener,noreferrer");
  };

  const onSubmit = async () => {
    if (!signature.trim()) {
      setMessage("Please type your full legal name as signature.");
      return;
    }
    if (!agreed) {
      setMessage("Please confirm that you agree to the lease terms.");
      return;
    }

    try {
      setSaving(true);
      setMessage("");
        const response = await api.post(`lease/sign/${token}/`, { signature, agreed: true });
        const payload = normalizeLeasePayload(response?.data?.lease || response?.data || {});
        setLease((prev) => ({
          ...(prev || {}),
          ...(payload || {}),
        }));
    } catch (err) {
      const detail = err?.response?.data;
      if (typeof detail === "object") {
        const first = Object.values(detail)[0];
        setMessage(Array.isArray(first) ? first[0] : String(first));
      } else {
        setMessage("Unable to submit lease signature.");
      }
    } finally {
      setSaving(false);
    }
  };

  const onDecline = async () => {
      try {
      setSaving(true);
      setMessage("");
        const response = await api.post(`lease/sign/${token}/`, {
          signature: signature || "",
          agreed: false,
        });
        const payload = normalizeLeasePayload(response?.data?.lease || response?.data || {});
        setLease((prev) => ({
          ...(prev || {}),
          ...(payload || {}),
        }));
    } catch {
      setMessage("Unable to update signature status.");
    } finally {
      setSaving(false);
    }
  };

    if (loading) {
      return (
        <Box sx={{ display: "grid", placeItems: "center", minHeight: "100vh", color: "text.primary", bgcolor: "background.default" }}>
        <CircularProgress />
      </Box>
    );
  }

    if (error) {
      return (
        <Box sx={{ minHeight: "100vh", py: 6, px: 2, bgcolor: "background.default" }}>
        <Paper sx={{ p: 3, maxWidth: 700, mx: "auto", border: "1px solid", borderColor: "divider" }}>
          <Typography variant="h5" sx={{ fontWeight: 700, mb: 1 }}>
            Lease Signing
          </Typography>
          <Alert severity="error" sx={{ mb: 1 }}>
            {error}
          </Alert>
          <Button component={Link} to="/" variant="outlined" sx={{ mt: 1 }}>
            Return to Home
          </Button>
        </Paper>
      </Box>
    );
  }

  const isSigned = lease?.signature_status === "signed";
  const tenantHasSigned = lease?.signature_status === "tenant_signed" || isSigned;

  return (
      <Box sx={{ minHeight: "100vh", py: 4, px: 2, bgcolor: "background.default", color: "text.primary" }}>
       <Paper sx={{ maxWidth: 980, mx: "auto", p: { xs: 2, md: 3 }, border: "1px solid", borderColor: "divider" }}>
        <Typography variant="h4" sx={{ mb: 0.2, fontWeight: 700 }}>
          Lease Agreement Review
        </Typography>
        <Typography sx={{ color: "text.secondary", mb: 2 }}>
          Review the terms below and sign to finalize your lease.
        </Typography>

        <Typography sx={{ fontWeight: 700, fontSize: 20, mb: 0.4 }}>
          {lease?.property_name || "Property"}
        </Typography>
        <Typography sx={{ color: "text.secondary", mb: 0.8 }}>
          Unit {lease?.unit_number || "-"}
        </Typography>

        <Divider sx={{ my: 1.5 }} />

        <Box sx={{ display: "grid", gap: 1.2, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, mb: 1.8 }}>
          <Typography>
            <strong>Landlord:</strong> {lease?.landlord_name || "N/A"}
          </Typography>
          <Typography>
            <strong>Tenant:</strong> {lease?.tenant_name || "N/A"}
          </Typography>
          <Typography>
            <strong>Term:</strong> {lease?.start_date} to {lease?.end_date}
          </Typography>
          <Typography>
            <strong>Monthly Rent:</strong> {formatCurrency(lease?.monthly_rent)}
          </Typography>
          <Typography>
            <strong>Security Deposit:</strong> {formatCurrency(lease?.security_deposit)}
          </Typography>
          <Typography>
            <strong>Property Address:</strong> {lease?.property_address || "-"}
          </Typography>
        </Box>

        <Typography sx={{ fontWeight: 700, mb: 0.8 }}>Lease Agreement</Typography>
        <Paper
          sx={{
            p: 1.6,
            maxHeight: 320,
            overflow: "auto",
            lineHeight: 1.6,
            border: "1px solid",
            borderColor: "divider",
            backgroundColor: "background.paper",
          }}
        >
          {leaseContent ? <div dangerouslySetInnerHTML={{ __html: leaseContent }} /> : "No lease content available."}
        </Paper>
        {hasHtmlLeaseContent ? (
          <Typography sx={{ mt: 0.8, fontSize: 12, color: "text.secondary" }}>
            Scroll to read the full lease
          </Typography>
        ) : null}

        <Divider sx={{ my: 1.8 }} />

        {isSigned ? (
          <Alert severity="success" icon={<CheckCircleOutlineIcon />} sx={{ mb: 1.2 }}>
            This lease has been fully executed. Tenant signature: {lease?.tenant_signature || "Not provided"} on{" "}
            {dateText(lease?.tenant_signed_date)}. Landlord signature: {lease?.landlord_signature || "Pending"}.
          </Alert>
        ) : tenantHasSigned ? (
          <Alert severity="success" icon={<CheckCircleOutlineIcon />} sx={{ mb: 1.2 }}>
            Your signature has been recorded successfully! The landlord will review and complete the signing process.
            Your signature: {lease?.tenant_signature || "Not provided"} — Signed on {dateText(lease?.tenant_signed_date)}.
          </Alert>
        ) : lease?.signature_status === "declined" ? (
          <Alert severity="warning" sx={{ mb: 1.2 }}>
            This lease has been declined.
          </Alert>
        ) : (
          <Box>
            <FormControlLabel
              control={<Checkbox checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />}
              label="I have read and agree to all terms and conditions of this lease agreement"
            />
            <TextField
              fullWidth
              label="Type your full legal name as your electronic signature"
              value={signature}
              onChange={(event) => setSignature(event.target.value)}
              sx={{ mt: 1, mb: 1 }}
            />
            <Typography sx={{ fontSize: 12, color: "text.secondary", mb: 1.2 }}>
              Current date: {new Date().toLocaleDateString()}
            </Typography>

            {message ? <Alert severity="warning">{message}</Alert> : null}

            <Box sx={{ display: "flex", gap: 1.1, flexWrap: "wrap", mt: 1.2 }}>
              <Button variant="contained" onClick={onSubmit} disabled={saving}>
                {saving ? "Signing..." : "Sign Lease"}
              </Button>
              <Button variant="outlined" color="inherit" onClick={onDecline} disabled={saving}>
                {saving ? "Saving..." : "Decline"}
              </Button>
            </Box>
          </Box>
        )}

        <Divider sx={{ my: 1.8 }} />

        {(lease?.signature_status === "tenant_signed" || lease?.signature_status === "signed") && (
          <Typography sx={{ color: "text.secondary", fontSize: 12, mb: 0.8 }}>
            Thank you! A copy of the signed lease will be available in your tenant portal.
          </Typography>
        )}

        <Box sx={{ display: "flex", gap: 1.2, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
          <Button
            variant="text"
            endIcon={<PrintIcon />}
            onClick={handleDownload}
            sx={{ color: "text.secondary" }}
          >
            Download / Print
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}

export default LeaseSigning;
