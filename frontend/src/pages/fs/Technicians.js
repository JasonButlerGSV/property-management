import { Box, Typography } from "@mui/material";

export default function FSTechnicians() {
  return (
    <Box sx={{ textAlign: "center", py: 6, color: "text.secondary" }}>
      <Typography variant="h6" sx={{ fontWeight: 600, color: "text.primary", mb: 1 }}>
        Technicians
      </Typography>
      <Typography>Technician management coming soon</Typography>
    </Box>
  );
}
