// #112 part 1 / #42 (design data-model-and-storage.md 7.4.2, 7.4.6, 7.4.7; ADR 0049): the stored database version is read
// before Dexie opens, it is checked again on every open, and a database newer than the app is never written to or altered.
// One fake IDBFactory per test; a wrapper around it records what the app opens, closes and starts. Synthetic data only.
//
// INTERFACE ASSUMED (design 7.4.2): src/db/open.ts exports readNativeVersion(factory, name) -> Promise<number> (0 = none);
// openDb takes onNewerData(); db.writes has failed(), the number of rw transactions that have rejected.
import { IDBFactory, IDBKeyRange, forceCloseDatabase } from 'fake-indexeddb';
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import * as openModule from '../../../src/db/open';
import { openDb } from '../../../src/db/open';
import { createPendingWrites } from '../../../src/db/pending-writes';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import type { AppDb } from '../../../src/db/schema';
import { defaultDeps } from '../../../src/repo/deps';
import { createEntryRepository } from '../../../src/repo/entries';
import { classifyBootError, withWatchdog } from '../../../src/ui/boot-error';
import { createV1Database } from '../../fixtures/schema/v1';
import { createV2Database } from '../../fixtures/schema/v2';
import { drain, hold, openRaw, track, until } from '../../fixtures/second-context';

const CURRENT = SCHEMA_VERSION * 10; // Dexie's native version
const NEWER = (SCHEMA_VERSION + 1) * 10;
const STORES = ['deviceMeta', 'entries', 'places', 'sharedSettings'];

let n = 0;
const freshName = () => `version-read-${++n}`;

afterEach(() => vi.useRealTimers());

function readNativeVersion(factory: IDBFactory, name: string): Promise<number> {
  const read = (openModule as unknown as { readNativeVersion?: (f: unknown, n: string) => Promise<number> }).readNativeVersion;
  expect(read, 'src/db/open.ts exports readNativeVersion').toBeTypeOf('function');
  return read!(factory, name);
}

function open(factory: unknown, name: string, extra: Record<string, unknown> = {}): Promise<AppDb> {
  const opening = openDb({ name, indexedDB: factory as never, IDBKeyRange, awaitPersistence: false, ...extra });
  opening.then(
    (db) => onTestFinished(() => db.close()),
    () => {},
  );
  return opening;
}
const failure = (p: Promise<unknown>) =>
  p.then(
    () => undefined,
    (e: unknown) => e as { name?: string },
  );

// ---------------------------------------------------------------- what the app does with the factory

type Event_ =
  | { what: 'open'; id: number; version: number | undefined }
  | { what: 'closed'; id: number }
  | { what: 'transaction'; id: number; mode: string };

function spy(base: IDBFactory) {
  const log: Event_[] = [];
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
  const opens = () => log.filter((e): e is Extract<Event_, { what: 'open' }> => e.what === 'open');
  return { factory, log, opens, versions: () => opens().map((e) => e.version) };
}

/** The first open carries no version (it can't upgrade or block), and it is closed before Dexie's own open. */
function expectReadFirst(s: ReturnType<typeof spy>, hasDatabase = true) {
  expect(s.versions()[0], 'the first open is the version read, without a version').toBeUndefined();
  expect(s.versions().slice(1), "then Dexie's open, at the app's version").toEqual([CURRENT]);
  if (!hasDatabase) return;
  const closed = s.log.findIndex((e) => e.what === 'closed' && e.id === 1);
  const second = s.log.findIndex((e) => e.what === 'open' && e.id === 2);
  expect(closed, "the read's connection is closed").toBeGreaterThan(-1);
  expect(closed, "closed before Dexie opens").toBeLessThan(second);
}

// ---------------------------------------------------------------- raw databases

interface Snapshot {
  version: number;
  stores: Record<string, { keyPath: unknown; indexes: string[]; rows: unknown[] }>;
}

const request = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(new Error('raw request failed'));
  });

