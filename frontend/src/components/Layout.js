import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import BuildIcon from "@mui/icons-material/Build";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import ChatBubbleOutlineIcon from "@mui/icons-material/ChatBubbleOutline";
import DashboardIcon from "@mui/icons-material/Dashboard";
import CampaignIcon from "@mui/icons-material/Campaign";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import DescriptionIcon from "@mui/icons-material/Description";
import BuildRoundedIcon from "@mui/icons-material/BuildRounded";
import AccountBalanceRoundedIcon from "@mui/icons-material/AccountBalanceRounded";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import GavelIcon from "@mui/icons-material/Gavel";
import LocalShippingIcon from "@mui/icons-material/LocalShipping";
import MenuBookIcon from "@mui/icons-material/MenuBook";
import PeopleOutlineIcon from "@mui/icons-material/PeopleOutline";
import Person from "@mui/icons-material/Person";
import RateReviewIcon from "@mui/icons-material/RateReview";
import ShareIcon from "@mui/icons-material/Share";
import FolderIcon from "@mui/icons-material/Folder";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import LightModeIcon from "@mui/icons-material/LightMode";
import LogoutIcon from "@mui/icons-material/Logout";
import PaymentIcon from "@mui/icons-material/Payment";
import PeopleIcon from "@mui/icons-material/People";
import AssignmentTurnedInIcon from "@mui/icons-material/AssignmentTurnedIn";
import Receipt from "@mui/icons-material/Receipt";
import VerifiedUserIcon from "@mui/icons-material/VerifiedUser";
import {
  Avatar,
  Chip,
  Box,
  Collapse,
  Divider,
  Drawer,
  Fab,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Tooltip,
  useMediaQuery,
  Typography,
  useTheme,
} from "@mui/material";
import MenuIcon from "@mui/icons-material/Menu";
import { alpha } from "@mui/material/styles";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { logout } from "../services/auth";
import { getAgentTasks } from "../services/api";
import { CommandCenterContext } from "../services/commandCenterContext";
import { useUser } from "../services/userContext";
import { useThemeMode } from "../services/themeContext";
import SEO from "./SEO";
import NotificationBell from "./NotificationBell";
import CommandCenter from "./CommandCenter";
import verticalConfig from "../services/verticalConfig";

const drawerWidth = 240;
const FS_NAV_ACTIVE_BG = "rgba(20,184,166,0.12)";
const FS_NAV_ACTIVE_BORDER = "#14B8A6";

function BrandLogo({ accentColor = "#7C3AED", badgeLabel = "PM", isDark }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 1 }}>
      <Box
        sx={{
          width: 32,
          height: 32,
          borderRadius: "50%",
          overflow: "hidden",
          display: "grid",
          placeItems: "center",
        }}
      >
        <img
          src="/logo-icon.png"
          alt="Onyx PM"
          style={{
            width: 32,
            height: 32,
            display: "block",
            background: "transparent",
            filter: "brightness(1.1)",
            mixBlendMode: "screen",
          }}
        />
      </Box>
      <Typography
        variant="body1"
        sx={{
          fontSize: 15,
          fontFamily: "'Syne', sans-serif",
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          lineHeight: 1.1,
          color: isDark ? "#fff" : "text.primary",
        }}
      >
        ONYX
      </Typography>
      <Box
        component="span"
        sx={{
          fontFamily: "'Syne', sans-serif",
          fontWeight: 600,
          letterSpacing: "0.05em",
          backgroundColor: `${accentColor}26`,
          color: accentColor,
          px: "10px",
          py: "3px",
          borderRadius: "6px",
          fontSize: "70%",
          lineHeight: 1.4,
          marginTop: 0.1,
          textTransform: "uppercase",
        }}
      >
        {badgeLabel}
      </Box>
    </Box>
  );
}

const topNavItems = [{ label: "Dashboard", path: "/dashboard", icon: <DashboardIcon /> }];

const tenantNavItems = [
  { label: "My Lease", path: "/my-lease", icon: <AssignmentTurnedInIcon /> },
  { label: "Pay Rent", path: "/pay-rent", icon: <PaymentIcon /> },
  { label: "Maintenance", path: "/my-maintenance", icon: <BuildIcon /> },
  { label: "Messages", path: "/messages", icon: <ChatBubbleOutlineIcon /> },
];

const ownerNavItems = [
  { label: "Dashboard", path: "/owner/dashboard", icon: <DashboardIcon /> },
  { label: "Properties", path: "/owner/properties", icon: <HomeWorkIcon /> },
  { label: "Financials", path: "/owner/financials", icon: <AccountBalanceIcon /> },
  { label: "Statements", path: "/owner/statements", icon: <DescriptionIcon /> },
  { label: "Documents", path: "/owner/documents", icon: <FolderIcon /> },
];

