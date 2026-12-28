# Design: entry logging UI and locations (Phase 1, issues #5 to #8)

- Date: 2026-12-09
- Status: proposed (ADRs 0019–0022 proposed); revised 2026-12-09 after the
  security review (text normalisation and validation in §3.2, defensive reads
  and tie-break in §3.3, `<bdi>` in §8.2, no user text in errors in §4.6,
  tests in §10; data-model §5.1 amended); revised 2026-12-10 for #34 (screen
  order and fit, PO decision 114: §4, §5.1, §5.4, §5.5, §6) and #35 (running
  screen writes §6.6, case-table gaps and new cases in §10)
- Issues, in build order:
  - #5 Locations: F-16, F-19
  - #6 Log a diaper, plus the shared entry form: F-03, F-06, F-08, N-01, N-03
  - #7 Log a feed: F-01 (no solids), F-04, F-06, F-08
  - #8 Log sleep: F-02, F-04, F-15, F-17, TZ-02
- Also touches: N-02 (dark mode), D-01, D-07, D-10, D-11, N-07 (no schema
  change), N-09 (undo hook only), P-09 (user text), F-13 (units hook only)
- Builds on: `docs/design/data-model-and-storage.md` (§2.2 Entry, §2.4 kinds,
  §2.4.1 segments, §2.5 settings and places, §3.1 time rules, §5.1
  validation, §6 repository API) and `docs/design/pwa-shell.md` (§2 module
  rules, §6 update policy, §8 tokens, §10 UI frame)
