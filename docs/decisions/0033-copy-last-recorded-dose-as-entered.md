# 0033. Copy a historical dose as a value-and-unit pair

- Date: 2026-12-14
- Status: proposed
- Requirements: F-06, F-07, F-10, F-21, D-05, D-10, N-03, P-10 (project rule in #71)

## Context

F-21 asks for last-dose prefill while excluding dose suggestions. A forgotten dose can be entered in the past, and edit/import/delete can change which historical entry is eligible. The PO confirmed that a repeat log should take one tap to open a prefilled form and another to save.

## Options

1. Copy the last eligible live entry at or before the draft event time. Supports backdating and requires a history lookup on selection and time changes.
2. Always copy the latest entry as of now. A backdated form could copy a dose given after the event being logged.
3. Use a per-medicine default or a dose formula. Has no proven link to a previously administered dose and conflicts with the project rule. Leaving fields blank for every repeat would also miss F-21.
4. Require the parent to pick a medicine on every open before copying its history. Makes the choice explicit, but adds a tap to the repeat path when logging the same medicine.

## Decision

Open a new form with the name and exact value/unit pair from the most recent eligible medicine entry whose name is selectable. If the parent changes the name, clear the prior pair and look up the newest valid live entry for the new name at or before the draft event time. Label the source and require explicit save. Keep a first-time form blank. An existing entry opens with its own recorded pair. The form can only copy stored history or record parent input. It never calculates an amount, converts mL and mg, or calculates a next-dose time.

## Consequences

- Backdating changes which records can prefill. Explicitly typed values survive a draft-time change.
- The entry repository rechecks an untouched source during save. A concurrent change requires review of the refreshed value before the new entry can be saved.
- Amounts from another medicine or a deleted entry never populate the draft.
