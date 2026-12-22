// A second browser context for the #75 unit tests (design pwa-shell.md 9.5 and 11): a raw IndexedDB connection to the app's
// database on the same fake factory, and "holds" that stand in for a frozen tab. Waits are on a condition and run on event
// loop turns, so they also work while setTimeout is faked. Every connection and hold is released when the test ends,
// pass or fail. Synthetic data only.
import type { IDBFactory } from 'fake-indexeddb';
import { onTestFinished } from 'vitest';

// Captured before any test fakes the timers.
const realSetTimeout = globalThis.setTimeout;
/** Only reached when the condition never comes true, i.e. when a test fails. */
const GIVE_UP_MS = 2_000;

export const turn = (): Promise<void> => new Promise((r) => void setImmediate(r));

/** Runs event loop turns until `pred` is true. */
export async function until(pred: () => boolean, what: string): Promise<void> {
  const started = performance.now();
  while (!pred()) {
    if (performance.now() - started > GIVE_UP_MS) throw new Error(`never happened: ${what}`);
    await turn();
  }
}

/** Lets everything that can run, run (database requests, microtasks, a zero timer), before asserting that nothing did. */
export async function drain(): Promise<void> {
  for (let i = 0; i < 200; i++) await turn();
  await new Promise((r) => void realSetTimeout(r, 5));
  for (let i = 0; i < 200; i++) await turn();
}

export interface Tracked<T> {
  state: 'pending' | 'resolved' | 'rejected';
  value?: T;
  error?: unknown;
  promise: Promise<T>;
}

/** Follows a promise so a test can ask whether it has settled. A rejection is never left unhandled. */
export function track<T>(promise: Promise<T>): Tracked<T> {
  const t: Tracked<T> = { state: 'pending', promise };
  promise.then(
    (v) => {
      t.state = 'resolved';
      t.value = v;
    },
    (e: unknown) => {
      t.state = 'rejected';
      t.error = e;
    },
  );
  return t;
}

/** A raw connection with NO versionchange handler. Without `version` it opens whatever is there. */
export function openRaw(factory: IDBFactory, name: string, version?: number): Promise<IDBDatabase> {
  let db: IDBDatabase | undefined;
  let over = false;
  // Registered now, inside the test: an open that lands after the test has ended is closed as it lands.
  onTestFinished(() => {
    over = true;
    db?.close();
  });
  return new Promise((resolve, reject) => {
    const req = factory.open(name, version);
    req.onerror = () => reject(new Error('raw open failed'));
    req.onsuccess = () => {
      db = req.result as unknown as IDBDatabase;
      if (over) db.close();
      resolve(db);
    };
  });
}

export interface Hold {
  db: IDBDatabase;
  /** Lets the held transaction commit. Safe to call twice. */
  release(): Promise<void>;
  /** release() and close the connection. */
  close(): Promise<void>;
}

/** Keeps one transaction on `stores` alive by issuing another get from each onsuccess until released. */
export async function hold(factory: IDBFactory, name: string, stores: string[], mode: 'readonly' | 'readwrite'): Promise<Hold> {
  const db = await openRaw(factory, name);
  const tx = db.transaction(stores, mode);
  const store = tx.objectStore(stores[0]!);
  let released = false;
  let started = false;
  const finished = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(new Error('the held transaction aborted'));
  });
  finished.catch(() => {});
  const spin = () => {
    const get = store.get('held-by-the-other-tab');
    get.onsuccess = () => {
      started = true;
      if (!released) spin();
    };
  };
  spin();
  const h: Hold = {
    db,
    release() {
      released = true;
      return finished;
    },
    async close() {
      await h.release();
      db.close();
    },
  };
  onTestFinished(() => h.close());
  await until(() => started, 'the hold starts');
  return h;
}

/** Deletes one record through the raw API. */
export async function rawDelete(factory: IDBFactory, name: string, store: string, key: string): Promise<void> {
  const db = await openRaw(factory, name);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error('raw delete failed'));
  });
  db.close();
}

/** Every record of every table, read through an already open connection (usable while an upgrade is waiting on it). */
export async function dumpThrough(db: IDBDatabase): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const store of Array.from(db.objectStoreNames)) {
    out[store] = await new Promise<unknown[]>((resolve, reject) => {
      const g = db.transaction(store, 'readonly').objectStore(store).getAll();
      g.onsuccess = () => resolve(g.result as unknown[]);
      g.onerror = () => reject(new Error('raw read failed'));
    });
  }
  return out;
}
