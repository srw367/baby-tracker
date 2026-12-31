# 0078. A backup may hold a few running timers of one kind from one phone

- Date: 2026-12-30
- Status: accepted (PM, #270 item 1)
- Requirements: D-09, F-04, N-09
- Changes: ADR 0076, option 2 (at most one per creating device)

## Context

ADR 0076 took for granted that one phone never has two running timers of a kind. The simulation (seed 267067) found
that it can: a timer is stopped or deleted on the other phone, a new one is started, and an Undo sets the first going
again. The app then refuses the backup it made itself (`running/duplicate-timer`). A backup that can't be read back is
worse than a second timer card.

## Options

1. No limit: a damaged file can fill Home with timer cards.
2. A small limit per kind and creating device.
3. Prevent the state in sync: the Undo of a parent would have to be refused or changed by the other phone's writes.

## Decision

Option 2, with a limit of 5 per kind and creating device, the same in the import check and in the merge. The merge
counts what runs on this phone and what the file brings, together. The 6th is refused as before, with the same codes
(`duplicate-timer` in the file, `running-conflict` in the merge).

What a parent may start is unchanged: one timer of a kind. A timer that starts between the preview and the confirmation
still makes the preview stale.

## Consequences

- Every backup that sync and Undo can realistically make is accepted; a parent stops the timers that are too many.
- An app without this change still refuses such a file.
