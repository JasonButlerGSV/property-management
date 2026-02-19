import { createElement, isValidElement } from "react";
import { Box, Card, Typography } from "@mui/material";

function renderIcon(icon) {
  if (!icon) return null;
  if (isValidElement(icon)) return icon;
  if (typeof icon === "function") {
    const IconComponent = icon;
    return <IconComponent sx={{ fontSize: 18, color: "text.secondary" }} />;
  }
  if (typeof icon === "object" && icon.$$typeof) {
    try {
      return createElement(icon, { sx: { fontSize: 18, color: "text.secondary" } });
    } catch {
      return null;
    }
  }
  return null;
}

function toKpiDisplayValue(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number") return value;
  if (isValidElement(value)) return "";
  if (typeof value === "object" && value.$$typeof) return "";
  if (Array.isArray(value)) return value.length.toString();
  if (typeof value === "object") {
    try {
      return JSON.stringify(value) || "";
    } catch {
      return "";
    }
  }
  try {
    return String(value);
  } catch {
    return "";
  }
}

function KPIDashboard({ items = [] }) {
  const desktopColumns = Math.min(5, Math.max(1, items.length));
  return (
    <Box
      sx={{
        mb: 3,
        display: "grid",
        gap: 1.25,
        gridTemplateColumns: {
          xs: "1fr",
          sm: "repeat(2, minmax(0, 1fr))",
          lg: `repeat(${desktopColumns}, minmax(0, 1fr))`,
        },
      }}
    >
      {items.map((item) => (
        <Box key={item.label}>
          <Card
            onClick={item.onClick}
            sx={{
              height: "100%",
              minHeight: 84,
              borderRadius: 2,
              p: 1.5,
              bgcolor: "background.paper",
              border: "1px solid",
              borderColor: "divider",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 1,
              cursor: item.onClick ? "pointer" : "default",
              transition: "border-color 0.15s ease, transform 0.15s ease",
              "&:hover": item.onClick
                ? {
                    borderColor: item.color || "primary.main",
                    transform: "translateY(-1px)",
                  }
                : {},
            }}
            >
              <Box>{renderIcon(item.icon)}</Box>
              <Typography sx={{ fontWeight: 700, color: item.color || "text.primary", lineHeight: 1.1, fontSize: "1.15rem" }}>
                {toKpiDisplayValue(item.value)}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {item.label}
              </Typography>
          </Card>
        </Box>
      ))}
    </Box>
  );
}

export default KPIDashboard;
