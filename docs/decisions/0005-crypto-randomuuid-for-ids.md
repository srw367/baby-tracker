# 0005. Generate entry ids with crypto.randomUUID()

- Date: 2026-12-09
- Status: accepted
- Requirements: D-03, D-04, P-01

## Context

Each entry needs a UUIDv4 created on the phone, offline, so two phones never
create the same id (D-03, SYNC-02).

## Options

1. `crypto.randomUUID()`: built into iOS Safari 15.4+, Chrome 92+ and Node 19+;
   RFC 4122 version 4 from a secure random source; needs a secure context
   (HTTPS or localhost), which we have (P-02). No dependency.
2. The `uuid` npm package: works on older browsers; one more dependency.
3. A home-made id from `Math.random()` or the time: collision risk; rejected.

## Decision

Option 1. Ids come through an injected `uuid()` function in the repository's
dependencies, so tests can supply deterministic ids.

## Consequences

- Minimum phone OS: iOS 15.4 / Chrome 92 (accepted by the product owner as the minimum, 2026-12-09).
- If an older device must be supported, swap the injected function for the
  `uuid` package; nothing else changes.