/** Native version, stores, indexes and records, without going through the app or Dexie. */
async function snapshot(factory: IDBFactory, name: string): Promise<Snapshot> {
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
const names = async (factory: IDBFactory) => (await factory.databases()).map((d) => d.name);

type Drop = 'places' | 'dirtyIndex';

const rows = (version: number) => ({
  entries: [
    { id: '11111111-1111-4111-8111-111111111111', kind: 'diaper', schemaVersion: version, start: Date.UTC(2027, 0, 16, 2, 0), running: 0, deleted: 0, details: { type: 'wet' }, addedByTheNewerApp: 'x', dirty: 1, localSeq: 1 },
    { id: '22222222-2222-4222-8222-222222222222', kind: 'sleep', schemaVersion: version, start: Date.UTC(2027, 0, 16, 1, 0), running: 1, deleted: 0, dirty: 1, localSeq: 2 },
  ],
  places: [{ id: 'home', name: 'Home', schemaVersion: version, deleted: 0, dirty: 0, localSeq: 1 }],
  sharedSettings: [{ key: 'homeZone', value: 'America/Chicago', schemaVersion: version, dirty: 0, localSeq: 1 }],
  deviceMeta: [{ key: 'deviceId', value: 'device-synthetic' }],
});

/** Raw upgrade to `version`; from nothing it creates the app's layout. `drop` leaves out what a newer app removed. */
async function rawUpgrade(factory: IDBFactory, name: string, version: number, drop?: Drop): Promise<void> {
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
      for (const [store, list] of Object.entries(rows(version / 10))) for (const row of list) tx.objectStore(store).put(row);
    }
    if (drop === 'places') db.deleteObjectStore('places');
    if (drop === 'dirtyIndex') tx.objectStore('entries').deleteIndex('dirty');
  };
  await new Promise<void>((resolve, reject) => {
    req.onerror = () => reject(new Error('raw upgrade failed'));
    req.onsuccess = () => {
      req.result.close();
      resolve();
    };
  });
}

async function database(version: number, drop?: Drop) {
  const factory = new IDBFactory();
  const name = freshName();
  await rawUpgrade(factory, name, version, drop);
  return { factory, name };
}

// ---------------------------------------------------------------- the version read

describe('N-07.15 the version read before Dexie opens', () => {
  test('N-07.15 with no database readNativeVersion returns 0 and leaves none behind', async () => {
    const factory = new IDBFactory();
    const name = freshName();

    expect(await readNativeVersion(factory, name)).toBe(0);
    await drain();
    expect(await names(factory)).toEqual([]);
  });

  test.each([
    { what: 'an older (v2) database', version: 20 },
    { what: 'a current database', version: CURRENT },
    { what: 'a patched current database', version: CURRENT + 1 },
    { what: 'a newer database', version: NEWER },
  ])('N-07.15 readNativeVersion reports $what as $version and changes nothing', async ({ version }) => {
    const { factory, name } = await database(version);
    const before = await snapshot(factory, name);
    const s = spy(factory);

    expect(await readNativeVersion(s.factory as never, name)).toBe(version);

    expect(s.versions()).toEqual([undefined]);
    expect(s.log.filter((e) => e.what === 'closed'), 'its connection is closed').toHaveLength(1);
    expect(s.log.filter((e) => e.what === 'transaction')).toEqual([]);
    expect(await snapshot(factory, name)).toEqual(before);
  });

  test('N-07.15 no database yet: openDb reads first, then creates it at the current version and seeds it', async () => {
    const factory = new IDBFactory();
    const name = freshName();
    const s = spy(factory);
    const steps: string[] = [];

    const db = await open(s.factory, name, { onStep: (x: string) => steps.push(x) });

    expectReadFirst(s, false);
    expect(steps).toEqual(['open', 'check', 'seed']);
    expect((await db.places.get('home'))?.name).toBe('Home');
    expect((await db.sharedSettings.get('homeZone'))?.value).toBe('America/New_York');
    expect((await db.deviceMeta.get('deviceId'))?.value).toBeTruthy();
    expect(db.backendDB().version).toBe(CURRENT);
  });

  test("N-07.15 the check itself creates nothing: with Dexie's own open failing, no database is left behind", async () => {
    const factory = new IDBFactory();
    const name = freshName();
    const s = spy(factory);
    const open_ = s.factory.open.bind(s.factory);
    s.factory.open = (nm: string, version?: number) => {
      if (version !== undefined) throw new DOMException('synthetic', 'InvalidStateError');
      return open_(nm, version);
    };

    expect(await failure(open(s.factory, name))).toBeDefined();
    await drain();

    expect(s.versions(), 'the version was read').toContain(undefined);
    expect(await names(factory)).toEqual([]);
  });

  test('N-07.15 the same version: the database opens, no upgrade or block, and every record is unchanged', async () => {
    const { factory, name } = await database(CURRENT);
    const before = await snapshot(factory, name);
    const s = spy(factory);
    const steps: string[] = [];

    const db = await open(s.factory, name, { onStep: (x: string) => steps.push(x) });

    expectReadFirst(s);
    expect(steps).toEqual(['open', 'check']);
    db.close();
    expect(await snapshot(factory, name)).toEqual(before);
  });

  test.each([
    { from: 1, create: createV1Database },
    { from: 2, create: createV2Database },
  ])('N-07.15 an older (v$from) database is read, then upgraded: every record kept, only schemaVersion changed', async ({ create }) => {
    const factory = new IDBFactory();
    const name = freshName();
    await create(factory, name);
    const before = await snapshot(factory, name);
    const s = spy(factory);
    const steps: string[] = [];

    const db = await open(s.factory, name, { onStep: (x: string) => steps.push(x) });
    db.close();

    expectReadFirst(s);
    expect(steps, "the read's own connection blocks nothing").not.toContain('blocked');
    const after = await snapshot(factory, name);
    expect(after.version).toBe(CURRENT);
    expect(before.stores.entries!.rows.length).toBeGreaterThan(0);
    for (const store of STORES) {
      const stamped = before.stores[store]!.rows.map((r) => (store === 'deviceMeta' ? r : { ...(r as object), schemaVersion: SCHEMA_VERSION }));
      expect(after.stores[store]!.rows, store).toEqual(stamped);
    }
  });
});

