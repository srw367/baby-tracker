// Fixtures for the version-check tests (#112 part 1, design data-model-and-storage.md 7.4.2): raw databases at chosen native
// versions, a snapshot of everything stored, and a factory wrapper that records what the app does. Synthetic data only.
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { onTestFinished } from 'vitest';
import { openDb } from '../../src/db/open';
import { SCHEMA_VERSION } from '../../src/db/schema';
import type { AppDb } from '../../src/db/schema';
import { openRaw } from './second-context';

export const CURRENT = SCHEMA_VERSION * 10; // Dexie's native version
export const NEWER = (SCHEMA_VERSION + 1) * 10;
export const STORES = ['deviceMeta', 'entries', 'places', 'sharedSettings'];

let n = 0;
export const freshName = () => `version-check-${++n}`;

/** openDb with options the current types may not have yet; closed when the test ends. */
export function openApp(factory: unknown, name: string, extra: Record<string, unknown> = {}): Promise<AppDb> {
  const opening = openDb({ name, indexedDB: factory as never, IDBKeyRange, awaitPersistence: false, ...extra });
  opening.then(
    (db) => onTestFinished(() => db.close()),
    () => {},
  );
  return opening;
}

export const failure = (p: Promise<unknown>) =>
  p.then(
    () => undefined,
    (e: unknown) => (e ?? new Error('rejected with nothing')) as { name?: string },
  );

// ---------------------------------------------------------------- what the app does with the factory

export type FactoryEvent =
  | { what: 'open'; id: number; version: number | undefined }
  | { what: 'closed'; id: number }
  | { what: 'transaction'; id: number; mode: string };

export function spy(base: IDBFactory) {
  const log: FactoryEvent[] = [];
  let ids = 0;
  const factory = {
    cmp: base.cmp.bind(base),
    databases: base.databases.bind(base),
    deleteDatabase: base.deleteDatabase.bind(base),
    open(name: string, version?: number) {
      const id = ++ids;
      log.push({ what: 'open', id, version });
      const req = version === undefined ? base.open(name) : base.open(name, version);
      req.addEventListener('success', () => {
        const db = req.result as unknown as IDBDatabase;
        const close = db.close.bind(db);
        db.close = () => {
          log.push({ what: 'closed', id });
          close();
        };
        const tx = db.transaction.bind(db);
        db.transaction = ((...args: Parameters<IDBDatabase['transaction']>) => {
          log.push({ what: 'transaction', id, mode: args[1] ?? 'readonly' });
          return tx(...args);
        }) as IDBDatabase['transaction'];
      });
      return req;
    },
  };
  const opens = () => log.filter((e): e is Extract<FactoryEvent, { what: 'open' }> => e.what === 'open');
  return { factory, log, opens, versions: () => opens().map((e) => e.version) };
}

/** An open request that sends an error event, or never answers. */
export function fakeRequest(sendsError: boolean): IDBOpenDBRequest {
  const req = new EventTarget() as unknown as IDBOpenDBRequest;
  if (!sendsError) return req;
  Object.defineProperty(req, 'error', { value: new DOMException('synthetic', 'UnknownError') });
  setImmediate(() => {
    const event = new Event('error', { cancelable: true });
    req.dispatchEvent(event);
    req.onerror?.(event);
  });
  return req;
}

// ---------------------------------------------------------------- raw databases

export interface Snapshot {
  version: number;
  stores: Record<string, { keyPath: unknown; indexes: string[]; rows: unknown[] }>;
}

export const request = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(new Error('raw request failed'));
  });

/** Native version, stores, indexes and records, without going through the app or Dexie. */
export async function snapshot(factory: IDBFactory, name: string): Promise<Snapshot> {
  const db = await openRaw(factory, name);
  const stores: Snapshot['stores'] = {};
  for (const s of Array.from(db.objectStoreNames).sort()) {
    const store = db.transaction(s, 'readonly').objectStore(s);
    stores[s] = { keyPath: store.keyPath, indexes: Array.from(store.indexNames).sort(), rows: await request(store.getAll()) };
  }
  const out = { version: db.version, stores };
  db.close();
  return out;
}

export type Drop = 'places' | 'dirtyIndex' | 'runningIndex';

const rows = (version: number) => ({
  entries: [
    { id: '11111111-1111-4111-8111-111111111111', kind: 'diaper', schemaVersion: version, start: Date.UTC(2027, 0, 16, 2, 0), running: 0, deleted: 0, details: { type: 'wet' }, addedByTheNewerApp: 'x', dirty: 1, localSeq: 1 },
    { id: '22222222-2222-4222-8222-222222222222', kind: 'sleep', schemaVersion: version, start: Date.UTC(2027, 0, 16, 1, 0), running: 1, deleted: 0, dirty: 1, localSeq: 2 },
  ],
  places: [{ id: 'home', name: 'Home', schemaVersion: version, deleted: 0, dirty: 0, localSeq: 1 }],
  sharedSettings: [{ key: 'homeZone', value: 'America/Chicago', schemaVersion: version, dirty: 0, localSeq: 1 }],
  deviceMeta: [{ key: 'deviceId', value: 'device-synthetic' }],
});

/**
 * Raw upgrade to `version`; from nothing it creates the app's layout with a few records. `drop` leaves out what a newer app
 * removed. The request is made at once, so it is ahead of any open made after this call.
 */
export function rawUpgrade(factory: IDBFactory, name: string, version: number, drop?: Drop): Promise<void> {
  const req = factory.open(name, version);
  req.onupgradeneeded = () => {
    const db = req.result as unknown as IDBDatabase;
    const tx = req.transaction as unknown as IDBTransaction;
    if (!db.objectStoreNames.contains('entries')) {
      const entries = db.createObjectStore('entries', { keyPath: 'id' });
      entries.createIndex('start', 'start');
      entries.createIndex('[kind+start]', ['kind', 'start']);
      entries.createIndex('running', 'running');
      entries.createIndex('dirty', 'dirty');
      db.createObjectStore('places', { keyPath: 'id' }).createIndex('dirty', 'dirty');
      db.createObjectStore('sharedSettings', { keyPath: 'key' }).createIndex('dirty', 'dirty');
      db.createObjectStore('deviceMeta', { keyPath: 'key' });
      for (const [store, list] of Object.entries(rows(Math.floor(version / 10)))) for (const row of list) tx.objectStore(store).put(row);
    }
    if (drop === 'places') db.deleteObjectStore('places');
    if (drop === 'dirtyIndex') tx.objectStore('entries').deleteIndex('dirty');
    if (drop === 'runningIndex') tx.objectStore('entries').deleteIndex('running');
  };
  return new Promise<void>((resolve, reject) => {
    req.onerror = () => reject(new Error('raw upgrade failed'));
    req.onsuccess = () => {
      req.result.close();
      resolve();
    };
  });
}

export async function database(version: number, drop?: Drop) {
  const factory = new IDBFactory();
  const name = freshName();
  await rawUpgrade(factory, name, version, drop);
  return { factory, name };
}
