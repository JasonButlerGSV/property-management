import { useEffect } from "react";
import { Link } from "react-router-dom";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import HandshakeIcon from "@mui/icons-material/Handshake";
import SpeedIcon from "@mui/icons-material/Speed";
import { Box, Button, Chip, Container, Typography } from "@mui/material";
import PublicFooter from "../components/PublicFooter";
import PublicNavBar from "../components/PublicNavBar";

const P = "#7C3AED";
const P_50 = "#F5F3FF";
const G = {
  25: "#FCFCFD",
  100: "#F3F4F6",
  200: "#E5E7EB",
  300: "#D1D5DB",
  400: "#9CA3AF",
  500: "#6B7280",
  900: "#111827",
  950: "#030712",
};

const comingSoonChipSx = {
  backgroundColor: P_50,
  color: P,
  fontWeight: 700,
  fontSize: "0.6rem",
  height: 18,
  ml: 1,
  border: `1px solid ${G[200]}`,
};

const featureCardsSx = {
  backgroundColor: "#FFFFFF",
  border: `1px solid ${G[200]}`,
  borderRadius: "16px",
  p: 4,
  height: "100%",
  display: "flex",
  flexDirection: "column",
  width: "100%",
};

function ensureFontLink(id, href) {
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

export default function WhyOnyx() {
  useEffect(() => {
    window.scrollTo(0, 0);
    ensureFontLink(
      "whyonyx-dm-sans-font",
      "https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700;800&display=swap"
    );
    ensureFontLink(
      "whyonyx-satoshi-font",
      "https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,800,900&display=swap"
    );
  }, []);

  return (
    <Box sx={{ bgcolor: "#FFFFFF", color: G[900], minHeight: "100vh", fontFamily: "'Satoshi', 'DM Sans', sans-serif" }}>
      <PublicNavBar />

      <Box component="main" sx={{ pt: 14 }}>
        <Container
          maxWidth="lg"
          sx={{
            px: { xs: 2, md: 3 },
            maxWidth: "1200px !important",
            pt: 5,
            pb: 3,
          }}
        >
          <Box sx={{ textAlign: "center", maxWidth: 900, mx: "auto" }}>
            <Typography
              variant="h3"
              sx={{
                fontWeight: 800,
                color: G[900],
                display: "inline-flex",
                alignItems: "center",
                letterSpacing: "-0.04em",
              }}
            >
              Why&nbsp;
              <Box
                component="span"
                sx={{
                  fontWeight: 800,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  lineHeight: 1,
                }}
              >
                ONYX
              </Box>{" "}
              <Box
                component="span"
                sx={{
                  fontWeight: 700,
                  fontSize: "0.48em",
                  backgroundColor: P_50,
                  color: P,
                  px: 1.6,
                  py: 0.5,
                  borderRadius: "6px",
                  letterSpacing: "0.05em",
                  textTransform: "uppercase",
                  lineHeight: 1.2,
                  display: "inline-flex",
                  alignItems: "center",
                  ml: 0.75,
                  border: `1px solid ${G[200]}`,
                }}
              >
                PM
              </Box>
              <Box component="span" sx={{ ml: 0.7, verticalAlign: "middle" }}>
                ?
              </Box>
            </Typography>
            <Typography
              variant="body1"
              sx={{
                mt: 2,
                color: G[500],
                fontSize: 17,
                maxWidth: "700px",
                mx: "auto",
              }}
            >
              Free professional-grade tools powered by AI. No compromises.
            </Typography>
          </Box>
        </Container>

        <Container maxWidth="lg" sx={{ pt: 4, pb: 6 }}>
          <Box sx={{ display: "flex", gap: 4, flexDirection: { xs: "column", md: "row" }, alignItems: "stretch" }}>
            <Box sx={{ flex: 1 }}>
              <Box sx={featureCardsSx}>
                <AutoAwesomeIcon sx={{ fontSize: 36, color: P }} />
                <Typography variant="subtitle1" sx={{ mt: 2, fontWeight: 700, color: G[900] }}>
                  Native Agentic AI
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: G[500], lineHeight: 1.7 }}>
                  Intelligence isn&apos;t a feature we bolt on - it&apos;s the foundation. Every workflow is designed with AI at its core.
                </Typography>
                <Box sx={{ mt: 3, display: "flex", flexDirection: "column", gap: 1.5 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: P, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: G[900], fontWeight: 500 }}>
                      AI leasing agent
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: P, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: G[900], fontWeight: 500 }}>
                      Intelligent bookkeeping
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: P, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: G[900], fontWeight: 500 }}>
                      24/7 Maintenance triage
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: P, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: G[900], fontWeight: 500 }}>
                      Revenue management
                    </Typography>
                    <Chip size="small" label="Coming Soon" sx={comingSoonChipSx} />
                  </Box>
                </Box>
              </Box>
            </Box>

            <Box sx={{ flex: 1 }}>
              <Box sx={featureCardsSx}>
                <SpeedIcon sx={{ fontSize: 36, color: P }} />
                <Typography variant="subtitle1" sx={{ mt: 2, fontWeight: 700, color: G[900] }}>
                  Modern Stack, Zero Legacy
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: G[500], lineHeight: 1.7 }}>
                  Built in 2026 with Django, React, and Material UI. No decade-old codebases. No technical debt. We move fast.
                </Typography>
                <Box sx={{ mt: 3, display: "flex", flexDirection: "column", gap: 1.5 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: P, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: G[900], fontWeight: 500 }}>
                      Dark-mode interface designed for daily use
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: P, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: G[900], fontWeight: 500 }}>
                      Mobile-responsive across every screen
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: P, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: G[900], fontWeight: 500 }}>
                      Real-time updates with no page refreshes
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: P, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: G[900], fontWeight: 500 }}>
                      Intuitive navigation with zero learning curve
                    </Typography>
                  </Box>
                </Box>
              </Box>
            </Box>

            <Box sx={{ flex: 1 }}>
              <Box sx={featureCardsSx}>
                <HandshakeIcon sx={{ fontSize: 36, color: P }} />
                <Typography variant="subtitle1" sx={{ mt: 2, fontWeight: 700, color: G[900] }}>
                  Aligned Incentives
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: G[500], lineHeight: 1.7 }}>
                  Our core platform is free. We earn revenue from optional services, priced transparently.
                </Typography>
                <Box sx={{ mt: 3 }}>
                  <Box sx={{ display: "flex", justifyContent: "space-between", py: 1, borderBottom: `1px solid ${G[200]}` }}>
                    <Typography variant="body2" sx={{ color: G[500] }}>
                      Core Platform
                    </Typography>
                    <Typography variant="body2" sx={{ color: "#10B981", fontWeight: 700 }}>
                      $0/mo
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", justifyContent: "space-between", py: 1, borderBottom: `1px solid ${G[200]}` }}>
                    <Typography variant="body2" sx={{ color: G[500] }}>
                      Rent Payments
                    </Typography>
                    <Typography variant="body2" sx={{ color: G[900] }}>
                      2.9% + 30�
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", justifyContent: "space-between", py: 1, borderBottom: `1px solid ${G[200]}` }}>
                    <Typography variant="body2" sx={{ color: G[500] }}>
                      Tenant Screening
                    </Typography>
                    <Typography variant="body2" sx={{ color: G[900] }}>
                      $35/report
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", justifyContent: "space-between", py: 1, borderBottom: `1px solid ${G[200]}` }}>
                    <Typography variant="body2" sx={{ color: G[500] }}>
                      Enterprise Accounting
                    </Typography>
                    <Typography variant="body2" sx={{ color: G[900] }}>
                      $3/unit/mo
                    </Typography>
                  </Box>
                </Box>
              </Box>
            </Box>
          </Box>
        </Container>

        <Container maxWidth="lg" sx={{ px: { xs: 2, md: 3 }, maxWidth: "1200px !important", pt: 2, textAlign: "center" }}>
          <Typography variant="h5" sx={{ fontWeight: 700, color: G[900] }}>
            Ready to switch to modern property management?
          </Typography>
          <Typography variant="body1" sx={{ mt: 1, color: G[500] }}>
            No migration needed. No credit card required. Start managing smarter today.
          </Typography>
          <Button
            component={Link}
            to="/register"
            variant="contained"
            sx={{
              mt: 3,
              backgroundColor: G[950],
              "&:hover": { backgroundColor: "#111827" },
              fontWeight: 700,
              textTransform: "none",
              borderRadius: "10px",
              px: 3,
              py: 1.2,
            }}
          >
            Get Started Free
          </Button>
        </Container>
      </Box>

      <PublicFooter />
    </Box>
  );
}
