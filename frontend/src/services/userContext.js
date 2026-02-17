import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { isAuthenticated, logout } from "./auth";
import { getMe } from "./api";

const UserContext = createContext(null);

export function UserProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(isAuthenticated()));

  const clearUser = useCallback(() => {
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!isAuthenticated()) {
      setUser(null);
      return null;
    }
    setLoading(true);
    try {
      const response = await getMe();
      setUser(response.data || null);
      return response.data || null;
    } catch (error) {
      logout();
      setUser(null);
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated()) {
      setLoading(false);
      setUser(null);
      return;
    }

    if (!user && !loading) {
      refreshUser().catch(() => {});
    }
  }, [loading, refreshUser, user]);

  const role = user?.role ? String(user.role).toLowerCase() : null;
  const vertical = user?.organization?.vertical
    ? String(user.organization.vertical).toLowerCase()
    : null;
  const isFS = vertical === "field_services";

  const value = useMemo(
    () => ({
      user,
      loading,
      refreshUser,
      clearUser,
      isStaff: role === "staff",
      isVendor: role === "staff" && !isFS && Boolean(user?.vendor_profile),
      isAdmin: role === "admin",
      isLandlord: role === "admin",
      isTenant: role === "tenant",
      isPM: vertical === "property_management",
      isFS,
      isPOS: vertical === "point_of_sale",
      isNP: vertical === "nonprofit",
      organization: user?.organization || null,
      role,
      vertical,
      isOrgAdmin: Boolean(user?.is_org_admin),
      orgMaxUnits: user?.organization?.max_units,
    }),
    [clearUser, loading, refreshUser, user]
  );

  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
}

export function useUser() {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error("useUser must be used within a UserProvider.");
  }
  return context;
}
