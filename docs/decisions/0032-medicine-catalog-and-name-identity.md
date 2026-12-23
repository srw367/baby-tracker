# 0032. Store named medicine products under stable UUIDs

- Date: 2026-12-14
- Status: accepted
- Requirements: F-10, F-21, D-07, D-09, N-07, P-09, P-10 (project rule in #71)

## Context

F-21 needs a persistent list including unused names and a consistent history lookup. Historical entries need readable names independent of catalog availability.

## Options

1. Derive the list from entry history. Uses no settings, but cannot restore an unused name or keep a choice independent of its entries.
2. Store the entire list in one setting. Simple to read, but the existing import conflict rule would discard one side's additions when two lists differ.
3. Store one setting per normalized name, and snapshot the display name on entries. Existing import adds distinct keys independently, with no new table.
4. Give each named formulation a UUID and keep the full label in one field. Supports stable product identity without asking the user to fill separate drug, strength and formulation fields. Requires explicit duplicate and import handling.

## Decision

Use built-in Tylenol and Motrin choices for manual logs and one `medicineProduct:<UUID>` setting per user-confirmed named formulation. Snapshot the normalized full label and UUID on the entry. Preserve the PO's single-name UI. “Tylenol infant 160 mg/5 mL” is an opaque label. Generic, missing, ambiguous and label-mismatched product identities cannot supply a dose prefill. Block local duplicate labels. An import retains distinct UUIDs and cannot bind history by a matching label.

Use a medicine-only, comparison-only key for preset reservation and collision detection. Apply compatibility normalization, remove default-ignorable and format characters and blank braille, collapse whitespace, lowercase without a locale, and normalize to NFC. Apply the same key to catalog additions, the combined catalog during import and current catalog eligibility during prefill and save. Reject locally added reserved or duplicate keys. Preserve imported labels and UUIDs, but suppress prefill for reserved, visually empty or colliding keys. Using only the display normalizer would leave distinctions such as a trailing zero-width joiner. Using the key as identity could bind different products to the same history, so history remains keyed by UUID.

## Consequences

- A backup carries unused choices and historical UUIDs. Restored entries stay readable even when catalog identity cannot be established. An imported dose is ineligible until explicitly reviewed on the current device, per ADR 0033.
- Two distinct product UUIDs with equivalent labels can arise after import. The app leaves their doses blank and the user can add a distinguishable label for future logging. Catalog renames, product merges and removals are outside this add-only design.
