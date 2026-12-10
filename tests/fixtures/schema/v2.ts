// FROZEN snapshot of the released v2 database schema (solids.md 10, 13 N-07.7, ADR 0010, ADR 0024).
// Never edit this file or exports/v2-sample.json to follow the app: the tests use them to build a database exactly as
// v2 of the app would have, then open it with the current code. v2 has the same tables and indexes as v1; the only
// difference is schemaVersion 2 on every record and the new entry kind 'solids'. Synthetic data only.
import Dexie from 'dexie';
import { IDBKeyRange } from 'fake-indexeddb';
import type { IDBFactory } from 'fake-indexeddb';
import sample from '../exports/v2-sample.json';

export const V2_VERSION = 2;

export const V2_STORES = {
  entries: 'id, start, [kind+start], running, dirty',
  places: 'id, dirty',
  sharedSettings: 'key, dirty',
  deviceMeta: 'key',
} as const;

export const V2_DEVICE_ID = sample.exportedBy;

/** Local-only state the fixture gives the i-th record (0-based) of a table: dirty = 1, localSeq = i + 1. */
export function v2LocalState(i: number): { dirty: 0 | 1; localSeq: number } {
  return { dirty: 1, localSeq: i + 1 };
}

export const v2Sample = sample;

/** Creates a v2 database on `factory` under `name`, fills it from v2-sample.json plus dirty/localSeq and a deviceId, and closes it. */
export async function createV2Database(factory: IDBFactory, name: string): Promise<void> {
  const db = new Dexie(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
  db.version(V2_VERSION).stores(V2_STORES);
  await db.table('entries').bulkPut(sample.entries.map((e, i) => ({ ...e, ...v2LocalState(i) })));
  await db.table('places').bulkPut(sample.places.map((p, i) => ({ ...p, ...v2LocalState(i) })));
  await db.table('sharedSettings').bulkPut(sample.sharedSettings.map((s, i) => ({ ...s, ...v2LocalState(i) })));
  await db.table('deviceMeta').bulkPut([{ key: 'deviceId', value: V2_DEVICE_ID }]);
  db.close();
}
