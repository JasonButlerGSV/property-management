import { useEffect } from "react";
import { alpha, Box, Card, CardContent, Container, Link, Typography, useTheme } from "@mui/material";
import PublicFooter from "../components/PublicFooter";
import PublicNavBar from "../components/PublicNavBar";
import SEO from "../components/SEO";
import { isSPDomain } from "../services/domainContext";
import { useThemeMode } from "../services/themeContext";

const OPEN_ROLES = [
  { title: "Full-Stack Engineer", type: "Full-time", location: "Remote" },
  { title: "Frontend Engineer (React)", type: "Contract", location: "Remote" },
  { title: "Growth Marketing", type: "Full-time", location: "Remote" },
];

function buildMailto(roleTitle) {
  return `mailto:careers@onyxsystems.io?subject=${encodeURIComponent(`Career inquiry: ${roleTitle}`)}`;
}

export default function CareersPage() {
  const theme = useTheme();
  const { mode } = useThemeMode();
  const isSP = isSPDomain();
  const accentColor = isSP ? "#14B8A6" : "#7C5CFC";
  const mutedTextColor = alpha(theme.palette.text.primary, 0.72);
  const cardBg = mode === "dark" ? "rgba(255,255,255,0.03)" : alpha(accentColor, 0.04);
  const cardBorder = mode === "dark" ? alpha(theme.palette.text.primary, 0.2) : alpha(accentColor, 0.22);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: theme.palette.background.default, color: theme.palette.text.primary }}>
      <SEO
        title="Careers � Onyx"
        description="Join the team building AI-native software for property managers. Explore open roles and help us make better operations software accessible to everyone."
      />

      <PublicNavBar />

      <Container maxWidth="md" sx={{ px: { xs: 2, md: 3 }, pt: { xs: 12, md: 14 }, pb: { xs: 8, md: 10 } }}>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 4.5 }}>
          <Box component="section">
            <Typography
              variant="h2"
              component="h1"
              sx={{ fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.2 }}
            >
              Careers at Onyx
            </Typography>
            <Typography
              component="p"
              sx={{
                mt: 2,
                color: mutedTextColor,
                fontSize: { xs: "1rem", md: "1.1rem" },
                lineHeight: 1.7,
                maxWidth: "75ch",
              }}
            >
              We're building the future of business software. Come build with us.
            </Typography>
          </Box>

          <Box component="section" sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Typography component="h2" variant="h4" sx={{ fontWeight: 700 }}>
              Who We Are
            </Typography>
            <Typography component="p" sx={{ color: mutedTextColor, lineHeight: 1.8 }}>
              We&apos;re a small, fast-moving team based in Tennessee building AI-native software for property managers and service professionals. We
              move quickly, care deeply about craft, and keep building momentum by shipping and learning every week.
            </Typography>
            <Typography component="p" sx={{ color: mutedTextColor, lineHeight: 1.8 }}>
              Our mission is simple: great software should be accessible to everyone, not just teams with large budgets. We design with operators in
              mind so workflows stay practical and decisions stay obvious.
            </Typography>
          </Box>

          <Box component="section" sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Typography component="h2" variant="h4" sx={{ fontWeight: 700 }}>
              How We Work
            </Typography>
            <Typography component="p" sx={{ color: mutedTextColor, lineHeight: 1.8 }}>
              We&apos;re remote-friendly and pragmatic by design. We value ownership, clear communication, and shipping over meetings.
              Our stack is Django + React + MUI, and we optimize for clarity and reliability over ceremony.
            </Typography>
            <Typography component="p" sx={{ color: mutedTextColor, lineHeight: 1.8 }}>
              We use AI tools every day as core infrastructure, helping us move from repetitive tasks to high-leverage problem solving.
              That&apos;s how we keep momentum high and feedback loops short.
            </Typography>
          </Box>

          <Box component="section" sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <Typography component="h2" variant="h4" sx={{ fontWeight: 700 }}>
              Open Positions
            </Typography>
            <Typography sx={{ color: mutedTextColor, lineHeight: 1.75 }}>
              We&apos;re currently hiring for the roles below.
            </Typography>

            <Box sx={{ display: "grid", gap: 2, mt: 1, gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)", lg: "repeat(3, 1fr)" } }}>
              {OPEN_ROLES.map((role) => (
                <Card
                  key={role.title}
                  variant="outlined"
                  sx={{
                    borderColor: cardBorder,
                    borderRadius: 2.5,
                    backgroundColor: cardBg,
                    color: theme.palette.text.primary,
                  }}
                >
                  <CardContent sx={{ display: "flex", flexDirection: "column", gap: 1.25 }}>
                    <Typography component="h3" variant="h6" sx={{ fontWeight: 700 }}>
                      {role.title}
                    </Typography>
                    <Typography component="p" sx={{ color: mutedTextColor, lineHeight: 1.6 }}>
                      {role.type}
                    </Typography>
                    <Typography component="p" sx={{ color: mutedTextColor, lineHeight: 1.6 }}>
                      {role.location}
                    </Typography>
                    <Link
                      href={buildMailto(role.title)}
                      sx={{ color: accentColor, fontWeight: 600, alignSelf: "flex-start", mt: 0.75 }}
                      underline="hover"
                    >
                      Learn more ?
                    </Link>
                  </CardContent>
                </Card>
              ))}
            </Box>

            <Typography sx={{ color: mutedTextColor, lineHeight: 1.7, mt: 1 }}>
              Don&apos;t see your role? We&apos;re always looking for exceptional people. Reach out at
              {" "}
              <Link href="mailto:careers@onyxsystems.io" sx={{ color: accentColor, fontWeight: 600 }} underline="hover">
                careers@onyxsystems.io
              </Link>
            </Typography>
          </Box>
        </Box>
      </Container>

      <PublicFooter />
    </Box>
  );
}
