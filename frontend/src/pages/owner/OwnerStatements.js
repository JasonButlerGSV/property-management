import DownloadIcon from "@mui/icons-material/Download";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useState } from "react";
import { extractList, getOwnerStatements } from "../../services/api";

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
    : "—";

function OwnerStatements() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statements, setStatements] = useState([]);

  const loadStatements = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const response = await getOwnerStatements();
      const payload = response?.data;
      setStatements(extractList(payload?.statements ?? payload));
    } catch {
      setError("Unable to load owner statements.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatements();
  }, [loadStatements]);

  const handleDownload = (statement) => {
    const providedUrl = statement?.data?.download_url || statement?.download_url;
    if (providedUrl) {
      window.open(providedUrl, "_blank", "noopener,noreferrer");
      return;
    }

    const payload = {
      id: statement.id,
      period_start: statement.period_start,
      period_end: statement.period_end,
      total_income: statement.total_income,
      total_expenses: statement.total_expenses,
      net_income: statement.net_income,
      property: statement.property_detail || statement.property,
      data: statement.data || {},
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement("a");
    anchor.href = url;
    anchor.download = `owner-statement-${statement.id}.json`;
    window.document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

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

      <Paper sx={{ p: 2 }}>
        <Typography sx={{ fontSize: 18, fontWeight: 600, mb: 1.2 }}>
          Owner Statements
        </Typography>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Period</TableCell>
              <TableCell>Property</TableCell>
              <TableCell align="right">Income</TableCell>
              <TableCell align="right">Expenses</TableCell>
              <TableCell align="right">Net</TableCell>
              <TableCell align="right">Download</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {statements.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} sx={{ color: "text.secondary" }}>
                  No statements available.
                </TableCell>
              </TableRow>
            ) : null}
            {statements.map((statement) => (
              <TableRow key={statement.id}>
                <TableCell>
                  {formatDate(statement.period_start)} - {formatDate(statement.period_end)}
                </TableCell>
                <TableCell>{statement.property_detail?.name || `Property #${statement.property}`}</TableCell>
                <TableCell align="right">{formatCurrency(statement.total_income)}</TableCell>
                <TableCell align="right">{formatCurrency(statement.total_expenses)}</TableCell>
                <TableCell align="right">{formatCurrency(statement.net_income)}</TableCell>
                <TableCell align="right">
                  <Button
                    size="small"
                    variant="text"
                    startIcon={<DownloadIcon />}
                    onClick={() => handleDownload(statement)}
                  >
                    Download
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>
    </Box>
  );
}

export default OwnerStatements;
