import { Box, Typography } from "@mui/material";

export default function FSCustomers() {
  return (
    <Box sx={{ textAlign: "center", py: 6, color: "text.secondary" }}>
      <Typography variant="h6" sx={{ fontWeight: 600, color: "text.primary", mb: 1 }}>
        Customers
      </Typography>
      <Typography>Customer management coming soon</Typography>
    </Box>
  );
}
