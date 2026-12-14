import type { MigrationStep } from './index';

// Phase 1b adds entry variants. Existing rows retain their data and bookkeeping.
export const migrateV3: MigrationStep = (record) => ({ ...record, schemaVersion: 3 });
