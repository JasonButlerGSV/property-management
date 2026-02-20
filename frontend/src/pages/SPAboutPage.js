import { useEffect } from "react";
import { Box, Container, Typography } from "@mui/material";
import PublicFooter from "../components/PublicFooter";
import PublicNavBar from "../components/PublicNavBar";
import SEO from "../components/SEO";

const TEAL = "#14B8A6";

function AccentText({ children }) {
  return (
    <Box component="span" sx={{ color: TEAL, fontWeight: 700 }}>
      {children}
    </Box>
  );
}

export default function SPAboutPage() {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <Box
      sx={{
        minHeight: "100vh",
        position: "relative",
        overflow: "hidden",
        color: "#fff",
        fontFamily: "'Inter', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
        backgroundColor: "#070b11",
        backgroundImage: `radial-gradient(circle at 18% 6%, rgba(20, 184, 166, 0.30) 0%, transparent 42%),
          radial-gradient(circle at 86% 18%, rgba(13, 148, 136, 0.22) 0%, transparent 44%),
          radial-gradient(circle at 50% 100%, rgba(20, 184, 166, 0.18) 0%, transparent 58%)`,
      }}
    >
      <SEO
        title="About Onyx SP"
        description="Onyx SP helps service professionals run smarter operations with AI-native scheduling, dispatch, invoicing, and customer workflows built for field teams."
      />

      <PublicNavBar />

      <Container
        maxWidth="lg"
        sx={{
          px: { xs: 2, md: 3 },
          pt: { xs: 14, md: 16 },
          pb: { xs: 10, md: 12 },
          position: "relative",
          zIndex: 1,
          display: "grid",
          gap: { xs: 5, md: 7 },
        }}
      >
        <Box component="section">
          <Typography
            component="h1"
            variant="h2"
            sx={{ fontWeight: 800, letterSpacing: "-0.03em", lineHeight: 1.15 }}
          >
            About Onyx SP
          </Typography>
          <Typography
            component="p"
            sx={{
              mt: 2.5,
              maxWidth: "840px",
              color: "rgba(255,255,255,0.72)",
              fontSize: { xs: "1rem", md: "1.1rem" },
              lineHeight: 1.75,
            }}
          >
            We are building AI-native field service management software that helps small and growing operations run every day like an enterprise team � from scheduling and dispatch to invoicing and customer care.
          </Typography>
        </Box>

        <Box component="section">
          <Typography component="h2" variant="h4" sx={{ fontWeight: 700 }}>
            Our Story
          </Typography>
          <Typography component="p" sx={{ mt: 2, color: "rgba(255,255,255,0.78)", lineHeight: 1.8 }}>
            Built in Tennessee by a team that has worked with service professionals, we saw too many technicians and office teams stuck with clunky, expensive software.
          </Typography>
          <Typography component="p" sx={{ mt: 2, color: "rgba(255,255,255,0.78)", lineHeight: 1.8 }}>
            Onyx SP was founded to change that, so trades like <AccentText>plumbers, electricians, HVAC techs, and landscapers</AccentText> could get software as sophisticated as enterprise tools without enterprise overhead.
          </Typography>
          <Typography component="p" sx={{ mt: 2, color: "rgba(255,255,255,0.78)", lineHeight: 1.8 }}>
            The goal has always been simple: give team leads better visibility and less friction, with a core platform that starts free at <AccentText>$0</AccentText>.
          </Typography>
        </Box>

        <Box component="section">
          <Typography component="h2" variant="h4" sx={{ fontWeight: 700 }}>
            What We&apos;re Building
          </Typography>
          <Typography component="p" sx={{ mt: 2, color: "rgba(255,255,255,0.78)", lineHeight: 1.8 }}>
            We are building smart scheduling and dispatch that balances real-time jobs, routes technicians intelligently, and keeps calendars realistic. We are also focused on fast estimate creation, follow-up, and invoicing so your team can move from acceptance to payment with minimal handoffs.
          </Typography>
          <Typography component="p" sx={{ mt: 2, color: "rgba(255,255,255,0.78)", lineHeight: 1.8 }}>
            On top of that core, Onyx SP includes complete customer management, review monitoring, and outbound marketing campaigns, all designed to strengthen retention and reputation without adding noise.
          </Typography>
          <Typography component="p" sx={{ mt: 2, color: "rgba(255,255,255,0.78)", lineHeight: 1.8 }}>
            Every operation gets an <AccentText>AI command center</AccentText> that monitors workflows and helps you stay proactive, so small issues are addressed before they become expensive surprises.
          </Typography>
          <Typography component="p" sx={{ mt: 2, color: "rgba(255,255,255,0.78)", lineHeight: 1.8 }}>
            The core product remains free to start, and enterprise features are available as your operation grows for teams that need deeper control and scale.
          </Typography>
        </Box>

        <Box component="section">
          <Typography component="h2" variant="h4" sx={{ fontWeight: 700 }}>
            How We Build
          </Typography>
          <Typography component="p" sx={{ mt: 2, color: "rgba(255,255,255,0.78)", lineHeight: 1.8 }}>
            We are <AccentText>trade-agnostic but trade-aware</AccentText> � so workflows fit how each field business operates without forcing a one-size-fits-all rigid model.
          </Typography>
          <Typography component="p" sx={{ mt: 2, color: "rgba(255,255,255,0.78)", lineHeight: 1.8 }}>
            We <AccentText>ship fast</AccentText> and ship improvements every week, using real feedback from operators in active businesses, not guesswork.
          </Typography>
          <Typography component="p" sx={{ mt: 2, color: "rgba(255,255,255,0.78)", lineHeight: 1.8 }}>
            Pricing is <AccentText>transparent</AccentText> by default so teams can forecast confidently from day one, with clear separation between core and optional enterprise features.
          </Typography>
          <Typography component="p" sx={{ mt: 2, color: "rgba(255,255,255,0.78)", lineHeight: 1.8 }}>
            We build for both of your most critical users: <AccentText>technicians and customers</AccentText>; fast internal operations and polished customer experiences have to improve together.
          </Typography>
        </Box>
      </Container>

      <PublicFooter />
    </Box>
  );
}
