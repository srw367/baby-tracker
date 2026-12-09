# 0004. Unit-test the storage layer in Node with Vitest and fake-indexeddb

- Date: 2026-12-09
- Status: accepted
- Requirements: D-01, D-05, D-07, D-09, D-10, N-07

## Context

The storage layer (Dexie over IndexedDB) carries the data-loss risk: soft
deletes, timers that survive a restart, migrations. We want these covered by
fast unit tests on the dev PC and in CI. Node has no IndexedDB, and jsdom does
not provide one.

## Options

1. Vitest + `fake-indexeddb` (an in-memory, spec-following IndexedDB for Node):
   fast, runs in the default Node environment, a fresh factory per test gives
   isolation; one dev dependency. Not a real browser engine.
2. Vitest browser mode (Playwright provider): real browser IndexedDB, but
   slower, more setup, and it duplicates what the Playwright integration tests
   cover.
3. Mock the repository or Dexie: fast, but it tests the mock, not the storage.

## Decision

Option 1 for unit tests. Real browser IndexedDB is still exercised by the
Playwright integration tests (WebKit, mobile viewport), so engine-specific
behavior is covered one level up.

## Consequences

- `openDb()` accepts an injected `{ indexedDB, IDBKeyRange }` (Dexie supports
  this in its constructor), so each test can use `new IDBFactory()` from
  `fake-indexeddb` and reopen the same factory to simulate an app restart.
- `tests/unit/setup.ts` imports `fake-indexeddb/auto` as a fallback global.
- Migration tests create a database with the frozen v1 schema, close it, then
  open it with the current code on the same factory (design doc, N-07).
