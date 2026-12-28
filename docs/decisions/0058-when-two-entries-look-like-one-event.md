# 0058. When two entries look like one event

- Date: 2026-12-28
- Status: accepted
- Requirements: D-12, D-03, D-10, F-21, F-22
- Issue: #184. Design: `docs/design/same-event.md` §2

## Context

D-12 flags entries from different phones of the "same kind, at about the same time". Catch up
already warns about look-alikes: diapers and bottles within 10 minutes, sleeps and breast feeds
that overlap. It warns while the parent is typing, where a false alarm costs little. A flag on
stored entries has to be settled, so false alarms become a chore. A missed pair counts twice,
as it does today.

## Options

1. **Catch up's rule as it is, for every kind.** One rule. Flags a breast milk bottle and its
   formula top-up, two foods of one meal, two temperatures taken in a row, and two feeds whose
   times touch by some seconds.
2. **Exact match of time and details.** Hardly any false alarms, but two parents rarely log the
   same minute or amount, so it misses most real cases.
3. **Catch up's rule plus the details that tell events apart, and a window per kind.** A small
   table to maintain. A detail logged wrongly on one phone hides a pair.
4. **A score from time, details and place.** Tunable, but nobody could say why a pair is or
   isn't flagged.

After one of two is removed, the one that stays may look like a third entry:

- **A. Ask again.** Right for three logs of one event. With two real diapers close together it
  invites a parent to remove a real one.
- **B. Don't ask again about the same two phones.** One phone logs an event once, so the entry
  that stays already has its match there.

## Decision

Option 3, with the table in §2.1 of the design, and option B for the kinds with a time window.
Overlapping sleeps, breast feeds and outings are still asked about, since two can't happen at
once.

- Details count only when a difference means another event: milk, food, medicine name, the
  measured value, outing or walk. Amounts, doses, nap or night, sides, ratings, place and
  comments don't.
- Intervals must overlap for at least half of the shorter one.
- Medicine has the widest window among the everyday kinds, 60 minutes, because a missed pair
  matters most there. The number is about how late a parent logs. It says nothing about dosing
  and is never shown.
- "Different phones" means a different `createdBy`. Two **deleted** medicine entries are asked
  about whoever logged them: one phone may have logged a dose twice, and each parent deleted
  another one. For other kinds this would mostly add questions after a parent cleans up a
  double tap, so it stays a stated gap.
- An entry is in one shown pair at a time, with its nearest look-alike.
- Running timers wait until they are stopped.
- The same rule compares deleted entries (ADR 0059).

Catch up keeps its own wider rule and takes the 10-minute window from the same place.

## Consequences

- Known misses: the same medicine under two names, a food spelled two ways, one parent's wet
  and the other's dirty, a phone clock that is wrong by more than the window.
- An event logged twice on one phone and once on the other leaves two entries after one
  question. Catch up warns about the same-phone case.
- The windows are estimates. After two weeks of sync, compare how many pairs were kept with how
  many were removed, and adjust. Changing them needs no storage change.
- An entry logged again after the app was reinstalled counts as another phone.
