# 0086. A question that stands for several replaced versions is settled by the answer about the newest

- Date: 2026-12-31
- Status: Accepted (PM decision 436)
- Requirements: D-04, D-12
- Issue: #297. Design: `docs/design/sync-and-server.md` §4.5
- Amends: 0077 (how an answer hides a question)

## Context

Replaced versions of one entry with the same JSON share one question. It has a name (`rev`) for each, and until now an answer
under any of them hid it. So an answer about an older version also hid a later question that no parent had seen.

Two versions are only the same, `updatedAt` included, if a phone's clock ran ahead when the entry was logged: until the
real time has caught up, every edit gets the entry's `createdAt`. The simulation found it (seeds 5051266 and 5051798).

## Options

1. **Any name answered** (today): a new conflict can stay unasked.
2. **Every name answered:** a phone that still holds an old, unanswered name keeps asking after the question is settled.
3. **The newest name answered,** the one with the highest `rev`. Both phones choose the same one, whatever order they heard in.
4. **One question per version:** two questions that look the same, and one tap no longer settles both.

## Decision

Option 3, wherever the app asks whether a question is settled: when the list is read and when a full list is cut. An answer
still writes a record for every name.

## Consequences

- After a server restore, a settled question whose version gets a new `rev` is asked once more. 0077 already accepts this.
- It relies on a later `rev` being higher. They are times of the server, so this fails only if its clock was set back over a restore.
- No change to stored data, the protocol or the server.
