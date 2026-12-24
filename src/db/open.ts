// Opening the database and first-open seeding (design 4.3, 2.5).
import Dexie, { type DexieOptions } from 'dexie';
import { DEFAULT_HOME_ZONE } from '../domain/limits';
import { AppDb, SCHEMA_VERSION } from './schema';

export interface OpenDbOptions {
  /** Database name; default 'baby-tracker'. Tests pass their own. */
  name?: string;
  /** Tests inject fake-indexeddb. */
  indexedDB?: DexieOptions['indexedDB'];
  IDBKeyRange?: DexieOptions['IDBKeyRange'];
  /** Storage manager; default navigator.storage when present. */
  storage?: StorageLike;
  /** How long to wait for storage.persist() before giving up (D-07); default 1000. */
  persistTimeoutMs?: number;
  /** Default true. false: resolve after seeding; the persistence request finishes in the background (N-04). */
  awaitPersistence?: boolean;
  /** Told the step under way, so a boot timeout can say where it stopped (#75, design pwa-shell.md 9.5). */
  onStep?: (step: OpenStep) => void;
  /** Told the number of records written so far while an upgrade runs (design data-model-and-storage.md 7.4.2). */
  onProgress?: (recordsDone: number) => void;
  /**
   * Told once if, after openDb has resolved, Dexie fails to open the database again (the browser had closed the connection).
   * Nothing can be saved from then on (design data-model-and-storage.md 7.4.2).
   */
  onReopenFailed?: (error: unknown) => void;
  /** Reloads after a newer version elsewhere made the app close the database; default location.reload. */
  reload?: () => void;
}

/** A fixed word, never data (P-09). */
export type OpenStep = 'open' | 'blocked' | 'upgrade' | 'check' | 'seed';

export type StorageLike = { persist(): Promise<boolean> };

// Dexie's native version is 10 x its version number; a schema patch of the same major can make it 11-19, which must still
// open, so compare the floor (design 7.3.1).
const isNewer = (nativeVersion: number) => Math.floor(nativeVersion / 10) > SCHEMA_VERSION;
const newerDatabase = () => new Dexie.VersionError('Database is newer than this app'); // no data in the message

/** Storage full, however Dexie wrapped it: itself, `inner`, `cause` or one of a ModifyError's `failures`. */
function isStorageFull(error: unknown, depth = 0): boolean {
  if (typeof error !== 'object' || error === null || depth > 8) return false;
  const { name, inner, cause, failures } = error as { name?: unknown; inner?: unknown; cause?: unknown; failures?: unknown };
  if (name === 'QuotaExceededError') return true;
  const within = [inner, cause, ...(Array.isArray(failures) ? failures : [])];
  return within.some((e) => isStorageFull(e, depth + 1));
}

/**
 * What a failed open that ran an upgrade is called (design 7.4.2). Nearly always the transaction has rolled back; a failure
 * after the commit gets the same name.
 */
function upgradeFailure(error: unknown): unknown {
  if (isStorageFull(error)) return new Dexie.QuotaExceededError('Out of storage during the data upgrade', error as Error);
  if ((error as { name?: unknown } | null)?.name === 'UpgradeError') return error;
  return new Dexie.UpgradeError('The data upgrade failed', error as Error);
}

/**
 * The stored native version; 0 = no database. The open asks for no version, so it can't upgrade or block; it waits behind
 * another tab's upgrade.
 */
export function readNativeVersion(factory: IDBFactory, name: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name);
    let none = false;
    req.onupgradeneeded = () => {
      // Only reached when there is no database: abort, so none is created.
      none = true;
      req.transaction!.abort();
    };
    req.onsuccess = () => {
      const { version } = req.result;
      req.result.close();
      resolve(version);
    };
    req.onerror = (event) => {
      event.preventDefault();
      if (none) resolve(0);
      else reject(req.error);
    };
  });
}

