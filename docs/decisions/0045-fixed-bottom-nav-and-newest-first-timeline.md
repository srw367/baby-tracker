# 0045. Fixed bottom nav (position: fixed) and newest-first Timeline

- Date: 2026-12-21
- Status: accepted (PO decision 271, 2026-12-21)
- Requirements: N-01, N-03, F-11, S-13 (also N-02, N-09)
- Issue: #68. Design: `docs/design/shell-layout-and-polish.md`

## Context

PO feedback on the live app: the bottom navigation must stay fixed to the bottom
of the screen on every page, with the content scrolling above it and nothing
hidden behind it; the Timeline must show the newest entry first; rows must give
the text the full width.

Today the nav is the last flex child of `#app` (`min-height: 100dvh`), so it sits
at the bottom of the screen only when the page is short, and it is hidden on `log`
and `catch-up` routes. No sticky Save bar exists (ADR 0025 rejected one), so the
nav would be the only fixed bar.

Constraints: iPhone standalone PWA with `viewport-fit=cover`; home indicator
(`env(safe-area-inset-bottom)`); iOS keyboard; the existing fit tests read
`window.scrollY`; the form guard already runs on `hashchange`.

## Options

Nav layout:

1. **`position: fixed` nav, document scrolls, `#app` bottom padding equals nav
   height plus safe area.** Pros: the document stays the scroller, so the iOS
   status-bar tap scrolls to top, `window.scrollY` tests stay meaningful, the
   toast and banners keep their current model. Cons: the padding must track the
   nav height (one token, `--nav-h`); a fixed bar can float oddly when the iOS
   keyboard opens (handled by hiding it while a text field has focus).
2. **Flex shell: `#app` is `100dvh`, `main` is an inner scroller (`overflow-y:
   auto`), nav a non-scrolling flex child.** Pros: no padding sum, nothing can be
   hidden by construction. Cons: iOS status-bar tap no longer scrolls to top;
   inner scrollers on iOS have rubber-band and `100dvh` quirks; every
   `window.scrollY` check in `layout.spec.ts` becomes vacuous and must move to
   `main.scrollTop`; Playwright scroll and fit helpers change.
3. **Keep the nav in flow** (today) and only make it sticky (`position: sticky;
   bottom: 0`). Pros: smallest change. Cons: sticky bottom inside a flex column
   with a safe-area padding on the parent still leaves the safe area below it
   unfilled, and it is the least predictable on iOS; the PO asked for "fixed".

Timeline order: oldest-first (today) or newest-first (PO). Newest-first is the
request, not a real alternative; the only choice is where damaged records go
(kept at the top, they need attention) and whether to reverse in the view model
(yes, the one `byOrder` comparator; the repository and `listTimelineDay` stay
ascending, so no data or storage change).

## Decision

- **Option 1.** `position: fixed` nav on every route, `#app` padding-bottom
  `calc(var(--nav-h) + env(safe-area-inset-bottom))`, nav hidden only while a
  text field has focus (keyboard). It keeps the document as the scroller, so the
  existing tests and the status-bar tap keep working, and the "nothing hidden"
  rule is one testable padding.
- The nav is now shown on log and catch-up routes too (PO: "every page"). The
  form guard already handles a tap on a nav link from a dirty form (hashchange
  guard, entry-logging-ui §4.7).
- Timeline rows newest first by reversing the single comparator in
  `timeline-vm.ts` (start, createdAt, id all descending). Damaged group stays
  above the rows.
- `--nav-h` is 52 px (48 px when the viewport is under 700 px tall), down from
  60. The 60 px minimum in N-01 is for quick-log buttons; nav items are not
  quick-log buttons and 48 to 52 px is above Apple's 44 pt minimum. This is a
  reading of N-01, flagged to the PM in the design (Q1).

## Consequences

- Easier: one rule for every screen; existing `window.scrollY` tests stay valid.
- Harder: every screen loses `--nav-h` plus the safe area (52 + 34 px on an
  iPhone 15) at the bottom, including log forms that were tuned to fit 375 x 667
  with no nav. The N-01.6/N-01.7 fit reserves must grow by `--nav-h` (design
  N-01.19). If the bottle form no longer fits at 375 x 667, the fallback is the
  `max-height: 700px` 48 px nav, then a PM/PO decision; the nav is not removed
  from forms by the engineer.
- Tests that assert the nav is hidden on log routes change (design section 9).
- Revisit if the keyboard rule misbehaves on the real iPhone (device check D5).
  D5 includes (N-01): switch apps while typing, come back with the keyboard
  closed: the bottom nav is visible, or returns after one tap.
