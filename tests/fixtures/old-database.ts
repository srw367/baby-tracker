// Fixtures for the unit tests of #112 part 2 (design data-model-and-storage.md 7.4.2): old databases to upgrade, and what
// the upgrade writes. Raw snapshots come from newer-database.ts. Synthetic data only.
import Dexie from 'dexie';
import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb';
import { vi } from 'vitest';
import { freshName, type Snapshot } from './newer-database';
import { V1_STORES, createV1Database } from './schema/v1';
import { V2_STORES, createV2Database } from './schema/v2';
import { V3_STORES, createV3Database } from './schema/v3';
import { V4_STORES, createV4Database } from './schema/v4';

export const VERSIONED = ['entries', 'places', 'sharedSettings'] as const;
export type Extra = Partial<Record<(typeof VERSIONED)[number], Record<string, unknown>[]>>;

/** `n` synthetic diapers as `version` of the app stored them. */
export const diapers = (n: number, version: 1 | 2 | 3 | 4) =>
  Array.from({ length: n }, (_, i) => ({
    id: `9${String(i).padStart(7, '0')}-0000-4000-8000-${String(i).padStart(12, '0')}`,
    kind: 'diaper',
    schemaVersion: version,
    start: Date.UTC(2026, 5, 1) + i * 60_000,
    startZone: 'America/New_York',
    end: null,
    endZone: null,
    running: 0,
    deleted: 0,
    updatedAt: Date.UTC(2026, 5, 1) + i * 60_000,
    rev: null,
    dirty: i % 2,
    localSeq: 100 + i,
    location: { placeId: 'home', name: 'Home' },
    comment: '',
    details: { type: 'wet' },
  }));

/** The frozen database of `version` (sample records, with a tombstone and a running timer) plus `extra`. */
export async function oldDatabase(version: 1 | 2 | 3 | 4, extra: Extra = {}): Promise<{ factory: IDBFactory; name: string }> {
  const factory = new IDBFactory();
  const name = freshName();
  await (version === 1 ? createV1Database : version === 2 ? createV2Database : version === 3 ? createV3Database : createV4Database)(factory, name);
  const db = new Dexie(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
  db.version(version).stores(version === 1 ? V1_STORES : version === 2 ? V2_STORES : version === 3 ? V3_STORES : V4_STORES);
  for (const [store, rows] of Object.entries(extra)) await db.table(store).bulkPut(rows);
  db.close();
  return { factory, name };
}

/** Raw upgrade with no changes to the next patch number, as Dexie does when it adds a missing index (native 10 to 11). */
export function patchNative(factory: IDBFactory, name: string, version: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name, version);
    req.onerror = () => reject(new Error('patch failed'));
    req.onsuccess = () => {
      req.result.close();
      resolve();
    };
  });
}

export const keyOf = (store: string, record: unknown) => `${store}:${String((record as { id?: string }).id ?? (record as { key?: string }).key)}`;

/** The snapshot with every versioned record stamped `version` and nothing else changed. */
export function stamped(before: Snapshot, version: number, native = version * 10): Snapshot {
  const stores = Object.fromEntries(
    Object.entries(before.stores).map(([name, s]) => [
      name,
      { ...s, rows: (VERSIONED as readonly string[]).includes(name) ? s.rows.map((r) => ({ ...(r as object), schemaVersion: version })) : s.rows },
    ]),
  );
  return { version: native, stores };
}

export const recordKeys = (snap: Snapshot) => VERSIONED.flatMap((t) => snap.stores[t]!.rows.map((r) => keyOf(t, r))).sort();

type Put = typeof IDBObjectStore.prototype.put;

/**
 * Follows every write of an upgrade transaction. `at` is called with the write's number before it is made; it may throw, or
 * return a function to run when that write has succeeded. Restored by vi.restoreAllMocks().
 */
export function watchUpgradeWrites(at?: (n: number) => void | ((tx: { abort(): void; _abort(name: string): void }) => void)) {
  const written: string[] = [];
  const real = IDBObjectStore.prototype.put as Put;
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<Put>) {
    const tx = this.transaction as unknown as { mode: string; abort(): void; _abort(name: string): void };
    if (tx.mode !== 'versionchange') return real.apply(this, args);
    written.push(keyOf(this.name, args[0]));
    const after = at?.(written.length);
    const request = real.apply(this, args);
    if (after) (request as unknown as EventTarget).addEventListener('success', () => after(tx));
    return request;
  });
  return written;
}
