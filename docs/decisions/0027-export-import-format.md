# 0027. Export and import: one JSON backup file, a clock-free merge rule, CSV for reading only

- Date: 2026-12-10 (revised the same day after the #12 security design
  review, PM decision 143)
- Status: Accepted (decision 160)
- Requirements: D-09, D-04, D-05, D-10, D-11, N-07, N-10, P-09

## Context

D-09 asks for "Export all data to CSV/JSON; import a JSON export". In Phase 1
the export is also the only backup (vv-plan risk "iOS clears web app
storage"), and the solids release (#33) may not merge until a JSON export
taken on the phone passes this importer's dry run (decision 120,
`solids.md` §10.1). Constraints:

- One `SCHEMA_VERSION` for database, records and exports (ADR 0010,
  decision 9); every record carries `schemaVersion`; an app must refuse data
  newer than itself (§7.1, #38).
- D-04 orders edits by a server revision, never by phone clocks. In Phase 1
  there is no server: `rev` is `null` everywhere, and a `rev` in a file can
  only be stale or crafted.
- D-05: deletes are tombstones that must not reappear.
- `openDb` seeds the Home place and the home zone on a fresh phone, so a
  "wiped" phone is not empty when a backup is restored.
- Security reviews (decisions 32, 79, 94, 122, 143): rebuild records through
  the repository's rules, refuse rather than clean user text, neutralise CSV
  formulas, all or nothing, a dry run first, no file text in the UI, fixed
  time bounds, no `rev` from files, deletions confirmed.
- iOS: a home-screen web app saves files through the share sheet or a
  download; the parents must keep backups under On My iPhone (P-09).

Detailed design: `docs/design/export-import.md`.

## Options

### A. JSON shape and versioning

1. The data-model §7.1 envelope (`format`, `schemaVersion`, `exportedAt`,
   `exportedBy`, `appVersion`, `entries`, `places`, `sharedSettings`) with
   `schemaVersion` on each record; one compact JSON file. Simple, matches
   ADR 0010, readable by Python in Phase 2.
2. A separate envelope `formatVersion` next to `schemaVersion`. More
   flexibility, but two version numbers to keep in step, against decision 9.
3. Newline-delimited JSON or a zip of one file per table. Streams better,
   but needs a zip library (P-01 dependency) or a custom reader; 2 years of
   data is only about 7 MB, so streaming is not needed.

### B. Records the phone cannot read at export time

1. Fail the export. Safe for the importer, but one damaged record would block
   every backup, which is exactly when a backup matters.
2. Leave them out silently. The backup then looks complete but is not.
3. Put them in a separate `unreadable` list in the same file (JSON-safe
   copies), never imported, counted on screen. The backup stays complete and
   importable.

### C. Merge rule when an imported id already exists

1. Insert only; keep every existing record (data-model §7.1 rule 6 as first
   written). Simple, but a restore onto a fresh phone keeps the seeded "Home"
   and Eastern instead of the backup's values (the round trip is not
   identical), deletions in the file are ignored (against D-05), and a
   damaged local record can never be repaired from a backup.
2. The file wins (overwrite). A restore is exact, but importing an older
   backup silently undoes later edits.
3. Last `updatedAt` wins. Forbidden by D-04 (phone clocks).
4. Clock-free rules in order: identical → unchanged; local unreadable → take
   the file's copy (kept deleted if the damaged local record was deleted); a
   tombstone on either side wins (D-05); an untouched seed (Home, home zone
   at `localSeq 1`, `rev null`) takes the file's; otherwise keep this phone's
   copy. `rev` plays no part; every imported record is stored with
   `rev = null`. (A first draft also let a higher `rev` win over a clean
   local copy; the security review showed a crafted `rev` could then block
   `restore()` and mislead Phase 2, so that rule moves to the Phase 2 sync
   design.)

### D. Applying the import

1. Record by record, keeping what succeeded. Leaves half-imported data.
2. Validate the whole file first (dry run with a summary, nothing written),
   then one transaction that re-plans and writes all or nothing. Deletions
   get a warning block and a second confirmation; changes to a running timer
   are refused.

