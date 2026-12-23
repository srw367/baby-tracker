# 0039. Bind import replacements and deletion confirmations to local rows

- Date: 2026-12-14
- Status: accepted
- Requirements: D-03, D-05, D-09, N-09

## Context

Under ADR 0027 a file tombstone can hide a live local record after a second confirmation. Matching only a UUID or comparing preview outcome labels can hide the wrong record or overwrite a concurrent correction. Deletion counts must include both new kinds.

## Options

1. Keep UUID-only matching and compare outcome labels before apply. A same-label outcome can conceal a changed local row.
2. Compare `localSeq` only. Detects normal edits but cannot prove equality for a damaged or unversioned row.
3. Check a readable row's kind, bind replacement previews to row versions and content, and check the same bindings again in the apply transaction.

## Decision

Refuse a readable same-UUID kind conflict before computing a replacement. Bind planned replacements to the exact local state behind the preview using `localSeq` and row content. For damaged rows, use exact structured comparison or refuse if equality cannot be established. Re-plan and compare before any write. If the local state changed, invalidate the preview and require fresh confirmation. Derive deletion confirmation from scheduled transitions across all kinds and supported places.

## Consequences

- The existing same-kind tombstone rule remains available after a current preview and second confirmation, including when a single new-kind entry is being deleted.
- An aborted import writes no rows and does not clear undo. A successful write follows the existing undo invalidation rule.
