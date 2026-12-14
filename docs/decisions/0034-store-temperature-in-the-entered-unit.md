# 0034. Store temperature in the entered unit

- Date: 2026-12-14
- Status: proposed
- Requirements: F-07, F-10, F-13, F-20, D-09

## Context

A user can log both Fahrenheit and Celsius, and can change the display preference after an entry exists. A JSON restore or unrelated edit must preserve the original reading.

## Options

1. Store a value/unit pair as entered and convert for display. Preserves the original and keeps explicit unit metadata in exports.
2. Normalize all values to Fahrenheit or Celsius. Simplifies mixed-unit comparisons, but requires conversion at write time and can lose the originally entered representation.

## Decision

Store `{ value, unit }` with `f` or `c`, plus the independent optional F-20 method. The device setting supplies the unit on new forms and controls read-only display conversion. The edit form uses the stored unit and the serializer exports the stored pair.

## Consequences

- A change to unit settings leaves backup data and existing drafts intact.
- A future numerical analysis will convert at read time. Phase 1b only displays the selected reading and does not classify it.
