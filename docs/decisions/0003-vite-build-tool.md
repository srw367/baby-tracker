# 0003. Use Vite to build and serve the PWA

- Date: 2026-12-09
- Status: accepted
- Requirements: P-01, P-09, N-04, N-08

## Context

The app must bundle every library locally (no CDN, P-01/P-09), deploy as static
files to GitHub Pages under a sub-path in Phase 1 (ADR 0001) and to the Pi in
Phase 2, open fast offline (N-04) and stay simple to set up (N-08). Vitest is
the chosen unit test runner (CLAUDE.md).

## Options

1. No bundler: hand-written ES modules, a vendored copy of Dexie and an import
   map. No build dependency, but vendoring and cache-busting by hand, no
   TypeScript, no minification.
2. esbuild directly: small and fast; we would hand-write the dev server, HTML
   handling and asset hashing.
3. Vite: dev server, production bundling with hashed assets, native TypeScript,
   a `base` option for the GitHub Pages sub-path, and Vitest shares its config.
4. webpack or Parcel: more configuration or more dependencies for no gain here.

## Decision

Option 3. It is the plainest tool that gives a local bundle, TypeScript and a
config shared with Vitest. It is a dev dependency only and ships nothing at
runtime.

## Consequences

- `vite.config.ts` sets `base` to the Pages sub-path in Phase 1; Phase 2 sets it
  to `/` for the Pi. All assets come from the same origin.
- How the service worker is produced (hand-written or a plugin) is decided in
  the PWA shell task; prefer hand-written to keep dependencies few.
- CI inspection for P-01: the built `dist/` contains no URLs to other hosts.
