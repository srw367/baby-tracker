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
       c. compile src/sw/worker.ts as IIFE with define __PRECACHE__ = { version, urls }
                                     → dist/sw.js
npm run check:bundle                 scans all of dist/ (sw.js included) [P-09]
```

CI keeps building once, scanning that build and deploying exactly it
(decision 46). `npm run typecheck` runs `tsc -p tsconfig.json` and
`tsc -p tsconfig.sw.json`.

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
  of the precached JS + CSS and fails above **125 kB gzip** (100 kB by decision 55, raised by decision 267). Dexie 4
  is roughly a third of that.

---

## 5. Service worker

### 5.1 Data shapes

```ts
// injected at build time (src/sw/worker.ts)
declare const __PRECACHE__: { version: string; urls: string[] };

// page → worker
type SwRequest  = { type: 'SKIP_WAITING' } | { type: 'GET_VERSION' };
// worker → page (reply on the MessageChannel port for GET_VERSION)
type SwResponse = { type: 'VERSION'; version: string };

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
| shell | cached `index.html` (`ignoreSearch`) | network for the same request; if that fails, a plain 503 "Offline and the app is not cached yet" |
| precached | cached entry for `key` | network for the same request (same origin, by rule 2) |
| passthrough | not intercepted | browser default |

Rules:

- Never answer a navigation with a redirected response (Safari rejects it).
  If the cached `index.html` response has `redirected === true`, re-wrap its
  body in a new `Response` before returning it.
- No runtime caching: the cache holds exactly the precache list.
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
       Dexie upgrade/migrations [N-07]; seeding; persistence continues in background [D-07]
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
```

### 9.2 Budget (iPhone, installed, offline; the requirement is 2.0 s) [N-04]

| Step | Target |
| --- | --- |
| Worker start + `index.html` + CSS/JS from cache, first paint | ≤ 400 ms |
| Parse and run JS (≤ 125 kB gzip budget, §4.3) | ≤ 150 ms |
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

### 9.4 Boot errors

```ts
// src/ui/boot-error.ts (pure)
type BootErrorKind =
  | 'no-indexeddb'     // indexedDB missing, or Dexie MissingAPIError
  | 'no-crypto-uuid'   // iOS < 15.4 (ADR 0005)
  | 'db-too-new'       // Dexie VersionError: data from a newer app version
  | 'db-timeout'       // watchdog: open did not settle in 4 s
  | 'db-blocked'       // another window holds an old version open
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
| N-04.7 | V | `openDb({ awaitPersistence: false })` resolves before a `persist()` that never settles, and `deviceMeta.persisted` is written once it settles (fake storage, fake-indexeddb) |
| N-04.8 | P | After one online visit the worker controls the page; set the context offline; reload → `#app[data-state="ready"]` and the three quick-log buttons are visible |
| N-04.9 | P | Offline reload: every URL in the precache list is in the `baby-tracker-shell-<version>` cache, and no request fails |
| N-04.10 | P | `performance.mark('bt:usable')` is ≤ 1,000 ms after navigation start, online and offline (CI regression guard, 3 runs each) |
| N-04.11 | P | First visit: the worker's first activation does not reload the page (`controllerchange` without a prior controller) |
| N-04.12 | P | With IndexedDB unavailable (init script deletes `indexedDB`) the error screen shows kind `no-indexeddb` and a "Try again" button; no data, no stack trace |
| N-04.13 | — | `check-bundle` fails when precached JS + CSS exceed 125 kB gzip (script unit test, like the existing check-bundle tests) |
| N-04.14 | M | Cold open on the iPhone < 2 s, online and offline, 5 runs each (vv-plan N-04) |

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
- Q4. A 125 kB gzip size budget (decisions 55, 267) for JS + CSS in Phase 1 (§4.3). Acceptable?
