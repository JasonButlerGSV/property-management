import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Box, Container, Typography } from "@mui/material";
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

function ensureFontLink(id, href) {
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

export default function Careers() {
  useEffect(() => {
    window.scrollTo(0, 0);
    ensureFontLink(
      "careers-dm-sans-font",
      "https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700;800&display=swap"
    );
    ensureFontLink(
      "careers-satoshi-font",
      "https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,800,900&display=swap"
    );
  }, []);

  return (
    <Box sx={{ bgcolor: "#FFFFFF", color: G[900], minHeight: "100vh", fontFamily: "'Satoshi', 'DM Sans', sans-serif" }}>
      <PublicNavBar />

      <Box component="main" sx={{ pt: 14 }}>
        <Container maxWidth="lg" sx={{ px: { xs: 2, md: 3 }, pt: 5, pb: 6, textAlign: "center" }}>
          <Typography variant="h3" sx={{ fontWeight: 800, color: G[900], letterSpacing: "-0.04em" }}>
            Careers
          </Typography>
          <Typography variant="body1" sx={{ mt: 2, color: G[500] }}>
            Help us build the future of property management.
          </Typography>
        </Container>

        <Container maxWidth="md" sx={{ px: { xs: 2, md: 3 }, pb: 10 }}>
          <Box sx={{ p: { xs: 3, md: 4 }, bgcolor: "#FFFFFF", border: `1px solid ${G[200]}`, borderRadius: "16px" }}>
            <Box sx={{ display: "inline-flex", alignItems: "center", fontSize: 12, fontWeight: 700, color: P, bgcolor: P_50, borderRadius: 999, px: 1.5, py: 0.75, letterSpacing: "0.06em", textTransform: "uppercase", mb: 2 }}>
              Team
            </Box>
            <Typography variant="h5" sx={{ fontWeight: 700, color: G[900], mb: 2 }}>
              Why Work at Onyx PM?
            </Typography>
            <Typography variant="body1" sx={{ color: G[500], lineHeight: 1.8 }}>
              We&apos;re a small, fast-moving team building AI-native property management software. If you&apos;re excited about making professional tools accessible to everyone, we&apos;d love to hear from you.
            </Typography>
          </Box>

          <Box sx={{ mt: 4, p: { xs: 3, md: 4 }, bgcolor: "#FFFFFF", border: `1px solid ${G[200]}`, borderRadius: "16px" }}>
            <Typography variant="h5" sx={{ fontWeight: 700, color: G[900], mb: 2 }}>
              Open Positions
            </Typography>
            <Typography variant="body1" sx={{ color: G[500], lineHeight: 1.8 }}>
              No open positions right now
            </Typography>
            <Typography variant="body2" sx={{ mt: 1, color: G[400], lineHeight: 1.7 }}>
              But we&apos;re always interested in hearing from talented people. Reach out at careers@onyx-pm.com
            </Typography>
          </Box>
        </Container>
      </Box>

      <PublicFooter />
    </Box>
  );
}
