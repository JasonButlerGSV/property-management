import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useThemeMode } from "../services/themeContext";
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Paper,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useTheme,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { resendVerification } from "../services/api";
import { register } from "../services/auth";
import SEO from "../components/SEO";
import { isSPDomain } from "../services/domainContext";

function BrandLogo({ textColor, isSP, accent }) {
  const iconGlow = isSP ? "rgba(20,184,166" : "rgba(124,92,252";
  const badgeText = isSP ? "SP" : "PM";
  const onyxSize = 28;
  const pmFontSize = Math.round(onyxSize * 0.7);
  const textColorValue = isSP ? "#14B8A6" : accent;
  return (
    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 1 }}>
      <img
        src="/logo-icon.png"
        alt="Onyx PM"
        style={{
          height: 40,
          width: "auto",
          display: "block",
          background: "transparent",
          filter: `brightness(1.1) drop-shadow(0 0 12px ${iconGlow},0.3))`,
          mixBlendMode: "screen",
        }}
      />
      <Typography
        sx={{
          fontSize: onyxSize,
          fontFamily: "'Syne', sans-serif",
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: textColor,
          lineHeight: 1,
        }}
      >
        ONYX
      </Typography>
      <Box
        component="span"
        sx={{
          backgroundColor: isSP ? "rgba(20,184,166,0.15)" : "rgba(124,92,252,0.15)",
          color: textColorValue,
          px: "10px",
          py: "3px",
          borderRadius: "6px",
          fontFamily: "'Syne', sans-serif",
          fontWeight: 600,
          letterSpacing: "0.05em",
          fontSize: `${pmFontSize}px`,
          textTransform: "uppercase",
          lineHeight: 1.4,
        }}
      >
        {badgeText}
      </Box>
    </Box>
  );
}

const VENDOR_CATEGORIES = [
  { value: "plumbing", label: "Plumbing" },
  { value: "electrical", label: "Electrical" },
  { value: "hvac", label: "HVAC" },
  { value: "general_maintenance", label: "General Maintenance" },
  { value: "appliance_repair", label: "Appliance Repair" },
  { value: "painting", label: "Painting" },
  { value: "cleaning", label: "Cleaning" },
  { value: "landscaping", label: "Landscaping" },
  { value: "roofing", label: "Roofing" },
  { value: "pest_control", label: "Pest Control" },
  { value: "other_locksmith", label: "Locksmith" },
  { value: "other", label: "Other" },
];

