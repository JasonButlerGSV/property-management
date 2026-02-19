function OnyxStone({
  color = "#7c3aed",
  size = 32,
  showShortcut = false,
  shortcut = "/",
  shortcutColor = "#ffffff",
  title = "Onyx Stone",
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={title}
      style={{ display: "block" }}
    >
      <rect x="5" y="5" width="16" height="16" rx="2" transform="rotate(45 13 13)" fill={color} />
      {showShortcut ? (
        <text
          x="16"
          y="19"
          fill={shortcutColor}
          fontFamily="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
          fontWeight="600"
          fontSize="11"
          textAnchor="middle"
        >
          {shortcut}
        </text>
      ) : null}
    </svg>
  );
}

export default OnyxStone;