/**
 * The factory Dexie gets: it refuses to ask for a version newer than this app. When a newer database lacks a store or index
 * this build declares, such an open (installed version + 1) is how Dexie would add it, before any check of ours runs
 * (design 7.4.2, #42).
 *
 * Every open also closes the connection it gets when that is newer. A db.close() during an open without a version cancels
 * it, but the request still succeeds later: Dexie keeps that connection and the check on 'ready' never runs.
 *
 * Once `closed()`, every open is refused: a browser `close` event delivered late turns Dexie's auto-open back on (#153).
 */
function guardedFactory(real: IDBFactory, closed: () => boolean): IDBFactory {
  return {
    open(name: string, version?: number) {
      if (closed()) throw new Dexie.DatabaseClosedError('The app closed the database for a newer version');
      if (version !== undefined && isNewer(version)) throw newerDatabase();
      const req = version === undefined ? real.open(name) : real.open(name, version);
      // Added before Dexie's handler, so it runs first.
      req.addEventListener('success', () => {
        if (closed() || isNewer(req.result.version)) req.result.close();
      });
      return req;
    },
    cmp: (a: unknown, b: unknown) => real.cmp(a, b),
    deleteDatabase: (name: string) => real.deleteDatabase(name),
    // Dexie looks for it, and keeps its own list of databases where it is missing.
    ...(typeof real.databases === 'function' ? { databases: () => real.databases() } : {}),
  } as IDBFactory;
}

/** Runs on every open, Dexie's own reopens too: a throw makes Dexie close the database, and nothing is written. */
function checkVersion(db: AppDb): void {
  const connection = db.backendDB() as IDBDatabase | null;
  if (!connection) throw new Dexie.DatabaseClosedError('The database closed while it was opening');
  if (isNewer(connection.version)) throw newerDatabase();
}

export async function openDb(opts: OpenDbOptions = {}): Promise<AppDb> {
  // No query-result cache: every live query reads the store. The cache would serve a stale answer to a read of the same range
  // when a record was written outside Dexie (a second tab's raw write, the Playwright seeds), and saves nothing at this size.
  const dexieOpts: DexieOptions = { cache: 'disabled' };
  const factory = (opts.indexedDB ?? Dexie.dependencies.indexedDB) as IDBFactory | undefined;
  let closed = false; // closed for good, for a newer version elsewhere (design 7.4.8)
  if (factory) dexieOpts.indexedDB = guardedFactory(factory, () => closed); // none: Dexie raises MissingAPIError
  if (opts.IDBKeyRange) dexieOpts.IDBKeyRange = opts.IDBKeyRange;
  const name = opts.name ?? 'baby-tracker';
  const db = new AppDb(name, dexieOpts);

  // A newer app version opened in another tab: finish what is in progress, reads and reopens included, close for good,
  // then reload, or let boot keep the screen (#75, #153). Returning false keeps Dexie from closing the connection first.
  let leaving = false;
  db.on('versionchange', (ev: IDBVersionChangeEvent) => {
    // A connection that arrived after the final close (none should): it must not block the upgrade.
    if (closed) (ev.target as IDBDatabase | null)?.close();
    else if (!leaving) {
      leaving = true;
      void db.writes.whenIdle().then(() => {
        closed = true;
        db.onReopenFailed = undefined; // a refused open from here on is ours, not a failure to report
        db.close();
        if (opts.reload) opts.reload();
        else (globalThis as { location?: { reload?: () => void } }).location?.reload?.();
      });
    }
    return false;
  });
  // 'upgrade' is told once, by whichever comes first: the blocker leaving, or the first version's upgrade when nothing
  // blocked. A listener that fails can't stop the upgrade (design 7.4.2).
  let upgrading = false;
  const tellUpgrade = () => {
    if (upgrading) return;
    upgrading = true;
    try {
      opts.onStep?.('upgrade');
    } catch {
      // Only the screen is lost.
    }
  };
  db.upgradeReport = { upgrading: tellUpgrade, progress: (done) => opts.onProgress?.(done) };

  // Another connection at an older version holds up the upgrade. Recorded, not thrown: it may yet close itself.
  // No return value: false would stop Dexie's event chain.
  db.on('blocked', (ev: IDBVersionChangeEvent) => {
    opts.onStep?.('blocked');
    ev.target?.addEventListener('upgradeneeded', tellUpgrade); // the blocker has gone
  });

  // Dexie reopens a newer database at its installed version when the stores are compatible, so refuse it on every open,
  // before any record is written (N-07, design 7.4.2, ADR 0014).
  db.on('ready', () => checkVersion(db), true); // true: on every open, not only this one

  opts.onStep?.('open');
  // A newer database is refused before Dexie touches it. Only a successful read can refuse: any other failure is left to
  // Dexie, which retries some of them itself.
  const stored = factory ? await readNativeVersion(factory, name).catch(() => 0) : 0;
  if (isNewer(stored)) throw newerDatabase();
  try {
    await db.open();
  } catch (e) {
    throw upgrading && (e as { name?: unknown } | null)?.name !== 'VersionError' ? upgradeFailure(e) : e;
  } finally {
    db.upgradeReport = undefined; // a reopen has no screen to tell
  }
  opts.onStep?.('check');
  if (!(await isSeeded(db))) {
    opts.onStep?.('seed');
    await seed(db);
  }
  db.onReopenFailed = opts.onReopenFailed; // from here on, an open is a reopen
  const persist = requestPersistence(opts.storage, opts.persistTimeoutMs);
  if (opts.awaitPersistence !== false) await persist;
  return db;
}

