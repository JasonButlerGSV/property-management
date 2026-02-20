import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  MenuItem,
  Paper,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography,
} from "@mui/material";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import CloudUploadRoundedIcon from "@mui/icons-material/CloudUploadRounded";
import { useThemeMode } from "../services/themeContext";
import { createProperty, createTenant, createUnit, updateOrganization } from "../services/api";
import SEO from "../components/SEO";

const ONBOARDING_STEPS = [
  "Getting started",
  "Add your first property",
  "Add your first unit",
  "Optional - add tenant",
  "Done",
];

const PROPERTY_TYPES = [
  { value: "residential", label: "Residential" },
  { value: "commercial", label: "Commercial" },
];

const initialPropertyForm = {
  name: "",
  address: "",
  city: "",
  state: "",
  zipCode: "",
  propertyType: "residential",
  unitCount: "",
};

const initialUnitForm = {
  unitNumber: "",
  bedrooms: "",
  bathrooms: "",
  squareFeet: "",
  monthlyRent: "",
};

const initialTenantForm = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
};

const parseErrorMessage = (error) => {
  const payload = error?.response?.data;
  if (!payload) {
    return error?.message || "Something went wrong. Please try again.";
  }
  if (typeof payload === "string") {
    return payload;
  }
  if (payload?.detail) {
    return payload.detail;
  }
  if (payload?.message) {
    return payload.message;
  }
  const firstKey = Object.keys(payload || {})[0];
  const firstValue = payload?.[firstKey];
  if (Array.isArray(firstValue) && firstValue[0]) {
    return `${firstKey}: ${firstValue[0]}`;
  }
  if (firstValue) {
    return `${firstKey}: ${firstValue}`;
  }
  return "Something went wrong. Please try again.";
};

function toPositiveNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function Onboarding() {
  const navigate = useNavigate();
  const { mode } = useThemeMode();
  const [step, setStep] = useState(0);
  const [propertyForm, setPropertyForm] = useState(initialPropertyForm);
  const [unitForm, setUnitForm] = useState(initialUnitForm);
  const [tenantForm, setTenantForm] = useState(initialTenantForm);
  const [property, setProperty] = useState(null);
  const [unit, setUnit] = useState(null);
  const [tenant, setTenant] = useState(null);
  const [tenantSkipped, setTenantSkipped] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const accent = mode === "dark" ? "#14B8A6" : "#7C5CFC";

  const validateStep = () => {
    if (step === 1) {
      const errors = {};
      if (!propertyForm.name.trim()) {
        errors.name = "Property name is required.";
      }
      if (!propertyForm.address.trim()) {
        errors.address = "Address is required.";
      }
      if (!propertyForm.city.trim()) {
        errors.city = "City is required.";
      }
      if (!propertyForm.state.trim()) {
        errors.state = "State is required.";
      }
      if (!propertyForm.zipCode.trim()) {
        errors.zipCode = "ZIP code is required.";
      }
      const unitCount = toPositiveNumber(propertyForm.unitCount);
      if (!Number.isInteger(unitCount) || unitCount < 1) {
        errors.unitCount = "Planned unit count must be at least 1.";
      }
      setValidationErrors(errors);
      return Object.keys(errors).length === 0;
    }

    if (step === 2) {
      const errors = {};
      if (!unitForm.unitNumber.trim()) {
        errors.unitNumber = "Unit number is required.";
      }

      const bedrooms = toPositiveNumber(unitForm.bedrooms);
      if (!Number.isInteger(bedrooms) || bedrooms < 1) {
        errors.bedrooms = "Bedrooms must be a whole number.";
      }

      const bathrooms = toPositiveNumber(unitForm.bathrooms);
      if (!Number.isFinite(bathrooms) || bathrooms < 0.5) {
        errors.bathrooms = "Baths must be at least 0.5.";
      }

      const squareFeet = toPositiveNumber(unitForm.squareFeet);
      if (!Number.isInteger(squareFeet) || squareFeet < 1) {
        errors.squareFeet = "Square feet must be a whole number.";
      }

      const monthlyRent = toPositiveNumber(unitForm.monthlyRent);
      if (!Number.isFinite(monthlyRent) || monthlyRent <= 0) {
        errors.monthlyRent = "Monthly rent must be a positive number.";
      }

      setValidationErrors(errors);
      return Object.keys(errors).length === 0;
    }

    if (step === 3) {
      const errors = {};
      if (!tenantForm.firstName.trim()) {
        errors.firstName = "First name is required.";
      }
      if (!tenantForm.lastName.trim()) {
        errors.lastName = "Last name is required.";
      }
      if (!tenantForm.email.trim()) {
        errors.email = "Email is required.";
      }
      if (!tenantForm.phone.trim()) {
        errors.phone = "Phone is required.";
      }

      setValidationErrors(errors);
      return Object.keys(errors).length === 0;
    }

    setValidationErrors({});
    return true;
  };

  const handleNext = async () => {
    if (step < 1 || step > 3) {
      return;
    }

    setErrorMessage("");
    setStatusMessage("");

    if (!validateStep()) {
      return;
    }

    setLoading(true);

    try {
      if (step === 1) {
        const response = await createProperty({
          name: propertyForm.name.trim(),
          address_line1: propertyForm.address.trim(),
          city: propertyForm.city.trim(),
          state: propertyForm.state.trim(),
          zip_code: propertyForm.zipCode.trim(),
          property_type: propertyForm.propertyType,
        });

        setProperty(response?.data || null);
        setStatusMessage(
          "Great. Your property was created. Add the first unit to finish the setup."
        );
        setStep(2);
        return;
      }

      if (step === 2) {
        if (!property?.id) {
          setErrorMessage("Property was not found. Go back and create it again.");
          return;
        }

        const response = await createUnit({
          property: property.id,
          unit_number: unitForm.unitNumber.trim(),
          bedrooms: Number(unitForm.bedrooms),
          bathrooms: Number(unitForm.bathrooms),
          square_feet: Number(unitForm.squareFeet),
          rent_amount: Number(unitForm.monthlyRent),
        });

        setUnit(response?.data || null);
        setStatusMessage("Great. Your unit was added.");
        setStep(3);
        return;
      }

      if (step === 3) {
        const response = await createTenant({
          first_name: tenantForm.firstName.trim(),
          last_name: tenantForm.lastName.trim(),
          email: tenantForm.email.trim(),
          phone: tenantForm.phone.trim(),
        });

        setTenant(response?.data || null);
        setStatusMessage("Tenant added. Setup is complete.");
        setStep(4);
      }
    } catch (error) {
      setErrorMessage(parseErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    setErrorMessage("");
    setStatusMessage("");
    setValidationErrors({});
    setTenantSkipped(false);
    setStep((current) => Math.max(current - 1, 0));
  };

  const handleSkipTenant = () => {
    setTenantSkipped(true);
    setTenant(null);
    setTenantForm(initialTenantForm);
    setValidationErrors({});
    setErrorMessage("");
    setStatusMessage("You can add tenants from the Tenant page later.");
    setStep(4);
  };

  const handleStartOver = () => {
    setStep(0);
    setPropertyForm(initialPropertyForm);
    setUnitForm(initialUnitForm);
    setTenantForm(initialTenantForm);
    setTenantSkipped(false);
    setProperty(null);
    setUnit(null);
    setTenant(null);
    setValidationErrors({});
    setErrorMessage("");
    setStatusMessage("");
  };

  const handleFinish = async () => {
    setLoading(true);
    setErrorMessage("");

    try {
      await updateOrganization({ onboarding_completed: true });
      navigate("/dashboard", { replace: true });
    } catch {
      navigate("/dashboard", { replace: true });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "100vh",
        px: { xs: 2, sm: 2.5 },
        py: 3,
        bgcolor: "background.default",
      }}
    >
      <SEO
        title="Onboarding"
        description="Set up your first property, unit, and tenant for your new Onyx PM workspace."
      />

      <Paper
        sx={{
          maxWidth: 920,
          margin: "0 auto",
          p: { xs: 2, sm: 2.4, md: 2.8 },
          borderRadius: 1.2,
          border: mode === "dark" ? undefined : "1px solid rgba(0,0,0,0.08)",
        }}
      >
        <Typography
          sx={{
            fontSize: { xs: 24, sm: 30 },
            fontWeight: 700,
            letterSpacing: "-0.02em",
            mb: 0.5,
          }}
        >
          Get your portfolio started
        </Typography>
        <Typography sx={{ color: "text.secondary", mb: 1.4 }}>
          This quick setup walks you through your first property, one unit, and an optional first tenant.
        </Typography>

        <Stepper activeStep={step} alternativeLabel sx={{ mb: 2 }}>
          {ONBOARDING_STEPS.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {errorMessage ? (
          <Alert severity="error" sx={{ mb: 1.5 }}>
            {errorMessage}
          </Alert>
        ) : null}

        {statusMessage ? (
          <Alert severity="success" sx={{ mb: 1.5 }}>
            {statusMessage}
          </Alert>
        ) : null}

        {step === 0 ? (
          <Box sx={{ display: "grid", gap: 1.2 }}>
            <Typography sx={{ fontWeight: 600, fontSize: 18 }}>
              How would you like to get started?
            </Typography>
            <Box
              sx={{
                display: "grid",
                gap: 1.2,
                gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
              }}
            >
              <Paper
                variant="outlined"
                sx={{
                  p: 1.5,
                  borderRadius: 1.2,
                  borderColor: "divider",
                  display: "grid",
                  gap: 1,
                }}
              >
                <CloudUploadRoundedIcon sx={{ color: accent }} />
                <Typography sx={{ fontWeight: 600 }}>Import existing data</Typography>
                <Typography sx={{ color: "text.secondary", fontSize: 14 }}>
                  Already using another property management system? Import your properties,
                  tenants, and leases from a CSV file.
                </Typography>
                <Box>
                  <Button variant="outlined" onClick={() => navigate("/import")}>
                    Import Data
                  </Button>
                </Box>
              </Paper>
              <Paper
                variant="outlined"
                sx={{
                  p: 1.5,
                  borderRadius: 1.2,
                  borderColor: "divider",
                  display: "grid",
                  gap: 1,
                }}
              >
                <AutoAwesomeRoundedIcon sx={{ color: accent }} />
                <Typography sx={{ fontWeight: 600 }}>Start fresh</Typography>
                <Typography sx={{ color: "text.secondary", fontSize: 14 }}>
                  Set up your first property manually. We'll walk you through it step by step.
                </Typography>
                <Box>
                  <Button variant="contained" onClick={() => setStep(1)}>
                    Continue
                  </Button>
                </Box>
              </Paper>
            </Box>
            <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
              <Button
                variant="text"
                size="small"
                onClick={handleFinish}
                disabled={loading}
                sx={{ textTransform: "none", color: "text.secondary" }}
              >
                {loading ? <CircularProgress size={16} /> : "Skip setup for now \u2192"}
              </Button>
            </Box>
          </Box>
        ) : null}

        {step === 1 ? (
          <Box sx={{ display: "grid", gap: 1.2 }}>
            <TextField
              label="Property name"
              fullWidth
              value={propertyForm.name}
              onChange={(event) =>
                setPropertyForm((previous) => ({ ...previous, name: event.target.value }))
              }
              error={Boolean(validationErrors.name)}
              helperText={validationErrors.name}
              required
            />
            <TextField
              label="Address"
              fullWidth
              value={propertyForm.address}
              onChange={(event) =>
                setPropertyForm((previous) => ({ ...previous, address: event.target.value }))
              }
              error={Boolean(validationErrors.address)}
              helperText={validationErrors.address}
              required
            />
            <Box
              sx={{
                display: "grid",
                gap: 1,
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              }}
            >
              <TextField
                label="City"
                value={propertyForm.city}
                onChange={(event) =>
                  setPropertyForm((previous) => ({ ...previous, city: event.target.value }))
                }
                error={Boolean(validationErrors.city)}
                helperText={validationErrors.city}
                required
              />
              <TextField
                label="State"
                value={propertyForm.state}
                onChange={(event) =>
                  setPropertyForm((previous) => ({ ...previous, state: event.target.value }))
                }
                error={Boolean(validationErrors.state)}
                helperText={validationErrors.state}
                required
              />
              <TextField
                label="ZIP code"
                value={propertyForm.zipCode}
                onChange={(event) =>
                  setPropertyForm((previous) => ({ ...previous, zipCode: event.target.value }))
                }
                error={Boolean(validationErrors.zipCode)}
                helperText={validationErrors.zipCode}
                required
              />
              <TextField
                select
                label="Property type"
                value={propertyForm.propertyType}
                onChange={(event) =>
                  setPropertyForm((previous) => ({
                    ...previous,
                    propertyType: event.target.value,
                  }))
                }
              >
                {PROPERTY_TYPES.map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                label="Planned unit count"
                value={propertyForm.unitCount}
                onChange={(event) =>
                  setPropertyForm((previous) => ({ ...previous, unitCount: event.target.value }))
                }
                error={Boolean(validationErrors.unitCount)}
                helperText={
                  validationErrors.unitCount ||
                  "Plan capacity only for your setup. You can add more units later."
                }
                required
              />
            </Box>
            <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
              <Button
                size="small"
                variant="contained"
                onClick={handleNext}
                disabled={loading}
                sx={{ background: `linear-gradient(90deg, ${accent}, ${accent}d9)`, color: "#fff" }}
              >
                {loading ? <CircularProgress size={16} /> : "Continue to unit"}
              </Button>
            </Box>
          </Box>
        ) : null}

        {step === 2 ? (
          <Box sx={{ display: "grid", gap: 1.2 }}>
            <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
              Property selected: {property?.name || "your property"}
            </Typography>
            <TextField
              label="Unit number"
              fullWidth
              value={unitForm.unitNumber}
              onChange={(event) =>
                setUnitForm((previous) => ({ ...previous, unitNumber: event.target.value }))
              }
              error={Boolean(validationErrors.unitNumber)}
              helperText={validationErrors.unitNumber}
              required
            />
            <Box
              sx={{
                display: "grid",
                gap: 1,
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              }}
            >
              <TextField
                label="Bedrooms"
                type="number"
                value={unitForm.bedrooms}
                onChange={(event) =>
                  setUnitForm((previous) => ({ ...previous, bedrooms: event.target.value }))
                }
                error={Boolean(validationErrors.bedrooms)}
                helperText={validationErrors.bedrooms}
                required
              />
              <TextField
                label="Bathrooms"
                type="number"
                value={unitForm.bathrooms}
                onChange={(event) =>
                  setUnitForm((previous) => ({ ...previous, bathrooms: event.target.value }))
                }
                error={Boolean(validationErrors.bathrooms)}
                helperText={validationErrors.bathrooms}
                required
              />
              <TextField
                label="Square feet"
                type="number"
                value={unitForm.squareFeet}
                onChange={(event) =>
                  setUnitForm((previous) => ({ ...previous, squareFeet: event.target.value }))
                }
                error={Boolean(validationErrors.squareFeet)}
                helperText={validationErrors.squareFeet}
                required
              />
              <TextField
                label="Monthly rent"
                type="number"
                value={unitForm.monthlyRent}
                onChange={(event) =>
                  setUnitForm((previous) => ({ ...previous, monthlyRent: event.target.value }))
                }
                error={Boolean(validationErrors.monthlyRent)}
                helperText={validationErrors.monthlyRent}
                required
              />
            </Box>
            <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <Button size="small" variant="outlined" onClick={handleBack}>
                Back
              </Button>
              <Button
                size="small"
                variant="contained"
                onClick={handleNext}
                disabled={loading}
                sx={{ background: `linear-gradient(90deg, ${accent}, ${accent}d9)`, color: "#fff" }}
              >
                {loading ? <CircularProgress size={16} /> : "Continue to tenant"}
              </Button>
            </Box>
          </Box>
        ) : null}

        {step === 3 ? (
          <Box sx={{ display: "grid", gap: 1.2 }}>
            <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
              Add a tenant now, or skip for a faster first login.
            </Typography>
            <Box
              sx={{
                display: "grid",
                gap: 1,
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              }}
            >
              <TextField
                label="First name"
                value={tenantForm.firstName}
                onChange={(event) =>
                  setTenantForm((previous) => ({ ...previous, firstName: event.target.value }))
                }
                error={Boolean(validationErrors.firstName)}
                helperText={validationErrors.firstName}
                required
              />
              <TextField
                label="Last name"
                value={tenantForm.lastName}
                onChange={(event) =>
                  setTenantForm((previous) => ({ ...previous, lastName: event.target.value }))
                }
                error={Boolean(validationErrors.lastName)}
                helperText={validationErrors.lastName}
                required
              />
              <TextField
                label="Email"
                type="email"
                value={tenantForm.email}
                onChange={(event) =>
                  setTenantForm((previous) => ({ ...previous, email: event.target.value }))
                }
                error={Boolean(validationErrors.email)}
                helperText={validationErrors.email}
                required
              />
              <TextField
                label="Phone"
                value={tenantForm.phone}
                onChange={(event) =>
                  setTenantForm((previous) => ({ ...previous, phone: event.target.value }))
                }
                error={Boolean(validationErrors.phone)}
                helperText={validationErrors.phone}
                required
              />
            </Box>
            <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <Button size="small" variant="outlined" onClick={handleBack}>
                Back
              </Button>
              <Button size="small" onClick={handleSkipTenant} disabled={loading}>
                Skip for now
              </Button>
              <Button
                size="small"
                variant="contained"
                onClick={handleNext}
                disabled={loading}
                sx={{ background: `linear-gradient(90deg, ${accent}, ${accent}d9)`, color: "#fff" }}
              >
                {loading ? <CircularProgress size={16} /> : "Add tenant"}
              </Button>
            </Box>
          </Box>
        ) : null}

        {step === 4 ? (
          <Box sx={{ display: "grid", gap: 1.2 }}>
            <Box
              sx={{
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 1.2,
                p: 1.2,
              }}
            >
              <Typography sx={{ fontWeight: 600, mb: 0.6 }}>Setup summary</Typography>
              <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
                Property: {property?.name || "Not created"}
              </Typography>
              <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
                Unit: {unit?.unit_number || "Not created"}
              </Typography>
              <Typography sx={{ color: "text.secondary", fontSize: 13 }}>
                Tenant: {tenantSkipped ? "Skipped" : tenant ? `${tenant.first_name} ${tenant.last_name}` : "Not added"}
              </Typography>
            </Box>
            <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <Button component={Link} to="/accounting?tab=import" variant="outlined" size="small">
                Import data
              </Button>
              <Button size="small" variant="text" onClick={handleStartOver}>
                Add another property
              </Button>
              <Button
                size="small"
                variant="contained"
                onClick={handleFinish}
                disabled={loading}
                sx={{ background: `linear-gradient(90deg, ${accent}, ${accent}d9)`, color: "#fff" }}
              >
                {loading ? <CircularProgress size={16} /> : "Go to Dashboard"}
              </Button>
            </Box>
          </Box>
        ) : null}
      </Paper>
    </Box>
  );
}

export default Onboarding;
