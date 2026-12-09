# 0021. A typed place becomes a saved place, matched by a normalised, case-insensitive key

- Date: 2026-12-09
- Status: accepted by the PM on 2026-12-09, pending PO review (decision 92)
- Requirements: F-16, F-19, D-05, S-16 (later)

## Context

F-16: every entry has a location, defaulting to Home, changed with one tap from
saved places or typed. The data model (§2.2, §2.5) already allows both a saved
place (`placeId` = a place id) and a typed one (`placeId: null`), and stores a
name snapshot on each entry. S-16 (Phase 4) compares sleep by location and
groups by `placeId`. Parents will type the same place with different
capitalisation or spacing ("grandma's", "Grandma's "). Removed places are
tombstones (D-05).

## Options

1. Typed names stay one-off (`placeId: null`); places are only added in
   Settings. Simple, but the same place typed twice is never offered as a chip,
   and S-16 must group by free text.
2. A typed name becomes a saved place on save, with no duplicate check. Chips
   appear, but "Park" and "park" become two places and split S-16.
3. A typed name becomes a saved place on save, through
   `findOrAddPlace(name)`: the name is normalised (NFC; control, line-break,
   bidi and zero-width/format characters removed except U+200D; spaces
   collapsed; trimmed; at least one visible character) and compared by a key
   (NFKC + lower case). A match returns the existing place with no write;
   otherwise a new place is added. `addPlace` and `renamePlace` reject a
   duplicate. The key is computed, never stored.
4. Option 3, but typing the name of a removed place revives it. Keeps one id
   per name, but reviving a tombstone runs against D-05 / SYNC-04 ("a deleted
   record never reappears") once Phase 2 syncs places.

## Decision

Option 3. The stored name keeps the casing first typed; a match uses the
existing place and its casing. A name that matches only a removed place makes
a new place with a new id; the tombstone stays final. The place is created
when the entry is saved, not when the name is typed, so a cancelled form adds
nothing. `placeId: null` remains valid in storage (old data, imports) but the
Phase 1 UI does not create it.

After the security review (2026-12-09): `validatePlace` and `validateEntry`
require a normalised name in both user and import mode; place records that
fail `validatePlace` are skipped by every reader; when several usable places
share a key, the winner is `home`, then the oldest `createdAt`, then the
smallest id.

## Consequences

- No schema change: the places table is tiny, so the key is checked by a scan
  inside the write transaction (SCHEMA_VERSION stays 1).
- S-16 can group by `placeId`; Phase 4 may also fold places that share a key
  (for example a removed and a re-added "Park").
- Two phones offline can each create "Park" in Phase 2; the sync design decides
  whether to merge them (design Q6).
- Place names cannot carry line breaks or bidi overrides, which also keeps CSV
  export cells on one line (#12).
- If the PO prefers one-off typed names (design Q4), only the resolver in the
  form changes; the repository functions stay.
