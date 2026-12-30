# 0077. Both phones ask about a conflict, and the first answer settles it for both

- Date: 2026-12-30
- Status: Accepted (PO decision 413)
- Requirements: D-04, D-07, D-12, N-09
- Issue: #266. Design: `docs/design/sync-and-server.md` §4.5
- Amends: 0067 ("only the later sender is told"), 0075 (who is told after a restore)

## Context

When both parents changed one entry, the later arrival counts and the server notes which version it replaced (`beat`).
Only the phone whose change won is told. The parent whose change was replaced sees new values and no question.

The PO wants both phones to list the question, like "Logged twice?". The first answer settles it, and it goes away on
the other phone at its next sync. "Keep as it is" changes no entry, so that answer has to travel in some other way.

The test server has a database at table step 1, and data version 4 is on the phones. A new step or a new data version
should be avoided if the result is still right.

## Options

**How the other phone learns of it**

1. **The server tells both.** `beat` is stored with the version, so the reply only stops filtering by phone. No new
   table step, no new field in the reply.
2. **The app works it out.** It can't: a fetched version looks the same whether its author knew this phone's change or not.
3. **`beat` travels with the fetched record.** Only the newest version is fetched, so a third edit would hide the conflict.

**How an answer reaches the other phone**

- **a. Any later version of the entry settles it,** and "Keep as it is" saves the entry once more. Needs no record. But an
  edit by a parent who hasn't seen the question would settle it unseen, and the extra save can itself collide.
- **b. A new key, `pair:kept:<entry>:<rev>`.** The clearest name. But an app without it can't read the record and refuses
  a whole backup that holds one, so it needs data version 5 (ADR 0060), on both phones and the server.
- **c. `pair:gone:<entry>`, which exists.** It would also answer the "Deleted" question, and every later conflict of that entry.
- **d. `pair:gone:<id of the question>`.** The key exists. The id is made from the entry's id and the `rev` of the replaced version.
- **e. A field in the request and a table on the server.** A new table step, and a second way to store answers.

**What the other phone does with an answer:** remove the question, or hide it while the answer stands. If it is removed, an
Undo on the first phone can't bring it back on the second.

## Decision

**1, d, and hide.**

- `Store.beaten` tells every phone, and leaves out a version that was replaced by one with the same values.
- The question's id is the entry's id with its last 12 digits replaced by the `rev` in hexadecimal. It has the form of a
  UUIDv4, so today's server, today's app and every version 4 backup accept the record. `pair:gone` already means "a parent has
  seen this and left it", and same-event.md §6.1 already allows an id that belongs to no entry.
- Both answers write the record. "Use the other version" also edits the entry, on the `rev` it was shown with, so it is an
  ordinary edit (row 6) and no conflict.
- Undo sets the record to `null`, and the question is back on both phones.

The rules of §4.1 and §5.3 don't change, nor do the tables, the protocol and the data version.

## Consequences

- Either parent can settle a conflict, and each is asked about it once. Except: if the server is restored to before it and
  the phone whose change was replaced offers first, it gets a new `rev`, so a new id, and both are asked once more.
- The record is sent in one request with its entry's edit, which the app has to do by the id's first 24 characters.
- A new phone shows no such question until its first sync is finished. It then sees older replaced values too (same
  household, accepted).
- If one parent answers "Keep as it is" and the other "Use the other version" while apart, the other version counts and nobody
  is asked again: both saw both versions, and only one of them asked for a change.
- After a restore, the few extra questions of ADR 0075 show on both phones. One answer settles each.
- **What only one phone knows stays on that phone:** a `lost` version (first sync, a running copy of a stopped timer, an offer
  that wasn't taken) is stored nowhere else, so the other phone can't be asked.
- A `pair:gone` record may now stand for a question instead of an entry. Only one function makes such an id, and its comment says so.
- The import preview counts these records as "answers about an event logged twice". Close enough; no new text.
- They share the 5,000 `pair:` records with D-12. At the limit an answer counts on that phone only, as today.
- The index `versions_beat` begins with the phone and is no longer of use for this. It stays: removing it would be a table step. No new one is
  needed: measured on a PC at 170 MB, a first fetch takes 100 ms instead of 5 ms, an ordinary sync 0.2 ms.
