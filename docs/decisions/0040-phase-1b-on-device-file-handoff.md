# 0040. Save v3 exports locally and support a manual JSON handoff

- Date: 2026-12-14
- Status: proposed, PO workflow confirmed and independent re-review pending
- Requirements: D-09, P-09

## Context

The existing adapter hands a complete file to the OS share sheet, or initiates a browser download. It cannot verify where either path saves. ADR 0027 directs iPhone users to On My iPhone. Decision 148 approved OS backup with Advanced Data Protection, which is separate from user-directed export sharing. Phase 1b adds medicine and temperature records to exports. The PO wants to exchange JSON between their iPhone and their wife's Android phone before sync is available.

## Options

1. Keep both existing save paths. The automatic download path cannot verify whether the destination is local.
2. Offer the established On My iPhone procedure through an explicit OS share handoff and disable the automatic download fallback. The OS still shows other destinations, and the app cannot attest which one was chosen.
3. Require a save API that can enforce an on-device destination. The existing adapter exposes no such guarantee. An enforceable alternative would need validation before the v3 release.

## Decision

Use option 2 for local saves and support manual cross-platform transfer of the JSON file. Explain that the full backup contains private records before opening the system sheet. Disable the automatic download fallback. The receiving parent chooses the local file in the existing import screen, reviews the merge preview, and confirms any local deletions separately.

Verify a compatible removable USB drive as the offline path. Save the file locally, copy it onto the drive, then open it from the receiving phone's local file picker or copy it to internal storage first. Confirm that the actual phones can read the drive and that the needed adapters are available. See [Apple's iPhone external storage guide](https://support.apple.com/en-euro/guide/iphone/iph95baac91f/ios) and [Google's Android USB storage guide](https://support.google.com/files/answer/9301516).

AirDrop–Quick Share is optional for devices that support it. Confirm compatibility and complete a transfer with no internet route before offering it for these phones. Exclude hosted QR and download links. Google's documentation distinguishes direct cross-platform support from a QR flow that stores files on Google servers. See [Google's Quick Share guide](https://support.google.com/android/answer/9286773?hl=en). The existing P-09 boundary and decision 148 remain in effect.

## Consequences

- The PWA generates and reads local files. The OS handles the parent-selected handoff outside the PWA's control. The app cannot restrict or verify the OS destination or transport.
- Test iPhone save → offline transfer → Android import with synthetic files under D-09. Test Android export → iPhone import before documenting both directions. The P-09 review remains open until independent re-review. The handoff merges a point-in-time backup. Phase 2 remains responsible for continuous sync and change propagation.
