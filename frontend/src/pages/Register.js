import { useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControl,
  FormControlLabel,
  FormHelperText,
  Link,
  Divider,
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
import { useThemeMode } from "../services/themeContext";

const PROPERTY_TYPE_OPTIONS = [
  { value: "multifamily", label: "Multifamily (apartments, duplexes)" },
  { value: "single_family", label: "Single Family" },
  { value: "commercial", label: "Commercial (office, retail, industrial)" },
  { value: "mixed_use", label: "Mixed Use" },
  { value: "self_storage", label: "Self Storage" },
  { value: "student_housing", label: "Student Housing" },
  { value: "short_term_rental", label: "Short-term Rental / Vacation" },
];

const PORTFOLIO_SIZE_OPTIONS = [
  "1-10 units",
  "11-50 units",
  "51-200 units",
  "201-500 units",
  "500+ units",
];

const REFERRAL_SOURCE_OPTIONS = [
  "Google Search",
  "Social Media",
  "Referral",
  "Advertisement",
  "Other",
];

function Register() {
  const { mode } = useThemeMode();
  const theme = useTheme();
  const accent = "#7C5CFC";
  const propertyTypeAccent = accent;
  const logoTextColor = mode === "dark" ? "#e8e8ec" : "#111827";
  const [values, setValues] = useState({
    username: "",
    email: "",
    first_name: "",
    last_name: "",
    company_name: "",
    phone: "",
    property_types: [],
    property_count_range: "",
    referral_source: "",
    password: "",
    confirm_password: "",
    role: "manager",
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [registrationComplete, setRegistrationComplete] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState("");
  const [agreeToLegal, setAgreeToLegal] = useState(false);
  const [agreementError, setAgreementError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setAgreementError("");

    const required = [
      "username",
      "email",
      "first_name",
      "last_name",
      "company_name",
      "property_count_range",
      "password",
    ];
    required.push("confirm_password");
    for (const key of required) {
      if (!String(values[key] || "").trim()) {
        setError("Please complete all required fields.");
        return;
      }
    }
    if (!Array.isArray(values.property_types) || values.property_types.length === 0) {
      setError("Please complete all required fields.");
      return;
    }

    if (values.password !== values.confirm_password) {
      setError("Passwords do not match.");
      return;
    }
    if (!agreeToLegal) {
      setAgreementError("You must agree to the Terms of Service and Privacy Policy");
      return;
    }

    try {
      setSubmitting(true);
      const roleMap = { manager: "admin", tenant: "tenant" };
      const registerData = {
        username: values.username.trim(),
        email: values.email.trim(),
        first_name: values.first_name.trim(),
        last_name: values.last_name.trim(),
        company_name: values.company_name.trim(),
        phone: values.phone.trim(),
        property_types: values.property_types,
        property_count_range: values.property_count_range.trim(),
        referral_source: values.referral_source.trim(),
        password: values.password,
        role: roleMap[values.role] || values.role,
      };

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
          <Button component={RouterLink} to="/login" variant="text" size="small">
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
        px: { xs: 1.5, sm: 2 },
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
          p: { xs: 2, sm: 3 },
          borderRadius: 1,
          bgcolor: "background.paper",
          boxShadow:
            mode === "dark" ? "none" : `0 6px 24px ${alpha(theme.palette.text.primary, 0.12)}`,
          border: mode === "dark" ? undefined : "none",
        }}
      >
        <Box sx={{ mb: 1.8 }}>
          <RouterLink
            to="/"
            style={{
              color: mode === "dark" ? theme.palette.text.secondary : "#6b7280",
              textDecoration: "none",
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {"\u2190"} Back to home
          </RouterLink>
        </Box>
        <Box sx={{ mb: 2 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
            <Box
              component="svg"
              xmlns="http://www.w3.org/2000/svg"
              width={34}
              height={34}
              viewBox="0 0 15 20"
              aria-label="onyx icon"
              sx={{ display: "block" }}
            >
              <rect
                x="2"
                y="7.5"
                width="11"
                height="11"
                rx="1.5"
                transform="rotate(45 7.5 13)"
                fill={accent}
              />
            </Box>
            <Typography
              sx={{
                fontSize: 32,
                fontWeight: 800,
                lineHeight: 1,
                fontFamily:
                  "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                letterSpacing: "-0.5px",
                color: logoTextColor,
              }}
            >
              onyx
            </Typography>
            <Divider
              orientation="vertical"
              flexItem
              sx={{
                height: 28,
                mx: 1,
                borderColor: mode === "dark" ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.15)",
              }}
            />
            <Typography sx={{ fontSize: 24, fontWeight: 700, color: accent }}>PM</Typography>
          </Box>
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
            sx={{
              width: "100%",
              display: "flex",
              "& .MuiToggleButton-root": {
                flex: 1,
                minWidth: 0,
                borderColor: "divider",
                color: "text.secondary",
                px: 1.4,
                fontSize: { xs: 12, sm: 13 },
              },
              "& .Mui-selected": {
                color: "primary.main",
                bgcolor: "action.selected",
              },
            }}
          >
            <ToggleButton value="manager">Property Manager</ToggleButton>
            <ToggleButton value="tenant">Tenant</ToggleButton>
          </ToggleButtonGroup>
          {values.role === "tenant" ? (
            <Typography sx={{ mt: 0.8, fontSize: 12, color: "text.secondary" }}>
              Your property manager will link your account to your lease after you register.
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
              label="Company Name"
              value={values.company_name}
              onChange={(event) => setValues((prev) => ({ ...prev, company_name: event.target.value }))}
              fullWidth
              required
            />
          </Box>
          <Box sx={{ gridColumn: "1 / -1" }}>
            <TextField
              label="Phone Number"
              type="tel"
              value={values.phone}
              onChange={(event) => setValues((prev) => ({ ...prev, phone: event.target.value }))}
              fullWidth
            />
          </Box>
          <Box sx={{ gridColumn: "1 / -1" }}>
            <Typography sx={{ fontSize: 12, color: "text.secondary", mb: 0.8 }}>Property Types</Typography>
            <ToggleButtonGroup
              value={values.property_types}
              onChange={(_, nextTypes) => {
                setValues((prev) => ({
                  ...prev,
                  property_types: Array.isArray(nextTypes) ? nextTypes : [],
                }));
              }}
              size="small"
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
                gap: 0.8,
                "& .MuiToggleButton-root": {
                  justifyContent: "flex-start",
                  textAlign: "left",
                  borderRadius: 999,
                  border: "1px solid",
                  borderColor: "divider",
                  color: "text.secondary",
                  px: 1.2,
                  py: 0.6,
                  textTransform: "none",
                  fontSize: 12,
                  lineHeight: 1.25,
                },
                "& .MuiToggleButton-root.Mui-selected": {
                  color: propertyTypeAccent,
                  borderColor: propertyTypeAccent,
                  bgcolor: alpha(propertyTypeAccent, 0.14),
                },
                "& .MuiToggleButton-root.Mui-selected:hover": {
                  bgcolor: alpha(propertyTypeAccent, 0.2),
                },
              }}
            >
              {PROPERTY_TYPE_OPTIONS.map((option) => (
                <ToggleButton key={option.value} value={option.value}>
                  {option.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>
          <Box sx={{ gridColumn: "1 / -1" }}>
            <TextField
              select
              label="Portfolio Size"
              value={values.property_count_range}
              onChange={(event) =>
                setValues((prev) => ({ ...prev, property_count_range: event.target.value }))
              }
              fullWidth
              required
            >
              {PORTFOLIO_SIZE_OPTIONS.map((option) => (
                <MenuItem key={option} value={option}>
                  {option}
                </MenuItem>
              ))}
            </TextField>
          </Box>
          <Box sx={{ gridColumn: "1 / -1" }}>
            <TextField
              select
              label="How did you hear about us?"
              value={values.referral_source}
              onChange={(event) =>
                setValues((prev) => ({ ...prev, referral_source: event.target.value }))
              }
              fullWidth
            >
              <MenuItem value="">Select an option</MenuItem>
              {REFERRAL_SOURCE_OPTIONS.map((option) => (
                <MenuItem key={option} value={option}>
                  {option}
                </MenuItem>
              ))}
            </TextField>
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
        </Box>
        <FormControl error={Boolean(agreementError)} sx={{ mt: 1.5 }}>
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                required
                checked={agreeToLegal}
                onChange={(event) => {
                  setAgreeToLegal(event.target.checked);
                  if (event.target.checked) {
                    setAgreementError("");
                  }
                }}
              />
            }
            label={
              <Typography sx={{ fontSize: 12, color: "text.secondary" }}>
                I agree to the{" "}
                <Link
                  component={RouterLink}
                  to="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={{ color: accent, fontWeight: 500, textDecoration: "none", "&:hover": { textDecoration: "underline" } }}
                >
                  Terms of Service
                </Link>{" "}
                and{" "}
                <Link
                  component={RouterLink}
                  to="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  sx={{ color: accent, fontWeight: 500, textDecoration: "none", "&:hover": { textDecoration: "underline" } }}
                >
                  Privacy Policy
                </Link>
              </Typography>
            }
          />
          {agreementError ? <FormHelperText>{agreementError}</FormHelperText> : null}
        </FormControl>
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
          <RouterLink to="/login" style={{ color: accent, fontWeight: 500 }}>
            Sign In
          </RouterLink>
        </Typography>
      </Paper>
    </Box>
  );
}

export default Register;
