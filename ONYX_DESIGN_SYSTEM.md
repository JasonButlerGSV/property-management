# Onyx Design System — Color & Icon Specification v5

## Philosophy

Onyx uses a **monochromatic** approach. Products known for great design (Linear, Notion, Stripe, Vercel) converge on one brand color plus neutrals plus semantic indicators. SAP's Fiori system explicitly states they do not assign permanent colors to products because doing so dilutes brand equity.

The Onyx system works the same way:

- **One brand color**: Onyx Black (`#111118`), a near-black with a subtle blue-violet undertone — like actual onyx mineral
- **Product colors exist** but are confined to the navigation shell (product switcher gem, active sidebar tint, primary CTA). They never bleed into module content
- **Inside any product**: the UI is monochromatic neutral + the active product's accent at very low opacity
- **Differentiation** between modules comes from iconography and typography, not color

This means a user switching from Property Management to Healthcare sees the nav gem change from purple to red, but the task list, forms, and data tables all look structurally identical. Consistency builds trust.

---

## Token file

All values live in `onyx-tokens.js`. Every component should import from there — never hardcode hex values.

```js
import { brand, product, neutral, priority, status, getNeutral, getProduct } from '@/constants/onyx-tokens';
```

---

## Brand Mark

| Token | Value | Usage |
|-------|-------|-------|
| `brand.black` | `#111118` | Master Onyx gem — logo, favicon, loading screen |
| `brand.soft` | `#1A1A24` | Elevated dark surfaces (dark mode sidebar, tooltips) |
| `brand.bevel` | `rgba(255,255,255,0.15)` | Inner bevel stroke on the gem SVG (light mode) |
| `brand.bevelDark` | `rgba(255,255,255,0.25)` | Inner bevel stroke on the gem SVG (dark mode) |

The Onyx gem SVG has two layers: a filled diamond shape and an inner beveled diamond stroke. Both use the same rotation (45°) and rounded corners.

---

## Product Stones

| Key | Stone | Hex | Hover | Pressed | Product |
|-----|-------|-----|-------|---------|---------|
| `pm` | Amethyst | `#7C3AED` | `#6D28D9` | `#5B21B6` | Property Management |
| `sp` | Cobalt | `#1D4ED8` | `#1E40AF` | `#1A3A9E` | Service Pro |
| `np` | Emerald | `#059669` | `#047857` | `#065F46` | Nonprofit |
| `hc` | Ruby | `#DC2626` | `#C42020` | `#AB1B1B` | Healthcare |
| `pos` | Coral | `#EA580C` | `#D14D08` | `#B84306` | Point of Sale |

### Where product color appears

- **Nav gem** — the diamond in the top-left header, filled with the product's stone color
- **Active sidebar item** — background tint at ~4% opacity (`accentTint(hex, 10)`)
- **Active tab underline** — 2px bottom border in the product color
- **Primary CTA button** — solid fill in the product color with hover/pressed states
- **Focus rings** — on inputs and interactive elements

### Where product color does NOT appear

- Module icons (always `neutral.iconDefault` in default state)
- Table headers, row backgrounds, or card borders
- Badges, tags, or labels (use semantic priority/status colors instead)
- Data visualizations (use a dedicated chart palette, not product colors)

---

## Neutral Scale

14 tokens per mode. All grays carry a subtle blue tint to feel mineral/stone-like rather than warm.

### Light Mode

| Token | Hex | Usage |
|-------|-----|-------|
| `page` | `#F5F5F8` | App background |
| `surface` | `#FFFFFF` | Cards, panels, modals |
| `surfaceHover` | `#FAFAFE` | Hovered row or card |
| `surfaceActive` | `#F3F3F8` | Pressed or selected row |
| `muted` | `#F0F0F5` | Input backgrounds, code blocks |
| `borderStrong` | `#D4D4DC` | Dividers, prominent edges |
| `border` | `#E2E2EA` | Card borders, panel edges |
| `borderSubtle` | `#EDEDF3` | Row separators |
| `textPrimary` | `#111118` | Headings, titles |
| `textSecondary` | `#4B4B5F` | Body text, descriptions |
| `textTertiary` | `#7B7B90` | Timestamps, metadata, hints |
| `textDisabled` | `#A0A0B0` | Placeholders, disabled text |
| `iconDefault` | `#6B6B80` | Module icons, neutral icons |
| `iconMuted` | `#9B9BAE` | Decorative, inactive icons |

### Dark Mode

| Token | Hex | Usage |
|-------|-----|-------|
| `page` | `#09090B` | App background |
| `surface` | `#111114` | Cards, panels, modals |
| `surfaceHover` | `#18181D` | Hovered row or card |
| `surfaceActive` | `#1E1E26` | Pressed or selected row |
| `muted` | `#0F0F13` | Input backgrounds, code blocks |
| `borderStrong` | `#2E2E38` | Dividers, prominent edges |
| `border` | `#222228` | Card borders, panel edges |
| `borderSubtle` | `#1A1A20` | Row separators |
| `textPrimary` | `#E8E8EC` | Headings, titles |
| `textSecondary` | `#9B9BB0` | Body text, descriptions |
| `textTertiary` | `#6B6B80` | Timestamps, metadata, hints |
| `textDisabled` | `#4B4B60` | Placeholders, disabled text |
| `iconDefault` | `#8888A0` | Module icons, neutral icons |
| `iconMuted` | `#555568` | Decorative, inactive icons |

