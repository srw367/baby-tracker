# 0031. Add medicine and temperature as version 3 point entries

- Date: 2026-12-14
- Status: accepted
- Requirements: F-10, F-20, F-21, F-11, D-03, D-05, D-09, D-10, N-07

## Context

Both event types must participate in the same timeline, undo, backups and later sync as existing entries. Neither has duration. Version 2 readers do not recognize their `kind` values.

## Options

1. Add two point kinds to `entries` and bump the version. Reuses existing indexes and storage, with a version gate for older readers.
2. Use separate tables. Permits kind-specific indexes, but adds new write, migration, timeline and merge paths.
3. Reuse `entries` without a version bump. Avoids the upgrade, but violates ADR 0010 and lets older readers encounter unknown shapes at the same version.

## Decision

Add `medicine` and `temperature` with nested `details`, `end: null`, `endZone: null` and `running: 0`. Keep the common indexes. Declare schema version 3 with a pure stamp-only v2→v3 migration for versioned records, reused by Dexie and the JSON importer.

For the two new kinds, validate that `startZone` is a named IANA identifier recognized by the runtime. Reject raw numeric offsets even when accepted by `Intl`. Retain accepted legacy zone strings through upgrade and restore. Preserve stored UTC start and zone on unrelated edits and undo.

## Consequences

- Current records retain their data and local change state. New entries follow the existing write, delete and undo rules.
- Upgrade failure uses the existing atomic rollback and boot error. Older readers use the existing version guards.
- The test-engineer can add v3 fixtures and prove v1/v2 backup and stored-record upgrades without changing the frozen v1/v2 fixtures.
