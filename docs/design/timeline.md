# Timeline, edit, delete, undo and who logged it (#11)

- Status: proposed (architect, 2026-12-10)
- Requirements: F-07, F-09, F-11, N-09, D-11, D-05 (also D-10, F-04, F-18, P-09, N-01, N-02)
- ADR: [0028 Undo bound to its toast, stale-checked](../decisions/0028-undo-token-and-stale-check.md)
- Amended by #68 (2026-12-21): rows newest first, time on its own line above the
  title, Timeline opens at the top, nav shown on every route. See §5.3, §5.9 and
  [shell-layout-and-polish.md](shell-layout-and-polish.md); ADR
  [0045](../decisions/0045-fixed-bottom-nav-and-newest-first-timeline.md).
- Builds on, by reference (not restated): data-model-and-storage.md §2 (createdBy,
  `parentName:<uuid>`), §4.2 (`listByDay`), §6.2 (repository and undo rules),
  §6.5 (write flow); entry-logging-ui.md §4.8 (edit mode), §5.2 (toasts), §6.5–6.6
  (running screens, ADR 0026 write queue), §11 (#11 hooks); solids.md §6.7, §7.2;
  export-import.md §5 (forgetUndo hook); wireframes.md "Timeline".

## 1. Decisions at a glance

| # | Decision | Req |
| --- | --- | --- |
| 1 | The day list comes from a new read `listTimelineDay` that returns readable entries **and** damaged records; `listByDay` stays as is for Home totals | F-11, D-05, P-09 |
| 2 | Damaged records are rows "Can't be read" at the top of the day, under every filter; tap expands inline Delete and (when a stop would validate) Stop. No new route | D-05, P-09 |
| 3 | Undo is offered only in the toast after a write; the toast holds the `UndoToken` of that write; `undoLast(token)` refuses when a newer write or another change happened (ADR 0028) | N-09 |
| 4 | A two-call edit (sleep details then common fields) and the post-stop rating ask **join** the first write's undo, so one Undo reverts the whole action (ADR 0028) | N-09, F-07 |
| 5 | Finished entries delete at once with the 8 s Undo; a running timer asks "Delete this running timer?" first. One switch, `CONFIRM_DELETE: 'running' \| 'all' \| 'none'` (default `'running'`), in `ui/view/undo-vm.ts`, decides it (ADR 0028). A damaged-record Delete or Stop has no Undo (§4.1) | F-07, N-09, N-03 |
| 6 | A successful import empties the undo slot through a hook in the backup repository | N-09, D-05 |
| 7 | F-09: every row shows the parent; no name set → "This phone" (own deviceId) or "Other phone"; Settings gets one field "This phone's name" | F-09 |
| 8 | Day label uses the home zone's generic name ("ET"); a clock face that occurs twice on a fall-back day gets its abbreviation (EDT/EST) | D-11, D-10 |
| 9 | Filter chips: All, Feeds (feeds **and solids**, solids.md §7.2), Sleep, Diapers, Other. Other is hidden while no Phase 1 kind maps to it (Q1) | F-11, F-18 |
| 10 | Breast-segment editing is not in #11 (Q2); it came with #57 (ADR 0054, `outings-and-growth.md` §8) | F-07 |

## 2. Module and file plan

```
src/repo/entries.ts          + listTimelineDay, undoLast(token), forgetUndo, opts.joinUndo; latestBottle fix (repo, Dexie)
src/repo/settings.ts         setParentName(deviceId, name | null)                              (repo)
src/domain/validate.ts       validateSharedSetting accepts null for parentName:* (§3.4)
README.md                    backup warning also names the parent name (§3.4)
src/repo/backup.ts           createBackupRepository(..., { onImported }) → entries.forgetUndo  (repo)
src/ui/view/timeline-vm.ts   NEW pure: buildTimelineVm, rowVm, damagedRowVm, parentLabel,
                             dayTitle, homeZoneLabel, clockLabel, filterRows, canStopDamaged    (no DOM, no Dexie)
src/ui/view/undo-vm.ts       NEW pure: undoFailureText(err), UNDO_* texts                       (no DOM)
src/ui/undo.ts               NEW: offerUndo(ctx, result, toast) – shows the toast, runs undoLast
src/ui/screens/timeline.ts   NEW screen; replaces placeholder for route 'timeline'
src/ui/components/toast.ts   + optional Undo button, UNDO_TOAST_MS, pause while focused
src/ui/context.ts            ToastInput.undo; nav.previous()
src/ui/screens/log-edit.ts, log-solids.ts (edit), log-*-run.ts / running-writes.ts
                             + Delete button; Undo in the save/stop/switch/delete toasts
src/ui/screens/settings.ts   + "This phone's name" field
```

The view model is the only place that turns records into text. The screen
renders `TimelineVm` with `h()` (text nodes only) and wires taps. The repository
knows nothing about rows. Undo state lives only in the entry repository instance
(one per tab, in memory) [N-09, Q12 of the data model].

## 3. Repository additions [F-11, N-09, D-05]

### 3.1 Signatures

```ts
interface DamagedRecord {
  id: IDBValidKey;          // primary key as stored; shown nowhere; passed to softDelete/stopTimer
  raw: Readonly<Record<string, unknown>>;   // synced fields as stored, never trusted
  usableStart: UtcMs | null;                // safe integer inside io/time-bounds, else null
}
interface TimelineDayData { entries: Entry[]; damaged: DamagedRecord[]; moreDamaged: boolean }  // §3.2 C cap

interface EntryRepository {                 // additions and changes only
  listTimelineDay(day: DayKey, homeZone: IanaZone): Promise<TimelineDayData>;     // F-11, D-11, D-05
  undoLast(token: UndoToken): Promise<WriteResult | null>;                        // N-09; token REQUIRED
  forgetUndo(): void;                                                             // N-09 (import hook)
  update(id, patch, opts?: { ifStart?: UtcMs; joinUndo?: UndoToken }): Promise<WriteResult>;
  updateSleepDetails(id, part, opts?: { joinUndo?: UndoToken }): Promise<WriteResult>;
}
// errors: ConflictError reasons 'undo-stale' | 'undo-changed' | 'timer-running'
```

`UndoToken` keeps its public shape `{ id, before }`. The repository holds a
private slot `{ token, afterSeq }`: `token` is the very object returned in the
last `WriteResult`, `afterSeq` the record's `localSeq` after that write. The slot
is set inside the same write transaction as the write itself. The UI must always
pass the token (`offerUndo` does); the tokenless form exists only in the
data-model §6.2 unit tests and is not part of the UI-facing API.

### 3.2 listTimelineDay

```
b = dayBounds(day, homeZone)
A = where('start').between(b.start − MAX_INTERVAL_MS, b.end, incl, excl)   // existing index
B = where('running').equals(1)                                            // existing index
for r in (A ∪ B by id), r.deleted !== 1:            // only deleted === 1 is a tombstone
  if validateEntry(toEntry(r), import mode) is clean:
       if overlapsDay(r, b, now) → entries                                 // = listByDay rule
  else → damaged when: usableStart in [b.start, b.end)
                       or (r.running === 1 and day is today in homeZone)
if day is today: damaged += records with no usable start (C below)
entries sorted (start, createdAt, id) as listByDay; damaged sorted (usableStart ?? +∞, id as string)
```

C, records with no usable start, without a table scan on normal days:
`where('start').above(Infinity)` (strings, dates, arrays sort after numbers),
plus `where('start').below(MIN_UTC)` and `.above(MAX_UTC)` (io/time-bounds);
then `entries.count()` is compared with the count of indexed starts; only if they
differ (a record with a missing, `null`, `NaN` or object start is not in the
index) does it run one `entries.filter(...)` scan. **Cap (chosen over caching):**
the whole damaged list is capped at `DAMAGED_CAP = 20` records, and the scan stops
at the cap; then `moreDamaged = true` and the screen adds the line "and more
that can't be read" under the group. Delete the shown ones and the next ones
appear. A damaged record therefore
always appears somewhere: on its start day, on today while it says running, or on
today when it has no usable start. Nothing stored is hidden [§11 hook, D-05].

### 3.3 Undo rules (refines data-model §6.2, ADR 0028)

- Every write that returns a `WriteResult` sets the slot to `{ that token, new
  localSeq }`. A no-op write (`softDelete` of a tombstone, `restore` of a live
  entry, `updateSleepDetails` with no change) leaves the slot unchanged.
- `joinUndo: t` on `update`/`updateSleepDetails`: if the slot's token is `t`, has
  the same id, and the stored `localSeq === afterSeq`, the write keeps the slot's
  token (same object, same `before`) and only moves `afterSeq`. Otherwise the
  write is a normal write with its own token.
- `undoLast(token?)` in one rw transaction:
  1. slot empty → `null`.
  2. `token` given and `token !== slot.token` → `ConflictError('undo-stale')`; slot kept.
  3. stored record missing, or `localSeq !== afterSeq` → `ConflictError('undo-changed')`; slot emptied.
  4. `before === null` (create) → soft delete.
  5. `before.deleted === 0` and stored `deleted === 1` (a delete) → restore rules.
  6. otherwise write `before` back: `{ ...before, rev: stored.rev, updatedAt: now }`,
     `dirty = 1`, `localSeq + 1`, validated in import mode (structure only).
  7. If the result is a running timer and another valid running entry of that
     kind exists → `ConflictError('timer-running')`; slot kept.
  8. success → slot emptied (no redo); returns the write result.
- `forgetUndo()` empties the slot. Closing the app loses it (in memory).
- Undo on another tab cannot see this tab's slot; another tab's write to the same
  entry bumps `localSeq`, so step 3 refuses (no blind overwrite).
- A batch token (`token.batch`, from `createBatch`, F-22) undoes all its creates or
  none, and `joinUndo` never joins it: docs/design/catch-up.md §7, ADR 0044.

### 3.4 Small fixes carried by #11

- `stopTimer` and `switchSide` guard `isRec(rec.details)` before reading
  `.method` (a damaged running record must give `ConflictError` or
  `ValidationError`, not a `TypeError`).
- `setParentName(deviceId, null)` deletes the name (stored as `value: null`, a
  normal synced write; never a hard delete). It skips `cleanPlaceName` for null.
- `validateSharedSetting` (src/domain/validate.ts, `checkName`) accepts `null`
  for `parentName:*` keys, as it already does for `tempLocation`. Without this
  every export lists the cleared record as unreadable and an import brings the
  old name back [D-05, D-09]. Test F-09.10.
- `latestBottle` (src/repo/entries.ts) guards `isRec(details)`: a damaged feed
  with null details is skipped, no `TypeError`. Test F-07.19.
- README: the backup warning also says that a parent name set on the phone is
  written into the JSON and CSV backups (export-csv.ts), so backups are personal
  data and never go into the repo [D-09, P-01].

## 4. Undo in the UI [N-09]

### 4.1 Where Undo appears

One toast (the existing global `role="status"` toast) gets an **Undo** button
next to the existing action. Lifetime `UNDO_TOAST_MS = 8000` (plain toasts keep
6 s); the timer pauses while focus is inside the toast (VoiceOver). Tapping Undo
hides the toast first (no double tap).

| Action | Screen | Toast | After Undo |
| --- | --- | --- | --- |
| Create (quick diaper, repeat bottle, bottle form, past feed/sleep, solids) | any | existing "… logged · 9:41 PM" [Edit] [Undo] | entry soft-deleted |
| Edit saved | edit screens | "Diaper updated" [Undo] | previous fields back (one Undo for the whole save, §3.3 join) |
| Delete | edit, running | "Diaper deleted" [Undo]; a running timer first asks "Delete this running timer?" (`CONFIRM_DELETE`, ADR 0028) | restored |
| Delete or Stop of a damaged record | timeline row | "Entry deleted" / "Timer stopped", **no Undo** | none (Undo would be refused, §3.3 step 6 validates `before`; see §5.5) |
| Stop (Home card or running screen) | Home, running | existing "… stopped" [Edit] [Undo] | timer runs again; the decision-100 rating ask joins this token, so it is undone too |
| Switch side (Home card or running screen) | Home, running | "Switched to Right" [Undo] | previous side open again, new segment gone |
| Timer start | — | none (goes to the running screen) | use Delete there |

Running-screen autosaves (rating, settle, comment, location, Started Change)
show no Undo toast; they replace the slot, so an older toast's Undo is then
refused as `undo-stale` (correct: it is no longer the last action). Settings
Undo (ADR 0022) is separate and untouched.

### 4.2 Texts (pattern of `UNDO_REFUSED_TEXT`)

| Result | Text (toast, no action) |
| --- | --- |
| success | "Undone." |
| `null` | "There's nothing to undo." |
| `undo-stale` | "Something else was saved since, so Undo was not applied." |
| `undo-changed` | "This entry was changed since, so Undo was not applied." |
| `timer-running` | "Another sleep timer is running, so Undo was not applied." (feed: "feed") |
| other error | "Undo didn't work. Try again." |

App text only; no field value is ever put in these messages (P-09).

### 4.3 Flow (undo of a delete from the timeline)

```
row tap → #/log/diaper/<id> → Delete
  ├ r = entries.softDelete(id)                       slot = {r.undo, seq n+1}
  ├ offerUndo(ctx, r, { parts: ['Diaper deleted'] }) toast 8 s
  └ nav.go(previous() ?? home)                       timeline liveQuery drops the row
Undo tap → entries.undoLast(r.undo)
  ├ tx: slot.token === r.undo, stored.localSeq === n+1, before.deleted = 0 → restore
  ├ localSeq n+2, dirty = 1, updatedAt = now, slot = empty
  └ toast "Undone." ; liveQuery shows the row again
```

### 4.4 Import clears the slot [N-09, D-05, export-import §5]

`createBackupRepository(db, deps, { onImported: () => entries.forgetUndo() })`.
`onImported` runs after the import transaction commits, whatever screen is
mounted, even when 0 records changed. A refused or failed import keeps the slot
(nothing was written). Test N-09.14/N-09.15.

## 5. Timeline screen [F-11, D-11, F-09]

### 5.1 Route and day navigation

- `#/timeline` = today in the home zone; `#/timeline/YYYY-MM-DD` = that day
  (router exists). A day after today is replaced by today.
- Header: `‹` `Today | Yesterday | Mon, Jan 13` `›` and the label "ET" (§5.4).
  `›` is disabled on today. Each arrow is `addDays(day, ±1)` and a route change
  (Back works).
- Days are home-zone days, half-open `[start, end)` via `dayBounds` (23 h and
  25 h days included). On a plain `#/timeline` the ticker moves the view to the
  new day at home midnight.

### 5.2 Filters

Chips All (default), Feeds (`feed` + `solids`), Sleep, Diapers, Other (Phase 3
kinds; hidden until one exists, Q1). Filter is screen state, kept across day
changes in one visit, not in the URL. Damaged rows show under every filter.
Empty result: "Nothing logged on this day." / with a filter: "No feeds on this
day." (aria-live polite).

Chips Meds, Temp, Outings and Growth (in this order, after Diapers) show only on a day
that has the kind, or while chosen (outings-and-growth.md §7.1).

### 5.3 Rows (newest first; damaged group first)

**#68 amendment.** Rows are sorted by start, createdAt, id **descending** (newest
at the top, today and past days); the repository still returns ascending and the
view model reverses once (`byOrder`). Layout is stacked: the time or range is its
own muted line (`.row-time`), then the title, the grey details line and the
optional comment line, all at the full row width (no left time column). Row
text is unchanged. Details: shell-layout-and-polish.md §5.

