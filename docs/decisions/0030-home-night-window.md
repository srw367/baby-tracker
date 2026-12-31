# ADR 0030: "Last night" on Home uses a fixed 4 PM–noon window (6 PM before amendment 2)

- Status: accepted (PO, 2026-12-10)
- Requirements: S-13, D-10, D-11

## Context

The PO wants Home to show the whole night that ended this morning (not the part inside
today's midnight-to-midnight day), with how many times the baby woke. Parents stop the
night timer at each waking and start a new night sleep when the baby goes back down, so a
night is several night-sleep entries. Home also shows today's naps.

## Options

1. Group night sleeps into nights by gaps between them (a clustering rule). Most exact,
   but needs a design for gaps, midnight and clock changes: about 3–5% of a week's budget.
2. A fixed window: the night sleeps that START between 6 PM yesterday and noon today,
   home zone (Eastern). Woke N× = number of those sleeps − 1. About 2–3%.
3. Only the most recent night sleep, with no wake-up count.

## Decision

Option 2, picked by the PO.

- Window W(D) = [16:00 on day D−1, 12:00 on day D) (amendment 2; first 18:00), both in the home zone, using the
  existing home-zone day functions (DST-safe: the window's ends are wall-clock times).
- Membership by START in the window; a running night sleep counts up to now.
- From 16:00 today (amendment 2), if any night sleep has started in W(tomorrow), Home shows that night as
  "Tonight"; otherwise it shows W(today) as "Last night".
- Asleep = sum of (end ?? now) − start, from UTC (D-10). Woke N× = max(0, count − 1).
  Longest = the longest single sleep. The bar spans the first start to the last end (or now).
- Naps today = naps that start in today's home day, counted in full (running up to now).

## Consequences

- No schema or storage change; the rule can be refined later at no data cost.
- Edge cases accepted by the PO: a night sleep started before 4 PM (amendment 2), or a "night" logged
  after noon, falls outside the window.

## Amendment 1 (2026-12-21, #84)

PO screenshot: a night spanning 9 h 26 m showed "10 h 54 m asleep, woke 2×" with one
visible gap: two night sleeps overlapped (likely the same sleep logged on both phones and
merged by a JSON import), and the overlap was counted twice.

- Asleep = the length of the UNION of the chosen night sleeps' intervals
  ([start, end ?? now]); overlapping or touching intervals merge, so asleep ≤ the span.
- Woke N× = number of gaps between the merged intervals (merged count − 1).
- Longest = the longest merged interval. The bar draws the merged intervals.
- Window membership by start (above) is unchanged. No schema or storage change; duplicate
  entries are not deleted or hidden by this rule.

## Amendment 2 (2026-12-30, #285)

The PO: a night can start before 6 PM; it should count from 4 PM.

- Window W(D) = [16:00 on day D−1, 12:00 on day D), home zone. It replaces 18:00 (6 PM) in the title,
  in option 2, in the Decision and in the accepted edge case above: the edge case is now a
  night sleep started before 4 PM.
- Home shows the coming night as "Tonight" from 16:00 once a night sleep has started in
  W(tomorrow).
- A nap is never part of the night, whenever it starts. No schema or storage change.
- The 6 PM in the charts' partly-logged rule (ADR 0080) is another rule and is unchanged.
