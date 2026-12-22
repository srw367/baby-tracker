# Design: catch-up screen (F-22, issue #87 part B)

Status: revised 2026-12-21 after PO decisions (§11) and security design review findings
(all Sev 3, folded in: §3.3, §5.2, §6.1, §6.2, §7, §10).
ADR: [0044](../decisions/0044-catch-up-bulk-entry.md). Builds on ADR 0043 (typed time),
ADR 0028 (undo token), ADR 0011 (one breast feed with side segments), ADR 0023
(bottle has a start only).

Requirement: F-22 (Should, Phase 1). Also touched: F-01, F-02, F-03, F-06, F-08,
F-13, F-15, F-16, F-17, F-19, D-03, D-05, D-10, D-11, N-01, N-07, N-09, P-01, P-09.

## 1. Decisions at a glance

| # | Decision | Trace |
| --- | --- | --- |
| 1 | New route `#/catch-up`, opened from a direct **Catch up** button on Home (PO 2026-12-21, #104; was a ⋯ menu). Form guard on, like `log` routes. (#68, ADR 0045: the nav bar is now shown here too, fixed at the bottom; "Save all" scrolls above it.) | F-22, N-01 |
| 2 | One Day choice for the whole screen: **Today** / **Yesterday** (default Today). The day is a calendar day **in the phone's zone**, the same as ADR 0043's day chips. | F-22, F-06, D-10 |
| 3 | Row kinds in round 1: diaper, bottle, sleep, breast side. No solids, medicine or temperature chip. The row model and the repository list of allowed kinds are the only places to extend. | F-22 (PO scope 258) |
| 4 | Each row has a compact time box on the **number pad** (digits, ADR 0043 parsing) plus a per-row **AM/PM toggle**. Sleep and breast rows have Start "to" End, each with its own toggle. While an end toggle is untouched, the end is the **first matching wall time after the start**, so an overnight sleep needs no extra tap; once tapped, the toggle is explicit. | F-22, F-06, F-02, N-01 |
| 5 | Breast side rows join one feed when, in start order, a row starts **0 to 15 min** after the previous breast row ends. Shown with a rail and "same feed". The parent controls it with the times only. | F-22, F-01, ADR 0011 |
| 6 | All rows are checked before any write. Hard errors **block**; possible duplicates and very long times **warn** and need a second tap ("Save anyway"). | F-22 |
| 7 | One repository call `createBatch(inputs, { ids, expectedZone })`: one Dexie rw transaction, all or nothing. Ids are minted before the call, so a failed save can be reconciled (§6.2). | F-22, D-03, D-05, D-10 |
| 8 | One Undo: the in-memory undo slot (ADR 0028) holds a private frozen copy of the batch's ids. **No new stored field, no schema change.** A batch never sets `doseHistoryConfirmed`, and its undo skips `refuseSecondTimer` (every entry is a closed create). | F-22, N-09, N-07, D-05 |
| 9 | Rows carry no comment, no location choice and no time to put down. A **night** sleep row shows the optional 1–5 put-down rating (F-15 "prompted for night"); nap rows do not. All of these stay editable later from the timeline. | F-08, F-15, F-16, F-17, F-19 |
| 10 | Draft rows live in memory only. Closing the app loses them (PO confirmed). After Save the app opens that day's Timeline. | F-22 |

## 2. Module boundaries

```
src/ui/screens/home.ts            + direct "Catch up" button (#104)
src/ui/router.ts                  + '#/catch-up' → { name: 'catch-up' }
src/ui/app.ts                     + 'catch-up' treated like 'log': form guard asked on leave (#68: the nav bar is shown)
src/ui/screens/catch-up.ts        NEW  the screen (DOM only; all rules in the view model)
src/ui/components/row-time-box.ts NEW  compact typed time box, same contract as TimeField's typed part
src/ui/view/catch-up-vm.ts        NEW  pure: row model, time resolution, grouping, checks, warnings, inputs, texts
src/ui/view/catch-up-flow.ts      NEW  save flow over the repository interface: ids, createBatch, reconcile (§6.2), warningSig
src/repo/entries.ts               + createBatch(); undoLast() and the slot learn a batch; joinUndo never joins a batch
src/ui/undo.ts, view/undo-vm.ts   offerUndo takes { undo } only; batch refusal text
src/domain/limits.ts              + BATCH_MAX = 50
```

The screen never writes except through `ctx.entries.createBatch` (and `newBatchIds`). The view model has
no DOM and no Dexie; it gets `now`, `zone`, `homeZone`, the unit setting and the
existing entries as arguments, so every rule is unit-testable.

Reused unchanged: `parseTyped`, `resolveTyped`, `localDay`, `previousDay`
(`time-vm.ts`); `fromLocal`, `toLocalParts`, `needsLocalTime`, `formatClock`;
`createRatingField`; the stepper; bottle amount parsing and prefill (`bottle-vm.ts`,
design 6.3); `issueText` for the detail codes it already knows; `createFormFrame`
(header, Cancel, discard bar, form guard).

Why not one full `TimeField` per row: it has three chip rows each (Now, offsets, day,
AM/PM). On a list of up to 50 rows that breaks the wireframe and N-01 spacing, and
the day is set once for the screen. The row box keeps the TimeField contract that
matters (§4.2).

## 3. Screen

### 3.1 Layout (wireframe B2, layout only)

```
 Cancel                 Catch up
 Day   [ Today ✓ ] [ Yesterday ]
 (only when the phone's zone offset ≠ home zone's) Times are this phone's time (CST). The timeline uses Eastern.
 ┌──────────────────────────────────────────────────────────┐
 │ [610][AM|PM] to [622][AM|PM]  Breast · Left · 12 min       ×  │ ┐ rail = one feed
 │ [625][AM|PM] to [635][AM|PM]  Breast · Right · 10 min · same feed  × │ ┘
 │ [640][AM|PM]                  Diaper · Wet                  ×  │
 │ [905][AM|PM]                  Bottle · 4 oz formula         ×  │
 │ [1000][AM|PM] to [1130][AM|PM] Sleep · Nap                  ×  │
 │   (expanded row: its detail chips under the line)          │
 └──────────────────────────────────────────────────────────┘
 [ + Diaper ] [ + Bottle ] [ + Breast ] [ + Sleep ]
 [ Save all (4) ]
```

- Header: **Cancel** (left), title "Catch up". No Back arrow.
- Empty list: "Add what you missed with the buttons below." `Save all (0)` disabled.
- `+` chips and Save all are at least 60 px tall; time boxes, detail chips and × at
  least 44 px (this includes each AM/PM toggle); font ≥ 16 px in inputs (N-01, design 5.4).
- Home gets a direct **Catch up** button (PO 2026-12-21, #104; replaces the ⋯ More
  menu, one tap fewer; ≥ 44 px target, secondary style).

### 3.2 Rows

- A `+` chip appends a row of that kind, **expanded**, and focuses its Start box
  (numeric keyboard up). Only one row is expanded at a time; tapping a row's summary
  expands it and collapses the others. Time boxes are editable in collapsed rows too.
- Expanded details per kind:
  - Diaper: [Wet] [Dirty] [Both]. No default (a wrong default is worse than a tap).
  - Bottle: amount stepper in the unit setting (F-13) and [Breast milk] [Formula],
    both prefilled from the newest bottle as the bottle form does (design 6.3).
  - Sleep: [Nap] [Night], no default. Night shows the put-down rating 1–5
    (optional; not chosen = `null`).
  - Breast: [Left] [Right]. Default: the other side of the newest breast row that
    has a time, else Left. When that row has an end, the new row's Start is
    prefilled with it (same idea as `addSide`, past-feed form).
- `×` removes the row at once, no confirm (nothing is saved yet).
- Summary text: "Diaper · Wet", "Bottle · 4 oz formula", "Sleep · Night · 3",
  "Breast · Left · 12 min", plus " · same feed" on a joined breast row, plus "(next
  day)" after an end on the next calendar day. Incomplete rows say what is missing,
  e.g. "Diaper · choose type".
