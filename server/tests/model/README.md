# Model of the Phase 2 sync rules

Python 3, no packages, made-up data only. Written from `docs/design/sync-and-server.md` (sections 3.2 to 5.3).

| File | Content |
| --- | --- |
| `decide.py` | Section 4.1 and the offer rule 5.3, row by row. **The oracle for the server's `decide.py`:** same item and versions in, compare `outcome`, `add` and `lost`; `row` says which row matched |
| `model.py` | Two phones, one server, a parent, random histories, the end conditions of section 13. Shrinks each fault to a short history |
| `cases.py` | One fixed history per review finding (`CASES`) and per fault of issue #245 (`CASES_245`) |

## Commands

Run in `server/tests/model`. Exit code 1 means a fault (`model.py`) or a result that isn't as expected (`cases.py`).

    python cases.py                             # seconds. Last line must be: not as expected: none
    python model.py 60                          # all rules, 60 s for each of 16 feature sets. Last line must be: all sets: no fault
    python model.py 20 without newest           # one rule off: must report a fault
    python model.py 20 without phone
    python model.py 20 without top
    python model.py 20 without base
    python model.py 20 without beat
    python model.py 20 without apart
    python model.py 20 without oneid

## Rules that can be switched off

With all of them on, the model is the text of the design. Several names may follow `without`.

| Name | Rule | Section | Without it |
| --- | --- | --- | --- |
| `ids` | A request carries the ids of the last answered request and of all since (instead of a counter) | 3.3 | A restored phone isn't noticed |
| `keepseen` | Connecting again keeps `since` and `seen` | 3.3 | A restored server isn't noticed |
| `late` | A result for a row changed meanwhile sets `rev` only if the row is unsent and `rev` rises | 3.2 | |
| `list` | Offer rule 3b lists every copy the server has no version of | 5.3 | |
| `newest` | `new-number` counts only as the answer to the phone's newest request | 3.3 | Faults 1 and 2 |
| `top` | Row 6 also when the newest version is this number's own and live | 4.1 | An Undo of a Stop gives way to the Stop |
| `phone` | Rows 8 and 9 look for versions of this phone, not only of this number | 4.1 | Fault 1, after a real new number |
| `base` | A `base` the server doesn't have proves nothing | 4.1 | Two copies restored, the older one first: an edit is replaced silently. Fault 3, unsent edit, only if `apart` is off too |
| `beat` | An offer that replaces a version notes it | 5.3 | Fault 3, synced entry; fault 4 |
| `apart` | Joining another server moves the phone's revs to numbers no server gives out. The text takes off 1,500,000,000,000; here it is 2^40, because the model's revs are small | 5.3 | Two servers give out the same rev, and an edit is replaced silently |
| `oneid` | `restore` gives a new server id unless the backup has the id of the file it replaces | 5.3, 8 | An id comes back with a low counter: the phones differ for good |

`World(opt)` and `decide()` take the names of the rules that are **on**; none by default.

## Features and faults

Letters in a feature set: S server restored, P phone restored, I import and wiped phone, D damaged row, O tries that never arrive,
C phone connected again, Z home zone and `pair:` records, K the server's clock runs ahead for a while, N server restored while its old file can't be read, U an unrelated
server that shares ids through an imported backup, B the backup before the last one restored. Don't combine Z with U or N: a `pair:` record may then arrive before its deletion.
`tabs=True`: two requests at once, from two tabs, or because the app is left while a sync is under way.

Faults: 1 phones and server differ, 2 an edit is gone, 3 a deleted entry is live, 4 an edit was replaced and nobody was told,
5 a `pair:` record without its deletion (entries that were ever damaged are left out), 6 a phone's later change gave way to its own earlier one,
0 sync never comes to rest.
Excused: edits that no phone and no stored version holds any more; damaged rows the server never had or lost.
A `kept` edit that is listed counts as told, not as fault 4. It is fault 6, unless the phone or the server was restored or the phone connected again, the row
came from a backup file, or the entry is deleted (the deletion was taken, only its values weren't). A `kept` edit with the same values and the same `deleted` as the stored version is no fault. `p`, `by` and `imp` are bookkeeping of the checks; no rule reads them.

## What it lacked before #245

1.36 million histories passed, although faults 1 to 4 were in the rules:

- **Faults 1 and 2: the check, not the histories.** An Undo dropped by row 9 was excused as "changed nothing", and a Stop that was only listed counted as told. Nothing
  asked whether a phone's own later change won over its earlier one (now fault 6). Two requests at once ran in only one of nine sets.
- **Fault 3: the world.** There was one server. Another one, with or without the same history, didn't exist (now N and U).
- **Fault 4: chance and the clock.** Two restores with an edit by each parent need eight steps in the right order, which random steps almost never give. Half of all histories
  now follow such a chain, with random steps in between. The server's clock was always right (now K).

## What the first long run of the new rules found

4.07 million histories. The histories are in `CASES_245`, by the letters used here.

- **A, the model was wrong:** fault 6 was reported for the repeat of a change that was reversed and then deleted (A1), and for a request sent before the phone connected again (A2). The server refuses that one: its token was replaced.
- **B, the model was wrong:** an import that would delete an entry whose timer runs on this phone is refused as a whole (`src/io/merge.ts`, `running-conflict`). The model skipped the entry and took its `pair:` record.
- **C, a real fault:** a backup restored over a database with a new id brought the old id back. Cured by `oneid`; `apart` replaces a fixed jump of the counter.

## Not modelled

Tokens, apart from A2: a phone that connected after the backup was made may go on here without connecting again. A power cut that drops a stored write while the server's clock ran ahead.

Row 5 (`schemaVersion`), record checks, limits, `more`, places, phone clocks, medicine names in notices, the notice list's
limit of 50, the bound of 500 request ids, Undo of a delete (it is a new entry). A lost settings value isn't reported.

## Result of 2026-12-30

All rules on, 16 feature sets, seeds 1 to 5 and 11 to 13, 70 s each: 11,308,029 histories, 4 of 128 runs with one fault each. Accepted by the PM:

- 3 times `6-own-older`, always after a delete by a phone that was connected again: the entry is deleted, as it should be, but the
  deleted version holds the values of the phone's earlier version.
- once `4-silent`: a row is damaged after its change was stored and before the reply arrives, and then an old backup is imported. The old
  copy becomes the newest version. The change is still stored on the server.
