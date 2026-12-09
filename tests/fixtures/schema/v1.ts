// FROZEN snapshot of the released v1 database schema (design 4.1, ADR 0010).
// Never edit this file to follow the app: the migration tests use it to build a
// database exactly as v1 of the app would have, then open it with the current
// code. When schema v2 ships, add v2.ts next to this file; leave this one.
import Dexie from 'dexie';
import { IDBKeyRange } from 'fake-indexeddb';
import type { IDBFactory } from 'fake-indexeddb';
import sample from '../exports/v1-sample.json';

export const V1_VERSION = 1;

export const V1_STORES = {
  entries: 'id, start, [kind+start], running, dirty',
  places: 'id, dirty',
  sharedSettings: 'key, dirty',
  deviceMeta: 'key',
} as const;

export const V1_DEVICE_ID = sample.exportedBy;

/** Local-only state the fixture gives the i-th record (0-based) of a table: dirty = 1, localSeq = i + 1. */
export function v1LocalState(i: number): { dirty: 0 | 1; localSeq: number } {
  return { dirty: 1, localSeq: i + 1 };
}

export const v1Sample = sample;

/**
 * Creates a v1 database on `factory` under `name`, fills it from v1-sample.json
 * (plus dirty/localSeq and a deviceId), and closes it. No seeding by the app
 * code happens: this is the raw v1 state on disk.
 */
export async function createV1Database(factory: IDBFactory, name: string): Promise<void> {
  const db = new Dexie(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
  db.version(V1_VERSION).stores(V1_STORES);
  await db.table('entries').bulkPut(sample.entries.map((e, i) => ({ ...e, ...v1LocalState(i) })));
  await db.table('places').bulkPut(sample.places.map((p, i) => ({ ...p, ...v1LocalState(i) })));
  await db.table('sharedSettings').bulkPut(sample.sharedSettings.map((s, i) => ({ ...s, ...v1LocalState(i) })));
  await db.table('deviceMeta').bulkPut([
    { key: 'deviceId', value: V1_DEVICE_ID },
    { key: 'units', value: 'metric' },
  ]);
  db.close();
}
