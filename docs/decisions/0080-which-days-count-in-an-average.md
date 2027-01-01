# 0080. Which days count in an average

- Date: 2026-12-30
- Status: accepted; for "Sleep per day" amended by ADR 0087 (2026-12-31); the evening of sleep starts at 4 PM (decision 427)
- Requirements: S-01, S-02, S-03, S-09, S-14, S-16, D-11

## Context

An average over days with missing entries is too low, and nothing on the screen would show it. The
log has unfinished days, days before the first entry, forgotten days, and soon weeks from paper with
feeds but no sleep.

## Options

1. All days of the range, a missing day as 0. Simple and wrong.
2. All days with at least one entry. One diaper at 9 PM would make a "day" of one diaper.
3. Finished days that look fully logged, judged per group (sleep, feeds, diapers) by fixed parts of
   the day.
4. As 3, judged against the baby's own recent average. It adapts, but nobody can check it by hand,
   and a true change of rhythm would be taken for a gap.
5. The parent marks days as complete. Exact, but it is more work every day and needs storage.

## Decision

Option 3. Left out: today, days before the group's first entry, that first day, days with nothing of
the group, and days that look partly logged. For sleep that means no sleep between midnight and
6 AM, or none between 4 PM and midnight (6 PM until decision 427: a night can start from 4 PM, as on Home). For feeds and diapers it means none in the morning, the
afternoon or the evening. Outings and medicine need not happen: a day with any entry at all counts,
with a real zero.

Every average shows its number of days, and days left out are drawn differently from both a counted
day and a gap.

## Consequences

- One rule, in words a parent can check, in one pure function.
- It is a guess. A forgotten nap isn't noticed, and a full day with an odd rhythm may be left out.
- It can push averages up when a true day with few feeds or diapers is left out. The number of days
  left out is always shown.
- As the baby grows and naps, feeds and diapers get fewer, the parts of the day may need a change.

## Amendment 1 (2026-12-31, #328, decision 466)

A baby who sleeps through an evening needs no feed and no diaper then, and the day looked partly
logged. For feeds and diapers, each of the three parts of the day now also counts as complete when
the baby was awake for less than 2 hours of it (exactly 2 hours is not enough). The parts are clock
times in the home zone.

Asleep means naps and nights as in the sleep figures: overlapping ones count once, a running one up
to now, and a deleted one or a timer running over 24 hours not at all.

A day with no feed (or diaper) at all stays "nothing logged". Today, the first day and the days
before it, the rule for sleep, and outings, medicine and temperature are unchanged.

Consequence: these two states now depend on the sleep log. A feed forgotten while a sleep was
wrongly left running is not noticed until the timer is 24 hours old.
