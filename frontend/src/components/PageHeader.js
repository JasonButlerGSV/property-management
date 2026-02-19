import { isValidElement } from "react";
import { Box, Typography } from "@mui/material";

function toSafeText(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (isValidElement(value)) return "";
  if (typeof value === "object" && value.$$typeof) return "";
  try {
    return String(value);
  } catch {
    return "";
  }
}

function PageHeader({ title, subtitle, actions = null }) {
  const safeTitle = toSafeText(title);
  const safeSubtitle = toSafeText(subtitle);
  return (
    <Box
      sx={{
        mt: 0,
        mb: 3,
        display: "flex",
        alignItems: { xs: "flex-start", sm: "center" },
        justifyContent: "space-between",
        gap: 2,
        flexWrap: "wrap",
      }}
    >
      <Box>
        <Typography variant="h4" sx={{ fontWeight: 700 }}>
          {safeTitle}
        </Typography>
        {safeSubtitle ? (
          <Typography variant="body2" color="text.secondary">
            {safeSubtitle}
          </Typography>
        ) : null}
      </Box>
      {actions ? <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>{actions}</Box> : null}
    </Box>
  );
}

export default PageHeader;
