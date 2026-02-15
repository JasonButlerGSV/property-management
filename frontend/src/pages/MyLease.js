import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  LinearProgress,
  Paper,
  Typography,
} from "@mui/material";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import DownloadIcon from "@mui/icons-material/Download";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import { Navigate as Redirect, useNavigate } from "react-router-dom";
import { getMyLease } from "../services/api";
import { useUser } from "../services/userContext";

const formatCurrency = (value) =>
  Number(value || 0).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });

const formatDate = (value) =>
  value
    ? new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "-";

const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "-";

const computeProgress = (startDate, endDate) => {
  if (!startDate || !endDate) {
    return 0;
  }
  const start = new Date(startDate).getTime();
  const end = new Date(endDate).getTime();
  const now = Date.now();
  if (!start || !end || end <= start) {
    return 0;
  }
  return Math.min(Math.max(((now - start) / (end - start)) * 100, 0), 100);
};

const statusPalette = (status) =>
  status === "active"
    ? "success"
    : "default";

function MyLease() {
  const { role, loading } = useUser();
  const navigate = useNavigate();
  const [lease, setLease] = useState(null);
  const [loadingLease, setLoadingLease] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let mounted = true;

    const loadLease = async () => {
      try {
        setLoadingLease(true);
        const response = await getMyLease();
        if (!mounted) {
          return;
        }
        setLease(response.data || null);
        setError("");
      } catch (err) {
        if (!mounted) {
          return;
        }
        setError("Unable to load lease details.");
        setLease(null);
      } finally {
        if (mounted) {
          setLoadingLease(false);
        }
      }
    };

    loadLease();

    return () => {
      mounted = false;
    };
  }, []);

  const noLease = !loadingLease && (!lease || lease.has_lease === false);
  const progress = useMemo(() => {
    if (!lease || !lease.has_lease) {
      return 0;
    }
    return computeProgress(lease.start_date, lease.end_date);
  }, [lease]);

  const handleRequestRenewal = () => {
    setMessage("Use Messages to request renewal with your landlord.");
    navigate("/messages");
  };

  if (!loading && role !== "tenant") {
    return <Redirect to="/dashboard" replace />;
  }

  return (
    <Box>
      <Typography sx={{ fontSize: 22, fontWeight: 700, color: "text.primary", mb: 0.6 }}>
        My Lease
      </Typography>
      <Typography sx={{ color: "text.secondary", fontSize: 13, mb: 1.5 }}>
        Review your active lease details, renewal timeline, and documents.
      </Typography>

      {loadingLease ? <Typography>Loading...</Typography> : null}
      {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}
      {message ? <Alert severity="info" sx={{ mb: 1.5 }}>{message}</Alert> : null}

      {noLease ? (
        <Paper sx={{ p: 2.2, bgcolor: "background.paper" }}>
          <Typography sx={{ color: "text.secondary", mb: 0.6 }}>
            No active lease found.
          </Typography>
          <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
            Contact your property manager if this appears incorrect.
          </Typography>
        </Paper>
      ) : null}

      {!loadingLease && lease && lease.has_lease ? (
        <>
          <Box
            sx={{
              display: "grid",
              gap: 1.2,
              gridTemplateColumns: {
                xs: "1fr",
                md: "repeat(2, minmax(0, 1fr))",
              },
              mb: 1.2,
            }}
          >
            <Card sx={{ borderRadius: 2, bgcolor: "background.paper" }}>
              <CardContent sx={{ p: 2 }}>
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <HomeWorkIcon sx={{ color: "text.secondary", fontSize: 20 }} />
                    <Typography sx={{ fontWeight: 700, color: "text.primary" }}>
                      {lease.property_name || "Property"}
                    </Typography>
                  </Box>
                  <Chip
                    size="small"
                    label={lease.status || "active"}
                    color={statusPalette(lease.status)}
                    icon={<CheckCircleIcon fontSize="small" />}
                  />
                </Box>
                <Typography sx={{ color: "text.secondary", mb: 0.8 }}>
                  Unit {lease.unit_number || "-"}
                </Typography>
                <Typography sx={{ color: "text.secondary", fontSize: 12 }}>
                  Signed: {formatDateTime(lease.signed_at)}
                </Typography>

                <Typography sx={{ mt: 1.8, color: "text.secondary", fontSize: 12 }}>Unit Details</Typography>
                <Typography>
                  {(lease.unit_details?.bedrooms ?? 0)} bed / {(lease.unit_details?.bathrooms ?? 0)} bath / {(lease.unit_details?.sqft ?? 0)} sf
                </Typography>

                <Typography sx={{ mt: 1.6, color: "text.secondary", fontSize: 12 }}>Lease Term</Typography>
                <Typography sx={{ fontWeight: 600 }}>
                  {formatDate(lease.start_date)} — {formatDate(lease.end_date)}
                </Typography>
                <Typography sx={{ color: "text.secondary", fontSize: 12, mt: 0.2 }}>
                  {lease.days_remaining} days remaining
                </Typography>
              </CardContent>
            </Card>

            <Card sx={{ borderRadius: 2, bgcolor: "background.paper" }}>
              <CardContent sx={{ p: 2 }}>
                <Typography sx={{ fontWeight: 700, mb: 1 }}>Lease Term Progress</Typography>
                <LinearProgress
                  value={progress}
                  variant="determinate"
                  sx={{
                    height: 10,
                    borderRadius: 999,
                    backgroundColor: "action.hover",
                    mb: 0.7,
                  }}
                />
                <Typography sx={{ color: "text.secondary", fontSize: 12 }}>
                  {Math.round(progress)}% complete
                </Typography>

                <Typography sx={{ mt: 1.8, color: "text.secondary", fontSize: 12 }}>
                  Monthly Rent
                </Typography>
                <Typography sx={{ fontSize: 24, fontWeight: 700 }}>
                  {formatCurrency(lease.monthly_rent)}
                </Typography>

                <Typography sx={{ mt: 1.2, color: "text.secondary", fontSize: 12 }}>
                  Security Deposit
                </Typography>
                <Typography sx={{ fontWeight: 600 }}>
                  {formatCurrency(lease.security_deposit)}
                </Typography>
              </CardContent>
            </Card>
          </Box>

          <Card sx={{ mb: 1.2, borderRadius: 2, bgcolor: "background.paper" }}>
            <CardContent sx={{ p: 2 }}>
              <Typography sx={{ fontWeight: 700, mb: 1 }}>Landlord Contact</Typography>
              <Typography sx={{ fontWeight: 600, color: "text.primary" }}>
                {lease.landlord_name || "-"}
              </Typography>
              <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
                {lease.landlord_email || "-"}
              </Typography>
              <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
                {lease.landlord_phone || "-"}
              </Typography>
            </CardContent>
          </Card>

          {lease.lease_document_url ? (
            <Card sx={{ mb: 1.2, borderRadius: 2, bgcolor: "background.paper" }}>
              <CardContent sx={{ p: 2 }}>
                <Typography sx={{ fontWeight: 700, mb: 0.8 }}>Lease Document</Typography>
                <Typography sx={{ color: "text.secondary", fontSize: 13, mb: 1 }}>
                  Download your signed agreement.
                </Typography>
                <Button
                  component="a"
                  href={lease.lease_document_url}
                  rel="noopener noreferrer"
                  startIcon={<DownloadIcon />}
                  variant="outlined"
                  size="small"
                >
                  Download PDF
                </Button>
              </CardContent>
            </Card>
          ) : null}

          <Card sx={{ borderRadius: 2, bgcolor: "background.paper" }}>
            <CardContent sx={{ p: 2 }}>
              <Typography sx={{ fontWeight: 700, mb: 1 }}>Lease Renewal</Typography>
              <Typography sx={{ color: "text.secondary", fontSize: 13, mb: 1 }}>
                Your lease ends in {lease.days_remaining} days.
              </Typography>
              <Typography sx={{ color: "text.secondary", fontSize: 12, mb: 1.2 }}>
                Renewal requests open within 90 days of expiration.
              </Typography>
              <Button
                variant={lease.renewal_eligible ? "contained" : "outlined"}
                size="small"
                startIcon={<CalendarMonthIcon />}
                disabled={!lease.renewal_eligible}
                onClick={handleRequestRenewal}
              >
                Request Renewal
              </Button>
              {!lease.renewal_eligible ? (
                <Typography sx={{ color: "text.secondary", fontSize: 11.5, mt: 0.9 }}>
                  This option will be enabled automatically when you are within the renewal window.
                </Typography>
              ) : null}
            </CardContent>
          </Card>
        </>
      ) : null}
    </Box>
  );
}

export default MyLease;
