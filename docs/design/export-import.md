# Design: export and import, JSON and CSV (Phase 1, issue #12)

- Date: 2026-12-10
- Status: proposed (ADR 0027 proposed)
- Issue: #12. Requirements: D-09 (main), N-07, N-10. Also touches D-04,
  D-05, D-07, D-10, D-11, F-09, F-13, N-01, N-02, N-09, P-01, P-09.
- Builds on: `data-model-and-storage.md` §2 (shapes), §5.1 (validation),
  §6 (repository), §7 (versions; §7.1 import rules, §7.3.1 version guard,
  §7.3.2 backup gate); `solids.md` §8 (solids in exports), §10.1 (backup
  gate), §13 (D-09.6 to D-09.8); `pwa-shell.md` (CSP, routing); ADR 0010
  (one schema version), ADR 0014 (updates apply at cold start), ADR 0018
  (CSP, `connect-src 'none'`), ADR 0024 (solids, version 2).
- Agreements this design must carry (issue #12, security reviews of the
  data model, #5 and #33, decisions 32, 79, 94, 122): rebuild through the
  repository's rules, never raw writes; per-record `schemaVersion`; newer
  data refused before anything is read; a dry run with a summary and
  nothing written; all or nothing in one transaction; CSV formula
  neutralising; tombstones in the CSV; damaged records listed as "Can't be
  read" with text nodes and `<bdi>` only; a merge rule consistent with D-04
  and D-05 (never clocks); no network; size limits.
- Out of scope: CSV import (not required by D-09, §3.4); the Phase 2 server
  import (it reuses the JSON envelope, §9); the units setting (#9); undo
  (#11, only a hook here, §5.7).

Requirement IDs appear in brackets on each design element.

---

## 1. Decisions at a glance

| # | Choice | Where | Requirements |
| --- | --- | --- | --- |
| 1 | JSON is the backup and round-trip format: one file, compact JSON, the §7.1 envelope with one `schemaVersion` (ADR 0010) plus `schemaVersion` on every record | §2, ADR 0027 | D-09, N-07 |
| 2 | Export writes every readable record rebuilt in canonical field order, including tombstones and running timers. Records the phone cannot read go into a separate `unreadable` list in the same file, never into `entries`; the export never fails because of one bad record | §2.3, §4 | D-09, D-05, N-07 |
| 3 | Import is two steps: a **check** (dry run: parse, version gate, migrate, rebuild, validate, plan the merge; nothing written) that shows a summary, then **Import**, which re-plans inside one Dexie transaction and writes all or nothing | §5 | D-09, N-07 |
| 4 | Merge rule for an id that already exists: deleted wins (D-05); higher server `rev` wins only when the phone's copy has no unsynced change (D-04, never true in Phase 1); untouched seed records (Home, home zone) and unreadable local records take the file's copy; otherwise **this phone's copy is kept**. Clocks (`updatedAt`) are never used | §6, ADR 0027 | D-04, D-05, D-09 |
| 5 | CSV is export only: one file, one row per entry (tombstones included, `deleted` column), home-zone and UTC times, stored codes and amounts as entered; every cell quoted and formula-neutralised | §3, ADR 0027 | D-09, D-10, D-11, P-09 |
| 6 | Saving on iOS: two taps (Export prepares the file, Save opens the share sheet with `navigator.share({ files })`); fallback is an `<a download>` link. The screen tells the parent to choose Save to Files, On My iPhone | §7, ADR 0027 | D-09, P-09 |
| 7 | Limits: an import file of at most 25 MiB, at most 60,000 entries in the file and after the merge; refused before reading when too big | §5.3 | N-10 |
| 8 | No file text ever reaches the page, the console or an error message: problems are reported as table, record number, known kind, field and code; the summary shows only counts, dates and a pattern-checked app version | §8, §10 | P-09 |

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
  table (`deviceId`, `units`, `persisted`, `ratingSkipped`, `lastBackupAt`).
  Those belong to one phone; a restore keeps the new phone's own values.
- Each record is rebuilt from the fixed field list of its table
  (data-model §2.2, §2.5) in that canonical order, so stray stored keys are
  not exported and two exports of the same data are byte-equal apart from
  `exportedAt`.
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
rebuilding it (§5.4), it passes its validator in `'import'` mode:
`validateEntry`, `validatePlace` or `validateSharedSetting` (new, §5.5).
Import mode skips only the "not in the future" checks (data-model §5.1), so
the result does not depend on the clock.

### 2.3 Unreadable stored records (quarantine)

A record that fails validation on the phone (a bug, a tampered store, or a
record kept byte-equal by the v2 upgrade, data-model §7.3.3) is not dropped
and does not stop the export:

- It goes into `unreadable` as `{ table, record }`, where `record` is
  `toJsonSafe(stored minus dirty/localSeq)`:
  - plain objects and arrays are copied (at most depth 16; at most 200 keys
    per object and 1,000 items per array; beyond that the value becomes the
    string `"[truncated]"`);
  - strings, booleans and `null` are copied; numbers are copied when finite,
    else `null`;
  - a `Date` becomes its epoch ms; any other value IndexedDB can hold
    (`BigInt`, `Map`, `Set`, `Blob`, `ArrayBuffer`, typed arrays) becomes
    `"[unsupported]"`; a cycle becomes `"[cycle]"`;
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

- One file, one row per entry, every entry including tombstones
  (`deleted = true`) and running timers (`running = true`, end columns
  empty). Rows sorted like the JSON (`start`, then `id`).
- Entries only. Places and shared settings are reference data; each entry
  already carries its location name snapshot, and the full set is in the
  JSON. Unreadable records (§2.3) are not in the CSV; the screen counts them.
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
| 4 | `deleted` | `true` / `false` [D-05] | all |
| 5 | `running` | `true` / `false` [F-04] | all |
| 6 | `day_home` | `YYYY-MM-DD`, home day of `start` (`dayKeyOf`) [D-11] | all |
| 7 | `start_home` | `YYYY-MM-DD HH:mm` (24 h) in the home zone [D-11] | all |
| 8 | `end_home` | same for `end`; empty when no end | all |
| 9 | `home_zone` | the home zone used for columns 6–8 (e.g. `America/New_York`) | all |
| 10 | `start_utc` | ISO 8601 UTC with ms, e.g. `2027-01-15T02:00:00.000Z` [D-10] | all |
| 11 | `start_zone` | `startZone` | all |
| 12 | `start_local` | `YYYY-MM-DD HH:mm` in `startZone` (the phone's local time) [D-11] | all |
| 13 | `end_utc` | as 10, empty when no end | all |
| 14 | `end_zone` | `endZone`, empty when no end | all |
| 15 | `end_local` | as 12 in `endZone`, empty when no end | all |
| 16 | `duration_min` | `(end − start) / 60000` from UTC [D-10]; empty for points, running entries and bottles without end | sleep, breast feed |
| 17 | `location_name` | `location.name` (user text) | all |
| 18 | `location_place_id` | `home`, a UUID, or empty for a typed place | all |
| 19 | `comment` | user text, line breaks kept | all |
| 20 | `milk` | `breast_milk`, `formula` | bottle |
| 21 | `amount_value` | as entered | bottle, solids |
| 22 | `amount_unit` | `oz`, `ml`, `scale` (solids only) — as entered, never converted [F-13, ADR 0008] | bottle, solids |
| 23 | `left_min` | `sideMs(left) / 60000`; empty while running | breast feed |
| 24 | `right_min` | same for right | breast feed |
| 25 | `feeding_min` | `feedingMs / 60000` (gaps excluded); empty while running | breast feed |
| 26 | `segments` | each segment as `side startUtc startZone endUtc endZone`, segments joined by `; `; an open end is `-` (e.g. `left 2027-01-15T02:00:00.000Z America/New_York 2027-01-15T02:10:00.000Z America/Chicago; right 2027-01-15T02:10:00.000Z America/Chicago - -`) | breast feed |
| 27 | `rating` | 1–5 or empty [F-15] | sleep |
| 28 | `settle_min` | whole minutes or empty [F-17] | sleep |
| 29 | `food` | food name (user text) [F-18] | solids |
| 30 | `liking` | 1–5 or empty | solids |
| 31 | `reaction` | `none`, `s`, `m`, `l` | solids |
| 32 | `mixed_with` | `nothing`, `formula`, `breast_milk`, `other` or empty | solids |
| 33 | `created_by` | device UUID [F-09] | all |
| 34 | `created_by_name` | the `parentName:<createdBy>` setting when set and valid, else empty (user text) [F-09] | all |
| 35 | `created_at_utc` | ISO UTC | all |
| 36 | `updated_at_utc` | ISO UTC | all |
| 37 | `rev` | server revision or empty [D-04] | all |
| 38 | `schema_version` | record `schemaVersion` [N-07] | all |

Columns 29–32 (solids) and the `scale` unit exist from the first #12 release
(version 1); they stay empty until #33 ships solids. This keeps the header
stable across the v1 → v2 step and matches `solids.md` §8.2 and D-09.8.

Zone names never contain spaces or `;`, so the `segments` cell can be split
by a person or a script without ambiguity.

### 3.3 Formula neutralising and quoting [P-09, decision 79]

`csvCell(value: string): string`:

1. If the value's first character is one of `=`, `+`, `-`, `@`, TAB (U+0009),
   CR (U+000D), or the full-width `＝` (U+FF1D), `＋` (U+FF0B), `－` (U+FF0D),
   `＠` (U+FF20), prefix it with `'` (U+0027).
2. Double every `"`; wrap the result in `"`.

The rule is applied to **every cell**, not a list of user-text columns, so a
future column cannot miss it. App-made values never start with those
characters (UUIDs, ISO dates, zone names and the non-negative numbers start
with a letter or digit), so in practice only user text (`location_name`,
`comment`, `food`, `created_by_name`) changes. The CSV is an export for
reading; the apostrophe is visible in some apps and is accepted for safety.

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
  3. buildExport(snapshot, { now, deviceId, appVersion, schemaVersion: SCHEMA_VERSION })   (pure)
       per record: drop dirty/localSeq → rebuild (§5.4) → validate ('import')
         ok   → entries / places / sharedSettings (canonical order)
         fail → unreadable[] (toJsonSafe of the stored record)
       sort; counts { entries by kind, deleted, running, places, settings, unreadable }
  4. text = JSON.stringify(file)
  5. self-check: checkImportText(text, { limits: 'none' }) must succeed and its counts
     must equal step 3's (catches a serialising bug before the parent relies on the file);
     on failure → state = failed ("Couldn't make the file. Nothing was saved.")
  6. blob = new Blob([text], { type: 'application/json' }); name = exportFileName(now, homeZone, 'json')
  7. state = ready: file name, size, counts, unreadable warning; buttons [Save file] [Cancel]
Tap "Save file"  (a fresh user gesture, so iOS allows the share sheet)
  8. saveFile(blob, name)  (§7)
       'shared'     → deviceMeta.lastBackupAt = now (JSON only); state = saved
       'downloaded' → same; state = saved (with the download hint)
       'cancelled'  → state = ready ("Not saved.")
       'failed'     → state = ready ("Couldn't open the share sheet. Try Download instead." + [Download])
```

- Nothing is written to entries, places or settings by an export.
  `deviceMeta.lastBackupAt` (device-local, not exported, not synced) is the
  only write, and only after a JSON save that was not cancelled. Settings
  shows "Last backup file: Dec 10, 9:30 AM" or "No backup file yet" [vv-plan
  risk "iOS clears web app storage": Phase 1 regular manual export].
- Time: reading, building and stringifying 15,000 entries is well under 2 s
  on an iPhone 15; the screen shows "Preparing…" and the UI yields a frame
  before starting.
- The export never fails because of data: unreadable records are
  quarantined. It fails only on a storage read error or the self-check.
- Export has no size limit. If the file has more than `IMPORT_MAX_ENTRIES`
  entries (only possible far beyond N-10's budget) the ready state adds "This
  file is larger than this app can import."

### 4.2 File names

`exportFileName(now, homeZone, ext)` → `baby-tracker-YYYY-MM-DD-HHmm.json` or
`.csv`, the local time in the home zone (e.g.
`baby-tracker-2026-12-10-0930.json`). No names, no device id, nothing
personal. Both patterns are in `.gitignore` (`baby-tracker-*.json`, `*.csv`).

---

## 5. Import flow [D-09, N-07, D-04, D-05, N-10]

### 5.1 Overview

```
#/settings/import
  [Choose file] ── File ──▶ readPickedFile(file)            ui/files.ts
                              size 0 / > IMPORT_MAX_BYTES → refused (not read)
                              file.text()
                 ── text ──▶ checkImportText(text)          io/import-check.ts (pure)
                              envelope gate → per record: version, migrate, rebuild, validate
                              duplicates, running timers in the file
                              → CheckedFile | Refusal
                 ── CheckedFile ──▶ backupRepo.planImport(checked)     repo/backup.ts
                              read-only transaction: bulkGet the file's ids/keys + running entries
                              planMerge(checked, locals)    io/merge.ts (pure)
                              → ImportPlan (summary + outcomes) | Refusal (running-conflict, storage-limit)
                 ── summary shown; nothing written (the dry run) ──
  [Import N new …] ──▶ backupRepo.applyImport(checked, plan)
                              ONE rw transaction over entries, places, sharedSettings:
                                bulkGet again → planMerge again → outcomes must equal plan's
                                else abort ("Your data changed …")
                                re-validate each record to write; bulkAdd inserts; bulkPut replacements
                              commit → done | any error → abort, nothing written
```

Steps 1 to 9 below with no write are the dry run of data-model §7.1. The
backup gate (`solids.md` §10.1) is: the saved file, picked from On My iPhone,
passes the dry run.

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
  | 'bad-envelope' | 'too-many-records' | 'bad-records'
  | 'running-conflict' | 'storage-limit' | 'changed' | 'write-failed';

interface RecordProblem {                   // app values only; never text from the file
  table: 'entries' | 'places' | 'sharedSettings';
  index: number;                            // position in the file's array, 0-based
  kind: EntryKind | null;                   // only when the record's kind is a known kind
  field: string;                            // an app field path from the validators ('end', 'details.segments', 'key', …)
  code: string;                             // an app issue code ('not-integer', 'duplicate', 'newer-record', …)
}
```

Order (each step stops at the first file-level problem):

1. (UI, before reading) `file.size === 0` → `empty`; `file.size >
   IMPORT_MAX_BYTES` → `too-big`. The file is not read.
2. Strip one leading U+FEFF. `JSON.parse` inside `try`; any throw →
   `not-json`. The parser's message is discarded (WebKit's message can quote
   the file's text).
3. The top level must be a plain object with `format === EXPORT_FORMAT`,
   else `not-export`.
4. **Version gate, before any record is read** [N-07]: `schemaVersion` a
   whole number greater than `SCHEMA_VERSION` → `newer` ("made by a newer
   version of this app; update the app first"). Not a whole number ≥ 1 →
   `bad-version`.
5. `entries`, `places`, `sharedSettings` must be arrays; `unreadable` absent
   or an array → else `bad-envelope`. Lengths above `IMPORT_MAX_ENTRIES`,
   `IMPORT_MAX_PLACES`, `IMPORT_MAX_SETTINGS`, `IMPORT_MAX_UNREADABLE` →
   `too-many-records`.
6. Envelope metadata is informational: `exportedAt` (safe integer ≥
   `EARLIEST_TIME_MS`), `exportedBy` (UUID v4) and `appVersion` (matches
   `/^[0-9A-Za-z.+-]{1,40}$/`) become `null` when they do not fit. They never
   refuse a file.
7. Per record, for each table (all records are checked, so the list is
   complete):
   1. Not a plain object → problem `record/not-object`.
   2. Its own `schemaVersion` must be a whole number from 1 to the
      envelope's `schemaVersion` → else `schemaVersion/newer-record` or
      `schemaVersion/bad-version` (data-model §7.1 rule 3).
   3. `migrateRecord(record, table, record.schemaVersion)` — from the
      record's own version, not the envelope's. A throw → `record/migrate-failed`.
   4. Rebuild (§5.4). User text is not cleaned; omitted fields are not
      filled.
   5. Validate in `'import'` mode (§5.5). Each issue → a problem with the
      validator's `field` and `code`.
8. `unreadable` items are counted, never read further and never imported.
9. File-level record rules (problems, not new reasons):
   - two entries with the same `id`, two places with the same `id`, two
     settings with the same `key` → `id/duplicate` (`key/duplicate`);
   - more than one non-deleted running entry of one kind in the file →
     `running/duplicate-timer` (the repository allows one per kind,
     data-model §2.4).
10. Any problem → `{ reason: 'bad-records' }`. **The whole file is refused**;
    nothing is partly imported [D-09, data-model §7.1].

Note on step 4: because the gate runs before any record is touched, a v2
export opened by a v1 app is refused cleanly at the version, not on its
first solids record (`solids.md` §8.1, ADR 0024).

### 5.3 Limits [N-10]

```ts
// src/io/limits.ts
export const IMPORT_MAX_BYTES      = 25 * 1024 * 1024;  // 25 MiB; 2 years ≈ 7 MB
export const IMPORT_MAX_ENTRIES    = 60_000;            // 4 × the 2-year estimate (S-08)
export const IMPORT_MAX_PLACES     = 1_000;
export const IMPORT_MAX_SETTINGS   = 1_000;             // homeZone, tempLocation, parentName:* only
export const IMPORT_MAX_UNREADABLE = 10_000;
export const TOTAL_ENTRIES_MAX     = 60_000;            // entries on the phone after the merge
export const PROBLEMS_SHOWN_MAX    = 50;
```

Why: data-model §4.4 budgets about 1 KB per stored entry, so 60,000 entries
is about 60 MB, leaving room under N-10's 100 MB for places, settings and the
app shell cache. The file size is checked before reading, so a huge or
hostile file never reaches `JSON.parse`. Tests may inject smaller limits.

### 5.4 Rebuild (shared with the repository) [decision 32, P-09]

The importer and the repository use one set of pure rebuild functions, so an
imported record goes through exactly the rules a user write does:

```ts
// src/domain/rebuild.ts (pure; new)
export function rebuildEntry(raw: unknown): unknown;     // fixed field list of §2.2, in order
export function rebuildPlace(raw: unknown): unknown;     // fixed field list of §2.5
export function rebuildSetting(raw: unknown): unknown;   // { key, value, schemaVersion, updatedAt, rev }
export function cleanDetails(kind: unknown, d: unknown): unknown;   // moved from repo/entries.ts, unchanged
```

- Fields are read only as own properties (`Object.hasOwn(raw, f) ? raw[f] :
  undefined`) and written into a fresh object literal. Keys named
  `__proto__`, `constructor` or `prototype` in the file are never read, so
  they cannot reach a prototype or the store.
- `location` → `{ placeId, name }`; `details` → `cleanDetails(kind, …)`, which
  keeps exactly the per-kind keys (diaper, sleep, bottle, solids). For a
  breast feed: `{ method: 'breast', segments: segments.map(s => ({ side,
  start, startZone, end, endZone })) }` — **without** the repository's zone
  filling (`completeSegments` fills omitted zones for user input; import
  does not, so a missing zone fails validation).
- Setting values: `homeZone` → the value as is; `tempLocation` → `null` or
  `{ placeId, name }`; `parentName:*` → the value as is.
- Nothing is normalised: an un-normalised name, food or comment fails
  validation (`not-normalized`) instead of being changed silently
  (decision 94, `solids.md` §8.1).
- A field that is missing stays `undefined` and fails validation (no
  defaults: an omitted `reaction` is not filled with `none`).
- `repo/entries.ts` imports `cleanDetails` from here; its behaviour for user
  writes does not change.

### 5.5 Validators [D-09, F-09, F-16, F-19]

- Entries: `validateEntry(e, { now, mode: 'import' })` (data-model §5.1).
- Places: `validatePlace` in import mode, plus one rule for both modes: the
  `home` place cannot be a tombstone (`deleted/home-permanent`); the
  repository never writes one (`removePlace` refuses it).
- Shared settings: new `validateSharedSetting(s, ctx)` in
  `src/domain/validate.ts`:

  | Field | Rule (code) |
  | --- | --- |
  | `key` | `homeZone`, `tempLocation`, or `parentName:` + a lowercase UUID v4 (`unknown-key`) |
  | `value` (homeZone) | `isValidZone` (`bad-zone`) |
  | `value` (tempLocation) | `null`, or exactly `{ placeId, name }` that `parseTempLocation` accepts (`bad-value`) |
  | `value` (parentName) | a place-name-rule string: normalised, 1–80 chars, a visible character (`not-normalized`, `length`, `no-visible`) |
  | `schemaVersion` | equals `SCHEMA_VERSION` after migration (`mismatch`) |
  | `updatedAt` | safe integer ≥ `EARLIEST_TIME_MS` |
  | `rev` | null or a positive integer (`bad-rev`) |

  An unknown key is a problem, not a silent skip: this app only ever writes
  those keys, and a file at a version this app knows cannot hold others.

- **Required repository change (small):** `setParentName` today only trims.
  It must normalise like a place name (`normalizePlaceName`, visible
  character, 1–80), so a name the app stores always passes the import rule.
  No UI writes parent names yet (F-09's display is #11), so no stored data is
  affected.

### 5.6 Plan and summary (dry run, no writes)

```ts
// src/io/merge.ts (pure)
export function planMerge(checked: CheckedFile, locals: LocalSnapshot, limits?: ImportLimits): PlanResult;

interface LocalSnapshot {             // read by backupRepo in one read-only transaction
  entries: Map<Uuid, unknown>;        // stored records with the file's ids (raw, incl. dirty/localSeq)
  places: Map<string, unknown>;
  sharedSettings: Map<string, unknown>;
  runningLocal: unknown[];            // stored entries with running = 1 (any id)
  entryCount: number;                 // entries.count()
}
type Outcome = 'new' | 'updated' | 'unchanged' | 'skipped';
type Reason  = 'tombstone' | 'newer-rev' | 'seed' | 'local-unreadable'        // why 'updated'
             | 'local-differs' | 'local-deleted' | 'temp-default';           // why 'skipped'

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
  newDeleted: number;          // tombstones among the new entries (kept deleted)
  willDelete: number;          // live entries/places on this phone that the file marks deleted
  keptLocal: number;           // skipped because this phone's copy differs
  unreadableInFile: number;
  nothingToDo: boolean;        // every outcome is 'unchanged' or 'skipped'
}
type PlanResult = { ok: true; plan: ImportPlan } | { ok: false; refusal: Refusal };
```

After the outcomes are known, two checks can refuse the import:

- **Running conflict**: after the merge, more than one non-deleted, valid
  running entry of one kind (`sleep`, `feed`) would exist (for example this
  phone runs sleep A and the file has a different running sleep B) →
  `running-conflict` ("A timer is running on this phone and another one in
  the file. Stop the timer on this phone, then check the file again.").
- **Storage**: `entryCount + new entries > TOTAL_ENTRIES_MAX` →
  `storage-limit` [N-10].

### 5.7 Apply (all or nothing)

`backupRepo.applyImport(checked, plan)`:

1. One `rw` transaction over `entries`, `places`, `sharedSettings`. Nothing
   inside awaits anything other than Dexie (all checks are already done), so
   Dexie keeps the transaction open.
2. Read the locals again and run `planMerge` again. If any outcome differs
   from the dry run's (another tab logged an entry with one of the ids, a
   timer was started, a setting changed) → throw; the transaction aborts and
   the screen says "Your data changed while you were looking. Nothing was
   imported. Check the file again." (`changed`).
3. Re-validate every record about to be written (defence in depth: the
   repository never writes a record it has not validated, even if a caller
   built a plan by hand).
4. `new` → `bulkAdd({ ...record, dirty: 1, localSeq: 1 })`. `add`, not `put`,
   so an id that appeared meanwhile fails loudly instead of overwriting.
5. `updated` → `bulkPut({ ...fileRecord, dirty: 1, localSeq: next })` where
   `next = local.localSeq + 1` when that is a safe integer, else 1.
6. `unchanged` and `skipped` → no write; the stored record, including
   `updatedAt`, `dirty` and `localSeq`, stays byte-equal.
7. Commit. Any error in 2–5 aborts the whole transaction: no record is
   written [D-09].

Imported records keep the file's `rev`, `createdBy`, `createdAt` and
`updatedAt` (display only). `dirty = 1` on every written record so Phase 2
pushes them (ADR 0009); Phase 2 may refine this for records that already
carry a `rev` (§9). `deviceMeta` is never written by an import.

After a commit, `liveQuery` screens refresh by themselves (S-13). Undo:
an import is not undoable (N-09 covers single entry actions; the dry run and
the summary are the safeguard). When #11 builds `undoLast`, a successful
import must empty the undo slot (hook: `entryRepo.forgetUndo()`), so an
older undo token cannot write back over an imported tombstone.

---

## 6. Merge rule for ids that already exist [D-04, D-05, D-09]

Phase 1 has no server, so `rev` is `null` on both sides and D-04's revision
order cannot say which copy is newer; D-04 also forbids using phone clocks.
The rule therefore uses only facts that do not depend on a clock:

Equality: the file record and the local record (rebuilt, `dirty`/`localSeq`
removed) are compared as canonical JSON of the synced fields.

| # | Local copy (same id or key) | File copy | Outcome | Why |
| --- | --- | --- | --- | --- |
| 1 | none | any (live or tombstone) | **new**: inserted as in the file | nothing to resolve |
| 2 | equal | equal | **unchanged** | — |
| 3 | unreadable (fails validation) | valid | **updated** (`local-unreadable`) | recovery from a good backup; the file's copy is the only readable one |
| 4 | tombstone | live | **skipped** (`local-deleted`) | D-05: a delete does not reappear |
| 5 | live | tombstone | **updated** (`tombstone`): the file's tombstone replaces it | D-05: deletes propagate. Exception: a place that is this phone's temporary default → **skipped** (`temp-default`), as `removePlace` refuses it (F-19) |
| 6 | tombstone | tombstone, other fields differ | **unchanged** | deleted either way; keep local bytes |
| 7 | seed, untouched: place `home` or setting `homeZone` with `localSeq = 1` and `rev = null` | differs | **updated** (`seed`) | the value `openDb` seeded on a fresh phone is not a parent's choice; without this a restore would keep "Home"/Eastern instead of the backup's values (D-09 round trip) |
| 8 | both `rev` set, file `rev` > local `rev`, local `dirty = 0` | differs | **updated** (`newer-rev`) | D-04 order by server revision; never true in Phase 1 (every record is dirty), kept so Phase 2 data merges right |
| 9 | anything else (differs) | differs | **skipped** (`local-differs`): this phone's copy is kept | no clock-free signal says the file is newer; the phone's copy is what the parents see and may hold edits made after the backup |

Rows are tried in order; the first match wins. Rows 4 and 5 are checked
before row 7 and 8, so a tombstone always wins (D-05; Q9: tombstones are
final once synced).

Typical cases:

- Restore onto a wiped or new phone: everything is row 1, plus row 7 for the
  seeded Home and home zone → the phone ends up identical to the backup
  (vv-plan D-09: "Export JSON, wipe, import; data identical").
- Re-checking a fresh backup on the same phone (the backup gate): everything
  is row 2 → "Everything in this file is already on this phone."
- Importing an older backup after more logging: new entries since the
  backup are untouched; entries edited since are row 9 (kept); entries
  deleted since stay deleted (row 4); nothing is lost.

Places with a different id but the same name (ADR 0021 matching) are both
kept: entries link to places by id, and merging ids would rewrite entries.
The Settings list then shows the name twice; the parent can remove one.

---

## 7. Saving and picking files on the iPhone [D-09, P-09, P-01]

```ts
// src/ui/files.ts (DOM glue; no fetch, no URL literal)
export type SaveResult = 'shared' | 'downloaded' | 'cancelled' | 'failed';
export async function saveFile(blob: Blob, name: string, opts?: { preferDownload?: boolean }): Promise<SaveResult>;
export async function readPickedFile(file: File, maxBytes: number):
  Promise<{ ok: true; text: string } | { ok: false; reason: 'empty' | 'too-big' | 'read-failed' }>;
```

- `saveFile`: `const f = new File([blob], name, { type: blob.type })`. If
  `navigator.canShare?.({ files: [f] })` → `navigator.share({ files: [f] })`:
  resolved → `shared`; `AbortError` → `cancelled`; other error → `failed`.
  Otherwise (or `preferDownload`) → `URL.createObjectURL(f)`, a temporary
  `<a download="name">` clicked and removed, `revokeObjectURL` after 60 s →
  `downloaded`.
- `navigator.share` must run inside a user gesture; iOS rejects it when async
  work (reading the database) came first. Hence two taps: Export prepares,
  Save shares (§4.1).
- The share sheet is the iPhone's own UI; it sends nothing by itself. It
  also offers Mail, Messages, AirDrop and iCloud Drive; the app cannot hide
  them. The ready state says: "In the share sheet choose **Save to Files**,
  then **On My iPhone**. Don't choose iCloud Drive, Mail or Messages: they
  copy the file off this phone." [P-09; `solids.md` §10.1 asks for On My
  iPhone.]
- Download fallback (desktop browsers, tests, or a share failure): Safari
  saves downloads where Settings › Safari › Downloads points, which is
  iCloud Drive by default. The fallback text says: "Check where your
  browser saves downloads, and keep the file on this phone."
- Picking: `<input type="file" accept=".json,application/json">` (iOS shows
  the Files picker; On My iPhone is one of its locations). `readPickedFile`
  checks `size` first and reads with `file.text()`. No `fetch` of a blob URL
  (P-09.S1, and the CSP's `connect-src 'none'` would block it anyway).
- CSP (ADR 0018) is unchanged: a blob download and the share sheet are not
  connections; `form-action 'none'` is fine because the file input is never
  submitted.

---

## 8. UI [D-09, N-01, N-02, P-09]

### 8.1 Wireframe: Settings › Data (new section, below Location)

```
┌─────────────────────────────────────┐
│ Settings                            │
│ …Location section (#5)…             │
│                                     │
│ Data                                │
│ Last backup file: Dec 10, 9:30 AM   │  (or "No backup file yet")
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
disabled) → `ready` (name, size, counts, unreadable warning, hint, Save /
Cancel) → `saving` (share sheet open) → `saved` ("Saved. Keep it under On My
iPhone. You can check it with Import a backup.") or back to `ready` ("Not
saved.") / `failed` ("Couldn't make the file. Nothing was saved." or
"Couldn't open the share sheet." + [Download]). The wireframe's "sync status"
line is Phase 2.

### 8.2 Wireframe: Import a backup (`#/settings/import`)

```
┌─────────────────────────────────────┐
│ ‹ Settings      Import a backup     │
│ Pick a backup file (.json) made by  │
│ this app. Nothing changes until you │
│ confirm.                            │
│ [ Choose file ]                     │
├─ checking ──────────────────────────┤
│ Checking the file… Nothing is       │
│ changed yet.                        │
├─ summary ───────────────────────────┤
│ Backup from this phone              │
│ Exported Dec 10, 9:30 AM · app 0.4.0│
│            New  Updated Here  Kept  │
│ Feeds        3     0    120    0    │
│ Sleep        1     0     64    0    │
│ Diapers      5     0    210    0    │
│ Solids       0     0      0    0    │  (row only for kinds this app knows)
│ Places       0     0      3    0    │
│ Settings     0     0      2    1    │
│ The file has 4 deleted entries;     │
│ they stay deleted.                  │
│ 2 entries on this phone will be     │
│ marked deleted, as in the file.     │
│ 1 setting differs on this phone;    │
│ this phone's is kept.               │
│ [ Import 9 new entries ]  [ Cancel ]│
│  — or, when nothing to do —         │
│ Everything in this file is already  │
│ on this phone. [ Done ]             │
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
│ Imported: 9 new, 2 marked deleted.  │
│ [ Done ]                            │
│ Nothing was imported. <reason> [Check again] │
└─────────────────────────────────────┘
```

States (`src/ui/view/import-vm.ts`, pure): `pick` → `checking` → `refused`
| `summary` → `importing` → `done` | `failed`. Leaving at any point before
`importing` discards the check; nothing was written. Leaving during
`importing` does not cancel the transaction (it commits or aborts as a whole).
Column headings: New, Updated, Already here ("Here"), Kept this phone's
("Kept"). The Import button names what it does ("Import 9 new entries", or
"Import 9 new entries, 2 deletions"); it is hidden when `nothingToDo`.

Reason texts (app text only):

| Reason | Text |
| --- | --- |
| `empty` | "The file is empty." |
| `too-big` | "The file is larger than 25 MB. This app can't import it." |
| `not-json`, `not-export` | "This isn't a backup file from this app." |
| `newer` | "This file was made by a newer version of the app. Update the app (close and reopen it), then try again." |
| `bad-version`, `bad-envelope` | "The file is damaged." |
| `too-many-records`, `storage-limit` | "The file has more entries than this app can keep on the phone." |
| `bad-records` | "Some records in the file can't be read." + the problem list |
| `running-conflict` | "A timer is running on this phone and another one in the file. Stop the timer on this phone, then check the file again." |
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
- Nothing from the file is shown except numbers, a date formatted by the
  app, and `appVersion` after the §5.2 pattern check (in a `<bdi>`). Comments,
  names, foods, keys, kinds the app does not know, and parser messages are
  never shown, logged (`console`) or put in an `Error` message.
- DOM only through `h()`, `textContent` and text nodes (ADR 0012); the
  P-09.S2 scan (no `innerHTML`, …) covers the new files.
- Touch targets ≥ 60 px, dark mode via the existing tokens [N-01, N-02]. The
  summary table is a real `<table>` with header cells for VoiceOver.

### 8.4 Routing

`parseRoute('#/settings/import')` → `{ name: 'import' }`; `formatRoute`
the reverse. Back goes to `#/settings`. The bottom nav keeps Settings
selected.

---

## 9. Phase 2 notes (nothing built) [D-02, D-04, D-08]

- The build plan's Phase 2 exit ("Phase 1 data imported with no loss") uses
  this envelope: the Pi gets an import endpoint (Python) with the same gate,
  per-record migration, rebuild, validation and the §6 rules, and assigns
  `rev` to every record it accepts. Server-side text rules: `solids.md` §9.
- Records that already carry a `rev` may be imported with `dirty = 0`
  instead of 1 once a server exists; decide in the Phase 2 sync design.
- Rows 8 and 9 of §6 then become real: a clean local copy with a lower `rev`
  takes the file's; a dirty local copy is kept and the server decides when it
  is pushed (D-04).

---

## 10. Security and privacy notes [P-01, P-09, D-09, N-10]

- **Untrusted input.** An import file is treated as hostile: size checked
  before reading; `JSON.parse` only (no `eval`, no reviver that builds
  objects from keys); every record rebuilt from a fixed field list with own
  property reads, so `__proto__`/`constructor` keys cannot pollute prototypes
  or reach the store; then the same validators as user writes; whole file
  refused on any problem; one transaction.
- **Version gate first.** A file from a newer app is refused before any
  record is read or migrated (N-07; the #38 guard does the same for a
  database).
- **No text echo.** Problems carry app codes only; the parser's message is
  dropped (WebKit quotes input in it); no file text in the DOM, `console`, or
  error messages (P-09.S12 rule, extended as P-09.S21).
- **CSV injection.** Every cell neutralised and quoted (§3.3; decision 79).
- **No network.** Export and import use `Blob`, `File`, `File.text()`,
  `navigator.share` and a blob download link only. No `fetch`, no
  `XMLHttpRequest`, no URL to any host; `src/io/` is pure and has no DOM.
  The CSP (`connect-src 'none'`) is the runtime backstop.
- **Where files go.** The app cannot control the share sheet's targets or
  Safari's download folder; the screen steers to On My iPhone (§7). Exports
  are personal data and are never committed: `.gitignore` covers
  `baby-tracker-*.json`, `*export*.json` and `*.csv`; test fixtures are
  synthetic only (ADR 0001).
- **What the file holds.** All entries, place names, the home zone,
  temporary default and parent display names, the exporting phone's
  `deviceId` and the app version. No `deviceMeta`, no secrets (Phase 1 has
  none; Phase 2's device token lives in `deviceMeta` and is therefore never
  exported).
- **iPhone backups.** If iCloud Backup is on, iOS may include On My iPhone
  files (and website data) in the phone's iCloud backup. The app cannot
  change that; it is an open question for the PO (§12).
- **Denial of service.** Size and count caps (§5.3); the problem list is
  capped at 50; `toJsonSafe` caps depth and width; validation is linear.
- **Integrity of the merge.** The confirm step re-plans inside the write
  transaction and aborts if anything changed; `bulkAdd` for new records;
  `deviceMeta` untouched; tombstones never cleared by an import.

---

## 11. Module layout

```
src/domain/rebuild.ts (new, pure)   rebuildEntry, rebuildPlace, rebuildSetting, cleanDetails (moved)
src/domain/validate.ts              + validateSharedSetting; validatePlace: home cannot be deleted
src/repo/entries.ts                 imports cleanDetails from domain/rebuild (no behaviour change)
src/repo/settings.ts                setParentName normalises like a place name (§5.5)
src/io/ (new, pure; no Dexie, no DOM)
  envelope.ts                       EXPORT_FORMAT, ExportFile, CheckedFile, Refusal, RecordProblem types
  limits.ts                         §5.3 constants
  json-safe.ts                      toJsonSafe (§2.3)
  export-json.ts                    buildExport(snapshot, meta) → { file, counts }
  export-csv.ts                     buildCsv(snapshot, { homeZone, parentNames }) → { text, counts }; csvCell
  import-check.ts                   checkImportText (§5.2)
  merge.ts                          planMerge (§5.6, §6)
  file-names.ts                     exportFileName
src/repo/backup.ts (new)            createBackupRepository(db, deps):
                                      readSnapshot(), planImport(checked), applyImport(checked, plan),
                                      getLastBackupAt(), setLastBackupAt(at)
src/ui/files.ts (new)               saveFile, readPickedFile (§7)
src/ui/view/export-vm.ts (new, pure) export panel states and texts
src/ui/view/import-vm.ts (new, pure) import states, summary rows, problem rows, reason texts
src/ui/screens/settings.ts          + Data section (§8.1)
src/ui/screens/import.ts (new)      #/settings/import (§8.2)
src/ui/router.ts, context.ts        + route { name: 'import' }
tests/fixtures/exports/             v1-sample.json (exists, frozen); hostile/damaged samples are built
                                    in test code, not committed as files
```

`deviceMeta` gains one key, `lastBackupAt: UtcMs` (device-local, never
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
export function buildCsv(s: Snapshot, o: { homeZone: IanaZone }): { text: string; counts: ExportCounts };
  // parent names are read from s.sharedSettings
export function exportFileName(now: UtcMs, homeZone: IanaZone, ext: 'json' | 'csv'): string;

interface BackupRepository {
  readSnapshot(): Promise<Snapshot>;
  planImport(checked: CheckedFile): Promise<PlanResult>;                       // read-only
  applyImport(checked: CheckedFile, plan: ImportPlan): Promise<{ ok: true; summary: ImportSummary } | { ok: false; refusal: Refusal }>;
  getLastBackupAt(): Promise<UtcMs | null>;
  setLastBackupAt(at: UtcMs): Promise<void>;
}
```

---

## 12. Open questions for the product owner

1. **Merge rule (ADR 0027).** When the file and the phone both hold an entry
   with different content, the phone's copy is kept (no clock says which is
   newer; D-04). Deletions in the file are applied (D-05). Is "phone wins,
   deletes win" right, rather than "file wins"? Proposed: yes.
2. **CSV content.** The CSV holds every entry (with deleted ones marked) but
   not the places list or settings (those are in the JSON), and amounts are
   as entered (a day with oz and ml bottles shows both units, no converted
   column). Is that enough for a spreadsheet? Proposed: yes; a converted
   amount column can be added later.
3. **iCloud Backup.** On My iPhone files (and the app's own storage) can be
   included in the phone's iCloud backup when that is on. Accept that, or
   should the parents turn iCloud Backup off for this? The app cannot
   control it.

No conflict with a requirement. Notes for the PM:

- D-09 "Export all data to CSV/JSON" is read as: JSON has all data; CSV has
  all entries. If the PO wants places/settings in the CSV too, that is a
  second CSV file, not a requirement change.
- `solids.md` §8.2 recommended leaving tombstones out of the CSV; this design
  follows the later security agreement and includes them with a `deleted`
  column. `solids.md` said #12 decides this.
- BKP-01/BKP-02 are the Phase 2 Pi backup cases and are not part of #12. The
  Phase 1 backup evidence is D-09.M1 (and the solids backup gate).
- D-09.6 to D-09.8 need the solids kind; they are written when #33 lands. #12
  builds the hooks (kind-generic rebuild and validation, solids CSV columns).

---

## 13. Testable behaviours

Naming: ID first, e.g. `test('D-09.9 a newer envelope is refused before any
record is read', …)`. Levels: **V** = Vitest (Node, fake-indexeddb, fake
`now`/`zone`/`uuid`, unit suite run under `TZ=UTC` and `TZ=Asia/Kolkata`);
**P** = Playwright, WebKit, iPhone 15 profile, `timezoneId:
'America/New_York'`, raw IndexedDB reads in `page.evaluate`; **I** =
inspection/source scan; **M** = manual on the iPhone. All data synthetic.

Existing IDs kept from data-model §10: D-09.1, D-09.2, D-09.4, D-09.5;
D-09.3 is revised below. D-09.6 to D-09.8 are in `solids.md` §13.

### Export (V)

| ID | Behaviour |
| --- | --- |
| D-09.1 | (existing) The export has `format`, `schemaVersion = SCHEMA_VERSION`, `exportedAt = now()`, `exportedBy = deviceId`, `appVersion`; all entries including tombstones and a running timer; all places (including a removed one) and shared settings; no `dirty`/`localSeq` anywhere; no `deviceMeta` value (deviceId appears only as `exportedBy`/`createdBy`) |
| D-09.11 | Canonical shape: each exported entry's keys are exactly the §2.2 list in order (a stored unknown top-level, `details`, `location` and segment key is not exported); entries sorted by `start` then `id`, places `home` first then by `id`, settings by `key`; two exports of the same data are identical apart from `exportedAt` |
| D-09.12 | Unreadable stored records (written raw: `details: null`, `kind: 'x'`, a comment with a bidi override, a `BigInt` field, a `Date` field, a cyclic object, an array of 5,000 items) go to `unreadable` with their table, as `toJsonSafe` copies (`"[unsupported]"`, epoch ms, `"[cycle]"`, `"[truncated]"`), never into `entries`; readable records are unaffected; the export does not throw; `counts.unreadable` is right; with no bad records `unreadable` is absent |
| D-09.13 | Self-check: the text from a normal export passes `checkImportText` with equal counts; with `JSON.stringify` stubbed to corrupt the output, the export ends in `failed` and no file is offered |
| D-09.14 | `exportFileName` gives `baby-tracker-2026-12-10-0930.json` for 2026-12-10T14:30Z with home zone New York (and `.csv`); the name matches `^baby-tracker-\d{4}-\d{2}-\d{2}-\d{4}\.(json|csv)$` and nothing else; it uses the home zone, not the host zone |
| D-09.15 | `lastBackupAt` is set only after a JSON save that returned `shared` or `downloaded`; not after `cancelled`, `failed` or a CSV save; it is in `deviceMeta` and not in the export |

### CSV (V)

| ID | Behaviour |
| --- | --- |
| D-09.16 | Structure: starts with U+FEFF; header row is exactly the 38 §3.2 columns in order; CRLF line ends; every cell quoted; a comment with `"` and a line break round-trips through a small RFC 4180 parser in the test; one row per entry including a tombstone (`deleted = "true"`) and a running sleep (`running = "true"`, end columns and `duration_min` empty); unreadable records are not rows and are counted |
| D-09.17 | Times [D-10, D-11]: TZ-02 sleep (start 2027-01-15T02:00Z New York, end 04:00Z Chicago, home New York) → `day_home 2027-01-14`, `start_home 2027-01-14 21:00`, `end_home 2027-01-14 23:00`, `start_utc 2027-01-15T02:00:00.000Z`, `end_local 2027-01-14 22:00`, `end_zone America/Chicago`, `duration_min 120`; TZ-04 nights → `duration_min` 420 and 540; with home zone Los Angeles the home columns change and the UTC and local columns do not |
| D-09.18 | Kind columns: bottle 4 oz and 120 ml keep value and unit as entered (no conversion) [F-13]; a breast feed from the data-model §2.4.1 example gives `left_min 12`, `right_min 10`, `feeding_min 22`, `duration_min 25` and the `segments` cell in the §3.2 form; a running breast feed has `-` for the open end and empty minute columns; sleep `rating`/`settle_min`; `created_by_name` from a valid `parentName` setting, empty otherwise |
| P-09.S18 | Formula neutralising: a `location_name`, `comment` and `created_by_name` (and, with #33, `food`) starting with `=`, `+`, `-`, `@`, TAB, CR, `＝`, `＋`, `－`, `＠` each get a leading `'`; `a=b`, `Mom` and `1-2` are unchanged; the check runs on every cell (a unit test of `csvCell` with each start character, plus one end-to-end row per user-text column) |

### Import check (V)

| ID | Behaviour |
| --- | --- |
| D-09.5 | (existing) An envelope `schemaVersion` of `SCHEMA_VERSION + 1` is refused with `newer` |
| D-09.9 | Version gate and per-record versions [N-07]: a newer envelope whose arrays hold garbage is refused with `newer`, and `migrateRecord` is never called (spy); envelope version 0, 1.5, `"1"`, `null` → `bad-version`; in a valid envelope, a record with `schemaVersion` above the envelope's → `schemaVersion/newer-record`, and 0 / 1.5 / missing → `schemaVersion/bad-version`; each record is migrated from its own version (spy sees each record's version, not the envelope's); with #33, a v2 envelope holding a v1 and a v2 record imports both at version 2 |
| D-09.19 | File-level refusals, nothing read further: `size 0` → `empty`; `size > IMPORT_MAX_BYTES` → `too-big` and `file.text` is not called; invalid JSON, a JSON array, `null`, a number → `not-json`/`not-export`; wrong `format` → `not-export`; `entries` not an array, `unreadable` not an array → `bad-envelope`; more records than a cap (small injected limits) → `too-many-records`; a leading BOM is accepted; unknown envelope keys are ignored; bad `exportedAt`/`exportedBy`/`appVersion` become `null` without refusing |
| D-09.4 | (existing) One invalid record among valid ones → `bad-records`; no `CheckedFile` is produced, so `applyImport` cannot run, and a raw dump of the database is unchanged |
| D-09.20 | Problems: every problem has only `table`, `index`, `kind` (a known kind or `null`), `field`, `code`; a record with `kind: '<img src=x>'` gives `kind: null`; the list stops at 50 with the full `problemCount`; duplicate entry id → `id/duplicate`; duplicate setting key → `key/duplicate`; two running sleeps in the file → `running/duplicate-timer`; a `home` place tombstone → `deleted/home-permanent`; an unknown setting key → `key/unknown-key`; an un-normalised comment, location name or `parentName` → `not-normalized`; a breast segment without `endZone` and a sleep without `rating` key → refused (no defaults filled) |
| P-09.S19 | Rebuild, not raw objects [decision 32]: records with unknown keys at the top level and in `details`, `location`, segments, `amount` and the `tempLocation` value import with exactly the fixed keys (raw IndexedDB read); records and the envelope containing `"__proto__": {"polluted": true}`, `"constructor"` and `"prototype"` keys import or refuse normally and afterwards `({}).polluted === undefined` and no stored record has those keys |

### Merge, dry run and apply (V)

| ID | Behaviour |
| --- | --- |
| D-09.2 | (existing, clarified) Export, wipe (new factory, `openDb` seeds Home and the home zone), import: entries, places and settings deep-equal the originals, including a renamed Home, home zone `America/Chicago` and a temporary default (the frozen `v1-sample.json` too) |
| D-09.3 | (revised) Existing ids: an identical record → `unchanged`, the stored record (with `updatedAt`, `dirty`, `localSeq`) byte-equal afterwards; a record whose comment differs → `skipped` (`local-differs`), local copy kept byte-equal, even when the file's `updatedAt` is far later (clocks are not used, D-04) |
| D-09.21 | Tombstones [D-05]: file tombstone over a live local entry → `updated` (`tombstone`): stored record equals the file's with `dirty 1`, `localSeq` + 1, and it leaves `listByDay`; local tombstone vs live file copy → `skipped` (`local-deleted`), still deleted; both deleted → `unchanged`; a new tombstone is inserted deleted; a file tombstone for the place that is this phone's temporary default → `skipped` (`temp-default`) |
| D-09.22 | Revisions [D-04]: with injected revs, file rev 5 vs local rev 3 and `dirty 0` → `updated` (`newer-rev`); same with local `dirty 1` → `skipped`; file rev null vs local rev 3 → `skipped`; file rev 2 vs local rev 3 → `skipped` |
| D-09.23 | Seeds: a fresh database (Home "Home", home zone New York, both `localSeq 1`, `rev null`) and a file with Home "Casa" and Chicago → both `updated` (`seed`); after the parent renamed Home on the phone (`localSeq 2`) → `skipped` and the phone's name stays |
| D-09.24 | Local unreadable: a stored entry with the file's id but `details: null` → `updated` (`local-unreadable`); afterwards it is the file's valid record |
| D-09.25 | Running timers: this phone runs sleep A, the file has a different running sleep B → `running-conflict`, nothing written; the same running sleep on both sides → `unchanged`; a running feed in the file while a sleep runs here → imported |
| N-10.2 | Storage cap: with `TOTAL_ENTRIES_MAX` injected as 10, 8 stored + 3 new → `storage-limit`, nothing written; 7 + 3 → imported. The default constants are 25 MiB and 60,000 (a test pins them, with a comment pointing to data-model §4.4) |
| D-09.10 | Dry run writes nothing: a raw dump of all four tables (`entries`, `places`, `sharedSettings`, `deviceMeta`) before and after `checkImportText` + `planImport` is deep-equal; the summary counts by kind (new / updated / unchanged / skipped), `newDeleted`, `willDelete`, `keptLocal`, `unreadableInFile` and `fromThisPhone` are right for a mixed fixture; `applyImport` then writes exactly the planned outcomes; importing the same file again gives all `unchanged` and `nothingToDo` |
| D-09.26 | Re-plan on confirm: between `planImport` and `applyImport`, add an entry with one of the file's ids, or start a timer that conflicts → `changed` (or `running-conflict`), nothing written; `applyImport` only accepts a `CheckedFile` from `checkImportText` (a hand-built object is a type error and is rejected at run time) |
| D-09.27 | All or nothing: with `bulkPut` stubbed to throw after `bulkAdd` ran, the result is `write-failed` and a raw dump equals the dump before; with a valid file the writes commit together |
| D-09.28 | Written fields: inserts have `dirty 1`, `localSeq 1` and the file's `rev`, `createdBy`, `createdAt`, `updatedAt`; `countPending()` rises by the number of written records; `deviceMeta` (deviceId, units, persisted, ratingSkipped, lastBackupAt) is unchanged |
| D-09.29 | Validators: `validateSharedSetting` accepts the three key forms with good values and reports each §5.5 code; `validatePlace` reports `deleted/home-permanent` in both modes; `setParentName` stores `normalizePlaceName` of its input and refuses a name with no visible character; `rebuildEntry` and `cleanDetails` give the same details as the repository's create for each kind (the move changed nothing) |

### Screens (P)

| ID | Behaviour |
| --- | --- |
| D-09.30 | Export JSON from Settings: Export → ready line with the file name pattern, size and counts → Save: with `navigator.share`/`canShare` stubbed by an init script that captures the `File`, the file has the right name and type `application/json`, its text passes `checkImportText`, and "Last backup file" shows the time; with `share` rejecting `AbortError` → "Not saved." and no last-backup change; with no `share` → a `download` event with the same file |
| D-09.31 | Export CSV: the captured or downloaded file starts with the BOM and the §3.2 header; a comment `=1+1` appears as `'=1+1` |
| D-09.32 | Round trip through the UI (vv-plan D-09): log entries of each kind (one deleted, one running sleep, a renamed Home, home zone Chicago), export JSON, open a fresh context (empty storage), Import a backup → `setInputFiles` → summary shows the counts → Import → raw IndexedDB `entries`, `places`, `sharedSettings` equal the originals apart from `dirty`/`localSeq`; the timeline shows the entries |
| D-09.33 | Dry run in the UI: choose a file, see the summary, Cancel → raw IndexedDB unchanged; choosing the same file after importing it shows "Everything in this file is already on this phone." and no Import button (backup gate evidence) |
| D-09.34 | Refusals in the UI: a newer file, a damaged file (bad record), a non-export JSON and a file over 25 MB each show their reason text and "Nothing was changed"; raw IndexedDB unchanged; touch targets ≥ 60 px on both screens; dark mode tokens apply (N-01, N-02) |
| P-09.S21 | File text never reaches the page: a file whose invalid records hold `<img src=x onerror=alert(1)>` and the sentinel `ZZSENTINEL` in a comment, a name, an unknown key, `kind` and `appVersion`, and a second file that is invalid JSON containing the sentinel: the problem list and summary are app text and numbers only, each variable part in a `<bdi>`; no `img` element, no dialog, no `securitypolicyviolation`; no `console` message, page error or `Error` message contains the sentinel |
| P-09.S22 | No network: during an export (share and download paths) and an import, every request is same-origin and none is made by the page; no `securitypolicyviolation`. (I) `src/io/` and `src/ui/files.ts` contain no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `EventSource`, URL literal or `console.`; `src/io/` imports no Dexie and no DOM |

### Manual on the iPhone (M)

| ID | Behaviour |
| --- | --- |
| D-09.M1 | Backup gate procedure (`solids.md` §10.1): in the installed app, Export backup (JSON) → Save file → share sheet → Save to Files → On My iPhone (a folder such as "Baby tracker"); the file shows in the Files app with the `baby-tracker-…json` name; then Import a backup → Choose file → pick it from On My iPhone → summary "Backup from this phone… Everything in this file is already on this phone"; Done. Nothing changes. PO confirms in the issue |
| D-09.M2 | Phase 1 exit round trip without risking real data: export from the installed app (D-09.M1), open the same site in a Safari tab (iOS keeps a home-screen app's storage separate from Safari's; confirm first that the Safari tab shows no entries), Import a backup there → the summary shows all entries as New → Import → the Safari copy's timeline for two sample days matches the installed app. Then remove the Safari site data |
| D-09.M3 | The CSV opens in Numbers: columns as §3.2, times readable, a comment starting with `=` shows as text (no formula) |
