// #112 part 1 (design data-model-and-storage.md 7.4.2 "A reopen that fails", 7.4.6; ADR 0049): after the browser closes the
// connection, Dexie opens again at the next read or write. That open is checked like the first, and if it fails the app is
// told once, before any waiting reload can run. Nothing newer is changed. Synthetic data only.
//
// INTERFACE ASSUMED (design 7.4.2): openDb takes onReopenFailed(error) and reload(); reload() replaces location.reload for a
// version change. The app's rule "a reload that is not a tap is dropped once a reopen has failed" (boot's autoReload) is
// stood in for here; the WebKit tests check the real one.
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import type { AppDb } from '../../../src/db/schema';
import { defaultDeps } from '../../../src/repo/deps';
import { createEntryRepository } from '../../../src/repo/entries';
import { createSettingsRepository } from '../../../src/repo/settings';
import { createUpdateClient } from '../../../src/sw/client';
import { classifyBootError } from '../../../src/ui/boot-error';
import { resolveLocation } from '../../../src/ui/view/entry-form-vm';
import {
  CURRENT,
  NEWER,
  database,
  failure,
  fakeRequest,
  openApp,
  rawUpgrade,
  snapshot,
  spy,
  type Drop,
} from '../../fixtures/newer-database';
import { drain, hold, openRaw, track, until } from '../../fixtures/second-context';

const DEVICE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DIAPER = { kind: 'diaper', details: { type: 'wet' } } as const;

afterEach(() => vi.unstubAllGlobals());

const repos = (db: AppDb) => ({ entries: createEntryRepository(db, defaultDeps(DEVICE)), settings: createSettingsRepository(db, defaultDeps(DEVICE)) });

/** The app is running on `base` (a current database). */
async function running(extra: Record<string, unknown> = {}) {
  const { factory, name } = await database(CURRENT);
  const s = spy(factory);
  const reopenFailed = vi.fn<(error?: unknown) => void>();
  const db = await openApp(s.factory, name, { onReopenFailed: reopenFailed, ...extra });
  /** The browser closes the connection, as it may for a page in the background. */
  const closedByBrowser = async () => {
    forceCloseDatabase(db.backendDB() as never);
    await until(() => !db.isOpen(), 'the app learns that the connection closed');
  };
  return { factory, name, s, db, reopenFailed, closedByBrowser, ...repos(db) };
}

const errorName = (mock: { mock: { calls: unknown[][] } }) => (mock.mock.calls[0]?.[0] as { name?: string } | undefined)?.name;

// ---------------------------------------------------------------- N-07.36

describe('N-07.36 the check is repeated when Dexie reopens a connection the browser closed', () => {
  test('N-07.36 a read after the database became newer is refused: onReopenFailed once with a VersionError, nothing written, the newer app is not blocked', async () => {
    const app = await running();
    await app.closedByBrowser();
    await rawUpgrade(app.factory, app.name, NEWER);
    const before = await snapshot(app.factory, app.name);

    expect(await failure(app.db.entries.toArray()), 'the read is refused').toBeDefined();
    await drain();
    expect(await failure(app.entries.create(DIAPER)), 'nothing can be saved afterwards').toBeDefined();
    expect(await failure(app.db.entries.toArray()), 'or read').toBeDefined();
    await drain();

    expect(app.reopenFailed).toHaveBeenCalledTimes(1);
    expect(errorName(app.reopenFailed)).toBe('VersionError');
    expect(classifyBootError(app.reopenFailed.mock.calls[0]![0])).toBe('db-too-new');
    expect(app.db.isOpen()).toBe(false);
    expect(await snapshot(app.factory, app.name)).toEqual(before);
    await rawUpgrade(app.factory, app.name, NEWER + 10);
  });

  test('N-07.36 a save that causes the reopen: onReopenFailed is called before db.writes.whenIdle() resolves, and nothing is stored', async () => {
    const app = await running();
    await app.closedByBrowser();
    await rawUpgrade(app.factory, app.name, NEWER);
    const before = await snapshot(app.factory, app.name);

    const save = track(app.entries.create(DIAPER));
    const callsWhenIdle = track(app.db.writes.whenIdle().then(() => app.reopenFailed.mock.calls.length));
    await until(() => save.state !== 'pending' && callsWhenIdle.state !== 'pending', 'the save fails and the app is idle');

    expect(save.state).toBe('rejected');
    expect(callsWhenIdle.value, 'a reload waiting for idle must already know').toBe(1);
    await drain();
    expect(app.reopenFailed).toHaveBeenCalledTimes(1);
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

    expect(app.reopenFailed).toHaveBeenCalledTimes(1);
    expect(errorName(app.reopenFailed)).toBe('VersionError');
    expect(await snapshot(app.factory, app.name)).toEqual(before);
  });

  test('N-07.36 control: closed by the browser and still the same version (back from the background): the app reads and saves as before', async () => {
    const app = await running();
    const before = await snapshot(app.factory, app.name);
    await app.closedByBrowser();

    expect(await app.db.entries.count()).toBe(2);
    await app.entries.create(DIAPER);

    expect(app.reopenFailed).not.toHaveBeenCalled();
    const after = await snapshot(app.factory, app.name);
    expect(after.stores.entries!.rows).toHaveLength(3);
    expect(after.stores.entries!.rows).toEqual(expect.arrayContaining(before.stores.entries!.rows));
  });
});

