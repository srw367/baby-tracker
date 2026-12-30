# 0050. The later taps of a quick burst are ignored on anything unseen

- Date: 2026-12-23
- Status: accepted (PM)
- Requirements: F-04, F-07, N-01, N-09
- Issues: #137, #141, #143. Design: `docs/design/entry-logging-ui.md` (the rule in
  full).

## Context

A screen, question, label or toast can change under a finger that is still tapping.
The second tap of a double tap then saves, changes, deletes or stops something the
parent never saw: a timer stopped from a card that had just moved (#137, #141),
and on other screens a feed switched, a rating given or a save undone (#143).

## Options

1. **A wait on each button that could be hit.** Explicit, but every new button
   needs someone to think of it, and the ones missed stay open.
2. **Undo only.** No delay anywhere, but the parent has to notice the mistake, and
   not every action has an Undo.
3. **Move the layout** so that no button comes up where another was. Screen sizes,
   text size and fonts differ, so no layout can promise it.
4. **One page-wide rule** for the later taps of a burst, plus the wait to read on
   controls that stop a timer. Covers new screens without extra work, at the price
   of some deliberate quick taps.

## Decision

Option 4, in `src/ui/components/wait-to-read.ts`.

- A burst is a run of presses, each less than **400 ms** after the last and within
  **24 px** of it on each axis.
- A later press of a burst is ignored when its control was not at that spot, saying
  the same words, when the burst began. A control that was laid out but hidden then
  (`visibility: hidden`, as below a late list, #189) was not there.
- A control that stops a timer, when it comes up or moves, also takes no press for
  **800 ms**, the time to read which timer it is, and until 400 ms after the last
  press. Since 2026-12-28 this also holds for the last confirmation of an import that
  deletes entries (#202), because it can't be undone. Since 2026-12-28 Save on the medicine form waits the
  same when a last dose arrives 400 ms or more after a change of medicine or time
  (#208, ADR 0033). Since 2026-12-30 every button that answers a question on "Logged twice?" or "Deleted" waits
  the same, counted from when the question is on screen (#250).

How to mark a new button:

- Nothing: it is guarded. This is the default.
- `data-nav`: it only opens a screen (never on one that writes anything). A toast
  action gets it with `opensScreen: true`.
- `data-same="key"`: it is redrawn with the same meaning in the same place, and
  should work at once.

## Consequences

- A deliberate second tap on the same spot less than 400 ms after the first is
  ignored when the control there is new. With some screen and font sizes, and some
  scroll positions, a Home button and the next screen's button share a spot: with
  Home scrolled to the end, Diaper and Wet (375x667 and 390x664); mid-scroll, Sleep
  and Night (390x844). At 320x568 with Home scrolled to the end, Diaper and Wet no
  longer meet.
- Forgetting a mark costs one ignored quick tap, not an unseen change.
- Automated tests tap faster than a person, so a test that taps a new control on
  the spot just tapped pauses 400 ms first.
