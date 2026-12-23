# 0038. Check record versions before edits, deletes and new links

- Date: 2026-12-14
- Status: accepted
- Requirements: F-07, F-21, D-05, D-10, N-09

## Context

A medicine edit can alter either the recorded dose or its optional temperature link. Another tab, import or undo can change either record after the form opens. A time-only conflict guard cannot protect corrected details.

## Options

1. Save the draft as last writer. Simple, but can overwrite a corrected dose or link a reading different from the one shown.
2. Patch only changed fields. Preserves unrelated data but still permits two edits to silently replace the same field and cannot detect changed link content by itself.
3. Patch only changed fields and check the versions and relevant content seen by the parent in the write transaction. Conflicts require an explicit review.

## Decision

Use option 3 for the new kinds. Require the live entry to match the `localSeq` shown on edit or delete. For a new or changed reading link, also check the live target's version, event time, zone, reading and method as displayed by the picker. Capture undo from the row read immediately before the successful write.

## Consequences

- A stale operation writes nothing and preserves the undo slot. The parent reviews the current record before retrying.
- Undo preserves weak-link UUIDs even when the target cannot be resolved. It uses the existing stale-slot check before restoring the saved pair or reading.
