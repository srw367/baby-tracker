# Decision log

Every decision, big or small, in date order. Choices between real alternatives
also get a full ADR in `docs/decisions/`; this log is the index and holds the
smaller ones. "PO" is the product owner, "PM" the main Claude session.

| # | Date | Decision | By | Ref |
| --- | --- | --- | --- | --- |
| 1 | 2026-12-09 | Phase 1 split into 14 issues in build order; data model and storage first | PM | #1–#14, `docs/backlog/phase-1-issues.md` |
| 2 | 2026-12-09 | TypeScript (strict) with Vite | Architect, accepted by PO | ADR 0002, 0003 |
| 3 | 2026-12-09 | Unit tests: Vitest with fake-indexeddb and an injected IndexedDB factory | Architect, accepted by PO | ADR 0004 |
| 4 | 2026-12-09 | Ids from `crypto.randomUUID()`; minimum iOS 15.4 / Chrome 92 | Architect, accepted by PO | ADR 0005 |
| 5 | 2026-12-09 | Time zones via the built-in Intl API, no date library; spring-gap times move forward, repeated fall-back times take the earlier | Architect, accepted by PO | ADR 0006 |
| 6 | 2026-12-09 | Times stored as UTC ms + IANA zone per end; running timer = entry with no end; home-zone days computed on read | Architect, accepted by PO | ADR 0007 |
| 7 | 2026-12-09 | One `entries` table with `kind` + `details`; 24 h maximum interval | Architect, accepted by PO | ADR 0008 |
| 8 | 2026-12-09 | Unsynced changes tracked with a `dirty` flag + `localSeq` per record | Architect, accepted by PO | ADR 0009 |
| 9 | 2026-12-09 | One `SCHEMA_VERSION` shared by the database, records and exports; migrations are pure functions | Architect, accepted by PO | ADR 0010 |
| 10 | 2026-12-09 | A breast feed is one entry with a segment per side (not one entry per side) | PO | ADR 0011, design Q1 |
| 11 | 2026-12-09 | Bottle feed is a point in time, amount required, no timer | PO | design Q2 |
| 12 | 2026-12-09 | Sleep across midnight is split at home-zone midnight in daily totals | PO | design Q4 |
| 13 | 2026-12-09 | Architect defaults accepted for Q3, Q5–Q14 (e.g. units per phone, parent name asked once, undo not kept after closing, "time outside" hidden until Phase 3, a "both" diaper counts as wet and dirty) | PO | design §11 |
| 14 | 2026-12-09 | Segment zones are required when stored (optional only as input), because D-10 says every stored time carries its zone | Architect | design §11 |
| 15 | 2026-12-09 | TZ-02 and TZ-04 also tested at unit level (in addition to integration); no requirement change | Architect | design §10 |
| 16 | 2026-12-09 | Issue #1 includes minimal test tooling; CI, the Vite app build and Playwright stay in #3 | PM | #1, #3 |
| 17 | 2026-12-09 | Issue #1 test-engineer and sw-engineer run at high effort (time zones, migrations, soft deletes) | PM | CLAUDE.md effort rules |
| 18 | 2026-12-09 | Work happens on feature branches; nothing is committed until the PO asks | PM | branch `feat/1-data-model-storage` |
| 19 | 2026-12-09 | The PM tracks token use against the 5-hour limit and optimizes for it (see `docs/progress.md`) | PO | — |
| 20 | 2026-12-09 | Usage thresholds: normal under 75% of the 5-hour limit, wind down from 75–90%, stop at 90% | PO | `docs/progress.md` |
| 22 | 2026-12-09 | Accept dev dependency `@types/node` (needed for `tsc` on the tests) | PM | #1 |
| 23 | 2026-12-09 | Keep the storage-side tests for F-06 and F-07 in #1 (beyond the brief); they only test the data layer | PM | #1 |
| 24 | 2026-12-09 | Test-engineer's design-detail assumptions accepted as the spec for #1: `migrateRecord(record, table, fromVersion)` in `src/db/migrations/index.ts`; `v002.ts` file names; the repository trims comments and location names; Home can be renamed but not removed; no check that an entry's `placeId` exists; `stopTimer` takes `endZone` from the phone's zone at the write; a zero-length stop is allowed; returned entries carry no local-only fields | PM | test-engineer report, #1 |
| 25 | 2026-12-09 | Two wrong tests (uppercase-id case; a feed of exactly 24 h) go back to the test-engineer; the implementation is not bent to them | PM | #1 |
| 26 | 2026-12-09 | Sw-engineer's choices where the design was silent, accepted: rating typed `number` and checked 1–5 at runtime; not-found error named `RecordNotFoundError` to avoid a clash with Dexie; seeded Home and `homeZone` start dirty; `softDelete` and `restore` don't write if nothing changes; `restore` refuses a second running timer of the same kind; `validateEntry` rejects untrimmed names (the repository trims first); only `deviceZone`/`isValidZone` built in `time/zones.ts` (rest in #2) | PM | #1 |
| 27 | 2026-12-09 | [PO review] While the PO is away: keep working through issues in order, don't commit or push, and keep issues open until their work is committed | PM | PO message, ~13:35 UTC |
| 28 | 2026-12-09 | Verifier passed #1 with 8 Sev 3 findings; findings 1–7 become #15 (tests → test-engineer, code → sw-engineer, both at medium effort); finding 8 (Windows TZ) moves to #3 | PM | #15, #3 |
| 29 | 2026-12-09 | [PO review] #15 is re-verified together with #2's verifier run rather than in a separate high-effort run, to save budget | PM | #15 |
| 30 | 2026-12-09 | [PO review] `openDb` gets an injectable `storage` option so persistence (D-07) can be tested in Node | PM | #15 |
| 31 | 2026-12-09 | [PO review] If storage persistence is unavailable or fails, record `persisted = false` and open the database anyway; persistence never blocks the app | PM | #15, D-07 |
| 32 | 2026-12-09 | [PO review] Unknown keys in `details`/`location` are silently dropped (not rejected), keeping stored and synced data to the designed shape | PM | #15 |
| 33 | 2026-12-09 | [PO review] #2 skips a separate architect pass: design §3 already defines the time module signatures and worked TZ-02/TZ-04 examples | PM | #2 |
| 34 | 2026-12-09 | [PO review] #2 work stays on the same uncommitted branch as #1 (no commits allowed yet, so a separate branch would carry the same changes anyway) | PM | #2 |
| 35 | 2026-12-09 | [PO review] `npm run test:tz` (a Node wrapper that sets TZ) added in #2 so host-zone checks work on Windows; CI wiring stays in #3 | PM | #2, #3 |
| 36 | 2026-12-09 | [PO review] #2 API details: `listByDay(day, homeZone)` as in design §4.2/§6.2 (the caller passes the zone from settings); `weekday` uses the JS convention (Sunday = 0); `formatClock` puts a plain space before AM/PM; `splitByDay` of a zero-length interval returns `[]`; `zoneAbbrev` falls back to the GMT offset (e.g. "GMT+5:30") when a zone has no short name | PM | #2 |
| 37 | 2026-12-09 | #2 verified PASS; #15 re-verify FAIL (Sev 3 only) and goes round again on the same issue | Verifier, PM | #2, #15 |
| 38 | 2026-12-09 | [PO review] `openDb` waits at most 1 s (injectable `persistTimeoutMs`) for the storage-persistence answer, then records `persisted = false` and opens. This keeps decision 31's promise that persistence never blocks the app | PM | #15, D-07 |
| 39 | 2026-12-09 | [PO review] Build `overlapsDay` as designed (§3.2) and have listByDay use it, rather than changing the design to match the inlined code | PM | #15, design §3.2 |
| 40 | 2026-12-09 | #15 done: round 2 verify passed 7/8; the PM fixed the 8th (stale traceability rows). Optional nit left open: the domain scan misses `dexie/...` subpath imports | PM | #15 |
| 41 | 2026-12-09 | [PO review] Playwright browsers are not downloaded on this PC while the PO is away (a ~150 MB download needs approval); integration specs are written now and run in CI, which installs browsers itself | PM | #3 |
| 42 | 2026-12-09 | [PO review] #3 skips an architect pass (ADR 0001 and 0003 cover hosting and build); a P-09 bundle scan script (`scripts/check-bundle.mjs`) gates CI | PM | #3 |
| 43 | 2026-12-09 | #3 verified PASS (Sev 3 only); findings become #16. The PM fixed traceability: check-bundle rows set to passing, and P-02 (HTTPS) mapped to a manual iPhone system test, since the smoke test runs over http://localhost | Verifier, PM | #3, #16 |
| 44 | 2026-12-09 | [PO review] CI pins Node 26 (the version on this PC) instead of `lts/*`, and GitHub Actions move to their current major versions | PM | #16 |
| 45 | 2026-12-09 | [PO review] The bundle check treats any scheme-only string fragment (`"https://"`, `"wss://"`, …) as a leak, since the app never needs one; this catches hosts built from pieces | PM | #16, P-09 |
| 46 | 2026-12-09 | [PO review] CI builds once, scans that build, and deploys exactly the scanned artifact | PM | #16, P-09 |
| 47 | 2026-12-09 | [PO review] The deploy job drops `configure-pages`; Pages must be set once to "Source: GitHub Actions" (in the README). `.gitignore` Python-template patterns `lib/` and `*.manifest` anchored to the repo root so they don't hide app files | Sw-engineer, PM | #16 |
| 48 | 2026-12-09 | The stricter bundle check hasn't run against Dexie yet (nothing imports it in the bundle); #4 wires storage in and must re-run it | PM | #4, #16 |
| 49 | 2026-12-09 | [PO review] The #4 architect runs alongside the #16 verifier (it writes docs only, so there's no file conflict), to use the window well | PM | #4 |
| 50 | 2026-12-09 | [PO review] The bundle check gets an exact-match allow-list for documentation links inside library code (first: 2 links in Dexie's error messages), each with library and reason; the Playwright local-requests-only test stays the runtime guard for P-09 | PM | #4, #16, P-09 |
| 51 | 2026-12-09 | #16 done: re-verify passed all code and CI items; the PM fixed 8 stale traceability rows | Verifier, PM | #16 |
| 52 | 2026-12-09 | [PO review] ADRs 0012–0018 for #4 accepted provisionally: plain TypeScript and DOM UI with hash routing (no framework); hand-written service worker with a precache list generated at build time; updates applied only at cold start or an explicit "Reload" (never mid-form); local icons generated by a Node script; dark mode follows the phone with system fonts; boot skeleton then openDb with a 4 s watchdog; CSP meta tag blocking other origins | Architect, PM | #4, ADR 0012–0018 |
| 53 | 2026-12-09 | [PO review] `openDb` gets `awaitPersistence` (the shell passes false), so the first screen never waits on the persistence answer; refines decision 38 | PM | #4, D-07, N-04 |
| 54 | 2026-12-09 | [PO review] All GitHub Pages sites on an account share one origin (srw367.github.io) and could read this app's IndexedDB. Checked: no other repo has Pages and there is no user site. Proposed rule: enable Pages on no other repo in this account during Phase 1 | PM | #4, ADR 0013, P-09 |
| 55 | 2026-12-09 | [PO review] JS bundle budget 100 kB gzip, with a CI guard | PM | #4, N-04 |
| 56 | 2026-12-09 | Until the PO names the phone model, the N-04 and e2e tests use the Playwright iPhone 13 profile | PM | #4 |
| 57 | 2026-12-09 | The source scan allows `fetch(` only in `src/sw/worker.ts` (the service worker must fetch to serve the cache) | PM | #4, P-09 |
| 58 | 2026-12-09 | Test-engineer's #4 API assumptions accepted as the spec: `findExternalUrls(text, allowlist?)` defaulting to `scripts/bundle-allowlist.json`; `withWatchdog(promise, ms)` rejecting with `BootTimeoutError`; Dexie errors classified by `.name`; `buildHomeVm({now, zone, running})` returns `{quick, timers, dayKey}`; the update client uses `getRegistration`, `controllerchange` and `waiting.postMessage` | PM | #4 |
| 59 | 2026-12-09 | Known gap, carried to the #4 verifier: `awaitPersistence` (row 53) has no test yet (N-04.7) | PM | #4 |
| 60 | 2026-12-09 | [PO review] The hard-delete source scan is narrowed to `src/db` and `src/repo` (plus `indexedDB.deleteDatabase` everywhere), so the service worker can drop old caches with plain `caches.delete()`. The sw-engineer's bracket-notation workaround is rejected as gaming the test | PM | #4, D-05.4 |
| 61 | 2026-12-09 | Dark `--primary-bg` is #241709 (design said #2b1d10) to meet the luminance ceiling in the tests | Sw-engineer, PM | #4, N-02 |
| 62 | 2026-12-09 | Usage reached 75% at ~14:30 UTC: no new agents until the 17:40 UTC reset. #4's fixes and verifier run after that | PM | progress.md |
| 21 | 2026-12-09 | The last 10% of the 5-hour window is a wrap-up reserve: no agents, only saving status, logs, late reports and answers | PO | `docs/progress.md` |
| 63 | 2026-12-09 | PO approved commit, push and PR. Six commits grouped by issue (shared files in the #3 commit); PR #17 opened as a **draft** because #4 isn't verified and merging to `main` deploys | PO, PM | PR #17 |
| 64 | 2026-12-09 | `.gitignore` rule `build/` (Python template) anchored to `/build/`: it was hiding `tests/unit/build/` from git, so CI would have skipped the precache-manifest tests | PM | #3, #4 |
| 65 | 2026-12-09 | [PO review] `__APP_VERSION__` is defined from `package.json` but not shown on screen yet; it gets a home on the settings screen in a later issue | Sw-engineer, PM | #4 |
| 66 | 2026-12-09 | Verifier FAIL on #4 (2 Sev 2 test gaps, 7 Sev 3) → #18. [PO review] PM accepts all fixes, including turning off Vite's modulepreload polyfill (removes a same-origin `fetch(` from the page bundle) and having CI e2e serve the already-scanned `dist` instead of rebuilding | Verifier, PM | #18, P-09, decision 46 |
| 67 | 2026-12-09 | First CI run: everything passed except e2e N-04.9 (14/15). The failure was the browser's own offline `sw.js` update check counted as a failed request. [PO review] The test excludes only that URL; all precached and app requests must still succeed | PM | #18, N-04.9, PR #17 |
| 68 | 2026-12-09 | Re-verify of #4 FAIL (U4 doesn't wait for the reload; U4/U5 fail in CI because no update banner appears) → #19. [PO review] The hard-delete scan stays scoped to `src/db` and `src/repo` for now (Sev 3, deferred): the UI goes through the repo, and a broader rule can't tell a table `.delete` from a Set/Map one | Verifier, PM | #19, D-05.4 |
| 69 | 2026-12-09 | [PO review] The "no `fetch(` in the page bundle" rule moves into `check-bundle.mjs`, which scans the deployed `dist` in CI. The unit test skipped in CI because `npm test` runs before the build | PM | #19, P-09 |
| 70 | 2026-12-09 | Test-engineer for #19 at **high** effort: the update flow guards a running timer across app updates (data-loss risk) | PM | #19, F-04 |
| 71 | 2026-12-09 | PO approved installing Playwright WebKit locally (supersedes the CI-only choice in 47); e2e can now run on this PC | PO | #19 |
| 72 | 2026-12-09 | With WebKit local, U4/U5 still fail on a controlled page with a waiting worker: treated as an app bug in update detection, sent to the sw-engineer (high) | PM | #19, F-04 |
| 73 | 2026-12-09 | [PO review] Design note from the test-engineer: on the very first visit the page isn't controlled yet, so no update banner shows that session (N-04.11); the update applies on the next cold start. Accepted as designed | PM | #19, ADR 0014 |
| 74 | 2026-12-09 | **Corrects 72:** the app's update detection is correct (the sw-engineer created a real waiting worker and the banner showed). U4/U5 failed because the test helper's `sw.js` route never fires in WebKit and its async wait predicate was always truthy. The test-engineer fixes the helper | Sw-engineer, PM | #19, F-04 |
| 75 | 2026-12-09 | PO asked for a cyber security subagent. Added `.claude/agents/security-reviewer.md` (read-only, high): it reviews designs and tasks touching storage, the service worker, export/import, dependencies, CI/deploy, sync, the Pi server or the PIN lock, in parallel with the verifier, and every phase gate. CLAUDE.md agent table and V step 5 updated | PO, PM | CLAUDE.md |
| 76 | 2026-12-09 | PO's device is an **iPhone 15 on iOS 27.2.1**. It is the N-04 timing device and sets the launch-image size. The e2e profile moves from iPhone 13 to iPhone 15 after #19 lands (393×852 viewport) | PO, PM | #19, N-04, P-02 |
| 77 | 2026-12-09 | #4 re-verify **PASS** (17/17 e2e twice, no flakes). [PO review] e2e simulates an update with `sw.js?v=2` because WebKit ignores route overrides for the worker-script fetch. It exercises the app's real `updatefound` → `refresh()` path, but not same-URL byte detection or "no further update after apply". Those are covered by manual case F-04.M1 (two real deploys on the iPhone with a timer running). Design §F-04 allowed this fallback | Verifier, PM | #4, #19, F-04 |
| 78 | 2026-12-09 | Sev 3 follow-up: `check-bundle.mjs` scans only `dist/assets` for `fetch(`; widen it to all page JS in `dist` except `sw.js`. Goes in a small hardening issue with the security review's findings | PM | P-09 |
| 79 | 2026-12-09 | First security review: **pass**, no Sev 1, `npm audit` clean, no XSS sinks, no secrets in history. Sev 2: CI token permissions and the commit author address. Hardening → #20; importer and CSV-injection rules added to #12. Export patterns added to `.gitignore` | Security-reviewer, PM | #20, #12, D-09 |
| 80 | 2026-12-09 | No more commits until the PO decides how to replace the work address in the branch's commit authors (PR #17 is public) | PM | PR #17 |
| 81 | 2026-12-09 | PO adopted the Pages-origin rule: no other GitHub Pages sites on the srw367 account while the app is hosted there (until Phase 2 moves hosting to the Pi). No custom domain. Answers 54 | PO | ADR 0001, P-01 |
| 82 | 2026-12-09 | PO: **weeks start on Monday** for every week view, weekly total and stat (timeline, Phase 4 stats). The internal `weekday` field keeps JS numbering (Sunday = 0, decision 36); display and bucketing use Monday. No code yet; architect applies it in #11 and Phase 4 | PO | #11, S- |
| 83 | 2026-12-09 | PO defers the #4 app-shell design (ADRs 0012–0018) to the PM: no TypeScript/PWA background to judge it. ADRs marked accepted | PO, PM | #4 |
| 84 | 2026-12-09 | PO merge rule: **non-Python code merges without PO approval** when CI is green, all tests pass, the verifier passes and the security-reviewer passes. Python (Phase 2 Pi server) still goes to the PO for review | PO | CLAUDE.md |
| 85 | 2026-12-09 | Commits use the GitHub noreply address and the name `srw367` (repo-local git config, matching `main`). Branch history rewritten with identical code; the force-push is blocked by session permissions, so the PO runs it | PO, PM | PR #17 |
| 86 | 2026-12-09 | PO approved every remaining [PO review] decision on the return list (items 2–10: process, persistence, data shape, time details with Monday week start per 82, privacy checks, CI, the dark Save-button colour, the e2e update simulation). Decisions through 80 are confirmed | PO | progress.md |
| 87 | 2026-12-09 | Trusted Types (`require-trusted-types-for 'script'`) stays in the CSP only if every WebKit e2e test passes with it, and it is checked on the iPhone (manual case). If anything breaks, it's left out and the reason logged; plain-text-only DOM and `connect-src 'none'` remain the main controls. PO agreed | PO, PM | #20, P-09 |
