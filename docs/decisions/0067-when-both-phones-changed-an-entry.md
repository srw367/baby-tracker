# 0067. Both changed an entry: the later arrival wins, and the other version is shown

- Date: 2026-12-29
- Status: proposed; amended by 0074 (a late request alone gives no new number), 0075 and 0077 (both phones are told)
- Requirements: D-04, D-05, D-12, F-04, F-21, SYNC-03, SYNC-04, SYNC-06
- Design: `docs/design/sync-and-server.md` §4

## Context

D-04 lets the most recent edit win per entry, ordered by the server. The PO took "most recent" as last to
arrive (Q9). Applied without exceptions, this has four bad results:

- a request repeated after a lost reply overwrites an edit made in between;
- a deletion with old values overwrites a correction;
- an old running copy restarts a stopped timer;
- a phone that was offline for a week replaces yesterday's dose, and nobody notices.

## Options

1. **Plain last arrival wins.** Simplest, with the results above.
2. **Merge field by field.** Fewer lost edits, but it can build an entry that nobody entered, such as one parent's
   amount with the other's unit, and it isn't D-04.
3. **Always ask a parent.** Nothing is decided wrongly, but the two phones differ until someone answers.
4. **Last arrival wins, with exceptions for repeats, deletions and stopped timers; the version that lost is shown**
   on the phone that sent the later edit.

## Decision

Option 4, as the table in §4.1. The server finds the exceptions by comparing with the version the edit was based on, and repeats by the phone's own edit number (`localSeq`). A deletion
always wins, also in a repeat or an offer, and `deleted` never goes back to 0.

Each request also has a random id, and carries the ids of the last answered request and of all since. If the last request the server accepted isn't among them, the
phone was restored to an older day, or the request is late. The phone then takes a new phone number, so its edits on the old state count as a conflict and are shown. A plain
request counter was rejected: a restored phone that keeps trying offline counts past the server's number and isn't noticed.

The server notes which version an edit replaced, and repeats the notice until the phone has fetched past it. A lost reply can't lose it. A sync that deletes a medicine entry names it on Home.

Undo of a delete makes a copy once a phone is connected, because the phone can't know whether the deletion already arrived.

## Consequences

- Both phones always converge without a question. One tap brings back the other version.
- Only the later sender is told; the earlier parent sees the new values. (Changed by 0077: both are asked.)
- D-04 needs an addition to its wording (proposed to the PO).
- The rules ran through 1.36 million random histories in a model without a fault. The simulation later found faults that the model couldn't see (#245, 0074, 0075). The server's code is tested against that model, and any change to the rules is tried there first.
- A pull adds 1 to `localSeq` when it changes a record, so open forms and Undo notice it. Every edit form has to check it; today only two do. This replaces the rule in
  ADR 0028 that a pull must empty the Undo slot, which would have removed Undo a second after each entry.
