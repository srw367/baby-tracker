# 0024. Solids are their own entry kind, with schema version 2

- Date: 2026-12-10
- Status: Accepted (decision 148)
- Requirements: F-01, F-18, F-05, S-02, S-13, S-17, N-07, D-04, D-07, D-09,
  P-09
- Revised: 2026-12-10 after the security design review of #33 (newer-database
  guard #38, backup gate decision 120, import and upgrade rules)

## Context

F-01 lists solids as one type of feed; F-18 gives a solids entry its own
fields (food, liking, reaction, amount as volume or a 1–5 scale, mixed with).
PO decision 113 moved solids from Phase 3 to Phase 1 (#33). ADR 0008 put every
entry in one `entries` table with a `kind` and nested `details`, and left open
whether solids is a feed `details.method` or its own `kind`.

What depends on the choice:

- F-05 "time since last feed" reads `latestByKind('feed')` through the
  `[kind+start]` index.
- S-13 today's feed count and bottle volume; S-02 (Phase 4) feeds per day,
  bottle volume and the average interval between feeds; S-17 (Phase 4) a
  foods list.
- Phase 1 code that treats a feed as breast or bottle: the edit screen
  (`log-edit.ts`: not bottle ⇒ breast), the time rules, the timer card, the
  repository's details cleaner and the "one running feed" rule.
- N-07 / ADR 0010: any change to the record shape bumps `SCHEMA_VERSION`.
- Phase 2: the server keeps typed common columns and a JSON `details` column
  (ADR 0008), with conflicts by server `rev` (D-04).

Two smaller choices come with it: how to store the food name, and whether the
new shape needs a schema version bump.

## Options

**Kind or method**

1. Feed method: `kind: 'feed'`, `details.method: 'solids'`.
   Pros: matches F-01's wording; the timeline's Feeds filter includes it with
   no extra rule.
   Cons: every reader that means a milk feed must exclude solids. Time since
   last feed would reset on a spoon of puree unless filtered, and
   `latestByKind('feed')` could no longer answer "latest milk feed" from the
   index (it needs a scan or a new `[kind+method+start]` index, a schema change
   anyway). Feed counts, bottle volume and feed intervals each need a filter.
   Existing two-way branches (bottle, else breast) would quietly treat solids
   as a breast feed.
2. Own kind: `kind: 'solids'`.
   Pros: feed queries, counts, intervals and time since last feed stay correct
   by construction, with no code change; `latestByKind('solids')` and the
   day queries use the existing indexes; validation and screens are per kind,
   as for diaper and sleep; the wireframe already has Solids as its own
   quick-log button; Phase 3 kinds (pump, medicine, …) follow the same
   pattern; sync gets one more `kind` value and nothing else.
   Cons: the timeline's Feeds filter must name two kinds; if the PO later
   wants solids counted as feeds somewhere, that summary adds them on purpose.
3. A separate table: already rejected by ADR 0008 (more queries, more sync
   streams).

**Food name**

a. Text on the entry, normalised like a place name; recent foods derived from
   the latest solids entries. No new table or setting; syncs with the entries.
b. A synced `foods` table like `places` (ids, rename, dedupe). More schema,
   sync and screens, for no Phase 1 need; S-17 can group by a normalised key.

**Schema version**

i. Keep version 1: the new kind is additive and old records stay valid. But
   an app at version 1 (an older copy, or the other phone before it updates)
   would meet `kind: 'solids'` in an export and abort the import with a
   confusing "unknown kind" error, and peers could not tell which shapes the
   other understands.
ii. Bump to 2 with an identity migration (only `schemaVersion` changes). An
   older app refuses a version 2 export cleanly ("newer than this app"; a
   version 2 *database* needs the #38 guard, see Consequences), ADR 0010's
   rule is followed, and the migration chain gets its first real,
   low-risk run. Cost: every record is rewritten once on upgrade, and tests
   and fixtures that hard-code version 1 change.

## Decision

Option 2, `kind: 'solids'`, with option a (food name as text on the entry)
and option ii (`SCHEMA_VERSION` 2).

"Feed" keeps meaning a breast or bottle feed for time since last feed, today's
feed count and bottle volume, and the Phase 4 feed stats (pending PO question
Q1 in `docs/design/solids.md`, proposed: solids do not count as a feed).
F-01's grouping is shown in the timeline: the Feeds filter includes solids.

The shape (`docs/design/solids.md` §2):

```ts
details: {
  food: string;                                        // normalised, 1–80 chars
  liking: number | null;                               // 1–5
  reaction: 'none' | 's' | 'm' | 'l';                  // default 'none'
  amount: { value: number; unit: 'oz' | 'ml' | 'scale' } | null;  // one amount; volume as entered
  mixedWith: 'nothing' | 'formula' | 'breast_milk' | 'other' | null;
}
```

A solids entry is a point in time (`end` null, never running), like a bottle
(ADR 0023).

## Consequences

- No change to feed code, the feed tests (F-01.3 "method solids is rejected"
  and F-01.17 "no solids on the feed screens" stay valid), F-05 or S-13.
- `EntryKind` gains `'solids'`; `validateEntry`, the repository's details
  cleaner, the router and the Home quick-log list gain one case each.
- `SCHEMA_VERSION` = 2: `db.version(2)` keeps the version 1 stores and adds an
  upgrade through `migrations/v002.ts`, which only sets `schemaVersion`. The
  upgrade leaves `updatedAt`, `dirty` and `localSeq` alone. New frozen
  fixtures `tests/fixtures/schema/v2.ts` and `exports/v2-sample.json`.
- The upgrade must assign each migrated record to `ctx.value` in Dexie's
  `modify` (or use `bulkPut`); Dexie ignores a `modify` callback's return
  value. It keeps every record byte-equal apart from `schemaVersion`
  (tombstones, running timers, invalid records, unknown keys).
- An older app does **not** refuse a version 2 database by itself: Dexie 4.4.7
  catches the version error and reopens at the installed version when the
  stores are compatible, which they are here. So a guard in `openDb` (after
  `db.open()`, before `seed()`: native version / 10 > `SCHEMA_VERSION` → close
  and throw `VersionError` → `db-too-new` screen, nothing written) is a
  prerequisite. It ships in a version 1 build first as **#38**, before #33
  merges (`data-model-and-storage.md` §7.3.1).
- **Backup gate (decision 120).** The upgrade runs on the parents' real data
  the first time the version 2 app opens, and the update is applied
  automatically at boot (`decideUpdate`, ADR 0014), so the export must come
  first. #33 does not merge to `main` until:
  (a) #12 export/import is deployed;
  (b) the PO has taken a JSON export on the phone with that build and saved it
  under On My iPhone (not iCloud Drive, Mail or AirDrop, P-09);
  (c) that file passes #12's dry-run validation (parse, migrate, validate, no
  writes); and the PO confirms.
- The upgrade is all-or-nothing (Dexie aborts on any error; the data stays at
  version 1). A failure shows a new boot error kind `db-upgrade-failed`; "Try
  again" re-runs the same upgrade. Before any non-identity migration, that
  screen gains a raw IndexedDB dump (later). Upgrade time is measured in
  WebKit with about 5,000 records against the 4 s boot watchdog.
- Import of an export runs the same step from each record's own version,
  drops unknown keys (decision 32) and refuses a file newer than the app
  before reading any record (#12).
- Phase 2: one more `kind` in the entries stream; the server validates solids
  `details` with the same rules and stores `schemaVersion`. It does not
  re-normalise text with Python's `unicodedata` (a different Unicode version);
  it rejects only known-forbidden characters and drops unknown keys.
- Food spellings are not merged; chips show the newest spelling per key, and
  S-17 groups by the key. A foods table can still be added later if renaming
  is needed.
- Supersedes the "decided in Phase 3" note in ADR 0008's consequences and the
  "Phase 3 must decide" note in `data-model-and-storage.md` §11.
