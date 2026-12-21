# 0044. Catch-up bulk entry: one transaction, batch undo in memory, breast sides joined by gap

- Date: 2026-12-21
- Status: accepted (PO decisions and security design review folded in, 2026-12-21)
- Requirements: F-22, N-09, N-07, D-05, D-10, D-11, F-01, F-06, F-15; builds on ADR 0011, 0028, 0043

## Context

F-22 (PO decision 258) adds a catch-up screen: several past entries of one day typed
as rows, all checked before anything is saved, saved together, and removed by one
Undo. Round 1 rows: diaper, bottle, sleep, and breast with one row per side, where
side rows of the same feed are saved as one breast feed with segments (ADR 0011).
Design: docs/design/catch-up.md. Four real choices came up.

## Options

**A. How one Undo finds the batch**

1. A `batchId` field on each entry. Survives a reload and could later drive "undo
   this batch" from the timeline. But it is a new synced field: schema v4, a
   migration, export/CSV columns, import checks, and a Phase 2 server column, for a
   value only Undo reads.
2. The in-memory undo slot (ADR 0028) holds the batch's ids (chosen). `UndoToken`
   gets an optional `batch` list; `undoLast` checks every id's `localSeq` and soft
   deletes all or none. No stored change. Lost on app close, as every Undo already is.
3. N separate creates, each with its own token. Simple, but Undo would only remove
   the last entry: fails F-22.

**B. Which breast side rows form one feed**

1. Explicit: a "Breast" row is a feed card with its own "+ side" button. Clear, but
   it is not "one row per side" as the PO scoped, and the card grows inside the list.
2. Automatic by gap (chosen): in start order, a side row joins the previous one when
   it starts 0–15 min after that row ends; overlap blocks. Shown with a rail and
   "same feed"; Save all counts the feed once. Controlled by the times.
3. Option 2 plus a per-row "New feed" toggle. Covers two real feeds less than 15 min
   apart, which in practice is one feed; extra control and state for no real case.

**C. Validation strictness**

1. Block everything odd, including overlaps with existing entries. Stops a real
   second diaper or a sleep the other parent logged slightly differently.
2. Block hard errors; warn on possible duplicates and very long times (chosen).
   Warnings need a second tap ("Save anyway (N)").
3. Block only what `validateEntry` blocks. Duplicates from the other parent's
   logging would go in silently.

**D. Zone of the typed day and times**

1. The phone's zone (chosen): the same as every new entry (data-model §3.1 rule 4)
   and ADR 0043's day chips; stored zones equal the zone the times were read in
   (D-10). A note shows when the phone's offset differs from home.
2. The home zone: the day matches the timeline's day, but it breaks rule 4 and
   stores a zone the parent did not type in.

Also chosen without a close alternative: one `createBatch` call in one Dexie rw
transaction (N separate `create` calls cannot be all-or-nothing); a compact row time
box with an AM/PM toggle (option E2) instead of a full TimeField per row; an end time
is the first matching wall time after the start (overnight sleep without extra
taps); night rows show the optional 1–5 rating (F-15 "prompted for night"); no
comment, location or time-to-put-down on rows; the draft is not persisted.

**E. Row time entry** (PO decision 2026-12-21)

1. Text keyboard with a typed `a`/`p` suffix (the first draft). One field, but the
   keyboard has to switch and the suffix is easy to forget.
2. Number pad (`inputmode="numeric"`, digits parsed as in ADR 0043) plus an AM/PM
   toggle on each row (chosen by the PO). One more tap when the default half is wrong,
   no keyboard switch. The toggle defaults from the previous row (first row: the
   current half of the day, Yesterday: PM); an untouched end toggle follows the
   "first matching time after the start" rule; a 24-hour form sets the toggle.

## PO decisions (2026-12-21)

F-22 wording changed (rows may be one side of a breast feed; side rows close together
save as one feed); join gap 15 min confirmed; E2 chosen; after Save the app opens that
day's Timeline; night rows show the rating; the draft is lost on app close; Home gets a
More (⋯) button with "Catch up".

## Security review folded in (all Sev 3)

- The undo slot keeps a private frozen copy of the batch ids; `undoLast` never reads
  the array the caller holds.
- `createBatch` refuses a non-breast input without `start` (never defaults to now) and
  takes `expectedZone`, refusing with `zone-changed` if `deps.zone()` differs at write time.
- Ids are minted before the transaction (`newBatchIds`); after a failed save the screen
  re-reads the day and treats the batch as saved if its ids are present (committed but
  rejected, e.g. #75); retries reuse the ids, so rows are never stored twice.
- Undo slot ordering: set after commit, with no await between; chosen over setting it
  inside the transaction, which needs a rollback that would also lose the Undo of a
  commit that did succeed.
- "Save anyway" is tied to the exact set of warnings shown (`warningSig`); changed
  warnings ask again.
- A batch never sets `doseHistoryConfirmed`; batch undo skips `refuseSecondTimer`
  (closed creates only).

## Decision

A2, B2 (gap 15 min, `FEED_JOIN_GAP_MS`), C2, D1, E2, as specified in
docs/design/catch-up.md §5–§7. `joinUndo` never joins a batch token. The undo slot
is set after the transaction commits.

## Consequences

- No schema change, no migration, no export or sync impact (N-07).
- Undo of a batch is refused if any of its entries changed or anything newer was
  saved; this matches ADR 0028 and never half-undoes.
- A feed split or join depends on a 15 min threshold the parent can see but not
  toggle; revisit (B3) if the 3-day trial shows wrong joins.
- Adding solids later: allow `solids` in `createBatch` and add a chip; medicine and
  temperature need the care-save guard first.
- F-22's wording now says a row may be one side of a breast feed (changed by PO
  approval, 2026-12-21; `docs/requirements.md`).
