# 0052. An outing is a timer or a past entry, and its place defaults like any other

- Date: 2026-12-23
- Status: accepted
- Requirements: F-14, F-04, F-16, F-19, S-09, S-13, D-10, N-03
- Issue: #157. Design: `docs/design/outings-and-growth.md` §4, §6

## Context

F-14 asks for a type (outing or walk/hike), start, end, place and note, plus the GPS
point at the start. F-04 names timers only for feeds and sleep. It neither asks for nor
forbids one here. F-16 gives every entry a location that defaults to Home, but an outing
is usually somewhere else.

## Options

**A. How it is logged**

1. Past entry only. Least code, but start and end have to be remembered, "time outside
   so far today" can't include the current walk, and there is no moment for the GPS
   point.
2. Timer only. A forgotten outing couldn't be logged.
3. Both, like sleep. More screens, but almost all of the code exists.

**B. The place**

1. The normal default: the temporary default, otherwise Home. Follows F-16 and F-19 and
   needs nothing new. An untouched outing says Home, which is shown as no place.
2. Ask for a place before starting. Better data, but a third tap (N-03), at the door.
3. A "not set" place. More honest, but it changes the shape shared by all entries and
   departs from F-16.

**C. Overlapping outings in "time outside"**

1. Add them up. Two entries for one walk would count twice, which will be common once
   both phones sync.
2. Count the time covered by any outing.

## Decision

A3, B1 and C2.

- One running outing at a time. It may run beside a sleep and a feed, and overlapping
  them isn't flagged.
- On the running and past screens the place stands above Stop or Save, so that it is
  easy to add while out.
- Time outside is cut at home-zone midnight and at now.
- The 24 h limit stays. A trip of several days is a temporary default location.

## Consequences

- The PO agreed on 2026-12-23 that an outing's place starts as Home, or the temporary
  default, meaning no place was named. The same day the GPS point was dropped from F-14
  (ADR 0053), so the options above that mention it no longer weigh.
- Phase 4 leaves outings at Home out of "most-visited locations".
- A forgotten outing timer makes the day's total too long until its end is corrected, as
  with sleep.
- An overlap caused by a mistake isn't pointed out.
