import { useCallback, useEffect, useMemo, useState } from "react";
import ReceiptIcon from "@mui/icons-material/Receipt";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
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
  TextField,
  Typography,
} from "@mui/material";
import { useNavigate } from "react-router-dom";
import { useUser } from "../../services/userContext";
import {
  bulkCategorizeBankingTransactions,
  categorizeBankingTransaction,
  excludeBankingTransaction,
  extractList,
  getAccountingCategories,
  getBankAccounts,
  getBankingTransactions,
  runBankingAutoClassify,
  updateBankingTransaction,
} from "../../services/api";
import PageHeader from "../../components/PageHeader";
import EmptyState from "../../components/EmptyState";

const STATUS_OPTIONS = ["pending", "categorized", "matched", "excluded"];

const formatCurrency = (value) => {
  const numeric = Number(value || 0);
  return Number.isFinite(numeric)
    ? numeric.toLocaleString(undefined, { style: "currency", currency: "USD" })
    : "$0.00";
};

const statusChipColor = (status) => {
  if (status === "categorized" || status === "matched") return "success";
  if (status === "pending") return "warning";
  if (status === "excluded") return "default";
  return "default";
};

export default function BankTransactions() {
  const navigate = useNavigate();
  const { role } = useUser();
  const canAccessBanking = role === "admin" || role === "accountant";
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [rows, setRows] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkCategory, setBulkCategory] = useState("");
  const [filters, setFilters] = useState({
    bank_account: "",
    status: "",
    date_from: "",
    date_to: "",
  });

  const categoryOptions = useMemo(
    () =>
      extractList(categories).filter(
        (category) => category && category.is_active !== false && category.is_header !== true
      ),
    [categories]
  );

  const loadBootstrap = useCallback(async () => {
    const [accountResponse, categoryResponse] = await Promise.all([
      getBankAccounts(),
      getAccountingCategories({ tree: false }),
    ]);
    setAccounts(extractList(accountResponse.data));
    setCategories(extractList(categoryResponse.data));
  }, []);

  const loadTransactions = useCallback(async () => {
    const params = {};
    if (filters.bank_account) params.bank_account = filters.bank_account;
    if (filters.status) params.status = filters.status;
    if (filters.date_from) params.date_from = filters.date_from;
    if (filters.date_to) params.date_to = filters.date_to;
    const response = await getBankingTransactions(params);
    setRows(extractList(response.data));
  }, [filters.bank_account, filters.status, filters.date_from, filters.date_to]);

  const reloadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await loadBootstrap();
      await loadTransactions();
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to load banking transactions.");
    } finally {
      setLoading(false);
    }
  }, [loadBootstrap, loadTransactions]);

  useEffect(() => {
    reloadAll();
  }, [reloadAll]);

  useEffect(() => {
    loadTransactions().catch((err) => {
      setError(err?.response?.data?.detail || "Unable to refresh transactions.");
    });
  }, [loadTransactions]);

  const allSelected = rows.length > 0 && selectedIds.length === rows.length;
  const someSelected = selectedIds.length > 0 && !allSelected;

  const toggleAll = (checked) => {
    if (checked) {
      setSelectedIds(rows.map((row) => row.id));
      return;
    }
    setSelectedIds([]);
  };

  const toggleOne = (id, checked) => {
    if (checked) {
      setSelectedIds((prev) => Array.from(new Set([...prev, id])));
      return;
    }
    setSelectedIds((prev) => prev.filter((value) => value !== id));
  };

  const onInlineCategoryChange = async (row, categoryId) => {
    setWorking(true);
    setError("");
    try {
      await updateBankingTransaction(row.id, {
        category: categoryId || null,
        status: categoryId ? "categorized" : "pending",
      });
      await loadTransactions();
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to update transaction.");
    } finally {
      setWorking(false);
    }
  };

  const onBulkCategorize = async () => {
    if (!selectedIds.length || !bulkCategory) return;
    setWorking(true);
    setError("");
    try {
      const response = await bulkCategorizeBankingTransactions({
        transaction_ids: selectedIds,
        category_id: Number(bulkCategory),
      });
      setMessage(`Categorized ${response?.data?.categorized || 0} transactions.`);
      setSelectedIds([]);
      await loadTransactions();
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to run bulk categorize.");
    } finally {
      setWorking(false);
    }
  };

  const onAutoClassify = async () => {
    setWorking(true);
    setError("");
    try {
      const response = await runBankingAutoClassify();
      const classified = response?.data?.classified || 0;
      const remaining = response?.data?.remaining || 0;
      setMessage(`Auto-classified ${classified} transactions. Remaining pending: ${remaining}.`);
      await loadTransactions();
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to run auto-classify.");
    } finally {
      setWorking(false);
    }
  };

  const onPostJournalEntry = async (row) => {
    if (!row.category) {
      setError("Pick a category before creating a journal entry.");
      return;
    }
    setWorking(true);
    setError("");
    try {
      await categorizeBankingTransaction(row.id, {
        category_id: Number(row.category),
        create_journal_entry: true,
      });
      setMessage("Journal entry created.");
      await loadTransactions();
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to create journal entry.");
    } finally {
      setWorking(false);
    }
  };

  const onExclude = async (row) => {
    setWorking(true);
    setError("");
    try {
      await excludeBankingTransaction(row.id);
      await loadTransactions();
    } catch (err) {
      setError(err?.response?.data?.detail || "Unable to exclude transaction.");
    } finally {
      setWorking(false);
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
      <PageHeader
        title="Transactions"
        subtitle="Review, categorize, and post imported bank activity."
        actions={(
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" onClick={onAutoClassify} disabled={working}>
              Auto-Classify
            </Button>
            <Button
              variant="contained"
              onClick={onBulkCategorize}
              disabled={working || !selectedIds.length || !bulkCategory}
            >
              Categorize Selected
            </Button>
          </Stack>
        )}
      />

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {message ? <Alert severity="info" sx={{ mb: 2 }}>{message}</Alert> : null}

      <Paper sx={{ p: 1.5, mb: 1.5 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1} alignItems="center">
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel>Bank Account</InputLabel>
            <Select
              label="Bank Account"
              value={filters.bank_account}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, bank_account: event.target.value }))
              }
            >
              <MenuItem value="">All Accounts</MenuItem>
              {accounts.map((account) => (
                <MenuItem key={account.id} value={String(account.id)}>
                  {account.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Stack direction="row" spacing={0.75} flexWrap="wrap">
            <Chip
              label="All"
              clickable
              color={!filters.status ? "primary" : "default"}
              onClick={() => setFilters((prev) => ({ ...prev, status: "" }))}
            />
            {STATUS_OPTIONS.map((statusValue) => (
              <Chip
                key={statusValue}
                label={statusValue.replace("_", " ")}
                clickable
                color={filters.status === statusValue ? "primary" : "default"}
                onClick={() => setFilters((prev) => ({ ...prev, status: statusValue }))}
              />
            ))}
          </Stack>

          <TextField
            label="From"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            value={filters.date_from}
            onChange={(event) => setFilters((prev) => ({ ...prev, date_from: event.target.value }))}
          />
          <TextField
            label="To"
            type="date"
            size="small"
            InputLabelProps={{ shrink: true }}
            value={filters.date_to}
            onChange={(event) => setFilters((prev) => ({ ...prev, date_to: event.target.value }))}
          />

          <FormControl size="small" sx={{ minWidth: 220 }}>
            <InputLabel>Bulk Category</InputLabel>
            <Select
              label="Bulk Category"
              value={bulkCategory}
              onChange={(event) => setBulkCategory(event.target.value)}
            >
              <MenuItem value="">Select category</MenuItem>
              {categoryOptions.map((category) => (
                <MenuItem key={category.id} value={String(category.id)}>
                  {category.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>
      </Paper>

      <Paper sx={{ overflowX: "auto" }}>
        {loading ? (
          <Box sx={{ p: 2.5, display: "flex", justifyContent: "center" }}>
            <CircularProgress size={24} />
          </Box>
        ) : null}

        {!loading ? (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    indeterminate={someSelected}
                    checked={allSelected}
                    onChange={(event) => toggleAll(event.target.checked)}
                  />
                </TableCell>
                <TableCell>Date</TableCell>
                <TableCell>Description</TableCell>
                <TableCell align="right">Amount</TableCell>
                <TableCell>Category</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  hover
                  sx={{
                    backgroundColor:
                      row.status === "categorized" || row.status === "matched"
                        ? "rgba(34,197,94,0.07)"
                        : row.status === "pending"
                          ? "rgba(245,158,11,0.08)"
                          : row.status === "excluded"
                            ? "rgba(148,163,184,0.08)"
                            : "inherit",
                  }}
                >
                  <TableCell padding="checkbox">
                    <Checkbox
                      checked={selectedIds.includes(row.id)}
                      onChange={(event) => toggleOne(row.id, event.target.checked)}
                    />
                  </TableCell>
                  <TableCell>{row.transaction_date || row.date}</TableCell>
                  <TableCell>{row.description}</TableCell>
                  <TableCell align="right">{formatCurrency(row.amount)}</TableCell>
                  <TableCell>
                    <FormControl size="small" sx={{ minWidth: 180 }}>
                      <Select
                        value={row.category ? String(row.category) : ""}
                        onChange={(event) => onInlineCategoryChange(row, event.target.value)}
                      >
                        <MenuItem value="">Uncategorized</MenuItem>
                        {categoryOptions.map((category) => (
                          <MenuItem key={category.id} value={String(category.id)}>
                            {category.name}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      color={statusChipColor(row.status)}
                      label={String(row.status || "").replace("_", " ")}
                    />
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.75}>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => onPostJournalEntry(row)}
                        disabled={!row.category || row.status === "excluded"}
                      >
                        Post JE
                      </Button>
                      <Button
                        size="small"
                        color="inherit"
                        onClick={() => onExclude(row)}
                        disabled={row.status === "excluded"}
                      >
                        Exclude
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
              {!rows.length ? (
                <TableRow>
                  <TableCell colSpan={7}>
                    <EmptyState
                      icon={<ReceiptIcon />}
                      title="No transactions imported"
                      description="Import transactions from your bank via CSV upload or connect a bank account for automatic imports."
                      actionLabel="Import CSV"
                      onAction={() => navigate("/banking/import")}
                      minHeight={220}
                    />
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        ) : null}
      </Paper>
    </Box>
  );
}
