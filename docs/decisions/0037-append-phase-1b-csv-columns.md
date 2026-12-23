# 0037. Append dedicated event fields to the CSV export

- Date: 2026-12-14
- Status: accepted
- Requirements: F-10, F-13, F-20, F-21, D-05, D-09, D-10, P-09

## Context

ADR 0027 defines a human-readable live-entry CSV and a JSON backup/import format. Medicine and temperature have distinct quantities, units and optional fields.

## Options

1. Append explicit medicine and temperature columns. Keeps existing header positions and describes each value directly at the cost of more sparse columns.
2. Reuse `amount_value`, `amount_unit` and `subtype` for both kinds. Reduces columns, but conflates doses and readings with amounts and still needs columns for at least the name and reference.
3. Put the new details object in a JSON blob cell. Easy to serialize, but awkward to read or filter in a spreadsheet.

## Decision

Append named columns for the medicine name, dose pair, linked entry ID, temperature pair and method. Export values as entered and apply the existing CSV cell escaping and formula defenses. The PO confirmed D-09 scope: export CSV and JSON, and import JSON only.

Use a separate finite-number serializer for `temperature_value`. The serializer accepts only a validated number, checks its generated decimal token and CSV-quotes it. This keeps negative readings numeric without allowing text to bypass formula neutralization. Keeping the existing leading-minus apostrophe would preserve cell text but lose numeric behavior for signed readings.

## Consequences

- Existing columns keep their positions and meanings. Consumers that require an exact header must account for the appended columns.
- CSV keeps its live-row scope. Full restore data, including custom choices and tombstones, stays in JSON.
