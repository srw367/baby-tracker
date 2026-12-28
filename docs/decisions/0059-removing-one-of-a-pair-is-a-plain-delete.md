# 0059. Removing one of a pair is a plain delete, and the app asks when both are gone

- Date: 2026-12-28
- Status: accepted
- Requirements: D-12, D-04, D-05, D-09, F-07, F-09, F-21, N-09
- Issue: #184. Design: `docs/design/same-event.md` §2.3, §5

## Context

Both phones can hold the same pair, a and b, and settle it before they exchange data. If one
parent removes a and the other removes b, both deletions spread (D-05) and the event is gone.
With imports, days can pass in between.

The first proposal kept the entry with the lower id on both phones and copied the chosen details
into it. The security review showed that it fails: an import doesn't update an entry the phone
already has, so a dose that was rejected on one phone survived on the other. It also turned an
ordinary Delete into a merge and put one parent's name on the other's dose.

## Options

1. **One fixed entry stays, with copied details** (the first proposal). Fails as above.
2. **The server refuses the second removal.** Goes against D-04 and doesn't help an import.
3. **Plain delete, and mark each removed entry with its twin.** Finds two removals made on this
   screen. Misses the case where one or both parents used the ordinary Delete.
4. **Plain delete, and compare deleted entries on read.** A deleted entry keeps its values, so
   the rule of ADR 0058 works on it. Finds both-gone whatever caused it. Also asks when a parent
   really wanted both gone.

How a deleted entry comes back:

- **A. Make it live again.** The next backup from the other phone deletes it again, because a
  deletion in a file always wins. After a sync, SYNC-04 forbids it.
- **B. Let a "brought back" mark beat a deletion.** Changes the import and sync rules for all
  entries.
- **C. A copy with an id worked out from the old one.** Both phones make the same record. The
  second review showed that one parent's Undo then deletes the other parent's copy, that the two
  can differ in dose, and that a used id blocks the next try.
- **D. A copy with a new random id, and a record that links it to the original.** If both
  parents bring back the same entry, two copies exist. The link lets the app ask about them.

## Decision

Options 4 and D.

- "Keep only one" soft-deletes the other entry and changes nothing in the one that stays.
- An ordinary Delete stays ordinary.
- When two look-alikes are both deleted, the app shows them and asks whether to bring one back.
  It stops when a parent answers, or when a live entry that a parent chose stands for them and
  nobody disagreed.
- It asks too when a deleted entry had been kept as a second event, and when it was removed for
  an entry it no longer looks like.
- A copy keeps everything, the author included, except its id, `deleted` and `rev`.
- A deletion that arrives from the other phone changes `deleted` only. This phone's values stay
  on the deleted entry, so a correction can be brought back. This is a fix to today's import
  for all entries (design §6.5) and the rule proposed for sync (§7).
- An import or sync that deletes a medicine entry names it.

## Consequences

- A deletion is final in every import and sync, so the order of files doesn't matter and a
  rejected dose can't survive.
- For a while both entries can be gone. The app says so on Home and after the import.
- A few unneeded questions about deletions made on purpose (design §5.5), one tap each.
- A deleted entry can hold different values on two phones until there is a sync.
- Medicine never disappears unseen, even when the two entries don't look alike. For other kinds
  rare gaps remain (design §5.5).
- Sync can use the same copy to undo a deletion that is already on the server.
