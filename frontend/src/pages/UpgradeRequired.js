import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import { Box, Button, Paper, Stack, Typography, useTheme } from "@mui/material";
import { Link, useNavigate } from "react-router-dom";

const ACCOUNTING_FEATURES = [
  "Double-entry bookkeeping",
  "Chart of Accounts",
  "Journal entries",
  "P&L and Balance Sheet reports",
  "Owner statements",
  "Tax reports",
];

function UpgradeRequired() {
  const navigate = useNavigate();
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";

  return (
    <Box
      sx={{
        minHeight: { xs: "calc(100vh - 200px)", md: "calc(100vh - 180px)" },
        display: "grid",
        placeItems: "center",
        px: 1.5,
      }}
    >
      <Paper
        sx={{
          width: "100%",
          maxWidth: 680,
          p: { xs: 2.5, md: 3.5 },
          borderRadius: 2,
          textAlign: "center",
          background:
            isDark
              ? "linear-gradient(180deg, rgba(124,58,237,0.14), rgba(124,58,237,0.04))"
              : "linear-gradient(180deg, rgba(124,58,237,0.08), rgba(124,58,237,0.02))",
        }}
      >
        <Box
          sx={{
            width: 56,
            height: 56,
            borderRadius: "50%",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: isDark ? "rgba(124,58,237,0.24)" : "rgba(124,58,237,0.12)",
            color: "primary.main",
            mb: 1.2,
          }}
        >
          <LockOutlinedIcon />
        </Box>

        <Typography sx={{ fontSize: { xs: 24, md: 28 }, fontWeight: 700, color: "text.primary" }}>
          Enterprise Feature
        </Typography>
        <Typography sx={{ fontSize: 14, color: "text.secondary", mt: 0.8, mb: 2 }}>
          The full accounting suite is available on the Enterprise plan.
        </Typography>

        <Stack
          component="ul"
          spacing={0.8}
          sx={{
            textAlign: "left",
            listStyle: "none",
            p: 0,
            m: "0 auto",
            maxWidth: 420,
            mb: 2.4,
          }}
        >
          {ACCOUNTING_FEATURES.map((feature) => (
            <Box component="li" key={feature} sx={{ display: "flex", alignItems: "center", gap: 0.8 }}>
              <CheckCircleOutlineIcon sx={{ fontSize: 16, color: "primary.main" }} />
              <Typography sx={{ fontSize: 13, color: "text.primary" }}>{feature}</Typography>
            </Box>
          ))}
        </Stack>

        <Button
          variant="contained"
          onClick={() => navigate("/settings?tab=billing")}
          sx={{
            px: 2.4,
            py: 0.85,
            fontWeight: 600,
            fontSize: 13,
            boxShadow: "none",
          }}
        >
          Upgrade to Enterprise
        </Button>
        <Box sx={{ mt: 1.2 }}>
          <Button
            component={Link}
            to="/features/accounting"
            variant="text"
            sx={{ color: "primary.main", fontWeight: 500 }}
          >
            Learn more
          </Button>
        </Box>
      </Paper>
    </Box>
  );
}

export default UpgradeRequired;
