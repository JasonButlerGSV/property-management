import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import DownloadIcon from "@mui/icons-material/Download";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import ApartmentIcon from "@mui/icons-material/Apartment";
import GroupIcon from "@mui/icons-material/Group";
import DescriptionIcon from "@mui/icons-material/Description";
import PaymentsIcon from "@mui/icons-material/Payments";
import { useNavigate } from "react-router-dom";
import { confirmCSVImport, previewCSVImport } from "../services/api";

const STEPS = ["Select Type", "Upload File", "Map Columns", "Import"];

const IMPORT_TYPES = [
  {
    key: "properties",
    label: "Properties",
    description: "Bulk import property records and addresses.",
    icon: ApartmentIcon,
    listPath: "/properties",
    fields: ["name", "address", "city", "state", "zip", "type"],
    sampleRows: [
      ["Maple Terrace", "101 Main St", "Austin", "TX", "78701", "residential"],
      ["North Plaza", "500 Central Ave", "Dallas", "TX", "75201", "commercial"],
    ],
  },
  {
    key: "tenants",
    label: "Tenants",
    description: "Import tenant contacts and unit assignments.",
    icon: GroupIcon,
    listPath: "/tenants",
    fields: ["first_name", "last_name", "email", "phone", "unit"],
    sampleRows: [
      ["Jamie", "Lee", "jamie@example.com", "555-201-9911", "A-101"],
      ["Morgan", "Diaz", "morgan@example.com", "555-820-1102", "B-205"],
    ],
  },
  {
    key: "leases",
    label: "Leases",
    description: "Import active or historical lease agreements.",
    icon: DescriptionIcon,
    listPath: "/leases",
    fields: ["tenant", "unit", "start_date", "end_date", "rent_amount"],
    sampleRows: [
      ["jamie@example.com", "A-101", "2025-01-01", "2025-12-31", "1850.00"],
      ["morgan@example.com", "B-205", "2025-03-01", "2026-02-28", "2100.00"],
    ],
  },
  {
    key: "payments",
    label: "Payments",
    description: "Import payment history by tenant email.",
    icon: PaymentsIcon,
    listPath: "/payments",
    fields: ["tenant", "amount", "date", "status"],
    sampleRows: [
      ["jamie@example.com", "1850.00", "2025-02-01", "completed"],
      ["morgan@example.com", "2100.00", "2025-02-01", "pending"],
    ],
  },
];

const FIELD_ALIASES = {
  properties: {
    name: ["name", "property_name"],
    address: ["address", "address_line1"],
    city: ["city"],
    state: ["state"],
    zip: ["zip", "zip_code", "zipcode"],
    type: ["type", "property_type"],
  },
  tenants: {
    first_name: ["first_name", "firstname", "first"],
    last_name: ["last_name", "lastname", "last"],
    email: ["email", "tenant_email"],
    phone: ["phone", "phone_number"],
    unit: ["unit", "unit_number", "unitnumber"],
  },
  leases: {
    tenant: ["tenant", "tenant_email", "email"],
    unit: ["unit", "unit_number", "unitnumber"],
    start_date: ["start_date", "start", "lease_start"],
    end_date: ["end_date", "end", "lease_end"],
    rent_amount: ["rent_amount", "rent", "monthly_rent", "amount"],
  },
  payments: {
    tenant: ["tenant", "tenant_email", "email"],
    amount: ["amount", "payment_amount"],
    date: ["date", "payment_date"],
    status: ["status", "payment_status"],
  },
};

function normalizeKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function buildTemplateCsv(headers, rows) {
  const escapeCell = (value) => {
    const text = String(value ?? "");
    if (text.includes(",") || text.includes('"') || text.includes("\n")) {
      return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
  };
  const csvRows = [headers, ...rows].map((row) => row.map(escapeCell).join(","));
  return csvRows.join("\n");
}

function autoMap(headers, importType) {
  const mapping = {};
  const config = IMPORT_TYPES.find((item) => item.key === importType);
  if (!config) {
    return mapping;
  }

  const aliasConfig = FIELD_ALIASES[importType] || {};
  const headerMap = {};
  headers.forEach((header) => {
    headerMap[normalizeKey(header)] = header;
  });

  headers.forEach((header) => {
    const normalizedHeader = normalizeKey(header);
    const match = config.fields.find((field) => {
      const aliases = aliasConfig[field] || [field];
      return aliases.some((alias) => normalizeKey(alias) === normalizedHeader);
    });
    mapping[header] = match || "";
  });
  return mapping;
}

function DataImport() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const [step, setStep] = useState(0);
  const [importType, setImportType] = useState("");
  const [file, setFile] = useState(null);
  const [headers, setHeaders] = useState([]);
  const [previewRows, setPreviewRows] = useState([]);
  const [totalRows, setTotalRows] = useState(0);
  const [columnMapping, setColumnMapping] = useState({});
  const [error, setError] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [showErrors, setShowErrors] = useState(false);
  const [importAttempted, setImportAttempted] = useState(false);

  const selectedType = useMemo(
    () => IMPORT_TYPES.find((item) => item.key === importType) || null,
    [importType]
  );

  const mappedFieldsInUse = useMemo(
    () => Object.values(columnMapping).filter(Boolean),
    [columnMapping]
  );

  const mappedPreviewRows = useMemo(() => {
    if (!selectedType || headers.length === 0 || previewRows.length === 0) {
      return [];
    }
    const fields = selectedType.fields.filter((field) => mappedFieldsInUse.includes(field));
    return previewRows.slice(0, 3).map((row) => {
      const rowByHeader = {};
      headers.forEach((header, idx) => {
        rowByHeader[header] = row[idx] || "";
      });
      const mappedRow = {};
      fields.forEach((field) => {
        const csvHeader = headers.find((header) => columnMapping[header] === field);
        mappedRow[field] = csvHeader ? rowByHeader[csvHeader] : "";
      });
      return mappedRow;
    });
  }, [columnMapping, headers, mappedFieldsInUse, previewRows, selectedType]);

  const downloadTemplate = (typeKey) => {
    const config = IMPORT_TYPES.find((item) => item.key === typeKey);
    if (!config) {
      return;
    }
    const csvText = buildTemplateCsv(config.fields, config.sampleRows);
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${typeKey}_import_template.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const resetUploadState = () => {
    setFile(null);
    setHeaders([]);
    setPreviewRows([]);
    setTotalRows(0);
    setColumnMapping({});
    setImportResult(null);
    setShowErrors(false);
    setImportAttempted(false);
  };

  const parseErrorMessage = (err, fallback) => {
    const payload = err?.response?.data;
    if (typeof payload === "string" && payload) {
      return payload;
    }
    if (payload?.detail) {
      return payload.detail;
    }
    if (payload && typeof payload === "object") {
      const key = Object.keys(payload)[0];
      if (key) {
        const value = payload[key];
        if (Array.isArray(value) && value[0]) return `${key}: ${value[0]}`;
        if (value) return `${key}: ${value}`;
      }
    }
    return fallback;
  };

  const handlePreview = async (selectedFile) => {
    if (!selectedFile || !importType) {
      return;
    }
    setPreviewLoading(true);
    setError("");
    setImportResult(null);
    setImportAttempted(false);

    try {
      const response = await previewCSVImport(selectedFile, importType);
      const payload = response.data || {};
      const nextHeaders = Array.isArray(payload.headers) ? payload.headers : [];
      const nextRows = Array.isArray(payload.preview_rows) ? payload.preview_rows : [];
      setFile(selectedFile);
      setHeaders(nextHeaders);
      setPreviewRows(nextRows);
      setTotalRows(Number(payload.total_rows || 0));
      setColumnMapping(autoMap(nextHeaders, importType));
      setStep(2);
    } catch (err) {
      setError(parseErrorMessage(err, "Unable to preview CSV file."));
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleFileSelect = async (event) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) {
      return;
    }
    await handlePreview(selectedFile);
  };

  const handleDrop = async (event) => {
    event.preventDefault();
    const selectedFile = event.dataTransfer?.files?.[0];
    if (!selectedFile) {
      return;
    }
    await handlePreview(selectedFile);
  };

  const startImport = useCallback(async () => {
    if (!file || !importType) {
      return;
    }
    setImportLoading(true);
    setError("");
    try {
      const response = await confirmCSVImport(file, importType, columnMapping);
      setImportResult(response.data || null);
    } catch (err) {
      setError(parseErrorMessage(err, "Unable to import CSV data."));
    } finally {
      setImportLoading(false);
    }
  }, [columnMapping, file, importType]);

  useEffect(() => {
    if (step === 3 && !importLoading && !importResult && !importAttempted) {
      setImportAttempted(true);
      startImport();
    }
  }, [importAttempted, importLoading, importResult, startImport, step]);

  return (
    <Box>
      <Typography sx={{ fontSize: 24, fontWeight: 700, color: "text.primary", mb: 0.5 }}>
        Import Data
      </Typography>
      <Typography sx={{ color: "text.secondary", mb: 2 }}>
        Upload CSVs to import your existing portfolio in a guided flow.
      </Typography>

      <Paper sx={{ p: 2, borderRadius: 2, border: "1px solid", borderColor: "divider" }}>
        <Stepper activeStep={step} sx={{ mb: 2 }}>
          {STEPS.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}

        {step === 0 ? (
          <Grid container spacing={2}>
            {IMPORT_TYPES.map((type) => {
              const Icon = type.icon;
              return (
                <Grid key={type.key} size={12} sm={6}>
                  <Card variant="outlined" sx={{ height: "100%" }}>
                    <CardActionArea
                      onClick={() => {
                        setImportType(type.key);
                        setStep(1);
                        resetUploadState();
                        setError("");
                      }}
                      sx={{ height: "100%", alignItems: "stretch", display: "flex" }}
                    >
                      <CardContent sx={{ width: "100%" }}>
                        <Stack direction="row" spacing={1.2} alignItems="center" sx={{ mb: 1 }}>
                          <Icon color="primary" />
                          <Typography sx={{ fontWeight: 700 }}>{type.label}</Typography>
                        </Stack>
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                          {type.description}
                        </Typography>
                        <Button
                          size="small"
                          variant="text"
                          startIcon={<DownloadIcon fontSize="small" />}
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            downloadTemplate(type.key);
                          }}
                        >
                          Download template
                        </Button>
                      </CardContent>
                    </CardActionArea>
                  </Card>
                </Grid>
              );
            })}
          </Grid>
        ) : null}

        {step === 1 && selectedType ? (
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.2 }}>
              <Chip label={selectedType.label} color="primary" size="small" />
              <Typography variant="body2" color="text.secondary">
                Upload a CSV for {selectedType.label.toLowerCase()}.
              </Typography>
            </Stack>
            <Paper
              onDragOver={(event) => event.preventDefault()}
              onDrop={handleDrop}
              variant="outlined"
              sx={{
                p: 4,
                borderStyle: "dashed",
                borderColor: "divider",
                textAlign: "center",
                bgcolor: "background.default",
              }}
            >
              <UploadFileIcon color="action" sx={{ fontSize: 34, mb: 0.6 }} />
              <Typography sx={{ fontWeight: 600, mb: 0.6 }}>Drag and drop CSV here</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.2 }}>
                Or choose a file from your computer.
              </Typography>
              <Button
                variant="contained"
                onClick={() => fileInputRef.current?.click()}
                disabled={previewLoading}
              >
                {previewLoading ? <CircularProgress size={18} color="inherit" /> : "Choose CSV"}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                style={{ display: "none" }}
                onChange={handleFileSelect}
              />
            </Paper>
            <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
              <Button
                variant="text"
                onClick={() => {
                  setStep(0);
                  setImportType("");
                  setError("");
                  resetUploadState();
                }}
              >
                Back
              </Button>
            </Stack>
          </Box>
        ) : null}

        {step === 2 && selectedType ? (
          <Box>
            <Typography sx={{ fontWeight: 700, mb: 1 }}>
              Map CSV columns to {selectedType.label.toLowerCase()} fields
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              {totalRows} rows detected. Confirm mappings before import.
            </Typography>

            <Grid container spacing={1.2} sx={{ mb: 1.5 }}>
              {headers.map((header) => (
                <Grid key={header} size={12} sm={6} md={4}>
                  <Paper variant="outlined" sx={{ p: 1.1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.8 }}>
                      {header}
                    </Typography>
                    <FormControl fullWidth size="small">
                      <InputLabel id={`map-${header}`}>Field</InputLabel>
                      <Select
                        labelId={`map-${header}`}
                        value={columnMapping[header] || ""}
                        label="Field"
                        onChange={(event) =>
                          setColumnMapping((prev) => ({
                            ...prev,
                            [header]: event.target.value,
                          }))
                        }
                      >
                        <MenuItem value="">
                          <em>Ignore</em>
                        </MenuItem>
                        {selectedType.fields.map((field) => (
                          <MenuItem key={field} value={field}>
                            {field}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Paper>
                </Grid>
              ))}
            </Grid>

            <Divider sx={{ mb: 1.2 }} />
            <Typography sx={{ fontWeight: 700, mb: 1 }}>Preview (first 3 rows)</Typography>
            <TableContainer component={Paper} variant="outlined" sx={{ mb: 1.5 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    {(mappedPreviewRows[0] ? Object.keys(mappedPreviewRows[0]) : []).map((field) => (
                      <TableCell key={field}>{field}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {mappedPreviewRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={selectedType.fields.length}>
                        <Typography variant="body2" color="text.secondary">
                          Map at least one column to preview data.
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ) : (
                    mappedPreviewRows.map((row, idx) => (
                      <TableRow key={`mapped-preview-${idx}`}>
                        {Object.keys(row).map((field) => (
                          <TableCell key={`${idx}-${field}`}>{row[field]}</TableCell>
                        ))}
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>

            <Stack direction="row" spacing={1}>
              <Button variant="text" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button
                variant="contained"
                onClick={() => {
                  setImportResult(null);
                  setImportAttempted(false);
                  setStep(3);
                }}
              >
                Looks good
              </Button>
            </Stack>
          </Box>
        ) : null}

        {step === 3 && selectedType ? (
          <Box>
            {importLoading ? (
              <Box sx={{ py: 2 }}>
                <Typography sx={{ fontWeight: 700, mb: 0.8 }}>
                  Importing {totalRows} records...
                </Typography>
                <LinearProgress />
              </Box>
            ) : null}

            {!importLoading && importResult ? (
              <Box>
                <Alert severity="success" sx={{ mb: 1.2 }}>
                  {importResult.imported || 0} imported, {importResult.skipped || 0} skipped
                </Alert>
                {Array.isArray(importResult.errors) && importResult.errors.length > 0 ? (
                  <Paper variant="outlined" sx={{ p: 1.2, mb: 1.5 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.8 }}>
                      <Typography sx={{ fontWeight: 600 }}>
                        Errors ({importResult.errors.length})
                      </Typography>
                      <Button size="small" onClick={() => setShowErrors((prev) => !prev)}>
                        {showErrors ? "Hide" : "Show"}
                      </Button>
                    </Stack>
                    {showErrors ? (
                      <Stack spacing={0.7}>
                        {importResult.errors.map((entry, idx) => (
                          <Typography key={`import-error-${idx}`} variant="body2" color="text.secondary">
                            Row {entry.row}: {entry.error}
                          </Typography>
                        ))}
                      </Stack>
                    ) : null}
                  </Paper>
                ) : null}

                <Stack direction="row" spacing={1}>
                  <Button
                    variant="outlined"
                    onClick={() => {
                      setStep(0);
                      resetUploadState();
                      setImportType("");
                    }}
                  >
                    Import another file
                  </Button>
                  <Button
                    variant="contained"
                    onClick={() => navigate(selectedType.listPath)}
                  >
                    Done
                  </Button>
                </Stack>
              </Box>
            ) : null}
          </Box>
        ) : null}
      </Paper>
    </Box>
  );
}

export default DataImport;
