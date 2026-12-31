# Baby Tracker

A private, offline-first baby tracker that runs as a web app (PWA) on a phone. Data is stored only on the device (IndexedDB). There are no accounts, no analytics, no third-party requests and no CDNs; everything is bundled locally.

## Setup

Requires Node LTS.

```
npm ci
```

## Tests

- `npm test` runs the unit tests (Vitest).
- `npm run test:tz -- <Zone>` runs them under a given time zone, e.g. `npm run test:tz -- Asia/Kolkata`. A plain `TZ=... npm test` is silently ignored on some platforms (Windows Git Bash), and the dev machine's own zone can hide host-zone bugs, so CI runs UTC, Asia/Kolkata and Pacific/Kiritimati.
- `npm run test:e2e` runs the Playwright tests (iPhone 13 WebKit; the upgrade-in-another-tab and Android backup download tests also run in Android Chromium). First run `npx playwright install webkit chromium`.
- `npm run typecheck` runs the TypeScript check.
- `npm run sim` runs the sync cases and the simulation of two phones and the real server (about a minute); `npm run sim:long -- 15 4` runs new random histories for 15 minutes in 4 processes. Both need the server's Python packages (`server/.venv`, or `BT_SERVER_PYTHON`); without them `npm test` skips these tests. CI runs `npm run sim` in the job `sync`. A failure prints a seed: `BT_SIM_SEED=n npm run sim` shows its shortest history.

## Build

```
npm run build
npm run check:bundle
```

`check:bundle` fails if the built output references any external URL.

`npm run build:home` makes the build for the home server in `dist-home/`: the same commit plus the sync code (`vite.home.config.ts`, `src/home.ts`). Settings in that build has "Home server" for connecting a phone with a setup code; see `docs/design/sync-and-server.md`. `npm run check:bundle:home` checks it (at most 200 kB). `npm run test:home` runs two phones in a browser against the real server on 127.0.0.1; it needs the server's Python packages (`server/.venv`, or `BT_SERVER_PYTHON`). The Pages build has no sync code.

`npm run build:trial` makes the clearly marked test build in `dist-trial/`, for trying a change with made-up data only: the name "Baby TEST", another icon colour, a "TEST" line on every screen and backups named `TEST-…`. `npm run test:e2e:trial` runs its browser tests (not part of CI). CI never publishes `dist-trial/`. See ADR 0062.

`npm run build:home:trial` makes the home build with the same marks in `dist-home-trial/`: the app of a TEST copy of the home server ([server/README.md](server/README.md#a-test-copy-beside-the-real-one)).

## Installing and updating on the iPhone

- Open the site in Safari, tap Share, then "Add to Home Screen".
- After that the app works fully offline.
- A new version applies on the next cold start (close the app, open it again),
  or when you tap "Reload" in the "New version ready" banner.
- An update is never applied while an entry form is open, so nothing you are typing is lost.
- See `docs/decisions/0014-app-update-strategy.md`.

## Backups are personal data

The JSON and CSV backups hold every entry, every comment and place name, and the name set under Settings, "This phone's name"
(it is written into both files). Treat each backup file as personal data: keep it off this public repo, out of issues and
chat, and out of shared folders. Never commit a backup or an export.

## Deploy

Pushing to `main` runs CI and, if it passes, deploys `dist-old/` to GitHub Pages. One-time repo setting: Settings -> Pages -> Source: GitHub Actions.

Pages carries the old copy of the app: `npm run build:old` makes it in `dist-old/`, the release build of the same commit plus the line "Old copy · use the new app" at the top of every screen (`old/`, `vite.old.config.ts`). Storage, manifest, icons and backup file names are the release's, so an installed app updates in place and keeps its entries and export. `npm run test:e2e:old` runs its browser tests (not part of CI). The browser tests in CI run against `dist/`.

The browser tests run in four parallel jobs, so before merging, `test` and all four `e2e` checks must be green. If a run on `main` fails on a flaky test, use "Re-run failed jobs" within a day; after that the built files have expired and "Re-run all jobs" is needed.

The deploy job publishes only if its commit is still the head of `main`; otherwise it ends green, says so in the job summary and leaves the site as it is (GitHub may still list it as a deployment). So if the newest commit on `main` fails CI or skips it, older commits are not published either: fix `main` to deploy. Do not re-run runs of commits from before this check existed: a re-run uses that commit's workflow and would publish its old build.
