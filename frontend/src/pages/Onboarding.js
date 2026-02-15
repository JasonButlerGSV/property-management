import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  Paper,
  Radio,
  RadioGroup,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography,
} from "@mui/material";
import FormControlLabel from "@mui/material/FormControlLabel";
import { Elements, CardElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { useUser } from "../services/userContext";
import {
  stripeConnectCreate,
  stripeConnectStatus,
  stripeCustomerPaymentMethod,
  stripeCustomerSavePaymentMethod,
  stripeCustomerSetupIntent,
  stripeFeeSettings,
  updateFeeSettings,
} from "../services/api";

const stripePublishableKey = process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY || "";
const stripePromise = stripePublishableKey
  ? loadStripe(stripePublishableKey)
  : Promise.resolve(null);

const steps = [
  "Connect your bank account",
  "Add a payment method",
  "Payment fee settings",
];

function PaymentMethodStep({ onSaved, onError }) {
  const stripe = useStripe();
  const elements = useElements();
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSaving || !stripe || !elements) {
      return;
    }

    const card = elements.getElement(CardElement);
    if (!card) {
      onError("Card details are required.");
      return;
    }

    try {
      setIsSaving(true);
      const setupResponse = await stripeCustomerSetupIntent();
      const clientSecret = setupResponse.data?.client_secret;
      if (!clientSecret) {
        throw new Error("Unable to initialize payment setup.");
      }

      const setupResult = await stripe.confirmCardSetup(clientSecret, {
        payment_method: { card },
      });
      if (setupResult.error) {
        throw new Error(setupResult.error.message || "Card setup failed.");
      }

      const paymentMethodId = setupResult.setupIntent?.payment_method?.id
        || setupResult.setupIntent?.payment_method;
      if (!paymentMethodId) {
        throw new Error("Card was not attached. Please try again.");
      }

      const saveResponse = await stripeCustomerSavePaymentMethod({
        payment_method_id: paymentMethodId,
      });
      onSaved(saveResponse.data || null);
    } catch (stepError) {
      onError(stepError.message || "Unable to save payment method.");
    } finally {
      setIsSaving(false);
    }
  };

  if (!stripePublishableKey) {
    return (
      <Alert severity="warning">
        Set REACT_APP_STRIPE_PUBLISHABLE_KEY to enable card setup.
      </Alert>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <Card variant="outlined" sx={{ mb: 1.4 }}>
        <CardContent>
          <CardElement />
        </CardContent>
      </Card>
      <Button
        type="submit"
        variant="contained"
        disabled={isSaving || !stripe}
      >
        {isSaving ? <CircularProgress size={18} /> : "Save Payment Method"}
      </Button>
    </form>
  );
}

function currencyInput(value) {
  const numeric = Number(value || 0);
  if (Number.isNaN(numeric)) {
    return "";
  }
  return String(numeric);
}

