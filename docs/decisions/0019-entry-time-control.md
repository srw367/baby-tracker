# 0019. Entry time: "Now" plus one-tap past offsets, and the native picker for any other time

- Date: 2026-12-09
- Status: accepted by the PM on 2026-12-09, pending PO review (decision 92)
- Requirements: F-06, D-10, D-11, N-01, N-03

## Context

F-06: every new entry's time defaults to now, and one tap changes it to a past
time (the parent forgot to log). D-10: times are stored in UTC with the zone of
the phone; the data-model design (§3.1 rules 4 and 9, Q6) says a typed wall
time is read in the device zone for a new entry and in the entry's own zone
when editing, and no code may use the host's implicit zone. Constraints: no UI
library (ADR 0012), iPhone in the dark, one hand, ≥ 60 px targets (N-01), and
logging in ≤ 2 taps (N-03).

## Options

1. A time chip that opens a native `<input type="datetime-local">` only. Native,
   accessible and small to build; but every past time needs the picker (open,
   spin wheels, close), which is several taps, so "one tap to a past time" only
   holds in a loose reading.
2. A custom wheel or keypad built in the DOM. Full control of the look; a lot of
   hand-written code to get right (touch, accessibility, DST gaps) for one
   field.
3. Inline one-tap chips "Now", "−5 min", "−15 min", "−30 min", "−1 h" on the
   form, plus a visible native `datetime-local` field ("Other time") for any
   other time. The common late logs are one tap; any time is still reachable
   with the platform picker.
4. Option 3 with relative chips that stay relative until save (a "−15 min"
   entry saved 2 minutes later is 15 minutes before the save). Surprising: the
   time on screen would drift while the parent types a comment.

## Decision

Option 3. An offset chip sets an absolute instant at the moment of the tap.
"Now" is resolved at the save tap (the repository stamps `now()`), so a quick
log is within 1 s of the tap. The picker's wall-clock string is converted with
`fromLocal` / `toLocalParts` in the device zone (new entry) or the endpoint's
zone (edit), never with `new Date(value)` or `valueAsNumber`. An empty picker
value (iOS "Clear") is ignored. The same component serves end times ("Ended"
on a running timer, "End" on past forms).

## Consequences

- One tap covers the usual "forgot to log a few minutes ago" case; the offsets
  are a PO question (design Q2) and are a constant to change.
- The picker has minute precision, so a picked time has zero seconds.
- iOS may ignore the picker's `max`; the form still checks "not in the future"
  (same 5-minute tolerance as `validateEntry`).
- The pure helpers (`time-vm.ts`) are unit-tested under host `TZ=UTC` and
  `TZ=Asia/Kolkata` like the rest of the time code.
