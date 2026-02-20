import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Chip,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { extractList, getOwnerProperties } from "../../services/api";

const formatCurrency = (value) =>
  Number(value || 0).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });

const formatPercent = (value) => `${Number(value || 0).toFixed(1)}%`;

const formatDate = (value) =>
  value
    ? new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "�";

function OwnerProperties() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [payload, setPayload] = useState({ properties: [], portfolio_summary: {} });

  const loadProperties = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const response = await getOwnerProperties();
      const data = response?.data;
      setPayload({
        ...(data && typeof data === "object" && !Array.isArray(data) ? data : {}),
        properties: extractList(data?.properties ?? data),
        portfolio_summary: data?.portfolio_summary || {},
      });
    } catch {
      setError("Unable to load owner properties.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProperties();
  }, [loadProperties]);

  if (loading) {
    return (
      <Box sx={{ display: "grid", placeItems: "center", py: 8 }}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  return (
    <Box>
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      ) : null}

      {(payload?.properties || []).map((propertyItem) => (
        <Accordion key={propertyItem.id} disableGutters sx={{ mb: 1.2, px: 1 }}>
          <AccordionSummary expandIcon={<ExpandMoreIcon />}>
            <Box sx={{ width: "100%" }}>
              <Typography sx={{ fontSize: 17, fontWeight: 600 }}>{propertyItem.name}</Typography>
              <Typography sx={{ fontSize: 13, color: "text.secondary" }}>{propertyItem.address}</Typography>
              <Box sx={{ mt: 0.8, display: "flex", gap: 0.8, flexWrap: "wrap" }}>
                <Chip size="small" label={`Units ${propertyItem.total_units}`} />
                <Chip size="small" color="success" label={`Occupied ${propertyItem.occupied_units}`} />
                <Chip size="small" color="warning" label={`Vacancy ${formatPercent(propertyItem.vacancy_rate)}`} />
              </Box>
            </Box>
          </AccordionSummary>
          <AccordionDetails>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Unit</TableCell>
                  <TableCell>Tenant</TableCell>
                  <TableCell align="right">Rent</TableCell>
                  <TableCell>Lease Start</TableCell>
                  <TableCell>Lease End</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(propertyItem.units || []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} sx={{ color: "text.secondary" }}>
                      No units found for this property.
                    </TableCell>
                  </TableRow>
                ) : null}
                {(propertyItem.units || []).map((unitItem) => (
                  <TableRow key={unitItem.id}>
                    <TableCell>{unitItem.number || "�"}</TableCell>
                    <TableCell>{unitItem.tenant_name || "Vacant"}</TableCell>
                    <TableCell align="right">{formatCurrency(unitItem.rent_amount)}</TableCell>
                    <TableCell>{formatDate(unitItem.lease_start)}</TableCell>
                    <TableCell>{formatDate(unitItem.lease_end)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </AccordionDetails>
        </Accordion>
      ))}
    </Box>
  );
}

export default OwnerProperties;
