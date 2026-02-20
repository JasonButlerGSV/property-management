import {
  Alert,
  Box,
  Card,
  CardContent,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
  useTheme,
} from "@mui/material";
import NavigateBeforeIcon from "@mui/icons-material/NavigateBefore";
import NavigateNextIcon from "@mui/icons-material/NavigateNext";
import { CheckCircle, FileDownload, ReceiptLong } from "@mui/icons-material";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import CreditCardIcon from "@mui/icons-material/CreditCard";
import { Elements, CardElement, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate as Redirect } from "react-router-dom";
import {
  cancelAutoPay,
  confirmAutoPay,
  confirmStripePayment,
  createPaymentIntent,
  downloadPaymentReceipt,
  getAutoPayStatus,
  getMyLease,
  getMyPayments,
  setupAutoPay,
} from "../services/api";
import { useUser } from "../services/userContext";

const stripePublishableKey = process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY || "";
const stripePromise = stripePublishableKey
  ? loadStripe(stripePublishableKey)
  : Promise.resolve(null);
const BILLING_DAYS = Array.from({ length: 28 }, (_, i) => i + 1);
const PAGE_SIZE = 10;

const cardElementOptions = {
  hidePostalCode: true,
  style: {
    base: {
      fontSize: "16px",
      color: "#e5e7eb",
      iconColor: "#94a3b8",
      "::placeholder": {
        color: "#94a3b8",
      },
    },
    invalid: {
      color: "#f87171",
      iconColor: "#f87171",
    },
  },
};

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

const normalize = (value) => String(value || "").toLowerCase();

const paymentStatusMeta = (status) => {
  const normalized = normalize(status);
  if (normalized === "completed") {
    return { label: "Completed", color: "success" };
  }
  if (normalized === "pending" || normalized === "processing") {
    return { label: "Pending", color: "warning" };
  }
  if (normalized === "failed") {
    return { label: "Failed", color: "error" };
  }
  return { label: "Unknown", color: "default" };
};

function toOrdinal(day) {
  const number = Number(day || 1);
  const lastTwo = number % 100;
  if (lastTwo >= 11 && lastTwo <= 13) {
    return `${number}th`;
  }
  const suffixes = ["th", "st", "nd", "rd"];
  return `${number}${suffixes[Math.min(number % 10, 3) || 0]}`;
}

function PaymentElementCheckoutForm({
  leaseId,
  processing,
  setProcessing,
  onSucceeded,
  onProcessingState,
  onFailed,
}) {
  const stripe = useStripe();
  const elements = useElements();

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!stripe || !elements || processing) {
      return;
    }
    setProcessing(true);
    onFailed("");
    try {
      const result = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
      });
      if (result.error) {
        throw new Error(result.error.message || "Payment confirmation failed.");
      }

      const intent = result.paymentIntent;
      if (!intent) {
        throw new Error("Payment could not be confirmed.");
      }

      if (intent.status === "succeeded") {
        await confirmStripePayment({
          lease_id: leaseId,
          payment_intent_id: intent.id,
        });
        onSucceeded();
        return;
      }

      if (intent.status === "processing") {
        onProcessingState();
        return;
      }

      throw new Error(`Payment is in "${intent.status}" status.`);
    } catch (submitError) {
      onFailed(submitError.message || "Unable to process payment.");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <Paper
        variant="outlined"
        sx={{
          p: 2,
          borderRadius: 2,
          borderColor: "divider",
          mb: 1.5,
          bgcolor: "background.paper",
        }}
      >
        <PaymentElement />
      </Paper>
      <Button type="submit" variant="contained" disabled={processing} size="large">
        {processing ? <CircularProgress size={20} sx={{ mr: 1 }} /> : null}
        Confirm Payment
      </Button>
    </form>
  );
}

