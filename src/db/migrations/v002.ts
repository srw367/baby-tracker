// Migration step 1 -> 2 (#33, solids.md 10, ADR 0024). Solids are a new entry kind, so no record changes shape: the step only
// stamps schemaVersion 2 and leaves every other field as it was (updatedAt, dirty, localSeq, unknown keys, tombstones).
import type { MigrationStep } from './index';

export const migrateV2: MigrationStep = (record) => ({ ...record, schemaVersion: 2 });
