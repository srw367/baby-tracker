# 0049. A data upgrade runs to the end behind its own screen; schemas only grow

- Date: 2026-12-22
- Status: accepted (PO agreed to the longer first open and to a test on both phones, 2026-12-23)
- Requirements: N-07, N-04, D-05, D-07, D-09, N-10, P-01
- Issues: #112, #42. Design: `docs/design/data-model-and-storage.md` §7.4. Would
  refine ADRs 0010, 0014, 0017 and 0047.

## Context

A new schema version rewrites every stored record in one transaction when the app
first opens. In local WebKit, 5,000 records took 16.8 s. Boot gives up after 4 s,
shows a timeout screen and offers "Try again", which reloads. The browser then rolls
the upgrade back and it starts from zero. No entry is lost, but with a large history
the app might never open. The speed on the phones is not known.

The app can't tell that an upgrade is running unless another tab blocked it first.

Separately (#42), the app checks for a newer database only after Dexie has opened it.
If a newer version ever dropped a store or index, Dexie in an older build would first
add it back to the newer database. Builds already on a phone can't be fixed
afterwards.

## Options

Long upgrades:

1. **A longer watchdog for everything.** One line. A database that never opens would
   then leave a blank screen for a minute, and any fixed limit can still be too short.
2. **Let a running upgrade finish.** The app reports when an upgrade starts, shows
   "Updating your data" without a button, and stops timing it. Small, works for any
   schema change, and keeps all-or-nothing. The parent waits, and an interrupted
   upgrade starts again from the beginning.
3. **Upgrade in batches, each saved separately.** Survives interruptions. The database
   can then hold two versions at once, so every reader must cope or the app must stay
   closed anyway, and progress has to be stored. All-or-nothing is lost.
4. **Don't rewrite; convert old records as they are read.** Almost no wait. Versions 2
   and 3 changed only the version stamp, so it would have suited both. But
   validation, every write, export and the import merge assume that all records carry
   the current version. A change that needs a new index value would still rewrite.
5. **Copy into a new database, then switch.** The old copy stays as a backup, but this
   doubles the storage for a while and adds a switch that can itself fail.

Reading the version before opening:

- **A. Keep only the check after opening.** Relies on nobody ever breaking the
  "only add" rule.
- **B. `indexedDB.databases()`.** No extra connection, but what it reports during
  another tab's upgrade is less clear than for an open.
- **C. A plain `indexedDB.open(name)` without a version.** Never upgrades or blocks.
  Costs one short open on every boot.

Faster upgrades, inside the one transaction of option 2. A shorter upgrade is also
safer, because a locked phone may restart all of it.

- **F1. Write in batches with `bulkPut`.** Dexie 4.4.7 `modify` already reads and
  writes 200 records at a time, so a hand-written loop would change only how they are
  read and copied. The gain is unknown and it is more code.
- **F2. One pass over all pending versions.** Each record is written once, through the
  same step chain the importer uses. Small. No gain for a phone one version behind.

## Decision

Proposed: option 2 with C and F2, plus the rule that schemas only grow. F1 waits for
a measurement.

- The stored version is read first; a newer database is refused before Dexie opens it.
  A read that fails for another reason leaves the decision to Dexie. The check is
  repeated on every open, including the reopen Dexie does when the browser closes the
  connection. After a failed reopen the screen stays, with a notice and a Reload
  button (amended twice on 2026-12-23, see the end).
- While an upgrade runs there is no timeout and no "Try again". The screen shows
  progress and asks the parent to keep the app open and the phone unlocked; advice to
  close the app appears only after 2 minutes without progress. The app asks the phone
  to keep the screen on, where that is supported.
- Until the open settles no screen is final: stray errors are ignored, and a late open
  starts the app.
- Screen code called during an upgrade can't abort it.
- Full storage during an upgrade is named as such.
- The error and updating screens say not to delete the app or clear website data.
- Only the newest version's upgrade touches records. It learns where the database
  started from the first upgrade Dexie calls. A record older than that starts at its
  own version, so it skips no step.
- It ships in two PRs (§7.4.7): the version read, the check on every open and the
  newer-data warning before Phase 2; the rest with or before the next schema version.
- Stores, indexes and fields are only added, never removed or changed. Released
  schemas and results are frozen; a step that throws may be corrected if its output
  for inputs it already handled stays the same. Tests check the frozen fixtures.

Option 1 only moves the limit. Options 3 and 5 give up simplicity or space to solve
interruptions that a restart already handles safely. Option 4 is the best way to
shorten the wait, but it touches many more places that handle data. It is put off, not
ruled out: reconsider it if 15,700 records (two years) take more than 30 s on a phone,
or if locking the phone keeps an upgrade from finishing.

## Consequences

- No schema change, dependency or network use now.
- The version read and the check on every open must reach every phone at least one
  deploy before the next schema version.
- A data change that isn't a pure per-record step can't use the one pass.
- Upgrade speed is unmeasured, on the phones and between F1 and F2.
- The first open after a schema change can take longer than N-04's 2 s. That needs the
  PO's agreement.
- Every boot does one more short open.
- If an upgrade hangs for good, the only way out is closing the app, which the screen
  says once progress stops. That is safe: it rolls back.
- An unused index can't be dropped, so it keeps costing a little space (N-10).
- Some #75 tests change, because the app now opens without a tap once the other tab
  has gone.
- How iOS treats an upgrade when the phone locks is not proven. It needs a real phone
  before the next schema version ships (N-07.26).

## Amendment, 2026-12-23

Writing the tests for part 1 showed two gaps (§7.4.2):

- **The check on every open was too late.** On a reopen, Dexie adds a missing store or
  index to a newer database before the check runs. Dexie now gets a wrapped IndexedDB
  factory that refuses any open at a newer schema version. Turning off Dexie's
  automatic reopen and doing it ourselves was the alternative: more code on every read
  and write.
- **No automatic reload after a refused reopen.** The first version reloaded when no
  form had typed input and no save had just failed. Stop reads before it writes, so a
  lost Stop looked like nothing at stake. Counting more kinds of failure would be a
  list to keep complete. The app now always keeps the screen and lets the parent
  reload, at the cost of one tap when nothing was lost.

## Second amendment, 2026-12-23 (security review)

- **The same rule for every failed reopen**, not only a refusal for newer data. Dexie
  keeps the database closed after any failed open, for example when the connection
  closes again while it opens. The alternative was to reset Dexie so the next access
  retries: a passing fault would then need no tap, but no lost save would be certain
  to be seen unless every screen reported it.
- **Reloads already waiting are cancelled** (a newer version in another tab, an app
  update). "No automatic reload" now holds until the parent taps.
- The keep line is on every boot error screen that can appear over stored data, in
  part 1; `db-timeout`, `db-blocked` and `unknown` no longer say entries are safe.
  This changes the texts decided in ADR 0047.
