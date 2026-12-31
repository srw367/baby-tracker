# 0085. Solids count in the time between feeds, and in "Last feed" on Home

- Date: 2026-12-30
- Status: accepted (decided by the PO)
- Requirements: F-05, S-02, S-13

## Context

ADR 0024 stores solids as their own kind and leaves them out of "time since last feed". Decision 220
counts them in the number of feeds on Home. The charts need one rule for the time between feeds.

## Options

1. Milk feeds only, as Home did for "Last feed".
2. Solids count too, in the charts and on Home.

## Decision

Option 2, asked for by the PO. "Last feed" on Home is the newest of breast, bottle and solids by its
start. A running nursing timer still shows as running. Solids stay their own kind in storage, so only
that part of ADR 0024 is replaced.

## Consequences

- Home and the charts use the same feeds.
- "Last feed" no longer tells how long ago the last milk was. The Timeline does.
- No storage change. Home reads one more entry.

## Amendment 1 (2026-12-31, #323, decision 463)

A meal with two foods is two solids entries with one start. In the average time between feeds, a
pair of two solids with the very same start is skipped. Every food still counts as its own feed. A
pair with any other time difference counts, also 1 minute, and so does a milk feed and a solid at
the same start (0).
