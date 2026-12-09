# 0002. Write the client in TypeScript (strict), type-checked in CI

- Date: 2026-12-09
- Status: accepted
- Requirements: N-07, N-08, D-03, D-04, D-10

## Context

The client holds the sync-ready data model (one entry table, a `kind`
discriminator, per-kind `details`), the time-zone code and the migrations.
Mistakes there are Sev 1 (wrong or lost data). The requirements' stack table
says "HTML/JS (Svelte or plain JS)": that choice is about the UI framework, not
about types. We want few, plain dependencies (N-08). Whatever we pick, the
browser needs a bundler anyway to ship Dexie locally (P-01, see ADR 0003).

## Options

1. Plain JavaScript (ES modules), no type checking: zero extra tooling; no help
   keeping entry shapes, migrations and the Phase 2 sync payloads consistent.
2. Plain JavaScript + JSDoc types + `// @ts-check`, checked by `tsc --noEmit`:
   runs unbuilt; needs the same `typescript` dev dependency as option 3;
   discriminated unions and exhaustive `switch` checks are verbose and easy to
   get wrong in JSDoc.
3. TypeScript (`strict: true`), transpiled by Vite/esbuild, checked by
   `tsc --noEmit` in CI: one dev dependency (`typescript`), zero runtime cost;
   discriminated unions on `kind`/`method` with `never` exhaustiveness checks;
   Vitest runs `.ts` files directly.

## Decision

Option 3. The type system is the cheapest guard on the entry shapes and on
"every kind is handled" in validation, summaries, export and migrations. It
adds no runtime dependency and no extra build step (Vite already transpiles).
The shipped output is plain JavaScript, so the requirement's "HTML/JS" client
still holds.

## Consequences

- `npm run typecheck` (`tsc --noEmit`) runs in CI next to the tests; a type
  error fails the build.
- Domain types live in one file (`src/domain/types.ts`) and are the single
  source for entry shapes; the Phase 2 FastAPI models mirror them.
- The UI framework (Svelte or none) is still open and is decided in the UI
  shell design task. Both work with TypeScript and Vite.