function Register() {
  const { mode } = useThemeMode();
  const theme = useTheme();
  const isSP = isSPDomain();
  const accent = isSP ? "#14B8A6" : "#7C5CFC";
  const [values, setValues] = useState({
    username: "",
    email: "",
    first_name: "",
    last_name: "",
    password: "",
    confirm_password: "",
    business_name: "",
    category: "",
    phone: "",
    role: "landlord",
  });
  const [vendorInviteToken, setVendorInviteToken] = useState("");
  const [isVendorInvite, setIsVendorInvite] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [registrationComplete, setRegistrationComplete] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState("");
  const [roleLocked, setRoleLocked] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteToken = (params.get("vendor_invite") || "").trim();
    if (inviteToken) {
      setVendorInviteToken(inviteToken);
      setIsVendorInvite(true);
      setRoleLocked(true);
      setValues((prev) => ({ ...prev, role: "vendor" }));
    }
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    const required = ["username", "email", "first_name", "last_name", "password"];
    if (values.role === "vendor") {
      required.push("business_name");
      required.push("category");
    }
    for (const key of required) {
      if (!String(values[key] || "").trim()) {
        setError("Please complete all required fields.");
        return;
      }
    }

    if (values.password !== values.confirm_password) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setSubmitting(true);
      const registerData = {
        username: values.username.trim(),
        email: values.email.trim(),
        first_name: values.first_name.trim(),
        last_name: values.last_name.trim(),
        password: values.password,
        role: values.role,
      };

      if (values.role === "vendor") {
        registerData.name = values.business_name.trim();
        registerData.category = values.category;
        registerData.phone = values.phone.trim();
        registerData.vendor_invite = vendorInviteToken;
      }

      const response = await register(registerData);
      setRegistrationComplete(true);
      setRegisteredEmail(response?.data?.email || values.email.trim());
      setResendMessage("");
      setError("");
    } catch (error) {
      console.log("Register error:", error.response?.status, error.response?.data);
      setError(JSON.stringify(error.response?.data));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendEmail = async () => {
    if (!registeredEmail) {
      return;
    }
    try {
      setResending(true);
      setResendMessage("");
      const response = await resendVerification(registeredEmail);
      setResendMessage(response.data?.message || "Verification email sent.");
    } catch (error) {
      setResendMessage(
        error?.response?.data?.message || "Unable to resend verification email right now."
      );
    } finally {
      setResending(false);
    }
  };

  if (registrationComplete) {
    return (
      <Box
        sx={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          px: 2,
          bgcolor: "background.default",
        }}
      >
        <SEO title="Check Your Email" />
        <Paper
          sx={{
            width: "100%",
            maxWidth: 520,
            p: 3,
            borderRadius: 1,
            bgcolor: "background.paper",
            boxShadow:
              mode === "dark" ? "none" : `0 6px 24px ${alpha(theme.palette.text.primary, 0.12)}`,
          }}
        >
          <Typography variant="h5" sx={{ mb: 1 }}>
            Check your email
          </Typography>
          <Typography sx={{ color: "text.secondary", mb: 1.5 }}>
            We sent a verification link to <strong>{registeredEmail}</strong>.
          </Typography>
          <Typography sx={{ color: "text.secondary", mb: 1.5 }}>
            Click the link to verify your account before logging in.
          </Typography>
          <Button
            variant="contained"
            onClick={handleResendEmail}
            disabled={resending}
            size="small"
            sx={{ mb: 1.2 }}
          >
            {resending ? "Resending..." : "Resend verification email"}
          </Button>
          {resendMessage ? (
            <Alert severity="info" sx={{ mb: 1.2 }}>
              {resendMessage}
            </Alert>
          ) : null}
          <Button component={Link} to="/login" variant="text" size="small">
            Back to login
          </Button>
        </Paper>
      </Box>
    );
  }

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        px: 2,
        bgcolor: "background.default",
      }}
    >
      <SEO
        title="Get Started Free"
        description="Create your free Onyx PM account. Manage properties, collect rent, screen tenants, and track maintenance."
      />
      <Paper
        component="form"
        onSubmit={handleSubmit}
        sx={{
          width: "100%",
          maxWidth: 500,
          p: 3,
          borderRadius: 1,
          bgcolor: "background.paper",
          boxShadow:
            mode === "dark" ? "none" : `0 6px 24px ${alpha(theme.palette.text.primary, 0.12)}`,
          border: mode === "dark" ? undefined : "none",
        }}
      >
        <Box sx={{ mb: 1.8 }}>
          <Link
            to="/"
            style={{
              color: mode === "dark" ? theme.palette.text.secondary : "#6b7280",
              textDecoration: "none",
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {"\u2190"} Back to home
          </Link>
        </Box>
        <Box sx={{ mb: 2 }}>
          <BrandLogo textColor={mode === "dark" ? "#fff" : "#111827"} isSP={isSP} accent={accent} />
        </Box>
        {error ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        ) : null}
        <Box sx={{ mb: 2 }}>
          <Typography sx={{ fontSize: 12, color: "text.secondary", mb: 0.8 }}>Account Type</Typography>
          <ToggleButtonGroup
            color="primary"
            value={values.role}
            exclusive
            onChange={(_, nextRole) => {
              if (nextRole) {
                setValues((prev) => ({ ...prev, role: nextRole }));
              }
            }}
            size="small"
            disabled={roleLocked}
            sx={{
              "& .MuiToggleButton-root": {
                borderColor: "divider",
                color: "text.secondary",
                px: 1.4,
              },
              "& .Mui-selected": {
                color: "primary.main",
                bgcolor: "action.selected",
              },
            }}
          >
            <ToggleButton value="landlord">Landlord</ToggleButton>
            <ToggleButton value="tenant">Tenant</ToggleButton>
            <ToggleButton value="vendor">Vendor</ToggleButton>
          </ToggleButtonGroup>
          {values.role === "tenant" ? (
            <Typography sx={{ mt: 0.8, fontSize: 12, color: "text.secondary" }}>
              Your account will be linked to your tenant record by your property manager.
            </Typography>
          ) : null}
          {isVendorInvite ? (
            <Typography sx={{ mt: 0.8, fontSize: 12, color: "text.secondary" }}>
              You have been invited to join as a vendor.
            </Typography>
          ) : null}
        </Box>
        <Box
          sx={{
            display: "grid",
            gap: 1.4,
            gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
          }}
        >
          <Box>
            <TextField
              label="First Name"
              value={values.first_name}
              onChange={(event) => setValues((prev) => ({ ...prev, first_name: event.target.value }))}
              fullWidth
              required
            />
          </Box>
          <Box>
            <TextField
              label="Last Name"
              value={values.last_name}
              onChange={(event) => setValues((prev) => ({ ...prev, last_name: event.target.value }))}
              fullWidth
              required
            />
          </Box>
          <Box sx={{ gridColumn: "1 / -1" }}>
            <TextField
              label="Username"
              value={values.username}
              onChange={(event) => setValues((prev) => ({ ...prev, username: event.target.value }))}
              fullWidth
              required
            />
          </Box>
          <Box sx={{ gridColumn: "1 / -1" }}>
            <TextField
              label="Email"
              type="email"
              value={values.email}
              onChange={(event) => setValues((prev) => ({ ...prev, email: event.target.value }))}
              fullWidth
              required
            />
          </Box>
          <Box sx={{ gridColumn: "1 / -1" }}>
            <TextField
              label="Password"
              type="password"
              value={values.password}
              onChange={(event) => setValues((prev) => ({ ...prev, password: event.target.value }))}
              fullWidth
              required
            />
          </Box>
          <Box sx={{ gridColumn: "1 / -1" }}>
            <TextField
              label="Confirm Password"
              type="password"
              value={values.confirm_password}
              onChange={(event) =>
                setValues((prev) => ({ ...prev, confirm_password: event.target.value }))
              }
              fullWidth
              required
            />
          </Box>
          {values.role === "vendor" ? (
            <>
              <Box sx={{ gridColumn: "1 / -1" }}>
                <TextField
                  label="Business Name"
                  value={values.business_name}
                  onChange={(event) =>
                    setValues((prev) => ({ ...prev, business_name: event.target.value }))
                  }
                  fullWidth
                  required
                />
              </Box>
              <Box sx={{ gridColumn: "1 / -1" }}>
                <TextField
                  label="Service Category"
                  value={values.category}
                  onChange={(event) => setValues((prev) => ({ ...prev, category: event.target.value }))}
                  fullWidth
                  select
                  required
                >
                  <MenuItem value="">Select category</MenuItem>
                  {VENDOR_CATEGORIES.map((item) => (
                    <MenuItem key={`${item.value}-${item.label}`} value={item.value}>
                      {item.label}
                    </MenuItem>
                  ))}
                </TextField>
              </Box>
              <Box sx={{ gridColumn: "1 / -1" }}>
                <TextField
                  label="Phone Number"
                  value={values.phone}
                  onChange={(event) => setValues((prev) => ({ ...prev, phone: event.target.value }))}
                  fullWidth
                />
              </Box>
            </>
          ) : null}
        </Box>
        <Button
          type="submit"
          variant="contained"
          fullWidth
          disabled={submitting}
          size="small"
          sx={{ mt: 2, backgroundColor: accent }}
        >
          Register
        </Button>
        <Typography sx={{ textAlign: "center", mt: 1.5, fontSize: 12, color: "text.secondary" }}>
          Already have an account?{" "}
          <Link to="/login" style={{ color: accent, fontWeight: 500 }}>
            Sign In
          </Link>
        </Typography>
      </Paper>
    </Box>
  );
}

export default Register;
