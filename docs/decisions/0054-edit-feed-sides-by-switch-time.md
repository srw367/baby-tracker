# 0054. Edit the sides of a stopped feed by moving, adding and removing switches

- Date: 2026-12-23
- Status: proposed
- Requirements: F-07, F-01, D-10, N-09; builds on ADR 0011 and 0042
- Issue: #57. Design: `docs/design/outings-and-growth.md` §8

## Context

ADR 0042 made the start and end of a stopped breast feed editable. What can't be fixed is
a wrong side, or a switch that was forgotten, late or tapped by mistake. A feed is a list
of sides, each with its own start, end and zones. Between two sides there is normally no
gap, but catch-up and imports can leave a short break.

## Options

1. **Minutes per side**, like the Past feed form. Easy to think in, but the end would
   follow from the minutes and compete with the End field of ADR 0042. Breaks would be
   lost, and rounding to minutes would change sides the parent didn't touch.
2. **Switch times.** Start and End stay where they are; the parent moves, adds or removes
   the switches between them. One time per switch, and untouched times stay exact.
3. **Start and end for every side.** Can express everything, breaks included, but the
   parent has to keep two fields equal for every switch, and overlaps become easy to
   make.

## Decision

Option 2. Each row has Left or Right and the time that side began. Moving that time also
moves the end of the side before, unless there is a break between them. Removing a switch
joins two sides. Adding one splits a side and gives the new part the other side.

Everything is saved in one write that is refused if the feed was changed meanwhile, with
one Undo. The rules of ADR 0042 for Start and End apply unchanged. No storage change.

## Consequences

- Covers the usual timer mistakes with one time to type.
- The end of a side just before a break can't be moved on its own. The parent can remove
  the switch, which also removes the break, and add it again.
- Parents who think in minutes have to work out the time. The row shows the new minutes
  after saving.