- Order: rows are sorted by start instant, then kind (diaper, bottle, breast, sleep),
  then the order they were added. A row without a valid start stays at the end in add
  order. Sorting happens only when a box commits (change, blur, Enter) or a row is
  added or removed, never while typing, so a row never jumps under the finger.
- Limit: `BATCH_MAX = 50` rows. At 50 the `+` chips are disabled.

### 3.3 States

| State | Shown | Exits |
| --- | --- | --- |
| loading | frame only | settings, home zone, unit, newest bottle read → empty |
| empty | hint, Save all (0) disabled | `+` → editing |
| editing | rows; Save all (N) | Save all → checking; Cancel |
| blocked | messages on rows, first bad box focused | any edit → editing |
| warned | warning lines on rows; button "Save anyway (N)" | tap → saving; any row edit → editing (button back to "Save all") |
| saving | every button disabled | ok → saved; error → reconciling |
| saved | form guard released; toast; navigate to the timeline of the chosen day | — |
| reconciling | every button disabled; re-reads the day (§6.2) | batch ids found → saved (no Undo offered); none found → failed |
| failed | "Couldn't save. Your entries are still here; try again." (`role="alert"`), shown only after the re-read found none of the batch | editing |
| discard | dirty + Cancel or in-app leave: "Discard these entries?" [Discard] [Keep editing] | Home / stay |

Dirty = the parent has typed or chosen something on at least one row (decision 266); an added but untouched row is not dirty. N in "Save all (N)" is the number of **entries** that
will be saved: a joined breast feed counts once (the rail shows why).

## 4. Time handling [F-06, D-10, D-11]

### 4.1 Day and zone

- `zone = ctx.zone()` is read when the screen mounts; `homeZone` from settings.
- `day: LocalDay` = `localDay(now, zone)` for Today, `previousDay(...)` for
  Yesterday. It is stored as a date, so if midnight passes while the screen is open
  the chosen date does not move (only the chip that is pressed may change label).
- All typed wall times are read in `zone` (data-model §3.1 rule 4, the same as every
  other new entry and ADR 0043). The repository stamps `startZone`/`endZone` with
  `deps.zone()` at the write.
- Home zone (D-11) is used only for display and for the day the timeline shows after
  saving. When `needsLocalTime(now, zone, homeZone)`, the note in §3.1 shows. A row
  near midnight may then land on the next or previous **home** day; that is the D-11
  rule, not an error.
- Zone change while the screen is open: at Save, if `ctx.zone() !== zone`, the save
  stops once with "Your phone's time zone changed. Check the times, then save
  again.", `zone` takes the new value and every row is re-resolved from its stored
  wall time (§4.3). Rare (travel), but it keeps the stored zone equal to the zone
  the times were read in (D-10).

### 4.2 Row time box (`row-time-box.ts`)

Contract, a subset of `TimeField`:

