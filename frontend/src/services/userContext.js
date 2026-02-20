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

  const roleRaw = user?.role ? String(user.role).toLowerCase() : null;
  const role =
    roleRaw === "owner"
      ? "manager"
      : roleRaw === "staff"
        ? user?.vendor_profile
          ? "vendor"
          : "manager"
        : roleRaw;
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
      isStaff: ["manager", "accountant", "maintenance", "readonly"].includes(role || ""),
      isVendor: role === "vendor" && !isFS && Boolean(user?.vendor_profile),
      isAdmin: role === "admin",
      isManager: role === "manager",
      isAccountant: role === "accountant",
      isMaintenance: role === "maintenance",
      isReadOnly: role === "readonly",
      isLandlord: role === "admin" || role === "manager",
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
