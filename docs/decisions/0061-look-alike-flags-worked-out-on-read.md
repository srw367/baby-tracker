# 0061. Look-alikes are worked out when read, within fixed bounds, and settled one at a time

- Date: 2026-12-28
- Status: proposed
- Requirements: D-12, N-01, N-04, N-09, N-10, S-13, F-21
- Issue: #184. Design: `docs/design/same-event.md` §3, §4, §8

## Context

Pairs appear through an import or a sync, and disappear when an entry is edited, deleted or
settled on either phone. The same goes for events whose entries are both deleted (ADR 0059). A
parent has to notice them, medicine above all, without the app getting in the way at night. A
history can hold 15,000 entries, and an import may bring 60,000, all with the same start.

## Options

How a flag exists:

1. **Stored on the entries** when an import or sync finds a pair. Quick to read. Every edit,
   delete, undo and sync must then keep it right, and it would itself need syncing.
2. **Worked out on read**, comparing every entry with all others in its window. Never out of
   date. With 60,000 equal starts it takes 1.8 billion comparisons.
3. **Worked out on read, with bounds** on the rows read, the comparisons per entry and the pairs
   kept. Always quick. Past a bound, a pair can be missed or show later.

How it is settled:

- **A. A dialog** when a sync finds something. Can't be missed, but it interrupts logging and
  gets tapped away.
- **B. Buttons on the Timeline rows.** No extra screen, but the two may be on two days, deleted
  entries aren't there, and a small button is easy to hit by mistake.
- **C. A screen with one question at a time**, reached from Home, the Timeline, the import
  result and Settings.

## Decision

Options 3 and C. Home and the Timeline read at most the newest 1,000 rows of their range, each
entry is compared with the 20 before it of its kind, and the search ends at 2,000 look-alikes.

Home looks at the last 7 days, the Timeline at its day, and the import result and the Settings
list at everything. Questions about deleted entries are on Home, the import result and in
Settings.

Medicine shows near the top of Home and comes first on the screen. Its buttons wait to be read,
and removing a dose or leaving it deleted asks once more. Its texts state what was logged and
nothing else.

## Consequences

- No clean-up code: a question is gone as soon as the entries no longer fit.
- Real data stays far below the bounds: about 400 rows a week for two phones.
- A question left open for more than 7 days is in Settings, not on Home.
- Totals may count both entries until a pair is settled. Home and the screen say so.
- Home moves its log buttons down a little while a medicine question is open.
- A large first import can bring many questions. They can wait; there is no "keep all" button.
