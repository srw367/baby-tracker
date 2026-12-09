# 0001. Host the Phase 1 app on GitHub Pages from a public repo

- Date: 2026-12-09
- Status: accepted
- Requirements: P-01, P-02, P-09

## Context

P-01 says all app files are served from the Raspberry Pi. The Pi isn't ready
until Phase 2, but we want the iPhone app in real use after Phase 1. An iOS
home-screen web app needs HTTPS to install and work offline. On GitHub Free,
Pages only publishes from public repositories.

## Options

1. GitHub Pages from a public repo: free, HTTPS, deploys from CI. Code is public.
2. Wait for the Pi: no deviation, but no real use until Phase 2.
3. Another static host: adds a third party.

## Decision

Option 1. Only the app's code is published; baby data stays on the phone in
IndexedDB and never reaches GitHub.

## Consequences

- Planned deviation from P-01 during Phase 1; Phase 2 moves hosting to the Pi.
- The repo must never contain personal data, exports, real entries or secrets.