const FINANCE_MODULE_GROUP = {
  key: "finance",
  label: "Finance",
  headerIcon: <AccountBalanceRoundedIcon />,
  items: [
    { label: "Payments", path: "/payments", icon: <PaymentIcon /> },
    { label: "Bills & Vendors", path: "/bills", icon: <Receipt /> },
    { label: "Accounting", path: "/accounting", icon: <AccountBalanceIcon /> },
    { label: "Bank Accounts", path: "/banking", icon: <AccountBalanceIcon /> },
    { label: "Transactions", path: "/banking/transactions", icon: <Receipt /> },
  ],
};

const MARKETING_GROUP = {
  key: "marketing",
  label: "Marketing",
  headerIcon: <CampaignRoundedIcon />,
  items: [
    { label: "Listings", path: "/listings", icon: <HomeWorkIcon /> },
    { label: "Listing Syndication", path: "/syndication", icon: <ShareIcon /> },
    { label: "Leads", path: "/leads", icon: <PeopleOutlineIcon /> },
  ],
};

const LEASING_GROUP = {
  key: "leasingPipeline",
  label: "Leasing",
  headerIcon: <DescriptionRoundedIcon />,
  items: [
    { label: "Applications", path: "/applications", icon: <DescriptionIcon /> },
    { label: "Screening", path: "/screening", icon: <VerifiedUserIcon /> },
    { label: "Leases", path: "/leases", icon: <GavelIcon /> },
  ],
};

const PM_OPERATIONS_GROUP = {
  key: "operations",
  label: "Operations",
  headerIcon: <BuildRoundedIcon />,
  items: [
    { label: "Tenants", path: "/tenants", icon: <PeopleIcon /> },
    { label: "Maintenance", path: "/maintenance", icon: <BuildIcon /> },
    { label: "Vendors", path: "/vendors", icon: <BuildIcon /> },
    { label: "Documents", path: "/documents", icon: <FolderIcon /> },
    { label: "Templates", path: "/templates", icon: <DescriptionIcon /> },
    { label: "Messages", path: "/messages", icon: <ChatBubbleOutlineIcon /> },
  ],
};

const FS_OPERATIONS_GROUP = {
  key: "operations",
  label: "Operations",
  headerIcon: <BuildRoundedIcon />,
  items: [
    { label: "Schedule", path: "/fs/schedule", icon: <CalendarMonthIcon />, enabled: true },
    { label: "Dispatch", path: "/fs/dispatch", icon: <LocalShippingIcon />, enabled: true },
    { label: "Jobs", path: "/fs/jobs", icon: <BuildIcon />, enabled: true },
    { label: "Customers", path: "/fs/customers", icon: <PeopleIcon />, enabled: true },
    { label: "Technicians", path: "/fs/technicians", icon: <PeopleOutlineIcon />, enabled: true },
    { label: "Messages", path: "/messages", icon: <ChatBubbleOutlineIcon />, enabled: true },
    { label: "Documents", path: "/documents", icon: <FolderIcon />, enabled: true },
  ],
};

const FS_MARKETING_GROUP = {
  key: "marketing",
  label: "Marketing",
  headerIcon: <CampaignRoundedIcon />,
  items: [
    { label: "Reviews & Reputation", path: "/fs/reviews", icon: <RateReviewIcon />, enabled: true },
    { label: "Campaigns", path: "/fs/campaigns", icon: <CampaignIcon />, enabled: true },
  ],
};

const FS_SALES_GROUP = {
  key: "sales",
  label: "Sales",
  headerIcon: <Receipt />,
  items: [
    { label: "Leads", path: "/leads", icon: <PeopleOutlineIcon />, enabled: true },
    { label: "Estimates / Quotes", path: "/fs/estimates", icon: <Receipt />, enabled: true },
    { label: "Pricebook", path: "/fs/pricebook", icon: <MenuBookIcon />, enabled: true },
    { label: "Service Agreements", path: "/fs/service-agreements", icon: <GavelIcon />, enabled: true },
  ],
};

const FS_FINANCE_GROUP = {
  key: "finance",
  label: "Finance",
  headerIcon: <AccountBalanceRoundedIcon />,
  items: [
    { label: "Payments", path: "/payments", icon: <PaymentIcon />, enabled: true },
    { label: "Bills & Vendors", path: "/fs/bills", icon: <Receipt />, enabled: true },
    { label: "Accounting", path: "/accounting", icon: <AccountBalanceIcon />, enabled: true },
  ],
};

const FS_TOP_NAV_ITEMS = [{ label: "Dashboard", path: "/fs/dashboard", icon: <DashboardIcon /> }];

