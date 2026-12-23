// #112 part 1 / #42 (design data-model-and-storage.md 7.4.2, 7.4.6, 7.4.7; ADR 0049): the stored database version is read
// before Dexie opens, and a database newer than the app is never written to or altered, also when its version rises between
// the read and the open. The check on a reopen is in reopen.test.ts. Synthetic data only.
//
// INTERFACE ASSUMED (design 7.4.2): src/db/open.ts exports readNativeVersion(factory, name) -> Promise<number> (0 = none);
// openDb takes onReopenFailed(error), which is never called while the app is still opening the database.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as openModule from '../../../src/db/open';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { classifyBootError, withWatchdog } from '../../../src/ui/boot-error';
import {
  CURRENT,
  NEWER,
  STORES,
  database,
  failure,
  fakeRequest,
  freshName,
  openApp as open,
  rawUpgrade,
  request,
  snapshot,
  spy,
  type Drop,
} from '../../fixtures/newer-database';
import { createV1Database } from '../../fixtures/schema/v1';
import { createV2Database } from '../../fixtures/schema/v2';
import { drain, hold, openRaw, track, until } from '../../fixtures/second-context';

afterEach(() => vi.useRealTimers());

function readNativeVersion(factory: IDBFactory, name: string): Promise<number> {
  const read = (openModule as unknown as { readNativeVersion?: (f: unknown, n: string) => Promise<number> }).readNativeVersion;
  expect(read, 'src/db/open.ts exports readNativeVersion').toBeTypeOf('function');
  return read!(factory, name);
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

const names = async (factory: IDBFactory) => (await factory.databases()).map((d) => d.name);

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

    const error = await failure(open(s.factory, name, { onReopenFailed: newer, storage: { persist }, awaitPersistence: true, onStep: (x: string) => steps.push(x) }));
    await drain();

    expect(error?.name).toBe('VersionError');
    expect(classifyBootError(error)).toBe('db-too-new');
    expect(await snapshot(factory, name)).toEqual(before);
    expect(s.versions(), 'only the version read: Dexie never opens it').toEqual([undefined]);
    expect(s.log.filter((e) => e.what === 'transaction'), 'no transaction is started on it').toEqual([]);
    expect(s.log.filter((e) => e.what === 'closed'), 'no connection is left open').toHaveLength(1);
    expect(steps).toEqual(['open']);
    expect(persist).not.toHaveBeenCalled();
    expect(newer, 'onReopenFailed is for an app that is already running; at boot the error says it').not.toHaveBeenCalled();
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
    return fakeRequest(fault === 'sends an error event') as never;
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

    const error = await failure(open(s.factory, name, { onReopenFailed: newer }));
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

// ---------------------------------------------------------------- the version rises between the read and the open

/** Another tab's upgrade is requested just ahead of Dexie's own open, after the version read. */
function upgradedBehindTheRead(base: IDBFactory, version: number, drop?: Drop) {
  const s = spy(base);
  const real = s.factory.open.bind(s.factory);
  const done: Promise<void>[] = [];
  s.factory.open = (name: string, asked?: number) => {
    if (asked !== undefined && done.length === 0) done.push(rawUpgrade(base, name, version, drop));
    return real(name, asked);
  };
  return { ...s, upgraded: () => Promise.all(done), requested: () => done.length };
}

describe('N-07.41 the database becomes newer between the version read and the open', () => {
  test.each([
    { what: 'without the places store', drop: 'places' as Drop },
    { what: 'without the dirty index', drop: 'dirtyIndex' as Drop },
    { what: 'with the same stores', drop: undefined },
  ])('N-07.41 a newer database $what: VersionError, and nothing in it has changed', async ({ drop }) => {
    const { factory, name } = await database(CURRENT);
    const expected = await database(CURRENT);
    await rawUpgrade(expected.factory, expected.name, NEWER, drop);
    const s = upgradedBehindTheRead(factory, NEWER, drop);
    const reopenFailed = vi.fn();

    const error = await failure(open(s.factory, name, { onReopenFailed: reopenFailed }));
    await s.upgraded();
    await drain();

    expect(s.requested(), 'the upgrade got in between').toBe(1);
    expect(s.versions()[0], 'the version was read first').toBeUndefined();
    expect(error?.name).toBe('VersionError');
    expect(await snapshot(factory, name)).toEqual(await snapshot(expected.factory, expected.name));
    expect(s.log.filter((e) => e.what === 'transaction' && e.mode === 'readwrite')).toEqual([]);
    expect(reopenFailed).not.toHaveBeenCalled();
  });

  test('N-07.41 control: a current database that lacks an index is still patched (30 to 31) and opens with its records', async () => {
    const { factory, name } = await database(CURRENT, 'runningIndex');
    const before = await snapshot(factory, name);

    const db = await open(factory, name);

    expect(db.backendDB().version).toBe(CURRENT + 1);
    db.close();
    const after = await snapshot(factory, name);
    expect(after.stores.entries!.indexes).toContain('running');
    for (const store of STORES) expect(after.stores[store]!.rows, store).toEqual(before.stores[store]!.rows);
  });
});
