// Migration step 3 -> 4 (#156b, outings-and-growth.md 2.1, ADR 0051, ADR 0052): `growth` and `outing` are new entry kinds and
// `baby` a new setting key, so there is no old data to convert: the step only stamps schemaVersion 4.
import type { MigrationStep } from './index';

export const migrateV4: MigrationStep = (record) => ({ ...record, schemaVersion: 4 });
