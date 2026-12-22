# 0047. Ordinary boots take no write lock; the boot screen names the other tab

- Date: 2026-12-22
- Status: proposed
- Requirements: N-04, D-07, D-09
- Issue: #75. Design: `docs/design/pwa-shell.md` §9.5. Refines ADR 0017.

## Context

On an Android phone the installed app showed `db-timeout` on the first open after
a JSON import. Closing a Chrome tab that also had the app open fixed it. The two
share one IndexedDB database.

Known from the code:

- The 4 s watchdog covers both `db.open()` and `seed()`, and the screen does not
  say which one waited or mention another tab.
- `seed()` opens a read-write transaction on every boot, even when nothing is
  missing. A read-write transaction waits for every open transaction on the same
  stores, including read-only ones.
- Nothing listens for the `blocked` event; Dexie only logs it. The `db-blocked`
  kind exists but is never reached.

Inferred, not proven: the background tab was frozen while it held either an
older-version connection (blocking an upgrade) or an unfinished transaction. The
report does not record which versions the two ran, so we cannot tell which.

## Options

1. **Better wording only.** Smallest change, but every boot still asks for a write
   lock it does not need.
2. **Read-only seed check, with rw seeding only when something is missing.**
   Removes the wait on another tab's reads. Alone, it moves that wait to the first
   save, where nothing explains it.
3. **Option 2, plus: record the step that timed out, use `blocked`, name the other
   tab in the text, and show a notice while a save is waiting.** A few more lines
   in four files; covers all three mechanisms as far as the platform allows.
4. **Web Locks or BroadcastChannel to detect other tabs.** A frozen page cannot
   answer, and a tab's existence does not show that it is the holder.
5. **Close the connection when the page is hidden or frozen.** `close()` does not
   end running transactions, so it helps only the older-version case, and it
   competes with the writes flushed on hide (ADR 0026).
6. **Longer watchdog.** A frozen tab can hold on indefinitely; this only delays
   the message.

## Decision

Option 3.

- `openDb` checks for the seeds in a read-only transaction and runs the existing
  rw seed only if one is missing. The rw seed keeps its own checks, so two
  contexts opening at once still seed once.
- `deviceMeta.persisted` is written only when it changes.
- `openDb` reports its step (`open`, `blocked`, `check`, `seed`). A timeout after
  `blocked` shows `db-blocked` ("open in another tab"); any other shows
  `db-timeout`, which says the app *may* be open in another tab. The code line
  includes the step.
- An entry write still waiting after 5 s shows "Still saving…" and repeats until
  the write settles. The write is never aborted or retried.
- Options 4, 5 and 6 are rejected.

## Consequences

- No schema change, dependency or network use.
- An ordinary boot no longer waits for another tab's reads. An older-version
  connection or another tab's unfinished write still stops the boot; the parent is
  then told what to close.
- Slow storage and a held lock still look the same to the app, so the
  `db-timeout` text stays tentative.
- The step in the code line should settle the cause if this happens again. If it
  is `blocked`, revisit option 5 for Chrome's `freeze` event.
- Automated tests imitate the frozen tab with a transaction kept open; the real
  case needs one manual check on Android (D-09.44).
- Issue #42 (reading the native version before opening) is not affected.
