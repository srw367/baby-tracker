# 0059. The same one of a pair always stays

- Date: 2026-12-28
- Status: proposed
- Requirements: D-12, D-04, D-05, D-09, F-07, F-09, F-21, N-09
- Issue: #184. Design: `docs/design/same-event.md` §5

## Context

Both phones can hold the same pair, a and b, and settle it before they sync. If one parent
removes a and the other removes b, both deletions are valid, both spread (D-05), and the event
is gone. That must never happen. Today's import has the same problem: a backup carries
tombstones without saying why.

## Options

1. **Remove the one the parent tapped, and let the server refuse the second removal.** Simple
   on the phone. The server must know that a deletion belongs to a pair, and has to turn down
   the later write, which goes against D-04. It doesn't help an import.
2. **Remove the one tapped, and bring one back when both turn out deleted.** Works without a
   server rule. A deleted entry then reappears, against D-05, and the app can't tell this case
   from two entries a parent meant to delete.
3. **Store on the tombstone which entry it was a twin of.** Makes 1 or 2 exact, but adds a field
   to the entries and still needs one of their rules.
4. **Offer only one of the two for removal**, the same one on both phones. No conflict is
   possible. A parent who prefers the other one's details has to edit by hand, at night.
5. **The parent picks which details to keep; the record that stays is always the one with the
   lower id.** If the parent picks the other one, its times, details, place and comment are
   first copied into the record that stays.

## Decision

Option 5. Ids never change and are the same on both phones, so both parents always delete the
same record. Two different choices then differ only in the details of the entry that stays, and
D-04 settles that like any other edit. In a group of three or more, the lowest id is never
removed, so one always stays.

An ordinary Delete of one entry of an open pair goes the same way. The parent sees the same
result: the deleted entry is gone and the other one is there.

A medicine entry linked to a removed temperature isn't rewritten (ADR 0035). When the link is
read, a removed reading is replaced by its live twin, which has the same value by the rule of
ADR 0058.

## Consequences

- No server rule and no new field. Removal works the same before and after sync.
- The entry that stays keeps its own `createdBy`, so it may show the other parent's name than
  the entry that was picked. Both parents did log the event.
- One Undo has to put back two records, so the undo slot learns that.
- Not covered: a parent deletes an entry before their phone has received its twin, while the
  other parent removes the twin. Both were deleted by hand; with sync the gap is seconds.
- Sync must allow Undo of a removal although the entry has a server revision.
