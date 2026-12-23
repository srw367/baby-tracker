# 0034. Store temperature in the entered unit

- Date: 2026-12-14
- Status: accepted
- Requirements: F-07, F-10, F-13, F-20, D-09, N-03

## Context

A user can log both Fahrenheit and Celsius, and can change the display preference after an entry exists. A JSON restore or unrelated edit must preserve the original reading.

On the two-tap path the PO requested, a repeat log opens with historical values and offers an explicit save. A copied reading can be displayed in the current preference even if the last observation was recorded in a different unit.

## Options

1. Store a value/unit pair as entered and convert for display. Preserves the original and keeps explicit unit metadata in exports.
2. Normalize all values to Fahrenheit or Celsius. Simplifies mixed-unit comparisons, but requires conversion at write time and can lose the originally entered representation.
3. Keep the existing value/unit pair but write a rounded conversion when the parent saves an untouched prefill. Makes the new row match the display preference but changes the source representation even though the parent did not edit the number.

## Decision

Store `{ value, unit }` with `f` or `c`, plus the independent optional F-20 method. Prefill the last eligible temperature and its method for a repeat log, identify the historical source, and require explicit save. The device setting supplies the working unit on new forms. If the history is displayed in a different unit, show the original pair alongside the conversion. An unchanged prefill saves the original pair, and a manually entered number saves in the working unit. The existing-entry edit form uses the stored unit and the serializer exports the stored pair.

## Consequences

- A change to unit settings leaves backup data and existing drafts intact.
- A future numerical analysis will convert at read time. Phase 1b only displays the selected reading and does not classify it.

## Amendment, 2026-12-23 (PO decision 315, #149)

This replaces the prefill in the decision above. A new temperature form starts with an empty reading and no method, whatever was logged before. The newest recorded reading up to now is shown as text only, worded "Previous reading, for reference", with the unit of the form first and the recorded value after it when the units differ, and with its method, time and age. It is never filled in or saved by itself. Entered numbers save in the working unit, the edit form shows the stored values, and storage as entered is unchanged. A repeat log now needs the reading typed, so it is no longer the two-tap path of the context above.
