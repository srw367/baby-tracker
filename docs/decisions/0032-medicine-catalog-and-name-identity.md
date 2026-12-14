# 0032. Store custom medicine choices as per-name settings

- Date: 2026-12-14
- Status: proposed
- Requirements: F-10, F-21, D-07, D-09, N-07, P-09, P-10 (project rule in #71)

## Context

F-21 needs a persistent list including unused names and a consistent history lookup. Historical entries need readable names independent of catalog availability.

## Options

1. Derive the list from entry history. Uses no settings, but cannot restore an unused name or keep a choice independent of its entries.
2. Store the entire list in one setting. Simple to read, but the existing import conflict rule would discard one side's additions when two lists differ.
3. Store one setting per normalized name, and snapshot the display name on entries. Existing import adds distinct keys independently, with no new table.
4. Give each catalog item a UUID and explicit product/formulation fields. Allows independent names, renames and formulation identity, but needs extra UI and explicit duplicate handling across imports.

## Decision

Use built-in Tylenol and Motrin choices and one `medicineName:<identity>` setting per explicitly added custom name. Derive identity from the NFC-normalized name and locale-independent lowercasing. Snapshot the normalized display name in each entry and compute its history key identically. Adding a name is a separate settings write. The PO confirmed that custom names suffice to identify formulations for Phase 1b. “Tylenol infant 160 mg/5 mL” is a label whose strength text is never parsed.

## Consequences

- A backup carries unused choices. Different keys merge independently, and an entry remains readable if the choice is unavailable.
- Case and whitespace variants share history. Distinct formulations using the same name share that identity, so this proposal relies on the parent choosing distinct names for distinct formulations. Catalog renaming and removal are outside this add-only design.
