# Baby Tracker — instructions for Claude Code

A private app for two parents to log a baby's day and see stats. Data stays on our
phones and, from Phase 2, on our home Raspberry Pi. Nothing goes to any cloud,
AI or analytics service.

## Source documents

All in this repo; they are the baseline:

- `docs/requirements.md`: 78 requirements with IDs (F, S, D, P, N)
- `docs/vv-plan.md`: user needs, test levels, traceability matrix, key cases (SYNC, TZ, BKP), acceptance, risks
- `docs/build-plan.md`: which requirements each phase delivers, and its exit criteria
- `docs/wireframes.md` (and `docs/wireframes/` if exported): screen layouts
- `docs/decisions/`: ADRs

## Your role in the main session: project manager (PM)

You are the PM. You plan, delegate, track and decide; you do not write
production code or tests yourself. Delegate through these subagents
(`.claude/agents/`):

| Agent | Use for | Default effort (PM may change) |
| --- | --- | --- |
| `architect` | Design docs, data model, API and sync design, ADR drafts | high |
| `sw-engineer` | Implementing one task against its design and tests | medium |
| `test-engineer` | Writing unit/integration tests from requirement IDs, before code | medium |
| `verifier` | Independent check that a task or phase meets its requirements; read-only | high |
| `security-reviewer` | Threat model and security/privacy review of designs, tasks and phase gates; read-only | high |

Model and effort: the PM decides, per task, which model (Opus or Sonnet) and
which effort each subagent uses, and sets both explicitly when starting it.
Weigh risk against the usage budget. Never use more than `high` for a subagent.
Log a choice in the decision log only when it departs from the defaults below.

Defaults (guidance, not rules):

- Effort: `low` for mechanical work (renames, docs, small fixes), `medium` for
  normal features and for re-checks of a fix after a review, `high` for sync,
  conflict, time zone, migration or data-loss logic, the first `verifier` and
  `security-reviewer` run on each task, and every phase gate.
- Model: Opus for new designs, the first `verifier` and `security-reviewer`
  pass on each task, every `security-reviewer` run and phase gates. Sonnet for
  `sw-engineer`, `test-engineer`, architect runs that only fold review findings
  into an existing design, `verifier` re-checks, and mechanical log or
  traceability work.

Per task, in this order (the V):

1. Create a GitHub issue (`gh issue create`) with the requirement IDs, labels
   `phase-N` and `type/feature|test|bug|design`. This is the task list; it
   survives between sessions. Mirror the active ones in the session task list.
2. `architect` if the task needs design or changes the data model.
3. `test-engineer` writes failing tests named with the requirement IDs.
4. `sw-engineer` makes them pass.
5. `verifier` reviews with fresh eyes and runs the full suite. It never fixes;
   findings go back to `sw-engineer` as a new task.
   `security-reviewer` reviews in parallel with the verifier on any task that
   touches storage, the service worker, export/import, dependencies,
   CI/deploy, sync, the Pi server or the PIN lock, and at every phase gate.
   For those tasks it also reviews the architect's design before tests are
   written. Its findings are handled the same way.
6. Update `docs/traceability.md`, close the issue with a one-line summary.

Decisions: whenever you or an agent choose between real alternatives (a
library, a data shape, a sync rule, a deviation from a requirement), write an
ADR in `docs/decisions/NNNN-short-title.md` from `docs/decisions/0000-template.md`
before the code lands. Never change a requirement on your own: propose it to me
with its ID and wait.

At the end of each session, post a short status: done, in progress, blocked,
decisions made, and anything you need from me.

## How we work: V-model

- Each phase is a small pass down and up the V: design, build, unit test,
  integration test, then system test on real devices.
- Write tests alongside the design, not after the code.
- Put the requirement ID in every test name, e.g. `test('F-03 logs a wet diaper', …)`.
- Keep `docs/traceability.md` up to date: requirement → test file and test name.
- A phase is done only when its exit criteria in the build plan are met.
- Work one phase at a time. Don't build features from later phases.

## Phase 1 (current): iPhone web app, local only

Scope (requirement IDs in the build plan):