Rows show `time` over `title`, then a grey details line, then an optional comment
line.

| Kind | Title | Details (joined " · ", omitted when empty) |
| --- | --- | --- |
| Diaper | "Wet diaper" / "Dirty diaper" / "Wet + dirty diaper" (DIAPER_LABEL) | location, parent, local time |
| Bottle | "Bottle · 4 oz formula" (`volumeText`, stored unit until #9) | location, parent, local time |
| Breast feed | "Breast feed · L 12m · R 8m" | location, parent, local time |
| Breast running | "Breast feed · running · Right" | "23m so far", … |
| Sleep | "Nap · 1h 35m" / "Night sleep · 9h 10m" | "Put-down 4/5", "Settled in 10 min", location, parent, local time |
| Sleep running | "Night sleep · running" | "1h 12m so far", rating, … |
| Solids | solids.md §7.2 (`solidsSummary`) | §7.2 parts, then location, parent, local time |
| Growth | "Growth · 12 lb 8 oz · 23.5 in", only what was measured, in the Settings unit | location, parent, local time |
| Outing | "Walk · 45m" / "Outing · 1h 5m" | location, parent, local time |
| Outing running | "Walk · running" | "45m so far", then as above |
| Damaged | "Can't be read" | known kind word ("Sleep") if `kind` is a known kind; nothing else from the record except §5.5 |

- Location is shown when `placeId !== 'home'` (Home is the default and would be
  noise); the name is a `<bdi>` text node.
- Time line (was "time column"): a point shows its start; an interval "9:00 PM – 6:00 AM"; a start
  or end on another home day is prefixed with the short date ("Jan 14 9:00 PM").
  Duration is the whole entry, not clipped to the day (stats clip, the timeline
  does not).
- Local time [D-11, D-10]: per endpoint, when `needsLocalTime(t, zone, homeZone)`,
  add "(10:00 PM CST)" using `formatClock` + `zoneAbbrev` in that endpoint's zone.
- Running rows tick each minute with `ctx.ticker`; elapsed is from UTC
  (`effectiveEnd`), correct across zone changes (TZ-02).
- Tap: readable row → `#/log/<kind>/<id>` (edit form, or the running screen when
  running; `editBlock` decides as today). Damaged row → expands in place (§5.5).

### 5.4 Zone labels

- `homeZoneLabel(zone, at)`: `Intl` `timeZoneName: 'shortGeneric'` ("ET", "PT");
  fallback `zoneAbbrev(at, zone)`.
- `clockLabel(t, homeZone, dayBounds)`: `formatClock`; adds " EDT"/" EST" when
  the same clock face occurs twice that day (the home offset at `t` differs from
  the offset one change-length earlier or later and that wall time maps to two
  instants). Only on fall-back days. Spring-forward days need nothing.

### 5.5 Damaged rows [§11 hook, D-05, P-09]

- Shown with a warning style and "Can't be read". Time line: `usableStart`
  through `clockLabel`, else "—".
- Details may include, each only if it is a string and passes no further parsing:
  `comment`, `location.name`; each is one text node inside its own `<bdi>`,
  CSS-clamped to one line. Any non-string value shows nothing. No raw field goes
  into an attribute, `innerHTML`, a URL, an aria-label or an error message.
- Tap toggles (`aria-expanded`) an action strip: **Delete** (always; the
  primary key is passed back as stored, since IndexedDB only stores valid keys;
  `softDelete`, toast "Entry deleted", **no Undo**: the restore would write the
  damaged `before` back and step 6 would always refuse it) and **Stop** when
  `canStopDamaged(raw, now, zone)` is true: `running === 1`, kind `sleep` or
  `feed`, the simulated stop (end = now, close an open segment) passes
  `validateEntry` in import mode. Stop calls `stopTimer`; a refusal shows
  "Couldn't stop this timer. You can delete it." A successful Stop shows
  "Timer stopped" with no Undo; neither action passes its result to `offerUndo`.
  The tombstone of a damaged record has no restore path in the UI.

### 5.6 Who logged it [F-09]

`parentLabel(createdBy, deviceId, names)`: `names.get(createdBy)` (a non-empty
string) → that name in `<bdi>`; else `createdBy === deviceId` → "This phone";
else "Other phone". The screen loads `getDeviceId()` once and
`getParentName(id)` once per distinct `createdBy` of the day (cached for the
visit, refreshed by the settings liveQuery).

Settings → "This phone's name" (one text field + Save, placeholder "This
phone"): `setParentName(deviceId, name)` after `normalizePlaceName` and the
place-name rules (1–80 visible characters, `name/*` issue texts); empty Save
→ `setParentName(deviceId, null)`.

Phase 2 adds: names of both phones arrive through `sharedSettings` sync, so the
other phone's entries show its name; Settings may list both. "Other phone"
remains for an unknown device. Only who **created** an entry is shown; who last
edited it is not tracked (no `updatedBy`, out of F-09).

### 5.7 Edit and delete reach [F-07]

- Edit screens (`log-edit.ts`, solids edit) and running screens get a **Delete**
  button (secondary/danger style, below the Optional group, ≥ 44 pt). Running
  screens queue it in the ADR 0026 write queue after pending input writes.
- After Save or Delete the screen goes to `nav.previous()` when it was the
  timeline, else Home (today: always Home). Edit from a toast still returns Home.
- A damaged record never reaches a form (`editBlock`), as now.

### 5.8 Overlapping sleeps [F-11, #93]

`overlappingSleepIds(rows, nowMs): Set<string>` in the timeline view model
returns the ids of non-deleted sleep entries that overlap another one.
Intervals are [start, end); a running sleep ends at now; a.start < b.end and
b.start < a.end; touching ends do not overlap; nap vs night is irrelevant.
`buildTimelineVm` sets `overlapsSleep` on each row (from all the day's entries,
before the filter). A flagged sleep row shows the text "Overlaps another sleep"
(textContent only, theme text colour, not colour alone). Display only: no data
changes, night totals untouched. Cost is O(n log n) plus pairs on a day's sleeps.
Order independent (#68): `overlappingSleepIds` sorts its own copy by start
ascending, so the newest-first display order changes nothing here.

### 5.9 Opens at the top [F-11, #68]

Every route change scrolls the document to 0 (`app.ts` `mount()`; boot sets
`history.scrollRestoration = 'manual'`), so the Timeline always opens with the
newest entry visible, also after ‹ ›, a nav tap or a return from an edit.
Live-query and minute-tick repaints never scroll. Tests F-11.45 to F-11.48 in
shell-layout-and-polish.md §9.

## 6. View model (pure) [F-11, D-11, F-09]

```ts
type Filter = 'all' | 'feeds' | 'sleep' | 'diapers' | 'other';
interface TimelineInput {
  day: DayKey; homeZone: IanaZone; now: UtcMs; deviceId: Uuid;
  data: TimelineDayData; names: ReadonlyMap<Uuid, string>; filter: Filter;
}
interface RowVm {
  id: Uuid; route: Route; group: Exclude<Filter, 'all'>;
  time: string; title: string; titleUser?: string;   // titleUser → <bdi> (solids food)
  details: Array<string | { user: string }>;          // same shape as ToastInput.parts
  comment: string | null; running: boolean;
}
interface DamagedRowVm {
  key: string; time: string; kindWord: string | null;
  texts: Array<{ user: string }>; canDelete: boolean; canStop: boolean;
}
interface TimelineVm {
  title: string; zoneLabel: string; prev: DayKey; next: DayKey | null;
  chips: Array<{ filter: Filter; label: string; pressed: boolean }>;
  damaged: DamagedRowVm[]; rows: RowVm[]; empty: string | null;
}
function buildTimelineVm(input: TimelineInput): TimelineVm;
function rowVm(e: Entry, ctx: { day: DayKey; homeZone: IanaZone; now: UtcMs; deviceId: Uuid; names: ReadonlyMap<Uuid, string> }): RowVm;
function damagedRowVm(d: DamagedRecord, homeZone: IanaZone, now: UtcMs, deviceZone: IanaZone): DamagedRowVm;
function parentLabel(createdBy: Uuid, deviceId: Uuid, names: ReadonlyMap<Uuid, string>): string | { user: string };
function dayTitle(day: DayKey, today: DayKey): string;
function homeZoneLabel(zone: IanaZone, at: UtcMs): string;
function clockLabel(t: UtcMs, homeZone: IanaZone): string;
function canStopDamaged(raw: unknown, now: UtcMs, zone: IanaZone): boolean;
function undoFailureText(err: unknown): string;             // undo-vm.ts
// ui/undo.ts
function offerUndo(ctx: AppContext, r: WriteResult, toast: ToastInput): void;
```

`buildTimelineVm` and `rowVm` never throw (a row that throws inside is turned
into a damaged row with no texts). No `Date.now()`, no host zone: all from input.

## 7. Performance [F-11, N-10]

A year of data is about 11,000 entries. The day read touches two index ranges
(~48 h of starts plus running timers, ≈ 30–80 records), validates each, and
does the no-usable-start check with three index range reads and two counts;
the table scan happens only when an unindexed record exists. The view model is
O(n log n) on that small list. Parent names: one read per distinct device.
Target: the timeline is ready in < 300 ms on the iPhone; CI check < 1.5 s with
11,000 seeded entries (F-11.24). No new index, no schema change [N-07].

## 8. Risks

| Risk | Mitigation |
| --- | --- |
| Undo writes over a change made elsewhere (other tab, import, Phase 2 sync) | token identity + `localSeq` check (ADR 0028); `forgetUndo` on import; Phase 2 must also refuse when `rev` changed. `applyRemote` MUST call `forgetUndo`: it does not bump `localSeq`, so the stale check cannot catch a sync pull |
| The toast's Undo undoes a different action than it names | token-bound `undoLast(token)`; mismatch is refused |
| A two-call edit undone only halfway | `joinUndo` |
| Damaged record hidden by the day query | §3.2 rule C; F-11.15–F-11.18 tests |
| Damaged text renders as markup | text nodes in `<bdi>` only; Playwright F-11.27 with `<img onerror>` text |
| Unindexed-start scan on a year of data | runs only when counts differ; only for today |
| `toEqual` tests on `WriteResult.undo` | unchanged shape; no test should break |
| Delete tapped by mistake | finished entries: 8 s Undo, restore is exact (D-05 tombstone); running timers: confirm. Once the toast is gone or replaced there is no restore path in the UI |
| Many damaged records make the day read slow or the list long | `DAMAGED_CAP = 20` with "and more" (§3.2 C) |
| Edit screen returning to timeline vs Home changes existing e2e expectations | only when `previous()` is the timeline; toast-Edit flows still go Home |
| Ambiguous-hour rule wrong on unusual zones | unit cases for New York, London, Lord Howe (30 min change) |

## 9. Test cases

Unit (Vitest) unless marked **P** (Playwright, mobile viewport). Names start with the ID.

### F-11 timeline (continues F-11.5)

| ID | Case |
| --- | --- |
| F-11.6 | listTimelineDay returns the same `entries` as listByDay for a mixed day (diaper, bottle, breast, sleep, solids) |
| F-11.7 | buildTimelineVm sorts rows by start, createdAt, id; damaged group first (**#68: rows now descending, see F-11.41 and shell-layout-and-polish.md §10**) |
| F-11.8 | sleep 9 PM–6 AM appears on both days; on the second day the time shows "Jan 14 9:00 PM – 6:00 AM" and the full duration |
| F-11.9 | running sleep: title "Night sleep · running", "1h 12m so far" from `now`; listed today and on the start day |
| F-11.10 | running breast feed title shows the current side |
| F-11.11 | Feeds chip shows feeds and solids, not sleep or diapers |
| F-11.12 | Sleep, Diapers chips; All shows everything; Other chip absent in Phase 1 |
| F-11.13 | empty day text; filtered-empty text names the filter |
| F-11.14 | dayTitle: Today, Yesterday, "Mon, Jan 13"; `next` is null on today; prev/next via addDays across month and year |
| F-11.15 | damaged record (details null) with a start on the day → damaged row, not dropped |
| F-11.16 | damaged running record started 3 days ago → damaged row on today |
| F-11.17 | record with a string / missing / NaN start → damaged row on today only (unindexed path) |
| F-11.18 | record with `deleted: 'x'` is shown (only `deleted === 1` hides) |
| F-11.19 | damagedRowVm: non-string comment or location name gives no text; strings come as `{ user }` parts |
| F-11.20 | damagedRowVm: canDelete true for any stored key (string or number); the key never appears in any text |
| F-11.21 | canStopDamaged true for a running sleep whose only fault is a stale `end`; false for null details, for a stopped record, for a solids kind |
| F-11.22 | rowVm never throws for odd valid shapes (max segments, 1,000-char comment) |
| F-11.23 | location shown only when not Home, as a `{ user }` part |
| F-11.24 **P** | 11,000 seeded entries: `#/timeline/<day>` ready (bt:screen-ready) in < 1.5 s |
| F-11.25 **P** | ‹ › navigation changes the URL and rows; › disabled on today; Back returns |
| F-11.26 **P** | tap a diaper row → edit → Save → back on the same timeline day with the change |
| F-11.27 **P** | damaged record with comment `<img src=x onerror=…>` shows the literal text in a `<bdi>`, no `img` element; Delete removes the row; the toast has no Undo button |
| F-11.29 | damaged Delete and damaged Stop toasts carry no Undo (offerUndo not called) |
| F-11.30 | 25 damaged records: 20 listed, `moreDamaged` true, "and more" text; after deleting 20 the rest show |
| F-11.32 to .39 | `overlappingSleepIds` and `rowVm.overlapsSleep`: overlap, touching, chains, running, deleted, non-sleep, nap vs night, DST pair |
| F-11.40 **P** | two overlapping sleeps both show "Overlaps another sleep"; a separate sleep does not |
| F-11.28 **P** | damaged running sleep → Stop offered when stoppable; after Stop the row is a normal sleep |

F-11.41 to F-11.48 (#68: newest first, opens at top, stacked rows) are in
[shell-layout-and-polish.md](shell-layout-and-polish.md) §9.

### D-11 home-zone days (continues D-11.6)

| ID | Case |
| --- | --- |
| D-11.7 | homeZoneLabel: "ET" for New York, "PT" for Los Angeles, a fallback when shortGeneric is missing |
| D-11.8 | entry from Chicago shows "(10:00 PM CST)" after the Eastern time; a Detroit entry shows none |
| D-11.9 | interval with only the end in another zone shows only the end's local time (TZ-02 shape) |
| D-11.10 | fall-back day: two diapers at 1:30 AM show "1:30 AM EDT" and "1:30 AM EST"; a 3 PM diaper has no suffix |
| D-11.11 | spring-forward day: no suffix anywhere; 23 h day bounds respected |
| D-11.12 | London and Lord Howe ambiguous-hour cases (60 and 30 min change) |
| D-11.13 | the vm is the same under host zones New York and Asia/Kolkata (`npm run test:tz`) |
| D-11.14 **P** | home zone Eastern, phone zone Chicago: a 23:30 CST entry is on the next Eastern day with its local time |

### F-09 who logged it (continues F-09.2)

| ID | Case |
| --- | --- |
| F-09.3 | parentLabel: set name → `{ user: name }` |
| F-09.4 | no name, own deviceId → "This phone"; another id → "Other phone" |
| F-09.5 | empty-string or non-string stored name falls back as F-09.4 |
| F-09.6 | setParentName(id, null) clears; getParentName then null; the record is soft (still stored, dirty = 1) |
| F-09.7 | the name field uses the place-name rules (length, no-visible, not-normalized) |
| F-09.8 **P** | entries from two device ids (seeded) with names "Parent A" and "Parent B" each show the right parent; an unnamed third shows "Other phone" (V&V F-09) |
| F-09.9 **P** | Settings → set "This phone's name" → timeline rows of this phone show it |
| F-09.10 | set a name, clear it (null), export, check no unreadable record, import the export again: name stays cleared (D-05, D-09); `validateSharedSetting` accepts null for `parentName:*` and still rejects non-string, non-null |

### F-07 edit and delete (continues F-07.13)

A finished form replaces its history entry (#99, ADR 0046): Save, Delete, Running Stop and save, Catch-up save, the form's own Back button, Discard in the leave guard and the Feed/Sleep chooser buttons leave by replacing the form's entry (never history.go), so Back never reopens a finished form. Accepted cost: Timeline > edit > Save > Back shows the Timeline again. Cases F-07.25 to F-07.32, N-03.5 and N-03.6 in `tests/integration/back-after-save.spec.ts`.

| ID | Case |
| --- | --- |
| F-07.14 | softDelete of every kind sets only `deleted`, `updatedAt`, `dirty`, `localSeq` (D-05; no record removed) |
| F-07.15 | softDelete of a damaged record works (no validation on delete) |
| F-07.16 | stopTimer/switchSide on a running record with null details → ConflictError or ValidationError, never TypeError |
| F-07.17 **P** | Delete on the edit screen of a diaper, bottle, sleep and solids: row leaves the timeline, toast "… deleted" with Undo |
| F-07.18 **P** | Delete on a running sleep screen: "Delete this running timer?" appears; Cancel keeps it; confirm removes the card from Home, Undo brings it back. Finished entries delete with no confirm. Under `CONFIRM_DELETE = 'all'` every delete confirms |
| F-07.19 | latestBottle with a damaged feed (details null) newer than a good bottle: returns the good bottle, no TypeError |

### N-09 undo (N-09.1–N-09.5 as in data-model §11; continues)

| ID | Case |
| --- | --- |
| N-09.6 | undoLast(token) after create → tombstone; second call → null |
| N-09.7 | after update → every synced field equals `before` except `updatedAt`; `rev` unchanged; dirty = 1; localSeq + 1 |
| N-09.8 | after delete → restored; after delete of a running sleep → running again |
| N-09.9 | after delete of a running sleep, a second repo instance (other tab) starts a new sleep; undoLast(token) → 'timer-running', slot kept, nothing written |
| N-09.10 | after stopTimer of a breast feed → running, open segment back, end null |
| N-09.11 | after switchSide → previous segment open, new one removed |
| N-09.12 | token mismatch (a newer write) → 'undo-stale', slot kept, nothing written |
| N-09.13 | record changed in between (another repo instance on the same db writes) → 'undo-changed', slot emptied |
| N-09.14 | import committed → forgetUndo: undoLast → null and the imported tombstone stays `deleted = 1` |
| N-09.15 | a refused import (validation errors) keeps the slot; undoLast still works |
| N-09.16 | joinUndo: updateSleepDetails then update with the same token → one Undo restores the original both ways |
| N-09.17 | joinUndo with a stale token behaves as a normal write (own token) |
| N-09.18 | no-op writes leave the slot unchanged |
| N-09.19 | post-stop rating ask joins the stop token: Undo → running, no rating |
| N-09.20 | undoFailureText maps each reason to its §4.2 text; unknown errors to the generic text; never includes record values |
| N-09.21 | toast: Undo button present only when `undo` is given; hides on tap; 8 s lifetime; pauses while focused |
| N-09.22 **P** | undo after a create (quick diaper), an edit (Wet→Dirty) and a delete each restore the timeline (V&V N-09) |
| N-09.23 **P** | stop from the Home card then Undo → timer card running again with the same start |
| N-09.24 **P** | two pages: edit in A, change the same entry in B, tap Undo in A → "This entry was changed since, so Undo was not applied." and B's change stays |

Totals: about 55 unit cases, 13 Playwright cases (trim F-11.28 or N-09.24 if the
budget needs 12).

## 10. Open questions for the PO / PM

- **Q1.** "Other" chip: hidden in Phase 1 (no kind maps to it) or shown always
  empty? Applied: hidden.
- **Q2.** Editing breast-feed segments (entry-logging-ui §11 lists it for #11)
  is left out to keep #11 small; a stopped breast feed can be deleted and
  re-logged as a Past feed. Separate issue? This is a scope reading of F-07, not
  a requirement change. Done in #57: the sides of a stopped feed are edited on
  its edit screen (`outings-and-growth.md` §8).
- **Q3.** Delete: finished entries at once with Undo, running timers with a
  confirm. Does the PO want a confirm on all deletes? It is one switch
  (`CONFIRM_DELETE`), so the PM can change it without redesign.
