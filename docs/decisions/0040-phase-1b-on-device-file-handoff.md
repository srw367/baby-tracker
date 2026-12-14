# 0040. Save v3 exports locally and support a manual JSON handoff

- Date: 2026-12-14
- Status: proposed, PO workflow confirmed and independent re-review pending
- Requirements: D-09, P-09

## Context

The existing adapter hands a complete file to the OS share sheet, or initiates a browser download. It cannot verify where either path saves. ADR 0027 directs users to On My iPhone. Decision 148 approved OS backup with Advanced Data Protection, which is separate from user-directed export sharing. Phase 1b adds medicine and temperature records to exports. The PO wants to exchange JSON between the two phones before sync is available.

## Options

1. Keep both existing save paths. The automatic download path cannot verify whether the destination is local.
2. Offer the established On My iPhone procedure through an explicit OS share handoff and disable the automatic download fallback. The OS still shows other destinations, and the app cannot attest which one was chosen.
3. Require a save API that can enforce an on-device destination. The existing adapter exposes no such guarantee. An enforceable alternative would need validation before the v3 release.

## Decision

Use option 2 for local saves and allow an explicit OS share handoff of JSON for nearby transfer to the other parent's phone. Explain that the full backup contains private records and identify the supported choices before opening the system sheet. Disable the automatic download fallback. The receiving parent chooses the file in the existing import screen, reviews the merge preview, and confirms any local deletions separately. A nearby AirDrop workflow is the proposed first path to check. The [Apple AirDrop guide](https://support.apple.com/en-mide/guide/iphone/iphcd8b9f0af/27/ios/27) documents that transfers can continue over the internet after leaving direct range. Verify a complete transfer with no internet route on both phones and with Wi-Fi and Bluetooth available. The existing P-09 boundary and decision 148 remain in effect.

## Consequences

- The PWA generates and reads local files. The OS handles the parent-selected handoff outside the PWA's control. The app cannot restrict or verify the OS destination or transport.
- Test the local save and the two-phone handoff with synthetic files under D-09. The P-09 review remains open until independent re-review. The handoff merges a point-in-time backup. Phase 2 remains responsible for continuous sync and change propagation.
