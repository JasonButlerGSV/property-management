import { Link } from "react-router-dom";
import { Box, Container, Divider, Link as MuiLink, Stack, Typography } from "@mui/material";
import { useTheme as useMuiTheme } from "@mui/material/styles";
import { isSPDomain } from "../services/domainContext";
import OnyxLogo from "./OnyxLogo";

export default function PublicFooter() {
  const isSP = isSPDomain();
  const theme = useMuiTheme();
  const isDarkMode = theme.palette.mode === "dark";
  const background = isDarkMode ? "#0b0f14" : "#f6f7fb";
  const borderColor = isDarkMode ? "rgba(255,255,255,0.12)" : "#e5e7eb";
  const textColor = isDarkMode ? "#e8e8ec" : "#111827";
  const mutedTextColor = isDarkMode ? "rgba(255,255,255,0.65)" : "#6b7280";
  const logoTextColor = isDarkMode ? "#f8f9fc" : "#0a0a0f";
  const logoVariant = isSP ? "sp" : "ai";
  const logoStoneColor = isSP ? "#14b8a6" : isDarkMode ? "#7c3aed" : "#000000";
  const logoBadgeColor = isSP ? "#14b8a6" : "#9ca3af";
  const logoTitle = isSP ? "Onyx SP" : "Onyx AI";

  return (
    <Box sx={{ mt: 8, bgcolor: background, color: textColor, pt: 6, pb: 4 }}>
      <Container maxWidth="lg" sx={{ px: { xs: 2, md: 3 }, maxWidth: "1200px !important" }}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "repeat(4, minmax(0, 1fr))" },
            gap: 2.5,
          }}
        >
          <Box>
            <Link
              to="/"
              style={{ textDecoration: "none", display: "flex", alignItems: "center", cursor: "pointer", marginBottom: "24px" }}
            >
            <OnyxLogo
              variant={logoVariant}
              size="default"
              showLabel
              title={logoTitle}
                textColor={logoTextColor}
                stoneColor={logoStoneColor}
              labelColor={logoBadgeColor}
              separatorColor={logoBadgeColor}
            />
          </Link>
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 700, mb: 1.4 }}>Company</Typography>
            <Stack spacing={1}>
              <MuiLink
                component={Link}
                to="/about"
                underline="none"
                color={mutedTextColor}
                sx={{ fontSize: 13, "&:hover": { color: textColor } }}
              >
                About
              </MuiLink>
              <MuiLink
                component={Link}
                to="/blog"
                underline="none"
                color={mutedTextColor}
                sx={{ fontSize: 13, "&:hover": { color: textColor } }}
              >
                Blog
              </MuiLink>
              <MuiLink
                component={Link}
                to="/contact"
                underline="none"
                color={mutedTextColor}
                sx={{ fontSize: 13, "&:hover": { color: textColor } }}
              >
                Contact
              </MuiLink>
              <MuiLink
                component={Link}
                to="/security"
                underline="none"
                color={mutedTextColor}
                sx={{ fontSize: 13, "&:hover": { color: textColor } }}
              >
                Security
              </MuiLink>
              <MuiLink
                component={Link}
                to="/careers"
                underline="none"
                color={mutedTextColor}
                sx={{ fontSize: 13, "&:hover": { color: textColor } }}
              >
                Careers
              </MuiLink>
            </Stack>
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 700, mb: 1.4 }}>Product</Typography>
            <Stack spacing={1}>
              <MuiLink
                component={Link}
                to="/#features"
                underline="none"
                color={mutedTextColor}
                sx={{ fontSize: 13, "&:hover": { color: textColor } }}
              >
                Features
              </MuiLink>
              <MuiLink
                component={Link}
                to="/#pricing"
                underline="none"
                color={mutedTextColor}
                sx={{ fontSize: 13, "&:hover": { color: textColor } }}
              >
                Pricing
              </MuiLink>
            </Stack>
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 700, mb: 1.4 }}>Legal</Typography>
            <Stack spacing={1}>
              <MuiLink
                component={Link}
                to="/terms"
                underline="none"
                color={mutedTextColor}
                sx={{ fontSize: 13, "&:hover": { color: textColor } }}
              >
                Terms
              </MuiLink>
              <MuiLink
                component={Link}
                to="/privacy"
                underline="none"
                color={mutedTextColor}
                sx={{ fontSize: 13, "&:hover": { color: textColor } }}
              >
                Privacy
              </MuiLink>
            </Stack>
          </Box>
        </Box>
        <Divider sx={{ mt: 2.8, borderColor }} />
        <Box
          sx={{
            mt: 1.4,
            display: "flex",
            justifyContent: { xs: "center", md: "space-between" },
            alignItems: "center",
            flexDirection: { xs: "column", md: "row" },
            gap: 0.8,
          }}
        >
          <Typography sx={{ fontSize: 12, color: mutedTextColor }}>© 2026 Onyx Systems LLC</Typography>
        </Box>
      </Container>
    </Box>
  );
}