// ---------------------------------------------------------------- newer than the app

describe('N-07.14 a newer database is refused before Dexie opens it', () => {
  test.each([
    { what: 'the same stores', drop: undefined },
    { what: 'no places store', drop: 'places' as Drop },
    { what: 'no dirty index on entries', drop: 'dirtyIndex' as Drop },
  ])('N-07.14 a newer database with $what: VersionError, and its version, stores, indexes and records are unchanged', async ({ drop }) => {
    const { factory, name } = await database(NEWER, drop);
    const before = await snapshot(factory, name);
    const s = spy(factory);
    const newer = vi.fn();
    const persist = vi.fn(async () => true);
    const steps: string[] = [];

    const error = await failure(open(s.factory, name, { onNewerData: newer, storage: { persist }, awaitPersistence: true, onStep: (x: string) => steps.push(x) }));
    await drain();

    expect(error?.name).toBe('VersionError');
    expect(classifyBootError(error)).toBe('db-too-new');
    expect(await snapshot(factory, name)).toEqual(before);
    expect(s.versions(), 'only the version read: Dexie never opens it').toEqual([undefined]);
    expect(s.log.filter((e) => e.what === 'transaction'), 'no transaction is started on it').toEqual([]);
    expect(s.log.filter((e) => e.what === 'closed'), 'no connection is left open').toHaveLength(1);
    expect(steps).toEqual(['open']);
    expect(persist).not.toHaveBeenCalled();
    expect(newer, 'onNewerData is for an app that is already running; at boot the error says it').not.toHaveBeenCalled();
  });

  test('N-07.14 another tab holds a write transaction on the newer database: refused at once, not after the hold, nothing changed', async () => {
    const { factory, name } = await database(NEWER);
    const before = await snapshot(factory, name);
    const other = await hold(factory, name, STORES, 'readwrite');
    const s = spy(factory);

    const opening = track(open(s.factory, name));
    await until(() => opening.state !== 'pending', 'openDb settles while the other tab still holds');

    expect((opening.error as { name?: string })?.name).toBe('VersionError');
    expect(s.versions()).toEqual([undefined]);
    await other.close();
    expect(await snapshot(factory, name)).toEqual(before);
  });

  test("N-07.14 another tab's upgrade to a newer version is still waiting: openDb waits for it, then refuses, without opening at its own version", async () => {
    const { factory, name } = await database(CURRENT);
    const stored = (await snapshot(factory, name)).stores;
    const oldTab = await openRaw(factory, name); // no versionchange handler: it holds the upgrade up
    const upgraded = rawUpgrade(factory, name, NEWER);
    const s = spy(factory);

    const opening = track(open(s.factory, name));
    await drain();
    expect(opening.state).toBe('pending');
    oldTab.close();
    await upgraded;
    await until(() => opening.state !== 'pending', 'openDb settles after the other upgrade');

    expect((opening.error as { name?: string })?.name).toBe('VersionError');
    expect(s.versions()).toEqual([undefined]);
    const after = await snapshot(factory, name);
    expect(after.version).toBe(NEWER);
    expect(after.stores).toEqual(stored);
  });

  test('N-07.15 another tab holds an older database open: the read does not get in the way, blocked is still reported and nothing changes until it closes', async () => {
    const factory = new IDBFactory();
    const name = freshName();
    await createV2Database(factory, name);
    const older = await openRaw(factory, name);
    const s = spy(factory);
    const steps: string[] = [];

    const opening = track(open(s.factory, name, { onStep: (x: string) => steps.push(x) }));
    await until(() => steps.includes('blocked'), 'openDb reports the blocked step');

    expect(s.versions()).toEqual([undefined, CURRENT]);
    expect(older.version).toBe(20);
    const held = await request(older.transaction('entries', 'readonly').objectStore('entries').getAll());
    expect((held as { schemaVersion: number }[]).every((r) => r.schemaVersion === 2)).toBe(true);
    older.close();
    await until(() => opening.state !== 'pending', 'openDb settles once the older tab has gone');
    expect(opening.state).toBe('resolved');
  });
});

