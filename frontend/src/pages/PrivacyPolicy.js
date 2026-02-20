import { Box, Button, Container, Paper, Typography } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { useNavigate } from "react-router-dom";
import SEO from "../components/SEO";

const COMPANY_NAME = "Onyx Systems LLC";

const sections = [
  {
    title: "Information We Collect",
    body: `${COMPANY_NAME} may collect account details, profile information, billing information, communication records, property data, and usage data needed to provide and improve the service.`,
  },
  {
    title: "How We Use Information",
    body: `${COMPANY_NAME} uses collected information to operate the platform, process transactions, provide support, secure accounts, communicate service updates, and improve product performance.`,
  },
  {
    title: "Data Storage and Security",
    body: `${COMPANY_NAME} applies reasonable administrative, technical, and organizational safeguards to protect data. No method of transmission or storage is guaranteed to be completely secure.`,
  },
  {
    title: "Third Party Services",
    body: `${COMPANY_NAME} uses trusted service providers, including Stripe for payment processing and Resend for transactional email delivery. Their services are governed by their own terms and privacy policies.`,
  },
  {
    title: "Tenant Data",
    body: `${COMPANY_NAME} processes tenant-related information on behalf of customer organizations to support leasing, communication, and property operations workflows.`,
  },
  {
    title: "Data Retention",
    body: `${COMPANY_NAME} retains information for as long as necessary to provide services, comply with legal obligations, resolve disputes, and enforce agreements.`,
  },
  {
    title: "Your Rights",
    body: `Subject to applicable law, you may request access, correction, deletion, or export of your personal data held by ${COMPANY_NAME}.`,
  },
  {
    title: "Children's Privacy",
    body: `${COMPANY_NAME} services are not directed to children under 13, and ${COMPANY_NAME} does not knowingly collect personal data from children under 13.`,
  },
  {
    title: "Changes to Policy",
    body: `${COMPANY_NAME} may update this Privacy Policy from time to time. Material changes will be posted with an updated effective date.`,
  },
  {
    title: "Contact",
    body: `For privacy-related questions, contact ${COMPANY_NAME} at legal@onyx-pm.com.`,
  },
];

function PrivacyPolicy() {
  const navigate = useNavigate();

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default", color: "text.primary", py: { xs: 3, md: 5 } }}>
      <SEO title="Privacy Policy" />
      <Container maxWidth="md">
        <Paper
          elevation={0}
          sx={{
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 2,
            p: { xs: 2.2, sm: 3, md: 4 },
          }}
        >
          <Button
            variant="text"
            startIcon={<ArrowBackIcon />}
            onClick={() => navigate(-1)}
            sx={{ mb: 1.5, color: "text.secondary" }}
          >
            Back
          </Button>
          <Typography variant="h4" sx={{ mb: 0.5 }}>
            Privacy Policy
          </Typography>
          <Typography sx={{ color: "text.secondary", mb: 2.5 }}>
            Last updated: February 2026
          </Typography>

          {sections.map((section) => (
            <Box key={section.title} sx={{ mb: 2.1 }}>
              <Typography variant="h6" sx={{ mb: 0.6 }}>
                {section.title}
              </Typography>
              <Typography sx={{ color: "text.secondary", lineHeight: 1.6 }}>{section.body}</Typography>
            </Box>
          ))}
        </Paper>
      </Container>
    </Box>
  );
}

export default PrivacyPolicy;
