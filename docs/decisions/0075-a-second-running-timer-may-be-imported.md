# 0075. An import may bring a second running timer

- Date: 2026-12-30
- Status: accepted (PM, #245 fault 3)
- Requirements: D-09, F-04, N-09

## Context

Once phones sync, each can start a timer of one kind while apart. Both run and both show (sync design 4.2). A backup made
then was refused by the import check (`running/duplicate-timer`), so it could never be read back (#245, fault 3). The
same check also guarded against a damaged file with very many running timers.

## Options

1. Accept any number of running timers: simplest, but a damaged file can fill Home with timer cards.
2. Accept at most one of a kind per creating device (`createdBy`): every backup that two phones can make is accepted, and
   one phone never starts two itself.
3. Stop all but one on import: changes what a parent logged.

## Decision

Option 2. The rule that one timer of a kind runs stays for what a parent starts (start, restore, bring back, and an Undo
that would set a timer going beside one started since). The import check and the merge count per kind and creating
device, so an import can add a timer beside one from another device, as a sync does. A timer that starts on this phone
between the preview and the confirmation makes the preview stale (`changed`).

Switch, Stop and edit work on each. Undo of a write on a running timer may set it going again beside those that ran
beside it at that write.

## Consequences

- A file with two running timers of one kind from one device is still refused. The app does not make one, short of a
  narrow race between two phones; stopping one timer and exporting again gets a readable file.
- The Feed, Sleep and Outing choosers show one running timer at a time; the next one appears once it is stopped. Home
  shows all of them.
- An app without this change refuses such a file.
