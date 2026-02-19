import { useTheme } from "@mui/material/styles";

function OnyxLogo({
  variant = "pm",
  size = "default",
  showLabel = true,
  textColor,
  labelColor,
  separatorColor,
  stoneColor,
  title = "Onyx",
}) {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const resolvedTextColor = textColor || (isDark ? "#e8e8ec" : "#0a0a0f");
  const resolvedLabelColor = labelColor || (isDark ? "#888888" : "#6b7280");
  const resolvedSeparatorColor = separatorColor || (isDark ? "#3a3a48" : "#d4d4dc");
  const colors = {
    pm: "#7c3aed",
    sp: "#06b6d4",
    ai: "#3b82f6",
    baseline: resolvedTextColor,
  };

  const labels = {
    pm: "PM",
    sp: "SP",
    ai: "AI",
  };

  const resolvedVariant = Object.prototype.hasOwnProperty.call(colors, variant) ? variant : "baseline";
  const resolvedLabel = labels[resolvedVariant];
  const resolvedShowLabel = Boolean(showLabel && resolvedLabel);
  const resolvedStoneColor = stoneColor || colors[resolvedVariant];

  const scales = {
    small: 0.85,
    default: 1,
    large: 1.35,
  };
  const scale = scales[size] || scales.default;

  const baseWidth = resolvedShowLabel ? 130 : 110;
  const baseHeight = 28;

  return (
    <svg
      width={Math.round(baseWidth * scale)}
      height={Math.round(baseHeight * scale)}
      viewBox={`0 0 ${baseWidth} ${baseHeight}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={title}
      style={{ display: "block" }}
    >
      <rect x="2" y="7.5" width="11" height="11" rx="1.5" transform="rotate(45 7.5 13)" fill={resolvedStoneColor} />
        <text
          x="20"
          y="20"
          fill={resolvedTextColor}
          fontFamily="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
          fontWeight="600"
          fontSize="21"
        letterSpacing="-0.5"
      >
        onyx
      </text>
      {resolvedShowLabel ? (
        <>
          <line x1="80" y1="4" x2="80" y2="24" stroke={resolvedSeparatorColor} strokeWidth="1" />
          <text
            x="88"
            y="19"
            fill={resolvedLabelColor}
            fontFamily="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
            fontWeight="500"
            fontSize="13"
            letterSpacing="1"
          >
            {resolvedLabel}
          </text>
        </>
      ) : null}
    </svg>
  );
}

export default OnyxLogo;
