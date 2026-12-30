# 0075. A rev proves only what the server can look up, and whatever is replaced without proof is listed

- Date: 2026-12-30
- Status: proposed; amended by 0077 (both phones are told, one answer settles it)
- Requirements: D-04, D-07, D-09, P-07, BKP-02
- Design: `docs/design/sync-and-server.md` §4.1, §5.3, §8
- Amends: 0068, 0069

## Context

Two rules took a high `rev` as proof that the phone knew the server's version (#245):

- **Row 6:** nothing newer than `base`, so an ordinary edit. After joining another server, `base` is a number of the old one. An unsent edit replaced a different entry without a word (high).
- **Rule 3a:** an offered copy with a higher `rev` is newer. After two restores, or a new server id when the old server's clock had run ahead, it replaced the other parent's edit without a word (medium). A synced
  entry offered to an unrelated server did the same.

**Can a restored copy with a new id be told from an unrelated server?** Not today: both are just another id. `restore` could write down the old id. But then only the unrelated case
would be cured, and a clock that ran ahead makes revs misleading in the restored one too.

## Options

1. **The same rule for both: a `base` that the server has no version for proves nothing, and an offer that replaces a version notes it** (`beat`), as row 11 does. The
   phone's copy still wins where it won before, and a parent is told what it replaced.
2. **The phone drops all `rev`s when it joins another server,** which makes it a first sync. Never silent, but after a restore the older copy from the backup would win for every entry changed since. A broken SD card is
   the likeliest reason for a restore, and gives a new id.
3. **`restore` writes down the old id, and the phone keeps its `rev`s only then.** More state, and faults 3 and 4 need two cures.
4. **An offer never replaces anything.** As option 2, after every restore.

The lookup in option 1 needs a rev to mean one version only. If the old file can't be read, `restore` can't know the old counter, and after a clock that ran ahead it could give a rev out again. For that:

- a. **A new id starts its counter 1,000,000 above the backup's.** This was the first draft. The model found the hole: if the same backup is then restored over the new database, the *old* id comes back with a low counter. The phones
  don't join again, one of them finds its `seen` under a reused rev, and the two differ for good. The daily check sees nothing, because count and sum are equal.
- b. **An id never comes back, and joining takes the phone's old revs out of the range that servers use.**
- c. **As b, but with a flag "joining" in the phone's sync state instead of changed revs.** Less to write, but a row that the server refused or that is damaged keeps an old rev after the flag is cleared.

## Decision

Option 1 with b. In `decide()` it is one definition (`newer`) and one value (`beat` in 3a). Around it, two rules:

- `restore` keeps the `server` id only if the file it replaces is readable and has the backup's id. Otherwise the server gets a new one.
- A phone that joins another server takes 1,500,000,000,000 off every `rev` it has, and adds it again only in offers.

Neither depends on a clock being right or on a guess of how many revs were lost. The tables, the protocol and the phone's storage version don't change.

## Consequences

- **After a restore:** one "Both phones changed this entry" for each entry that was in the backup and was changed after it, on the phone that syncs first. With nightly copies that is a few entries. New entries give none. In ordinary use, never: every `rev` a
  phone has is then on the server.
- **After joining an unrelated server that shares ids:** one for each entry that differs. Which version stays depends on the numbers, but the other one is always listed.
- Places and settings follow the same rule, and what lost isn't shown for them, as before.
- **After joining another server:** also one for each entry with an unsent change that the server has in another version, even if the phone knew that version.
- **More pairing:** restoring a backup over a database with another id means connecting both phones again.
- Joining writes every row on the phone once, in one transaction. It is rare: a broken SD card, or a move to another database.
- **What remains:** when the server's clock had run ahead, an older copy can still win, also a running one over a stopped timer. The other version is listed.
- **Not covered:** files copied by hand instead of with `restore`, and a power cut that drops a stored write *while* the server's clock had run ahead and was put right since. A rev can then be given out twice, and the daily check (§3.4) can miss
  it, because count and sum can be equal. The model doesn't have this case.