### Text hierarchy

Use this consistent hierarchy across the entire app:

- **Headings and titles**: `textPrimary`, weight 700-800
- **Body content and descriptions**: `textSecondary`, weight 400-500
- **Timestamps, metadata, hints**: `textTertiary`, weight 400
- **Placeholders and disabled**: `textDisabled`, weight 400

---

## Priority System

Priority uses **left-edge color bars** on task rows (inspired by Linear). No badges, no pills. Priority is structural, not decorative.

| Level | Color | Bar Width | Title Weight | Title Color |
|-------|-------|-----------|-------------|-------------|
| Urgent | `#DC2626` (Red) | 3px | 700 (bold) | Red (`priority.color`) |
| High | `#EA580C` (Orange) | 3px | 700 (bold) | Default (`textPrimary`) |
| Medium | `#CA8A04` (Yellow) | 2px | 500 (normal) | Default |
| Low | `#6B7280` (Gray) | 0px | 500 (normal) | Default |

### How to implement

```jsx
<div style={{
  borderLeft: `${priority.urgent.bar}px solid ${priority.urgent.color}`,
  paddingLeft: priority.urgent.bar > 0 ? 18 - priority.urgent.bar : 18,
}}>
  <span style={{
    fontWeight: priority.urgent.bold ? 700 : 500,
    color: priority.urgent.redText ? priority.urgent.color : neutral.light.textPrimary,
  }}>
    Task title
  </span>
</div>
```

### Additional signals for Urgent rows

- Background tint: light mode `#FEFBFB`, dark mode `rgba(220,38,38,0.02)`
- These are intentionally very subtle — the edge bar does the heavy lifting

### Note on Urgent vs. Ruby

Urgent priority (`#DC2626`) shares the same hex as the Ruby product stone (Healthcare). This is acceptable because they appear in completely different contexts: priority is a thin left border on task rows, while Ruby is a gem in the product switcher. They are never visually adjacent.

---

## Status Indicators

Separate from priority. Used for system feedback (toast, inline messages, form validation).

| Status | Color | Light BG | Usage |
|--------|-------|----------|-------|
| Error | `#DC2626` | `#FEF2F2` | Validation errors, failed operations |
| Warning | `#EA580C` | `#FFF7ED` | Cautions, approaching limits |
| Success | `#16A34A` | `#F0FDF4` | Confirmations, completed actions |
| Info | `#2563EB` | `#EFF6FF` | Informational notices, tips |

For dark mode, use `${status.color}0A` as the background instead of the light-mode `bg` value.

Status indicators render as: colored dot (6px) + label in the status color, on a tinted background with a subtle border (`${color}18`).

---

## Module Icons

Six ERP modules, each with a custom SVG icon. Icons are:

- **Drawn on a 20×20 grid** with 1.4px stroke weight
- **Stroke-only** (not filled) for the default state
- **Rendered in `iconDefault` gray** in their default state
- **Tinted with the product accent** only when the module is active/selected

| Module | Icon Metaphor | PM Alias |
|--------|---------------|----------|
| Marketing | Megaphone with resonance wave | Marketing |
| Sales | Pen signing a document | Leasing |
| Operations | Wrench with bolt detail | Maintenance |
| Finance | Open book with spine (ledger) | Bookkeeping |
| HR | ID badge with portrait | Compliance |
| ITSM | Monitor with terminal prompt | — |

### Icon usage rules

- Default state: render in `neutral.iconDefault`
- Active/selected state: render in the current product's `hex` color
- Inactive/decorative: render in `neutral.iconMuted`
- Never render module icons in arbitrary colors
- Icons should be legible at 14px (the smallest they appear in sidebar nav and task rows)

---

## Gem Animation

The LandingPage `GemAccordion` component animates five colored product stones forging into a single black Onyx. This is the **only place in the UI** where multiple product colors appear simultaneously.

```js
import { gem } from '@/constants/onyx-tokens';

// gem.stones = ["#7C3AED", "#1D4ED8", "#059669", "#DC2626", "#EA580C"]
// gem.final  = "#111118"
```

The animation sequence: individual colored gems rotate and converge, merging into the master Onyx gem. This tells the brand story — all products are facets of one platform.

---

## Rules for Agents and Developers

1. **Import from `onyx-tokens.js`** — never hardcode hex values
2. **Use `getNeutral(mode)`** to get the right token set for light/dark mode
3. **Product color only in the shell** — nav gem, active sidebar, primary CTA, focus rings. Not inside module content.
4. **Priority = edge bars, not badges** — use `priority[level].bar` for left border width
5. **Module differentiation = icons, not color** — render module icons in `iconDefault` gray
6. **Gem animation is special** — it's the only place multiple product colors coexist. Don't replicate that pattern elsewhere.
7. **Status ≠ Priority** — priority is about task urgency (edge bars on rows). Status is about system feedback (inline indicators on toasts/forms). Don't mix them.
8. **Dark mode backgrounds** — for tinted backgrounds in dark mode, use `${color}0A` instead of the light-mode `bg` values in the status object
9. **Accent tint** — when you need a subtle product-colored background (e.g., active sidebar item), use `accentTint(productHex, 10)` for ~4% opacity. Never use the full product color as a background.
