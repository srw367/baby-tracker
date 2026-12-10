// Dexie schema (design 4.1, 7). SCHEMA_VERSION is the Dexie version, the
// `schemaVersion` on every record and on every export (ADR 0010).
// Every released version stays declared here. A change to tables, indexes or
// record shape bumps SCHEMA_VERSION, adds a db.version(N).stores(...).upgrade(...)
// that maps records through migrations/vNNN.ts, and adds the frozen schema
// snapshot under tests/fixtures/schema/.
import Dexie from 'dexie';
import type { DexieOptions, Table } from 'dexie';
import type { DeviceMeta, EntryRecord, PlaceRecord, SharedSettingRecord } from '../domain/types';

import { SCHEMA_VERSION } from '../domain/schema-version';
import { migrateRecord } from './migrations';

export { SCHEMA_VERSION };

export class AppDb extends Dexie {
  entries!: Table<EntryRecord, string>;
  places!: Table<PlaceRecord, string>;
  sharedSettings!: Table<SharedSettingRecord, string>;
  deviceMeta!: Table<DeviceMeta, string>;

  constructor(name: string, options?: DexieOptions) {
    super(name, options);

    this.version(1).stores({
      entries: 'id, start, [kind+start], running, dirty',
      places: 'id, dirty',
      sharedSettings: 'key, dirty',
      deviceMeta: 'key',
    });

    // Version 2 (#33): solids is a new entry kind; tables and indexes are unchanged. The upgrade stamps schemaVersion 2 on every
    // record through the migration chain. Dexie ignores the return value of modify's callback, so the result is assigned to
    // ctx.value. The upgrade is not a user edit: updatedAt, dirty and localSeq are left as they were.
    this.version(2)
      .stores({
        entries: 'id, start, [kind+start], running, dirty',
        places: 'id, dirty',
        sharedSettings: 'key, dirty',
        deviceMeta: 'key',
      })
      .upgrade(async (tx) => {
        for (const table of ['entries', 'places', 'sharedSettings'] as const) {
          await tx.table(table).toCollection().modify((record: unknown, ctx: { value: unknown }) => {
            ctx.value = migrateRecord(record, table, 1);
          });
        }
      });
  }
}
