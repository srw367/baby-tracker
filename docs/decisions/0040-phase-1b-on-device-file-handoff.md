# 0040. Retain manual JSON save and import for Phase 1b

- Date: 2026-12-14
- Status: share-only design passed independent re-review at `aee3fea`; removal of the download fallback in #71 pending PO approval
- Requirements: D-09, P-09

## Context

The existing adapter hands a complete file to the OS share sheet, or initiates a browser download. It cannot verify where either path saves. ADR 0027 directs iPhone users to On My iPhone. Decision 148 approved OS backup with Advanced Data Protection, which is separate from user-directed export sharing. Phase 1b adds medicine and temperature records to exports. The PO wants to exchange JSON between their iPhone and their wife's Android phone before sync is available.

## Options

1. Keep both existing save paths. The automatic download path cannot verify whether the destination is local.
2. Offer the established On My iPhone procedure through an explicit OS share handoff and disable the automatic download fallback. The OS still shows other destinations, and the app cannot attest which one was chosen.
3. Require a save API that can enforce an on-device destination. The existing adapter exposes no such guarantee. An enforceable alternative would need validation before the v3 release.

## Decision

The PO chose to retain manual JSON save and file-picker import for Phase 1b. Use option 2 for the v3 save action so that iPhone users still save with “Save to Files → On My iPhone”. Show that guidance before handing a file to the OS. When the file share capability is unavailable, refuses the file or fails, report the outcome without dispatching a download. Remove the secondary download action. Cancelling a share does not trigger a fallback. Apply this to both v3 export formats. The receiving parent selects the saved JSON in the import screen, reviews the merge preview, and confirms any local deletions separately. The app generates and reads files locally.

Track a safer transfer route and destination enforcement from option 3 in [#76](https://github.com/srw367/baby-tracker/issues/76). That follow-up can evaluate removable storage, direct nearby transfer with no internet route, or a handoff through the home Pi. The existing P-09 boundary and OS backup decision 148 remain in effect.

## Consequences

- A browser without file sharing shows an unavailable state before any file handoff. After a successful share, the app asks the parent to verify the file in On My iPhone. The status does not claim that the app verified the destination or completed a transfer. The independent reviewer checks that limitation under P-09.
- Verify iPhone export/save and Android file-picker import with synthetic data under D-09. The import merges a point-in-time backup. Phase 2 remains responsible for continuous sync and change propagation.
