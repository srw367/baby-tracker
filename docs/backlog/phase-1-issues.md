# Phase 1 backlog (issue drafts)

Created on GitHub on 2026-12-09 as srw367/baby-tracker#1 to #14, with the same
numbers as below. GitHub Issues is now the source of truth; this file is only a
record of the original plan. Since then, #7 changed: a breast feed is one entry
with a segment per side (see the design doc).

Labels: `phase-1`, and one of `type/feature`, `type/test`, `type/bug`, `type/design`.

Every Phase 1 requirement from `docs/build-plan.md` is covered by at least one
issue below. Order is the planned build order.

| # | Title | Requirements | Labels | Depends on |
| --- | --- | --- | --- | --- |
| 1 | Sync-ready data model and local storage layer | D-01, D-03, D-05 (shape), D-07, D-10, F-09 (createdBy), N-07 | type/design, type/feature | — |
| 2 | Time zone and duration rules (home zone, DST, zone change) | D-10, D-11, TZ-02, TZ-04 | type/feature | 1 |
| 3 | Tooling, CI and GitHub Pages deploy | P-02, P-09, N-08 (README) | type/feature | 1 |
| 4 | PWA shell: offline service worker, manifest, dark mode, fast open | N-02, N-04, P-01 (Phase 1 deviation, ADR 0001), P-09 | type/feature | 3 |
| 5 | Locations: Home default, saved places, temporary default location | F-16, F-19 | type/feature | 1 |
| 6 | Log a diaper (≤ 2 taps, time defaults to now, comment) | F-03, F-06, F-08, N-01, N-03 | type/feature | 1, 4, 5 |
| 7 | Log a feed: breast L/R with times, bottle oz + milk/formula | F-01 (no solids), F-04, F-06, F-08 | type/feature | 1, 2, 4, 5 |
| 8 | Log sleep with running timer, put-down rating, time to put down | F-02, F-04, F-15, F-17, TZ-02 | type/feature | 1, 2, 4, 5 |
| 9 | Units: US default, metric setting, conversions | F-13 | type/feature | 1 |
| 10 | Home screen: time since last feed/sleep/diaper, today totals | F-05, S-13 | type/feature | 2, 6, 7, 8 |
| 11 | Timeline of any day; edit, delete, undo; who logged it | F-07, F-09, F-11, N-09, D-11 | type/feature | 2, 6, 7, 8 |
| 12 | Export and import JSON and CSV | D-09, N-07 | type/feature | 1 |
| 13 | Storage budget: 2 years of synthetic data under 100 MB | N-10 | type/test | 12 |
| 14 | Phase 1 gate: CI green, TZ-02/TZ-04, install on iPhone, export round trip, 3 days real use | all Phase 1 | type/test | all |

## Issue bodies

### 1. Sync-ready data model and local storage layer
Design and build the Dexie (IndexedDB) store and repository API every screen
uses. Fields on every entry: UUIDv4 `id`, `createdBy`, `createdAt`,
`updatedAt`, `rev` (null until synced), `deleted` (soft delete), location,
comment; times in UTC plus IANA zone. Versioned schema with a migration path.
**Done when:** design doc in `docs/design/`, ADRs for real choices, unit tests
named with requirement IDs pass, verifier passes.

### 2. Time zone and duration rules
Day bucketing in the home zone (Eastern default), local time shown for entries
logged in another zone, durations from UTC. **Done when:** TZ-02 and TZ-04 pass
as unit tests.

### 3. Tooling, CI and GitHub Pages deploy
Vite build, Vitest, Playwright (mobile viewport), GitHub Actions running all
tests on every push, Pages deploy from `main`, README (setup, tests, deploy).
A CI check fails the build if any external URL appears in the bundle (P-09).

### 4. PWA shell
Manifest, service worker caching every asset, installable on iOS home screen,
dark mode follows the phone, opens < 2 s offline. All fonts and libraries
bundled locally.

### 5. Locations
Every new entry defaults to Home; one tap picks a saved place or type one;
temporary default location with a home-screen banner, persists until cleared
(including across midnight).

### 6–8. Logging screens
Big quick-log buttons (≥ 60 px), ≤ 2 taps from app open, time defaults to now
with one-tap change to a past time, optional comment. Timers survive app close
(F-04). Night sleep prompts the 1–5 put-down rating; naps optional.

### 9. Units
oz/lb/°F by default; metric setting; conversions correct to 2 decimals (F-13).
Stored values stay in one canonical unit.

### 10. Home screen
"Time since last" feed, sleep and diaper; today's cards (sleep, feeds, oz,
diapers) update at once after a log.

### 11. Timeline
Browse today and any past day in the home zone; edit and soft-delete any entry;
undo last create/edit/delete; shows who logged each entry.

### 12. Export and import
Export all data (including tombstones) to JSON and CSV; import a JSON export;
round trip leaves data identical. Exports carry `schemaVersion`. Never commit
an export to the repo.

### 13. Storage budget
Seed ~15,000 synthetic events; storage estimate stays < 100 MB.

### 14. Phase 1 gate
Exit criteria from `docs/build-plan.md`; manual items done on the iPhone.
