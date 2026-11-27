---
name: Exam Arena
colors:
  surface: '#f7f9fe'
  surface-dim: '#d8dadf'
  surface-bright: '#f7f9fe'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f1f4f9'
  surface-container: '#eceef3'
  surface-container-high: '#e6e8ed'
  surface-container-highest: '#e0e2e7'
  on-surface: '#181c20'
  on-surface-variant: '#474554'
  inverse-surface: '#2d3135'
  inverse-on-surface: '#eff1f6'
  outline: '#777586'
  outline-variant: '#c8c4d7'
  surface-tint: '#5247d8'
  primary: '#493cce'
  on-primary: '#ffffff'
  primary-container: '#6258e8'
  on-primary-container: '#f3efff'
  inverse-primary: '#c4c0ff'
  secondary: '#575e74'
  on-secondary: '#ffffff'
  secondary-container: '#d8dff9'
  on-secondary-container: '#5b6278'
  tertiary: '#0053ac'
  on-tertiary: '#ffffff'
  tertiary-container: '#006ad9'
  on-tertiary-container: '#edf0ff'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#e3dfff'
  primary-fixed-dim: '#c4c0ff'
  on-primary-fixed: '#120068'
  on-primary-fixed-variant: '#3929c0'
  secondary-fixed: '#dbe2fc'
  secondary-fixed-dim: '#bfc6e0'
  on-secondary-fixed: '#141b2e'
  on-secondary-fixed-variant: '#3f465b'
  tertiary-fixed: '#d7e2ff'
  tertiary-fixed-dim: '#acc7ff'
  on-tertiary-fixed: '#001a40'
  on-tertiary-fixed-variant: '#004591'
  background: '#f7f9fe'
  on-background: '#181c20'
  surface-variant: '#e0e2e7'
typography:
  display-lg:
    fontFamily: Sora
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 48px
    letterSpacing: -0.02em
  display-lg-mobile:
    fontFamily: Sora
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Sora
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
    letterSpacing: -0.015em
  headline-lg-mobile:
    fontFamily: Sora
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.015em
  headline-md:
    fontFamily: Sora
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Sora
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.01em
  title-md:
    fontFamily: Sora
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 26px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 20px
  label-lg:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.02em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 14px
    letterSpacing: 0.04em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.5rem
  margin: 2rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

This design system shapes an online assessment platform that feels authoritative, intelligent, and composed. It serves candidates, educators, and technical evaluators who expect a distraction-free, high-integrity testing environment—competitive and motivating without resorting to childish gamification, cartoon illustrations, or generic form templates.

The visual language blends **Corporate / Modern** precision with **Minimalism**:
- **Clarity under pressure:** Generous whitespace, crisp typographic hierarchy, and restrained color accents keep cognitive load low during timed assessments.
- **Tactile precision:** Subtle 1px borders, soft ambient shadows, and purposeful micro-interactions give interactive elements a confident, engineered feel.
- **High-trust atmosphere:** Deep navy anchors the brand with institutional weight, while electric indigo and cool off-white surfaces maintain a contemporary, forward-looking edge.

## Colors

The palette is built on a cool, high-contrast light mode foundation (`#F5F7FC` page canvas, `#FFFFFF` elevated card surfaces) paired with authoritative Midnight Navy (`#11182B`) and Deep Navy (`#192440`) for structural anchors and brand identity.

- **Primary Accent (`#6258E8` Royal Indigo):** Reserved for primary call-to-action buttons, active navigation indicators, selected answer states, and key interactive controls.
- **Supporting Accent (`#3D8BFF` Electric Blue):** Used for progress bars, secondary data visualizations, and subtle focus rings.
- **Semantic & Status Colors:**
  - **Highlight / Warning (`#F5B544` Warm Amber):** Countdown timers, time-remaining warnings, and flagged question indicators.
  - **Success (`#35C6A5` Mint Green):** Completed assessments, verified submissions, and passing score indicators.
  - **Error (`#E45D69` Soft Red):** Validation errors, rejected submissions, and critical alerts.
- **Typography & Borders:** Primary text uses Dark Charcoal (`#20283A`) for comfortable reading contrast, while metadata, timestamps, and secondary labels use Muted Slate (`#778198`).

## Typography

The typographic system pairs **Sora** for display and section headings with **Inter** for body copy, UI controls, navigation, and metadata.