const propertyManagementGroups = [MARKETING_GROUP, LEASING_GROUP, PM_OPERATIONS_GROUP, FINANCE_MODULE_GROUP];
const fieldServiceGroups = [FS_MARKETING_GROUP, FS_SALES_GROUP, FS_OPERATIONS_GROUP, FS_FINANCE_GROUP];

const getSectionTitle = (pathname, isFS = false) => {
  if (pathname.startsWith("/vendor-portal")) return "Vendor Portal";
  if (pathname.startsWith("/fs/dashboard")) return "Dashboard";
  if (pathname.startsWith("/fs/reviews")) return "Reviews & Reputation";
  if (pathname.startsWith("/fs/campaigns")) return "Campaigns";
  if (pathname === "/leads" && isFS) return "Sales";
  if (pathname.startsWith("/fs/estimates")) return "Estimates & Quoting";
  if (pathname.startsWith("/fs/pricebook")) return "Pricebook";
  if (pathname.startsWith("/fs/service-agreements")) return "Service Agreements";
  if (pathname.startsWith("/fs/schedule")) return "Schedule";
  if (pathname.startsWith("/fs/dispatch")) return "Dispatch";
  if (pathname.startsWith("/fs/customers")) return "Customers";
  if (pathname.startsWith("/fs/jobs")) return "Jobs";
  if (pathname.startsWith("/fs/technicians")) return "Technicians";
  if (pathname.startsWith("/fs/bills")) return "Bills & Vendors";
  if (pathname.startsWith("/accounting")) return "Finance";
  if (pathname.startsWith("/banking")) return "Finance";
  if (pathname.startsWith("/payments")) return "Finance";
  if (pathname.startsWith("/owner/dashboard")) return "Owner Dashboard";
  if (pathname.startsWith("/owner/properties")) return "Owner Properties";
  if (pathname.startsWith("/owner/financials")) return "Owner Financials";
  if (pathname.startsWith("/owner/statements")) return "Owner Statements";
  if (pathname.startsWith("/owner/documents")) return "Owner Documents";
  if (pathname.startsWith("/fs")) return "Operations";
  const marketing = ["/listings", "/syndication", "/leads"];
  const leasing = ["/applications", "/screening", "/leases"];
  const operations = ["/tenants", "/maintenance", "/documents", "/templates", "/messages", "/vendors", "/my-maintenance"];
  const finance = ["/payments", "/bills", "/accounting", "/banking"];

  if (pathname === "/dashboard") return "Dashboard";
  if (pathname.startsWith("/leads")) return "Marketing";
  if (marketing.some((path) => pathname.startsWith(path))) return "Marketing";
  if (leasing.some((path) => pathname.startsWith(path))) return "Leasing";
  if (operations.some((path) => pathname.startsWith(path))) return "Operations";
  if (finance.some((path) => pathname.startsWith(path))) return "Finance";
  if (pathname.startsWith("/properties")) return "Properties";
  if (pathname.startsWith("/my-lease")) return "My Lease";
  if (pathname.startsWith("/my-maintenance")) return "Maintenance";
  if (pathname.startsWith("/pay-rent")) return "Pay Rent";
  if (pathname.startsWith("/settings")) return "Settings";
  return "";
};

const parseList = (payload) => {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload.results)) return payload.results;
  return [];
};

const normalizeTaskStatus = (raw) => {
  const status = `${raw || ""}`.toLowerCase();
  if (status === "needs_input") return "awaiting_input";
  return status || "pending";
};

const isPendingTaskStatus = (status) => {
  const normalized = normalizeTaskStatus(status);
  return normalized === "pending" || normalized === "awaiting_input" || normalized === "running";
};

