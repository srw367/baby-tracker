# 0086. A question that stands for several replaced versions is settled by the answer about the newest

- Date: 2026-12-31
- Status: Accepted (PM decision 436)
- Requirements: D-04, D-12
- Issue: #297. Design: `docs/design/sync-and-server.md` §4.5
- Amends: 0077 (how an answer hides a question)

## Context

Replaced versions of one entry with the same JSON share one question. It has a name (`rev`) for each, and until now an answer
under any of them hid it. So an answer about an older version also hid a later question that no parent had seen.

`updatedAt` is part of the JSON, so with right clocks two versions made at different times differ. They can be the same while the
editing phone's clock is behind the entry's `createdAt` (it runs behind, or the clock ran ahead when the entry was logged):
every edit then gets `createdAt`. The simulation found it (seeds 5051266, 5051798 and, after joining another server, 8800030).

## Options

1. **Any name answered** (today): a new conflict can stay unasked.
2. **Every name answered:** a phone that still holds an old, unanswered name keeps asking after the question is settled.
3. **The newest name answered,** the one with the highest `rev`. Both phones choose the same one, whatever order they heard in.
4. **One question per version:** two questions that look the same, and one tap no longer settles both.

## Decision

Option 3, wherever the app asks whether a question is settled: when the list is read and when a full list is cut. An answer
still writes a record for every name.

## Consequences

- After a server restore, or after joining another server, a settled question whose version gets a new `rev` is asked once
  more. 0077 already accepts this for a restore.
- "The same one" holds once both phones have heard of the same names. If one of them knows only an older name, for example after
  a restore and a wipe, its answer doesn't settle the question on the other, which asks once more.
- A server restore alone, without a wiped phone, is enough for a question to be asked once more. The parent then sees both versions, and
  choosing the older one replaces the other parent's newer edit without a question to them.
- It relies on a later `rev` being higher. They are times of the server, so a later conflict can get a lower one if the
  server's clock was set back over a restore, or if the phones join another server whose clock or counter is behind the
  old one. The older answer then hides the new conflict, and nobody is asked. This was so before this decision too.
- Right after the update, questions that the old rule hid can show up.
- No change to stored data, the protocol or the server.