function OneTimePaymentTab({ lease, organization, onPaymentSuccess }) {
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [processing, setProcessing] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);
  const [paymentMethodType, setPaymentMethodType] = useState("card");
  const [paymentSession, setPaymentSession] = useState({
    client_secret: "",
    payment_intent_id: "",
  });
  const [breakdown, setBreakdown] = useState({
    amount: 0,
    convenience_fee: 0,
    total: 0,
    fee_note: null,
    payment_method_type: "card",
  });

  const rentAmount = Number(lease?.monthly_rent || 0);
  const convenienceFeePct = Number(organization?.convenience_fee_percentage || 0);
  const shouldShowMethodFeeEstimate = convenienceFeePct > 0;
  const cardEstimatedFee = Math.max(0, rentAmount * 0.029 + 0.3);
  const achEstimatedFee = Math.max(0, Math.min(rentAmount * 0.008, 5));

  useEffect(() => {
    if (!lease?.id) {
      return;
    }
    let mounted = true;
    const startPaymentSession = async () => {
      setLoadingSession(true);
      setError("");
      setSuccess("");
      try {
        const intentResponse = await createPaymentIntent(lease.id, paymentMethodType);
        if (!mounted) {
          return;
        }
        const payload = intentResponse.data || {};
        if (!payload.client_secret || !payload.payment_intent_id) {
          throw new Error("Unable to initialize the payment session.");
        }
        setPaymentSession({
          client_secret: payload.client_secret,
          payment_intent_id: payload.payment_intent_id,
        });
        setBreakdown({
          amount: Number(payload.amount || rentAmount || 0),
          convenience_fee: Number(payload.convenience_fee || 0),
          total: Number(payload.total || 0),
          fee_note: payload.fee_note || null,
          payment_method_type: payload.payment_method_type || paymentMethodType,
        });
      } catch (intentError) {
        if (!mounted) {
          return;
        }
        setPaymentSession({ client_secret: "", payment_intent_id: "" });
        setError(intentError.message || "Unable to initialize payment.");
      } finally {
        if (mounted) {
          setLoadingSession(false);
        }
      }
    };

    startPaymentSession();
    return () => {
      mounted = false;
    };
  }, [lease?.id, paymentMethodType, rentAmount]);

  const totalAmount = Number(
    breakdown?.total ||
      (rentAmount + Number(breakdown?.convenience_fee || 0))
  );
  const selectedCard = paymentMethodType === "card";

  const elementOptions = useMemo(
    () => ({
      clientSecret: paymentSession.client_secret,
      appearance: { theme: "stripe" },
    }),
    [paymentSession.client_secret]
  );

  const optionCardSx = (isSelected) => ({
    p: 1.4,
    borderRadius: 2,
    border: "1px solid",
    borderColor: isSelected ? "primary.main" : "divider",
    bgcolor: isSelected ? "action.selected" : "background.paper",
    cursor: "pointer",
  });

  if (!lease || lease.has_lease === false) {
    return <Alert severity="info">You need an active lease to make a payment.</Alert>;
  }

  const convenienceFee = Number(breakdown?.convenience_fee || 0);

  return (
    <Card sx={{ mt: 2, borderRadius: 2 }}>
      <CardContent sx={{ p: 2.5 }}>
        <Typography sx={{ fontWeight: 700, mb: 1.5 }}>One-Time Payment</Typography>
        <Typography color="text.secondary" sx={{ mb: 1 }}>
          Choose your payment method, then confirm payment details.
        </Typography>

        <Grid container spacing={1.2} sx={{ mb: 1.5 }}>
          <Grid size={12} md={6}>
            <Paper sx={optionCardSx(selectedCard)} onClick={() => setPaymentMethodType("card")}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                <CreditCardIcon color={selectedCard ? "primary" : "action"} />
                <Typography sx={{ fontWeight: 700 }}>Credit/Debit Card</Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary">
                2.9% + $0.30 processing fee
              </Typography>
              {shouldShowMethodFeeEstimate ? (
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  Estimated fee: {formatCurrency(cardEstimatedFee)}
                </Typography>
              ) : null}
            </Paper>
          </Grid>
          <Grid size={12} md={6}>
            <Paper sx={optionCardSx(!selectedCard)} onClick={() => setPaymentMethodType("us_bank_account")}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                <AccountBalanceIcon color={!selectedCard ? "primary" : "action"} />
                <Typography sx={{ fontWeight: 700 }}>Bank Account (ACH)</Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary">
                Lower fees - 0.8% capped at $5
              </Typography>
              {shouldShowMethodFeeEstimate ? (
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  Estimated fee: {formatCurrency(achEstimatedFee)}
                </Typography>
              ) : null}
            </Paper>
          </Grid>
        </Grid>

        <Typography sx={{ fontWeight: 700, mb: 0.5 }}>Monthly Amount</Typography>
        <Typography sx={{ mb: 0.5, color: "text.primary", fontSize: 24, fontWeight: 700 }}>
          {formatCurrency(rentAmount)}
        </Typography>
        {convenienceFee > 0 ? (
          <>
            <Typography sx={{ color: "text.secondary", fontSize: 12 }}>Convenience Fee</Typography>
            <Typography sx={{ mb: 1.5, fontWeight: 700 }}>{formatCurrency(convenienceFee)}</Typography>
          </>
        ) : null}
        <Divider sx={{ borderColor: "divider", opacity: 0.45, mb: 1 }} />
        <Typography sx={{ fontWeight: 700 }}>Total</Typography>
        <Typography sx={{ mb: 2, color: "text.primary", fontSize: 24, fontWeight: 700 }}>
          {formatCurrency(totalAmount)}
        </Typography>
        {breakdown.fee_note ? <Alert sx={{ mb: 1.2 }} severity="info">{breakdown.fee_note}</Alert> : null}

        {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}
        {success ? <Alert severity="success" sx={{ mb: 1.5 }}>{success}</Alert> : null}

        {loadingSession ? (
          <Box sx={{ py: 2 }}>
            <CircularProgress size={20} />
          </Box>
        ) : null}
        {!loadingSession && paymentSession.client_secret ? (
          <Elements
            key={`${paymentMethodType}-${paymentSession.client_secret}`}
            stripe={stripePromise}
            options={elementOptions}
          >
            <PaymentElementCheckoutForm
              leaseId={lease.id}
              processing={processing}
              setProcessing={setProcessing}
              onSucceeded={() => {
                setSuccess("Payment submitted and confirmed.");
                onPaymentSuccess?.();
              }}
              onProcessingState={() => {
                setSuccess("Payment is processing. It will appear in your payment history shortly.");
                onPaymentSuccess?.();
              }}
              onFailed={(message) => setError(message)}
            />
          </Elements>
        ) : null}
      </CardContent>
    </Card>
  );
}

