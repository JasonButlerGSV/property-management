import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Box, Container, Typography } from "@mui/material";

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

const FOOTER_COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Features", to: "/features/listings" },
      { label: "Pricing", to: "/#pricing" },
      { label: "Changelog", to: "/blog" },
      { label: "Roadmap", to: "/about" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", to: "/about" },
      { label: "Blog", to: "/blog" },
      { label: "Contact", to: "/about" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Terms", to: "/terms" },
      { label: "Privacy", to: "/privacy" },
      { label: "Security", to: "/privacy" },
    ],
  },
];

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
      <Box
        component="nav"
        sx={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          height: 64,
          px: 5,
          bgcolor: "#FFFFFF",
          borderBottom: `1px solid ${G[200]}`,
          backdropFilter: "blur(12px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Link to="/" style={{ display: "flex", alignItems: "center", gap: 8, textDecoration: "none" }}>
          <div style={{ width: 20, height: 20, background: P, borderRadius: 4, transform: "rotate(45deg)" }} />
          <span style={{ fontWeight: 800, fontSize: 16, color: G[900] }}>
            onyx <span style={{ fontWeight: 400, color: G[300] }}>|</span>{" "}
            <span style={{ fontWeight: 500, color: G[500] }}>AI</span>
          </span>
        </Link>

        <Box sx={{ display: "flex", alignItems: "center", gap: 4 }}>
          <Link to="/features/listings" style={{ fontSize: 14, color: G[500], textDecoration: "none", fontWeight: 500 }}>Features</Link>
          <Link to="/#pricing" style={{ fontSize: 14, color: G[500], textDecoration: "none", fontWeight: 500 }}>Pricing</Link>
          <Link to="/why-onyx" style={{ fontSize: 14, color: G[500], textDecoration: "none", fontWeight: 500 }}>Why Onyx?</Link>
          <Link to="/login" style={{ fontSize: 14, color: G[900], textDecoration: "none", fontWeight: 600 }}>Log In</Link>
          <Link to="/register" style={{ fontSize: 14, color: "#FFFFFF", textDecoration: "none", fontWeight: 600, background: G[950], padding: "9px 22px", borderRadius: 8 }}>
            Get Started Free
          </Link>
        </Box>
      </Box>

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

      <Box component="footer" sx={{ px: 5, pt: 7, pb: 4, borderTop: `1px solid ${G[200]}`, maxWidth: 1100, mx: "auto" }}>
        <Box sx={{ display: "flex", justifyContent: "space-between", mb: 4.5, gap: 3, flexWrap: "wrap" }}>
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
              <Box sx={{ width: 20, height: 20, bgcolor: P, borderRadius: "4px", transform: "rotate(45deg)" }} />
              <Typography sx={{ fontWeight: 800, fontSize: 16, color: G[900] }}>
                onyx <Box component="span" sx={{ fontWeight: 400, color: G[300] }}>|</Box>{" "}
                <Box component="span" sx={{ fontWeight: 500, color: G[500] }}>AI</Box>
              </Typography>
            </Box>
            <Typography sx={{ fontSize: 14, color: G[500], maxWidth: 260, lineHeight: 1.6 }}>
              AI-native property management for modern landlords.
            </Typography>
          </Box>

          <Box sx={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {FOOTER_COLUMNS.map((column) => (
              <Box key={column.title}>
                <Typography sx={{ fontSize: 12, fontWeight: 700, color: G[900], mb: 1.75, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  {column.title}
                </Typography>
                {column.links.map((item) => (
                  <Link key={item.label} to={item.to} style={{ display: "block", fontSize: 14, color: G[500], textDecoration: "none", marginBottom: 10 }}>
                    {item.label}
                  </Link>
                ))}
              </Box>
            ))}
          </Box>
        </Box>

        <Box sx={{ borderTop: `1px solid ${G[200]}`, pt: 3, display: "flex", justifyContent: "space-between", fontSize: 13, color: G[400] }}>
          <span>(c) 2026 Onyx Systems LLC</span>
          <span>Built in Knoxville, TN</span>
        </Box>
      </Box>
    </Box>
  );
}
