// Harness helpers for the #12 repository-level tests (src/repo/backup.ts). Synthetic data only.
// Raw dumps read the four tables straight from IndexedDB (no Dexie), so a "nothing was written" check cannot be
// fooled by the code under test.
import type { IDBFactory } from 'fake-indexeddb';
import { createBackupRepository } from '../../src/repo/backup';
import type { Deps } from '../../src/repo/deps';
import type { Harness, HarnessOptions } from './harness';
import { openHarness } from './harness';
import type { Rec } from './export-builders';

export type Estimate = () => Promise<{ usage?: number } | null>;

export interface BackupHarness extends Harness {
  backup: ReturnType<typeof createBackupRepository>;
  estimateCalls: number;
  /** Replace what deps.estimate returns (default: 1 MB used). */
  setEstimate(fn: Estimate): void;
}

/** deps.estimate is called through a holder so a test can swap it after the repository is built. */
export async function openBackupHarness(opts: HarnessOptions = {}): Promise<BackupHarness> {
  const h = await openHarness(opts);
  let estimate: Estimate = async () => ({ usage: 1_000_000 });
  const holder = { calls: 0 };
  const deps = {
    ...h.deps,
    estimate: async () => {
      holder.calls += 1;
      return estimate();
    },
  } as Deps & { estimate: Estimate };
  const out = h as BackupHarness;
  out.backup = createBackupRepository(h.db, deps);
  Object.defineProperty(out, 'estimateCalls', { get: () => holder.calls });
  out.setEstimate = (fn) => {
    estimate = fn;
  };
  return out;
}

export interface Dump {
  entries: Rec[];
  places: Rec[];
  sharedSettings: Rec[];
  deviceMeta: Rec[];
}

function openRaw(factory: IDBFactory, name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name); // no version: whatever is there
    req.onerror = () => reject(new Error('open failed'));
    req.onsuccess = () => resolve(req.result as unknown as IDBDatabase);
  });
}

/** All four tables, read with the raw IndexedDB API, sorted by primary key so dumps compare with toEqual. */
export async function rawDump(factory: IDBFactory, name: string): Promise<Dump> {
  const db = await openRaw(factory, name);
  try {
    const out: Dump = { entries: [], places: [], sharedSettings: [], deviceMeta: [] };
    for (const store of Object.keys(out) as (keyof Dump)[]) {
      out[store] = await new Promise<Rec[]>((resolve, reject) => {
        const g = db.transaction(store, 'readonly').objectStore(store).getAll();
        g.onsuccess = () => resolve(g.result as Rec[]);
        g.onerror = () => reject(new Error('read failed'));
      });
    }
    return out;
  } finally {
    db.close();
  }
}

/** Writes one record with the raw API (the repository is not told), e.g. a damaged or hostile stored record. */
export async function rawPut(factory: IDBFactory, name: string, store: keyof Dump, rec: unknown): Promise<void> {
  const db = await openRaw(factory, name);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(rec as object);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error('write failed'));
    });
  } finally {
    db.close();
  }
}

/** One stored record by key, read with the raw API. */
export async function rawGet(factory: IDBFactory, name: string, store: keyof Dump, key: string): Promise<Rec | undefined> {
  const db = await openRaw(factory, name);
  try {
    return await new Promise<Rec | undefined>((resolve, reject) => {
      const g = db.transaction(store, 'readonly').objectStore(store).get(key);
      g.onsuccess = () => resolve(g.result as Rec | undefined);
      g.onerror = () => reject(new Error('read failed'));
    });
  } finally {
    db.close();
  }
}

/** Stored entries by id. */
export const byId = (rows: Rec[]): Map<string, Rec> => new Map(rows.map((r) => [(r.id ?? r.key) as string, r]));

/** Strips dirty and localSeq (and nothing else) from stored records, for comparing with file records. */
export const stripLocal = (rows: Rec[]): Rec[] =>
  rows.map((r) => {
    const { dirty: _d, localSeq: _l, ...rest } = r;
    return rest;
  });