// ---------------------------------------------------------------- N-07.43

type Fault = 'the connection closes again before the check' | 'the open request throws' | 'the open request sends an error event';

/** From `arm()` on, Dexie's own opens go wrong in one way. */
function breakReopen(app: Awaited<ReturnType<typeof running>>, fault: Fault) {
  const real = app.s.factory.open.bind(app.s.factory);
  const state = { armed: false, hits: 0 };
  app.s.factory.open = (name: string, version?: number) => {
    if (!state.armed || version === undefined) return real(name, version);
    if (fault === 'the open request throws') {
      state.hits += 1;
      throw new DOMException('synthetic', 'UnknownError');
    }
    if (fault === 'the open request sends an error event') {
      state.hits += 1;
      return fakeRequest(true) as never;
    }
    const req = real(name, version);
    req.addEventListener('success', () => {
      // Closed as Dexie puts its close handler in place, which is before its check of the open. It has to be synchronous:
      // Dexie runs the rest of the open, the check included, inside this same success event.
      const db = req.result as unknown as IDBDatabase;
      let handler: ((e: Event) => void) | null = null;
      Object.defineProperty(db, 'onclose', {
        configurable: true,
        get: () => handler,
        set(fn: (e: Event) => void) {
          handler = fn;
          state.hits += 1;
          db.close();
          fn.call(db, new Event('close'));
        },
      });
    });
    return req;
  };
  return state;
}

describe('N-07.43 a reopen that fails for another cause', () => {
  test.each([
    'the connection closes again before the check',
    'the open request throws',
    'the open request sends an error event',
  ] as const)('N-07.43 %s: one onReopenFailed, the save reports failure, nothing is written, no retry, and a fresh start has the same records', async (fault) => {
    const app = await running();
    const before = await snapshot(app.factory, app.name);
    await app.closedByBrowser();
    const broken = breakReopen(app, fault);
    broken.armed = true;

    expect(await failure(app.entries.create(DIAPER)), 'the save reports failure').toBeDefined();
    await drain();

    expect(broken.hits, 'the fault was met').toBeGreaterThan(0);
    expect(app.reopenFailed).toHaveBeenCalledTimes(1);
    expect(errorName(app.reopenFailed)).not.toBe('TypeError');

    broken.armed = false; // the cause has passed; only a reload tries again
    const opens = app.s.opens().length;
    expect(await failure(app.entries.create(DIAPER))).toBeDefined();
    expect(await failure(app.db.entries.toArray())).toBeDefined();
    await drain();
    expect(app.s.opens(), 'no further open this session').toHaveLength(opens);
    expect(app.reopenFailed).toHaveBeenCalledTimes(1);
    expect(await snapshot(app.factory, app.name)).toEqual(before);

    const again = await openApp(app.factory, app.name);
    expect(await again.entries.count()).toBe(2);
    again.close();
    expect(await snapshot(app.factory, app.name)).toEqual(before);
  });
});

// ---------------------------------------------------------------- N-07.42

/** A reload as boot gives it out: dropped once a reopen has failed. `events` keeps the order. */
function gate() {
  const events: string[] = [];
  let failed = false;
  const reload = vi.fn();
  return {
    events,
    reload,
    onReopenFailed: () => {
      failed = true;
      events.push('reopen failed');
    },
    autoReload: () => {
      events.push('reload asked');
      if (!failed) reload();
    },
  };
}

