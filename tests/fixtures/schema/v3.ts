// FROZEN snapshot of the released v3 database schema (ADR 0010, ADR 0031, outings-and-growth.md 2.1 condition 9).
// Never edit this file or the exports/v3-*.json files to follow the app: the tests use them to build a v3 database, then
// open it with the current code. The content is what v3 of the app stored; the key order inside a record is the
// export's, which is how imported records are stored (the app's own writes use another order).
// v3 has the same tables and indexes as v1 and v2; it adds the entry kinds 'medicine' and 'temperature', the
// medicineProduct settings, and the local-only doseHistoryConfirmed flag, which is never exported.
// The exports were written by the app's own export code. Synthetic data only. v3-temp-cleared.json and
// v3-temp-typed.json are small separate cases: one sample holds only one temporary location.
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

/**
 * The doses saved on this phone, so they may be copied: one linked to a temperature and one with no link. The other
 * product dose (from the second phone, id 00000004-...) came by import and so has no flag.
 */
export const V3_CONFIRMED_DOSE_IDS = ['00000003-0000-4000-8000-000000000026', '00000003-0000-4000-8000-000000000029'];

/** Local-only state the fixture gives the i-th record (0-based) of a table: dirty = 1, localSeq = i + 1. */
export function v3LocalState(i: number): { dirty: 0 | 1; localSeq: number } {
  return { dirty: 1, localSeq: i + 1 };
}

export const v3Sample = sample;

/**
 * The deviceMeta rows of the fixture database: local only, never exported. 'persisted' was written by early v3 builds
 * and phones may still hold it; the app no longer writes it.
 */
export const V3_DEVICE_META = [
  { key: 'deviceId', value: V3_DEVICE_ID },
  { key: 'lastExportAt', value: sample.exportedAt },
  { key: 'persisted', value: false },
  { key: 'ratingSkipped', value: ['00000003-0000-4000-8000-000000000032'] },
  { key: 'units', value: 'metric' },
];

/** Any of the v3 export files. */
export type V3File = { entries: object[]; places: object[]; sharedSettings: object[] };

/** Creates a v3 database on `factory` under `name`, fills it from `file` plus the local-only state, and closes it. */
export async function createV3Database(factory: IDBFactory, name: string, file: V3File = sample): Promise<void> {
  const db = new Dexie(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
  db.version(V3_VERSION).stores(V3_STORES);
  await db.table('entries').bulkPut(file.entries.map((e, i) => ({
    ...e, ...v3LocalState(i),
    ...(V3_CONFIRMED_DOSE_IDS.includes((e as { id: string }).id) ? { doseHistoryConfirmed: 1 } : {}),
  })));
  await db.table('places').bulkPut(file.places.map((p, i) => ({ ...p, ...v3LocalState(i) })));
  await db.table('sharedSettings').bulkPut(file.sharedSettings.map((s, i) => ({ ...s, ...v3LocalState(i) })));
  await db.table('deviceMeta').bulkPut(V3_DEVICE_META);
  db.close();
}