- Out of scope: the timeline, delete and undo (#11); the units setting and
  conversions (#9); export and import (#12); "time since" cards and today's
  totals (#10). This design leaves hooks for each of them (§11).

Requirement IDs appear in brackets on each design element.

---

## 1. Decisions at a glance

| # | Choice | ADR | Requirements |
| --- | --- | --- | --- |
| 1 | Time control: "Now" plus one-tap past offsets (−5, −15, −30, −60 min) inline on the form; any other time from a native `datetime-local` input; wall time typed in the device zone (new) or the entry's own zone (edit) | 0019 | F-06, D-10, N-01, N-03 |
| 2 | Quick log: the choice buttons save (Wet/Dirty/Both; Left/Right; Nap/Night; "Repeat last bottle"); running entries save each change at once; saved places are an inline row of chips, one tap each. Deviates from the wireframe's "big Save" on quick-log screens only | 0020 | N-01, N-03, F-03, F-04, F-15, F-16 |
| 3 | A typed place becomes a saved place. Names are normalised; duplicates are found by a case- and space-insensitive key; a removed place is never revived | 0021 | F-16, D-05 |
| 4 | Temporary default: the existing `tempLocation` shared setting; its name is resolved from the place at read time; a place cannot be removed while it is the temporary default; Clear is one tap, with an Undo toast | 0022 | F-19, F-16 |
| 5 | Screen order (#34, PO decision 114): header → time → main choices → Save/Stop → "Optional" group (time to put down where present, Location, Comment). Nursing Left and Right share one row. Save sits right under the main choices, not at the very bottom and not in a sticky bar (§5.5) | 0025 | N-01, N-02, N-03, F-01, F-06, F-08, F-16 |
| 6 | Running-screen writes (#35): one write queue per running screen; sleep details are patched field by field and merged inside the repository transaction; Undo of a start change is compare-and-set; the second rating ask patches one field; late results after leaving never navigate; `canEdit` guard (§6.5, §6.6) | 0026 | F-04, F-02, F-15, F-17, D-01 |
| — | No schema change. `SCHEMA_VERSION` stays 1 (§3.5) | ADR 0010 | N-07 |

---

## 2. Module boundaries

```
 Home (screens/home.ts)                         app.ts (shell)
  quick-log buttons ─┐                          ├─ update banner (never on log routes, U5)
  timer cards ───────┤ Stop / Switch            ├─ temp-location banner (home route only) [F-19]
                     │                          ├─ toast (after save / stop / clear)
                     ▼                          └─ nav bar (hidden on log routes)
 screens/log.ts (dispatcher for route 'log')
  ├─ log-diaper.ts   #6   chooser = shared fields + Wet/Dirty/Both
  ├─ log-feed.ts     #7   chooser (Left/Right/Repeat bottle/Bottle…/Past feed), running feed
  ├─ log-bottle.ts   #7   bottle form
  ├─ log-feed-past.ts #7  past breast feed form
  ├─ log-sleep.ts    #8   chooser (Nap/Night/Past sleep…), running sleep, past sleep form
  └─ log-edit.ts     #6–#8 edit form for a stopped entry (common fields + simple details)
 screens/settings.ts #5  Location section (#9 and #12 add their sections later)
        │ uses
        ▼
 components/ (DOM, thin)                  view/ (pure, Vitest)
  entry-fields.ts  time + location + comment   entry-form-vm.ts  state, dirty, to input, client checks
  time-field.ts    ADR 0019                     time-vm.ts        chips, labels, picker value <-> UtcMs
  location-field.ts ADR 0020/0021               places-vm.ts      chip order, match, selection
  comment-field.ts                              issue-text.ts     Issue -> message
  choice-buttons.ts  big save/toggle buttons    timer-vm.ts       running card and running screen
  rating.ts  stepper.ts                         feed-vm.ts, bottle-vm.ts, sleep-vm.ts
  timer-card.ts  temp-location-banner.ts        home-vm.ts (extended)
  toast.ts  confirm-bar.ts
        │ calls (never Dexie)
        ▼
 ctx.entries (repo/entries.ts)    ctx.settings (repo/settings.ts)    ctx.live.watch (ui/live.ts)
 src/domain/places.ts (pure: normalizePlaceName, placeKey) ◀── used by repo/settings.ts and view/places-vm.ts
```

Rules (on top of `pwa-shell.md` §2):

- Screens and components never import Dexie or `src/db`. They read through
  `ctx.live.watch(() => ctx.entries.…)` / `ctx.settings.…` and write through
  the repository only.
- All logic that can be pure is in `src/ui/view/*` and `src/domain/places.ts`
  (Vitest). Render code is thin and covered by Playwright.
- Text goes into the DOM only through `h()` children (text nodes),
  `textContent`, or the `value` property of inputs. Never `innerHTML` and
  friends (ADR 0012, existing scan P-09.S2). Never pass `style`, `href`, `src`
  or any `on*` key built from user text to `h()` props; `style` attributes are
  blocked by the CSP anyway (ADR 0018).
- Every screen's unmount cancels every `watch`, `onTick` and form-guard
  registration it made (pwa-shell §10).

---

## 3. Locations (#5) [F-16, F-19]

### 3.1 What is stored (unchanged shapes, data-model §2.2, §2.5)

```ts
interface LocationRef { placeId: 'home' | Uuid | null; name: string }  // on every entry
interface PlaceRecord { id: 'home' | Uuid; name: string; deleted: Flag; … }  // table `places`
sharedSettings['tempLocation'].value: LocationRef | null                // F-19
```

- Home is the seeded place `{ id: 'home', name: 'Home' }`; it can be renamed,
  never removed (data-model §2.5, decision 24) [F-16].
- An entry stores a snapshot `{ placeId, name }`. Renaming a place does not
  rewrite old entries [F-16, S-16 later groups by `placeId`].
- The UI always produces a `placeId` (a saved place). `placeId: null` stays
  valid in storage (older data, imports, Phase 2 records) but the Phase 1 UI
  never creates it (ADR 0021).

### 3.2 Name and comment rules (pure, `src/domain/text.ts`, `src/domain/places.ts`) [F-16, F-08, ADR 0021]

```ts
// src/domain/text.ts
/** Lone UTF-16 surrogates become U+FFFD. Hand-written (no reliance on String.prototype.toWellFormed). */
export function wellFormed(s: string): string;

/** What is stored as a place name (also LocationRef.name). */
export function normalizePlaceName(raw: string): string;
//  1. wellFormed, then normalize('NFC')
//  2. replace with a space: C0/C1 controls (\p{Cc}: U+0000–U+001F, U+007F–U+009F),
//     U+2028, U+2029
//  3. remove every format character (\p{Cf}: zero-width space/non-joiner U+200B/U+200C,
//     word joiner U+2060, BOM U+FEFF, soft hyphen U+00AD, bidi controls U+200E, U+200F,
//     U+202A–U+202E, U+2066–U+2069, …) EXCEPT U+200D (zero-width joiner, used in emoji)
//  4. collapse every run of whitespace to one space; trim
export function hasVisibleChar(s: string): boolean;
//  true when s has at least one char matching /[^\p{White_Space}\p{Cc}\p{Cf}\p{M}ㅤᅟ⠀]/u (the last three look blank)
//  A valid place name: name === normalizePlaceName(name), hasVisibleChar(name),
//  and 1–PLACE_NAME_MAX (80) UTF-16 code units, all measured AFTER normalisation.

/** What is stored as a comment. */
export function normalizeComment(raw: string): string;
//  1. wellFormed, then normalize('NFC')
//  2. CRLF and lone CR → LF
//  3. remove C0/C1 controls except LF (U+000A) and tab (U+0009); remove U+2028/U+2029
//  4. remove bidi controls (U+061C, U+200E, U+200F, U+202A–U+202E, U+2066–U+2069) and tag characters (U+E0000–U+E007F)
//  5. trim
//  A valid comment: comment === normalizeComment(comment), ≤ COMMENT_MAX (1000).

// src/domain/places.ts
/** Equality key for duplicates. Never stored. */
export function placeKey(name: string): string;
//  normalizePlaceName(name).normalize('NFKC').toLowerCase()
//  ('Grandma’s  House' and "grandma’s house" share a key; the apostrophe kind is NOT
//   folded: ’ vs ' stay different, which is acceptable)

/** A place record usable by the UI and the resolver: passes validatePlace and deleted === 0. */
export function usablePlaces(records: unknown[]): PlaceRecord[];
```

Case rule: matching is case-insensitive; the stored name keeps the casing it
was first typed with; when a typed name matches a place, the existing place
(and its casing) is used.

Validation (data-model §5.1, amended): `validateEntry` and `validatePlace`
require a normalised name (`not-normalized`) and a visible character
(`no-visible`) for `location.name` and `place.name`, and a normalised comment
(`comment/not-normalized`), **in both user and import mode**. So an import
(D-09, #12) cannot bring line breaks, bidi or zero-width characters into a
place name, nor CR or controls into a comment. The repository normalises
before validating on every write (create, update, timer input, `addPlace`,
`findOrAddPlace`, `renamePlace`, `setTempLocation`), so user input is cleaned,
not rejected; only data that arrives already stored (import, Phase 2 sync) is
rejected when it is not normalised.

### 3.3 Repository changes (`src/repo/settings.ts`, `src/repo/entries.ts`)

| Function | Change | Why |
| --- | --- | --- |
| `findOrAddPlace(name): Promise<{ place: PlaceRecord; created: boolean }>` | **new**. Normalise; check visible char and length (after normalising); in one rw transaction on `places`: among `usablePlaces` with the same `placeKey`, return the winner (tie-break below) with no write; else add a new place exactly as `addPlace` does | F-16 typed place, ADR 0021 |
| `addPlace(name)` | normalise with `normalizePlaceName`; reject a name whose key matches a usable place: `ValidationError([{ field: 'name', code: 'duplicate' }])`, nothing written | F-16, ADR 0021 |
| `renamePlace(id, name)` | normalise; reject when another usable place has the key (`duplicate`); a case-only change of the same place is allowed | F-16, ADR 0021 |
| `removePlace(id)` | reject with `ConflictError('temp-default')` when the (validated) `tempLocation.placeId === id`; nothing written | F-19, ADR 0022 |
| `listPlaces()` | returns `usablePlaces` only (skips any record that fails `validatePlace`), Home first, then `createdAt`, then id (as today) | F-16, security review |
| `getTempLocation()` | read the record **without a cast**: the value must pass the `cleanLocation` rules (an object with exactly a `placeId` that is `'home'`, a UUID v4 or null, and a `name` that is a valid place name per §3.2). Invalid, missing or `null` → return `null` (= Home). Never throws. Then, when `placeId` is not null and a usable place with that id exists, return `{ placeId, name: place.name }` (current name); otherwise the validated snapshot | F-19, ADR 0022, security review |
| `getDefaultLocation()` and the entry repository's internal `defaultLocation()` | both use one helper `resolveDefaultLocation(db)` in new `src/repo/locations.ts` (temp, validated and resolved as above, else Home with its current name; if the Home record is unusable, `{ placeId: 'home', name: 'Home' }`). Never throws. The entry repository calls it inside its write transaction (it already spans `places` and `sharedSettings`) | F-16, F-19 |
| `setTempLocation(loc)` | normalises the name with `normalizePlaceName` (via `cleanLocation`). The UI passes `null` to mean Home (§3.6) | F-19 |

A matched place returned by `findOrAddPlace` is not written, so no `dirty`,
`localSeq` or `updatedAt` change. A removed place is never revived: typing its
name again creates a new place with a new id (tombstones stay final, D-05,
ADR 0021).

**Bad records never break the screens.** A place record that fails
`validatePlace` (for example a broken import in a later version, or a
hand-edited database) is skipped by `usablePlaces`, and so by `listPlaces`,
`findOrAddPlace`, `placeKey` comparisons, `places-vm` and the resolver. It
stays in the table untouched (D-05: never deleted). A bad `tempLocation`
value reads as Home.

**Tie-break when several usable places share a key** (possible after an
import, or from two phones in Phase 2): `findOrAddPlace`, `addPlace`'s
duplicate check and `places-vm` matching pick, in this order, place `home`,
then the oldest `createdAt`, then the smallest id (string compare). The chip
row still lists every usable place.

Existing tests stay valid: the temp-default tests use a place id that does not
exist in `places` and valid names, so they get the snapshot back; `addPlace`
tests use distinct names. The existing `not-trimmed` codes for names and
comments in `validate.ts` are replaced by `not-normalized` (no current test
asserts `not-trimmed`).

### 3.4 Location field on every entry form (ADR 0020) [F-16, N-01, N-03]

```
 Location
 [ Grandma's house ✓ ] [ Home ] [ Daycare ] [ Park ] [ + New ]        ← chips, ≥ 60 px tall, wrap
 ( New place: [______________] [Use] )                                 ← only after "+ New"
 [ ] Use for all new entries until I clear it                          ← only when the selection
                                                                         differs from the default
```

- Chip order (`places-vm.ts`, pure): the selected location first, then the
  current default (temporary or Home) if different, then Home if not yet
  listed, then every other usable place (§3.3) by `placeKey`. The ✓ chip has
  `aria-pressed="true"`. Each chip's name is a `<bdi>` element (§9). The view
  model takes raw records and filters them with `usablePlaces` itself, so a
  bad record cannot throw in `placeKey` or in rendering.
- Late list (#189, `components/late-list.ts`): until the saved places are read,
  the chips and everything below the field stay laid out but hidden, so nothing
  moves under a finger; a failed read or 1 s shows them. A first list that
  comes after that is not painted (it still serves name matching) until the
  parent changes the place, the places change or the screen is opened again. A
  change of place then shows every chip, so the place just left is one tap away;
  the chips are new elements, so a quick second tap is ignored (ADR 0050). What
  follows the whole Optional group (Delete on medicine and temperature) is
  hidden too, by a class on the group: `:has()` needs Chrome 105 and the minimum
  is 92 (ADR 0005).
- The same rule elsewhere (#189): Settings keeps room for "Last exported" and
  the zone's time line; Home hides its buttons until its first read
  (shell-layout-and-polish.md §4); the medicine form hides Save while it reads
  the last dose (medicine-and-temperature.md §5.1).
- Initial selection = `settings.getDefaultLocation()` read when the screen
  mounts [F-16, F-19].
- One tap on a chip selects it; nothing else is needed [F-16 "one tap"].
- "+ New" reveals a text input (`maxlength="80"`, `autocomplete="off"`,
  `enterkeyhint="done"`) and a "Use" button. "Use" (or Enter) closes the input
  and shows a selected chip with the typed text and the suffix "(new)". If the
  name matches a saved place (`placeKey`, tie-break as in §3.3), that place's
  chip is selected instead and no "(new)" chip appears. The place is created only when the entry
  is saved (§3.7), so a cancelled form leaves no place behind.
- **A name typed without "Use" (#129).** Every Save (and timer start) is
  refused by the button: "Tap Use to add this place, or clear the name."
  Nothing is stored and the text stays. Blank or spaces count as empty. A
  place is never created without "Use". "Stop it and start new" is a timer
  start too: it reads the place, time and comment at its own tap, not at the tap
  that found the other timer, and stops nothing when it refuses. On a running timer the typed name
  never blocks Stop: the timer stops with its stored place and the stop message
  adds "New place not added (Use was not tapped)." The Settings "Add place" box
  has its own Add button and is not part of this rule.
- In edit mode, an entry whose stored location is not in the list (removed
  place, renamed place, or `placeId: null`) shows its snapshot name as the
  selected chip; it is saved back unchanged unless the parent picks another.
- The "until I clear it" checkbox is off by default. When on, the save also
  sets the temporary default (§3.6). Choosing Home with the box on clears the
  temporary default; the label then reads "Go back to Home for new entries".

State (pure, `entry-form-vm.ts`):

```ts
type LocationChoice =
  | { kind: 'saved'; placeId: 'home' | Uuid; name: string }   // chip tapped or default
  | { kind: 'new'; name: string }                             // typed, not yet a place
  | { kind: 'snapshot'; ref: LocationRef };                   // edit mode, not in the list
interface LocationFieldState { choice: LocationChoice; makeDefault: boolean }
```

### 3.5 No schema change [N-07, ADR 0010]

Nothing new is stored: no new table, index or record field. The stricter
name and comment rules (§3.2) change validation, not shape: a v1 record that
breaks them is not migrated or rewritten; it is skipped (places), read as Home
(`tempLocation`), or refused on import. Phase 1 has stored no typed names
before this lands (the UI could not create places), so no existing data is
affected. The duplicate key
is computed, not stored (the `places` table holds a handful of rows, so a full
scan inside the transaction is cheap). `SCHEMA_VERSION` stays 1; no migration.
If a later issue wants "most recently used" place ordering, that needs a new
field and a v2 migration under ADR 0010; it is not designed here.

### 3.6 Temporary default (ADR 0022) [F-19]

- Stored: `sharedSettings.tempLocation = LocationRef | null` (existing). No
  expiry, no day key: it survives restarts and midnight until cleared
  (data-model §2.5; tests F-19.1 already cover the repository side).
- Set from:
  1. any entry form: the "until I clear it" checkbox (§3.4);
  2. Settings → Location → a place row → "Use as default".
- Cleared from: the home banner's Clear button, Settings → Location → Clear, or
  by choosing Home with the checkbox on. Clearing writes `null` (a register
  value, never a delete; F-19.3).
- Home is never stored as a temporary default: the UI sends `null` instead.
- Banner (`components/temp-location-banner.ts`, mounted in the shell's banner
  slot under the update banner, visible on the **home route only**):

  ```
  At: <bdi>Grandma's house</bdi> — default for new entries until cleared        [Clear]
  ```

  The place name is a `<bdi>` element, so a right-to-left name cannot reorder
  the surrounding app text (§9).

  Fed by `ctx.live.watch(() => ctx.settings.getTempLocation(), …)`; Dexie's
  live query re-runs on writes to `sharedSettings` or `places`, so a rename
  updates the banner at once. Hidden (`hidden` attribute) when null.
- Clear is one tap. It shows a toast "New entries go to Home again · Undo"
  for 6 s; Undo calls `setTempLocation(previous)`. This is a settings action,
  separate from the entry undo slot of N-09 (#11).
- Removing the place that is the temporary default is refused (§3.3); the
  Settings row shows "Clear the default first" instead of Remove.

### 3.7 How the default reaches a new entry (flow) [F-16, F-19]

```
 screen mounts
   defaultLoc = await ctx.settings.getDefaultLocation()       // temp (resolved) ?? Home
   state.location = { choice: saved(defaultLoc), makeDefault: false }
 parent may tap another chip / type a new name / tick "until I clear it"
 save tapped
   1. client checks (§4.5); stop on issues
   2. loc = resolveLocation(choice):
        saved    → { placeId, name }                                   (no write)
        new      → (await ctx.settings.findOrAddPlace(name)).place → { placeId: id, name }
        snapshot → ref unchanged
   3. result = await ctx.entries.create({ …, location: loc })          // explicit, WYSIWYG
   4. if makeDefault: await ctx.settings.setTempLocation(loc.placeId === 'home' ? null : loc)
   5. toast, navigate
```

- The form always passes `location` explicitly: what was shown is what is
  saved. The repository's own default (used when `location` is omitted) stays
  for other callers and tests.
- Order matters: the entry is written before the temporary default, so a
  failed save never changes the default. If step 3 fails after step 2 created
  a place, the place stays (harmless; it is listed and can be removed).
- Timer starts (`startSleep`, `startBreastFeed`) pass `location` the same way
  through `TimerInput`.

### 3.8 Settings → Location section (#5)

```
 Location
 ┌ At: Grandma's house — default for new entries until cleared   [Clear] ┐   (only when set)
 Home                      (permanent default)                [Rename]
 Daycare                   [Use as default] [Rename] [Remove]
 Grandma's house  ✓ default                  [Rename] [Clear the default first]
 [ + Add place: ____________ ] [Add]
```

- Rename is inline (input + Save / Cancel), registered with the form guard
  while it has unsaved text. Duplicate and length errors show under the input
  (§4.6).
- Remove asks inline ("Remove Daycare? Old entries keep the name." [Remove]
  [Cancel]) and calls `removePlace` (soft delete).
- #9 (units) and #12 (export) add their own sections to this screen.

---

## 4. The shared entry form [F-06, F-08, F-16, N-01]

Every entry screen is built from `components/entry-fields.ts`, which composes
the time, location and comment fields and owns their state.

```
 ‹ Back            Diaper                      ← header; Back = nav.go(home or chooser)
 Time   [ Now · 9:41 PM ✓ ] [ −5 min ] [ −15 min ] [ −30 min ] [ −1 h ] [ Other time ▾ ]
 kind-specific part (§6)                           ← choice buttons that save, or fields
 [ Save ] / [ Stop ]                               ← only on forms and running screens
 ── Optional ─────────────────────────────────
 (Time to put down, sleep only)
 Location  (chips, §3.4)
 [ Add a comment ]                                ← expands to a textarea; always last
```

Order rule (#34, PO decision 114, §5.5): the time control stays first because
choice buttons save at once (ADR 0020), so the time must be set before the
tap. Location and Comment are optional and move to the end, so the main
choices fit on the screen without scrolling. `entry-fields.ts` therefore
returns two parts, `timeEl` (placed first) and `optionalEl` (Location and
Comment, placed last), instead of one block.

### 4.1 Time field (ADR 0019) [F-06, D-10]

```ts
type TimeChoice =
  | { mode: 'now' }                                   // resolved at the save tap
  | { mode: 'at'; at: UtcMs; via: 'offset'; offsetMin: 5 | 15 | 30 | 60 }
  | { mode: 'at'; at: UtcMs; via: 'picker' };
```

- Default `now`. The chip reads "Now · 9:41 PM" and updates on the 1 s ticker.
  Saving in `now` mode omits `start`, so the repository stamps `now()` at the
  write: the time is within 1 s of the save tap [F-03 vv, F-06].
- One tap on an offset chip sets `at = now − offset` **at the tap** and selects
  that chip; the label becomes "9:26 PM · 15 min ago" [F-06 "one tap"].
- "Other time" is a visible `<input type="datetime-local">` styled as a 60 px
  field (tapping it opens the iOS picker directly; no `showPicker()`). Its
  value is prefilled with the current choice, minute precision, `max` = now in
  that zone.
- Zone of the typed wall time (data-model §3.1 rule 4, Q6): the device zone
  `ctx.zone()` for a new entry; the endpoint's own zone (`startZone` /
  `endZone`) when editing. Conversion uses only `toLocalParts` and `fromLocal`
  (gap → forward, overlap → earlier). Never `new Date(value)` or
  `valueAsNumber`, which use the host zone or UTC (rule 9).
- An empty picker value (iOS "Clear") is ignored: the previous choice stays.
- When the shown zone's offset differs from the home zone's
  (`needsLocalTime`), the label adds the abbreviation, e.g. "9:41 PM CST"
  [D-11].
- The same component is used for end times ("Ended" on a running entry's stop
  row, "End" on past forms), with "Now" meaning the stop/save tap.

Pure helpers (`time-vm.ts`):

```ts
export const OFFSETS_MIN = [5, 15, 30, 60] as const;
export function resolveTime(c: TimeChoice): UtcMs | undefined;            // undefined = now
export function timeLabel(c: TimeChoice, now: UtcMs, zone: IanaZone, homeZone: IanaZone): string;
export function toPickerValue(instant: UtcMs, zone: IanaZone): string;     // 'YYYY-MM-DDTHH:mm'
export function fromPickerValue(v: string, zone: IanaZone): UtcMs | null;  // null for '' or malformed
export function checkTime(field: string, at: UtcMs | undefined, now: UtcMs): Issue[];
  // at > now + FUTURE_TOLERANCE_MS → { field, code: 'future' } (same code as validateEntry)
```

### 4.2 Location field

See §3.4.

### 4.3 Comment field [F-08]

- Collapsed to an "Add a comment" button (60 px) on quick-log screens; open by
  default on edit forms when the entry has a comment.
- `<textarea maxlength="1000" autocapitalize="sentences" autocomplete="off">`;
  a counter appears above 900 characters. Font size ≥ 16 px (iOS zooms
  smaller inputs).
- Saved through `normalizeComment` (§3.2) by the repository: NFC, CRLF → LF,
  controls removed except LF and tab, bidi controls removed, lone surrogates
  → U+FFFD, trimmed; whitespace only = `''`.
- Shown elsewhere as text with `white-space: pre-wrap`, inside a `<bdi>`,
  through `textContent`.

### 4.4 Save, cancel and leaving

- **Save** (or an action button that saves, §5): disables every action button
  on the screen while the write is in flight (one write per screen at a time;
  a double tap cannot log twice), then:
  - success → unregister from the form guard → toast → navigate (§5);
  - `ValidationError` → show messages (§4.6), re-enable;
  - `ConflictError` on a timer start → the "already running" bar (§6.5);
  - anything else → one line "Couldn't save. Your entry is still here; try
    again." (`role="alert"`), re-enable. The form keeps its state.
- **Back / Cancel**: a clean form leaves at once. A dirty form shows an inline
  confirm bar: "Discard this entry?" [Discard] [Keep editing].
- ~~The nav bar is hidden on `log` routes~~ **Amended by #68 (ADR 0045):** the
  fixed bottom nav is shown on every route, `log` included. Back/Cancel remain
  exits; a nav tap from a dirty form goes through the form guard (§4.7).

### 4.5 Client checks before the write

Pure, in `entry-form-vm.ts` and the kind view models. They mirror only what
the parent can fix on the form; `validateEntry` in the repository stays the
authority.

| Check | Code | Message |
| --- | --- | --- |
| time more than 5 min ahead | `start/future`, `end/future` | "That time is in the future." |
| end before start (past forms, stop-at) | `end/before-start` | "The end is before the start." |
| interval over 24 h | `end/too-long` | "That's over 24 hours. Check the start and end." |
| new place name, **measured after `normalizePlaceName`**, empty or over 80 | `location/length` | "Place names are 1 to 80 characters." |
| new place name with no visible character after normalising (e.g. only zero-width characters) | `location/no-visible` | "Type a place name." |
| comment, **measured after `normalizeComment`**, over 1000 | `comment/too-long` | "Comments are up to 1,000 characters." |
| bottle amount missing | `details.amount/required` | "Enter the amount." |
| bottle amount out of range | `details.amount.value/out-of-range` | "Between 0.5 and 32 oz." / "Between 5 and 1,000 ml." |
| milk type missing | `details.milk/bad-value` | "Choose breast milk or formula." |
| sleep type missing (past form) | `details.type/bad-value` | "Choose nap or night." |
| past sleep start missing | `start/required` | "Set when the sleep started." |
| running breast feed: Started moved to or past the first side switch (#35) | `start/after-first-switch` (client, `feed-vm.checkRunningFeedStart`); the repository's `details.segments[0].end/before-start` maps to the same text | "The start must be before the first side switch." |
| Undo refused because the start changed elsewhere (#35, §6.6) | `ConflictError` reason `start-changed` | "The start was changed on another screen, so Undo was not applied." |

### 4.6 Validation messages

`issue-text.ts` (pure): `issueText(issue: Issue, ctx: { unit?: 'oz' | 'ml' }): string`
maps every `{ field, code }` that `validateEntry`, `validatePlace` and the
settings repository can produce to a plain sentence (table above, plus
`name/duplicate` → "You already have a place with that name.",
`temp-default` conflict → "This place is the default for new entries. Clear
the default first.", `no-visible` → "Type a place name.", `not-normalized` →
"This text has characters the app can't store."). Unknown codes fall back to
"Please check this field."

Indexed fields (#35): before the lookup, `issueText` replaces any array index
in the field with nothing (`details.segments[0].end` →
`details.segments.end`), so the table lists one key per field family. The key
`details.segments.end/before-start` reads "The start must be before the first
side switch." In Phase 1 only the running feed's Started control can produce
it (the past-feed form builds contiguous segments itself); #11's segment
editor must check that the wording still fits when it reuses the key.

- A message shows under its field (`aria-describedby`), the field gets
  `aria-invalid="true"`, and focus moves to the first invalid field.
- Issues with a field not on the screen (e.g. `id`) go to the form-level line.
- **Refused Save (#126).** On every log and edit form the form-level line sits
  directly above the buttons. After a refusal it repeats the first field message
  on screen (top to bottom), is scrolled into view above the bottom nav, and
  follows the field messages: the next one, or nothing once none is left. The
  repeat has no `role="alert"`, so the text is announced once, by the field.
  Moving focus to a field does not scroll away from the line (`preventScroll`).
  The line looks only at the form's own fields (not a running timer's card) and
  never replaces a message of the whole form.
  A press on a save button does not blur the focused box (`mousedown` is
  cancelled); the click blurs it first and then saves. So no message can appear
  or collapse between press and click and move the button. One function does this: `repeatFieldError()` in
  `components/form-frame.ts`; each save handler calls it when it did not save.
  The medicine and temperature forms word their own line
  (medicine-and-temperature §4) and repeat only an unreadable time.
- **Running timers (#128).** The same press handling is one helper,
  `holdPress` (`components/hold-press.ts`). It holds presses on buttons and
  check rows only: a click on a text or date box, its label or plain text is left
  to the browser, so a tapped box keeps the focus. The running screens use
  `frame.errorByTap()`: every button press in the form is held, and the line goes
  directly above the control last tapped (Stop, Switch, the types, the rating,
  Delete) or the field last left. After a refused Stop the line repeats the
  field message (not the standing "over 24 h" warning, nor the Started line's
  "Undo was not applied"). A refused Stop never stops or changes the timer
  (F-04).
- **What refuses Stop (#128).** Stop never stores something other than what the
  parent typed. In screen order: an unreadable Started time; a Started change or
  Undo that did not store (refused by the client or the repository, or a failed
  write); an unreadable Ended time; an invalid time to put down. The reason shows
  under its field and by Stop, every time: nothing saves while an error is
  showing. An emptied Ended or Started box is unreadable like any other (ADR
  0043) and refuses Stop. The ways out are on screen: the Now chip or a typed
  time for Ended; Change (closing the picker) or a typed time for Started. The
  time to put down is optional: emptied, it never refuses. After a failed write the same Started time typed again is written
  again. A value that is only still being saved does not refuse: Stop waits for
  it, and refuses if that write then fails. A typed place never blocks Stop.
  Stop takes the end at the tap (with Now, the time of the tap) and the Ended
  controls are locked until the stop is done or refused. The end is checked
  against the stored start, so a start changed just before the tap counts.
  "Stop it and start new" stops the old timer only if it still runs, so it can
  be tapped again after a failed start (#132).
  It stops only the timer the bar showed. When another one of that kind runs by
  then (another tab), nothing is stopped or started: the bar is redrawn as "A
  different feed (sleep) is already running since ..." and the parent taps again;
  time, place and comment stay (#137).
- **The later taps of a quick burst never save, change, delete or stop through
  what the parent has not seen (#143).** One rule for every screen, in
  `components/wait-to-read.ts` ([ADR 0050](../decisions/0050-burst-taps.md)):
  - A burst is a run of presses, each less than 400 ms after the last and within
    24 px of it (per axis). A later press of a burst is ignored when its control
    was not at that spot, saying the same words, when the burst began: a new
    screen (Left or Right opening the running feed, Nap opening the rating), a
    question or confirmation that came up (the put-down question, Delete's),
    a label that changed ("Switch to Right" to "Switch to Left"), a control that
    moved, or one the toast covered until Undo was tapped. A control that was
    laid out but hidden when the burst began (below a late list, #189) counts
    as not there. 400 ms with no press, or a tap elsewhere, ends the burst.
  - Controls are buttons, labels, checkboxes and radios. Nothing changes its
    look. Links, and buttons that only open a screen (`data-nav`: Home's quick
    buttons, timeline rows and day arrows, Back, Open, a toast's Edit), are not
    looked at. Back that says Cancel drops typed input, so it is.
  - A control rebuilt with the same meaning in the same place says so with
    `data-same` and keeps working at once: a card's Stop after Switch, and a
    rating button tapped again.
  - Typing ends a burst: a tap on Save right after a correction counts.
  - The click is judged by its own target, not the press's: WebKit can give a
    touch tap's click to a button beside what the finger landed on. A click with
    no press of its own (keyboard, assistive technology) is never ignored, nor
    is one after a press that became a scroll.
  - What was there before the finger came down, or is not where it taps, works
    at the first tap, so two different buttons 250 ms apart both count. Where
    two screens put their buttons on the same spot, a second tap there within
    400 ms cannot be told from a double tap and is ignored.
  - After a Switch, Switch waits out the burst (its words changed). Stop does
    not.
- **A running timer is never stopped by a tap begun before the parent could read
  which timer it is (#137, #141).** The "already running" bar and a timer card
  that comes up, changes or moves also take no press until they could have been
  read:
  - "Stop it and start new" takes no press until 800 ms after the bar came up
    or moved, and 400 ms after the last press anywhere (pointer, Enter or
    Space). Steady tapping (0.7 s apart) gets through; a quick burst does not
    (#143; before, each press started the 800 ms again, so steady tapping never
    got through). Coming back to the app counts as coming up. A redrawn bar
    waits afresh. Once over, the wait does not return.
  - A press begun before the wait is over does not count when released after
    it, nor does a repeating key.
  - The button looks disabled and has `aria-disabled="true"` until then. It
    stays focusable, so the keyboard works the same way.
  - "Open it" stops nothing, so it only waits out the burst: 400 ms after the
    bar came up and after the last press. It does not look disabled.
  - A bar that does not fit on screen (320 x 568 with wider fonts or large
    text, where "Stop it and start new" lies under the nav) is scrolled into
    view once the burst is over, 400 ms with no press, so nothing moves under a
    finger still tapping. Both buttons' waits count from that scroll. "Fits"
    means inside the bar's scroll margins, clear of the nav; it scrolls once.
  - A timer card waits the same way (Stop and Switch 800 ms; the card link and
    "Open" 400 ms) when it comes up, or takes another timer's place, on a screen
    already in use. A card that is rebuilt for the same timer (Switch, over
    24 h) in the same place does not wait.
  - A card that the page puts somewhere else waits the same way: the card above
    went or came, the put-down question or a banner above the screen appeared or
    left, a refusal above it showed or was scrolled to, or the conflict bar was
    scrolled into view. Each such change goes through `keepingPlaces`, which
    compares where every card was and is (more than 1 px). The parent's own
    scrolling is not a move. A card that stays put keeps working at the first
    tap (#141).
  - A screen may open under the finger (a second tap on Home's Feed button can
    land on "Switch" on the Feed screen). When a screen is first drawn, a card
    waits if the last press, less than 400 ms before, lies on one of its
    controls or within 24 px of one. Any other card on a newly opened screen
    works at once (#141).
  - A press that turns into a scroll (`pointercancel`) is forgotten, so a later
    click with no press of its own (an assistive technology's) is not refused
    for it.
  - A card is rebuilt for another timer, so its buttons always act on the timer
    it shows. If that timer is no longer running, the card says "This timer is
    no longer running."
- **Switch is stamped at its tap (#137),** as Stop is, so a Stop tapped while the
  switch waits in the queue is not before it, and each side gets its time up to
  the tap. If another tab's switch began the open side after that tap, the
  Switch takes that side's start instead, so no side ends before it starts.
  **The parent chose the side on the button (#137).** If that side is already the
  open one when the write runs (`switchSideTo`), nothing is stored and the side
  is shown: the running screen repaints; a timer card says "Already on Right".
  Timer cards hold no typed text and are not affected. A timer card on
  Home, Feed or Sleep holds its presses too and says "Couldn't stop" or
  "Couldn't switch sides" above its buttons, not in a toast.
- Messages are app text, never user text, so no escaping question arises.
- **Rule: error messages and logs carry only the field, the code and record
  ids, never user text** (no place name, comment, parent name or amount).
  This holds for `ValidationError`/`ConflictError`/`NotFoundError` messages
  (today's `errors.ts` already follows it: `field (code)`), for the on-screen
  form-level line, for `console` output, and for the boot error screen. A
  test checks it (P-09.S12).

### 4.7 Form guard (pwa-shell §10) [F-04 U5, ADR 0014]

```ts
// src/sw/client.ts — additive change to the existing interface
interface FormGuard {
  register(isDirty: () => boolean, confirmLeave?: (proceed: () => void) => void): () => void;
  anyDirty(): boolean;
  /** app.ts calls this before mounting a new route. If a dirty form registered
   *  confirmLeave, it is asked (it shows its confirm bar) and false is returned. */
  guardLeave(proceed: () => void): boolean;
}
```

- Every form registers on mount and unregisters on unmount and right after a
  successful save.
- `isDirty` (pure, `entry-form-vm.ts`): any field differs from its initial
  value (time no longer `now` or its edit value; location changed; comment
  non-empty or changed; any kind-specific field changed). An untouched quick-log
  screen is not dirty.
- `app.ts` on `hashchange`: if the current route is `log` and
  `forms.guardLeave(go)` returns false, it puts the old hash back (with a
  re-entry flag so this does not loop) and waits; the form's confirm bar calls
  `proceed` on Discard.
- The update banner never shows on `log` routes and an update never applies
  while `anyDirty()` (existing policy, U5). Settings registers its three text
  inputs with a `confirmLeave`, asked by Reload (#153, data-model §7.4.8) and, since
  #177, on `hashchange` from Settings (nav bar, Back, the import link). Keep editing
  returns the focus to the field that last had it.
- Running-entry screens save each change at once (§5.3), so they are never dirty
  while the database is open. Once nothing can be saved any more, they are dirty
  while they hold input that isn't stored; an app update's reload asks for that input
  also while the database is open (#153).

### 4.8 Edit mode (for #11 to reuse)

`log-edit.ts` renders the same fields with initial values from a stopped
entry; Save calls `ctx.entries.update(id, patch)` with only the changed
fields. For a sleep, changed detail fields go one by one through
`updateSleepDetails` instead of a whole `details` object (§6.6, #35). #6–#8 wire it for the toast's Edit action and for `#/log/<kind>/<id>`
of a stopped entry: diaper type, bottle fields, sleep type/rating/settle, and
the common fields. A stopped breast feed shows its side totals; Start and End
trim the outer sides (ADR 0042), and "Edit sides" moves, adds and removes the
switches and changes a side (#57, ADR 0054, `outings-and-growth.md` §8). Its
save is refused if the feed changed since the screen opened. Delete and Undo
came with #11.

---

## 5. Quick log within 2 taps (ADR 0020) [N-01, N-03]

### 5.1 Tap counts from app open (Home)

"Logging" a timed event means starting it; stopping is a separate one-tap
action on the Home timer card (open question Q1).

| Event | Tap 1 (Home) | Tap 2 | Result |
| --- | --- | --- | --- |
| Diaper | Diaper | Wet / Dirty / Both | entry saved; back to Home with toast |
| Breast feed | Feed | Left / Right (two half-width buttons in one row, #34) | timer running on that side; running feed screen |
| Bottle, same as last | Feed | "Repeat last bottle · 4 oz formula" | entry saved; Home with toast |
| Bottle, other amount | Feed | Bottle… | form prefilled from the last bottle; Save = tap 3 (Q1) |
| Nap / night sleep | Sleep | Nap / Night | timer running; running sleep screen |
| Stop a timer | Stop (on the Home card) | — | 1 tap |
| Switch sides | Switch to L/R (on the Home card) | — | 1 tap |

Adjusting time, location or comment adds taps before tap 2; that is the
parent's choice and does not count against N-03. Past entries ("Past
feed…", "Past sleep…") are forms with Save.

### 5.2 After the save

- Diaper and bottle: toast "Wet diaper logged · 9:41 PM" with an Edit action
  (opens `log-edit`); navigate Home. #11 adds an Undo action to the same toast.
- Timer start: navigate to the running entry screen (`#/log/<kind>/<id>`), so
  the night rating prompt is right there (§6.4).
- Stop from Home: toast "Night sleep stopped · 7:42:10" with Edit; stay Home.

### 5.3 Running entries save as you go

On a running entry screen each control writes when used: side switch
(`switchSide`), stop (`stopTimer`), nap/night, rating, location
(`update`), settle minutes (`update`, 600 ms after the last stepper tap), and
the comment (`update` on blur and on Back). Nothing is lost if the app is
closed; the timer itself lives in IndexedDB [F-04, D-01, D-07]. All these
writes go through one queue per screen, in tap order, with Stop last (§6.6,
#35).

### 5.4 Touch targets, text and dark mode [N-01, N-02]

- Every interactive element (buttons, chips, inputs, textarea, stepper
  buttons, toast action, banner Clear) is at least `--tap-min` (60 px) tall.
  Action buttons that save (Wet/Dirty/Both, Left/Right, Nap/Night, Repeat
  bottle) and the Home quick-log buttons use `--tap-quick` (72 px) or more.
- Rating buttons 1–5: five 60 × 60 px (or wider) buttons in one row on a
  393 px viewport, with the end labels under 1 and 5.
- Text: body stays 17 px; action buttons 1.3 rem; the running timer 3 rem with
  `tabular-nums`; inputs at least 16 px.
- Colours only from `tokens.css`; no new colour tokens. Selected chip / toggle:
  `--primary-bg` with `--primary-fg` text and `--accent` border (already within
  the dark luminance ceilings); errors in `--danger`. The N-02 tests apply to
  every new screen as they are.
- New CSS classes in `components.css`: `.chips`, `.chip`,
  `.chip[aria-pressed="true"]`, `.btn-action`, `.field`, `.field-error`,
  `.timer-big`, `.stepper`, `.rating`, `.toast`, `.confirm-bar`; #34 adds
  `.btn-pair` (a two-column grid, `grid-template-columns: 1fr 1fr; gap: 8px`,
  for Left | Right and Bottle… | Past feed…) and `.optional-group` (the
  "Optional" heading and its fields, §5.5). No `style` attributes (CSP).
- Layout (replaces the #6 "lower half" rule, #34): the buttons that save
  (choices, Save, Stop) are never in the top third of the viewport and, on the
  quick-log screens and the bottle form, are fully on screen without
  scrolling (§5.5) [N-01 "reachable one-handed", N-03]. The #6 rule "in the
  lower half" cannot hold once Location and Comment move below the choices:
  the choices then start about 330 px from the top, which is above the middle
  of an 844 px screen but well inside thumb reach.

### 5.5 Screen order and fit without scrolling (#34, PO decision 114) [N-01, N-02, N-03]

**One order for every log screen.** Top to bottom:

1. Header (Back, title).
2. Time control(s): "Time" on choosers; "Started" (read only + Change) and
   "Ended" on running screens; "Start"/"End" on past and edit forms. The time
   stays above the choices because a choice button saves at once (ADR 0020):
   the parent sets the time first, then taps the choice.
3. Main choices: the kind's buttons or fields (§6).
4. The button that commits, where the screen has one: Save (bottle, past
   feed, past sleep, every edit form) or Stop (running screens).
5. "Optional" group (`.optional-group`, a plain text heading, not a control):
   Time to put down (sleep screens only, F-17 says it is optional), then
   Location (with the "until I clear it" box), then Comment, always last.

| Screen | Time | Main choices | Commit | Optional group |
| --- | --- | --- | --- | --- |
| Diaper chooser `#/log/diaper` | Time | Wet, Dirty, Both (each saves) | — | Location, Comment |
| Feed chooser `#/log/feed` | Time | [Left · Right] one row (each starts); Repeat last bottle (saves); [Bottle… · Past feed…] one row (open forms) | — | Location, Comment |
| Sleep chooser `#/log/sleep` | Time | Nap, Night (each starts); Past sleep… | — | Location, Comment |
| Bottle `#/log/feed/bottle` | Time | Amount stepper; Breast milk / Formula | Save | Location, Comment |
| Past feed `#/log/feed/past` | Start | Side rows; + Add side | Save | Location, Comment |
| Past sleep `#/log/sleep/past` | Start, End | Nap / Night; rating | Save | Time to put down, Location, Comment |
| Running feed `#/log/feed/<id>` | Started (Change), Ended | side, timer, per-side times; Switch to … | Stop | Location, Comment |
| Running sleep `#/log/sleep/<id>` | Started (Change), Ended | Nap / Night; timer; rating (prompt or row) | Stop and save | Time to put down, Location, Comment |
| Edit diaper / bottle / sleep | Time or Start | kind fields as toggles | Save | (sleep: Time to put down), Location, Comment |
| Edit stopped breast feed | Start, End | side totals; Edit sides (#57) | Save | Location, Comment |
| Solids (#33, later) | follows the same rule; its design owns the field list | | Save | Location, Comment |

On running screens the Started line sits right under the timer, and Ended sits
right above Stop, because Ended only matters for the Stop tap; the other
choices are between them (exact order in the §6.2 and §6.4 diagrams).

**Where Save sits: directly under the main choices, above the Optional
group.** Options considered:

| Option | For | Against |
| --- | --- | --- |
| A. Save at the very end, after Comment (the wireframe's "big Save at the bottom") | One obvious place; reached last | Every save needs a scroll on a 375 × 667 screen once Location chips wrap, for fields that are optional and usually untouched. Defeats the point of #34 |
| **B. Save right after the main choices (chosen)** | Lands at about 520–600 px, inside the thumb zone, with no scroll on the smallest target screen; the usual path (time → choice → Save) never scrolls; the optional fields stay visible right below on a 6.1" phone | After typing a comment the parent scrolls up one flick to Save (the keyboard's Done closes first) |
| C. Sticky Save bar fixed to the bottom of the viewport | Always under the thumb | iOS Safari moves fixed bars when the keyboard opens; it covers the Optional fields and the toast slot; one more layout mode to test in light and dark |

B is the simplest that keeps the main path scroll-free, and Location and
Comment being optional means most saves never touch them. The Save button
commits every field on the form, including the Optional ones below it (it is
one form; nothing below Save is lost or saved separately). A validation issue
in an Optional field shows under that field and focus moves there (§4.6), so
the browser scrolls it into view. Running screens follow the same rule with
Stop, and their Optional fields save as you go (§5.3), so nothing below Stop
waits for Stop. Recorded in ADR 0025.

**Half-width pairs.** `.btn-pair` is a two-column grid with an 8 px gap inside
the 16 px screen padding. On a 375 px screen each button is
(375 − 32 − 8) / 2 = 167 px wide; on 390 px, 175 px. Left and Right keep
`.btn-action` height (72 px, `--tap-quick`); Bottle… and Past feed… are 60 px
(`--tap-min`, they open forms and do not save). The labels ("Left", "Right",
"Bottle…", "Past feed…") fit on one line at 1.3 rem; if a label ever wraps,
the button grows taller, never narrower. Left is always the left column and
Right the right column, matching the baby's sides as the parent sees the
screen. With a breast feed running, the pair is replaced by the running feed
card (§6.2). The card is the one exception to "Time first": it sits at the very top
of the chooser, above the Time field (as built; #40), because it is the state
of the screen, not a choice. Repeat last bottle, Bottle… and Past feed… and the
Optional group stay in their places below Time.

**Height budget** (estimates for the sw-engineer; the tests decide). Header
84 px (16 + 60 + 8), screen padding 8, Time field about 236 px (label, two
chip rows, the picker input, margins):

| Screen | Up to the last main button (px) | 375 × 667 | 390 × 844 |
| --- | --- | --- | --- |
| Diaper | 92 + 236 + 3 × 72 + 2 × 8 = 560 | fits | fits |
| Feed (no feed running, with Repeat) | 92 + 236 + 72 + 8 + 72 + 8 + 60 = 548 | fits | fits |
| Sleep | 92 + 236 + 72 + 8 + 72 + 8 + 60 = 548 | fits | fits |
| Bottle, to the bottom of Save | 92 + 236 + 100 + 100 + 72 = 600 | fits (tight) | fits |
| Running feed, to the bottom of Stop | about 680 | does not fit | fits |
| Running sleep, prompt closed, to the bottom of Stop | about 680 | does not fit | fits |
| Running sleep, night prompt open | about 880 | no | no; the prompt itself is fully visible |
| Past feed, past sleep, edit forms | 700–1000 | no | no (order rule only) |

If the bottle form does not fit at 375 × 667, the sw-engineer may reduce
vertical margins (for example `.field` 16 → 12 px) but never a target below
60 px. Bottle… and Past feed… in one row is what makes the feed chooser fit
at 375 × 667 (stacked they would end near 640 px).

**What the fit tests check** (Playwright, no scrolling, `scrollY` 0). The
emulated viewport has no iOS status bar or home indicator, so the tests keep a
reserve `R` at the bottom: `R = 20` at 375 × 667 (iPhone SE status bar) and
`R = 93` at 390 × 844 (iPhone 15 standalone, 59 top + 34 bottom). An element
"fits" when its bounding box has `top ≥ innerHeight / 3` (thumb reach, buttons
that save only) and `bottom ≤ innerHeight − R`. The manual case N-01.M2
confirms it on the real phone.

---

## 6. Kind-specific parts

### 6.1 Diaper (#6) [F-03]

- Chooser `#/log/diaper` (order §5.5):

  ```
   ‹ Back   Diaper
   Time  [ Now · 9:41 PM ✓ ] [ −5 min ] [ −15 min ] [ −30 min ] [ −1 h ] [ Other time ]
   [ Wet ]                                 ← btn-action, 72 px, saves
   [ Dirty ]
   [ Both ]
   ── Optional
   Location chips · [ Add a comment ]
  ```

  Each of Wet, Dirty, Both saves `create({ kind: 'diaper', details: { type },
  start?, location, comment })` with the Location and Comment shown below it.
- Edit: Time, the three as a toggle group (stacked, one per row, as the chooser's
  buttons are; `chips-stack`), Save, then Location and Comment.

### 6.2 Breast feed (#7) [F-01, F-04, ADR 0011]

- Chooser `#/log/feed` (order §5.5; time = when the feed started):

  ```
   ‹ Back   Feed
   Time  [ Now · 9:41 PM ✓ ] [ −5 min ] [ −15 min ] [ −30 min ] [ −1 h ] [ Other time ]
   [    Left    ] [    Right    ]          ← .btn-pair of btn-action, 72 px tall, ≥ 167 px wide; each starts a timer on that side
   [ Repeat last bottle · 4 oz formula ]   ← only when a bottle exists; saves
   [ Bottle… ] [ Past feed… ]              ← .btn-pair, 60 px; open forms
   ── Optional
   Location chips · [ Add a comment ]
  ```

  Left and Right stay two taps from Home and record the side: the button's
  side is the first segment's side [F-01, N-03, #34].
- Start: `startBreastFeed(side, { start?, location, comment })`. **Repository
  change:** `TimerInput` gains `start?: UtcMs` (default `now()`), used for the
  first segment's start and the entry's `start`; zone is `zone()`; validation
  as today (not in the future). Same for `startSleep`. A start older than 24 h
  is refused by the form with "Use Past feed for older feeds."
- If a breast feed is already running, the chooser shows its card at the top,
  above the Time field (side, elapsed, Switch, Stop, Open), instead of
  Left/Right (§5.5; the rest of the chooser is unchanged).
- Running feed `#/log/feed/<id>`:

  ```
   Breast feed · running
   RIGHT                               ← current side, large
   12:03                               ← total elapsed since the first segment (timer-big)
   Left 10:00 · Right 2:03             ← sideMs, open segment up to now
   Started 9:29 PM  [Change] [Undo]    ← components/started-change.ts (#36, F-02.10)
   [ Switch to Left ]                  ← switchSide(id)
   Ended  [ Now ✓ ] [ −5 min ] [ −15 min ] [ Other time ]
   [ Stop ]                            ← stopTimer(id, at?)
   ── Optional
   Location chips · Comment            ← save as you go (§5.3)
  ```

  The start of a running breast feed is shown read only with a Change button
  (#36): a change moves the first segment's start, from which the entry start
  is derived (the #36 exception to data-model §6.2, see "Decisions for #8 and
  #30" in §10). It cannot move to or past
  the end of the first segment (the first side switch): the screen checks
  this before writing and says "The start must be before the first side
  switch." (§10, F-04.26). A stopped feed's times are corrected in #11.
- Past feed `#/log/feed/past` (a feed that was not timed): Start, then
  rows `[Left|Right] [− 10 min +]`, "+ Add side" (adds the other side), Save,
  then the Optional group (Location, Comment).
  Segments are contiguous from the start: row i runs from the end of row i−1
  for its minutes. Saves `create({ kind: 'feed', details: { method: 'breast',
  segments } })` with no `start`/`end` (derived). Minutes 1–120 per row; the
  whole feed ≤ 24 h.

### 6.3 Bottle (#7) [F-01, F-13 hook]

- Form `#/log/feed/bottle` (order §5.5): Time; amount stepper with a decimal
  input (`inputmode="decimal"`; "4,5" is read as 4.5); milk toggle Breast milk |
  Formula; **Save**; then the Optional group (Location, Comment). (The
  "Add finish time" option is withdrawn, ADR 0023.)

  ```
   ‹ Back   Bottle
   Time  [ Now · 9:41 PM ✓ ] [ −5 min ] … [ Other time ]
   Amount  [ − ] [ 4 ] oz [ + ]
   Milk    [ Breast milk ] [ Formula ✓ ]
   [ Save ]                                ← btn-action, fully visible at 375 × 667
   ── Optional
   Location chips · [ Add a comment ]
  ```
- Unit hook (pure, `bottle-vm.ts`):

  ```ts
  export function volumeInput(units: 'us' | 'metric'):
    { unit: 'oz'; step: 0.5; min: 0.5; max: 32 } | { unit: 'ml'; step: 10; min: 5; max: 1000 };
  ```

  `units` comes from `ctx.settings.getUnits()` (per phone, default `us`). The
  amount is stored as entered, `{ value, unit }` (data-model §2.2); the edit
  screen keeps the stored unit.
- Prefill: milk and amount from `latestBottle()`. Same unit: the amount is
  copied exactly. Other unit (F-13.9, decision 165): converted with
  `convertVolume` (`src/domain/units.ts`), rounded to the form's step (0.5 oz
  or 10 ml, half up) and clamped to the form's min/max. With no previous
  bottle, milk is unselected and must be chosen.
- **Repository change:** `latestBottle(): Promise<FeedEntry | undefined>` —
  newest non-deleted feed with `details.method === 'bottle'`, read through the
  `[kind+start]` index in reverse.
- Repeat last bottle (chooser): `create({ kind: 'feed', details: { method:
  'bottle', milk, amount } (copied exactly), start?, location, comment })` with
  the chooser's time, location and comment. The label shows the amount and
  milk, e.g. "Repeat last bottle · 4 oz formula".

### 6.4 Sleep (#8) [F-02, F-04, F-15, F-17]

- Chooser `#/log/sleep` (order §5.5): Time (= fell asleep), then Nap, Night
  (each starts a timer, 72 px, stacked), Past sleep… (60 px), then the
  Optional group (Location, Comment). A running sleep shows in place of Nap
  and Night. Nap and Night stay stacked: #34 asked for one row only for
  nursing, and the screen fits without it (§5.5).
- Start: `startSleep({ type, rating: null, settleMinutes: null }, { start?,
  location, comment })`, then navigate to the running screen.
- Running sleep `#/log/sleep/<id>`:

  ```
   Night sleep · running             [ Nap | Night ✓ ]     ← updateSleepDetails({ type })
   1:42:10                                                  ← timer-big
   Started 9:02 PM  [Change] [Undo]                         ← started-change.ts; update({ start })
   ┌ How hard was it to put baby down?                      ← prompt card (night, unrated, not skipped)
   │ [1] [2] [3] [4] [5]                                    ← one tap saves rating
   │ Went down easily          Very hard          [Skip]
   └                                                        (else the row "Rate put-down (optional)")
   Ended  [ Now ✓ ] [ −5 min ] [ −15 min ] [ Other time ]
   [ Stop and save ]                                        ← stopTimer(id, at?), queued last (§6.6)
   ── Optional
   Time to put down  [ − ] [ 20 min ] [ + ]                 ← settleMinutes, saves as you go
   Location chips · Comment                                 ← save as you go
  ```

  "Time to put down" moves below Stop with Location and Comment (#34): it is
  optional (F-17), it saves as you go, and Stop flushes a pending value before
  stopping (§6.6), so nothing typed there is lost. With it above Stop, Stop
  would not fit on a 390 × 844 screen even with the prompt closed (§5.5).
  The past and edit sleep forms put it in the same place, above Location;
  their Save commits it with the rest of the form.

- Put-down rating (pure rule, `sleep-vm.ts`) [F-15]:
  - night and `rating === null` and not skipped this visit → prompt card
    expanded, above the other fields;
  - nap → a collapsed row "Rate put-down (optional)"; one tap expands, one tap
    rates;
  - rated → the row shows the selection; tapping another number changes it;
    tapping the selected one clears it (back to `null`).
  - Each tap is one `update(id, { details })` [F-15 vv: "saves in one tap"].
  - Labels: 1 "Went down easily", 5 "Very hard" (wireframe); 2–4 show numbers
    only.
  - The past-sleep form uses the same rule (prompt expanded for night).
  - Phase 1 always prompts for night; "by default" implies a later setting
    (Phase 3 settings), see Q3.
- Time to put down [F-17]: blank = `null`; + from blank gives 5; steps of 5;
  the input also takes a typed whole number; range 0–240 (`SETTLE_MAX_MINUTES`).
- Past sleep `#/log/sleep/past` (order §5.5): Start (required; the time field
  starts unset with "Set start"), End (default Now), type Nap / Night
  (required, no default), rating, **Save**, then the Optional group: Time to put down,
  Location, Comment. Save → `create({ kind: 'sleep', details, start, end })`
  with every field, including those below it.

### 6.5 Running timers: display and stop [F-04, D-10]

- Home timer card (`components/timer-card.ts`, view model `timer-vm.ts`):

  ```
   Night sleep · 1:42:10                     [ Stop ]
   Breast · Right · 12:03 (L 10:00 · R 2:03)  [ Switch to Left ] [ Stop ]
  ```

  The card body opens the running screen. Elapsed values are computed on every
  tick from stored UTC (`now − start`, `sideMs`), never kept in memory; the
  ticker paints at once when the page becomes visible, so a reopened app shows
  the right time immediately [F-04, D-10, TZ-02].
- Stop on the card = `stopTimer(id)` at now. If the timer is older than 24 h
  (`timer-vm` flag `overLimit`), the card says "Running over 24 h — set the end
  time" and its button opens the running screen with the Ended field focused
  instead of stopping (a stop at now would fail validation, data-model Q5).
- Starting a timer of a kind that is already running (`ConflictError`, for
  example from a second phone's data in Phase 2 or a stale screen) shows a
  confirm bar: "A night sleep is already running since 9:02 PM." [Open it]
  [Stop it and start new]. Nothing is stopped without that tap, and the bar
  takes it only once it could have been read (§4.6, #137).
- A route `#/log/<kind>/<id>` whose entry is no longer running shows the edit
  form; one that is deleted or missing shows "This entry was deleted." and a
  Home button.
- A route to an entry the screens cannot render (#35) shows "Couldn't load
  this entry. Try again." and a Home button, never a blank screen. One pure
  guard decides, before any field is built:

  ```ts
  // entry-form-vm.ts
  export function canEdit(e: unknown, routeKind: EntryKind): boolean;
  //  true only when e is a record, e.kind === routeKind, and
  //  validateEntry(e, { mode: 'import' }) returns no issues
  //  (structure only, no "not in the future" check).
  export function editBlock(e: unknown, routeKind: EntryKind): 'ok' | 'wrong-kind' | 'unreadable';
  //  the screen's switch: 'wrong-kind' when e is a record of another kind; 'unreadable' for anything
  //  else canEdit refuses. canEdit(e, k) === (editBlock(e, k) === 'ok').
  ```

  So it covers bad `details` (a breast feed with `details: null`, `{}`, or
  `segments` not an array; a sleep with `details: null`) **and** every other
  field: a bad `startZone`, `location: null`, a non-string `comment`, and so
  on. A kind mismatch keeps its own message ("This entry can't be edited on
  this screen.", F-07.9), checked before the validation part. Both running
  screens and the edit screen call it (the running screens via
  `isUsableTimer`, which must agree with it for running records). The record
  is not written (D-05). The message is fixed app text; no stored field is
  echoed.

```ts
// timer-vm.ts (pure)
interface TimerCardVm {
  id: Uuid; kind: 'sleep' | 'feed';
  title: string;               // 'Night sleep', 'Nap', 'Breast · Right'
  elapsedMs: number;           // now − start
  sides?: { left: number; right: number; current: Side };   // breast only
  switchLabel?: string;        // 'Switch to Left'
  overLimit: boolean;          // elapsedMs > MAX_INTERVAL_MS
}
export function buildTimerCard(e: Entry, now: UtcMs): TimerCardVm;
```

### 6.6 Running-screen writes: one queue, merge in the transaction (#35) [F-04, F-02, F-15, F-17, D-01]

**The races (security review of #8, Sev 3, and decision 117).** Today a
running screen has three separate write chains: the sleep details queue
(type, rating, settle), the Started Change/Undo chain in
`started-change.ts`, and the Location/Comment autosave in
`running-fields.ts`. Stop waits only for the first. And the sleep screen keeps
`{ type, rating, settleMinutes }` in memory and writes the whole object, so:

1. a write from one chain can land after Stop, or two chains interleave;
2. a details write from this screen overwrites a newer value written by
   another tab, the Home rating ask or the edit form (lost update), because
   the screen's copy is not refreshed from the live query;
3. Undo writes the remembered start back even if another tab changed the
   start since (decision 117);
4. reopening Change resets the Undo baseline (decision 118);
5. the second rating ask (`components/rating-ask.ts`) reads the entry and
   then writes the whole details in a separate step, so a change saved in
   between (another tab, the edit form) is lost (#35 item 2);
6. a queued write that finishes after the parent has left the running screen
   can still call `toEdit` and mount the edit form over whatever screen is
   showing now, and any other late error is dropped silently (#35 item 3,
   `log-sleep-run.ts` dispatcher and details queue; the feed screen has the
   same shape).

(Items 1, 2, 5 and 6 are the security review's Sev 3 text from #35, as
given by the PM; 3 and 4 are decisions 117 and 118. #35 item 4, damaged
running records being invisible, is a #11 hook, §11.)

The #40 reviews (decisions 131 and 135) added these edges of the same
queue, handled in §10 "Decisions for #40":

7. a tap back to the stored place while another place is still in flight
   is skipped as "already saved", so the wrong place stays stored;
8. a comment or settle write that failed is not resent by Stop, so the
   timer stops with the typed text lost, or Stop is refused over an error
   that a later write already fixed;
9. the "until I clear it" default is marked applied before
   `setTempLocation` succeeds, so a failed default is never retried;
10. a double tap on Undo sends a second, stale compare-and-set that is
    refused and shows the "changed on another screen" line; an Undo or
    Change result that lands after Back repaints the old screen's DOM.

**Expected behaviour.**

- **One queue per running screen** (`components/write-queue.ts`, new):

  ```ts
  export const QUEUE_CLOSED: unique symbol;            // the distinct "closed" signal
  interface WriteQueue {
    /** Runs `write` after every earlier one has settled, in call order. Never two at once.
     *  After close(): `write` is not called and the promise resolves to QUEUE_CLOSED. */
    run<T>(write: () => Promise<T>): Promise<T | typeof QUEUE_CLOSED>;
    /** Resolves when everything queued so far has settled. */
    idle(): Promise<void>;
    /** Refuses NEW calls only. Writes already queued always run to the end; nothing is cancelled. */
    close(): void;
  }
  export function createWriteQueue(): WriteQueue;
  ```

  Every write the running screen makes goes through it, in tap order: type,
  rating, Skip's `markRatingSkipped`, settle, Started Change and Undo,
  Location (including `findOrAddPlace` for a new name and the "until I clear
  it" `setTempLocation`), Comment, Switch side and Stop. `started-change.ts`
  and `running-fields.ts` take the queue as a parameter instead of keeping
  their own chains. A failure of one write is handled where it was queued and
  does not stop later writes.
- **`queue.run` is called synchronously in the event handler** (security
  review of #34/#35, Sev 2). No handler may `await` anything before calling
  `queue.run`; every async preparation (`resolveLocation` /
  `findOrAddPlace`, `applyMakeDefault` / `setTempLocation`, a settings read,
  parsing that awaits) runs **inside** the queued closure. Otherwise a write
  prepared before a Stop tap would be queued after it and land on a stopped
  entry, or be refused by a closed queue. Example: a place chip tap is
  `queue.run(async () => { const loc = await resolveLocation(choice);
  await entries.update(id, { location: loc }); if (makeDefault) await
  applyMakeDefault(loc); })`, called in the click handler itself.
- **A caller holding user input never drops it silently.** If `run` returns
  `QUEUE_CLOSED` for a write that carries the parent's input (comment,
  settle, location, rating), the caller raises the late-write toast below
  ("A change to the running timer wasn't saved.", Open). Only after a
  successful Stop can this happen, and only for input given after Stop was
  tapped.
- **Flush and close, in this order.**
  - *Switch to the edit form* (a `ConflictError` while mounted, or the live
    query sees the entry is no longer running): first queue the flush of the
    pending settle value and of the comment being typed, then switch. The
    queue is **not** closed: the flushed writes run against the stopped (or
    changed) entry; `updateSleepDetails` and `update` work on stopped sleeps,
    so the input is kept. Their late results follow the "not mounted" rule.
  - *Unmount* (Back, route change): flush through the queue as above; not
    closed.
  - *Successful Stop*: only here is the queue closed for good.
  - *App goes away* (#35 review item 9, §5.3 "nothing is lost if the app is
    closed"): on `pagehide` and on `visibilitychange` to `hidden`, a running
    screen queues the flush of the pending settle value (cancelling the
    600 ms debounce) and of the comment being typed even if the textarea has
    not blurred. A flush with nothing pending, or a value equal to the stored
    one, queues nothing.
- **Stop is queued last, and only stops when its own flush succeeded.** The
  Stop tap, synchronously: queues the settle and comment flush writes, then
  queues one closure that checks their results and then calls `stopTimer`.
  If any write from this flush was refused (`ValidationError` or any other
  failure), `stopTimer` is **not** called: the field error shows under its
  field (or the form-level line), Stop is re-enabled, and the screen stays.
  It never goes Home silently with input lost. On success: `queue.close()`,
  toast, the decision-100 ask if due, Home. The toast's duration comes from
  the entry `stopTimer` returned.
  *Refined in #40 (decision 135, §10 "Decisions for #40"):* Stop's flush
  also **retries** a comment or settle value that differs from the stored
  one after an earlier write of it failed; a `ConflictError` or
  `NotFoundError` of an input write never refuses Stop (it gives the one late
  toast and the switch to the edit form); a failed tap write (type, rating,
  location) refuses the next Stop once, unless a later write of that same
  field succeeded or the parent edited it. Leaving (switch, unmount,
  `pagehide`, `visibilitychange: hidden`) tries a retryably failed comment or
  settle once more; failure state is set inside the queued closure
  (decision 141).
- **Sleep details are patched, not replaced.** New repository method:

  ```ts
  // src/repo/entries.ts (additive)
  updateSleepDetails(id: Uuid, part: Partial<{ type: SleepType; rating: Rating | null; settleMinutes: number | null }>):
    Promise<WriteResult>;
  ```

  Exact rules, in order, all inside one rw transaction (security review Sev 2):
  1. `part` must be a plain record (`isRec`: non-null object, not an array);
     otherwise `ValidationError [{ field: 'details', code: 'not-object' }]`.
  2. Only **own** keys of `part` are read (`Object.keys`). Any own key other
     than `type`, `rating`, `settleMinutes` (including an own `__proto__`
     key, `constructor`, anything) → `ValidationError [{ field: 'details',
     code: 'not-editable' }]` (the unknown key's name is not echoed: no
     caller text in errors, §4.6). Nothing is written.
  3. Keys whose value is `undefined` are ignored.
  4. Load the record (`load(id)` throws `NotFoundError` when missing).
     Deleted, or `kind !== 'sleep'` → `ConflictError` (no reason).
  5. The stored `details` must be a plain record; otherwise `ConflictError`
     (no reason): a damaged record is never "repaired" by a merge.
  6. If no key is left, or every given value equals the stored one, return
     the stored entry **without writing**: no `updatedAt`, `dirty` or
     `localSeq` change and the undo slot is not replaced.
  7. `next.details = cleanDetails('sleep', { ...storedDetails, ...picked })`,
     where `picked` is a fresh object built from the allowed keys only (never
     spread `part` itself). `cleanDetails` keeps exactly `type`, `rating`,
     `settleMinutes`, so an extra key in stored data is dropped.
  8. `updatedAt = now`; `validateEntry` (user mode); commit (dirty, localSeq,
     undo slot as an update). Works on a running or a stopped sleep.

  The running sleep screen sends only the field the parent changed (a rating
  tap sends `{ rating }`, a type tap `{ type }`, a settle change
  `{ settleMinutes }`).
- **The stopped-sleep edit form sends only changed detail fields** (security
  review item 7, adopted now, not in #11). On Save, the edit form compares
  each of type, rating and settle minutes with the value it loaded and sends
  only the changed ones through `updateSleepDetails`; the common fields
  (start, end, location, comment) that changed go through `update` with the
  same rule (only changed fields, §4.8). Without this, saving a type change
  would wipe a rating of 4 saved elsewhere since the form opened. The two
  calls are made in that order; if the first fails, the second is not made.
  The past forms (`create`) and the bottle and diaper edit forms keep
  whole-object details: their details are one or two fields the parent sees
  together.
- **The second rating ask writes one field too** (#35 item 2, decision 100).
  `rating-ask.ts` (the card shown on Home or the next screen after a Stop of
  an unrated night) no longer reads the entry first. A rating tap is exactly
  one call, `updateSleepDetails(id, { rating })`, so type and settle minutes
  are taken from the record inside the transaction and anything saved in the
  meantime is kept. Results: success → the card closes; `NotFoundError` (the
  record is missing; `load()` throws it) **or** `ConflictError` (deleted, or
  no longer a sleep) → the card closes and the toast says "This sleep was
  deleted."; any other error → the card stays with "Couldn't save the
  rating. Try again." (as today). Skip writes nothing. A double tap
  sends one write (the card's buttons are disabled while it is in flight).
- **Late results after leaving the screen** (#35 item 3). Each running screen
  keeps a `mounted` flag, set false at unmount before the final flush. The
  writes already queued (including that flush of a pending settle value or
  comment) still run to the end, because the parent's input must not be
  lost. Their result handlers check `mounted`:
  - mounted: `ConflictError` with `reason === 'start-changed'` → the Undo
    message below (checked **before** the generic branch); any other
    `ConflictError` or `NotFoundError` → flush, then the edit form for this
    entry (which shows "This entry was deleted." when it is gone); a field
    `ValidationError` → under the field; anything else → the screen's
    form-level line.
  - not mounted: never navigate and never touch the DOM of the old screen.
    Any failure (including `QUEUE_CLOSED` for a write carrying input) shows
    one toast, "A change to the running timer wasn't saved." with an "Open"
    action that goes to `#/log/<kind>/<id>` (ids only, no user text). Several
    late failures from one screen give one toast. Success after unmount does
    nothing visible.
  - The dispatcher (`logSleepEntry` / `logFeedEntry`) checks `disposed`
    before `toEdit` too, so a late running-screen callback cannot mount the
    edit form after the route has changed.
- **The screen shows what is stored.** On each live-query update the running
  sleep screen repaints type, rating and settle from the stored entry, except
  a field that has a write from this screen still queued (so a tap does not
  flicker back) and the settle input while it has focus.
- **Undo is compare-and-set.** `EntryRepository.update` gains an optional third
  argument:

  ```ts
  update(id: Uuid, patch: EntryPatch, opts?: { ifStart?: UtcMs }): Promise<WriteResult>;
  // src/repo/errors.ts (additive): ConflictError gains `readonly reason?: 'start-changed'`.
  ```

  Repository rules, inside the one rw transaction, in this order:
  1. `opts` present and `'ifStart' in opts` (an own key, tested with `in`,
     **never for truthiness**): the value must be a safe integer
     (`Number.isSafeInteger`). `null`, `undefined` written explicitly, `NaN`,
     a string or a fraction → `ValidationError [{ field: 'ifStart', code:
     'bad-value' }]`, nothing written.
  2. `load(id)`: missing → `NotFoundError`.
  3. Deleted → `ConflictError` **with no reason** (the existing check, first).
  4. `ifStart` given and the stored start differs → `ConflictError` with
     `reason: 'start-changed'`; nothing written.
  5. The rest of `update` as today.

  Screen rules (`started-change.ts`), per visit to the screen:
  - `lastWritten` is set **only** from a successful Change's
    `WriteResult.entry.start` (the stored value the repository returned),
    never from the requested time. It starts unset on every visit.
  - **Undo is shown only when this visit has a `lastWritten`** (and so a
    baseline) and `lastWritten` differs from the baseline. Opening Change
    without a successful write shows no Undo. If another tab moves the start
    afterwards, Undo stays visible and a tap is refused by `ifStart` with the
    message below, so the parent learns why nothing changed.
  - Undo **always** sends `update(id, { start: baseline }, { ifStart:
    lastWritten })`; with no `lastWritten` there is no Undo button to tap.
  - Result handling checks `e instanceof ConflictError && e.reason ===
    'start-changed'` first: the control shows "The start was changed on
    another screen, so Undo was not applied." (app text only, under the
    Started line), hides Undo, clears the baseline and `lastWritten`, and
    repaints the stored start; it does not switch to the edit form. Only
    then the generic branch: another `ConflictError` or `NotFoundError` →
    the edit form (mounted) or the late toast (not mounted).
  - A Change itself sends no `ifStart`: it is an absolute time the parent
    chose.
- **Undo baseline (decision 118).** The baseline is the stored start at the
  **first** Change tap of this visit to the screen. Closing and reopening
  Change keeps it. Baseline and `lastWritten` are cleared when Undo succeeds,
  when Undo is refused as above, and when the screen is left (unmount).
  *Refined in #40 (decision 135):* Undo is disabled from its tap until its
  write settles; the values captured at the tap are used only once the
  screen was disposed; after dispose the Change and Undo results never
  touch the old DOM (§10 "Decisions for #40").

Flow of a quick rating tap followed by Stop (running sleep):

```
tap "4"          (click handler, sync) queue.run(() => entries.updateSleepDetails(id, { rating: 4 }))   [F-15]
type "20", tap Stop  (click handler, sync, no await before these calls)
                 f = queue.run(() => updateSleepDetails(id, { settleMinutes: 20 }))   ← debounce cancelled  [F-17]
                 queue.run(async () => {
                   if (await f failed, retryable) { show error under the field; re-enable Stop; return }   ← never stop over lost input (#40: Conflict/NotFound do not refuse)
                   checkSleepEnd(at, stored start, now)
                   stopTimer(id, at)  →  repo tx: load, end/endZone/running 0, validate, put     [F-04, D-10]
                 })
                 success → queue.close(); toast; askRatingAtStop (rated → no ask); nav home
another tab sets type Nap meanwhile → its write is kept: the two rating/settle patches never carry `type`
```

No schema change: the merge and the compare-and-set read the record inside
the existing rw transaction. Phase 2 sync is unaffected (each write still
bumps `localSeq` and sets `dirty`; D-04 compares server `rev`, never clocks).
Alternatives and reasons: ADR 0026. Refinements from the #34/#35 reviews are in
§10, "Decisions for #40".

---

## 7. Flow of a quick-log write (diaper, 2 taps)

```
Home: tap "Diaper"
  nav.go({ name: 'log', kind: 'diaper' })
  app.ts: guardLeave ok (Home has no form) → hide nav bar, hide update banner → mount log-diaper
  log-diaper:
    defaultLoc = await settings.getDefaultLocation()          [F-16, F-19]
    watch(listPlaces) → chips;  ticker → "Now · 9:41 PM"       [F-06]
    render: Time, Wet/Dirty/Both, then Optional (Location, Comment)   [§5.5, #34]
    forms.register(isDirty, confirmLeave)
tap "Wet"
  1. busy: disable Wet/Dirty/Both
  2. issues = checkCommon(state, ctx.now())  → none
  3. loc = resolveLocation(state.location)    (saved: no write)
  4. { entry } = await entries.create({ kind: 'diaper', details: { type: 'wet' },
                                       location: loc, comment: '' })      // start omitted → now()
       repo: one rw transaction; validateEntry; add; commit          [D-01, D-03, D-10]
  5. if makeDefault → settings.setTempLocation(…)                     [F-19]
  6. unregister guard; toast("Wet diaper logged · 9:41 PM", Edit)
  7. nav.go(home) → Home's live queries re-run (Phase 1 cards in #10)  [S-13 hook]
```

Flow of a stop from Home (1 tap):

```
tap "Stop" on the sleep card
  busy (card buttons disabled)
  vm.overLimit ? nav.go(running screen, focus Ended) : await entries.stopTimer(id)
     repo: end = now(), endZone = zone(), running = 0; validate; put  [F-04, D-10, TZ-02]
  ValidationError(end/too-long) → go to running screen with the message
  ConflictError (already stopped) → nothing; live query repaints
  toast("Night sleep stopped · 7:42:10", Edit)
```

---

## 8. Routes and module layout (ADR 0012)

### 8.1 Routes

```ts
// src/ui/context.ts — additive
type LogVariant = 'bottle' | 'past';
type Route =
  | { name: 'home' }
  | { name: 'timeline'; day?: DayKey }
  | { name: 'log'; kind: EntryKind; id?: Uuid; variant?: LogVariant }
  | { name: 'settings' };
```

| Hash | Screen | Issue |
| --- | --- | --- |
| `#/log/diaper` | diaper chooser | #6 |
| `#/log/feed` | feed chooser | #7 |
| `#/log/feed/bottle` | bottle form | #7 |
| `#/log/feed/past` | past breast feed form | #7 |
| `#/log/sleep` | sleep chooser | #8 |
| `#/log/sleep/past` | past sleep form | #8 |
| `#/log/<kind>/<uuid>` | running entry, else edit form | #6–#8 |
| `#/settings` | settings (Location section) | #5 |

`parseRoute` accepts `variant` only for those three combinations, and never
with an id; anything else still goes Home. `formatRoute` round-trips every
route (existing N-04.5 tests extend).

### 8.2 Files

```
src/domain/text.ts                   wellFormed, normalizePlaceName, hasVisibleChar,
                                     normalizeComment (pure)                        #5
src/domain/places.ts                 placeKey, usablePlaces, tie-break (pure)       #5
src/domain/validate.ts               names and comments must be normalised, names
                                     must have a visible char, both modes (§3.2)    #5
src/repo/locations.ts                resolveDefaultLocation(db) (used in a tx)      #5
src/repo/settings.ts                 findOrAddPlace; addPlace/renamePlace dedupe;
                                     removePlace guard; listPlaces skips bad
                                     records; validated, resolved getTempLocation   #5
src/repo/entries.ts                  comments through normalizeComment, location
                                     names through normalizePlaceName              #5
src/repo/entries.ts                  TimerInput.start; latestBottle; uses locations #7, #8
src/sw/client.ts                     FormGuard: confirmLeave, guardLeave (additive)  #6
src/ui/form-guard.ts                 implements the above                           #6
src/ui/context.ts, router.ts         LogVariant; AppContext.toast                    #6
src/ui/app.ts                        nav hidden on log; temp banner slot; toast;
                                     guardLeave on hashchange; SCREENS.log/settings  #5, #6
src/ui/screens/log.ts                dispatcher by kind / variant / id              #6
src/ui/screens/log-diaper.ts                                                         #6
src/ui/screens/log-edit.ts                                                           #6
src/ui/screens/log-feed.ts, log-bottle.ts, log-feed-past.ts                          #7
src/ui/screens/log-sleep.ts                                                          #8
src/ui/screens/settings.ts           Location section                               #5
src/ui/screens/home.ts               timer cards with Stop/Switch                   #7, #8
src/ui/components/entry-fields.ts, time-field.ts, comment-field.ts,
                  choice-buttons.ts, confirm-bar.ts, toast.ts                        #6
src/ui/components/location-field.ts, temp-location-banner.ts                         #5 (used by #6)
src/ui/components/stepper.ts                                                         #7
src/ui/components/rating.ts                                                          #8
src/ui/components/timer-card.ts                                                      #7
src/ui/view/entry-form-vm.ts, time-vm.ts, issue-text.ts                              #6
src/ui/view/places-vm.ts                                                             #5
src/ui/view/feed-vm.ts, bottle-vm.ts, timer-vm.ts                                    #7
src/ui/view/sleep-vm.ts                                                              #8
src/ui/styles/components.css         classes in §5.4
src/ui/components/entry-fields.ts    timeEl + optionalEl instead of one el (§4)      #34
src/ui/screens/log-*.ts              order of §5.5; .btn-pair on the feed chooser     #34
src/ui/components/write-queue.ts     one queue per running screen (§6.6)             #35
src/ui/components/started-change.ts, running-fields.ts
                                     take the queue; baseline kept; Undo with ifStart #35
src/repo/entries.ts                  updateSleepDetails; update(…, { ifStart })      #35
src/repo/errors.ts                   ConflictError.reason (additive)                 #35
src/ui/view/feed-vm.ts               checkRunningFeedStart                            #35
src/ui/view/issue-text.ts            index-free keys; new texts (§4.5, §4.6)          #35
src/ui/view/entry-form-vm.ts         canEdit(entry)                                   #35
src/ui/components/rating-ask.ts      one updateSleepDetails({ rating }) call           #35
src/ui/screens/log-sleep-run.ts, log-feed-run.ts
                                     mounted flag; late results → toast, never nav    #35
docs/decisions/0025-log-screen-order-and-save-placement.md, 0026-running-screen-write-queue.md
```

`AppContext` gains one member, `toast` (signature below).

The toast is `role="status"`, shows one message at a time (a new one replaces
the old), hides after 6 s, and its text is set with `textContent`. Any user
text in it (a place name in "Logged at Park") is a separate `<bdi>` child:

```ts
toast: { show(t: { parts: Array<string | { user: string }>; action?: { label: string; run(): void } }): void };
//  string = app text (text node); { user } = user text, rendered as h('bdi', {}, user)
```

The same rule applies to the temp-location banner, location chips, Settings
place rows and anywhere a comment is shown: user text is always its own
`<bdi>` element, built with `h('bdi', {}, text)`.

Build order note: #5 lands the location field and the settings section before
any entry screen exists; its Playwright tests use the Settings screen and the
banner, and its form-level tests run with #6.

---

## 9. Security notes [P-09, ADR 0012, ADR 0018]

- **User text** = place names, comments, parent names. It reaches the DOM only
  as text nodes, `textContent`, or an input's `value`; never as markup, never
  in `href`, `src`, `style` or event attributes. It never becomes part of a
  route (routes carry ids only). The existing source scan (P-09.S2) and the
  CSP (`script-src 'self'`, no inline) back this up.
- **Length caps** in two layers: `maxlength` on inputs (80 place, 1000
  comment) and the repository/validation limits (`PLACE_NAME_MAX`,
  `COMMENT_MAX`). Both count UTF-16 code units. The limits that decide are
  measured on the normalised text (client check §4.5 and repository alike);
  a pasted longer text is cut by the input and still checked by the
  repository.
- **Normalised text** (§3.2): place names lose controls, line breaks, bidi
  controls and zero-width/format characters (except U+200D) and must have a
  visible character, so a name cannot be blank-looking, spoof its neighbours
  or break a one-line CSV cell. Comments are NFC, LF-only, without controls
  (except LF, tab), bidi controls or lone surrogates; they keep line breaks
  and are shown with `pre-wrap`.
- **Enforced in validation, both modes**: `validateEntry` and `validatePlace`
  refuse un-normalised names and comments in user and import mode
  (data-model §5.1), so imported text (D-09, #12) and, later, synced text
  cannot carry these characters into the UI or a CSV.
- **Stored data is read defensively**: `tempLocation` is validated on read
  (invalid → Home, never a throw); place records that fail `validatePlace` are
  skipped everywhere the UI reads places (§3.3). One bad record cannot break
  an entry screen.
- **`<bdi>` isolation**: every piece of user text in the banner, chips, Settings
  rows, toasts and comment displays is its own `<bdi>` element (§8.2), so a
  right-to-left name cannot reorder app text around it.
- **No user text in errors or logs**: messages and logs carry field, code and
  ids only (§4.6).
- **No new storage of secrets or identifiers.** Nothing in this design reads
  the network, geolocation (GPS is F-14, Phase 3) or the clipboard.
- **Test data**: fixtures and e2e tests use generic place names ("Place A",
  "Park", "Daycare") and synthetic comments only; the repo is public
  (ADR 0001).
- **Export (#12) needs to know:**
  - place names and comments are free text: CSV cells must be quoted and
    escaped, and a cell starting with `=`, `+`, `-`, `@`, tab or CR must be
    neutralised (decision 79);
  - comments may contain line breaks (LF only) and tabs; place names never
    contain either;
  - import must run `validateEntry` / `validatePlace` in import mode, which
    now refuses un-normalised names and comments (the whole import aborts, as
    data-model §7.1 says); the importer does not silently rewrite them;
  - entries carry location snapshots; the `places` table (including removed
    places) and the `tempLocation` setting are exported as they are; the
    duplicate key is derived and is not exported;
  - an imported place may share a key with a local place (another phone's
    export). Import keeps both (ids differ, D-09 rule "existing ids are kept").
    Merging same-named places across phones is a Phase 2 sync question (Q6).
  - place names and comments are personal data: exports stay out of the repo
    (`.gitignore` patterns exist).

---

## 10. Testable behaviours

Naming: ID first, e.g. `test('F-16.6 findOrAddPlace returns the existing place for a case variant', …)`.
Levels: **V** = Vitest (Node, fake-indexeddb, fake `now`/`zone`/`uuid`);
**P** = Playwright, WebKit, the project's iPhone profile (iPhone 15,
393 × 852 per decision 76; iPhone 13 until the config moves), against
`vite preview` of the production build, `timezoneId: 'America/New_York'`
unless stated, `page.clock` for time; **M** = manual on the iPhone.
Playwright reads stored entries with the raw IndexedDB API in
`page.evaluate` (no test hooks in the app).

### #5 Locations [F-16, F-19]

| ID | Level | Behaviour |
| --- | --- | --- |
| F-16.4 | V | `normalizePlaceName`: trims; collapses spaces, tabs and line breaks to one space; NFC; removes C0/C1 controls, U+2028/2029, bidi controls, U+200B, U+200C, U+2060, U+FEFF, U+00AD; keeps U+200D inside an emoji sequence; a lone surrogate becomes U+FFFD |
| F-16.21 | V | `hasVisibleChar`: false for '', spaces, only U+200B, only U+200D, only a combining mark; true for "A" and an emoji. `findOrAddPlace`/`addPlace`/`renamePlace` with a name of only zero-width characters → `ValidationError` `no-visible`, nothing written |
| F-16.22 | V | Length is measured after normalising: 80 visible chars plus 10 zero-width chars is accepted (stored as 80); the client check (§4.5) agrees with the repository on the same inputs |
| F-16.5 | V | `placeKey`: case and space variants share a key ("Grandma's  HOUSE" vs "grandma's house"); different names differ; fullwidth letters fold (NFKC) |
| F-16.6 | V | `findOrAddPlace` with a case/space variant returns the existing place with `created: false`; table count, `dirty`, `localSeq`, `updatedAt` unchanged; the stored casing is kept |
| F-16.7 | V | `findOrAddPlace` with Home's current name in any case returns place `home` |
| F-16.8 | V | `findOrAddPlace` with a new name adds one place (uuid id, normalised name, `dirty` 1, `localSeq` 1, `rev` null) and returns `created: true`; empty or 81-char names → `ValidationError`, nothing written |
| F-16.9 | V | A name matching only a removed place creates a new place with a new id; the tombstone is unchanged (D-05) |
| F-16.10 | V | `addPlace` of a duplicate → `ValidationError` `name/duplicate`, nothing written; `renamePlace` to another place's name → `duplicate`; renaming a place to a case variant of its own name is allowed |
| F-16.11 | V | `places-vm` chip order: selected, then default, then Home, then the rest by key; a snapshot location not in the list appears selected |
| F-16.16 | V | Bad place records are skipped, not fatal: with records in `places` that fail `validatePlace` (name not a string, name `''`, name with a line break, `id` not a UUID, missing `deleted`) written through Dexie directly, `listPlaces`, `findOrAddPlace`, `placeKey` matching, `places-vm` and `resolveDefaultLocation` do not throw, ignore those records, and leave them unchanged in the table |
| F-16.18 | V | Tie-break among usable places sharing a key (written directly): `findOrAddPlace` and `places-vm` matching pick `home` first, then the oldest `createdAt`, then the smallest id; no write |
| F-16.19 | V | `validatePlace` and `validateEntry` (both `user` and `import` mode) reject a place/location name that is not equal to `normalizePlaceName(name)` (line break, double space, bidi control, zero-width space) with `not-normalized`, and one with no visible character with `no-visible` |
| F-16.20 | V | The repository normalises instead of rejecting user input: `create`/`update`/`startSleep` with `location.name` "Park\u200b  B" store "Park B" |
| F-16.12 | V | `entry-form-vm`: untouched form → input carries the default location shown; `new` choice → resolver calls `findOrAddPlace` once; `snapshot` → saved unchanged |
| F-19.4 | V | `getTempLocation` / `getDefaultLocation` return the current name of a saved temp place after a rename; a removed temp place and a `placeId: null` temp return the stored snapshot |
| F-19.5 | V | New entries (create, `startSleep`, `startBreastFeed`) get the renamed name of the temp place |
| F-19.6 | V | `removePlace` of the current temp default → `ConflictError`, nothing written; after `setTempLocation(null)` it succeeds |
| F-19.13 | V | `tempLocation` validated on read: values written directly as a string, a number, `{}`, `{ placeId: 'x', name: 'A' }`, `{ placeId: null, name: '' }`, `{ placeId: null, name: 'A\nB' }`, `{ placeId: null, name: 42 }` and an extra-key object with a bad name each make `getTempLocation()` return `null` and `getDefaultLocation()` / a new entry use Home; none of them throws; the stored record is not changed |
| F-19.7 | V | Banner view model: text "At: X — default for new entries until cleared" when set; hidden when null |
| F-16.13 | P | Settings → Location: Home listed first without Remove; add "Park"; add "park" again → "You already have a place with that name."; rename; remove (soft) |
| F-19.8 | P | Settings → "Use as default" on a place → Home shows the banner with that name; the shell banner is not shown on Settings (its section shows the status) nor on any `log` route; new diaper, sleep and feed entries default to it (the entry part is added to this test by #6, #7 and #8) |
| F-19.9 | P | The banner and the default stay after a reload, after closing and reopening the page in the same context, and after `page.clock` passes home midnight |
| F-19.10 | P | Banner Clear (1 tap) hides the banner and shows the Undo toast; Undo restores it; without Undo the next entry defaults to Home |
| F-19.11 | P | Remove on the temp-default place is replaced by "Clear the default first" |
| F-19.15 | V | `setTempLocation` refuses a saved place (`placeId` not `home`, not null) that is missing from `places` or soft-deleted: it rejects with a `ValidationError` (`location/place-unavailable`, no user text in the message), writes nothing and keeps the previous default; an existing place, `home`, a typed (null) place and `null` are still accepted (#27) |
| F-19.M1 | M | On the iPhone: set a temporary default in the evening, force-quit, reopen the next morning: banner still shown, new entry defaults to it |

### #6 Diaper and the shared form [F-03, F-06, F-08, F-16, N-01, N-03]

| ID | Level | Behaviour |
| --- | --- | --- |
| F-06.5 | V | `resolveTime`: `now` → undefined (start omitted); an offset chip tapped at T gives T − offset; picker choice gives its instant |
| F-06.6 | V | `toPickerValue`/`fromPickerValue` round-trip in New York and Chicago; DST gap 02:30 → 03:30 EDT, overlap 01:30 → the EDT instant (data-model §3.4); `''` and malformed → null; passes under host `TZ=UTC` and `TZ=Asia/Kolkata` |
| F-06.7 | V | `checkTime` flags `future` above now + 5 min and accepts now + 5 min |
| F-06.8 | V | Edit mode reads and writes picker values in the entry's `startZone`, not the device zone (Q6) |
| F-06.9 | V | `timeLabel`: "Now · 9:41 PM"; "9:26 PM · 15 min ago"; adds "CST" when the zone's offset differs from home |
| F-08.2 | V | Comment state: whitespace only → `''`; 1001 chars after normalising → `comment/too-long` |
| F-08.4 | V | `normalizeComment`: NFC; "a\r\nb" and "a\rb" → "a\nb"; keeps LF and tab; removes other C0/C1 controls, U+2028/2029 and bidi controls; a lone surrogate → U+FFFD; trims. The repository stores comments normalised on create, update and timer start |
| F-08.5 | V | `validateEntry` in both modes rejects a comment not equal to `normalizeComment(comment)` (CR, a bidi control, a NUL) with `comment/not-normalized` |
| F-03.3 | V | Diaper chooser builds `{ kind: 'diaper', details: { type } }` for each of wet, dirty, both, with the common fields |
| F-06.13 | V | `isDirty`: untouched chooser false; time, location, comment or kind field change → true; back to the initial value → false |
| F-06.14 | V | `issueText` returns a non-empty, non-fallback message for every code in the §4.5 table and for `name/duplicate` |
| F-06.15 | V | `FormGuard.guardLeave`: with no dirty form returns true and does not call `confirmLeave`; with a dirty form returns false and calls its `confirmLeave` once; after unregister it returns true |
| F-03.4 | P | Home → Diaper → Wet / Dirty / Both: two taps each; the stored entry has that type, `location` Home, `comment` '', `start` within 1 s of the second tap |
| F-06.10 | P | Diaper with "−15 min" (1 tap) then Wet: stored `start` = the chip tap time − 15 min |
| F-06.11 | P | "Other time" set to 3 h ago in the picker: stored `start` matches, `startZone` = the context zone |
| F-06.12 | P | A time 10 min in the future (picker) shows "That time is in the future." and saves nothing |
| F-08.3 | P | "Add a comment", type text, Wet: the comment is stored trimmed; `maxlength` is 1000 |
| F-16.14 | P | On the diaper chooser, one tap on a saved place chip selects it (`aria-pressed`); the saved entry has its `placeId` and name |
| F-16.15 | P | "+ New" "Park" → saved entry points to a new place "Park"; next time "park" selects that place and adds none |
| F-19.12 | P | "Use for all new entries until I clear it" + Wet → entry saved at that place, banner shown on Home, next entry defaults to it |
| N-01.1 | P | On every #6 screen, every button, chip, input and textarea in `main` and the toast/banner is ≥ 60 px tall; Wet/Dirty/Both and Home quick-log buttons ≥ 72 px |
| N-01.2 | P | Dark mode (`colorScheme: 'dark'`): the N-02.3 luminance checks pass on the diaper chooser, edit form and settings |
| F-03.5 | P | A double tap on Wet stores exactly one entry |
| F-06.16 | P | Dirty form (comment typed) + Back → "Discard this entry?"; Keep editing stays; Discard leaves; `history.back()` while dirty is also caught |
| F-04.U6 | P | The nav bar and the update banner are absent on every `log` route (extends F-04.U5) |
| F-07.8 | P | Toast Edit opens the edit form; change Wet → Dirty, Save: the entry is updated, not duplicated |
| F-07.9 | P | The edit route gives each failure its own exact message: an entry that is deleted or missing → "This entry was deleted."; an entry of another kind → "This entry can't be edited on this screen."; a load error (forced failure of the entries read) → "Couldn't load this entry. Try again.". Each test waits for the route to settle and checks that the other two messages and the edit form are absent (#27) |
| P-09.S10 | P | A place named `<b>x</b>` and a comment `<img src=x onerror=alert(1)>` show as literal text (`textContent` equals the input); no `b` or `img` element is created; no dialog; no `securitypolicyviolation` |
| P-09.S11 | P | User text is isolated: the place name in the temp banner, each location chip, the Settings place rows and the save toast is the text of a `bdi` element; a right-to-left name (synthetic Hebrew letters) does not change the order of the surrounding app words |
| P-09.S12 | V | No user text in errors: `ValidationError`, `ConflictError` and `NotFoundError` raised by settings and entry writes with a sentinel name/comment ("ZZSENTINEL") have messages without the sentinel; the boot error screen text and `issueText` output never include field values. (P) During an e2e session with the sentinel as a place and a comment, no `console` message contains it |
| N-03.M1 | M | On the iPhone: each quick log in §5.1 takes the listed taps; buttons reachable one-handed (vv N-01, N-03) |

### #7 Feeds [F-01, F-04, F-06, F-08]

| ID | Level | Behaviour |
| --- | --- | --- |
| F-04.11 | V | `startBreastFeed('left', { start: now − 10 min })` stores the first segment and the entry starting then, in `zone()`; a start > now + 5 min → `ValidationError`; same for `startSleep` |
| F-01.8 | V | `latestBottle` returns the newest non-deleted bottle, skipping newer breast feeds and deleted bottles; `undefined` with none |
| F-01.9 | V | `volumeInput('us')` = oz 0.5 step, 0.5–32; `('metric')` = ml 10 step, 5–1000; decimal parsing "4", "4.5", "4,5"; blank → `required` |
| F-01.10 | V | Repeat-last builds a bottle input with `milk` and `amount` copied exactly and the chooser's time/location/comment |
| F-01.11 | V | Past breast feed rows (start T; Left 12, Right 10) build contiguous segments T–T+12, T+12–T+22 and no `start`/`end` |
| F-04.12 | V | `buildTimerCard` for a running breast feed: title "Breast · Right", total elapsed, per-side ms with the open segment to now, "Switch to Left"; `overLimit` above 24 h |
| F-01.12 | P | Home → Feed → Left: 2 taps, running; Switch to Right; reload; still Right; Stop: stored segments left then right, both closed, entry `end` = last segment end |
| F-04.13 | P | Start a feed, close the page, `page.clock` + 10 min, open a new page in the same context: elapsed on the Home card is 10:00 ± 1 s |
| F-01.13 | P | Bottle…: Save without amount shows "Enter the amount."; 4 oz formula saves `{ value: 4, unit: 'oz' }`, `milk: 'formula'` |
| F-01.14 | P | With `deviceMeta.units = 'metric'` (written through the raw IndexedDB API until #9 has a UI), the bottle form is in ml and saves `unit: 'ml'` |
| F-01.15 | P | Repeat last bottle: 2 taps; amount and milk equal the previous bottle; `start` within 1 s |
| F-01.16 | P | Past feed: start 1 h ago, Left 12, Right 10 → one entry, two segments, as F-01.11 |
| F-04.14 | P | With a breast feed running, the feed chooser shows it instead of Left/Right; a forced `ConflictError` shows "already running" with Open / Stop it and start new |
| F-04.15 | P | Stop with "Ended −5 min" stores `end` = tap time − 5 min on the entry and the last segment |
| F-01.17 | P | The feed chooser, bottle form and past form offer breast and bottle only: no "solid" text and no solids, puree or cereal button (F-01 excludes solids) |
| F-04.19 | P | A double tap on Left or Right starts exactly one feed (one write at a time per screen) |
| F-04.20 | P | Back from a running screen leaves at once, with no discard prompt (every control saved as you go); the timer keeps running and shows on Home |
| F-04.21 | P | From the Home card, Switch is one tap and Stop is one tap; Stop shows a "stopped" toast with Edit |
| F-04.22 | P | A feed running 25 h (raw data): the Home card says "Running over 24 h" and its button opens the running screen; a stop at a picked time inside 24 h saves, on the entry and on the last segment |
| D-10.7 | P | TZ-02 breast variant: start in a New York persistent context; relaunch with `timezoneId: 'America/Chicago'`; Switch; Stop: segment zones New York → Chicago as data-model §3.3 |
| F-06.17 | P | Feed chooser time defaults to Now (pressed) with chips 5, 15, 30, 60 min and a picker; chip "-N min" then Left starts the feed and its first segment at tap time minus N |
| F-06.18 | P | A picker time 3 h ago starts the feed then, `startZone` = device zone; a start 25 h ago says "Use Past feed for older feeds." and saves nothing |
| F-07.10 | P | Toast Edit on a bottle opens the edit form; 4 oz to 5 oz and Save updates the one entry |
| F-07.11 | P | A stopped breast feed opens the edit form with no side boxes until "Edit sides" is tapped (#57); the comment can be changed and saved |
| F-08.7 | P | A comment typed on the chooser is stored trimmed; on the running screen it saves on blur with no Save button; on the bottle form it is stored, whitespace only as empty |
| F-16.25 | V | U+FFA0 and U+1160 are not visible characters: `hasVisibleChar` false, `validatePlace` and the place repository calls refuse such names with `no-visible` and write nothing |

### #8 Sleep [F-02, F-04, F-15, F-17, TZ-02]

| ID | Level | Behaviour |
| --- | --- | --- |
| F-15.3 | V | `sleep-vm` prompt rule: night + null + not skipped → prompt; nap → collapsed; rated → selected; tapping the selected rating gives null |
| F-15.4 | V | Rating labels: 1 "Went down easily", 5 "Very hard" |
| F-17.2 | V | Settle stepper: blank + → 5; steps of 5; clamps 0–240; typed "20" → 20; "2.5" or "abc" → issue; blank → null |
| F-02.3 | V | Past sleep: type and start required; end defaults to now; end before start and over 24 h give issues |
| F-04.16 | V | Ended field: offset chip gives tap time − offset; before the start → `end/before-start` |
| F-02.4 | P | Home → Sleep → Night: 2 taps; a running night sleep is stored; the running screen shows the prompt |
| F-15.5 | P | Night prompt: tapping 3 saves `rating: 3` in one tap (vv F-15); Skip hides the prompt and leaves null |
| F-15.6 | P | Nap: no prompt; the collapsed row expands and rates; the rating can be changed after stopping (edit form) |
| F-17.3 | P | Settle 20 min saves `settleMinutes: 20`; left blank saves null |
| F-02.5 | P | Nap ↔ Night toggle on the running screen updates `details.type` |
| F-04.17 | P | Start a night sleep, close the page, clock + 10 min, reopen: elapsed 10:00 ± 1 s; Stop on the Home card (1 tap) stores `end` and `running: 0` |
| F-04.18 | P | A sleep started 25 h ago (written through the raw IndexedDB API): the Home card says "Running over 24 h"; its button opens the running screen; stopping at a picked time within 24 h saves |
| F-02.6 | P | Past sleep form saves start, end, type, rating and settle minutes |
| D-10.8 | P | TZ-02 through the UI: start a night sleep in a New York persistent context; relaunch with Chicago; clock + 2 h; Stop: duration 2 h, `startZone` New York, `endZone` Chicago |
| D-10.9 | P | TZ-04 through the UI: night sleep 10 PM → 6 AM on 2027-03-13/14 and 2027-11-06/07 (`page.clock`): stored `end − start` = 7 h and 9 h |
| F-15.7 | V | Decision 100, pure rule `askRatingAtStop`: a night sleep with no rating is asked once more when it is stopped; a rated night, and a nap rated or not, are not. Computed from the stored data, so it holds after the app was closed between start and stop |
| F-15.8 | P | Decision 100 through the UI: night skipped at the start, stopped on the running screen or from the Home card (also in a new page after closing the app): the stop is saved first, then the rating group and Skip appear; tapping 4 saves 4; Skip leaves null and the question does not come back after a reload. Not asked: a night rated at the start, a nap, a night toggled to Nap |
| F-15.9 | P | Past sleep form: the rating prompt is open for Night, only the collapsed row "Rate put-down (optional)" for Nap |
| F-15.10 | P | Decision 100 / #36: Skip on a running night is remembered for that entry in `deviceMeta` key `ratingSkipped` (device-local, last 20 ids): leaving and reopening the running screen, or closing the app and opening it in a new page, shows no prompt; Stop asks once more; a second Skip is final (not asked a third time); the skip belongs to one sleep, so a new night is prompted at its start |
| F-17.4 | P | Settle text "2.5", "abc", "241", "-5", "+5", "1e1", "0x10", "20 min" is refused (`aria-invalid`), the stored value is unchanged; a later valid value clears the mark and saves. Unit side: F-17.2 (digits only, 0–240) |
| F-02.7 | V, P | Past night spanning midnight (10 PM 15 Jan → 6 AM 16 Jan, 8 h, listed on both days); past night 10 PM → 6 AM across the 2027 DST changes (7 h and 9 h) typed in the form's picker values (unit) and through the UI (D-10.9) |
| F-02.8 | P | Only one running sleep: the chooser shows the running one (Stop, Open) instead of Nap and Night; a stale-screen conflict shows "already running" with Open it / Stop it and start new; nothing is stopped without a tap |
| F-02.9 | P | Sleep chooser time: Now pressed, chips 5/15/30/60 min and a picker; each chip then Night starts at tap time − N; a picker time 3 h ago; a start 25 h ago says "Use Past sleep for older sleeps."; a future start says "That time is in the future." |
| F-02.10 | P | Running sleep **and running breast feed** (#36): "Started 7:00 PM" is read-only text with a Change button (no chip, Now or input until Change); one tap on Change moves nothing; a chip or picker time after Change saves the new start at once in the entry's own start zone (zone kept, still running; for a feed the first segment's start moves and the entry start follows); Undo restores the exact original start |
| F-04.25 | P | Sleep beside a feed: a sleep starts while a breast feed runs and the reverse; both cards show on Home; stopping one leaves the other running |
| F-07.12 | P | Toast Edit after a stop opens "Edit sleep": nap → night, rating, settle and a comment save to the same entry; start, end and zones stay; a dirty edit form + Back asks "Discard this entry?" |
| F-07.13 | P | A sleep logged in Chicago and ended in New York: the edit form shows its start in its own zone (Chicago); saving a rating keeps start, end, zones, comment and createdAt; a new start typed in Chicago keeps both zones |
| F-08.8 | P | Sleep comments: chooser (trimmed), running screen (saves on blur, no Save button), past form (whitespace only is empty) |
| F-16.26 | P | Sleep location: a saved place chip on the chooser; the temporary default (F-19.8 entry part for sleep); on the running screen a chip saves as you go |
| F-06.19 | P | Sleep chooser and past form with unsaved input + Back → "Discard this entry?" (running screens never ask, F-04.20) |
| N-01.3 | P | Every control on the sleep chooser, running screen, past form and edit form ≥ 60 px tall; Nap and Night ≥ 72 px (the "in the lower half" part is replaced by N-01.8 in #34); the five rating buttons ≥ 60 × 60 px in one row |
| N-01.4 | P | Dark mode scan of the sleep chooser, past form, running screen (prompt open, rating selected), Home card and edit form |
| P-09.S14 | P | A sleep comment `<img src=x onerror=alert(1)>` is literal text; no element, no dialog |
| D-10.11 | P | TZ-02 midnight variant through the UI: start 11:30 PM EST, relaunch in Chicago, stop 12:30 AM CST: 2 h across home midnight, zones New York → Chicago |
| F-04.M2 | M | On the iPhone: start a night sleep, force-close 10 min, reopen: elapsed correct ±1 s (vv F-04 system case) |

### #30 Hardening from the #7 reviews (Sev 3) [F-04, F-01, P-09, D-10]

| ID | Level | Behaviour |
| --- | --- | --- |
| F-04.23 | V | A running entry that fails `validateEntry` (bad zone, details null or a bad type, an end set while running, a non-numeric start; breast feed with non-array segments or a bad segment zone; a running bottle) is treated as not running: `startSleep` / `startBreastFeed` succeed, `listRunning` does not throw and leaves it out, and the record stays in the table unchanged (D-05). Valid running timers still count, including one running 25 h |
| F-04.24 | P | With such a record in the store (written through the raw IndexedDB API), Home loads, the feed and sleep choosers open, and Home → Feed → Left / Home → Sleep → Night start a timer in two taps; the bad record is left as it was |
| F-01.18 | V | The repository enforces the bottle minimum 0.5 oz / 5 ml (inclusive) in `validateEntry` (both modes), `create` and `update`: 0.49 oz, 4.99 ml → `details.amount.value/out-of-range`, nothing written; the maximum and the two-decimals rule are unchanged |
| F-01.19 | P | Past-feed minutes accept plain digits only: "1e1", "0x10", "10.0", "+10", "1_0" show "Minutes are 1 to 120 for each side." and save nothing (also in a second row); "12" then saves |
| P-09.S13 | V | No file under `tests/` contains a literal invisible, blank-looking or bidirectional character (zero-width, bidi controls, NBSP, narrow NBSP, line and paragraph separators, combining marks); write them as `\u` escapes. The scan checks itself |
| D-10.1 | V | (rename only) The TZ-02 unit test names in `tests/unit/tz/tz-02.test.ts` carry D-10 like the TZ-04 ones |

### Decisions for #7

Gaps the tests left open; each is the simplest option that fits this design.

- **Refused `setTempLocation`.** A `ValidationError` with `{ field: 'location', code: 'place-unavailable' }`
  (same error family as every other refused write; the message carries the field and code only, never the
  name). `issueText`: "That place is no longer saved." The check runs in one transaction over `places` and
  `sharedSettings`. Home and typed (`placeId: null`) places need no place record.
- **"Use Past feed" message.** `{ field: 'start', code: 'too-old' }` from `checkTimerStart`, text "Use Past feed
  for older feeds." (feed wording; #8 adds its own code for sleep). Past-feed form codes: `start/not-set` ("Set
  when the feed started."), `details.segments/required` ("Add at least one side."),
  `details.segments/count`, `details.segments.minutes/out-of-range` ("Minutes are 1 to 120 for each side."),
  and `end/too-long` and `end/future` as in the §4.5 table. Bottle: `details.amount/bad-value` ("Enter the
  amount as a number.") and `details.amount.value/too-many-decimals` ("Use up to 2 decimal places.").
- **Edit-screen titles.** Edit forms: "Edit diaper", "Edit bottle", "Edit feed", with toasts "Diaper updated",
  "Bottle updated", "Feed updated". The running screen's title is "Breast feed · running". A route whose entry
  kind differs from the route's kind shows "This entry can't be edited on this screen."
- **Past-feed row markup.** One `div.field.past-row[role=group][aria-label="Side N"]` per row: a `.chips` pair
  of `button.chip[aria-pressed]` (Left, Right), then a stepper (`input[type=text][inputmode=numeric]
  [aria-label="Minutes"]` between "−" and "+" buttons, step 5, 1 to 120), then a "Remove" button when there is
  more than one row. "+ Add side" sits under the rows and is hidden at 20 rows. Row 1 starts as Left, 10 min;
  an added row is the other side than the last, 10 min.
- **Also decided.**
  - The past-feed start is required: the time field stays on "Now" and the form says "Set when the feed
    started." until a chip or the picker sets a time.
  - The Home timer card (`timer-card.ts`) is built once per timer and only its texts change on each tick, so a
    tap is never lost to a repaint. It serves sleep too (link and Stop); #8 adds the sleep screens.
  - The location field creates its "New place" input only while "+ New" is open, so an edit screen for a
    stopped breast feed has no text input besides its time boxes (F-07.11). That edit screen has Start and End
    (ADR 0042) and, once "Edit sides" is tapped, a time box for each side switch (#57, ADR 0054).
  - The running screen saves location and comment as you go (comment on blur and on leaving the screen).
  - Not built: the bottle form's optional "Add finish time (withdrawn, ADR 0023)" (§6.3); a bottle is a point in time, as the issue
    says.

### Decisions for #8 and #30

Gaps the tests left open; each is the simplest option that fits this design. No schema change.

- **Invalid running records (#30.1).** The repository's `hasRunning` and `listRunning` count only running records that
  pass `validateEntry` in import mode (structure only, no "not in the future" check). A damaged record is not a timer:
  it blocks nothing, is not listed and is never rewritten. The screens add `isUsableTimer` (`timer-vm.ts`) so a route
  to such an entry (`#/log/<kind>/<id>`) shows the edit screen path (its load-error message) instead of throwing, and
  `buildTimerCard` copes with segments that are not an array.
- **Second ask at Stop (decision 100).** `askRatingAtStop` is computed from the stopped entry's stored details. The ask is
  one card (`rating-ask.ts`) in the shell under the header, with the same five buttons and Skip; it is shown after the
  stop (and its toast) has been saved, from the running screen's Stop and from every Home or chooser timer card. A
  rating tap saves `update(details)` and closes the card; Skip closes it. It is never stored, so it never comes back; it
  is dropped when the app moves to any screen other than Home.
- **Started on a running screen (#36, F-02.10).** Both running screens use `components/started-change.ts`: "Started 7:00 PM" is
  text with a Change button; the time control (`Started` group, in the entry's own start zone) exists only after Change.
  A change saves at once and shows Undo, which writes back the start the entry had when Change was tapped; Undo then
  closes the control. For a running breast feed `update({ start })` moves the first segment's start (the entry start is
  derived from it); a stopped feed still refuses `start`.
- **Skip remembered per sleep (#36, F-15, decision 100).** Skip on the running screen is saved in `deviceMeta` under the
  key `ratingSkipped`, a list of sleep ids (device-local, not synced, no schema change), capped at the last 20 so old
  records do not pile up. The running screen opens with the question already skipped for such an id, so a night is asked
  once at the start and once at Stop. The Stop ask is never stored; if the app closes right after Stop it is lost, which
  is acceptable because the rating stays editable. This replaces the "not stored" lines of the two entries above.
- **Damaged running feed by route (#36, F-04.23).** The edit screen shows the load-error message (and a Home button)
  for a running breast feed that is not a usable timer, instead of the form.
- **Rating component.** One `rating.ts` serves the running screen, the past form, the edit form and the second ask.
  Night with no rating and not skipped is the prompt card (question "How hard was it to put baby down?", the five
  buttons, end labels under 1 and 5, Skip outside the group); otherwise the row "Rate put-down (optional)" opens the
  buttons. The edit form starts with the prompt already skipped (a stopped sleep is not prompted). (Superseded by
  #36: the skip is stored per sleep, so the prompt does not return after a
  reload; see "Skip remembered per sleep" above and F-15.10.)
- **Settle saving.** On the running screen the text is parsed on every change; invalid text sets `aria-invalid` and
  saves nothing; a valid value saves 600 ms after the last change, and at once on blur, on Stop and on leaving.
  The past and edit forms keep the text and save it with the entry. `stepSettle` moves to the next multiple of 5 and
  treats blank or unreadable text as 0.
- **Running screen detail writes.** The screen keeps the whole `{ type, rating, settleMinutes }` and sends it with
  every change through one queue, so a quick rating tap after a type change cannot arrive out of order.
  (Superseded by #35, §6.6: one queue for every write on the screen, and field patches merged in the transaction.)
- **Codes and texts.** `start/too-old-sleep` reads "Use Past sleep for older sleeps." and
  `details.settleMinutes/bad-value` reads "Enter whole minutes, 0 to 240."; neither echoes the typed text. The sleep
  edit form labels its time field "Start" (the chooser's is "Time"; the running screen's are "Started" and "Ended").
- **Past sleep start.** Like the past feed, the Start field stays on "Now" and the form says "Set when the sleep started."
  until a chip or the picker sets a time.
- **Shared running-screen fields.** Location and comment autosave moved from `log-feed-run.ts` to
  `components/running-fields.ts`, used by both running screens.
- **Past-feed minutes (#30.2).** Plain ASCII digits only (`/^[0-9]+$/`) before the 1 to 120 range check.
- **Bottle minimum (#30.3).** `BOTTLE_MIN` (0.5 oz, 5 ml, inclusive) in `limits.ts`; `validateBottle` uses it
  (data-model §5.1 updated).

### Decisions for #34 and #35

#34 (PO decision 114) and the #35 review follow-ups. Design in §4, §4.5, §4.6, §5.5, §6, §6.5 and §6.6. No
schema change, no requirement change.

- **Order.** Every log screen: header → time control(s) → main choices → Save or Stop → "Optional" group (Time to
  put down where present, Location, Comment last) (§5.5).
- **Save position.** Directly under the main choices, above the Optional group; not at the very bottom and not
  sticky (§5.5, alternatives table; ADR 0025). Save commits the Optional fields too.
- **Nursing.** Left and Right are one `.btn-pair` row, 72 px tall, each half the width (≥ 167 px at 375 px).
  Bottle… and Past feed… are a second pair at 60 px. Nap and Night stay stacked.
- **Thumb reach.** The #6 "lower half" rule is replaced by: buttons that save are not in the top third and, on the
  choosers and the bottle form, fit without scrolling at 375 × 667 and 390 × 844 with the reserves of §5.5.
- **Time to put down** joins the Optional group on the running, past and edit sleep screens.
- **Past sleep** puts Start and End before Nap / Night, like every other screen (time first).
- **Running-screen writes** (§6.6): one queue per screen, Stop queued last, `updateSleepDetails` merges in the
  transaction, the screen repaints from the stored entry, Undo is compare-and-set with `ifStart`, the baseline
  is kept from the first Change until Undo or leaving. The second rating ask writes only `{ rating }` through
  `updateSleepDetails`. Results that arrive after the screen was left never navigate; failures become one toast
  with Open. ADR 0026.
- **Security design review of #34/#35 (PASS with conditions), applied:** Undo only after a successful Change
  of this visit, `lastWritten` from the returned entry, `ifStart` always sent and validated with `in` plus
  `Number.isSafeInteger`; the queue is closed only after a successful Stop, `close()` cancels nothing and `run`
  then returns `QUEUE_CLOSED`; switching to the edit form flushes first; `queue.run` is called synchronously in
  every handler; the exact `updateSleepDetails` merge rules (own allowed keys only, no-op writes nothing);
  `NotFoundError` vs `ConflictError` mapping; `canEdit` = kind match + `validateEntry` import mode; the
  stopped-sleep edit form patches only changed fields; Stop does not stop if its own flush failed; flush on
  `pagehide` / `visibilitychange: hidden`; the "Can't be read" row (#11) shows stored text only as text nodes.
- **Damaged running records** (#35 item 4) stay stored and out of the timer lists (F-04.23); listing them so they
  can be fixed or deleted is #11's job (§11). No #34 work.
- **Messages.** `start/after-first-switch` and `details.segments[N].end/before-start` → "The start must be before
  the first side switch."; refused Undo → "The start was changed on another screen, so Undo was not applied.";
  an entry the screens cannot render → "Couldn't load this entry. Try again." with a Home button.

New cases. Playwright viewports: **390 × 844** and **375 × 667**, WebKit, `isMobile`, as the project's iPhone
profile otherwise; "fits" uses the reserves `R` of §5.5. Existing N-01.1–N-01.4 keep running; N-01.3's
lower-half check is replaced by N-01.8.

| ID | Level | Behaviour |
| --- | --- | --- |
| N-01.5 | P | Order on every log screen (diaper, feed and sleep choosers; bottle; past feed; past sleep; running feed; running sleep; edit diaper, bottle, sleep and stopped breast feed): in DOM order and by `top`, the time control(s) come before the main choices, the main choices before Save/Stop (where present), and Save/Stop before the "Optional" group; inside it Location is before Comment and Comment is the last field on the screen; on sleep screens Time to put down is inside the group, before Location |
| N-01.6 | P | Fit at 390 × 844: on the diaper, feed (no feed running, a previous bottle present) and sleep choosers and the bottle form, with no scrolling, every main choice button and Save have `bottom ≤ innerHeight − 93`; on the running feed screen and the running sleep screen with the rating prompt closed (rated night or nap), Stop does too; with the night prompt open, all five rating buttons and Skip do |
| N-01.7 | P | Fit at 375 × 667: on the diaper, feed (as N-01.6) and sleep choosers and the bottle form, with no scrolling, every main choice button and Save have `bottom ≤ innerHeight − 20`; `document.documentElement.scrollWidth ≤ innerWidth` (no sideways scroll) |
| N-01.8 | P | Thumb reach, both viewports: on the choosers and the bottle form every button that saves or starts (Wet, Dirty, Both, Left, Right, Repeat last bottle, Nap, Night, Save) has `top ≥ innerHeight / 3` |
| N-01.9 | P | Half-width pairs, both viewports: Left and Right have the same `top` (± 1 px), Left is left of Right, each is ≥ 72 px tall and ≥ 60 px wide (expected ≥ 167 px), both inside the viewport; Bottle… and Past feed… likewise in one row, each ≥ 60 × 60 px; the N-02.3 luminance checks pass on the feed chooser in dark mode (`colorScheme: 'dark'`) |
| N-01.10 | P | Dark mode scan (N-02.3 checks) of each screen in its new order with the Optional group visible: diaper, sleep choosers, bottle form, running feed, running sleep (prompt open), past sleep, edit sleep [N-02] |
| N-03.2 | P | At 390 × 844 and 375 × 667: Home → Feed → Left and Home → Feed → Right are two taps with no scroll in between; the stored running feed's first segment has that side; same for Home → Diaper → Wet and Home → Sleep → Night |
| N-01.M2 | M | On the iPhone, installed, light and dark: each chooser and the bottle form shows its main choices and Save without scrolling; Left and Right sit side by side and are easy to hit one-handed |
| F-02.11 | P | Undo baseline (decision 118), on the running sleep and the running feed: Change, −15 min (saved), close Change, Change again, −30 min (saved), Undo → the stored start is the one before the first Change, startZone kept; Undo then hides. After leaving the screen and coming back, Undo is hidden until a new change, and the new baseline is the start at that visit's first Change |
| F-02.12 | P | Undo is compare-and-set: two pages of one context on the same running sleep; page A Change −15 min; page B Change −30 min; page A Undo → nothing written (stored start = page B's), page A shows "The start was changed on another screen, so Undo was not applied.", Undo hides, page A shows page B's start. Same for a running feed |
| F-02.13 | V | `update(id, { start }, { ifStart })`: stored start equal → written; different → `ConflictError` with `reason: 'start-changed'`, nothing written (`updatedAt`, `localSeq`, `dirty` unchanged); no `ifStart` → behaves as before; the error message carries no user text |
| F-04.26 | V, P | Running feed start past the first switch: (V) `checkRunningFeedStart(at, segments)` gives `start/after-first-switch` when `at ≥ segments[0].end` (non-null) and nothing for a single open segment; `issueText` of `start/after-first-switch` and of `{ field: 'details.segments[0].end', code: 'before-start' }` is "The start must be before the first side switch.", never the fallback. (P) Left, Switch after 10 min, Change, a Started time after the switch → that message under Started, nothing written, the control stays open |
| F-04.27 | V | Repository, running breast feed start (verifier 118): `update(id, { start })` on a running breast feed moves the first segment's start and the entry start, keeps startZone and the other segments; past the first segment's end → `ValidationError` `details.segments[0].end/before-start`, nothing written; on a stopped breast feed → `start/derived-from-segments`, nothing written |
| F-04.28 | P | An entry the screens cannot render, opened by link (`#/log/feed/<id>` and `#/log/sleep/<id>`, written through the raw IndexedDB API): a running breast feed with `details: null`, with `details: {}`, with `segments` not an array; a running sleep with `details: null` → the screen shows "Couldn't load this entry. Try again." and a Home button (not blank, no running screen, no edit form); no uncaught error; the record is unchanged |
| F-04.29 | V | `canEdit(entry, kind)` / `editBlock`: `unreadable` for those shapes, for a stopped entry whose details do not fit its kind, for a bad `startZone` (e.g. "Mars/Base"), for `location: null` and for a non-string `comment` (e.g. 42); `wrong-kind` for a valid entry of another kind; `ok` for every valid entry of each kind (running and stopped); the result equals "`validateEntry(e, { mode: 'import' })` is empty and the kind matches" |
| F-04.30 | V | `updateSleepDetails`: merges `part` into the details read inside the transaction (a value written directly between the screen's load and the call survives for every field not in `part`); two calls started together (`{ rating: 4 }`, `{ settleMinutes: 20 }`) both land; missing, deleted or non-sleep → `ConflictError`, nothing written; an invalid merged result (e.g. `settleMinutes: 241`) → `ValidationError`, nothing written; works on running and stopped sleeps; sets `dirty`, bumps `localSeq` |
| F-04.31 | V | `createWriteQueue`: writes run one at a time in call order even when an earlier one is slower; a rejected write does not stop later ones; `idle()` resolves after everything queued so far |
| F-04.32 | P | One queue per running screen: on the running sleep, tap 3, Nap, type settle 20 and tap Stop and save without waiting → one stopped sleep with rating 3, type nap, settle 20, `running` 0, exactly one stop; on the running feed, Change −15 min then Stop at once → the stored start is the −15 min value and the toast duration is measured from it; no write lands after the stop (`updatedAt` of the entry equals the stop's) |
| F-04.33 | P | No stale overwrite: two pages of one context on the same running night sleep; page B rates 5; page A (opened earlier) sets settle 20 → stored rating 5 and settle 20; page A shows rating 5 without a reload. Page B toggles Nap; page A rates 2 → stored type nap, rating 2 |
| F-15.12 | P | Second rating ask patches one field (#35 item 2): stop an unrated night (the ask shows); in a second page of the same context set settle 30 and Nap on the stopped sleep's edit form and Save; back in page A tap 4 → stored rating 4, settle 30, type nap (nothing from page B is lost); the ask makes exactly one write and no read-then-write (a double tap stores one change); if the sleep was soft-deleted in page B first (`ConflictError`), or removed from the store by a raw delete (`NotFoundError`), tapping 4 closes the card, shows "This sleep was deleted." and writes nothing |
| F-04.34 | P | Late results after leaving (#35 item 3): on a running sleep, type a settle value (save still pending); then in one `page.evaluate` start a raw IndexedDB write that sets `deleted: 1` on the entry and click Back in the same task, so the screen is unmounted before the live query sees the change and the flushed settle write fails late → Home stays on screen (no edit form, no "This entry was deleted." over Home), one toast "A change to the running timer wasn't saved." with Open, which goes to `#/log/sleep/<id>`; with no conflict, a settle typed then Back is stored and nothing is shown. Same for the running feed with a comment |
| F-04.35 | V | `updateSleepDetails` input and stored-shape rules: a part with an extra key (`{ rating: 3, foo: 1 }`), with an own `__proto__` key (built with `JSON.parse('{"__proto__":{"x":1},"rating":3}')`), an array, a string → `ValidationError` (`details/not-object` or `details/not-editable`), nothing written; `{ rating: undefined }` and `{}` → no write (`localSeq`, `dirty`, `updatedAt` and the undo slot unchanged); a part equal to the stored values → no write; a raw stored record whose details carry an extra key → after a valid patch the stored details have exactly `type`, `rating`, `settleMinutes`; stored details `null` → `ConflictError`, nothing written; `Object.prototype` has no new property after every call; every refused call leaves `localSeq`, `dirty` and `updatedAt` unchanged |
| F-04.36 | P | Switch to the edit form keeps input: page A on the running sleep has an unblurred comment typed and a pending settle of 20 (inside the 600 ms); page B stops the sleep; page A shows the edit form, and the stored entry has that comment and settle 20, with exactly one stop (`end` set once, by page B) |
| F-04.37 | P | Synchronous queueing: on the running sleep a saved place chip tap and Stop and save are dispatched in the same task (one `page.evaluate` clicking both) → the stopped entry has that place and there is exactly one stop; same with "+ New" place name "Park" and Stop (the new place exists and is on the entry) |
| F-04.38 | V | Queue close: writes queued before `close()` all run to the end and resolve with their results; `run` after `close()` resolves to `QUEUE_CLOSED` (not `undefined`, not a write result) and the write function is never called; `close()` twice is harmless |
| F-04.39 | P | Stop with a refused flush: on the running sleep type settle 20 (pending), then in one `page.evaluate` start a raw IndexedDB write that sets the stored `details.type` to `'bad'` and click Stop and save in the same task, so the flushed settle patch is refused by validation → `stopTimer` is never called (stored `running` 1, `end` null), an error is shown (form-level line, or the "Couldn't load this entry." screen once the live query sees the damaged record), no "stopped" toast, and the app does not go Home |
| F-04.40 | P | Flush when the app goes away: with a pending settle 20 (inside the 600 ms) and an unblurred comment on the running sleep, dispatching `pagehide` (and, in a second run, `visibilitychange` with `document.visibilityState` "hidden") stores both without a blur or Back; the timer keeps running. Same for the comment on the running feed |
| F-02.14 | P | No Undo without this visit's own write: page A opens Change on the running sleep and writes nothing; page B changes the start; page A shows no Undo and page B's start stays stored. Same for the running feed |
| F-02.15 | V | `update(id, { start }, { ifStart })` refusals: `ifStart` given as `null`, `NaN`, `'123'` or `1.5` (own key present) → `ValidationError` `ifStart/bad-value`, nothing written; `{}` as opts behaves as no `ifStart`; on a deleted entry → `ConflictError` with no `reason` (the deleted check comes first, even when `ifStart` differs); on a missing id → `NotFoundError` |
| F-08.9 | P | Fields below Save are saved: on the bottle form and the past sleep form, a saved place chip and a comment set in the Optional group (below Save) are stored by Save, and a new place name typed there becomes the entry's place |
| F-15.13 | P | Stopped-sleep edit form patches only what changed: the edit form is open on a stopped night with rating 2; in a second page the rating is set to 4; the edit form changes only the type (Night → Nap) and saves → stored type nap and rating still 4; settle and comment unchanged |
| P-09.S20 | P | Error and status texts never carry user text: an entry with comment and location name `<img src=x onerror=alert(1)>` (written through the raw IndexedDB API where the UI would normalise it), then trigger the late-write toast (F-04.34 set-up), the refused Undo line (F-02.12 set-up), the "Couldn't load this entry." screen (a damaged copy of the entry) and the after-first-switch message (F-04.26 set-up) → no `img` element anywhere, no dialog, no `securitypolicyviolation`, and none of those four texts contains the comment, the place name or any part of them |
| F-15.11 | V | Skip store (verifier 118): `markRatingSkipped(id)` then `wasRatingSkipped(id)` is true and false for another id; marking the same id twice keeps one copy and moves it to the end; the 21st id drops the oldest (`RATING_SKIPPED_MAX` 20); a stored value that is not an array, or holds non-UUID items, reads as empty and never throws; a non-UUID id → `ValidationError` `id/bad-uuid`, nothing written; the key is in `deviceMeta`, not `sharedSettings` |

### Decisions for #40

Running-screen edge cases left by the #34/#35 reviews (Sev 3; no data leaves the phone). Design basis §6.6 and ADR 0026;
no schema change, no requirement change, no new repository API. Items 1 to 4 change `running-writes.ts`,
`running-fields.ts`, `started-change.ts` and the two running screens; item 5 adds a pin test; item 6 is the doc fix in
§5.5, §6.1 and §6.2.

PM decision 131 set the first version of these rules; **PM decision 135 supersedes part of it** after the review of the
#40 code (location dedupe, Stop and failed comment or settle writes, the temporary default, clearing a fixed failure, the
Undo double tap). **PM decision 141** folds in the security design review of that version (PASS): failure state set
synchronously inside the queued closure, a remembered failure also cleared by an edit of the field or by a retry that
finds nothing to write, the escape-hatch wording, one more try on leaving for a retryable failure, a failed tap field
repainted to what is stored, and a Phase 2 hook for stale saved values (§11). The bullets below are the current rules;
where 135 or 141 changed 131, the bullet says so. Alternatives and reasons: ADR 0026, "Addendum (#40)".

- **Failure classes (decision 135, wording against `running-writes.ts`).** Every write the screen queues with
  `{ input: true }` also names its field: `field: 'type' | 'rating' | 'settle' | 'location' | 'comment'` (a new place
  name and the "until I clear it" default count as `location`). A failed write's outcome says whether it can be retried:

  ```ts
  // src/ui/components/running-writes.ts (changed shape)
  type InputField = 'type' | 'rating' | 'settle' | 'location' | 'comment';
  interface RunWriteOptions {
    input?: boolean;
    field?: InputField;
    onValidation?(e: ValidationError): void;
    onStartChanged?(): void;
    /** Called INSIDE the queued closure, after the write settled and before the queue moves on. */
    onSettled?(r: { ok: true } | { ok: false; retryable: boolean }): void;
  }
  type WriteOutcome<T> = { ok: true; value: T } | { ok: false; retryable: boolean };
  // RunningWrites gains: clearFailure(field: InputField): void
  ```

  `retryable` is **false** for `ConflictError` (any reason) and `NotFoundError` (the entry is deleted, missing or no
  longer what the write needs) and for `QUEUE_CLOSED`; it is **true** for `ValidationError` and any other failure (a
  rejected `put`, a quota error, an aborted transaction). Not retryable input failures keep today's path: the switch to
  the edit form (mounted) and the one late toast, never more than one per screen (§6.6).
- **Failure state is set synchronously, inside the queued closure (security design review of #40, decision 141).**
  `write-queue.ts` chains the next write on the settled result itself, so the next closure can start before a `.then`
  on a rejected write's `WriteOutcome` runs. Every piece of failure state is therefore set **inside the closure that
  made the write**, never in a `.then` on the outcome: the per-field memory in `running-writes.ts`, `commentFinal`,
  `settleFinal`, `settleHeld`, the location keys (`savedKey`, `queuedKey` fallback) and the repaint of a failed tap
  field (below). Concretely `RunningWrites.run` queues a wrapper `async () => { try { const v = await write();
  record(ok); opts.onSettled?.({ ok: true }); return v; } catch (e) { record(e); opts.onSettled?.({ ok: false,
  retryable }); throw e; } }`: classifying the error, updating the memory and calling the caller's `onSettled` hook
  all happen before the wrapper rethrows, so the very next queued closure (a Stop's check, a retry) sees them. Showing
  the error, the late toast and `onConflict` stay where they are (after the queue's result), because they only touch
  the screen. A field-local closure may equally use its own `try { … } catch (e) { set flags; throw e; }` around the
  repository call; what is never allowed is setting them from the returned promise.
- **A refused input write is remembered per field until Stop has looked at it (decision 131 item 1, refined by 135).**
  `running-writes.ts` keeps one remembered failure **per field** (a map from `InputField` to the function that shows its
  error again), not one list. A retryable failure of an input write while mounted sets its field's entry (a newer
  failure of the same field replaces it). **A later successful write of the same field deletes the entry** (decision
  135 item 4), so Stop is not refused over an error that is already fixed; a success of another field leaves it.
  The entry is also deleted (`writes.clearFailure(field)`, decision 141) **when the parent edits that field** (types in
  the comment or settle box, taps a type, rating or place; a new write of it follows if the value differs) and **when
  Stop's retry finds nothing to write** for that field at run time (the value equals the stored one). So a comment
  whose blur write failed and that the parent then clears (the saved comment being empty) does not refuse the first
  Stop. Not retryable failures are never remembered. `takeInputFailure()` shows every remembered error again (field line or
  form line), clears the map and returns whether it was non-empty. Stop's queued closure calls it after its own flush has
  settled, so a retry in that flush that succeeded has already cleared its field. If it returns true, `stopTimer` is not
  called, Stop (and Switch on the feed) are enabled again and the screen stays. For a **tap** field (type, rating,
  location) this refuses the first Stop only: the error was shown twice, and the next Stop proceeds unless the parent
  taps again (decision 131, still valid). Reason for remembering at all: on a real tap the settle box blurs first and
  `flushSettle` queues the write and clears `settleNext`, so Stop's own flush would have nothing to check.
- **A failed tap field shows what is stored (decision 141).** When a type, rating or location write fails (any
  class), its closure (synchronously, as above, and only while mounted) repaints that field: if a later write of the
  same field is still queued, it keeps showing that later value; otherwise it shows the stored value (type and rating
  from the current `entry.details`; location the choice of `savedKey`). The repaint sets the control's state without
  queuing a write (no `onChange`). Today the screen holds the tapped value until the next live update, which a failed
  write does not cause, so the pressed chip would show a value that was never stored; after this rule, what the chip
  shows after a failure, and after the next Stop, is what is stored.
- **Stop retries a typed comment or settle value (decision 135 item 2, supersedes 131's "attempted once" for Stop).**
  Stop's flush is a **retrying flush**: it queues the comment when the normalised text differs from `savedComment`, and
  the settle value when there is one pending (`settleNext`) or a held failed value (below) that differs from the stored
  `details.settleMinutes`, **whether or not that value was attempted before**, unless that field's last failure was not
  retryable (Conflict or NotFound). A field whose last failure was not retryable is skipped by Stop, which then
  proceeds to `stopTimer` (which meets the same conflict and the screen switches to the edit form; the late toast was
  already shown once). If the retry fails again (retryable), Stop is refused again with the same error under the field
  or in the form line. The parent's ways out (decision 141 wording): tap Stop again (another retry); **put the saved
  text back** (for the comment; for settle, the stored number), after which the field equals what is stored, nothing
  is retried and Stop proceeds; or **go Back and reopen the entry**: leaving tries the value once more (below), and on
  reopening the box shows the stored comment and settle, so Stop works. When the saved comment is empty, clearing the
  box is the same as putting the saved text back; when it is not empty, clearing is a new value that is written like
  any other, so the app text never offers "clear" as the way out. Why: no silent loss of typed input (D-01, D-07), and
  the parent always has a way out that does not depend on storage recovering, so the timer cannot be trapped by this
  rule. (If storage is failing for every write, `stopTimer` fails too, whatever this rule says.)
  - *Queue time and run time.* On a real tap the blur's write is usually still in flight when Stop is tapped, so the
    retrying flush decides at queue time whether a write **may** be needed, and its closure checks again when it runs
    (after every earlier write has settled): it writes nothing when the value is saved by then, or when that field's
    last failure is by then not retryable; finding the value equal to the stored one also clears that field's
    remembered failure. So a blur write that fails retryably is resent once by the same Stop (one
    tap, no refusal), a blur write that succeeds is not repeated, and a blur write refused with Conflict or NotFound is
    attempted exactly once.
  - *Comment* (`running-fields.ts`): `flush()` gains a mode, `flush({ retry: true })` for Stop. A flag `commentFinal`
    is set (inside the comment closure) when a comment write fails not retryably, and cleared when the parent types (the
    same place that clears `attemptedComment` today). The retrying flush ignores `attemptedComment`; it queues when the
    text differs from `savedComment` and `commentFinal` is not set, and its closure returns without writing if, at run
    time, the text equals `savedComment` (the existing check) or `commentFinal` is set.
  - *Settle* (`log-sleep-run.ts`): when a settle write fails retryably and no newer settle value was queued since
    (`settleSent` still equals that value), the settle closure (inside the queue, before it rethrows) holds it as
    `settleHeld`. The held value is cleared when a settle
    write succeeds, when the parent edits the box (any text, valid or not; a valid new value becomes `settleNext` as
    today), and when the stored value becomes equal to it. While a value is held, `repaintDetails` does not overwrite
    the settle box, so the typed number stays visible while Stop still means to save it. A not-retryable settle failure
    sets `settleFinal` (cleared by the next edit of the box). Stop's retrying flush queues `settleNext` if one is
    pending (as today); otherwise, if a settle write is in flight or a value is held, it queues a closure that at run
    time writes `settleHeld` when one is held and `settleFinal` is not set, and nothing otherwise
    (`updateSleepDetails` itself writes nothing for a value equal to the stored one).
  - Invalid settle text is unchanged: it saves nothing and does not hold Stop (the decision in "Decisions for #8").
- **Leaving tries a retryable failure once more; a not-retryable one stays exactly once (decision 131 item 2, narrowed
  by 135, corrected by 141).** `switchToEdit`, the unmount flush (Back, route change) and the `pagehide` /
  `visibilitychange: hidden` flush use the **leaving flush**, per field (comment, settle):
  - a value never queued (typed, not blurred; a settle inside the 600 ms) is queued, as today;
  - a value whose last write failed **retryably** (or whose write is still in flight when the flush is queued) gets
    **one more** try in total across all leaving paths of this visit (a flag `leaveRetried` per field, set when that
    try is queued; typing again resets it). As with Stop, the closure re-checks at run time and writes only if the
    value is still unsaved and its last failure was retryable;
  - a value whose last failure was **not retryable** (Conflict or NotFound) is never queued again: it was written
    exactly once. So a comment typed on a screen whose entry is deleted elsewhere is written exactly once on the way
    out (one write attempt on `entries`: one load of the entry inside a read-write transaction; F-04.43).

  If that one more try fails after unmount, the result is the one late toast with Open (§6.6); while the screen is
  still mounted (`pagehide` or `visibilitychange` without leaving) it is shown and remembered like any other failure.
  Why: a retryable failure (a rejected `put`, a quota or transaction error) may well succeed a moment later, and the
  parent is leaving, so this is the last chance to keep the text without asking (D-01, D-07); a not-retryable one would
  fail the same way again and only repeat the toast. Limiting it to one try keeps `pagehide` + `visibilitychange` from
  multiplying writes.
- **One late-toast path while switching (decision 131 item 2, unchanged).** When an input write is refused with
  `ConflictError` or `NotFoundError` while the screen is still mounted, the screen both switches to the edit form **and**
  shows the late toast once, because the parent's input is lost. Failures that arrive after the switch has started or
  after unmount go to the same toast; there is never more than one (§6.6 "one toast"). A write that succeeds shows
  nothing.
- **Location chip dedupe compares with the last QUEUED key (decision 135 item 1, supersedes 131's
  `lastLocationKey` / `inFlightKey` pair).** `running-fields.ts` keeps two keys (each `JSON.stringify` of
  `{ choice, makeDefault }`):
  - `savedKey`: the choice whose write last **succeeded** (starts as the stored location);
  - `queuedKey`: the choice queued **last**: the one in flight or waiting, else equal to `savedKey`.

  A chip change is skipped only when its key equals `queuedKey`. Otherwise `queuedKey = key` and the write is queued
  (synchronously, as before). On success: `savedKey = key`. On failure: `queuedKey` falls back to `savedKey` **if it
  still equals the failed key** (if the parent has tapped another place since, that later tap stays the queued one), so
  tapping the same chip again retries. Case: stored Home, tap Daycare, tap Home while Daycare is in flight → Home is not
  equal to `queuedKey` (Daycare), so Home is queued and stored after Daycare. The closure keeps its own check against
  `savedLocation` (no entry write when the resolved place equals the stored one), so a retry after a failed default
  writes only the default.
- **The temporary default is marked applied only after it is set (decision 135 item 3, F-19).** In the chip closure
  `defaultApplied = true` is set **after** `applyMakeDefault` (`setTempLocation`) resolves, not before. If it throws,
  `defaultApplied` stays false, the closure fails (retryable, field `location`, `SAVE_FAILED` in the form line),
  `queuedKey` falls back to `savedKey` (the old key, because the key includes `makeDefault`), the field repaints to that
  saved choice (so "until I clear it" shows unticked), and ticking "until I clear it" again applies the default without
  writing the entry a second time (the place already equals `savedLocation`). Tapping the same chip is not the retry: a
  place choice resets "until I clear it" (`location-field.ts` `choose()`), so a chip tap makes the plain-place key.
- **Undo is one write per tap and never touches the old DOM after Back (decision 131 item 3, refined by 135 item 5).**
  In `started-change.ts`:
  - The Undo click handler disables the Undo button at once (`undo.disabled = true`, a `undoBusy` flag also ignores
    a second click in the same task) and queues the write synchronously. The button stays disabled until the write
    settles. Success: baseline and `lastWritten` are cleared and Undo hides (the next time it is shown after a new
    Change it is enabled). `start-changed`: the refused line, Undo hides (as §6.6). Any other failure while mounted
    (a `ValidationError` or a failed write, shown by the screen's handler): Undo is **enabled again**, still shown,
    baseline kept, so the parent can retry. A double tap therefore sends one write and shows no refused line.
  - The handler still captures `baseline` and `lastWritten` at the tap (decision 131, still valid), but the queued
    closure uses them **only when the screen was disposed** (`!writes.mounted()`). While mounted it uses the live
    values (an earlier queued Change may have landed since the tap), and if the live values are gone it writes nothing.
  - After dispose, the Undo and Change success paths do not call `close()` or `paint()` (both touch the old screen's
    DOM); they check `writes.mounted()` first, per ADR 0026 J. Failures after dispose go to the one late toast as
    before (`running-writes.ts` already checks `mounted` first). The repository `ifStart` compare stays: an Undo whose
    Change never landed is refused, not sent blind.
  - Result after Undo then Back: the start is restored, or the late toast shows (F-02.16, unchanged).
- **Switch is disabled while Stop is in flight (item 4).** On the running feed the Stop tap disables Switch in the same
  handler; it is enabled again if Stop is refused (a refused flush, an Ended error, a failed write). After a successful
  Stop it stays disabled (the screen is being left). A Switch queued behind a Stop cannot exist, so it cannot replace
  the stop toast with the late toast.
- **The rating ask is one call (item 5).** `rating-ask.ts` makes exactly one `updateSleepDetails(id, { rating })` per
  tap and never calls `get`, `update` or any other repository method (already so; the unit test pins it).

| ID | Level | Behaviour |
| --- | --- | --- |
| F-04.39 (tightened) | P | The refused-flush case keeps its same-task raw-write set-up (the stored type made invalid) but types into the settle box with focus and asserts a visible alert inside the running screen with non-empty app text that is not "Couldn't load this entry." (the loose `alert.or(COULDNT_LOAD)` is removed): the screen stays the running screen. The real-tap variant, where the blur queues the write first, is F-04.41 |
| F-04.41 (revised, decision 135) | P | Stop refuses when a tap write since the last check failed. With one injected failure of the next `entries` write (a rejected `put`): on the running sleep (b) a Nap tap that failed, then Stop, (c) a rating tap that failed, then Stop; on the running feed (d) a place chip tap that failed, then Stop. In each case `stopTimer` is not called (stored `running` 1, `end` null), the app stays on the running route, no "stopped" toast, `SAVE_FAILED` is shown, Stop is enabled again; a second Stop tap afterwards stops the timer (the parent is not trapped) and the stored type, rating or place is the old one. In (b) to (d) the pressed control (`aria-pressed` Nap/Night, the selected rating, the selected place chip) shows the stored value right after the failure, without any live update or reload, and still does after the refused Stop (decision 141). (a) is now: a settle 20 typed in the focused box and Stop tapped with a real click (blur first), the blur's write fails, the injected failure is used up: Stop's retrying flush stores settle 20 and the timer stops in that one tap (settle written before `end`). Added cases: (e) a place chip tap that failed, then the same chip tapped again and stored, then Stop → stopped at the first Stop, no error line; (f) a rating 3 tap that failed, then 3 again and stored, then Stop → same; (g) a Nap tap that failed, then a rating tap that succeeds, then Stop → refused once (a success of another field does not clear the type's failure) |
| F-04.42 (revised, decision 135) | P | Location dedupe against the last queued key, on the running sleep and the running feed: (a) a place chip tap whose write fails (injected) leaves the stored location unchanged and shows `SAVE_FAILED`; tapping the same chip again stores that place; a third tap of it writes nothing (no `entries` write, `localSeq` unchanged). (b) Stored Home; in one task (one `page.evaluate`) tap Daycare then Home, so Home is tapped while Daycare is in flight → after the queue settles the stored location is Home, with two location writes in that order. (c) Stored Home; tap Daycare twice in one task → one write, stored Daycare. (d) Stored Home; in one task tap Daycare then Park, with the Daycare write failing (injected) → Park is stored, and tapping Park again afterwards writes nothing |
| F-04.45 | P | Stop retries a failed comment (decision 135 item 2), on the running feed and the running sleep: type a comment and blur with the next `entries` write failing (injected) → `SAVE_FAILED`, comment not stored. Then (a) inject one more failure and tap Stop → refused again with `SAVE_FAILED`, stored `running` 1, comment not stored, the typed text still in the box, Stop enabled; (b) with storage recovered tap Stop again → the comment is stored and the timer is stopped (exactly one stop, comment write before `end`), "stopped" toast, Home. (c) Right after the failed blur (no Stop yet), clear the comment box (the saved comment is empty) and tap Stop → the **first** Stop stops the timer, no comment write, no `SAVE_FAILED` line (editing the field cleared its remembered failure, decision 141). (d) Saved comment "a" (stored before the screen opens), type "ab", blur with a failed write: (i) put "a" back and tap Stop → stopped at that tap, stored comment "a", no comment write; (ii) tap Stop with one more injected failure (refused), then Back with one more injected failure (the leaving retry fails: exactly one late toast), reopen the entry from Home → the box shows "a"; tap Stop → stopped, stored comment "a". (e) After (a), Back with storage recovered → the stored comment is the typed text and no toast; with the leaving retry failing (injected) → the stored comment is unchanged and exactly one late toast with Open; never both unchanged and silent (decision 141 item 4). Same for the settle box on the running sleep: settle 20 blurred with a failed write; a live update from another page (rating set in page B) does not reset the box; Stop with storage recovered → settle 20 stored and stopped |
| F-04.46 | P | A Conflict on an input write does not refuse Stop and is not retried (decision 135 item 2): on the running feed type a comment; in one task start a raw IndexedDB write setting `deleted: 1`, blur the comment and click Stop → exactly one late toast "A change to the running timer wasn't saved." with Open; exactly one comment write attempt on `entries` (Stop's flush does not resend it); the Stop is not refused on the comment's account (no `SAVE_FAILED` line, Stop not re-enabled on a running screen) and the screen ends on the edit form with "This entry was deleted."; the record stays soft-deleted with `end` null. Same on the running sleep with a settle value |
| F-04.47 | V | `createRunningWrites` failure classes and per-field memory (decisions 131 and 135), with a fake queue and context: an input write failing with `ValidationError` or a plain `Error` → outcome `{ ok: false, retryable: true }` and `takeInputFailure()` true (and its error shown again); `ConflictError` (with and without `reason`), `NotFoundError` → `{ ok: false, retryable: false }`, the late toast once, `onConflict` called, `takeInputFailure()` false; `QUEUE_CLOSED` for an input write → `retryable: false`, late toast once; a failure of `comment` then a success of `comment` → `takeInputFailure()` false; a failure of `rating` then a success of `comment` → true; `takeInputFailure()` twice in a row → true then false; after `leave()` any failure → late toast only, nothing remembered. Decision 141: (h) **state is visible to the very next queued closure**: queue a `comment` write that rejects (plain `Error`), then, in the same task, a closure that calls `takeInputFailure()` → it returns true, and that closure observes the caller's `onSettled({ ok: false, retryable: true })` already called (a flag set in the hook is true); the same with `ConflictError` → the next closure sees `onSettled({ ok: false, retryable: false })` already called and `takeInputFailure()` false; (i) a `comment` failure then `clearFailure('comment')` → `takeInputFailure()` false; `clearFailure('rating')` leaves a `comment` failure in place |
| F-19.16 | P | The running-screen temporary default is applied only once set (decision 135 item 3): on the running sleep (and the running feed), choose Daycare with "until I clear it" while `setTempLocation` fails (injected failure of the next `deviceMeta`/settings write) → the entry's location is Daycare, no temporary default is stored, `SAVE_FAILED` shows; untick and tick "until I clear it" again (a chip tap would reset the box, so the box is the retry) → the temporary default is Daycare, with no second `entries` write; one more tap of the chip writes nothing. A new diaper then defaults to Daycare (F-19.1) |
| F-02.17 | P | Undo double tap (decision 135 item 5), on the running sleep and the running feed: Change −15 min (saved, Undo shown); click Undo twice in one task → exactly one `entries` write for the Undo, the stored start is the original, no "The start was changed on another screen, so Undo was not applied." line, Undo hidden. With the Undo write failing (injected): Undo is disabled while it is in flight, then enabled and still shown with `SAVE_FAILED`; a second tap with storage recovered restores the start. After a successful Undo, a new Change (−5 min, saved) shows Undo again and **enabled** (not left disabled from the earlier tap), and tapping it restores the start |
| F-02.18 | V | `createStartedChange` after dispose (decision 135 item 5, ADR 0026 J), with a fake `RunningWrites` whose queue is held open: (a) Change saved, Undo tapped, `dispose()` (mounted false), then the queue runs → `update(id, { start: baseline }, { ifStart: lastWritten })` with the values captured at the tap, and afterwards `el`'s Started text, the time-field slot and Undo's `hidden`/`disabled` are exactly as at dispose (no `close()`/`paint()`); (b) a Change queued, `dispose()`, then it lands → `el` unchanged likewise; (c) while mounted, two Undo clicks before the queue runs → one `update` call, and Undo is `disabled` from the first click until that call settles; (d) while mounted, an Undo whose `update` rejects with a plain `Error` → Undo enabled again and still shown |
| F-04.43 | P | One late-toast path, one attempt (item 2): on the running feed with an unblurred comment, the entry soft-deleted by a raw write and `pagehide` in the same task: the screen shows "This entry was deleted." (the edit form), exactly one toast "A change to the running timer wasn't saved." with Open, and exactly one write attempt on `entries` after the raw delete (the one comment write: not two, not three). Same on the running sleep with a pending settle and a comment: two input fields, so exactly two such attempts and one toast |
| F-02.16 | P | Undo before Back is never silent (item 3), on the running sleep and the running feed: Change −15 min (saved, Undo shown), then a place chip tap (so the Undo waits in the queue behind a write), Undo and Back clicked in one task: within the timeout the stored start is the original, or the late toast shows; never both unchanged and silent. When Back follows an Undo that `ifStart` refuses (another page moved the start), the other page's start stays stored and the late toast shows. Variant (decision 141, ADR 0026 addendum consequence): Change −15 min (saved, Undo shown), then pick a new Started time (−30 min) and, in the same task, click Undo and Back → the new Change lands first, the Undo's captured `ifStart` (−15 min) no longer matches, so the stored start is the −30 min value and exactly one late toast shows |
| F-04.44 | P | Switch is disabled while Stop is in flight (item 4), on the running feed: in one task click Stop and read Switch: it is disabled; clicking Switch in that same task writes nothing (one segment, closed by the stop); Home shows the "Breast feed stopped" toast and not the late toast. When Stop is refused (Ended typed before the start) Stop and Switch are both enabled again, nothing is stored, and Switch then works |
| F-15.14 | V | `createRatingAsk` with a fake repository (every method recorded): a tap on 4 makes exactly one call, `updateSleepDetails(id, { rating: 4 })` (no other key), and no `get`, `update` or other call; a second tap while it is in flight adds none; success hides the card; `ConflictError` and `RecordNotFoundError` hide it and show "This sleep was deleted."; another error keeps it with "Couldn't save the rating. Try again." and a retry makes exactly one more `updateSleepDetails` call; Skip makes no repository call |
| F-15.15 | V | The second rating ask retries the same number (found in #40): after a failed write of 4 the card still shows 4 selected and "Couldn't save the rating. Try again."; tapping 4 again sends `updateSleepDetails(id, { rating: 4 })` (never `{ rating: null }`: on this card a tap is a choice, not a toggle), the card closes, and the stored rating is 4. A tap on another number sends that number |

---

## 11. Hooks for later issues

| Issue | Hook here |
| --- | --- |
| #9 units | `volumeInput(units)` and the bottle labels; #9 adds conversion of a stored amount for display |
| #10 home | `home-vm.ts` keeps `quick` and `timers`; #10 adds "time since" and totals cards. Note: today's `buildHomeVm` computes `dayKey` and the date line with the **device** zone (`ctx.zone()`); D-11 needs the home zone. #10 should take `homeZone` from `ctx.settings.getHomeZone()` |
| #11 timeline, edit, undo | `log-edit.ts` (common fields, simple details); the toast's `action` slot for Undo; breast segment editing; Delete. Every autosave on a running screen replaces the one-level undo slot (data-model §6.2), so "undo" after rating a sleep undoes the rating, not the start. The stopped-sleep edit form already sends only changed detail fields through `updateSleepDetails` (§6.6, adopted in #35); #11 **must keep** that rule for every edit it adds and use `ifStart` for any start Undo; its segment editor reuses the `details.segments.*` texts (§4.6). **Damaged records (#35 item 4):** a running record that fails `validateEntry` is ignored by `hasRunning`/`listRunning` (F-04.23, `repo/entries.ts`) and so is invisible today. The #11 timeline must list every non-deleted record of the day, including these, as a row marked "Can't be read" that opens a screen offering Delete (soft, D-05) and, where the shape allows, Stop; it must never hide a stored record. The `canEdit` guard (§6.5) decides which rows get the normal edit form. The "Can't be read" row and its screen show stored text (a comment, a place name, a kind or zone string) only as text nodes, each piece of user text in its own `<bdi>` (§8.2, §9); they never echo raw fields as markup, attributes or in error messages, and show nothing at all for a value that is not a string |
| Phase 2 sync (running screens) | **Stale saved values (security design review of #40, decision 141; accepted for Phase 1).** `running-fields.ts` compares a chip tap and a comment with its own `savedLocation` / `savedKey` / `savedComment`, which only this screen's writes update. A change from another tab today, or from the other parent's phone once sync lands, makes them stale: a tap on the place this screen last saved is skipped as "already saved" while another place is stored, and a comment equal to the stale `savedComment` is not written. Phase 2 must either refresh these saved values from the live update when no write of that field is queued from this screen (the same rule as `repaintDetails` for type, rating and settle, §6.6 "The screen shows what is stored"), or adopt the `rev`-based check that ADR 0026 option C defers to Phase 2. The same applies to the held settle value and the location keys introduced in #40 |
| #33 solids | follows the §5.5 order (time → choices → Save → Optional) and the fit checks N-01.5 to N-01.7 |
| #12 export | §9 notes |

---

## 12. Open questions for the PO

Each has a safe reading already applied in this design.

- **Q1. N-03 "≤ 2 taps".** Applied: starting a timer is the log (2 taps);
  stopping and switching sides are 1 tap each from the Home card. A bottle with
  the same amount and milk as last time is 2 taps ("Repeat last bottle"); a new
  amount is 3 (Feed → Bottle… → Save) because the amount is required. Past
  entries ("forgot to log") are forms with Save. Confirm.
- **Q2. F-06 "one tap to a past time".** Applied: one-tap chips for 5, 15, 30
  and 60 minutes ago; any other time uses the iPhone picker (a few taps).
  Are these four offsets right?
- **Q3 (answered, decision 100: if skipped at the start, ask again once at Stop; §-level rule overrides the text below).** F-15 "prompted by default for night sleep".** Applied: Phase 1 always
  prompts right after a night sleep starts (Skip available), and does not ask
  again at Stop. "By default" suggests a setting to turn it off; that would be a
  Phase 3 settings item. Confirm, and say if you also want a second prompt at
  Stop when it was skipped.
- **Q4. F-16 typed places.** Applied: a typed place is saved to the places list
  (so S-16 can group by place later), matched case-insensitively to existing
  ones (ADR 0021). The alternative is a one-off name that is not saved.
  Confirm.
- **Q5. F-19 removing the temporary default place.** Applied: refused until the
  default is cleared (ADR 0022). Confirm.
- **Q6. Phase 2 note (no action now).** Two phones can each create "Park" while
  offline, giving two places with the same name. Sync design should decide
  whether to merge them; Phase 1 cannot hit this.
- **Q7. Wireframe deviation.** Quick-log screens save on the choice button
  instead of a separate big Save (ADR 0020), because Wet → Save would be 3
  taps. Forms (bottle, past entries, edit) keep the big Save. Confirm.
  (#34 moves that Save up, under the main choices, §5.5.)
- **Q8. Running screens on a small phone (#34).** Applied: the running feed
  and sleep screens fit (Stop visible) at 390 × 844 but not at 375 × 667,
  where Stop needs a short scroll (the Home card's Stop stays one tap
  without scrolling). Making them fit there would mean collapsing "Ended"
  behind a Change button like "Started", which adds one tap to a back-dated
  stop (today: one chip tap, then Stop). Not done; say if you want it.
