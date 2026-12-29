# 0066. The server only adds versions, and checks the frame of a record, not its details

- Date: 2026-12-29
- Status: proposed
- Requirements: D-04, D-05, D-08, N-07, P-09
- Design: `docs/design/sync-and-server.md` §2, §7

## Context

By D-04 the later edit replaces the earlier one. A bug or a wrong rule must not destroy an entry. Earlier
texts planned typed columns (ADR 0008) and all validation rules a second time in Python (`solids.md` §9).

## Options

Storage:

1. One row per entry, overwritten: small, but a lost edit is gone.
2. A current row plus a history table: safe, but two places that can disagree.
3. **One table of versions, rows only added.** The highest `rev` of an id is the current one.

Checks:

- A. Every rule of every kind in Python: catches the most, but two copies of the rules drift apart. A
  false refusal keeps a real entry away from the other phone.
- B. **Only the frame:** ids, kind, times, flags, sizes. Phones check the details when saving and
  again when receiving.
- C. Nothing: anything that is JSON would be stored.

## Decision

3 and B. A trigger refuses changing or deleting a version. The record is stored as JSON text.

## Consequences

- Every accepted edit can be recovered. The server can recognise repeats, old copies and pure deletions by
  comparing with older versions (ADR 0067).
- About 20 MB in two years. Because nothing is ever removed, the database has a cap of 200 MB, against a phone that sends in a loop. Deleted entries and old comments stay on the server and in the backups.
- A faulty record from an app bug would reach the other phone, which stores it and shows "Can't be read".
- Queries by hand need `json_extract`. Statistics are computed on the phones, so the server needs none.
