/**
 * ONYX DESIGN SYSTEM — Color Tokens v5
 *
 * Single source of truth for all color values.
 * Import from here — never hardcode hex values in components.
 *
 * Usage:
 *   import { brand, product, neutral, priority, status } from '@/constants/onyx-tokens';
 *   // or wherever you place this file
 */

// ─────────────────────────────────────────────────────
// BRAND
// ─────────────────────────────────────────────────────
export const brand = {
  black: "#111118",       // Master Onyx gem. Logo, favicon, loading mark.
  soft: "#1A1A24",        // Slightly lighter for elevated dark surfaces.
  bevel: "rgba(255,255,255,0.15)", // Inner bevel highlight (light mode)
  bevelDark: "rgba(255,255,255,0.25)", // Inner bevel highlight (dark mode)
};

// ─────────────────────────────────────────────────────
// PRODUCT STONES
// Each product has a gemstone color with hover/pressed states.
// These appear ONLY in the product switcher, nav shell gem,
// active sidebar tint, and primary CTA. Never inside modules.
// ─────────────────────────────────────────────────────
export const product = {
  pm: {
    name: "Property Management",
    stone: "Amethyst",
    hex: "#7C3AED",
    hover: "#6D28D9",
    pressed: "#5B21B6",
  },
  sp: {
    name: "Service Pro",
    stone: "Cobalt",
    hex: "#1D4ED8",
    hover: "#1E40AF",
    pressed: "#1A3A9E",
  },
  np: {
    name: "Nonprofit",
    stone: "Emerald",
    hex: "#059669",
    hover: "#047857",
    pressed: "#065F46",
  },
  hc: {
    name: "Healthcare",
    stone: "Ruby",
    hex: "#DC2626",
    hover: "#C42020",
    pressed: "#AB1B1B",
  },
  pos: {
    name: "Point of Sale",
    stone: "Coral",
    hex: "#EA580C",
    hover: "#D14D08",
    pressed: "#B84306",
  },
};

// ─────────────────────────────────────────────────────
// GEM ANIMATION
// Colored product stones forge into the black Onyx.
// Used only in the LandingPage GemAccordion.
// ─────────────────────────────────────────────────────
export const gem = {
  stones: [
    product.pm.hex,   // Amethyst
    product.sp.hex,   // Cobalt
    product.np.hex,   // Emerald
    product.hc.hex,   // Ruby
    product.pos.hex,  // Coral
  ],
  final: brand.black, // All stones forge into Onyx Black
};

// ─────────────────────────────────────────────────────
// NEUTRAL SCALE
// Blue-tinted mineral grays. 14 tokens per mode.
// ─────────────────────────────────────────────────────
export const neutral = {
  light: {
    page:          "#F5F5F8",  // App background
    surface:       "#FFFFFF",  // Cards, panels, modals
    surfaceHover:  "#FAFAFE",  // Hovered row or card
    surfaceActive: "#F3F3F8",  // Pressed / selected row
    muted:         "#F0F0F5",  // Input backgrounds, code blocks
    borderStrong:  "#D4D4DC",  // Dividers, prominent edges
    border:        "#E2E2EA",  // Card borders, panel edges
    borderSubtle:  "#EDEDF3",  // Row separators
    textPrimary:   "#111118",  // Headings, titles
    textSecondary: "#4B4B5F",  // Body text, descriptions
    textTertiary:  "#7B7B90",  // Timestamps, metadata, hints
    textDisabled:  "#A0A0B0",  // Placeholders, disabled text
    iconDefault:   "#6B6B80",  // Module icons, neutral icons
    iconMuted:     "#9B9BAE",  // Decorative, inactive icons
  },
  dark: {
    page:          "#09090B",
    surface:       "#111114",
    surfaceHover:  "#18181D",
    surfaceActive: "#1E1E26",
    muted:         "#0F0F13",
    borderStrong:  "#2E2E38",
    border:        "#222228",
    borderSubtle:  "#1A1A20",
    textPrimary:   "#E8E8EC",
    textSecondary: "#9B9BB0",
    textTertiary:  "#6B6B80",
    textDisabled:  "#4B4B60",
    iconDefault:   "#8888A0",
    iconMuted:     "#555568",
  },
};

// ─────────────────────────────────────────────────────
// PRIORITY
// Left-edge color bars on task rows. Classic severity ramp.
//   bar: pixel width of left border (0 = no bar)
//   bold: whether task title uses fontWeight 700
//   redText: whether task title renders in the priority color
// ─────────────────────────────────────────────────────
export const priority = {
  urgent: { color: "#DC2626", bar: 3, bold: true,  redText: true  },
  high:   { color: "#EA580C", bar: 3, bold: true,  redText: false },
  medium: { color: "#CA8A04", bar: 2, bold: false, redText: false },
  low:    { color: "#6B7280", bar: 0, bold: false, redText: false },
};

// ─────────────────────────────────────────────────────
// STATUS
// Inline indicators (dot + label). Separate from priority.
// bg values are for light mode; use `${color}0A` for dark mode.
// ─────────────────────────────────────────────────────
export const status = {
  error:   { color: "#DC2626", bg: "#FEF2F2" },
  warning: { color: "#EA580C", bg: "#FFF7ED" },
  success: { color: "#16A34A", bg: "#F0FDF4" },
  info:    { color: "#2563EB", bg: "#EFF6FF" },
};

// ─────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────

/**
 * Get the full neutral token set for the current mode.
 * @param {"light" | "dark"} mode
 * @returns {typeof neutral.light}
 */
export function getNeutral(mode) {
  return mode === "dark" ? neutral.dark : neutral.light;
}

/**
 * Get a product's color config by its key.
 * @param {"pm" | "sp" | "np" | "hc" | "pos"} key
 * @returns {{ name: string, stone: string, hex: string, hover: string, pressed: string }}
 */
export function getProduct(key) {
  return product[key.toLowerCase()] || product.pm;
}

/**
 * Get the accent tint at a given opacity (for sidebar active states, icon backgrounds, etc.)
 * @param {string} hex - Product hex color
 * @param {number} opacity - 0-255 (will be converted to 2-char hex suffix)
 * @returns {string} e.g. "#7C3AED0A"
 */
export function accentTint(hex, opacity) {
  return hex + Math.round(opacity).toString(16).padStart(2, "0");
}
