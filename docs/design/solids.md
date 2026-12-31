# Design: solids logging (Phase 1, issue #33)

- Date: 2026-12-10
- Status: proposed (ADR 0024 proposed). Revised 2026-12-10 after the security
  design review (PASS with conditions): newer-database guard #38 and backup
  gate as merge prerequisites (§10), import rules (§8), damaged-record reads
  (§6.7, §7.2), upgrade failure (§10), Phase 2 text rule (§9).
- Issue: #33. Solids moved from Phase 3 to Phase 1 by PO decision 113.
  Prerequisites before merge: #38 (deployed) and the backup gate (§10.1).
- Requirements: F-01 (the solids part), F-18. Also touches F-05, F-06, F-07,
  F-08, F-11, F-13, F-16, F-19, S-13, D-03, D-05, D-09, D-10, N-01, N-03,
  N-07, N-09, P-09.
- Builds on: `docs/design/data-model-and-storage.md` (§2.2 entry shape, §5.1
  validation, §6 repository, §7 versions; updated for this design) and
  `docs/design/entry-logging-ui.md` (§4 shared entry form, §4.5–4.7 checks,
  messages and form guard, §5 quick log, §8.2 user-text rendering, §9
  security notes). This design does not edit `entry-logging-ui.md`; #34 is
  changing its layout, and §6.2 below follows that change.
- Decisions: ADR 0024 (solids are their own entry kind; schema version 2;
  food name is text on the entry). ADR 0008 (details stored as entered),
  ADR 0019 (time control), ADR 0020 (quick log), ADR 0023 (one time, no end).