function PaymentHistoryTab({ reloadKey }) {
  const [summary, setSummary] = useState({
    total_paid_ytd: "0.00",
    total_paid_all_time: "0.00",
    current_balance: "0.00",
    next_due_date: null,
    next_due_amount: "0.00",
  });
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [count, setCount] = useState(0);
  const [numPages, setNumPages] = useState(1);
  const [page, setPage] = useState(1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [message, setMessage] = useState("");
  const theme = useTheme();

  const years = useMemo(() => {
    const currentYear = new Date().getFullYear();
    return Array.from({ length: 6 }, (_, index) => currentYear - index);
  }, []);

  const handleDownloadReceipt = async (paymentId) => {
    try {
      const response = await downloadPaymentReceipt(paymentId);
      const blob = new Blob([response.data], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `payment_receipt_${paymentId}.pdf`;
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setMessage("Unable to download receipt.");
    }
  };

  const loadPayments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await getMyPayments({
        page,
        page_size: PAGE_SIZE,
        year,
      });
      const data = response.data || {};
      setResults(data.results || []);
      setSummary(
        data.summary || {
          total_paid_ytd: "0.00",
          total_paid_all_time: "0.00",
          current_balance: "0.00",
          next_due_date: null,
          next_due_amount: "0.00",
        }
      );
      setCount(data.count || 0);
      setNumPages(Math.max(1, data.num_pages || 1));
    } catch (listError) {
      setError("Unable to load payment history.");
      setResults([]);
      setCount(0);
      setNumPages(1);
      setSummary({
        total_paid_ytd: "0.00",
        total_paid_all_time: "0.00",
        current_balance: "0.00",
        next_due_date: null,
        next_due_amount: "0.00",
      });
    } finally {
      setLoading(false);
    }
  }, [page, year]);

  useEffect(() => {
    setPage(1);
  }, [year]);

  useEffect(() => {
    loadPayments();
  }, [loadPayments, reloadKey]);

  const currentBalance = Number(summary.current_balance || 0);
  const nextDue = summary.next_due_date ? formatDate(summary.next_due_date) : "TBD";

  return (
    <Box sx={{ mt: 2 }}>
      <Grid container spacing={2} sx={{ mb: 1.5 }}>
        <Grid size={12} sm={4}>
          <Card sx={{ borderRadius: 2, bgcolor: "background.paper" }}>
            <CardContent>
              <Typography color="text.secondary" sx={{ mb: 0.8 }}>
                Paid YTD
              </Typography>
              <Typography sx={{ fontWeight: 700, fontSize: 22 }}>
                {formatCurrency(summary.total_paid_ytd)}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={12} sm={4}>
          <Card sx={{ borderRadius: 2, bgcolor: "background.paper" }}>
            <CardContent>
              <Typography color="text.secondary" sx={{ mb: 0.8 }}>
                Current Balance
              </Typography>
              <Typography sx={{ fontWeight: 700, fontSize: 22 }}>
                {formatCurrency(summary.current_balance)}
              </Typography>
              {currentBalance <= 0 ? (
                <Chip
                  icon={<CheckCircle />}
                  label="Cleared"
                  color="success"
                  size="small"
                  sx={{ mt: 0.8 }}
                />
              ) : null}
            </CardContent>
          </Card>
        </Grid>
        <Grid size={12} sm={4}>
          <Card sx={{ borderRadius: 2, bgcolor: "background.paper" }}>
            <CardContent>
              <Typography color="text.secondary" sx={{ mb: 0.8 }}>
                Next Due
              </Typography>
              <Typography sx={{ fontWeight: 700, fontSize: 22 }}>{nextDue}</Typography>
              <Typography color="text.secondary" sx={{ mt: 0.8, fontSize: 14 }}>
                {formatCurrency(summary.next_due_amount)}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}
      {message ? <Alert severity="info" sx={{ mb: 1.5 }}>{message}</Alert> : null}

      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
        <Typography variant="h6">Payment History</Typography>
        <FormControl size="small" sx={{ minWidth: 140 }}>
          <InputLabel id="payment-year-label">Filter Year</InputLabel>
          <Select
            labelId="payment-year-label"
            value={year}
            label="Filter Year"
            onChange={(event) => setYear(Number(event.target.value))}
          >
            {years.map((yearOption) => (
              <MenuItem key={yearOption} value={yearOption}>
                {yearOption}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Box>

      <TableContainer component={Paper} sx={{ borderRadius: 2 }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: theme.palette.action.hover }}>
              <TableCell>Date</TableCell>
              <TableCell>Amount</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Description</TableCell>
              <TableCell>Method</TableCell>
              <TableCell align="right">Receipt</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 5 }}>
                  <CircularProgress size={24} />
                </TableCell>
              </TableRow>
            ) : null}
            {!loading && results.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} align="center" sx={{ py: 5 }}>
                  <Typography color="text.secondary">No payments found.</Typography>
                </TableCell>
              </TableRow>
            ) : null}
            {!loading &&
              results.map((payment) => {
                const status = paymentStatusMeta(payment.status);
                return (
                  <TableRow
                    key={payment.id}
                    sx={{
                      backgroundColor: payment.id % 2 === 0 ? "transparent" : "action.hover",
                    }}
                  >
                    <TableCell>{formatDate(payment.date)}</TableCell>
                    <TableCell>{formatCurrency(payment.amount)}</TableCell>
                    <TableCell>
                      <Chip size="small" label={status.label} color={status.color} />
                    </TableCell>
                    <TableCell sx={{ maxWidth: 280 }}>
                      <Typography variant="body2">{payment.description || "-"}</Typography>
                    </TableCell>
                    <TableCell>{payment.payment_method || "-"}</TableCell>
                    <TableCell align="right">
                      <Stack direction="row" justifyContent="flex-end" spacing={1}>
                        <IconButton
                          size="small"
                          color="primary"
                          onClick={() => handleDownloadReceipt(payment.id)}
                          title="Download Receipt"
                        >
                          <FileDownload />
                        </IconButton>
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
          </TableBody>
        </Table>
      </TableContainer>

      <Box
        sx={{
          mt: 1.5,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Typography color="text.secondary" variant="body2">
          Showing {count ? (page - 1) * PAGE_SIZE + 1 : 0} �
          {Math.min(page * PAGE_SIZE, count)} of {count}
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          <IconButton
            size="small"
            onClick={() => setPage((previous) => Math.max(previous - 1, 1))}
            disabled={page <= 1}
          >
            <NavigateBeforeIcon />
          </IconButton>
          <Typography>{page} / {numPages}</Typography>
          <IconButton
            size="small"
            onClick={() => setPage((previous) => Math.min(previous + 1, numPages))}
            disabled={page >= numPages}
          >
            <NavigateNextIcon />
          </IconButton>
        </Stack>
      </Box>
    </Box>
  );
}

function AutoPayTab({ lease }) {
  const stripe = useStripe();
  const elements = useElements();
  const [autopayData, setAutopayData] = useState(null);
  const [autoPayHistory, setAutoPayHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [enrollDay, setEnrollDay] = useState(1);
  const [setupLoading, setSetupLoading] = useState(false);
  const [updateMethodLoading, setUpdateMethodLoading] = useState(false);
  const [updatingMethod, setUpdatingMethod] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const hasActiveLease = Boolean(lease && lease.has_lease);
  const isEnrolled = Boolean(autopayData?.enrolled);
  const amount = autopayData?.monthly_amount ?? lease?.monthly_rent ?? 0;
  const brand = String(autopayData?.brand || autopayData?.payment_method_brand || "").toUpperCase();
  const cardLast4 = String(autopayData?.last4 || autopayData?.payment_method_last4 || "");
  const methodLabel =
    cardLast4
      ? `${brand || "Card"} ending in ${cardLast4}`
      : "-";

  const loadAutoPayHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const response = await getMyPayments({ page_size: 25 });
      const rows = Array.isArray(response?.data?.results) ? response.data.results : [];
      const autoPayRows = rows
        .filter((row) => String(row?.payment_method || "").toLowerCase().includes("auto-pay"))
        .slice(0, 5);
      setAutoPayHistory(autoPayRows);
    } catch (_historyError) {
      setAutoPayHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const response = await getAutoPayStatus();
      const payload = response.data || {};
      setAutopayData(payload);
      const day = Number(payload?.auto_pay_day || payload?.billing_day || 1);
      if (!isNaN(day) && day >= 1 && day <= 28) {
        setEnrollDay(day);
      }
      if (payload?.enrolled) {
        await loadAutoPayHistory();
      } else {
        setAutoPayHistory([]);
      }
    } catch (loadError) {
      if (loadError?.response?.status === 404 || normalize(loadError?.response?.status) === "404") {
        setAutopayData(null);
      } else {
        setError("Unable to load auto-pay status.");
      }
    } finally {
      setLoading(false);
    }
  }, [loadAutoPayHistory]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const runSetupAndConfirm = async ({ day, setLoadingState, successMessage }) => {
    if (!hasActiveLease) {
      return;
    }
    if (!stripe || !elements) {
      setError("Stripe is not initialized. Refresh and try again.");
      return;
    }

    const card = elements.getElement(CardElement);
    if (!card) {
      setError("Card details are required.");
      return;
    }

    setLoadingState(true);
    setError("");
    setMessage("");
    try {
      const setupResponse = await setupAutoPay();
      const clientSecret = setupResponse.data?.client_secret;
      if (!clientSecret) {
        throw new Error("Stripe setup session could not be started.");
      }

      const setupResult = await stripe.confirmCardSetup(clientSecret, {
        payment_method: {
          card,
        },
      });

      if (setupResult.error) {
        throw new Error(setupResult.error.message || "Setup failed.");
      }

      const paymentMethodId = setupResult.setupIntent?.payment_method?.id
        || setupResult.setupIntent?.payment_method;
      if (!paymentMethodId) {
        throw new Error("Card was not attached. Please try again.");
      }

      await confirmAutoPay({
        payment_method_id: paymentMethodId,
        auto_pay_day: Number(day),
      });
      await loadStatus();
      setUpdatingMethod(false);
      setMessage(successMessage);
    } catch (enrollError) {
      setError(enrollError.message || "Unable to enable auto-pay.");
    } finally {
      setLoadingState(false);
    }
  };

  const handleSetupAutoPay = async (event) => {
    event.preventDefault();
    if (setupLoading) {
      return;
    }
    await runSetupAndConfirm({
      day: enrollDay,
      setLoadingState: setSetupLoading,
      successMessage: "Auto-pay has been enabled.",
    });
  };

  const handleUpdatePaymentMethod = async () => {
    if (updateMethodLoading) {
      return;
    }
    await runSetupAndConfirm({
      day: Number(autopayData?.auto_pay_day || 1),
      setLoadingState: setUpdateMethodLoading,
      successMessage: "Payment method updated.",
    });
  };

  const handleCancel = async () => {
    setCancelOpen(false);
    setCancelLoading(true);
    setError("");
    try {
      await cancelAutoPay();
      await loadStatus();
      setUpdatingMethod(false);
      setMessage("Auto-pay has been canceled.");
    } catch (cancelError) {
      setError(cancelError.message || "Unable to cancel auto-pay.");
    } finally {
      setCancelLoading(false);
    }
  };

  if (!hasActiveLease) {
    return <Alert severity="info">You need an active lease to configure auto-pay.</Alert>;
  }

  return (
    <Box sx={{ mt: 2 }}>
      {loading ? <CircularProgress size={24} /> : null}
      {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}
      {message ? <Alert severity="success" sx={{ mb: 1.5 }}>{message}</Alert> : null}

      {!isEnrolled ? (
        <Card
          sx={{
            borderRadius: 2,
            border: "1px solid",
            borderColor: "success.main",
            bgcolor: "background.paper",
          }}
        >
          <CardContent>
            <Typography sx={{ fontWeight: 700, mb: 1 }}>Set Up Auto-Pay</Typography>
            <Typography color="text.secondary" sx={{ mb: 1.5 }}>
              Never miss a rent payment. Your card will be charged automatically on the 1st of each month.
            </Typography>

            <Grid container spacing={2}>
              <Grid size={12}>
                <Typography color="text.secondary" sx={{ mb: 0.5 }}>
                  Monthly amount
                </Typography>
                <Typography sx={{ fontWeight: 700, fontSize: 22 }}>
                  {formatCurrency(amount)} / month
                </Typography>
              </Grid>
              <Grid size={12} sm={5}>
                <FormControl fullWidth size="small">
                  <InputLabel id="billing-day-label">Auto-Pay Day</InputLabel>
                  <Select
                    labelId="billing-day-label"
                    value={enrollDay}
                    label="Auto-Pay Day"
                    onChange={(event) => setEnrollDay(Number(event.target.value))}
                  >
                    {BILLING_DAYS.map((day) => (
                      <MenuItem key={day} value={day}>
                        {toOrdinal(day)} of each month
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>

            <Paper
              variant="outlined"
              sx={{
                p: 2,
                mt: 2,
                mb: 2,
                borderRadius: 2,
                borderColor: "divider",
              }}
            >
              <Typography sx={{ mb: 1, color: "text.secondary" }}>
                Card Details
              </Typography>
              <CardElement options={cardElementOptions} />
            </Paper>

            <Button
              variant="contained"
              startIcon={setupLoading ? <CircularProgress size={16} /> : <ReceiptLong />}
              onClick={handleSetupAutoPay}
              disabled={setupLoading || loading}
            >
              Enroll in Auto-Pay
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card
          sx={{
            borderRadius: 2,
            border: "2px solid",
            borderColor: "success.main",
            bgcolor: "background.paper",
          }}
        >
          <CardContent>
            <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
              <CheckCircle color="success" />
              <Typography sx={{ fontWeight: 700 }}>Auto-Pay Active</Typography>
            </Stack>
            <Typography sx={{ color: "text.secondary", mb: 1 }}>
              Your card will be charged on day {autopayData?.auto_pay_day || 1} of each month.
            </Typography>
            <Divider sx={{ mb: 1.5 }} />
            <Grid container spacing={2}>
              <Grid size={12} sm={6}>
                <Typography color="text.secondary">Card on file</Typography>
                <Typography sx={{ fontWeight: 600 }}>{methodLabel}</Typography>
              </Grid>
              <Grid size={12} sm={6}>
                <Typography color="text.secondary">Monthly amount</Typography>
                <Typography sx={{ fontWeight: 700 }}>{formatCurrency(amount)} / month</Typography>
              </Grid>
              <Grid size={12} sm={6}>
                <Typography color="text.secondary">Next charge</Typography>
                <Typography>
                  {formatDate(autopayData?.next_charge_date)} - {formatCurrency(amount)}
                </Typography>
              </Grid>
            </Grid>

            <Box sx={{ mt: 2 }}>
              <Typography sx={{ fontWeight: 600, mb: 1 }}>Auto-Pay History</Typography>
              {historyLoading ? (
                <CircularProgress size={18} />
              ) : autoPayHistory.length ? (
                <Stack spacing={1}>
                  {autoPayHistory.map((payment) => (
                    <Box
                      key={payment.id}
                      sx={{
                        p: 1.25,
                        borderRadius: 1.5,
                        border: "1px solid",
                        borderColor: "divider",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <Typography variant="body2">{formatDate(payment.date)}</Typography>
                      <Typography variant="body2" sx={{ color: "text.secondary" }}>
                        {payment.payment_method}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {formatCurrency(payment.amount)}
                      </Typography>
                    </Box>
                  ))}
                </Stack>
              ) : (
                <Typography color="text.secondary" variant="body2">
                  No auto-pay transactions yet.
                </Typography>
              )}
            </Box>

            {updatingMethod ? (
              <Paper
                variant="outlined"
                sx={{
                  p: 2,
                  mt: 2,
                  borderRadius: 2,
                  borderColor: "divider",
                }}
              >
                <Typography sx={{ mb: 1, color: "text.secondary" }}>
                  Enter New Card
                </Typography>
                <CardElement options={cardElementOptions} />
                <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
                  <Button
                    variant="contained"
                    onClick={handleUpdatePaymentMethod}
                    disabled={updateMethodLoading}
                  >
                    {updateMethodLoading ? <CircularProgress size={16} /> : "Save New Card"}
                  </Button>
                  <Button
                    variant="text"
                    onClick={() => setUpdatingMethod(false)}
                    disabled={updateMethodLoading}
                  >
                    Cancel
                  </Button>
                </Stack>
              </Paper>
            ) : null}

            <Box sx={{ mt: 2, display: "flex", gap: 1.5, flexWrap: "wrap" }}>
              <Button variant="outlined" onClick={() => setUpdatingMethod(true)}>
                Update Payment Method
              </Button>
              <Button
                color="error"
                variant="outlined"
                onClick={() => setCancelOpen(true)}
                disabled={cancelLoading}
              >
                {cancelLoading ? <CircularProgress size={16} /> : "Cancel Auto-Pay"}
              </Button>
            </Box>
          </CardContent>
        </Card>
      )}

      <Dialog open={cancelOpen} onClose={() => setCancelOpen(false)}>
        <DialogTitle>Cancel Auto-Pay?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            This will stop automatic monthly charges. You can re-enable auto-pay later.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCancelOpen(false)}>Keep Auto-Pay</Button>
          <Button color="error" onClick={handleCancel} variant="contained">
            Cancel Auto-Pay
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

function PayRent() {
  const { role, loading, organization } = useUser();
  const [activeTab, setActiveTab] = useState(0);
  const [lease, setLease] = useState(null);
  const [leaseLoading, setLeaseLoading] = useState(true);
  const [leaseError, setLeaseError] = useState("");
  const [historyRefresh, setHistoryRefresh] = useState(0);

  useEffect(() => {
    let mounted = true;
    const loadLease = async () => {
      setLeaseLoading(true);
      setLeaseError("");
      try {
        const response = await getMyLease();
        if (!mounted) {
          return;
        }
        setLease(response.data || null);
      } catch (error) {
        if (!mounted) {
          return;
        }
        setLeaseError("Unable to load lease information.");
      } finally {
        if (mounted) {
          setLeaseLoading(false);
        }
      }
    };

    loadLease();

    return () => {
      mounted = false;
    };
  }, []);

  const handlePaymentCompleted = () => {
    setHistoryRefresh((previous) => previous + 1);
  };

  const noStripeKey = !stripePublishableKey;

  if (!loading && role !== "tenant") {
    return <Redirect to="/dashboard" replace />;
  }

  return (
    <Box>
      <Typography sx={{ fontSize: 24, fontWeight: 700, color: "text.primary", mb: 0.5 }}>
        Pay Rent
      </Typography>
      <Typography sx={{ color: "text.secondary", mb: 1.5 }}>
        Pay today, review payment history, and manage auto-pay.
      </Typography>

      {leaseLoading ? <CircularProgress size={24} /> : null}
      {leaseError ? <Alert severity="error" sx={{ mb: 1.5 }}>{leaseError}</Alert> : null}
      {noStripeKey ? (
        <Alert severity="warning" sx={{ mb: 1.5 }}>
          Set REACT_APP_STRIPE_PUBLISHABLE_KEY in your frontend environment for online payments.
        </Alert>
      ) : null}

      <Paper sx={{ borderRadius: 2, border: "1px solid", borderColor: "divider" }}>
        <Tabs
          value={activeTab}
          onChange={(_, next) => setActiveTab(next)}
          sx={{ borderBottom: "1px solid", borderColor: "divider", px: 1 }}
        >
          <Tab label="Make Payment" />
          <Tab label="Payment History" />
          <Tab label="Auto-Pay" />
        </Tabs>

        {activeTab === 0 ? (
          <Box sx={{ p: 2 }}>
            <OneTimePaymentTab
              lease={lease}
              organization={organization}
              onPaymentSuccess={handlePaymentCompleted}
            />
          </Box>
        ) : null}
        {activeTab === 1 ? (
          <Box sx={{ p: 2 }}>
            <PaymentHistoryTab reloadKey={`${lease?.id || "none"}-${historyRefresh}`} />
          </Box>
        ) : null}
        {activeTab === 2 ? (
          <Box sx={{ p: 2 }}>
            <Elements stripe={stripePromise}>
              <AutoPayTab lease={lease} />
            </Elements>
          </Box>
        ) : null}
      </Paper>
    </Box>
  );
}

export default PayRent;
