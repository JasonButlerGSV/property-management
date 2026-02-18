import { useState } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "@mui/material";
import { Alert, Box, Button, Paper, TextField, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import SEO from "../components/SEO";
import { requestPasswordReset } from "../services/api";
import { useThemeMode } from "../services/themeContext";
import { isSPDomain } from "../services/domainContext";

function BrandLogo({ textColor, isSP, accent }) {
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

function ForgotPassword() {
  const { mode } = useThemeMode();
  const theme = useTheme();
  const isSP = isSPDomain();
  const accent = isSP ? "#14B8A6" : "#7C5CFC";

  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");

    if (!email.trim()) {
      setError("Please enter your email.");
      return;
    }

    try {
      setSubmitting(true);
      const response = await requestPasswordReset(email.trim());
      setMessage(
        response?.data?.message ||
          "If an account exists with that email, we've sent a reset link"
      );
    } catch (requestError) {
      setError(
        requestError?.response?.data?.message || "Unable to send password reset email."
      );
    } finally {
      setSubmitting(false);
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
      }}
    >
      <SEO title="Forgot Password" description="Reset your Onyx PM password." />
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
            isSP={isSP}
            accent={accent}
          />
        </Box>
        {message ? (
          <Alert severity="success" sx={{ mb: 2 }}>
            {message}
          </Alert>
        ) : null}
        {error ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        ) : null}
        <TextField
          label="Email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          fullWidth
          required
          size="small"
          sx={{ mb: 1.6 }}
        />
        <Button
          type="submit"
          variant="contained"
          fullWidth
          disabled={submitting}
          size="small"
          sx={{ backgroundColor: accent, mb: 1.8 }}
        >
          {submitting ? "Sending..." : "Send reset link"}
        </Button>
        <Typography sx={{ textAlign: "center", fontSize: 12, color: "text.secondary" }}>
          Remembered your password?{" "}
          <Link to="/login" style={{ color: accent, fontWeight: 500 }}>
            Back to login
          </Link>
        </Typography>
      </Paper>
    </Box>
  );
}

export default ForgotPassword;