function Onboarding() {
  const navigate = useNavigate();
  const { organization, refreshUser } = useUser();
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [checkingConnect, setCheckingConnect] = useState(false);
  const [connectConnected, setConnectConnected] = useState(false);
  const [connectComplete, setConnectComplete] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState(null);
  const [fees, setFees] = useState({
    absorb_payment_fees: true,
    convenience_fee_percentage: "2.90",
    convenience_fee_flat: "0.30",
    screening_fee_amount: "35.00",
    onboarding_completed: false,
  });

  useEffect(() => {
    let active = true;

    const loadState = async () => {
      if (!active) {
        return;
      }

      setLoading(true);
      setError("");
      setSuccess("");

      try {
        const [connectResponse, paymentResponse, feeResponse] = await Promise.all([
          stripeConnectStatus(),
          stripeCustomerPaymentMethod(),
          stripeFeeSettings(),
        ]);

        if (!active) {
          return;
        }

        const isConnected = Boolean(connectResponse.data?.connected);
        setConnectConnected(isConnected);
        setConnectComplete(isConnected || Boolean(connectResponse.data?.details_submitted));

        const paymentPayload = paymentResponse.data?.payment_method || null;
        setPaymentMethod(paymentPayload);

        const feePayload = feeResponse.data || {};
        setFees({
          absorb_payment_fees: Boolean(feePayload.absorb_payment_fees),
          convenience_fee_percentage: currencyInput(feePayload.convenience_fee_percentage),
          convenience_fee_flat: currencyInput(feePayload.convenience_fee_flat),
          screening_fee_amount: currencyInput(feePayload.screening_fee_amount),
          onboarding_completed: Boolean(feePayload.onboarding_completed),
        });

        if (!isConnected) {
          setStep(0);
        } else if (!paymentPayload) {
          setStep(1);
        } else if (!feePayload.onboarding_completed) {
          setStep(2);
        } else {
          setStep(2);
        }
      } catch (loadError) {
        if (!active) {
          return;
        }
        setError(
          loadError?.response?.data?.detail ||
            "Unable to load onboarding status."
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadState();

    return () => {
      active = false;
    };
  }, []);

  const refreshOnboarding = async () => {
    try {
      const [connectResponse, paymentResponse, feeResponse] = await Promise.all([
        stripeConnectStatus(),
        stripeCustomerPaymentMethod(),
        stripeFeeSettings(),
      ]);
      const isConnected = Boolean(connectResponse.data?.connected);
      setConnectConnected(isConnected);
      setConnectComplete(isConnected || Boolean(connectResponse.data?.details_submitted));
      setPaymentMethod(paymentResponse.data?.payment_method || null);
      const payload = feeResponse.data || {};
      setFees((current) => ({
        ...current,
        absorb_payment_fees: Boolean(payload.absorb_payment_fees),
        convenience_fee_percentage: currencyInput(payload.convenience_fee_percentage),
        convenience_fee_flat: currencyInput(payload.convenience_fee_flat),
        screening_fee_amount: currencyInput(payload.screening_fee_amount),
        onboarding_completed: Boolean(payload.onboarding_completed),
      }));
      if (!isConnected) {
        setStep(0);
      } else if (!paymentResponse.data?.payment_method) {
        setStep(1);
      } else {
        setStep(2);
      }
      return isConnected;
    } catch {
      return false;
    }
  };

  const handleConnectAccount = async () => {
    try {
      setCheckingConnect(true);
      setError("");
      setSuccess("");
      const response = await stripeConnectCreate();
      const url = response.data?.url;
      if (!url) {
        throw new Error("Unable to start Stripe onboarding.");
      }
      window.open(url, "_blank", "noopener,noreferrer");
      setSuccess("Opened Stripe onboarding in a new tab.");
    } catch (connectError) {
      setError(connectError.message || "Unable to start Stripe onboarding.");
    } finally {
      setCheckingConnect(false);
    }
  };

  const handleRefreshConnectStatus = async () => {
    try {
      setCheckingConnect(true);
      await refreshOnboarding();
      setSuccess("Stripe onboarding status refreshed.");
    } catch {
      setError("Unable to refresh Stripe onboarding status.");
    } finally {
      setCheckingConnect(false);
    }
  };

  const handlePaymentSaved = async (savedMethod) => {
    setPaymentMethod(savedMethod);
    setStep(2);
    await refreshOnboarding();
    setSuccess("Card saved. You can continue to payment fee settings.");
  };

  const handleFeesChange = (field, rawValue) => {
    setFees((current) => ({ ...current, [field]: rawValue }));
  };

  const handleSaveFeesAndFinish = async () => {
    try {
      setError("");
      setSuccess("");
      const payload = {
        absorb_payment_fees: fees.absorb_payment_fees,
        convenience_fee_percentage: Number(fees.convenience_fee_percentage),
        convenience_fee_flat: Number(fees.convenience_fee_flat),
        screening_fee_amount: Number(fees.screening_fee_amount),
        onboarding_completed: true,
      };
      await updateFeeSettings(payload);
      await refreshUser?.();
      navigate("/dashboard", { replace: true });
    } catch (feeError) {
      setError(feeError?.response?.data?.detail || "Unable to save fee settings.");
    }
  };

  const handleSkip = async () => {
    try {
      await updateFeeSettings({ onboarding_completed: true });
      await refreshUser?.();
      navigate("/dashboard", { replace: true });
    } catch (skipError) {
      setError(skipError?.response?.data?.detail || "Unable to skip onboarding right now.");
    }
  };

  return (
    <Box>
      <Typography variant="h5" sx={{ mb: 1, fontWeight: 700 }}>
        Onboarding
      </Typography>
      <Typography sx={{ mb: 1.6, color: "text.secondary" }}>
        Set up payment collection and fee settings for your workspace.
      </Typography>

      {error ? (
        <Alert severity="error" sx={{ mb: 1.5 }}>
          {error}
        </Alert>
      ) : null}
      {success ? (
        <Alert severity="success" sx={{ mb: 1.5 }}>
          {success}
        </Alert>
      ) : null}

      <Paper sx={{ p: 2 }}>
        <Stepper activeStep={step} sx={{ mb: 1.5 }}>
          {steps.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {loading ? (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <CircularProgress size={18} />
            <Typography>Loading onboarding data...</Typography>
          </Box>
        ) : null}

        {!loading && step === 0 ? (
          <Box>
            <Typography sx={{ fontWeight: 600, mb: 1 }}>
              Step 1 of 3: Connect Your Bank Account
            </Typography>
            <Typography sx={{ color: "text.secondary", mb: 1.5 }}>
              To receive rent payments from tenants, connect your bank account through Stripe.
            </Typography>
            <Typography sx={{ color: "text.secondary", mb: 1.5 }}>
              This is a secure process handled entirely by Stripe — we never see your bank details.
            </Typography>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              <Button variant="contained" onClick={handleConnectAccount} disabled={checkingConnect}>
                {checkingConnect ? <CircularProgress size={18} /> : "Connect with Stripe"}
              </Button>
              <Button
                variant="outlined"
                onClick={handleRefreshConnectStatus}
                disabled={checkingConnect}
              >
                {checkingConnect ? "Checking..." : "I&apos;ve completed setup — check status"}
              </Button>
              <Button variant="text" onClick={handleSkip}>
                Skip for now
              </Button>
            </Box>
          </Box>
        ) : null}

        {!loading && step === 1 ? (
          <Box>
            <Typography sx={{ fontWeight: 600, mb: 1 }}>
              Step 2 of 3: Add a Payment Method
            </Typography>
            <Typography sx={{ color: "text.secondary", mb: 1.5 }}>
              Add a card on file for tenant screening fees and platform charges.
            </Typography>
            {paymentMethod ? (
              <Card variant="outlined" sx={{ mb: 1.4 }}>
                <CardContent>
                  <Typography>Current card: {paymentMethod.brand || "Card"} ·••• {paymentMethod.last4 || ""}</Typography>
                </CardContent>
              </Card>
            ) : (
              <Elements stripe={stripePromise}>
                <PaymentMethodStep onSaved={handlePaymentSaved} onError={setError} />
              </Elements>
            )}
            <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
              <Button variant="text" onClick={handleSkip}>
                Skip for now
              </Button>
              {paymentMethod ? <Button variant="contained" onClick={() => setStep(2)}>Continue</Button> : null}
            </Box>
          </Box>
        ) : null}

        {!loading && step === 2 ? (
          <Box>
            <Typography sx={{ fontWeight: 600, mb: 1 }}>
              Step 3 of 3: Payment Fee Settings
            </Typography>
            <Typography sx={{ color: "text.secondary", mb: 1.5 }}>
              Choose how processing fees are handled for rent collection.
            </Typography>
            <Paper variant="outlined" sx={{ p: 1.5, mb: 1.4, borderRadius: 1.5 }}>
              <RadioGroup
                row
                value={String(fees.absorb_payment_fees)}
                onChange={(event) =>
                  setFees((current) => ({ ...current, absorb_payment_fees: event.target.value === "true" }))
                }
              >
                <FormControlLabel
                  value="true"
                  control={<Radio size="small" />}
                  label="I'll absorb the fees"
                />
                <FormControlLabel
                  value="false"
                  control={<Radio size="small" />}
                  label="Pass fees to tenants"
                />
              </RadioGroup>
              <Divider sx={{ my: 1.5 }} />
              <Box sx={{ display: "grid", gap: 1.2, maxWidth: 320 }}>
                <TextField
                  label="Convenience Fee Percentage"
                  size="small"
                  value={fees.convenience_fee_percentage}
                  onChange={(event) => handleFeesChange("convenience_fee_percentage", event.target.value)}
                  disabled={fees.absorb_payment_fees}
                  InputProps={{ endAdornment: <Typography sx={{ ml: 1 }}>%</Typography> }}
                />
                <TextField
                  label="Convenience Fee Flat"
                  size="small"
                  value={fees.convenience_fee_flat}
                  onChange={(event) => handleFeesChange("convenience_fee_flat", event.target.value)}
                  disabled={fees.absorb_payment_fees}
                  InputProps={{ startAdornment: <Typography sx={{ mr: 1 }}>$</Typography> }}
                />
                <TextField
                  label="Screening Fee Amount"
                  size="small"
                  value={fees.screening_fee_amount}
                  onChange={(event) => handleFeesChange("screening_fee_amount", event.target.value)}
                  InputProps={{ startAdornment: <Typography sx={{ mr: 1 }}>$</Typography> }}
                />
              </Box>
            </Paper>
            <Typography sx={{ color: "text.secondary", mb: 1.2 }}>
              Account: {organization?.name || "Workspace"} · Stripe connected:{" "}
              {connectConnected || connectComplete ? "Yes" : "No"}
            </Typography>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              <Button variant="contained" onClick={handleSaveFeesAndFinish}>
                Complete Setup
              </Button>
              <Button variant="outlined" onClick={handleSkip}>
                Skip for now
              </Button>
            </Box>
            <Typography sx={{ fontSize: 12, color: "text.secondary", mt: 1.2 }}>
              You can update these settings later from Settings.
            </Typography>
          </Box>
        ) : null}
      </Paper>
    </Box>
  );
}

export default Onboarding;