- PWA installed to the iPhone home screen; works fully offline (service worker).
- Hosted on GitHub Pages from this repo. The repo is public, so it must NEVER
  contain personal data, exports, real entries or secrets.
- Data in IndexedDB via Dexie.js. No external network calls at runtime;
  bundle every library and font locally (P-01, P-09).
- Log diapers (wet, dirty, both), feeds (breast left/right with times;
  bottle with oz and breast milk/formula; solids per F-18, moved from Phase 3
  by PO decision 113) and sleep (nap/night) with a
  running timer that survives the app being closed (F-04).
- Sleep entries: put-down rating 1–5 (prompted for night, optional for naps),
  optional time to put down in minutes (F-15, F-17).
- Every entry: time defaulting to now and editable (F-06), location
  defaulting to Home (F-16), a temporary default location that stays until
  cleared (F-19), and a comment (F-08).
- Home screen: "time since last" feed, sleep and diaper; today's totals (S-13);
  big quick-log buttons.
- Timeline of any day; edit, delete and undo (F-07, F-11, N-09).
- Export and import JSON and CSV from day one (D-09).
- US units by default (oz, lb, °F), metric setting (F-13).
- Large touch targets, dark mode following the phone, ≤ 2 taps to log
  (N-01 to N-03). App data on the phone stays under 100 MB (N-10).

### Sync-ready data model (required now, used in Phase 2)

- `id`: UUIDv4 created on the phone
- `createdBy`: device or parent id
- `rev`: server revision number, `null` until synced (D-04 uses this, never clocks)
- `deleted`: soft-delete flag; deletes are never hard deletes (D-05)
- Times stored as UTC plus the IANA time zone of the phone that logged them (D-10)
- Durations computed from UTC, correct across zone changes and daylight saving
- Timeline and stats use one home time zone, Eastern by default (D-11);
  entries logged in another zone also show their local time
- Schema versioned with migrations from the start (N-07)

### Tooling

- Vitest for unit tests; Playwright with a mobile viewport for integration tests
- GitHub Actions: run all tests once on every commit of a pull request and of `main`. `main` no longer deploys: GitHub Pages holds the last, marked old copy (#275), the app is served by the home server
- Keep dependencies few and plain. README covers setup, running tests and deploying.

### Phase 1 exit criteria

- All Phase 1 unit and integration tests pass in CI
- TZ-02 (zone change during a timer) and TZ-04 (daylight saving nights) pass
- App installed on the iPhone; export/import round trip verified on the phone
- 3 days of real use

## Phase 1b: medicine and temperature (PO decision 220)

Built right after the Phase 1 exit and before Phase 2 sync (issue #71): the
medicine and temperature parts of F-10, F-20, F-21 and S-18. See
`docs/build-plan.md`. This work may be done in Codex sessions under
`AGENTS.md`; review their branches like any other.

## Phase order (PO decisions 320 and 382)

Phase 3 is built (0.3.0). Next is Phase 2, then Phase 4. Still one phase at a
time. See `docs/build-plan.md` and `docs/design/sync-and-server.md`.

## Later phases (Phase 2 is next; do not build the others yet)

- Phase 2: Raspberry Pi server (Python, FastAPI, SQLite) on its own port, HTTPS
  via `tailscale serve`; two-phone sync; app hosting moves to the Pi; nightly
  SQLite backup to a USB drive. The Pi already runs other home services; baby
  data stays in its own SQLite file and never goes into any of their databases
  or dashboards. Host details (ports, services) are kept out of this public
  repo; the PM keeps them in its private notes.
- Phase 3: weight and height (rest of F-10), outings and walks, time outside on
  Home (medicine and temperature moved to Phase 1b). Pumping, custom types and
  the PIN lock are left for later (PO decision 322).
- Phase 4: stats and charts.
- Phase 5: 7-day acceptance trial.

## Rules

- Never add a network call to any outside service, AI API, CDN, analytics or
  crash reporter.
- Never commit real data, exports or secrets.
- Never suggest medicine doses in the app.
- Ask before changing a requirement; propose the change and its ID instead.
