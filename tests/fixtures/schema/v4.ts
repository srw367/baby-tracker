// FROZEN snapshot of the released v4 database schema (ADR 0010, ADR 0064, data-model-and-storage.md 7.4.5 rule 6).
// Never edit this file or exports/v4-sample.json to follow the app: the tests use them to build a v4 database (what
// 0.3.0 holds), then open it with the current code.
// v4 has the same tables and indexes as v1 to v3; it adds the entry kinds 'growth' and 'outing', the 'baby' setting and
// the reserved `pair:` settings. Solids `mixedWith` is one of null, 'nothing', 'formula', 'breast_milk', 'other'.
// The sample was written by the 0.3.0 export code from the v3 sample plus synthetic version 4 records.
import Dexie from 'dexie';
import { IDBKeyRange } from 'fake-indexeddb';
import type { IDBFactory } from 'fake-indexeddb';
import sample from '../exports/v4-sample.json';

export const V4_VERSION = 4;

export const V4_STORES = {
  entries: 'id, start, [kind+start], running, dirty',
  places: 'id, dirty',
  sharedSettings: 'key, dirty',
  deviceMeta: 'key',
} as const;

export const V4_DEVICE_ID = sample.exportedBy;

/** The doses saved on this phone (the local-only dose history flag). */
export const V4_CONFIRMED_DOSE_IDS = ['00000003-0000-4000-8000-000000000026', '00000003-0000-4000-8000-000000000029'];

/** Local-only state the fixture gives the i-th record (0-based) of a table: dirty = 1, localSeq = i + 1. */
export function v4LocalState(i: number): { dirty: 0 | 1; localSeq: number } {
  return { dirty: 1, localSeq: i + 1 };
}

export const v4Sample = sample;

export const V4_DEVICE_META = [
  { key: 'deviceId', value: V4_DEVICE_ID },
  { key: 'lastExportAt', value: sample.exportedAt },
  { key: 'persisted', value: false },
  { key: 'ratingSkipped', value: ['00000003-0000-4000-8000-000000000032'] },
  { key: 'units', value: 'metric' },
];

/** Creates a v4 database on `factory` under `name`, fills it from the sample plus the local-only state, and closes it. */
export async function createV4Database(factory: IDBFactory, name: string): Promise<void> {
  const db = new Dexie(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
  db.version(V4_VERSION).stores(V4_STORES);
  await db.table('entries').bulkPut(sample.entries.map((e, i) => ({
    ...e, ...v4LocalState(i),
    ...(V4_CONFIRMED_DOSE_IDS.includes(e.id) ? { doseHistoryConfirmed: 1 } : {}),
  })));
  await db.table('places').bulkPut(sample.places.map((p, i) => ({ ...p, ...v4LocalState(i) })));
  await db.table('sharedSettings').bulkPut(sample.sharedSettings.map((s, i) => ({ ...s, ...v4LocalState(i) })));
  await db.table('deviceMeta').bulkPut(V4_DEVICE_META);
  db.close();
}
