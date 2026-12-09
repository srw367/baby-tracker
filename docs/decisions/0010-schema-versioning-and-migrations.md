# 0010. One schema version number for Dexie, records and exports, with pure migration functions

- Date: 2026-12-09
- Status: accepted
- Requirements: N-07, D-09, D-04

## Context

N-07: the data model is versioned with migrations so updates never lose data.
Data lives in three places that can be at different versions: the phone's
IndexedDB, JSON export files (D-09), and from Phase 2 the server. Dexie has
its own version number for table and index changes, with optional `upgrade()`
callbacks.

## Options

1. Dexie versions only: covers IndexedDB, but an export file or a sync payload
   carries no version, so an old export cannot be read safely.
2. Separate numbers for the Dexie schema and the record shape: flexible, but two
   numbers to keep in step and to reason about in tests.
3. One integer `SCHEMA_VERSION`: the Dexie version equals it; every record and
   every export carries `schemaVersion`; migrations are pure functions
   `vN → vN+1` on a single record, used both by Dexie's `upgrade()` and by the
   importer.

## Decision

Option 3. Any change to tables, indexes or record shape bumps `SCHEMA_VERSION`
by one, adds a `db.version(N).stores(...)`, and adds a pure
`migrations/vNNN.ts` record function. Every Dexie version ever released stays
declared in `src/db/schema.ts`. Import runs the same migration chain on an
older export, and refuses an export with a higher version than the app.

## Consequences

- A unit test asserts that the Dexie version equals `SCHEMA_VERSION` and that a
  migration exists for each step.
- Each released version keeps a frozen schema snapshot and a frozen synthetic
  export in `tests/fixtures/` (no real data: the repo is public).
- If an upgrade throws, Dexie aborts the upgrade transaction and the data stays
  at the old version; the app shows an error and does not delete anything.
- Phase 2: the server stores `schemaVersion` too, and both phones run the same
  app version, since both load it from the Pi.
