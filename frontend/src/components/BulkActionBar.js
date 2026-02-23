import { Box, Button, Typography } from "@mui/material";

export default function BulkActionBar({ selectedCount, actions = [], onClear }) {
  if (!selectedCount) return null;

  return (
    <Box
      sx={{
        mb: 1,
        px: 2,
        py: 1,
        borderRadius: 2,
        backgroundColor: "rgba(124, 92, 252, 0.08)",
        border: "1px solid rgba(124, 92, 252, 0.25)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 1.5,
        flexWrap: "wrap",
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
        <Typography variant="body2" sx={{ fontWeight: 600, color: "#7C5CFC" }}>
          {selectedCount} selected
        </Typography>
        {onClear ? (
          <Button
            size="small"
            onClick={onClear}
            sx={{ color: "text.secondary", textTransform: "none", fontSize: "0.75rem" }}
          >
            Clear
          </Button>
        ) : null}
      </Box>
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
        {actions.map((action) => (
          <Button
            key={action.label}
            size="small"
            variant={action.variant || "contained"}
            color={action.color || "inherit"}
            disabled={Boolean(action.disabled)}
            onClick={action.onClick}
            sx={{
              textTransform: "none",
              borderColor: "rgba(124,92,252,0.4)",
              color: action.variant === "outlined" ? "#7C5CFC" : undefined,
              backgroundColor: action.variant === "outlined" ? "transparent" : "rgba(124, 92, 252, 0.08)",
              "&:hover": {
                backgroundColor: action.variant === "outlined" ? "rgba(124, 92, 252, 0.1)" : "rgba(124, 92, 252, 0.16)",
              },
            }}
          >
            {action.label}
          </Button>
        ))}
      </Box>
    </Box>
  );
}
