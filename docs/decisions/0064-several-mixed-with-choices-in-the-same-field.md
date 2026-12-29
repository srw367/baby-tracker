# 0064. Several "Mixed with" choices are stored in the same field

- Date: 2026-12-28
- Status: proposed
- Requirements: F-18, F-07, D-04, D-09, N-07
- Issue: #226. Design: `docs/design/solids.md` §17. Would refine ADR 0024.

## Context

"Mixed with" on the solids form becomes Formula, Breast milk and Cereal, with several
allowed. Nothing and Other go. Today `mixedWith` holds one code or null, and stored
entries and backups contain `nothing` and `other`. Version 0.3.0 (storage version 4) is
on phones for the parents' trial. It accepts only the four old codes, and it drops
fields it doesn't know when it imports.

## Options

**A. Shape**

1. **Widen `mixedWith`**: null, one code, or a list of two or three codes. Stored
   entries stay valid as they are, and a single choice looks the same as before.
   Readers must handle a code and a list.
2. **A new field beside the old one.** The old field stays simple, but two fields can
   contradict each other, and a build that doesn't know the new one drops it silently.
3. **Convert every solids entry to a list.** One shape for readers. It rewrites real
   data for no gain to the parents, and Nothing and Other still need a place.

**B. Storage version**

1. **Version 5**, with a step that only stamps the version. A 0.3.0 phone refuses a
   newer backup with "made by a newer version", before reading any entry. Costs one
   more data upgrade on each phone.
2. **Stay at version 4.** No upgrade, but 0.3.0 would call the same backup damaged, and
   an old tab could open the data and fail on those entries. It breaks ADR 0010.

## Decision

A1 and B1. No stored solids value changes. One choice is always a plain code, and a list
always has two or three codes in a fixed order without duplicates, so equal choices are
always stored equally. Validation refuses any other form. `nothing` and `other` stay
valid on their own, never in a list, and the form no longer offers them for new entries.

## Consequences

- Old entries and backups of versions 1 to 4 stay readable, and imports find them
  unchanged.
- Code that reads `mixedWith` must handle a code and a list. Today that is validation,
  rebuild, the timeline text, the form and the CSV.
- The old codes can never be dropped from validation.
- "Not mixed" can no longer be recorded for new entries, so the foods list (S-17) can't
  tell plain food from "not recorded".
- Phase 2: the server uses the same rules and compares whole entries as before (D-04).
- Every phone goes through one more upgrade, with the usual conditions
  (data-model-and-storage.md §7.4.5).
