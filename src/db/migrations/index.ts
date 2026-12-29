// Migration chain runner (design 7, ADR 0010, decision-log row 24).
// Each step N -> N+1 is a pure function in vNNN.ts (v002.ts, v003.ts, ...).
// Dexie's upgrade() and the importer both run records through migrateRecord.
import { SCHEMA_VERSION } from '../../domain/schema-version';
import { migrateV2 } from './v002';
import { migrateV3 } from './v003';
import { migrateV4 } from './v004';

export type MigrationTable = 'entries' | 'places' | 'sharedSettings';

/** A pure step: returns the record in the shape of the next version. Must not mutate its input. */
export type MigrationStep = (record: Record<string, unknown>, table: MigrationTable) => Record<string, unknown>;

/**
 * Steps keyed by the version they produce: steps[2] migrates v1 to v2 (solids, #33).
 * A new version adds its vNNN.ts import and its entry here.
 */
const steps: Record<number, MigrationStep> = { 2: migrateV2, 3: migrateV3, 4: migrateV4 };

/**
 * Imports run to SCHEMA_VERSION. Dexie upgrades target their declared version
 * so a database moving across several versions applies each step only once.
 */
export function migrateRecord(record: unknown, table: MigrationTable, fromVersion: number, toVersion = SCHEMA_VERSION): unknown {
  if (!Number.isInteger(fromVersion) || fromVersion < 1) {
    throw new Error(`Cannot migrate a record from schema version ${String(fromVersion)}`);
  }
  if (!Number.isInteger(toVersion) || toVersion > SCHEMA_VERSION || fromVersion > toVersion) {
    throw new Error('Invalid migration target version');
  }
  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    throw new Error('Cannot migrate a record that is not an object');
  }
  let current = structuredClone(record) as Record<string, unknown>;
  for (let v = fromVersion + 1; v <= toVersion; v += 1) {
    const step = steps[v];
    if (!step) throw new Error(`Missing migration step to schema version ${v}`);
    current = step(current, table);
  }
  current.schemaVersion = toVersion;
  return current;
}