- Out of scope: the units setting and conversions (#9), the timeline,
  delete and undo (#11), export and import code (#12), stats (S-17, Phase 4).
  This design leaves a hook for each (§3, §7, §8).

Requirement IDs appear in brackets on each design element.

---

## 1. Decisions at a glance

| # | Choice | Where | Requirements |
| --- | --- | --- | --- |
| 1 | Solids are their own entry `kind: 'solids'`, not a feed `method`. "Feed" keeps meaning a milk feed (breast or bottle) for time since last feed, feed counts and bottle volume | ADR 0024, §2 | F-01, F-18, F-05, S-13, S-02 |
| 2 | `SCHEMA_VERSION` 1 → 2 with an identity migration (only `schemaVersion` changes). Indexes unchanged | ADR 0024, §10, data-model §7.3 | N-07, D-09 |
| 3 | One amount per entry: `{ value, unit }` with unit `oz`, `ml` or `scale`. Volume stored as entered, like bottles | §2, §3 | F-18, F-13 |
| 4 | Food name is normalised one-line text on the entry (same rules as a place name, 1–80 chars). No foods table; recent foods are read from the latest solids entries | ADR 0024, §6.3 | F-18, P-09 |
| 5 | Solids are a point in time (`end` always null, no timer), like bottles | §2.5, ADR 0023 | F-01, F-06 |
| 6 | The entry screen is a form with Save (like the bottle form), not a 2-tap choice screen | §6, Q5 | N-03, ADR 0020 |
| 7 | Data allows "not recorded" (null) for liking and amount; the Phase 1 form requires both | §2.2, Q2 | F-18 |
| 8 | #33 merges only after #38 (old code refuses a newer database) is deployed and a verified JSON backup exists on the phone (decision 120) | ADR 0024, §10.1 | N-07, D-07, D-09, P-09 |

---

## 2. Data shape [F-18, D-03, D-10]

### 2.1 Type

Added to `src/domain/types.ts` (data-model §2.2):

```ts
type EntryKind = 'diaper' | 'feed' | 'sleep' | 'solids';

type SolidsAmount =
  | { value: number; unit: 'oz' | 'ml' }   // volume, as entered (ADR 0008)
  | { value: number; unit: 'scale' };      // 1–5, whole number

interface SolidsDetails {
  food: string;                             // normalised one-line name, 1–80 chars
  liking: number | null;                    // 1–5 whole number; null = not recorded
  reaction: 'none' | 's' | 'm' | 'l';       // default 'none'
  amount: SolidsAmount | null;              // null = not recorded
  mixedWith: 'nothing' | 'formula' | 'breast_milk' | 'other' | null;  // null = not recorded
}

interface SolidsEntry extends EntryCommon {
  kind: 'solids';
  details: SolidsDetails;
}

type Entry = DiaperEntry | FeedEntry | SleepEntry | SolidsEntry;
```

`liking` is typed `number | null` (not `1 | 2 | 3 | 4 | 5`) for the same reason
as the sleep rating: tests and imports can build an out-of-range value and see
it rejected by validation.

Naming:

- `reaction` stores the requirement's letters in lower case (`s`, `m`, `l`)
  rather than words, so the meaning of the letters (Q4) can change in the UI
  without a migration.
- `mixedWith: 'breast_milk'` uses the same spelling as a bottle's `milk`.
- The amount reuses the bottle's `{ value, unit }` pair, so a CSV can share the
  `amount_value` / `amount_unit` columns (§8.2) and #9 converts both the same
  way.

### 2.2 Field rules

| Field | Type | Data rule (`validateEntry`, both modes) | Form rule (Phase 1) | Default |
| --- | --- | --- | --- | --- |
| `food` | string | required; equals `normalizeFoodName(food)`; 1–`FOOD_NAME_MAX` (80) chars; has a visible character | required | empty |
| `liking` | integer or null | null, or a whole number 1–5 | required (Q2) | none chosen |
| `reaction` | enum | one of `none`, `s`, `m`, `l` (must be present) | always set | `none` (form and repository) |
| `amount` | object or null | null, or `{ value, unit }` per §2.3 | required (Q2) | type from the last solids entry, else `scale`; no value |
| `mixedWith` | enum or null | null, or one of `nothing`, `formula`, `breast_milk`, `other` | optional | null (nothing chosen) |

`mixedWith: null` means the parent did not say; `'nothing'` means the parent
said it was not mixed. They are kept apart so S-17 does not read a blank as
"plain".

The repository fills omitted input fields before validating (create and
update): `reaction` → `'none'`, `liking`, `amount`, `mixedWith` → `null`. It
never fills `food`.

### 2.3 Amount: "whichever is entered" [F-18, F-13]

F-18: amount eaten "as volume (oz) or a 1–5 scale, whichever is entered".

- **One amount per entry.** The shape holds one `{ value, unit }`, so an entry
  cannot carry both. The form has one toggle (`1–5 | oz`, or `1–5 | ml` with the
  metric setting); the amount saved is the one the toggle shows at Save. A
  value typed under the other type is kept on screen while the form is open
  but never saved.
- **Neither entered.** The data allows `amount: null` (not recorded), so an
  older or synced record without an amount is still valid. The Phase 1 form
  requires an amount ("Enter the amount.") per the proposed answer to Q2. If
  the PO makes it optional, only the form check changes.
- **Rules** (`unit` decides which apply):

| `unit` | `value` |
| --- | --- |
| `scale` | whole number 1–5 |
| `oz` | finite, `SOLIDS_VOLUME_MIN.oz` (0.1) ≤ value ≤ `SOLIDS_VOLUME_MAX.oz` (16), at most 2 decimals |
| `ml` | finite, `SOLIDS_VOLUME_MIN.ml` (3) ≤ value ≤ `SOLIDS_VOLUME_MAX.ml` (500), at most 2 decimals |
| anything else | `details.amount.unit/bad-value` |

The volume limits are typo guards, sized for spoon portions (a teaspoon is
about 0.17 oz) and well above a meal. 0.1 oz ≈ 2.96 ml and 16 oz ≈ 473 ml;
like the bottle limits, the two units are not exact conversions of each other.

Scale labels (form and timeline): 1 "A taste" … 5 "All of it" (wireframe);
2–4 show numbers only.

### 2.4 Example (synthetic)

```ts
{
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  kind: 'solids',
  schemaVersion: 2,
  createdBy: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  createdAt: Date.UTC(2027, 0, 15, 17, 12),
  updatedAt: Date.UTC(2027, 0, 15, 17, 12),
  rev: null,
  deleted: 0,
  start: Date.UTC(2027, 0, 15, 17, 10),       // 12:10 PM EST
  startZone: 'America/New_York',
  end: null,
  endZone: null,
  running: 0,
  location: { placeId: 'home', name: 'Home' },
  comment: '',
  details: {
    food: 'Banana',
    liking: 4,
    reaction: 'none',
    amount: { value: 3, unit: 'scale' },
    mixedWith: 'formula',
  },
}
```

A volume amount looks like `amount: { value: 1.5, unit: 'oz' }`.

### 2.5 Kind rules: a point in time [F-01, F-06, D-10]

| Kind | Shape | `end` / `endZone` | `running` | Timer |
| --- | --- | --- | --- | --- |
| solids | point | always null | always 0 | no |

As with bottles (ADR 0023), a solids meal is logged at one time; how long it
took is not tracked. The time defaults to now and can be moved to a past time
(F-06). Day membership, sorting and display follow data-model §3.1 for point
entries: the home-zone day containing `start`; a second local time when the
logging zone's offset differs from the home zone's [D-11].

Size: about 450 bytes per entry, within the data-model §4.4 budget [N-10].

---

## 3. Units [F-13, ADR 0008, hook for #9]

- **Storage**: volume as entered, `{ value, unit: 'oz' | 'ml' }`, never
  converted on save (ADR 0008, same as bottles). `scale` has no unit
  conversion.
- **Entry unit**: a new entry's volume input uses the phone's units setting
  (`ctx.settings.getUnits()`, per phone, default `us`): `us` → oz, `metric` →
  ml. An edit keeps the stored unit (the parent edits the number they typed).
- **Input spec** (pure, `solids-vm.ts`, mirrors `bottle-vm.ts`
  `volumeInput`):

  ```ts
  export function solidsVolumeInput(units: 'us' | 'metric'):
    | { unit: 'oz'; step: 0.25; min: 0.1; max: 16; blankStart: 1 }
    | { unit: 'ml'; step: 5;    min: 3;   max: 500; blankStart: 30 };
  ```

  Parsing as for bottles: `"1.5"` and `"1,5"` are 1.5; blank is `required`;
  anything else is `bad-value`; at most 2 decimals. `bottle-vm.ts`
  `parseAmount` may be generalised to take the limits; the behaviour must stay
  the same for bottles.
- **Display, until #9**: a volume shows in its own unit ("1.5 oz", "30 ml").
- **Display, with #9**: #9 converts a stored volume to the phone's display
  unit with `ozToMl` / `mlToOz` (data-model §5.4), rounding only for display
  (2 decimals, trailing zeros dropped). The same helper serves bottles and
  solids; the scale is shown as "3/5" in either setting.
- **Totals**: solids volume is never added to bottle volume (§7.1).

---

## 4. Validation [F-18, D-09, P-09]

`validateEntry` gains `kind: 'solids'` and a `validateSolids(issues, details)`
branch. Rules apply in user and import mode alike (none of them depends on the
clock).

Constants (`src/domain/limits.ts`):

```ts
FOOD_NAME_MAX      = 80                      // same as PLACE_NAME_MAX
SOLIDS_VOLUME_MIN  = { oz: 0.1, ml: 3 }      // inclusive
SOLIDS_VOLUME_MAX  = { oz: 16, ml: 500 }     // inclusive; typo guard
SCALE_MIN = 1; SCALE_MAX = 5                 // liking and amount scale
RECENT_FOODS_MAX   = 8                       // chips on the form
RECENT_FOODS_SCAN  = 200                     // most solids records read for chips
```

| Field | Issue `{ field, code }` |
| --- | --- |
| details not an object | `details/not-object` |
| `food` not a string | `details.food/not-string` |
| `food` ≠ `normalizeFoodName(food)` | `details.food/not-normalized` |
| `food` length 0 or > 80 | `details.food/length` |
| `food` with no visible character | `details.food/no-visible` |
| `liking` not null and not a whole number 1–5 | `details.liking/bad-value` |
| `reaction` not one of the four | `details.reaction/bad-value` |
| `amount` not null and not an object | `details.amount/bad-value` |
| `amount.unit` not `oz`, `ml`, `scale` | `details.amount.unit/bad-value` |
| `amount.value` outside the §2.3 rule | `details.amount.value/out-of-range` |
| volume with more than 2 decimals | `details.amount.value/too-many-decimals` |
| `mixedWith` not null and not one of the four | `details.mixedWith/bad-value` |
| `end` not null | `end/must-be-null` |
| `running` not 0 | `running/not-a-timer` |

`normalizeFoodName` is `normalizePlaceName` under a second name (export an
alias from `src/domain/text.ts`): NFC, controls and line breaks become a space,
format and bidi characters removed (except ZWJ), runs of white space collapsed
to one space, trimmed. The check order and codes are the same as the place-name
check (`checkName`), so one helper serves both.

Feeds are unchanged: `kind: 'feed'` with `details.method: 'solids'` is still
rejected (`details.method/bad-value`, existing F-01.3).

---

## 5. Repository [F-18, F-07, D-01, D-05]

### 5.1 Changes to `src/repo/entries.ts`

- `cleanDetails('solids', d)` rebuilds the details to exactly
  `{ food, liking, reaction, amount, mixedWith }` with `amount` rebuilt to
  `{ value, unit }` (unknown keys dropped, as for bottles), applies
  `normalizeFoodName` to a string `food`, and fills omitted fields (§2.2).
  On import (#12) only the key rebuild applies: `food` is kept as it is in the
  file and nothing is filled, so an un-normalised or missing value is refused
  by validation rather than repaired (§8.1).
- `NewEntryInput` and `EntryPatch` accept `SolidsDetails` input (the omitted
  fields above may be left out). `update` replaces `details` whole and must
  match the entry's kind (existing F-07.2 rule). `kind` never changes: a
  solids entry logged by mistake as a bottle is deleted and logged again.
- No timer: `startSleep` / `startBreastFeed` are unchanged; a solids entry
  with `running = 1` fails validation. `stopTimer` and `switchSide` refuse it
  (`ConflictError`, existing rule "must be running" / "must be a breast feed").
- New read:

  ```ts
  recentFoods(limit = RECENT_FOODS_MAX): Promise<string[]>;   // F-18
  ```

  Reads `[kind+start]` between `['solids', -Infinity]` and
  `['solids', +Infinity]` in reverse, at most `RECENT_FOODS_SCAN` records, and
  passes them to the pure `pickRecentFoods` (§11). Deleted entries and records
  that fail `validateEntry` in import mode are skipped, never thrown on. The
  result is distinct by `foodKey` (case- and space-insensitive, the
  `placeKey` rule), newest first, keeping the newest spelling, at most
  `limit` names.
- `latestByKind('solids')` (existing) gives the last solids entry; the form
  uses it for the default amount type.

There is no foods table and no new settings key: recent foods are derived
from entries, so in Phase 2 they sync with the entries and both phones show
the same chips.

### 5.2 Flow of a write (log solids)

```
Home: tap "Solids"                    nav.go({ name: 'log', kind: 'solids' })
log-solids (new):
  defaultLoc = settings.getDefaultLocation()                    [F-16, F-19]
  units      = settings.getUnits()                              [F-13]
  watch(() => entries.recentFoods()) → food chips                [F-18]
  last       = entries.latestByKind('solids') → default amount type
  forms.register(isDirty, confirmLeave)                          (entry-logging-ui §4.7)
tap chip "Banana", tap liking 4, tap amount 3, tap "Save"
  1. busy: disable Save
  2. issues = checkCommon(form, now) ∪ checkSolids(state)       → none
  3. loc = resolveLocation(form.location)
  4. { entry, undo } = await entries.create({
         kind: 'solids',
         details: { food: 'Banana', liking: 4, reaction: 'none',
                    amount: { value: 3, unit: 'scale' }, mixedWith: null },
         start?,                       // omitted for "Now" → repository stamps now()  [F-06]
         location: loc, comment })
     repo: one rw transaction: fill id, createdBy, createdAt = updatedAt = now(),
           rev = null, deleted = 0, running = 0, end = null, startZone = zone(),
           schemaVersion = 2, dirty = 1, localSeq = 1;
           cleanDetails; validateEntry(user); add; commit         [D-01, D-03, D-10]
  5. forms unregister → toast "Solids logged · Banana · 12:10 PM" [Edit]  → Home
  ▶ liveQuery re-runs listByDay / recentFoods → timeline and chips update
  ▶ Phase 2: dirty = 1 → pushed with base rev null (D-02, D-04)
```

---

## 6. Entry screen [F-18, F-06, F-08, F-16, N-01, N-03]

### 6.1 Route and reach from Home

| Hash | Screen |
| --- | --- |
| `#/log/solids` | new solids form |
| `#/log/solids/<uuid>` | edit form for that solids entry |

`router.ts` `KINDS` gains `'solids'`; there are no variants. `screens/log.ts`
dispatches kind `solids` to `log-solids.ts` (new and edit). A route whose
entry is another kind shows "This entry can't be edited on this screen."; a
deleted or missing entry shows "This entry was deleted." with a Home button
(existing texts).

Home: the quick-log section gains a **Solids** button (`btn-quick`, ≥ 72 px)
beside Feed on the first row (each half width; Sleep and Diaper share the row
below, half width each, PO, 2026-12-29) (`home-vm.ts` `QUICK` gains `{ kind: 'solids', label: 'Solids' }`). The
feed chooser does not link to solids (F-01.17 stays as it is).

Tap count [N-03]: Home → Solids → a recent-food chip → liking → amount (scale)
→ Save = **5 taps**; a new food adds typing. Solids need a food, a liking and
an amount, so this is a form like a new bottle amount (3 taps, accepted in
decision 99), not a 2-tap choice screen. There is no "repeat last solids":
liking and amount differ every time, and copying them would store guesses.
See Q5.

### 6.2 Layout, with #34

#34 (decision 114) puts the time control at the top of every log screen and
moves Location and Comment to the bottom. The solids form follows it:

```
 ‹ Back                 Solids
 Time   [ Now · 12:10 PM ✓ ] [ −5 min ] [ −15 min ] [ −30 min ] [ −1 h ] [ Other time ]
 ───────────────────────────────────────────────────────────────
 Food        [ Banana                              ]      ← text input
             [ Oatmeal ] [ Banana ✓ ] [ Pear ] …           ← recent foods, ≤ 8, newest first
 How much did baby like it?
             [1] [2] [3] [4] [5]
             Refused it                     Loved it
 How much did baby eat?          [ 1–5 ✓ | oz ]           ← amount type toggle
             [1] [2] [3] [4] [5]                           ← scale …
             A taste                        All of it
             ( or:  [ − ] [ 1.5 ] oz [ + ] )               ← … or volume stepper
 Reaction    [ None ✓ ] [ S ] [ M ] [ L ]
 Mixed with (optional)
             [ Nothing ] [ Formula ] [ Breast milk ] [ Other ]
 ───────────────────────────────────────────────────────────────
 Location    (chips, entry-logging-ui §3.4)
 [ Add a comment ]
 [ Save ]
```

- Field order: the wireframe's fields, with the required ones first (food,
  liking, amount), then reaction and mixed with.
- Save is placed where #34 places it on the bottle form (the other form with a
  Save button). If #34 places it differently, the solids form follows the
  bottle form; nothing here depends on that position.
- Question texts say "baby", as the sleep screen does since #8 (the wireframe
  says "he").
