# 0087. Whole nights in "Sleep per day", and when a night looks like a nap

- Date: 2026-12-31
- Status: accepted
- Requirements: S-01, S-19, F-23, D-10, D-11
- Amends: ADR 0080 (full days, for sleep per day only) and ADR 0081 (daily totals were cut at midnight)

## Context

"Sleep per day" cut each night at midnight, so no bar matched "Last night" on Home. The PO decided that a
bar is the night that ended that morning plus that day's naps (decision 445), and that a night sleep
starting between noon and 4 PM gives a warning (446). Open were: the edge of a night, overlaps,
which days are full, and whose clock the warning uses.

## Options

**A. Edge of a night**

1. 4 PM to noon, as on Home. A night sleep started between noon and 4 PM would be in no bar.
2. Noon to noon, named after the morning, as the put-down rating has it (ADR 0081). Every night sleep is in one bar.
3. By the day on which the sleep ended. A first piece from 8 to 11 PM would be split from its own night.

**B. Sleeps of two bars that overlap**

1. Leave them. The shared minutes count twice.
2. Merge everything first and place each block by its start. Counts once, but a chain of
   overlapping entries becomes one long block in one bar.
3. Place each entry, then give shared minutes to the earliest bar. Counts once, and each entry stays on its day.

**C. Full days**

1. Keep the rule of ADR 0080: sleep after midnight, and in the evening of D. The evening of D is no longer in the bar of D.
2. Move the evening to D−1 and ask nothing of the end of D. A day on which logging stopped at noon would count with too few naps.
3. As 2, and also ask for sleep in the evening of D. One forgotten bedtime takes out two days.
4. As 2, and also ask for any entry at all in the evening of D, and for night minutes in the bar.

**D. Clock for the warning**

1. Home zone. On a trip to Europe every ordinary bedtime would warn.
2. The entry's own zone, which is what the form shows.

## Decision

A2, B3, C4 and D2.

The bar of D is the night sleeps that start from noon on D−1 to noon on D, plus the naps that start on D, all
merged and at full length. Night wins over nap, and a shared minute goes to the earliest bar. So all bars together
are all sleep, counted once.

C4 is for this chart only. The longest stretch and the 24-hour pattern keep the rule of ADR 0080.

The evening, here and in ADR 0080, is from 4 PM to midnight, as a night can start on Home (decision 427). A day is
also not full here when a nap that started on it runs past its midnight: that may be a whole night logged as a nap.

## Consequences

- A bar matches Home's two cards on an ordinary day. They differ for a night sleep that starts between noon and
  4 PM, which Home shows on no night card; the form warns and Stats name the day.
- Tonight's sleep is in no bar until midnight. A line on the chart says so.
- The two charts of the Sleep tab can leave out different days. If that confuses, give the longest stretch the
  same rule.
- Known limit: a day is partly logged when there is no sleep at all from 4 PM to midnight, or the baby is awake from
  midnight to 6 AM. A baby on such a rhythm gets no average.
- The full-day rule is still a guess and can't notice a forgotten nap. To check after two weeks of use, with the
  rest of ADR 0080.
- On a trip across many zones the home clock can put an evening sleep in the "wrong" night. D-11 accepts that.
- No stored data, read or sync rule changes.
