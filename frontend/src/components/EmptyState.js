import React from "react";
import { Box, Button, Stack, Typography } from "@mui/material";

function EmptyState({
  icon = null,
  title = "Nothing here yet",
  description = "",
  actionLabel = "",
  onAction = null,
  actionVariant = "outlined",
  actionColor = "primary",
  actionSx = null,
  secondaryActionLabel = "",
  onSecondaryAction = null,
  secondaryActionVariant = "outlined",
  secondaryActionColor = "primary",
  secondaryActionSx = null,
  minHeight = 220,
}) {
  return (
    <Box
      sx={{
        minHeight,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        px: 2,
        py: 2.5,
      }}
    >
      <Stack spacing={1} alignItems="center" sx={{ maxWidth: 560 }}>
        {icon ? (
          <Box
            sx={{
              color: "text.disabled",
              "& .MuiSvgIcon-root": {
                fontSize: 48,
              },
            }}
          >
            {icon}
          </Box>
        ) : null}
        <Typography variant="h6" sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
        {description ? (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {description}
          </Typography>
        ) : null}
        {actionLabel || secondaryActionLabel ? (
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1} sx={{ pt: 0.5 }}>
            {actionLabel ? (
              <Button
                variant={actionVariant}
                color={actionColor}
                onClick={onAction}
                sx={{ textTransform: "none", ...actionSx }}
              >
                {actionLabel}
              </Button>
            ) : null}
            {secondaryActionLabel ? (
              <Button
                variant={secondaryActionVariant}
                color={secondaryActionColor}
                onClick={onSecondaryAction}
                sx={{ textTransform: "none", ...secondaryActionSx }}
              >
                {secondaryActionLabel}
              </Button>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
    </Box>
  );
}

export default EmptyState;
