import { useEffect } from "react";
import { alpha, Box, Container, Link, Typography, useTheme } from "@mui/material";
import PublicFooter from "../components/PublicFooter";
import PublicNavBar from "../components/PublicNavBar";
import SEO from "../components/SEO";
import { isSPDomain } from "../services/domainContext";
import { useThemeMode } from "../services/themeContext";

function ContactPage() {
  const theme = useTheme();
  const { mode } = useThemeMode();
  const isSP = isSPDomain();
  const accentColor = isSP ? "#14B8A6" : "#7C5CFC";

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <Box
      sx={{
        minHeight: "100vh",
        bgcolor: theme.palette.background.default,
        color: theme.palette.text.primary,
      }}
    >
      <SEO title="Contact Us � Onyx" description="Have questions, feedback, or need support? We'd love to hear from you." />
      <PublicNavBar />
      <Container
        maxWidth="sm"
        sx={{
          px: 2,
          py: { xs: 8, md: 10 },
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 3,
        }}
      >
        <Box sx={{ width: "100%", display: "flex", flexDirection: "column", gap: 2.5 }}>
          <Typography
            variant="h3"
            component="h1"
            sx={{ fontWeight: 700, letterSpacing: "-0.02em" }}
          >
            Contact Us
          </Typography>
          <Typography sx={{ color: "text.secondary", lineHeight: 1.7 }}>
            Have questions, feedback, or need support? We'd love to hear from you.
          </Typography>
          <Box>
            <Typography sx={{ color: "text.secondary", mb: 0.5 }}>Email us at</Typography>
            <Typography
              component="p"
              sx={{
                color: theme.palette.text.primary,
                fontWeight: 600,
                wordBreak: "break-word",
              }}
            >
              <Link
                href="mailto:support@onyxsystems.io"
                underline="hover"
                sx={{ color: accentColor, fontWeight: 600 }}
              >
                support@onyxsystems.io
              </Link>
            </Typography>
          </Box>
          <Box
            sx={{
              mt: 1,
              mx: "auto",
              maxWidth: 460,
              px: 3,
              py: 2,
              borderRadius: 2,
              border: `1px solid ${mode === "dark" ? alpha(theme.palette.text.primary, 0.16) : alpha(accentColor, 0.25)}`,
              bgcolor: mode === "dark" ? "rgba(255,255,255,0.02)" : alpha(accentColor, 0.05),
            }}
          >
            <Typography sx={{ color: theme.palette.text.secondary, lineHeight: 1.7 }}>
              We typically respond within 24 hours.
            </Typography>
            <Typography sx={{ color: "text.primary", fontWeight: 600, mt: 1.25 }}>
              Urgent support
            </Typography>
            <Typography sx={{ color: theme.palette.text.secondary, lineHeight: 1.7 }}>
              For urgent issues, reach out directly via email with &apos;URGENT&apos; in the subject line.
            </Typography>
          </Box>
        </Box>
      </Container>
      <PublicFooter />
    </Box>
  );
}

export default ContactPage;
