import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { register, login as loginUser } from "../services/auth";

const colors = {
  primary: "#14B8A6",
  background: "#0B0F14",
  surface: "#141B24",
  card: "#1C2530",
  text: "#E2E8F0",
  muted: "#8896A6",
};

const STEPS = ["Account Type", "Your Account", "Get Started"];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function PageStyles() {
  return (
    <style>{`
      .sp-register-page {
        min-height: 100vh;
        background: radial-gradient(circle at 20% 0%, rgba(20, 184, 166, 0.08) 0%, #0b0f14 45%, #090d13 100%);
        color: ${colors.text};
        display: flex;
        align-items: stretch;
        justify-content: center;
        padding: 2.2rem 1rem;
        font-family: Inter, "Segoe UI", Arial, sans-serif;
      }
      .sp-register-wrap {
        width: min(560px, 100%);
        margin: auto;
        background: ${colors.surface};
        border: 1px solid rgba(226,232,240,0.12);
        border-radius: 20px;
        padding: 1.5rem;
        box-shadow: 0 24px 50px rgba(0,0,0,0.45);
      }
      .sp-brand {
        display: inline-flex;
        align-items: center;
        gap: 0.55rem;
        text-decoration: none;
        color: ${colors.text};
        font-weight: 700;
        letter-spacing: 0.04em;
        margin: 0 auto 1.05rem;
      }
      .sp-brand-badge {
        border: 1px solid rgba(20,184,166,0.35);
        border-radius: 999px;
        font-size: 0.72rem;
        color: ${colors.primary};
        padding: 0.16rem 0.6rem;
        letter-spacing: 0.08em;
      }
      .sp-onyx {
        font-size: 1.35rem;
        line-height: 1;
      }
      .sp-subtext {
        color: ${colors.muted};
        margin-top: 0.3rem;
        font-size: 0.95rem;
        text-align: center;
      }
      .sp-stepper {
        margin: 1rem 0 1.25rem;
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        position: relative;
        gap: 0.5rem;
      }
      .sp-step {
        position: relative;
        text-align: center;
        z-index: 1;
      }
      .sp-step:after {
        content: "";
        position: absolute;
        top: 12px;
        right: 50%;
        width: calc(100% - 22px);
        height: 2px;
        background: rgba(226,232,240,0.18);
        z-index: -1;
        transform: translateX(50%);
      }
      .sp-step:last-child:after {
        display: none;
      }
      .sp-step-dot {
        width: 22px;
        height: 22px;
        margin: 0 auto;
        border-radius: 50%;
        border: 1px solid rgba(226,232,240,0.35);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 0.7rem;
        font-weight: 700;
        color: ${colors.muted};
        background: ${colors.surface};
      }
      .sp-step-dot--active {
        border-color: ${colors.primary};
        background: ${colors.primary};
        color: #052e28;
      }
      .sp-step-dot--done {
        background: #0ea9a0;
        color: #04211b;
        border-color: #0ea9a0;
      }
      .sp-step-title {
        margin-top: 0.4rem;
        font-size: 0.72rem;
        letter-spacing: 0.02em;
        color: ${colors.muted};
      }
      .sp-step-title--active {
        color: ${colors.text};
      }
      .sp-form {
        display: grid;
        gap: 0.8rem;
        margin-top: 1rem;
      }
      .sp-field {
        display: grid;
        gap: 0.4rem;
      }
      .sp-label {
        font-size: 0.8rem;
        color: #d0dae8;
        font-weight: 600;
      }
      .sp-input {
        width: 100%;
        min-height: 42px;
        border: 1px solid rgba(226,232,240,0.2);
        border-radius: 12px;
        background: ${colors.card};
        color: ${colors.text};
        padding: 0 12px;
        font-size: 0.94rem;
        outline: none;
        transition: border-color 0.2s ease;
      }
      .sp-input:focus {
        border-color: ${colors.primary};
      }
      .sp-input-wrap {
        position: relative;
      }
      .sp-password-toggle {
        position: absolute;
        right: 8px;
        top: 50%;
        transform: translateY(-50%);
        border: none;
        background: transparent;
        color: ${colors.muted};
        cursor: pointer;
        font-size: 0.75rem;
        font-weight: 700;
      }
      .sp-error {
        margin: 0;
        color: #f87171;
        font-size: 0.78rem;
      }
      .sp-team {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
      }
      .sp-team-btn {
        border: 1px solid rgba(226,232,240,0.2);
        color: ${colors.text};
        background: transparent;
        border-radius: 999px;
        min-height: 36px;
        padding: 0.35rem 0.8rem;
        cursor: pointer;
        font-weight: 600;
        font-size: 0.85rem;
      }
      .sp-team-btn--active {
        background: ${colors.primary};
        color: #052f2a;
        border-color: ${colors.primary};
      }
      .sp-summary {
        border: 1px solid rgba(226,232,240,0.18);
        border-radius: 12px;
        padding: 0.9rem;
        background: ${colors.card};
        display: grid;
        gap: 0.55rem;
      }
      .sp-summary-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
      }
      .sp-summary-label {
        color: ${colors.muted};
        font-size: 0.85rem;
      }
      .sp-summary-value {
        color: ${colors.text};
        font-weight: 600;
      }
      .sp-terms {
        display: flex;
        align-items: flex-start;
        gap: 0.5rem;
        color: ${colors.text};
        font-size: 0.9rem;
      }
      .sp-actions {
        display: flex;
        justify-content: space-between;
        gap: 0.65rem;
        margin-top: 0.5rem;
      }
      .sp-btn {
        min-height: 44px;
        border-radius: 12px;
        border: 1px solid transparent;
        padding: 0.5rem 1rem;
        font-size: 0.95rem;
        font-weight: 700;
        cursor: pointer;
        text-decoration: none;
        text-align: center;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .sp-btn:disabled {
        opacity: 0.6;
        cursor: not-allowed;
      }
      .sp-btn-primary {
        background: linear-gradient(120deg, ${colors.primary}, #0D9488);
        color: #062723;
      }
      .sp-btn-secondary {
        border-color: rgba(226,232,240,0.3);
        background: transparent;
        color: ${colors.text};
      }
      .sp-actions .sp-btn {
        flex: 1;
      }
      .sp-link {
        text-align: center;
        color: ${colors.muted};
        font-size: 0.86rem;
        margin-top: 1rem;
      }
      .sp-link a {
        color: ${colors.primary};
        text-decoration: none;
        font-weight: 600;
      }
      .sp-api-error {
        margin: 0;
        color: #fda4af;
        text-align: center;
        font-size: 0.9rem;
      }
      @media (max-width: 540px) {
        .sp-register-page {
          padding: 1.2rem 0.7rem;
        }
        .sp-register-wrap {
          padding: 1.1rem;
        }
        .sp-step-title {
          font-size: 0.62rem;
        }
      }
    `}</style>
  );
}

