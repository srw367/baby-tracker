# 0026. Running-screen writes: one queue, field merge in the transaction, guarded Undo

- Date: 2026-12-10
- Status: proposed
- Requirements: F-04, F-02, F-15, F-17, F-01, D-01, D-04, D-05, D-07
- Issue: #35 (security review of #8, Sev 3; decisions 117, 118). Design:
  `docs/design/entry-logging-ui.md` §6.5, §6.6

## Context

Running sleep and breast-feed screens save every change at once (design
§5.3). The #8 reviews found these races and gaps:

1. The running sleep screen keeps its own copy of type, rating and settle and
   writes the whole details object; it never refreshes the copy, so with two
   tabs a tap in one overwrites a rating saved in the other.
2. The second rating ask (`rating-ask.ts`) reads the entry, then writes the
   whole details in a separate step; an edit saved in between is lost.
3. A write that finishes after the parent left the screen can open the edit
   form over whatever is showing; other late errors are dropped.
4. Three separate write chains on one screen (details, Started Change/Undo,
   Location/Comment); Stop waits only for the first.
5. Undo of a start change writes the remembered start back even if another
   tab changed it since (decision 117); reopening Change resets the Undo
   baseline (decision 118).
6. A running feed stored with `details: null` opened by link shows a blank
   screen.

Constraints: no schema change (N-07, `SCHEMA_VERSION` 1); Phase 2 sync must
stay rev-based (D-04 never compares clocks); no hard deletes (D-05); errors
and messages carry no user text (P-09).

## Options

A. **Whole-object write after a re-read on the screen.** Before each write
   the screen calls `get(id)`, merges its change, writes the whole object.
   Pros: no repository change. Cons: the read and the write are two
   transactions, so the lost update stays possible (exactly the rating-ask
   bug); more code on every screen.

B. **Field patch merged inside the repository transaction**
   (`updateSleepDetails(id, part)`). Pros: the read and the write are one
   IndexedDB rw transaction, so nothing saved meanwhile is lost for fields
   not in `part`; tiny API; validation still runs on the merged result.
   Cons: one more repository method; two writers of the *same* field still
   resolve as last writer wins (acceptable: each was an explicit tap).

C. **Optimistic check on a version** (compare `localSeq`, `updatedAt`, or the
   server `rev`, and refuse a stale write). Pros: general; catches every
   conflict. Cons: refuses harmless writes (a rating tap fails because the
   comment changed in another tab), so the screen needs retry or merge UI;
   `rev` is `null` until Phase 2 sync and belongs to the server (D-04), and
   `updatedAt` is a clock, which D-04 rules out for conflict decisions.

D. **Lock the entry to one tab** (Web Locks or a `deviceMeta` lease). Pros:
   no concurrent writers. Cons: a stale lock after iOS kills the app blocks
   the parent; does not help the second phone in Phase 2; heavier than the
   problem.

For write ordering on one screen:

E. **Separate chains per component** (today) vs **F. one queue per screen**.
   E keeps components independent but cannot order Stop after a pending
   start change or comment. F orders everything in tap order with a few lines
   of code.

For Undo of a start change:

G. **Confirm bar before Undo** ("Put the start back to 9:02 PM?"). Adds a tap
   and still overwrites another tab's change if confirmed.
H. **Compare-and-set**: `update(id, { start }, { ifStart })` refused with
   `ConflictError` reason `start-changed` when the stored start is not the
   one this screen wrote.

For late results and unreadable entries:

I. **Drop late results** vs **J. a mounted check plus one toast.** I loses
   the information that a change was not saved. J never navigates after
   unmount and tells the parent once, with an Open action.
K. **Try/catch around rendering** vs **L. a pure `canEdit(entry)` guard
   before building any field.** K can leave a half-built screen; L is
   testable in Vitest and shows the load-error message.

## Decision

- **B + F**: one write queue per running screen (`components/write-queue.ts`),
  used by every control on it, with Stop queued last and the queue closed
  after a successful Stop or a switch to the edit form. Sleep details are
  written as field patches through `updateSleepDetails`, merged inside the
  transaction. The running screen repaints from the stored entry on each live
  update. The second rating ask makes exactly one
  `updateSleepDetails(id, { rating })` call. Edit and past forms keep
  whole-object writes, because the parent saw and confirmed every field.
- **H** for Undo, with the baseline kept from the first Change of a visit
  until Undo or leaving the screen. A Change itself is not guarded (it is an
  absolute time the parent chose). A refused Undo says "The start was changed
  on another screen, so Undo was not applied." and clears the baseline.
- **J**: each running screen has a `mounted` flag; queued writes still finish
  after unmount (the parent's input must not be lost), but their handlers
  never navigate or touch the old DOM; failures become one toast "A change to
  the running timer wasn't saved." with Open. The dispatchers check
  `disposed` before switching to the edit form.
- **L**: `canEdit(entry)` in `entry-form-vm.ts`; an entry the screens cannot
  render shows "Couldn't load this entry. Try again." and a Home button; the
  record is not written.
- C and D are rejected for Phase 1: C needs merge or retry UI and either a
  server `rev` that does not exist yet or a clock that D-04 forbids; D can
  lock the parent out after iOS kills the app.

## Consequences

- No schema change; every write still sets `dirty` and bumps `localSeq`, so
  Phase 2 sync sees them as before. Phase 2 cross-phone conflicts are still
  decided by `rev` in the sync design, not here.
- Repository API grows by one method and one optional argument
  (`updateSleepDetails`, `update(…, { ifStart })`); `ConflictError` gains an
  optional `reason`. Both are additive.
- Two tabs tapping the same field still resolve as last writer wins.
- Tests: F-02.11 to F-02.13, F-04.26 to F-04.34 and F-15.11, F-15.12 (design
  §10).
- #11 should reuse `updateSleepDetails` and `ifStart` wherever it writes one
  field for an older screen state, and must list damaged running records in
  the timeline so they can be fixed or deleted (#35 item 4).
- Revisit when Phase 2 adds sync: a version check (option C) based on `rev`
  may then be worth it for the edit forms.
