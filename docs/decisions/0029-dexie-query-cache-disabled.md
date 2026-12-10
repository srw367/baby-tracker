# 0029. Open Dexie with the query cache disabled

- Date: 2026-12-10
- Status: accepted (PM, decision 183; checked by the #11 verifier and security review)
- Requirements: F-11, S-13, D-05

## Context

Dexie 4 keeps a query-result cache (`cache: 'cloned'` by default) that answers
a live query from memory when the same range was read before. While building
the timeline (#11), the e2e specs seed damaged records with raw IndexedDB
writes, as hardening.spec.ts does. Dexie does not see those writes, so a
repeated Home or timeline query served the cached, stale answer. The same
would happen for any write that bypasses this Dexie instance.

## Options

1. Keep the cache; change the specs to reload the page after a raw seed.
   Pros: no app change. Cons: the app can still show stale data after any
   write outside Dexie; every future spec that seeds raw records must know.
2. Open Dexie with `cache: 'disabled'`. Pros: every live query reads the
   store, so the screens always match what is stored (never hide a stored
   record, #11). Cons: loses an optimisation; each repaint re-reads its range.

## Decision

Option 2. Phase 1 data is small (a day is tens of rows, read through the
existing `start` index), so the cost is negligible, and showing exactly what
is stored matters more for a record parents rely on.

## Consequences

- Revisit only if a day or stats query becomes slow on the phone (Phase 4
  stats read wider ranges; measure there first).
- Phase 2 sync writes go through Dexie, so this is not needed for sync, but
  it does no harm there.
