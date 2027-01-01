# Design: PWA shell (Phase 1, issue #4)

- Date: 2026-12-09
- Status: proposed (ADRs 0012–0018 proposed, waiting for the PO)
- Issue: #4 "PWA shell: offline service worker, manifest, dark mode, fast open"
- Requirements: N-02, N-04, P-01 (Phase 1 deviation, ADR 0001), P-09; also
  touches P-02, D-01, D-07, N-01, N-03, N-07, N-08, N-09, F-04
- Builds on: `docs/design/data-model-and-storage.md` (§1 layers, §4.3
  `openDb`, §6 repository API, §9 layout); decision log 45, 46, 48, 50
- Out of scope: the entry screens (#6–#8), home cards and totals (#10),
  timeline (#11), settings and export screens (#5, #9, #12). This document
  fixes the frame they plug into (§10).

Requirement IDs appear in brackets on each design element.

---

## 1. Decisions at a glance

| # | Choice | ADR | Requirements |
| --- | --- | --- | --- |
| 1 | UI in plain TypeScript + DOM, tiny in-house helpers, hash routing | 0012 | N-04, N-08, P-01, P-09 |
| 2 | Hand-written service worker; precache list and version generated from `dist/` at build time; cache-first | 0013 | N-04, D-01, P-01, P-02, P-09 |
| 3 | Updates wait; applied at a cold start or when a parent taps "Reload" on a main screen | 0014 | F-04, D-07, N-07, N-09 |
| 4 | Static manifest with relative URLs; iOS meta tags; icons drawn by a zero-dependency local script | 0015 | N-02, N-04, P-01, P-02 |
| 5 | `prefers-color-scheme` only; low-brightness dark palette with luminance ceilings; system fonts | 0016 | N-02, P-01, P-09 |
| 6 | Boot: static skeleton → feature checks → `openDb` (persistence off the critical path, 4 s watchdog) → render; one error screen | 0017 | N-04, D-01, D-07, N-07 |
| 7 | CSP meta tag: the browser blocks every other origin | 0018 | P-01, P-09 |
| — | Library doc links in the bundle: exact-match allow-list (already decided) | decision log 50 | P-09 |

---

## 2. Module boundaries

```
 index.html (head tags §7, static skeleton, CSP)          dist/sw.js (classic script)
        │ loads                                                  ▲ built from
        ▼                                                        │
 src/main.ts ──▶ src/ui/boot.ts ──────────────┐            src/sw/worker.ts
                    │  feature checks          │              │ imports only
                    │  update at cold start ───┼──▶ src/sw/client.ts ──▶ src/sw/update-policy.ts (pure)
                    │  openDb ─────────────────┼──▶ src/db/open.ts                       src/sw/routing.ts (pure) ◀─┘
                    │  repositories ───────────┼──▶ src/repo/entries.ts, settings.ts, deps.ts
                    │  error screen            │
                    ▼                          │
               src/ui/app.ts (shell layout, router, screen mount)
                    │
     ┌──────────────┼─────────────────────────┬─────────────────────┐
     ▼              ▼                         ▼                     ▼
 src/ui/screens/*  src/ui/components/*   src/ui/view/* (pure)   src/ui/live.ts ──▶ dexie liveQuery
 (render, thin)    (banner, nav, …)      view models            (only UI file importing dexie)
```

Rules:

- `src/sw/worker.ts` runs in the service worker. It imports only
  `src/sw/routing.ts`. It never imports page code, Dexie or `src/domain`
  [P-09: small, reviewable].
- `src/sw/client.ts` and `src/sw/update-policy.ts` run in the page. Both take
  their browser objects by injection (`ServiceWorkerContainer`-like,
  `Storage`-like, `reload()`), so Vitest tests them with fakes.
- `src/ui/view/*`, `src/ui/router.ts` (parse/format), `src/ui/boot-error.ts`
  (classify), `src/sw/routing.ts`, `src/sw/update-policy.ts` are pure: no DOM,
  no clock, no Dexie. These are the Vitest targets.
- Only `src/db/*`, `src/repo/*` and `src/ui/live.ts` import `dexie`
  (data-model §1).
- No file in `src/` uses `innerHTML`, `outerHTML`, `insertAdjacentHTML`,
  `document.write`, `eval` or `new Function` [ADR 0012, ADR 0018].
- `fetch(` appears only in `src/sw/worker.ts`, for the same-origin fallback
  (§5.4) [P-09].

---

## 3. File layout

```
index.html                    §7 head tags; <div id="app" data-state="loading"> skeleton
public/
  manifest.webmanifest        §7.1
  icons/
    icon.svg                  hand-written favicon (only the SVG namespace URL)
    icon-192.png, icon-512.png, icon-maskable-512.png
    apple-touch-icon-180.png  opaque (iOS shows transparency as black)
scripts/
  make-icons.mjs              zero-dependency PNG writer (node:zlib); run by hand, output committed
  precache-manifest.mjs       computeManifest(files) (pure) + listDist(dir)
  check-bundle.mjs            existing; + allow-list (decision 50) + size budget (§4.3)
  bundle-allowlist.json       decision 50
vite.config.ts                app build: base, assetsInlineLimit 0, define __APP_VERSION__,
                              modulePreload.polyfill: false (no fetch( in the page bundle, P-09, issue 18)
                              build-only plugin that injects the CSP meta (ADR 0018)
vite.sw.config.ts             worker build: lib entry src/sw/worker.ts, format iife,
                              → dist/sw.js, emptyOutDir false, define __PRECACHE__
tsconfig.json                 excludes src/sw/worker.ts
tsconfig.sw.json              lib ["ES2022", "WebWorker"]; src/sw/worker.ts, src/sw/routing.ts
src/
  main.ts                     one line: boot(defaultBootEnv())
  ui/
    boot.ts                   boot sequence §9 (env injected)
    boot-error.ts             BootErrorKind, classifyBootError (pure), messages table
    app.ts                    createApp(root, ctx): header, banner slot, <main>, nav; router wiring
    context.ts                AppContext, Screen, Route types (§10)
    router.ts                 parseRoute / formatRoute (pure) + hashchange listener
    dom.ts                    h(), clear(), small helpers; textContent only
    live.ts                   watch(query, onValue, onError) over Dexie liveQuery
    ticker.ts                 one 1 s ticker, runs only while the page is visible
    form-guard.ts             registry of open forms and their dirty state
    screens/
      home.ts                 #4: date, running timers, 3 quick-log buttons (filled in by #6–#10)
      placeholder.ts          #4: stand-in for routes whose screen lands later
      error.ts                boot error screen (imports dom.ts only)
    components/
      update-banner.ts        "New version ready · Reload"
      nav-bar.ts              Home, Timeline, Settings (Stats hidden until Phase 4)
    view/
      home-vm.ts              pure view model for home.ts
    styles/
      tokens.css              palettes (light, dark), spacing, tap sizes, font stack
      base.css                reset, safe areas, typography, touch-action
      components.css          buttons, cards, banner, nav
  sw/
    worker.ts                 install / activate / fetch / message
    routing.ts                decide(), cacheName(), isOwnCache() (pure)
    client.ts                 registerSw(), update checks, applyUpdate()
    update-policy.ts          decideUpdate() (pure)
```

---

## 4. Build pipeline

### 4.1 Steps [P-09, N-04, decision log 46]

```
npm run build
  1. vite build                      → dist/index.html (+ CSP meta), dist/assets/*.{js,css},
                                       dist/manifest.webmanifest, dist/icons/*
  2. vite build -c vite.sw.config.ts
       a. files = listDist('dist')   (skips sw.js, *.map, .nojekyll)
       b. { version, urls } = computeManifest(files)
       c. compile src/sw/worker.ts as IIFE with define __PRECACHE__ = { version, urls, hashes }
                                     → dist/sw.js
npm run check:bundle                 scans all of dist/ (sw.js included) [P-09]
```

CI keeps building once, scanning that build and deploying exactly it
(decision 46). `npm run typecheck` runs `tsc -p tsconfig.json` and
`tsc -p tsconfig.sw.json`.

**Test build (#193, ADR 0062).** `npm run build:trial` builds the same source into
`dist-trial/` with `vite.trial.config.ts` and `vite.trial.sw.config.ts`. The marks
are all in `trial/`: the name, the manifest id, the icons, a line above `#app`
with its own stylesheet, and the `TEST-` backup names. Base path, storage, worker,
CSP and version are the release's. CI publishes `dist/` only.

### 4.2 Precache manifest [N-04, ADR 0013]

```ts
// scripts/precache-manifest.mjs (pure part)
interface DistFile { path: string; bytes: Uint8Array }   // path relative to dist/, '/' separators
interface PrecacheManifest {
  version: string;   // 16 hex chars: sha256 over sorted lines `${path}\t${sha256(bytes)}`
  urls: string[];    // sorted; relative to the scope, e.g. 'index.html', 'assets/index-AbC123.js'
}
function computeManifest(files: DistFile[]): PrecacheManifest;
```

Included: `index.html`, everything under `assets/`, `manifest.webmanifest`,
everything under `icons/`. Excluded: `sw.js` (the worker itself), `*.map`,
dotfiles. Source maps stay off (`build.sourcemap: false`).

### 4.3 Wiring Dexie into the bundle (decision log 48) [P-09, N-04]

Today `src/main.ts` is a placeholder and the bundle is 0.77 kB. In #4,
`main.ts → ui/boot.ts → db/open.ts` imports Dexie, and `ui/boot.ts →
repo/*` brings in the repositories, so Dexie's code is in the entry chunk.

- One entry chunk, no dynamic `import()`: nothing to fetch lazily, and the
  precache list is the whole app.
- After the first build with Dexie, `npm run check:bundle` will report two
  documentation links inside Dexie error-message strings
  (`MissingAPI` → `tinyurl.com/…`, `PrematureCommit` → `bit.ly/…`). Per
  decision 50 they go into `scripts/bundle-allowlist.json` as exact matches
  with library and reason; a near-miss (other path or host) still fails.
  If the minifier keeps Dexie's licence header (`dexie.org`,
  `apache.org/licenses/`), those two would also be reported; they need the same
  treatment and the PM should record it under decision 50.
- Size budget (new, to guard N-04): `check-bundle` also prints the gzip size
  of the precached JS + CSS and fails above **130 kB gzip** (100 kB by decision 55, 125 kB by decision 267, 130 kB by decision 370). Dexie 4
  is roughly a third of that.

---

## 5. Service worker

### 5.1 Data shapes

```ts
// injected at build time (src/sw/worker.ts)
declare const __PRECACHE__: { version: string; urls: string[]; hashes: string[] };

// page → worker
type SwRequest  = { type: 'SKIP_WAITING' } | { type: 'GET_VERSION' } | { type: 'OPENING' };
// worker → page (reply on the MessageChannel port for GET_VERSION)
type SwResponse = { type: 'VERSION'; version: string } | { type: 'OPENING'; shellAt: number | null; server: number };

// src/sw/routing.ts (pure)
const CACHE_PREFIX = 'baby-tracker-shell-';
function cacheName(version: string): string;            // CACHE_PREFIX + version
function isOwnCache(name: string): boolean;             // startsWith(CACHE_PREFIX)
type RouteDecision =
  | { kind: 'shell' }                                   // navigation → cached index.html
  | { kind: 'precached'; key: string }                  // serve this key from the cache
  | { kind: 'passthrough' };                            // do not call respondWith
function decide(
  req: { method: string; url: string; mode: RequestMode },
  scope: string,                                        // registration.scope, ends with '/'
  precached: ReadonlySet<string>,                       // __PRECACHE__.urls
): RouteDecision;
```

`decide` rules, in order:

1. `method !== 'GET'` → passthrough.
2. URL not same origin as `scope`, or path not under the scope path →
   passthrough. (Other Pages sites on the shared origin are never touched.)
3. `mode === 'navigate'` → shell.
4. Path relative to the scope, without query or hash, in `precached` →
   precached with that key.
5. Otherwise → passthrough.

### 5.2 Registration (page side) [P-02, N-04]

```ts
navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js',
  { scope: import.meta.env.BASE_URL, updateViaCache: 'none' });
```

- Only in production builds (`import.meta.env.PROD`); the dev server never
  registers a worker.
- Called after the first usable render (§9), so it never competes with boot.
- Needs a secure context: HTTPS on Pages [P-02], `localhost` in Playwright.

### 5.3 Lifecycle flow

```
FIRST VISIT (online)
  page boots without a controller → renders → register('sw.js')
  worker  install:  open cacheName(v); addAll(urls as Request(url, {cache:'reload'}))
                    (any failure → install fails; nothing cached; retried on next open)
          activate: delete every isOwnCache(name) except cacheName(v); clients.claim()
  page    controllerchange (hadController = false → no reload; ADR 0014)
  → from now on the app opens offline [N-04, D-01]

COLD OPEN (online or offline, same path) [N-04]
  tap icon → navigation → worker fetch: decide = shell
          → caches.match('index.html' in cacheName(v)) → 200 from cache
  page requests assets/*.js, *.css → decide = precached → from cache
  (no network on the critical path)

NEW VERSION DEPLOYED
  page (after first usable render, and on visibility → visible at most every 30 min)
      → registration.update()   (fails quietly offline)
  browser fetches sw.js (bypasses HTTP cache), bytes differ → new worker installs
      → install: precache into cacheName(v2); old cache untouched
      → waiting (no skipWaiting)            page: state = 'ready' → banner on main screens
  apply (ADR 0014: cold start, or parent taps "Reload" on a main screen, no dirty form)
      page → waiting.postMessage({ type: 'SKIP_WAITING' })   applyRequested = true
      worker v2 → skipWaiting() → activate: delete cacheName(v1); clients.claim()
      page controllerchange (hadController && applyRequested) → location.reload()
      reload → boot → openDb runs any new migration [N-07] → running timers re-read [F-04]
```

### 5.4 Fetch handling

| Decision | Response | Fallback |
| --- | --- | --- |
| shell | cached `index.html` (`ignoreSearch`) | network for the same request; if that fails, a plain 503 "Offline and the app is not cached yet"; the reply is put back in the cache if it is this version's file (§14.5) |
| precached | cached entry for `key` | network for the same request (same origin, by rule 2); the reply is put back in the cache if it is this version's file (§14.5) |
| passthrough | not intercepted | browser default |

Rules:

- Never answer a navigation with a redirected response (Safari rejects it).
  If the cached `index.html` response has `redirected === true`, re-wrap its
  body in a new `Response` before returning it.
- No runtime caching: the cache never holds anything but the files of the precache list, byte for byte (§14.5).
- `message` handler: `SKIP_WAITING` → `self.skipWaiting()`; `GET_VERSION` →
  reply with `__PRECACHE__.version` (Settings can show it; tests read it).

### 5.5 Storage and the shared origin

All Pages sites of the same GitHub account share the origin
`<account>.github.io`, so they share Cache Storage, IndexedDB and
`localStorage`. The worker namespaces its caches (`baby-tracker-shell-`) and
the database is named `baby-tracker`. See open question Q3 for the privacy
side.

Cache size is about 0.2 MB per version, and old versions are deleted on
activation [N-10].

---

## 6. Update flow (page side) [ADR 0014]

### 6.1 Shapes

```ts
// src/sw/update-policy.ts (pure)
interface UpdateInput {
  phase: 'boot' | 'running';
  waiting: boolean;            // registration.waiting !== null
  hadController: boolean;      // navigator.serviceWorker.controller at page load
  screen: 'main' | 'form';     // main = home, timeline, settings; form = any entry screen
  formDirty: boolean;          // FormGuard.anyDirty()
  writePending: boolean;       // db.writes.pending() > 0; false at boot (§9.5)
  userAsked: boolean;          // parent tapped "Reload"
  recentAutoApply: boolean;    // sessionStorage guard: auto-applied < 10 s ago
}
type UpdateAction = 'apply' | 'offer' | 'none';
function decideUpdate(s: UpdateInput): UpdateAction;

// src/sw/client.ts
type UpdateState = 'unsupported' | 'none' | 'ready' | 'applying';
interface UpdateClient {
  state(): UpdateState;
  onChange(cb: (s: UpdateState) => void): () => void;
  check(): Promise<void>;       // registration.update(), throttled to 30 min, never throws
  apply(): Promise<void>;       // posts SKIP_WAITING if decideUpdate(...) === 'apply'
}
function createUpdateClient(env: {
  container: ServiceWorkerContainerLike | undefined;
  session: Pick<Storage, 'getItem' | 'setItem'>;
  reload(): void;
  now(): number;
  forms: FormGuard;
  screen(): 'main' | 'form';
}): UpdateClient;
```

### 6.2 Policy table

| phase | waiting | hadController | screen | formDirty | userAsked | recentAutoApply | action |
| --- | --- | --- | --- | --- | --- | --- | --- |
| any | no | – | – | – | – | – | none |
| any | yes | no | – | – | – | – | none (first install; nothing to replace) |
| boot | yes | yes | – | – | – | no | **apply** (before any screen exists) |
| boot | yes | yes | – | – | – | yes | offer (loop guard) |
| running | yes | yes | main | no | yes | – | **apply** |
| running | yes | yes | main | – | no | – | offer (banner) |
| running | yes | yes | form | – | – | – | none (no banner on forms; offered again on the next main screen) |
| running | yes | yes | main | yes | yes | – | offer (cannot happen on main screens; guard) |

A pending write (`writePending`) turns the running **apply** into offer (#75, §9.5).

What survives an apply: running timers (stored as open entries, ADR 0007)
[F-04], every saved entry and unsynced change [D-01, D-07]. What does not:
the in-memory undo slot [N-09, Q12] and the hash route (the reload keeps the
URL, so the same main screen reopens).

---

## 7. Manifest, icons and head tags [ADR 0015, ADR 0018]

### 7.1 `public/manifest.webmanifest`

```json
{
  "id": "./",
  "name": "Baby Tracker",
  "short_name": "Baby",
  "description": "Private, offline baby log",
  "start_url": "./",
  "scope": "./",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#000000",
  "theme_color": "#000000",
  "icons": [
    { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

Relative URLs resolve against the manifest's own URL, so the same file works
at `/baby-tracker/` (Phase 1) and `/` (Phase 2). No personal data in any name
(the repo is public, ADR 0001).

### 7.2 `index.html` head (order matters: CSP first)

```html
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="…ADR 0018…" />   <!-- injected in build only -->
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="light dark" />
<meta name="theme-color" content="#f6f5f2" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-title" content="Baby" />
<meta name="apple-mobile-web-app-status-bar-style" content="default" />
<meta name="referrer" content="no-referrer" />
<meta name="format-detection" content="telephone=no" />
<link rel="manifest" href="/manifest.webmanifest" />
<link rel="icon" href="/icons/icon.svg" type="image/svg+xml" />
<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png" />
<title>Baby Tracker</title>
```

Root-absolute `href`s are rewritten by Vite to `/baby-tracker/…`. The body has
`<div id="app" data-state="loading">` with a static skeleton (app name and an
empty quick-log area) so the first frame is themed.

Device check D1 (manual, on the iPhone in dark mode): status bar and launch
screen are not bright. If the status bar is white, switch to
`black-translucent` and pad the header with `env(safe-area-inset-top)`.

### 7.3 Icons [P-01, P-09]

`scripts/make-icons.mjs` draws a crescent moon on a dark rounded square into
an RGBA buffer (4× supersampled), and writes PNGs with `node:zlib` (CRC32 in
the script). Deterministic: the same script gives the same bytes. Glyph inside
the central 80 % for the maskable icon. Run by hand; the PNGs are committed.

---

## 8. Theme and fonts [N-02, ADR 0016]

### 8.1 Tokens (`src/ui/styles/tokens.css`)

Initial values; tests check the rules in 8.2, not the hex codes.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | `#f6f5f2` | `#000000` | page |
| `--surface` | `#ffffff` | `#111111` | cards |
| `--surface-2` | `#ecebe7` | `#1a1a1a` | quick-log buttons, inputs |
| `--border` | `#d8d6d0` | `#262626` | dividers |
| `--text` | `#1c1c1e` | `#a6a6a6` | body text |
| `--text-muted` | `#5f5f63` | `#858585` | secondary text |
| `--accent` | `#8a4b12` | `#b77a3c` | accent text and borders (dark: never a large fill) |
| `--primary-bg` / `--primary-fg` | `#8a4b12` / `#ffffff` | `#241709` / `#b77a3c` (decision 61: was #2b1d10, which failed the luminance ceiling) | Save button |
| `--danger` | `#a1261b` | `#b0574e` | delete |
| `--tap-min` | 60px | 60px | minimum touch target [N-01] |
| `--tap-quick` | 72px | 72px | quick-log buttons (wireframe) [N-01] |
| `--font` | system stack | same | ADR 0016 |

Also in `base.css`: `touch-action: manipulation` (no double-tap zoom delay),
`env(safe-area-inset-*)` padding, `font-variant-numeric: tabular-nums` on
timers, `prefers-reduced-motion` turns transitions off.

### 8.2 Rules checked by tests

- Dark page background relative luminance = 0; surfaces and large fills
  ≤ 0.012; no text, border or icon colour > 0.40; no `#ffffff` in the dark
  palette.
- Contrast ≥ 4.5:1 for `--text` and `--text-muted` on `--bg`, `--surface`,
  `--surface-2`; ≥ 3:1 for button labels (`--primary-fg` on `--primary-bg`,
  `--text` on `--surface-2`), in both palettes.
- No `@font-face` and no `url(` pointing anywhere except a relative path in
  any CSS under `src/` or `dist/`.

---

## 9. Bootstrap [N-04, D-01, D-07, N-07, ADR 0017]

### 9.1 Sequence

```
t0  tap icon / navigation
    SW serves index.html; CSS (render-blocking) + JS from cache
    first paint: themed static skeleton                              (target ≤ 400 ms)
boot(env):
 1. checks: typeof indexedDB, typeof crypto.randomUUID              → error screen if missing
 2. hadController = !!container?.controller
    reg = await container?.getRegistration()   (no network)
    if decideUpdate({ phase:'boot', waiting: !!reg?.waiting, … }) === 'apply'
         → post SKIP_WAITING, await controllerchange (≤ 1 s), reload; stop   [ADR 0014]
 3. db = await race(openDb({ awaitPersistence: false }), watchdog 4 s)  (target ≤ 250 ms)
       Dexie upgrade/migrations [N-07]; seed check (read-only), seeding only if something is missing (§9.5);
       persistence continues in background [D-07]
 4. settings = createSettingsRepository(db, defaultDeps(deviceId))
    deviceId = await settings.getDeviceId()
    entries  = createEntryRepository(db, defaultDeps(deviceId))
 5. ctx = { entries, settings, live, nav, ticker, forms, update, now, zone }
    createApp(#app, ctx) → route from location.hash (default home)
 6. home: watch(listRunning), watch(latestByKind ×3 when #10 lands)     (target ≤ 150 ms)
    first render with data → #app[data-state="ready"],
    performance.mark('bt:usable')                                     (target ≤ 1.0 s total)
 7. after usable (setTimeout 0): registerSw(); update.check();
    on visibilitychange → visible: update.check() (throttled 30 min)
any throw or unhandledrejection during 1–6 → classifyBootError → error screen
(while openDb is unsettled: only its own result; data-model-and-storage.md 7.4.2)
```

### 9.2 Budget (iPhone, installed, offline; the requirement is 2.0 s) [N-04]

| Step | Target |
| --- | --- |
| Worker start + `index.html` + CSS/JS from cache, first paint | ≤ 400 ms |
| Parse and run JS (≤ 130 kB gzip budget, §4.3) | ≤ 150 ms |
| `openDb` (open, upgrade check, seed check) | ≤ 250 ms |
| First reads + first render | ≤ 200 ms |
| **Usable** | **≤ 1.0 s** (1.0 s margin) |

Persistence (`navigator.storage.persist`, up to 1 s) is not on this path. The
first open after an update adds one reload (§6).

### 9.3 `openDb` change (proposed) [D-07, decision log 31 and 38]

```ts
interface OpenDbOptions {
  // … existing fields …
  /** Default true (current behaviour, decision 38). false: resolve after seeding;
   *  the persistence request (same timeout) finishes in the background and
   *  writes deviceMeta.persisted when it settles. */
  awaitPersistence?: boolean;
}
```

Additive; existing tests keep the default. The shell passes `false`.

Changed by #75 (§9.5): the answer is no longer written to `deviceMeta.persisted`.
The option stays, to keep the change small.

### 9.4 Boot errors

```ts
// src/ui/boot-error.ts (pure)
type BootErrorKind =
  | 'no-indexeddb'     // indexedDB missing, or Dexie MissingAPIError
  | 'no-crypto-uuid'   // iOS < 15.4 (ADR 0005)
  | 'db-too-new'       // Dexie VersionError: data from a newer app version
  | 'db-timeout'       // watchdog: openDb did not settle in 4 s, cause not known (§9.5)
  | 'db-blocked'       // watchdog, and the browser said another tab holds an old version open (§9.5)
  | 'quota'            // QuotaExceededError
  | 'unknown';
function classifyBootError(e: unknown): BootErrorKind;
const BOOT_ERROR_TEXT: Record<BootErrorKind, { title: string; help: string }>;
```

Error screen (`#app[data-state="error"]`): title, one help line (e.g.
"Open the app from its home-screen icon", "Update iOS to 15.4 or newer",
"This copy of the app is older than your data; reload to update"), a "Try
again" button (≥ 60 px, reloads) [N-01], and the kind code. It never shows
data or a stack trace and never offers to delete data [D-07]. For
`db-too-new` it also calls `update.check()`.

### 9.5 Another tab or window holds the database (#75) [N-04, D-07, D-09, ADR 0047]

**Seen once, on Android:** a JSON import, then `db-timeout` on the next open of
the installed app; closing a Chrome tab that also had the app open fixed it. On
Android the installed app and Chrome tabs share one database. That a second
context was holding something is therefore likely, not proven; *what* it held is
inference too. Three mechanisms fit:

| | The other context holds | What waits today | Fits the report |
| --- | --- | --- | --- |
| A | a **connection at an older schema version**, and is frozen, so it never runs its `versionchange` handler | `db.open()` (the upgrade is blocked) | if the tab still ran an older build; versions were not recorded |
| B | an unfinished **read-only** transaction (a live query re-run by the import, frozen before it closed) | the seed's rw transaction only; reads would pass | yes, but the window is short |
| C | an unfinished **rw** transaction (frozen during an import or a save) | everything on those stores, reads included | only if the import had not finished; the "done" screen shows after the commit |

An open idle connection at the **same** version blocks nothing.

**Can a transaction stay open in a frozen page?** Yes, by the IndexedDB model: a
transaction ends only after the page has handled its last request event and
issued no more. The import (§5.7 of `export-import.md`) and the seed are both
chains of request → callback → request, so a page suspended between two links
keeps its lock until it resumes or is closed. Merely *hidden* pages still run
and finish. Chrome says it does not freeze a page whose IndexedDB connection
blocks others (Energy Saver freezing); whether Android's own process freezing
respects that is unknown.

#### Changes

```ts
// src/db/open.ts
type OpenStep = 'open' | 'blocked' | 'upgrade' | 'check' | 'seed';
interface OpenDbOptions { /* … */ onStep?: (s: OpenStep) => void }

openDb:
  onStep('open')
  db.on('blocked', (ev) => {                     // must not return false (Dexie stops the chain)
    onStep('blocked')
    ev.target.addEventListener('upgradeneeded', () => onStep('upgrade'))   // the blocker has gone
  })
  await db.open(); version guard (data-model §7.3.1, unchanged: a newer database is refused before the check)
  onStep('check')
  seeded = one 'r' transaction over deviceMeta, places, sharedSettings:
           deviceId has a value && place 'home' exists && setting 'homeZone' exists
  if (!seeded) { onStep('seed'); await seed(db) }   // today's rw transaction, unchanged
  requestPersistence: still calls storage.persist(), no longer writes deviceMeta.persisted

// src/ui/boot-error.ts
class BootTimeoutError { readonly step?: OpenStep }
withWatchdog(p, ms, step?: () => OpenStep)
classifyBootError: BootTimeoutError with step 'blocked' → 'db-blocked'; any other → 'db-timeout'

// src/db/pending-writes.ts (no DOM, no Dexie): one per AppDb, as db.writes
interface PendingWrites {
  pending(): number;                             // rw transactions not yet settled
  whenIdle(): Promise<void>;
  onSlow(cb: (e: 'waiting' | 'failed' | 'clear') => void): () => void;
}                                                // waiting: the first write passed SLOW_WRITE_MS (5,000)
                                                 // failed: a slow write rejected; clear: no slow write is left
// #153 (data-model §7.4.8): whenIdle also waits for open reads and for an open of the database in
// progress, and the versionchange handler reloads on its own only when the screen has nothing
// to keep.
// whenIdle: resolves only when pending() is 0 and is still 0 after a macrotask; otherwise it keeps
// waiting. One save can be several transactions (findOrAddPlace then create; queued running-screen
// writes), so the count touches 0 between them.
// src/db/open.ts, db.on('versionchange'): void db.writes.whenIdle().then(() => { db.close(); reload() });
//                                         return false (unchanged, so Dexie does not close first)
// AppDb overrides transaction(): for a mode starting 'rw' it counts the promise from
// super.transaction() until it settles, and returns that same promise. Never aborts or retries.

// src/ui/components/save-wait.ts: one <dialog>, shown and closed from db.writes.onSlow
// src/sw/update-policy.ts: UpdateInput gains writePending: boolean (§6.2)
```

1. **An ordinary boot takes no write lock.** The seed check reads; the rw seed
   runs only when something is missing. This removes case B at boot. The
   `persisted` row is no longer written: nothing in the app reads it, and a
   *waiting* rw transaction makes later reads of that store wait too, so it could
   stall Home's read of the units. Writing it later would only move that stall. Old
   rows stay, ignored; no migration.
2. **`blocked` is recorded, not thrown.** A live older tab closes itself, and the
   open then proceeds within the 4 s. Only if the watchdog fires is the last step
   used to pick the screen. Once the upgrade starts, the step is `upgrade`, so
   `db-blocked` is shown only while the blocker is still there. The code line shows
   the step, e.g. `db-timeout (check)`, so the next occurrence tells us which case
   it was. The step is a fixed word, never data [P-09].
3. **A write that waits says so, and holds the screen.** With change 1 alone,
   case B would move from the boot screen to a silent, endless first save, which is
   worse. Counting in `AppDb` covers every rw transaction: entries, new places,
   settings and the import.
4. **A late save never moves the parent.** `mount()` in `app.ts` gives each screen
   a `nav.finish` that does nothing once that screen is unmounted. That fixes every
   form at once, not only diaper and bottle. The two "start a timer" forms use
   `nav.go` for this step and check `disposed` before it. (`nav.go` itself can't be
   guarded this way: the toast's Edit button uses it after the form is gone.)

#### What the parent sees

| Where | When | Title | Text |
| --- | --- | --- | --- |
| `db-blocked` | certain: the browser reported that another tab or window blocks the upgrade | The app is open in another tab | Open the app in that tab or window and let any saving finish. Then close it, come back and tap Try again. Your entries are stored inside this app, so don't delete it or clear website data. |
| `db-timeout` | cause not known | The app is taking too long to open | It may also be open in a browser tab. If so, open that tab, let any saving finish, close it, then tap Try again. If not, close the app fully and open it again. Your entries are stored inside this app, so don't delete it or clear website data. |
| notice | any write unsettled for 5 s, until none is left | Not saved yet | Keep this app open. If it is also open in a browser tab, switch to that tab, let any saving finish, close it and come back here. If you have to close this app, check the timeline before you log this again. |
| toast | a write that had shown the notice fails | | The change that was waiting was not saved. |

The other tab is opened first because closing it in case C throws away its
unfinished save or import (whole, never half: §5.7 of `export-import.md`). Opening
it also lets a frozen page carry on, which may clear the wait by itself.

#### The "Not saved yet" notice [D-07, N-01]

One modal `<dialog>` (`showModal()`, iOS 15.4+, our minimum), a child of `#app`
beside `main`, so a screen change does not remove it. It replaces per-form
guards: everything behind it is inert, so nav, Back, Discard, a second save and
the update banner can't be reached, and it covers settings and import too. The
forms' own guards stay as they are.

- **Accessible.** `role="alertdialog"`, `aria-labelledby` and `aria-describedby`,
  focus on the dialog itself (`tabindex="-1"`; it has no button, since nothing can
  be done inside it). A screen reader reads it on opening and can't reach the
  page behind. On closing the browser returns focus. Colours from the tokens (N-02).
- **System Back.** Android may send it to the dialog: `cancel` is prevented, and if
  the browser closes it anyway, the `close` handler shows it again while a write is
  still slow. Where Back changes the hash, `onHashChange` first checks the notice:
  if it is open, the old hash is put back (the existing `restoring` path) with no
  Discard question. A `nav.go` made by the app itself is let through (a flag set
  in `nav.go`), so a save that has just landed can still open its next screen. The
  flag is set only when the hash really changes: otherwise no `hashchange` clears
  it, and a later Back would get through.
  Leaving the app altogether can't be stopped; the text covers that.
- **Success.** The dialog closes before the form's own code continues, then the
  usual "… logged" toast and screen change follow.
- **Failure.** The dialog closes. A form still on screen keeps its values and shows
  its own error. The toast is shown as well, because the form may be gone: the
  parent could have left it during the first 5 s.
- **Update reload.** `apply()` does nothing while a write is pending
  (`writePending` → `offer`). If a write starts after `SKIP_WAITING` was sent, the
  `controllerchange` reload waits for `whenIdle()`, so every transaction of a
  multi-step save is stored first.
- **A newer version in another tab.** The `versionchange` handler closes and
  reloads only after `whenIdle()`, and with something to keep on screen it shows the
  notice instead of reloading (#153, data-model §7.4.8). Until then the connection stays open, so a
  later step of the same save can still run; the newer tab's upgrade waits and, if
  that lasts past its watchdog, shows `db-blocked`.

```
save in progress ─ versionchange or controllerchange ─> whenIdle()
  tx 1 settles (count 0) ─> tx 2 starts before the macrotask ─> keep waiting
  tx 2 settles (count 0) ─> still 0 after a macrotask ─> close (versionchange only), one reload
                                                         (nothing to keep; else data-model §7.4.8)
```

**What can't be told apart:** a wait at `check` or `seed` is either another
context's rw transaction or very slow storage; at `open` without `blocked`, slow
storage, a WebKit open that never settles, or another context's upgrade still
running. The browser gives no event for a transaction waiting on a lock. The text
says "may" for that reason. Web Locks or BroadcastChannel would not help: a frozen
page cannot answer, and knowing a tab exists does not show that it is the holder.

**Try again is safe.** It reloads, as today. Leaving the page drops its waiting
requests; an unfinished upgrade or seed rolls back whole; there is no form at
boot to lose. If the holder is still there, the same screen returns.

**Changed by #112 and #42 (ADR 0049):** a rolled-back upgrade on a large history
costs minutes and could repeat forever. While an upgrade runs there is no watchdog, and
a screen without a button replaces any timeout screen. Until `openDb` settles no screen
is final: stray errors (§9, "any throw or unhandledrejection") do not end boot, and a
late open finishes by itself. Some error texts also gained a line. See
`data-model-and-storage.md` §7.4, which also has the updating screen.

#### Two contexts opening at once [D-07]

```
tab 1: check (r) → missing ─┐
tab 2: check (r) → missing ─┤ rw transactions on the same stores run one at a time
                            ├ tab 1 seed (rw): get → missing → put
                            └ tab 2 seed (rw): get → present → no write
```

The rw seed keeps its own `get` before each `put`, so the read-only check is only
a shortcut and one `deviceId`, one Home and one home zone result. An import that
lands between check and seed is not overwritten either.

#### Not done: closing the connection when hidden

`close()` lets running transactions finish first, so it would not release cases B
or C, only A. Against that: the running screens flush typed input on
`visibilitychange: hidden` and `pagehide` (ADR 0026) and need the connection at
that moment, every phone lock would close and reopen the database, and all live
queries would need restarting. Timers (stored) and the undo slot (in memory) would
survive, but the lost-write risk outweighs the gain. Revisit if `db-blocked` is
seen in practice.

#### Accepted limits

- Case C and case A still show an error screen; no page can take another page's
  lock away. The fix there is the wording.
- **The first 5 s of a wait.** Back or Discard still leaves the form, and the write
  still lands. The parent then gets the notice on the new screen, and the
  "… logged" or "not saved" toast when it settles. Holding every navigation while
  any write is pending was rejected: running screens write as they are left, so a
  normal Back would stall.
- Closing the app during the notice drops the waiting write whole. With a new
  place, the place may already be stored without the entry; logging again reuses it.
- Single-record writes to `deviceMeta` outside a transaction (units, last export
  time) are not counted.
- Reads after `openDb` (first render) stay outside the watchdog. The check covers
  every store set the app writes entries, places or settings with, so an rw
  holder is caught there.
- iPhone: the installed app and Safari keep separate storage, so this should only
  arise between Safari tabs (platform knowledge, not tested here).

No schema change, no new dependency, no network use.

---

## 10. UI frame for the feature issues [ADR 0012]

```ts
// src/ui/context.ts
type Route =
  | { name: 'home' }
  | { name: 'timeline'; day?: DayKey }                           // #11
  | { name: 'log'; kind: 'diaper' | 'feed' | 'sleep'; id?: Uuid } // #6–#8 new or edit
  | { name: 'settings' };                                         // #5, #9, #12
// '#/', '#/timeline/2026-12-09', '#/log/diaper', '#/log/sleep/<uuid>', '#/settings'
function parseRoute(hash: string): Route;      // unknown or malformed → home
function formatRoute(r: Route): string;

interface AppContext {
  entries: EntryRepository; settings: SettingsRepository;      // data-model §6
  live: { watch<T>(q: () => Promise<T>, onValue: (v: T) => void,
                   onError: (e: unknown) => void): () => void };
  nav: { go(r: Route): void; back(): void; current(): Route };
  ticker: { onTick(cb: (now: UtcMs) => void): () => void };    // 1 s, visible only
  forms: FormGuard;
  update: UpdateClient;
  now(): UtcMs; zone(): IanaZone;
}
type Screen = (root: HTMLElement, ctx: AppContext, route: Route) => () => void;  // returns unmount

interface FormGuard {
  register(isDirty: () => boolean): () => void;   // a form registers on mount, unregisters on unmount
  anyDirty(): boolean;
}
```

- A screen unmount must cancel every `watch` and `onTick` it started.
- Timers are drawn from `entry.start` and `now()`; no timer state lives in
  memory [F-04].
- The banner slot in `app.ts` shows the update banner (§6) and, from #5, the
  temporary-location banner [F-19].
- Nav bar: Home, Timeline, Settings. Stats appears in Phase 4.
- In #4, `home.ts` shows the date, running timers (from `listRunning`, read
  only) and the three primary quick-log buttons (Feed, Sleep, Diaper, height
  `--tap-quick`) that route to `placeholder.ts` until #6–#8 replace it.

---

## 11. Testable behaviours

Naming: put the ID first, e.g. `test('N-04.3 decide() sends navigations to the shell', …)`.
"V" = Vitest (Node), "P" = Playwright (WebKit, iPhone 13 profile, against
`vite preview` of the production build), "M" = manual on the iPhone (system
test, vv-plan).

### N-04 Opens fast, offline included

| ID | Level | Behaviour |
| --- | --- | --- |
| N-04.1 | V | `computeManifest` lists `index.html`, every `assets/*`, `manifest.webmanifest`, every `icons/*`; excludes `sw.js`, `*.map`, dotfiles; output sorted |
| N-04.2 | V | `computeManifest` version is stable for identical input, changes when any byte or file name changes, and is 16 hex chars |
| N-04.3 | V | `decide`: navigation in scope → shell; precached path → precached with key; query string ignored for the key; non-GET → passthrough; other origin → passthrough; same origin outside scope (another Pages site) → passthrough; unknown path in scope → passthrough |
| N-04.4 | V | `cacheName`/`isOwnCache`: own prefix recognised; a cache named by another app is not |
| N-04.5 | V | `parseRoute`/`formatRoute` round-trip every route; malformed hash → home |
| N-04.6 | V | `classifyBootError` maps MissingAPIError, VersionError, QuotaExceededError, the watchdog timeout, a blocked open and an unknown error to their kinds |
| N-04.7 | V | `openDb({ awaitPersistence: false })` resolves before a `persist()` that never settles (fake storage, fake-indexeddb). Revised by #75: `persisted` is no longer written |
| N-04.8 | P | After one online visit the worker controls the page; set the context offline; reload → `#app[data-state="ready"]` and the three quick-log buttons are visible |
| N-04.9 | P | Offline reload: every URL in the precache list is in the `baby-tracker-shell-<version>` cache, and no request fails |
| N-04.10 | P | `performance.mark('bt:usable')` is ≤ 1,000 ms after navigation start, online and offline (CI regression guard, 3 runs each) |
| N-04.11 | P | First visit: the worker's first activation does not reload the page (`controllerchange` without a prior controller) |
| N-04.12 | P | With IndexedDB unavailable (init script deletes `indexedDB`) the error screen shows kind `no-indexeddb` and a "Try again" button; no data, no stack trace |
| N-04.13 | — | `check-bundle` fails when precached JS + CSS exceed 130 kB gzip (script unit test, like the existing check-bundle tests) |
| N-04.14 | M | Cold open on the iPhone < 2 s, online and offline, 5 runs each (vv-plan N-04) |

### Another tab holds the database (#75, §9.5) — N-04, D-07, D-09

How two connections are made. **V:** one shared `IDBFactory`, the app's `openDb`
and a second raw connection to the same name. **P:** two pages in one browser
context (`context.newPage()`), which share storage. "Hold" means the second
connection opens a transaction and keeps it alive by issuing another `get` from
each `onsuccess` until told to stop; this stands in for a frozen page, which
Playwright's WebKit cannot produce.

| # | ID | Level | Behaviour | Second connection |
| --- | --- | --- | --- | --- |
| 1 | N-04.15 | V | On a seeded database `openDb` resolves while a **read-only** transaction on `entries`, `places`, `sharedSettings` and `deviceMeta` is held (fails on today's code) | raw, holds `readonly` |
| 2 | N-04.16 | V | A second open of a seeded database starts no `readwrite` transaction, whatever `persist()` answers; `persist()` is still called once; an old `persisted` row is left as it was. (Replaces the existing D-07 tests that expect the row) | none; the factory is wrapped to log each `transaction()` mode |
| 3 | N-04.17 | V | With a held **rw** transaction on `places`, `openDb` under a short watchdog rejects with `BootTimeoutError`, step `check`, kind `db-timeout`; after release a new `openDb` resolves | raw, holds `readwrite` |
| 4 | N-04.18 | V | An older-version connection that ignores `versionchange`: `onStep` reports `blocked`, the watchdog gives `db-blocked`; every raw record is unchanged. If that connection closes before the deadline, the steps are `blocked`, `upgrade`, `check` and `openDb` resolves with no error | raw, at the frozen v2 schema, no `versionchange` handler |
| 5 | N-04.19 | V | `classifyBootError`: `BootTimeoutError` with step `blocked` → `db-blocked`; `open`, `upgrade`, `check`, `seed` or none → `db-timeout`. Both texts say to let the other tab finish before closing it, carry the keep line and claim nothing about safety (`data-model-and-storage.md` §7.4.3), name "Try again" and offer no deletion | none |
| 6 | D-07.3 | V | Forced interleaving: on an empty database, both opens report `seed` (both checks saw it missing) before either seed can write; after release both resolve with one `deviceId`, one `home`, one `homeZone`, each `localSeq 1` | two `openDb`, plus a raw `readonly` hold until both report `seed` |
| 7 | D-07.4 | V | Partly seeded, one case each: only `deviceId`, only `home`, only `homeZone` missing. `openDb` adds that one; the other two (Home renamed) stay byte-equal | none |
| 8 | D-07.5 | V | `create` while a read-only transaction on `entries` is held: `waiting` comes once at 5 s, `pending()` is 1 and the promise stays pending; after release `clear` comes, `pending()` is 0 and exactly one entry is stored. A write that is slow and then aborts gives `failed` then `clear`. A normal save gives no event | raw, holds `readonly`; fake timers for the 5 s only |
| 9 | N-04.20 | P | Page A holds a read-only transaction on all stores; page B, whose `persist()` answer is stubbed to differ from an old stored `persisted` row, reaches `data-state="ready"` | page A: the app, plus a raw hold |
| 10 | N-04.21 | P | Page A holds an rw transaction on `entries`, `places`, `sharedSettings`; page B shows `db-timeout (check)` with the §9.5 text and a "Try again" ≥ 60 px. Close A → ready without a tap (#112 part 2), same raw records as before | page A: the app, plus a raw hold |
| 11 | N-04.22 | P | Page A holds the database at the v2 schema; page B shows `db-blocked`. Close A → ready without a tap (#112 part 2), v2 records upgraded and all present | page A: an empty same-origin page (`context.route`) with a raw v2 connection |
| 12 | D-07.6 | P | Case 9, then log a wet diaper on B: the "Not saved yet" dialog appears within 7 s with focus inside it and the page behind inert; close A → it closes, "Wet diaper logged" shows on Home; exactly one diaper stored | as 9 |
| 13 | D-09.43 | P | Page A imports a JSON file through the UI, stays open and then holds a read-only transaction; page B opens, reaches ready and shows the imported entry | page A: the app, plus a raw hold |
| 14 | D-09.44 | M | Android: import in a Chrome tab, leave it in the background for 30 minutes, open the installed app. Record the result and any code line. If the "Not saved yet" notice appears, press system Back: it stays | the real tab and the installed app |
| 15 | D-07.7 | V | An import that lands between check and seed is kept: `homeZone` is missing, and the `onStep('seed')` callback starts a raw write of `homeZone` Chicago with `localSeq 5`; after `openDb` that record is byte-equal | raw, one `readwrite` |
| 16 | N-07.12 | V | A newer database is refused before the check: `onStep` never reports `check` or `seed`, and all four stores are unchanged, with the seeds missing | raw, creates the newer database, then closes |
| 17 | D-07.8 | P | Close B (then repeat with a reload of B) while its diaper save waits: after A is closed and B is opened again, no diaper is stored; logging it again stores exactly one | as 9 |
| 18 | D-07.9 | P | While the dialog is open: `history.back()` keeps the same form and hash, asks no Discard question and leaves the dialog open; `Escape` does not close it. After release exactly one diaper is stored | as 9 |
| 19 | D-07.10 | P | Leave within the first 5 s, once by Back on an untouched form and once by Discard on a dirty one, then open Timeline: the dialog appears there; after release the "logged" toast shows, the parent stays on Timeline, and exactly one entry is stored. Run for diaper and bottle | as 9 |
| 20 | D-07.11 | P | As 19, but the write fails on release (`failNextWrites`): the "not saved" toast shows and nothing is stored. With the form still open, it keeps its values and shows its own error, and a retry stores exactly one | as 9 |
| 21 | F-04.U7 | V | `decideUpdate`: `writePending` turns apply into offer. `apply()` with a write pending posts nothing. A write started after `SKIP_WAITING` delays the reload until it settles, then one reload happens | none; fake container |
| 22 | F-04.U8 | P | With a worker waiting, save a diaper under the hold and go Back to Home at once: tapping Reload in the banner before the dialog appears does not reload; after release exactly one entry is stored, and Reload then works | as 9, with the F-04.U5 waiting worker |
| 23 | N-07.13 | P | Case 11 with 5,000 synthetic v2 records: close A and reload B as soon as A is closed. B reaches ready, and every record is present once at the current schema version. (A running upgrade is not timed: #112 part 2) | as 11 |
| 24 | F-16.27 | P | Log a diaper with a typed new place under a hold on `places`: the dialog appears although no entry write has started; after release one place and one diaper are stored. Reload during the wait and log again: still one place and one diaper | page A: the app, plus a raw `readonly` hold |
| 25 | D-07.12 | V | A diaper with a new place (`findOrAddPlace`, then `create`) is saving under a hold and the `controllerchange` reload is already waiting: after release the place and the diaper are both stored, then exactly one reload | raw, holds `readonly`; fake container |
| 26 | D-07.13 | V | Two queued running-screen writes under a hold, reload already waiting: after release both are stored, then exactly one reload | as 25 |
| 27 | D-07.14 | V | `versionchange` (a higher-version open) during a held write: no close or reload while it waits; after release the entry is stored, then exactly one reload | raw, holds `readonly`, plus a raw higher-version open |
| 28 | D-07.15 | P | With the dialog open, a `nav.go` to the current hash sets no flag: a following `history.back()` is still undone and the screen stays | as 9 |
| 29 | D-07.16 | P | In the booted app `controllerchange` fires while a diaper save is held: no reload while it waits; after release the entry is stored and exactly one reload follows. Guards the `whenIdle` wrapper `boot` gives the update client | as 9, with the F-04.U5 waiting worker |
| 30 | D-07.17 | P | As 19, for the medicine and temperature forms: the "logged" toast shows with its Undo. An earlier entry prefills the dose; the temperature is typed in (PO decision 315), so it is only left by Discard | as 9 |
| 31 | D-07.18 | P | As 20, for the medicine and temperature forms | as 9 |

### Updates (ADR 0014) — F-04, D-07, N-07, N-09

| ID | Level | Behaviour |
| --- | --- | --- |
| F-04.U1 | V | `decideUpdate` gives the action of every row in §6.2 |
| F-04.U2 | V | `createUpdateClient` with a fake container: `apply()` posts `SKIP_WAITING` to the waiting worker; reload happens only on `controllerchange` after `apply()` and only when there was a controller at load; a second automatic apply within 10 s is suppressed (session guard) |
| F-04.U3 | V | `check()` is throttled to once per 30 min and never throws when `update()` rejects (offline) |
| F-04.U4 | P | A running sleep timer started before an applied update is still running after the reload, with the same start (simulate the update by rewriting `dist/sw.js` with a different same-length version, then `registration.update()`; if the preview server cannot serve the changed file, this becomes an M test with two real deploys) |
| F-04.U5 | P | The update banner appears on Home when a worker is waiting, never on an entry form |
| N-07.U1 | M | Deploy a build that raises `SCHEMA_VERSION` (when the first migration ships): data intact after the update |

### N-02 Dark mode, low brightness, follows the phone

| ID | Level | Behaviour |
| --- | --- | --- |
| N-02.1 | V | Parse `tokens.css`: dark palette meets the luminance ceilings of §8.2 |
| N-02.2 | V | Parse `tokens.css`: contrast rules of §8.2 hold in both palettes |
| N-02.3 | P | `colorScheme: 'dark'`: `body` background luminance = 0; every visible element's text colour ≤ 0.40 and background ≤ 0.012 (except the accent-bordered elements, whose border ≤ 0.40) |
| N-02.4 | P | `colorScheme: 'light'`: `body` background is the light `--bg` |
| N-02.5 | P | Switching `emulateMedia({ colorScheme })` while open changes the background without a reload |
| N-02.6 | P | Built `index.html` has `color-scheme` meta and two `theme-color` metas with light/dark media |
| N-02.7 | M | On both phones (Phase 2 for Android): the app follows the phone setting; status bar and launch screen are not bright in dark mode (device check D1) |

### Install and manifest — P-02, N-03

| ID | Level | Behaviour |
| --- | --- | --- |
| P-02.1 | P | `manifest.webmanifest` returns 200 with a JSON content type; `display` is `standalone`; `start_url`, `scope`, `id` are `./`; icons 192, 512 and maskable 512 listed |
| P-02.2 | P | Every manifest icon and the apple-touch-icon return 200 `image/png` with the declared pixel size (read the PNG header in Node) |
| P-02.3 | P | Built `index.html`: `apple-touch-icon`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-title`, `viewport-fit=cover`; every `href`/`src` starts with `/baby-tracker/` |
| P-02.4 | V | The PNG writer in `make-icons.mjs` produces a valid signature and IHDR for a given size; the apple-touch icon has no transparent pixel |
| P-02.5 | M | Installed from Safari "Add to Home Screen" over HTTPS: opens standalone, offline in airplane mode |

### P-01 / P-09 Nothing leaves the phone, nothing comes from outside

| ID | Level | Behaviour |
| --- | --- | --- |
| P-09.S1 | V | Source scan: `fetch(` only in `src/sw/worker.ts` (narrowing the existing test) |
| P-09.S2 | V | Source scan: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval(`, `new Function` in `src/` |
| P-09.S3 | V | Source scan: `dexie` imported only from `src/db/`, `src/repo/`, `src/ui/live.ts`, including `dexie/…` subpaths (closes the decision-40 nit) |
| P-09.S4 | V | No `@font-face`; no `url(` other than a relative path in `src/ui/styles/*.css` |
| P-09.S5 | V | `check-bundle` allow-list: a listed URL passes, a near-miss (other path, other host) fails (decision 50) |
| P-09.S6 | — | CI: `check:bundle` passes on the real build with Dexie inside (decision 48) |
| P-09.S7 | P | Built `index.html` carries the CSP of ADR 0018 as the first `<head>` child |
| P-09.S8 | P | No `securitypolicyviolation` event during a session (open, navigate every route, go offline, reload) |
| P-09.S9 | P | Every request during that session is same-origin (extends the existing smoke test to the offline and update paths) |
| P-01.M1 | M | Phone network log during use shows only the Pages origin (vv-plan P-01, Phase 1 deviation ADR 0001) |

Playwright notes for the test-engineer:

- Service workers need `serviceWorkers: 'allow'` (the default) and a secure
  context (`localhost` is). Wait for `navigator.serviceWorker.ready` and a
  controller before going offline.
- Risk: Playwright's WebKit build may not support service workers plus
  `context.setOffline` fully on Linux CI. If N-04.8/9 cannot run there, add a
  Chromium project with the iPhone 13 viewport for those tests only, and keep
  P-02.5 / N-04.14 as the WebKit truth on the phone. Report it before changing
  the config.

---

## 12. Changes this design asks for outside `src/ui` and `src/sw`

| Where | Change | Why |
| --- | --- | --- |
| `src/db/open.ts` | additive `awaitPersistence` option (§9.3) | N-04; PO to confirm vs decision 38 |
| `tests/unit/inspection/source-scan.test.ts` | allow `fetch(` in `src/sw/worker.ts` only; add P-09.S2–S4 | ADR 0013 |
| `package.json` | `build` runs both Vite configs; `typecheck` runs both tsconfigs | §4.1 |
| `tsconfig.json`, new `tsconfig.sw.json` | split worker types | ADR 0013 |
| `vite.config.ts` | `assetsInlineLimit: 0`, `modulePreload.polyfill: false` (P-09), `__APP_VERSION__` define (used by exports, data-model §7.1), build-only CSP plugin | ADR 0018 |
| `scripts/check-bundle.mjs` | allow-list (decision 50), gzip size budget | P-09, N-04 |
| `README.md` | install steps: install to the home screen first, then log (iOS keeps Safari and home-screen app storage separate); never roll back a schema-raising deploy | D-07, ADR 0014 |

No requirement changes.

---

## 13. Open questions (for the PO)

- Q1. `openDb` gets `awaitPersistence` (default true) and the shell passes
  `false`, so persistence never sits on the < 2 s path. This refines decision
  38; confirm. (ADR 0017)
- Q2. Which iPhone model and iOS version? It sets the N-04 test device and,
  if the launch screen flashes white in dark mode, the one startup-image size
  to generate. (ADR 0015)
- Q3. Privacy: every Pages site under the same GitHub account shares the
  origin, so another Pages project published from that account, opened in the
  same browser storage (certainly in Safari; the installed app's storage is
  kept apart by iOS, which lowers but does not remove the risk), could read
  this app's IndexedDB. Options: publish no other Pages sites
  from this account during Phase 1 (recommended; Phase 2 moves to the Pi), or
  move this repo to a separate account. No requirement change, but it is a
  condition on ADR 0001. Confirm.
- Q4. A 130 kB gzip size budget (decisions 55, 267, 370) for JS + CSS in Phase 1 (§4.3). Acceptable?

---

## 14. Opening times and the cache repair (#325) [N-04, D-01, P-01, P-09, ADR 0090]

On an iPhone the app sometimes takes about 5 s to open. It was not reproduced on the desk (0.15 to 0.8 s), so the
cause is not known. This section adds a record that shows the slow part, and removes one possible cause. The record
is a tool for this search and can be taken out again (§14.8).

### 14.1 What can be slow, and what the record shows

| | Possible cause | How it shows |
| --- | --- | --- |
| a | A file is missing from the cache, or no worker serves the page, and the network is slow (the VPN wakes) | "App files" is long, with "… came from the server" or "The app was loaded from the server." |
| b1 | iOS starts the page at once but the stopped worker slowly | "App files" is long, with "The phone took … to start the app." |
| b3 | The phone reads the app's files slowly | "The phone took 4.0 s to read the app." |
| b2 | iOS is slow before the page begins | Not measurable. The row is **short** although the opening felt long |
| c | The database open waits (another connection, a slow disk), or the first reads do | "Saved data" or "First screen" is long |
| d | A waiting new version is applied: two starts | Two rows; the first says "then started again for a new version" |
| e | The app was still open and came back from the background | **No row** for that time |

Two things the record does not show. `read` ends when the worker hands a file over, not when its bytes have
arrived: a script whose body is slow to read shows only as a long "App files", with no reason beside it. And the
record begins when our script runs: a start that is left, or killed, before that is not noted at all.

Read in the code: with a complete cache, nothing before the first screen uses the network. Registration, the update
check and sync all start after `bt:usable`. A cache with one file missing should be rare, since `addAll` stores all
files or none; the repair is a safeguard, not a proven fix.

**What iOS lets us see.** `performance.now()` counts from the start of the navigation. The tap on the icon, starting
the app's process and the launch picture come before that, and no web API reports them. So 0.6 s in the record next to
a felt 5 s means: the wait was in the phone, before our page (b2).

`workerStart` exists in Safari since 11 and navigation timing since iOS 15.1 (MDN's compatibility data), but how WebKit
fills them for a worker that has to be started was not verified. They are not used. The worker itself says when the
page was asked of it, and both sides read the same phone clock.

**Coming back (e)** is not recorded. The page learns of it only once iOS has woken it, so the wait before that can't
be seen, and a row with a short time would mislead. The missing row is the answer, and Settings says so.

### 14.2 The record

```ts
// src/ui/opening-log.ts; localStorage key 'baby-tracker:openings': JSON of OpeningRow[], newest first, at most 20
interface OpeningRow {
  t: number;          // when the page began, UTC ms: Date.now() - performance.now(), read once in boot
  marks: number[];    // ms since t at the end of each finished part, in order: app files, update check, saved data,
                      // first screen. Four marks = opened; the last one is the total
  seen: number;       // ms since t at the last save
  why?: 'update' | 'error' | 'left';   // how a start ended, or was disturbed. Reaching ready drops 'error', and 'update'
                      // unless the update's reload is under way
  blocked?: 1;        // openDb reported 'blocked'
  worker?: 'none' | 'silent' | { wait: number; read: number; server: number };
                      // none: no worker controlled the page. silent: one did, but had not answered 2 s after ready.
                      // wait: ms from t until the worker was asked for the page. read: ms from asked until it handed
                      // over the last file of this start so far (page, script, style). server: files of this start
                      // that were not in the cache, the page included
}
```

Only these fields: times, counts and fixed words. No entry, name, place, device id, address, file name, error text or
user agent [P-09]. The times do show when the app was opened, as the entries already do.

**A stored row is untrusted** (the Pages origin is shared). At most the first 20 elements of the stored list are read.
A row is accepted only if every number is finite, `t` is from 2026-01-01 to before 2100-01-01 (UTC), `marks` has at
most 4 numbers, each 0 or more and not less than the one before (two parts can end in the same millisecond), and
`why`, `blocked` and `worker` are the words and shapes above. Anything else is dropped; no other key is returned.

The parts end at these points in `boot`:

| Mark | Point | Contains |
| --- | --- | --- |
| 1 App files | `boot()` begins | page, style and script fetched and run |
| 2 Update check | `applyAtBoot()` returned | reading the registration, no network |
| 3 Saved data | `openDb()` resolved | open, upgrade, seed check |
| 4 First screen | `bt:usable` | device id, the server part's state, first reads, first drawing |

### 14.3 When it is saved

```
boot() ── mark 1 ── 2 ── 3 ── 4 = usable ── setTimeout 0: save ── ask the worker ── reply: save again
             │
             ├─ 1 s after t and not usable: save; from then on also at each mark
             ├─ error or timeout screen: why = 'error', save
             ├─ page hidden or 'pagehide' before usable: why = 'update' if the update is applying, else 'left'; save
             └─ usable while the update is applying: why = 'update', save at once, the worker is not asked
```

- **A quick start does not touch `localStorage` before it is usable.** A slow one does at 1 s, when it is late anyway.
- An unfinished start is therefore on record with the parts it finished, also after a reload or "Try again". Only a
  start that iOS kills within its first second without any event is lost.
- A start that recovers behind the timeout screen gets its fourth mark and loses `why: 'error'`. `why: 'left'` stays,
  because the total then contains time away.
- **An update is "applying" from `SKIP_WAITING` until the page is gone.** The update client waits 1 s for its reload
  and then lets the start go on, but the reload it has asked for still happens, once the new worker answers the page.
  So `boot` notes that the client has called `reload`, and `applying()` says yes from then on. Such a start can still
  reach the first screen. It keeps `why: 'update'`, is saved inside `ready()` because the page may go before a later
  task runs, and does not ask the worker, which by then is the new one. What the update does is not changed.
- Each save reads the list again and replaces or adds the row with its `t`. Two windows starting at the same moment
  could lose one row; accepted.
- The worker is asked once, after the save, over a `MessageChannel` as for `GET_VERSION`. No usable reply within 2 s
  after ready gives `'silent'` (an older or a restarted worker). A reply is not usable if its `shellAt` is null, more
  than 1 s before `t`, or later than `t + marks[0]`: this page was asked for before `boot` began, so that is another
  start's, such as a second window opened while this one was held. `wait` and `read` are never below 0;
  `handedAt: null` gives `read` 0.
- Everything in the log is inside `try/catch`, the access to `localStorage` itself included. If it fails, there is no
  row, no message, and the app opens as before.
- An uncaught error in one of the log's timers or listeners would reach `boot`'s page error handlers and raise the
  app's error screen. So every callback has its own `try/catch` (the 1 s timer, the save after ready, the reply and
  its time limit, `visibilitychange`, `pagehide`).

```ts
export const OPENINGS_KEY = 'baby-tracker:openings';
export interface OpeningEnv {
  storage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;   // may throw, as may its methods
  now(): number;                                                    // Date.now
  elapsed(): number;                                                // performance.now
  doc: { readonly visibilityState: string; addEventListener(t: 'visibilitychange', cb: () => void): void };
  win: { addEventListener(t: 'pagehide', cb: () => void): void };
  worker(): { postMessage(m: unknown, ports: MessagePort[]): void } | null;   // the controller
  applying(): boolean;                                              // a new version is being applied, reload included
}
// Called as boot() begins. mark(): end of parts 1, 2 and 3. ready(): end of part 4. failed(): the error screen.
export function startOpeningLog(env: OpeningEnv): { mark(): void; blocked(): void; failed(): void; ready(): void };
export function readOpenings(storage: OpeningEnv['storage']): OpeningRow[];   // never throws
export function clearOpenings(storage: OpeningEnv['storage']): void;          // never throws
```

**Why `localStorage`:** it is separate from our database, so a blocked or damaged database does not stop it, and a
write as the page goes away is not lost. `src/repo/search-mark.ts` is the precedent. In iOS, both may share one
storage process, so a phone whose whole storage is stuck may also delay the write at 1 s; not verified.

**Where it does not go.** Export, import and sync read the database only, so the record is in none of them and an
import leaves it alone [D-09, P-09]. The app has no "delete all"; if one is added, it must call `clearOpenings()`.
Removing the app from the phone removes the record.

About 150 bytes a row, 3 kB in all [N-10].

### 14.4 Settings

A section "Opening times" after "Home server" and above Baby's box, shown with the other sections so that nothing
moves under a finger (#186). The list is closed at first. Drawing: `docs/wireframes/opening-times-dark.html`.

The product owner (PO) approved the words below on 2026-12-31 (decision 465).

| Where | Exact words |
| --- | --- |
| Heading | Opening times |
| Under it | How long the app took to open. Kept on this phone only. |
| Button (`aria-expanded`) | Show opening times / Hide opening times |
| Above the list | After a slow opening, take a screenshot of this list. |
| Row, opened | Dec 31, 3:12 AM · 0.6 s |
| Row, 2 s or more | Dec 31, 3:12 AM · 5.1 s, slow |
| Second line, from 1 s | App files 4.4 s · Update check 0.1 s · Saved data 0.4 s · First screen 0.2 s |
| Row, new version (any number of marks) | Dec 31, 3:12 AM · 0.4 s, then started again for a new version (under 1 s, so no second line) |
| Row, left (fewer than four marks) | Dec 31, 3:12 AM · left while opening, after 1.8 s |
| Row, error screen | Dec 31, 3:12 AM · did not open, 4.0 s or more |
| Row, other unfinished | Dec 31, 3:12 AM · did not finish, 1.0 s or more |
| Second line, unfinished | the finished parts, then: Saved data not finished |
| Third line, `server` ≥ 1 | 1 file came from the server. / 2 files came from the server. |
| Third line, `wait` ≥ 0.5 s | The phone took 4.0 s to start the app. |
| Third line, `read` ≥ 0.5 s and `server` = 0 | The phone took 4.0 s to read the app. |
| Third line, `worker: 'silent'` | No details from the phone for this opening. |
| Third line, `worker: 'none'` | The app was loaded from the server. |
| Third line, `blocked` | Another open copy of the app held the data. |
| Third line, four marks and `why: 'left'` | The app was left while it opened. |
| Under the list | Felt slow, but the time is short? The wait was in the phone, before the app started. |
| | No line for that time? The app was still open and only came back. That is not measured. |
| Button under it | Clear opening times |
| After clearing (`role="status"`) | Cleared. |
| No rows | No openings recorded yet. |

- Rows with a third line show it only where the second line is shown. Several third lines may apply; each is a sentence.
- With `server` ≥ 1 the "to read the app" line is left out: that time then contains the network, and the server line
  says enough. The record keeps `read` as it is.
- A row with four marks always shows its total, "slow" and parts like any other; `why: 'left'` only adds its third
  line. "left while opening, after …" is only for a start without four marks.
- Newest first, so a slow opening just now is on the first screen also at 320 px and with large text. Lines wrap;
  nothing scrolls sideways.
- The clock is the phone's, not the home zone: it has to match the clock in the screenshot, and it needs no read. These
  are not entries (D-11 does not apply).
- Seconds with one decimal; from 100 s, whole seconds. "slow" (2 s) and the second line (1 s) go by the tenth that
  is shown, so 1,999 ms is "2.0 s, slow".
- The space between a number and its "s" is a non-breaking one, in every line.
- "slow" is a word, not only a colour. The list is an `<ol>`, one `<li>` a row, so a screen reader says the count.
- Clearing asks nothing, since only this record is lost. The button is at the end, away from "Show", so a second tap
  can't hit it (ADR 0050). After it, the focus goes to "Hide opening times". The start under way is not written again.
- All text comes from numbers and fixed words, through `textContent`. A stored row of another shape is dropped.

### 14.5 The cache repair [N-04, D-01, P-01]

Today a file missing from the cache is fetched at every opening. Now the worker also puts it back.

```ts
// built in: hashes[i] is the SHA-256 (hex) of the file urls[i]. computeManifest already works it out for `version`.
declare const __PRECACHE__: { version: string; urls: string[]; hashes: string[] };

// src/sw/routing.ts, so that Vitest can run it; never throws; true if it was stored
function keepIfSame(cache: Pick<Cache, 'put'>, url: string, copy: Response, sha256: string): Promise<boolean>;
```

```
handled request, not in the cache
  → fetch(request)                  as now; if it fails, the 503 as now
  → answer the page at once with the reply
  → beside it (waitUntil): keepIfSame(cache, <scope URL of the key>, reply.clone(), hash of the key)
        status 200, type 'basic', not redirected     else: stop
        SHA-256 of the body = the built-in hash      else: stop
        cache.put(url, the checked bytes with the reply's headers,
                  without content-encoding and content-length)
```

**How the version is checked: by the bytes.** The worker knows the hash of each of its own files. A newer
`index.html`, a changed icon under the same name or an error page has another hash and is not stored. No rule on file
names is needed, and the shell can be repaired like any other file while the server still has this version.

**What is not repaired:**

- A file whose version is no longer on the server. If that is `index.html`, each opening goes to the network, as
  today, until the waiting new version is applied, which brings its own complete cache.
- A file that nothing asked for, `sw.js`, and everything passed through (`api/` included).
- A file that is in the cache but damaged: the cache is still trusted, as now.

**Details that matter:**

- The stored bytes are the decoded body, so `content-encoding` and `content-length` would be wrong; every other header
  is kept, the CSP included.
- What is given to `waitUntil` settles on every path: a cache hit, the 503, a body that breaks off.
- `waitUntil` is called in the fetch handler itself, not after an `await`, and the clone is taken before the reply is
  handed over.
- The put uses the `Cache` object already opened for the lookup. Opening it again by name could bring back an old
  version's cache after the new worker has deleted it.
- The key is always the file's own URL, never the URL of the request.
- Install, activate, `SKIP_WAITING` and the update policy do not change. Offline is as now.
- `version` is worked out as before, so `hashes` alone gives no new version.

**No limit on the page's wait.** Without the cached file there is no other copy to show, so a limit would only turn a
slow opening into an error page.

**The repair holds the worker for 10 s at most.** What `waitUntil` is given keeps a waiting new version from taking
over, and a download that stalls after its headers would do so for about a minute (seen in WebKit). So `waitUntil` gets
the repair or 10 s, whichever ends first (`atMost` in `routing.ts`). The repair is not cancelled: it may still store
the file, in this version's cache only, or be lost when the worker stops.

**For the record** the worker keeps three values in memory: `shellAt`, the time the last page was asked of it,
`handedAt`, the time it handed over the last file of this start so far (not only the page, so a slow search of the
cache for the script shows too; §14.1), and `server`, the files fetched since the page was asked (all reset with each page).
To `{ type: 'OPENING' }` it answers `{ type: 'OPENING', shellAt: number | null, handedAt: number | null, server }` on
the port it was given. The values are lost when the worker stops; the row is then `'silent'`.

### 14.6 Files to change

| File | Change |
| --- | --- |
| `scripts/precache-manifest.mjs` | `computeManifest` also returns `hashes` |
| `src/sw/routing.ts` | `keepIfSame`, `atMost` |
| `src/sw/worker.ts` | the repair; `shellAt`, `handedAt`, `server`; the `OPENING` message |
| `src/ui/opening-log.ts` (new) | the record, `readOpenings()`, `clearOpenings()`; storage, clocks and worker injected |
| `src/ui/boot.ts` | the marks, `blocked` from `onStep`, the error screen, the ready save |
| `src/ui/view/opening-vm.ts` (new, pure) | rows → lines |
| `src/ui/components/opening-times.ts` (new) | the section |
| `src/ui/screens/settings.ts` | mounts it above `babyBox` |
| `src/ui/styles/components.css` | the list |
| `tests/unit/build/old-build.test.ts`, `trial-build.test.ts` | where the worker is compared "apart from the list", `hashes` is left out too |

No schema change, no dependency, no server change, CSP as now. The code counts against the bundle limit.

### 14.7 Tests to write

V = Vitest, P = Playwright, M = on the iPhone.

Added after review, under the IDs below: an opening that ends in the update's reload, with the new version's page at
once and 1.5 s late (N-04.30, P); "blocked" as `boot` reports it (N-04.30, P); "Try again" keeps `error` and a cleared
start is not written again (N-04.30, N-04.31, V); another window's `shellAt` (N-04.32, V); the rounding and the
non-breaking space (N-04.33, V).

| ID | Level | Behaviour |
| --- | --- | --- |
| N-04.23 | V | `keepIfSame` stores a good reply with the right bytes, once, under the given URL, without `content-encoding` and `content-length`, with the other headers (CSP included) |
| N-04.24 | V | It stores nothing for: other bytes, 206, 404, 503, a redirected reply, a type other than `basic`. A failing hash or `put` gives `false`, no throw |
| N-04.25 | V | `computeManifest`: `hashes` matches `urls` one to one; `version` for a fixed input is the same as before this change |
| N-04.26 | P | Delete the script from the cache, reload: the app opens and the file is back; then it opens offline |
| N-04.27 | P | Delete `index.html` from the cache. While the server has another version's page, the app opens and the cache stays without it. With this version's page it is put back. A navigation to `api/…` then, answered with something else, is not stored |
| N-04.28 | P | A repair still running while a new version is applied: afterwards only the new version's cache exists, with exactly its files |
| N-04.29 | V | A quick start: no storage access before ready, then one row with four rising marks |
| N-04.30 | V | A start stuck in each part is on record after 1 s with the finished parts; the error screen gives `error`; `pagehide` while applying gives `update`; hidden gives `left`; recovery behind the timeout screen gives four marks and no `error` |
| N-04.31 | V | At most 20 rows, newest first. Broken JSON and rows of another shape are dropped. `localStorage` that throws on access, read or write: `boot` still reaches ready. No callback of the log lets an error out |
| N-04.32 | V | Worker reply: `wait`, `read` and `server` stored; one from an earlier start ignored; no reply gives `silent`; no controller gives `none`. The worker answers with `shellAt`, `handedAt`, `server` |
| N-04.33 | V | Every line of the table in §14.4, word for word, with the limits 0.5, 1, 2 and 100 s |
| N-04.34 | P | Another page holds the data for 3 s: after opening, Settings shows that row as slow with "Saved data" as the long part |
| N-04.35 | P | Settings at 320 px and with 200 % text: no sideways scroll, buttons at least 60 px, `aria-expanded`, Clear empties the list, says "Cleared." and moves the focus; the sections above do not move |
| P-09.S50 | V | A stored row has only the keys of §14.2, with numbers and the fixed words |
| P-09.S51 | P | After some openings, neither export, nor a sync request, holds the record; an import leaves it as it was |
| N-04.37 | V, P | The worker's `waitUntil` settles, without rejecting, for a cache hit, the 503 and a body that breaks off, and after 10 s for one that stalls (P: a waiting new version takes over) |
| N-04.36 | M | After a slow opening on the iPhone: screenshot, and compare with §14.1. Also once after coming back from the background: no new row |

N-04.8 to N-04.11, F-04.U4 to U6 and P-09.S7 to S9 must pass unchanged.

### 14.8 For the security review, and taking it out

Points to check:

1. No path puts bytes into a cache whose hash is not that worker's own hash for that key, also with a query, a
   navigation to another path, or a newer server.
2. A redirected, partial, opaque or error reply is never stored. A request under `api/` passes through, but a
   navigation to `api/…` is routed as the shell: with `index.html` missing from the cache, its reply does reach
   `keepIfSame`, and the hash stops it.
3. An old worker can't create its cache again through a late repair.
4. The record holds only the fields of §14.2; nothing from an error object, a URL or the database gets in.
5. The record leaves the phone in no way: sync, export, server log. A screenshot is the parent's own act.
6. Stored text is parsed as untrusted (the Pages origin is shared) and reaches the page only as numbers and fixed
   words.
7. The `OPENING` reply gives three numbers, and only on the port of the page that asked.

A screenshot of the list shows when the parents used the app: it never goes into the public repo or an issue.

To take the record out: remove the three new files, their calls in `boot.ts` and `settings.ts`, the `OPENING` message,
and delete the key once at a start. The repair is separate and stays.
