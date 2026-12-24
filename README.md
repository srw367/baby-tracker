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
- `npm run test:e2e` runs the Playwright tests (iPhone 13 WebKit; the upgrade-in-another-tab tests also run in Android Chromium). First run `npx playwright install webkit chromium`.
- `npm run typecheck` runs the TypeScript check.

## Build

```
npm run build
npm run check:bundle
```

`check:bundle` fails if the built output references any external URL.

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

Pushing to `main` runs CI and, if it passes, deploys `dist/` to GitHub Pages. One-time repo setting: Settings -> Pages -> Source: GitHub Actions.

The browser tests run in four parallel jobs, so before merging, `test` and all four `e2e` checks must be green. If a run on `main` fails on a flaky test, use "Re-run failed jobs" within a day; after that the built files have expired and "Re-run all jobs" is needed.

The `e2e` jobs run inside Playwright's container image, pinned by digest, so they download no browsers or system packages. When `@playwright/test` changes version, change the `image:` line in `.github/workflows/ci.yml` (tag, digest and comment) in the same commit; a unit test fails until the tag matches. Get the digest with `docker buildx imagetools inspect mcr.microsoft.com/playwright:vX.Y.Z-resolute` (the top `Digest:` line). The image's Ubuntu release (`resolute`, 26.04) should follow what `ubuntu-latest` is.

The deploy job publishes only if its commit is still the head of `main`; otherwise it ends green, says so in the job summary and leaves the site as it is (GitHub may still list it as a deployment). So if the newest commit on `main` fails CI or skips it, older commits are not published either: fix `main` to deploy. Do not re-run runs of commits from before this check existed: a re-run uses that commit's workflow and would publish its old build.