```ts
interface RowTimeBox {
  el: HTMLInputElement;            // type="text", inputmode="numeric", pattern="[0-9:]*", autocomplete="off"
  toggle: HTMLButtonElement;       // AM|PM, aria-pressed, ≥ 44 px
  wall(): Wall | null;             // the committed wall time, null = empty
  ampm(): 'AM' | 'PM';             // the toggle as shown
  ampmExplicit(): boolean;         // true once the parent tapped the toggle (or typed a 24-hour form)
  invalid(): boolean;              // text present but unreadable
  focusInvalid(): boolean;         // shows "Type a time like 7:45", focuses, returns true when invalid
  showError(message: string): void;
  setWall(w: Wall | null): void;   // prefill (breast start from the previous end); sets the toggle
}
type Wall = { hour: number; minute: number };   // 0–23, 0–59: canonical after commit
```

- Commits on `change`, blur and Enter only (ADR 0043 amendment 1); `input` events
  never change the row. An empty or unreadable box on commit keeps the previous wall
  time and shows the error. Tapping the toggle flips AM/PM, marks it explicit and
  re-resolves the row at once (a tap is a commit).
- Accepted text: ADR 0043 digit forms (`7`, `745`, `610`, `1230`, `7:45`, `19:45`).
  The **a/p suffix is gone**: `6:10p` is unreadable. The iOS number pad has no colon,
  so the digits alone are the main path. Parsed by `parseRowTime` in the view model
  through `parseTyped` (ADR 0043 parsing itself is unchanged).
- AM/PM comes from the toggle for hours 1–12. A 24-hour form (hour 0, or 13–23, e.g.
  `1945`, `0030`) is unambiguous: it sets the toggle (PM for 12–23 forms, AM for 0–11)
  and marks it explicit. `12` with AM is 0:xx (midnight), `12` with PM is 12:xx (noon).
- Toggle default (until tapped, "auto"):
  - First row, Start, Day = Today: the current half of the day in `zone` (AM before
    noon, PM from noon). Day = Yesterday: PM.
  - Any later Start: the toggle of the previously added row's Start (its last shown
    value), so a run of entries in one half of the day needs no toggle tap.
  - An **auto** Start toggle on Today flips once at commit when the chosen half would be
    more than 5 min in the future (at 9 AM, `7:45` with PM becomes AM). An explicit
    toggle is never flipped: it produces `start/future` instead.
  - End toggle: defaults to the Start's, and while auto it follows the first-match
    rule below.
- After commit the box shows the digits as `h:mm` (`6:10`) and the toggle shows AM or
  PM, so the half of day is always visible.

### 4.3 Resolving times (pure, `catch-up-vm.ts`)

```ts
/** Digits only. `ampm` is set (and explicit) only for a 24-hour form (hour 0 or 13–23). */
export function parseRowTime(text: string): { typed: TypedTime; ampm: 'AM' | 'PM' | null } | null;
/** Wall time from digits + toggle: 12 AM → 0, 12 PM → 12, 1–11 PM → +12. */
export function wallFrom(typed: TypedTime, ampm: 'AM' | 'PM'): Wall;
/** Start on the chosen day with the toggle. `explicit` false → may flip once when the
 *  result is > 5 min in the future (Today only). Returns the wall time and the toggle used. */
export function commitStart(text: string, toggle: Toggle, day: LocalDay, now: UtcMs, zone: IanaZone): { wall: Wall; ampm: 'AM' | 'PM' } | null;
/** End: `explicit` → only the toggle's AM/PM candidate; auto → both AM and PM. In both cases
 *  candidates are the chosen day and the next day, and the first instant after `start` wins. */
export function commitEnd(text: string, toggle: Toggle, start: UtcMs, day: LocalDay, zone: IanaZone): { wall: Wall; ampm: 'AM' | 'PM' } | null;
type Toggle = { ampm: 'AM' | 'PM'; explicit: boolean };
export function startAt(w: Wall, day: LocalDay, zone: IanaZone): UtcMs;            // fromLocal
export function endAt(w: Wall, start: UtcMs, day: LocalDay, zone: IanaZone): { at: UtcMs; nextDay: boolean } | 'same-as-start';
```

- `endAt`: `fromLocal(day, w)`; if that is `<= start`, `fromLocal(day + 1, w)` and
  `nextDay = true`. If the end's wall time equals the start's wall time →
  `'same-as-start'` (blocked, §5).
- Toggle interaction (auto end): "Sleep 730 PM to 610" with the end toggle untouched =
  6:10 AM the next day (the end toggle then shows AM, still auto); "Breast 610 PM to
  625" = 6:25 PM the same day. If the parent taps the end toggle, only that half is
  tried: "730 PM to 610 PM" = 6:10 PM the next day (22 h 40 min, a `long` warning).
  A start toggle tap re-resolves an auto end.
- A start is always on the chosen day; an end is on that day or the next. A sleep
  that started before the chosen day belongs to the earlier day: for "last night",
  pick Yesterday.
- Changing Day keeps every row's wall times and re-resolves the instants.
- DST: `fromLocal` rules (data-model §3.1 rule 8). A time in a spring-forward gap
  moves forward; the box then shows the moved time (`2:30` AM → `3:30` AM). In a fall-back
  overlap the earlier instant is used; the later 1:xx cannot be typed here (Edit can
  fix it; same limit as ADR 0043). Durations are UTC subtraction, so a 9p–6a night
  on the fall-back day is 10 h and on the spring-forward day 8 h.

## 5. Checks before any write [F-22]

`checkCatchUp(rows, ctx) → { issues: RowIssue[]; warnings: RowWarning[]; plan: Plan }`,
pure. `ctx = { day, zone, now, unit, existing: Entry[] }`. `existing` comes from
`entries.listByDay` for the home days that the rows touch, read at the Save tap (it
includes running timers). It runs on every Save tap; nothing is written unless
`issues` is empty and (`warnings` is empty or already confirmed for **this exact set
of warnings**, §5.2).