// ---------------------------------------------------------------- a read that fails or never answers

type ReadFault = 'throws' | 'sends an error event' | 'never answers';

/** The first open without a version fails; every other call is the real factory's. */
function faulty(base: IDBFactory, fault: ReadFault) {
  const s = spy(base);
  const real = s.factory.open.bind(s.factory);
  const hit = { reads: 0, first: undefined as { version: number | undefined } | undefined };
  s.factory.open = (name: string, version?: number) => {
    hit.first ??= { version };
    if (version !== undefined || hit.reads > 0) return real(name, version);
    hit.reads += 1;
    if (fault === 'throws') throw new DOMException('synthetic', 'UnknownError');
    const req = new EventTarget() as unknown as IDBOpenDBRequest;
    if (fault === 'sends an error event') {
      Object.defineProperty(req, 'error', { value: new DOMException('synthetic', 'UnknownError') });
      setImmediate(() => {
        const event = new Event('error', { cancelable: true });
        req.dispatchEvent(event);
        req.onerror?.(event);
      });
    }
    return req as never;
  };
  return { ...s, hit };
}

describe('N-07.33 a version that cannot be read', () => {
  test.each(['throws', 'sends an error event'] as const)('N-07.33 a read that %s goes on to Dexie: the database opens with every record as it was', async (fault) => {
    const { factory, name } = await database(CURRENT);
    const before = await snapshot(factory, name);
    const s = faulty(factory, fault);

    const db = await open(s.factory, name);
    db.close();

    expect(s.hit.first, 'the version read comes first, and it was the one that failed').toEqual({ version: undefined });
    expect(s.hit.reads).toBe(1);
    expect(await snapshot(factory, name)).toEqual(before);
  });

  test.each(['throws', 'sends an error event'] as const)('N-07.33 a read that %s on a newer database: the check on open still refuses it and nothing is written', async (fault) => {
    const { factory, name } = await database(NEWER);
    const before = await snapshot(factory, name);
    const s = faulty(factory, fault);
    const newer = vi.fn();

    const error = await failure(open(s.factory, name, { onNewerData: newer }));
    await drain();

    expect(s.hit.first, 'the fault is in the version read, which comes first').toEqual({ version: undefined });
    expect(error?.name).toBe('VersionError');
    expect(s.log.filter((e) => e.what === 'transaction' && e.mode === 'readwrite')).toEqual([]);
    expect(newer).not.toHaveBeenCalled();
    expect(await snapshot(factory, name)).toEqual(before);
  });

  test('N-07.33 a read that never answers is caught by the boot watchdog as db-timeout (open), and nothing changes', async () => {
    const { factory, name } = await database(CURRENT);
    const before = await snapshot(factory, name);
    const s = faulty(factory, 'never answers');
    const steps: string[] = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const booting = track(withWatchdog(open(s.factory, name, { onStep: (x: string) => steps.push(x) }), 4000, () => steps.at(-1) as never));
    await until(() => s.hit.reads === 1 || booting.state !== 'pending', 'the version is read');
    await drain();
    expect(booting.state).toBe('pending');
    await vi.advanceTimersByTimeAsync(4000);
    await until(() => booting.state !== 'pending', 'the watchdog fires');

    expect(booting.error).toMatchObject({ name: 'BootTimeoutError', step: 'open' });
    expect(classifyBootError(booting.error)).toBe('db-timeout');
    vi.useRealTimers();
    expect(await snapshot(factory, name)).toEqual(before);
  });
});

// ---------------------------------------------------------------- the check on every open

