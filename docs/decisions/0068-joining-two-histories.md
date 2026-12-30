# 0068. First sync: nothing is replaced where the order is unknown

- Date: 2026-12-29
- Status: proposed; amended by 0075 (joining another server)
- Requirements: D-04, D-09, D-12, F-16, F-21
- Design: `docs/design/sync-and-server.md` §5.1, §5.2

## Context

Each phone has its own entries without a server revision. Some ids are on both, because one phone's backup was imported on
the other, and one copy may have been corrected since. The same happens later when an old backup is imported on a
reinstalled phone.

## Options

For the same id with different content:

1. **The second phone wins** (last arrival). An old imported copy could silently replace a corrected dose.
2. **The later `updatedAt` wins.** D-04 rules out phone clocks.
3. **The phone that created the entry wins.** Usually right, but wrong without notice when the other parent corrected it.
4. **The first one received stays; the other is listed for a parent to choose.**

For places and medicines with one name and two ids:

- A. Merge the ids. Entries would have to be rewritten.
- B. **Keep both.** Places show once in lists. A medicine with two ids gets no dose filled in (ADR 0032).

## Decision

Options 4 and B. A copy the server has already seen as an older version isn't listed. Default values that nobody changed aren't
sent, and a fetched record replaces them. An import keeps the `rev` of a readable record the phone already has, and gives `null` only to new ones (#192).
It skips a damaged record that has a `rev`: the phone fetches the server's copy, which may be newer than the file's.

## Consequences

- An old backup can never undo a newer edit.
- The parents may have a few differences to look at, next to D-12's questions.
- After both phones added the same medicine, its dose stays empty until this is looked at again. Joining the two would change the
  identity rule of ADR 0032, and a wrong join would offer a wrong dose.