```ts
type RowIssue   = { key: RowKey; field: 'start' | 'end' | 'details'; code: string };
type RowWarning = { key: RowKey; code: 'possible-duplicate' | 'long' };
type Plan = { inputs: NewEntryInput[]; rowsOf: RowKey[][] };   // rowsOf[i] = rows that make inputs[i]
```

### 5.1 Block (nothing is saved)

| Check | code | Message on the row |
| --- | --- | --- |
| start box empty | `start/required` | "Type a time." |
| start or end text unreadable | `start/unreadable`, `end/unreadable` | "Type a time like 7:45" |
| end box empty (sleep, breast) | `end/required` | "Type the end time." |
| end wall time = start wall time | `end/same-as-start` | "The end must be after the start." |
| start or end more than 5 min ahead of now | `start/future`, `end/future` | "That time is in the future." End on the next day and Day = Today: "That end is in the future. For last night, pick Yesterday." |
| interval over 24 h (only reachable through DST) | `end/too-long` | existing text |
| diaper type missing | `details/diaper-type` | "Choose wet, dirty or both." |
| bottle amount missing or out of range, milk missing | existing codes | existing texts (design 4.5) |
| sleep type missing | `details/sleep-type` | "Choose nap or night." |
| two sleep rows overlap | `start/overlaps-sleep` | "This overlaps another sleep in the list." |
| two breast rows overlap | `start/overlaps-side` | "This overlaps another breast side in the list." |
| a joined feed over `SEGMENTS_MAX` (20) sides | `details/too-many-sides` | "One feed can have up to 20 sides." |

The first blocked row is expanded and its first bad box (or chip group) focused. The
repository still validates every entry (`validateEntry`, user mode) and is the
authority; §6 maps its issues back to rows.

### 5.2 Warn (second tap saves)

| Check | Message on the row |
| --- | --- |
| diaper or bottle within ±10 min of an existing entry of the same kind, or of another row of the same kind in the list | "There's already a diaper at 6:12 PM. Save anyway?" (kind word and clock time only) |
| sleep overlapping an existing sleep, including a running sleep timer (`[start, now]`) | "This overlaps a sleep already logged." |
| breast feed (the joined group) overlapping an existing breast feed, including a running one | "This overlaps a feed already logged." |
| sleep longer than 14 h, or one breast side longer than 60 min | "That's a long time. Check the start and end." |

