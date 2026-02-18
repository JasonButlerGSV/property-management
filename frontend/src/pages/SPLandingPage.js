import CalendarMonthIcon from "@mui/icons-material/CalendarMonth";
import CampaignIcon from "@mui/icons-material/Campaign";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import MapIcon from "@mui/icons-material/Map";
import PeopleIcon from "@mui/icons-material/People";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import StarIcon from "@mui/icons-material/Star";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Chip,
  Container,
  Divider,
  Fade,
  Grid,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import PublicFooter from "../components/PublicFooter";
import PublicNavBar from "../components/PublicNavBar";
import SEO from "../components/SEO";

const ACCENT = {
  main: "#14B8A6",
  dark: "#0D9488",
  deeper: "#0b766a",
  light: "#5EEAD4",
};

const LANDING_DESCRIPTION =
  "Free field service management software with smart scheduling, real-time dispatch, estimates, invoicing, review management, and AI-powered business insights.";

const tabLabels = ["Command Center", "Schedule", "Dispatch", "Estimates", "Invoicing"];

const featureCards = [
  {
    title: "Smart Scheduling",
    body: "Drag-and-drop calendar with technician availability and route optimization",
    Icon: CalendarMonthIcon,
    to: "/features/scheduling",
  },
  {
    title: "Real-Time Dispatch",
    body: "GPS tracking, automated notifications, and live job status updates",
    Icon: MapIcon,
    to: "/features/dispatch",
  },
  {
    title: "Estimates & Invoicing",
    body: "Create estimates on-site, convert to invoices with one click",
    Icon: ReceiptLongIcon,
    to: "/features/estimates",
  },
  {
    title: "Customer Management",
    body: "Complete service history, communication logs, and follow-ups in one place",
    Icon: PeopleIcon,
    to: "/features/customers",
  },
  {
    title: "Reviews & Reputation",
    body: "Monitor Google, Yelp, and Facebook reviews and respond instantly",
    Icon: StarIcon,
    to: "/features/reviews",
  },
  {
    title: "Marketing Campaigns",
    body: "Email and SMS campaigns to win repeat business and referrals",
    Icon: CampaignIcon,
    to: "/features/marketing",
  },
];

const pricingCards = [
  {
    plan: "Core",
    chip: "MOST POPULAR",
    price: "$0",
    period: "/mo",
    description: "Free forever. No credit card required.",
    button: "Get Started Free",
    buttonVariant: "contained",
    featured: true,
    features: [
      "Smart Scheduling",
      "Dispatch Board",
      "Customer Management",
      "Basic Invoicing",
      "Estimates & Pricebook",
    ],
  },
  {
    plan: "Enterprise",
    price: "$3",
    period: "/user/mo",
    description: "Full-service accounting and financial management.",
    button: "Start Free Trial",
    buttonVariant: "outlined",
    featured: false,
    headingPrefix: "Everything in Core, plus:",
    features: [
      "Full Double-Entry Accounting",
      "Advanced Financial Reporting",
      "Bank Import & Reconciliation",
    ],
  },
];

const faqItems = [
  {
    q: "How does Onyx SP pricing work?",
    a: "Onyx SP is free to use with no monthly fees and no setup costs. The Core plan includes scheduling, dispatch, customer management, and basic invoicing. If you need advanced features like estimates, pricebook management, review monitoring, and marketing campaigns, you can upgrade to our Enterprise plan at $49/mo.",
  },
  {
    q: "Is my data secure?",
    a: "Onyx SP is a modern, multi-tenant SaaS application hosted on secure cloud infrastructure. Each organization's data is fully isolated at the application layer. All connections are encrypted via TLS, and sensitive credentials are never stored in plaintext. Payment processing is handled entirely by Stripe.",
  },
  {
    q: "What trades does Onyx SP support?",
    a: "Onyx SP works for any field service trade, including plumbing, HVAC, electrical, landscaping, cleaning, roofing, painting, general contracting, and more. The platform is trade-agnostic and adapts to your workflow.",
  },
  {
    q: "How does dispatching work?",
    a: "Create jobs, assign them to technicians with drag-and-drop scheduling, and dispatch with one click. Technicians get real-time notifications and customers receive automated updates. You can track every job from assignment through completion.",
  },
  {
    q: "What is the AI assistant?",
    a: "Every Onyx SP account comes with Onyx AI, a built-in assistant that knows your entire operation. Ask it questions like \"who has availability today?\" or \"which estimates are pending?\" and it answers instantly using your real data. You can also run automated scans for scheduling, estimates, reviews, bookkeeping, and marketing; Onyx AI creates a task for each finding and waits for your approval before taking action.",
  },
];

const sectionSeed = ["hero", "features", "pricing", "faq"];

const landingSoftwareSchema = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Onyx SP",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  url: "https://www.onyx-sp.com",
  description: LANDING_DESCRIPTION,
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
  aggregateRating: null,
};

const landingFaqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqItems.map((faq) => ({
    "@type": "Question",
    name: faq.q,
    acceptedAnswer: {
      "@type": "Answer",
      text: faq.a,
    },
  })),
};

function SectionFadeIn({ id, visibleSections, sx = {}, ref, children }) {
  const visible = Boolean(visibleSections[id]);

  return (
    <Box
      id={id}
      ref={ref}
      sx={{
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(24px)",
        transition: "opacity 0.65s ease, transform 0.65s ease",
        scrollMarginTop: "96px",
        ...sx,
      }}
    >
      {children}
    </Box>
  );
}

