import { useCallback, useEffect, useMemo, useState } from "react";
import CompareArrowsIcon from "@mui/icons-material/CompareArrows";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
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
import {
  autoMatchBankReconciliation,
  createBankReconciliation,
  extractList,
  finishReconciliation,
  getBankAccounts,
  getBankReconciliation,
  matchBankReconciliation,
  unmatchBankReconciliation,
} from "../services/api";
import { useUser } from "../services/userContext";
import PageHeader from "./PageHeader";

const DEFAULT_STATEMENT_DATE = new Date().toISOString().slice(0, 10);

const formatCurrency = (value) => {
  const numeric = Number(value || 0);
  return Number.isFinite(numeric)
    ? numeric.toLocaleString(undefined, { style: "currency", currency: "USD" })
    : "$0.00";
};

const formatDate = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleDateString();
};

const toNumber = (value) => {
  const numeric = Number(value || 0);
  return Number.isFinite(numeric) ? numeric : 0;
};

const roundToCents = (value) => {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
};

const getMatchRowAmount = (match) => {
  if (match?.imported_transaction_detail?.amount !== undefined && match.imported_transaction_detail?.amount !== null) {
    return toNumber(match.imported_transaction_detail.amount);
  }
  const debit = toNumber(match?.journal_entry_line_detail?.debit_amount);
  const credit = toNumber(match?.journal_entry_line_detail?.credit_amount);
  return debit - credit;
};

const getLineType = (row) => {
  const debit = toNumber(row?.debit_amount);
  if (debit > 0) return "debit";
  return toNumber(row?.credit_amount) > 0 ? "credit" : "other";
};

const getLineAmount = (row) => toNumber(row?.debit_amount) - toNumber(row?.credit_amount);

const getApiMessage = (error, fallback) =>
  error?.response?.data?.detail || error?.response?.data?.message || fallback;

