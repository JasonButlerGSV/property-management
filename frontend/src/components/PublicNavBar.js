import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import CloseIcon from "@mui/icons-material/Close";
import MenuIcon from "@mui/icons-material/Menu";
import {
  Box,
  Button,
  Collapse,
  Container,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Typography,
  Link as MuiLink,
  useMediaQuery,
} from "@mui/material";
import { useTheme as useMuiTheme } from "@mui/material/styles";
import { isSPDomain } from "../services/domainContext";
import OnyxLogo from "./OnyxLogo";

const pmFeatures = [
  { name: "Listings & Marketing", desc: "Publish listings, attract tenants, fill vacancies faster", link: "/features/listings", icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0h4" },
  { name: "Leasing & Applications", desc: "Streamline your pipeline from application to signed lease", link: "/features/leasing", icon: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" },
  { name: "Payments & Rent Collection", desc: "Collect rent online and keep your ledger accurate", link: "/features/payments", icon: "M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" },
  { name: "Screening & Compliance", desc: "Secure, consent-based background checks", link: "/features/screening", icon: "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" },
  { name: "Maintenance", desc: "Track requests, assign work, keep tenants informed", link: "/features/maintenance", icon: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z" },
  { name: "Accounting", desc: "Double-entry bookkeeping with reports and reconciliation", link: "/features/accounting", icon: "M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" },
];

const spFeatures = [
  { name: "Smart Scheduling", desc: "Drag-and-drop calendar with technician availability", link: "/features/scheduling", icon: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" },
  { name: "Real-Time Dispatch", desc: "GPS tracking, automated notifications, live job status", link: "/features/dispatch", icon: "M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.243-4.243a8 8 0 1111.314 0z M15 11a3 3 0 11-6 0 3 3 0 016 0z" },
  { name: "Estimates & Invoicing", desc: "Create estimates on-site, convert to invoices in one click", link: "/features/estimates", icon: "M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" },
  { name: "Customer Management", desc: "Service history, communication logs, and follow-ups", link: "/features/customers", icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" },
  { name: "Reviews & Reputation", desc: "Monitor Google, Yelp, Facebook reviews and respond", link: "/features/reviews", icon: "M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" },
  { name: "Marketing Campaigns", desc: "Email and SMS campaigns for repeat business", link: "/features/marketing", icon: "M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" },
];

const pmUseCasesLeft = {
  header: "By Property Type",
  items: [
    {
      name: "Multifamily",
      desc: "Apartments, duplexes, and complexes",
      link: "/use-cases/multifamily",
      icon: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4",
    },
    {
      name: "Single Family",
      desc: "Houses and standalone rentals",
      link: "/use-cases/single-family",
      icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0h4",
    },
    {
      name: "HOA",
      desc: "Homeowner associations and communities",
      link: "/use-cases/hoa",
      icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0",
    },
  ],
};

const pmUseCasesRight = {
  header: "By Role",
  items: [
    {
      name: "Property Managers",
      desc: "Run your portfolio from a single command center",
      link: "/use-cases/property-managers",
      icon: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
    },
    {
      name: "Tenants",
      desc: "Pay rent, submit requests, and sign leases online",
      link: "/use-cases/tenants",
      icon: "M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z",
    },
    {
      name: "Owners",
      desc: "Track performance, statements, and returns",
      link: "/use-cases/owners",
      icon: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
    },
  ],
};

const spUseCasesLeft = {
  header: "By Trade",
  items: [
    {
      name: "Plumbing",
      desc: "Scheduling, dispatch, and invoicing for plumbers",
      link: "/use-cases/plumbing",
      icon: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z",
    },
    {
      name: "HVAC",
      desc: "Service agreements and seasonal scheduling",
      link: "/use-cases/hvac",
      icon: "M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z",
    },
    {
      name: "Electrical",
      desc: "Job tracking and compliance for electricians",
      link: "/use-cases/electrical",
      icon: "M13 10V3L4 14h7v7l9-11h-7z",
    },
    {
      name: "General Contracting",
      desc: "Multi-trade job coordination",
      link: "/use-cases/general-contracting",
      icon: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4",
    },
  ],
};

const spUseCasesRight = {
  header: "By Role",
  items: [
    {
      name: "Business Owners",
      desc: "Run your operation from a single command center",
      link: "/use-cases/business-owners",
      icon: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
    },
    {
      name: "Technicians",
      desc: "See your schedule, complete jobs, log time",
      link: "/use-cases/technicians",
      icon: "M12.5 2h3a2 2 0 012 2v2.5a1.5 1.5 0 01-.44 1.06l-4.56 4.56m4.75-8h-7a2 2 0 00-2 2v13a2 2 0 002 2h6a2 2 0 002-2V8.5",
    },
    {
      name: "Office Managers",
      desc: "Handle dispatch, invoicing, and customer calls",
      link: "/use-cases/office-managers",
      icon: "M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z",
    },
  ],
};

const ChevronIcon = ({ isOpen }) => (
  <Box
    component="span"
    sx={{
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      width: 12,
      height: 12,
      transition: "transform 180ms ease",
      transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
    }}
  >
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  </Box>
);

const SvgTile = ({ paths, color }) => (
  <Box
    className="menu-icon-shell"
    sx={{
      width: 36,
      height: 36,
      borderRadius: 2,
      flexShrink: 0,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: color,
      transition: "background-color 160ms ease",
    }}
  >
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="menu-icon-glyph">
      {paths.map((path, index) => (
        <path key={`${path}-${index}`} d={path} />
      ))}
    </svg>
  </Box>
);

const SvgIcon = ({ d, color, size = 18 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d={d} />
  </svg>
);

const DropdownItem = ({ item, accent, hoverBg, iconTileBg, hovered, isUseCase, onMouseEnter, onMouseLeave, onClose }) => {
  const tileSize = isUseCase ? 34 : 36;
  const descSize = isUseCase ? 11.5 : 12;
  const iconColor = hovered ? "#fff" : accent;
  const textDescColor = "#6b7280";
  const titleColor = "#111827";
  const rowPadding = isUseCase ? "12px 14px" : "14px 16px";

  return (
    <MuiLink
      component={Link}
      to={item.route}
      onClick={onClose}
      underline="none"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      sx={{
        display: "block",
        textDecoration: "none",
        borderRadius: "10px",
        background: hovered ? hoverBg : "transparent",
        transition: "background 0.15s ease",
      }}
    >
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: "12px", p: rowPadding }}>
        <Box
          sx={{
            width: `${tileSize}px`,
            height: `${tileSize}px`,
            borderRadius: "8px",
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: hovered ? accent : iconTileBg,
            transition: "background 0.2s ease",
          }}
        >
          <SvgIcon d={item.iconPaths[0]} color={iconColor} size={isUseCase ? 17 : 18} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" sx={{ fontSize: 13, fontWeight: 600, color: titleColor, lineHeight: 1.3 }}>
            {item.title}
          </Typography>
          <Typography variant="body2" sx={{ fontSize: descSize, color: textDescColor, lineHeight: 1.4, marginTop: 0.25 }}>
            {item.description}
          </Typography>
        </Box>
      </Box>
    </MuiLink>
  );
};

function FeaturesDropdown({ items, accent, hoverBg, iconTileBg, onClose }) {
  const [hovered, setHovered] = useState(null);

  return (
    <Box
      sx={{
        position: "absolute",
        top: "100%",
        left: "50%",
        transform: "translateX(-50%)",
          marginTop: "8px",
        width: 520,
        background: "#fff",
          borderRadius: "12px",
        border: "1px solid #e5e7eb",
        boxShadow: "0 20px 60px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)",
        p: "6px",
        zIndex: 1000,
        animation: "dropIn 0.18s ease-out",
      }}
    >
      <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px" }}>
        {items.map((item, i) => (
          <DropdownItem
            key={item.title}
            item={item}
            accent={accent}
            hoverBg={hoverBg}
            iconTileBg={iconTileBg}
            hovered={hovered === i}
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
            onClose={onClose}
            isUseCase={false}
          />
        ))}
      </Box>
    </Box>
  );
}

function UseCasesDropdown({ data, accent, hoverBg, iconTileBg, onClose }) {
  const [hovered, setHovered] = useState(null);

  return (
    <Box
      sx={{
        position: "absolute",
        top: "100%",
        left: "50%",
        transform: "translateX(-50%)",
          marginTop: "8px",
        width: 520,
        background: "#fff",
          borderRadius: "12px",
        border: "1px solid #e5e7eb",
        boxShadow: "0 20px 60px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.06)",
        p: "20px 24px",
        zIndex: 1000,
        animation: "dropIn 0.18s ease-out",
        display: "grid",
        gridTemplateColumns: "1fr 1fr",
          gap: "24px",
        "&:before": {
          content: '""',
          position: "absolute",
          top: "20px",
          bottom: "20px",
          left: "50%",
          width: "1px",
          background: "#f0f0f2",
        },
      }}
    >
      <Box>
        <Typography
          sx={{
            fontSize: 10.5,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            color: "#9ca3af",
            marginBottom: "12px",
            paddingLeft: "2px",
          }}
        >
          {data.leftTitle}
        </Typography>
        <Box sx={{ display: "flex", flexDirection: "column", gap: "2px" }}>
          {data.leftItems.map((item, i) => (
            <DropdownItem
              key={item.title}
              item={item}
              accent={accent}
              hoverBg={hoverBg}
              iconTileBg={iconTileBg}
              hovered={hovered === `left-${i}`}
              onMouseEnter={() => setHovered(`left-${i}`)}
              onMouseLeave={() => setHovered(null)}
              onClose={onClose}
              isUseCase
            />
          ))}
        </Box>
      </Box>
      <Box>
        <Typography
          sx={{
            fontSize: 10.5,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            color: "#9ca3af",
            marginBottom: "12px",
            paddingLeft: "2px",
          }}
        >
          {data.rightTitle}
        </Typography>
        <Box sx={{ display: "flex", flexDirection: "column", gap: "2px" }}>
          {data.rightItems.map((item, i) => (
            <DropdownItem
              key={item.title}
              item={item}
              accent={accent}
              hoverBg={hoverBg}
              iconTileBg={iconTileBg}
              hovered={hovered === `right-${i}`}
              onMouseEnter={() => setHovered(`right-${i}`)}
              onMouseLeave={() => setHovered(null)}
              onClose={onClose}
              isUseCase
            />
          ))}
        </Box>
      </Box>
    </Box>
  );
}

export default function PublicNavBar() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileFeaturesOpen, setMobileFeaturesOpen] = useState(false);
  const [mobileUseCasesOpen, setMobileUseCasesOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const navRef = useRef(null);

  const isSP = isSPDomain();
  const loginPath = isSP ? "/login?vertical=sp" : "/login";
  const registerPath = isSP ? "/register?vertical=sp" : "/register";
  const ctaText = "Get Started Free";
  const logoVariant = "ai";
  const brandText = "onyx | AI";

  const theme = useMuiTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));
  const isDarkMode = theme.palette.mode === "dark";
  const logoTextColor = "#0a0a0f";
  const logoStoneColor = "#000000";
  const logoBadgeColor = "#9CA3AF";
  const logoSeparatorColor = "#9CA3AF";

  const accentColor = isSP ? "#14B8A6" : "#7C5CFC";
  const hoverBg = isSP ? "#f0fdf9" : "#f8f7ff";
  const iconTileBg = isSP ? "#f0fdfa" : "#f3f0ff";
  const features = isSP ? [
    { name: "Smart Scheduling", desc: "Drag-and-drop calendar with technician availability", link: "/features/scheduling", icon: "M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" },
    { name: "Real-Time Dispatch", desc: "GPS tracking, automated notifications, live job status", link: "/features/dispatch", icon: "M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z M15 11a3 3 0 11-6 0 3 3 0 016 0z" },
    { name: "Estimates & Invoicing", desc: "Create estimates on-site, convert to invoices in one click", link: "/features/estimates", icon: "M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" },
    { name: "Customer Management", desc: "Service history, communication logs, and follow-ups", link: "/features/customers", icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" },
    { name: "Reviews & Reputation", desc: "Monitor Google, Yelp, Facebook reviews and respond", link: "/features/reviews", icon: "M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" },
    { name: "Marketing Campaigns", desc: "Email and SMS campaigns for repeat business", link: "/features/marketing", icon: "M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" },
  ] : [
    { name: "Listings & Marketing", desc: "Publish listings, attract tenants, fill vacancies faster", link: "/features/listings", icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0h4" },
    { name: "Leasing & Applications", desc: "Streamline your pipeline from application to signed lease", link: "/features/leasing", icon: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" },
    { name: "Payments & Rent Collection", desc: "Collect rent online and keep your ledger accurate", link: "/features/payments", icon: "M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" },
    { name: "Screening & Compliance", desc: "Secure, consent-based background checks", link: "/features/screening", icon: "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" },
    { name: "Maintenance", desc: "Track requests, assign work, keep tenants informed", link: "/features/maintenance", icon: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z" },
    { name: "Accounting", desc: "Double-entry bookkeeping with reports and reconciliation", link: "/features/accounting", icon: "M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" },
  ];

  const useCasesLeft = isSP ? {
    header: "By Trade",
    items: [
      { name: "Plumbing", desc: "Scheduling, dispatch, and invoicing for plumbers", link: "/use-cases/plumbing", icon: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z" },
      { name: "HVAC", desc: "Service agreements and seasonal scheduling", link: "/use-cases/hvac", icon: "M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" },
      { name: "Electrical", desc: "Job tracking and compliance for electricians", link: "/use-cases/electrical", icon: "M13 10V3L4 14h7v7l9-11h-7z" },
      { name: "General Contracting", desc: "Multi-trade job coordination", link: "/use-cases/general-contracting", icon: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" },
    ],
  } : {
    header: "By Property Type",
    items: [
      { name: "Multifamily", desc: "Apartments, duplexes, and complexes", link: "/use-cases/multifamily", icon: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" },
      { name: "Single Family", desc: "Houses and standalone rentals", link: "/use-cases/single-family", icon: "M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0h4" },
      { name: "HOA", desc: "Homeowner associations and communities", link: "/use-cases/hoa", icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" },
    ],
  };

  const useCasesRight = isSP ? {
    header: "By Role",
    items: [
      { name: "Business Owners", desc: "Run your operation from a single command center", link: "/use-cases/business-owners", icon: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" },
      { name: "Technicians", desc: "See your schedule, complete jobs, log time", link: "/use-cases/technicians", icon: "M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z M15 12a3 3 0 11-6 0 3 3 0 016 0z" },
      { name: "Office Managers", desc: "Handle dispatch, invoicing, and customer calls", link: "/use-cases/office-managers", icon: "M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" },
    ],
  } : {
    header: "By Role",
    items: [
      { name: "Property Managers", desc: "Run your portfolio from a single command center", link: "/use-cases/property-managers", icon: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" },
      { name: "Tenants", desc: "Pay rent, submit requests, and sign leases online", link: "/use-cases/tenants", icon: "M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" },
      { name: "Owners", desc: "Track performance, statements, and returns", link: "/use-cases/owners", icon: "M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" },
    ],
  };

  const featureItems = features.map(({ name, desc, link, icon }) => ({
    title: name,
    description: desc,
    route: link,
    iconPaths: [icon],
  }));

  const useCaseData = {
    leftTitle: useCasesLeft.header,
    leftItems: useCasesLeft.items.map(({ name, desc, link, icon }) => ({
      title: name,
      description: desc,
      route: link,
      iconPaths: [icon],
    })),
    rightTitle: useCasesRight.header,
    rightItems: useCasesRight.items.map(({ name, desc, link, icon }) => ({
      title: name,
      description: desc,
      route: link,
      iconPaths: [icon],
    })),
  };

  const navbarBg = isScrolled ? (isDarkMode ? "rgba(10, 10, 15, 0.96)" : "#ffffff") : "transparent";
  const navbarBorder = isScrolled
    ? (isDarkMode ? "1px solid rgba(255,255,255,0.08)" : "1px solid #e5e7eb")
    : "none";
  const navbarShadow = isScrolled
    ? (isDarkMode ? "0 12px 24px rgba(0,0,0,0.35)" : "0 12px 24px rgba(15, 23, 42, 0.08)")
    : "none";
  const navbarBackdrop = isScrolled ? "blur(20px)" : "none";
  const navTextColor = theme.palette.text.secondary;
  const navTextHoverColor = theme.palette.text.primary;
  const iconColor = theme.palette.text.primary;

  const drawerPaperBg = isDarkMode ? "rgb(10, 10, 10)" : "#ffffff";
  const drawerTextColor = theme.palette.text.primary;
  const drawerHoverTextColor = isDarkMode ? "#fff" : theme.palette.text.primary;
  const drawerHoverBg = isDarkMode ? "rgba(255,255,255,0.04)" : "rgba(15,23,42,0.06)";
  const drawerSecondaryTextColor = isDarkMode ? "#cfd3dc" : theme.palette.text.secondary;
  const drawerMetaTextColor = isDarkMode ? "rgba(255,255,255,0.7)" : "rgba(15,23,42,0.7)";

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setMobileMenuOpen(false);
    setMobileFeaturesOpen(false);
    setMobileUseCasesOpen(false);
    setOpenMenu(null);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const updateNavState = () => setIsScrolled(typeof window !== "undefined" && window.scrollY > 20);
    updateNavState();
    window.addEventListener("scroll", updateNavState);
    return () => window.removeEventListener("scroll", updateNavState);
  }, []);

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (navRef.current && !navRef.current.contains(event.target)) {
        setOpenMenu(null);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, []);

  const handlePricingClick = () => {
    if (location.pathname === "/") {
      document.getElementById("pricing")?.scrollIntoView({ behavior: "smooth" });
    } else {
      navigate("/#pricing");
    }
  };

  const handleFaqClick = () => {
    if (location.pathname === "/") {
      document.getElementById("faq")?.scrollIntoView({ behavior: "smooth" });
    } else {
      navigate("/#faq");
    }
  };

  const handleNavClick = (path, event) => {
    if (event?.preventDefault) event.preventDefault();

    if (location.pathname === path) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      navigate(path);
    }

    setOpenMenu(null);
  };

  const toggleMenu = (menuId) => {
    setOpenMenu((current) => (current === menuId ? null : menuId));
  };

  const closeDropdown = () => setOpenMenu(null);

  return (
    <>
      <style>{`
        @keyframes dropIn {
          from { opacity: 0; transform: translateX(-50%) translateY(-6px); }
          to { opacity: 1; transform: translateX(-50%) translateY(0); }
        }
      `}</style>
      <Box
        ref={navRef}
        sx={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 1100,
          backgroundColor: navbarBg,
          backdropFilter: navbarBackdrop,
          WebkitBackdropFilter: navbarBackdrop,
          borderBottom: navbarBorder,
          boxShadow: navbarShadow,
          transition: "background-color 220ms ease, border-color 220ms ease, box-shadow 220ms ease, backdrop-filter 220ms ease",
          height: "64px",
          display: "flex",
          alignItems: "center",
          px: { xs: 1.5, md: 4 },
        }}
      >
        <Container maxWidth="lg" sx={{ px: { xs: 2, md: 3 }, maxWidth: "1200px !important", width: "100%" }}>
          <Box sx={{ minHeight: 64, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1.5 }}>
            <MuiLink
              component="button"
              onClick={(event) => handleNavClick("/", event)}
              sx={{ textDecoration: "none", display: "flex", alignItems: "center", cursor: "pointer", color: "inherit" }}
            >
              <OnyxLogo
                variant={logoVariant}
                size={isMobile ? "small" : "default"}
                showLabel
                title={brandText}
                textColor={logoTextColor}
                stoneColor={logoStoneColor}
                labelColor={logoBadgeColor}
                separatorColor={logoSeparatorColor}
              />
            </MuiLink>

            {isMobile ? (
              <IconButton
                onClick={() => setMobileMenuOpen(true)}
                sx={{ color: iconColor }}
                aria-label="Open menu"
              >
                <MenuIcon />
              </IconButton>
            ) : (
              <Stack direction="row" spacing={1.4} alignItems="center">
                <Box sx={{ position: "relative" }}>
                  <Button
                    size="small"
                    onClick={() => toggleMenu("features")}
                    sx={{
                      color: openMenu === "features" ? accentColor : navTextColor,
                      minWidth: "auto",
                      textTransform: "none",
                      fontSize: 13,
                      fontWeight: 400,
                      padding: "6px 4px",
                      gap: 0.35,
                    }}
                    endIcon={<ChevronIcon isOpen={openMenu === "features"} />}
                  >
                    Features
                  </Button>
                  {openMenu === "features" && (
                    <FeaturesDropdown
                      items={featureItems}
                      accent={accentColor}
                      hoverBg={hoverBg}
                      iconTileBg={iconTileBg}
                      onClose={closeDropdown}
                    />
                  )}
                </Box>

                <Box sx={{ position: "relative" }}>
                  <Button
                    size="small"
                    onClick={() => toggleMenu("useCases")}
                    sx={{
                      color: openMenu === "useCases" ? accentColor : navTextColor,
                      minWidth: "auto",
                      textTransform: "none",
                      fontSize: 13,
                      fontWeight: 400,
                      padding: "6px 4px",
                      gap: 0.35,
                    }}
                    endIcon={<ChevronIcon isOpen={openMenu === "useCases"} />}
                  >
                    Use Cases
                  </Button>
                  {openMenu === "useCases" && (
                    <UseCasesDropdown
                      data={useCaseData}
                      accent={accentColor}
                      hoverBg={hoverBg}
                      iconTileBg={iconTileBg}
                      onClose={closeDropdown}
                    />
                  )}
                </Box>

                <Button
                  size="small"
                  onClick={handlePricingClick}
                  sx={{
                    color: navTextColor,
                    minWidth: "auto",
                    textTransform: "none",
                    fontSize: 13,
                    fontWeight: 400,
                    padding: "6px 4px",
                    '&:hover': { color: navTextHoverColor },
                  }}
                >
                  Pricing
                </Button>
                <Button
                  size="small"
                  onClick={handleFaqClick}
                  sx={{
                    color: navTextColor,
                    minWidth: "auto",
                    textTransform: "none",
                    fontSize: 13,
                    fontWeight: 400,
                    padding: "6px 4px",
                    '&:hover': { color: navTextHoverColor },
                  }}
                >
                  FAQ
                </Button>

                <Button
                  component={Link}
                  to={loginPath}
                  size="small"
                  sx={{
                    color: navTextColor,
                    fontWeight: 500,
                    '&:hover': {
                      color: navTextHoverColor,
                    },
                  }}
                >
                  Login
                </Button>

                <Button
                  component={Link}
                  to={registerPath}
                  size="small"
                  variant="contained"
                  sx={{
                    px: 1.8,
                    backgroundColor: "#111",
                    color: "#fff",
                    border: "none",
                    '&:hover': { backgroundColor: "#333" },
                  }}
                >
                  {ctaText}
                </Button>
              </Stack>
            )}
          </Box>
        </Container>
      </Box>

      <Drawer
        anchor="right"
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        PaperProps={{
          sx: {
            width: { xs: "85vw", sm: 250 },
            maxWidth: 300,
            background: drawerPaperBg,
            p: 1.2,
            color: drawerTextColor,
            borderLeft: isDarkMode ? "1px solid rgba(255,255,255,0.08)" : `1px solid ${theme.palette.divider}`,
          },
        }}
      >
        <Box sx={{ display: "flex", justifyContent: "flex-end", px: 0.6, mb: 1 }}>
          <IconButton onClick={() => setMobileMenuOpen(false)} sx={{ color: drawerTextColor }}>
            <CloseIcon />
          </IconButton>
        </Box>
        <List>
          <ListItemButton
            onClick={() => setMobileFeaturesOpen((open) => !open)}
            sx={{
              borderRadius: 1,
              color: drawerTextColor,
              '&:hover': { color: drawerHoverTextColor, backgroundColor: drawerHoverBg },
            }}
          >
            <ListItemText primary="Features" primaryTypographyProps={{ fontSize: 14, color: drawerTextColor }} />
            <ChevronIcon isOpen={mobileFeaturesOpen} />
          </ListItemButton>
          <Collapse in={mobileFeaturesOpen} timeout="auto" unmountOnExit>
            <List disablePadding>
              {featureItems.map((item) => (
                <ListItemButton
                  key={item.title}
                  component={Link}
                  to={item.route}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setMobileFeaturesOpen(false);
                  }}
                  sx={{
                    borderRadius: 1,
                    ml: 2,
                    mt: 0.4,
                    color: drawerSecondaryTextColor,
                    '&:hover': { color: drawerHoverTextColor },
                  }}
                >
                  <ListItemText
                    primary={item.title}
                    secondary={item.description}
                    primaryTypographyProps={{ fontSize: 14, color: drawerTextColor }}
                    secondaryTypographyProps={{ fontSize: 11.5, color: drawerMetaTextColor }}
                  />
                </ListItemButton>
              ))}
            </List>
          </Collapse>

          <ListItemButton
            onClick={() => setMobileUseCasesOpen((open) => !open)}
            sx={{
              borderRadius: 1,
              color: drawerTextColor,
              '&:hover': { color: drawerHoverTextColor, backgroundColor: drawerHoverBg },
            }}
          >
            <ListItemText primary="Use Cases" primaryTypographyProps={{ fontSize: 14, color: drawerTextColor }} />
            <ChevronIcon isOpen={mobileUseCasesOpen} />
          </ListItemButton>
          <Collapse in={mobileUseCasesOpen} timeout="auto" unmountOnExit>
            <List disablePadding>
              {[...useCaseData.leftItems, ...useCaseData.rightItems].map((item) => (
                <ListItemButton
                  key={item.title}
                  component={Link}
                  to={item.route}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setMobileUseCasesOpen(false);
                  }}
                  sx={{
                    borderRadius: 1,
                    ml: 2,
                    mt: 0.4,
                    color: drawerSecondaryTextColor,
                    '&:hover': { color: drawerHoverTextColor },
                  }}
                >
                  <ListItemText
                    primary={item.title}
                    secondary={item.description}
                    primaryTypographyProps={{ fontSize: 14, color: drawerTextColor }}
                    secondaryTypographyProps={{ fontSize: 11.5, color: drawerMetaTextColor }}
                  />
                </ListItemButton>
              ))}
            </List>
          </Collapse>

          <ListItemButton
            component="button"
            onClick={() => {
              setMobileMenuOpen(false);
              handlePricingClick();
            }}
            sx={{ borderRadius: 1, color: drawerTextColor, '&:hover': { color: drawerHoverTextColor } }}
          >
            <ListItemText primary="Pricing" />
          </ListItemButton>
          <ListItemButton
            component="button"
            onClick={() => {
              setMobileMenuOpen(false);
              handleFaqClick();
            }}
            sx={{ borderRadius: 1, color: drawerTextColor, '&:hover': { color: drawerHoverTextColor } }}
          >
            <ListItemText primary="FAQ" />
          </ListItemButton>

          <Divider sx={{ my: 1 }} />
          <ListItemButton
            component={Link}
            to={loginPath}
            onClick={() => setMobileMenuOpen(false)}
            sx={{ borderRadius: 1, color: drawerTextColor }}
          >
            <ListItemText primary="Login" />
          </ListItemButton>
          <ListItemButton
            component={Link}
            to={registerPath}
            onClick={() => setMobileMenuOpen(false)}
            sx={{ borderRadius: 1, color: drawerTextColor }}
          >
            <ListItemText primary={ctaText} />
          </ListItemButton>
        </List>
      </Drawer>
    </>
  );
}

