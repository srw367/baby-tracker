# 0082. Stats read the range they show and store no totals

- Date: 2026-12-30
- Status: accepted
- Requirements: S-08, D-04, D-05, N-07, N-10

## Context

Stats must show in under 1 s with 2 years of entries, about 16,500. Entries change at any time
through edits, undo, import and sync.

## Options

1. Read all entries once and keep them in memory. Simple figures, but the slowest first draw, and it
   grows with the log.
2. Read the entries of the shown range with the existing `start` index, all kinds at once. About 740
   for 30 days, however old the log is.
3. As 2, but one read per kind and tab. Fewer entries, more code, a read at each tab, and "was
   anything logged that day?" needs another one.
4. Store totals per day. Fastest, but a new table and schema version, and every edit, undo, import
   and sync would have to keep them right.

## Decision

Option 2. A live query reads the range again after a change. Time zone work is done once per day of
the range, not per entry, and zone names are checked once each.

## Consequences

- No storage change and no figure that can go stale.
- A custom range needs a limit. 92 days is about 2,200 entries.
- The foods list covers all time and reads all solids, about 1,100 in 2 years.
- If a phone turns out too slow, option 3 comes next, then 4.
