import { Link } from "react-router-dom";
import { Box, Container, Link as MuiLink, Stack, Typography } from "@mui/material";
import { useTheme as useMuiTheme } from "@mui/material/styles";
import OnyxLogo from "./OnyxLogo";
import LinkedInIcon from "@mui/icons-material/LinkedIn";
import featureMenuConfig from "../pages/features/featureMenuConfig";

export default function PublicFooter() {
  const theme = useMuiTheme();
  const isDarkMode = theme.palette.mode === "dark";
  const background = isDarkMode ? "#0b0f14" : "#f6f7fb";
  const textColor = isDarkMode ? "#e8e8ec" : "#111827";
  const mutedTextColor = isDarkMode ? "rgba(255,255,255,0.65)" : "#6b7280";
  const logoTextColor = isDarkMode ? "#f8f9fc" : "#0a0a0f";
  const logoVariant = "ai";
  const logoStoneColor = "#111";
  const logoBadgeColor = "#9ca3af";
  const logoTitle = "onyx | AI";
  const featureLinks = (featureMenuConfig && featureMenuConfig.length ? featureMenuConfig : []).map((item) => ({
    label: item.title,
    route: item.route,
  }));

  return (
    <Box sx={{ mt: 8, bgcolor: background, color: textColor, pt: 6, pb: 4 }}>
      <Container maxWidth="lg" sx={{ px: { xs: 2, md: 3 }, maxWidth: "1200px !important" }}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "1.5fr 1fr 1fr 1fr 1fr" },
            gap: { xs: 2.5, md: 6 },
            alignItems: "start",
          }}
        >
          <Box>
            <Link
              to="/"
              style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", cursor: "pointer" }}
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
            <Typography sx={{ mt: 1.2, fontSize: 12, color: mutedTextColor }}>© 2026 Onyx Systems LLC</Typography>
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 700, mb: 1.4 }}>Features</Typography>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: featureLinks.length > 6 ? "repeat(2, minmax(0, 1fr))" : "1fr",
                gap: 0.75,
              }}
            >
              {featureLinks.map((feature) => (
                <MuiLink
                  key={feature.label}
                  component={Link}
                  to={feature.route || "/"}
                  underline="none"
                  color={mutedTextColor}
                  sx={{ fontSize: 13, "&:hover": { color: textColor } }}
                >
                  {feature.label}
                </MuiLink>
              ))}
            </Box>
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
                to="/news"
                underline="none"
                color={mutedTextColor}
                sx={{ fontSize: 13, "&:hover": { color: textColor } }}
              >
                News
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
                to="/careers"
                underline="none"
                color={mutedTextColor}
                sx={{ fontSize: 13, "&:hover": { color: textColor } }}
              >
                Careers
              </MuiLink>
              <MuiLink
                href="https://www.linkedin.com/company/onyx-systems-llc"
                target="_blank"
                rel="noopener noreferrer"
                underline="none"
                color={mutedTextColor}
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: 13,
                  "&:hover": { color: textColor },
                }}
              >
                <LinkedInIcon sx={{ fontSize: 16 }} />
                LinkedIn
              </MuiLink>
            </Stack>
          </Box>
          <Box>
            <Typography sx={{ fontWeight: 700, mb: 1.4 }}>Products</Typography>
            <Stack spacing={1}>
              <MuiLink
                href="https://www.onyx-pm.com"
                target="_blank"
                rel="noopener noreferrer"
                underline="none"
                color={mutedTextColor}
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: 13,
                  "&:hover": { color: textColor },
                }}
              >
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    backgroundColor: "#7C5CFC",
                    transform: "rotate(45deg)",
                    flexShrink: 0,
                  }}
                />
                Onyx PM
              </MuiLink>
              <MuiLink
                href="https://www.onyx-sp.com"
                target="_blank"
                rel="noopener noreferrer"
                underline="none"
                color={mutedTextColor}
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: 13,
                  "&:hover": { color: textColor },
                }}
              >
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    backgroundColor: "#14B8A6",
                    transform: "rotate(45deg)",
                    flexShrink: 0,
                  }}
                />
                Onyx SP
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
      </Container>
    </Box>
  );
}
