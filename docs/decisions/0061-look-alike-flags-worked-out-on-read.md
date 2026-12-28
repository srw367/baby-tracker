# 0061. Look-alike flags are worked out when read, and settled one pair at a time

- Date: 2026-12-28
- Status: proposed
- Requirements: D-12, N-01, N-04, N-09, S-13, F-21
- Issue: #184. Design: `docs/design/same-event.md` §3, §4, §6

## Context

Pairs appear through an import or a sync, and disappear when an entry is edited, deleted or
settled on either phone. A parent has to notice them, a medicine pair above all, without the
app getting in the way at night. A history can hold 15,000 entries.

## Options

How a flag exists:

1. **Stored on the entries** when an import or sync finds a pair. Quick to read. Every edit,
   delete, undo and sync must then keep it right, and it would itself need syncing.
2. **Worked out on read**, for the days a screen shows. Never out of date, nothing stored.
   Each read does a little more work, and a list of everything needs one full scan.

How it is settled:

- **A. A dialog** when a sync finds a pair. Can't be missed, but it interrupts logging, and it
  is the kind of thing that gets tapped away.
- **B. Buttons on the Timeline rows.** No extra screen, but the two entries may be far apart or
  on two days, and a small button next to a row is easy to hit by mistake.
- **C. A screen with one pair at a time**, reached from Home, the Timeline, the import result
  and Settings.

## Decision

Options 2 and C. Home looks at the last 7 days, the Timeline at its day, and the import result
and the Settings list at everything, once.

A medicine pair shows near the top of Home and comes first on the screen. Its buttons wait to
be read, and removing a dose entry asks once more. Its texts state what was logged and ask "one
dose or two?", nothing else.

## Consequences

- No clean-up code: a pair is gone as soon as the entries no longer fit.
- A pair older than 7 days that was left open shows on its day and in the Settings list, not on
  Home.
- Totals may count both entries until the pair is settled. Home and the screen say so.
- Home moves its log buttons down a little while a medicine pair is open.
- A large first import can bring many pairs. They can wait; there is no "keep all" button.