function Logo() {
  return (
    <a href="/" className="sp-brand" onClick={(event) => event.preventDefault()}>
      <span className="sp-onyx">ONYX</span>
      <span className="sp-brand-badge">SP</span>
    </a>
  );
}

export default function SPRegisterPage() {
  const navigate = useNavigate();

  const [activeStep, setActiveStep] = useState(0);
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    username: "",
    email: "",
    password: "",
    confirmPassword: "",
    acceptedTerms: false,
    role: "manager",
  });
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState("");

  const updateField = (name, value) => {
    setFormData((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const normalizeErrorMessage = (error) => {
    const data = error?.response?.data;
    if (typeof data === "string") {
      return data;
    }
    if (data && typeof data === "object") {
      if (typeof data.error === "string") {
        return data.error;
      }
      if (typeof data.detail === "string") {
        return data.detail;
      }
      const firstKey = Object.keys(data)[0];
      if (firstKey && Array.isArray(data[firstKey])) {
        return `${firstKey}: ${data[firstKey][0]}`;
      }
      if (firstKey) {
        return String(data[firstKey]);
      }
    }
    return error?.message || "Unable to process this request.";
  };

  const validateStep = () => {
    const nextErrors = {};

    if (activeStep === 0) {
      if (!String(formData.role || "").trim()) {
        nextErrors.role = "Please choose an account type.";
      }
    }

    if (activeStep === 1) {
      if (!String(formData.firstName || "").trim()) {
        nextErrors.firstName = "First name is required.";
      }
      if (!String(formData.lastName || "").trim()) {
        nextErrors.lastName = "Last name is required.";
      }
      if (!String(formData.username || "").trim()) {
        nextErrors.username = "Username is required.";
      }
      if (!EMAIL_REGEX.test(String(formData.email || "").trim())) {
        nextErrors.email = "Enter a valid email address.";
      }
      if (String(formData.password || "").length < 8) {
        nextErrors.password = "Password must be at least 8 characters.";
      }
      if (!String(formData.confirmPassword || "").trim()) {
        nextErrors.confirmPassword = "Confirm your password.";
      }
      if (formData.password !== formData.confirmPassword) {
        nextErrors.confirmPassword = "Passwords do not match.";
      }
    }

    if (activeStep === 2) {
      if (!formData.acceptedTerms) {
        nextErrors.terms = "You must accept the terms of service to continue.";
      }
    }

    setErrors((prev) => ({ ...prev, ...nextErrors }));
    const hasErrors = Object.values(nextErrors).some(Boolean);

    return !hasErrors;
  };

  const handleNext = (event) => {
    event.preventDefault();
    setApiError("");
    if (validateStep()) {
      setActiveStep((prev) => Math.min(2, prev + 1));
    }
  };

  const handleBack = () => {
    setApiError("");
    setActiveStep((prev) => Math.max(0, prev - 1));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!validateStep()) {
      return;
    }

    const normalizedData = {
      ...formData,
      firstName: String(formData.firstName || "").trim(),
      lastName: String(formData.lastName || "").trim(),
      username: String(formData.username || "").trim(),
      email: String(formData.email || "").trim().toLowerCase(),
    };

    const roleMap = { manager: "admin", tenant: "tenant" };

    const registerPayload = {
      username: normalizedData.username,
      email: normalizedData.email,
      password: normalizedData.password,
      first_name: normalizedData.firstName,
      last_name: normalizedData.lastName,
      role: roleMap[normalizedData.role] || normalizedData.role,
    };

    try {
      setSubmitting(true);
      setApiError("");
      await register(registerPayload);

      try {
        await loginUser(normalizedData.username, normalizedData.password);
      } catch {
        // If immediate sign-in is not available (e.g., verification flow), continue.
      }

      navigate("/dashboard", { replace: true });
    } catch (error) {
      setApiError(normalizeErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const stepSummary = useMemo(
    () => [
      { label: "Role", value: formData.role === "manager" ? "Property Manager" : "Tenant" },
      { label: "First Name", value: formData.firstName || " " },
      { label: "Last Name", value: formData.lastName || " " },
      { label: "Username", value: formData.username || " " },
      { label: "Email", value: formData.email || " " },
    ],
    [formData]
  );

  return (
    <div className="sp-register-page">
      <PageStyles />
      <div className="sp-register-wrap">
        <Logo />
        <p className="sp-subtext">
          Start your Service Pro workspace in 2 minutes.
        </p>

        <div className="sp-stepper" aria-label="Registration steps">
          {STEPS.map((label, index) => (
            <div className="sp-step" key={label}>
              <div
                className={`sp-step-dot ${index < activeStep ? "sp-step-dot--done" : index === activeStep ? "sp-step-dot--active" : ""}`}
              >
                {index + 1}
              </div>
              <div className={`sp-step-title ${index === activeStep ? "sp-step-title--active" : ""}`}>
                {label}
              </div>
            </div>
          ))}
        </div>

        <form className="sp-form" onSubmit={activeStep === 2 ? handleSubmit : handleNext}>
          {activeStep === 0 && (
            <div className="sp-field">
              <label className="sp-label">Account Type</label>
              <div className="sp-team">
                <button
                  type="button"
                  className={`sp-team-btn ${formData.role === "manager" ? "sp-team-btn--active" : ""}`}
                  onClick={() => updateField("role", "manager")}
                >
                  Property Manager
                </button>
                <button
                  type="button"
                  className={`sp-team-btn ${formData.role === "tenant" ? "sp-team-btn--active" : ""}`}
                  onClick={() => updateField("role", "tenant")}
                >
                  Tenant
                </button>
              </div>
              {errors.role ? <p className="sp-error">{errors.role}</p> : null}
            </div>
          )}

          {activeStep === 1 && (
            <>
              <div className="sp-field">
                <label className="sp-label">First Name</label>
                <input
                  className="sp-input"
                  placeholder="Alex"
                  value={formData.firstName}
                  onChange={(event) => updateField("firstName", event.target.value)}
                  autoFocus
                />
                {errors.firstName ? <p className="sp-error">{errors.firstName}</p> : null}
              </div>

              <div className="sp-field">
                <label className="sp-label">Last Name</label>
                <input
                  className="sp-input"
                  placeholder="Rivera"
                  value={formData.lastName}
                  onChange={(event) => updateField("lastName", event.target.value)}
                />
                {errors.lastName ? <p className="sp-error">{errors.lastName}</p> : null}
              </div>

              <div className="sp-field">
                <label className="sp-label">Username</label>
                <input
                  className="sp-input"
                  placeholder="alex.rivera"
                  value={formData.username}
                  onChange={(event) => updateField("username", event.target.value)}
                />
                {errors.username ? <p className="sp-error">{errors.username}</p> : null}
              </div>

              <div className="sp-field">
                <label className="sp-label">Email</label>
                <input
                  className="sp-input"
                  type="email"
                  placeholder="you@email.com"
                  value={formData.email}
                  onChange={(event) => updateField("email", event.target.value)}
                />
                {errors.email ? <p className="sp-error">{errors.email}</p> : null}
              </div>

              <div className="sp-field">
                <label className="sp-label">Password</label>
                <div className="sp-input-wrap">
                  <input
                    className="sp-input"
                    type={showPassword ? "text" : "password"}
                    value={formData.password}
                    onChange={(event) => updateField("password", event.target.value)}
                  />
                  <button
                    type="button"
                    className="sp-password-toggle"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {errors.password ? <p className="sp-error">{errors.password}</p> : null}
              </div>

              <div className="sp-field">
                <label className="sp-label">Confirm Password</label>
                <div className="sp-input-wrap">
                  <input
                    className="sp-input"
                    type={showConfirmPassword ? "text" : "password"}
                    value={formData.confirmPassword}
                    onChange={(event) => updateField("confirmPassword", event.target.value)}
                  />
                  <button
                    type="button"
                    className="sp-password-toggle"
                    onClick={() => setShowConfirmPassword((current) => !current)}
                    aria-label="Toggle confirm password visibility"
                  >
                    {showConfirmPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {errors.confirmPassword ? <p className="sp-error">{errors.confirmPassword}</p> : null}
              </div>
            </>
          )}

          {activeStep === 2 && (
            <>
              <div className="sp-field">
                <div className="sp-summary">
                  {stepSummary.map((entry) => (
                    <div className="sp-summary-row" key={entry.label}>
                      <span className="sp-summary-label">{entry.label}</span>
                      <span className="sp-summary-value">{entry.value}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="sp-field">
                <label className="sp-terms">
                  <input
                    type="checkbox"
                    checked={formData.acceptedTerms}
                    onChange={(event) => updateField("acceptedTerms", event.target.checked)}
                  />
                  <span>
                    I agree to the <a href="/terms-of-service">Terms of Service</a> and Privacy Policy.
                  </span>
                </label>
                {errors.terms ? <p className="sp-error">{errors.terms}</p> : null}
              </div>
            </>
          )}

          {apiError ? <p className="sp-api-error">{apiError}</p> : null}

          <div className="sp-actions">
            {activeStep > 0 ? (
              <button type="button" className="sp-btn sp-btn-secondary" onClick={handleBack}>
                Back
              </button>
            ) : (
              <span />
            )}

            {activeStep < 2 ? (
              <button type="submit" className="sp-btn sp-btn-primary" disabled={submitting}>
                Next
              </button>
            ) : (
              <button type="submit" className="sp-btn sp-btn-primary" disabled={submitting}>
                {submitting ? "Creating Account..." : "Create Account"}
              </button>
            )}
          </div>
        </form>

        <p className="sp-link">
          Already have an account? <Link to="/login">Log in</Link>
        </p>
      </div>
    </div>
  );
}
