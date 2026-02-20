import { Box, Button, Container, Paper, Typography } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { useNavigate } from "react-router-dom";
import SEO from "../components/SEO";

const COMPANY_NAME = "Onyx Systems LLC";

const sections = [
  {
    title: "Acceptance of Terms",
    body: `By accessing or using services provided by ${COMPANY_NAME}, you agree to be bound by these Terms of Service. If you do not agree to these terms, you must not use the service.`,
  },
  {
    title: "Description of Service",
    body: `${COMPANY_NAME} provides software tools for property and operations management, including communication, workflows, records, and related business features. Services may be updated, modified, or discontinued from time to time.`,
  },
  {
    title: "User Accounts",
    body: `You are responsible for maintaining accurate account information, protecting account credentials, and all activity under your account. ${COMPANY_NAME} may suspend accounts that violate these terms or applicable law.`,
  },
  {
    title: "Payment Terms",
    body: `Paid plans, subscriptions, and add-on services are billed under the pricing terms presented at purchase. You agree to pay all applicable fees and taxes. ${COMPANY_NAME} may suspend or limit service for unpaid balances.`,
  },
  {
    title: "Data Privacy",
    body: `${COMPANY_NAME} handles personal and business information as described in the Privacy Policy. By using the service, you acknowledge the collection and processing practices described there.`,
  },
  {
    title: "Intellectual Property",
    body: `All software, branding, and content provided by ${COMPANY_NAME} remain the property of ${COMPANY_NAME} or its licensors. No ownership rights are transferred to users except for limited rights needed to use the service.`,
  },
  {
    title: "Limitation of Liability",
    body: `${COMPANY_NAME} is not liable for indirect, incidental, special, consequential, or punitive damages, or for loss of data, profits, or business opportunities, to the extent permitted by law.`,
  },
  {
    title: "Termination",
    body: `${COMPANY_NAME} may suspend or terminate access for violations of these terms, legal requirements, or misuse of the platform. You may stop using the service at any time.`,
  },
  {
    title: "Governing Law",
    body: `These Terms of Service are governed by applicable laws in the jurisdiction where ${COMPANY_NAME} operates, without regard to conflict-of-law rules.`,
  },
  {
    title: "Contact Information",
    body: `For legal questions about these terms, contact ${COMPANY_NAME} at legal@onyx-pm.com.`,
  },
];

function TermsOfService() {
  const navigate = useNavigate();

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default", color: "text.primary", py: { xs: 3, md: 5 } }}>
      <SEO title="Terms of Service" />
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
            Terms of Service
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

export default TermsOfService;