function CommandCenterMockup() {
  const filters = ["All", "Active", "JOB", "EST", "CUS", "REV"];
  const rows = [
    {
      type: "system",
      time: "1:51 AM",
      text: "System connected. Command center is ready for input.",
    },
    {
      type: "pending",
      time: "2:14 PM",
      agent: "Scheduling",
      agentColor: "#f59e0b",
      text: "Emergency HVAC call - no technician assigned. Dispatch now?",
      status: "Urgent",
      statusType: "urgent",
      statusColor: "rgba(239,68,68,0.12)",
      statusLabelColor: "#ef4444",
    },
    {
      type: "pending",
      time: "1:48 PM",
      agent: "Estimates",
      agentColor: "#60a5fa",
      text: "Estimate #1087 approved by customer - convert to work order?",
      status: "Input Needed",
      statusType: "input",
      statusColor: "rgba(245,158,11,0.12)",
      statusLabelColor: "#f59e0b",
    },
    {
      type: "pending",
      time: "12:30 PM",
      agent: "Reviews",
      agentColor: "#10b981",
      text: "New 3-star Google review - draft a response?",
      status: "Input Needed",
      statusType: "input",
      statusColor: "rgba(245,158,11,0.12)",
      statusLabelColor: "#f59e0b",
    },
    {
      type: "completed",
      time: "11:15 AM",
      agent: "Bookkeep.",
      agentColor: ACCENT.light,
      text: "Weekly invoice batch processed - 12 invoices sent.",
      status: "Completed",
      statusType: "completed",
      statusColor: "rgba(16,185,129,0.12)",
      statusLabelColor: "#10b981",
    },
  ];

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", color: "#b8b8cc" }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", px: 1.5, py: 1 }}>
        <Typography
          sx={{
            fontSize: "13px",
            fontWeight: 600,
            color: "#e2e2e8",
            lineHeight: 1,
          }}
        >
          Command Center
        </Typography>
        <Box
          sx={{
            fontSize: "11px",
            lineHeight: 1,
            color: ACCENT.main,
            borderRadius: "14px",
            px: 1.1,
            py: 0.4,
            backgroundColor: "rgba(20,184,166,0.08)",
            border: "1px solid rgba(20,184,166,0.3)",
            fontWeight: 500,
          }}
        >
          3 pending
        </Box>
      </Box>
      <Box
        sx={{
          borderBottom: "1px solid rgba(255,255,255,0.04)",
          px: 1.5,
          py: 0.65,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 0.6,
        }}
      >
        {filters.map((filter) => (
          <Chip
            key={filter}
            size="small"
            label={filter}
            sx={{
              height: 22,
              px: 0.1,
              fontSize: "10px",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.03em",
              borderRadius: "5px",
              backgroundColor: filter === "All" ? "rgba(20,184,166,0.12)" : "transparent",
              color: filter === "All" ? ACCENT.main : "#5b5b70",
              border: filter === "All" ? "1px solid rgba(20,184,166,0.3)" : "1px solid transparent",
              "& .MuiChip-label": { px: 0.75 },
            }}
          />
        ))}
      </Box>
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: "1px",
          px: 1.5,
          py: 0.75,
          "&::-webkit-scrollbar": { width: "4px" },
          "&::-webkit-scrollbar-thumb": {
            background: "rgba(255,255,255,0.12)",
            borderRadius: 4,
          },
        }}
      >
        {rows.map((row, index) => {
          if (row.type === "system") {
            return (
              <Box
                key={`system-${index}`}
                sx={{
                  display: "grid",
                  gridTemplateColumns: "56px 14px 1fr",
                  alignItems: "center",
                  columnGap: 0.7,
                }}
              >
                <Typography sx={{ minWidth: 56, fontFamily: "monospace", fontSize: "10px", color: "#4b4b60", lineHeight: 1.35 }}>
                  {row.time}
                </Typography>
                <Typography sx={{ fontSize: "9px", color: "#4b4b60", lineHeight: 1, textAlign: "center" }}>⚙</Typography>
                <Typography sx={{ fontSize: "11px", color: "#5b5b70", lineHeight: 1.35 }}>{row.text}</Typography>
              </Box>
            );
          }

          if (row.type === "completed") {
            return (
              <Box
                key={`completed-${index}`}
                sx={{
                  display: "grid",
                  gridTemplateColumns: "56px 6px 12px 68px 1fr auto",
                  alignItems: "center",
                  columnGap: 0.6,
                  py: 0.25,
                  opacity: 0.5,
                }}
              >
                <Typography sx={{ minWidth: 56, fontFamily: "monospace", fontSize: "10px", color: "#4b4b60", lineHeight: 1.35 }}>
                  {row.time}
                </Typography>
                <Box sx={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: "#10b981" }} />
                <Typography sx={{ fontSize: 12, color: row.agentColor }}>◉</Typography>
                <Typography sx={{ width: 68, fontSize: "10px", fontWeight: 700, color: "#6b6b80", lineHeight: 1.35 }}>
                  {row.agent}
                </Typography>
                <Typography
                  sx={{
                    fontSize: "11px",
                    color: "#5b5b70",
                    lineHeight: 1.35,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    minWidth: 0,
                  }}
                >
                  {row.text}
                </Typography>
                <Typography
                  sx={{
                    fontSize: "9px",
                    color: "#5b5b70",
                    lineHeight: 1.35,
                    fontStyle: "italic",
                    ml: 1,
                  }}
                >
                  Task completed
                </Typography>
              </Box>
            );
          }

          return (
            <Box
              key={`pending-${index}`}
              sx={{
                display: "grid",
                gridTemplateColumns: "56px 6px 12px 68px 1fr auto",
                alignItems: "center",
                columnGap: 0.6,
                py: 0.25,
              }}
            >
              <Typography sx={{ minWidth: 56, fontFamily: "monospace", fontSize: "10px", color: "#4b4b60", lineHeight: 1.35 }}>
                {row.time}
              </Typography>
              <Box sx={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: "#f59e0b" }} />
              <Typography sx={{ fontSize: 12, color: row.agentColor }}>◉</Typography>
              <Typography sx={{ width: 68, fontSize: "10px", fontWeight: 700, color: "#6b6b80", lineHeight: 1.35 }}>
                {row.agent}
              </Typography>
              <Typography
                sx={{
                  fontSize: "11px",
                  color: "#b8b8cc",
                  lineHeight: 1.35,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  minWidth: 0,
                }}
              >
                {row.text}
              </Typography>
              <Box
                sx={{
                  ml: 1,
                  px: 0.55,
                  py: 0.15,
                  borderRadius: "4px",
                  fontSize: "9px",
                  fontWeight: 700,
                  lineHeight: 1.35,
                  backgroundColor: row.statusColor,
                  color: row.statusLabelColor,
                }}
              >
                {row.status}
              </Box>
            </Box>
          );
        })}
      </Box>

      <Box
        sx={{
          borderTop: "1px solid rgba(255,255,255,0.05)",
          backgroundColor: "rgba(15,15,21,0.9)",
          px: 1.5,
          pt: 0.75,
          pb: 0.75,
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 0.75,
            px: "12px",
            py: "7px",
            border: "1px solid rgba(255,255,255,0.07)",
            borderRadius: "8px",
            backgroundColor: "rgba(255,255,255,0.03)",
          }}
        >
          <Typography sx={{ fontSize: "12px", color: ACCENT.main, lineHeight: 1 }}>✦</Typography>
          <TextField
            fullWidth
            variant="standard"
            placeholder="Ask Onyx anything or give a command..."
            InputProps={{
              disableUnderline: true,
              sx: {
                color: "#4b4b60",
                fontSize: "12px",
                "& .MuiInputBase-input": {
                  color: "#4b4b60",
                  padding: 0,
                  fontSize: "12px",
                  "&::placeholder": {
                    color: "#4b4b60",
                  },
                },
              },
            }}
            sx={{ "& .MuiInputBase-root": { mt: 0 }, minWidth: 0 }}
          />
          <Button
            size="small"
            sx={{
              minWidth: "42px",
              backgroundColor: "rgba(255,255,255,0.05)",
              color: "#5b5b70",
              borderRadius: "6px",
              fontSize: "10px",
              fontWeight: 600,
              lineHeight: 1,
              textTransform: "none",
              px: 1.1,
              py: 0.2,
            }}
          >
            Send
          </Button>
        </Box>
        <Box sx={{ display: "flex", gap: "12px", mt: 0.75, pl: "22px", flexWrap: "wrap" }}>
          {["Scan all agents", "Approve all", "Show unassigned"].map((suggestion) => (
            <Chip
              key={suggestion}
              label={suggestion}
              size="small"
              sx={{
                height: 22,
                fontSize: "10px",
                color: "#3b3b50",
                backgroundColor: "rgba(255,255,255,0.02)",
                borderRadius: "12px",
                border: "1px solid rgba(255,255,255,0.06)",
                "& .MuiChip-label": { px: 1 },
              }}
            />
          ))}
        </Box>
      </Box>

      <Box
        sx={{
          borderTop: "1px solid rgba(255,255,255,0.04)",
          backgroundColor: "rgba(11,11,16,0.6)",
          px: "20px",
          py: "8px",
          pt: 1,
          pb: "10px",
        }}
      >
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 0.6 }}>
          <Typography sx={{ fontSize: "10px", fontWeight: 600, color: "#6b6b80", lineHeight: 1 }}>Agent Channels</Typography>
          <Typography sx={{ fontSize: "9px", color: "#3b3b50", lineHeight: 1 }}>6 of 6 online</Typography>
        </Box>
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "5px" }}>
          {["Scheduling", "Dispatch", "Estimates", "Reviews", "Bookkeep.", "Marketing"].map((agent) => (
            <Box
              key={agent}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                px: "8px",
                py: "5px",
                borderRadius: "6px",
                backgroundColor: "rgba(255,255,255,0.02)",
                border: "1px solid rgba(255,255,255,0.04)",
              }}
            >
              <Box sx={{ width: 5, height: 5, borderRadius: "50%", backgroundColor: "#10b981" }} />
              <Typography sx={{ fontSize: "9px", fontWeight: 600, color: "#8b8ba0", lineHeight: 1 }}>
                {agent}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}

