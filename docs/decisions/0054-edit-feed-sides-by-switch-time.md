# 0054. Edit the sides of a stopped feed by moving, adding and removing switches

- Date: 2026-12-23
- Status: accepted
- Requirements: F-07, F-01, D-10, N-09; builds on ADR 0011, 0042 and 0043
- Issue: #57. Design: `docs/design/outings-and-growth.md` §8

## Context

ADR 0042 made the start and end of a stopped breast feed editable. What can't be fixed is
a wrong side, or a switch that was forgotten, late or tapped by mistake. A feed is a list
of sides, each with its own start, end and zones. Between two sides there is normally no
gap, but catch-up and imports can leave a break.

## Options

**A. What the parent edits**

1. Minutes per side, like the Past feed form. Easy to think in, but the end would follow
   from the minutes and compete with the End field of ADR 0042. Breaks would be lost, and
   rounding to minutes would change sides the parent didn't touch.
2. Switch times. Start and End stay where they are; the parent moves, adds or removes the
   switches between them. One time per switch, and untouched times stay exact.
3. Start and end for every side. Can express everything, breaks included, but the parent
   has to keep two fields equal for every switch, and overlaps become easy to make.

**B. Removing a side that follows a break**

1. The side before runs on to the end of the removed one, as without a break. The break
   is then counted as feeding: Left 9:00–9:10 and Right 9:30–9:40 become 40 minutes of
   Left.
2. The same, with each side's minutes shown before Save. Visible only to a parent who
   checks them.
3. Only the removed side goes; no other side changes. Nothing is invented. The removed
   side's minutes leave the total.
4. Refuse to remove it. Safe, but a side tapped by mistake after a break stays.

**C. A typed time that fits twice** (AM and PM in a long feed, or the repeated autumn
hour)

1. Take one by a rule (the earlier, or the later not in the future, as ADR 0043 does for
   a new entry). Fast, but it can silently move a switch by hours.
2. Show a button for each and let the parent choose.

## Decision

A2, B3 and C2.

- Each side row has Left or Right and the time that side began. Moving that time also
  moves the end of the side before, unless there is a break between them.
- Adding a switch splits a side and gives the new part the other side.
- Removing a switch joins two sides that touch. After a break it removes only that side.
- Each side's total is shown live, so the effect is seen before Save.
- The box is the catch-up box of ADR 0043, its AM/PM toggle included. When a time still
  fits twice, the parent taps the one meant. The limits use the Start and End as edited.
- No edit may create a new side of zero length.
- Everything is saved in one write, with one Undo. Every save of a breast feed, also a
  change of Start or End alone, is refused if the feed was changed meanwhile. No storage
  change.

## Consequences

- Covers the usual timer mistakes with one time to type.
- The end of a side just before a break can't be changed on this screen. Removing the
  side after it, then changing End, then adding the switch again does it; the parent
  types each time, and the totals show the result.
- Parents who think in minutes have to work out the time; the live totals help check it.
- Two sides of the same value can end up next to each other. They are left as they are.

## Amendment 1 (2026-12-31, #318)

A breast feed from the paper logs can have no length: every side ends when it starts. Moving
its Start moves every side and the End by the same amount, so it still has no length. This is
the one case in which an edit may store a side of zero length: as the moved copy of a stored
one, and only when no side of the stored feed has a length. A length is stored when a parent
enters an End or a side's times.

The edit form goes by the stored feed and by what was entered in this edit, never by what the
fields pass through. An entered End stays where it was put while the Start moves, and a side
that was given a time keeps it. A feed stored with a length is edited as before #318.
