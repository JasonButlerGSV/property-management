import { useMemo, useState } from "react";
import { useThemeMode } from "../services/themeContext";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert, Box, Button, Paper, TextField, Typography, useTheme } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { resendVerificationEmail } from "../services/auth";
import { login } from "../services/auth";
import { useUser } from "../services/userContext";
import SEO from "../components/SEO";
import { isSPDomain } from "../services/domainContext";
import { getProperties } from "../services/api";

function BrandLogo({ textColor, loginSuccess, isSP, accent }) {
  const iconGlow = isSP ? "rgba(20,184,166" : "rgba(124,92,252";
  const badgeText = isSP ? "SP" : "PM";
  const onyxSize = 28;
  const pmFontSize = Math.round(onyxSize * 0.7);
  const textColorValue = isSP ? "#14B8A6" : accent;
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 1,
        transition: "filter 0.3s ease",
        ...(loginSuccess && {
          animation: "loginShake 0.6s ease-in-out",
          filter: `drop-shadow(0 0 30px ${iconGlow},0.8)) drop-shadow(0 0 60px ${iconGlow},0.4)) brightness(1.2)`,
        }),
      }}
    >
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

function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { mode } = useThemeMode();
  const theme = useTheme();
  const { refreshUser } = useUser();
  const [values, setValues] = useState({ username: "", password: "" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loginSuccess, setLoginSuccess] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState("");
  const [verificationLoading, setVerificationLoading] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState("");
  const isSP = isSPDomain();
  const accent = isSP ? "#14B8A6" : "#7C5CFC";

  const successMessage = useMemo(() => location.state?.message || "", [location.state]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (!values.username.trim() || !values.password) {
      setError("Username and password are required.");
      return;
    }

    try {
      setSubmitting(true);
      setLoginSuccess(false);
      setNeedsVerification(false);
      setVerificationMessage("");

      await login(values.username.trim(), values.password);
      const refreshedUser = await refreshUser();
      const normalizedRole = String(refreshedUser?.role || "").toLowerCase();
      const userOrganization = refreshedUser?.organization || {};
      let shouldWelcome =
        normalizedRole === "admin" &&
        (Boolean(location.state?.showWelcome) || userOrganization?.onboarding_completed === false);

      if (normalizedRole === "admin" && shouldWelcome) {
        try {
          const propertiesResponse = await getProperties();
          const properties = Array.isArray(propertiesResponse?.data) ? propertiesResponse.data : [];
          shouldWelcome = properties.length === 0;
        } catch (propertiesError) {
          if (propertiesError) {
            shouldWelcome = userOrganization?.onboarding_completed === false;
          }
        }
      } else if (normalizedRole === "admin") {
        shouldWelcome = false;
      }

      const defaultPath =
        normalizedRole === "tenant"
          ? "/my-lease"
          : normalizedRole === "owner"
          ? "/owner/dashboard"
          : "/dashboard";
      const from = location.state?.from?.pathname;
      let nextPath = shouldWelcome
        ? "/welcome"
        : from && from !== "/welcome"
          ? from
          : defaultPath;

      if (normalizedRole === "tenant" && nextPath === "/dashboard") {
        nextPath = "/my-lease";
      }
      if (normalizedRole === "owner" && nextPath === "/dashboard") {
        nextPath = "/owner/dashboard";
      }
      setLoginSuccess(true);
      setTimeout(() => {
        navigate(nextPath, { replace: true });
      }, 1200);
    } catch (requestError) {
      const status = requestError?.response?.status;
      const payload = requestError?.response?.data || {};
      if (status === 403 && payload?.needs_verification) {
        setNeedsVerification(true);
        setVerificationEmail(payload.email || values.username || "");
        setError(payload.error || "Please verify your email before logging in.");
      } else if (payload?.detail) {
        setError(payload.detail);
      } else {
        setError("Invalid username or password.");
      }
      setLoginSuccess(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!verificationEmail) {
      setVerificationMessage("Enter your email address and try again.");
      return;
    }
    try {
      setVerificationLoading(true);
      setVerificationMessage("");
      const response = await resendVerificationEmail(verificationEmail);
      setVerificationMessage(response?.data?.message || "Verification email sent.");
      setError("");
    } catch (requestError) {
      setVerificationMessage(
        requestError?.response?.data?.message || "Unable to send verification email."
      );
    } finally {
      setVerificationLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        px: 2,
        bgcolor: "background.default",
        "@keyframes loginShake": {
          "0%, 100%": { transform: "translateX(0) rotate(0deg)" },
          "10%": { transform: "translateX(-4px) rotate(-3deg)" },
          "20%": { transform: "translateX(4px) rotate(3deg)" },
          "30%": { transform: "translateX(-4px) rotate(-2deg)" },
          "40%": { transform: "translateX(4px) rotate(2deg)" },
          "50%": { transform: "translateX(-2px) rotate(-1deg)" },
          "60%": { transform: "translateX(2px) rotate(1deg)" },
          "70%, 100%": { transform: "translateX(0) rotate(0deg)" },
        },
      }}
    >
      <SEO
        title="Sign In"
        description="Sign in to your Onyx PM property management dashboard."
      />
      <Paper
        component="form"
        onSubmit={handleSubmit}
        sx={{
          width: "100%",
          maxWidth: 420,
          p: 3,
          borderRadius: 1,
          bgcolor: "background.paper",
          transition: "all 0.3s ease",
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
          <BrandLogo
            textColor={mode === "dark" ? "#fff" : "#111827"}
            loginSuccess={loginSuccess}
            isSP={isSP}
            accent={accent}
          />
        </Box>
        {successMessage ? (
          <Alert severity="success" sx={{ mb: 2 }}>
            {successMessage}
          </Alert>
        ) : null}
        {error ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        ) : null}
        {needsVerification ? (
          <Box sx={{ display: "grid", gap: 1, mb: 1.5 }}>
            <TextField
              size="small"
              type="email"
              label="Email for verification"
              value={verificationEmail}
              onChange={(event) => setVerificationEmail(event.target.value)}
            />
            <Button
              variant="outlined"
              onClick={handleResendVerification}
              disabled={verificationLoading}
              size="small"
            >
              {verificationLoading ? "Sending..." : "Resend verification email"}
            </Button>
            {verificationMessage ? (
              <Alert severity="info" sx={{ mb: 0 }}>
                {verificationMessage}
              </Alert>
            ) : null}
          </Box>
        ) : null}
        <TextField
          label="Username"
          value={values.username}
          onChange={(event) => setValues((prev) => ({ ...prev, username: event.target.value }))}
          fullWidth
          required
          sx={{ mb: 1.6 }}
        />
        <TextField
          label="Password"
          type="password"
          value={values.password}
          onChange={(event) => setValues((prev) => ({ ...prev, password: event.target.value }))}
          fullWidth
          required
          sx={{ mb: 1.8 }}
        />
        <Typography sx={{ textAlign: "center", mb: 1.4, fontSize: 12, color: "text.secondary" }}>
          <Link to="/forgot-password" style={{ color: "inherit", textDecoration: "none" }}>
            Forgot password?
          </Link>
        </Typography>
        <Button
          type="submit"
          variant="contained"
          fullWidth
          disabled={submitting || loginSuccess}
          size="small"
          sx={{ backgroundColor: accent }}
        >
          Sign In
        </Button>
        <Typography sx={{ textAlign: "center", mt: 1.5, fontSize: 12, color: "text.secondary" }}>
          Don&apos;t have an account?{" "}
          <Link to="/register" style={{ color: accent, fontWeight: 500 }}>
            Register
          </Link>
        </Typography>
      </Paper>
    </Box>
  );
}

export default Login;
