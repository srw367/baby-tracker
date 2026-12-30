# Design: weight and height, outings, time outside, feed sides (Phase 3, #155)

Status: updated for the security design review on #155 and the PO's answers of
2026-12-23. Scope is PO decision 322: weight and height (F-10, #156), outings and
walks (F-14, #157), time outside today (S-13, #158), and editing the sides of a
stopped breast feed (F-07, #57). Pumping, custom event types, the PIN lock and all
Phase 4 statistics are outside it.

Decisions: ADR 0051 (weight and height), 0052 (outings), 0053 (GPS point,
rejected), 0054 (feed sides). The PO's answers are in §11.

Examples and tests use made-up data only, including any birth date and sex.

## 1. Overview

| Piece | What changes | Storage |
| --- | --- | --- |
| Weight and height | New kind `growth`: one entry holds a weight, a height or both | version 4 |
| Outings | New kind `outing`: a live timer, or a past entry with start and end | version 4 |
| Birth date and sex | Shared setting `baby`, reserved; asked for in Phase 4 | version 4 |
| Time outside | One line on Home, computed from outings | none |
| Feed sides | Edit screen of a stopped breast feed | none |

```
Home ──tap──> Growth form ──────────────> entries.create ──────┐
     ──tap──> Outing chooser ──tap──────> entries.startOuting ──> IndexedDB (D-01)
                    └─ Past outing… ────> entries.create ──────┘
Home "Outside today" <── summarizeDay(day's entries, now)  (never stored)
```

## 2. Data shapes [F-10, F-14, D-03, D-04, D-05, D-10, N-07]

Both kinds are `details` variants in the one entries table (ADR 0008). Everything
else is the common envelope: UUIDv4, author, audit times, `rev`, `deleted`, UTC times
with IANA zones, location, comment, `dirty` and `localSeq`. No new table or index.

```ts
// ADR 0051. A point in time: end null, endZone null, running 0.
type Weight = { value: number; unit: 'lb' | 'kg' };   // 12 lb 8 oz is { value: 12.5, unit: 'lb' }
type Height = { value: number; unit: 'in' | 'cm' };
type GrowthDetails = { weight: Weight | null; height: Height | null };  // at least one

// ADR 0052. An interval, with a timer like sleep.
type OutingDetails = { type: 'outing' | 'walk' };  // 'walk' shows as "Walk / hike"
```

**Rebuild.** `cleanDetails` (`domain/rebuild.ts`) returns the details of a kind it
doesn't know unchanged, so both new kinds need their own branch. It builds them from
own properties only, at every level:

- `growth`: exactly `weight` and `height`; each is `null` or exactly `value` and
  `unit` (`cleanQuantity`). A missing one stays `undefined` and fails validation.
- `outing`: exactly `type`.

Validation (`validateEntry`, the same in every mode):

A bad weight or height is reported as `details.weight` or `details.height` with code
`bad-value`; both `null` is `details` with code `required` (PM, #156b).

| Field | Rule |
| --- | --- |
| `details.weight` | `null`, or unit `lb` or `kg` and a finite value above 0 for which **pounds × 160 is finite**, pounds being `value` or `value / 0.45359237` |
| `details.height` | `null`, or unit `in` or `cm` and a finite value above 0 whose value in the other unit (1 in = 2.54 cm) is finite |
| both | Both `null`: `details` / `required` |
| `growth` | `end` null, `running` 0 |
| `details.type` | `outing` or `walk` |
| `outing` | The timer rules of sleep (`validateTimerEnd`), and the 24 h limit |
| Zones | The existing `checkZone`, as for sleep. The stricter named-zone rule of medicine isn't used, so a phone that reports an odd zone can never block Stop |

A finite value can still overflow when it is converted: 1.7e308 lb would show as
"Infinity lb NaN oz". Such a value is refused, as temperature already refuses one
(`details` issue; an import file with it is refused). The formatters also leave out a
measurement whose result isn't finite, so no screen ever shows `NaN` or `Infinity`.

The range check for weight and height is on the form only (§3), so old or imported
values always load (the pattern of ADR 0048).

### 2.1 Version 4 [N-07, N-04, D-07, D-09]

`SCHEMA_VERSION` becomes 4, once for the whole phase. The stores and indexes are
those of version 3. The step `migrations/v004.ts` only sets `schemaVersion: 4`; there
is no old data to convert. The importer uses the same step, so version 1 to 3 backups
still import. A version 3 app refuses a version 4 database and a version 4 file.

Both kinds and the `baby` setting (§2.3) go into the first version 4 release, even if
their screens arrive in later deploys. Otherwise the second one would need a
version 5. The same holds for the `pair:` settings that D-12 reserves
(same-event.md §6). No room is reserved for pumping (PO, 2026-12-23).

**Conditions before any version 4 code is merged to `main`** (a merge deploys).
Conditions 1, 4, 5 and 6 are data-model-and-storage.md §7.4.5 rule 7 in full.

1. The version read and the check on every open (#112 part 1) have reached every
   phone in an earlier build.
2. #153 has reached every phone in an earlier build (below).
3. The running build is confirmed on **every phone and in every browser** that has
   the app. Having opened it once after a deploy isn't enough: a new service worker
   waits, and is applied only at a later cold start (`applyAtBoot`, `sw/client.ts`)
   or when the parent taps Reload (`apply`). An Android browser tab may go on running
   an old build on the same database as the installed app. The app shows no build
   number, but every JSON export carries `appVersion` (`package.json`) and the import
   preview shows it. So the release with conditions 1 and 2 raises that version from
   0.1.0 to 0.2.0, and the export of condition 4 proves the build.
4. A JSON export from **each** phone passes the import check (decision 120), and one
   from each other browser that holds its own entries.
5. N-07.25, N-07.26 and N-07.34 pass for the version 4 upgrade.
6. The parents know to open the app when they have a few minutes, because updates
   apply by themselves at a cold start.
7. #112 part 2 is merged before version 4 or in the same deploy.
8. The parents have tested the update on their phones (decision 318).
9. Version 3's schema and sample export are frozen as fixtures (they don't exist yet).

**#153.** Before the fix, when another tab upgrades the database, the `versionchange`
handler in `db/open.ts` waits for writes already running, then closes and reloads. It
doesn't ask the form guard, so typed input is lost. It can also lose a Stop: the running
screens read the entry, check it and only then call `stopTimer`, and a read doesn't
count as a pending write, so the reload can fall between the two. The fix reuses the
notice with a Reload button from #112 part 1; its design is data-model-and-storage.md
§7.4.8 (ADR 0056). It blocks version 4 because the upgrade
is what sets the handler off. The handler that runs is the one in the **old** tab, so
the fix must be in the build the phones already run: an earlier deploy, not the same
one.

### 2.2 What Phase 4 will need

- **S-09** (time outside, number of outings, most-visited places): type, times and
  location are enough. An outing whose place is Home is left out of "most-visited".
- **S-07** (percentile curves): the tables are by sex and age, in kg and cm. Values are
  stored as entered and converted without rounding, so precision is enough. Birth date
  and sex are the setting of §2.3. Under 2 years the tables use length lying down,
  from 2 years standing height; age decides which, so the entry needs no extra field.
  The form's label is "Height (length)".

### 2.3 Birth date and sex [S-07, N-07, D-09, P-09]

Reserved in version 4; the values are asked for in Phase 4.

```ts
type Baby = { birthDate: string /* 'YYYY-MM-DD' */; sex: 'female' | 'male' };
// sharedSettings key 'baby', value: Baby | null (null = cleared). Not seeded.
```

| Piece | Rule |
| --- | --- |
| `validateSharedSetting` | Key `baby`: `null`, or a plain object with exactly the two own keys, `birthDate` a real calendar date written `YYYY-MM-DD` (four-digit year; 30 February is refused) and `sex` `female` or `male` |
| `rebuildSetting` | Today it passes object values through unchanged, except `tempLocation`. A `baby` object is rebuilt to `{ birthDate, sex }` from own properties |
| Repository | `getBaby(): Promise<Baby \| null>`, `null` for anything invalid. `setBaby(value: Baby \| null)` validates, then writes like other settings (`dirty`, `localSeq`). Clearing stores `null`; the record is never removed (D-05). `getBabyState(): Promise<'none' \| 'saved' \| 'unreadable'>` says whether something is stored without handing out either value. A stored record is read and checked whole, as export and import do (extra keys dropped), so a damaged record is "unreadable"; `setBaby` then drops a stored `rev` that is no server revision, so that Clear works on it (security review of #156b) |
| Settings screen | Only when a value is stored: "Baby's birth date and sex are saved." and **Clear**, which asks "Clear the baby's birth date and sex?" with the buttons **Clear** and **Cancel**, on the right, away from the first Clear (ADR 0050). A stored value that can't be read must still be removable: the line is then "A birth date and sex are stored but can't be read.", with the same Clear (PM, #156b). The values aren't shown. Phase 4 adds the fields |
| Import | The merge rules don't change: the phone's own value, or its clearing, is kept. When the file adds a value (or replaces an unreadable one), the preview shows both values under "Settings that will change", so a wrong file is noticed: "Baby's birth date and sex will be added: Mar 4, 2026, female" (decision 324). The date is written out from the text, never through a time zone. A `null` record gets no line, except when it replaces an unreadable one: "Baby's birth date and sex that can't be read will be removed" (PM, #156c) |
| Export | In the JSON backup, not in the CSV |

A birth date in the future is not refused, on import or in the repository; the entry
form of Phase 4 decides that (PM, #156b).

No birth date or sex appears in a toast, console message or problem text. Clearing
doesn't reach files that were already exported.

## 3. Weight and height [F-10, F-13, F-06, F-08, F-16, F-19, N-01, N-03]

One screen, `#/log/growth`, also used for editing (`#/log/growth/<id>`).

Order: Time, Weight, Height (length), last readings, Save, then Optional (Location,
Comment), as on the other forms (decision 114).

- **Units** come from the Settings unit. US: a `lb` box, an `oz` box and an `in` box.
  Metric: `kg` and `cm`. An edit uses the stored unit, like temperature (ADR 0034).
- **Boxes start empty** (decision 315). Below them, as text only:
  `Last weight · Dec 3, 10:00 AM · 20 days ago · 12 lb 8 oz`, and the same for height.
  They are found separately, since the last weight and last height can be in different
  entries. An edit shows neither.
- **A reading that arrives while the form is open** (another tab) moves no control
  (#189). A measure with no reading when the form opened is said at the end of the form,
  below Optional; one said above Save keeps its room if its line goes or gets shorter.
  A newer reading that makes a shown line wrap once more still moves what is below it.
- **Pounds and ounces.** Ounces may have decimals, from 0 to below 16. With ounces, the
  pounds must be a whole number. With ounces empty, decimal pounds are accepted, since
  some scales show them. Stored value: `lb + oz / 16`.
- **Showing pounds:** `tenths = round(value × 160)`, then `floor(tenths / 160)` lb and
  `(tenths mod 160) / 10` oz. This gives back any tenth of an ounce that was typed, and
  can never show "16 oz".
- **Limits, checked on Save** for new or changed values (F-10), limits included,
  nothing rounded. Stored and imported values are not limited.

  | | US | Metric |
  | --- | --- | --- |
  | Weight | 2 to 60 lb | 1 to 27 kg |
  | Height | 10 to 48 in | 25 to 122 cm |

  The text follows temperature: `Check the weight. It must be between 2 and 60 lb.`,
  adding `Is the unit right?` when the number fits the other unit's range. It never
  comments on what a value means. The limits catch 125 for 12.5 and centimetres typed
  as inches. They can't catch 12 for 21; the last reading shown nearby is the help
  for that.
- Other refusals: `Enter a weight, a height, or both.`, `Ounces must be less than 16.`,
  `With ounces, enter whole pounds.`, `Enter the pounds.`, and the number hints of the
  temperature form (comma, trailing point).
- **Edit.** A box the parent doesn't touch keeps its stored number exactly and isn't
  range-checked. Clearing one of two values is allowed; clearing both is refused.
  A value the entry doesn't have uses the Settings unit. The boxes show the value
  rounded as it reads (below); a whole-pound weight shows 0 in the oz box (PM, #156c).
- **Units are fixed when the form opens.** Labels and units stay as they were, also if
  the setting changes meanwhile (PM, #156c).
- **Ounces.** An empty oz box counts as 0 when lb is filled. Negative ounces get the
  same message as ounces of 16 or more (PM, #156c).
- **Several things wrong:** the first in the order pounds, ounces (or kg), height is
  shown. For lb and oz, "Is the unit right?" compares the pounds typed with the kg
  range (PM, #156c).
- **Last readings** follow the temperature form: the same age rule, and the year for an
  entry from an earlier year (PM, #156c).
- **Titles** "Weight and height" and "Edit weight and height"; toasts "Weight and height
  logged", "updated" and "deleted". No text judges the baby's weight or height (PM, #156c).
- **Delete** on a stale edit screen is refused, as Save is, and as on a stopped breast
  feed (§8.5): "The entry changed. Reopen it to review the current values." The diaper,
  bottle and sleep edit screens don't check on Delete (PM, #156c; this replaces the
  first decision, that only Save checks).
- Two taps: Growth, Save. Typing isn't a tap (N-03).

**How a stored value reads** (PM, #156b; Timeline and last readings): pounds as above,
"12 lb 8 oz", ounces to 0.1 with a trailing ".0" dropped, "12 lb 0 oz" for whole
pounds, never "16 oz". Kilograms and inches to at most 2 decimals, centimetres to at
most 1, trailing zeros dropped. Display never changes what is stored.

Shared code: `decimal()` and `numberHint()` move from `log-care.ts` to
`src/ui/view/number-text.ts`. New pure code: `src/domain/growth.ts` (parse, format,
convert) and `src/ui/view/growth-vm.ts` (checks and texts).

## 4. Outings [F-14, F-04, F-06, F-16, F-19, D-10, N-03]

### 4.1 Screens

| Route | Screen |
| --- | --- |
| `#/log/outing` | Chooser: Time, `[Outing]` `[Walk / hike]`, "Past outing…", Optional. A tap on either type saves a running outing at once |
| `#/log/outing/<id>`, running | Type, big timer, Started (Change), Location, Ended, Stop and save, Delete, Optional (Comment). Every control saves as it is used |
| `#/log/outing/past` | Start, End (default Now), Type, Location, Save, Optional (Comment). Start and type are required |
| `#/log/outing/<id>`, stopped | The edit screen: Start, End, Type, Save, Delete, Optional (Location, Comment) |

Location stands above Stop or Save on the running and past screens, because F-14 makes
it a main field. `createEntryFields` gets an option for that; other forms stay as they are.

The running screen follows `log-sleep-run.ts`: the same write queue (ADR 0026), Started
change, unreadable-time and unfinished-place rules. If one is already running, the
chooser shows its card (Stop, Open) instead of the two type buttons. It has no "Stop it
and start new"; the card's own Stop does that.

Decided while building #157 (PM):

- Save and Delete on a stopped outing's edit screen send `ifLocalSeq` and are refused when the entry changed meanwhile, as
  for growth (decision 353). The running screen's writes send none (4.2).
- Starting shows no Undo toast, the same as sleep. Undo of a start stays a repository rule (4.2).
- A start time over 24 h old on the chooser is refused like sleep's: "Use Past outing for older outings."
- If a start is refused because an outing is already running (another tab), the chooser shows that outing's card in place
  of the type buttons, with "An outing is already running since 9:30 PM." and no "Stop it and start new".

### 4.2 Rules

- **One running outing at a time**, checked per kind like the other timers. It runs
  freely beside a sleep and a feed: a nap in the stroller is normal. Starting or
  stopping one never touches another.
- **No overlap flag.** The Timeline flag (#93) stays about sleeps. Outings that overlap
  each other are counted once on Home (§6).
- **24 hours.** The existing limit and text apply: "Running over 24 h. Set the end
  time." A stay of several days is a temporary default location, not an outing.
- **Zones.** Start keeps the zone of the phone at Start, end the zone at Stop. The
  length comes from UTC. Edits keep each end's zone.
- **The delete message** names the type stored when the entry is deleted: "Walk deleted" for one started as an
  Outing and changed to Walk / hike.
- **Undo** of a start deletes the outing, Undo of a stop makes it run again, as today.
- **The running screen's writes** (Stop, type, place, comment, Delete) send no
  `ifLocalSeq`, so a change made meanwhile never makes them fail. Nothing writes to an
  outing in the background.

### 4.3 Location [F-16, F-19]

An outing starts with the same default as every entry: the temporary default if set,
otherwise Home. Saved places, "+ New" and "Use for all new entries until I clear it"
work as elsewhere. Starting an outing never changes the default for other entries.

Home on an outing means "no place was named". The Timeline already hides Home, so the
row just reads "Walk · 45m". This follows F-16 as written and keeps two taps.

### 4.4 Repository

```ts
startOuting(type: OutingType, input?: TimerInput): Promise<WriteResult>;
/** §8.5. The valid, live row and its localSeq, for edits that check for a newer change (ADR 0038). */
getForEdit(kind: EntryKind, id: Uuid): Promise<{ entry: Entry; localSeq: number } | undefined>;
```

`startTimer` accepts `'outing'`; `stopTimer`, `create`, `update`, `softDelete` and
`undoLast` work with it as they are. Saves from the edit screens of stopped growth and
outing entries send `ifLocalSeq`.

## 5. GPS point (dropped)

The PO dropped the GPS point from F-14 on 2026-12-23 (ADR 0053). The app never asks
for a position. This section number is not reused.

## 6. Home [S-13, N-01, N-03, D-10, D-11]

**Buttons.** One new row at the bottom of the quick-log grid, two equal halves, 72 px:

```
[ Feed ]    [ Solids ]
[ Sleep ]   [ Diaper ]     <- one row (PO, 2026-12-29)
[ Meds ]    [ Temp   ]
[ Outing ]  [ Growth ]     <- new; a single button takes the full row
```

The 3 × 3 grid in the wireframes would shrink Sleep and Diaper and move every button the
parents already know. Pumping can take the next row when it is built.

**Time outside.** A one-line card, the last card on Home, after the Catch up button:
"Outside today" with "1 h 20 min" or "None yet" (PM, #158). Above the quick buttons it
pushed them about 52 px down, with Sleep partly off a 390 x 664 screen (N-01, N-03). Where
it is, it moves no button. A running outing also has its timer card on top, like the other
timers.

`summarizeDay` gets `outsideMs`:

1. Take the day's live outings, of both types.
2. Cut each to the home-zone day, and to now. A running one ends now.
3. Merge those that overlap, then add up.

What the line shows (PM, #158):

- No time at all reads "None yet". Anything above 0 ms shows the time, "0 min" in the first minute.
- Whole hours read as sleep does, "1 h 0 min", from the same formatter.
- Invalid or damaged entries are left out, as in the other totals. Home repaints every second, so each outing is
  validated once per data load, not per tick; a changed entry arrives as a new object and is judged again (P-09).
- The value is blank, with its space kept, until the day has been read, as on the night card.

So a walk from 11:30 PM to 12:30 AM gives 30 minutes to each day, and two overlapping
outings are not counted twice. Phase 4 uses the same function per day for S-09. The day
length is 23 or 25 h on daylight-saving days (`dayBounds`). `listByDay` already returns
running entries and entries that started the day before, so there is no new query.

## 7. Timeline, edit, catch-up, files

### 7.1 Timeline, edit, delete, undo [F-07, F-11, N-09, D-11]

| Kind | Row title | Details |
| --- | --- | --- |
| Growth | `Growth · 12 lb 8 oz · 23.5 in` (only what was measured) | place, parent, local time |
| Outing, stopped | `Walk · 45m` or `Outing · 1h 5m` | place, parent, local time |
| Outing, running | `Walk · running` | "45m so far", then as above |

New filter chips "Outings" and "Growth" appear only on days that have them, like Meds
and Temp. Weight and height show in the Settings unit. Edit, Delete, Undo and local time
work as for the other kinds.

### 7.2 Catch-up [F-22]

Not extended. F-22 doesn't say which kinds a row may have, and solids, medicine and
temperature aren't there either. One past outing has its own form, and growth is
measured rarely. `BATCH_KINDS` stays as it is.

### 7.3 JSON and CSV [D-09, P-09]

- **JSON** carries both kinds and the `baby` setting completely, so a restore loses
  nothing.
- **New CSV columns**, appended at the end (ADR 0037): `weight_value`, `weight_unit`,
  `height_value`, `height_unit`. Pounds are decimal there. An outing uses the existing
  `subtype` (`outing` or `walk`) and `duration_min`.
- **Import** of versions 1 to 4 works through the step chain. The import screen counts
  and names both kinds, as "Growth" and "Outings", and has the settings line of §2.3.
  A running outing in a file follows the existing rule: never two running of one kind.

### 7.4 Every place that lists kinds or settings by hand

"Silent" means the compiler doesn't complain and the app shows something wrong.

| File | Without a change |
| --- | --- |
| `domain/types.ts`, `rebuild.ts` `cleanDetails`, `validate.ts` `validateEntry` | Compile error, or details kept as they came and not checked (**silent**) |
| `domain/rebuild.ts` `rebuildSetting` | A `baby` value keeps extra keys (**silent**) |
| `domain/validate.ts` `validateSharedSetting` | `baby` is an unknown key: a file with it is refused (**silent**) |
| `io/merge.ts` `SettingChange` | `baby` is imported with no preview line (**silent**) |
| `ui/view/import-vm.ts` `settingChangeParts` | Compile error once `SettingChange` has `baby` |
| `repo/settings.ts`, `ui/screens/settings.ts` | No way to clear `baby` (**silent**) |
| `ui/router.ts` `KINDS`, `VARIANTS` | The route opens Home (**silent**) |
| `ui/screens/log.ts` | Placeholder screen (**silent**) |
| `ui/screens/log-edit.ts` `partFor` | "Couldn't load this entry" (**silent**) |
| `ui/view/entry-form-vm.ts` `editBlock` | Calls the entry unreadable (**silent**) |
| `ui/view/timer-vm.ts` `buildTimerCard` | A running outing is titled "Bottle" (**silent**) |
| `ui/components/timer-card.ts` | Stop says "Breast feed stopped" (**silent**) |
| `ui/components/running-writes.ts` | Compile error |
| `ui/view/timeline-vm.ts` rows | `rowVm`: a new kind is treated as sleep. `damagedRowVm`: no kind word. `canStopDamaged`: no Stop (**silent**). `KIND_WORD`: compile error |
| `ui/view/timeline-vm.ts` chips (`buildTimelineVm`) | Only Meds and Temp are hidden on empty days, so the new chips show every day. The filter values are the kind names, and the condition lists them (**silent**) |
| `ui/view/undo-vm.ts` `undoFailureText` | Its pattern knows sleep and feed only, so a refused outing Undo says "Another sleep timer is running" (**silent**). It must say "Another outing timer is running, so Undo was not applied." |
| `ui/view/issue-text.ts` | `start`/`required` says "Set when the sleep started." and a missing outing type says "Choose nap or night." Both need the kind: "Set when the outing started.", "Choose outing or walk." (**silent**) |
| `ui/screens/home.ts` | No button (**silent**) |
| `ui/view/import-vm.ts` counts | Kind left out of counts and the deletion warning (**silent**) |
| `io/envelope.ts` `EntryCounts` | New kinds go in the optional part |
| `io/export-csv.ts` | Empty cells (**silent**) |
| `repo/entries.ts` `startTimer`, `DetailsInput` | Compile error |

## 8. Edit the sides of a stopped breast feed (#57) [F-07, F-01, F-06, N-09, D-10]

No storage change, so this can be built and merged now. ADR 0054. A running feed
isn't edited here.

A side is a stored segment: `{ side, start, startZone, end, endZone }`. The sides are
in time order and don't overlap. Side *i* **touches** the one before when the earlier
end equals its start to the millisecond; otherwise there is a **break** between them.

**No time is ever counted as feeding unless the parent typed it** (a switch, Start or
End). In particular, changing a side and removing a side never make break time count.

### 8.1 Screen

The edit screen (`#/log/feed/<id>`, `log-edit.ts`) keeps Start and End (ADR 0042).
**Edit sides**, under the side totals, opens the list:

```
Left 10:00 · Right 10:00                      <- live
Side 1  [Left] Right     from 9:00 PM                    <- follows Start
Side 2  Left [Right]     from [ 9:10 ][PM]   [Remove]
[+ Add switch]                                  ends 9:20 PM  <- follows End
```

| Control | Accessible name | What it does |
| --- | --- | --- |
| Side chips | group "Side 2"; buttons "Left", "Right" with `aria-pressed` | Changes that side only |
| "from" box and AM/PM | "Side 2 from" | Moves the switch |
| Remove (sides 2 and up) | "Remove side 2" | §8.2 |
| Add switch | "Add switch"; its box "New switch time" | Splits the side at the typed time |

- The **totals line** shows each side's time in the format it has today, and changes
  with every side, switch, Start or End change, before Save. While the list is open it
  shows both sides, also one at `0:00`.
- Side 1 has no time box and no Remove. A side after a break shows "break before this".
- Times are read and shown in the zone of that side's start, with the zone
  abbreviation when its offset differs from the home zone (ADR 0019).
- A Start or End change never moves a switch. The End field shows the last side's end,
  so it changes when §8.2 removes the last side after a break (the time field needs a
  way to be set without firing its change).

### 8.2 Operations

`src/domain/feed-sides.ts`, pure: no database, no clock, inputs never changed.
Indexes count from 0 (screen "Side 1" is index 0).

```ts
type Sides = BreastSegment[];
type Result =
  | { ok: true; sides: Sides }
  | { ok: false; reason: 'outside'; after: UtcMs; before: UtcMs }
  | { ok: false; reason: 'on-switch' | 'in-break' | 'too-many' };

setSide(sides: Sides, i: number, side: Side): Sides;
setStart(sides: Sides, at: UtcMs): Sides;          // first side's start
setEnd(sides: Sides, at: UtcMs): Sides;            // last side's end
moveSwitch(sides: Sides, i: number, at: UtcMs): Result;   // i >= 1
addSwitch(sides: Sides, at: UtcMs): Result;
removeSwitch(sides: Sides, i: number): Sides;             // i >= 1
checkSides(sides: Sides, stored: Sides, now: UtcMs): Issue[];
sidesPatch(stored: Sides, sides: Sides):                  // §8.5
  null | { start?: UtcMs; end?: UtcMs } | { details: { method: 'breast'; segments: Sides } };
```

| Operation | Accepted when | Effect |
| --- | --- | --- |
| `moveSwitch(i)`, touching | `sides[i-1].start < at < sides[i].end` | `sides[i-1].end` and `sides[i].start` become `at` |
| `moveSwitch(i)`, after a break | `sides[i-1].end < at < sides[i].end` | Only `sides[i].start` becomes `at`. A refusal is `outside` with these two limits |
| `moveSwitch(i)` | `at` equals `sides[i].start` | Nothing changes, also where the limits exclude it (beside a stored 0-second side) |
| `addSwitch` | `at` strictly inside a side, and fewer than 20 sides | That side ends at `at`; a new side of the other value runs from `at` to the old end |
| `removeSwitch(i)`, touching | always | `sides[i-1]` takes the end and end zone of `sides[i]`, which is dropped |
| `removeSwitch(i)`, after a break | always | `sides[i]` is dropped. **No other side changes.** If it was the last one, the feed now ends where the side before ended |

`addSwitch` refusals: `too-many` at 20 sides; `on-switch` when `at` equals a boundary
between two sides; `outside` (with the feed's start and end) when `at` is at or before
the start, or at or after the end; `in-break` otherwise. Both edges of a break are
boundaries, so they give `on-switch`.

Zones: a moved time keeps its zone. In an added switch, the split side's `startZone`
is used for both the new end and the new start; the new side keeps the old `endZone`.
Every time the parent didn't change keeps its exact milliseconds and zone.

`checkSides`, used by the screen and the repository:

| Rule | Issue (`field` / `code`) |
| --- | --- |
| A side with `end <= start` is allowed only if `stored` has a side with the same start and end. Otherwise, first side | `start` / `after-first-switch` |
| otherwise, last side | `end` / `after-last-switch` |
| otherwise | `details.segments` / `zero-length` |
| 1 to 20 sides | `details.segments` / `count` |
| Start or end more than the allowed 5 minutes in the future | `start` or `end` / `future` |
| Start to end longer than 24 h | `end` / `too-long` |

So a 0-second side that is already stored never blocks a save, and no operation or
Start or End change can create a new one.

### 8.3 Typed switch time

The box is the compact one of the catch-up screen (`row-time-box.ts`): digits and an
AM/PM toggle, applied on change, blur or Enter only (ADR 0043 amendment 1). Text is
read with `parseRowTime`. A feed can be long (9 PM to 9:30 AM), and one autumn hour
happens twice, so a typed time can fit **more than once**. Nothing is then chosen for
the parent.

A tap on a box's own AM/PM does not leave the box (`holdPress`): the typed text is not
applied first with the other half, but read with the tapped one.

```ts
// src/ui/view/feed-sides-vm.ts (pure)
/** Every instant strictly between the limits whose clock in `zone` reads the typed time, earliest first.
 *  half null = AM and PM; a 24-hour form ignores half. A candidate in the same UTC minute as
 *  `current` is replaced by `current`, before the limits are applied. */
fittingTimes(typed: TypedTime, half: 'AM' | 'PM' | null, after: UtcMs, before: UtcMs,
             zone: IanaZone, current?: UtcMs): UtcMs[];

// src/time/zones.ts
/** Both instants of a repeated wall time, else the one fromLocal gives (a skipped time moves forward). */
instantsAt(wall: LocalWall, zone: IanaZone): UtcMs[];
```

- **Limits** are those of §8.2, taken from the working list, so they use the **edited**
  Start and End, not the stored ones. The same holds for the Start and End field
  checks: "before the first switch" and "after the last switch" use the switches as
  they now stand. An End or Start on "Now" counts as the current time.
- **Move:** read in the side's `startZone`. **Add:** every side is tried, each between
  its own start and end and in its own `startZone`.
- `half` is `null` until the parent taps AM or PM; after a tap only that half is tried
  (ADR 0043).
- **Over 24 hours.** When the working list spans more than `MAX_INTERVAL_MS` (Start
  and End more than 24 h apart, or both moved that far from the switches, as with a
  wrong year), no times are tried or listed: the box is refused with the over-24-hours
  text until Start and End are corrected, and is then read again.
- **The switch's own time is always a fit** for a move (in the tapped half, if any),
  also where the limits exclude it, so it can be typed back.
- **One fit:** applied at once. **No fit:** nothing changes and the message below
  shows. **Two or more:** nothing changes; under the box, "Which time?" and one button
  per instant, none pressed, labelled like a Timeline time (`clockLabel`): `9:15 PM`
  and `9:15 AM`, or `1:30 AM EDT` and `1:30 AM EST`. A tap applies it.
- A side that already starts in a repeated hour shows the two buttons with its own
  pressed, when both fit, because typing the same digits again changes nothing.
- When Start, End or another side changes, a refused or unanswered box is read again.
- Newer text in a box wins over a "Which time?" button offered for the text before:
  tapping that button does nothing.
- An empty "New switch time" box is ignored and closes.
- **Add in the minute of an existing switch.** Real switches have seconds. A typed time
  whose minute, in that zone, is the minute of a switch or a break edge is refused as
  `on-switch`, so typing the time shown can't make a side of a few seconds. This check
  is in the view model; `addSwitch` itself stays exact.
- **One reading on a switch, others fit** (AM or PM, or the repeated autumn hour):
  nothing is added. The `on-switch` text shows with "Which time?" and a button for each
  reading that fits, **also when there is only one**. After AM or PM is tapped, only
  that half's readings count.
- **Add with no fit.** `fittingTimes` then gives nothing, so the screen takes the reason
  (`outside`, `on-switch`, `in-break`) from `addSwitch` with the typed instant.
- **A time skipped in spring** doesn't exist on that day: no fit, nothing moves.
- The screen refuses any End after now, as it does today. The 5 minutes in `checkSides`
  are only the repository's tolerance.

### 8.4 Messages

| Case | Text |
| --- | --- |
| Unreadable text, or a "from" box emptied | `Type a time like 7:45` |
| Move outside its limits; add at or beyond the feed's ends | `Must be between 9:00 PM and 9:20 PM.` (the limits) |
| Add on a switch (also with "Which time?" for the readings that fit) | `There is already a switch at that time.` |
| Add inside a break | `That time is in a break between sides.` |
| A time skipped when the clocks went forward | `The clocks skipped that time.` |
| 21st side | `A feed can have up to 20 sides.` |
| A time typed with more than 24 h between Start and End; such a Save | `That's over 24 hours. Check the start and end.` |
| A side that does not end after it starts, not the first or last | `Each side must end after it starts.` |
| Start not before the first switch | `The start must be before the first side switch.` |
| End not after the last switch | `The end must be after the last side switch.` |
| End not after Start (checked first, as today) | `The end is before the start.` |
| Changed elsewhere | `The entry changed. Reopen it to review the current values.` |

A refused, unanswered or unreadable box blocks Save, takes the focus, and counts as
unsaved input for the discard question.

### 8.5 Save

The screen opens with `getForEdit('feed', id)` (§4.4) and keeps `localSeq`. It returns
`undefined` for a missing, deleted, other-kind or invalid record, or one whose
`localSeq` is not a safe integer; the screen then
picks today's message with `get` and `editBlock`.

`sidesPatch(stored, working)` decides what is sent:

| Working list against the stored one | Patch |
| --- | --- |
| Equal | no `start`, `end` or `details` |
| Same number of sides; only the first start and/or last end differ | `start` and/or `end`, as today |
| Anything else | `details` with the whole list, all zones explicit, and **no** `start` or `end` (the repository derives them and refuses them beside `details`) |

Location and comment go in the same patch. **Every save of a breast feed** is
`update(id, patch, { ifLocalSeq })`, including one that changes only Start, End, place
or comment. Today `log-edit.ts` sends none. If the entry changed meanwhile, the
repository throws `ConflictError` `entry-changed`: nothing is saved and the screen
shows the message of §8.4. One save, one Undo. **Delete** on this screen sends
the same `localSeq` (`softDelete(id, ifLocalSeq)`) and is refused with the same message.

For a `details` patch on a stopped breast feed, the repository also calls `checkSides`
against the stored sides and throws `ValidationError`, so that a screen mistake can't
get past. The other rules (order, no overlap, future end, running feed) are its
existing ones.

## 9. Verification

V = Vitest, P = Playwright, M = on a phone. The test-engineer may renumber cases that
collide with another branch.

### 9.1 Weight and height

| ID | Level | Case |
| --- | --- | --- |
| F-10.1 | V | Weight only, height only and both are valid; neither, zero, negative, infinite or an unknown unit is refused. An unknown extra key is dropped |
| F-10.2 | V | 12 lb 8 oz stores 12.5 lb. Every tenth of an ounce from 2 lb 0 oz to 60 lb 0 oz is shown as typed; 12.999 lb never shows "16 oz" |
| F-10.3 | V | Ounces 16, ounces without pounds, "12.5" lb with ounces, a comma and a trailing point are refused with their texts; 12.53 lb without ounces is accepted |
| F-10.4 | V | Limits: 2, 60 lb; 1, 27 kg; 10, 48 in; 25, 122 cm accepted, just outside refused. 59.7 in the inch box asks about the unit |
| F-10.5 | V | A stored value outside the limits still loads, shows, exports, imports and takes a comment edit |
| F-10.6 | P | Growth, type, Save: two taps, entry stored with now, Home and the phone's zone; the toast has Undo |
| F-10.7 | P | The boxes start empty; the last weight and last height come from two different entries, and a deleted or future one is skipped |
| F-10.8 | P | Edit the comment only: the stored numbers are identical. Edit a lb entry with Settings on metric: the lb and oz boxes show |
| F-10.9 | P | Save or Delete from a stale edit screen changes nothing and says so |
| F-10.10 | V | Create, update and import rebuild `weight` and `height` field by field: exactly `value` and `unit`; extra, inherited and `__proto__` keys don't reach the store; a missing one is refused |
| F-10.11 | V | 1.7e308 lb, 5e307 kg and 1.7e308 in are refused on write and on import, although finite. The formatters give no `NaN` or `Infinity` for any input |
| F-13.20 | V | Timeline and last readings show lb/oz or kg and in or cm by the setting; stored values don't change with it |
| F-11.50 | V | Growth rows with weight, height and both; the chips appear only on days with that kind |

### 9.2 Outings

| ID | Level | Case |
| --- | --- | --- |
| F-14.1 | V | Validation: both types; running without an end; stopped needs an end; over 24 h refused; an unknown type refused. Rebuild keeps only `type` |
| F-14.2 | P | Two taps from Home start an outing, and a walk. It is stored before anything else happens and survives a reload |
| F-14.3 | P | Change type, start, place and comment while running; Stop; the Timeline shows them |
| F-14.4 | P | Past outing: start and type required, End defaults to now, a typed new place is saved; one with a saved place |
| F-14.5 | V | A second start while one runs is refused, also when an Undo or import would cause it |
| F-14.6 | P | Outing, sleep and feed run together; stopping each leaves the others running; the nap gets no overlap flag |
| F-14.7 | P | Timer card and Stop toast say Outing or Walk; after 24 h the card asks for the end time |
| F-14.8 | V | A damaged running outing appears as a damaged row with its kind and can be stopped or deleted |
| F-14.9 | V | An Undo refused because an outing is running says "Another outing timer is running, so Undo was not applied." |
| F-14.10 | V | A missing start or type on an outing gets the outing texts, not the sleep ones; a sleep's texts don't change |
| F-11.51 | V | On a day with only sleep and diapers there is no Outings or Growth chip; a chosen chip stays when the day changes to an empty one |
| F-16.30 | P | Default place is Home, or the temporary default; the row hides Home; the default for other entries doesn't change |
| D-10.30 | V | Start in New York, stop in Chicago: each end keeps its zone and the length is from UTC. The same over both daylight-saving nights |
| N-09.30 | V | Undo of start, stop, type change and delete |

### 9.3 GPS point (dropped)

Dropped by the PO on 2026-12-23. F-14.20 to F-14.27, D-05.10, D-09.60, P-09.S30 and
P-09.S31 are not reused.

### 9.4 Time outside, Home

| ID | Level | Case |
| --- | --- | --- |
| S-13.20 | V | Sum of an outing and a walk; two overlapping, one inside another, and two that touch are counted once |
| S-13.21 | V | Across home midnight: each day gets its part. A running one counts to now, and only today's part |
| S-13.22 | V | Home-zone day with the phone in another zone; 23 h and 25 h days; deleted entries ignored |
| S-13.23 | P | The line updates on start, each minute, on stop, edit, delete and at midnight; "None yet" without outings |
| S-13.29, N-01.36 | P | At 320 x 568, 375 x 667, 390 x 664 and 390 x 844 the card moves no quick button, with and without outings and a running timer |
| N-01.37, N-03.11 | P | At 390 x 664 and 390 x 844, Sleep is wholly on screen above the nav when Home opens |
| F-14.30 to .35, F-16.67 to .73, F-14.36 | P | Running outing and past form: Location is above Stop or Save, so both wait for the places (#189). They do not move when the places land, are shown at once on a failed read and at 1 s on a read that never ends, and work; places later than that move nothing |
| N-01.35 | P | At 320, 375 and 390 px: Outing and Growth are at least 72 px tall, side by side, one line each, and can be reached above the nav |
| N-03.10 | P | Two taps: Outing, Walk; and Growth, Save |

### 9.5 Files, version 4, birth date and sex

| ID | Level | Case |
| --- | --- | --- |
| N-07.50 | V | Frozen databases of versions 1 to 3 upgrade to 4 with only the version changed, tombstones and a running timer included |
| N-07.51 | V | An error in the middle of the upgrade leaves everything at version 3 |
| N-07.52 | V | Backups of versions 1 to 3 import; a version 4 file and database are refused by a version 3 build |
| D-09.61 | V | CSV: old columns unchanged, four new ones at the end, outing `subtype` and `duration_min` |
| D-09.62 | V | JSON round trip of both kinds, tombstones and a running outing; the preview counts and the deletion warning name them |
| S-07.1 | V | `baby` accepts a real date with `female` or `male`, and `null`. Refused: 30 February, `2026-2-1`, a number, another sex, a missing or third key, a string or array value |
| S-07.2 | V | `rebuildSetting` returns a `baby` object with exactly the two keys; extra, inherited and `__proto__` keys are dropped. Other settings come out as before |
| S-07.3 | V | JSON round trip keeps it; CSV has neither value. The preview line, with both values, shows when the file adds it, not for `null`; a phone's own value or clearing is kept |
| S-07.4 | V | `setBaby` refuses an invalid value and writes nothing; `null` clears and keeps the record; `getBaby` gives `null` for an invalid stored value |
| S-07.5 | P | Settings shows the line and Clear only when a value is stored; Clear asks, then stores `null`. Neither value is on the Settings screen or in the console |

N-07.34 of the data-model design (raw records after an upgrade in WebKit) also runs for
version 4.

### 9.6 Sides of a feed

Made-up feeds, America/New_York, 2027-01-14 unless said otherwise:

- **A:** Left 9:00 to 9:10 PM, Right 9:10 to 9:20, Left 9:20 to 9:31.
- **B** (break): Left 9:00 to 9:10 PM, Right 9:30 to 9:40.
- **C** (long): Left, 9:00 PM to 9:30 AM next day.
- **D** (autumn): Left, 2026-11-01, 12:50 AM EDT (04:50Z) to 2:10 AM EST (07:10Z).

Levels "V, P" mean a unit case and a screen case under the same ID.

| ID | Level | Case |
| --- | --- | --- |
| F-07.40 | V | `setSide`, `moveSwitch`, `addSwitch`, `removeSwitch` on feeds of 1, 2 and 4 touching sides, A among them: moving A's first switch to 9:12 gives 9:00–9:12, 9:12–9:20, 9:20–9:31. Every other time and zone is unchanged to the millisecond, and the input list is unchanged |
| F-07.41 | V | `moveSwitch` on or outside its limits gives `outside` with the limits. `addSwitch` gives `outside`, `on-switch`, `in-break` and `too-many` (20 sides) as in §8.2 |
| F-07.42 | V | On B, moving side 2 changes only its start, the limits being 9:10 and 9:40. A break before a side stays when a later switch moves. A stored 0-second side elsewhere gives no issue |
| F-07.43 | V | Repository: a `details` patch with a new 0-second side (Start on the first switch, End on the last, a switch on its neighbour), a future end, an overlap, 21 sides, more than 24 h, or on a running feed, throws and leaves the record unchanged. A stored 0-second side passes |
| F-07.44 | V | Zones: a feed that started in one zone and ended in another keeps them; a new switch takes the start zone of the side it splits; untouched times in the repeated hour keep their instant |
| F-07.45 | P | From the Timeline: swap a wrong side, move a switch, add a forgotten one, remove a mistaken one; the row shows the new minutes; one Undo restores the feed |
| F-07.46 | P | Start, End, sides, place and comment changed together are one save. An emptied or unreadable "from" box blocks Save with its text; an empty "New switch time" box doesn't |
| F-07.47 | P | The sides are changed, and the feed is changed in another tab: Save stores nothing and shows the message |
| F-07.48 | V, P | Removing a side after a break. On B, removing side 2 leaves Left 9:00–9:10, totals `10:00` and `0:00`, End 9:10 (never 40 min of Left). With a later touching side, only the removed side goes. `setSide` and `removeSwitch` never enlarge the time covered by sides, on any of A, B and a feed with several breaks |
| F-07.49 | V, P | On C, `fittingTimes` for 9:15 gives 9:15 PM and 9:15 AM; with `PM`, one; "21:15", one. A candidate in the same UTC minute as `current` comes back as `current`, to the millisecond. On screen: two buttons, nothing changes and Save is blocked until one is tapped; the tapped one is applied |
| F-07.50 | V, P | On D, 1:30 gives 05:30Z and 06:30Z, labelled EDT and EST; `PM` gives none. After adding a switch at one of them, the new side shows both buttons with its own pressed, and picking the other moves it one hour |
| F-07.51 | V, P | Limits follow the edited Start and End: with End moved later, a switch after the old end is accepted and a box refused before is read again; with Start moved later, a switch before it is refused, naming the new Start. Start on or after the first switch, and End on or before the last, show their texts and block Save |
| F-07.52 | P | With the entry changed elsewhere, a save that changes only Start, only End, only the place or only the comment stores nothing |
| F-07.53 | P | The totals line changes with each side, switch, removal, Start and End change before Save; nothing is stored until Save; `0:00` shows for a side no longer used |
| F-07.54 | V | `getForEdit` gives the entry and its `localSeq`; `undefined` for a missing, deleted, other-kind or invalid record |
| F-07.55 | V | `sidesPatch`: unchanged gives `null`; only Start, only End or both give `start`/`end`; any other change gives `details` alone, also a removal that moves the end |

### 9.7 Phone checks

F-14.M1 to F-14.M4 were GPS checks and are dropped.

| ID | Check |
| --- | --- |
| F-14.M5 | One real outing of an hour with the phone locked, one with a sleep running beside it |
| F-10.M1 | iPhone: the lb, oz and in boxes open the number keypad with a decimal point; Save stays reachable |
| D-09.M5 | JSON backup with a made-up outing and growth entry: save, import on the other phone |
| N-07.M4 | The version 4 update on both phones, at the separate test host (decision 318) |
| N-07.M5 | Before version 4 is merged: each phone's export, and each browser's, shows app version 0.2.0 or later (the release with #112 part 1 and #153), and passes the import check |

## 10. Tasks and order

| Task | Contents | Merge |
| --- | --- | --- |
| **#57** | §8: `feed-sides.ts`, `feed-sides-vm.ts`, `instantsAt`, `getForEdit`, the edit screen. F-07.40 to .55 | **Now** |
| **#153** | Reload guard (§2.1); designed in data-model-and-storage.md §7.4.8 | Before #156b, **in an earlier deploy** |
| **#156a** | Move the number helpers out of `log-care.ts`; freeze the version 3 fixtures, unless #112 part 2 does | **Now**, but after #149, which changes the same file |
| **#156b** | Version 4: both kinds and `baby` (§2, §2.3 with preview line and Clear), field-by-field rebuild, finite checks, step, import, export, §7.4. Security review. F-10.10, .11, N-07.50 to .52, S-07.1 to .5 | After §2.1's conditions |
| **#156c** | Growth form, Home button, Timeline | With or after #156b |
| **#157a** | Outing timer, past form, edit, Timeline, Undo and issue texts, chips, Home button | After #156b |
| **#158** | `outsideMs` and the Home line | After #157a |

#157b (GPS point) is dropped. #156b to #158 can be built and reviewed on branches while
#112 and #153 are under way. Only their merge has to wait. #156b and #156c should go
out together, so that the one slow opening brings something the parents can use. The
later tasks need no new version.

#156b and #156c go out together (PM). The growth form and its edit screen are #156c.
The outing screens are #157; until then the `#/log/outing` routes show the placeholder
screen.

### 10.1 Changes needed in other documents

`data-model-and-storage.md` is being changed on another branch, so these are listed only:

- §2.2 and §2.4: the two kinds; growth is a point, outing an interval with a timer.
- §2.5: the `baby` setting.
- §5.1: the rules of §2. §5.3: `outsideMs`.
- §6.2: the repository functions of §4.4 and §2.3; a `details` patch can't create a
  0-second side.
- §7: a section for version 4. §7.4.5 rule 6: the version 3 fixtures then exist.
- §9: the new files.

For the tasks that build them: `export-import.md` (columns, preview line, counts),
`timeline.md` (rows, chips), `entry-logging-ui.md` (screens, editing sides),
`wireframes.md` (Home grid) and `traceability.md`.

### 10.2 Requirement trace

| Requirement | Where |
| --- | --- |
| F-10 (weight, height), F-13 | §2, §3, §7.1; F-10.1 to .11, F-13.20 |
| F-14 | §2, §4; F-14.1 to .10 (.20 to .27 dropped) |
| F-04, F-06 | §4.1, §4.2: a timer that survives closing, times that can be edited; F-14.2, .3 |
| F-07, F-01 | §7.1, §8; F-07.40 to .55, F-10.8 |
| F-08, F-16, F-19 | §3, §4.3; F-16.30 |
| F-11 | §7.1; F-11.50, .51 |
| F-22 | §7.2: unchanged |
| S-13 (time outside) | §6; S-13.20 to .23 |
| S-07 | §2.2, §2.3; S-07.1 to .5 (curves are Phase 4) |
| S-09 (later) | §2.2: data only |
| D-01, D-03, D-04, D-05, D-07 | §2, §2.1, §2.3; N-07.50, .51 |
| D-09 | §7.3; D-09.61, .62, S-07.3 |
| D-10, D-11 | §4.2, §6, §8; D-10.30, S-13.21, .22, F-07.44, .50 |
| P-09 | §2.3: no birth date or sex in messages; S-07.5 |
| N-01, N-03 | §6; N-01.35, N-03.10 |
| N-07, N-04 | §2.1; N-07.50 to .52, .M4, .M5 |
| N-09 | §4.2, §8.5; N-09.30, F-07.45 |

## 11. The PO's answers (2026-12-23)

1. **GPS point:** dropped, from F-14 itself. No GPS in any file either.
2. **Birth date and sex:** yes, reserve the setting in version 4; ask for the values
   in Phase 4 (§2.3).
3. **Pumping:** no space is reserved in version 4.
4. **Limits:** 2 to 60 lb, 10 to 48 in, 1 to 27 kg, 25 to 122 cm, on new or changed
   entries; stored and imported ones are not limited.
5. **An outing's place** starts as Home, or the temporary default. Home means no place
   was named.
