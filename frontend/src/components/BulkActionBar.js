import { Box, Button, Typography } from "@mui/material";

export default function BulkActionBar({ selectedCount, actions = [] }) {
  if (!selectedCount) return null;

  return (
    <Box
      sx={{
        position: "sticky",
        top: 8,
        zIndex: 20,
        mb: 2,
        p: 1.5,
        borderRadius: 2,
        border: "1px solid rgba(167,139,250,0.45)",
        backgroundColor: "rgba(109,40,217,0.92)",
        color: "#fff",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 1.5,
        flexWrap: "wrap",
      }}
    >
      <Typography sx={{ fontWeight: 600 }}>{selectedCount} selected</Typography>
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
              borderColor: "rgba(255,255,255,0.38)",
              color: action.variant === "outlined" ? "#fff" : undefined,
              backgroundColor:
                action.variant === "outlined"
                  ? "transparent"
                  : "rgba(255,255,255,0.14)",
              "&:hover": {
                backgroundColor:
                  action.variant === "outlined"
                    ? "rgba(255,255,255,0.1)"
                    : "rgba(255,255,255,0.22)",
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
