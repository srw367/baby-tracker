# Design: export and import, JSON and CSV (Phase 1, issue #12)

- Date: 2026-12-10
- Status: proposed (ADR 0027 proposed). Revised 2026-12-10 after the #12
  security design review (FAIL on 2 × Sev 2, rest Sev 3; PM decision 143):
  clock-independent time bounds (§5.5), imported `rev` always `null` (§5.7,
  §6), deletion warning and second confirmation (§8.2), running-entry and
  damaged-tombstone rules (§6), rebuild at every level (§5.4), checker never
  throws (§5.2), storage budget (§5.3), transaction error rules (§5.7), CSV
  without tombstones, `rev` or `schema_version` and with more neutralised
  characters (§3), fixture guard (§14), iOS wording (§7, §8).
  Amended 2026-12-23 for #85 (ADR 0055): the JSON backup is shared
  as `.txt` except on Apple devices; Android wording; Import accepts `.txt`
  (§4, §7, §7.1, §8, §13, §14.1).
- Issue: #12. Requirements: D-09 (main), N-07, N-10. Also touches D-04,
  D-05, D-07, D-10, D-11, F-09, F-13, N-01, N-02, N-09, P-01, P-09.
- Builds on: `data-model-and-storage.md` §2 (shapes), §5.1 (validation),
  §6 (repository), §7 (versions; §7.1 import rules, §7.3.1 version guard,
  §7.3.2 backup gate); `solids.md` §8 (solids in exports), §10.1 (backup
  gate), §13 (D-09.6 to D-09.8); `pwa-shell.md` (CSP, routing); ADR 0010
  (one schema version), ADR 0014 (updates apply at cold start), ADR 0018
  (CSP, `connect-src 'none'`), ADR 0024 (solids, version 2).
