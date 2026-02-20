import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useUser } from "../../services/userContext";
import { extractList, getBankAccounts, importBankingCSV } from "../../services/api";

const normalizeHeader = (value) =>
  String(value || "").trim().toLowerCase().replace(/[\s_-]+/g, "");

const detectMapping = (headers) => {
  const byKey = headers.reduce((accumulator, header) => {
    accumulator[normalizeHeader(header)] = header;
    return accumulator;
  }, {});
  const findByContains = (fragments = []) =>
    headers.find((header) => fragments.some((fragment) => normalizeHeader(header).includes(fragment))) || "";

  return {
    date_column: byKey.date || byKey.transactiondate || findByContains(["date"]),
    description_column:
      byKey.description ||
      byKey.memo ||
      byKey.details ||
      byKey.transactiondescription ||
      findByContains(["description", "memo", "detail"]),
    amount_column: byKey.amount || byKey.transactionamount || findByContains(["amount", "value", "total"]),
  };
};

const parseCSVLine = (line) => {
  const values = [];
  let current = "";
  let inQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const nextChar = line[index + 1];
    if (char === "\"") {
      if (inQuotes && nextChar === "\"") {
        current += "\"";
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (char === "," && !inQuotes) {
      values.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  values.push(current);
  return values;
};

const parseCSVPreview = (text) => {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return { headers: [], rows: [] };

  const headers = parseCSVLine(lines[0]).map((header) => String(header || "").replace(/^\ufeff/, "").trim());
  const rows = lines.slice(1, 11).map((line) => {
    const values = parseCSVLine(line);
    return headers.reduce((accumulator, header, index) => {
      accumulator[header] = values[index] ?? "";
      return accumulator;
    }, {});
  });
  return { headers, rows };
};

export default function CSVImport() {
  const { role } = useUser();
  const canAccessBanking = role === "admin" || role === "accountant";
  const [file, setFile] = useState(null);
  const [headers, setHeaders] = useState([]);
  const [previewRows, setPreviewRows] = useState([]);
  const [mapping, setMapping] = useState({
    date_column: "",
    description_column: "",
    amount_column: "",
  });
  const [bankAccounts, setBankAccounts] = useState([]);
  const [bankAccountId, setBankAccountId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    getBankAccounts()
      .then((response) => {
        setBankAccounts(extractList(response));
      })
      .catch(() => {});
  }, []);

  const setPreviewFromFile = async (nextFile) => {
    const text = await nextFile.text();
    const preview = parseCSVPreview(text);
    setHeaders(preview.headers);
    setPreviewRows(preview.rows);
    setMapping(detectMapping(preview.headers));
  };

  const handleFileSelected = async (nextFile) => {
    setError("");
    setMessage("");
    setResult(null);
    setFile(nextFile);
    if (!nextFile) {
      setHeaders([]);
      setPreviewRows([]);
      setMapping({ date_column: "", description_column: "", amount_column: "" });
      return;
    }
    try {
      await setPreviewFromFile(nextFile);
    } catch (err) {
      setError("Unable to preview CSV file.");
    }
  };

  const onDrop = async (event) => {
    event.preventDefault();
    const droppedFile = event.dataTransfer?.files?.[0];
    if (droppedFile) {
      await handleFileSelected(droppedFile);
    }
  };

  const onImport = async () => {
    if (!file) return;
    setLoading(true);
    setError("");
    setMessage("");
    setResult(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (mapping.date_column) formData.append("date_column", mapping.date_column);
      if (mapping.description_column) formData.append("description_column", mapping.description_column);
      if (mapping.amount_column) formData.append("amount_column", mapping.amount_column);
      if (bankAccountId) formData.append("bank_account_id", bankAccountId);

      const response = await importBankingCSV(formData);
      const payload = response.data || {};
      setResult(payload);
      setMessage(
        `Imported ${payload.imported || 0} transactions, skipped ${payload.skipped_duplicates || 0} duplicates.`
      );
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to import CSV.");
    } finally {
      setLoading(false);
    }
  };

  if (!canAccessBanking) {
    return (
      <Paper sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Banking is available to admin and accountant accounts only.
        </Typography>
      </Paper>
    );
  }

  return (
    <Box>
      <Typography sx={{ fontSize: 24, fontWeight: 700, mb: 0.5 }}>Import Transactions</Typography>
      <Typography sx={{ fontSize: 13, color: "text.secondary", mb: 2 }}>
        Upload bank CSV exports and import deduplicated transactions.
      </Typography>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {message ? <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert> : null}

      <Paper
        sx={{
          p: 2,
          border: "1px dashed",
          borderColor: "divider",
          mb: 2,
          textAlign: "center",
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={onDrop}
      >
        <Typography sx={{ mb: 1.25 }}>
          Drag and drop CSV file here, or click to select
        </Typography>
        <Button component="label" variant="outlined">
          Select CSV File
          <input
            hidden
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => handleFileSelected(event.target.files?.[0] || null)}
          />
        </Button>
        {file ? (
          <Typography sx={{ mt: 1, fontSize: 12, color: "text.secondary" }}>
            Selected: {file.name}
          </Typography>
        ) : null}
      </Paper>

      {headers.length ? (
        <Paper sx={{ p: 1.5, mb: 1.5 }}>
          <Stack direction={{ xs: "column", md: "row" }} spacing={1}>
            <FormControl size="small" sx={{ minWidth: 200 }}>
              <InputLabel>Date Column</InputLabel>
              <Select
                label="Date Column"
                value={mapping.date_column}
                onChange={(event) => setMapping((prev) => ({ ...prev, date_column: event.target.value }))}
              >
                {headers.map((header) => (
                  <MenuItem key={header} value={header}>
                    {header}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 200 }}>
              <InputLabel>Description Column</InputLabel>
              <Select
                label="Description Column"
                value={mapping.description_column}
                onChange={(event) =>
                  setMapping((prev) => ({ ...prev, description_column: event.target.value }))
                }
              >
                {headers.map((header) => (
                  <MenuItem key={header} value={header}>
                    {header}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 200 }}>
              <InputLabel>Amount Column</InputLabel>
              <Select
                label="Amount Column"
                value={mapping.amount_column}
                onChange={(event) => setMapping((prev) => ({ ...prev, amount_column: event.target.value }))}
              >
                <MenuItem value="">Auto-detect</MenuItem>
                {headers.map((header) => (
                  <MenuItem key={header} value={header}>
                    {header}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 240 }}>
              <InputLabel>Bank Account</InputLabel>
              <Select
                label="Bank Account"
                value={bankAccountId}
                onChange={(event) => setBankAccountId(event.target.value)}
              >
                <MenuItem value="">Optional</MenuItem>
                {bankAccounts.map((account) => (
                  <MenuItem key={account.id} value={String(account.id)}>
                    {account.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>
        </Paper>
      ) : null}

      {previewRows.length ? (
        <Paper sx={{ mb: 2, overflowX: "auto" }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                {headers.map((header) => (
                  <TableCell key={header}>{header}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {previewRows.map((row, index) => (
                <TableRow key={index}>
                  {headers.map((header) => (
                    <TableCell key={`${index}-${header}`}>{row[header]}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      ) : null}

      <Button variant="contained" disabled={!file || loading} onClick={onImport}>
        {loading ? "Importing..." : "Import"}
      </Button>

      {result ? (
        <Typography sx={{ mt: 1, color: "text.secondary", fontSize: 12 }}>
          Imported {result.imported || 0} transactions, skipped {result.skipped_duplicates || 0} duplicates.
        </Typography>
      ) : null}
    </Box>
  );
}
