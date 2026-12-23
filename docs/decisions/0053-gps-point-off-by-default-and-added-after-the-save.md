# 0053. The GPS point is off by default, rounded, and added after the outing is saved

- Date: 2026-12-23
- Status: proposed (needs the PO's answer and a security review)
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

A2, B2, C2, D2 and E2.

- One request per started outing. No tracking, nothing for a past outing.
- The request prefers satellites (`enableHighAccuracy: true`) and gives up after 30 s.
- A point is stored only with an accuracy of 1,000 m or better and within 5 minutes of
  the start.
- The point can be removed from an entry. It is never shown on a map, linked to one or
  logged.

## Consequences

- P-01 and P-09 hold for what the app does. The app can't promise that a position lookup
  uses no network. The PO has to accept that or drop the point.
- Rounding makes the point less exact. It doesn't hide where we live.
- Starting indoors will often give no point.
- Files exported earlier keep a point that is removed later.
- From Phase 2 the point would also be on the Pi and the other phone.
- The permission belongs to the web address, so other pages on the same `github.io` host
  would share it until the app moves to the Pi.
- How an installed iPhone app keeps the permission has to be checked on the phone.
- If the PO drops the point before version 4 ships, the field is left out. Afterwards it
  could only stay empty (ADR 0049).
