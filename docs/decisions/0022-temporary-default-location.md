# 0022. Temporary default location: one shared setting, name resolved at read time, guarded removal

- Date: 2026-12-09
- Status: accepted by the PM on 2026-12-09, pending PO review (decision 92)
- Requirements: F-19, F-16, D-05, N-07

## Context

F-19: a temporary default location (e.g. a grandparent's house) applies to all
new entries until it is cleared, then reverts to Home; it shows as a banner on
the home screen and (Phase 2) syncs to both phones. The data model already
stores it as the shared setting `tempLocation: LocationRef | null` with no
expiry, so it survives restarts and midnight (tests F-19.1–F-19.3). Open
points: what happens when the place is renamed or removed, how it is set and
cleared, and where the banner shows.

## Options

Name and removal:

1. Keep the stored snapshot only. A renamed place keeps giving new entries the
   old name until the default is set again.
2. Resolve the name at read time: when `placeId` points to an existing,
   non-removed place, use its current name; otherwise use the snapshot. For
   removal: (a) removing the place also clears the default in the same write,
   or (b) removing it is refused until the default is cleared.

Clearing:

3. One tap on the banner's Clear, no confirmation.
4. Clear asks for a second tap.
5. One tap, then a short "Undo" toast that sets the previous value back.

## Decision

Option 2 with (b), and option 5.

- `getTempLocation`, `getDefaultLocation` and the entry repository's default
  share one resolver (`src/repo/locations.ts`); renames show at once in the
  banner and in new entries.
- The stored value is validated on every read with the `cleanLocation` rules
  (security review, 2026-12-09): anything that is not a valid `LocationRef`
  with a normalised name reads as `null`, meaning Home. Reading never throws.
- `removePlace` of the current temporary default throws `ConflictError`; the
  Settings row says "Clear the default first". A silent side effect on a
  setting both phones share is avoided; if another phone removes it in
  Phase 2, the snapshot still works.
- Set from any entry form ("Use for all new entries until I clear it") or from
  Settings; cleared from the Home banner, Settings, or by choosing Home with
  that box. Home is never stored as the temporary default (`null` means Home).
- The banner sits in the shell's banner slot on the Home route only; Settings
  shows the same status in its Location section.

## Consequences

- No schema change and no migration (N-07): only repository read logic and one
  guard change.
- Existing repository tests still pass (their temp place id is not in the
  places table, so the snapshot is returned).
- The settings Undo is separate from the entry undo slot of N-09 (#11).
- If the PO prefers removal to clear the default (design Q5), only the guard in
  `removePlace` changes.
