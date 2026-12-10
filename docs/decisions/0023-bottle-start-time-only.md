# 0023. Bottles record a start time only

- Status: accepted (PO decision, 2026-12-10, decision 106)
- Requirements: F-01, F-06

## Context

The entry-logging design (§6.3) offered an optional "Add finish time" on the
bottle form. It was not built in #7. No requirement, vv-plan case or §10 case
needs it, and the data model already makes a bottle's end optional. F-01's
wording mentions "start and end time" for feeds.

## Options

1. Start time only: a bottle is a point in time with amount and milk type.
2. Optional finish time on the bottle form.

## Decision

Option 1, chosen by the PO. Breast feeds keep their timed per-side segments;
bottles are logged as one time. How long a bottle took is not tracked.

## Consequences

- The bottle form stays one screen with no timer; Repeat last bottle stays 2 taps.
- `end` stays `null` for bottles. The data model is unchanged, so a finish time
  can be added later without a migration.
- Design §6.3 "Add finish time" is withdrawn.
