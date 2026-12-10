# 0028. Undo bound to its toast, stale-checked by localSeq; delete without confirm

- Date: 2026-12-10
- Status: accepted (2026-12-10, decision 181; security design review PASS)
- Requirements: N-09, F-07, D-05, D-04, N-03

## Context

Data-model §6.2 specifies a one-level, in-memory undo slot and `undoLast()`
that writes the slot's `before` back. Building #11 shows three gaps:

1. Running screens autosave (rating, comment, location, Started Change), so the
   slot often holds a write other than the one the visible toast names. A plain
   `undoLast()` from a "Diaper logged · Undo" toast could undo a rating instead.
2. Between the write and the Undo tap, the entry can change elsewhere: another
   tab, an import (export-import §5), and in Phase 2 a sync pull. Writing
   `before` back blindly would overwrite that change, possibly reviving an
   imported tombstone (D-05).
3. Some single user actions are two repository writes (stopped-sleep edit:
   `updateSleepDetails` then `update`; Stop then the decision-100 rating ask).
   One Undo should revert the whole action.

Also: should Delete ask "Delete this entry?" or rely on Undo?

## Options

A. **Plain `undoLast()` as designed.** Simplest; undoes the wrong action in
   case 1 and overwrites changes in case 2.

B. **Token-bound undo with a `localSeq` check (chosen).** `undoLast(token)`
   refuses unless the slot still holds that exact token and the stored record's
   `localSeq` equals the value after that write. `joinUndo` lets a follow-up
   write of the same action keep the first token. `forgetUndo()` on import.
   Small, local, no schema change; `localSeq` already moves on every local write
   (ADR 0009).

C. **Compare `updatedAt`.** Same effect locally, but D-04 and the data model
   say `updatedAt` is display only and never used to order or resolve conflicts.

D. **Compare the whole stored record with the write's result.** Works, but
   deep comparison of arbitrary records is slower and fragile (key order, float
   values) for no gain over `localSeq`.

Delete: (i) confirm dialog then delete; (ii) delete at once with an 8 s Undo
toast (chosen); (iii) both.

## Decision

Option B, with the rules in docs/design/timeline.md §3.3: refusals are
`ConflictError` reasons `undo-stale` (slot holds a newer action; slot kept),
`undo-changed` (record changed; slot emptied) and `timer-running` (restoring a
timer would make two of one kind). Refusal texts follow the existing
`UNDO_REFUSED_TEXT` pattern ("…, so Undo was not applied.").

Delete option (ii): one tap fewer (N-03 spirit), the same safety as a dialog
because a soft delete (D-05) is restored exactly, and it matches the quick-log
toasts (ADR 0020).

Plainly: a tombstone has no restore path in the UI once its toast is gone or
replaced by a newer toast. Because a running timer is costly to lose, deleting
a running timer asks "Delete this running timer?" first; finished entries
delete at once with the 8 s Undo. The confirm is one switch
(`CONFIRM_DELETE: 'running' | 'all' | 'none'`, default `'running'`); if the PO
wants a confirm on all deletes the PM sets `'all'`. Deleting or stopping a
damaged record offers no Undo (its restore would always be refused).
`undoLast` takes a required token in the UI-facing API.

## Consequences

- `UndoToken`'s public shape is unchanged; the slot keeps `afterSeq` privately.
- An Undo whose toast is still visible can be refused after an autosave; the
  text says why. This is preferred over undoing the wrong thing.
- Phase 2: the sync pull (`applyRemote`) MUST call `forgetUndo()`; it does not
  bump `localSeq`, so the stale check cannot catch it (also refuse by `rev`); undo of a synced delete stays a Phase 2
  design item (data-model Q9).
- If Delete-by-mistake proves common in the 3-day trial, add (iii) later.
