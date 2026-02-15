import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  TextField,
  Typography,
} from "@mui/material";
import { resendVerification, verifyEmail } from "../services/api";

function VerifyEmail() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const [resendEmail, setResendEmail] = useState("");
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState("");

  useEffect(() => {
    let timerId;

    const verify = async () => {
      try {
        const response = await verifyEmail(token);
        setSuccess(response.data?.message || "Email verified successfully. Redirecting to login...");
        timerId = setTimeout(() => {
          navigate("/login", { replace: true });
        }, 3000);
      } catch (requestError) {
        const responseMessage = requestError?.response?.data?.message || requestError?.response?.data?.detail;
        setError(responseMessage || "This verification link is invalid or has expired.");
      } finally {
        setLoading(false);
      }
    };

    if (token) {
      verify();
    } else {
      setError("Missing verification token.");
      setLoading(false);
    }

    return () => {
      if (timerId) {
        clearTimeout(timerId);
      }
    };
  }, [navigate, token]);

  const handleResend = async () => {
    if (!resendEmail.trim()) {
      setResendMessage("Please enter the email address used for this account.");
      return;
    }

    try {
      setResending(true);
      setResendMessage("");
      const response = await resendVerification(resendEmail.trim());
      setResendMessage(response.data?.message || "Verification email resent.");
      setError("");
    } catch (requestError) {
      setResendMessage(
        requestError?.response?.data?.message ||
          "Unable to resend verification email. Please try again."
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        px: 2,
      }}
    >
      <Paper sx={{ maxWidth: 520, width: "100%", p: 3 }}>
        <Typography variant="h5" sx={{ mb: 1.2 }}>
          Verify Email
        </Typography>
        {loading ? (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.2 }}>
            <CircularProgress size={18} />
            <Typography>Checking verification link...</Typography>
          </Box>
        ) : null}

        {success ? <Alert severity="success" sx={{ mb: 1.5 }}>{success}</Alert> : null}
        {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}

        {error ? (
          <Box sx={{ display: "grid", gap: 1, mt: 1 }}>
            <TextField
              label="Email address"
              size="small"
              value={resendEmail}
              onChange={(event) => setResendEmail(event.target.value)}
            />
            <Button variant="outlined" size="small" onClick={handleResend} disabled={resending}>
              {resending ? "Resending..." : "Resend verification email"}
            </Button>
            {resendMessage ? <Typography sx={{ fontSize: 12 }}>{resendMessage}</Typography> : null}
          </Box>
        ) : null}

        <Button
          component={Link}
          to="/login"
          variant="text"
          size="small"
          sx={{ mt: 1.5 }}
        >
          Back to Login
        </Button>
      </Paper>
    </Box>
  );
}

export default VerifyEmail;
