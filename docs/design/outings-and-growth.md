# Design: weight and height, outings, time outside, feed sides (Phase 3, #155)

Status: proposed. Scope is PO decision 322: weight and height (F-10, #156),
outings and walks (F-14, #157), time outside today (S-13, #158), and editing the
sides of a stopped breast feed (F-07, #57). Pumping, custom event types, the PIN
lock and all Phase 4 statistics are outside it.

Decisions: ADR 0051 (weight and height), 0052 (outings), 0053 (GPS point),
0054 (feed sides). Questions for the PO are in §11. Three of them must be answered
before version 4 ships, because a released version's fields can't be changed or
removed (ADR 0049).

Examples and tests use made-up data only. GPS test points use latitude and
longitude between 0 and 1, which is open sea. A real place never goes in this repo.

## 1. Overview

| Piece | What changes | Storage |
| --- | --- | --- |
| Weight and height | New kind `growth`: one entry holds a weight, a height or both | version 4 |
| Outings | New kind `outing`: a live timer, or a past entry with start and end | version 4 |
| GPS point | Optional field on an outing, off by default | version 4 (field), one device setting |
| Time outside | One line on Home, computed from outings | none |
| Feed sides | Edit screen of a stopped breast feed | none |

```
Home ──tap──> Growth form ──────────────> entries.create ──┐
     ──tap──> Outing chooser ──tap──────> entries.startOuting ──> IndexedDB (D-01)
                    │                          │ saved first
                    │                          └─> GPS request, only if turned on
                    │                                 └─> entries.addOutingGps, or nothing
                    └─ Past outing… ────> entries.create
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

// ADR 0052, 0053. An interval, with a timer like sleep.
type GpsPoint = { lat: number; lon: number; accuracyM: number };
type OutingDetails = { type: 'outing' | 'walk'; gps: GpsPoint | null };  // 'walk' shows as "Walk / hike"
```

Validation (`validateEntry`, the same in every mode):

| Field | Rule |
| --- | --- |
| `details.weight`, `details.height` | `null`, or a finite value above 0 with a known unit. Both `null`: `details` / `required` |
| `growth` | `end` null, `running` 0 |
| `details.type` | `outing` or `walk` |
| `details.gps` | `null`, or `lat` −90 to 90 and `lon` −180 to 180, each with at most 3 decimals, and `accuracyM` a whole number from 0 to 1,000 |
| `outing` | The timer rules of sleep (`validateTimerEnd`), and the 24 h limit |
| Zones | The existing `checkZone`, as for sleep. The stricter named-zone rule of medicine isn't used, so a phone that reports an odd zone can never block Stop |

The range check for weight and height is on the form only (§3), so old or imported
values always load (the pattern of ADR 0048).

### 2.1 Version 4 [N-07, D-07, D-09]

`SCHEMA_VERSION` becomes 4, once for the whole phase. The stores and indexes are
those of version 3. The step `migrations/v004.ts` only sets `schemaVersion: 4`; there
is no old data to convert. The importer uses the same step, so version 1 to 3 backups
still import. A version 3 app refuses a version 4 database and a version 4 file.

Both kinds and the GPS field go into the first version 4 release, even if their
screens arrive in later deploys. Otherwise the second one would need a version 5.

**Conditions before any version 4 code is merged to `main`** (a merge deploys):

1. #112 part 1 has been live for at least one deploy, and both parents have opened it.
2. #112 part 2 and #153 are merged before it or in the same deploy.
3. The parents have tested the update on their phones (decision 318), and a JSON
   backup from the phone in use passes the import check.
4. Version 3's schema and sample export are frozen as fixtures (they don't exist yet).
5. PO questions 1 to 3 are answered (§11).

### 2.2 What Phase 4 will need

- **S-09** (time outside, number of outings, most-visited places): type, times and
  location are enough. An outing whose place is Home is left out of "most-visited".
- **S-07** (percentile curves): the tables are by sex and age, in kg and cm. Values are
  stored as entered and converted without rounding, so precision is enough. **The app
  doesn't store the baby's birth date or sex** (question 2). Under 2 years the tables
  use length lying down, from 2 years standing height; age decides which, so the entry
  needs no extra field. The form's label is "Height (length)".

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
- **Pounds and ounces.** Ounces may have decimals, from 0 to below 16. With ounces, the
  pounds must be a whole number. With ounces empty, decimal pounds are accepted, since
  some scales show them. Stored value: `lb + oz / 16`.
- **Showing pounds:** `tenths = round(value × 160)`, then `floor(tenths / 160)` lb and
  `(tenths mod 160) / 10` oz. This gives back any tenth of an ounce that was typed, and
  can never show "16 oz".
- **Limits, checked on Save**, limits included, nothing rounded:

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
- Two taps: Growth, Save. Typing isn't a tap (N-03).

Shared code: `decimal()` and `numberHint()` move from `log-care.ts` to
`src/ui/view/number-text.ts`. New pure code: `src/domain/growth.ts` (parse, format,
convert) and `src/ui/view/growth-vm.ts` (checks and texts).

## 4. Outings [F-14, F-04, F-06, F-16, F-19, D-10, N-03]

### 4.1 Screens

| Route | Screen |
| --- | --- |
| `#/log/outing` | Chooser: Time, `[Outing]` `[Walk / hike]`, "Past outing…", Optional. A tap on either type saves a running outing at once |
| `#/log/outing/<id>`, running | Type, big timer, Started (Change), Location, Ended, Stop and save, Delete, Optional (GPS line, Comment). Every control saves as it is used |
| `#/log/outing/past` | Start, End (default Now), Type, Location, Save, Optional (Comment). Start and type are required |
| `#/log/outing/<id>`, stopped | The edit screen: Start, End, Type, Save, Delete, Optional (GPS line, Location, Comment) |

Location stands above Stop or Save on the running and past screens, because F-14 makes
it a main field. `createEntryFields` gets an option for that; other forms stay as they are.

The running screen follows `log-sleep-run.ts`: the same write queue (ADR 0026), Started
change, unreadable-time and unfinished-place rules. If one is already running, the
chooser shows its card (Stop, Open) instead of the two type buttons. It has no "Stop it
and start new"; the card's own Stop does that.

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
- **Undo** of a start deletes the outing, Undo of a stop makes it run again, as today.

### 4.3 Location [F-16, F-19]

An outing starts with the same default as every entry: the temporary default if set,
otherwise Home. Saved places, "+ New" and "Use for all new entries until I clear it"
work as elsewhere. Starting an outing never changes the default for other entries.

Home on an outing means "no other place named". The Timeline already hides Home, so the
row just reads "Walk · 45m". This follows F-16 as written and keeps two taps.

### 4.4 Repository

```ts
startOuting(type, input?: TimerInput): Promise<WriteResult>;
/** Merges inside the transaction, so a type change can't wipe a point that just arrived. */
updateOutingDetails(id, part: { type?: OutingType; gps?: null }, opts?: { joinUndo?: UndoToken }): Promise<WriteResult>;
/** §5.2. True when the point was stored. */
addOutingGps(id, point: GpsPoint, startedAt: UtcMs, fixAt: UtcMs): Promise<boolean>;
/** The valid, live row and its localSeq, for edits that check for a newer change (ADR 0038). */
getForEdit(kind, id): Promise<{ entry: Entry; localSeq: number } | undefined>;
```

`startTimer` accepts `'outing'`; `stopTimer`, `create`, `softDelete` and `undoLast` work
with it as they are, apart from §5.4. Edits of growth and outing entries send
`ifLocalSeq`.

## 5. GPS point [F-14, P-01, P-09, D-09, D-05]

This is the most sensitive data in the app, and an outing usually starts at the front
door. So the point is most often **our home**. ADR 0053 has the options. It is a task of
its own, built last, so the PO can drop it without holding anything up.

### 5.1 What leaves the phone

| Who | What |
| --- | --- |
| The app | Nothing. It asks the browser and stores the answer in IndexedDB. `connect-src 'none'` stays. There is no map and no link to one, since a map link would send the point to another service |
| The phone | To find its position, iPhone and Android use satellites and also nearby Wi-Fi and cell towers, through Apple's or Google's location service. Both companies say they collect data about nearby Wi-Fi and cell towers from phones with this on, not tied to a person |

So P-01 and P-09 hold for the app's own data and code, but the app can't promise that a
position lookup uses no network. The page's security policy doesn't cover it either.
The phone does this for every app that uses location. The PO decides whether that is
acceptable (question 1).

How it is limited:

- Off by default, per phone. The setting `outingGps` is in `deviceMeta`: never synced,
  never exported.
- One request per started outing. Never tracking (`watchPosition`), never in the
  background, never for a past outing.
- `enableHighAccuracy: true` asks for satellites where the phone has a choice. It is
  only a hint. On Android, turning off Google "Location Accuracy" makes the phone use
  satellites and sensors only. On iPhone we found no such switch.

### 5.2 Flow

1. **Turning it on.** Settings has a switch, "Save a GPS point when an outing starts",
   with this text: "Stored on this phone and in JSON backups. To find where you are,
   the phone may use Apple's or Google's location service. The app itself sends
   nothing." Turning it on asks for one position, which is thrown away. This makes the
   permission question come up here, not at the door. If the answer is no, the switch
   goes back to off and says where to allow it.
2. **Start** saves the outing with `gps: null`. Only after the save is done, and only if
   the setting is on and the start is at most 5 minutes from now, the app asks for a
   position (timeout 30 s, cached position up to 60 s old). Nothing waits for it. The
   request belongs to the app, not the screen, so leaving the screen doesn't cancel it.
3. **A usable answer** is rounded to 3 decimals (about 100 m) and given to
   `addOutingGps`. It writes only if the outing exists, isn't deleted, has no point,
   still has the same start, and the position is within 5 minutes of that start.
   Otherwise nothing is written. The outing may already be stopped.
4. **Refused, no position, timeout, or accuracy worse than 1,000 m:** the outing stays
   without a point. There is no retry, no toast and no change to the setting.

The running screen shows one line in the Optional group, so that nothing above Stop
moves: "Getting a GPS point…", then "GPS point saved" or "No GPS point". With the
setting off there is no line. An own timer of 35 s ends the first text, in case the
browser never answers.

`addOutingGps` is a background write, so it must not take over Undo. If the Undo slot
names this outing and is current, the slot is kept and follows the new `localSeq`. Any
other slot stays untouched. An Undo that restores an earlier state may drop the point.

The app doesn't use `navigator.permissions`: on iPhone it can report "prompt" although
the site is allowed (WebKit bug 333241, open).

### 5.3 Shown and removed

- Timeline row: the words "GPS point", never the numbers.
- Edit and running screen: the point as text, for example "0.123, 0.456 (within about
  100 m)", and **Remove GPS point**. The distance shown is the larger of 100 m and
  `accuracyM`. A point can be removed but never typed or added.
- Removing sets `gps: null` in a normal write with Undo. Files that were already
  exported keep the point; the app can't change those.

### 5.4 Deleting an outing

A deleted entry stays in storage and in JSON backups as a tombstone (D-05). A deleted
outing would keep our home's position there for good. So every write that deletes an
outing also sets `gps: null`: delete, and Undo of a start. Undo of the delete restores
the entry from the Undo slot, point included. Other kinds behave as today.

### 5.5 Never logged

Coordinates never appear in the console, toasts, error text, import problem lists or
file names. Only `src/ui/geo.ts` may touch `navigator.geolocation`. It returns a rounded
point or a fixed reason word, and drops the browser's error text. Tests scan for this.

Permission is given to the whole web address, so any other page on the same
`github.io` host would have it too. Phase 2 hosting on the Pi ends that.

## 6. Home [S-13, N-01, N-03, D-10, D-11]

**Buttons.** One new row at the bottom of the quick-log grid, two equal halves, 72 px:

```
[ Feed ]    [ Solids ]
[       Sleep        ]
[       Diaper       ]
[ Meds ]    [ Temp   ]
[ Outing ]  [ Growth ]     <- new; a single button takes the full row
```

The 3 × 3 grid in the wireframes would shrink Sleep and Diaper and move every button the
parents already know. Pumping can take the next row when it is built.

**Time outside.** A one-line card after Diapers: "Outside today" with "1 h 20 min" or
"None yet". It is always there, so the buttons don't jump when the first outing starts.
A running outing also has its timer card on top, like the other timers.

`summarizeDay` gets `outsideMs`:

1. Take the day's live outings, of both types.
2. Cut each to the home-zone day, and to now. A running one ends now.
3. Merge those that overlap, then add up.

So a walk from 11:30 PM to 12:30 AM gives 30 minutes to each day, and two overlapping
outings are not counted twice. Phase 4 uses the same function per day for S-09. The day
length is 23 or 25 h on daylight-saving days (`dayBounds`). `listByDay` already returns
running entries and entries that started the day before, so there is no new query.

## 7. Timeline, edit, catch-up, files

### 7.1 Timeline, edit, delete, undo [F-07, F-11, N-09, D-11]

| Kind | Row title | Details |
| --- | --- | --- |
| Growth | `Growth · 12 lb 8 oz · 23.5 in` (only what was measured) | place, parent, local time |
| Outing, stopped | `Walk · 45m` or `Outing · 1h 5m` | "GPS point" if any, place, parent, local time |
| Outing, running | `Walk · running` | "45m so far", then as above |

New filter chips "Outings" and "Growth" appear only on days that have them, like Meds
and Temp. Weight and height show in the Settings unit. Edit, Delete, Undo and local time
work as for the other kinds.

### 7.2 Catch-up [F-22]

Not extended. F-22 doesn't say which kinds a row may have, and solids, medicine and
temperature aren't there either. One past outing has its own form, and growth is
measured rarely. `BATCH_KINDS` stays as it is.

### 7.3 JSON and CSV [D-09, P-09]

- **JSON** carries both kinds completely, GPS points included, so a restore loses
  nothing. With at least one point the panel says: `This private backup contains the
  full care records, with 3 GPS points of where outings started.`
- **CSV** leaves the points out, because a spreadsheet is the file most likely to be
  handed to someone. With at least one point its note adds: `GPS points are only in the
  JSON backup.` `ExportCounts` gets a `gpsPoints` count for both texts.
- **New CSV columns**, appended at the end (ADR 0037): `weight_value`, `weight_unit`,
  `height_value`, `height_unit`. Pounds are decimal there. An outing uses the existing
  `subtype` (`outing` or `walk`) and `duration_min`.
- **Import** of versions 1 to 4 works through the step chain. The import screen counts
  and names both kinds, as "Growth" and "Outings". A running outing in a file follows
  the existing rule: never two running of one kind.

### 7.4 Every place that lists kinds by hand

"Silent" means the compiler doesn't complain and the app shows something wrong.

| File | Without a change |
| --- | --- |
| `domain/types.ts`, `rebuild.ts`, `validate.ts` | Compile error, or details not checked (**silent**) |
| `ui/router.ts` `KINDS`, `VARIANTS` | The route opens Home (**silent**) |
| `ui/screens/log.ts` | Placeholder screen (**silent**) |
| `ui/screens/log-edit.ts` `partFor` | "Couldn't load this entry" (**silent**) |
| `ui/view/entry-form-vm.ts` `editBlock` | Calls the entry unreadable (**silent**) |
| `ui/view/timer-vm.ts` `buildTimerCard` | A running outing is titled "Bottle" (**silent**) |
| `ui/components/timer-card.ts` | Stop says "Breast feed stopped" (**silent**) |
| `ui/components/running-writes.ts` | Compile error |
| `ui/view/timeline-vm.ts` | `rowVm`: a new kind is treated as sleep. `damagedRowVm`: no kind word. `canStopDamaged`: no Stop (**silent**). `KIND_WORD`: compile error |
| `ui/screens/home.ts` | No button (**silent**) |
| `ui/view/import-vm.ts` | Kind left out of counts and the deletion warning (**silent**) |
| `io/envelope.ts` `EntryCounts` | New kinds go in the optional part |
| `io/export-csv.ts` | Empty cells (**silent**) |
| `repo/entries.ts` `startTimer`, `DetailsInput` | Compile error |
| `ui/view/issue-text.ts` | "Choose nap or night." for a missing outing type (**silent**) |

## 8. Edit the sides of a stopped breast feed (#57) [F-07, F-01, N-09, D-10]

No storage change, so this can be built and merged now. ADR 0054.

The edit screen keeps Start and End (ADR 0042). Under the side totals, **Edit sides**
opens the list:

```
Left    from 9:00 PM                      <- follows Start
Right   from [ 9:12 ][PM]   [Remove]
Left    from [ 9:20 ][PM]   [Remove]
[+ Add switch]                            ends 9:31 PM  <- follows End
```

| Action | Effect on the sides |
| --- | --- |
| Tap Left or Right | Changes that side only |
| Change a "from" time | Moves the switch: the side before ends there, this one starts there |
| Remove | The side before runs on to the end of the removed one |
| Add switch, type a time | Splits the side running at that time; the new part is the other side |

Rules:

- A switch time must lie strictly between the switches or ends around it. The message
  names them: `Must be between 9:00 PM and 9:20 PM.` The typed time takes the AM or PM
  that fits between them. The box is the compact one of the catch-up screen.
- If there is a break before a side (possible from catch-up or an import), moving
  "from" changes only this side's start, and the row shows "break before this". A time
  inside a break can't be used for a new switch. The end of a side before a break
  can't be moved on its own.
- Start before the first switch, End after the last one, no future end, 1 to 20 sides,
  no overlap: as in ADR 0042 and ADR 0011.
- A side whose times the parent didn't change keeps its exact milliseconds and zones,
  even if it is 0 seconds long. A moved time keeps its zone. A new switch takes the
  start zone of the side it splits.
- A running feed isn't edited here.

**Write.** If any side changed, the screen builds the whole list, including changed
Start and End, and sends one `update` with `details` and `ifLocalSeq`. If only Start or
End changed, it sends what it sends today. One save, one Undo. If the feed was changed
elsewhere meanwhile, nothing is saved and the screen asks to reopen it. The repository
applies the ADR 0042 rules to this patch too, so that a screen mistake can't get past.

New pure module `src/domain/feed-sides.ts`: `setSide`, `moveSwitch`, `addSwitch`,
`removeSwitch`, `checkSides`. Each takes a list and returns a new one. The screen passes
explicit zones for every side, because the repository fills missing zones by position,
which would be wrong after an insert.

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
| F-10.9 | P | An edit from a stale screen saves nothing and says so |
| F-13.20 | V | Timeline and last readings show lb/oz or kg and in or cm by the setting; stored values don't change with it |
| F-11.50 | V | Growth rows with weight, height and both; the chips appear only on days with that kind |

### 9.2 Outings

| ID | Level | Case |
| --- | --- | --- |
| F-14.1 | V | Validation: both types; running without an end; stopped needs an end; over 24 h refused; an unknown type refused |
| F-14.2 | P | Two taps from Home start an outing, and a walk. It is stored before anything else happens and survives a reload |
| F-14.3 | P | Change type, start, place and comment while running; Stop; the Timeline shows them |
| F-14.4 | P | Past outing: start and type required, End defaults to now, a typed new place is saved; one with a saved place |
| F-14.5 | V | A second start while one runs is refused, also when an Undo or import would cause it |
| F-14.6 | P | Outing, sleep and feed run together; stopping each leaves the others running; the nap gets no overlap flag |
| F-14.7 | P | Timer card and Stop toast say Outing or Walk; after 24 h the card asks for the end time |
| F-14.8 | V | A damaged running outing appears as a damaged row with its kind and can be stopped or deleted |
| F-16.30 | P | Default place is Home, or the temporary default; the row hides Home; the default for other entries doesn't change |
| D-10.30 | V | Start in New York, stop in Chicago: each end keeps its zone and the length is from UTC. The same over both daylight-saving nights |
| N-09.30 | V | Undo of start, stop, type change and delete |

### 9.3 GPS point

| ID | Level | Case |
| --- | --- | --- |
| F-14.20 | P | Setting off (default): no position is ever asked for, starting, stopping or editing |
| F-14.21 | P | On and allowed: the outing is stored first with no point, then with one of 3 decimals; type and place changes made meanwhile are kept |
| F-14.22 | P | Refused, unavailable, timeout, never answered, accuracy 1,001 m: the outing is saved, no point, no toast, Stop works; the line ends as "No GPS point" |
| F-14.23 | P | Turning the setting on asks once and stores no position; a refusal turns it off again |
| F-14.24 | V | `addOutingGps` writes nothing for a deleted, missing or re-timed outing, one that has a point, or a position more than 5 minutes from the start. It does write for a stopped one |
| F-14.25 | V | Start, then log a diaper, then the point arrives: Undo still removes the diaper. Point right after start: Undo removes the outing |
| F-14.26 | P | A past outing or a start more than 5 minutes back asks for no position |
| F-14.27 | P | Remove GPS point, then Undo; the edit screen offers no way to add one |
| D-05.10 | V | Deleting an outing, and Undo of its start, leave a tombstone without a point; Undo of the delete brings it back |
| D-09.60 | V | JSON round trip keeps the point; the CSV has no coordinates in any cell; both notes appear only when there is a point |
| P-09.S30 | V | Source scan: `geolocation` only in `src/ui/geo.ts`; no `watchPosition`, map address or `geo:` link; the security policy is unchanged |
| P-09.S31 | P | With a point: no request leaves the page, and no console output, toast or problem text contains the coordinates |

### 9.4 Time outside, Home

| ID | Level | Case |
| --- | --- | --- |
| S-13.20 | V | Sum of an outing and a walk; two overlapping, one inside another, and two that touch are counted once |
| S-13.21 | V | Across home midnight: each day gets its part. A running one counts to now, and only today's part |
| S-13.22 | V | Home-zone day with the phone in another zone; 23 h and 25 h days; deleted entries ignored |
| S-13.23 | P | The line updates on start, each minute, on stop, edit, delete and at midnight; "None yet" without outings |
| N-01.35 | P | At 320, 375 and 390 px: Outing and Growth are at least 72 px tall, side by side, one line each, and can be reached above the nav |
| N-03.10 | P | Two taps: Outing, Walk; and Growth, Save |

### 9.5 Files and version 4

| ID | Level | Case |
| --- | --- | --- |
| N-07.50 | V | Frozen databases of versions 1 to 3 upgrade to 4 with only the version changed, tombstones and a running timer included |
| N-07.51 | V | An error in the middle of the upgrade leaves everything at version 3 |
| N-07.52 | V | Backups of versions 1 to 3 import; a version 4 file and database are refused by a version 3 build |
| D-09.61 | V | CSV: old columns unchanged, four new ones at the end, outing `subtype` and `duration_min` |
| D-09.62 | V | JSON round trip of both kinds, tombstones and a running outing; the preview counts and the deletion warning name them |

N-07.34 of the data-model design (raw records after an upgrade in WebKit) also runs for
version 4.

### 9.6 Sides of a feed

| ID | Level | Case |
| --- | --- | --- |
| F-07.40 | V | `setSide`, `moveSwitch`, `addSwitch`, `removeSwitch` on feeds of 1, 2 and 4 sides: result, totals, and every other time and zone unchanged to the millisecond |
| F-07.41 | V | A switch on or outside its neighbours is refused; so are a 21st side and a time inside a break |
| F-07.42 | V | A break stays when a switch after it moves. A 0-second side elsewhere doesn't block the save |
| F-07.43 | V | Repository: a sides patch with a bad Start, a future End, an overlap or a running feed saves nothing |
| F-07.44 | V | Zones: a feed that started in one zone and ended in another keeps them; a new switch takes the zone of the side it splits; a switch in the repeated hour of a daylight-saving night keeps its instant if untouched |
| F-07.45 | P | From the Timeline: swap a wrong side, move a switch, add a forgotten one, remove a mistaken one; the row shows the new minutes; one Undo restores the feed |
| F-07.46 | P | Start, End, sides and comment changed together are one save; an empty or unreadable time blocks Save and says why |
| F-07.47 | P | The feed changed in another tab: nothing is saved and the screen says to reopen it |

### 9.7 Phone checks

| ID | Check |
| --- | --- |
| F-14.M1 | iPhone, installed app: does the permission question come up when the switch is turned on, does it say which app asks, and is it asked again after closing the app, a restart and an app update? |
| F-14.M2 | iPhone: refuse, then allow later in iOS Settings; find where that setting is for a home-screen app and use those words in the app. Try Precise Location off |
| F-14.M3 | Both phones: start indoors, at the door, in airplane mode and with location off; lock the phone right after Start. The outing is always saved and Stop always works |
| F-14.M4 | Android: with Google "Location Accuracy" off, does a point still arrive? |
| F-14.M5 | One real outing of an hour with the phone locked, one with a sleep running beside it |
| F-10.M1 | iPhone: the lb, oz and in boxes open the number keypad with a decimal point; Save stays reachable |
| D-09.M5 | JSON backup with a made-up outing and growth entry: save, import on the other phone |
| N-07.M4 | The version 4 update on both phones, at the separate test host (decision 318) |

M1 to M4 can't be proven by an emulator. The public WebKit report on this (bug 333241)
is open and doesn't settle whether an installed app asks again after a restart.

## 10. Tasks and order

| Task | Contents | Merge |
| --- | --- | --- |
| **#57** | §8, with `getForEdit` | **Now** |
| **#156a** | Move the number helpers out of `log-care.ts`; freeze the version 3 fixtures, unless #112 part 2 does | **Now**, but after #149, which changes the same file |
| **#156b** | Version 4 for both kinds: shapes, validation, step, import, export, §7.4. Security review | After §2.1's conditions |
| **#156c** | Growth form, Home button, Timeline | With or after #156b |
| **#157a** | Outing timer, past form, edit, Timeline, Home button | After #156b |
| **#158** | `outsideMs` and the Home line | After #157a |
| **#157b** | GPS point and its setting. Security review, phone checks M1 to M4 | Last; only if the PO keeps it |

#156b to #158 can be built and reviewed on branches while #112 is under way. Only their
merge has to wait. #156b and #156c should go out together, so that the one slow opening
brings something the parents can use. The later tasks need no new version.

### 10.1 Changes needed in other documents

`data-model-and-storage.md` is being changed on another branch, so these are listed only:

- §2.2 and §2.4: the two kinds; growth is a point, outing an interval with a timer.
- §2.5: `deviceMeta` key `outingGps`; the `baby` setting if question 2 is a yes.
- §5.1: the rules of §2. §5.3: `outsideMs`.
- §6.2: the four repository functions of §4.4; a deleted outing loses its point.
- §7: a section for version 4. §7.4.5 rule 6: the version 3 fixtures then exist.
- §9: the new files.

For the tasks that build them: `export-import.md` (columns, notes, counts),
`timeline.md` (rows, chips), `entry-logging-ui.md` (screens, "no geolocation" note),
`wireframes.md` (Home grid), `vv-plan.md` and `traceability.md`.

### 10.2 Requirement trace

| Requirement | Where |
| --- | --- |
| F-10 (weight, height), F-13 | §2, §3, §7.1; F-10.1 to .9, F-13.20 |
| F-14 | §2, §4, §5; F-14.1 to .27 |
| F-04, F-06 | §4.1, §4.2: a timer that survives closing, times that can be edited; F-14.2, .3 |
| F-07 | §7.1, §8; F-07.40 to .47, F-10.8 |
| F-08, F-16, F-19 | §3, §4.3; F-16.30 |
| F-11 | §7.1; F-11.50 |
| F-22 | §7.2: unchanged |
| S-13 (time outside) | §6; S-13.20 to .23 |
| S-07, S-09 (later) | §2.2: data only |
| D-01, D-03, D-04, D-05, D-07 | §2, §5.4; D-05.10 |
| D-09 | §7.3; D-09.60 to .62 |
| D-10, D-11 | §4.2, §6; D-10.30, S-13.21, .22 |
| P-01, P-09 | §5; P-09.S30, .S31 |
| N-01, N-03 | §6; N-01.35, N-03.10 |
| N-07 | §2.1; N-07.50 to .52 |
| N-09 | §4.2, §5.2; N-09.30, F-14.25 |

## 11. Open questions for the PO

Questions 1 to 3 must be answered before version 4 ships.

1. **GPS point: keep it, and in this form?** At the start of an outing the phone is
   usually at our own front door, so the point mostly records our address, not the
   park. Getting it may also use Apple's or Google's location service. The place name
   already covers what the statistics need. *Recommendation:* keep F-14 as written,
   with the point off by default, rounded to about 100 m and built last. Rounding
   makes it less exact but doesn't hide where we live. If you see no use for it, drop
   it from F-14, which is a change only you can make.
2. **Birth date and sex.** The percentile curves (S-07) need both and the app has
   neither. *Recommendation:* let version 4 accept one shared setting,
   `baby: { birthDate: 'YYYY-MM-DD', sex: 'female' | 'male' }`, and ask for it only in
   Phase 4. That avoids a second slow update. It would be in JSON backups.
3. **Pumping: reserve it in version 4?** That would save a storage update later.
   *Recommendation:* no. A released shape can't be changed, and pumping has no design
   yet. One more update is cheaper than a wrong shape.
4. **Limits for weight and height:** 2 to 60 lb and 10 to 48 in (1 to 27 kg, 25 to
   122 cm). *Recommendation:* yes, and add them to F-10, where the temperature limits
   are.
5. **GPS in files:** in the JSON backup, not in the CSV. D-09 says "all data to
   CSV/JSON". *Recommendation:* yes; deleted entries are already only in the JSON.
6. **An outing's place** starts as Home, as F-16 says for every entry, and "Home" then
   just means no place was named. *Recommendation:* yes. Asking for a place first would
   cost a third tap.
