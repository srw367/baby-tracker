# 0081. The day of a longest stretch and of a night

- Date: 2026-12-30
- Status: accepted; amended by ADR 0087 (2026-12-31): daily totals are no longer cut at midnight
- Requirements: S-01, S-15, S-16, D-11

## Context

Daily sleep totals are cut at home-zone midnight (decided). A longest stretch and a night's rating
can't be cut, so each needs one day.

## Options

Longest stretch:

1. Cut at midnight. 8 PM to 6 AM would show as 6 h, which is not what was slept.
2. Full length on the day it started.
3. Full length on the day it ended.

Night of a night sleep:

- a. The window of ADR 0030, 4 PM to noon (6 PM until #285). A night sleep started between noon and 4 PM belongs to no
  night, so its rating would vanish.
- b. Noon to noon, named after the morning. The same for every sleep in that window, and nothing is
  lost.

## Decision

3 and b. "Last night" on Home is also named after the morning it ended, so the same night has the
same day everywhere.

## Consequences

- A day's longest stretch may be longer than its sleep total. The chart says "full length, on the
  day it ended". (Since ADR 0087 this is rare: the total holds whole nights too.)
- Where a figure asks whether the evening of a night was logged, the evening starts at 4 PM, as Home's window does
  (decision 427; ADR 0080, 0087).
- Home keeps its 4 PM to noon window (6 PM until #285). The two differ only for a night sleep started in the
  afternoon.
