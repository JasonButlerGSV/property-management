import AccountBalanceOutlinedIcon from "@mui/icons-material/AccountBalanceOutlined";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import AssignmentIcon from "@mui/icons-material/Assignment";
import AssignmentIndOutlinedIcon from "@mui/icons-material/AssignmentIndOutlined";
import CampaignRoundedIcon from "@mui/icons-material/CampaignRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";
import ChatBubbleOutlineOutlinedIcon from "@mui/icons-material/ChatBubbleOutlineOutlined";
import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import CampaignIcon from "@mui/icons-material/Campaign";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import DescriptionIcon from "@mui/icons-material/Description";
import BuildOutlinedIcon from "@mui/icons-material/BuildOutlined";
import BuildRoundedIcon from "@mui/icons-material/BuildRounded";
import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import LocalShippingIcon from "@mui/icons-material/LocalShipping";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import PeopleOutlineIcon from "@mui/icons-material/PeopleOutline";
import Person from "@mui/icons-material/Person";
import PersonSearchOutlinedIcon from "@mui/icons-material/PersonSearchOutlined";
import RateReviewIcon from "@mui/icons-material/RateReview";
import ShareOutlinedIcon from "@mui/icons-material/ShareOutlined";
import FolderOutlinedIcon from "@mui/icons-material/FolderOutlined";
import HomeWorkOutlinedIcon from "@mui/icons-material/HomeWorkOutlined";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import SmartToyIcon from "@mui/icons-material/SmartToy";
import LightModeIcon from "@mui/icons-material/LightMode";
import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import GroupOutlinedIcon from "@mui/icons-material/GroupOutlined";
import AssignmentTurnedInIcon from "@mui/icons-material/AssignmentTurnedIn";
import ReceiptOutlinedIcon from "@mui/icons-material/ReceiptOutlined";
import SettingsOutlinedIcon from "@mui/icons-material/SettingsOutlined";
import StorefrontOutlinedIcon from "@mui/icons-material/StorefrontOutlined";
import VerifiedUserOutlinedIcon from "@mui/icons-material/VerifiedUserOutlined";
import ContentCopyOutlinedIcon from "@mui/icons-material/ContentCopyOutlined";
import {
  Alert,
  Avatar,
  Chip,
  Box,
  Collapse,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Snackbar,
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
import FloatingStone from "./FloatingStone";

const drawerWidth = 190;
const ACCOUNTING_FINANCE_LABELS = new Set([
  "accounting",
  "chart of accounts",
  "journal entries",
  "reports",
  "bank accounts",
  "transactions",
]);

const isAccountingSuiteFinanceItem = (item) => {
  const path = String(item?.path || "")
    .split("?")[0]
    .toLowerCase();
  const label = String(item?.label || "").trim().toLowerCase();
  if (path.startsWith("/accounting") || path.startsWith("/banking")) return true;
  return ACCOUNTING_FINANCE_LABELS.has(label);
};

const buildFinanceItemsForPlan = (items, hasEnterpriseAccounting) => {
  if (hasEnterpriseAccounting) return items;
  return items.filter((item) => !isAccountingSuiteFinanceItem(item));
};

const topNavItems = [
  { label: "Command Center", path: "/dashboard", icon: <DashboardOutlinedIcon /> },
];

const tenantNavItems = [
  { label: "My Lease", path: "/my-lease", icon: <AssignmentTurnedInIcon /> },
  { label: "Pay Rent", path: "/pay-rent", icon: <PaymentsOutlinedIcon /> },
  { label: "Maintenance", path: "/my-maintenance", icon: <BuildOutlinedIcon /> },
  { label: "Messages", path: "/messages", icon: <ChatBubbleOutlineOutlinedIcon /> },
];

const ownerNavItems = [
  { label: "Dashboard", path: "/owner/dashboard", icon: <DashboardOutlinedIcon /> },
  { label: "Properties", path: "/owner/properties", icon: <HomeWorkOutlinedIcon /> },
  { label: "Financials", path: "/owner/financials", icon: <AccountBalanceOutlinedIcon /> },
  { label: "Statements", path: "/owner/statements", icon: <DescriptionIcon /> },
  { label: "Documents", path: "/owner/documents", icon: <FolderOutlinedIcon /> },
];

const FINANCE_MODULE_GROUP = {
  key: "finance",
  label: "Finance",
  headerIcon: <AccountBalanceWalletOutlinedIcon />,
  items: [
    { label: "Payments", path: "/payments", icon: <PaymentsOutlinedIcon /> },
    { label: "Expenses", path: "/bills", icon: <ReceiptOutlinedIcon /> },
    { label: "Accounting", path: "/accounting", icon: <MenuBookOutlinedIcon /> },
    { label: "Banking", path: "/banking", icon: <AccountBalanceIcon /> },
  ],
};

const MARKETING_GROUP = {
  key: "marketing",
  label: "Marketing",
  headerIcon: <CampaignRoundedIcon />,
  items: [
    { label: "Listings", path: "/listings", icon: <HomeWorkOutlinedIcon /> },
    { label: "Syndication", path: "/syndication", icon: <ShareOutlinedIcon /> },
    { label: "Leads", path: "/leads", icon: <PersonSearchOutlinedIcon /> },
  ],
};

const LEASING_GROUP = {
  key: "leasingPipeline",
  label: "Leasing",
  headerIcon: <DescriptionRoundedIcon />,
  items: [
    { label: "Applications", path: "/applications", icon: <AssignmentIndOutlinedIcon /> },
    { label: "Leases", path: "/leases", icon: <AssignmentIcon /> },
  ],
};

const PM_OPERATIONS_GROUP = {
  key: "operations",
  label: "Operations",
  headerIcon: <BuildRoundedIcon />,
  items: [
    { label: "Properties", path: "/properties", icon: <HomeWorkIcon /> },
    { label: "Tenants", path: "/tenants", icon: <GroupOutlinedIcon /> },
    { label: "Maintenance", path: "/maintenance", icon: <BuildOutlinedIcon /> },
    { label: "Vendors", path: "/vendors", icon: <StorefrontOutlinedIcon /> },
    { label: "Documents", path: "/documents", icon: <FolderOutlinedIcon /> },
    { label: "Templates", path: "/templates", icon: <ContentCopyOutlinedIcon /> },
    { label: "Messages", path: "/messages", icon: <ChatBubbleOutlineOutlinedIcon /> },
  ],
};

const AI_AGENTS_GROUP = {
  key: "aiAgents",
  label: "Agents",
  headerIcon: <SmartToyIcon />,
  path: "/agents",
};

const FS_OPERATIONS_GROUP = {
  key: "operations",
  label: "Operations",
  headerIcon: <BuildRoundedIcon />,
  items: [
    { label: "Properties", path: "/properties", icon: <HomeWorkIcon /> },
    { label: "Schedule", path: "/fs/schedule", icon: <CalendarMonthIcon />, enabled: true },
    { label: "Dispatch", path: "/fs/dispatch", icon: <LocalShippingIcon />, enabled: true },
    { label: "Jobs", path: "/fs/jobs", icon: <BuildOutlinedIcon />, enabled: true },
    { label: "Customers", path: "/fs/customers", icon: <GroupOutlinedIcon />, enabled: true },
    { label: "Technicians", path: "/fs/technicians", icon: <PeopleOutlineIcon />, enabled: true },
    { label: "Messages", path: "/messages", icon: <ChatBubbleOutlineOutlinedIcon />, enabled: true },
    { label: "Documents", path: "/documents", icon: <FolderOutlinedIcon />, enabled: true },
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
  headerIcon: <ReceiptOutlinedIcon />,
  items: [
    { label: "Leads", path: "/leads", icon: <PersonSearchOutlinedIcon />, enabled: true },
    { label: "Estimates / Quotes", path: "/fs/estimates", icon: <ReceiptOutlinedIcon />, enabled: true },
    { label: "Pricebook", path: "/fs/pricebook", icon: <MenuBookOutlinedIcon />, enabled: true },
    { label: "Service Agreements", path: "/fs/service-agreements", icon: <AssignmentIcon />, enabled: true },
  ],
};

const FS_FINANCE_GROUP = {
  key: "finance",
  label: "Finance",
  headerIcon: <AccountBalanceWalletOutlinedIcon />,
  items: [
    { label: "Payments", path: "/payments", icon: <PaymentsOutlinedIcon />, enabled: true },
    { label: "Expenses", path: "/fs/bills", icon: <ReceiptOutlinedIcon />, enabled: true },
    { label: "Accounting", path: "/accounting", icon: <MenuBookOutlinedIcon />, enabled: true },
  ],
};

const FS_TOP_NAV_ITEMS = [{ label: "Command Center", path: "/fs/dashboard", icon: <DashboardOutlinedIcon /> }];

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
  if (pathname.startsWith("/bills-vendors")) return "Expenses";
  if (pathname.startsWith("/bills")) return "Expenses";
  if (pathname.startsWith("/fs/bills")) return "Expenses";
  if (pathname.startsWith("/accounting")) return "Finance";
  if (pathname.startsWith("/upgrade")) return "Finance";
  if (pathname.startsWith("/banking")) return "Finance";
  if (pathname.startsWith("/payments")) return "Finance";
  if (pathname.startsWith("/owner/dashboard")) return "Owner Dashboard";
  if (pathname.startsWith("/owner/properties")) return "Owner Properties";
  if (pathname.startsWith("/owner/financials")) return "Owner Financials";
  if (pathname.startsWith("/owner/statements")) return "Owner Statements";
  if (pathname.startsWith("/owner/documents")) return "Owner Documents";
  if (pathname.startsWith("/fs")) return "Operations";
  const marketing = ["/listings", "/syndication", "/leads"];
  const leasing = ["/applications", "/leases"];
  const operations = ["/tenants", "/maintenance", "/documents", "/templates", "/messages", "/vendors", "/my-maintenance"];
  const finance = ["/payments", "/bills", "/accounting", "/banking"];
  const aiAgents = ["/agents"];

  if (pathname === "/dashboard") return "Dashboard";
  if (aiAgents.some((path) => pathname.startsWith(path))) return "Agents";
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
    isReadOnly,
  } = useUser();
  const isDark = mode === "dark";
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const vertical = String(organization?.vertical || "property_management").toLowerCase();
  const verticalSettings = verticalConfig[vertical] || verticalConfig.property_management;
  const navAccentColor = isFS ? verticalSettings.accentColor : theme.palette.primary.main;
  const sidebarColors = useMemo(
    () => ({
      background: isDark ? "#0d0d14" : "#ffffff",
      textPrimary: isDark ? "#e8e8ec" : "#111118",
      textSecondary: isDark ? "#888888" : "#444444",
      sectionLabel: isDark ? "#666666" : "#888888",
      border: isDark ? "rgba(255,255,255,0.06)" : "#e0e0e4",
      hover: isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.02)",
      activeBackground: isDark
        ? isFS
          ? alpha(navAccentColor, 0.12)
          : "rgba(124,58,237,0.12)"
        : isFS
          ? alpha(navAccentColor, 0.06)
          : "rgba(124,58,237,0.06)",
      activeText: isFS ? navAccentColor : isDark ? "#c4b5fd" : "#7c3aed",
      muted: isDark ? "rgba(255,255,255,0.25)" : "rgba(17,17,24,0.45)",
    }),
    [isDark, isFS, navAccentColor]
  );
  const isTenant = role === "tenant";
  const isOwner = role === "owner";
  const isAdminRole = role === "admin";
  const isManagerRole = role === "manager";
  const isAccountantRole = role === "accountant";
  const isMaintenanceRole = role === "maintenance";
  const isReadOnlyRole = role === "readonly" || Boolean(isReadOnly);
  const planRaw = organization?.plan_name || organization?.plan?.name || organization?.plan || user?.organization?.plan_name || user?.organization?.plan?.name || user?.organization?.plan;
  const normalizedPlan = `${planRaw || ""}`.trim();
  const lowerPlan = normalizedPlan.toLowerCase();
  const hasEnterpriseAccounting = lowerPlan === "enterprise";
  const propertyManagementGroupsForPlan = useMemo(
    () =>
      [
        AI_AGENTS_GROUP,
        MARKETING_GROUP,
        LEASING_GROUP,
        PM_OPERATIONS_GROUP,
        FINANCE_MODULE_GROUP,
      ].map((group) => {
        if (group.key !== "finance") return group;
        return {
          ...group,
          items: buildFinanceItemsForPlan(group.items, hasEnterpriseAccounting),
        };
      }),
    [hasEnterpriseAccounting]
  );
  const fieldServiceGroupsForPlan = useMemo(
    () =>
      [FS_MARKETING_GROUP, FS_SALES_GROUP, FS_OPERATIONS_GROUP, FS_FINANCE_GROUP].map((group) => {
        if (group.key !== "finance") return group;
        return {
          ...group,
          items: buildFinanceItemsForPlan(group.items, hasEnterpriseAccounting),
        };
      }),
    [hasEnterpriseAccounting]
  );
  const pmFinanceOnlyGroups = useMemo(
    () => propertyManagementGroupsForPlan.filter((group) => group.key === "finance"),
    [propertyManagementGroupsForPlan]
  );
  const pmMaintenanceOnlyGroups = useMemo(() => {
    const operationsGroup = propertyManagementGroupsForPlan.find((group) => group.key === "operations");
    if (!operationsGroup) return [];
    return [
      {
        ...operationsGroup,
        items: operationsGroup.items.filter((item) =>
          ["/maintenance", "/vendors", "/properties"].includes(item.path)
        ),
      },
    ];
  }, [propertyManagementGroupsForPlan]);
  const sidebarNavigation = useMemo(() => {
    const coreTopNavItems = [...topNavItems];
    if (isOwner) {
      return {
        topNavigationItems: ownerNavItems,
        groups: [],
      };
    }
    if (isTenant) {
      return {
        topNavigationItems: [...coreTopNavItems, ...tenantNavItems],
        groups: [],
      };
    }
    if (isFS) {
      return {
        topNavigationItems: FS_TOP_NAV_ITEMS,
        groups: fieldServiceGroupsForPlan,
      };
    }
    if (isVendor) {
      return {
        topNavigationItems: [],
        groups: [],
      };
    }
    if (isAccountantRole) {
      return {
        topNavigationItems: coreTopNavItems,
        groups: pmFinanceOnlyGroups,
      };
    }
    if (isMaintenanceRole) {
      return {
        topNavigationItems: coreTopNavItems,
        groups: pmMaintenanceOnlyGroups,
      };
    }
    if (isReadOnlyRole || isAdminRole || isManagerRole) {
      return {
        topNavigationItems: coreTopNavItems,
        groups: propertyManagementGroupsForPlan,
      };
    }
    return {
      topNavigationItems: coreTopNavItems,
      groups: [],
    };
  }, [
    fieldServiceGroupsForPlan,
    isAccountantRole,
    isAdminRole,
    isFS,
    isMaintenanceRole,
    isManagerRole,
    isOwner,
    isReadOnlyRole,
    isTenant,
    isVendor,
    pmFinanceOnlyGroups,
    pmMaintenanceOnlyGroups,
    propertyManagementGroupsForPlan,
  ]);
  const topNavigationAccentColor = isFS ? verticalSettings.accentColor : null;
  const fsNavActiveColor = isFS ? verticalSettings.accentColor : null;
  const sidebarGroups = useMemo(
    () =>
      sidebarNavigation.groups.map((group) => ({
        ...group,
        ...(Array.isArray(group.items)
          ? {
              items: group.items.filter((item) => item.enabled !== false),
            }
          : {}),
      })),
    [sidebarNavigation.groups]
  );
  const normalizedInitialGroupState = useMemo(() => {
    const next = {};
    const initialPath = location.pathname;
    sidebarGroups.forEach((group) => {
      if (Array.isArray(group.items)) {
        next[group.key] = group.items.some((item) => initialPath.startsWith(item.path.split("?")[0]));
      } else {
        next[group.key] = false;
      }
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

  const navItemSx = (active, accentColor = sidebarColors.activeText, useFSAccent = false) => ({
    borderRadius: "8px",
    minHeight: 34,
    pl: "12px",
    pr: "12px",
    py: "6px",
    mx: "6px",
    gap: "10px",
  alignItems: "center",
    backgroundColor: active
      ? isDark
        ? useFSAccent
          ? alpha(navAccentColor, 0.12)
          : sidebarColors.activeBackground
        : "#f3f4f7"
      : "transparent",
    boxShadow: "none",
    "&:hover": {
      backgroundColor: isDark ? sidebarColors.hover : "rgba(124,58,237,0.08)",
      "& .MuiListItemIcon-root": {
        color: isDark ? sidebarColors.textPrimary : "#7C3AED",
      },
      "& .MuiTypography-root": {
        color: isDark ? sidebarColors.textPrimary : "#7C3AED",
      },
    },
    "&:active, &:focus-visible": {
      backgroundColor: isDark ? sidebarColors.hover : "#f3f4f7",
      "& .MuiListItemIcon-root": {
        color: isDark ? sidebarColors.textPrimary : "#7C3AED",
      },
      "& .MuiTypography-root": {
        color: isDark ? sidebarColors.textPrimary : "#7C3AED",
      },
    },
    transition: "all 0.15s ease",
  });

  const groupHeaderSx = {
    minHeight: 30,
    borderRadius: "6px",
    pl: "12px",
    pr: "12px",
    py: "4px",
    mx: "6px",
    mt: 1.5,
    mb: 0.25,
    gap: "10px",
    alignItems: "center",
    "&:hover": {
      backgroundColor: "transparent",
      "& .MuiTypography-root": { color: isDark ? sidebarColors.sectionLabel : "#7C3AED" },
    },
  };

  const navTextTypographyProps = {
    fontSize: 12,
    fontWeight: 400,
    lineHeight: 1.2,
  };

  const showCommandCenter = isLandlord && !isVendor && !Boolean(user?.vendor_profile);
  const [commandCenterOpen, setCommandCenterOpen] = useState(false);
  const [commandHistory, setCommandHistory] = useState([]);
  const [pendingTasks, setPendingTasks] = useState([]);
  const [queuedCommand, setQueuedCommand] = useState("");

  const groupHeaderTextSx = {
    fontSize: 10,
    fontWeight: 600,
    color: isDark ? sidebarColors.sectionLabel : "#C4B5FD",
    letterSpacing: "0.1em",
    textTransform: "uppercase",
    transition: "color 0.15s ease",
  };

    const subItemTextTypographyProps = {
    fontSize: 12,
    fontWeight: 400,
    color: isDark ? sidebarColors.textSecondary : "#94A3B8",
    lineHeight: 1.2,
  };

  const renderGroupNavItem = (item, options = {}) => {
    const isComingSoon = !!item.comingSoon;
    const hasCustomBadge = Boolean(item.badgeLabel);
    const disableComingSoonNav = isComingSoon && item.disableNavigation !== false;
    const active = isComingSoon && disableComingSoonNav ? false : isActive(item.path);
    const activeColor = options.accentColor || sidebarColors.activeText;
    const mutedColor = options.mutedColor || sidebarColors.muted;
    const chipColor = options.accentColor || sidebarColors.activeText;

    return (
      <ListItem key={item.path} disablePadding sx={{ px: 0, py: 0 }}>
        <ListItemButton
          onClick={options.onClick}
          disableRipple
          {...(!disableComingSoonNav ? { component: Link, to: item.path } : { component: "div", disableRipple: true })}
          sx={{
            ...navItemSx(active, activeColor, isFS),
            pl: "12px",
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
                ? isDark
                  ? sidebarColors.activeText
                  : "#7C3AED"
                : disableComingSoonNav
                ? mutedColor
                : isComingSoon
                ? chipColor
                : isDark
                ? sidebarColors.textSecondary
                : "#94A3B8",
              opacity: active ? 1 : disableComingSoonNav ? 1 : isDark ? 1 : 0.55,
              minWidth: 24,
               "& svg": { fontSize: 18 },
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
                  ? isDark
                    ? sidebarColors.activeText
                    : "#7C3AED"
                  : isDark
                  ? sidebarColors.textSecondary
                  : "#94A3B8",
                fontWeight: active ? 600 : 400,
                  }}
                >
                  {item.label}
                </Typography>
                {hasCustomBadge ? (
                  <Chip
                    size="small"
                    label={item.badgeLabel}
                    sx={{
                      ml: 1,
                      height: 16,
                      borderRadius: "999px",
                      "& .MuiChip-label": {
                        px: 0.75,
                        fontSize: "0.55rem",
                        fontWeight: 500,
                      },
                      backgroundColor: isDark
                        ? isFS
                          ? alpha(navAccentColor, 0.24)
                          : "rgba(124,58,237,0.24)"
                        : isFS
                          ? alpha(navAccentColor, 0.12)
                          : "rgba(124,58,237,0.12)",
                      color: isFS ? navAccentColor : isDark ? "#c4b5fd" : "#7c3aed",
                    }}
                  />
                ) : null}
                {isComingSoon && !hasCustomBadge ? (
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
                ) : null}
              </Box>
            }
          />
            </ListItemButton>
        </ListItem>
    );
  };

  const renderNavItem = (item, options = {}) => {
    const active = isActive(item.path);
    const activeColor = options.accentColor || sidebarColors.activeText;
    return (
      <ListItem disablePadding sx={{ px: 0, py: 0 }}>
        <ListItemButton
          disableRipple
          component={Link}
          to={item.path}
          onClick={options.onClick}
          sx={navItemSx(active, activeColor, isFS)}
        >
          {item.icon ? (
            <ListItemIcon
              sx={{
                color: active
                  ? isDark
                    ? activeColor
                    : "#7C3AED"
                  : isDark
                ? sidebarColors.textSecondary
                : "#94A3B8",
                opacity: active ? 1 : isDark ? 1 : 0.55,
                minWidth: 24,
               "& svg": { fontSize: 18 },
                }}
              >
              {item.icon}
            </ListItemIcon>
          ) : null}
          <ListItemText
            primary={item.label}
            primaryTypographyProps={{
              ...navTextTypographyProps,
              color: active
                ? isDark
                  ? activeColor
                  : "#7C3AED"
                : isDark
                ? sidebarColors.textSecondary
                : "#64748B",
              fontWeight: active ? 600 : 400,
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
        <ListItemButton disableRipple onClick={() => {
          if (onClick) {
            onClick();
          }
          navigate(path);
        }} sx={navItemSx(active)}>
          <ListItemIcon
            sx={{
              color: active ? (isDark ? sidebarColors.activeText : "#7C3AED") : isDark ? sidebarColors.textSecondary : "#94A3B8",
              opacity: active ? 1 : isDark ? 1 : 0.55,
              minWidth: 24,
              "& svg": { fontSize: 18 },
            }}
          >
            {Icon}
          </ListItemIcon>
          <ListItemText
            primary={label}
            primaryTypographyProps={{
              ...navTextTypographyProps,
              color: active ? (isDark ? sidebarColors.activeText : "#7C3AED") : isDark ? sidebarColors.textSecondary : "#64748B",
              fontWeight: active ? 600 : 400,
            }}
          />
        </ListItemButton>
      </ListItem>
    );
  };

  const vendorName = user?.vendor_profile?.name || user?.vendor_profile?.vendor_name || "";
  const planLabels = {
    free: "Free",
    basic: "Basic",
    starter: "Starter",
    pro: "Pro",
    enterprise: "Enterprise",
  };
  const planLabel = normalizedPlan
    ? planLabels[lowerPlan] || normalizedPlan.charAt(0).toUpperCase() + normalizedPlan.slice(1)
    : "";
  const isOrgAdmin = Boolean(user?.is_org_admin);
  const isLandlordRole = Boolean(user?.is_landlord) || Boolean(user?.isLandlord) || role === "admin" || role === "manager";
  const isTenantRole = Boolean(user?.is_tenant) || Boolean(user?.isTenant) || role === "tenant";
  const canAccessSettings =
    !isVendor && !isTenant && (isFS || ["admin", "manager", "readonly"].includes(role || ""));
  const userRoleText = isVendor
    ? "Vendor"
    : isFS
    ? "Service Pro"
    : role === "manager"
    ? "Manager"
    : role === "accountant"
    ? "Accountant"
    : role === "maintenance"
    ? "Maintenance"
    : role === "readonly"
    ? "Read Only"
    : isOrgAdmin
    ? "Admin"
    : isLandlordRole
    ? "Manager"
    : isTenantRole
    ? "Tenant"
    : planLabel
    ? planLabel
    : "Member";
  const firstName = (user?.first_name || "").trim();
  const fullName = firstName ? `${firstName} ${user?.last_name || ""}`.trim() : user?.username || user?.email || "User";
  const userEmail = user?.email || "";
  const orgName = isVendor && !isFS
    ? `${vendorName ? `${vendorName} ` : ""}Vendor Portal`
    : organization?.name || "";
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuAnchorEl, setUserMenuAnchorEl] = useState(null);
  const userMenuOpen = Boolean(userMenuAnchorEl);
  const [apiErrorToast, setApiErrorToast] = useState({
    open: false,
    message: "",
    severity: "error",
  });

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
  const handleUserMenuOpen = (event) => setUserMenuAnchorEl(event.currentTarget);
  const handleUserMenuClose = () => setUserMenuAnchorEl(null);
  const handleCloseApiErrorToast = (_, reason) => {
    if (reason === "clickaway") return;
    setApiErrorToast((current) => ({ ...current, open: false }));
  };

  useEffect(() => {
    if (isMobile) {
      setMobileOpen(false);
    }
  }, [isMobile, location.pathname, location.search]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const handleApiError = (event) => {
      const detail = event?.detail || {};
      setApiErrorToast({
        open: true,
        message: detail.message || "Something went wrong. Please try again.",
        severity: detail.severity || "error",
      });
    };

    window.addEventListener("api-error", handleApiError);
    return () => {
      window.removeEventListener("api-error", handleApiError);
    };
  }, []);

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
        tagName === "SELECT" ||
        activeElement?.isContentEditable ||
        activeElement?.getAttribute?.("contenteditable") === "true";

      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey) {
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
            backgroundColor: isDark ? sidebarColors.background : "transparent",
            backgroundImage: isDark ? "none" : "linear-gradient(180deg, #FAFBFF 0%, #F3F1F9 100%)",
            borderRight: isDark ? "none" : "1px solid rgba(124, 58, 237, 0.08)",
            boxShadow: isDark ? "none" : "0 1px 3px rgba(0,0,0,0.04), 0 8px 24px rgba(124,58,237,0.04)",
            color: sidebarColors.textPrimary,
            transition: "background-color 0.3s ease, color 0.3s ease",
          },
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
          <Toolbar
            sx={{
              minHeight: 46,
              px: 1.5,
              pt: "10px",
              pb: 0.6,
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Tooltip title="Command Center (/)" placement="right" disableInteractive>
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
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "1px solid",
                  borderColor:
                    showCommandCenter && commandCenterOpen
                      ? isFS
                        ? alpha(navAccentColor, 0.5)
                        : "rgba(124,58,237,0.5)"
                      : "transparent",
                  transition: "border-color 0.2s ease, background-color 0.2s ease",
                  "&:hover": {
                    backgroundColor: showCommandCenter ? sidebarColors.hover : "transparent",
                  },
                }}
              >
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    height: 28,
                  }}
                >
                  <svg width={20} height={20} viewBox="0 0 56 56" fill="none" style={{ flexShrink: 0 }}>
                    <rect
                      x="28"
                      y="4"
                      width="34"
                      height="34"
                      rx="5"
                      transform="rotate(45 28 4)"
                      fill={isFS ? navAccentColor : isDark ? "#111827" : "#7C3AED"}
                    />
                    <rect
                      x="28"
                      y="12"
                      width="22.5"
                      height="22.5"
                      rx="3"
                      transform="rotate(45 28 12)"
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="1.8"
                    />
                  </svg>
                  <Typography
                    component="span"
                    sx={{
                      ml: 0.8,
                      color: isDark ? "#e8e8ec" : "#111118",
                      fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      fontWeight: 600,
                      fontSize: 21,
                      letterSpacing: "-0.5px",
                      lineHeight: 1,
                    }}
                  >
                    onyx
                  </Typography>
                  <Box
                    component="span"
                    sx={{
                      mx: 1.1,
                      width: "1px",
                      height: 20,
                      backgroundColor: isDark ? "#3a3a48" : "#d0d0d4",
                    }}
                  />
                  <Typography
                    component="span"
                    sx={{
                      color: isDark ? "#888888" : "#666666",
                      fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
                      fontWeight: 500,
                      fontSize: 13,
                      letterSpacing: "1px",
                      lineHeight: 1,
                    }}
                  >
                    {isFS ? "SP" : "PM"}
                  </Typography>
                </Box>
              </Box>
            </Tooltip>
            {orgName ? (
              <Typography
                variant="caption"
                sx={{
                  color: isDark ? "#555555" : "#888888",
                  fontSize: 10,
                  mt: 0.2,
                  textAlign: "center",
                  mb: 1.2,
                }}
              >
                {orgName}
              </Typography>
            ) : null}
          </Toolbar>
          <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden" }}>
            {isVendor ? (
              <List sx={{ py: 0, minHeight: 0 }}>
                {renderVendorNavItem(
                  "/vendor-portal",
                  <DashboardOutlinedIcon />,
                  "Dashboard",
                  handleDrawerItemClick
                )}
                {renderVendorNavItem(
                  "/vendor-portal/work-orders",
                  <BuildOutlinedIcon />,
                  "Work Orders",
                  handleDrawerItemClick
                )}
                {renderVendorNavItem(
                  "/vendor-portal/invoices",
                  <ReceiptOutlinedIcon />,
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
                  if (typeof group.path === "string" && group.path.trim().length > 0 && !Array.isArray(group.items)) {
                    return (
                      <Box key={group.key}>
                          <List sx={{ py: 0, mt: 0 }}>
                            {renderNavItem(
                              { label: group.label, path: group.path, icon: group.headerIcon },
                              fsNavActiveColor
                                ? { accentColor: fsNavActiveColor, onClick: handleDrawerItemClick }
                                : { onClick: handleDrawerItemClick }
                            )}
                          </List>
                      </Box>
                    );
                  }
                const isExpanded = expandedGroups[group.key];
                return (
                  <Box key={group.key}>
                    <List sx={{ py: 0, mt: 0 }}>
                      <ListItem disablePadding sx={{ px: 0, py: 0 }}>
                        <ListItemButton
                          disableRipple
                          onClick={() => toggleGroup(group.key)}
                          sx={groupHeaderSx}
                        >
                          <ListItemText
                            primary={group.label}
                            primaryTypographyProps={groupHeaderTextSx}
                            sx={{ mr: 0.7 }}
                          />
                          <ChevronRightIcon
                            sx={{
                              fontSize: 16,
                              color: isDark ? sidebarColors.sectionLabel : "#A5B4FC",
                              transition: "transform 0.2s ease",
                              transform: isExpanded ? "rotate(90deg)" : "rotate(0deg)",
                            }}
                          />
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

          <Box
            sx={{
              px: 1.4,
              py: 1,
              mt: "auto",
              borderTop: isDark ? "1px solid rgba(255,255,255,0.06)" : "1px solid rgba(124, 58, 237, 0.06)",
              color: sidebarColors.textSecondary,
            }}
          >
            <Box
              sx={{
                mt: 1.2,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1.2,
              }}
            >
              <IconButton
                size="small"
                onClick={handleUserMenuOpen}
                sx={{
                  p: 0,
                  color: sidebarColors.textSecondary,
                }}
              >
                <Avatar
                  sx={{
                    width: 28,
                    height: 28,
                    fontSize: "0.75rem",
                    fontWeight: isDark ? 400 : 700,
                    bgcolor: isDark ? "divider" : "transparent",
                    background: isDark ? undefined : "linear-gradient(135deg, #C4B5FD, #A78BFA)",
                    color: isDark ? sidebarColors.textSecondary : "#ffffff",
                  }}
                >
                  {(user?.first_name || user?.email || user?.username || "U").slice(0, 1).toUpperCase()}
                </Avatar>
              </IconButton>
              <Box sx={{ flex: 1 }}>
                <Typography
                  variant="body2"
                  sx={{
                    fontSize: 12,
                    fontWeight: isDark ? 500 : 600,
                    color: isDark ? sidebarColors.textPrimary : "#1E1B4B",
                    lineHeight: 1.1,
                  }}
                >
                  {fullName}
                </Typography>
              </Box>
            </Box>
            <Typography
              sx={{
                fontSize: 10,
                color: isDark ? sidebarColors.sectionLabel : "#A5B4FC",
                mt: 0.5,
                pl: "calc(28px + 9.6px)",
                textAlign: "left",
              }}
            >
              {userRoleText}
            </Typography>
            <Box sx={{ mt: 0.9, pl: "calc(28px + 9.6px)" }}>
               <Typography sx={{ fontSize: "9px", color: "text.secondary", lineHeight: 1.25 }}>
                {"\u00A9 2026 Onyx Systems LLC"}
              </Typography>
              <Box sx={{ mt: 0.2, display: "flex", alignItems: "center", gap: 0.6 }}>
                <Box
                  component={Link}
                  to="/terms"
                  sx={{
                    fontSize: "9px",
                    color: "text.secondary",
                    textDecoration: "none",
                    "&:hover": { color: "text.primary", textDecoration: "underline" },
                  }}
                >
                  Terms
                </Box>
                <Typography sx={{ fontSize: "9px", color: "text.secondary" }}>|</Typography>
                <Box
                  component={Link}
                  to="/privacy"
                  sx={{
                    fontSize: "9px",
                    color: "text.secondary",
                    textDecoration: "none",
                    "&:hover": { color: "text.primary", textDecoration: "underline" },
                  }}
                >
                  Privacy
                </Box>
              </Box>
            </Box>
          </Box>
          <Menu
            anchorEl={userMenuAnchorEl}
            open={userMenuOpen}
            onClose={handleUserMenuClose}
            anchorOrigin={{ vertical: "top", horizontal: "left" }}
            transformOrigin={{ vertical: "bottom", horizontal: "left" }}
          >
            <MenuItem disabled sx={{ opacity: 1 }}>
              <Box sx={{ minWidth: 180 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, color: "text.primary" }}>
                  {fullName}
                </Typography>
                {userEmail ? (
                  <Typography variant="caption" color="text.secondary">
                    {userEmail}
                  </Typography>
                ) : null}
              </Box>
            </MenuItem>
            <Divider />
            {canAccessSettings ? (
              <MenuItem
                onClick={() => {
                  handleUserMenuClose();
                  navigate("/settings");
                }}
              >
                <ListItemIcon>
                  <SettingsOutlinedIcon fontSize="small" />
                </ListItemIcon>
                Settings
              </MenuItem>
            ) : null}
            <MenuItem
              onClick={() => {
                handleUserMenuClose();
                logout();
                clearUser();
                navigate("/login", { replace: true });
              }}
            >
              <ListItemIcon>
                <LogoutOutlinedIcon fontSize="small" />
              </ListItemIcon>
              Sign out
            </MenuItem>
          </Menu>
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
            backgroundColor: isDark ? "#0a0a10" : "#f4f4f6",
          }}
        >
        <Box
          sx={{
            minHeight: 40,
            px: { xs: 1.5, md: 2 },
            py: 0.75,
            borderBottom: isDark ? "1px solid rgba(255,255,255,0.06)" : "1px solid #e0e0e4",
            backgroundColor: isDark ? "#0d0d14" : "#ffffff",
            color: isDark ? "#e8e8ec" : "#111118",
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
              color: "inherit",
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
          </Box>
          </Box>
          <Box
            sx={{
              p: { xs: 2, md: 2 },
              minWidth: 0,
              ...(isReadOnlyRole
                ? {
                    "& .MuiButton-root:not([data-readonly-allow='true'])": {
                      pointerEvents: "none",
                      opacity: 0.55,
                    },
                    "& .MuiIconButton-root:not([aria-label='Open navigation'])": {
                      pointerEvents: "none",
                      opacity: 0.55,
                    },
                  }
                : {}),
            }}
          >
            {children}
          </Box>
        </Box>

        {showCommandCenter ? <FloatingStone onClick={openCommandCenter} /> : null}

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

        <Snackbar
          open={apiErrorToast.open}
          autoHideDuration={5000}
          onClose={handleCloseApiErrorToast}
          anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        >
          <Alert
            onClose={handleCloseApiErrorToast}
            severity={apiErrorToast.severity || "error"}
            variant="filled"
            sx={{ width: "100%" }}
          >
            {apiErrorToast.message}
          </Alert>
        </Snackbar>
      </Box>
    </CommandCenterContext.Provider>
  );
}

export default Layout;

