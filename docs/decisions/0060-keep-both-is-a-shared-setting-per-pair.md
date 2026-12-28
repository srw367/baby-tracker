# 0060. "Keep both" is a shared setting per pair, reserved in version 4

- Date: 2026-12-28
- Status: proposed
- Requirements: D-12, D-04, D-09, N-07, N-09, N-10
- Issue: #184. Design: `docs/design/same-event.md` §5.3

## Context

"Keep both" must be remembered, on both phones once they sync, and survive a restore. A new
kind of stored data needs a new storage version (ADR 0049), because an older build refuses a
file or setting it doesn't know. Version 4 is built but not released.

## Options

1. **On this phone only** (`deviceMeta`). No new version. The other parent is asked again, and a
   restore forgets it.
2. **A field on the entries**, listing the ids they are not the same as. Travels with the entry.
   But the whole entry is one unit in a conflict (D-04), so answering "keep both" on one phone
   could overwrite a dose corrected on the other.
3. **One shared setting holding a list of pairs.** Two parents answering different pairs would
   overwrite each other's list.
4. **One shared setting per pair**, `notSame:<lower id>:<higher id>`. Two answers never
   collide. The settings table grows by one small record per kept pair.
5. **A table of its own.** Clean, but a new store, export list and server table for one bit.

When it is added:

- **A. In version 4, before its release:** only the key and its check, no feature.
- **B. In a version 5 with sync:** no change to version 4, but one more storage upgrade on both
  phones, with all of ADR 0049's release conditions.

## Decision

Options 4 and A. The value is `true`, or `null` after an Undo, as for a cleared parent name.
The limits on the number of settings rise from 1,000 to 5,000 in the same change.

## Consequences

- Version 4 gets one more small change, a test and a short review before the parents' trial.
- If version 4 is released without it, only option B is left.
- The answer is about the two events, not their values. Editing an entry later doesn't bring the
  question back.
- Import, export and sync treat it like any other setting. It holds two ids and nothing else,
  and isn't in the CSV.
- These records are never removed. At one kept pair a day, 5,000 lasts over ten years.
