# 0069. Phones notice a server that lost changes, and fill it up again

- Date: 2026-12-29
- Status: proposed; amended by 0075 (an offer lists what it replaces)
- Requirements: D-04, D-07, P-07, N-06, BKP-02
- Design: `docs/design/sync-and-server.md` §3.4, §5.3

## Context

After a restore the server lacks the changes made since the backup. The phones still have them, marked as sent, so they
wouldn't send them again. If the server also gave the same revision numbers out a second time, phones would skip real
changes. An SD card can also lose a write that it had confirmed when the power fails.

## Options

1. **A step in the restore instructions** ("press Send everything on both phones"). Easily forgotten on a bad day, and it
   misses the power cut.
2. **A new database id after each restore,** set by the restore script. Works only if the script is used.
3. **Revision numbers that are never reused, and a check that the phone's highest one exists.** Needs no step by a person
   and covers both cases.
4. **Compare all records at every sync.** Certain, but slow and heavy on a phone.

## Decision

Option 3. A new revision is the larger of the last one + 1 and the server's time in milliseconds, so new ones are above all
that a restore lost. A fixed jump at each start was rejected: after a restore it can give out numbers that were already used if
the server had restarted since the backup. A phone sends the highest revision it was ever given. If the server doesn't have it, the phone offers all its records, and the server takes those that are newer than its own. The old revision
is stored with an offered record, so two phones can offer in any order. The phone fetches only after its last offer; otherwise the server's older copies would replace
the edits it lacks. A deletion always wins. An offered copy that the server doesn't know and doesn't take is always shown to a parent.
A phone that is connected again keeps its highest revision, or it wouldn't notice the restore.

Once a day the phone also compares counts and a sum of revisions with the server, as a cheap form of option 4.

A database with another id is refused, so TEST data can't mix with real entries.

## Consequences

- A restore is complete once both phones have synced.
- A restore also brings back tokens that were revoked since the backup. The restore command asks for them before the server opens the database.
- An offer round sends everything once: about 80 requests for two years of entries.
- Revision numbers are large and have gaps. They are never shown.
- The Pi's clock must be set before the service starts. If it once ran far ahead, revisions simply go on rising from there.
  Phone clocks play no part, as D-04 asks.
