import { Box, Paper, Typography } from "@mui/material";
import GavelIcon from "@mui/icons-material/Gavel";

function FSServiceAgreements() {
  return (
    <Box
      sx={{
        minHeight: "calc(100vh - 92px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        px: { xs: 1, sm: 2 },
      }}
    >
      <Paper
        elevation={0}
        sx={{
          width: "100%",
          maxWidth: 560,
          p: { xs: 3, sm: 4 },
          borderRadius: 2,
          border: "1px solid rgba(245, 158, 11, 0.25)",
          textAlign: "center",
        }}
      >
        <Box
          sx={{
            width: 58,
            height: 58,
            borderRadius: "50%",
            mx: "auto",
            display: "grid",
            placeItems: "center",
            backgroundColor: "rgba(245, 158, 11, 0.15)",
            color: "#F59E0B",
          }}
        >
          <GavelIcon />
        </Box>
        <Typography sx={{ mt: 2, fontSize: 24, fontWeight: 700, color: "text.primary" }}>
          Service Agreements
        </Typography>
        <Typography sx={{ mt: 1, color: "text.secondary", fontSize: 14 }}>
          Coming soon
        </Typography>
      </Paper>
    </Box>
  );
}

export default FSServiceAgreements;

