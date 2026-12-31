# 0083. Charts are small SVG drawings, each with a table

- Date: 2026-12-30
- Status: accepted
- Requirements: S-01 to S-04, S-08, S-12, N-02, P-01

## Context

Our own charts, without a library, are decided; this replaces the mention of Chart.js in ADR 0012.
They must work at 320 to 412 px, in light and dark, with a screen reader, and show a gap differently
from a zero without relying on colour.

## Options

1. HTML boxes placed with CSS, like the night bar on Home. No new helper, but dashed bands, dots,
   lines and axis text get awkward.
2. SVG. Lines, dots, dashes and text in one drawing; colours come from the same CSS variables, so
   dark mode follows by itself.
3. Canvas. Fast for thousands of points, but it must be redrawn for dark mode, is blurry unless
   scaled, and is empty to a screen reader and to tests.

## Decision

Option 2, drawn at the real width in pixels. A chart gets a finished view model and does no
calculation. Solid means in the average, hollow means shown but not in it, a dashed band means
nothing logged, and a mark on the baseline is a real zero. For a screen reader the drawing is one
image with a name, and a table below it holds every value in words.

## Consequences

- At most 92 columns, or 30 rows in the 24-hour pattern, so the number of elements stays small.
- Tests can read shapes and the table.
- No zooming or dragging. A tap picks the nearest day, and two buttons step through the days.
