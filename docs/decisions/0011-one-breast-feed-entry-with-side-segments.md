# 0011. A breast feed is one entry with an ordered list of side segments

- Date: 2026-12-09
- Status: accepted
- Requirements: F-01, F-04, F-05, F-07, S-02, S-13, D-10, N-09

## Context

A breast feed often switches sides (left, then right, sometimes back again).
F-01 lists the feed type as "breast left/right"; F-04 needs a timer that keeps
running when the app is closed; F-05 shows time since the last feed; S-02 and
S-13 count feeds per day. The first draft of the design stored one entry per
side; the product owner rejected that on 2026-12-09 (design doc, resolved
question Q1).

## Options

1. One entry per side: simplest shape (`details.side`), but one real feed
   becomes two or more entries. Feed counts (S-02, S-13) and "time since last
   feed" (F-05) then need grouping rules to rebuild the feed, and deleting or
   undoing "the feed" touches several entries.
2. One entry per feed with an ordered list of side segments
   (`details.segments: [{ side, start, startZone, end, endZone }, ...]`): one
   entry = one feed, so counts and "time since last" need no grouping. A
   running feed switches sides by closing the open segment and opening a new
   one inside the same entry, so it persists across app close (F-04) and syncs
   as one record (D-04). Per-side times come from summing segments.
3. One entry per feed with only total minutes per side (`leftMs`, `rightMs`):
   compact, but loses when each side happened and in which zone (D-10), and a
   running timer cannot be rebuilt from it after the app closes.

## Decision

Option 2, as the product owner asked: one entry per feed, so feed counts are
natural. Each segment keeps its own UTC start and end and the zone of the phone
at each endpoint (D-10). The entry's `start`/`startZone` mirror the first
segment's and its `end`/`endZone` mirror the last segment's; the repository
derives them, and validation checks they match, so the existing `start`,
`[kind+start]` and `running` indexes and the day queries work unchanged.

## Consequences

- Repository gains `startBreastFeed(side)` and `switchSide(id)`; `stopTimer`
  closes the open segment for a breast feed.
- Validation covers segment order, no overlap, at least one segment, only the
  last segment open and only while running.
- Gaps between segments (a pause to burp) are allowed: entry duration
  (end − start) includes them; feeding time (sum of segments) does not.
- Bottle feeds are unaffected (point with an optional end, no segments).
- Phase 2: a segment list is part of `details`, so it syncs inside the entry;
  concurrent edits to segments resolve per entry by server revision (D-04),
  like any other field.
- Phase 3 can add a segment-like shape to other kinds (e.g. pumping per side)
  without changing common fields.
