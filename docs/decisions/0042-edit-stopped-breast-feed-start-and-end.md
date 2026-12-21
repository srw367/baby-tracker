# 0042. Edit a stopped breast feed's start and end by trimming the outer segments

- Date: 2026-12-21
- Status: accepted
- Requirements: F-07, F-06, D-10

## Context

A stopped breast feed's start, sides and end were read only in Edit (`log-edit.ts`
`breastPart`), so a forgotten timer or a late start could not be fixed (#83). Per-side
segment editing (#57) stays in Phase 3 (decision 198); the PO chose start and end only.
A breast feed's times live in its segments; the entry's `start`/`end` must equal the
first segment's start and the last segment's end.

## Options

1. Shift the whole feed (every segment moves by the same amount): keeps side durations,
   but cannot fix the commonest error, a timer left running.
2. Trim or extend the outer segments: Start moves the first segment's start, End moves the
   last segment's end; inner segments and side switches stay where they are.

## Decision

Option 2. Start and End controls (same time field as sleep, in the entry's own zones,
decision 217) on a stopped breast feed. Rules: new start < first segment's end; new end >
last segment's start; end not in the future; start < end. Violations show a field error and
save nothing. One update, one Undo restores the whole entry. No schema change; a running
feed is still stopped with Stop and is not edited here.

## Consequences

Fixes forgotten or late timers without the segment editor. A one-side feed's Start/End
edit changes that side's duration, which is the intent. Moving a side switch still needs
#57 (Phase 3).
