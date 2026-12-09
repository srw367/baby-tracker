# 0009. Track unsynced local changes with a `dirty` flag and `localSeq` on each record

- Date: 2026-12-09
- Status: accepted
- Requirements: D-01, D-04, D-05, D-06, D-07

## Context

Phase 2 sync must find every local change not yet acknowledged by the server
(D-06 pending count, D-07 survives restarts) without reshaping Phase 1 data.
D-04 is per-entry last-writer-wins by server revision, so only the latest state
of each entry matters, not the history of operations.

## Options

1. An `outbox` table of operations (create/update/delete) appended on each
   write: keeps operation order, but duplicates state, must be written in the
   same transaction, needs compaction, and is unnecessary for per-entry
   last-writer-wins.
2. `rev === null` alone as "unsynced": misses edits made after an entry was
   synced.
3. A `dirty` flag (0/1, indexed) set by every local write, plus a local
   `localSeq` counter bumped by every local write: state-based sync. Phase 2
   pushes dirty records with their current `rev` as the base; on the server's
   ack it clears `dirty` only if `localSeq` still equals the pushed value, so
   an edit made while a push is in flight is not lost.

## Decision

Option 3. `dirty` and `localSeq` are local-only: never exported as part of the
synced shape, never sent as data to the server. `rev` changes only when the
server says so (never in Phase 1). Shared settings and saved places carry the
same three fields.

## Consequences

- Pending count (D-06) is `where('dirty').equals(1).count()` across the
  synced tables.
- Phase 1 writes all records dirty; at Phase 2 start every Phase 1 record is
  pushed once, which is the "Phase 1 data imported with no loss" path.
- Flags are stored as 0/1 integers, because IndexedDB cannot index booleans;
  `deleted` and `running` follow the same rule for consistency.
