# 0008. One `entries` table with a `kind` discriminator and nested `details`

- Date: 2026-12-09
- Status: accepted
- Requirements: F-01, F-02, F-03, F-05, F-11, S-13, D-01, D-03, D-04, D-05, N-07, N-10

## Context

Phase 1 has three kinds (diaper, feed, sleep); Phase 3 adds six more. The
timeline (F-11) shows all kinds of a day in order; "time since last" (F-05)
needs the latest of one kind; Phase 2 sync pushes and pulls every change in
one stream with server revisions (D-04).

## Options

1. A table per kind (`diapers`, `feeds`, `sleeps`): each with its own columns.
   The timeline merges N queries; sync needs N streams or a union; every new
   kind is a new table (a schema version).
2. One `entries` table: common fields at the top level, kind-specific fields in
   a `details` object, discriminated by `kind` (and `details.method` for
   feeds). One timeline query, one pending index, one sync stream; a new kind
   needs no new table or index.
3. One table with all kind fields flattened to the top level: one table, but a
   wide, sparse record, and names collide (sleep `type` vs diaper `type`).

## Decision

Option 2. Indexes on the common fields (`start`, `[kind+start]`, `running`,
`dirty`) serve every Phase 1 query. Interval entries are found for a day by a
`start` range widened by the longest allowed interval (`MAX_INTERVAL_MS`,
24 h) plus all running entries; the alternative, a multi-entry index of
home-zone day keys, was rejected because it depends on the home zone (ADR
0007).

Bottle amounts are stored as entered, `{ value, unit }` (`oz` or `ml`), rather
than converted to one canonical unit: no rounding drift, the entry shows exactly
what was typed, and sums convert to the display unit (F-13).

## Consequences

- Phase 2's SQLite table mirrors this: typed columns for the common fields, a
  JSON column for `details`.
- Phase 3 kinds add a `details` variant and validation, not a table. Whether
  solids is a feed `method` or its own `kind` is decided in Phase 3.
- The 24 h cap is a validation rule (an interval cannot be saved longer); the
  UI must ask for a real end time when a forgotten timer is stopped. The
  product owner accepted the 24 h cap on 2026-12-09.
- The shape of breast-feed `details` (one entry with ordered side segments) is
  recorded in ADR 0011.
