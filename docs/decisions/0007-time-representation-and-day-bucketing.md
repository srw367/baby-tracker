# 0007. Store times as UTC epoch milliseconds plus an IANA zone per endpoint; running timers are entries; bucket days in the home zone at read time

- Date: 2026-12-09
- Status: accepted
- Requirements: D-10, D-11, F-04, F-05, F-06, F-11, S-13, TZ-02, TZ-04

## Context

D-10: every time is stored in UTC with the zone of the phone that logged it, and
durations come from UTC. D-11: the timeline and stats use one home zone
(Eastern by default, changeable). TZ-02: a timer started in Eastern and stopped
in Central must show each end in its own zone. F-04: a running timer must
survive the app being closed. TZ-04: a night across a DST switch has 7 h or
9 h of real time and "no gap or overlap" in charts.

## Options

Instant format:

1. Integer milliseconds since the Unix epoch (UTC by definition): numeric
   IndexedDB range queries, durations by subtraction, compact (N-10), same in
   SQLite in Phase 2. Not human-readable in raw JSON.
2. ISO 8601 UTC strings (`2027-01-15T02:00:00.000Z`): readable, sortable as
   text; larger, parsed on every read, easy to write with a non-Z offset by
   mistake.

Zone:

3. One zone per entry: cannot express TZ-02 (start Eastern, end Central).
4. A zone per endpoint (`startZone`, `endZone`): expresses TZ-02 exactly.
5. A UTC offset instead of an IANA name: shows the local time, but D-10 asks
   for the zone, and an offset loses the zone name.

Running timer:

6. A separate `timers` table, turned into an entry on stop: the timer is not an
   entry, so the other phone (Phase 2), the timeline and undo do not see it.
7. The entry itself, saved at start with `end = null` and `running = 1`: one
   shape, visible to timeline and sync, survives restarts because it is in
   IndexedDB; elapsed = now − start.

Day bucketing:

8. Store a home-zone day key on each entry: fast, but every home-zone change
   (D-11 "changeable") rewrites all entries, and the stored value can go stale.
9. Compute the home-zone day at read time from UTC + home zone: nothing stored
   depends on the home zone; a change re-buckets instantly.

Sleep across midnight (and DST):

10. Count the whole duration on the start day: simple, but a daily total can
    exceed the day's length, and the 24-hour pattern overlaps.
11. Split each interval at home-zone midnights: per-day parts sum to the total,
    no gap or overlap (TZ-04), and days of 23 h and 25 h come out right.

## Decision

Options 1, 4, 7, 9 and 11. Typed local times (F-06 edits) convert to UTC with
Temporal-style "compatible" disambiguation: a time in a spring-forward gap moves
forward by the gap; a time in a fall-back overlap takes the earlier instant.
Counts (feeds, diapers) and bottle volume go to the home day of the entry's
start; durations are split across home days.

## Consequences

- Exports add ISO strings and home-local times in CSV for readability; JSON
  keeps the stored numbers so round trips are exact (D-09).
- Interval rules per kind are fixed in the design doc (point, interval, point
  with optional end) and enforced by validation.
- Splitting sleep across days is a stats definition (S-01 hand calculations
  depend on it); the product owner confirmed it on 2026-12-09.
- Breast feeds keep a zone on each side-segment endpoint as well (ADR 0011),
  so a side switch after a zone change records the new zone.
- Running timers need an index, since `end = null` is not indexable: the
  `running` flag (0/1) is stored and indexed.
