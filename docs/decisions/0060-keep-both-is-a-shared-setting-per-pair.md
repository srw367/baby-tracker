# 0060. Each answer about a pair is its own shared setting, reserved in version 4

- Date: 2026-12-28
- Status: proposed
- Requirements: D-12, D-04, D-09, N-07, N-09, N-10
- Issue: #184. Design: `docs/design/same-event.md` §5.1, §6

## Context

Four answers must be remembered on both phones and survive a restore: these are two events, this
one was removed for that one, this is a copy of a deleted entry, and this entry may stay
deleted. An older build refuses a file with a setting it doesn't know (ADR 0049), so new keys
need a storage version. Version 4 is built but on no phone.

An import never replaces a setting whose value differs on the phone. All settings share a limit
of 1,000, and adding a medicine is refused when it is reached.

## Options

1. **On this phone only** (`deviceMeta`). The other parent is asked again, and a restore forgets.
2. **A field on the entries.** The entry is one unit in a conflict (D-04), so an answer on one
   phone could overwrite a dose corrected on the other.
3. **One setting with a list of pairs.** Two parents would overwrite each other's list.
4. **One setting per pair, whose value is the answer.** If the parents answer differently, an
   import keeps each phone's own and a sync keeps the later one. Nobody notices.
5. **One setting per answer:** `pair:two:<a>:<b>`, `pair:one:<removed>:<kept>`,
   `pair:back:<original>:<copy>`, `pair:gone:<id>`. Different answers sit side by side, so the
   app can see that the parents disagreed.
6. **A table of its own.** Clean, but a new store, export list and server table.

The limit:

- **A. Raise the shared one.** Pairs can still use it up and block new medicines.
- **B. A limit of its own,** counted apart. Beyond it an import skips pair records and takes the
  rest of the file.

## Decision

Options 5 and B, in version 4. The value is `true`, or `null` after an Undo. Up to 5,000 pair
records, next to 1,000 other settings, so a file may hold 6,000. Section 6 of the design has the
exact keys, limits, merge rules, texts and tests.

`pair:one` names the removed entry first, so opposite choices have two keys. `pair:back` is
apart from `pair:gone` because the second review found a sequence where sharing one key hid that
one parent had brought the entry back and the other had left it deleted.

It must be in the first version 4 build that goes on any phone, the parents' trial included.

## Consequences

- Version 4 gets a small change and a short review before the trial.
- If a version 4 without it reaches a phone, this needs a version 5.
- Pair records can't block a medicine or make a backup impossible to import.
- An answer is about events, not values. Editing an entry after "Keep both" doesn't bring the
  question back.
- The records hold random ids only and aren't in the CSV. They are never removed. At three
  answers a day the limit is more than four years away; a record skipped there means a question
  may be asked again.
