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
        mb: 1.5,
        display: "grid",
        gap: 1,
        gridTemplateColumns: {
          xs: "1fr",
          sm: "repeat(2, minmax(0, 1fr))",
          lg: `repeat(${desktopColumns}, minmax(0, 1fr))`,
        },
      }}
    >
      {items.map((item) => (
        <Box key={item.label} sx={{ minWidth: 0 }}>
          <Card
            onClick={item.onClick}
            sx={{
              minHeight: 48,
              height: 48,
              borderRadius: 1,
              px: 1.5,
              py: 1,
              bgcolor: "background.paper",
              border: "1px solid",
              borderColor: "divider",
              borderLeft: "3px solid",
              borderLeftColor: item.color || "primary.main",
              display: "flex",
              alignItems: "center",
              gap: 0.9,
              overflow: "hidden",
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
            <Box
              sx={{
                color: "text.secondary",
                width: 18,
                height: 18,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              {renderIcon(item.icon)}
            </Box>
            <Typography
              sx={{
                fontWeight: 700,
                color: item.color || "text.primary",
                fontSize: "1.1rem",
                lineHeight: 1,
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              {toKpiDisplayValue(item.value)}
            </Typography>
            <Typography
              sx={{
                color: "text.secondary",
                fontSize: "0.75rem",
                lineHeight: 1.2,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              {item.label}
            </Typography>
          </Card>
        </Box>
      ))}
    </Box>
  );
}

export default KPIDashboard;
