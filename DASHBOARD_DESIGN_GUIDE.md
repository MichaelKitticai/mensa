# Dashboard Design Guide

A design system for building clean, data-forward admin/SaaS dashboards. Written for an AI implementing UI — every rule here is meant to be applied mechanically, not interpreted. Where a value is given, use that value; don't approximate.

Synthesized from three reference screenshots: two variations of a neutral workspace dashboard, and one bolder "framed gradient" dashboard. They share one grammar with two presentation modes — both are specified below. **Default to Mode A (Neutral Workspace) unless the user explicitly asks for something bolder or more "marketing."**

---

## 1. Design Philosophy

1. **The interface disappears so the data doesn't.** Structure comes from whitespace and hairline borders, not color or heavy shadows.
2. **Color is a scarce resource.** One accent hue carries the entire brand. It appears only where something is interactive or is *the* number that matters — never as decoration.
3. **Semantic color means one thing.** Green = positive/success, red = negative/danger, amber = warning. Never used for anything else, never used interchangeably with the brand accent.
4. **Numbers lead, labels follow.** In any stat, the value is the biggest, boldest, darkest thing on screen. Its label is small and gray, always positioned above or beside it — never competing for attention.
5. **No chart-junk.** No gridlines, no axis borders, no 3D, no unnecessary tick marks. If a data point's exact value matters, it goes in a hover tooltip, not permanently on the chart.

---

## 2. Color Tokens

Use these as CSS custom properties. `--accent` is the one swappable brand color — everything else should stay as specified.

```css
:root {
  /* Neutral scale */
  --gray-25:  #FCFCFD;
  --gray-50:  #F9FAFB;   /* page background */
  --gray-100: #F2F4F7;   /* subtle fills, disabled states */
  --gray-200: #E4E7EC;   /* borders */
  --gray-300: #D0D5DD;   /* stronger borders, dividers on hover */
  --gray-500: #667085;   /* secondary text, labels */
  --gray-600: #475467;   /* body text */
  --gray-700: #344054;   /* strong secondary text */
  --gray-900: #101828;   /* primary text, headline values */
  --white:    #FFFFFF;   /* card/surface background */

  /* Brand accent — swap this whole block per project. Shown: violet, as in reference. */
  --accent-25:  #F4F3FF;
  --accent-100: #ECE9FE;
  --accent-500: #7F56D9;
  --accent-600: #6941C6;  /* accent hover/active */
  --accent-700: #53389E;

  /* Secondary accent — ONLY for a second chart series in Mode B. Never for UI chrome. */
  --accent2-25:  #FFFAEB;
  --accent2-500: #F79009;

  /* Semantic */
  --success-25:  #ECFDF3;
  --success-500: #17B26A;
  --success-700: #067647;
  --danger-25:   #FEF3F2;
  --danger-500:  #F04438;
  --danger-700:  #B42318;
  --warning-25:  #FFFAEB;
  --warning-500: #F79009;
}
```

**Where color is and isn't allowed:**
- Accent color: the primary chart line/area, active nav/tab state, primary buttons, focus rings. Nothing else.
- Icons inside stat cards: always `--gray-500` on a `--gray-100` circular background — **never** tinted to match the metric, even if the metric is "the important one."
- Status pills / delta badges: semantic color only, always as `{color}-25` background + `{color}-700` text, never a solid fill.
- Everything structural (borders, dividers, table headers, secondary text): grayscale only.

---

## 3. Typography

Font family: a geometric-humanist sans (Inter, or equivalent — SF Pro, Manrope). No serif, no monospace except for literal codes/IDs.

| Usage | Size | Weight | Color | Notes |
|---|---|---|---|---|
| Headline stat value | 28–32px | 700 | `--gray-900` | Tight line-height (1.1–1.2), tight letter-spacing |
| Page title | 20–24px | 700 | `--gray-900` | |
| Section/card title | 16–18px | 600 | `--gray-900` | |
| Body text | 14px | 400 | `--gray-600` | |
| Stat label / table header | 12–13px | 500–600 | `--gray-500` | Table headers: uppercase, +0.02em tracking |
| Caption / micro-copy | 12px | 400 | `--gray-500` | e.g. "vs last month" |
| Table primary cell (name) | 14px | 600 | `--gray-900` | |
| Table secondary cell (handle/email) | 13px | 400 | `--gray-500` | |

**Numbers get special treatment.** In large currency figures, the leading digits may carry full weight/size while the trailing decimal or subunit is visually de-emphasized (smaller size or lighter weight) — e.g. `$1,248` bold-large, `.320` regular-smaller directly after it. Never zero-pad or right-align numbers inside prose; only right-align numeric *table columns*.