- Every control is ≥ 60 px tall (`--tap-min`); five 1–5 buttons fit one row on
  a 393 px viewport as on the sleep rating (entry-logging-ui §5.4) [N-01].
  Selected state: `aria-pressed="true"` with the existing chip styles; no new
  colour tokens [N-02].

### 6.3 Food name [F-18, P-09]

- `<input type="text" maxlength="80" autocomplete="off" autocapitalize="sentences"
  enterkeyhint="done">`, font ≥ 16 px, label "Food". Plain free text; the app
  never looks a food up anywhere (no network, no bundled food list).
- Recent-food chips under the input: `recentFoods()` (§5.1), at most 8,
  newest first, and at most 2 rows, whichever is fewer (PO 2026-12-11, #72). After
  layout, any chip whose top is below the 2nd row is set `hidden` (display:none, so
  screen readers skip it too); the oldest chips therefore drop off first. The rows
  are re-measured (all chips are reset to visible, then re-trimmed) when the chips
  are rendered again, on window resize and orientation change, and when a
  `ResizeObserver` on the chip group sees its width change. The observer acts on
  width only, so hiding chips (a height change) cannot re-trigger it.
  `document.fonts.ready` is not handled: the app uses system fonts only, so no font
  swap can reflow the chips; revisit if a bundled font is ever added. UI only: nothing in storage changes. One tap puts that exact
  name in the input. A chip shows pressed while `foodKey(input) ===
  foodKey(chip)`. Each chip's text is a `<bdi>`.
- The stored name is the normalised text as typed. "banana" and "Banana" are
  two spellings of one food: the chips show only the newest spelling, and
  S-17 (Phase 4) groups by `foodKey`. Food names are not renamed or merged.
- Late list (#189, `components/late-list.ts`): until the recent foods are read,
  everything below the Food box is hidden (Save too); a failed read or 1 s shows
  it, and a first list that comes after that is not shown until the screen is
  opened again or the solids change.
- With no solids logged yet, there are no chips and no placeholder text.

### 6.4 Liking, amount, reaction, mixed with

- **Liking** [F-18]: five buttons 1–5, end labels "Refused it" (1) and "Loved
  it" (5). One tap selects; tapping another changes it. Required on the form,
  so tapping the selected one does not clear it. (Not the sleep `rating.ts`
  prompt card: no prompt and no Skip.)
- **Amount** [F-18]: a two-way toggle `1–5 | oz` (`1–5 | ml` with metric). The
  starting type is the type of the last solids entry's amount (`scale` or
  volume), else `1–5`. Scale: five buttons with "A taste" (1) and "All of it"
  (5). Volume: the existing `stepper.ts` with a decimal input
  (`inputmode="decimal"`), steps and limits from `solidsVolumeInput`; blank
  plus "+" starts at 1 oz / 30 ml. Switching the toggle keeps both values in
  the form state; only the shown one is saved (§2.3).
- **Reaction** [F-18]: four buttons `None | S | M | L`, None selected when the
  form opens. Always exactly one selected. Accessible names are the visible
  letters until Q4 is answered. The app shows no advice or explanation with a
  reaction (CLAUDE.md rules).
- **Mixed with** [F-18]: four chips `Nothing | Formula | Breast milk | Other`,
  none selected at first. Tap selects; tapping the selected one clears it
  (back to null). "Other" has no text box; details go in the comment (Q6).

### 6.5 Client checks and messages (entry-logging-ui §4.5, §4.6)

Pure, in `solids-vm.ts`; the repository's `validateEntry` stays the
authority. The common time, location and comment checks are unchanged.

| Check | Code | Message |
| --- | --- | --- |
| food empty after `normalizeFoodName` | `details.food/required` | "Enter the food." |
| food over 80 after normalising | `details.food/length` | "Food names are up to 80 characters." |
| food with no visible character | `details.food/no-visible` | "Type a food name." |
| liking not chosen | `details.liking/required` | "Choose how much baby liked it." |
| amount: volume type, blank | `details.amount/required` | "Enter the amount." (existing) |
| amount: scale type, nothing chosen | `details.amount/required` | "Enter the amount." (existing) |
| amount: volume not a number | `details.amount/bad-value` | "Enter the amount as a number." (existing) |
| amount: volume out of range | `details.amount.value/out-of-range` | "Between 0.1 and 16 oz." / "Between 3 and 500 ml." |
| amount: more than 2 decimals | `details.amount.value/too-many-decimals` | "Use up to 2 decimal places." (existing) |

`issueText(issue, ctx)` gains `ctx.kind?: EntryKind` (additive) so the
out-of-range text uses the solids limits for `kind: 'solids'` and the bottle
limits otherwise. `details.reaction/bad-value` and `details.mixedWith/bad-value`
cannot come from the form and use the generic fallback. As everywhere, no
message includes the food name or any user text (entry-logging-ui §4.6).

### 6.6 Save, toast and leaving

- Save disables itself while the write runs (one write per screen), then
  follows entry-logging-ui §4.4: success → unregister the form guard → toast →
  Home; `ValidationError` → messages, focus on the first invalid field.
- Toast: parts `['Solids logged · ', { user: food }, ' · 12:10 PM']` with an
  Edit action (opens `#/log/solids/<id>`); #11 adds Undo to the same toast.
- `isDirty`: any field differs from the initial state (time no longer Now,
  food non-empty, liking, amount type or value, reaction not None, mixed with
  set, location changed, comment non-empty). Back on a dirty form shows
  "Discard this entry?" (entry-logging-ui §4.4, §4.7).

### 6.7 Edit, delete and undo [F-07, N-09, D-05]

- Edit (`#/log/solids/<id>`): the same form, prefilled from the entry; title
  "Edit solids"; time field labelled "Time", in the entry's own `startZone`
  (data-model §3.1 rule 4); volume in its stored unit; Save calls
  `update(id, { start?, details, location?, comment? })` with only changed
  fields (`details` whole). Toast "Solids updated". The edit form uses the
  same form rules as a new entry.
- **Damaged record [P-09, D-09].** Before building the form, the edit screen
  checks the loaded record with `validateEntry(record, 'import')` (structure
  only, no clock rule), through the pure `isUsableSolids(record)` in
  `solids-vm.ts`: kind `solids`, not deleted, no issues. If it fails (for
  example `details` null, `amount: 'x'`, a liking that is HTML text, an
  un-normalised food), the screen shows the existing load-error message with a
  Home button (as for a damaged running feed, entry-logging-ui §11, F-04.23),
  never the form, and never throws. `initialSolidsState` is only called with a
  record that passed. The message names no field value (§12).
- Delete and undo come with #11 and need nothing solids-specific:
  `softDelete` sets `deleted = 1` (never a hard delete); `undoLast` after a
  create soft-deletes, after an update writes the previous fields back, after
  a delete restores. A deleted solids entry leaves the recent-food chips once
  no other entry has that food.

---

## 7. Home screen and timeline [F-05, S-13, F-11, D-11]

### 7.1 Home

- **Time since last feed** (F-05) counts from the newer of the last feed and the
  last solids entry (ADR 0085, which replaces this part of ADR 0024 and Q1).
- **Today's totals** (S-13) are unchanged: `summarizeDay` counts only
  `kind: 'feed'` in `feedCount` and only bottles in `bottleVolume`; solids
  entries are ignored by every field.
- Phase 1 adds no solids card to Home. If the PO wants one (for example "Last
  solids: Banana · 2 h ago"), it is `timeSinceLast(latestByKind('solids'))`
  with the `start` anchor, and a later, small change (Q1).

### 7.2 Timeline (hook for #11)

- Solids rows are point entries on the home day of their `start`, sorted with
  everything else (data-model §4.2).
- Row: time | title "Solids · " + food as `<bdi>` | grey details from the pure
  `solidsSummary(details)`:

  | Data | Text |
  | --- | --- |
  | `liking` 4 | "Liked 4/5" (omitted when null) |
  | `amount` scale 3 / volume | "Ate 3/5" / "Ate 1.5 oz" (omitted when null) |
  | `mixedWith` | "Not mixed", "With formula", "With breast milk", "Mixed with other" (omitted when null) |
  | `reaction` not `none` | "Reaction S" / "M" / "L" (omitted when `none`) |

  then the usual location, parent and local-time parts. Example: "Liked 4/5 ·
  Ate 3/5 · With formula".
- `solidsSummary(details: unknown)` **never throws**: if its input does not
  pass the §4 solids details rules (not an object, `amount: 'x'`, a liking
  that is not 1–5, an unknown reaction, …) it returns `[]`. The row title then
  shows "Solids" alone when `food` is not a valid name, and the food only as a
  text node in a `<bdi>` when it is. If #11 lists such a record, its tap leads
  to the load-error screen (§6.7).
- Filter chips (wireframe: All, Feeds, Sleep, Diapers, Other): **Feeds**
  includes solids, because F-01 lists solids as a type of feed; Other does not.
- Tap a row → `#/log/solids/<id>` (edit, §6.7).

---

## 8. Export and import [D-09, N-07, hook for #12]

### 8.1 JSON

- The envelope is unchanged (data-model §7.1); `schemaVersion` is 2. Solids
  entries appear in `entries` with `details` exactly as stored (§2.4).
The import steps are fixed in data-model §7.1; #12 builds them. For solids:

- **Version check first.** An envelope `schemaVersion` above the app's is
  refused ("newer than this app") before any record is read, never
  half-read; so a v2 export into a v1 app is refused. This is the reason for
  the version bump (ADR 0024).
- **Each record from its own version.** A record's `schemaVersion` must be a
  whole number from 1 to the envelope's version, else the file is rejected;
  the record is migrated from that version (v1 → v2 sets `schemaVersion: 2`).
  A v1 export has no solids entries.
- **Unknown keys are dropped (decision 32), not rejected.** Each record is
  rebuilt from the fixed field list; solids `details` go through the same
  `cleanDetails('solids', …)` as user writes (§5.1), which keeps exactly
  `{ food, liking, reaction, amount, mixedWith }` and `amount` as
  `{ value, unit }`. Then validation. This closes the earlier "drop or reject"
  question; #12 implements it for every kind.
- **Validation.** `validateEntry` in import mode with the §4 rules. An
  un-normalised food name, an unknown reaction or mixed-with, a `scale` amount
  that is not a whole number 1–5, or a volume out of range aborts the whole
  import with nothing written. User text is never cleaned silently: the
  cleaner does not normalise the food on import; an un-normalised name is
  refused, and an omitted field is not filled with its default.

### 8.2 CSV (proposal for #12; #12 owns the final column list)

One row per entry, common columns first (as #12 designs them). Solids fill
these columns; other kinds leave them empty:

| Column | Solids value |
| --- | --- |
| `food` | the food name (user text) |
| `liking` | 1–5 or empty |
| `reaction` | `none`, `s`, `m`, `l` |
| `amount_value` | number or empty (shared with bottles) |
| `amount_unit` | `oz`, `ml`, `scale` or empty (shared with bottles) |
| `mixed_with` | `nothing`, `formula`, `breast_milk`, `other` or empty |

Values are the stored codes, not display text. Quote every cell and double
inner quotes. **Every user-text cell** — `food`, the location name and the
comment, for every kind — is neutralised when it starts with `=`, `+`, `-`,
`@`, tab or CR (decision 79), not only `food`. Food names never contain line
breaks or tabs (§4); comments may, and quoting covers them.

Deleted entries (tombstones): the CSV rule is decided in #12. Recommended:
leave deleted entries out of the CSV (it is a reading copy; the JSON export
is the backup and keeps tombstones, D-05). CSV import is not required (D-09).

---

## 9. Phase 2 sync (shape only, nothing built) [D-02, D-04, D-05, D-08]

- One more `kind` value in the same entries stream: the server's SQLite table
  keeps typed common columns and a JSON `details` column (ADR 0008), so solids
  need no new table or endpoint. The server validates `details` with the same
  rules as §4 (Pydantic model per kind).
- **Server text rule.** The server must not re-normalise or compare food names
  with Python's `unicodedata`: its Unicode version differs from the phone's
  WebKit, so an NFC check could reject or change names the phone accepted. It
  rejects only known-forbidden characters (controls, line breaks, bidi and
  format characters other than ZWJ; length 1–80 counted in UTF-16 code units
  as JavaScript counts it, not Python code points; a visible character) and
  drops unknown keys (decision 32); the phone stays the place that normalises.
- Conflicts: whole-entry, last write by server `rev` wins (D-04), as for every
  kind. Deletes are tombstones (D-05).
- The server stores `schemaVersion` and runs the same migration chain; both
  phones load the same app version from the Pi (ADR 0010), so they agree on
  version 2.
- Recent foods are derived from synced entries, so there is nothing extra to
  sync.

---

## 10. Schema version and migration [N-07, D-07, D-09, P-09, ADR 0010, ADR 0014, ADR 0024]

- `SCHEMA_VERSION` 1 → 2 (`src/domain/schema-version.ts`).
- Tables and indexes are unchanged; `db.version(2)` repeats the version 1
  stores and adds an `upgrade` that maps every `entries`, `places` and
  `sharedSettings` record through `migrateRecord(record, table, 1)`.
- `src/db/migrations/v002.ts`: `migrateV2(record, table)` returns a copy with
  `schemaVersion: 2` and every other field unchanged, for every table.
  `migrations/index.ts` registers it as `steps[2]`.
- The upgrade assigns each migrated record to `ctx.value` inside `modify` (or
  uses `bulkPut`); Dexie ignores the callback's return value, so returning the
  record would write nothing (data-model §7.3).
- The upgrade is not a user edit: `updatedAt`, `dirty` and `localSeq` stay as
  they were, so nothing becomes "pending" because of it. Tombstones, running
  timers, records that fail validation and unknown keys are kept byte-equal
  apart from `schemaVersion`.
- If the upgrade throws, Dexie aborts it: native version and raw records stay
  at version 1. The boot error screen shows a new kind **`db-upgrade-failed`**
  (not `unknown`; additive to `BootErrorKind`, pwa-shell §9.4). "Try again"
  reloads and re-runs the same upgrade on the same data. Later, before any
  non-identity migration: a raw IndexedDB dump on that screen.
- Upgrade time with about 5,000 records is measured in WebKit against the 4 s
  boot watchdog (ADR 0017) in N-07.11.
- An older tab gets `versionchange`, closes the database and reloads
  (data-model §4.3).
- Details: data-model §7.3.

### 10.1 Merge prerequisites

#33 does not merge to `main` until both hold:

1. **#38 deployed: old code refuses a newer database.** Dexie 4.4.7 does not:
   it catches the version error and reopens at the installed version when the
   stores are compatible (they are), so a version 1 build would silently open
   and write to a version 2 database. #38 adds the guard in `openDb` (after
   `db.open()`, before `seed()`: if `db.backendDB().version / 10 >
   SCHEMA_VERSION`, close and throw `VersionError` → existing `db-too-new`
   screen, nothing written; data-model §7.3.1) and ships in a version 1 build
   first. Its test is N-07.9.
2. **Backup gate (decision 120).** The version 2 update is applied
   automatically at boot (`decideUpdate`, ADR 0014), and the upgrade then
   runs on the real data, so the export must come first:
   1. #12 export/import is deployed;
   2. the PO has taken a JSON export on the phone with that build and saved
      it under **On My iPhone** (not iCloud Drive, Mail or AirDrop; P-09);
   3. that file passes #12's dry-run validation (parse, migrate, validate, no
      writes);
   4. the PO confirms in the issue.

---

## 11. Module layout

```
src/domain/types.ts         EntryKind + 'solids'; SolidsAmount, SolidsDetails, SolidsEntry; Entry union
src/domain/limits.ts        FOOD_NAME_MAX, SOLIDS_VOLUME_MIN/MAX, SCALE_MIN/MAX,
                            RECENT_FOODS_MAX, RECENT_FOODS_SCAN
src/domain/schema-version.ts  SCHEMA_VERSION = 2
src/domain/text.ts          export const normalizeFoodName = normalizePlaceName
src/domain/foods.ts (new)   foodKey(name), pickRecentFoods(records: unknown[], limit): string[]   (pure)
src/domain/validate.ts      kind 'solids'; validateSolids (§4)
src/db/schema.ts            version(2): same stores + upgrade
src/db/migrations/v002.ts   migrateV2 (new); index.ts registers steps[2]
src/repo/entries.ts         cleanDetails for solids; recentFoods()
src/ui/router.ts            KINDS + 'solids'
src/ui/view/home-vm.ts      QUICK + Solids
src/ui/view/solids-vm.ts (new, pure)
                            SolidsFormState, initialSolidsState, solidsVolumeInput,
                            checkSolids, buildSolidsInput, buildSolidsPatch,
                            solidsSummary, isUsableSolids, LIKING_LABELS, AMOUNT_LABELS
src/ui/boot-error.ts        BootErrorKind + 'db-upgrade-failed'; classifyBootError maps
                            Dexie's upgrade error to it; its text (§10)
(#38, before this issue)    src/db/open.ts: newer-database guard (§10.1)
src/ui/view/issue-text.ts   new codes (§6.5); ctx.kind
src/ui/screens/log.ts       dispatch kind 'solids'
src/ui/screens/log-solids.ts (new)  new and edit form
src/ui/components/          reuse entry-fields, choice buttons/chips, stepper, toast;
                            no new component unless a plain 1–5 button row is
                            factored out of rating.ts
tests/fixtures/schema/v2.ts, tests/fixtures/exports/v2-sample.json (new, synthetic,
                            include a solids entry with each amount type)
```

```ts
// src/ui/view/solids-vm.ts (pure) — signatures
export interface SolidsFormState {
  food: string;                          // raw input text
  liking: number | null;
  amountType: 'scale' | 'volume';
  scale: number | null;
  volumeText: string;                    // raw text, in volumeUnit
  volumeUnit: 'oz' | 'ml';               // units setting (new) or stored unit (edit)
  reaction: SolidsDetails['reaction'];   // 'none' at start
  mixedWith: SolidsDetails['mixedWith']; // null at start
}
export function initialSolidsState(i: { units: 'us' | 'metric'; last?: SolidsEntry; editing?: SolidsEntry }): SolidsFormState;
export function checkSolids(s: SolidsFormState): Issue[];
export function buildSolidsInput(s: SolidsFormState, form: FormState, location: LocationRef): NewEntryInput;
export function solidsSummary(d: unknown): string[];         // app text only; the food is not in it;
                                                             // [] for any input failing the §4 rules; never throws
export function isUsableSolids(record: unknown): record is SolidsEntry;  // kind solids, not deleted,
                                                             // validateEntry(import) clean; never throws

// src/domain/foods.ts (pure)
export function foodKey(name: string): string;               // normalizeFoodName → NFKC → lower case
export function pickRecentFoods(records: unknown[], limit: number): string[];
```

---

## 12. Security and privacy notes [P-01, P-09, D-09]

- **No lookup, no advice.** The food name is typed or picked from the parent's
  own recent entries. No network call, no bundled food or allergen database,
  no nutrition or feeding text. A reaction is stored and shown as data only;
  the app never comments on it or suggests an action (CLAUDE.md rules).
- **Input validation.** The food name is user text: `maxlength="80"` on the
  input, then `normalizeFoodName` in the repository (NFC; controls, line
  breaks, bidi and format characters removed except ZWJ; white space
  collapsed; trimmed), then `validateEntry` checks normalised, 1–80 chars and
  a visible character. Every other field is a closed enum, a whole number 1–5,
  or a finite number with fixed limits and at most 2 decimals. Unknown keys in
  `details` and `amount` are dropped by the repository on every user write.
- **Both modes.** The food-name and enum rules hold in user and import mode,
  so imported (D-09) and, later, synced data cannot carry control or bidi
  characters into the UI or a CSV.
- **Rendering as text, never HTML.** The food name reaches the DOM only as a
  text node, `textContent` or an input's `value`, always inside its own
  `<bdi>` (chips, toast, timeline title, edit form). Never `innerHTML`, never
  in `href`, `src`, `style` or an event attribute, never in a route (routes
  carry ids only). The existing source scan (P-09.S2) and CSP (ADR 0018) cover
  the new files.
- **No user text in errors or logs.** Issue codes and messages name the field
  only; the food name never appears in a `ValidationError` message, the
  on-screen form line or `console` output (P-09.S12 rule).
- **Defensive reads.** `recentFoods` skips records that fail validation and
  reads at most 200 records, returning at most 8 names, so a tampered or very
  large store cannot break or slow the form. The edit screen validates the
  loaded record and shows the load-error message if it fails (§6.7);
  `solidsSummary` returns `[]` for anything that does not fit and never
  throws (§7.2).
- **Import (decided).** Envelope newer than the app → refused before any
  record is read; each record migrated from its own `schemaVersion` (whole
  number 1..envelope version, else the file is rejected); record rebuilt from
  the fixed field list with `details` through the per-kind cleaner, so
  unknown keys are **dropped** (decision 32); then `validateEntry` in import
  mode; any invalid record aborts the whole import (§8.1, data-model §7.1,
  #12). The importer never rewrites user text silently: an un-normalised food
  name is refused, not cleaned.
- **Old code, new data.** Dexie 4.4.7 lets a version 1 build open a version 2
  database; the `openDb` guard from #38 refuses it before any write (§10.1).
- **Backup before the first real migration.** #33 merges only after a
  verified JSON export is kept under On My iPhone (§10.1, decision 120).
- **CSV.** Quoting, and formula neutralisation for every user-text cell
  (food, location name, comment); tombstones in CSV decided in #12 (§8.2).
- **Phase 2 server.** No re-normalising with Python `unicodedata`; reject
  only known-forbidden characters, drop unknown keys (§9).
- **Privacy.** Food names and reactions are personal health-adjacent data.
  They stay on the phone (and the Pi in Phase 2), appear only in exports the
  parents make, and exports are never committed (`.gitignore`). Test fixtures
  use generic foods ("Banana", "Oatmeal", "Food A") and synthetic times only.

---

## 13. Testable behaviours

Naming: ID first, e.g. `test('F-18.2 each reaction none, s, m, l saves', …)`.
Levels as in entry-logging-ui §10: **V** = Vitest (Node, fake-indexeddb, fake
`now`/`zone`/`uuid`); **P** = Playwright, WebKit, iPhone profile,
`timezoneId: 'America/New_York'`, raw IndexedDB reads in `page.evaluate`;
**M** = manual on the iPhone. Food names in tests are generic.

### F-18 data, validation and repository (V)

| ID | Behaviour |
| --- | --- |
| F-18.1 | `create({ kind: 'solids', details })` with food, liking, reaction, a scale amount and mixed-with saves; read back after a restart it equals the input field for field; `end = null`, `endZone = null`, `running = 0`, `schemaVersion = 2` |
| F-18.2 | Each reaction `none`, `s`, `m`, `l` saves; `'S'`, `'small'`, `''`, `null`, `1` → `details.reaction/bad-value` |
| F-18.3 | Reaction defaults to `none`: `create` without `reaction` stores `'none'`; `validateEntry` on a record without `reaction` → `details.reaction/bad-value` (the default is the repository's, not the validator's) |
| F-18.4 | Scale amount: values 1, 2, 3, 4, 5 save as `{ value, unit: 'scale' }`; 0, 6, 2.5, `'3'`, NaN → `details.amount.value/out-of-range` |
| F-18.5 | Volume amount saves as entered for oz and ml; 0.1 and 16 oz, 3 and 500 ml are accepted; 0.09 oz, 16.01 oz, 2.99 ml, 500.01 ml, 0, −1, Infinity → `out-of-range`; 1.234 oz → `too-many-decimals` |
| F-18.6 | Whichever is entered: `amount: null` and an omitted amount save as `null`; unit `'g'` → `details.amount.unit/bad-value`; a string amount → `details.amount/bad-value`; an amount input with extra keys (e.g. `{ value: 3, unit: 'scale', oz: 2 }`) is stored as exactly `{ value, unit }` |
| F-18.7 | Mixed with: `null` and each of `nothing`, `formula`, `breast_milk`, `other` save; omitted → `null`; `'Formula'`, `'water'` → `details.mixedWith/bad-value` |
| F-18.8 | Liking: 1–5 save; `null` and omitted save as `null`; 0, 6, 2.5, `'3'` → `details.liking/bad-value` |
| F-18.9 | Food name: stored normalised (surrounding and repeated spaces, a line break, a bidi control and a zero-width space are cleaned by `create`); empty or spaces only → `details.food/length`; only invisible characters → `details.food/no-visible`; 80 chars accepted, 81 → `length`; not a string → `not-string`; a record with an un-normalised name → `details.food/not-normalized` in import mode too |
| F-18.10 | Solids is a point entry: a record with `end` set → `end/must-be-null`; `running = 1` → `running/not-a-timer`; `stopTimer` and `switchSide` on a solids entry → `ConflictError` |
| F-18.11 | `create` drops unknown keys: stored `details` keys are exactly `food`, `liking`, `reaction`, `amount`, `mixedWith` |
| F-18.12 | `update` replaces solids details whole and persists after a restart; start, location and comment update; diaper details on a solids entry and solids details on a feed are rejected; `kind` cannot change; a deleted solids entry cannot be updated |
| F-18.13 | `recentFoods()`: after solids "Banana", "Oatmeal", "banana " (in that order) it returns `['banana', 'Oatmeal']` (newest spelling, deduped by key); deleted entries and records failing validation are skipped; at most 8 names; reads at most 200 records (with 200 newer entries all "Food A", an older "Food B" is not returned); `[]` with no solids |
| F-18.14 | `pickRecentFoods` and `foodKey` (pure): case, NFKC and space variants share a key; non-object and invalid input records are skipped without throwing |
| F-18.15 | `solids-vm`: `initialSolidsState` takes the amount type from `last` (volume → volume, scale or none → scale) and the unit from `units`; edit state comes from the entry with the stored unit; `buildSolidsInput` saves only the shown amount type (volume text ignored when scale is shown and the other way round); "Now" omits `start` |
| F-18.16 | `checkSolids` codes: empty food → `details.food/required`; no liking → `details.liking/required`; no scale choice or blank volume → `details.amount/required`; "abc" → `bad-value`; "1,5" oz → 1.5; 0.05 oz and 600 ml → `out-of-range`; 1.234 → `too-many-decimals`; none of them includes the typed text |
| F-18.17 | `solidsVolumeInput('us')` = oz, step 0.25, 0.1–16, blank start 1; `('metric')` = ml, step 5, 3–500, blank start 30; bottle `volumeInput` and `parseAmount` behaviour unchanged (existing F-01.9 still passes) |
| F-18.18 | `solidsSummary`: liking 4, scale 3, formula, reaction `m` → `['Liked 4/5', 'Ate 3/5', 'With formula', 'Reaction M']`; reaction `none` and null fields are omitted; `nothing` → "Not mixed"; volume 1.5 oz → "Ate 1.5 oz"; the food is never in the result |
| F-18.19 | `issueText` for `details.amount.value/out-of-range` with `kind: 'solids'` reads "Between 0.1 and 16 oz." / "Between 3 and 500 ml."; without `kind` the bottle text is unchanged |

### F-18 screens (P, M)

| ID | Level | Behaviour |
| --- | --- | --- |
| F-18.20 | P | Home shows a Solids button ≥ 72 px tall; tapping it opens `#/log/solids` with the time control at the top and Location and Comment below the solids fields |
| F-18.21 | P | (vv-plan F-18) Log solids once with each reaction None, S, M, L: stored `reaction` is `none`, `s`, `m`, `l`; all other fields stored as entered |
| F-18.22 | P | Reaction defaults to None: None is pressed when the form opens; saving without touching Reaction stores `'none'` |
| F-18.23 | P | Both amount types: scale 3 stores `{ value: 3, unit: 'scale' }`; oz 1.5 stores `{ value: 1.5, unit: 'oz' }`; with `deviceMeta.units = 'metric'` (raw IndexedDB until #9), 30 ml stores `{ value: 30, unit: 'ml' }`; typing 2 oz, switching to 1–5 and choosing 4 stores only `{ value: 4, unit: 'scale' }` |
| F-18.24 | P | Each mixed-with option saves (`nothing`, `formula`, `breast_milk`, `other`); untouched stores `null`; tapping the selected chip again clears it and stores `null` |
| F-18.25 | P | Save with no food, no liking and no amount shows "Enter the food.", "Choose how much baby liked it.", "Enter the amount."; focus moves to Food; nothing is written |
| F-18.26 | P | Recent foods: after logging "Banana" then "Oatmeal", the form shows chips Oatmeal, Banana in that order; tapping Banana fills the input and marks the chip pressed; Save stores "Banana" |
| F-18.27 | P | Time: with the clock fixed, "−15 min" then Save stores `start` = tap − 15 min; "Now" stores a `start` within 1 s of the Save tap; a picked past time saves in the device zone (F-06, ADR 0019) |
| F-18.28 | P | Location and comment: a new solids entry defaults to Home, or to the temporary default when set (F-16, F-19); a picked place and a comment save |
| F-18.29 | P | After Save: Home with toast "Solids logged · Banana · h:mm"; its Edit opens "Edit solids" prefilled; changing liking to 2 and Save updates the same id with a new `updatedAt` and toast "Solids updated" (F-07) |
| F-18.30 | P | A dirty solids form asks "Discard this entry?" on Back; Keep editing keeps the values; Discard leaves with nothing written |
| F-18.31 | P | A food typed as `<img src=x onerror=alert(1)>` and a right-to-left name are shown as text in the chip, the toast and the edit form (no `img` element is created; each sits in a `<bdi>`) |
| F-18.32 | P | Every control on the solids form is ≥ 60 px tall; the five 1–5 buttons fit one row at 393 px; the existing dark-mode checks (N-02) pass on the form |
| F-18.33 | P | `#/log/solids/<id>` of a deleted entry shows "This entry was deleted."; of a diaper id shows "This entry can't be edited on this screen." |
| F-18.34 | M | On the iPhone: log solids with a recent food in 5 taps (Solids, chip, liking, amount, Save); log one with a new food and an oz amount |
| F-18.35 | P | With 8 recent foods whose long names need more than 2 rows at 393 px, only the newest chips that fit 2 rows are visible (distinct tops ≤ 2, newest first, the rest `hidden`); narrowing the viewport shows fewer, widening shows more, never more than 8 |

### Related requirements

| ID | Level | Behaviour |
| --- | --- | --- |
| F-01.3 | V | (existing, unchanged) A feed with `method: 'solids'` is rejected |
| F-01.17 | P | (existing, unchanged) The feed chooser, bottle form and past form show no solids |
| F-05.4 | V | Solids never count as a feed: with a bottle at 9:00 and solids at 10:00, `latestByKind('feed')` is the bottle and time since last feed runs from 9:00 |
| S-13.5 | V | `summarizeDay` ignores solids: adding solids with scale and volume amounts to a fixture day changes neither `feedCount` nor `bottleVolume` (nor any other field) |
| F-11.5 | V | `listByDay` returns a solids entry on the home day of its `start`, sorted among other entries; a deleted one is not returned; one logged at 11:30 PM CST lands on the next Eastern day (D-11) |
| N-07.5 | V | `migrateV2` on an entry, a place and a shared setting returns the same record with `schemaVersion: 2` and every other field equal (including `updatedAt`, `dirty`, `localSeq`), and does not mutate its input |
| N-07.6 | V | Opening the frozen v1 database at v2: the existing N-07.2 suite passes with `SCHEMA_VERSION = 2`; in addition `countPending()` and every record's `dirty`, `localSeq` and `updatedAt` are unchanged by the upgrade |
| N-07.7 | V | The frozen v2 fixtures exist (`tests/fixtures/schema/v2.ts`, `exports/v2-sample.json` with solids entries of both amount types and a solids tombstone) and the v2 sample passes `validateEntry` in import mode |
| N-07.8 | V | A failing step rolls back: a frozen v1 database, with `migrateV2` mocked (`vi.mock`) to throw on one record, opened with `openDb()` rejects and is classified `db-upgrade-failed`; the native version is still 10 and every raw record in `entries`, `places`, `sharedSettings` and `deviceMeta` deep-equals the record before the attempt; a second attempt with the mock still in place fails the same way and changes nothing |
| N-07.10 | V | The upgrade keeps everything but the version: a frozen v1 database holding a tombstone, a running sleep and a running breast feed, a record that fails `validateEntry`, and records with unknown top-level, `details` and `location` keys, opened at v2: each raw record equals its v1 original except `schemaVersion: 2` (compared after removing only that key); `count()` per table and `countPending()` are unchanged; the running timers are still listed by `listRunning()` |
| N-07.11 | P | Raw reads after the real upgrade in WebKit: seed a v1 database with the frozen v1 schema via `page.evaluate`, load the v2 app, then read IndexedDB directly (not through Dexie or the repository): every record in `entries`, `places` and `sharedSettings` has `schemaVersion: 2` (catches a `modify` that returns instead of assigning `ctx.value`); every `deviceMeta` record deep-equals its seeded value. With about 5,000 synthetic entries the upgrade time (open start to Home ready, logged) stays under 2 s, half the 4 s boot watchdog |
| D-09.6 | V (with #12) | JSON export includes solids entries with `details` exactly as stored; export → wipe → import deep-equals; importing the v1 sample into v2 gives `schemaVersion: 2` on every record |
| D-09.7 | V (with #12) | Import aborts with nothing written for a solids record with an un-normalised food name, reaction `'x'`, a scale value 2.5, or a volume of 0 |
| D-09.8 | V (with #12) | CSV: a solids row fills `food`, `liking`, `reaction`, `amount_value`, `amount_unit`, `mixed_with` with stored codes; a food, a location name and a comment starting with `=`, `+`, `-`, `@`, tab or CR are each neutralised; a food with a quote is escaped |
| P-09.S15 | V | A `ValidationError` from a solids write, its on-screen message and any `console` output contain field and code only, never the food name |
| P-09.S16 | Inspection | No food lookup: the new files contain no URL, `fetch`, `XMLHttpRequest` or bundled food list; the existing P-09 scans pass |
| P-09.S17 | P (and V for the pure parts) | Tampered solids records written with raw IndexedDB: `details: null`; `amount: 'x'`; `liking: '<img src=x onerror=alert(1)>'`; a food with an RTL override character (U+202E) that was never normalised; and a food `<b>x</b><img src=x onerror=alert(1)>` that is otherwise a valid name. For each invalid record: `#/log/solids/<id>` shows the load-error message with a Home button (not the form) and the recent-food chips skip it. The valid HTML-text food is shown as text in its chip and edit form. In every case: no `img` or `b` element is created anywhere, no uncaught error or unhandled rejection (page `pageerror` listener empty). V: `isUsableSolids` is false and `solidsSummary` returns `[]` for each invalid record, without throwing |

Cases in other issues, listed so the IDs are not reused:

- **#38:** N-07.9 (the `openDb` newer-database guard: a v1 build opening a
  database at a higher native version rejects with `VersionError` →
  `db-too-new`, and nothing is written).
- **#12:** P-09.S18, P-09.S19, D-09.9, D-09.10 (importer and CSV cases from
  the same review, for the §8 rules: unknown keys dropped, each record
  migrated from its own version, envelope refused before reading, dry run,
  CSV neutralisation). #12's design defines them.

---

## 14. Effect on existing tests (for the test-engineer)

The version bump and the new kind touch a few existing tests; they are test
updates, not behaviour changes:

- `tests/unit/domain/validate.test.ts` (line ~93) uses `kind: 'solids'` as the
  example of an unknown kind. Use a kind that stays unknown in Phase 1
  (e.g. `'pump'`).
- Integration tests that seed records with a literal `schemaVersion: 1`
  (`feed.spec.ts`, `hardening.spec.ts`, `pwa-shell.spec.ts`, `sleep.spec.ts`)
  must write the current version, or the seeded records fail validation for
  the wrong reason. `tests/unit/domain/text-24.test.ts` seeds places with
  `schemaVersion: 1`; check that those tests still fail for the reason they
  name.
- `tests/unit/ui/home-vm.test.ts` expects the quick list
  `['feed', 'sleep', 'diaper']`; it becomes `['feed', 'sleep', 'diaper', 'solids']`.
- `tests/unit/db/migrations.test.ts` already runs from version 1 to
  `SCHEMA_VERSION`, so it now exercises v1 → v2 for real (N-07.6).
- The boot-error test (N-04.6, `classifyBootError`) gains one case: Dexie's
  upgrade error maps to `db-upgrade-failed`; an unknown error still maps to
  `unknown`.
- Traceability: F-01 rows that say "no solids" stay valid (solids are not a
  feed method).

---

## 15. Later (not Phase 1)

- S-17 foods list (Phase 4): per `foodKey`, times tried, average liking
  (rated entries only), amount eaten (scale and volume reported separately),
  reactions, with foods that had any reaction other than `none` flagged.
- S-02, S-04 (Phase 4): feeds are breast and bottle only; whether the 24-hour
  pattern also marks solids is a Phase 4 design choice.
- A Home "last solids" card, if the PO asks (§7.1).
- Renaming or merging food spellings, if the chips show too many variants.
- Phase 2: server validation of solids `details` (§9).
- Before any non-identity migration: a raw IndexedDB dump on the
  `db-upgrade-failed` screen (§10).

---

## 16. Questions for the PO

Each has a proposed answer, and this design already follows it.

| # | Requirement | Question | Proposed answer (applied) |
| --- | --- | --- | --- |
| Q1 | F-01, F-05, S-13, S-02 | F-01 lists solids as a feed type. Should solids count as a "feed" for "time since last feed", today's feed count and, in Phase 4, feeds per day and the interval between feeds? | **No.** A feed is a breast or bottle feed; a few spoons of puree should not reset "last fed". Solids show on the timeline under the Feeds filter and get their own stats (S-17). No solids card on Home in Phase 1 (can be added later). |
| Q2 | F-18 | Which solids fields are required? F-18 marks only "mixed with" as optional. | **Food, liking and amount are required on the form; reaction is always set (default None); mixed with is optional.** The stored data still allows "not recorded" for liking and amount, so making them optional later is a form change only. If the baby refused the food: liking 1 ("Refused it") and amount 1 ("A taste"), with a comment if needed. |
| Q3 | F-18 | "Amount ... as volume (oz) or a 1–5 scale, whichever is entered": can one entry have both? | **No, one or the other.** The form has one toggle; the type showing at Save is the one saved. |
| Q4 | F-18 | What do reaction S, M and L stand for? | **Small, Medium, Large** (how strong the reaction was). The app shows the letters, stores `s`/`m`/`l`, and shows no advice with any reaction. Spoken labels can change without touching stored data. |
| Q5 | N-03 | Solids need a food, a liking and an amount, so they cannot be logged in 2 taps. | **Accept a form with Save:** Home → Solids → recent food → liking → amount → Save = 5 taps (more when typing a new food). Solids are logged in the daytime, not at 3 a.m.; this matches the accepted 3 taps for a new bottle amount (decision 99). |
| Q6 | F-18 | Mixed with "Other": record what it was? | **No extra field;** use the comment. |
| Q7 | F-01, F-06 | Record an end time for a solids meal? | **No,** one time only, as for bottles (ADR 0023). An end can be allowed later; existing records would not need to change. |

---

## 17. Save and add another food [F-18, F-06, F-16, F-19, N-01, N-02, N-03, N-09] (#323)

Status: approved by the PO, 2026-12-31 (decisions 462 and 463). A meal with two foods is two entries. No change to stored data, schema,
sync, export or routes. Drawing: `docs/wireframes/solids-another-food-dark.html`. Hand-over: ADR 0089.

```
new form ─"Save and add another food"─> checks as Save ─> entries.create ─> keep [entry] in memory
  ─> nav.finish(#/log/solids), replaces this form ─> a fresh form reads and clears it:
     time and place of the last entry, amount type of the last entry, everything else empty
```

### 17.1 Behaviour

| Case | Behaviour | Why |
| --- | --- | --- |
| Button [N-01] | Under Save, full width, plain `.btn` (60 px, not filled), 8 to 12 px apart. The words wrap at 320 px or large text | Save stays where the thumb knows it and stays the main one |
| New or Edit | New entries only | An edit corrects one record, often hours later |
| Time [F-06] | The saved entry's `start`, also when it was "Now", as a fixed time: "Today 12:10 PM · 1 min ago". "Now" is one tap | The PO asked for the same time; a meal stays together |
| Place [F-16, F-19] | The saved entry's place, "until I clear it" unticked | Same meal, same place |
| Amount type | That of the saved entry (`1–5` or `oz`/`ml`), passed to `initialSolidsState` as `last` | Existing rule; equal starts make `latestByKind` arbitrary |
| Not copied | Amount value, liking, reaction (None), mixed with, comment | Each is about one food; nothing is recorded unseen |
| Seen [F-18] | Top of page, title "Another food", line "Saved: Avocado" above Time. The line takes focus (`tabindex="-1"`, no keyboard) | It stays after the toast; VoiceOver reads it |
| Toast, Undo [N-09] | "Solids logged · Avocado · 12:10 PM" with Undo only, no Edit. The place-default note stays | Edit would leave the meal; Undo covers a slip |
| Undo on the next form | The entry is soft-deleted, "Undone." The line is read live by id and drops the food; with none left, no line and title "Solids". Time, place and typed values stay | The line never claims what is not stored |
| Third food, more | Same button. The line lists every food of the meal: "Saved: Avocado, Applesauce". Time and place follow the last one saved | A change on the second food carries on |
| Recent foods | The meal's foods (`foodKey`) are left out; up to 8 others. Typing one again is allowed | More of one food is that entry's amount; the first chip is never a repeat |
| Back, nav [N-03] | Untouched next form: not dirty, no question, Back goes Home. Changed: "Discard this entry?" drops only this food | The carried values are the form's initial values |
| Refused save | As Save today: messages, line above both buttons, nothing written or copied, both buttons enabled | One save path for both |
| Two quick taps | Both buttons disable during the write; later taps of the burst are ignored on the new controls (ADR 0050, existing) | One entry, nothing picked unseen |
| Left while saving | The save-wait box holds system Back; if the screen is gone, nothing is handed over | No late jump (#75) |
| App closed or reloaded | Saved foods are stored. The form opens plain: no line, "Now", default place | ADR 0089: an old meal's time never comes back |
| App only in background | The form is as left, with the meal's time shown ("· 4 h ago"). No timeout | Visible, one tap to "Now" |
| Midnight, zone change | Same UTC instant. The time line says "Yesterday"; `startZone` is the phone's zone at this save | D-10; existing time field |
| "Logged twice?" [D-12] | No question and no warning for one food twice on one phone. Two phones: asked per food (30 min, existing) | D-12 is about two phones; the line names what is saved |
| Home, Stats, Timeline | Each food is its own feed (PO). Rows with equal time are in the order entered | For the time between feeds see 17.5 item 5 |

### 17.2 Words

Button "Save and add another food" · title "Another food" · line "Saved: " then the names with ", " (each
in its own `<bdi>`). The toast, "Undone." and "Discard this entry?" are the existing words.

### 17.3 Files to change

- `src/ui/screens/log-solids.ts`: second button; `submit(another)` shared with Save; a module variable
  holds the meal's entries, set just before `nav.finish` and read and cleared at mount; title and line;
  one late-list query returns `{ done, names }`, with `done` = `entries.get(id)` filtered by
  `isUsableSolids`, and `names` = `recentFoods(8 + done.length)`.
- `src/ui/view/solids-vm.ts`: the words; `nextFoodForm(last: SolidsEntry): FormState` (time
  `{ mode: 'at', at: last.start, via: 'picker' }`, its place, empty comment);
  `otherFoods(names, done, max): string[]`.
- `src/repo/entries.ts`: `recentFoods` puts equal starts in `createdAt` order, newest first. Meals now
  make equal starts common, and their order is otherwise by random id.
- `src/ui/styles/components.css`: five 60 px rating buttons need 332 px, so at 320 px the solids form scrolled
  sideways before this feature (F-18.47 found it). Under 364 px the two solids rows use 12 px of the page margin on
  each side, with 3 px gaps; the buttons stay 60 px.
- `docs/wireframes.md` (Solids entry), `docs/traceability.md`. No router, schema or dependency.

Existing tests that find "Save" by name need `exact: true`.

### 17.4 Tests

| ID | Level | Behaviour |
| --- | --- | --- |
| F-18.45 | V | `nextFoodForm` gives the fixed time and place and an empty comment; `otherFoods` leaves out by `foodKey`, at most 8 |
| F-18.46 (F-06) | V | `recentFoods` with equal starts: the later `createdAt` first |
| F-18.47 (N-01, N-02) | P | Button on new, not on Edit; under Save; ≥ 60 px; no sideways scroll at 320 px with large text; dark |
| F-18.48 (F-06, F-16, F-19) | P | After "Now", both foods store one `start`; place carried, also a just-typed one; the rest empty; amount type kept; a third food |
| F-18.49 | P | Title, line, focus on the line; the meal's foods are not chips |
| F-18.50 (N-03) | P | Back on an untouched next form asks nothing; typed text asks, Discard keeps the first |
| F-18.51 (N-09) | P | Toast has Undo and no Edit; Undo deletes the first, the line and title follow, typed values stay |
| F-18.52 | P | Refused and failed save: nothing written, form stays, both buttons work |
| F-18.53 | P | Two quick taps: one entry, nothing selected on the next form |
| F-18.54 | P | Midnight and a zone change before the second Save; a reload opens a plain form |
| F-18.55 | M | iPhone: two foods one-handed, with VoiceOver once |

### 17.5 Approved by the PO (2026-12-31)

1. The words (17.2) and the drawing.
2. The second food gets the first one's time and place, nothing else. A closed app forgets the meal.
3. New words for F-18, to add at the end (now in `requirements.md`): "Each food is its own entry. A new entry
   can also be saved with 'Save and add another food', which opens the next food with the time and place
   of the one just saved, in place of the defaults of F-06, F-16 and F-19."
4. The meal's foods leave the recent-food chips; the toast on this path has no Edit.
5. S-02: in the average time between feeds, a pair of two solids with the very same start is skipped
   (decision 463, ADR 0085 amendment 1). Counts are unchanged. Feeds at 8, 11 and 2 average 3 h apart,
   also with two foods at 11.
6. Longest stretch says "nothing logged" only when no entry starts on the day and Sleep per day has no sleep for it;
   every other day without an ended sleep says "no sleep ended", today "no sleep ended yet" (decision 464).