function BankReconciliation() {
  const { role } = useUser();
  const canAccessBanking = role === "admin" || role === "accountant";
  const [loading, setLoading] = useState(false);
  const [actioning, setActioning] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [bankAccounts, setBankAccounts] = useState([]);
  const [bankAccountId, setBankAccountId] = useState("");
  const [statementDate, setStatementDate] = useState(DEFAULT_STATEMENT_DATE);
  const [statementEndingBalance, setStatementEndingBalance] = useState("");

  const [reconciliation, setReconciliation] = useState(null);
  const [selectedBankTransactionId, setSelectedBankTransactionId] = useState("");
  const [selectedBookLineId, setSelectedBookLineId] = useState("");
  const [selectedMatchIds, setSelectedMatchIds] = useState([]);
  const [bankFilter, setBankFilter] = useState("all");
  const [bookFilter, setBookFilter] = useState("all");

  const statementBalance = toNumber(statementEndingBalance);
  const reconciliationMatches = useMemo(() => extractList(reconciliation?.matches), [reconciliation?.matches]);
  const unmatchedBankTransactions = useMemo(
    () => extractList(reconciliation?.unmatched_bank_transactions),
    [reconciliation?.unmatched_bank_transactions],
  );
  const unmatchedBookEntries = useMemo(
    () => extractList(reconciliation?.unmatched_book_entries),
    [reconciliation?.unmatched_book_entries],
  );
  const clearedBalance = roundToCents(
    reconciliationMatches.reduce((sum, match) => sum + getMatchRowAmount(match), 0),
  );
  const difference = roundToCents(statementBalance - clearedBalance);
  const isBalanced = difference === 0;
  const isCompleted = reconciliation?.status === "completed";

  const selectedBank = useMemo(
    () => bankAccounts.find((account) => String(account.id) === String(bankAccountId)),
    [bankAccounts, bankAccountId],
  );

  const loadBankAccounts = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await getBankAccounts();
      setBankAccounts(extractList(response.data));
    } catch (err) {
      setError(getApiMessage(err, "Unable to load bank accounts."));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadReconciliation = useCallback(
    async (reconciliationId) => {
      const response = await getBankReconciliation(reconciliationId);
      const data = response?.data || {};
      setReconciliation(data);
      setStatementEndingBalance(String(data.statement_ending_balance ?? statementEndingBalance));
    },
    [statementEndingBalance],
  );

  useEffect(() => {
    loadBankAccounts();
  }, [loadBankAccounts]);

  const visibleBankTransactions = useMemo(() => {
    return unmatchedBankTransactions.filter((txn) => {
      const amount = toNumber(txn.amount);
      if (bankFilter === "deposits") return amount > 0;
      if (bankFilter === "withdrawals") return amount < 0;
      return true;
    });
  }, [bankFilter, unmatchedBankTransactions]);

  const visibleBookEntries = useMemo(() => {
    return unmatchedBookEntries.filter((entry) => {
      const lineType = getLineType(entry);
      if (bookFilter === "debits") return lineType === "debit";
      if (bookFilter === "credits") return lineType === "credit";
      return true;
    });
  }, [bookFilter, unmatchedBookEntries]);

  const onStartReconciliation = async () => {
    setError("");
    setMessage("");
    if (!bankAccountId || !statementDate || statementEndingBalance === "") {
      setError("Please select a bank account, statement date, and ending balance.");
      return;
    }

    if (!selectedBank?.accounting_category) {
      setError("Selected bank account is not linked to an accounting category.");
      return;
    }

    setActioning(true);
    try {
      const response = await createBankReconciliation({
        account: selectedBank.accounting_category,
        start_date: statementDate,
        end_date: statementDate,
        statement_ending_balance: statementEndingBalance,
      });
      await loadReconciliation(response?.data?.id);
      setMessage("Reconciliation started.");
    } catch (err) {
      setError(getApiMessage(err, "Unable to start reconciliation."));
    } finally {
      setActioning(false);
    }
  };

  const onMatch = async () => {
    if (!reconciliation?.id || !selectedBankTransactionId || !selectedBookLineId || isCompleted) {
      return;
    }

    setActioning(true);
    try {
      await matchBankReconciliation(reconciliation.id, {
        bank_txn_id: selectedBankTransactionId,
        journal_entry_id: selectedBookLineId,
      });
      await loadReconciliation(reconciliation.id);
      setMessage("Items matched.");
      setSelectedBankTransactionId("");
      setSelectedBookLineId("");
    } catch (err) {
      setError(getApiMessage(err, "Unable to match selected items."));
    } finally {
      setActioning(false);
    }
  };

  const onAutoMatch = async () => {
    if (!reconciliation?.id || isCompleted) return;
    setActioning(true);
    try {
      const response = await autoMatchBankReconciliation(reconciliation.id);
      const autoMatched = response?.data?.auto_matched || response?.data?.matched || 0;
      setMessage(`Auto-matched ${autoMatched} item${autoMatched === 1 ? "" : "s"}.`);
      await loadReconciliation(reconciliation.id);
    } catch (err) {
      setError(getApiMessage(err, "Unable to auto-match items."));
    } finally {
      setActioning(false);
    }
  };

  const onUnmatch = async () => {
    if (!reconciliation?.id || !selectedMatchIds.length || isCompleted) return;
    setActioning(true);
    try {
      await Promise.all(
        selectedMatchIds.map((matchId) =>
          unmatchBankReconciliation(reconciliation.id, { match_id: matchId }),
        ),
      );
      await loadReconciliation(reconciliation.id);
      setMessage("Selected matches removed.");
      setSelectedMatchIds([]);
    } catch (err) {
      setError(getApiMessage(err, "Unable to unmatch selected items."));
    } finally {
      setActioning(false);
    }
  };

  const onFinish = async () => {
    if (!reconciliation?.id || !isBalanced || isCompleted) return;
    setActioning(true);
    try {
      const response = await finishReconciliation(reconciliation.id);
      setReconciliation(response?.data || reconciliation);
      setMessage("Reconciliation finished.");
      setSelectedMatchIds([]);
    } catch (err) {
      setError(getApiMessage(err, "Unable to finish reconciliation."));
    } finally {
      setActioning(false);
    }
  };

  const onStartOver = () => {
    setReconciliation(null);
    setSelectedBankTransactionId("");
    setSelectedBookLineId("");
    setSelectedMatchIds([]);
    setError("");
    setMessage("");
    setStatementEndingBalance("");
  };

  if (!canAccessBanking) {
    return (
      <Paper sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Banking and reconciliation is available to admin and accountant accounts only.
        </Typography>
      </Paper>
    );
  }

  return (
    <Box>
      <PageHeader
        title="Bank Reconciliation"
        subtitle="Match bank statement activity to posted cash account entries."
        actions={
          reconciliation && (
            <Button variant="outlined" size="small" onClick={onStartOver} disabled={actioning}>
              Start New Reconciliation
            </Button>
          )
        }
      />

      {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}
      {message ? <Alert severity="info" sx={{ mb: 1.5 }}>{message}</Alert> : null}

      <Paper sx={{ p: 1.5, mb: 1.5 }}>
        <Stack direction={{ xs: "column", md: "row" }} spacing={1.5} alignItems="center" flexWrap="wrap">
          <FormControl size="small" sx={{ minWidth: 260 }}>
            <Select
              displayEmpty
              value={bankAccountId}
              onChange={(event) => setBankAccountId(event.target.value)}
              disabled={Boolean(reconciliation) && !isCompleted}
              renderValue={(value) => {
                if (!value) return "Select Bank Account";
                const selected = bankAccounts.find((account) => String(account.id) === String(value));
                if (!selected) return "Select Bank Account";
                return `${selected.name}${selected.accounting_category_name ? ` (${selected.accounting_category_name})` : ""}`;
              }}
            >
              {bankAccounts.map((account) => (
                <MenuItem key={account.id} value={String(account.id)}>
                  {account.name}
                  {account.accounting_category_name ? ` (${account.accounting_category_name})` : ""}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <TextField
            label="Statement Date"
            type="date"
            size="small"
            value={statementDate}
            InputLabelProps={{ shrink: true }}
            onChange={(event) => setStatementDate(event.target.value)}
            disabled={Boolean(reconciliation) && !isCompleted}
            sx={{ minWidth: 185 }}
          />

          <TextField
            label="Statement Ending Balance"
            size="small"
            value={statementEndingBalance}
            onChange={(event) => setStatementEndingBalance(event.target.value)}
            disabled={Boolean(reconciliation) && !isCompleted}
            sx={{ minWidth: 220 }}
            placeholder="0.00"
          />

          <Button
            variant="contained"
            disabled={Boolean(reconciliation) || loading || actioning}
            onClick={onStartReconciliation}
            startIcon={<CompareArrowsIcon />}
          >
            Start Reconciliation
          </Button>
        </Stack>
      </Paper>

      {loading ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
          <CircularProgress size={26} />
        </Box>
      ) : null}

      {reconciliation ? (
        <Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
            Working on Reconciliation #{reconciliation.id}
          </Typography>
          <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5} alignItems="stretch" sx={{ mb: 1.5 }}>
            <Paper sx={{ flex: 1, p: 1.25, minWidth: 0 }}>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                justifyContent="space-between"
                alignItems={{ xs: "flex-start", sm: "center" }}
                gap={1}
              >
                <Typography variant="subtitle1">Bank Statement Items</Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap">
                  <Chip
                    size="small"
                    label="All"
                    color={bankFilter === "all" ? "primary" : "default"}
                    onClick={() => setBankFilter("all")}
                    clickable
                  />
                  <Chip
                    size="small"
                    label="Deposits"
                    color={bankFilter === "deposits" ? "primary" : "default"}
                    onClick={() => setBankFilter("deposits")}
                    clickable
                  />
                  <Chip
                    size="small"
                    label="Withdrawals"
                    color={bankFilter === "withdrawals" ? "primary" : "default"}
                    onClick={() => setBankFilter("withdrawals")}
                    clickable
                  />
                </Stack>
              </Stack>
              <Divider sx={{ my: 1 }} />
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox" />
                    <TableCell>Date</TableCell>
                    <TableCell>Description</TableCell>
                    <TableCell align="right">Amount</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {visibleBankTransactions.map((transaction) => (
                    <TableRow key={transaction.id}>
                      <TableCell padding="checkbox">
                        <Checkbox
                          checked={selectedBankTransactionId === String(transaction.id)}
                          onChange={(event) =>
                            setSelectedBankTransactionId(
                              event.target.checked ? String(transaction.id) : "",
                            )
                          }
                          disabled={isCompleted}
                        />
                      </TableCell>
                      <TableCell>{formatDate(transaction.date)}</TableCell>
                      <TableCell>{transaction.description}</TableCell>
                      <TableCell align="right">{formatCurrency(transaction.amount)}</TableCell>
                    </TableRow>
                  ))}
                  {!visibleBankTransactions.length ? (
                    <TableRow>
                      <TableCell colSpan={4}>
                        <Typography variant="body2" sx={{ color: "text.secondary", py: 1.25 }}>
                          No unmatched bank transactions found.
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </Paper>

            <Paper sx={{ flex: 1, p: 1.25, minWidth: 0 }}>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                justifyContent="space-between"
                alignItems={{ xs: "flex-start", sm: "center" }}
                gap={1}
              >
                <Typography variant="subtitle1">Book Entries</Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap">
                  <Chip
                    size="small"
                    label="All"
                    color={bookFilter === "all" ? "primary" : "default"}
                    onClick={() => setBookFilter("all")}
                    clickable
                  />
                  <Chip
                    size="small"
                    label="Debits"
                    color={bookFilter === "debits" ? "primary" : "default"}
                    onClick={() => setBookFilter("debits")}
                    clickable
                  />
                  <Chip
                    size="small"
                    label="Credits"
                    color={bookFilter === "credits" ? "primary" : "default"}
                    onClick={() => setBookFilter("credits")}
                    clickable
                  />
                </Stack>
              </Stack>
              <Divider sx={{ my: 1 }} />
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox" />
                    <TableCell>Date</TableCell>
                    <TableCell>Memo</TableCell>
                    <TableCell align="right">Amount</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {visibleBookEntries.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell padding="checkbox">
                        <Checkbox
                          checked={selectedBookLineId === String(entry.id)}
                          onChange={(event) =>
                            setSelectedBookLineId(event.target.checked ? String(entry.id) : "")
                          }
                          disabled={isCompleted}
                        />
                      </TableCell>
                      <TableCell>{formatDate(entry.journal_entry_date || entry.date)}</TableCell>
                      <TableCell>{entry.description}</TableCell>
                      <TableCell align="right">{formatCurrency(getLineAmount(entry))}</TableCell>
                    </TableRow>
                  ))}
                  {!visibleBookEntries.length ? (
                    <TableRow>
                      <TableCell colSpan={4}>
                        <Typography variant="body2" sx={{ color: "text.secondary", py: 1.25 }}>
                          No unmatched book entries found.
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </Paper>
          </Stack>

          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 1.5 }}>
            <Button
              variant="contained"
              onClick={onMatch}
              disabled={
                actioning ||
                isCompleted ||
                !selectedBankTransactionId ||
                !selectedBookLineId
              }
            >
              Match
            </Button>
            <Button
              variant="outlined"
              onClick={onAutoMatch}
              disabled={actioning || isCompleted}
            >
              Auto-Match
            </Button>
            <Button
              variant="outlined"
              color="warning"
              onClick={onUnmatch}
              disabled={actioning || isCompleted || !selectedMatchIds.length}
            >
              Unmatch
            </Button>
          </Stack>

          <Paper sx={{ p: 1.5 }}>
            <Typography variant="subtitle1" sx={{ mb: 1 }}>
              Matched Items
            </Typography>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox" />
                  <TableCell>Bank Transaction</TableCell>
                  <TableCell>Journal Entry</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  <TableCell>Type</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {reconciliationMatches.map((match) => (
                  <TableRow key={match.id}>
                    <TableCell padding="checkbox">
                      <Checkbox
                        checked={selectedMatchIds.includes(String(match.id))}
                        onChange={(event) =>
                          setSelectedMatchIds((current) => {
                            const matchId = String(match.id);
                            if (event.target.checked) {
                              return Array.from(new Set([...current, matchId]));
                            }
                            return current.filter((value) => value !== matchId);
                          })
                        }
                        disabled={isCompleted}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {match.imported_transaction_detail?.description || "Unknown transaction"}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {match.journal_entry_line_detail?.memo || "Unknown journal entry"}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">{formatCurrency(getMatchRowAmount(match))}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={match.match_type || "manual"}
                        color={match.match_type === "auto" ? "info" : "default"}
                      />
                    </TableCell>
                  </TableRow>
                ))}
                {!reconciliationMatches.length ? (
                  <TableRow>
                    <TableCell colSpan={5}>
                      <Typography variant="body2" sx={{ color: "text.secondary", py: 1.25 }}>
                        No matches yet.
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </Paper>

          <Box sx={{ mt: 1.5 }}>
            <Paper
              sx={{
                p: 1.5,
                position: "sticky",
                bottom: 0,
                zIndex: 2,
                border: "1px solid rgba(255, 255, 255, 0.08)",
              }}
            >
              <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" spacing={1.5}>
                <Stack direction="row" spacing={2} flexWrap="wrap">
                  <Typography variant="body2">
                    <strong>Statement Balance:</strong> {formatCurrency(statementBalance)}
                  </Typography>
                  <Typography variant="body2">
                    <strong>Cleared Balance:</strong> {formatCurrency(clearedBalance)}
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{ color: isBalanced ? "success.main" : "warning.main", fontWeight: 600 }}
                  >
                    <strong>Difference:</strong> {formatCurrency(difference)}
                  </Typography>
                </Stack>
                <Stack direction="row" spacing={1}>
                  {isBalanced ? (
                    <Chip
                      label="Balanced!"
                      color="success"
                      size="small"
                      sx={{ height: 32 }}
                    />
                  ) : null}
                  <Button
                    variant="contained"
                    onClick={onFinish}
                    disabled={actioning || isCompleted || !isBalanced}
                  >
                    Finish Reconciliation
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          </Box>
        </Box>
      ) : null}
    </Box>
  );
}

export default BankReconciliation;
