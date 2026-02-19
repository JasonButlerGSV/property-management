import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import PrintIcon from "@mui/icons-material/Print";
import { extractList, getOwnerFinancials, getOwnerProperties } from "../../services/api";

const ACCENT = "#7c3aed";

const toDateString = (dateValue) => {
  const d = new Date(dateValue);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const formatCurrency = (value) =>
  Number(value || 0).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });

function OwnerFinancials() {
  const now = useMemo(() => new Date(), []);
  const defaultFrom = `${now.getFullYear()}-01-01`;
  const defaultTo = toDateString(now);

  const [dateFrom, setDateFrom] = useState(defaultFrom);
  const [dateTo, setDateTo] = useState(defaultTo);
  const [propertyId, setPropertyId] = useState("");
  const [properties, setProperties] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [payload, setPayload] = useState({ summary: { income: [], expenses: [], net_income: 0 }, properties: [] });

  const loadPropertyOptions = useCallback(async () => {
    try {
      const response = await getOwnerProperties();
      const payload = response?.data;
      setProperties(extractList(payload?.properties ?? payload));
    } catch {
      setProperties([]);
    }
  }, []);

  const loadFinancials = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const params = { date_from: dateFrom, date_to: dateTo };
      if (propertyId) {
        params.property_id = propertyId;
      }
      const response = await getOwnerFinancials(params);
      setPayload(response?.data || { summary: { income: [], expenses: [], net_income: 0 }, properties: [] });
    } catch {
      setError("Unable to load owner financials.");
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, propertyId]);

  useEffect(() => {
    loadPropertyOptions();
  }, [loadPropertyOptions]);

  useEffect(() => {
    loadFinancials();
  }, [loadFinancials]);

  const summary = payload?.summary || { income: [], expenses: [], net_income: 0 };
  const incomeRows = summary.income || [];
  const expenseRows = summary.expenses || [];

  return (
    <Box>
      <Paper sx={{ p: 2, mb: 2 }}>
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
          <TextField
            type="date"
            size="small"
            label="From"
            value={dateFrom}
            onChange={(event) => setDateFrom(event.target.value)}
            InputLabelProps={{ shrink: true }}
          />
          <TextField
            type="date"
            size="small"
            label="To"
            value={dateTo}
            onChange={(event) => setDateTo(event.target.value)}
            InputLabelProps={{ shrink: true }}
          />
          <FormControl size="small" sx={{ minWidth: 240 }}>
            <InputLabel>Property</InputLabel>
            <Select
              label="Property"
              value={propertyId}
              onChange={(event) => setPropertyId(event.target.value)}
            >
              <MenuItem value="">All Properties</MenuItem>
              {properties.map((propertyItem) => (
                <MenuItem key={propertyItem.id} value={propertyItem.id}>
                  {propertyItem.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <Button
            size="small"
            variant="outlined"
            startIcon={<PrintIcon />}
            onClick={() => window.print()}
          >
            Print
          </Button>
        </Box>
      </Paper>

      {loading ? (
        <Box sx={{ display: "grid", placeItems: "center", py: 8 }}>
          <CircularProgress size={24} />
        </Box>
      ) : null}
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      ) : null}

      {!loading && !error ? (
        <Paper sx={{ p: 2 }}>
          <Typography sx={{ fontSize: 20, fontWeight: 700, color: ACCENT, mb: 1.4 }}>
            Net Income: {formatCurrency(summary.net_income)}
          </Typography>

          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Line Item</TableCell>
                <TableCell align="right">Amount</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell sx={{ fontWeight: 600 }}>Revenue</TableCell>
                <TableCell />
              </TableRow>
              {incomeRows.length === 0 ? (
                <TableRow>
                  <TableCell sx={{ color: "text.secondary" }}>No revenue in selected range.</TableCell>
                  <TableCell />
                </TableRow>
              ) : null}
              {incomeRows.map((row) => (
                <TableRow key={`income-${row.category}`}>
                  <TableCell sx={{ color: "text.secondary" }}>{row.category}</TableCell>
                  <TableCell align="right">{formatCurrency(row.total)}</TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell sx={{ fontWeight: 600 }}>Expenses</TableCell>
                <TableCell />
              </TableRow>
              {expenseRows.length === 0 ? (
                <TableRow>
                  <TableCell sx={{ color: "text.secondary" }}>No expenses in selected range.</TableCell>
                  <TableCell />
                </TableRow>
              ) : null}
              {expenseRows.map((row) => (
                <TableRow key={`expense-${row.category}`}>
                  <TableCell sx={{ color: "text.secondary" }}>{row.category}</TableCell>
                  <TableCell align="right">{formatCurrency(row.total)}</TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell sx={{ fontWeight: 700 }}>Net Income</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700, color: ACCENT }}>
                  {formatCurrency(summary.net_income)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>

          {(payload?.properties || []).length > 1 ? (
            <Box sx={{ mt: 2 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 600, mb: 0.7 }}>By Property</Typography>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Property</TableCell>
                    <TableCell align="right">Net Income</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(payload?.properties || []).map((propertyItem) => (
                    <TableRow key={propertyItem.property_id}>
                      <TableCell>{propertyItem.property_name || `Property #${propertyItem.property_id}`}</TableCell>
                      <TableCell align="right">{formatCurrency(propertyItem.net_income)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          ) : null}
        </Paper>
      ) : null}
    </Box>
  );
}

export default OwnerFinancials;
