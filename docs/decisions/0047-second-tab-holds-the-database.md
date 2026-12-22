# 0047. Ordinary boots take no write lock; a waiting write holds the screen

- Date: 2026-12-22
- Status: accepted (PM, 2026-12-22, after security design review)
- Requirements: N-04, D-07, D-09, F-04
- Issue: #75. Design: `docs/design/pwa-shell.md` §9.5. Refines ADR 0014 and
  ADR 0017; replaces the "record `persisted`" part of decisions 31 and 38.

## Context

On an Android phone the installed app showed `db-timeout` on the first open after
a JSON import. Closing a Chrome tab that also had the app open fixed it. The two
share one IndexedDB database.

Known from the code:

- The 4 s watchdog covers both `db.open()` and `seed()`, and the screen does not
  say which one waited or mention another tab.
- `seed()` opens a read-write transaction on every boot, even when nothing is
  missing. A read-write transaction waits for every open transaction on the same
  stores, including read-only ones, and later reads wait behind it.
- Nothing listens for the `blocked` event; Dexie only logs it. The `db-blocked`
  kind exists but is never reached.
- `deviceMeta.persisted` is written on every boot and never read.
- A save that waits shows nothing. The form can be left, the app reloaded for an
  update, or the entry logged twice.

Inferred, not proven: the background tab was frozen while it held either an
older-version connection (blocking an upgrade) or an unfinished transaction. The
report does not record which versions the two ran, so we cannot tell which.

## Options

At boot:

1. **Better wording only.** Smallest change, but every boot still asks for a write
   lock it does not need.
2. **Read-only seed check, with rw seeding only when something is missing.**
   Removes the wait on another tab's reads. Alone, it moves that wait to the first
   save, where nothing explains it.
3. **Option 2, plus: record the step that timed out, use `blocked`, name the other
   tab in the text, and tell the parent when a write is waiting.** Covers all three
   mechanisms as far as the platform allows.
4. **Web Locks or BroadcastChannel to detect other tabs.** A frozen page cannot
   answer, and a tab's existence does not show that it is the holder.
5. **Close the connection when the page is hidden or frozen.** `close()` does not
   end running transactions, so it helps only the older-version case, and it
   competes with the writes flushed on hide (ADR 0026).
6. **Longer watchdog.** A frozen tab can hold on indefinitely; this only delays
   the message.

While a write waits:

- **A. Repeating toast.** Small, but the parent can still leave, discard, log twice
  or reload.
- **B. Toast plus a guard in every form.** No screen is blocked, but it touches nine
  or so screens, and each new one has to remember it.
- **C. One modal notice for any write that has waited 5 s.** One component and one
  counter cover nav, Back, Discard, a second save, the banner, settings and import.
  The parent can't browse meanwhile, but reads wait behind the write anyway.

The `persisted` row: write it when changed (can still stall Home), write it after
ready (moves the stall), or **stop writing it** (nothing reads it).

## Decision

Option 3 with C, and `persisted` is no longer written.

- `openDb` checks for the seeds in a read-only transaction and runs the existing
  rw seed only if one is missing. The rw seed keeps its own checks, so two
  contexts opening at once still seed once.
- `openDb` reports its step (`open`, `blocked`, `upgrade`, `check`, `seed`). A
  timeout at `blocked` shows `db-blocked`; any other shows `db-timeout`, which says
  the app *may* be open in another tab. The code line includes the step.
- Both texts say to open the other tab and let it finish before closing it, and
  promise only entries already saved.
- `AppDb` counts every rw transaction. After 5 s a modal "Not saved yet" notice
  opens and stays until no slow write is left. The write is never aborted or
  retried. If it fails, a toast says so, besides the form's own error.
- While the notice is open, system Back and hash changes are undone. The flag
  that lets the app's own `nav.go` through is set only when the hash changes.
- An update reload is refused while any write is pending.
- A reload already under way, and the `versionchange` close and reload, wait for
  `whenIdle()`. It resolves only if no write is pending after a macrotask too,
  because one save can be several transactions.
- A form that has been left no longer navigates when its save lands.
- Options 1, 2 alone, 4, 5, 6, A and B are rejected.

## Consequences

- No schema change, dependency or network use.
- An ordinary boot no longer waits for another tab's reads. An older-version
  connection or another tab's unfinished write still stops the boot; the parent is
  then told what to do.
- The notice has no way out except the write settling or closing the app. That is
  deliberate: leaving it is what loses or doubles an entry.
- In the first 5 s the form can still be left. The write goes on, and the notice
  and the final toast appear on whatever screen is open.
- A large import on a slow phone may show the notice too; its text is still true.
- Slow storage and a held lock still look the same to the app, so the
  `db-timeout` text stays tentative.
- The step in the code line should settle the cause if this happens again. If it
  is `blocked`, revisit option 5 for Chrome's `freeze` event.
- Existing tests that expect a `persisted` row must change.
- Automated tests imitate the frozen tab with a transaction kept open; the real
  case needs one manual check on Android (D-09.44).
- Issue #42 (reading the native version before opening) is not affected.
