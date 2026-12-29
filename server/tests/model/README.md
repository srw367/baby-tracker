# Model of the Phase 2 sync rules

Python 3, no packages, made-up data only. Written from `docs/design/sync-and-server.md` (sections 3.2 to 5.3).

| File | Content |
| --- | --- |
| `decide.py` | Section 4.1 and the offer rule 5.3, row by row. **The oracle for the server's `decide.py`:** same item and versions in, compare `outcome`, `add` and `lost`; `row` says which row matched |
| `model.py` | Two phones, one server, a parent, random histories, the end conditions of section 13. Shrinks each fault to a short history |
| `cases.py` | One fixed history per review finding |

    python cases.py
    python model.py 20                          # the text as written, 20 s per feature set (9 sets)
    python model.py 20 ids keepseen late list     # with the proposed cures

Cures (options): `ids` a request carries the random ids of the last answered request and of all since, and the server
wants its last accepted id among them (instead of `requestNo`); `keepseen` connecting again keeps `since` and `seen`;
`late` a result for a row that changed meanwhile sets `rev` only if the row is still unsent and `rev` rises; `list` offer rule 3b
without its second condition: a copy the server has no version of is always listed.

Letters in a feature set: S server restored, P phone restored, I import and wiped phone, D damaged row, O tries that never arrive,
C phone connected again, Z home zone and `pair:` records. `tabs=True`: two requests at once.

Faults: 1 phones and server differ, 2 an edit is gone, 3 a deleted entry is live, 4 an edit was replaced and nobody was told,
5 a `pair:` record without its deletion (entries that were ever damaged are left out), 0 sync never comes to rest.
Excused: edits that no phone and no stored version holds any more; damaged rows the server never had or lost.
A `kept` edit that is listed counts as told, not as a fault. The key `p` in a record is bookkeeping of the check; no rule reads it.

Not modelled: row 5 (`schemaVersion`), record checks, limits, `more`, places, clocks, medicine names in notices, the notice list's
limit of 50, Undo of a delete (it is a new entry). A lost settings value isn't reported.
