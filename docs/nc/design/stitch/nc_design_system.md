---
name: "NC 실습실 — Precision Engineering Instrument"
description: "High-contrast light-mode industrial CNC & MCT simulation instrument with disciplined density, crisp 1px hairlines, and a retro-precision pale sage FANUC LCD."
---

## Overview

**NC 실습실 (NC Lab)** is a desktop-first industrial CNC Lathe and 3-Axis MCT Machining Simulator designed as a precision light-mode engineering instrument—modeled after modern CAM/metrology workbenches rather than consumer dashboards or dark-mode gaming UIs.

Every surface prioritizes legibility, immediate state recognition, and zero decorative clutter. Coordinates, spindle speeds, feedrates, and G-code blocks align strictly on tabular monospace columns, while safety-critical controls (E-STOP, safety door, Cycle Start, Feed Hold) use unambiguous semantic color coding.

### Strict Constraints (Do's and Don'ts)
- **Light Mode Only**: Never use dark mode, neon glows, glassmorphism blurs (`backdrop-blur`), or decorative gradients.
- **Disciplined Chrome**: Keep top/bottom chrome compact (44px header, 38px action bar, 26px status bar). Never add a 68px multi-row CAD ribbon, marketing hero cards, AI chat sidebars, or a permanently open generic Properties panel.
- **Tight Geometry**: Keep corner radii between `4px` and `6px` (`rounded-sm` / `rounded-md`) and shadows minimal, relying on `1px` `#E2E8F0` hairline borders for panel separation.
- **Tabular Precision**: Apply `tabular-nums` to all coordinates, RPM, feedrate, timer, load, and G-code values.

## Colors

The palette pairs a cool `#F8FAFC` engineering chrome ground with pure `#FFFFFF` elevated instrument panels, `#0F172A` primary ink, and `#1E3A5F` technical labels. Functional accents are reserved strictly for active state (`#2563EB`), homed/safe (`#059669`), warning (`#D97706`), and danger/E-STOP (`#DC2626`), alongside a `#DBE7D8` pale sage LCD surface for the FANUC 0i-TF controller readout.

```yaml
colors:
  surface: "#F8FAFC"
  on-surface: "#0F172A"
  surface-elevated: "#FFFFFF"
  on-surface-elevated: "#0F172A"
  surface-muted: "#F1F5F9"
  on-surface-muted: "#334155"
  outline: "#E2E8F0"
  outline-strong: "#CBD5E1"
  primary: "#2563EB"
  on-primary: "#FFFFFF"
  primary-tint: "#EFF6FF"
  on-primary-tint: "#1E40AF"
  secondary: "#1E3A5F"
  on-secondary: "#FFFFFF"
  safe: "#059669"
  on-safe: "#1C1C1C"
  safe-tint: "#ECFDF5"
  on-safe-tint: "#065F46"
  warning: "#D97706"
  on-warning: "#0F172A"
  warning-tint: "#FEF3C7"
  on-warning-tint: "#78350F"
  danger: "#DC2626"
  on-danger: "#FFFFFF"
  danger-tint: "#FEF2F2"
  on-danger-tint: "#991B1B"
  lcd-surface: "#DBE7D8"
  on-lcd-surface: "#0F172A"
  lcd-border: "#9FB59B"
  lcd-highlight: "#1E3A5F"
  on-lcd-highlight: "#DBE7D8"
  code-m: "#0F766E"
  code-param: "#B45309"
  code-comment: "#64748B"
```

## Typography

A clean geometric/neo-grotesque sans-serif pairing (`Wix Madefor Display` for structural headers and `Radio Canada Big` with Korean `Noto Sans KR` fallback for compact UI labels) is paired with `Source Code Pro` for all numeric DROs, G-code modal states, and FANUC LCD readouts.

```yaml
typography:
  display-lg:
    fontFamily: "Wix Madefor Display"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Wix Madefor Display"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 22px
    letterSpacing: -0.2px
  title-sm:
    fontFamily: "Wix Madefor Display"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  body-md:
    fontFamily: "Radio Canada Big"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Radio Canada Big"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
  label-md:
    fontFamily: "Radio Canada Big"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Radio Canada Big"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-xl:
    fontFamily: "Source Code Pro"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.3px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 15px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop-first `1440×900` precision instrument layout using a 4-row vertical shell:
1. `44px` Top Header Bar (3-column: machine identity, profile & mode switchers, safety & utility).
2. `38px` Slim Action Bar (6 single-row setup actions with E-STOP pinned right).
3. Fluid Main Workspace (`calc(100vh - 108px)`): 75% fluid 3D CAD/machining viewport on the left/center + `340px` fixed-width FANUC 0i-TF Controller Console docked on the right.
4. `26px` Bottom Status Bar.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
```

## Elevation & Depth

Flat engineering instrument hierarchy using `1px solid #E2E8F0` hairline borders to separate chrome, viewport, and docked console. Floating viewport HUDs (ViewCube, display mode pill, and DRO & Cycle HUD card) use solid `#FFFFFF` (or `rgba(255,255,255,0.96)` without blur) with `1px` `#E2E8F0` borders and minimal `0 1px 3px rgba(15, 23, 42, 0.08)` elevation.

## Shapes

Tight, machined corner radii (`4px` to `6px`) across all buttons, segmented controls, LCD frames, and HUD cards. Only the MPG handwheel dial and status indicator dots use `9999px`.

```yaml
rounded:
  none: 0px
  xs: 2px
  sm: 4px
  DEFAULT: 4px
  md: 6px
  full: 9999px
```

## Motion & Micro-interaction

Crisp, mechanical state transitions (`80ms–120ms ease-out`) on tactile mode keys, segmented pills, and jog buttons. No decorative looping animations.

```yaml
motion:
  tactile-press:
    duration: 80ms
    delay: 0ms
    timingFunction: ease-out
  panel-switch:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
```

## Voice & Content Strategy

Concise bilingual Korean/English industrial engineering terminology (`NC 실습실`, `CNC 선반`, `조작·셋업`, `코드·검증`, `안전문 닫힘`). Labels are short noun-verb pairs or standard FANUC abbreviations (`POS`, `PROG`, `OFS/SET`, `ALARM`, `REF`, `JOG`, `HANDLE`, `MDI`, `AUTO`, `EDIT`). Numeric values use fixed decimal precision (`49.500`, `0.20`, `1000 RPM`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
