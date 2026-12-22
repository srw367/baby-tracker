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
}

/** A fixed word, never data (P-09). */
export type OpenStep = 'open' | 'blocked' | 'upgrade' | 'check' | 'seed';

export type StorageLike = { persist(): Promise<boolean> };

export async function openDb(opts: OpenDbOptions = {}): Promise<AppDb> {
  // No query-result cache: every live query reads the store. The cache would serve a stale answer to a read of the same range
  // when a record was written outside Dexie (a second tab's raw write, the Playwright seeds), and saves nothing at this size.
  const dexieOpts: DexieOptions = { cache: 'disabled' };
  if (opts.indexedDB) dexieOpts.indexedDB = opts.indexedDB;
  if (opts.IDBKeyRange) dexieOpts.IDBKeyRange = opts.IDBKeyRange;
  const db = new AppDb(opts.name ?? 'baby-tracker', dexieOpts);

  // A newer app version opened in another tab: let go of the database and reload, once no write is waiting (#75).
  // Returning false keeps Dexie from closing the connection first.
  let leaving = false;
  db.on('versionchange', () => {
    if (!leaving) {
      leaving = true;
      void db.writes.whenIdle().then(() => {
        db.close();
        const loc = (globalThis as { location?: { reload?: () => void } }).location;
        loc?.reload?.();
      });
    }
    return false;
  });
  // Another connection at an older version holds up the upgrade. Recorded, not thrown: it may yet close itself.
  // No return value: false would stop Dexie's event chain.
  db.on('blocked', (ev: IDBVersionChangeEvent) => {
    opts.onStep?.('blocked');
    ev.target?.addEventListener('upgradeneeded', () => opts.onStep?.('upgrade')); // the blocker has gone
  });

  opts.onStep?.('open');
  await db.open();
  // Dexie reopens a newer database at its installed version when the stores are compatible, so
  // refuse it here, before any record is written (N-07, design 7.3.1, ADR 0014). Dexie's native
  // IndexedDB version is 10 x its version number; a schema patch of the same major can make it
  // 11-19, which must still open, so compare the floor.
  if (Math.floor(db.backendDB().version / 10) > SCHEMA_VERSION) {
    db.close();
    throw new Dexie.VersionError('Database is newer than this app');
  }
  opts.onStep?.('check');
  if (!(await isSeeded(db))) {
    opts.onStep?.('seed');
    await seed(db);
  }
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