---

## 4. Spacing & Layout Grid

Base unit: **4px**. All spacing must be a multiple of it.

```
--space-1: 4px    --space-5: 20px   --space-9: 48px
--space-2: 8px    --space-6: 24px   --space-10: 64px
--space-3: 12px   --space-7: 32px
--space-4: 16px   --space-8: 40px
```

- Card internal padding: `--space-5` (20px) to `--space-6` (24px).
- Gap between cards in a grid: `--space-5` (20px).
- Gap between a stat card's icon and its label: `--space-3` (12px).
- Table cell padding: `--space-3` vertical, `--space-4` horizontal, minimum.
- Page margin (content area from viewport edge): `--space-6` to `--space-8`.

Never let two cards touch without at least `--space-5` between them. Never pad a card interior below `--space-4`.

---

## 5. Radius & Elevation

```css
--radius-sm:   8px;    /* buttons, inputs, small icon containers */
--radius-md:   12px;   /* cards, modals */
--radius-lg:   16px;   /* large feature cards, the outer app frame in Mode B */
--radius-pill: 999px;  /* status badges, nav pills, avatars */

--shadow-xs: 0 1px 2px rgba(16, 24, 40, 0.05);
--shadow-sm: 0 1px 3px rgba(16, 24, 40, 0.10), 0 1px 2px rgba(16, 24, 40, 0.06);
--shadow-md: 0 4px 8px rgba(16, 24, 40, 0.08);
```

Cards use a **1px `--gray-200` border**, not a shadow, to separate from the page background. Reserve `--shadow-sm`/`--shadow-md` for genuinely elevated elements — dropdowns, modals, the active segment of a range-selector, tooltips.

---

## 6. Iconography

- Outline/stroke icons only (Lucide, Feather, or Untitled UI icon set). One consistent stroke width across the entire app — **1.5px or 2px, pick one and never mix.**
- No filled icons, no duotone, no gradients on icons.
- Icon-in-a-circle pattern for stat cards: 32–36px circular or squircle container, `--gray-100` background, icon at ~16–18px in `--gray-500`.
- Icon-only buttons (export, settings, more): square container, `--radius-sm`, 1px `--gray-200` border, transparent background, icon in `--gray-500`.

---

## 7. Layout Patterns — Two Modes

### Mode A: Neutral Workspace (default)

- **Left sidebar**, fixed width ~240px, white background, 1px right border in `--gray-200`.
  - Top: small logo/wordmark + a search input with a `⌘K` shortcut hint, right-aligned, muted.
  - Nav items: icon + label, `--gray-600` text, `14px` weight 500. Active item gets a `--gray-100` (or `--accent-25`) background pill, full-width, `--radius-sm`. Groups may be collapsible via a chevron.
  - Bottom-anchored: account block (avatar, name, email, small online-status dot) + secondary links (Settings, Support).
- **Top bar**: bold page title left, a row of outline utility buttons right (icon + label, `--radius-sm`, 1px border, white background).
- Content area background: `--gray-50`. Cards sit on top of it at `--white`.

### Mode B: Framed Gradient (elevated/marketing register — use only on request)

- The entire app chrome is a large white card (`--radius-lg`, `--shadow-md`) floating on a bold diagonal gradient backdrop (`--accent-500` → a lighter tint of itself).
- Pill-shaped nav badges may float **outside** the frame, on the gradient itself.
- Inside the frame, top navigation becomes horizontal pill tabs (not a sidebar): active tab = `--accent-25` background + `--accent-700` text, `--radius-pill`.
- A second sub-tab row (page-level sections) uses plain underlined text tabs instead — two distinct navigational registers stacked, visually different from each other so they're never confused.
- This is the only mode where `--accent2` (a second hue) is permitted, and only inside the hero chart.

