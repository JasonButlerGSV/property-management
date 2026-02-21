import { useMemo } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Box, CircularProgress } from "@mui/material";
import { useUser } from "../services/userContext";

function ProtectedRoute({ children }) {
  const location = useLocation();
  const { user, loading } = useUser();

  const hasCompletedOnboarding = useMemo(
    () =>
      Boolean(
        user?.has_completed_onboarding ||
          user?.organization?.onboarding_completed
      ),
    [user?.has_completed_onboarding, user?.organization?.onboarding_completed]
  );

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
    if (hasCompletedOnboarding) {
      return false;
    }
    return true;
  }, [location.pathname, user, hasCompletedOnboarding]);

  if (loading) {
    return (
      <Box sx={{ p: 2, display: "flex", justifyContent: "center", alignItems: "center", minHeight: "30vh" }}>
        <CircularProgress size={24} />
      </Box>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (shouldCheckOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }

  return children;
}

export default ProtectedRoute;