/** A save of two steps, as a diaper at a typed new place: the browser closes the connection between them. */
async function twoSteps(db: AppDb, between: () => void) {
  const { entries, settings } = repos(db);
  const location = await resolveLocation({ kind: 'new', name: 'Clinic' }, settings);
  between();
  await entries.create({ ...DIAPER, location });
}

const names = (rows: unknown[]) => (rows as { name: string }[]).map((r) => r.name);

describe('N-07.42 a waiting reload is cancelled by a failed reopen', () => {
  test('N-07.42 a newer version asked during a save of two steps: the connection closes between them and the second is refused; no reload', async () => {
    const own = vi.fn();
    vi.stubGlobal('location', { reload: own });
    const g = gate();
    const { factory, name } = await database(CURRENT);
    const db = await openApp(factory, name, { reload: g.autoReload, onReopenFailed: g.onReopenFailed });
    const lock = await hold(factory, name, ['places'], 'readonly');
    const connection = db.backendDB();

    const save = track(twoSteps(db, () => forceCloseDatabase(connection as never)));
    await drain();
    const newer = track(rawUpgrade(factory, name, NEWER)); // versionchange reaches the app while step one waits
    await drain();
    expect(g.events).toEqual([]);
    await lock.close();
    await until(() => save.state !== 'pending' && newer.state !== 'pending', 'both finish');
    await drain();

    expect(save.state).toBe('rejected');
    expect(g.events[0], 'the failure is known before any reload is asked for').toBe('reopen failed');
    expect(g.events.filter((e) => e === 'reopen failed')).toHaveLength(1);
    expect(g.reload).not.toHaveBeenCalled();
    expect(own, 'location.reload is not used past the given one').not.toHaveBeenCalled();
    const after = await snapshot(factory, name);
    expect(names(after.stores.places!.rows)).toContain('Clinic');
    expect(after.stores.entries!.rows, 'the second step stored nothing').toHaveLength(2);
  });

  test("N-07.42 an app update's reload waiting on the same save is cancelled too", async () => {
    const g = gate();
    const { factory, name } = await database(CURRENT);
    const db = await openApp(factory, name, { reload: g.autoReload, onReopenFailed: g.onReopenFailed });
    let controllerChange = () => {};
    const client = createUpdateClient({
      container: {
        controller: {},
        getRegistration: async () => ({ waiting: { postMessage: () => {} }, update: async () => {}, addEventListener: () => {} }),
        addEventListener: (_t: string, cb: () => void) => void (controllerChange = cb),
        removeEventListener: () => {},
      },
      session: { getItem: () => null, setItem: () => {} },
      reload: g.autoReload,
      now: () => 1_000_000,
      forms: { register: () => () => {}, anyDirty: () => false },
      screen: () => 'main',
      writes: db.writes,
    } as never);
    await client.refresh();
    await client.apply();
    const lock = await hold(factory, name, ['places'], 'readonly');
    const connection = db.backendDB();
    let newer: Promise<void> | undefined;

    const save = track(
      twoSteps(db, () => {
        forceCloseDatabase(connection as never);
        newer = rawUpgrade(factory, name, NEWER);
      }),
    );
    await drain();
    controllerChange(); // the new worker takes over while step one waits
    await drain();
    expect(g.events).toEqual([]);
    await lock.close();
    await until(() => save.state !== 'pending', 'the save fails');
    await newer;
    await until(() => g.events.includes('reload asked'), 'the update client asks for its reload');
    await drain();

    expect(save.state).toBe('rejected');
    expect(g.events).toEqual(['reopen failed', 'reload asked']);
    expect(g.reload).not.toHaveBeenCalled();
    expect((await snapshot(factory, name)).stores.entries!.rows).toHaveLength(2);
  });

  test('N-07.42 with no failed reopen, a newer version reloads exactly once through the given reload, not location.reload', async () => {
    const own = vi.fn();
    vi.stubGlobal('location', { reload: own });
    const g = gate();
    const { factory, name } = await database(CURRENT);
    await openApp(factory, name, { reload: g.autoReload, onReopenFailed: g.onReopenFailed });
    const before = await snapshot(factory, name);

    const newer = track(openRaw(factory, name, NEWER));
    await until(() => newer.state !== 'pending', 'the newer version opens');
    newer.value!.close();
    await drain();

    expect(g.reload).toHaveBeenCalledTimes(1);
    expect(own).not.toHaveBeenCalled();
    expect(g.events).toEqual(['reload asked']);
    expect((await snapshot(factory, name)).stores).toEqual(before.stores);
  });
});

