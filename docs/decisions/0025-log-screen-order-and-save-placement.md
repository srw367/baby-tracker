# 0025. Log screen order and Save placement

- Date: 2026-12-10
- Status: Accepted (decision 148)
- Requirements: N-01, N-02, N-03, F-01, F-06, F-08, F-15, F-16, F-17
- Issue: #34 (PO decision 114). Design: `docs/design/entry-logging-ui.md` §5.5

## Context

Using the live app, the PO found that the main choices on the log screens
were pushed below the fold by Location and Comment, which sat between the time
control and the buttons. PO decision 114: nursing Left and Right go in one
row, and on all log screens the main choices come before Location and
Comment, so the main options fit on an iPhone screen without scrolling.

Constraints:

- Choice buttons save at once (ADR 0020), so the time must be set before the
  tap: the time control has to stay above the choices.
- Touch targets ≥ 60 px, quick-log buttons ≥ 72 px (N-01); ≤ 2 taps to log
  (N-03); dark mode follows the phone (N-02).
- Smallest screen to support: 375 × 667 (iPhone SE size); main device
  390 × 844 class (iPhone 15).
- Location (F-16) and Comment (F-08) are optional and usually untouched; so is
  Time to put down (F-17).
- Forms that do not save on a choice (bottle, past feed, past sleep, edit
  forms) need a Save button somewhere, and running screens have Stop.

## Options

Order is fixed by the PO decision (time, choices, then Location and
Comment). The real choice is where Save (and Stop) sits.

1. **Save at the very end, after Comment** (the wireframe's "big Save at the
   bottom"). Pros: one obvious place, reached after every field. Cons: on a
   375 × 667 screen every save needs a scroll once the Location chips wrap,
   only to pass fields that are optional and usually untouched. Defeats the
   aim of #34.
2. **Save directly under the main choices, above an "Optional" group with
   Location and Comment.** Pros: Save lands at about 520–600 px, in the thumb
   zone, without scrolling on the smallest screen; the usual path (time →
   choice → Save) never scrolls; on a 6.1" phone the optional fields are still
   visible right below. Cons: after typing a comment the parent scrolls up one
   flick to reach Save; a field below the button that commits it is slightly
   unusual.
3. **Sticky Save bar fixed to the bottom of the viewport.** Pros: always under
   the thumb whatever is scrolled. Cons: iOS Safari moves fixed elements when
   the on-screen keyboard opens (the comment textarea is exactly where that
   happens); the bar covers the Optional fields and the toast slot; it adds a
   layout mode to test in light and dark and on both screen sizes.

For thumb reach, the #6 rule "buttons that save sit in the lower half" was
also reconsidered: with Location and Comment moved below, the choices start
about 330 px from the top, above the middle of an 844 px screen, so the rule
cannot hold.

## Decision

- One order on every log screen: header → time control(s) → main choices →
  Save or Stop → "Optional" group (Time to put down where present, Location,
  Comment last). Past sleep puts Start and End before Nap / Night like the
  other screens. Running screens keep Started under the timer and Ended right
  above Stop.
- **Option 2**: Save (and Stop) sits directly under the main choices. It is
  the simplest option that keeps the main path scroll-free; the optional
  fields are rarely used, so the extra flick after a comment is the cheaper
  cost. Save commits every field on the form, including those below it.
- Nursing Left and Right are two half-width 72 px buttons in one row (about
  167 px wide at 375 px); Bottle… and Past feed… become a 60 px pair, which is
  what lets the feed chooser fit at 375 × 667. Nap and Night stay stacked.
- Thumb reach: buttons that save or start are never in the top third of the
  viewport, and on the choosers and the bottle form they fit without
  scrolling at 375 × 667 and 390 × 844 (tests keep 20 px / 93 px for the iOS
  bars that Playwright does not emulate). This replaces "lower half".
- Time to put down joins the Optional group on sleep screens; on the running
  screen it saves as you go and Stop flushes it first.

## Consequences

- Easier: the common two-tap logs and the bottle form never scroll; one rule
  for every screen, including solids (#33) later.
- Harder: running feed and sleep screens fit at 390 × 844 but not at
  375 × 667 (Stop needs a short scroll there; the Home card's Stop stays one
  tap). Fitting them would mean collapsing Ended behind a Change button, which
  adds a tap to a back-dated stop; left as an open question to the PO (design
  Q8).
- The existing N-01.3 "lower half" check is replaced by N-01.8; new cases
  N-01.5 to N-01.10, N-03.2 and N-01.M2; F-08.9 checks that Location and
  Comment entered below Save are stored by Save.
- `entry-fields.ts` returns the time part and the optional part separately.
- Revisit if real use shows parents often add comments (then a second Save
  under Comment, or option 3, could be worth its cost).