/** The app is running; the browser then closes its connection (a page in the background). */
async function running() {
  const { factory, name } = await database(CURRENT);
  const newer = vi.fn();
  const failedAtNotice: (number | undefined)[] = [];
  let db!: AppDb;
  db = await open(factory, name, {
    onNewerData: () => {
      newer();
      failedAtNotice.push((db.writes as unknown as { failed?: () => number }).failed?.());
    },
  });
  const connection = db.backendDB();
  const closedByBrowser = async () => {
    forceCloseDatabase(connection as never);
    await until(() => !db.isOpen(), 'the app learns that the connection closed');
  };
  const repo = createEntryRepository(db, defaultDeps('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
  return { factory, name, db, repo, newer, failedAtNotice, closedByBrowser };
}

const failedCount = (db: AppDb) => {
  const writes = db.writes as unknown as { failed?: () => number };
  expect(writes.failed, 'db.writes.failed()').toBeTypeOf('function');
  return writes.failed!();
};

describe('N-07.36 the check is repeated when Dexie reopens a connection the browser closed', () => {
  test('N-07.36 a read after the database became newer is refused: onNewerData once, nothing written, no connection left in the newer app’s way', async () => {
    const app = await running();
    await app.closedByBrowser();
    await rawUpgrade(app.factory, app.name, NEWER);
    const before = await snapshot(app.factory, app.name);

    expect(await failure(app.db.entries.toArray()), 'the read is refused').toBeDefined();
    await drain();
    expect(await failure(app.repo.create({ kind: 'diaper', details: { type: 'wet' } })), 'nothing can be saved afterwards either').toBeDefined();
    await drain();

    expect(app.newer).toHaveBeenCalledTimes(1);
    expect(app.db.isOpen()).toBe(false);
    expect(await snapshot(app.factory, app.name)).toEqual(before);
    // A later version of the newer app upgrades without being blocked.
    await rawUpgrade(app.factory, app.name, NEWER + 10);
  });

  test('N-07.36 a save that causes the reopen is refused and stored nowhere; onNewerData comes before the save is counted as failed', async () => {
    const app = await running();
    await app.closedByBrowser();
    await rawUpgrade(app.factory, app.name, NEWER);
    const before = await snapshot(app.factory, app.name);
    expect(failedCount(app.db)).toBe(0);

    expect(await failure(app.repo.create({ kind: 'diaper', details: { type: 'wet' } }))).toBeDefined();
    await app.db.writes.whenIdle();
    await drain();

    expect(app.newer).toHaveBeenCalledTimes(1);
    // The order the app relies on (design 7.4.2): failed() read in onNewerData, then whenIdle(), shows the lost save.
    expect(app.failedAtNotice).toEqual([0]);
    expect(failedCount(app.db)).toBe(1);
    expect(await snapshot(app.factory, app.name)).toEqual(before);
  });

  test.each([
    { what: 'no places store', drop: 'places' as Drop },
    { what: 'no dirty index on entries', drop: 'dirtyIndex' as Drop },
  ])('N-07.36 reopening a newer database with $what leaves its version, stores, indexes and records unchanged', async ({ drop }) => {
    const app = await running();
    await app.closedByBrowser();
    await rawUpgrade(app.factory, app.name, NEWER, drop);
    const before = await snapshot(app.factory, app.name);

    expect(await failure(app.db.entries.toArray()), 'the read is refused').toBeDefined();
    await drain();

    expect(app.newer).toHaveBeenCalledTimes(1);
    expect(await snapshot(app.factory, app.name)).toEqual(before);
  });

  test('N-07.36 control: closed by the browser and still the same version (back from the background): the app reads and saves as before', async () => {
    const app = await running();
    const before = await snapshot(app.factory, app.name);
    await app.closedByBrowser();

    expect(await app.db.entries.count()).toBe(2);
    await app.repo.create({ kind: 'diaper', details: { type: 'wet' } });

    expect(app.newer).not.toHaveBeenCalled();
    const after = await snapshot(app.factory, app.name);
    expect(after.stores.entries!.rows).toHaveLength(3);
    expect(after.stores.entries!.rows).toEqual(expect.arrayContaining(before.stores.entries!.rows));
  });
});

describe('N-07.38 the app can tell that a save has just failed', () => {
  test('N-07.38 db.writes.failed() counts rejected rw transactions and nothing else', async () => {
    const writes = createPendingWrites() as ReturnType<typeof createPendingWrites> & { failed?: () => number };
    expect(writes.failed, 'PendingWrites.failed()').toBeTypeOf('function');
    expect(writes.failed!()).toBe(0);

    writes.track(Promise.resolve());
    const one = Promise.reject(new Error('synthetic'));
    writes.track(one);
    const two = Promise.reject(new Error('synthetic'));
    writes.track(two);
    await writes.whenIdle();

    expect(writes.failed!()).toBe(2);
    expect(writes.pending()).toBe(0);
  });
});
