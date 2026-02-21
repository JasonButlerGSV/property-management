import { useEffect } from "react";
import { Link } from "react-router-dom";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import HandshakeIcon from "@mui/icons-material/Handshake";
import SpeedIcon from "@mui/icons-material/Speed";
import { Box, Button, Chip, Container, Typography } from "@mui/material";
import PublicFooter from "../components/PublicFooter";
import PublicNavBar from "../components/PublicNavBar";
import SEO from "../components/SEO";

const mutedText = "text.secondary";
const TEAL = "#14B8A6";
const ONYX_ACCENT = "#7C3AED";

const comingSoonChipSx = {
  backgroundColor: "rgba(124,58,237,0.15)",
  color: ONYX_ACCENT,
  fontWeight: 700,
  fontSize: "0.6rem",
  height: 18,
  ml: 1,
};

const featureCardsSx = {
  backgroundColor: "background.paper",
  border: "1px solid",
  borderColor: "divider",
  borderRadius: "16px",
  p: 4,
  height: "100%",
  display: "flex",
  flexDirection: "column",
  width: "100%",
};

export default function WhyOnyxSP() {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <Box sx={{ bgcolor: "background.default", color: "text.primary", fontFamily: "Inter, Roboto, sans-serif" }}>
      <SEO title="Why Onyx SP" url="https://www.onyx-sp.com/why-onyx" />

      <PublicNavBar />

      <Box sx={{ pt: "64px" }}>
        <Container
          maxWidth="lg"
          sx={{
            px: { xs: 2, md: 3 },
            maxWidth: "1200px !important",
            pt: 14,
            pb: 6,
          }}
        >
          <Box sx={{ textAlign: "center", maxWidth: 900, mx: "auto" }}>
            <Typography
              variant="h3"
              sx={{
                fontWeight: 800,
                color: "text.primary",
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              Why&nbsp;
              <Box
                component="span"
                sx={{
                  fontFamily: "'Syne', sans-serif",
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  lineHeight: 1,
                  verticalAlign: "middle",
                }}
              >
                ONYX
              </Box>{" "}
              <Box
                component="span"
                sx={{
                  fontFamily: "'Syne', sans-serif",
                  fontWeight: 600,
                  fontSize: "0.5em",
                  backgroundColor: "rgba(20,184,166,0.15)",
                  color: TEAL,
                  px: 2,
                  py: 0.5,
                  borderRadius: "6px",
                  verticalAlign: "middle",
                  letterSpacing: "0.05em",
                  textTransform: "uppercase",
                  lineHeight: 1.4,
                  display: "inline-flex",
                  alignItems: "center",
                }}
              >
                SP
              </Box>
              <Box component="span" sx={{ ml: 0.5, verticalAlign: "middle" }}>
                ?
              </Box>
            </Typography>
            <Typography
              variant="body1"
              sx={{
                mt: 2,
                color: mutedText,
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
          <Box
            sx={{ display: "flex", gap: 4, flexDirection: { xs: "column", md: "row" }, alignItems: "stretch" }}
          >
            <Box sx={{ flex: 1 }}>
              <Box sx={featureCardsSx}>
                <AutoAwesomeIcon
                  sx={{
                    fontSize: 36,
                    color: TEAL,
                    filter: "drop-shadow(0 0 8px rgba(20,184,166,0.6))",
                  }}
                />
                <Typography variant="subtitle1" sx={{ mt: 2, fontWeight: 700, color: "text.primary" }}>
                  Native Agentic AI
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: mutedText, lineHeight: 1.7 }}>
                  Intelligence isn't a feature we bolt on -- it's the foundation. Every workflow is designed with AI at its core.
                </Typography>
                <Box sx={{ mt: 3, display: "flex", flexDirection: "column", gap: 1.5 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "text.primary" }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: TEAL, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 500 }}>
                      AI scheduling agent
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "text.primary" }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: TEAL, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 500 }}>
                      Intelligent bookkeeping
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "text.primary" }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: TEAL, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 500 }}>
                      24/7 Job triage
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap", color: "text.primary" }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: TEAL, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 500 }}>
                      Revenue management
                    </Typography>
                    <Chip size="small" label="Coming Soon" sx={comingSoonChipSx} />
                  </Box>
                </Box>
              </Box>
            </Box>

            <Box sx={{ flex: 1 }}>
              <Box sx={featureCardsSx}>
                <SpeedIcon
                  sx={{
                    fontSize: 36,
                    color: TEAL,
                    filter: "drop-shadow(0 0 8px rgba(20,184,166,0.6))",
                  }}
                />
                <Typography variant="subtitle1" sx={{ mt: 2, fontWeight: 700, color: "text.primary" }}>
                  Modern Stack, Zero Legacy
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: mutedText, lineHeight: 1.7 }}>
                  Built in 2026 with Django, React, and Material UI. No decade-old codebases. No technical debt. We move fast.
                </Typography>
                <Box sx={{ mt: 3, display: "flex", flexDirection: "column", gap: 1.5 }}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "text.primary" }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: TEAL, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 500 }}>
                      Dark-mode interface designed for daily use
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "text.primary" }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: TEAL, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 500 }}>
                      Mobile-responsive across every screen
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "text.primary" }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: TEAL, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 500 }}>
                      Real-time updates with no page refreshes
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "text.primary" }}>
                    <CheckCircleIcon sx={{ fontSize: 16, color: TEAL, flexShrink: 0 }} />
                    <Typography variant="body2" sx={{ color: "text.primary", fontWeight: 500 }}>
                      Intuitive navigation with zero learning curve
                    </Typography>
                  </Box>
                </Box>
              </Box>
            </Box>

            <Box sx={{ flex: 1 }}>
              <Box sx={featureCardsSx}>
                <HandshakeIcon
                  sx={{
                    fontSize: 36,
                    color: TEAL,
                    filter: "drop-shadow(0 0 8px rgba(20,184,166,0.6))",
                  }}
                />
                <Typography variant="subtitle1" sx={{ mt: 2, fontWeight: 700, color: "text.primary" }}>
                  Aligned Incentives
                </Typography>
                <Typography variant="body2" sx={{ mt: 1, color: mutedText, lineHeight: 1.7 }}>
                  Our core platform is free. We earn revenue from optional services, priced transparently.
                </Typography>
                <Box sx={{ mt: 3 }}>
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: "space-between",
                      py: 1,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                    }}
                  >
                    <Typography variant="body2" sx={{ color: mutedText }}>
                      Core Platform
                    </Typography>
                    <Typography variant="body2" sx={{ color: TEAL, fontWeight: 700 }}>
                      $0/mo
                    </Typography>
                  </Box>
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: "space-between",
                      py: 1,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                    }}
                  >
                    <Typography variant="body2" sx={{ color: mutedText }}>
                      Payment Processing
                    </Typography>
                    <Typography variant="body2" sx={{ color: "text.primary" }}>
                      2.9% + 30�
                    </Typography>
                  </Box>
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: "space-between",
                      py: 1,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                    }}
                  >
                    <Typography variant="body2" sx={{ color: mutedText }}>
                      Enterprise Features
                    </Typography>
                    <Typography variant="body2" sx={{ color: "text.primary" }}>
                      $49/mo
                    </Typography>
                  </Box>
                </Box>
              </Box>
            </Box>
          </Box>
        </Container>

        <Container
          maxWidth="lg"
          sx={{
            px: { xs: 2, md: 3 },
            maxWidth: "1200px !important",
            pt: 4,
            textAlign: "center",
          }}
        >
          <Typography variant="h5" sx={{ fontWeight: 600, color: "text.primary" }}>
            Ready to modernize your service business?
          </Typography>
          <Typography variant="body1" sx={{ mt: 1, color: mutedText }}>
            No migration needed. No credit card required. Start managing smarter today.
          </Typography>
          <Button
            component={Link}
            to="/register"
            variant="contained"
            sx={{
              mt: 3,
              backgroundColor: TEAL,
              "&:hover": { backgroundColor: "#0D9488" },
              fontWeight: 600,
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
