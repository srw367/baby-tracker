# 0026. Running-screen writes: one queue, field merge in the transaction, guarded Undo

- Date: 2026-12-10
- Status: accepted (2026-12-22, #134: checked against the code; security design review of #34/#35 passed with conditions, decisions 135 and 141 folded in)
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
    which sends only the changed detail fields (changed by #230, see the
    addendum below). Past forms and the bottle and diaper edit forms keep
    whole-object details.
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

## Addendum (#40)

- Date: 2026-12-10
- PM decisions: 131 (first rules), 135 (supersedes part of 131), 141 (the
  security design review of the 135 design, PASS, folded in)
- Requirements: F-04, F-02, F-15, F-17, F-08, F-16, F-19, D-01, D-07
- Design: `docs/design/entry-logging-ui.md` §6.6 (items 7 to 10 of the race
  list, refinement notes) and §10 "Decisions for #40"

### Context

The reviews of the #34/#35 code and of the first #40 fix found edges of the
one-queue design: a failed input write could be lost by a later Stop, a tap
back to the stored place while another place was in flight was skipped, the
"until I clear it" default was marked applied before it was set, a fixed
failure still refused Stop, and a double tap on Undo sent a stale second
compare-and-set (shown as "changed on another screen") while results after
Back could repaint the old screen.

### Choices from decision 131 that stay

1. **The first Stop is refused when an input write failed since the last
   check.** Options: (a) Stop checks only its own flush; (b) remember failed
   input writes until Stop looks at them; (c) refuse every Stop until the
   failed field is written. (a) misses the common real tap, where the blur
   already queued the settle write and Stop's flush is empty; (c) can trap
   the timer when a tap field (type, rating, place) keeps failing. Chosen:
   (b), refusing once for a tap field: the parent sees the error twice and
   the next Stop proceeds with what is stored.
2. **Undo captures `baseline` and `lastWritten` in its click handler.**
   Options: (a) read them when the queued write runs; (b) capture at the tap;
   (c) queue Undo as an input write so a lost Undo is only reported. (a) loses
   the Undo when Back's `dispose()` clears them first; (c) reports but never
   applies it. Chosen: (b), kept with the `ifStart` compare in the
   repository, so an Undo whose Change never landed is refused, not blind.

### Choices from decision 135

3. **Location dedupe against the last queued key.** Options: (a) last saved
   key only; (b) last saved key plus a separate in-flight key (decision 131);
   (c) one `queuedKey` (in flight, else last saved) that falls back to the
   last saved key on failure. (a) queues double taps twice; (b) skips a tap
   back to the stored place while another place is in flight, so the wrong
   place stays stored (stored Home, Daycare in flight, Home tapped → Daycare
   kept). Chosen: (c), with the fallback only when the failed key is still the
   queued one, so a later tap is never forgotten. Same-chip retry after a
   failure still works.
4. **Stop retries a failed comment or settle value.** Options: (a) attempt
   each value once on every path (decision 131); (b) Stop always resends
   anything that differs from what is stored; (c) Stop resends a differing
   value unless the field's last failure was `ConflictError` or
   `NotFoundError`; leaving paths (`switchToEdit`, unmount, `pagehide`) keep
   "attempted once". (a) lets the second Stop stop the timer with the typed
   text silently lost (D-01, D-07); (b) resends writes that can never succeed
   (deleted or missing entry) and adds failures to the one late toast. Chosen:
   (c). The retry is decided at queue time and re-checked when it runs, so a
   blur write still in flight is not doubled. If the retry fails, Stop is
   refused again; the ways out are to put the saved text back (then nothing
   differs and Stop proceeds) or to go Back and reopen the entry (the box
   then shows what is stored), so the timer cannot be trapped by this rule.
   Clearing the box is a way out only when the saved comment is empty;
   otherwise it is a new value to write (wording fixed by decision 141). The
   leaving paths were changed by decision 141 (choice 9).
5. **The temporary default is marked applied only after `setTempLocation`
   succeeds (F-19).** Alternative: mark before the call (as coded), which
   makes a failed default permanent for the visit. No real trade-off; chosen
   for correctness.
6. **A remembered failure is cleared when a later write of the same field
   succeeds.** Options: (a) clear only when Stop looks (decision 131);
   (b) clear on any later success; (c) clear on a success of the same field.
   (a) refuses Stop over an error the parent already fixed; (b) forgets a
   failed rating because the comment saved. Chosen: (c), which needs failures
   kept per field and each input write to name its field. Decision 141 adds
   two more ways a field's failure is cleared: the parent edits that field,
   or Stop's retry finds the value equal to the stored one.
7. **Undo: one write per tap, captured values only after dispose, no DOM
   after dispose.** Options for the double tap: (a) ignore a second click
   while in flight with the button disabled until the write settles; (b)
   let both run and hide the refused line when the second one's `ifStart`
   fails; (c) compare the live values in the closure only. (b) hides a real
   cross-tab refusal; (c) alone still uses the captured stale values when the
   live ones are cleared. Chosen: (a), re-enabled after any result (Undo is hidden after a
   non-retryable failure); the captured values are used only when the screen was
   disposed, and while mounted the closure uses the live values. After
   dispose the Change and Undo results check `mounted` before `close()` or
   `paint()` (option J above).

### Choices from decision 141 (security design review of #40)

8. **Failure state is set inside the queued closure.** Options: (a) set it
   in a `.then` on the `WriteOutcome`; (b) set it inside the closure that
   made the write (a wrapper in `RunningWrites.run` with try/catch and
   rethrow, plus an `onSettled` hook the caller's flags use). `write-queue.ts`
   chains the next write on the settled result itself, so with (a) the next
   closure (a Stop's check, a retry) can run before the state is set: Stop
   would stop over a failure it did not see yet. Chosen: (b). Showing the
   error, the late toast and the switch to the edit form stay outside, as
   they only touch the screen.
9. **Leaving tries a retryable failure once more.** Options: (a) attempted
   once on leaving (decision 135); (b) retry everything on leaving; (c) one
   more try in total for a value whose last failure was retryable, none for
   Conflict or NotFound. (a) leaves a value that failed for a passing reason
   (a rejected `put`) unsaved when the parent leaves, which is exactly when
   it matters most (D-01, D-07); (b) repeats writes that cannot succeed and
   multiplies writes across `pagehide` and `visibilitychange`. Chosen: (c);
   if that try fails after unmount, the one late toast shows.
10. **A failed tap field is repainted to what is stored.** Options: (a) keep
    showing the tapped value until the next live update; (b) repaint the
    field from the stored value (or a later queued value of it) inside the
    failed closure. A failed write causes no live update, so (a) shows a
    pressed chip that was never stored, and the parent would trust it after
    the second Stop. Chosen: (b).
11. **Stale saved values from another tab or phone: deferred to Phase 2**
    (done in #230, see the addendum below).
    `savedLocation`, `savedKey` and `savedComment` are updated only by this
    screen's writes. Options: (a) refresh them from the live update when no
    write of that field is queued (like the details repaint); (b) the
    `rev`-based check of option C. Accepted as is for Phase 1 (two tabs on
    one phone is rare and the stale case skips a no-op-looking tap, it does
    not overwrite); recorded as a Phase 2 hook in design §11.

### Consequences

- `running-writes.ts`: `WriteOutcome` failures carry `retryable`; input
  writes name a `field`; failures are remembered per field and recorded
  inside the queued closure (`onSettled`, `clearFailure`). Internal UI
  shapes only: no repository, schema or sync change (N-07, D-04).
- A Stop can now be refused more than once in a row for a comment or settle
  value while storage keeps failing for that write; the parent sees the
  error each time and can put the saved text back, or go Back and reopen.
- Leaving can add one more write per field after a retryable failure; never
  more, and none after a Conflict or NotFound (F-04.43 still counts one
  attempt).
- An Undo tapped while an earlier Change is still queued, followed by Back,
  uses the captured (older) `lastWritten` and is refused by `ifStart`; the
  Change's start stays stored and the parent gets the late toast, never a
  silent overwrite (F-02.16 variant).
- Phase 2 must refresh the running screens' saved values from live updates
  or use a `rev` check (design §11).
- Tests (design §10): F-04.41 and F-04.42 revised; new F-04.45 to F-04.47,
  F-19.16, F-02.17, F-02.18; decision 141 adds cases to F-04.41, F-04.45,
  F-04.47, F-02.16 and F-02.17.

## Addendum (#230)

- Date: 2026-12-29
- Requirements: D-04, F-07, F-08, F-15, F-16
- Design: `docs/design/sync-and-server.md` §4.2, §5.2

1. **Rule 11 is replaced.** A running screen now takes a place or comment
   changed elsewhere from the live row (option (a)), when no write of that
   field is queued and nothing typed in it is waiting. The saved value moves
   with what is shown, so a later blur or Stop never writes the old one back.
   Focus alone does not hold a comment back: an untouched box that kept the
   old text would invite typing over the other change.
2. **The stopped-sleep edit form** has the `localSeq` guard of ADR 0038, as
   the bottle, diaper and solids forms now do. Nothing can have changed since
   the form read the entry, so it sends the whole details with the other
   fields in one `update`: both are stored or neither, with one Undo. The
   second rating ask still uses `updateSleepDetails`. A rating saved elsewhere
   is therefore no longer merged into a save of this form (F-15.13): it is refused.
