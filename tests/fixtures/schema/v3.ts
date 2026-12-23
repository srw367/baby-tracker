// FROZEN snapshot of the released v3 database schema (ADR 0010, ADR 0031, outings-and-growth.md 2.1 condition 9).
// Never edit this file or exports/v3-sample.json to follow the app: the tests use them to build a database exactly as
// v3 of the app would have, then open it with the current code. v3 has the same tables and indexes as v1 and v2; it adds
// the entry kinds 'medicine' and 'temperature', the medicineProduct settings, and the local-only doseHistoryConfirmed
// flag, which is never exported. The sample was written by the app's own export code. Synthetic data only.
import Dexie from 'dexie';
import { IDBKeyRange } from 'fake-indexeddb';
import type { IDBFactory } from 'fake-indexeddb';
import sample from '../exports/v3-sample.json';

export const V3_VERSION = 3;

export const V3_STORES = {
  entries: 'id, start, [kind+start], running, dirty',
  places: 'id, dirty',
  sharedSettings: 'key, dirty',
  deviceMeta: 'key',
} as const;

export const V3_DEVICE_ID = sample.exportedBy;

/** The dose saved on this phone, so it may be copied: the medicine with the made-up product. */
export const V3_CONFIRMED_DOSE_ID = '00000003-0000-4000-8000-000000000021';

/** Local-only state the fixture gives the i-th record (0-based) of a table: dirty = 1, localSeq = i + 1. */
export function v3LocalState(i: number): { dirty: 0 | 1; localSeq: number } {
  return { dirty: 1, localSeq: i + 1 };
}

export const v3Sample = sample;

/** The deviceMeta rows of the fixture database: local only, never exported. */
export const V3_DEVICE_META = [
  { key: 'deviceId', value: V3_DEVICE_ID },
  { key: 'lastExportAt', value: sample.exportedAt },
  { key: 'ratingSkipped', value: ['00000003-0000-4000-8000-000000000024'] },
  { key: 'units', value: 'metric' },
];

/** Creates a v3 database on `factory` under `name`, fills it from v3-sample.json plus the local-only state, and closes it. */
export async function createV3Database(factory: IDBFactory, name: string): Promise<void> {
  const db = new Dexie(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
  db.version(V3_VERSION).stores(V3_STORES);
  await db.table('entries').bulkPut(sample.entries.map((e, i) => ({
    ...e, ...v3LocalState(i), ...(e.id === V3_CONFIRMED_DOSE_ID ? { doseHistoryConfirmed: 1 } : {}),
  })));
  await db.table('places').bulkPut(sample.places.map((p, i) => ({ ...p, ...v3LocalState(i) })));
  await db.table('sharedSettings').bulkPut(sample.sharedSettings.map((s, i) => ({ ...s, ...v3LocalState(i) })));
  await db.table('deviceMeta').bulkPut(V3_DEVICE_META);
  db.close();
}
