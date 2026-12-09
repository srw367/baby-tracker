// Migration chain runner (design 7, ADR 0010, decision-log row 24).
// Each step N -> N+1 is a pure function in vNNN.ts (v002.ts, v003.ts, ...).
// Dexie's upgrade() and the importer both run records through migrateRecord.
import { SCHEMA_VERSION } from '../schema';

export type MigrationTable = 'entries' | 'places' | 'sharedSettings';

/** A pure step: returns the record in the shape of the next version. Must not mutate its input. */
export type MigrationStep = (record: Record<string, unknown>, table: MigrationTable) => Record<string, unknown>;

/**
 * Steps keyed by the version they produce: steps[2] migrates v1 to v2.
 * Version 1 is the first release, so there are none yet. When v2 ships, add
 * the import of migrateV2 from './v002' and the entry 2: migrateV2 here.
 */
const steps: Record<number, MigrationStep> = {};

/**
 * Runs every step from `fromVersion` up to SCHEMA_VERSION and stamps the result
 * with SCHEMA_VERSION. Refuses versions below 1 and above the app's.
 */
export function migrateRecord(record: unknown, table: MigrationTable, fromVersion: number): unknown {
  if (!Number.isInteger(fromVersion) || fromVersion < 1) {
    throw new Error(`Cannot migrate a record from schema version ${String(fromVersion)}`);
  }
  if (fromVersion > SCHEMA_VERSION) {
    throw new Error(`Record schema version ${fromVersion} is newer than this app (${SCHEMA_VERSION})`);
  }
  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    throw new Error('Cannot migrate a record that is not an object');
  }
  let current = structuredClone(record) as Record<string, unknown>;
  for (let v = fromVersion + 1; v <= SCHEMA_VERSION; v += 1) {
    const step = steps[v];
    if (!step) throw new Error(`Missing migration step to schema version ${v}`);
    current = step(current, table);
  }
  current.schemaVersion = SCHEMA_VERSION;
  return current;
}
