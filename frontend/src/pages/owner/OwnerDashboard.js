import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Card,
  CardContent,
  CircularProgress,
  Grid,
  LinearProgress,
  Typography,
} from "@mui/material";
import { extractList, getOwnerDashboard } from "../../services/api";

const ACCENT = "#7c3aed";

const formatCurrency = (value) =>
  Number(value || 0).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });

const formatPercent = (value) => `${Number(value || 0).toFixed(1)}%`;

function SummaryCard({ label, value }) {
  return (
    <Card sx={{ height: "100%", borderColor: "divider" }}>
      <CardContent>
        <Typography sx={{ color: "text.secondary", fontSize: 12, letterSpacing: "0.04em", textTransform: "uppercase" }}>
          {label}
        </Typography>
        <Typography sx={{ mt: 1, fontSize: 30, fontWeight: 700, color: ACCENT }}>
          {value}
        </Typography>
      </CardContent>
    </Card>
  );
}

function OwnerDashboard() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [payload, setPayload] = useState({ properties: [], portfolio_summary: {} });

  const loadDashboard = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const response = await getOwnerDashboard();
      const data = response?.data;
      setPayload({
        ...(data && typeof data === "object" && !Array.isArray(data) ? data : {}),
        properties: extractList(data?.properties ?? data),
        portfolio_summary: data?.portfolio_summary || {},
      });
    } catch {
      setError("Unable to load owner dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <Box sx={{ display: "grid", placeItems: "center", py: 8 }}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  const summary = payload?.portfolio_summary || {};
  const occupancyRate = Math.max(0, 100 - Number(summary.overall_vacancy_rate || 0));

  return (
    <Box>
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      ) : null}

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} sm={6} lg={3}>
          <SummaryCard label="Total Properties" value={Number(summary.total_properties || 0)} />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <SummaryCard label="Total Units" value={Number(summary.total_units || 0)} />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <SummaryCard label="Occupancy Rate" value={formatPercent(occupancyRate)} />
        </Grid>
        <Grid item xs={12} sm={6} lg={3}>
          <SummaryCard label="YTD Net Income" value={formatCurrency(summary.ytd_net_income)} />
        </Grid>
      </Grid>

      <Grid container spacing={2}>
        {(payload?.properties || []).map((propertyItem) => {
          const occupancy = Math.max(0, 100 - Number(propertyItem.vacancy_rate || 0));
          return (
            <Grid key={propertyItem.id} item xs={12} md={6} lg={4}>
              <Card sx={{ height: "100%" }}>
                <CardContent>
                  <Typography sx={{ fontSize: 18, fontWeight: 600 }}>{propertyItem.name}</Typography>
                  <Typography sx={{ mt: 0.4, color: "text.secondary", fontSize: 13 }}>
                    {propertyItem.address}
                  </Typography>

                  <Box sx={{ mt: 1.8 }}>
                    <Typography sx={{ fontSize: 12, color: "text.secondary", mb: 0.5 }}>
                      Occupancy {propertyItem.occupied_units}/{propertyItem.total_units}
                    </Typography>
                    <LinearProgress
                      variant="determinate"
                      value={occupancy}
                      sx={{
                        height: 8,
                        borderRadius: 99,
                        backgroundColor: "rgba(124,58,237,0.16)",
                        "& .MuiLinearProgress-bar": { backgroundColor: ACCENT },
                      }}
                    />
                    <Typography sx={{ mt: 0.5, fontSize: 12, color: "text.secondary" }}>
                      {formatPercent(occupancy)} occupied
                    </Typography>
                  </Box>

                  <Box sx={{ mt: 1.8, display: "grid", gap: 0.6 }}>
                    <Typography sx={{ fontSize: 13, color: "text.secondary" }}>
                      Monthly Revenue: <strong>{formatCurrency(propertyItem.monthly_revenue)}</strong>
                    </Typography>
                    <Typography sx={{ fontSize: 13, color: "text.secondary" }}>
                      YTD Revenue: <strong>{formatCurrency(propertyItem.ytd_revenue)}</strong>
                    </Typography>
                    <Typography sx={{ fontSize: 13, color: "text.secondary" }}>
                      YTD Expenses: <strong>{formatCurrency(propertyItem.ytd_expenses)}</strong>
                    </Typography>
                    <Typography sx={{ fontSize: 15, color: ACCENT, fontWeight: 700 }}>
                      YTD Net Income: {formatCurrency(propertyItem.ytd_net_income)}
                    </Typography>
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>
    </Box>
  );
}

export default OwnerDashboard;
