# 0041. Interpret supported legacy offset zones consistently on restore

- Date: 2026-12-14
- Status: accepted (2026-12-22, #134: checked against the code)
- Requirements: D-09, D-10, D-11, N-07

## Context

Older builds validated stored zones using the exporting runtime's `Intl` implementation. A fixed offset string accepted on one phone can fail validation or format incorrectly when a different runtime receives the backup. New medicine and temperature events require named IANA identifiers.

## Options

1. Leave offset support to `Intl` on both phones. Keeps the old validator but makes a supported legacy backup dependent on the receiving runtime.
2. Convert offset strings to another zone during import. Helps some readers but changes the stored zone, and a regional zone can introduce daylight-saving behavior.
3. Parse supported legacy fixed offsets in the shared time layer and keep the original strings and instants.

## Decision

Use option 3 for legacy entry zones and restored legacy home-zone settings. Support `+`, `-` or `U+2212`, hours `00`–`23`, and optional minutes `00`–`59` in `HHMM` or `HH:MM` forms. Validation and conversion use that fixed offset regardless of runtime support for raw offsets. Keep the named-zone path for other valid zones. Refuse unsupported invalid zones using the existing safe import preview error path. Preserve strings and UTC instants exactly. A legacy-kind row remains eligible for this path when re-exported from v3.

## Consequences

- A portable legacy backup retains local times and calendar boundaries without relying on offset acceptance by the receiving engine. No schema or migration rewrite is needed.
- New medicine and temperature entry zones are still named IANA identifiers. Verification covers a legacy offset backup restoring and displaying on a receiver whose `Intl` rejects offsets.
