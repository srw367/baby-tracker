# 0013. Hand-written service worker with a precache list generated at build time

- Date: 2026-12-09
- Status: accepted by the PM on 2026-12-09, pending PO review
- Requirements: N-04, P-01 (Phase 1 deviation, ADR 0001), P-02, P-09, D-01

## Context

The app must open and log fully offline on an iPhone home-screen install
(N-04, D-01), with every asset served from our own origin (P-01, P-09). The
service worker must precache every built file (hashed names change on every
build), serve them cache-first, version its cache, and support a safe update
flow (ADR 0014). Nothing may be fetched from a CDN at runtime or injected at
build time from outside. ADR 0003 already prefers a hand-written worker to keep
dependencies few. The origin `<user>.github.io` is shared by every Pages site
of the same account, so cache names must be namespaced.

## Options

1. `vite-plugin-pwa` (Workbox): mature, generates the precache list and the
   manifest, update helpers. Adds a large dev-dependency tree (Workbox build,
   its Babel/Rollup pieces); the generated worker is hard to read and review
   for P-09; its defaults (`skipWaiting` choices, runtime caching recipes, an
   optional CDN-hosted Workbox mode) need care to keep off.
2. Workbox libraries hand-wired: smaller than the plugin but still several
   packages, and the same review cost.
3. Hand-written worker (about 100 lines) plus a zero-dependency Node script
   that lists `dist/` after the app build, hashes it and inlines the list and
   version into the worker. The worker is compiled by a second Vite build in
   library mode (IIFE, so it is a classic script that iOS runs everywhere).

## Decision

Option 3.

- `npm run build` = `vite build` (app) then `vite build -c vite.sw.config.ts`
  (worker). The worker config reads `dist/` through the pure function
  `computeManifest(files)` in `scripts/precache-manifest.mjs` and injects
  `{ version, urls }` with `define`. Output: `dist/sw.js`, unhashed, at the
  scope root.
- `version` = the first 16 hex characters of SHA-256 over the sorted lines
  `path<TAB>sha256(content)` of every precached file. Any changed byte gives a
  new version and a new `sw.js`, which is how the browser detects an update.
- Cache name `baby-tracker-shell-<version>`; activation deletes only caches
  with the `baby-tracker-shell-` prefix, never another app's caches on the
  shared origin.
- Fetch rules: only same-origin GETs inside the scope are handled. Navigations
  get the cached `index.html` (hash routing, ADR 0012); precached paths are
  served from the cache; everything else is not intercepted. On a cache miss
  for a handled request the worker falls back to the network for that same
  request (same origin only). No runtime caching of anything else.
- Precache with `cache: 'reload'` requests, so the GitHub Pages HTTP cache
  (`max-age=600`) can never mix an old `index.html` with new assets.
- Registered with `updateViaCache: 'none'`; no `importScripts`.

## Consequences

- No new dependency; the worker is short enough to review line by line.
- We own the edge cases that Workbox would handle (redirected responses must
  not answer a navigation on Safari; a failed `addAll` leaves the old worker in
  place). These are listed as testable behaviours in `docs/design/pwa-shell.md`.
- The worker calls `fetch(event.request)` for its same-origin fallback, so the
  existing source-scan test "no file under src/ contains fetch(" needs a narrow
  exception for `src/sw/worker.ts` (a test change, not a requirement change).
- The worker needs the `WebWorker` type library, so it gets its own
  `tsconfig.sw.json`; `npm run typecheck` runs both projects.
- Phase 2: `base` becomes `/` on the Pi; nothing else in the worker changes.
