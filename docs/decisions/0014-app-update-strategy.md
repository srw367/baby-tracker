# 0014. App updates wait; they apply at a cold start or when a parent taps "Reload"

- Date: 2026-12-09
- Status: accepted (PO deferred to the PM, decision 83)
- Requirements: F-04, F-06, F-08, D-07, N-04, N-07, N-09

## Context

When a new version is deployed to GitHub Pages (`/baby-tracker/`), the
installed app must pick it up without losing a running timer or a half-filled
form. Facts that shape the choice:

- Running timers live in IndexedDB as entries with no end (ADR 0007), and the
  displayed time is computed from `start`, so a reload never loses a timer
  (F-04, D-07).
- What a reload does lose: an unsaved form (time, location, comment being
  typed: F-06, F-08, F-16) and the in-memory undo slot (N-09, Q12: undo does
  not survive closing the app).
- An iOS home-screen app is usually resumed from the background, not
  re-navigated, and iOS kills it from memory often. A resume is not a
  navigation, so the browser does not check for a new worker by itself then.
- A new version may bump `SCHEMA_VERSION`; Dexie runs the migration when the
  new code opens the database (N-07, ADR 0010).

## Options

1. `skipWaiting()` at install and reload all pages at once: fastest pickup;
   can reload in the middle of a form or right as a parent taps a button at
   3 a.m. Also deletes the old cache under a running old page.
2. Default browser behaviour only (new worker waits until every page is
   closed): never interrupts, but on iOS the app may sit on an old version for
   days while resumed from the background.
3. Wait, then apply at a safe point: at a cold start (before any screen is
   shown) or when a parent taps a small "New version ready · Reload" banner,
   which appears only on main screens (Home, Timeline, Settings), never on an
   entry form. Check for updates after the first screen is usable and when the
   app comes back to the foreground (at most every 30 minutes).

## Decision

Option 3.

- The worker never calls `skipWaiting()` on its own; the page sends
  `{ type: 'SKIP_WAITING' }` to the waiting worker when the policy says so.
- The page reloads on `controllerchange` only if it had a controller when it
  loaded and it asked for the update itself (so the first install, which
  claims the page, does not reload it). A `sessionStorage` guard stops reload
  loops (no second automatic apply within 10 s).
- The decision is a pure function `decideUpdate(state)` (see the design),
  unit-tested in Vitest.
- Deploy rule: never roll back a deploy that raised `SCHEMA_VERSION`; fix
  forward. Old code must not open a newer database, and Dexie alone does not
  stop it: Dexie 4 reopens a newer database at its installed version when the
  stores are compatible. From #38, `openDb` checks the native version after
  opening and refuses a newer major (`Math.floor(native / 10) > SCHEMA_VERSION`; native 11-19 is a same-major Dexie schema patch and opens) before any record is written (the `db-too-new`
  boot error screen says so, ADR 0017; `data-model-and-storage.md` §7.3.1).
  Builds from before #38 do not have this check. Dexie's patch step could alter a newer
  database's schema if a newer schema ever removed or changed a store (issue #42).

## Consequences

- No timer or form is lost to an update; the undo slot is lost only when the
  parent taps "Reload" or the app cold-starts, which matches Q12.
- An update reaches the phone at the latest on the next cold start after it
  was downloaded; usually within a day on iOS.
- The first open after an update costs one extra reload (a few hundred ms),
  still inside the N-04 budget.
- Phase 2 (hosting on the Pi) keeps the same flow; sync will also make the
  server tell an old client to update if the sync protocol changes.
