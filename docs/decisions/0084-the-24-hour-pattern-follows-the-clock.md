# 0084. The 24-hour pattern follows the clock, also when it changes

- Date: 2026-12-30
- Status: accepted
- Requirements: S-04, D-10, D-11

## Context

The pattern has one row per day so that the same time of day lines up. Two days a year have 23 or 25
hours.

## Options

1. Place by time passed since midnight. True lengths, but from the change on everything is an hour
   off from the other rows, and the row of 25 hours is too long.
2. Place by the home zone's clock. The rows line up. An hour is empty in spring, and two hours share
   one place in fall.
3. As 2, with the second hour drawn on an extra line. Exact, but much code for one night a year.

## Decision

Option 2. A sleep is cut at the change and each part is placed by the clock. A line below the chart
names the day.

## Consequences

- On the day in fall, a short waking in the repeated hour may be hidden by sleep in its other pass.
  The table lists both.
- Lengths and totals are not read from the drawing; they come from UTC as everywhere.
