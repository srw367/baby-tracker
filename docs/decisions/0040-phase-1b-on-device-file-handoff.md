# 0040. Use an explicit on-device save procedure for v3 exports

- Date: 2026-12-14
- Status: proposed, pending PO confirmation
- Requirements: D-09, P-09

## Context

The existing adapter hands a complete file to the OS share sheet, or initiates a browser download. It cannot verify where either path saves. ADR 0027 directs users to On My iPhone. Decision 148 approved OS backup with Advanced Data Protection, which is separate from user-directed export sharing. Phase 1b adds medicine and temperature records to exports.

## Options

1. Keep both existing save paths. The automatic download path cannot verify whether the destination is local.
2. Offer the established On My iPhone procedure through an explicit OS share handoff and disable the automatic download fallback. The OS still shows other destinations, and the app cannot attest which one was chosen.
3. Require a save API that can enforce an on-device destination. The existing adapter exposes no such guarantee. An enforceable alternative would need validation before the v3 release.

## Decision

Propose option 2 for the entire v3 file save flow, for CSV and JSON. The app generates both locally, tells the parent to choose “Save to Files → On My iPhone” before the explicit handoff, and reports sharing unavailable if the supported path cannot open. Do not initiate an automatic download. Ask the PO whether this user-directed path and the prior OS-backup decision apply to the new data. Keep the P-09 review finding open until that policy is confirmed and independently reviewed.

## Consequences

- The PWA does not send files over the network or claim to verify an OS destination. The approved iPhone procedure needs a real-device round trip under D-09.
- A strict enforceable-destination policy blocks approval of this design until a supported local path is available. Merely removing the download fallback cannot enforce the destination of a share handoff.
