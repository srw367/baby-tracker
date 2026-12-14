# 0040. Retain manual JSON save and import for Phase 1b

- Date: 2026-12-14
- Status: PO scope confirmed, independent re-review pending
- Requirements: D-09, P-09

## Context

The existing adapter hands a complete file to the OS share sheet, or initiates a browser download. It cannot verify where either path saves. ADR 0027 directs iPhone users to On My iPhone. Decision 148 approved OS backup with Advanced Data Protection, which is separate from user-directed export sharing. Phase 1b adds medicine and temperature records to exports. The PO wants to exchange JSON between their iPhone and their wife's Android phone before sync is available.

## Options

1. Keep both existing save paths. The automatic download path cannot verify whether the destination is local.
2. Offer the established On My iPhone procedure through an explicit OS share handoff and disable the automatic download fallback. The OS still shows other destinations, and the app cannot attest which one was chosen.
3. Require a save API that can enforce an on-device destination. The existing adapter exposes no such guarantee. An enforceable alternative would need validation before the v3 release.

## Decision

The PO chose the existing export/save and file-picker import flow (option 1) for Phase 1b. Keep the current privacy guidance, including the iPhone recommendation to save under “On My iPhone” and the warning about the download fallback. The receiving parent selects the saved JSON in the import screen, reviews the merge preview, and confirms any local deletions separately. Generating and reading the file are local app operations. The app provides no upload endpoint, hosted transfer service or new cross-platform transfer integration.

Track a safer transfer route and options 2–3 in [#76](https://github.com/srw367/baby-tracker/issues/76). That follow-up can evaluate removable storage, direct nearby transfer with no internet route, or a handoff through the home Pi. The existing P-09 boundary and OS backup decision 148 remain in effect.

## Consequences

- The PWA cannot restrict or verify the OS save destination or any transfer the parent carries out separately. Keep this limitation in the independent P-09 re-review.
- Verify iPhone export/save and Android file-picker import with synthetic data under D-09. The import merges a point-in-time backup. Phase 2 remains responsible for continuous sync and change propagation.
