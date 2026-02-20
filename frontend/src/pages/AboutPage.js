import { useEffect } from "react";
import { alpha, Box, Container, Typography, useTheme } from "@mui/material";
import PublicFooter from "../components/PublicFooter";
import PublicNavBar from "../components/PublicNavBar";
import SEO from "../components/SEO";

const accentColor = "#7C5CFC";

function AccentText({ children }) {
  return (
    <Box component="span" sx={{ color: accentColor, fontWeight: 700 }}>
      {children}
    </Box>
  );
}

export default function AboutPage() {
  const theme = useTheme();
  const mutedTextColor = alpha(theme.palette.text.primary, 0.72);
  const leadTextColor = alpha(theme.palette.text.primary, 0.58);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: theme.palette.background.default, color: theme.palette.text.primary }}>
      <SEO
        title="About Onyx PM"
        description="Onyx PM is a modern, AI-native property management platform built to help landlords manage portfolios faster with transparent pricing and proactive automation."
      />

      <PublicNavBar />

      <Container maxWidth="md" sx={{ px: { xs: 2, md: 3 }, pt: { xs: 12, md: 14 }, pb: { xs: 8, md: 10 } }}>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <Box component="section">
            <Typography
              variant="h2"
              component="h1"
              sx={{ fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.2 }}
            >
              About Onyx PM
            </Typography>
            <Typography
              component="p"
              sx={{
                mt: 2,
                color: mutedTextColor,
                fontSize: { xs: "1rem", md: "1.1rem" },
                lineHeight: 1.7,
              }}
            >
              We&apos;re building modern, AI-native property management software that helps landlords move faster, make smarter decisions, and run operations with less manual overhead.
            </Typography>
          </Box>

          <Box component="section" sx={{ mt: 1 }}>
            <Typography component="h2" variant="h4" sx={{ fontWeight: 700 }}>
              Our Story
            </Typography>
            <Typography component="p" sx={{ mt: 2, color: leadTextColor, lineHeight: 1.8 }}>
              Built in Tennessee by a small team frustrated with legacy property management tools, Onyx PM was created to solve the daily pain points we saw every step of the landlord journey�manual follow-ups, fragmented workflows, and bloated software stacks that move too slowly.
            </Typography>
            <Typography component="p" sx={{ mt: 2, color: leadTextColor, lineHeight: 1.8 }}>
              We founded Onyx PM on a simple belief: property managers deserve software that is <AccentText>intelligent, beautiful, and free to start</AccentText>. That means removing unnecessary complexity while giving teams practical automation from day one.
            </Typography>
            <Typography component="p" sx={{ mt: 2, color: leadTextColor, lineHeight: 1.8 }}>
              Our approach is <AccentText>AI-native</AccentText>, not AI-on-top. We are not bolting models onto old workflows. We are building automation into the product core so your portfolio management becomes proactive instead of reactive.
            </Typography>
          </Box>

          <Box component="section" sx={{ mt: 1 }}>
            <Typography component="h2" variant="h4" sx={{ fontWeight: 700 }}>
              What We&apos;re Building
            </Typography>
            <Typography component="p" sx={{ mt: 2, color: leadTextColor, lineHeight: 1.8 }}>
              Onyx PM delivers end-to-end property management for modern operators: listing creation and visibility, leasing and tenant applications, rent collection and payments, maintenance coordination, and accounting workflows that keep books clean.
            </Typography>
            <Typography component="p" sx={{ mt: 2, color: leadTextColor, lineHeight: 1.8 }}>
              At the center sits our <AccentText>AI command center</AccentText>, designed to monitor portfolio events, suggest next actions, and keep teams on top of obligations before small problems become large costs. It is built to reduce repetitive work and surface what matters.
            </Typography>
            <Typography component="p" sx={{ mt: 2, color: leadTextColor, lineHeight: 1.8 }}>
              The core product is free to get started, and we keep pricing practical as you scale. For larger operations, enterprise accounting adds advanced financial depth without losing the core simplicity that gets teams adopted quickly.
            </Typography>
          </Box>

          <Box component="section" sx={{ mt: 1 }}>
            <Typography component="h2" variant="h4" sx={{ fontWeight: 700 }}>
              How We Build
            </Typography>
            <Typography component="p" sx={{ mt: 2, color: leadTextColor, lineHeight: 1.8 }}>
              We <AccentText>ship fast</AccentText> because software only gets better when people can use it early, test it often, and shape the next iteration in real time.
            </Typography>
            <Typography component="p" sx={{ mt: 2, color: leadTextColor, lineHeight: 1.8 }}>
              We <AccentText>extend, don&apos;t rebuild</AccentText> for every possible integration. We focus on a strong, composable core so capabilities can scale with you instead of locking you into unnecessary rewrites.
            </Typography>
            <Typography component="p" sx={{ mt: 2, color: leadTextColor, lineHeight: 1.8 }}>
              We keep pricing <AccentText>transparent</AccentText>, invest in a landlord experience that feels straightforward, and give tenant workflows equal attention because a strong landlord platform has to work for everyone involved.
            </Typography>
          </Box>
        </Box>
      </Container>

      <PublicFooter />
    </Box>
  );
}
