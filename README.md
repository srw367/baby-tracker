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
- `npm run test:e2e` runs the Playwright smoke tests (iPhone 13 WebKit). First run `npx playwright install webkit`.
- `npm run typecheck` runs the TypeScript check.

## Build

```
npm run build
npm run check:bundle
```

`check:bundle` fails if the built output references any external URL.

## Deploy

Pushing to `main` runs CI and, if it passes, deploys `dist/` to GitHub Pages. One-time repo setting: Settings -> Pages -> Source: GitHub Actions.