// ---------------------------------------------------------------- N-07.53

/** From now on `then` runs as each open without a version is requested; it returns nothing to the app. */
function onPlainOpen(app: Awaited<ReturnType<typeof running>>, before: () => void, after: () => void = () => {}) {
  const real = app.s.factory.open.bind(app.s.factory);
  const state = { hits: 0 };
  app.s.factory.open = (name: string, version?: number) => {
    if (version !== undefined) return real(name, version);
    state.hits += 1;
    before();
    const req = real(name);
    after();
    return req;
  };
  return state;
}

/** Reads and saves are refused, and neither changes anything in the newer database, which the app does not hold up. */
async function refusedAndUnchanged(app: Awaited<ReturnType<typeof running>>, before: Awaited<ReturnType<typeof snapshot>>['stores']) {
  expect(await failure(app.db.entries.toArray()), 'a read is refused').toBeDefined();
  await drain();
  expect(await failure(app.entries.create(DIAPER)), 'a save is refused').toBeDefined();
  expect(await failure(app.db.entries.toArray())).toBeDefined();
  await drain();
  const after = await snapshot(app.factory, app.name);
  expect(after.stores, 'the newer database is unchanged').toEqual(before);
  await rawUpgrade(app.factory, app.name, after.version + 10); // never settles if the app still holds a connection
}

describe('N-07.53 a close while the reopen is asking without a version leaves no connection to a newer database', () => {
  test('N-07.53 db.close() during a refused reopen: a read and a save are refused and the newer database is unchanged', async () => {
    const app = await running();
    await app.closedByBrowser();
    await rawUpgrade(app.factory, app.name, NEWER);
    const before = await snapshot(app.factory, app.name);
    const plain = onPlainOpen(app, () => {}, () => queueMicrotask(() => app.db.close()));

    expect(await failure(app.db.entries.toArray()), 'the read that reopens is refused').toBeDefined();
    await drain();
    expect(plain.hits, 'the close landed during the open without a version').toBeGreaterThan(0);

    await refusedAndUnchanged(app, before.stores);
  });

  test('N-07.53 through versionchange, whenIdle and close: the close waits for the reopen and keeps no connection', async () => {
    const reload = vi.fn();
    const app = await running({ reload });
    let settle = () => {};
    (app.db.writes as unknown as { track(p: Promise<void>): void }).track(new Promise<void>((resolve) => (settle = resolve)));

    const newer = track(openRaw(app.factory, app.name, NEWER)); // versionchange reaches the app, which waits for the write
    await drain();
    await app.closedByBrowser();
    await until(() => newer.state === 'resolved', 'the newer version opens');
    const before = await snapshot(app.factory, app.name);
    // The reopen's open without a version is queued behind an upgrade that `newer` holds up, so it is still in flight.
    let upgrade: Promise<void> | undefined;
    const plain = onPlainOpen(app, () => (upgrade ??= rawUpgrade(app.factory, app.name, NEWER + 10)));

    const read = track(app.db.entries.toArray());
    await until(() => plain.hits > 0, 'the open without a version is made');
    expect(reload, 'still waiting for the write').not.toHaveBeenCalled();
    settle();
    await drain();
    // #153: the close now waits for the reopen, which waits for the upgrade.
    expect(reload, 'still waiting for the reopen').not.toHaveBeenCalled();
    newer.value!.close();
    await upgrade;
    await until(() => reload.mock.calls.length === 1, 'the app closes the database and reloads');
    await drain();
    await until(() => read.state !== 'pending', 'the read settles');
    expect(read.state).toBe('rejected');

    await refusedAndUnchanged(app, before.stores);
  });

  test('N-07.53 control: a compatible patch of this version, opened and reopened without a version, reads and saves', async () => {
    const { factory, name } = await database(CURRENT + 1);
    const s = spy(factory);
    const reopenFailed = vi.fn();
    const db = await openApp(s.factory, name, { onReopenFailed: reopenFailed });
    expect(s.versions(), 'the version asked for is refused, then none is asked').toContain(undefined);
    forceCloseDatabase(db.backendDB() as never);
    await until(() => !db.isOpen(), 'the app learns that the connection closed');

    await repos(db).entries.create(DIAPER);

    expect(await db.entries.count()).toBe(3);
    expect(reopenFailed).not.toHaveBeenCalled();
  });
});