Why warn and not block: the app already allows overlaps (validateEntry has no
cross-entry rule; the night summary merges overlapping sleeps, #84), and the other
parent may have logged the same event. A duplicate is the likely mistake, so the
parent sees it, but a real second diaper 5 minutes later must still be possible.

After the first tap shows warnings, the button reads "Save anyway (N)". Any row
change (time, details, add, remove, day) clears the confirmation; the next tap checks
again.

The confirmation is tied to the warnings that were shown, not just to "no edit since":
`warningSig = sorted(warnings.map(w => key + ':' + code)).join('|')`, stored as
`confirmedSig` when the first tap shows them. At the "Save anyway" tap the check runs
again, `existing` is re-read, and the write happens only if the new `warningSig` equals
`confirmedSig`. If it differs (another tab or the other parent's sync added or changed
an entry, so a warning appeared, vanished or moved), the new warnings are shown, the
`confirmedSig` is replaced, and the parent must tap once more. A new warning is never
saved on the strength of an older tap.

### 5.3 Breast grouping (`groupBreast`, pure)

1. Take the breast rows that have a valid start and end and no issue; sort by start.
2. Walk them in order. A row **joins** the current group when
   `row.start >= prev.end` and `row.start - prev.end <= FEED_JOIN_GAP_MS` (15 min).
   If `row.start < prev.end` it is the block `start/overlaps-side`. Otherwise it
   starts a new group.
3. Each group becomes one feed input: `details = { method: 'breast', segments }`
   with one segment per row `{ side, start, end }` in order; zones omitted (the
   repository fills `deps.zone()`); no `start`/`end` on the input (the repository
   mirrors them from the segments, design 2.4.1 rule 6).
4. Same side twice in a row is allowed (invariant 2). Other kinds between two sides
   (a diaper change while burping) do not split a feed.

What the parent sees: joined rows share a left rail; every joined row after the
first says "· same feed"; N counts the feed once. To split a feed, move a time so the
gap is over 15 min; to join, close the gap. There is no separate toggle in round 1
(ADR 0044 option 2c).

## 6. Bulk save [F-22, D-03, D-05, D-10, N-07]

### 6.1 Repository API (`src/repo/entries.ts`)

```ts
export interface BatchResult {
  entries: Entry[];          // in input order
  undo: UndoToken;           // undo.batch lists every id
}
export interface UndoToken {
  id: Uuid;
  before: Entry | null;      // null = the action was a create
  batch?: readonly Uuid[];   // NEW, optional: set only by createBatch; id = batch[0], before = null
}
interface EntryRepository {
  /** Creates every input in one rw transaction, or none (F-22). */
  createBatch(
    inputs: readonly NewEntryInput[],
    opts: { expectedZone: IanaZone; ids?: readonly Uuid[] },
  ): Promise<BatchResult>;
  /** Mints n UUIDv4 with deps.uuid(); the screen calls it once per Save attempt. */
  newBatchIds(n: number): Uuid[];
}
```

Rules:

0. Ids: `opts.ids` (length must equal `inputs.length`, each UUIDv4, all distinct, else
   `batch/ids`, listed with `batch/count` among the createBatch refusals) or, when absent, minted with `deps.uuid()` **before** the transaction.
   The screen mints them with `newBatchIds` and keeps them with the draft, so after an
   error it can look for them (§6.2) and a retry reuses the same ids.
1. `t = deps.now()` and `z = deps.zone()` are read once; every entry gets
   `createdAt = updatedAt = t`, `startZone`/`endZone` (and segment zones) `= z`.
   **If `z !== opts.expectedZone` the call throws `ConflictError('zone-changed')`
   before any write.** The screen passes the zone its times were read in (§4.1), so
   the stored zone can never differ from the zone of the typed wall times even if the
   phone changes zone between the screen's own check and the write (D-10).
2. In one `tx(...)` (entries, places, sharedSettings):
   - `inputs.length` in `1..BATCH_MAX` else `ValidationError [{ field: 'batch', code: 'count' }]`.
   - **No input defaults its time to now.** Every input must carry its own time: a
     non-breast input without `start` is refused as `batch[i].start / required`
     (`create` fills a missing start with `now`; `createBatch` never does). Breast
     inputs take their start from the segments (closed, each with start and end).
   - Allowed kinds in round 1: `diaper`, `feed` (bottle or breast), `sleep`; anything
     else → `batch[i].kind / not-in-batch` (medicine and temperature need the care
     guard of `create`; solids is added with its chip later).
   - No input may be running: an interval kind needs an `end` (sleep) or closed
     segments (breast) → `batch[i].end / required`.
   - Location: when an input has no `location`, `resolveDefaultLocation(db)` is read
     **once** in the transaction (temporary default or Home, F-16/F-19).
   - Each entry is built by the same helper as `create` (`fresh()` with the pre-minted id,
     `createdBy = deps.deviceId`, `rev = null`, `deleted = 0`, `schemaVersion`,
     comment normalised; `running = 0`; breast segments completed and mirrored).
     The sw-engineer extracts that helper from `create` so both paths are identical.
     A batch never sets `doseHistoryConfirmed` (medicine is not allowed in a batch):
     the field is absent/false on every record and `slot.beforeDoseConfirmed = false`.
   - Every entry is validated (`validateEntry`, user mode). Issues of all inputs are
     collected with the field prefixed `batch[i].` (e.g. `batch[2].details.type`);
     if any, one `ValidationError` is thrown before the first `add`.
   - Then each record is written with `db.entries.add({ ...entry, dirty: 1, localSeq: 1 })`,
     awaited in order. A repeated id or any storage error throws and **Dexie aborts
     the whole transaction**: no record of the batch is stored.
3. The undo slot is set **after the transaction resolves** (not inside it), so an
   aborted commit never leaves a slot that names unsaved records:
   `slot = { token, afterSeq: 1, beforeDoseConfirmed: false }`; every record of a
   batch is a create, so each one's expected `localSeq` is 1. The token's `batch` is a
   **private frozen copy** (`Object.freeze([...ids])`) made here; the slot keeps that
   copy, and `BatchResult.undo.batch` handed to the caller is a second frozen copy.
   `undoLast` reads the ids only from the slot's copy, never from the `token` it was
   called with (the token is used only for the identity check `token === slot.token`).
   Code or UI that mutates, replaces or re-orders the array it holds cannot change what
   Undo deletes.

   Ordering choice (security finding 4): set the slot after commit, not as the last
   step inside the transaction. Inside, a commit failure after the callback ends (the
   #75 timeout kind) would leave a slot naming ids that may not exist, and rolling the
   slot back would also lose the Undo of a save that did commit. After commit the slot
   is set in the continuation of the awaited transaction with no other `await` between
   them. The assumption, stated for the sw-engineer (tested by F-22.22, .23 and .54: the
   slot is set only once `createBatch` has resolved, and is unchanged when it rejects): the slot is
   per tab (in memory), the screen has a busy guard, and the catch-up route has no quick-log
   buttons, so no other write in this tab can run between the commit and the slot. If
   `createBatch` rejects, the slot is untouched (the previous slot stays).
4. Error messages carry field, code and ids only (P-09, design 4.6).

### 6.2 Flow of a catch-up save

```
Save all tap (busy guard: one save at a time)
 ├ any row box invalid? → focusInvalid() on the first, stop             [ADR 0043]
 ├ ctx.zone() changed since mount? → message, re-resolve, stop           [D-10]
 ├ existing = listByDay(d, homeZone) for each home day the rows touch    (read only)
 ├ { issues, warnings, plan } = checkCatchUp(rows, { day, zone, now, unit, existing })
 ├ issues → show on rows, expand + focus first, stop
 ├ warnings and warningSig ≠ confirmedSig → show, confirmedSig = warningSig,
 │    button "Save anyway (N)", stop                                    [§5.2]
 ├ ids = draft.ids ?? (draft.ids = ctx.entries.newBatchIds(plan.inputs.length))
 ├ r = await ctx.entries.createBatch(plan.inputs, { expectedZone: zone, ids })
 │    tx: count/kinds/start → default location → build + validate all → add × N → commit
 │    after commit: slot = batch token (private frozen id copy)
 ├ frame.release()                                           (form guard off)
 ├ offerUndo(ctx, r, { parts: ['4 entries logged'] })       (8 s, Undo; no Edit)
 └ nav.go({ name: 'timeline', day: dayKeyOf(first start, homeZone) })
on ValidationError → map batch[i] issues to plan.rowsOf[i] rows; show; stay (draft.ids dropped:
                     the rows changed, so the next attempt mints new ids)
on ConflictError('zone-changed') → the zone message of §4.1; re-resolve; stay (ids dropped)
on any other error → reconcile (below)

reconcile (state "reconciling"):
 ├ found = (await listByDay(d, homeZone) for each home day of the rows) ∩ ids
 │    — the ids were minted before the transaction, so they identify the batch
 ├ read itself fails → treat as unknown: show "Couldn't confirm the save. Check the
 │    timeline before trying again." with [Open timeline] and [Back]; no "Try again"
 ├ any id found → the transaction committed although the call failed (e.g. the #75
 │    Android db timeout). Atomic, so any id means all. Treat as saved: release the
 │    guard, toast "N entries logged" **without Undo** (the slot was not set), go to the
 │    timeline.
 └ none found → "Couldn't save. Your entries are still here; try again."; stay,
      keep draft.ids. A retry reuses the same ids, so even a commit that lands late
      cannot store the rows twice: the second `add` hits a repeated id and the whole
      transaction aborts (and the next reconcile finds them and treats them as saved).
```

Toast text: "1 entry logged" / "N entries logged". No Edit action (it would have to
pick one entry); each entry is editable from the timeline.

### 6.3 No schema change [N-07]

Nothing new is stored. The batch exists only in the in-memory undo slot. Stored
records are ordinary entries: export, import, CSV, the timeline, totals and Phase 2
sync see no difference. `SCHEMA_VERSION` and the migrations are unchanged.

## 7. One Undo [F-22, N-09, D-05, ADR 0028]

`undoLast(token)` with `token.batch` set, in one rw transaction:

1. Slot empty → `null`. `token !== slot.token` → `ConflictError('undo-stale')`, slot kept.
   The ids to undo are `slot.token.batch`, the private frozen copy made by
   `createBatch` (§6.1 rule 3); `token.batch` as held by the caller is never read, so a
   changed array in the UI cannot widen or narrow what is undone. The undo of a batch
   skips `refuseSecondTimer` (it only guards a restored record with `running = 1`;
   every batch entry is a closed create with `running = 0` and the undo writes
   `deleted = 1`, so no entry can become a second running timer, and a running timer
   of the same kind does not block the undo) and never touches `doseHistoryConfirmed`.
2. Read every id of the batch. If any record is missing or its `localSeq` is not its
   `afterSeq` (1) → slot emptied, `ConflictError('undo-changed')`. **Nothing is
   undone**: undo is all or nothing like the save.
3. Each record → `{ ...entry, deleted: 1, updatedAt: now }`, `dirty = 1`,
   `localSeq + 1`, `rev` kept. Soft deletes only (D-05).
4. Slot emptied (no redo). Returns the first entry's write result.

Other rules:

- Any later write (a quick log, an edit of one of the batch's entries, a delete from
  the timeline) replaces the slot, so the batch toast's Undo is refused as
  `undo-stale`. An edit in another tab or an import (which calls `forgetUndo()`)
  makes it `undo-changed` or `null`.
- `joinUndo` never joins a batch token: `commit()`'s join test adds
  `join.batch === undefined`. Without this, an update of `batch[0]` passing the batch
  token would keep it and the slot would lose the other ids.
- Texts: success "Undone."; `undo-changed` for a batch: "One of these entries was
  changed since, so Undo was not applied." (`UNDO_BATCH_CHANGED_TEXT`); the others
  as timeline §4.2. `undoFailureText(err, { batch: true })` picks it.
- Phase 2: the sync pull calls `forgetUndo()` (ADR 0028), which also clears a batch.
  Records that were never pushed are pushed as tombstones; that is the normal path
  for an undone create.

## 8. Running timers and interruptions

- Catch-up rows never create a running entry; every interval row has an end.
- A running sleep or feed timer is untouched by the save and by its Undo. It counts
  as an existing entry for the overlap warnings (`[start, now]`).
- The parent may stop or start a timer from another tab; the save does not depend on
  it.
- App closed (iOS kills the PWA, a reload, the phone restarts) while rows are on the
  screen: the draft is lost. Accepted for round 1: the list is typed in a minute or
  two, and storing a draft would need a new local store and its own privacy and
  migration review. In-app leaving is covered by the form guard and the discard bar;
  an app update never applies while the form is dirty (pwa-shell §10).
- Closed during the write: the transaction either committed (all rows saved, the
  undo slot is lost with the app, as for every write) or not (nothing saved).

## 9. Security and privacy notes [P-01, P-09]

- No network call; no new dependency. Same CSP.
- All row text is set with `textContent`; user text is never put in messages or logs
  (only kind words, clock times, field and code).
- `BATCH_MAX` bounds the work of one transaction (a typo guard and a size guard, N-10).
- Nothing is persisted outside the entries table; no draft in localStorage.

## 10. Test list

Unit tests (Vitest, `TZ=UTC` and `TZ=Asia/Kolkata` per data-model §3.1 rule 9) use
`ctx` with a fixed `now`. Integration tests use Playwright with the mobile viewport.

### 10.1 View model (unit, `tests/unit/catch-up-vm.test.ts`)

| ID | Case |
| --- | --- |
| F-22.01 | `parseRowTime` accepts the digit forms `7`, `610`, `745`, `1230`, `7:45`, `19:45`, `1945`, `0030`; refuses `''`, `7:60`, `24`, `6:10p`, `6 pm`, `6am`, `6:10x`, `abc` (the a/p suffix is not parsed) |
| F-22.02 | Start resolves on the chosen day in the phone zone with the toggle: Today at 9 PM, `745` + PM → 7:45 PM; Today at 9 AM, auto toggle starts AM; Yesterday, `745` + PM → 7:45 PM, explicit AM → 7:45 AM; box text `7:45`, toggle shows the half |
| F-22.03 | End is the first match after the start while the end toggle is auto: sleep `730` PM to `610` → 6:10 AM next day, `nextDay` true, end toggle shows AM; breast `610` PM to `625` → 6:25 PM same day |
| F-22.04 | End wall time equal to start → `end/same-as-start` |
| F-22.05 | Start or end more than 5 min ahead → `future`; Today, sleep `9p` to `6a` ending tomorrow → `end/future` with the "pick Yesterday" text |
| F-22.06 | Empty start → `start/required`; unreadable → `start/unreadable`; sleep or breast without end → `end/required` |
| F-22.07 | Missing details block: diaper type, bottle amount (missing, 0.4 oz, 33 oz), milk, sleep type |
| F-22.08 | Rows sort by start, then kind, then add order; a row without a valid start stays last; sorting changes only on commit |
| F-22.09 | Breast grouping: gap 0, 3 and 15 min join; 16 min splits; a diaper row between two sides does not split; same side twice joins |
| F-22.10 | Two breast rows overlapping → `start/overlaps-side`; no feed input is built for them |
| F-22.11 | A joined feed's input has segments in start order with each row's side, no `start`/`end`, no zones |
| F-22.12 | Two sleep rows overlapping → `start/overlaps-sleep` |
| F-22.13 | Warnings: diaper ±10 min of an existing diaper (and at 11 min none); two diaper rows at the same time; sleep overlapping an existing sleep and a running sleep timer; feed overlapping a running breast feed |
| F-22.14 | Warning `long`: sleep over 14 h; a breast side over 60 min; none at exactly 14 h / 60 min |
| F-22.15 | Save count N counts a joined feed once; label "Save all (N)", after warnings "Save anyway (N)"; any row change clears the confirmation |
| F-22.16 | Changing Today ↔ Yesterday keeps wall times and re-resolves every instant |
| F-22.17 | Night row carries rating 1–5 or `null`; nap row has `rating: null`; every input has no comment, no location, `settleMinutes: null` |
| F-22.18 | `plan.rowsOf` maps each input back to its rows; a `batch[i]` issue is shown on those rows |
| F-22.50 | AM/PM toggle edges (`wallFrom`, `commitStart`): `12:00` AM → 0:00 (midnight); `12:00` PM → 12:00 (noon); `12:30` AM → 0:30; `12:05` AM → 0:05; `12:05` PM → 12:05; `1:00` PM → 13:00; `11:59` AM → 11:59; the box text keeps `12:05` and the toggle shows the half |
| F-22.51 | Toggle defaults: first row Today at 9 AM → AM, at 3 PM → PM; Yesterday → PM; a later Start copies the previous row's Start toggle; an auto toggle flips once when the chosen half is > 5 min in the future (9 AM, `745` PM → AM); an explicit toggle never flips and gives `start/future` |
| F-22.52 | End toggle: auto follows first-match (`730` PM start, `610` → AM next day); explicit PM → `610` PM next day and a `long` warning; a start toggle tap re-resolves an auto end; end toggle default = start's |
| F-22.53 | A 24-hour form overrides the toggle and marks it explicit: `1945` with the toggle AM → 7:45 PM, toggle PM; `0030` → 12:30 AM; hour 12 with the toggle follows the toggle |
| F-22.59 | Warning confirmation: `warningSig` is order-independent; the same warnings → "Save anyway" writes; between the two taps `existing` gains an entry that adds a warning (or removes one) → no write, the new warnings are shown, a third tap is needed |

### 10.2 Repository (unit with fake-indexeddb, `tests/unit/entries-batch.test.ts`)

| ID | Case |
| --- | --- |
| F-22.20 | `createBatch` of a diaper, a bottle, a sleep and a two-side breast feed stores 4 records: UUIDv4 ids, `createdBy = deviceId`, `rev` null, `deleted` 0, `running` 0, `dirty` 1, `localSeq` 1, all zones = `deps.zone()`, `schemaVersion` current |
| F-22.21 | Location: no temporary default → Home on all; with a temporary default → that place on all (F-16, F-19) |
| F-22.22 | All or nothing, validation: input 2 invalid → `ValidationError` with field `batch[2]...`; table unchanged; undo slot unchanged |
| F-22.23 | All or nothing, write failure: `deps.uuid` returns an existing id for the 3rd entry → the add throws; table unchanged (count and contents); slot unchanged |
| F-22.24 | Refusals: empty list and 51 inputs → `batch/count`; medicine, temperature, solids → `not-in-batch`; a sleep without end or an open segment → `end/required` |
| F-22.25 | One Undo soft-deletes every entry of the batch (`deleted` 1, `dirty` 1, `localSeq` 2, `rev` kept, nothing removed); a second Undo → `null` |
| F-22.26 | Undo after any newer write → `undo-stale`, nothing deleted |
| F-22.27 | Undo after one batch entry changed underneath (localSeq moved directly in the db) → `undo-changed`, none of the batch deleted, slot emptied; after `forgetUndo()` → `null` |
| F-22.28 | `update(batch[0], patch, { joinUndo: batchToken })` gets its own token; the batch Undo is then `undo-stale` |
| F-22.29 | No schema change: `SCHEMA_VERSION` unchanged; a JSON export after a batch round-trips through import with no new field (N-07, D-09) |
| F-22.30 | Error messages and `ValidationError` text contain no comment, place name or amount (P-09) |
| F-22.54 | Private id copy: after `createBatch`, mutate or replace the array in `result.undo.batch` (cast away `readonly`; it is also frozen so a push throws) and build a token with another entry's id in `batch`; Undo with the slot's token deletes exactly the original ids and not the unrelated entry; `Object.isFrozen` on both copies |
| F-22.55 | `createBatch` refuses a diaper, a bottle and a sleep (with end) that have no `start`: `batch[i].start / required`; nothing stored; `now` is never used as a default |
| F-22.56 | `expectedZone`: equal to `deps.zone()` → stores; `deps.zone()` changed to another zone after the screen read it → `ConflictError('zone-changed')`, table and slot unchanged |
| F-22.58 | Reconcile and retry (flow in `catch-up-flow.ts` with a fake repo): (a) `createBatch` commits then rejects → the re-read finds the ids → treated as saved, no Undo, no second `createBatch`; (b) rejects without commit → none found → "try again", the retry passes the same ids and stores each row once; (c) the late commit lands after a retry → the repeated id aborts the retry and nothing is doubled; (d) the re-read itself fails → "Check the timeline", no retry button |
| F-22.60 | A batch sets no `doseHistoryConfirmed` on any record and `beforeDoseConfirmed` false; with a running sleep timer in the table, the batch Undo succeeds and the timer is unchanged; `batch/ids` refused for a wrong length, a non-UUIDv4 or a repeated id |

### 10.3 Time zones (unit)

| ID | Case |
| --- | --- |
| F-22.31 | Phone `America/Chicago`, home `America/New_York`: rows resolve in Chicago, stored `startZone` is Chicago; Yesterday `11:30p` lands on the next Eastern day; the zone note flag is true |
| F-22.32 | Fall-back (Sun 2026-11-01, New York), now = Nov 1 noon: Day Yesterday, sleep `9p` to `6a` → Oct 31 9 PM EDT to Nov 1 6 AM EST = 10 h by UTC; Day Today, `1:30a` → the earlier (EDT) instant |
| F-22.33 | Spring-forward (Sun 2027-03-14, New York), now = Mar 14 noon: Day Today, `2:30a` → 3:30 AM EDT, canonical text `3:30a`; Day Yesterday, sleep `10p` to `6a` = 7 h |
| F-22.34 | Zone changes between typing and Save: Save stops once with the zone text, rows re-resolve in the new zone, the next Save stores the new zone |

### 10.4 Integration (Playwright, mobile viewport, `tests/e2e/catch-up.spec.ts`)

| ID | Case |
| --- | --- |
| F-22.40 | Home More (⋯) → Catch up opens `#/catch-up`: Cancel, title "Catch up", Today pressed, Save all (0) disabled, nav bar hidden (**#68: nav bar visible, fixed at the bottom**) |
| F-22.41 | Yesterday; add two breast sides (`610`–`622` Left, `625`–`635` Right), a diaper Wet `640`, a bottle 4 oz formula `905`, a night sleep `730`–`610` (digits key by key with `pressSequentially`; toggles left on their defaults, PM, the sleep end auto) → rows sorted, rail on the two sides, "(next day)" on the sleep end, "Save all (4)"; save → toast "4 entries logged" with Undo; timeline shows 4 entries and the feed with two sides |
| F-22.42 | The toast's one Undo removes all four; the timeline and Home totals are as before |
| F-22.43 | Block: a diaper with no type and a box with `7:6x` → nothing saved, messages on both rows, the first is focused; fix both → saves |
| F-22.44 | Warn: an existing diaper at 6:12 PM and a row at `6:10p` → warning line and "Save anyway (N)"; second tap saves both |
| F-22.45 | `×` removes a row and N drops; Cancel with rows → "Discard these entries?"; Keep editing keeps them; Discard → Home, nothing saved |
| F-22.46 | A running sleep timer started before the catch-up stays running and unchanged after Save all and after Undo |
| F-22.67 | Home shows a direct "Catch up" button (44-72 px tall); one tap opens `#/catch-up`; no ⋯ menu (#104) |
| F-22.47 | Touch targets: `+` chips and Save all ≥ 60 px tall; time boxes, AM/PM toggles, chips, × and the More menu item ≥ 44 px (N-01) |
| F-22.48 | Browser `timezoneId: 'America/Chicago'`, home Eastern: the zone note shows; a saved row shows its local time on the timeline (D-11) |
| F-22.49 | Offline (network blocked): the screen opens and saves (P-01) |
| F-22.61 | Time box: `inputmode="numeric"`; typing `1230` and tapping the toggle flips AM/PM and re-resolves at once; a 7:30 PM sleep with end `610` shows "(next day)" and an AM end toggle; tapping the end toggle to PM shows a long-time warning |

Numbering: F-22.50 onward are the cases added after the PO and security review; the
earlier numbers are unchanged (F-22.19, .35–.39 and .57 are unused).

Count: 18 + 5 view-model (.50–.53, .59) + 11 + 5 repository (.54–.56, .60 and the flow
test .58) + 4 time-zone unit cases, 10 + 1 integration cases = **54**.

## 11. Open questions: resolved by the PO (2026-12-21)

- Q1 F-22 wording: **changed by PO approval** in `docs/requirements.md`: "Each row is
  one entry, or one side of a breast feed; side rows close together are saved as one
  feed. A row holds its kind, its details, and a time (or a start and end for sleep
  and breast feeds)."
- Q2 Join gap of 15 min for breast sides: **confirmed**.
- Q3 Time box: **number pad plus an AM/PM toggle on each row** (not a typed a/p
  suffix). Applied in §4.2 and §4.3.
- Q4 After Save all: **open that day's Timeline**. Confirmed.
- Q5 Night rows show the 1–5 put-down rating: **confirmed**.
- Q6 Draft lost on app close: **confirmed**. A **More (⋯)** button on Home with
  "Catch up" is also confirmed.

No open questions remain.