- Agreements this design carries (issue #12, security reviews of the data
  model, #5, #33 and #12; decisions 32, 79, 94, 122, 143): rebuild through
  the repository's rules, never raw writes; per-record `schemaVersion`; newer
  data refused before anything is read; a dry run with a summary and nothing
  written; all or nothing in one transaction; CSV formula neutralising;
  damaged records listed as "Can't be read" with text nodes and `<bdi>` only;
  a merge rule consistent with D-04 and D-05 (never clocks); no network; size
  limits.
- Out of scope: CSV import (not required by D-09, §3.4); the Phase 2 server
  import and any use of `rev` (§9); the units setting (#9); undo (#11, only a
  hook here, §5.7).

Requirement IDs appear in brackets on each design element.

---

## 1. Decisions at a glance

| # | Choice | Where | Requirements |
| --- | --- | --- | --- |
| 1 | JSON is the backup and round-trip format: one file, compact JSON, the §7.1 envelope with one `schemaVersion` (ADR 0010) plus `schemaVersion` on every record | §2, ADR 0027 | D-09, N-07 |
| 2 | Export writes every readable record rebuilt in canonical field order, including tombstones and running timers. Records the phone cannot read (including impossible times) go into a separate `unreadable` list in the same file, never into `entries`; the export never fails because of one bad record | §2.3, §4 | D-09, D-05, N-07 |
| 3 | Import is two steps: a **check** (dry run: parse, version gate, migrate, rebuild, validate, plan the merge; nothing written) that shows a summary, then **Import**, which re-plans inside one Dexie transaction and writes all or nothing. Deletions need a second confirmation | §5, §8.2 | D-09, N-07, D-05 |
| 4 | Merge rule for an id that already exists: a tombstone wins (D-05); untouched seed records (Home, home zone) and unreadable local records take the file's copy; otherwise **this phone's copy is kept**. Clocks and `rev` are never used to decide; a file's `rev` is never taken: a new record gets `rev = null`, and a valid record the phone already has keeps the phone's `rev` (#230, §5.7) | §6, ADR 0027 | D-04, D-05, D-09 |
| 5 | Any import that would change an entry running on this phone, or start a second timer of one kind from one device, is refused ("Stop the timer first"). Another device's runs beside it (ADR 0075) | §6 | F-04, D-09 |
| 6 | Times have a fixed upper bound `LATEST_TIME_MS` (2100-01-01) in every validation mode; an import with a time more than one day after the phone's `now()` is refused | §5.5, §5.6 | D-10, D-09 |
| 7 | CSV is export only: one file, one row per **live** entry (tombstones are only in the JSON), home-zone and UTC times, stored codes and amounts as entered; every cell quoted and formula-neutralised | §3, ADR 0027 | D-09, D-10, D-11, P-09 |
| 8 | Saving on iOS: two taps (Export prepares the file, Save opens the share sheet with `navigator.share({ files })`); there is no download fallback (decision 248, ADR 0040). The screen tells the parent to choose Save to Files, On My iPhone. Except on Apple devices the same JSON is shared as `.txt`, with its own wording | §7, §7.1, ADR 0027, ADR 0055 | D-09, P-09 |
| 9 | Limits: an import file of at most 25 MiB, caps on records in the file and on the phone after the merge (entries, places, settings), and a storage estimate check against N-10's 100 MB before writing | §5.3 | N-10 |
| 10 | No text from an invalid or unread part of a file reaches the page, the console or an error message: problems are table, record number, known kind, field and code. Only validated values the import will write are shown (counts, dates, a pattern-checked app version, the new home zone or Home name), as text in `<bdi>` | §8, §10 | P-09 |

---

## 2. JSON format [D-09, N-07, D-05, D-10]

### 2.1 Envelope

The envelope of data-model §7.1, with one addition (`unreadable`):

```ts
// src/io/envelope.ts
export const EXPORT_FORMAT = 'baby-tracker-export';

export interface ExportFile {
  format: 'baby-tracker-export';
  schemaVersion: number;       // SCHEMA_VERSION of the app that wrote the file [N-07, ADR 0010]
  exportedAt: UtcMs;           // deps.now() at export
  exportedBy: Uuid;            // deviceMeta.deviceId of the exporting phone [D-03]
  appVersion: string;          // __APP_VERSION__ (package.json version)
  entries: Entry[];            // every readable entry: live, tombstones (deleted = 1), running [D-05]
  places: PlaceExport[];       // every readable place, including removed ones (deleted = 1)
  sharedSettings: SettingExport[];
  unreadable?: UnreadableRecord[];   // only present when the phone holds records it cannot read (§2.3)
}
type PlaceExport   = Omit<PlaceRecord, 'dirty' | 'localSeq'>;
type SettingExport = Omit<SharedSettingRecord, 'dirty' | 'localSeq'>;   // { key, value, schemaVersion, updatedAt, rev }

interface UnreadableRecord {
  table: 'entries' | 'places' | 'sharedSettings';
  record: unknown;             // JSON-safe copy of the stored record without dirty/localSeq (§2.3)
}
```

Rules:

- Not in the file: `dirty`, `localSeq` (ADR 0009) and the whole `deviceMeta`
  table (`deviceId`, `units`, `persisted`, `ratingSkipped`, `lastExportAt`).
  Those belong to one phone; a restore keeps the new phone's own values.
- Each record is rebuilt from the fixed field list of its table
  (data-model §2.2, §2.5) in that canonical order, so stray stored keys are
  not exported and two exports of the same data are byte-equal apart from
  `exportedAt`.
- `rev` is exported as stored (always `null` in Phase 1). An importer never
  keeps it (§5.7).
- Order: `entries` by `start`, then `id`; `places` with `home` first, then
  by `id`; `sharedSettings` by `key`.
- Serialised with `JSON.stringify(file)` (compact, no indentation). Two years
  (~15,000 entries, S-08) is about 7 MB; indentation would triple it.
- Times stay as stored: UTC epoch ms plus the IANA zone of each endpoint
  [D-10]. The home zone is the `homeZone` shared setting in the file.
- The envelope has no separate format version: a change to the envelope is
  a schema change and bumps `SCHEMA_VERSION` (ADR 0010, decision 9).
  Importers ignore envelope keys they do not know; record keys they do not
  know are dropped (decision 32).

Example (shortened; synthetic, as `tests/fixtures/exports/v1-sample.json`):

```json
{"format":"baby-tracker-export","schemaVersion":1,"exportedAt":1800082800000,
 "exportedBy":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","appVersion":"0.4.0",
 "entries":[{"id":"00000001-0000-4000-8000-000000000003","kind":"sleep","schemaVersion":1,
   "createdBy":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","createdAt":1800068400000,
   "updatedAt":1800075600000,"rev":null,"deleted":1,"start":1800068400000,
   "startZone":"America/New_York","end":1800072000000,"endZone":"America/New_York",
   "running":0,"location":{"placeId":"home","name":"Home"},"comment":"",
   "details":{"type":"nap","rating":null,"settleMinutes":null}}],
 "places":[...],"sharedSettings":[{"key":"homeZone","value":"America/Chicago",
   "schemaVersion":1,"updatedAt":1798934400000,"rev":null}]}
```

### 2.2 What "readable" means

A stored record is readable when, after removing `dirty`/`localSeq` and
rebuilding it (§5.4):

1. it passes its validator in `'import'` mode — `validateEntry`,
   `validatePlace` or `validateSharedSetting` (§5.5). Import mode skips only
   the "not in the future" check against `now`; the fixed bounds
   `EARLIEST_TIME_MS` and `LATEST_TIME_MS` apply in every mode; and
2. none of its times (`start`, `end`, segment `start`/`end`, `createdAt`,
   `updatedAt`) is later than `exportedAt + IMPORT_FUTURE_MAX_MS` (1 day),
   so the file never holds a record that the importer's plan-time check
   (§5.6) would refuse.

### 2.3 Unreadable stored records (quarantine)

A record that is not readable (a bug, a tampered store, a record kept
byte-equal by the v2 upgrade, data-model §7.3.3, or a time such as
`start = 8.7e15` that `Date` and `Intl` cannot handle) is not dropped and does
not stop the export:

- It goes into `unreadable` as `{ table, record }`, where `record` is
  `toJsonSafe(stored minus dirty/localSeq)`:
  - plain objects and arrays are copied (own enumerable properties only; at
    most depth 16; at most 200 keys per object and 1,000 items per array;
    beyond that the value becomes the string `"[truncated]"`);
  - strings, booleans and `null` are copied; numbers are copied when finite,
    else `null`;
  - a `Date` becomes its epoch ms (`null` when invalid); any other value
    IndexedDB can hold (`BigInt`, `Map`, `Set`, `Blob`, `ArrayBuffer`, typed
    arrays) becomes `"[unsupported]"`; a cycle becomes `"[cycle]"`;
  - it never throws.
- `unreadable` records are never imported (§5.2 step 8): they are kept in the
  file so a later app version or a person can recover them.
- The export screen says how many there were ("2 records couldn't be read.
  They are in the file as they are, but they can't be imported.").

This is also the shape a later raw dump on the `db-upgrade-failed` screen can
reuse (data-model §7.3.3, "Later").

---

## 3. CSV format (export only) [D-09, D-10, D-11, F-13, P-09]

### 3.1 File

- One file, one row per **live** entry (`deleted = 0`), including running
  timers (`running = true`, end columns empty). Rows sorted like the JSON
  (`start`, then `id`).
- Not in the CSV (PM default on privacy grounds, decision 143; PO question
  §12 Q2): tombstones (deleted entries stay only in the JSON backup, which
  keeps them for D-05), places and shared settings (each entry carries its
  location name snapshot; the full set is in the JSON), unreadable records.
  The ready state says "Deleted entries are only in the JSON backup." and
  counts unreadable records.
- `buildCsv` uses the same readable/unreadable split as the JSON export
  (§2.2), so a time that `Date`/`Intl` cannot format never reaches the
  formatter. As a second guard every row is formatted inside its own
  `try`; a row that still fails is left out and counted as unreadable.
  `buildCsv` never throws.
- UTF-8 with a byte-order mark (so Excel reads non-ASCII names correctly;
  Numbers and LibreOffice accept it), CRLF line ends (RFC 4180), a header row.
- Every cell is quoted (`"`), inner quotes doubled. Line breaks inside a
  comment stay inside the quotes.
- Values are the stored codes, not display text (`breast_milk`, `nap`, `s`),
  so the file does not depend on wording changes.
- Numbers: plain JavaScript `String(n)` with `.` as the decimal point; minute
  values rounded to 2 decimals with no trailing zeros (`120`, `7.5`,
  `12.33`).

### 3.2 Columns (in this order)

| # | Column | Value | Kinds |
| --- | --- | --- | --- |
| 1 | `id` | entry UUID | all |
| 2 | `kind` | `diaper`, `feed`, `sleep`, `solids` | all |
| 3 | `subtype` | diaper `type`; feed `method` (`breast`, `bottle`); sleep `type` (`nap`, `night`); empty for solids | all |
| 4 | `running` | `true` / `false` [F-04] | all |
| 5 | `day_home` | `YYYY-MM-DD`, home day of `start` (`dayKeyOf`) [D-11] | all |
| 6 | `start_home` | `YYYY-MM-DD HH:mm` (24 h) in the home zone [D-11] | all |
| 7 | `end_home` | same for `end`; empty when no end | all |
| 8 | `home_zone` | the home zone used for columns 5–7 (e.g. `America/New_York`) | all |
| 9 | `start_utc` | ISO 8601 UTC with ms, e.g. `2027-01-15T02:00:00.000Z` [D-10] | all |
| 10 | `start_zone` | `startZone` | all |
| 11 | `start_local` | `YYYY-MM-DD HH:mm` in `startZone` (the phone's local time) [D-11] | all |
| 12 | `end_utc` | as 9, empty when no end | all |
| 13 | `end_zone` | `endZone`, empty when no end | all |
| 14 | `end_local` | as 11 in `endZone`, empty when no end | all |
| 15 | `duration_min` | `(end − start) / 60000` from UTC [D-10]; empty for points, running entries and bottles without end | sleep, breast feed |
| 16 | `location_name` | `location.name` (user text) | all |
| 17 | `location_place_id` | `home`, a UUID, or empty for a typed place | all |
| 18 | `comment` | user text, line breaks kept | all |
| 19 | `milk` | `breast_milk`, `formula` | bottle |
| 20 | `amount_value` | as entered | bottle, solids |
| 21 | `amount_unit` | `oz`, `ml`, `scale` (solids only) — as entered, never converted [F-13, ADR 0008] | bottle, solids |
| 22 | `left_min` | `sideMs(left) / 60000`; empty while running | breast feed |
| 23 | `right_min` | same for right | breast feed |
| 24 | `feeding_min` | `feedingMs / 60000` (gaps excluded); empty while running | breast feed |
| 25 | `segments` | each segment as `side startUtc startZone endUtc endZone`, segments joined by `; `; an open end is `-` (e.g. `left 2027-01-15T02:00:00.000Z America/New_York 2027-01-15T02:10:00.000Z America/Chicago; right 2027-01-15T02:10:00.000Z America/Chicago - -`) | breast feed |
| 26 | `rating` | 1–5 or empty [F-15] | sleep |
| 27 | `settle_min` | whole minutes or empty [F-17] | sleep |
| 28 | `food` | food name (user text) [F-18] | solids |
| 29 | `liking` | 1–5 or empty | solids |
| 30 | `reaction` | `none`, `s`, `m`, `l` | solids |
| 31 | `mixed_with` | `nothing`, `formula`, `breast_milk`, `other` or empty | solids |
| 32 | `created_by` | device UUID [F-09] | all |
| 33 | `created_by_name` | the `parentName:<createdBy>` setting when set and valid, else empty (user text) [F-09] | all |
| 34 | `created_at_utc` | ISO UTC | all |
| 35 | `updated_at_utc` | ISO UTC | all |

Version 3 appended the medicine and temperature columns (36–42, ADR 0037). Version 4
appends four more (outings-and-growth.md §7.3):

| # | Column | Value | Kinds |
| --- | --- | --- | --- |
| 43 | `weight_value` | as entered; pounds are decimal | growth |
| 44 | `weight_unit` | `lb`, `kg` | growth |
| 45 | `height_value` | as entered | growth |
| 46 | `height_unit` | `in`, `cm` | growth |

An outing uses `subtype` (`outing`, `walk`) and `duration_min` (empty while running).
The `baby` setting is in the JSON only.

No `deleted`, `rev` or `schema_version` column (decision 143): the CSV holds
live entries only, and `rev`/`schemaVersion` are sync and storage internals
that belong in the JSON.

Columns 28–31 (solids) and the `scale` unit exist from the first #12 release
(version 1); they stay empty until #33 ships solids. This keeps the header
stable across the v1 → v2 step and matches `solids.md` §8.2 and D-09.8.

IANA zone names never contain spaces or `;`, so the `segments` cell can be
split without ambiguity. (If the engine's `isValidZone` accepts an offset
zone such as `+01:00`, it still has no space; see §3.3 for its first
character.)

### 3.3 Formula neutralising and quoting [P-09, decision 79]

`csvCell(value: string): string`:

1. If the value's first character is one of these, prefix it with `'`
   (U+0027):
   - `=`, `+`, `-`, `@`, TAB (U+0009), LF (U+000A), CR (U+000D);
   - full-width `＝` (U+FF1D), `＋` (U+FF0B), `－` (U+FF0D), `＠` (U+FF20);
   - small `﹦` (U+FE66), `﹢` (U+FE62), `﹣` (U+FE63).
2. Double every `"`; wrap the result in `"`.

The rule is applied to **every cell**, not a list of user-text columns, so a
future column cannot miss it. Most app-made values start with a letter or
digit (UUIDs, ISO dates, IANA zones, non-negative numbers). One exception is
possible: some engines' `Intl.DateTimeFormat` accept offset zones such as
`+01:00` or `-05:00`, so `isValidZone` (data-model §3.2) might let one into
`start_zone`/`end_zone`; because every cell is checked, such a cell is
neutralised too (`'+01:00`). In practice only user text (`location_name`,
`comment`, `food`, `created_by_name`) changes. The CSV is a reading copy; a
visible apostrophe is accepted for safety.

### 3.4 CSV import: not in scope

D-09 reads "Export all data to CSV/JSON; import a JSON export". CSV import is
not required and is not built. JSON is the only import format. (ADR 0027.)

---

## 4. Export flow [D-09, D-07, P-09]

### 4.1 Steps (JSON; CSV is the same with `buildCsv`)

```
Settings › Data: tap "Export backup (JSON)"
  1. state = preparing ("Preparing the file…")
  2. backupRepo.readSnapshot()
       one read-only Dexie transaction over entries, places, sharedSettings
       → raw arrays (a consistent snapshot even if a timer writes meanwhile)
  3. buildExport(snapshot, { now, deviceId, appVersion })                  (pure, never throws)
       per record: drop dirty/localSeq → rebuild (§5.4) → readable? (§2.2)
         yes → entries / places / sharedSettings (canonical order)
         no  → unreadable[] (toJsonSafe of the stored record)
       sort; counts { entries by kind, deleted, running, places, settings, unreadable }
  4. text = JSON.stringify(file)
  5. self-check: checkImportText(text, { limits: 'none' }) must return ok and its
     counts must equal step 3's (catches a serialising bug before the parent relies
     on the file); otherwise → state = failed ("Couldn't make the file. Nothing was saved.")
  6. blob = new Blob([text], { type }); name = exportFileName(now, homeZone, ext)
       platform 'apple' → 'application/json', 'json'; 'other' → 'text/plain', 'txt' (§7.1)
  7. state = ready: file name, size, counts, unreadable warning, hint; buttons [Save file] [Cancel]
Tap "Save file"  (a fresh user gesture, so iOS allows the share sheet)
  8. saveFile(blob, name)  (§7)
       'shared'     → deviceMeta.lastExportAt = now (JSON only); state = saved
       'cancelled'  → state = ready ("Not saved.")
       'unavailable' → state = ready ("Local file sharing is unavailable on this device. Nothing was saved.")
       { failed }   → state = ready ("Couldn't open the share sheet (<code>).";
                      'cannot-share-file-type' reads as unavailable, with the code)
```

- Nothing is written to entries, places or settings by an export.
  `deviceMeta.lastExportAt` (device-local, not exported, not synced) is the
  only write, and only after a JSON save that was not cancelled. The app
  cannot know whether the file really reached a safe place, so Settings says
  "Last exported: Dec 10, 9:30 AM" (or "Not exported yet"), not "backup", and
  the saved state suggests "Check the file with Import a backup." [vv-plan
  risk "iOS clears web app storage": Phase 1 regular manual export]. The same
  holds on Android, where a resolved share means only that an app took the
  file: "Last exported" stays true, and the text after sharing does not say
  "Saved" (§7.1) [D-07].
- Time: reading, building and stringifying 15,000 entries is well under 2 s
  on an iPhone 15; the screen shows "Preparing…" and yields a frame first.
- The export never fails because of data: unreadable records are
  quarantined. It fails only on a storage read error or the self-check.
- Export has no size limit. If the file is over an import cap (§5.3; only
  possible far beyond N-10's budget) the ready state adds "This file is
  larger than this app can import."

### 4.2 File names

`exportFileName(now, homeZone, ext)` → `baby-tracker-YYYY-MM-DD-HHmm.json`,
`.txt` (the JSON backup except on Apple devices, §7.1) or `.csv`, the local time
in the home zone (e.g. `baby-tracker-2026-12-10-0930.json`). No names, no device
id, nothing personal. All three patterns are in `.gitignore`,
and `*baby-tracker-[0-9]*` catches renamed copies ("Copy of …", no ending,
`.txt.zip`); see §14 for the fixture exception.

---

## 5. Import flow [D-09, N-07, D-05, N-10]

### 5.1 Overview

```
#/settings/import
  [Choose file] ── File ──▶ readPickedFile(file)            ui/files.ts
                              size 0 / > IMPORT_MAX_BYTES → refused (not read)
                              file.text()
                 ── text ──▶ checkImportText(text)          io/import-check.ts (pure, never throws)
                              envelope gate → per record: version, migrate, rebuild, validate
                              duplicates, running timers in the file
                              → CheckedFile | Refusal
                 ── CheckedFile ──▶ backupRepo.planImport(checked)     repo/backup.ts
                              read-only transaction: bulkGet the file's ids/keys, running entries, counts
                              planMerge(checked, locals, now)  io/merge.ts (pure, never throws)
                              → ImportPlan (summary + outcomes) | Refusal
                 ── summary shown; nothing written (the dry run) ──
  [Import …] (+ second confirmation when anything is deleted, §8.2)
             ──▶ backupRepo.applyImport(checked, plan, fileSize)
                              1. storage estimate vs N-10 budget (outside any transaction)
                              2. ONE rw transaction over entries, places, sharedSettings:
                                   bulkGet again → planMerge again → outcomes must equal plan's,
                                   else throw ImportChangedError (aborts)
                                   re-validate each record to write; bulkAdd inserts; bulkPut replacements
                              3. outside the transaction: map any error to a Refusal
                              commit → done | error → nothing written
```

Steps 1 to 9 of §5.2 plus the plan, with no write, are the dry run of
data-model §7.1. The backup gate (`solids.md` §10.1) is: the saved file,
picked from On My iPhone, passes the dry run.

A backup of the test build (#216, ADR 0062) is refused by its name before the
file is read: in the release, a name starting with `TEST-`, in any case, gives
"This file is from the test copy of the app." under "This file can't be
imported." `isForeignTestFile` (`io/file-names.ts`) asks what this build names
its own backups, so the test build takes them. A renamed file is not
recognised.

### 5.2 Check: envelope and records (pure, `checkImportText`)

```ts
// src/io/import-check.ts
export function checkImportText(text: string, opts?: { limits?: ImportLimits | 'none' }): CheckResult;

type CheckResult =
  | { ok: true; checked: CheckedFile }
  | { ok: false; refusal: Refusal };

interface CheckedFile {                     // branded: only checkImportText makes one
  readonly brand: unique symbol;
  meta: { schemaVersion: number; exportedAt: UtcMs | null; exportedBy: Uuid | null; appVersion: string | null };
  entries: Entry[];                         // migrated to SCHEMA_VERSION, rebuilt, valid
  places: PlaceExport[];
  sharedSettings: SettingExport[];
  unreadableInFile: number;                 // length of the file's `unreadable` list
}

interface Refusal {
  reason: RefusalReason;
  problems: RecordProblem[];                // first PROBLEMS_SHOWN_MAX (50)
  problemCount: number;                     // all of them
}
type RefusalReason =
  | 'empty' | 'too-big' | 'not-json' | 'not-export' | 'newer' | 'bad-version'
  | 'bad-envelope' | 'too-many-records' | 'bad-records' | 'future-time'
  | 'running-conflict' | 'storage-limit' | 'over-budget' | 'changed' | 'write-failed';

interface RecordProblem {                   // app values only; never text from the file
  table: 'entries' | 'places' | 'sharedSettings';
  index: number;                            // position in the file's array, 0-based
  kind: EntryKind | null;                   // only when the record's kind is a known kind
  field: string;                            // one of the validators' fixed field paths ('end',
                                            // 'details.segments', 'key', …); never built from file keys
  code: string;                             // an app issue code ('not-integer', 'duplicate', …)
}
```

**Never throws.** The whole body runs inside one `try`; any unexpected
error (a `RangeError` from a deeply nested value, a bug) becomes `{ reason:
'bad-envelope' }` with an empty problem list, and its message is discarded
(never shown, logged or rethrown). The same holds for `planMerge`. Problems
are collected in a plain array; anything keyed by a file id or key (duplicate
detection, the locals, the outcomes) uses `Map`/`Set`, never a plain object.

Order (each step stops at the first file-level problem):

1. (UI, before reading) `file.size === 0` → `empty`; `file.size >
   IMPORT_MAX_BYTES` → `too-big`. The file is not read. The picked file's
   name is never shown or logged.
2. Strip one leading U+FEFF. `JSON.parse` (no reviver) inside `try`; any
   throw, including a stack overflow on deep nesting → `not-json`. The
   parser's message is discarded (WebKit's message can quote the file).
3. The top level must be a plain object with own `format ===
   EXPORT_FORMAT`, else `not-export`.
4. **Version gate, before any record is read** [N-07]: own `schemaVersion`
   a whole number greater than `SCHEMA_VERSION` → `newer` ("made by a newer
   version of this app; update the app first"). Not a whole number ≥ 1 →
   `bad-version`.
5. Own `entries`, `places`, `sharedSettings` must be arrays; `unreadable`
   absent or an array → else `bad-envelope`. Lengths above the §5.3 file caps
   → `too-many-records`.
6. Envelope metadata is informational and never refuses a file; a value
   that does not fit becomes `null`: `exportedAt` (safe integer from
   `EARLIEST_TIME_MS` to `LATEST_TIME_MS`), `exportedBy` (UUID v4),
   `appVersion` (`/^[0-9A-Za-z.+-]{1,40}$/`). `planMerge` also nulls an
   `exportedAt` later than `now + IMPORT_FUTURE_MAX_MS`. The summary formats
   a date only from a non-null value, so a bad value cannot crash it.
7. Per record, for each table (all records are checked, so the list is
   complete):
   1. Not a plain object → `record/not-object`.
   2. Its own `schemaVersion` must be a whole number from 1 to the
      envelope's → else `schemaVersion/newer-record` or
      `schemaVersion/bad-version` (data-model §7.1 rule 3).
   3. `migrateRecord(record, table, record.schemaVersion)` — from the
      record's own version, not the envelope's. A throw →
      `record/migrate-failed`. Migration steps are total functions that read
      own properties only and never use `Object.assign` (data-model §7).
   4. Rebuild (§5.4). User text is not cleaned; omitted fields are not
      filled.
   5. Validate in `'import'` mode (§5.5). Each issue → a problem with the
      validator's `field` and `code`.
8. `unreadable` items are counted, never read further and never imported.
9. File-level record rules (problems, not new reasons), using `Set`s:
   - two entries with the same `id`, two places with the same `id`, two
     settings with the same `key` → `id/duplicate` (`key/duplicate`); a
     record whose id or key already failed validation (e.g. an entry id
     `"__proto__"`) is not counted again as a duplicate;
   - more than one non-deleted running entry of one kind **from one device** (`createdBy`) in the file →
     `running/duplicate-timer`. Timers of one kind from different devices are accepted: each phone may have started one
     while apart (ADR 0075).
10. Any problem → `{ reason: 'bad-records' }`. **The whole file is refused**;
    nothing is partly imported [D-09, data-model §7.1].

Because the gate runs before any record is touched, a v2 export opened by a
v1 app is refused cleanly at the version, not on its first solids record
(`solids.md` §8.1, ADR 0024).

### 5.3 Limits [N-10]

```ts
// src/io/limits.ts
export const IMPORT_MAX_BYTES      = 25 * 1024 * 1024;  // 25 MiB; 2 years ≈ 7 MB
export const IMPORT_MAX_ENTRIES    = 60_000;            // in the file; 4 × the 2-year estimate (S-08)
export const IMPORT_MAX_PLACES     = 1_000;
export const IMPORT_MAX_SETTINGS   = 6_000;             // all settings in a file (same-event.md §6.2)
export const IMPORT_MAX_UNREADABLE = 10_000;
export const TOTAL_ENTRIES_MAX     = 60_000;            // on the phone after the merge
export const TOTAL_PLACES_MAX      = 1_000;
export const TOTAL_SETTINGS_MAX    = 1_000;             // all settings except `pair:` records
export const PAIR_SETTINGS_MAX     = 5_000;             // `pair:` records on the phone, `null` ones included
export const STORAGE_BUDGET_BYTES  = 100 * 1000 * 1000; // N-10
export const IMPORT_FUTURE_MAX_MS  = 24 * 3_600_000;    // plan-time "not after now + 1 day" (§5.6)
export const PROBLEMS_SHOWN_MAX    = 50;
```

Checks:

- File size, before reading (§5.2 step 1).
- Record counts in the file (§5.2 step 5).
- Totals after the merge (§5.6): stored count + new records per table above
  `TOTAL_*_MAX` → `storage-limit`. `pair:` records are counted apart: beyond
  `PAIR_SETTINGS_MAX` the import skips them (`pair-limit`) and takes the rest of
  the file (same-event.md §6.3).
- Storage estimate, before the write transaction (§5.7 step 1):
  `usage + fileSize > STORAGE_BUDGET_BYTES` → `over-budget` ("This would
  use more storage than the app allows on the phone."). `usage` comes from
  `navigator.storage.estimate()` (injected as `deps.estimate` so tests can
  stub it). When the API is missing or throws, this check is skipped and the
  count caps still apply. The file size is a deliberately rough stand-in for
  the growth (IndexedDB stores about 2 × the JSON size per entry, data-model
  §4.4; the count caps cover that).

Why these numbers: data-model §4.4 budgets about 1 KB per stored entry, so
60,000 entries is about 60 MB, inside N-10's 100 MB with room for places,
settings and the app shell cache. Tests inject smaller limits.

### 5.4 Rebuild (shared with the repository) [decision 32, P-09]

The importer and the repository use one module of pure rebuild functions:

```ts
// src/domain/rebuild.ts (pure; new)
export function own(o: unknown, key: string): unknown;   // Object.hasOwn(o, key) ? o[key] : undefined; undefined for non-objects
export function rebuildEntry(raw: unknown): unknown;     // fixed field list of data-model §2.2, in order
export function rebuildPlace(raw: unknown): unknown;     // fixed field list of §2.5
export function rebuildSetting(raw: unknown): unknown;   // { key, value, schemaVersion, updatedAt, rev }
export function cleanDetails(kind: unknown, d: unknown): unknown;   // moved from repo/entries.ts and extended (below)
```

Rules for every rebuild function:

- **Own properties at every level.** Every field is read with `own()` —
  top level, `location`, `details`, each segment, `amount`, the
  `tempLocation` value — and written into a fresh object literal. Keys named
  `__proto__`, `constructor`, `prototype` or `hasOwnProperty` are never read
  from the file, so they cannot reach a prototype or the store, and an
  inherited property is never mistaken for data.
- A value that is not a plain object where one is expected (`details`,
  `location`, `amount`, a segment) is passed through as it is, so validation
  reports it; nothing is invented.
- **Arrays:** `Array.isArray(segments)` is checked before `map`; anything
  else is passed through for validation to reject (`details.segments/not-array`).
- Nothing is normalised: an un-normalised name, food or comment fails
  validation (`not-normalized`) instead of being changed silently
  (decision 94, `solids.md` §8.1).
- A missing field stays `undefined` and fails validation (no defaults: an
  omitted `reaction` is not filled with `none`, an omitted segment zone is
  not filled).

What changes in `cleanDetails` (it is **not** moved unchanged):

| Branch | Today (`repo/entries.ts`) | After the move (`domain/rebuild.ts`) |
| --- | --- | --- |
| diaper, sleep, bottle | `{ …per-kind keys }` read with plain property access | same keys, read with `own()`; `amount` rebuilt to `{ value, unit }` with `own()` |
| breast feed | returns `d` unchanged (the repository builds segments with `completeSegments` separately) | rebuilds `{ method: 'breast', segments }`: `Array.isArray` check, each segment rebuilt to exactly `{ side, start, startZone, end, endZone }` with `own()`; **no zone filling** |
| solids (#33) | `{ food, liking, reaction, amount, mixedWith }` | same, with `own()` |

Existing behaviour for app writes is preserved: the repository still runs
`completeSegments` (which fills omitted zones from the device or the stored
segment, data-model §6.2) **before** `cleanDetails` for a breast feed, so the
segments it passes are complete and the new breast branch returns an equal
object. For every input the repository accepts today the stored record is
the same; the only inputs that change are ones the UI never produces
(inherited properties, unknown keys inside breast details or segments, which
are now dropped). The existing repository suites must pass unchanged, and
D-09.29 pins it.

Setting values: `homeZone` → the value as is; `tempLocation` → `null` or
`{ placeId, name }` read with `own()`; `parentName:*` → the value as is.

### 5.5 Validators [D-09, D-10, F-09, F-16, F-19]

Changes in `src/domain/validate.ts` and `src/domain/limits.ts` (all modes
unless stated; data-model §5.1 updated):

- **Upper time bound.** New `LATEST_TIME_MS = Date.UTC(2100, 0, 1)`. Every
  stored time — entry `start`, `end`, each segment `start`/`end`,
  `createdAt`, `updatedAt`; place `createdAt`/`updatedAt`; setting
  `updatedAt` — must be a safe integer from `EARLIEST_TIME_MS` to
  `LATEST_TIME_MS` (`too-late`). This is clock-independent and applies in
  user and import mode. Why: `Date` only covers ±8.64e15 ms; a value such as
  `8.7e15` passes `Number.isSafeInteger` but makes `Intl.DateTimeFormat`
  throw `RangeError`, which would crash the summary, timeline or CSV.
- **`rev`.** `null` or `Number.isSafeInteger(rev) && rev > 0` (`bad-rev`) for
  entries, places and settings.
- **Entries:** `validateEntry(e, { now, mode: 'import' })` (data-model §5.1)
  with the two rules above.
- **Places:** `validatePlace` plus: the `home` place cannot be a tombstone
  (`deleted/home-permanent`); the repository never writes one.
- **Shared settings:** new `validateSharedSetting(s, ctx)`:

  | Field | Rule (code) |
  | --- | --- |
  | `key` | `homeZone`, `tempLocation`, or `parentName:` + a lowercase UUID v4 (`unknown-key`). Also `baby` (outings-and-growth.md §2.3), `medicineProduct:` + a UUID v4, and the four `pair:` keys (same-event.md §6.1) |
  | `value` (homeZone) | `isValidZone` (`bad-zone`) |
  | `value` (tempLocation) | `null`, or exactly `{ placeId, name }` that `parseTempLocation` accepts (`bad-value`) |
  | `value` (parentName) | a place-name-rule string: normalised, 1–80 chars, a visible character (`not-normalized`, `length`, `no-visible`) |
  | `value` (`pair:`) | `true` or `null` (`bad-value`) |
  | `schemaVersion` | equals `SCHEMA_VERSION` after migration (`mismatch`) |
  | `updatedAt` | safe integer from `EARLIEST_TIME_MS` to `LATEST_TIME_MS` |
  | `rev` | as above (`bad-rev`) |

  An unknown key is a problem, not a silent skip: this app only ever writes
  those keys, and a file at a version this app knows cannot hold others.
  Keys are compared with `===` against the fixed names and the `parentName:`
  pattern; they are never used as property names on a plain object.

- **Repository change (small):** `setParentName` today only trims. It must
  normalise like a place name (`normalizePlaceName`, visible character,
  1–80), so a name the app stores always passes the import rule. No UI
  writes parent names yet (F-09's display is #11).

### 5.6 Plan and summary (dry run, no writes)

```ts
// src/io/merge.ts (pure, never throws)
export function planMerge(checked: CheckedFile, locals: LocalSnapshot,
                          ctx: { now: UtcMs; deviceId: Uuid; limits?: ImportLimits }): PlanResult;

interface LocalSnapshot {             // read by backupRepo in one read-only transaction
  entries: Map<Uuid, unknown>;        // stored records with the file's ids (raw, incl. dirty/localSeq)
  places: Map<string, unknown>;
  sharedSettings: Map<string, unknown>;
  runningLocal: unknown[];            // stored entries with running = 1 (any id)
  counts: { entries: number; places: number; sharedSettings: number };
}
type Outcome = 'new' | 'updated' | 'unchanged' | 'skipped';
type Reason  = 'tombstone' | 'seed' | 'local-unreadable'              // why 'updated'
             | 'local-differs' | 'local-deleted' | 'temp-default';   // why 'skipped'

interface ImportPlan {
  outcomes: Array<{ table: Table; id: string; outcome: Outcome; reason?: Reason }>;  // file order
  summary: ImportSummary;
}
interface Counts { new: number; updated: number; unchanged: number; skipped: number }
interface ImportSummary {
  file: CheckedFile['meta'] & { fromThisPhone: boolean };     // exportedBy === deviceId
  entries: Record<EntryKind, Counts>;                          // only kinds this app knows
  places: Counts;
  settings: Counts;
  newDeleted: number;                    // tombstones among the new entries (kept deleted)
  willDelete: { entries: Record<EntryKind, number>; places: number; total: number };
                                         // live records on this phone that the file marks deleted
  settingChanges: SettingChange[];       // validated values only, shown in <bdi> (§8.3)
  deletedMedicine: Entry[];              // medicine entries among willDelete: this phone's values, newest first (#202)
  keptLocal: number;                     // skipped because this phone's copy differs
  unreadableInFile: number;
  changesExisting: boolean;              // any 'updated' outcome (deletion, seed, repair)
  nothingToDo: boolean;                  // every outcome is 'unchanged' or 'skipped'
}
type SettingChange =
  | { what: 'homeZone'; to: IanaZone }                   // seed replaced or new
  | { what: 'homeName'; to: string }                     // seeded Home renamed to the file's name
  | { what: 'tempLocation'; to: string | null }          // name of the new temporary default
  | { what: 'parentNames'; count: number }
  // added, or replaces an unreadable one; null when the file has none and an unreadable one is removed
  // (outings-and-growth.md 2.3)
  | { what: 'baby'; to: Baby | null }
  // `pair:` records that are new or repaired and `true`; last, and left out at 0 (same-event.md §6.4)
  | { what: 'pairAnswers'; count: number };
type PlanResult = { ok: true; plan: ImportPlan } | { ok: false; refusal: Refusal };
```

After the outcomes are known (§6), these checks can refuse the import:

1. **Future times**: any time in a record to be written (`start`, `end`,
   segment times, `createdAt`, `updatedAt`) later than `now +
   IMPORT_FUTURE_MAX_MS` → `future-time`, with one problem per record
   (`field` e.g. `start`, code `too-far-future`). One day allows for the
   other phone's clock being ahead (SYNC-06) and for zones; anything later is
   a broken or crafted file.
2. **Running timers** → `running-conflict` ("A timer is running. Stop it on
   this phone, then check the file again.") if:
   - an outcome `updated` would change a valid, non-deleted running entry on
     this phone (a file tombstone or any other change over a running timer); or
   - a timer the file brings (`new` or `updated`) would run beside another of the
     same kind **and the same `createdBy`**, on this phone or in the file (e.g.
     this phone runs sleep A and the file has a different running sleep B that
     this phone also started). One that another device started runs beside it,
     as after a sync (ADR 0075). The preview records which timers run beside the
     ones brought, so a timer started before the confirmation gives `changed`.
3. **Totals**: stored count + new records above `TOTAL_ENTRIES_MAX`,
   `TOTAL_PLACES_MAX` or `TOTAL_SETTINGS_MAX` (`pair:` records not counted) →
   `storage-limit` [N-10].

### 5.7 Apply (all or nothing)

`backupRepo.applyImport(checked, plan, fileSize)`:

1. **Budget** (before and outside any transaction, because awaiting a
   non-Dexie promise inside a Dexie transaction lets it commit early):
   `await deps.estimate()` → `over-budget` when `usage + fileSize >
   STORAGE_BUDGET_BYTES` (§5.3).
2. One `rw` transaction over `entries`, `places`, `sharedSettings`. Inside,
   only Dexie calls and pure code.
3. Read the locals again and run `planMerge` again. If any outcome differs
   from the dry run's (another tab logged an entry with one of the ids, a
   timer was started, a setting changed) or the plan now refuses → throw
   `ImportChangedError` (or the refusal) so the transaction aborts.
4. Re-validate every record about to be written (defence in depth: the
   repository never writes a record it has not validated).
5. `new` → `bulkAdd({ ...record, rev: null, dirty: 1, localSeq: 1 })`. `add`,
   not `put`, so an id that appeared meanwhile fails instead of overwriting.
6. `updated` → `bulkPut({ ...fileRecord, rev, dirty: 1, localSeq: next })`, where `rev` is
   the local record's if that record is valid, else `null` (#230)
   (an entry deleted by §6 row 5: this phone's record with `deleted: 1` in
   place of `fileRecord`),
   `next = local.localSeq + 1` when that is a safe integer, else 1; for the
   `local-unreadable` case with a raw own `deleted === 1`, also `deleted: 1`
   (§6 row 3).
7. `unchanged` and `skipped` → no write; the stored record, including
   `updatedAt`, `dirty` and `localSeq`, stays byte-equal.
8. Commit.

Transaction error rules:

- Inside the transaction callback nothing is caught: no `try/catch` around
  `bulkAdd`/`bulkPut` (catching a Dexie `BulkError` inside the scope would
  let the transaction commit the items that did succeed).
- Errors are mapped once, **outside** `db.transaction(...)`:
  `ImportChangedError` → `changed`; a plan refusal → that refusal; anything
  else (`ConstraintError`/`BulkError`, `QuotaExceededError` at commit,
  `AbortError`, `DatabaseClosedError` after a `versionchange` closed the
  database, data-model §4.3) → `write-failed`. Messages are discarded.
- In each of those cases IndexedDB rolls back the whole transaction: no
  record is written [D-09].

**A file's `rev` is never taken**: it can only be stale or crafted. A new
record is stored with `rev = null`. A record the phone already has, in a valid
row, keeps the phone's `rev` (#230), so a server can tell what this phone had
seen; a damaged row's `rev` is not trusted and becomes `null`. Imported records keep the file's `createdBy`,
`createdAt` and `updatedAt` (display only). `dirty = 1` on every written
record so Phase 2 pushes them (ADR 0009). `deviceMeta` is never written by an
import.

After a commit, `liveQuery` screens refresh by themselves (S-13). Undo: an
import is not undoable (N-09 covers single entry actions; the dry run, the
deletion confirmation and "Export this phone first" are the safeguards). When
#11 builds `undoLast`, a successful import must empty the undo slot (hook:
`entryRepo.forgetUndo()`), so an older undo token cannot write back over an
imported tombstone.

---

## 6. Merge rule for ids that already exist [D-04, D-05, D-09]

Phase 1 has no server, so `rev` cannot order copies (D-04), and D-04 forbids
phone clocks. The rule uses only facts that do not depend on a clock or on
`rev`.

Equality: the file record and the local record (both rebuilt, `dirty` and
`localSeq` removed, `rev` set to `null` on both sides) are compared as
canonical JSON of the synced fields.

| # | Local copy (same id or key) | File copy | Outcome | Why |
| --- | --- | --- | --- | --- |
| 1 | none | any (live or tombstone) | **new**: inserted as in the file (`rev null`) | nothing to resolve |
| 2 | equal | equal | **unchanged** | — |
| 3 | unreadable (fails validation) | valid | **updated** (`local-unreadable`) with the file's copy. If the raw local record has an own `deleted === 1`, the stored result keeps `deleted = 1`; if that result would be invalid (a `home` place) → **skipped** (`local-deleted`) | recovery from a good backup, without bringing back something that was deleted (D-05) |
| 4 | tombstone | live | **skipped** (`local-deleted`) | D-05: a delete does not reappear |
| 5 | live | tombstone | **updated** (`tombstone`). An entry: **this phone's record** is kept and marked `deleted: 1` (the phone's `rev` kept, `dirty 1`, `localSeq` + 1), so a correction made on this phone is not overwritten (#202); medicine entries are named (§8.2). A place: the file's tombstone replaces it. Exception: a place that is this phone's temporary default → **skipped** (`temp-default`), as `removePlace` refuses it (F-19) | D-05: deletes propagate, and lose no values |
| 6 | tombstone | tombstone, other fields differ | **unchanged** | deleted either way; keep local bytes |
| 7 | seed, untouched: place `home` or setting `homeZone` with `localSeq = 1` and `rev = null` | differs | **updated** (`seed`) | the value `openDb` seeded on a fresh phone is not a parent's choice; without this a restore keeps "Home"/Eastern instead of the backup's values (D-09 round trip) |
| 8 | anything else (differs) | differs | **skipped** (`local-differs`): this phone's copy is kept | no clock-free signal says the file is newer; the phone's copy is what the parents see and may hold edits made after the backup |

A `pair:` setting that the phone has and can read is compared by its value only: the same value is **unchanged** whatever
its `updatedAt`, another value is **skipped** (`local-differs`). A new one beyond `PAIR_SETTINGS_MAX` is **skipped**
(`pair-limit`) (same-event.md §6.3).

Rows are tried in order; the first match wins. Then §5.6's checks run: any
`updated` over a running entry on this phone refuses the whole import.

Typical cases:

- Restore onto a wiped or new phone: rows 1 and 7 → the phone ends up
  identical to the backup apart from `rev` (null anyway in Phase 1) and the
  local `dirty`/`localSeq` (vv-plan D-09: "Export JSON, wipe, import; data
  identical").
- Re-checking a fresh backup on the same phone (the backup gate): every
  record is row 2 → "Everything in this file is already on this phone."
- Importing an older backup after more logging: new entries since the backup
  are untouched; entries edited since are row 8 (kept); entries deleted since
  stay deleted (row 4); nothing is lost.
- Importing a newer file that deleted entries: row 5; the summary shows the
  deletions per kind, names the medicine entries, and asks twice (§8.2). The
  two phones' deleted copies may differ; row 6 leaves each as it is.

Places with a different id but the same name (ADR 0021 matching) are both
kept: entries link to places by id, and merging ids would rewrite entries.
The Settings list then shows the name twice; the parent can remove one.

---

## 7. Saving and picking files on the iPhone [D-09, P-09, P-01]

```ts
// src/ui/files.ts (DOM glue; no fetch, no URL literal)
export type SaveResult = 'shared' | 'unavailable' | 'cancelled' | { failed: string };
export async function saveFile(blob: Blob, name: string): Promise<SaveResult>;
export async function readPickedFile(file: File, maxBytes: number):
  Promise<{ ok: true; text: string; size: number } | { ok: false; reason: 'empty' | 'too-big' | 'read-failed' }>;
```

- `saveFile`: `const f = new File([blob], name, { type: blob.type })`. No
  `navigator.share`, or `canShare` missing or throwing → `unavailable`;
  `canShare` false → `{ failed: 'cannot-share-file-type' }`. Otherwise
  `navigator.share({ files: [f] })`: resolved → `shared`; `AbortError` →
  `cancelled`; other error → `{ failed: <error name> }` (a name or our own
  code only, never a message).
- `navigator.share` must run inside a user gesture; iOS rejects it when async
  work (reading the database) came first. Hence two taps: Export prepares,
  Save shares (§4.1).
- The share sheet is the iPhone's own UI; it sends nothing by itself. It
  also offers Mail, Messages, AirDrop and iCloud Drive; the app cannot hide
  them. The ready state says: "In the share sheet choose **Save to Files**,
  then **On My iPhone**. Don't choose iCloud Drive, Mail or Messages: they
  copy the file off this phone." [P-09; `solids.md` §10.1.]
- No download fallback on Apple devices (decision 248, ADR 0040): a browser
  download cannot confirm an on-device destination. When sharing is
  unavailable, refused or fails, the panel says so and no file leaves the app.
  Off Apple devices the file is downloaded and never shared (§7.1, ADR 0063).
- Picking: `<input type="file" accept=".json,.txt,application/json,text/plain">`
  on every phone (iOS shows the Files picker; On My iPhone is one of its
  locations). `readPickedFile`
  checks `size` first and reads with `file.text()`. No `fetch` of a blob URL
  (P-09.S1, and the CSP's `connect-src 'none'` would block it anyway).
- CSP (ADR 0018) is unchanged: the share sheet is not a
  connection; `form-action 'none'` is fine because the file input is never
  submitted.

### 7.1 Android and other phones (#85, ADR 0055) [D-09, D-07, P-01, P-09]

Chrome for Android refuses to share `.json`, while `canShare` says yes. So the
file ending and the wording depend on the platform. The Android share sheet may
also offer no way to save on the phone (#222), so off Apple devices "Save file"
downloads instead of sharing (ADR 0063):

```ts
// src/ui/files.ts
export type SharePlatform = 'apple' | 'other';
export const sharePlatform = (userAgent: string): SharePlatform =>
  /iPhone|iPad|iPod|Macintosh/.test(userAgent) ? 'apple' : 'other';
export function downloadFile(blob: Blob, name: string): 'downloaded' | { failed: string };

// src/ui/view/export-vm.ts
prepareExport(kind, snapshot, env)          // env + platform: SharePlatform (required)
hintText(platform): string
savedText(platform, kind): string
jsonNoteText(platform): string
downloadFailedText(reason): string
```

- **Detection.** `export-panel.ts` is the only caller: it passes
  `navigator.userAgent` and hands the result to the view model. Unit tests pass
  a user-agent string or a platform; Playwright sets the context's `userAgent`.
  Nothing is added to `AppContext`. The user agent is never stored, shown or
  exported.
- **Everything not Apple is `other`**: Android, Android in desktop-site mode
  (`X11; Linux x86_64`), an unknown or empty user agent. An iPhone or iPad in
  desktop mode says `Macintosh` and stays `apple`.
- **File.** For `other`, the JSON backup is the same text, byte for byte, with
  `text/plain` (no charset added) and `.txt`. The self-check, `kind: 'json'` and
  `lastExportAt` are unchanged. The CSV is the same on every platform.
- **Save route (`other`).** `downloadFile` makes an object URL for the
  prepared blob, clicks a temporary `<a download="name">` inside the tap, removes
  the link, and releases the URL 5 minutes later, so a slow phone still gets the
  file. No share sheet, and no second route if it fails. JSON and CSV alike. The
  CSP (ADR 0018) and the service worker (ADR 0013) need no change: a download of
  a `blob:` URL is neither a connection nor a request the worker answers.
- **Failed share (`apple`).** `saveFile` is unchanged: no second try (a failed
  `share()` has used up the tap) and no download (decision 248). The panel stays
  `ready` with the code, so the parent can tap Save file again.
- **Failed download (`other`).** When the download cannot be started (something
  throws), the panel stays `ready` with the code. A download that the browser
  drops later cannot be seen by the app. `lastExportAt` is set for a JSON
  download that was started, as after a share.

Wording. `apple` texts are unchanged:

| Text | `other` |
| --- | --- |
| Hint | "Save file puts the file in this phone's Download folder. A cloud app that backs up that folder may upload it." |
| JSON note | "This private backup contains the full care records. On this phone the file name ends in .txt." |
| After saving, JSON | "The app can't tell whether the file was saved. Look in the Download folder (My Files or Files), then check it with Import a backup." |
| After saving, CSV | "The app can't tell whether the file was saved. Look in the Download folder (My Files or Files)." |
| Download not started | "Couldn't start the download (<code>). Nothing was saved." |

Import, the same on every phone:

- Intro: "Pick a backup file made by this app. Its name ends in .json or .txt.
  Nothing changes until you confirm."
- The `accept` list only helps the picker. The size check, the content check and
  the rendering rules (§5.2, §5.3, §8.3) never look at the file's name or type.
  So `name (1).txt`, `name.json.txt`, a name with no ending, and an empty or
  wrong type all import if the content is a backup.
- An Android `.txt` on an iPhone and an iPhone `.json` on Android go through the
  same check and merge as today.
- A `.csv`, or a `.txt` that is not a backup, ends as `not-json` or `not-export`:
  "This isn't a backup file from this app." An empty file: "The file is empty."
  Nothing is changed and no text from the file is shown.
- If a picker greys out a renamed file, the parent renames it to end in `.txt`.

---

## 8. UI [D-09, D-05, N-01, N-02, P-09]

### 8.1 Wireframe: Settings › Data (new section, below Location)

```
┌─────────────────────────────────────┐
│ Settings                            │
│ …Location section (#5)…             │
│                                     │
│ Data                                │
│ Last exported: Dec 10, 9:30 AM      │  (or "Not exported yet")
│ ┌─────────────────────────────────┐ │
│ │ Export backup (JSON)            │ │  ≥ 60 px
│ └─────────────────────────────────┘ │
│ ┌─────────────────────────────────┐ │
│ │ Export spreadsheet (CSV)        │ │  ≥ 60 px
│ └─────────────────────────────────┘ │
│ ┌─────────────────────────────────┐ │
│ │ Import a backup…                │ │  → #/settings/import
│ └─────────────────────────────────┘ │
│ (export panel, after a tap:)        │
│ baby-tracker-2026-12-10-0930.json   │
│ 2.1 MB · 1,204 entries (12 deleted) │
│ · 3 places · 3 settings             │
│ In the share sheet choose Save to   │
│ Files, then On My iPhone. …         │
│ [ Save file ]        [ Cancel ]     │
└─────────────────────────────────────┘
```

Export panel states: `idle` → `preparing` ("Preparing the file…", buttons
disabled) → `ready` (name, size, counts, unreadable warning, hint; for CSV
also "Deleted entries are only in the JSON backup."; Save / Cancel) →
`saving` (share sheet open; a download passes straight through) → `saved` ("Saved. Verify the file under On My
iPhone. Check the file with Import a backup."; not on Apple devices: §7.1) or
back to `ready` ("Not saved.") /
`failed` ("Couldn't make the file. Nothing was saved."). When the file cannot
be shared the panel stays in `ready` with "Local file sharing is unavailable on
this device. Nothing was saved." (followed by " (cannot-share-file-type)" when
`canShare` is false) or "Couldn't open the share sheet (<code>)."
There is no Download button (decision 248); off Apple devices "Save file" itself
downloads (§7.1). The wireframe's
"sync status" line is Phase 2.

Keeping the panel in view (#111, also on the import screen): the panel is at the
end of the page, so on entering `ready` (with or without a note), `saved` or
`failed` it calls `scrollIntoView({ block: 'nearest' })`, with a scroll margin
for the fixed bottom nav (ADR 0045). Nothing moves if it is already visible, or
during `preparing` and `saving`. The scroll is instant, so it needs no
reduced-motion case. If the panel is taller than the space, its button row wins.
No extra page spacing is needed: the page's bottom padding already clears the nav.

### 8.2 Wireframe: Import a backup (`#/settings/import`)

```
┌─────────────────────────────────────┐
│ ‹ Settings      Import a backup     │
│ Pick a backup file made by this     │
│ app. Its name ends in .json or      │
│ .txt. Nothing changes until you     │
│ confirm.                            │
│ [ Choose file ]                     │
├─ checking ──────────────────────────┤
│ Checking the file… Nothing is       │
│ changed yet.                        │
├─ summary ───────────────────────────┤
│ Backup from this phone              │
│ Exported Dec 10, 9:30 AM · app 0.4.0│
│            New  Updated Here  Kept  │
│ Feeds        3     1    120    0    │
│ Sleep        1     1     64    0    │
│ Diapers      5     0    210    0    │
│ Solids       0     0      0    0    │  (row only for kinds this app knows)
│ Places       0     0      3    0    │
│ Settings     0     1      2    1    │
│ Settings that will change:          │
│ • Home time zone → ‹America/Chicago›│  (validated value, in <bdi>)
│ • Home is renamed → ‹Casa›          │
│ The file has 4 deleted entries;     │
│ they stay deleted.                  │
│ 1 setting differs on this phone;    │
│ this phone's is kept.               │
│ ┌ Deletions ──────────────────────┐ │  (only when willDelete.total > 0)
│ │ ⚠ 2 entries on this phone will  │ │
│ │ be deleted, as in the file:     │ │
│ │ Feeds 1 · Sleep 1               │ │
│ │ This can't be undone.           │ │
│ └─────────────────────────────────┘ │
│ [ Export this phone first ]         │  (when changesExisting)
│ [ Import 9 new, delete 2 ] [Cancel] │
│  — or, when nothing to do —         │
│ Everything in this file is already  │
│ on this phone. [ Done ]             │
├─ confirm-delete (second step) ──────┤
│ Delete 2 entries on this phone?     │
│ Feeds 1 · Sleep 1                   │
│ This can't be undone.               │
│ [ Delete and import ]   [ Back ]    │
├─ refused ───────────────────────────┤
│ This file can't be imported.        │
│ Nothing was changed.                │
│ <reason text>                       │
│ Problems (first 50 of 73):          │
│ • Entry 12 · Sleep: can't be read   │
│   (end time)                        │
│ • Place 2: can't be read (name)     │
│ [ Choose another file ]             │
├─ importing / done / failed ─────────┤
│ Importing…  (buttons disabled)      │
│ Imported: 9 new, 2 deleted.         │
│ [ Done ]                            │
│ Nothing was imported. <reason> [Check again] │
└─────────────────────────────────────┘
```

States (`src/ui/view/import-vm.ts`, pure): `pick` → `checking` → `refused`
| `summary` → (`confirm-delete` when `willDelete.total > 0`) → `importing` →
`done` | `failed`. The summary also embeds the export panel of §8.1 when
"Export this phone first" is tapped (same states; it reads, never writes data).
Leaving at any point before `importing` discards the check; nothing was
written. Leaving during `importing` does not cancel the transaction (it
commits or aborts as a whole).

- Column headings: New, Updated, Already here ("Here"), Kept this phone's
  ("Kept").
- The last line of "Settings that will change:" can be `1 answer about an event
  logged twice is added` or `12 answers about events logged twice are added`
  (same-event.md §6.4).
- The Import button names what it does: "Import 9 new"; with deletions
  "Import 9 new, delete 2"; with other updates "Import 9 new, update 1". With
  nothing new it still says so ("Import 0 new, delete 2"), as the result line
  does; only untouched defaults changing reads "Import settings". It is hidden
  when `nothingToDo`.
- **Deletions** (`willDelete.total > 0`): a separate warning block with the
  counts per kind (and places), "This can't be undone.", and a second
  confirmation step before the write. The second step's button is "Delete and
  import".
- **Deleted medicine** (#202, D-05, F-21): under the counts, in the warning
  and again in the second step, one line for each medicine entry to be
  deleted, newest first: `Tylenol · 2.5 mL · Dec 28, 3:02 AM · This phone`.
  The values are this phone's (a damaged entry: the file's). Date and time are
  written as on the medicine form: home zone, the year when it is not the
  current one, the home zone's label when the phone is in another zone, and the
  local time too for an entry logged in another zone (D-11). The last part is
  the parent name, else "This phone" or "Other phone". At most 50, then "and 3
  more medicine entries". The medicine and parent names are text nodes in
  `<bdi>`. If this phone's zone or names can't be read, the screen says
  "Couldn't read this phone's data. Nothing was changed. Try again." and offers
  "Check again". A damaged medicine entry here whose file record is of another
  kind is counted under that kind and not named: nothing from a record that
  failed a check is shown (§8.3).
- **"Delete and import"** takes no press for 800 ms after it comes up
  (`waitToBeRead`, ADR 0050): it can come up under the finger, and it can't be
  undone. The second step opens scrolled to its question.
- **"Export this phone first"** is shown whenever the import changes
  existing data other than untouched seed defaults (any deletion, or any update
  that is not a seed replacement, such as a repair of a damaged record; decision
  158), so the parent can keep a copy of the phone's current
  data before it changes.
- **Setting changes** are listed explicitly from `settingChanges`: "Home time
  zone → …", "Home is renamed → …", "Temporary default place → …" (or "→ none"),
  "N parent names are added", "Baby's birth date and sex will be added: Mar 4, 2026,
  female" (outings-and-growth.md §2.3; the date is written from the text). The
  counts and the deletion warning name the version 4 kinds "Outings" and "Growth".

Reason texts (app text only):

| Reason | Text |
| --- | --- |
| `empty` | "The file is empty." |
| `too-big` | "The file is larger than 25 MB. This app can't import it." |
| `not-json`, `not-export` | "This isn't a backup file from this app." |
| `newer` | "This file was made by a newer version of the app. Update the app (close and reopen it), then try again." |
| `bad-version`, `bad-envelope` | "The file is damaged." |
| `too-many-records`, `storage-limit` | "The file has more records than this app can keep on the phone." |
| `over-budget` | "This would use more storage than the app allows on the phone." |
| `bad-records` | "Some records in the file can't be read." + the problem list |
| `future-time` | "Some times in the file are too far in the future." + the problem list |
| `running-conflict` | "A timer is running. Stop it on this phone, then check the file again." |
| `changed` | "Your data changed while you were looking. Nothing was imported. Check the file again." |
| `write-failed` | "Couldn't save the import. Nothing was imported. Try again." |

### 8.3 Rendering rules (damaged records and file text) [P-09]

- Problem rows are built from `RecordProblem` only: table label ("Entry",
  "Place", "Setting"), `index + 1`, the kind label when `kind` is known, and
  a field label from a fixed map (`end` → "end time", `details.segments` →
  "sides", `location` → "location", `comment` → "comment", …; unknown fields
  → no label). The words "can't be read" are app text. Each variable part
  (number, kind label, field label) is a text node inside its own `<bdi>`,
  as for the "Can't be read" rows of #11.
- From a file, the page shows only: numbers; dates formatted by the app from
  a validated `exportedAt`; `appVersion` after the §5.2 pattern check; and
  the `settingChanges` values (a zone that passed `isValidZone`, a place name
  that passed the place-name rule) — each in its own `<bdi>` as a text node,
  the same way stored place names are shown (entry-logging-ui §8.2). Nothing
  from a record that failed a check is ever shown. Comments, unknown keys,
  unknown kinds, the picked file's name and parser messages are never shown,
  logged (`console`) or put in an `Error` message.
- DOM only through `h()`, `textContent` and text nodes (ADR 0012); the
  P-09.S2 scan (no `innerHTML`, …) covers the new files.
- Touch targets ≥ 60 px, dark mode via the existing tokens [N-01, N-02]. The
  summary table is a real `<table>` with header cells for VoiceOver; the
  deletion block has `role="alert"`.

### 8.4 Routing

`parseRoute('#/settings/import')` → `{ name: 'import' }`; `formatRoute` the
reverse. Back goes to `#/settings`. The bottom nav keeps Settings selected.

---

## 9. Phase 2 hooks (nothing built) [D-02, D-04, D-08]

- The build plan's Phase 2 exit ("Phase 1 data imported with no loss") uses
  this envelope: the Pi gets an import endpoint (Python) with the same gate,
  per-record migration, rebuild, validation, time bounds and the §6 rules,
  and assigns `rev` to every record it accepts. Server-side text rules:
  `solids.md` §9.
- **`rev` on import.** A file's `rev` is never taken or used to order copies.
  A valid record the phone already has keeps the phone's `rev` (#230, §5.7);
  everything else is stored with `rev = null`. So a phone import cannot be used
  to move server revisions between phones.

---

## 10. Security and privacy notes [P-01, P-09, D-09, N-10]

- **Untrusted input.** An import file is treated as hostile: size checked
  before reading; `JSON.parse` only (no `eval`, no reviver); every record
  rebuilt from fixed field lists with own-property reads at every level, so
  `__proto__`/`constructor`/`hasOwnProperty` keys cannot pollute prototypes
  or reach the store; ids and keys only ever used as `Map`/`Set` keys; then
  the same validators as user writes; whole file refused on any problem; one
  transaction.
- **Never crashes.** `checkImportText`, `planMerge`, `buildExport`,
  `buildCsv` and `toJsonSafe` never throw: deep nesting, huge strings and
  odd types end as a refusal or an unreadable record. Fixed time bounds
  (`LATEST_TIME_MS`) keep impossible dates out of `Date` and `Intl`.
- **Version gate first.** A file from a newer app is refused before any
  record is read or migrated (N-07; the #38 guard does the same for a
  database).
- **No text echo.** Problems carry app codes and fixed field paths only; the
  parser's message and any unexpected error's message are dropped; the
  picked file name is not shown; only validated values that will be written
  are displayed, in `<bdi>` (P-09.S12 rule, extended as P-09.S21).
- **CSV injection.** Every cell neutralised and quoted (§3.3; decision 79).
- **No network.** Export and import use `Blob`, `File`, `File.text()`,
  `navigator.share`, a download of a `blob:` URL (off Apple devices) and
  `navigator.storage.estimate` only. No `fetch`, no `XMLHttpRequest`, no URL to any host; `src/io/` is
  pure and has no DOM. The CSP (`connect-src 'none'`) is the runtime
  backstop.
- **Destructive changes are visible.** An import never hard-deletes; the
  only destructive outcome is applying a file's tombstones, which needs a
  warning block and a second confirmation, with "Export this phone first"
  offered. New imported records carry `rev = null`, so `restore()` still works on
  them. A running timer is never changed by an import.
- **Where files go.** On Apple devices the app cannot control the share
  sheet's targets; the screen steers to On My iPhone, and it starts no download
  (decision 248, §7). Elsewhere the file goes to the phone's Download folder,
  which other apps on the phone may read and a cloud app may back up; the screen
  says so before Save (§7.1, ADR 0063). A `.txt` backup holds the same plain text as a `.json` one, but more apps
  offer to take, open or preview it, notes and AI apps included; the hint names them. Exports are personal data and are never committed (§14: narrowed `.gitignore` exception and a fixture check);
  test fixtures are synthetic only (ADR 0001).
- **What the file holds.** All entries, place names, the home zone,
  temporary default and parent display names, the exporting phone's
  `deviceId` and the app version. No `deviceMeta`, no secrets (Phase 2's
  device token lives in `deviceMeta` and is therefore never exported).
- **iPhone backups (recommendation, PO question §12 Q3).** iCloud Backup may
  include On My iPhone files and the app's storage. Security recommends:
  keep iCloud Backup on, with **Advanced Data Protection** turned on for both
  parents' Apple Accounts; do not put exports in iCloud Drive, Mail or
  Messages unless ADP is on.
- **Denial of service.** Size, count and storage-estimate caps (§5.3); the
  problem list is capped at 50; `toJsonSafe` caps depth and width;
  validation reads fixed fields only, so its cost is linear.
- **Integrity of the merge.** The confirm step re-plans inside the write
  transaction and aborts if anything changed; `bulkAdd` for new records;
  errors are never caught inside the transaction; `deviceMeta` untouched;
  tombstones never cleared by an import.

---

## 11. Module layout

```
src/domain/limits.ts                + LATEST_TIME_MS
src/domain/rebuild.ts (new, pure)   own, rebuildEntry, rebuildPlace, rebuildSetting,
                                    cleanDetails (moved and extended, §5.4)
src/domain/validate.ts              time upper bound, rev safe integer, validateSharedSetting,
                                    validatePlace: home cannot be deleted
src/repo/entries.ts                 imports cleanDetails from domain/rebuild (app writes unchanged)
src/repo/settings.ts                setParentName normalises like a place name (§5.5)
src/repo/deps.ts                    + estimate(): Promise<{ usage?: number } | null> (default
                                    navigator.storage.estimate when present, else null)
src/io/ (new, pure; no Dexie, no DOM)
  envelope.ts                       EXPORT_FORMAT, ExportFile, CheckedFile, Refusal, RecordProblem types
  limits.ts                         §5.3 constants
  json-safe.ts                      toJsonSafe (§2.3)
  export-json.ts                    buildExport(snapshot, meta) → { file, counts }
  export-csv.ts                     buildCsv(snapshot, { homeZone, now }) → { text, counts }; csvCell
  import-check.ts                   checkImportText (§5.2)
  merge.ts                          planMerge (§5.6, §6)
  file-names.ts                     exportFileName
src/repo/backup.ts (new)            createBackupRepository(db, deps):
                                      readSnapshot(), planImport(checked), applyImport(checked, plan, fileSize),
                                      getLastExportAt(), setLastExportAt(at)
src/ui/files.ts (new)               saveFile, readPickedFile (§7), sharePlatform (§7.1), safeReason
src/ui/view/export-vm.ts (new, pure) export panel states and texts
src/ui/view/import-vm.ts (new, pure) import states, summary rows, deletion block, setting changes,
                                    problem rows, reason texts
src/ui/screens/settings.ts          + Data section (§8.1)
src/ui/screens/import.ts (new)      #/settings/import (§8.2)
src/ui/router.ts, context.ts        + route { name: 'import' }
tests/fixtures/exports/             v1-sample.json (exists, frozen); hostile/damaged samples are built
                                    in test code, not committed as files
```

`deviceMeta` gains one key, `lastExportAt: UtcMs` (device-local, never
exported or synced; no schema bump, like `ratingSkipped`, decision 115).

Interfaces:

```ts
interface Snapshot { entries: unknown[]; places: unknown[]; sharedSettings: unknown[] }   // raw stored records
interface ExportCounts {
  entries: Record<EntryKind, number>; deleted: number; running: number;
  places: number; settings: number; unreadable: number;
}
export function buildExport(s: Snapshot, meta: { now: UtcMs; deviceId: Uuid; appVersion: string }):
  { file: ExportFile; counts: ExportCounts };
export function buildCsv(s: Snapshot, o: { homeZone: IanaZone; now: UtcMs }): { text: string; counts: ExportCounts };
  // parent names are read from s.sharedSettings; `now` only for the §2.2 future rule
export function exportFileName(now: UtcMs, homeZone: IanaZone, ext: 'json' | 'txt' | 'csv'): string;

interface BackupRepository {
  readSnapshot(): Promise<Snapshot>;
  planImport(checked: CheckedFile): Promise<PlanResult>;                       // read-only
  applyImport(checked: CheckedFile, plan: ImportPlan, fileSize: number):
    Promise<{ ok: true; summary: ImportSummary } | { ok: false; refusal: Refusal }>;   // never rejects
  getLastExportAt(): Promise<UtcMs | null>;
  setLastExportAt(at: UtcMs): Promise<void>;
}
```

---

## 12. Open questions for the product owner

1. **Merge rule (ADR 0027).** When the file and the phone both hold an entry
   with different content, the phone's copy is kept (no clock or server
   revision says which is newer; D-04). Deletions in the file are applied
   (D-05), after a warning and a second confirmation. Is "phone wins,
   deletes win" right, rather than "file wins"? Proposed: yes. The security
   review agrees, given that a file's `rev` is never taken and deletions
   are confirmed twice.
2. **CSV content.** The CSV holds live entries only: deleted entries, places
   and settings are only in the JSON; there are no `rev` or `schema_version`
   columns; amounts are as entered (oz and ml rows side by side, no converted
   column). OK? Proposed: yes (the PM's default on privacy grounds).
3. **iCloud Backup.** iOS may include On My iPhone files and the app's
   storage in the phone's iCloud backup. Recommendation (security review):
   keep iCloud Backup on with Advanced Data Protection turned on for both
   Apple Accounts, and don't use iCloud Drive, Mail or Messages for exports
   unless ADP is on. Accept?

No conflict with a requirement. Notes for the PM:

- D-09 "Export all data to CSV/JSON" is read as: JSON has all data; CSV is a
  reading copy of the live entries. If the PO wants deleted entries, places
  or settings in a CSV, that is a design change, not a requirement change.
- `solids.md` §8.2 recommended leaving tombstones out of the CSV; this
  design now agrees, so `solids.md` needs no edit.
- BKP-01/BKP-02 are the Phase 2 Pi backup cases and are not part of #12. The
  Phase 1 backup evidence is D-09.M1 (and the solids backup gate).
- D-09.6 to D-09.8 need the solids kind; they are written when #33 lands.
  D-09.8 lists the CSV characters of decision 79; #33's test should use the
  §3.3 list. #12 builds the hooks (kind-generic rebuild and validation,
  solids CSV columns).
- Test-ID numbering: P-09.S18 is the CSV formula neutralising case, as in the
  #12 issue. P-09.S19 is the rebuild case (unknown keys dropped, no prototype
  pollution). If the issue comment tied P-09.S19 to "CSV includes
  tombstones", that case is withdrawn by decision 143 and replaced by
  D-09.16 (tombstones excluded); please update the issue to match.

---

## 13. Testable behaviours

Naming: ID first, e.g. `test('D-09.9 a newer envelope is refused before any
record is read', …)`. Levels: **V** = Vitest (Node, fake-indexeddb, fake
`now`/`zone`/`uuid`/`estimate`, unit suite run under `TZ=UTC` and
`TZ=Asia/Kolkata`); **P** = Playwright, WebKit, iPhone 15 profile,
`timezoneId: 'America/New_York'`, raw IndexedDB reads in `page.evaluate`;
**I** = inspection/source scan; **M** = manual on the iPhone. All data
synthetic.

Existing IDs kept from data-model §10: D-09.1, D-09.2, D-09.4, D-09.5;
D-09.3 is revised below. D-09.6 to D-09.8 are in `solids.md` §13.

### Export (V)

| ID | Behaviour |
| --- | --- |
| D-09.1 | (existing) The export has `format`, `schemaVersion = SCHEMA_VERSION`, `exportedAt = now()`, `exportedBy = deviceId`, `appVersion`; all entries including tombstones and a running timer; all places (including a removed one) and shared settings; no `dirty`/`localSeq` anywhere; no `deviceMeta` value (deviceId appears only as `exportedBy`/`createdBy`) |
| D-09.11 | Canonical shape: each exported entry's keys are exactly the §2.2 list in order (a stored unknown top-level, `details`, `location` and segment key is not exported); entries sorted by `start` then `id`, places `home` first then by `id`, settings by `key`; two exports of the same data are identical apart from `exportedAt` |
| D-09.12 | Unreadable stored records (written raw: `details: null`, `kind: 'x'`, a comment with a bidi override, a `BigInt` field, a `Date` field, an invalid `Date`, a cyclic object, an array of 5,000 items) go to `unreadable` with their table, as `toJsonSafe` copies (`"[unsupported]"`, epoch ms, `null`, `"[cycle]"`, `"[truncated]"`), never into `entries`; readable records are unaffected; the export does not throw; `counts.unreadable` is right; with no bad records `unreadable` is absent |
| D-09.13 | Self-check: the text from a normal export passes `checkImportText` with equal counts; with `JSON.stringify` stubbed to corrupt the output, the export ends in `failed` and no file is offered |
| D-09.14 | `exportFileName` gives `baby-tracker-2026-12-10-0930.json` for 2026-12-10T14:30Z with home zone New York (and `.txt`, `.csv`); the name matches `^baby-tracker-\d{4}-\d{2}-\d{2}-\d{4}\.(json|txt|csv)$` and nothing else; it uses the home zone, not the host zone |
| D-09.15 | `lastExportAt` is set only after a JSON save that returned `shared`; not after `cancelled`, `unavailable`, `failed` or a CSV save; it is in `deviceMeta` and not in the export |
| D-09.35 | Time bounds [D-10]: `validateEntry` in user and import mode reports `too-late` for `start = 8.7e15`, for a start in the year 2200, and for an `end`, a segment time, `createdAt` and `updatedAt` after `LATEST_TIME_MS`; `validatePlace` and `validateSharedSetting` do the same for their times; 2099-12-31T23:59:59.999Z is accepted. A stored entry with `start = 8.7e15` (written raw) goes to `unreadable` on export, and `buildCsv` on the same snapshot does not throw and leaves it out (counted); a stored entry with `start` 2 days after `now` is also unreadable on export (§2.2 rule 2) |

### CSV (V)

| ID | Behaviour |
| --- | --- |
| D-09.16 | Structure: starts with U+FEFF; header row is exactly the 35 §3.2 columns in order (no `deleted`, `rev`, `schema_version`); CRLF line ends; every cell quoted; a comment with `"` and a line break round-trips through a small RFC 4180 parser in the test; one row per live entry including a running sleep (`running = "true"`, end columns and `duration_min` empty); a tombstone is **not** a row; unreadable records are not rows and are counted; `buildCsv` never throws (fuzzed snapshot of raw records) |
| D-09.17 | Times [D-10, D-11]: TZ-02 sleep (start 2027-01-15T02:00Z New York, end 04:00Z Chicago, home New York) → `day_home 2027-01-14`, `start_home 2027-01-14 21:00`, `end_home 2027-01-14 23:00`, `start_utc 2027-01-15T02:00:00.000Z`, `end_local 2027-01-14 22:00`, `end_zone America/Chicago`, `duration_min 120`; TZ-04 nights → `duration_min` 420 and 540; with home zone Los Angeles the home columns change and the UTC and local columns do not |
| D-09.18 | Kind columns: bottle 4 oz and 120 ml keep value and unit as entered (no conversion) [F-13]; a breast feed from the data-model §2.4.1 example gives `left_min 12`, `right_min 10`, `feeding_min 22`, `duration_min 25` and the `segments` cell in the §3.2 form; a running breast feed has `-` for the open end and empty minute columns; sleep `rating`/`settle_min`; `created_by` is the device UUID; `created_by_name` from a valid `parentName` setting, empty otherwise |
| P-09.S18 | Formula neutralising: `csvCell` with each start character of §3.3 (`=`, `+`, `-`, `@`, TAB, LF, CR, U+FF1D, U+FF0B, U+FF0D, U+FF20, U+FE66, U+FE62, U+FE63) adds a leading `'`; `a=b`, `Mom` and `1-2` are unchanged; end to end, a `location_name`, `comment` and `created_by_name` (and, with #33, `food`) starting with `=` are neutralised in the file; if the engine's `isValidZone('+01:00')` is true, an entry stored with `startZone '+01:00'` gives the `start_zone` cell `'+01:00` (the test skips this part, with a note, when the engine rejects the zone) |

### Import check (V)

| ID | Behaviour |
| --- | --- |
| D-09.5 | (existing) An envelope `schemaVersion` of `SCHEMA_VERSION + 1` is refused with `newer` |
| D-09.9 | Version gate and per-record versions [N-07]: a newer envelope whose arrays hold garbage is refused with `newer`, and `migrateRecord` is never called (spy); envelope version 0, 1.5, `"1"`, `null` → `bad-version`; in a valid envelope, a record with `schemaVersion` above the envelope's → `schemaVersion/newer-record`, and 0 / 1.5 / missing → `schemaVersion/bad-version`; each record is migrated from its own version (spy sees each record's version, not the envelope's); with #33, a v2 envelope holding a v1 and a v2 record imports both at version 2 |
| D-09.19 | File-level refusals, nothing read further: `size 0` → `empty`; `size > IMPORT_MAX_BYTES` → `too-big` and `file.text` is not called; invalid JSON, a JSON array, `null`, a number → `not-json`/`not-export`; wrong `format` → `not-export`; `entries` not an array, `unreadable` not an array → `bad-envelope`; more records than a cap (small injected limits) → `too-many-records`; a leading BOM is accepted; unknown envelope keys are ignored; `exportedAt` of `9e15`, `-1`, `"x"` and one 2 days after `now` become `null` (no refusal) and the summary renders without a date; bad `exportedBy`/`appVersion` become `null` |
| D-09.4 | (existing) One invalid record among valid ones → `bad-records`; no `CheckedFile` is produced, so `applyImport` cannot run, and a raw dump of the database is unchanged |
| D-09.20 | Problems: every problem has only `table`, `index`, `kind` (a known kind or `null`), `field`, `code`; `field` is always one of the validators' fixed paths (checked against the list); a record with `kind: '<img src=x>'` gives `kind: null`; the list stops at 50 with the full `problemCount`; duplicate entry id → `id/duplicate`; duplicate setting key → `key/duplicate`; two running sleeps from one device in the file → `running/duplicate-timer`, from two devices → accepted; a `home` place tombstone → `deleted/home-permanent`; an unknown setting key → `key/unknown-key`; an un-normalised comment, location name or `parentName` → `not-normalized`; `rev` of 1.5, −1, `2 ** 53` → `bad-rev`; a breast segment without `endZone`, a sleep without the `rating` key, `segments` that is an object, and a segment that is a string → refused (no defaults filled, no throw) |
| D-09.39 | Never throws (fuzz): for at least 2,000 generated inputs — a 200,000-deep nested array as the whole file, as `entries`, as a record, as `details`, as a segment and inside `unreadable`; `null`, numbers, booleans, 5 MB strings, objects and arrays in every field position of every table; non-JSON text — `checkImportText` returns a `CheckResult` and `planMerge` (with valid locals) a `PlanResult`; never a throw; a `console` spy records nothing. Deep input refuses with `not-json` or `bad-envelope` |
| P-09.S19 | Rebuild, not raw objects [decision 32]: records with unknown keys at the top level and in `details`, `location`, segments, `amount` and the `tempLocation` value import with exactly the fixed keys (raw IndexedDB read); records and the envelope containing `"__proto__": {"polluted": true}`, `"constructor"` and `"prototype"` keys import or refuse normally; entries with ids `"__proto__"`, `"constructor"`, `"hasOwnProperty"` and settings with those keys are refused (`id/bad-uuid`, `key/unknown-key`), with no false `duplicate` problem; afterwards `({}).polluted === undefined`, `Object.prototype` has no new keys, and no stored record has those keys; an inherited property (an object created with a prototype holding `kind`) is not read as data |

### Merge, dry run and apply (V)

| ID | Behaviour |
| --- | --- |
| D-09.2 | (existing, clarified) Export, wipe (new factory, `openDb` seeds Home and the home zone), import: entries, places and settings deep-equal the originals, including a renamed Home, home zone `America/Chicago` and a temporary default (the frozen `v1-sample.json` too) |
| D-09.3 | (revised) Existing ids: an identical record → `unchanged`, the stored record (with `updatedAt`, `dirty`, `localSeq`) byte-equal afterwards; a record whose comment differs → `skipped` (`local-differs`), local copy kept byte-equal, even when the file's `updatedAt` is far later (clocks are not used, D-04) |
| D-09.21 | Tombstones [D-05]: file tombstone over a live local entry → `updated` (`tombstone`): stored record equals this phone's with `deleted 1`, `rev null`, `dirty 1`, `localSeq` + 1 (#202), and it leaves `listByDay`; local tombstone vs live file copy → `skipped` (`local-deleted`), still deleted; both deleted → `unchanged`; a new tombstone is inserted deleted; a file tombstone for the place that is this phone's temporary default → `skipped` (`temp-default`); `willDelete` counts per kind are right |
| D-09.22 | A file's `rev` is never kept [D-04]: a crafted file tombstone with `rev: 5` over a live local entry → `updated`, stored with `rev: null`, and `restore(id)` afterwards succeeds and makes it live again; new records with `rev: 7` are stored with `rev: null`; a file copy that differs from the local one only in `rev` is `unchanged`; `rev` never changes an outcome (file rev 5 vs local rev null, comment differs → `skipped`) |
| D-09.23 | Seeds: a fresh database (Home "Home", home zone New York, both `localSeq 1`, `rev null`) and a file with Home "Casa" and Chicago → both `updated` (`seed`) and `settingChanges` lists both; after the parent renamed Home on the phone (`localSeq 2`) → `skipped` and the phone's name stays |
| D-09.24 | Local unreadable: a stored entry with the file's id but `details: null` → `updated` (`local-unreadable`) and afterwards it is the file's valid record |
| D-09.38 | Damaged local tombstone stays deleted [D-05]: a stored entry with the file's id, `details: null` and own `deleted: 1`, against a valid live file copy → `updated` (`local-unreadable`) and stored deleted (`deleted 1`, not in `listByDay`); the same with `deleted` only on the prototype (not own) → stored live; a damaged `home` place with own `deleted: 1` → `skipped` (`local-deleted`) |
| D-09.94 | Deletion keeps this phone's values (#202) [D-05]: a corrected entry of each kind deleted by a file is stored with this phone's values and `deleted: 1`; a second import writes nothing; imports in both directions settle; an entry already deleted here, a running entry and a stale preview behave as before; places and damaged records as before |
| D-09.25 | Running timers [F-04]: this phone runs sleep A, the file has a different running sleep B from the same device → `running-conflict`, nothing written; from another device → imported beside A (ADR 0075); a file tombstone for running sleep A → `running-conflict`; a file copy of A with another comment → `skipped` (`local-differs`, no change, no refusal); a file copy of running A that is unreadable locally is handled by row 3 (a damaged record is not a running timer); the same running sleep on both sides → `unchanged`; a running feed in the file while a sleep runs here → imported |
| D-09.36 | Future times at plan time: with `now` fixed, a file entry whose `start` (or `end`, a segment time, `createdAt`, `updatedAt`) is `now + 1 day + 1 ms` → `future-time` with a problem for that record; `now + 1 day` exactly → accepted; nothing written |
| N-10.2 | Totals after the merge: with `TOTAL_ENTRIES_MAX` injected as 10, 8 stored + 3 new → `storage-limit`, nothing written; 7 + 3 → imported; the same for places and settings with their caps. The default constants (25 MiB, 60,000, 1,000, 1,000, 100 MB, 1 day) are pinned by a test with a comment pointing to data-model §4.4 |
| N-10.3 | Storage estimate: with `deps.estimate` returning `usage` 99 MB and a 2 MB file → `over-budget`, nothing written, and `estimate` was called before any transaction opened; usage 50 MB → imported; `estimate` missing (`null`) or throwing → the check is skipped and the import proceeds |
| D-09.10 | Dry run writes nothing: a raw dump of all four tables (`entries`, `places`, `sharedSettings`, `deviceMeta`) before and after `checkImportText` + `planImport` is deep-equal; the summary counts by kind (new / updated / unchanged / skipped), `newDeleted`, `willDelete`, `settingChanges`, `keptLocal`, `unreadableInFile`, `changesExisting` and `fromThisPhone` are right for a mixed fixture; `applyImport` then writes exactly the planned outcomes; importing the same file again gives all `unchanged` and `nothingToDo` |
| D-09.26 | Re-plan on confirm: between `planImport` and `applyImport`, add an entry with one of the file's ids, or start a timer that conflicts → `changed` (or `running-conflict`), nothing written; `applyImport` only accepts a `CheckedFile` from `checkImportText` (a hand-built object is a type error and is rejected at run time) |
| D-09.27 | All or nothing and error mapping: (a) one `bulkAdd` item hits a `ConstraintError` (an id pre-inserted through raw IndexedDB inside the same test after the re-plan is stubbed) → `write-failed`, nothing committed; (b) `QuotaExceededError` raised at commit (stubbed transaction) → `write-failed`, all tables unchanged; (c) a `versionchange` (opening the database at a higher version from a second connection) during `applyImport` → the transaction aborts, `write-failed`, nothing written; (d) a source check: no `try`/`catch` inside the `db.transaction` callback in `repo/backup.ts`; `applyImport` never rejects. In every case a raw dump equals the dump before |
| D-09.28 | Written fields: inserts have `rev null`, `dirty 1`, `localSeq 1` and the file's `createdBy`, `createdAt`, `updatedAt`; `countPending()` rises by the number of written records; `deviceMeta` (deviceId, units, persisted, ratingSkipped, lastExportAt) is unchanged |
| D-09.29 | Validators and the rebuild move: `validateSharedSetting` accepts the three key forms with good values and reports each §5.5 code; `validatePlace` reports `deleted/home-permanent` in both modes; `setParentName` stores `normalizePlaceName` of its input and refuses a name with no visible character; for each kind, the record stored by the repository's create/update (including a breast feed with omitted zones filled by `completeSegments`) is deep-equal to the one stored before the `cleanDetails` move (the existing repository suites pass unchanged); the new breast branch drops an unknown key in details and in a segment and does not fill a missing zone |

### Screens (P)

| ID | Behaviour |
| --- | --- |
| D-09.30 | Export JSON from Settings: Export → ready line with the file name pattern, size and counts → Save: with `navigator.share`/`canShare` stubbed by an init script that captures the `File`, the file has the right name and type `application/json`, its text passes `checkImportText`, and "Last exported" shows the time, with the "Check the file with Import a backup." hint; with `share` rejecting `AbortError` → "Not saved." and no change; with no `share` → "Local file sharing is unavailable on this device. Nothing was saved." and no `download` event (decision 248) |
| D-09.31 | Export CSV: the captured file starts with the BOM and the §3.2 header; a comment `=1+1` appears as `'=1+1`; a deleted entry is not in it; the ready state says deleted entries are only in the JSON backup |
| D-09.32 | Round trip through the UI (vv-plan D-09): log entries of each kind (one deleted, one running sleep, a renamed Home, home zone Chicago), export JSON, open a fresh context (empty storage), Import a backup → `setInputFiles` → summary shows the counts and the setting changes → Import → raw IndexedDB `entries`, `places`, `sharedSettings` equal the originals apart from `dirty`/`localSeq`; the timeline shows the entries |
| D-09.33 | Dry run in the UI: choose a file, see the summary, Cancel → raw IndexedDB unchanged; choosing the same file after importing it shows "Everything in this file is already on this phone." and no Import button (backup gate evidence) |
| D-09.34 | Refusals in the UI: a newer file, a damaged file (bad record), a non-export JSON, a file over 25 MB, a file with a time too far ahead and a running-timer conflict each show their reason text and "Nothing was changed"; raw IndexedDB unchanged; touch targets ≥ 60 px on both screens; dark mode tokens apply (N-01, N-02) |
| D-09.37 | Deletions and safeguards: a file that deletes 1 feed and 1 sleep shows the deletion block ("Feeds 1 · Sleep 1", "This can't be undone.") and the button "Import N new, delete 2"; tapping it shows the second step; Back returns to the summary with nothing written; "Delete and import" writes; "Export this phone first" is shown when the plan has any update or deletion and hidden when it only adds, and tapping it opens the export panel without writing data; a file that only adds shows no deletion block and no second step; a seed change shows "Home time zone → America/Chicago" and "Home is renamed → Casa"; a valid file renaming Home to `<img src=x onerror=alert(1)>` shows that literal text inside a `<bdi>`, with no `img` element |
| D-09.95 | Deleted medicine is named (#202) [F-21, P-09]: in the warning and the second step, with name, dose, date, time and whose phone, newest first; 50 and "and N more"; a name with HTML shows as text; a damaged medicine entry is named with the file's values; on a small screen the confirm button is reached, at least 60 px, and not tapped by a double tap. (V) for the text, (P) for the screen |
| P-09.S21 | File text never reaches the page: a file whose invalid records hold `<img src=x onerror=alert(1)>` and the sentinel `ZZSENTINEL` in a comment, a name, an unknown record key, an unknown setting key, a duplicate setting key, `kind`, `appVersion` and a 200,000-deep value; a second file that is invalid JSON containing the sentinel; both picked with the sentinel and the `img` text in the **file name**: the problem list and summary are app text and numbers only, each variable part in a `<bdi>`; every `RecordProblem.field` is from the fixed list and contains neither the sentinel nor `<`; no `img` element, no dialog, no `securitypolicyviolation`; no `console` message, page error or `Error` message contains the sentinel |
| P-09.S22 | No network: during an export (the share path) and an import, every request is same-origin and none is made by the page; no `securitypolicyviolation`. (I) `src/io/` and `src/ui/files.ts` contain no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `EventSource`, URL literal or `console.`; `src/io/` imports no Dexie and no DOM |
| P-09.S23 | (V, CI) Fixture guard: `.gitignore` has no `!tests/fixtures/**` line, only named exceptions for synthetic fixtures (§14); every committed `*.json` under `tests/fixtures/exports/` uses only synthetic ids (each UUID in it is either one repeated hex character apart from the version and variant digits, e.g. `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`, or the counter form `^[0-9]{8}-0000-4000-8000-[0-9]{12}$`); no file under `tests/` is named like an export (`baby-tracker-*.json`, `baby-tracker-*.txt`, `*.csv`) unless listed as an exception; `.gitignore` has `baby-tracker-*.txt` and `*baby-tracker-[0-9]*` (#85). The name check covers **all tracked files**, not only `tests/`, and flags `baby-tracker-2026-12-10-0930` with `.txt`, ` (1).txt`, `.json.txt`, `.txt.zip` or no ending, and the same after "Copy of "; the synthetic-id check covers every file in `tests/fixtures/exports/`, whatever its ending |

### Android backup file (#85, §7.1)

| ID | Level | Behaviour |
| --- | --- | --- |
| D-09.55 | V | `sharePlatform`: iPhone Safari, iPhone Chrome (`CriOS`), iPad, and Safari in desktop mode (`Macintosh`) → `apple`; Chrome on Android, Android desktop-site mode (`X11; Linux x86_64`), Windows, an unknown string and `''` → `other` |
| D-09.56 | V | `prepareExport('json', …)` with the same snapshot and env: `apple` → `.json`, `application/json`; `other` → `.txt`, type exactly `text/plain`; the two blobs' bytes are equal, and the `.txt` text passes `checkImportText` with the same counts. `prepareExport('csv', …)` gives the same name, type and bytes on both |
| D-09.57 | V | The §7.1 texts, exact, for both platforms and kinds; no `other` text contains "iPhone", "iCloud" or "Saved"; the `apple` texts are unchanged |
| D-09.58 | P | Context with an Android `userAgent`: Export backup (JSON) → the panel shows the `.txt` name, the Android hint and note before Save → a download of that name → the after-saving text; `lastExportAt` is set; `share` is not called, also where it would reject. On the CSV the after-saving text is the CSV one |
| D-09.97 | V | `downloadFile`: the blob itself under its name, clicked in the same call, the link removed, no share; the URL still held after 60 s and released later; a throw gives `failed` with the error name only |
| D-09.98 | V | The download failure line, with a safe code only |
| D-09.99 | P | Chromium with an Android phone (and WebKit with an Android `userAgent`): JSON and CSV are downloaded inside the tap with the service worker in control, no CSP violation; name and content match; the JSON file imports on an empty phone |
| D-09.100 | P | iPhone `userAgent`: JSON and CSV are shared, no download link and no download |
| D-09.101 | P | Android: a download that cannot be started shows its line, stays ready, `lastExportAt` unset |
| D-09.102 | P | Test build, Android: the downloaded names start with `TEST-` |
| D-09.103 | V | `isForeignTestFile`, release: a name starting with `TEST-` in any case; not one with it elsewhere (#216) |
| D-09.104 | P | Release: `TEST-` and `test-` files are refused with the §5.1 text, not read, no summary, nothing stored |
| D-09.105 | P | Release: a normal backup, and one with `TEST` elsewhere in its name, import |
| D-09.106 | P | Test build: imports a `TEST-` file, and after an update the backup its earlier version made |
| D-09.59 | P | Import accepts by content: the `accept` attribute is exactly the §7 value and the intro is exactly the §7.1 text; the same backup picked as `x.txt` (`text/plain`), `x (1).txt`, `x.json.txt`, `x` with an empty type, and `x.json` each reach the same summary. Covers both directions: an `other` file in an iPhone context and an `apple` file in an Android context. A `.csv` and a plain-text `.txt` show "This isn't a backup file from this app." and "Nothing was changed.", with none of the file's text or name on the page and IndexedDB unchanged |
| D-09.42 | P | (added case) `canShare` false: the panel shows exactly "Local file sharing is unavailable on this device. Nothing was saved. (cannot-share-file-type)" and stays ready; `share` is not called |
| P-09.S21 | P | (added case) The sentinel files picked as `.txt` with `text/plain`: same result, and no console message or page error holds the sentinel |
| D-09.63 | P | An empty `.txt` shows "The file is empty."; a `.txt` over the size limit is refused before it is read; nothing is changed |
| P-09.S24 | V | In `src/`, `userAgent` is read from `navigator` only in `src/ui/components/export-panel.ts` |

### Manual on the phones (M)

D-09.M1 to D-09.M3 are on the iPhone, D-09.M4 on both phones.

| ID | Behaviour |
| --- | --- |
| D-09.M1 | Backup gate procedure (`solids.md` §10.1): in the installed app, Export backup (JSON) → Save file → share sheet → Save to Files → On My iPhone (a folder such as "Baby tracker"); the file shows in the Files app with the `baby-tracker-…json` name; then Import a backup → Choose file → pick it from On My iPhone → summary "Backup from this phone… Everything in this file is already on this phone"; Done. Nothing changes. PO confirms in the issue |
| D-09.M2 | Phase 1 exit round trip without risking real data: export from the installed app (D-09.M1), open the same site in a **Safari Private Browsing** tab (separate, empty storage that is thrown away when the tab closes; confirm it shows no entries first), Import a backup there → the summary shows all entries as New → Import → the private tab's timeline for two sample days matches the installed app. Close the private tab |
| D-09.M3 | The CSV opens in Numbers: columns as §3.2, times readable, a comment starting with `=` shows as text (no formula), no deleted entries |
| D-09.M4 | (#85, #222) In the installed app on the Android phone, also in airplane mode: Export backup (JSON) → Save file → no share sheet; the file is in the Download folder (My Files or Files) and its name ends in `.txt`. The same for the CSV. Import a backup → Choose file → the file can be picked, not greyed out → "Backup from this phone", "Everything in this file is already on this phone" → Done. Then on the iPhone: a backup still saves as `.json` under On My iPhone and imports as in D-09.M1. Each phone's picker lets a `.json` and a `.txt` be picked, checked with made-up data, not a real backup moved through cloud or mail. Look whether the phone backs up the folder it was saved in to a cloud by itself; if so, note it in the issue. Nothing is imported |

---

## 14. Tasks for the sw-engineer outside `src/io/` (checklist)

1. `src/domain/limits.ts`: `LATEST_TIME_MS`; `validate.ts`: upper bound on
   every time in all modes, `rev` with `Number.isSafeInteger`,
   `validateSharedSetting`, `home` tombstone rule (§5.5).
2. `src/domain/rebuild.ts`: `own`, rebuild functions, `cleanDetails` moved and
   extended (§5.4); `repo/entries.ts` imports it; app writes unchanged.
3. `src/repo/settings.ts`: `setParentName` normalises like a place name.
4. `src/repo/deps.ts`: `estimate()`; `src/repo/backup.ts` with the §5.7
   transaction rules.
5. `src/db/migrations/*`: keep steps total, own-property reads, no
   `Object.assign` (data-model §7); `v002.ts` (#33) already fits.
6. `.gitignore`: replace `!tests/fixtures/**` with named exceptions only for
   synthetic fixtures whose names match an ignore pattern (today none:
   `v1-sample.json` and `v2-sample.json` match no pattern, so the line is
   simply removed; add `!tests/fixtures/exports/<name>.json` only if a future
   fixture needs it). `.ts` fixtures match no pattern and need no exception.
   Add the P-09.S23 unit test so CI fails on a non-synthetic export fixture.
7. Router, Settings Data section, import screen, view models (§8).
8. When #11 lands: `entryRepo.forgetUndo()` called after a successful import.

### 14.1 Checklist for #85 (§7.1, ADR 0055)

1. `src/io/file-names.ts`: `ext` also takes `'txt'`.
2. `src/ui/files.ts`: add `sharePlatform`. `saveFile` and `readPickedFile` do
   not change.
3. `src/ui/view/export-vm.ts`: `env.platform`; `hintText`, `savedText`,
   `jsonNoteText` replace `TEXT.hint`, `TEXT.saved`, `TEXT.jsonNote`; remove the
   unused `TEXT.shareFailed`; `shareFailedText` uses `safeReason` from
   `../files` instead of its own copy of the pattern.
4. `src/ui/components/export-panel.ts`: work out the platform once per panel and
   pass it on; the `saved` state carries the `kind`.
5. `src/ui/screens/import.ts`: the `accept` value (§7);
   `src/ui/view/import-vm.ts`: the intro.
6. `.gitignore`: done with the design. Extend the P-09.S23 guard (test-engineer).
7. Test helpers (test-engineer): `tests/integration/transfer-support.ts` gets a
   share-stub mode with `canShare` false; remove its stale "Download" comments
   and the unused `iCloudWarning`. `asFile` takes a type.
8. `docs/traceability.md`: rows for the new cases; check the table formatting
   around the D-09.42 rows (PR #109 review).
