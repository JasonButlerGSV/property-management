import { useEffect, useState } from "react";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import {
  Alert,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { usePlaidLink } from "react-plaid-link";
import { useUser } from "../../services/userContext";
import {
  createPlaidLinkToken,
  createBankAccount,
  deleteBankAccount,
  exchangePlaidToken,
  extractList,
  getBankAccounts,
  syncBankAccount,
} from "../../services/api";
import EmptyState from "../../components/EmptyState";
import PageHeader from "../../components/PageHeader";

const accountTypeOptions = [
  { value: "checking", label: "Checking" },
  { value: "savings", label: "Savings" },
  { value: "credit_card", label: "Credit Card" },
  { value: "loan", label: "Loan" },
];

const initialForm = {
  name: "",
  institution_name: "",
  account_type: "checking",
  mask: "",
  current_balance: "0.00",
};

const formatCurrency = (value) => {
  const numeric = Number(value || 0);
  return Number.isFinite(numeric)
    ? numeric.toLocaleString(undefined, { style: "currency", currency: "USD" })
    : "$0.00";
};

const formatMask = (mask) => {
  const clean = String(mask || "").trim();
  return clean ? `****${clean}` : "----";
};

const formatDateTime = (value) => {
  if (!value) return "Never";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Never";
  return parsed.toLocaleString();
};

const getApiErrorMessage = (err, fallback) =>
  err?.response?.data?.message || err?.response?.data?.detail || fallback;

export default function BankAccounts() {
  const { role } = useUser();
  const canAccessBanking = role === "admin" || role === "accountant";
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncingId, setSyncingId] = useState(null);
  const [plaidToken, setPlaidToken] = useState("");
  const [plaidLoading, setPlaidLoading] = useState(false);
  const [shouldOpenPlaid, setShouldOpenPlaid] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(initialForm);

  const loadAccounts = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await getBankAccounts();
      setAccounts(extractList(response.data));
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to load bank accounts."));
    } finally {
      setLoading(false);
    }
  };

  const { open: openPlaid, ready: plaidReady } = usePlaidLink({
    token: plaidToken || null,
    onSuccess: async (publicToken, metadata) => {
      const institutionName = metadata?.institution?.name || "";
      setPlaidLoading(true);
      setError("");
      try {
        const response = await exchangePlaidToken(publicToken, institutionName);
        const accountsCreated = Number(
          response?.data?.accounts_created ?? response?.data?.accounts?.length ?? 0
        );
        const connectedInstitution =
          institutionName ||
          response?.data?.accounts?.[0]?.institution_name ||
          "Connected Bank";
        setMessage(`Connected ${accountsCreated} accounts from ${connectedInstitution}.`);
        await loadAccounts();
      } catch (err) {
        setError(getApiErrorMessage(err, "Unable to complete Plaid connection."));
      } finally {
        setPlaidLoading(false);
        setPlaidToken("");
        setShouldOpenPlaid(false);
      }
    },
    onExit: (plaidError) => {
      setPlaidLoading(false);
      setPlaidToken("");
      setShouldOpenPlaid(false);
      if (plaidError) {
        setError(
          plaidError.display_message ||
            plaidError.error_message ||
            "Plaid connection could not be completed."
        );
      }
    },
  });

  useEffect(() => {
    loadAccounts();
  }, []);

  useEffect(() => {
    if (!shouldOpenPlaid || !plaidReady) return;
    openPlaid();
    setShouldOpenPlaid(false);
    setPlaidLoading(false);
  }, [openPlaid, plaidReady, shouldOpenPlaid]);

  const onCreate = async () => {
    setSaving(true);
    setError("");
    try {
      await createBankAccount({
        ...form,
        current_balance: form.current_balance || "0.00",
      });
      setDialogOpen(false);
      setForm(initialForm);
      setMessage("Bank account added.");
      await loadAccounts();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to create bank account."));
    } finally {
      setSaving(false);
    }
  };

  const onConnectPlaid = async () => {
    setPlaidLoading(true);
    setError("");
    setMessage("");
    try {
      const response = await createPlaidLinkToken();
      const token = response?.data?.link_token;
      if (!token) {
        throw new Error("Missing Plaid link token.");
      }
      setPlaidToken(token);
      setShouldOpenPlaid(true);
    } catch (err) {
      setPlaidLoading(false);
      setShouldOpenPlaid(false);
      setError(getApiErrorMessage(err, "Unable to start Plaid connection."));
    }
  };

  const onSync = async (accountId) => {
    setSyncingId(accountId);
    setError("");
    setMessage("");
    try {
      const response = await syncBankAccount(accountId);
      const imported = Number(response?.data?.imported);
      const skippedDuplicates = Number(response?.data?.skipped_duplicates || 0);
      if (Number.isFinite(imported)) {
        setMessage(
          skippedDuplicates > 0
            ? `Imported ${imported} transactions (${skippedDuplicates} duplicates skipped).`
            : `Imported ${imported} transactions.`
        );
      } else {
        setMessage(response?.data?.message || "Sync requested.");
      }
      await loadAccounts();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to sync bank account."));
    } finally {
      setSyncingId(null);
    }
  };

  const onDelete = async (accountId) => {
    const confirmed = window.confirm("Delete this bank account?");
    if (!confirmed) return;
    try {
      await deleteBankAccount(accountId);
      setMessage("Bank account removed.");
      await loadAccounts();
    } catch (err) {
      setError(getApiErrorMessage(err, "Unable to delete bank account."));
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
        title="Bank Accounts"
        subtitle="Connect live bank accounts with Plaid or add accounts manually."
        actions={(
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" onClick={onConnectPlaid} disabled={plaidLoading}>
              {plaidLoading ? "Connecting..." : "Connect Bank (Plaid)"}
            </Button>
            <Button variant="contained" onClick={() => setDialogOpen(true)}>
              Add Bank Account
            </Button>
          </Stack>
        )}
      />

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {message ? <Alert severity="info" sx={{ mb: 2 }}>{message}</Alert> : null}

      {loading ? (
        <Paper sx={{ p: 3, display: "flex", justifyContent: "center" }}>
          <CircularProgress size={24} />
        </Paper>
      ) : null}

      {!loading ? (
        <Grid container spacing={1.5}>
          {accounts.map((account) => (
            <Grid item xs={12} md={6} lg={4} key={account.id}>
              <Card>
                <CardContent>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                    <Typography sx={{ fontWeight: 700, fontSize: 15 }}>
                      {account.institution_name || "Manual Bank"}
                    </Typography>
                    <Chip
                      size="small"
                      label={account.is_connected ? "Connected" : "Manual"}
                      color={account.is_connected ? "success" : "default"}
                    />
                  </Stack>
                  <Typography sx={{ fontSize: 14 }}>{account.name}</Typography>
                  <Typography sx={{ fontSize: 12, color: "text.secondary", mt: 0.75 }}>
                    {accountTypeOptions.find((opt) => opt.value === account.account_type)?.label || account.account_type}
                    {"  "}
                    {formatMask(account.mask)}
                  </Typography>
                  <Typography sx={{ mt: 1.25, fontWeight: 700 }}>
                    {formatCurrency(account.current_balance)}
                  </Typography>
                  <Typography sx={{ mt: 0.75, fontSize: 12, color: "text.secondary" }}>
                    Last synced: {formatDateTime(account.last_synced)}
                  </Typography>
                </CardContent>
                <CardActions>
                  <Button size="small" onClick={() => onSync(account.id)} disabled={syncingId === account.id}>
                    {syncingId === account.id ? "Syncing..." : "Sync"}
                  </Button>
                  <Button size="small" color="error" onClick={() => onDelete(account.id)}>
                    Remove
                  </Button>
                </CardActions>
              </Card>
            </Grid>
          ))}
          {!accounts.length ? (
            <Grid item xs={12}>
              <Paper sx={{ p: 1 }}>
                <EmptyState
                  icon={<AccountBalanceIcon />}
                  title="No bank accounts connected"
                  description="Connect your bank account to automatically import and categorize transactions."
                  actionLabel="Connect Bank"
                  onAction={onConnectPlaid}
                  secondaryActionLabel="Add Bank Account"
                  onSecondaryAction={() => setDialogOpen(true)}
                  minHeight={220}
                />
              </Paper>
            </Grid>
          ) : null}
        </Grid>
      ) : null}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Add Bank Account</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.5} sx={{ mt: 0.5 }}>
            <TextField
              label="Account Name"
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              fullWidth
            />
            <TextField
              label="Institution Name"
              value={form.institution_name}
              onChange={(event) => setForm((prev) => ({ ...prev, institution_name: event.target.value }))}
              fullWidth
            />
            <TextField
              select
              label="Account Type"
              value={form.account_type}
              onChange={(event) => setForm((prev) => ({ ...prev, account_type: event.target.value }))}
              fullWidth
            >
              {accountTypeOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Last 4 Digits"
              value={form.mask}
              inputProps={{ maxLength: 4 }}
              onChange={(event) =>
                setForm((prev) => ({
                  ...prev,
                  mask: event.target.value.replace(/[^\d]/g, ""),
                }))
              }
              fullWidth
            />
            <TextField
              label="Current Balance"
              value={form.current_balance}
              onChange={(event) => setForm((prev) => ({ ...prev, current_balance: event.target.value }))}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={onCreate} disabled={saving || !form.name.trim()}>
            {saving ? "Saving..." : "Save Account"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

