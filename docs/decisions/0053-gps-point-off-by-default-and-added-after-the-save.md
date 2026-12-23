# 0053. The GPS point is off by default, rounded, and added after the outing is saved

- Date: 2026-12-23
- Status: rejected (PO dropped the GPS point, 2026-12-23)
- Reason: the point would be mostly our own address, needed much protective work, and
  would be readable by other pages on the shared host.
- Requirements: F-14, P-01, P-09, D-05, D-09, D-01, N-03
- Issue: #157. Design: `docs/design/outings-and-growth.md` §5

## Context

F-14 stores "the phone's GPS point at start if allowed". An outing usually starts at the
front door, so the point is mostly our home. It would be the most sensitive data in the
app.

The app sends nothing: it asks the browser and stores the answer. But the phone finds
its position with satellites and also with nearby Wi-Fi and cell towers, through Apple's
or Google's service. The browser standard promises no particular source, and the page's
security policy doesn't cover it. `enableHighAccuracy` is only a hint. Google says that
with "Location Accuracy" off an Android phone uses satellites and sensors only.

## Options

**A. When to ask**

1. At every start, on by default. Follows F-14 most directly, but a permission question
   appears at the door, and the home's position is stored without a clear choice.
2. Only after it is turned on in Settings, off by default. "If allowed" becomes a
   deliberate choice per phone.
3. A button "Add this spot" to tap at the park. More useful data, but F-14 says "at
   start", so it needs a changed requirement.
4. No GPS. Also a changed requirement.

**B. Saving**

1. Wait for the position, then save. A slow or missing position delays or loses the
   entry.
2. Save first, add the point if it comes. Needs a small extra write that leaves Undo
   alone.

**C. Precision**

1. As delivered, a few metres: the exact house.
2. Rounded to 3 decimals, about 100 m. Enough to recognise a park.
3. Rounded to 2 decimals, about 1 km. Little use.

**D. Files**

1. In JSON and CSV.
2. In JSON only. The backup stays complete; the spreadsheet, which is more likely to be
   passed on, has no position.
3. In neither. A restore would lose data.

**E. Deleting an outing**

1. Keep the point in the tombstone, like other fields.
2. Empty it when the outing is deleted. Undo brings it back.

## Decision

Option A4, no GPS. The PO changed F-14 on 2026-12-23. The proposal before that was A2,
B2, C2, D2 and E2.

## Consequences

- Outings have no position field, permission, setting or phone check. The app never asks
  for the phone's location.
- The place name is what says where an outing was (F-14, S-09).
- The field is left out of version 4. Adding it later would need a new storage version
  (ADR 0049).
