# 0006. Use the built-in Intl API for time zones, no date library

- Date: 2026-12-09
- Status: accepted
- Requirements: D-10, D-11, P-01, N-08, N-10

## Context

We need: the phone's IANA zone; the UTC offset of any zone at any instant; the
home-zone calendar day of an instant; the UTC bounds of a home-zone day across
daylight saving; converting a typed local time to UTC (with DST gaps and
overlaps); and formatting a time in a given zone. Everything must be bundled
locally, with few dependencies.

## Options

1. `Intl` only (`DateTimeFormat` with `timeZone`, `formatToParts`,
   `resolvedOptions().timeZone`): zero dependencies; uses the time-zone database
   of the phone (kept current by iOS/Android updates) and of Node's built-in
   ICU in tests. We write about 100 lines of zone math ourselves (offset lookup,
   local-to-UTC with disambiguation, day bounds).
2. Luxon: complete and well tested, about 70 KB; built on Intl anyway.
3. date-fns + date-fns-tz: tree-shakable; two packages; also built on Intl.
4. Temporal (native or polyfill): the right future API, but not available in
   iOS Safari; the polyfill is large.

## Decision

Option 1, behind a small module boundary (`src/time/zones.ts`,
`src/time/days.ts`). The surface we need is small, zone data comes from the
phone, and TZ-02, TZ-04 and the DST gap/overlap and day-contiguity unit tests
pin the behavior. Local-to-UTC follows Temporal's "compatible" disambiguation,
so a later switch to Temporal (or a library) changes no results.

## Consequences

- Cache `Intl.DateTimeFormat` instances per zone (they are slow to build); this
  matters for S-08 in Phase 4.
- No code may use the host's implicit local time (`getHours()`, `setHours()`,
  `toLocaleString()` without `timeZone`, `new Date(y, m, d)`). CI runs the unit
  suite under two host zones to catch it.
- Revisit when Temporal ships in iOS Safari; the module boundary keeps the swap
  local. If our zone math ever needs more than the listed functions, switch to
  date-fns-tz behind the same boundary rather than growing it.
