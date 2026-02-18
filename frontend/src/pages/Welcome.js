import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Card,
  CircularProgress,
  Paper,
  Typography,
} from "@mui/material";
import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWallet";
import HomeWorkIcon from "@mui/icons-material/HomeWork";
import HandymanIcon from "@mui/icons-material/Handyman";
import PeopleAltIcon from "@mui/icons-material/PeopleAlt";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import SEO from "../components/SEO";
import { isSPDomain } from "../services/domainContext";
import { useThemeMode } from "../services/themeContext";
import { useUser } from "../services/userContext";
import { getProperties } from "../services/api";

const featureCards = [
  {
    title: "Properties",
    description: "Build your portfolio with clear financial visibility for every address.",
    icon: <HomeWorkIcon sx={{ fontSize: 18 }} />,
    to: "/properties/new",
  },
  {
    title: "Tenants",
    description: "Track contacts, renewals, and communication from one workspace.",
    icon: <PeopleAltIcon sx={{ fontSize: 18 }} />,
    to: "/tenants",
  },
  {
    title: "Accounting",
    description: "Collect rent, review ledgers, and prepare reports as your portfolio grows.",
    icon: <AccountBalanceWalletIcon sx={{ fontSize: 18 }} />,
    to: "/accounting",
  },
  {
    title: "Maintenance",
    description: "Keep units running and respond fast to tenant requests.",
    icon: <HandymanIcon sx={{ fontSize: 18 }} />,
    to: "/maintenance/new",
  },
];

function Welcome() {
  const { user, loading } = useUser();
  const navigate = useNavigate();
  const { mode } = useThemeMode();
  const isSP = isSPDomain();
  const [checkingWorkspace, setCheckingWorkspace] = useState(true);
  const [workspaceMessage, setWorkspaceMessage] = useState("");

  const accent = isSP ? "#14B8A6" : "#7C5CFC";
  const organizationName = user?.organization?.name || "your workspace";
  const firstName = useMemo(() => {
    const candidate = (user?.first_name || user?.username || "friend").trim();
    return candidate ? candidate : "there";
  }, [user?.first_name, user?.username]);

  useEffect(() => {
    let isActive = true;

    const evaluateWorkspace = async () => {
      if (!user || user.role !== "admin") {
        if (isActive) {
          setCheckingWorkspace(false);
        }
        return;
      }

      try {
        const response = await getProperties();
        const properties = Array.isArray(response?.data) ? response.data : [];
        if (isActive && properties.length > 0) {
          navigate("/dashboard", { replace: true });
          return;
        }
      } catch (error) {
        if (isActive) {
          setWorkspaceMessage("Unable to confirm portfolio status right now. Continue to your dashboard to check your properties.");
        }
      } finally {
        if (isActive) {
          setCheckingWorkspace(false);
        }
      }
    };

    evaluateWorkspace();

    return () => {
      isActive = false;
    };
  }, [navigate, user]);

  if (loading || checkingWorkspace) {
    return (
      <Box
        sx={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          bgcolor: "background.default",
        }}
      >
        <CircularProgress size={22} sx={{ color: accent }} />
      </Box>
    );
  }

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        px: 2,
        py: 4,
        background:
          mode === "dark"
            ? `radial-gradient(circle at 20% 10%, ${accent}15 0%, rgba(0, 0, 0, 0.0) 46%), ${
                "linear-gradient(160deg, #09090B 0%, #0b0b0f 45%, #07070a 100%)"
              }`
            : `radial-gradient(circle at 24% 0%, ${accent}14 0%, rgba(255,255,255,0) 46%), #f3f4f6`,
      }}
    >
      <SEO title="Welcome" description="Start your Onyx PM workspace setup." />
      <Paper
        sx={{
          width: "100%",
          maxWidth: 980,
          p: { xs: 2.5, sm: 3.3 },
          borderRadius: 2,
          bgcolor: mode === "dark" ? "rgba(9, 9, 11, 0.88)" : "rgba(255, 255, 255, 0.96)",
          border: mode === "dark" ? "1px solid rgba(255,255,255,0.08)" : "1px solid rgba(0,0,0,0.08)",
          backdropFilter: mode === "dark" ? "blur(4px)" : "none",
        }}
      >
        <Typography sx={{ fontSize: { xs: 28, sm: 34 }, fontWeight: 700, letterSpacing: "-0.02em", color: "text.primary", mb: 1.2 }}>
          Welcome to Onyx PM, {firstName}
        </Typography>
        <Typography sx={{ fontSize: 14, color: "text.secondary", mb: 0.4 }}>
          Your workspace "{organizationName}" is ready. Let&apos;s set up your first property quickly so you can start managing.
        </Typography>
        <Typography sx={{ fontSize: 13, color: "text.secondary", mb: 2.4 }}>
          Onyx helps landlords handle property profiles, tenant records, billing, and maintenance from one place.
        </Typography>

        {workspaceMessage ? (
          <Alert severity="info" sx={{ mb: 1.6 }}>
            {workspaceMessage}
          </Alert>
        ) : null}

        <Button
          component={Link}
          to="/onboarding"
          variant="contained"
          size="medium"
          fullWidth
          sx={{
            background: `linear-gradient(90deg, ${accent}, ${accent}d9)`,
            color: "#fff",
            mb: 1.8,
            textTransform: "none",
            fontWeight: 600,
            py: 1,
            borderRadius: 999,
            boxShadow: "none",
          }}
        >
          Set up your first property
        </Button>

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "repeat(4, 1fr)" }, gap: 1.1, mb: 1.6 }}>
          {featureCards.map((feature) => (
            <Card
              key={feature.title}
              variant="outlined"
              sx={{
                borderColor: "divider",
                background: mode === "dark" ? "rgba(17, 24, 39, 0.7)" : "rgba(255,255,255,0.55)",
                color: "text.primary",
                borderRadius: 1.5,
              }}
            >
              <Box
                component={Link}
                to={feature.to}
                sx={{
                  p: 1.4,
                  textDecoration: "none",
                  color: "inherit",
                  display: "grid",
                  gap: 0.8,
                  minHeight: 112,
                }}
              >
                <Box
                  sx={{
                    width: 30,
                    height: 30,
                    borderRadius: 1,
                    display: "grid",
                    placeItems: "center",
                    backgroundColor: `${accent}1f`,
                    color: accent,
                  }}
                >
                  {feature.icon}
                </Box>
                <Typography sx={{ fontWeight: 600, fontSize: 14 }}>{feature.title}</Typography>
                <Typography sx={{ color: "text.secondary", fontSize: 12 }}>{feature.description}</Typography>
              </Box>
            </Card>
          ))}
        </Box>

        <Box sx={{ display: "flex", flexDirection: { xs: "column", sm: "row" }, gap: 0.8 }}>
          <Button component={Link} to="/dashboard" variant="outlined" size="small" sx={{ textTransform: "none" }}>
            Explore the dashboard
          </Button>
          <Button
            component={Link}
            to="/accounting?tab=import"
            variant="text"
            size="small"
            sx={{ textTransform: "none", color: "text.secondary" }}
          >
            Import data
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}

export default Welcome;