function Layout({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { mode, toggleTheme } = useThemeMode();
  const {
    role,
    user,
    clearUser,
    organization,
    isVendor,
    isLandlord,
    isFS,
  } = useUser();
  const isDark = mode === "dark";
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const vertical = String(organization?.vertical || "property_management").toLowerCase();
  const verticalSettings = verticalConfig[vertical] || verticalConfig.property_management;
  const isTenant = role === "tenant";
  const isOwner = role === "owner";
  const sidebarNavigation = useMemo(() => {
    if (isOwner) {
      return {
        topNavigationItems: ownerNavItems,
        groups: [],
      };
    }
    if (isTenant) {
      return {
        topNavigationItems: [topNavItems[0], ...tenantNavItems],
        groups: [],
      };
    }
    if (isFS) {
      return {
        topNavigationItems: FS_TOP_NAV_ITEMS,
        groups: fieldServiceGroups,
      };
    }
    if (isVendor) {
      return {
        topNavigationItems: [],
        groups: [],
      };
    }
    return {
      topNavigationItems: [topNavItems[0]],
      groups: propertyManagementGroups,
    };
  }, [isOwner, isTenant, isVendor, isFS]);
  const topNavigationAccentColor = isFS ? verticalSettings.accentColor : null;
  const fsNavActiveColor = isFS ? verticalSettings.accentColor : null;
  const sidebarGroups = useMemo(
    () =>
      sidebarNavigation.groups.map((group) => ({
        ...group,
        items: group.items.filter((item) => item.enabled !== false),
      })),
    [sidebarNavigation.groups]
  );
  const normalizedInitialGroupState = useMemo(() => {
    const next = {};
    const initialPath = location.pathname;
    sidebarGroups.forEach((group) => {
      next[group.key] = group.items.some((item) => initialPath.startsWith(item.path.split("?")[0]));
    });
    return next;
  }, [sidebarGroups, location.pathname]);
  const [expandedGroups, setExpandedGroups] = useState(() => {
    return normalizedInitialGroupState;
  });
  useEffect(() => {
    setExpandedGroups((current) => ({ ...current, ...normalizedInitialGroupState }));
  }, [normalizedInitialGroupState]);

  const isActive = (path) => {
    const normalizedPath = String(path || "").trim();
    if (!normalizedPath) return false;
    if (normalizedPath.includes("?")) {
      const currentLocation = `${location.pathname}${location.search || ""}`;
      return currentLocation.startsWith(normalizedPath);
    }
    const basePath = normalizedPath.split("?")[0];
    return location.pathname.startsWith(basePath);
  };

  const pageTitle = getSectionTitle(location.pathname, isFS);

  const toggleGroup = (key) => {
    setExpandedGroups((current) => ({
      ...current,
      [key]: !current[key],
    }));
  };

  const navItemSx = (active, accentColor = theme.palette.primary.main, useFSAccent = false) => ({
    borderRadius: "8px",
    minHeight: 44,
    pl: "16px",
    pr: "12px",
    py: "8px",
    mx: "8px",
    gap: "12px",
    alignItems: "center",
    backgroundColor: active
      ? useFSAccent
        ? FS_NAV_ACTIVE_BG
        : alpha(accentColor, isDark ? 0.1 : 0.08)
      : "transparent",
    borderLeft: active ? "2px solid" : "2px solid transparent",
    borderColor: active ? (useFSAccent ? FS_NAV_ACTIVE_BORDER : accentColor) : "transparent",
    "&:hover": {
      backgroundColor: alpha(theme.palette.text.secondary, isDark ? 0.06 : 0.04),
      "& .MuiListItemIcon-root": { color: "text.primary" },
      "& .MuiTypography-root": { color: "text.primary" },
    },
    transition: "color 0.15s ease, background-color 0.15s ease",
  });

  const groupHeaderSx = {
    minHeight: 44,
    borderRadius: "6px",
    pl: "16px",
    pr: "12px",
    py: "8px",
    mx: "8px",
    gap: "12px",
    alignItems: "center",
    "&:hover": { backgroundColor: alpha(theme.palette.text.secondary, isDark ? 0.06 : 0.04) },
  };

  const navTextTypographyProps = {
    fontSize: 14,
    fontWeight: 400,
    lineHeight: 1.2,
  };

  const showCommandCenter = isLandlord && !isVendor && !Boolean(user?.vendor_profile);
  const [commandCenterOpen, setCommandCenterOpen] = useState(false);
  const [commandHistory, setCommandHistory] = useState([]);
  const [pendingTasks, setPendingTasks] = useState([]);
  const [queuedCommand, setQueuedCommand] = useState("");

  const groupHeaderTextSx = {
    fontSize: 14,
    fontWeight: 600,
    color: "#9ca3af",
  };

  const subItemTextTypographyProps = {
    fontSize: 13,
    fontWeight: 400,
    color: "#878C9E",
    lineHeight: 1.2,
  };

  const renderGroupNavItem = (item, options = {}) => {
    const isComingSoon = !!item.comingSoon;
    const disableComingSoonNav = isComingSoon && item.disableNavigation !== false;
    const active = isComingSoon && disableComingSoonNav ? false : isActive(item.path);
    const activeColor = options.accentColor || theme.palette.primary.main;
    const mutedColor = options.mutedColor || "rgba(255,255,255,0.25)";
    const chipColor = options.accentColor || "#7C5CFC";

    return (
      <ListItem key={item.path} disablePadding sx={{ px: 0, py: 0 }}>
        <ListItemButton
          onClick={options.onClick}
          {...(!disableComingSoonNav ? { component: Link, to: item.path } : { component: "div", disableRipple: true })}
          sx={{
            ...navItemSx(active, activeColor, isFS),
            pl: "40px",
            ...(disableComingSoonNav
              ? {
                  cursor: "default",
                  "& .MuiListItemIcon-root": { color: mutedColor },
                  "& .MuiTypography-root": { color: mutedColor },
                  "&:hover": {
                    backgroundColor: "transparent",
                    "& .MuiListItemIcon-root": { color: mutedColor },
                    "& .MuiTypography-root": { color: mutedColor },
                  },
                }
              : {}),
          }}
        >
          <ListItemIcon
            sx={{
              color: active
                ? activeColor
                : disableComingSoonNav
                ? mutedColor
                : isComingSoon
                ? chipColor
                : "text.secondary",
              minWidth: 24,
              "& svg": { fontSize: 24 },
            }}
          >
            {item.icon}
          </ListItemIcon>
          <ListItemText
            primary={
              <Box sx={{ display: "flex", alignItems: "center", width: "100%" }}>
                <Typography
                  sx={{
                    ...subItemTextTypographyProps,
                  color: disableComingSoonNav
                    ? mutedColor
                    : isComingSoon
                    ? chipColor
                    : active
                    ? activeColor
                    : "#878C9E",
                    fontWeight: active ? 500 : 400,
                  }}
                >
                  {item.label}
                </Typography>
                {isComingSoon && (
                  <Chip
                    size="small"
                    label="Soon"
                    sx={{
                      ml: 1,
                      height: 16,
                      "& .MuiChip-label": {
                        px: 0.75,
                        fontSize: "0.55rem",
                      },
                      backgroundColor: `${chipColor}25`,
                      color: chipColor,
                    }}
                  />
                )}
              </Box>
            }
          />
            </ListItemButton>
        </ListItem>
    );
  };

  const renderNavItem = (item, options = {}) => {
    const active = isActive(item.path);
    const activeColor = options.accentColor || theme.palette.primary.main;
    return (
      <ListItem disablePadding sx={{ px: 0, py: 0 }}>
        <ListItemButton
          component={Link}
          to={item.path}
          onClick={options.onClick}
          sx={navItemSx(active, activeColor, isFS)}
        >
          <ListItemIcon
            sx={{
              color: active ? activeColor : "text.secondary",
              minWidth: 24,
              "& svg": { fontSize: 24 },
            }}
          >
            {item.icon}
          </ListItemIcon>
          <ListItemText
            primary={item.label}
            primaryTypographyProps={{
              ...navTextTypographyProps,
              color: active ? activeColor : "text.secondary",
            }}
          />
        </ListItemButton>
      </ListItem>
    );
  };

  const renderVendorNavItem = (path, Icon, label, onClick = null) => {
    const active = isActive(path);
    return (
      <ListItem disablePadding sx={{ px: 0, py: 0 }}>
        <ListItemButton onClick={() => {
          if (onClick) {
            onClick();
          }
          navigate(path);
        }} sx={navItemSx(active)}>
          <ListItemIcon
            sx={{
              color: active ? "text.primary" : "text.secondary",
              minWidth: 24,
              "& svg": { fontSize: 24 },
            }}
          >
            {Icon}
          </ListItemIcon>
          <ListItemText
            primary={label}
            primaryTypographyProps={{
              ...navTextTypographyProps,
              color: active ? "text.primary" : "text.secondary",
            }}
          />
        </ListItemButton>
      </ListItem>
    );
  };

  const vendorName = user?.vendor_profile?.name || user?.vendor_profile?.vendor_name || "";
  const userRoleText = isVendor
    ? "Vendor"
    : isFS
    ? "Service Pro"
    : role === "owner"
    ? "Owner"
    : role === "tenant"
    ? "Tenant"
    : "Landlord";
  const firstName = (user?.first_name || "").trim();
  const fullName = firstName ? `${firstName} ${user?.last_name || ""}`.trim() : user?.username || "User";
  const orgName = isVendor && !isFS
    ? `${vendorName ? `${vendorName} ` : ""}Vendor Portal`
    : organization?.name || "";
  const [mobileOpen, setMobileOpen] = useState(false);
  const hasPendingTasks = pendingTasks.length > 0;

  const loadPendingTasks = useCallback(async () => {
    if (!showCommandCenter) {
      setPendingTasks([]);
      return [];
    }
    try {
      const pendingResponse = await getAgentTasks({ status: "pending" });
      const pendingOnly = parseList(pendingResponse?.data);
      setPendingTasks(pendingOnly);
      return pendingOnly;
    } catch (error) {
      try {
        const fallbackResponse = await getAgentTasks();
        const filtered = parseList(fallbackResponse?.data).filter((task) => isPendingTaskStatus(task?.status));
        setPendingTasks(filtered);
        return filtered;
      } catch (nestedError) {
        console.error("Failed to load command center pending tasks", nestedError);
        setPendingTasks([]);
        return [];
      }
    }
  }, [showCommandCenter]);

  const openCommandCenter = useCallback(() => {
    if (!showCommandCenter) return;
    setCommandCenterOpen(true);
  }, [showCommandCenter]);

  const closeCommandCenter = useCallback(() => {
    setCommandCenterOpen(false);
  }, []);

  const toggleCommandCenter = useCallback(() => {
    if (!showCommandCenter) return;
    setCommandCenterOpen((previous) => !previous);
  }, [showCommandCenter]);

  const runCommandInCenter = useCallback(
    (commandText = "") => {
      if (!showCommandCenter) return;
      const trimmed = `${commandText || ""}`.trim();
      if (trimmed) {
        setQueuedCommand(trimmed);
      }
      setCommandCenterOpen(true);
    },
    [showCommandCenter]
  );

  const consumeQueuedCommand = useCallback(() => {
    setQueuedCommand("");
  }, []);

  const handleDrawerItemClick = () => {
    if (isMobile) {
      setMobileOpen(false);
    }
  };
  const handleMobileMenuOpen = () => setMobileOpen(true);
  const handleMobileMenuClose = () => setMobileOpen(false);

  useEffect(() => {
    if (isMobile) {
      setMobileOpen(false);
    }
  }, [isMobile, location.pathname, location.search]);

  useEffect(() => {
    if (!showCommandCenter) {
      setCommandCenterOpen(false);
      setCommandHistory([]);
      setPendingTasks([]);
      setQueuedCommand("");
      return;
    }

    void loadPendingTasks();
    const timer = setInterval(() => {
      void loadPendingTasks();
    }, 30000);
    const onTaskUpdate = () => {
      void loadPendingTasks();
    };
    window.addEventListener("onyx-tasks-updated", onTaskUpdate);

    return () => {
      clearInterval(timer);
      window.removeEventListener("onyx-tasks-updated", onTaskUpdate);
    };
  }, [loadPendingTasks, showCommandCenter]);

  useEffect(() => {
    if (!showCommandCenter) return;
    const handleKeyDown = (event) => {
      const activeElement = document.activeElement;
      const tagName = activeElement?.tagName;
      const isTypingTarget =
        tagName === "INPUT" ||
        tagName === "TEXTAREA" ||
        activeElement?.isContentEditable ||
        activeElement?.getAttribute?.("contenteditable") === "true";

      if (event.key === "\\" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (isTypingTarget) return;
        event.preventDefault();
        setCommandCenterOpen((previous) => !previous);
      }

      if (event.key === "Escape" && commandCenterOpen) {
        event.preventDefault();
        setCommandCenterOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [commandCenterOpen, showCommandCenter]);

  useEffect(() => {
    if (!commandCenterOpen || !showCommandCenter) return;
    void loadPendingTasks();
  }, [commandCenterOpen, loadPendingTasks, showCommandCenter]);

  const commandCenterContextValue = useMemo(
    () => ({
      commandCenterOpen,
      pendingTasks,
      commandHistory,
      openCommandCenter,
      closeCommandCenter,
      toggleCommandCenter,
      runCommandInCenter,
      setCommandHistory,
    }),
    [
      closeCommandCenter,
      commandCenterOpen,
      commandHistory,
      openCommandCenter,
      pendingTasks,
      runCommandInCenter,
      setCommandHistory,
      toggleCommandCenter,
    ]
  );

  return (
    <CommandCenterContext.Provider value={commandCenterContextValue}>
      <Box
        sx={{
          display: "flex",
          minHeight: "100vh",
          bgcolor: "background.default",
          transition: "background-color 0.3s ease, color 0.3s ease",
          overflowX: "hidden",
        }}
      >
      <SEO noindex />
      <Drawer
        variant={isMobile ? "temporary" : "permanent"}
        open={isMobile ? mobileOpen : true}
        onClose={handleMobileMenuClose}
        ModalProps={{
          keepMounted: true,
        }}
        sx={{
          "& .MuiDrawer-paper": {
            width: drawerWidth,
            boxSizing: "border-box",
            borderRight: "1px solid",
            borderColor: "divider",
            backgroundColor: "background.default",
            color: "text.primary",
            transition: "background-color 0.3s ease, color 0.3s ease",
          },
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
          <Toolbar
            sx={{
              minHeight: 60,
              px: 2.2,
              pt: "16px",
              pb: 1.2,
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Tooltip title="Command Center (\\)" placement="right" disableInteractive>
              <Box
                onClick={showCommandCenter ? toggleCommandCenter : undefined}
                role={showCommandCenter ? "button" : undefined}
                tabIndex={showCommandCenter ? 0 : -1}
                onKeyDown={(event) => {
                  if (!showCommandCenter) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    toggleCommandCenter();
                  }
                }}
                sx={{
                  cursor: showCommandCenter ? "pointer" : "default",
                  borderRadius: 1.5,
                  px: 0.5,
                  py: 0.3,
                  transition: "all 0.3s ease",
                  "&:hover": {
                    filter: showCommandCenter ? "brightness(1.3)" : "none",
                  },
                  ...(showCommandCenter && hasPendingTasks
                    ? {
                        "@keyframes logoPulse": {
                          "0%": { boxShadow: "0 0 0 rgba(124, 58, 237, 0)" },
                          "50%": { boxShadow: "0 0 0 8px rgba(124, 58, 237, 0.16)" },
                          "100%": { boxShadow: "0 0 0 rgba(124, 58, 237, 0)" },
                        },
                        animation: "logoPulse 2s infinite",
                      }
                    : {}),
                  ...(showCommandCenter && commandCenterOpen
                    ? {
                        boxShadow: "0 0 20px rgba(124, 58, 237, 0.5)",
                      }
                    : {}),
                }}
              >
                <BrandLogo isDark={isDark} badgeLabel={verticalSettings.label} accentColor={verticalSettings.badgeColor} />
              </Box>
            </Tooltip>
            {orgName ? (
              <Typography variant="caption" sx={{ color: "text.secondary", fontSize: 11, mt: 0.3, textAlign: "center", mb: 1.5 }}>
                {orgName}
              </Typography>
            ) : null}
          </Toolbar>
          <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden" }}>
            {isVendor ? (
              <List sx={{ py: 0, minHeight: 0 }}>
                {renderVendorNavItem(
                  "/vendor-portal",
                  <DashboardIcon />,
                  "Dashboard",
                  handleDrawerItemClick
                )}
                {renderVendorNavItem(
                  "/vendor-portal/work-orders",
                  <BuildIcon />,
                  "Work Orders",
                  handleDrawerItemClick
                )}
                {renderVendorNavItem(
                  "/vendor-portal/invoices",
                  <Receipt />,
                  "Invoices",
                  handleDrawerItemClick
                )}
                {renderVendorNavItem(
                  "/vendor-portal/profile",
                  <Person />,
                  "Profile",
                  handleDrawerItemClick
                )}
              </List>
            ) : (
              <List sx={{ py: 0, minHeight: 0 }}>
                {sidebarNavigation.topNavigationItems.map((item) =>
                  renderNavItem(
                    item,
                    topNavigationAccentColor
                      ? { accentColor: topNavigationAccentColor, onClick: handleDrawerItemClick }
                      : { onClick: handleDrawerItemClick }
                  )
                )}
              </List>
            )}

            {sidebarGroups.length ? (
              <>
                {sidebarGroups.map((group) => {
                const isExpanded = expandedGroups[group.key];
                return (
                  <Box key={group.key}>
                    <Divider sx={{ borderColor: "rgba(255,255,255,0.06)", mx: "8px", my: 0.5 }} />
                    <List sx={{ py: 0, mt: 0 }}>
                      <ListItem disablePadding sx={{ px: 0, py: 0 }}>
                        <ListItemButton
                          disableRipple
                          onClick={() => toggleGroup(group.key)}
                          sx={groupHeaderSx}
                        >
                          <ListItemIcon
                            sx={{
                              color: "#6b7280",
                              minWidth: 24,
                              "& svg": { fontSize: 24 },
                            }}
                          >
                            {group.headerIcon}
                          </ListItemIcon>
                          <ListItemText
                            primary={group.label}
                            primaryTypographyProps={groupHeaderTextSx}
                            sx={{ mr: 0.7 }}
                          />
                          {isExpanded ? (
                            <ExpandLessIcon sx={{ fontSize: 20, color: "#6b7280" }} />
                          ) : (
                            <ExpandMoreIcon sx={{ fontSize: 20, color: "#6b7280" }} />
                          )}
                        </ListItemButton>
                      </ListItem>
                      <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                        <List disablePadding>
                          {group.items.map((item) =>
                            renderGroupNavItem(
                              item,
                              fsNavActiveColor
                                ? { accentColor: fsNavActiveColor, onClick: handleDrawerItemClick }
                                : { onClick: handleDrawerItemClick }
                            )
                          )}
                        </List>
                      </Collapse>
                    </List>
                  </Box>
                );
              })}
              </>
            ) : null}
          </Box>

          <Box sx={{ px: 1.8, py: 1.2, mt: "auto" }}>
            <Divider sx={{ borderColor: "rgba(255,255,255,0.06)", mx: "8px" }} />
            <Box
              sx={{
                mt: 1.2,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1.2,
              }}
            >
              <Avatar sx={{ width: 26, height: 26, bgcolor: "divider", fontSize: "0.75rem", color: "text.secondary" }}>
                {(user?.first_name || user?.username || "U").slice(0, 1).toUpperCase()}
              </Avatar>
              <Box sx={{ flex: 1 }}>
                <Typography variant="body2" sx={{ fontSize: 13, fontWeight: 500, color: "#fff", lineHeight: 1.1 }}>
                  {fullName}
                </Typography>
              </Box>
              <IconButton
                aria-label="Logout"
                onClick={() => {
                  logout();
                  clearUser();
                  navigate("/login", { replace: true });
                }}
                size="small"
                sx={{
                  color: "#6b7280",
                  "&:hover": {
                    color: "#fff",
                    backgroundColor: "transparent",
                  },
                }}
              >
                <LogoutIcon fontSize="small" />
              </IconButton>
            </Box>
            <Typography sx={{ fontSize: 11, color: "#6b7280", mt: 0.6, pl: 2.6 }}>{userRoleText}</Typography>
          </Box>
        </Box>
      </Drawer>

        <Box
          component="main"
          sx={{
            flexGrow: 1,
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
            ml: { xs: 0, md: `${drawerWidth}px` },
          }}
        >
        <Box
          sx={{
            px: { xs: 2, md: 2.5 },
            py: 1.2,
            borderBottom: "1px solid",
            borderColor: "divider",
            display: "flex",
            alignItems: { xs: "flex-start", md: "center" },
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 1.2,
          }}
        >
          <Typography
            sx={{
              fontSize: 15,
              fontWeight: 600,
              color: "text.primary",
              flex: 1,
              minWidth: 0,
            }}
          >
            {pageTitle}
          </Typography>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: { xs: "flex-end", md: "flex-end" },
              gap: 1,
              flexWrap: "wrap",
              width: { xs: "100%", md: "auto" },
            }}
          >
            {isMobile ? (
              <IconButton
                aria-label="Open navigation"
                edge="start"
                color="inherit"
                onClick={handleMobileMenuOpen}
                size="small"
              >
                <MenuIcon />
              </IconButton>
            ) : null}
            <IconButton
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              onClick={toggleTheme}
              size="small"
              sx={{
                color: "text.secondary",
                transition: "color 0.2s ease, background-color 0.2s ease",
                "&:hover": {
                  color: "text.primary",
                  backgroundColor: "action.hover",
                },
              }}
            >
              {isDark ? <LightModeIcon /> : <DarkModeIcon />}
            </IconButton>
            <NotificationBell />
            <Avatar sx={{ width: 28, height: 28, bgcolor: "divider", fontSize: "0.75rem", color: "text.secondary" }}>
              {(user?.first_name || user?.username || "U").slice(0, 1).toUpperCase()}
            </Avatar>
          </Box>
          </Box>
          <Box sx={{ p: { xs: 2, md: 2.5 }, minWidth: 0 }}>{children}</Box>
        </Box>

        {showCommandCenter ? (
          <Fab
            onClick={openCommandCenter}
            aria-label="Open command center"
            sx={{
              position: "fixed",
              bottom: 24,
              right: 24,
              bgcolor: "#7c3aed",
              display: { xs: "flex", md: "none" },
              zIndex: 1100,
              border: commandCenterOpen ? "1px solid rgba(196, 181, 253, 0.9)" : "1px solid rgba(255,255,255,0.22)",
              boxShadow: commandCenterOpen
                ? "0 0 20px rgba(124,58,237,0.6)"
                : hasPendingTasks
                ? "0 0 16px rgba(124,58,237,0.45)"
                : undefined,
              "&:hover": {
                bgcolor: "#6d28d9",
              },
            }}
          >
            <img src="/logo-icon.png" width={28} height={28} alt="Onyx Command Center" />
          </Fab>
        ) : null}

        {showCommandCenter ? (
          <CommandCenter
            open={commandCenterOpen}
            onClose={closeCommandCenter}
            pendingTasks={pendingTasks}
            commandHistory={commandHistory}
            setCommandHistory={setCommandHistory}
            queuedCommand={queuedCommand}
            onConsumeQueuedCommand={consumeQueuedCommand}
            onRefreshPendingTasks={loadPendingTasks}
            onPendingTasksChange={setPendingTasks}
          />
        ) : null}
      </Box>
    </CommandCenterContext.Provider>
  );
}

export default Layout;
