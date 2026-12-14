# 0036. Use rolling event time for the Home tiles

- Date: 2026-12-14
- Status: proposed
- Requirements: F-06, F-07, S-18, D-05, D-10, D-11

## Context

Home displays one recent medicine and one recent temperature independently. The phrase “logged in the last 24 hours” could refer to when the event happened or when it was typed in.

## Options

1. Use the last 24 elapsed hours of event `start`. Matches the care event and supports the existing kind/start index.
2. Use `createdAt`. Shows recently typed data even when it represents an older care event.
3. Use the current home calendar day. Fits the Today summary, but hides eligible entries at midnight and gives unequal windows across DST.

## Decision

Use the interval `(now − 24 h, now]` in UTC event time, evaluated independently for each kind. The PO confirmed that the medicine tile ages from when the dose was given. Apply the same rule to when a temperature was taken. Skip tombstones, malformed and future records. Break equal-start ties with `createdAt` then `id`, in descending order. Use only event time for each displayed age.

## Consequences

- A backdated entry can appear in Timeline without appearing on Home. Time zone and DST changes cannot shift expiration.
- Existing live queries and the Home clock handle writes and refresh. Each displayed winner also schedules its own expiry.
