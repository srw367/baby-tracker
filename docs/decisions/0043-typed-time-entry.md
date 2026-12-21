# 0043. Typed time entry with day chips; −10 min offset

- Date: 2026-12-21
- Status: accepted (PO picked wireframe A, 2026-12-21)
- Requirements: F-06, N-01, N-02, D-10; amends ADR 0019

## Context

Past entries use the native `datetime-local` picker (ADR 0019), whose iOS wheels are slow
for "yesterday 7:45 PM" (#87). The PO also asked for a −10 min chip (#73, decision 250).

## Options

1. Keep the wheel only: no work, PO finds it rough.
2. A typed time plus day chips, wheel replaced by a date-only "Other day…" picker.
3. A custom hour/minute grid: more taps than typing, more code.

## Decision

Option 2, in the shared time field (`src/ui/components/time-field.ts`), so every
time control (new entries, past forms, Start/End in Edit) gets it.

- Chips: Now, −5m, −10m, −15m, −30m, −1h (`OFFSETS_MIN = [5, 10, 15, 30, 60]`).
- Day: Today, Yesterday, and "Other day…" (native `type="date"` picker, max today).
- Time: a text field with `inputmode="numeric"` and an AM/PM toggle. Accepted input:
  `H`, `HMM`, `HHMM`, `H:MM`, `HH:MM` (e.g. `7` = 7:00, `745` = 7:45, `1230` = 12:30).
  Hours 1–12 use the AM/PM toggle; 0 or 13–23 are read as 24-hour and the toggle is
  ignored. Minutes 00–59. Anything else shows "Type a time like 7:45" and saves nothing.
- AM/PM default when the user types: the later of AM/PM on the chosen day that is not
  in the future (Today, 7:45 typed at 9 PM → 7:45 PM; at 9 AM → 7:45 AM; past days → PM).
  A tap on AM/PM always wins.
- The result line shows the resolved time, e.g. "Yesterday 7:45 PM · 22 h ago".
- Conversion: day + time → wall clock in the field's zone (the device zone for a new
  entry, the endpoint's own zone in Edit, ADR 0019, decision 217) via `fromLocal`; DST
  gap/overlap handled as `fromPickerValue` does today. A future instant shows "That time
  is in the future." as today.
- Choosing a chip or Now clears the typed state; typing or a day chip sets
  `{ mode: 'at', via: 'typed' }`.

## Consequences

Past entries are typed in 2–4 taps after opening the form. The wheel is gone except as
the date-only "Other day…". B2 (catch-up screen, F-22 proposed) will reuse this field.

## Amendment 1 (2026-12-21, after the #87 verifier FAIL)

- The typed time is applied on `change` (blur or the keyboard's Done/Enter), never on
  each `input` event. While typing, only the result line previews the time; `onChange`
  is not called. An empty or invalid box on `change` keeps the previous choice and shows
  the error; it never writes. This matters most for the running timer's Started control
  (`started-change.ts`), which saves on every `onChange` and must never get a partial time.
- The day used for a typed time is the field's current day: set by Today, Yesterday or
  Other day…, and also by Now or an offset chip (the day of that instant). In Edit it
  starts as the day of the entry's time. It never falls back to an older stored day.
- Tests type key by key (`pressSequentially`) for these paths; `fill()` alone is not enough.