- **Sora** brings geometric confidence and modern clarity to exam titles, score readouts, and section headers.
- **Inter** provides exceptional legibility at small sizes, ensuring long-form assessment questions, code snippets, and dense metadata remain effortless to scan.
- Use `tabular-nums` (`font-variant-numeric: tabular-nums`) on all countdown timers, question counters, and score percentages to prevent layout jitter as numbers update.

## Layout & Spacing

The layout follows an **8-point spacing system** within a **desktop-first 1440px** max-width container, using a **12-column fluid grid** with `24px` (`1.5rem`) gutters and `32px` (`2rem`) outer margins.

- **Desktop (≥1200px):** 12-column grid centered within 1440px. Assessment views typically use an 8-column primary question area paired with a 4-column sticky navigation/timer sidebar.
- **Tablet (768px–1199px):** 8-column grid with `24px` margins. Sidebars collapse into a top summary bar above the question card.
- **Mobile (<768px):** 4-column grid with `16px` (`1rem`) margins and `16px` gutters. Cards stack vertically with generous `24px` vertical rhythm.

## Elevation & Depth

Hierarchy is established through **tonal surface contrast** and **restrained ambient shadows** paired with subtle `1px` borders:

- **Base Canvas:** Cool Off-white (`#F5F7FC`) forms the lowest visual plane.
- **Elevated Cards:** Pure White (`#FFFFFF`) surfaces sit above the canvas with a `1px` border (`rgba(17, 24, 43, 0.08)`) and a soft, diffused shadow (`0 4px 20px rgba(17, 24, 43, 0.04)`).
- **Interactive Hover & Focus:** Cards and selectable answer options lift subtly (`0 8px 24px rgba(17, 24, 43, 0.08)`) with a Royal Indigo (`#6258E8`) border highlight.
- **Modals & Confirmation Dialogs:** Use a deeper ambient shadow (`0 20px 48px rgba(17, 24, 43, 0.14)`) over a `rgba(17, 24, 43, 0.4)` backdrop scrim.

## Shapes

The shape language is **Rounded**, balancing approachable ergonomics with structured precision:

- **Cards & Containers:** `14px` to `20px` border radius (`rounded-lg` / `16px` standard for quiz cards, result panels, and dialogs).
- **Buttons & Inputs:** `10px` to `12px` border radius for crisp, tactile click targets.
- **Status Badges & Chips:** Pill-shaped (`9999px`) for compact, scannable metadata tags.

## Components

All components use clean, uniform `1.5px`–`2px` stroke Lucide-style line icons.

- **Top Navigation Bar:** Fixed `64px` height on `#FFFFFF` with a subtle `1px` bottom border. Active navigation links feature Royal Indigo (`#6258E8`) text and a `2px` bottom indicator bar.
- **Buttons:**
  - *Primary:* Royal Indigo (`#6258E8`) fill, `#FFFFFF` label, `10px` radius, subtle hover darkening.
  - *Secondary:* `#FFFFFF` fill, `1px` `#192440` (20% opacity) border, Dark Charcoal (`#20283A`) text.
- **Quiz Cards:** Pure White (`#FFFFFF`), `16px`–`20px` radius, `24px`–`32px` internal padding, `1px` subtle border, and ambient shadow.
- **Checkboxes & Radio Buttons:** Custom `20px` controls with `2px` borders; selected states fill with Royal Indigo (`#6258E8`) and a crisp white check/dot.
- **Input Fields:** `44px` height, `10px` radius, `#FFFFFF` background, `1px` border, transitioning to a `2px` Royal Indigo focus ring.
- **Countdown Timers:** Pill or compact card container using `tabular-nums`. Default state in Deep Navy (`#192440`); transitions to Warm Amber (`#F5B544`) background tint when under 5 minutes remain.
- **Progress Indicators:** `6px` height track in `#E2E8F0` with Electric Blue (`#3D8BFF`) fill and smooth width transitions.
- **Status Badges & Notification Banners:** Soft tinted backgrounds (10% opacity of Mint Green `#35C6A5`, Warm Amber `#F5B544`, or Soft Red `#E45D69`) paired with full-saturation text and leading Lucide icons.
- **Result Cards & Confirmation Dialogs:** Centered, high-clarity layouts with Sora display typography for scores, clear action hierarchies, and generous whitespace.