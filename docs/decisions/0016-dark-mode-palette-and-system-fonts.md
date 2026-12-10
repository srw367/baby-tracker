# 0016. Dark mode from prefers-color-scheme with a low-brightness palette; system fonts only

- Date: 2026-12-09
- Status: accepted (PO deferred to the PM, decision 83)
- Requirements: N-02, N-01, N-04, P-01, P-09

## Context

N-02: dark mode with low brightness that follows the phone setting. The app is
used at 3 a.m. next to a sleeping baby, so "dark" must mean dim, not just
inverted. P-01/P-09: no third-party fonts. N-04: nothing that delays first
paint (web fonts block or swap text).

## Options

Theme switching:

1. Follow `prefers-color-scheme` only, with CSS custom properties.
2. (1) plus an in-app override (Light / Dark / Follow phone).
3. A separate "night mode" (red-tinted, extra dim) besides dark.

Fonts:

1. System fonts (`system-ui`, `-apple-system`, …): zero bytes, instant.
2. A bundled open font (e.g. Inter) served locally: consistent look across
   phones; ~30–100 kB and a font swap on first paint.

## Decision

Theme option 1 and font option 1.

- All colours are CSS custom properties in `src/ui/styles/tokens.css`; the
  light palette is the default and `@media (prefers-color-scheme: dark)`
  overrides it. Switching the phone setting changes the app at once, without a
  reload. No toggle in Phase 1 (N-02 says "follows phone setting").
- Low-brightness rules for the dark palette (these are what tests check, not
  exact hex values):
  - page background is true black (`#000000`, relative luminance 0), so OLED
    pixels are off;
  - surfaces and large fills (quick-log buttons, cards) have relative
    luminance ≤ 0.012 (no lighter than about `#1c1c1c`);
  - no colour used for text, borders or icons exceeds relative luminance 0.40
    (about `#aaaaaa`); no pure white anywhere;
  - small chart marks (for example the Home night bar, at most 16 px tall)
    count as icons, not large fills: ≤ 0.40 (amendment 2026-12-10, #65, ADR 0030);
  - the accent is a warm amber used for text and borders only, never as a
    large fill;
  - contrast still meets WCAG AA: ≥ 4.5:1 for body text, ≥ 3:1 for large
    button labels.
- `<meta name="color-scheme" content="light dark">` darkens the browser's own
  canvas before the CSS loads; the manifest background is black (ADR 0015).
- Font stack: `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue",
  Arial, sans-serif`; timers use `font-variant-numeric: tabular-nums`. No
  `@font-face` anywhere (source and bundle checks).

## Consequences

- Zero font bytes; text paints with the first frame.
- Text looks native on each phone, slightly different between iPhone and
  Android, which is fine.
- If the parents want the app dim during the day too, an override (option 2)
  is a small later change: one class on `<html>` that applies the same dark
  tokens. That would need a requirement change to N-02 first.
