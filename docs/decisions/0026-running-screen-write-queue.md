# 0026. Running-screen writes: one queue, field merge in the transaction, guarded Undo

- Date: 2026-12-10
- Status: proposed (revised after the security design review of #34/#35, PASS with conditions)
- Requirements: F-04, F-02, F-15, F-17, F-01, F-07, F-08, D-01, D-04, D-05, D-07, P-09
- Issue: #35 (security review of #8, Sev 3; decisions 117, 118). Design:
  `docs/design/entry-logging-ui.md` §4.8, §6.5, §6.6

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

The security design review of the first draft of this ADR added: Undo could
still overwrite another tab (shown without this visit's own write, `ifStart`
possibly undefined); closing the queue on a switch to the edit form would
drop a typed comment or a pending settle; an `await` before queueing lets a
write land after Stop; the merge needed exact rules; the stopped-sleep edit
form had the same lost-update problem; nothing flushed when the app was
closed.

Constraints: no schema change (N-07, `SCHEMA_VERSION` 1); Phase 2 sync must
stay rev-based (D-04 never compares clocks); no hard deletes (D-05); errors
and messages carry no user text (P-09); input the parent gave is never lost
silently (D-01, D-07).

## Options

Lost updates on details:

A. **Whole-object write after a re-read on the screen.** No repository
   change, but the read and the write are two transactions, so the lost
   update stays possible (exactly the rating-ask bug).
B. **Field patch merged inside the repository transaction**
   (`updateSleepDetails(id, part)`). Read and write in one IndexedDB rw
   transaction; nothing saved meanwhile is lost for fields not in `part`;
   validation still runs on the merged result. One more repository method;
   two writers of the same field resolve as last writer wins (each was an
   explicit tap).
C. **Optimistic version check** (`localSeq`, `updatedAt` or server `rev`).
   General, but refuses harmless writes (a rating fails because the comment
   changed elsewhere), needs retry or merge UI; `rev` is `null` until Phase 2
   and belongs to the server (D-04); `updatedAt` is a clock, which D-04 rules
   out for conflict decisions.
D. **Lock the entry to one tab** (Web Locks or a `deviceMeta` lease). A
   stale lock after iOS kills the app blocks the parent; no help for the
   second phone in Phase 2.

Write ordering on one screen:

E. **Separate chains per component** (today): cannot order Stop after a
   pending start change or comment.
F. **One queue per screen**, every handler calling `queue.run`
   synchronously.

Closing the queue:

F1. **Close on Stop and on a switch to the edit form, cancelling the rest.**
    Simple, but drops a typed comment or a pending settle (a regression).
F2. **Close only after a successful Stop; `close()` refuses new calls only,
    never cancels; a closed `run` returns a distinct `QUEUE_CLOSED` signal.**
    Nothing queued is lost, and a caller holding input can still tell the
    parent.

Undo of a start change:

G. **Confirm bar before Undo.** Adds a tap and still overwrites another
   tab's change if confirmed.
H. **Compare-and-set**: `update(id, { start }, { ifStart })`, refused with
   `ConflictError` reason `start-changed` when the stored start is not the one
   this visit's Change actually stored.

Late results and unreadable entries:

I. **Drop late results** vs **J. a mounted check plus one toast.** I loses
   the information that a change was not saved; J never navigates after
   unmount and tells the parent once, with an Open action.
K. **Try/catch around rendering** vs **L. a pure guard before building any
   field** (`canEdit` = kind match + `validateEntry` in import mode). K can
   leave a half-built screen; L is testable in Vitest and covers every field,
   not only `details`.

## Decision

- **B + F + F2.**
  - One write queue per running screen (`components/write-queue.ts`) for
    every control on it. Every event handler calls `queue.run`
    synchronously; all async preparation (`resolveLocation`,
    `findOrAddPlace`, `applyMakeDefault`) runs inside the queued closure.
  - Stop queues the settle and comment flush, then a closure that calls
    `stopTimer` only if that flush succeeded; otherwise it shows the error
    and stays. The queue is closed for good only after a successful Stop.
  - A switch to the edit form, an unmount, `pagehide` and
    `visibilitychange: hidden` all queue the flush of pending input first
    and do not close the queue.
  - `updateSleepDetails` rules: `part` must be a plain record; only own keys
    `type`, `rating`, `settleMinutes` (any other own key, `__proto__`
    included → `not-editable`); `undefined` values ignored; missing →
    `NotFoundError`; deleted, not a sleep or stored details not a record →
    `ConflictError`; an empty or no-change part writes nothing (no
    `localSeq` bump, undo slot kept); else `cleanDetails('sleep', { ...stored,
    ...picked })` then `validateEntry`.
  - Writers of one detail field use it: the running sleep screen, the second
    rating ask (one call, no read first; `NotFoundError` and `ConflictError`
    both read "This sleep was deleted."), and the stopped-sleep edit form,
    which sends only the changed detail fields. Past forms and the bottle
    and diaper edit forms keep whole-object details.
- **H** for Undo:
  - `lastWritten` is set only from a successful Change's returned
    `entry.start`. Undo is shown only when this visit has a `lastWritten`,
    and it always sends `ifStart: lastWritten`.
  - The repository checks `'ifStart' in opts` and refuses a value that is
    not a safe integer (`ifStart/bad-value`). It never tests the value for
    truthiness. Order: `NotFoundError`, then deleted (`ConflictError` with no
    reason), then `start-changed`.
  - Handlers test `reason === 'start-changed'` before the generic
    `ConflictError` branch.
  - The baseline is kept from the first Change until Undo, a refused Undo,
    or leaving.
- **J**: a `mounted` flag; after unmount, results never navigate or touch the
  old DOM; any failure (and `QUEUE_CLOSED` for a write carrying input) gives
  one toast with Open. The dispatchers check `disposed` before switching to
  the edit form.
- **L**: `canEdit(entry, kind)` / `editBlock` in `entry-form-vm.ts`; an
  unreadable entry shows "Couldn't load this entry. Try again." with a Home
  button, with no stored text echoed; the record is not written.
- C and D are rejected for Phase 1 (see Options). F1 is rejected because it
  loses input.

## Consequences

- No schema change; every real write still sets `dirty` and bumps
  `localSeq`, so Phase 2 sync sees them as before; cross-phone conflicts are
  still decided by `rev` in the sync design.
- The repository API grows by one method and one optional argument
  (`updateSleepDetails`, `update(…, { ifStart })`); `ConflictError` gains an
  optional `reason`. All are additive.
- Two tabs tapping the same field still resolve as last writer wins.
- Tests (design §10): F-02.11 to F-02.15, F-04.26 to F-04.40, F-08.9,
  F-15.11 to F-15.13, P-09.S20.
- #11 must keep the changed-fields-only rule for every edit it adds, list
  damaged running records in the timeline as "Can't be read" rows (stored
  text only as text nodes in `<bdi>`), and let them be deleted (soft) or
  stopped.
- Revisit when Phase 2 adds sync: a `rev`-based check (option C) may then be
  worth it for the edit forms.
