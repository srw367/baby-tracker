# 0035. Link medicine to temperature by a nullable entry ID

- Date: 2026-12-14
- Status: accepted
- Requirements: F-07, F-21, D-03, D-05, D-09, N-09

## Context

F-21 permits an optional temperature link. Entries support independent edits, tombstones and undo, and JSON import can arrive with the target missing or deleted on the phone.

## Options

1. Store one nullable temperature UUID and resolve it on read. Retains a reference through deletion, undo and later imports with the same ID.
2. Snapshot the reading into the medicine entry. Is self-contained, but duplicates the reading and can diverge when the original is corrected.
3. Enforce that all stored links always resolve. Simplifies normal rendering, but requires cascades or import rejection and complicates undo.

## Decision

Store a one-way UUID reference. For newly selected links, capture and check the target version and the reading, time, zone and method shown to the parent at selection. Apply this in the same transaction as the entry write (ADR 0038). Preserve existing or imported unresolved links and show a passive unavailable state. Avoid cascading writes.

## Consequences

- Restoring or importing a missing live target makes the same link readable again. A target edit updates the resolved reading without editing the medicine record.
- File validation checks reference shape and import is independent of row order. An unresolved ID never yields an incorrect reading.
