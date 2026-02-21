import { useState } from "react";
import { useTheme } from "@mui/material/styles";

function FloatingStone({ onClick }) {
  const theme = useTheme();
  const [hovered, setHovered] = useState(false);

  return (
    <button
      type="button"
      onClick={onClick}
      title="Command Center (/)"
      aria-label="Command Center (/)"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        all: "unset",
        position: "fixed",
        bottom: 24,
        right: 24,
        width: 40,
        height: 40,
        padding: 0,
        margin: 0,
        border: 0,
        outline: "none",
        background: "none",
        backgroundColor: "transparent",
        boxShadow: "none",
        borderRadius: 0,
        appearance: "none",
        WebkitAppearance: "none",
        cursor: "pointer",
        zIndex: 1200,
        display: "grid",
        placeItems: "center",
        transform: hovered ? "scale(1.05)" : "scale(1)",
        transition: "transform 0.15s ease",
        color: theme.palette.primary.main,
      }}
    >
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true" style={{ background: "transparent" }}>
        <rect
          x="8"
          y="8"
          width="18"
          height="18"
          rx="2.5"
          transform="rotate(45 17 17)"
          fill="currentColor"
          style={{
            filter: hovered ? "drop-shadow(0 3px 10px rgba(0,0,0,0.24))" : "drop-shadow(0 2px 8px rgba(0,0,0,0.2))",
          }}
        />
        <text
          x="17"
          y="17"
          fill="#ffffff"
          fontFamily="Inter, sans-serif"
          fontWeight="600"
          fontSize="14"
          textAnchor="middle"
          dominantBaseline="central"
        >
          /
        </text>
      </svg>
    </button>
  );
}

export default FloatingStone;
