# 0020. Quick log: choice buttons save, running entries save as you go, places are inline chips

- Date: 2026-12-09
- Status: accepted by the PM on 2026-12-09, pending PO review (decision 92)
- Requirements: N-01, N-03, F-03, F-01, F-02, F-04, F-15, F-16

## Context

N-03: logging an event takes no more than 2 taps from app open. The Home
screen has Feed, Sleep and Diaper buttons (tap 1). The wireframes give every
entry screen "fields, big Save at the bottom", which makes a diaper Home →
Diaper → Wet → Save: 3 taps. F-16 asks for a location change in one tap from
saved places, while the wireframe shows a single location chip (which would
open a picker: 2 taps). F-15 asks that the put-down rating saves in one tap
(vv-plan). A bottle needs an amount (data-model Q2), so it cannot be logged
from nothing in 2 taps.

## Options

1. Keep the wireframe: choose a type, then Save. Uniform; fails N-03 for
   diapers and timers.
2. Put every subtype on Home (Wet, Dirty, Both, Left, Right, Nap, Night,
   Bottle): 1 tap each, but 8+ buttons crowd the screen that Phase 3 also needs
   for solids, pump, medicine, temperature, outing and growth.
3. Home keeps Feed/Sleep/Diaper. On the next screen the shared fields (time,
   location, comment) sit above big choice buttons that save at once: Wet /
   Dirty / Both; Left / Right (start a timer); Nap / Night (start a timer);
   "Repeat last bottle" (copies the last bottle's amount and milk). A bottle
   with a new amount, past entries and edits are forms with Save. On a running
   entry, each change is saved when made. Saved places are an inline row of
   chips, one tap each.

## Decision

Option 3. Choice buttons are the save; one write per screen at a time (the
buttons are disabled while it runs, so a double tap logs once). After a save,
diapers and bottles return Home with a toast (Edit now, Undo in #11); a timer
start opens its running screen, where the night rating prompt waits. On running
screens, side switch, stop, nap/night, rating, location and settle minutes
write immediately and the comment writes on blur, so a closed app loses
nothing (F-04, D-07). The location field is an inline chip row ordered
selected, default, Home, then the rest by name.

## Consequences

- N-03 holds for diapers, timer starts and a repeated bottle; a new bottle
  amount is 3 taps (design Q1). Adjusting time, location or comment first is
  optional and adds taps by choice.
- Deviation from the wireframe's "big Save" on quick-log screens only (design
  Q7); forms keep Save.
- A wrong tap saves a wrong entry; the toast's Edit (and Undo from #11) is the
  fix, so #11's undo matters for this pattern.
- Autosave on running screens means each change replaces the one-level undo
  slot (data-model §6.2). #11 should label undo by action.
- With many saved places the chip row wraps to several lines; revisit
  (e.g. "More…") if the list grows past about eight.
