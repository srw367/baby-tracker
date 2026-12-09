# 0017. App bootstrap: paint at once, open storage, persistence off the critical path

- Date: 2026-12-09
- Status: accepted by the PM on 2026-12-09, pending PO review
- Requirements: N-04, D-01, D-07, N-07, P-09

## Context

N-04: usable screen in under 2 s, online and offline (vv-plan: cold open, 5
runs each, on the phone). "Usable" means the quick-log buttons and any running
timer are on screen and respond. The boot path is: service worker start,
`index.html` and the bundle from the cache, `openDb()` (migrations and
seeding), the first repository reads, the first render.

Today `openDb()` waits up to 1 s for `navigator.storage.persist()` before it
resolves (decision log 38). That is half of the N-04 budget on a path where
the answer changes nothing the parent sees. Also, IndexedDB can fail: missing
(very old iOS), quota, a database newer than the code (after a bad rollback),
or the known WebKit case where `open` never settles.

## Options

1. Await `openDb()` fully (including the persistence wait), then render.
   Simple; up to 1 s lost on every cold open where the browser is slow to
   answer.
2. Call `openDb()` with a short `persistTimeoutMs` (e.g. 200 ms). No API
   change, but a late "granted" answer is recorded as `false`.
3. Add an option `awaitPersistence?: boolean` to `openDb` (default `true`, so
   current tests and decision 38 hold). The shell passes `false`: `openDb`
   resolves after seeding, and the same request (same 1 s cap) finishes in the
   background and writes `deviceMeta.persisted` when it settles.

Error handling: (a) let errors surface as a blank page; (b) one static error
screen with a cause-specific message and a "Try again" button, plus a
watchdog timer on `openDb`.

## Decision

Option 3 and error option (b).

- `index.html` contains a static boot skeleton inside `#app`, styled by the
  render-blocking CSS, so the first frame is already themed (dark at night).
- Boot order: feature checks (`indexedDB`, `crypto.randomUUID`) → apply a
  waiting update if one exists (ADR 0014) → `openDb({ awaitPersistence: false })`
  raced against a 4 s watchdog → build repositories with `defaultDeps(deviceId)`
  → mount the app → first reads → render → mark usable
  (`performance.mark('bt:usable')`, `#app[data-state="ready"]`) → then, off the
  critical path, register the service worker and check for updates.
- Target: usable in ≤ 1.0 s on the iPhone (half the requirement), with a CI
  regression guard of 1.0 s measured from navigation start in Playwright.
- Any boot failure shows one error screen: a plain-language reason per cause
  (`no-indexeddb`, `no-crypto-uuid`, `db-too-new`, `db-timeout`, `quota`,
  `db-blocked`, `unknown`), a large "Try again" button that reloads, and the
  cause code. It never shows data, a stack trace, or an option to delete data.

## Consequences

- Up to 1 s back in the N-04 budget; decision 31's promise ("persistence never
  blocks the app") holds more strongly. This changes the `openDb` signature
  (additive), so the PO should confirm it against decision 38.
- `deviceMeta.persisted` may be written a moment after the first screen;
  nothing reads it during boot.
- The watchdog turns a hung IndexedDB into a visible, recoverable screen
  instead of a blank app.
