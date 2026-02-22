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

function PageHeader({
  title,
  subtitle,
  actions = null,
  titleTypographyProps = {},
  subtitleTypographyProps = {},
}) {
  const { sx: titleTypographySx = {}, ...titleTypographyRest } = titleTypographyProps;
  const { sx: subtitleTypographySx = {}, ...subtitleTypographyRest } =
    subtitleTypographyProps;
  const safeTitle = toSafeText(title);
  const safeSubtitle = toSafeText(subtitle);
  return (
    <Box
      sx={{
        mt: 0,
        mb: 1.5,
        display: "flex",
        alignItems: { xs: "flex-start", sm: "center" },
        justifyContent: "space-between",
        gap: 1.5,
        flexWrap: "wrap",
      }}
    >
      <Box>
        <Typography
          variant="h4"
          sx={{
            fontWeight: 700,
            fontSize: { xs: "1.15rem", sm: "1.25rem" },
            lineHeight: 1.2,
            ...titleTypographySx,
          }}
          {...titleTypographyRest}
        >
          {safeTitle}
        </Typography>
        {safeSubtitle ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              fontSize: "0.75rem",
              mt: 0.2,
              ...subtitleTypographySx,
            }}
            {...subtitleTypographyRest}
          >
            {safeSubtitle}
          </Typography>
        ) : null}
      </Box>
      {actions ? <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>{actions}</Box> : null}
    </Box>
  );
}

export default PageHeader;
