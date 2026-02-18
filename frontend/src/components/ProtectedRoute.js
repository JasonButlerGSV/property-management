import { useEffect, useMemo, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Box, CircularProgress } from "@mui/material";
import { useUser } from "../services/userContext";
import { stripeConnectStatus, stripeCustomerPaymentMethod } from "../services/api";

function ProtectedRoute({ children }) {
  const location = useLocation();
  const { user, loading } = useUser();
  const [loadingOnboardingCheck, setLoadingOnboardingCheck] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const shouldCheckOnboarding = useMemo(() => {
    if (location.pathname === "/onboarding" || location.pathname === "/welcome") {
      return false;
    }
    if (!user || user.role !== "admin") {
      return false;
    }
    if (!user.organization?.id) {
      return false;
    }
    if (user.organization?.onboarding_completed) {
      return false;
    }
    return true;
  }, [location.pathname, user]);

  useEffect(() => {
    let active = true;

    const runCheck = async () => {
      if (!shouldCheckOnboarding) {
        setNeedsOnboarding(false);
        setLoadingOnboardingCheck(false);
        return;
      }

      try {
        setLoadingOnboardingCheck(true);
        const [connectResponse, paymentMethodResponse] = await Promise.all([
          stripeConnectStatus(),
          stripeCustomerPaymentMethod(),
        ]);

        if (!active) {
          return;
        }

        const hasConnected = Boolean(connectResponse.data?.connected);
        const hasPaymentMethod = Boolean(paymentMethodResponse.data?.payment_method);
        setNeedsOnboarding(!hasConnected && !hasPaymentMethod);
      } catch {
        if (active) {
          setNeedsOnboarding(false);
        }
      } finally {
        if (active) {
          setLoadingOnboardingCheck(false);
        }
      }
    };

    runCheck();

    return () => {
      active = false;
    };
  }, [shouldCheckOnboarding]);

  if (loading || loadingOnboardingCheck) {
    return (
      <Box sx={{ p: 2, display: "flex", justifyContent: "center", alignItems: "center", minHeight: "30vh" }}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (needsOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }

  return children;
}

export default ProtectedRoute;
