import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTheme } from "@mui/material";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  TextField,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import SEO from "../components/SEO";
import {
  confirmPasswordReset,
  validateResetToken,
} from "../services/api";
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

function ResetPassword() {
  const navigate = useNavigate();
  const { uid, token } = useParams();
  const { mode } = useThemeMode();
  const theme = useTheme();
  const isSP = isSPDomain();
  const accent = isSP ? "#14B8A6" : "#7C5CFC";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [validationLoading, setValidationLoading] = useState(true);
  const [isValidToken, setIsValidToken] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;

    const validate = async () => {
      setValidationLoading(true);
      setError("");
      setIsValidToken(false);

      try {
        await validateResetToken(uid, token);
        if (active) {
          setIsValidToken(true);
        }
      } catch (requestError) {
        const responseMessage =
          requestError?.response?.data?.detail ||
          requestError?.response?.data?.message ||
          "This password reset link is invalid or has expired.";
        if (active) {
          setError(responseMessage);
        }
      } finally {
        if (active) {
          setValidationLoading(false);
        }
      }
    };

    validate();
    return () => {
      active = false;
    };
  }, [uid, token]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (!newPassword || !confirmPassword) {
      setError("Please fill in both password fields.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setSubmitting(true);
      const response = await confirmPasswordReset(uid, token, newPassword);
      setSuccess(response?.data?.message || "Your password has been reset successfully.");
      setTimeout(() => {
        navigate("/login", { replace: true });
      }, 3000);
    } catch (requestError) {
      setError(
        requestError?.response?.data?.new_password?.[0] ||
          requestError?.response?.data?.detail ||
          requestError?.response?.data?.message ||
          "Unable to reset your password."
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
      <SEO title="Reset Password" description="Create a new Onyx PM password." />
      <Paper
        component={isValidToken ? "form" : "div"}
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

        {validationLoading ? (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
            <CircularProgress size={18} />
            <Typography>Validating reset link...</Typography>
          </Box>
        ) : null}

        {success ? (
          <Alert severity="success" sx={{ mb: 2 }}>
            {success}
          </Alert>
        ) : null}

        {error ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        ) : null}

        {validationLoading ? null : isValidToken ? (
          <>
            <TextField
              label="New password"
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              fullWidth
              required
              sx={{ mb: 1.6 }}
            />
            <TextField
              label="Confirm new password"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              fullWidth
              required
              sx={{ mb: 1.8 }}
            />
            <Button
              type="submit"
              variant="contained"
              fullWidth
              disabled={submitting}
              size="small"
              sx={{ backgroundColor: accent }}
            >
              {submitting ? "Updating password..." : "Reset password"}
            </Button>
          </>
        ) : (
          <Button
            component={Link}
            to="/forgot-password"
            variant="outlined"
            fullWidth
            size="small"
            sx={{ mb: 1.8 }}
          >
            Request a new reset link
          </Button>
        )}

        <Typography sx={{ textAlign: "center", mt: 1.2, fontSize: 12, color: "text.secondary" }}>
          <Link to="/login" style={{ color: accent, fontWeight: 500 }}>
            Back to login
          </Link>
        </Typography>
      </Paper>
    </Box>
  );
}

export default ResetPassword;