### E. CSV scope

1. Export only: one file, one row per live entry, home-zone and UTC times,
   stored codes, every cell quoted and formula-neutralised. Tombstones,
   places, settings, `rev` and `schemaVersion` stay in the JSON only.
2. As 1 but with tombstones (a `deleted` column). A more literal copy, but
   a reading copy that may be shared or opened in other apps would then carry
   entries the parents deleted, possibly on purpose (privacy).
3. Also import CSV. Not required by D-09; CSV loses types and nesting (breast
   segments), so a CSV import would need its own parser, rules and tests for
   no gain over JSON.
4. Several CSV files (entries, segments, places, settings). More complete for
   a spreadsheet, but harder to share and read; JSON already holds
   everything.

### F. Saving on the iPhone

1. A download link only. In a home-screen app Safari's download handling is
   limited and saves to iCloud Drive by default.
2. The share sheet (`navigator.share({ files })`) with the download link as
   fallback, in two taps (prepare, then save) so the share call has a fresh
   user gesture. The share sheet offers Save to Files › On My iPhone.

## Decision

A1, B3, C4, D2, E1, F2.

- A1: no second version number; a change to the envelope bumps
  `SCHEMA_VERSION`. Unknown envelope keys are ignored, unknown record keys
  dropped (decision 32). The newer-version check runs before any record is
  read; each record is migrated from its own `schemaVersion`. Times are
  bounded by fixed constants (2020 to 2100) in every validation mode, and an
  import with a time more than a day ahead of the phone is refused.
- B3: the backup is always complete; damaged data is kept for a later fix
  but can never be written into a store by an import.
- C4: it is the only option consistent with D-04 (no clocks, no server
  revision in Phase 1) and D-05, that makes "export, wipe, import" identical
  (vv-plan D-09), lets a good backup repair a damaged record, and never loses
  a parent's later edit. In Phase 1 it reduces to: new ids are added,
  deletions propagate (after a second confirmation), seeds and unreadable
  local records take the file's copy, everything else stays as it is.
- D2: the dry run is also the backup check of decision 120.
- E1: the CSV is for reading in a spreadsheet; JSON is the backup and keeps
  tombstones (D-05). PM default on privacy grounds (decision 143), open for
  the PO.
- F2: steers the file to On My iPhone; the app cannot hide other share
  targets, so the screen says which to choose, and the download fallback
  warns that it may save to iCloud Drive.

## Consequences

- Easier: one tested pipeline (parse, version gate, migrate, rebuild,
  validate, plan) used by the dry run, the export self-check, the import and,
  in Phase 2, mirrored by the Pi's import of Phase 1 data.
- Easier: the repository and the importer share one rebuild module
  (`src/domain/rebuild.ts`, own-property reads at every level), so a user
  write and an imported record obey the same rules.
- Harder: an import never overwrites a differing local entry in Phase 1. If
  the parents ever want "make the phone exactly like this file", that is a
  new feature ("replace" mode) and needs its own decision; it would still not
  hard-delete (D-05).
- An import cannot move server revisions between phones; Phase 2 decides
  whether a phone import may ever keep a file's `rev`.
- 2026-12-29 (#230): a record the phone already has, in a valid row, keeps the
  phone's `rev`; a file's `rev` is still never taken.
- Two places with the same name can exist after an import (ids differ); the
  parents can remove one in Settings.
- `data-model-and-storage.md` changes: §5.1 gains `LATEST_TIME_MS` and the
  safe-integer `rev` rule; §7 adds the rule that migration steps are total
  functions; §7.1 rule 6 and test D-09.3 change from "skip existing ids" to
  this rule.
- `setParentName` must normalise like place names so every stored value
  passes the import rule.
- Open with the PO (design §12): phone wins over file for differing entries;
  CSV with live entries only, no `rev`/`schema_version`, amounts as entered;
  iCloud Backup with Advanced Data Protection.
