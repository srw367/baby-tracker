# Baby Tracker: instructions for coding agents

These instructions are for coding agents other than Claude Code (Codex and
others). Claude Code uses `CLAUDE.md` instead, which runs the same process
through a PM session and subagents. The two files must agree on scope, data
model and rules; if you change one, flag it so the other is updated.

A private app for two parents to log a baby's day and see stats. Data stays on our
phones and, from Phase 2, on our home Raspberry Pi. Nothing goes to any cloud,
AI or analytics service.

"PO" below means the product owner (the human). "PM" means the agent session
that plans and tracks the work.

## Source documents

All in this repo; they are the baseline:

- `docs/requirements.md`: 69 requirements with IDs (F, S, D, P, N)
- `docs/vv-plan.md`: user needs, test levels, traceability matrix, key cases (SYNC, TZ, BKP), acceptance, risks
- `docs/build-plan.md`: which requirements each phase delivers, and its exit criteria
- `docs/wireframes.md` (and `docs/wireframes/` if exported): screen layouts
- `docs/design/`: design docs per area
- `docs/decisions/`: ADRs; `docs/decision-log.md` indexes every decision
- `docs/traceability.md`: requirement → test file and test name
- `docs/progress.md`: running status

Read the requirements and design doc for your task before changing code.

## Commands

```
npm ci                         # setup (Node LTS)
npm test                       # unit tests (Vitest)
npm run test:tz -- <Zone>      # unit tests under a time zone, e.g. Asia/Kolkata
npm run test:e2e               # Playwright, iPhone 13 WebKit (first: npx playwright install webkit chromium)
npm run typecheck              # TypeScript, app and service worker
npm run build                  # app + service worker
npm run check:bundle           # fails if the build references any external URL
```

Use `npm run test:tz`, not `TZ=... npm test`: the latter is silently ignored on
Windows. CI runs the unit tests under UTC, Asia/Kolkata and Pacific/Kiritimati.

## How we work: V-model

- Each phase is a small pass down and up the V: design, build, unit test,
  integration test, then system test on real devices.
- Write tests alongside the design, not after the code. Tests come first and
  fail until the feature exists.
- Put the requirement ID in every test name, e.g. `test('F-03 logs a wet diaper', …)`.
- Keep `docs/traceability.md` up to date: requirement → test file and test name.
- A phase is done only when its exit criteria in the build plan are met.
- Work one phase at a time. Don't build features from later phases.

### Task flow

GitHub Issues are the task list. Each task goes down and up the V in this order:

1. **Issue**: `gh issue create` with the requirement IDs and labels `phase-N`
   and `type/feature|test|bug|design`.
2. **Design** (if the task needs design or changes the data model): update
   `docs/design/`, trace each element to requirement IDs, draft an ADR for any
   real choice.
3. **Tests**: write failing tests from the requirements (not from the
   implementation), named with the requirement or case ID.
4. **Implement**: make the tests pass.
5. **Verify**: an independent review with fresh eyes runs the full suite and
   checks every requirement in scope has a test that would fail if it broke.
   A **security review** runs alongside on any task that touches storage, the
   service worker, export/import, dependencies, CI/deploy, sync, the Pi server
   or the PIN lock, and at every phase gate; for those tasks it also reviews
   the design before tests are written. Reviewers never fix; findings go back
   to implementation as a new task.
6. **Close**: update `docs/traceability.md`, close the issue with a one-line summary.

### Roles

Each step above is a role. An agent works in one role at a time and stays
inside it. The full role briefs are in `.claude/agents/*.md` (plain Markdown,
readable by any agent; ignore the front matter, and where a brief says
"CLAUDE.md" or "PM", read "AGENTS.md" and "the PO"). In short:

| Role | Does | Never |
| --- | --- | --- |
| architect | Designs in `docs/design/`, drafts ADRs | Writes production code or tests |
| test-engineer | Writes failing tests from requirement IDs; updates traceability | Writes tests from the implementation |
| sw-engineer | Implements one task until its tests pass; runs the full suite | Weakens, skips or deletes a test (if a test looks wrong, stop and report) |
| verifier | Independent check against requirements and exit criteria | Edits files |
| security-reviewer | Threat model and security/privacy review | Edits files, or contacts any host but localhost |

Independence matters: the verifier and security reviewer must not be the same
session that wrote the code or tests under review. If you are asked to work
without a role named, ask which one, or default to sw-engineer on an existing
issue that already has tests.

Reviewer verdicts are pass / fail plus a numbered list of findings, each with
requirement ID, file and line, and severity (Sev 1 data loss or wrong data,
Sev 2 a Must fails, Sev 3 other).

### Decisions

- Whenever you choose between real alternatives (a library, a data shape, a
  sync rule, a deviation from a requirement), write an ADR in
  `docs/decisions/NNNN-short-title.md` from `docs/decisions/0000-template.md`
  before the code lands, and add a row to `docs/decision-log.md`.
- Several agents may add log rows in parallel branches: take the next number
  after the highest one on `main` and in open PRs, and say so in the PR.
- Never change a requirement on your own: propose the change to the PO with
  its ID and wait.

### Git

- Work on a feature branch named for the issue (e.g. `feat/71-medicine`,
  `fix/64-sleep-end-edit`). Never push to `main` or `develop`, and never
  force-push.
- Commit and open PRs when the PO asks. Merging is the PO's call, after CI,
  the verifier and (where required) the security review pass.

At the end of a session, post a short status: done, in progress, blocked,
decisions made, and anything you need from the PO.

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

- TypeScript (strict) with Vite.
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
`docs/build-plan.md`.

## Later phases (do not build yet)

- Phase 2: Raspberry Pi server (Python, FastAPI, SQLite) on its own port, HTTPS
  via `tailscale serve`; two-phone sync; app hosting moves to the Pi; nightly
  SQLite backup to a USB drive. The Pi already runs other home services; baby
  data stays in its own SQLite file and never goes into any of their databases
  or dashboards. Host details (ports, services, addresses, passwords) are kept
  out of this public repo.
- Phase 3: pumping, the rest of F-10 (weight, height), outings, growth,
  custom types, settings, PIN lock.
- Phase 4: stats and charts.
- Phase 5: 7-day acceptance trial.

## Rules

- Never add a network call to any outside service, AI API, CDN, analytics or
  crash reporter.
- Never commit real data, exports, secrets or Pi host details.
- Never put user text (comments, locations) into the DOM as HTML.
- Never suggest medicine doses in the app.
- Ask before changing a requirement; propose the change and its ID instead.