/** Read-only, so an ordinary boot never waits for another tab's reads (#75). */
function isSeeded(db: AppDb): Promise<boolean> {
  return db.transaction('r', db.deviceMeta, db.places, db.sharedSettings, async () =>
    Boolean(
      (await db.deviceMeta.get('deviceId'))?.value &&
        (await db.places.get('home')) &&
        (await db.sharedSettings.get('homeZone')),
    ),
  );
}

/** Idempotent: creates deviceId, place 'home' and homeZone only where missing. */
async function seed(db: AppDb): Promise<void> {
  await db.transaction('rw', db.deviceMeta, db.places, db.sharedSettings, async () => {
    const now = Date.now();
    let deviceId = (await db.deviceMeta.get('deviceId'))?.value as string | undefined;
    if (!deviceId) {
      deviceId = crypto.randomUUID();
      await db.deviceMeta.put({ key: 'deviceId', value: deviceId });
    }
    if (!(await db.places.get('home'))) {
      await db.places.put({
        id: 'home',
        name: 'Home',
        schemaVersion: SCHEMA_VERSION,
        createdBy: deviceId,
        createdAt: now,
        updatedAt: now,
        rev: null,
        deleted: 0,
        dirty: 1,
        localSeq: 1,
      });
    }
    if (!(await db.sharedSettings.get('homeZone'))) {
      await db.sharedSettings.put({
        key: 'homeZone',
        value: DEFAULT_HOME_ZONE,
        schemaVersion: SCHEMA_VERSION,
        updatedAt: now,
        rev: null,
        dirty: 1,
        localSeq: 1,
      });
    }
  });
}

/** Asks the browser not to evict our data (D-07). The answer is not stored: nothing reads it (#75, ADR 0047). */
async function requestPersistence(storageOpt?: StorageLike, timeoutMs = 1000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const storage =
      storageOpt ?? (typeof navigator !== 'undefined' ? (navigator.storage as StorageLike | undefined) : undefined);
    if (storage && typeof storage.persist === 'function') {
      const timeout = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      });
      await Promise.race([storage.persist(), timeout]);
    }
  } catch {
    // Not available in this context; the app works without it.
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
