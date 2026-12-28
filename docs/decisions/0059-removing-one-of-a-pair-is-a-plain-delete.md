# 0059. Removing one of a pair is a plain delete, and the app asks when both are gone

- Date: 2026-12-28
- Status: proposed
- Requirements: D-12, D-04, D-05, D-09, F-07, F-09, N-09
- Issue: #184. Design: `docs/design/same-event.md` §5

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
- **C. Add an exact copy under a new, random id.** Follows all rules. If both parents bring back
  the same entry, it counts twice, and both copies have the same author, so it isn't flagged.
- **D. As C, with an id worked out from the old one.** Both phones make the same record.

## Decision

Options 4 and D.

- "Keep only one" soft-deletes the other entry and changes nothing in the one that stays.
- An ordinary Delete stays ordinary.
- When two look-alikes from different phones are both deleted, the app shows them and asks
  whether to bring one back. It stops when a parent answers.
- It asks too when one parent kept both and the other removed one.
- A copy keeps everything, the author included, except its id, `deleted` and `rev`. The new id
  is the old one with its last 12 hex digits plus 1, which is still a valid UUIDv4.

## Consequences

- A deletion is final in every import and sync, so the order of files doesn't matter and a
  rejected dose can't survive.
- For a while both entries can be gone. The app says so on Home and after the import.
- One extra question when a parent deletes both on purpose.
- An event can still be lost unseen if its two entries don't look alike and each parent deletes
  their own (design §5.5).
- An id that isn't random is new in this app. Other than a copy, nothing uses it.
- Sync can use the same copy to undo a deletion that is already on the server.