function ScheduleMockup() {
  const stats = [
    { label: "Today's Jobs", value: "8" },
    { label: "Unassigned", value: "2" },
    { label: "Avg Duration", value: "1.4h" },
  ];

  const rows = [
    {
      tech: "Ava Carter",
      description: "Routine HVAC tune-up",
      time: "8:00 AM",
      status: "Dispatched",
      statusColor: "#0ea5e9",
    },
    {
      tech: "Marcus Li",
      description: "Leaking pipe repair",
      time: "9:15 AM",
      status: "In Progress",
      statusColor: "#f59e0b",
    },
    {
      tech: "Jalen Brooks",
      description: "Roof gutter inspection",
      time: "11:30 AM",
      status: "Completed",
      statusColor: "#10b981",
    },
    {
      tech: "Priya Shah",
      description: "Bathroom electrical check",
      time: "1:00 PM",
      status: "Unassigned",
      statusColor: "#ef4444",
    },
  ];

  return (
    <Box sx={{ p: 1.2, height: "100%", display: "flex", flexDirection: "column" }}>
      <Typography variant="h6" sx={{ color: "#f5f5f5", mb: 1.25 }}>
        Today's Schedule
      </Typography>

      <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 0.75, mb: 1.2 }}>
        {stats.map((item) => (
          <Box
            key={item.label}
            sx={{
              border: "1px solid rgba(255,255,255,0.08)",
              borderRadius: 1.2,
              p: 1,
              backgroundColor: "rgba(255,255,255,0.03)",
            }}
          >
            <Typography sx={{ color: "#8b8ba0", fontSize: 11, lineHeight: 1.2, mb: 0.3 }}>{item.label}</Typography>
            <Typography sx={{ color: "#fff", fontWeight: 700, fontSize: 20, lineHeight: 1 }}>{item.value}</Typography>
          </Box>
        ))}
      </Box>

      <Box sx={{ border: "1px solid rgba(255,255,255,0.08)", borderRadius: 1.2, p: 1, flex: 1, minHeight: 0, display: "grid", gap: 0.6 }}>
        {rows.map((job) => (
          <Box
            key={`${job.tech}-${job.description}`}
            sx={{
              display: "grid",
              gridTemplateColumns: "1.3fr 2fr 1fr 1fr",
              alignItems: "center",
              p: 0.75,
              borderRadius: 1,
              border: "1px solid rgba(255,255,255,0.04)",
              backgroundColor: "rgba(255,255,255,0.02)",
              gap: 0.6,
            }}
          >
            <Typography sx={{ fontSize: 13, color: "#e6e6ef", fontWeight: 600 }}>{job.tech}</Typography>
            <Typography sx={{ fontSize: 12, color: "#b6b6c9", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{job.description}</Typography>
            <Typography sx={{ fontSize: 12, color: "#8f8fa4", fontFamily: "monospace" }}>{job.time}</Typography>
            <Box
              sx={{
                justifySelf: "end",
                px: 0.8,
                py: 0.2,
                borderRadius: 4,
                fontSize: "10px",
                lineHeight: 1.4,
                fontWeight: 700,
                color: job.statusColor,
                backgroundColor: `${job.statusColor}20`,
                border: `1px solid ${job.statusColor}55`,
              }}
            >
              {job.status}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

function DispatchMockup() {
  const rows = [
    { tech: "Ava Carter", job: "24/7 emergency leak (Downtown)", eta: "ETA 9m", statusColor: "#10b981" },
    { tech: "Marcus Li", job: "HVAC filter replacement (Riverside)", eta: "ETA 17m", statusColor: "#10b981" },
    { tech: "Jalen Brooks", job: "Electrical outage triage (Elm St)", eta: "ETA 22m", statusColor: "#0ea5e9" },
    { tech: "Priya Shah", job: "Re-route dispatch queue", eta: "Pending assignment", statusColor: "#ef4444" },
    { tech: "Noah Green", job: "Final inspection (Eastlake)", eta: "On Hold", statusColor: "#f59e0b" },
  ];

  return (
    <Box sx={{ p: 1.2, height: "100%", display: "flex", flexDirection: "column" }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1.2 }}>
        <Typography variant="h6" sx={{ color: "#f5f5f5" }}>
          Dispatch Board
        </Typography>
        <Chip
          size="small"
          label="3 En Route"
          sx={{
            height: 22,
            color: ACCENT.light,
            fontSize: "10px",
            fontWeight: 600,
            backgroundColor: "rgba(20,184,166,0.12)",
            border: "1px solid rgba(20,184,166,0.32)",
          }}
        />
      </Box>

      <Box sx={{ border: "1px solid rgba(255,255,255,0.08)", borderRadius: 1.2, p: 1, flex: 1, minHeight: 0, display: "grid", gap: 0.6 }}>
        {rows.map((row) => (
          <Box
            key={row.tech}
            sx={{
              display: "grid",
              gridTemplateColumns: "1.2fr 2fr 1fr",
              alignItems: "center",
              px: 0.8,
              py: 0.75,
              borderRadius: 1,
              border: "1px solid rgba(255,255,255,0.04)",
              backgroundColor: "rgba(255,255,255,0.02)",
              gap: 0.8,
            }}
          >
            <Typography sx={{ color: "#ececf5", fontWeight: 600, fontSize: 13 }}>{row.tech}</Typography>
            <Typography sx={{ color: "#b8b8cc", fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{row.job}</Typography>
            <Box
              sx={{
                justifySelf: "end",
                px: 0.9,
                py: 0.25,
                borderRadius: 999,
                fontSize: "10px",
                fontWeight: 700,
                lineHeight: 1.35,
                color: row.statusColor,
                border: `1px solid ${row.statusColor}55`,
                backgroundColor: `${row.statusColor}15`,
              }}
            >
              {row.eta}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

function EstimatesMockup() {
  const stages = ["Draft (3)", "Sent (5)", "Approved (4)", "Converted (12)"];
  const rows = [
    {
      customer: "Harbor Plumbing",
      service: "Boiler replacement quote",
      amount: "$940",
      status: "Draft",
      statusColor: "#ef4444",
    },
    {
      customer: "Northside Electrical",
      service: "Panel inspection",
      amount: "$560",
      status: "Sent",
      statusColor: "#f59e0b",
    },
    {
      customer: "Clearview Landscaping",
      service: "Seasonal cleanup",
      amount: "$1,150",
      status: "Approved",
      statusColor: "#0ea5e9",
    },
    {
      customer: "Summit HVAC",
      service: "Emergency tune-up",
      amount: "$780",
      status: "Converted",
      statusColor: "#10b981",
    },
  ];

  return (
    <Box sx={{ p: 1.2, height: "100%", display: "flex", flexDirection: "column", gap: 1 }}>
      <Typography variant="h6" sx={{ color: "#f5f5f5" }}>
        Estimates Pipeline
      </Typography>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: 0.6,
          p: 0.7,
          borderRadius: 1.2,
          border: "1px solid rgba(255,255,255,0.08)",
          backgroundColor: "rgba(255,255,255,0.02)",
        }}
      >
        {stages.map((stage) => (
          <Box
            key={stage}
            sx={{
              textAlign: "center",
              py: 0.8,
              borderRadius: 1,
              border: "1px solid rgba(20,184,166,0.12)",
              color: "#d6d6e0",
              backgroundColor: "rgba(20,184,166,0.05)",
            }}
          >
            <Typography sx={{ fontSize: 10, color: ACCENT.main, fontWeight: 700, letterSpacing: "0.02em" }}>{stage}</Typography>
          </Box>
        ))}
      </Box>

      <Box sx={{ border: "1px solid rgba(255,255,255,0.08)", borderRadius: 1.2, p: 0.8, flex: 1, minHeight: 0, display: "grid", gap: 0.6 }}>
        {rows.map((row) => (
          <Box
            key={row.customer}
            sx={{
              display: "grid",
              gridTemplateColumns: "1.3fr 1.8fr 1fr 1fr",
              alignItems: "center",
              px: 0.7,
              py: 0.65,
              gap: 0.6,
              borderRadius: 1,
              border: "1px solid rgba(255,255,255,0.04)",
              backgroundColor: "rgba(255,255,255,0.02)",
            }}
          >
            <Typography sx={{ color: "#ececf5", fontWeight: 600, fontSize: 13 }}>{row.customer}</Typography>
            <Typography sx={{ color: "#aeb0bf", fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{row.service}</Typography>
            <Typography sx={{ color: "#fff", fontWeight: 700, fontSize: 13 }}>{row.amount}</Typography>
            <Box
              sx={{
                justifySelf: "end",
                px: 0.8,
                py: 0.2,
                borderRadius: 6,
                fontSize: "10px",
                fontWeight: 700,
                color: row.statusColor,
                border: `1px solid ${row.statusColor}50`,
                backgroundColor: `${row.statusColor}15`,
              }}
            >
              {row.status}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

function InvoicingMockup() {
  const rows = [
    { date: "Mar 03", customer: "Greenline HVAC", service: "Annual tune-up", amount: "+ $1,250", color: "#10b981" },
    { date: "Mar 02", customer: "Ridgeview Electric", service: "Service visit", amount: "Pending", color: "#8f8f8f" },
    { date: "Mar 02", customer: "Harbor Plumbing", service: "Emergency repair", amount: "+ $840", color: "#10b981" },
    { date: "Mar 01", customer: "Blue Cedar Cleaning", service: "Post-job cleanup", amount: "Pending", color: "#8f8f8f" },
    { date: "Mar 01", customer: "Maple Property", service: "Roof inspection", amount: "+ $390", color: "#10b981" },
    { date: "Feb 28", customer: "Summit Electrical", service: "Panel diagnostics", amount: "Pending", color: "#8f8f8f" },
  ];

  return (
    <Box sx={{ p: 1.2, height: "100%", display: "flex", flexDirection: "column", gap: 1 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
        <Typography variant="h6" sx={{ color: "#f5f5f5" }}>
          Invoicing · Recent
        </Typography>
        <Box sx={{ display: "flex", gap: 0.6 }}>
          <Chip
            size="small"
            label="Create Invoice"
            sx={{
              height: 22,
              color: "#0b5",
              borderRadius: 4,
              backgroundColor: "rgba(16,185,129,0.15)",
              border: "1px solid rgba(16,185,129,0.38)",
              fontSize: 10,
              fontWeight: 600,
            }}
          />
          <Chip
            size="small"
            label="Send Batch"
            sx={{
              height: 22,
              color: "#60a5fa",
              borderRadius: 4,
              backgroundColor: "rgba(96,165,250,0.12)",
              border: "1px solid rgba(96,165,250,0.42)",
              fontSize: 10,
              fontWeight: 600,
            }}
          />
        </Box>
      </Box>

      <Box
        sx={{
          border: "1px solid rgba(255,255,255,0.08)",
          borderRadius: 1.2,
          p: 0.8,
          display: "grid",
          gap: 0.6,
          background: "rgba(255,255,255,0.02)",
          flex: 1,
        }}
      >
        {rows.map((row) => (
          <Box
            key={`${row.date}-${row.customer}`}
            sx={{
              display: "grid",
              gridTemplateColumns: "0.8fr 1.7fr 1fr",
              alignItems: "center",
              gap: 0.5,
              py: 0.6,
              px: 0.55,
              borderRadius: 1,
              border: "1px solid rgba(255,255,255,0.05)",
              backgroundColor: "rgba(255,255,255,0.02)",
            }}
          >
            <Typography sx={{ color: "#9f9faf", fontFamily: "monospace", fontSize: 12 }}>{row.date}</Typography>
            <Typography sx={{ color: "#ececf5", fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {row.customer} · {row.service}
            </Typography>
            <Typography
              sx={{
                justifySelf: "end",
                color: row.color,
                fontWeight: 700,
                fontSize: 13,
                letterSpacing: "0.01em",
              }}
            >
              {row.amount}
            </Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

function MockupBrowser({ activeTab, onTabChange }) {
  return (
    <Box
      sx={{
        mt: 4,
        width: "100%",
        mx: "auto",
        height: { xs: 360, sm: 440 },
        backgroundColor: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: "16px",
        overflow: "hidden",
        position: "relative",
      }}
    >
      <Box sx={{ display: "flex", gap: 1, p: 1.5, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <Box sx={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#ff5f56" }} />
        <Box sx={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#ffbd2e" }} />
        <Box sx={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#27ca40" }} />
      </Box>
      <Box sx={{ px: 1.6, py: 1.2, borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <Box
          sx={{
            backgroundColor: "rgba(255,255,255,0.05)",
            borderRadius: { xs: "16px", sm: "50px" },
            p: "4px",
            display: "flex",
            flexDirection: { xs: "column", sm: "row" },
            gap: "4px",
            width: { xs: "100%", sm: "auto" },
            maxWidth: { xs: 340, sm: "100%" },
          }}
        >
          {tabLabels.map((label, index) => (
            <Box
              key={label}
              component="button"
              onClick={() => onTabChange(index)}
              sx={{
                border: "none",
                cursor: "pointer",
                backgroundColor: activeTab === index ? ACCENT.main : "transparent",
                color: activeTab === index ? "#04130f" : "rgba(255,255,255,0.5)",
                borderRadius: "50px",
                width: { xs: "100%", sm: "auto" },
                px: 2.1,
                py: 0.8,
                fontWeight: activeTab === index ? 600 : 500,
                transition: "all 0.2s",
                fontSize: "0.875rem",
                whiteSpace: "nowrap",
                '&:hover': {
                  backgroundColor: activeTab === index ? ACCENT.main : "rgba(255,255,255,0.08)",
                },
              }}
            >
              {label}
            </Box>
          ))}
        </Box>
      </Box>

      <Box sx={{ height: "calc(100% - 82px)", overflow: "hidden", px: 1.2, pb: 1.2 }}>
        <Fade in={activeTab === 0} timeout={300} unmountOnExit>
          <Box sx={{ height: "100%" }}>
            <CommandCenterMockup />
          </Box>
        </Fade>
        <Fade in={activeTab === 1} timeout={300} unmountOnExit>
          <Box sx={{ height: "100%" }}>
            <ScheduleMockup />
          </Box>
        </Fade>
        <Fade in={activeTab === 2} timeout={300} unmountOnExit>
          <Box sx={{ height: "100%" }}
          >
            <DispatchMockup />
          </Box>
        </Fade>
        <Fade in={activeTab === 3} timeout={300} unmountOnExit>
          <Box sx={{ height: "100%" }}>
            <EstimatesMockup />
          </Box>
        </Fade>
        <Fade in={activeTab === 4} timeout={300} unmountOnExit>
          <Box sx={{ height: "100%" }}>
            <InvoicingMockup />
          </Box>
        </Fade>
      </Box>
    </Box>
  );
}

export default function SPLandingPage() {
  const [activeTab, setActiveTab] = useState(0);
  const [visibleSections, setVisibleSections] = useState(() =>
    sectionSeed.reduce((acc, sectionId) => {
      acc[sectionId] = sectionId === "hero";
      return acc;
    }, {}),
  );
  const [isLogoHovered, setIsLogoHovered] = useState(false);
  const sectionRefs = useRef({});
  const isMobile = useMediaQuery("(max-width: 600px)");

  const registerSection = useCallback((id) => {
    return (node) => {
      sectionRefs.current[id] = node;
    };
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const updates = {};

        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.target?.id) {
            updates[entry.target.id] = true;
          }
        });

        if (Object.keys(updates).length) {
          setVisibleSections((prev) => ({
            ...prev,
            ...updates,
          }));
        }
      },
      {
        threshold: 0.2,
        rootMargin: "-10% 0px -12% 0px",
      },
    );

    const nodes = Object.values(sectionRefs.current);
    nodes.forEach((node) => {
      if (node) observer.observe(node);
    });

    return () => {
      observer.disconnect();
    };
  }, []);

  const heroParticles = useMemo(() => {
    const length = isMobile ? 20 : 48;
    return Array.from({ length }).map((_, index) => ({
      id: `hero-particle-${index}`,
      left: `${(index * 17) % 100}%`,
      top: `${Math.min(85, (index * 11) % 85 + 5)}%`,
      size: 2 + (index % 5),
      color: `rgba(20, 184, 166, ${0.05 + (index % 6) * 0.05})`,
      duration: `${3.5 + (index % 8)}s`,
      delay: `${(index % 11) * -0.45}s`,
      drift: `${(index % 4) - 2}px`,
    }));
  }, [isMobile]);

  return (
    <>
      <SEO
        title="Free Field Service Management Software"
        description={LANDING_DESCRIPTION}
        url="https://www.onyx-sp.com"
        jsonLd={[landingSoftwareSchema, landingFaqSchema]}
      />

      <Box
        sx={{
          background:
            "radial-gradient(circle at 14% 20%, rgba(20,184,166,0.16), transparent 40%), radial-gradient(circle at 86% 0%, rgba(20,184,166,0.1), transparent 45%), #0a0a0a",
          color: "#fff",
          minHeight: "100vh",
          position: "relative",
          overflow: "hidden",
          "@keyframes floatUp": {
            "0%": { transform: "translateY(0) translateX(0)", opacity: 0 },
            "20%": { opacity: 1 },
            "100%": { transform: "translateY(-120px) translateX(var(--drift))", opacity: 0 },
          },
          "@keyframes glowPulse": {
            "0%": { textShadow: "0 0 14px rgba(20, 184, 166, 0.15)" },
            "50%": { textShadow: "0 0 24px rgba(20, 184, 166, 0.45)" },
            "100%": { textShadow: "0 0 14px rgba(20, 184, 166, 0.15)" },
          },
          "@keyframes float": {
            "0%,100%": {
              transform: "translateY(0px)",
              filter: "drop-shadow(0 0 20px rgba(20, 184, 166, 0.5))",
            },
            "50%": {
              transform: "translateY(-10px)",
              filter: "drop-shadow(0 0 35px rgba(20, 184, 166, 0.9))",
            },
          },
          "@keyframes shake": {
            "0%, 100%": { transform: "translateX(0) rotate(0deg)" },
            "5%": { transform: "translateX(-6px) rotate(-5deg)" },
            "10%": { transform: "translateX(6px) rotate(5deg)" },
            "15%": { transform: "translateX(-5px) rotate(-4deg)" },
            "20%": { transform: "translateX(5px) rotate(4deg)" },
            "25%": { transform: "translateX(-4px) rotate(-3deg)" },
            "30%": { transform: "translateX(4px) rotate(3deg)" },
            "35%": { transform: "translateX(-2px) rotate(-1deg)" },
            "40%, 100%": { transform: "translateX(0) rotate(0deg)" },
          },
        }}
      >
        <PublicNavBar />

      <Box
        sx={{
          position: "relative",
          pt: "64px",
          pb: { xs: 8, md: 10 },
          overflow: "hidden",
        }}
      >
        <SectionFadeIn id="hero" visibleSections={visibleSections} ref={registerSection("hero")}>
          <Box sx={{ position: "relative", overflow: "hidden", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
            <Box
              sx={{
                position: "absolute",
                inset: 0,
                  display: "grid",
                  pointerEvents: "none",
                  zIndex: 0,
                }}
              >
                {heroParticles.map((particle) => (
                  <Box
                    key={particle.id}
                    sx={{
                      position: "absolute",
                      left: particle.left,
                      top: particle.top,
                      width: `${particle.size}px`,
                      height: `${particle.size}px`,
                      borderRadius: "50%",
                      backgroundColor: particle.color,
                      animation: `floatUp ${particle.duration} linear infinite`,
                      animationDelay: particle.delay,
                      animationFillMode: "both",
                      "--drift": particle.drift,
                    }}
                  />
                ))}
              </Box>

              <Container maxWidth="lg" sx={{ maxWidth: "1200px !important", position: "relative", zIndex: 1 }}>
                <Box
                  sx={{
                    width: { xs: "100%", md: "85%" },
                    mx: "auto",
                    textAlign: "center",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                  }}
                >
                  <Box
                    onMouseEnter={() => setIsLogoHovered(true)}
                    onMouseLeave={() => setIsLogoHovered(false)}
                    sx={{ display: "inline-block", mt: "60px", mb: 1.5 }}
                  >
                    <img
                      src={`${process.env.PUBLIC_URL || ""}/logo-icon.png`}
                      alt="Onyx SP"
                      loading="eager"
                      fetchPriority="high"
                      style={{
                        height: 44,
                        width: "auto",
                        display: "block",
                        position: "relative",
                        zIndex: 2,
                        background: "transparent",
                        margin: 0,
                        mixBlendMode: "screen",
                        animation: isLogoHovered ? "shake 0.35s ease-in-out" : "float 3s ease-in-out infinite",
                        filter: isLogoHovered
                          ? "drop-shadow(0 0 30px rgba(20, 184, 166, 0.9)) drop-shadow(0 0 60px rgba(20, 184, 166, 0.5)) brightness(1.4)"
                          : "drop-shadow(0 0 20px rgba(20, 184, 166, 0.5))",
                        transition: "filter 0.3s ease",
                        cursor: "pointer",
                        willChange: "transform, opacity, filter",
                      }}
                    />
                  </Box>

                  <Typography
                    component="h1"
                    sx={{
                      mt: 0.8,
                      fontSize: { xs: "2rem", sm: "2.4rem", md: "3rem", lg: "3.35rem" },
                      lineHeight: 1.05,
                      fontWeight: 700,
                      letterSpacing: "-0.03em",
                      color: "#fff",
                    }}
                  >
                    AI-Native Software for Service Professionals
                  </Typography>

                  <Typography
                    sx={{
                      mt: 2,
                      maxWidth: 670,
                      mx: "auto",
                      color: "#878C9E",
                      fontSize: { xs: 16, md: 18 },
                      lineHeight: 1.45,
                    }}
                  >
                    Intelligent automation for home and commercial trades
                  </Typography>

                  <Stack direction={{ xs: "column", sm: "row" }} spacing={1.2} justifyContent="center" sx={{ mt: 3 }}>
                    <Button
                      component={Link}
                      to="/register"
                      size="medium"
                      variant="contained"
                      sx={{
                        width: { xs: "100%", sm: "auto" },
                        px: 2.2,
                        py: 1,
                        backgroundColor: ACCENT.main,
                        "&:hover": { backgroundColor: ACCENT.dark },
                        color: "#05201a",
                        fontWeight: 600,
                      }}
                    >
                      Get Started - It's Free
                    </Button>
                  </Stack>
                </Box>

                <MockupBrowser activeTab={activeTab} onTabChange={setActiveTab} />
              </Container>
            </Box>
          </SectionFadeIn>
        </Box>

        <Container
          maxWidth="lg"
          sx={{
            px: { xs: 2, md: 3 },
            py: { xs: 8, md: 10 },
            maxWidth: "1200px !important",
            position: "relative",
            zIndex: 1,
          }}
        >
          <SectionFadeIn id="features" visibleSections={visibleSections} ref={registerSection("features")} sx={{ mb: { xs: 8, md: 10 } }}>
            <Box component="section" aria-label="Features">
              <Typography
                component="h2"
                sx={{
                  mt: 3.8,
                  textAlign: "center",
                  fontSize: { xs: 28, md: 30, lg: 36 },
                  fontWeight: 700,
                  letterSpacing: "-0.01em",
                  color: "#fff",
                }}
              >
                The Future of Field Service is{" "}
                <Box
                  component="span"
                  sx={{
                    color: ACCENT.main,
                    animation: "glowPulse 2s ease-in-out infinite",
                    display: "inline-block",
                    cursor: "pointer",
                    transition: "filter 0.3s ease",
                    "&:hover": {
                      animation: "shake 0.6s ease-in-out, glowPulse 2s ease-in-out infinite",
                      filter: "drop-shadow(0 0 40px rgba(20, 184, 166, 0.45)) brightness(1.3)",
                    },
                  }}
                >
                  Agentic
                </Box>
              </Typography>

              <Box
                sx={{
                  mt: 3.8,
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))" },
                  gap: 1.5,
                }}
              >
                {featureCards.map((item) => {
                  const Icon = item.Icon;
                  return (
                    <Box
                      key={item.title}
                      component={Link}
                      to={item.to}
                      sx={{
                        color: "inherit",
                        textDecoration: "none",
                        display: "block",
                        borderRadius: 3,
                        border: "1px solid rgba(255,255,255,0.06)",
                        p: 2.2,
                        background: "#141414",
                        minHeight: 190,
                        transition: "transform 0.2s ease, border-color 0.2s ease",
                        '&:hover': {
                          transform: "translateY(-2px)",
                          borderColor: "rgba(20,184,166,0.25)",
                        },
                      }}
                    >
                      <Icon sx={{ color: ACCENT.main, mb: 1.2, filter: "drop-shadow(0 0 8px rgba(20, 184, 166, 0.35))" }} />
                      <Typography component="h3" sx={{ fontWeight: 600, color: "#fff", fontSize: 16 }}>
                        {item.title}
                      </Typography>
                      <Typography sx={{ mt: 0.8, color: "#878C9E", fontSize: 13, lineHeight: 1.5 }}>{item.body}</Typography>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          </SectionFadeIn>

          <SectionFadeIn id="pricing" visibleSections={visibleSections} ref={registerSection("pricing")} sx={{ mb: { xs: 8, md: 10 } }}>
            <Typography component="h2" variant="h4" sx={{ color: "#fff", fontWeight: 700, textAlign: "center" }}>
              Simple, Transparent Pricing
            </Typography>
            <Typography variant="body1" sx={{ mt: 1, mb: 5.5, textAlign: "center", color: "rgba(255,255,255,0.55)" }}>
              Start free. Scale when you're ready.
            </Typography>

          <Grid container spacing={0} justifyContent="center" alignItems="stretch">
            <Grid item xs={12} md={5} sx={{ display: "flex", width: "100%", flex: 1, justifyContent: "center" }}>
              <Box
                sx={{
                  border: "1px solid rgba(20,184,166,0.2)",
                  background: "rgba(20,184,166,0.06)",
                  borderRadius: "16px",
                  p: 4,
                  width: { xs: "100%", md: "75%" },
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  height: "100%",
                }}
              >
                <Chip
                  label="MOST POPULAR"
                  sx={{
                    backgroundColor: "rgba(20,184,166,0.16)",
                    color: ACCENT.main,
                    fontWeight: 700,
                    fontSize: "0.7rem",
                    mt: 0,
                  }}
                />
                <Typography variant="h5" sx={{ mt: 1.5, color: "#fff", fontWeight: 700 }}>
                  {pricingCards[0].plan}
                </Typography>
                <Box sx={{ display: "flex", alignItems: "baseline", gap: 0.6, mt: 1 }}>
                  <Typography variant="h3" sx={{ color: "#fff", fontWeight: 800, lineHeight: 1 }}>
                    {pricingCards[0].price}
                  </Typography>
                  <Typography variant="body1" sx={{ color: "rgba(255,255,255,0.55)" }}>
                    {pricingCards[0].period}
                  </Typography>
                </Box>
                <Typography variant="body2" sx={{ mt: 0.5, color: "rgba(255,255,255,0.55)" }}>
                  {pricingCards[0].description}
                </Typography>
                <Divider sx={{ borderBottom: "1px solid rgba(255,255,255,0.06)", my: 2 }} />
                <Box sx={{ display: "grid", gap: 1, mb: 4 }}>
                  {pricingCards[0].features.map((item) => (
                    <Box key={item} sx={{ display: "flex", alignItems: "center", gap: 1.1 }}>
                      <CheckCircleOutlineIcon sx={{ color: ACCENT.main, fontSize: 18 }} />
                      <Typography variant="body2" sx={{ color: "#878C9E" }}>
                        {item}
                      </Typography>
                    </Box>
                  ))}
                </Box>
                <Button
                  component={Link}
                  to="/register"
                  variant="contained"
                  sx={{
                    width: { xs: "100%", sm: "auto" },
                    mt: "auto",
                    py: 1,
                    px: 3,
                    backgroundColor: ACCENT.main,
                    color: "#05201a",
                    borderColor: ACCENT.main,
                    "&:hover": {
                      backgroundColor: ACCENT.dark,
                      borderColor: ACCENT.dark,
                    },
                    textAlign: "center",
                    display: "block",
                    mx: "auto",
                    fontSize: "0.85rem",
                  }}
                >
                  {pricingCards[0].button}
                </Button>
              </Box>
            </Grid>
            <Grid item xs={12} md={5} sx={{ display: "flex", width: "100%", flex: 1, justifyContent: "center" }}>
              <Box
                sx={{
                  border: "1px solid rgba(255,255,255,0.08)",
                  background: "rgba(255,255,255,0.03)",
                  borderRadius: "16px",
                  p: 4,
                  width: { xs: "100%", md: "75%" },
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  height: "100%",
                }}
              >
                <Box sx={{ height: "28px" }} />
                <Typography variant="h5" sx={{ mt: 1.5, color: "#fff", fontWeight: 700 }}>
                  {pricingCards[1].plan}
                </Typography>
                <Box sx={{ display: "flex", alignItems: "baseline", gap: 0.6, mt: 1 }}>
                  <Typography variant="h3" sx={{ color: "#fff", fontWeight: 800, lineHeight: 1 }}>
                    {pricingCards[1].price}
                  </Typography>
                  <Typography variant="body1" sx={{ color: "rgba(255,255,255,0.55)" }}>
                    {pricingCards[1].period}
                  </Typography>
                </Box>
                <Typography variant="body2" sx={{ mt: 0.5, color: "rgba(255,255,255,0.55)" }}>
                  {pricingCards[1].description}
                </Typography>
                <Divider sx={{ borderBottom: "1px solid rgba(255,255,255,0.06)", my: 2 }} />
                <Typography variant="body2" sx={{ color: "#fff", fontWeight: 600, mb: 1.8 }}>
                  {pricingCards[1].headingPrefix}
                </Typography>
                <Box sx={{ display: "grid", gap: 1, mb: 4 }}>
                  {pricingCards[1].features.map((item) => (
                    <Box key={item} sx={{ display: "flex", alignItems: "center", gap: 1.1 }}>
                      <CheckCircleOutlineIcon sx={{ color: ACCENT.main, fontSize: 18 }} />
                      <Typography variant="body2" sx={{ color: "#878C9E" }}>
                        {item}
                      </Typography>
                    </Box>
                  ))}
                </Box>
                <Button
                  component={Link}
                  to="/register"
                  variant="outlined"
                  sx={{
                    width: { xs: "100%", sm: "auto" },
                    mt: "auto",
                    py: 1,
                    px: 3,
                    color: ACCENT.main,
                    borderColor: ACCENT.main,
                    "&:hover": {
                      backgroundColor: "rgba(20,184,166,0.08)",
                      borderColor: ACCENT.dark,
                    },
                    textAlign: "center",
                    display: "block",
                    mx: "auto",
                    fontSize: "0.85rem",
                  }}
                >
                  {pricingCards[1].button}
                </Button>
              </Box>
            </Grid>
          </Grid>
          </SectionFadeIn>

          <SectionFadeIn id="faq" visibleSections={visibleSections} ref={registerSection("faq")}>
            <Box component="section" aria-label="Frequently asked questions">
              <Typography
                component="h2"
                sx={{ fontSize: { xs: 28, md: 36 }, fontWeight: 700, textAlign: "center", color: "#fff" }}
              >
                Frequently asked questions
              </Typography>
              <Box
                sx={{
                  mt: 3.4,
                  maxWidth: { xs: "100%", md: 900 },
                  mx: "auto",
                  px: { xs: 0.5, md: 0 },
                }}
              >
                {faqItems.map((faq) => (
                  <Accordion
                    key={faq.q}
                    elevation={0}
                    sx={{
                      border: "1px solid rgba(255,255,255,0.06)",
                      borderRadius: 2,
                      mb: 1.2,
                      "&:before": { display: "none" },
                      background: "#141414",
                    }}
                  >
                    <AccordionSummary
                      expandIcon={<ExpandMoreIcon sx={{ color: "#878C9E" }} />}
                      sx={{ "& .MuiAccordionSummary-content": { fontWeight: 600 } }}
                    >
                      <Typography component="h3" sx={{ color: "#fff", fontWeight: 600 }}>
                        {faq.q}
                      </Typography>
                    </AccordionSummary>
                    <AccordionDetails>
                      <Typography sx={{ color: "#878C9E", fontSize: 13, lineHeight: 1.6 }}>{faq.a}</Typography>
                    </AccordionDetails>
                  </Accordion>
                ))}
              </Box>
            </Box>
          </SectionFadeIn>
        </Container>

        <PublicFooter />
      </Box>
    </>
  );
}