Do not blend the two modes on one screen (e.g. don't put a gradient frame around a sidebar layout).

---

## 8. Components

### Stat card
```
┌─────────────────────────────┐
│ (●icon)  Label               │  ← icon in gray circle + gray label, same row
│ $12,345      [↑ 2.4%]        │  ← bold value + inline delta pill
│ optional caption, gray, 12px │
└─────────────────────────────┘
```
- Border: 1px `--gray-200`, radius `--radius-md`, padding `--space-5`–`--space-6`.
- Delta pill: `{success|danger}-25` background, `{success|danger}-700` text, arrow icon + percentage, `--radius-pill`, sits inline with the value, never on its own line.
- Never fabricate a delta — only render the badge when a real comparison value exists.

### Trend chart
- No gridlines. No y-axis numbers. X-axis labels only (months, or date range depending on granularity), in `--gray-500` at 12px.
- Primary series: solid line in `--accent-500`, 2px stroke, with a soft linear gradient fill underneath fading from `--accent-100` at the line down to transparent at the baseline.
- Comparison series (if any): dotted line, `--gray-300`, no fill. Never a second solid line — solid is reserved for the one metric that matters.
- Tooltip on hover only: dark background (`--gray-900`), white text, small, appears at the cursor's x-position, shows exact values + date.
- A small legend (colored dot + label) may sit top-right of the chart card if more than one series is present.

### Time-range control
- A row of plain equal-weight buttons or a segmented pill group: e.g. `Today / 7 Days / 30 Days / All Time`.
- Active state: white background + `--shadow-xs` if segmented; or `--gray-900` text vs `--gray-500` for inactive, if plain-text style.
- Sits directly above the chart it controls, right-aligned or left-aligned consistently — pick one per app.
- A separate "Filters" button (icon + label, outline style) may sit beside it, same height, never merged into the segmented control itself.

### Data table
- Header row: `--gray-50` background, `--gray-500` uppercase 12–13px text, optional sort chevrons.
- Identity column: circular avatar (32–36px) + two-line stack — bold name (`--gray-900`, 14px) above muted handle/subtext (`--gray-500`, 13px). If no avatar image exists, use initials on a `--gray-100` circle, never a generic silhouette icon.
- Status column: colored dot + label inside a `{color}-25` pill — never a solid-fill badge.
- Numeric columns: right-aligned, tabular figures.
- Row actions (edit/delete): muted `--gray-500` icon buttons, revealed on row hover if the design wants extra quietness, or always-visible at low opacity otherwise.
- Row divider: 1px `--gray-100` (lighter than card borders). No zebra striping. No row background change except on hover (`--gray-25`).
- Row vertical padding: minimum `--space-3`, prefer `--space-4` for a calmer density.

### Buttons
- **Primary**: `--accent-500` background, white text, `--radius-sm`, no border. Hover: `--accent-600`.
- **Secondary/outline**: white background, `--gray-700` text, 1px `--gray-200` border, `--radius-sm`. Hover: `--gray-50` background.
- **Icon-only**: square, `--radius-sm`, 1px `--gray-200` border, transparent background, `--gray-500` icon.
- All buttons: 14px medium text, horizontal padding `--space-4`, vertical padding `--space-2`–`--space-3`.

### Badges / pills
- Status pill: dot (6–8px circle) + label, `{semantic}-25` background, `{semantic}-700` text, `--radius-pill`, padding `--space-1` vertical / `--space-3` horizontal.
- Count pill (e.g. sidebar "Tasks 8"): `--gray-100` background, `--gray-600` text, small, `--radius-pill`.

---

## 9. Motion

Keep it nearly invisible. 150–200ms ease for hover/active state transitions (background color, border color). No bounce, no spring physics, no page-transition animation beyond a simple fade. Sidebar collapse/expand: 150ms ease on width.

---

## 10. Do's and Don'ts

**Do:**
- Use exactly one accent color for all interactive/brand moments (two only in Mode B, and only inside the chart).
- Keep every card's border 1px, every radius from the defined scale, every spacing value a multiple of 4px.
- Let whitespace create hierarchy before color does.
- Reserve bold weight for numbers and titles; everything else is regular or medium.

**Don't:**
- Don't tint icons, borders, or table chrome to match individual metrics.
- Don't add gridlines, drop shadows on every card, or gratuitous colored backgrounds "for visual interest."
- Don't mix more than one icon stroke weight or icon family in the same screen.
- Don't invent trend/delta numbers that aren't backed by real period-over-period data — omit the badge instead.
- Don't combine Mode A's sidebar with Mode B's gradient frame on the same screen.

---

## 11. Quick Reference

| Token | Value |
|---|---|
| Page background | `#F9FAFB` |
| Card surface | `#FFFFFF` |
| Card border | `#E4E7EC`, 1px |
| Primary text | `#101828` |
| Secondary text | `#667085` |
| Accent (default) | `#7F56D9` |
| Success | `#17B26A` / bg `#ECFDF3` |
| Danger | `#F04438` / bg `#FEF3F2` |
| Base spacing unit | 4px |
| Card radius | 12px |
| Button/input radius | 8px |
| Pill radius | 999px |
| Font | Inter (or equivalent geometric sans) |
| Headline value size | 28–32px / weight 700 |
| Body size | 14px / weight 400 |
