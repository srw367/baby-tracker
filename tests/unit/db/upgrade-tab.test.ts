// #153 (design data-model-and-storage.md 7.4.8, ADR 0056): the tab that lets go of the database when another tab upgrades.
// It finishes what is in progress (reads too), then closes for good. openDb's existing `reload` and `onReopenFailed` options
// stand for the app here; the real reload rule is tested in tests/unit/ui/reload-rule.test.ts. Synthetic data only.
import { liveQuery } from 'dexie';
import { IDBDatabase as FakeDatabase, forceCloseDatabase } from 'fake-indexeddb';
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { createPendingWrites } from '../../../src/db/pending-writes';
import { CURRENT, NEWER, failure, rawUpgrade, request, snapshot } from '../../fixtures/newer-database';
import { drain, hold, openRaw, track, until } from '../../fixtures/second-context';
import { DIAPER, START, TAP, heldUpgrade, runningApp, stopAsTheScreenDoes, timers, type RunningApp } from '../../fixtures/upgrade-tab';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** A further upgrade goes through: no connection of the app is left open. */
async function notBlocked(app: RunningApp, version: number) {
  const upgrade = track(rawUpgrade(app.factory, app.name, version));
  await until(() => upgrade.state !== 'pending', 'a further upgrade is not blocked');
  expect(upgrade.state).toBe('resolved');
}

/** A write the database layer counts, held open until the returned function is called. */
function trackedWrite(app: RunningApp): () => void {
  let settle = () => {};
  (app.db.writes as unknown as { track(p: Promise<void>): void }).track(new Promise<void>((resolve) => (settle = resolve)));
  return () => settle();
}

/** A second versionchange event, delivered to the app's handler as the browser would. */
function versionChangeAgain(connection: unknown, newVersion: number) {
  const c = connection as IDBDatabase;
  c.onversionchange!(Object.assign(new Event('versionchange'), { oldVersion: CURRENT, newVersion }) as IDBVersionChangeEvent);
}

// ---------------------------------------------------------------- N-07.55

describe('N-07.55 nothing typed, another connection asks for the newer version', () => {
  test('N-07.55 control: the connection is closed once, reload is asked for once, and the newer version opens', async () => {
    const reload = vi.fn();
    const app = await runningApp({ reload });
    const before = app.closes();

    const newer = track(openRaw(app.factory, app.name, NEWER));
    await until(() => newer.state === 'resolved' && reload.mock.calls.length > 0, 'the newer version opens');
    await drain();

    expect(app.closes() - before).toBe(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------- N-07.59

describe('N-07.59 Stop between its read and its write when the newer version is asked for', () => {
  test.each(['sleep', 'breast feed'] as const)(
    'N-07.59 F-04 %s: the entry is stopped at the tapped time, then the close, then one reload',
    async (kind) => {
      const events: string[] = [];
      const reload = vi.fn(() => void events.push('reload'));
      const app = await runningApp({ reload });
      const { entry } = await timers[kind](app.entries);
      const connection = app.db.backendDB() as unknown as IDBDatabase;
      const close = connection.close.bind(connection);
      connection.close = () => {
        events.push('close');
        close();
      };
      const lock = await hold(app.factory, app.name, ['entries'], 'readwrite'); // the second tab's write holds the read

      const stop = track(stopAsTheScreenDoes(app.entries, entry.id, TAP).then(() => void events.push('stopped')));
      await drain();
      const newer = track(openRaw(app.factory, app.name, NEWER));
      await drain();
      expect(events, 'nothing is closed or reloaded while the read is held').toEqual([]);

      await lock.close();
      await until(() => stop.state !== 'pending' && newer.state !== 'pending' && reload.mock.calls.length > 0, 'all finish');
      await drain();

      expect(stop.state).toBe('resolved');
      expect(events).toEqual(['stopped', 'close', 'reload']);
      const stored = await request(newer.value!.transaction('entries', 'readonly').objectStore('entries').get(entry.id));
      expect(stored).toMatchObject({ start: START, end: TAP, running: 0 });
      if (kind === 'breast feed') expect(stored.details.segments).toMatchObject([{ side: 'left', start: START, end: TAP }]);
    },
  );
});

// ---------------------------------------------------------------- N-07.60

describe('N-07.60 whenIdle() waits for reads too', () => {
  test('N-07.60 hold(): whenIdle() waits until each hold is released, releasing one twice counts once, and pending() stays 0', async () => {
    const writes = createPendingWrites() as ReturnType<typeof createPendingWrites> & { hold(): () => void };
    const first = writes.hold();
    const second = writes.hold();
    const idle = track(writes.whenIdle());

    expect(writes.pending()).toBe(0);
    first();
    first();
    await drain();
    expect(idle.state, 'the second hold is still there').toBe('pending');

    second();
    await until(() => idle.state === 'resolved', 'idle once both are released');
  });

  test('N-07.60 a read held open: whenIdle() waits, pending() is 0 and onSlow stays silent past 5 s; released when the read completes', async () => {
    const app = await runningApp();
    const slow: string[] = [];
    onTestFinished(app.db.writes.onSlow((e) => slow.push(e)));
    const lock = await hold(app.factory, app.name, ['entries'], 'readwrite');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const read = track(app.db.entries.toArray());
    const idle = track(app.db.writes.whenIdle());
    await drain();
    expect(app.db.writes.pending()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    await drain();

    expect(idle.state, 'the read is still open').toBe('pending');
    expect(read.state).toBe('pending');
    expect(slow).toEqual([]);

    vi.useRealTimers();
    await lock.release();
    await until(() => idle.state === 'resolved' && read.state === 'resolved', 'the read ends and the app is idle');
  });

  test.each([
    {
      ending: 'aborts',
      then: async () => {
        throw new Error('synthetic abort');
      },
    },
    { ending: 'meets an error', then: async (app: RunningApp) => void (await app.db.entries.get(Number.NaN as never)) },
  ])('N-07.60 a read transaction that $ending: whenIdle() waits while it is open and resolves once it has ended', async ({ then }) => {
    const app = await runningApp();
    const lock = await hold(app.factory, app.name, ['entries'], 'readwrite');

    const tx = track(
      app.db.transaction('r', app.db.entries, async () => {
        await app.db.entries.toArray();
        await then(app);
      }),
    );
    const idle = track(app.db.writes.whenIdle());
    await drain();
    expect(idle.state, 'the transaction is open').toBe('pending');
    expect(app.db.writes.pending()).toBe(0);

    await lock.release();
    await until(() => tx.state !== 'pending' && idle.state === 'resolved', 'the transaction ends and nothing is left over');
    expect(tx.state).toBe('rejected');
  });

  test("N-07.60 a live query's read counts too", async () => {
    const app = await runningApp();
    const lock = await hold(app.factory, app.name, ['entries'], 'readwrite');
    const seen: unknown[] = [];
    const sub = liveQuery(() => app.db.entries.toArray()).subscribe({ next: (v) => void seen.push(v) });
    onTestFinished(() => sub.unsubscribe());
    await drain();

    const idle = track(app.db.writes.whenIdle());
    await drain();
    expect(idle.state, "the live query's read is open").toBe('pending');
    expect(seen).toEqual([]);

    await lock.release();
    await until(() => idle.state === 'resolved' && seen.length === 1, 'the query answers and the app is idle');
  });
});

// ---------------------------------------------------------------- N-07.62

/**
 * The newer version is asked for while a tracked write holds the wait open, the browser closes the connection, Stop's read
 * starts a reopen, and the tracked write is released while that open is still pending.
 */
async function stopMeetsReopen(app: RunningApp, id: string) {
  const settle = trackedWrite(app);
  const upgrade = heldUpgrade(app.factory, app.name, NEWER);
  await drain(); // versionchange reaches the app, which waits for the tracked write
  await app.closedByBrowser();
  await until(upgrade.running, "the other tab's upgrade runs");
  const opens = app.s.opens().length;
  const closed = app.closes();

  const stop = track(stopAsTheScreenDoes(app.entries, id, TAP));
  await until(() => app.s.opens().length > opens, "Stop's read starts reopening");
  settle();
  await drain();
  return { upgrade, stop, closed };
}

describe('N-07.62 the newer version is asked for and the database is being reopened', () => {
  test("N-07.62 F-04 D-05 the other tab's upgrade fails, so the reopen succeeds: the Stop is stored, then one close and one reload, and nothing is left open", async () => {
    let atReload: { closed: number; stop: string } | undefined;
    let report = () => ({ closed: -1, stop: 'not started' });
    const reload = vi.fn(() => void (atReload = report()));
    const reopenFailed = vi.fn();
    const app = await runningApp({ reload, onReopenFailed: reopenFailed });
    const { entry } = await timers.sleep(app.entries);

    const { upgrade, stop, closed } = await stopMeetsReopen(app, entry.id);
    report = () => ({ closed: app.closes() - closed, stop: stop.state });
    expect(reload, 'the reopen is still pending').not.toHaveBeenCalled();
    expect(stop.state).toBe('pending');

    expect(await upgrade.finish('abort')).toBe('failed');
    await until(() => stop.state !== 'pending' && reload.mock.calls.length > 0, 'the Stop is done and the app reloads');
    await drain();

    expect(stop.state).toBe('resolved');
    expect(atReload).toEqual({ closed: 1, stop: 'resolved' });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(app.closes() - closed).toBe(1);
    expect(reopenFailed).not.toHaveBeenCalled();
    const rows = (await snapshot(app.factory, app.name)).stores.entries!.rows;
    expect(rows).toMatchObject([{ id: entry.id, start: START, end: TAP, running: 0 }]);
    await notBlocked(app, NEWER);
  });

  test('N-07.62 F-04 the reopen is refused: onReopenFailed once, before any reload is asked for, and the timer is left running', async () => {
    const events: string[] = [];
    let failed = false;
    const reload = vi.fn();
    const onReopenFailed = vi.fn((_e: unknown) => {
      failed = true;
      events.push('reopen failed');
    });
    // As boot does it: a reload that is not a tap is dropped once a reopen has failed.
    const asked = () => {
      events.push('reload asked');
      if (!failed) reload();
    };
    const app = await runningApp({ reload: asked, onReopenFailed });
    const { entry } = await timers.sleep(app.entries);

    const { upgrade, stop } = await stopMeetsReopen(app, entry.id);
    expect(events, 'nothing is decided while the reopen is pending').toEqual([]);

    expect(await upgrade.finish('commit')).toBe('committed');
    await until(() => stop.state !== 'pending' && failed, 'the reopen is refused');
    await drain();

    expect(stop.state).toBe('rejected');
    expect(onReopenFailed).toHaveBeenCalledTimes(1);
    expect((onReopenFailed.mock.calls[0]![0] as Error).name).toBe('VersionError');
    expect(events[0]).toBe('reopen failed');
    expect(reload).not.toHaveBeenCalled();
    const rows = (await snapshot(app.factory, app.name)).stores.entries!.rows;
    expect(rows).toMatchObject([{ id: entry.id, start: START, end: null, running: 1 }]);
    await notBlocked(app, NEWER + 10);
  });
});

// ---------------------------------------------------------------- N-07.63

describe('N-07.63 two upgrades asked for and a second event during the wait', () => {
  test('N-07.63 control: one close and one reload call', async () => {
    const reload = vi.fn();
    const app = await runningApp({ reload });
    const connection = app.db.backendDB();
    const closed = app.closes();
    const settle = trackedWrite(app);

    const first = track(rawUpgrade(app.factory, app.name, NEWER));
    const second = track(rawUpgrade(app.factory, app.name, NEWER + 10));
    await drain();
    versionChangeAgain(connection, NEWER + 10);
    await drain();
    expect(reload).not.toHaveBeenCalled();
    settle();
    await until(() => first.state !== 'pending' && second.state !== 'pending', 'both upgrades run');
    await drain();

    expect([first.state, second.state]).toEqual(['resolved', 'resolved']);
    expect(app.closes() - closed).toBe(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------- N-07.64

describe('N-07.64 the close is for good', () => {
  test.each([
    { upgrade: 'committed', how: 'commit', version: NEWER, further: NEWER + 10 },
    { upgrade: 'failed, leaving the database at this version', how: 'abort', version: CURRENT, further: NEWER },
  ] as const)(
    "N-07.64 D-05 the other tab's upgrade $upgrade, then the browser's late close event arrives: reads and saves are refused, no open reaches IndexedDB, and a further upgrade is not blocked",
    async ({ how, version, further }) => {
      const reload = vi.fn();
      const reopenFailed = vi.fn();
      const app = await runningApp({ reload, onReopenFailed: reopenFailed });
      const connection = app.db.backendDB() as unknown as IDBDatabase;
      const late = connection.onclose!; // Dexie's handler, as the browser would call it
      expect(late).toBeTypeOf('function');

      const upgrade = heldUpgrade(app.factory, app.name, NEWER);
      const ended = upgrade.finish(how);
      await ended;
      await until(() => reload.mock.calls.length === 1, 'the app closes the database and reloads');
      late.call(connection, new Event('close'));
      await drain();
      const opens = app.s.opens().length;
      const before = await snapshot(app.factory, app.name);
      expect(before.version).toBe(version);

      expect(await failure(app.db.entries.toArray()), 'a read is refused').toBeDefined();
      await drain();
      expect(await failure(app.entries.create(DIAPER)), 'a save is refused').toBeDefined();
      await drain();

      expect(app.s.opens(), 'no open reaches IndexedDB').toHaveLength(opens);
      expect(reopenFailed).not.toHaveBeenCalled();
      expect((await snapshot(app.factory, app.name)).stores).toEqual(before.stores);
      await notBlocked(app, further);
    },
  );
});

// ---------------------------------------------------------------- N-07.78

describe('N-07.78 nothing that goes wrong leaves a hold behind', () => {
  /** A read behind another tab's write is counted, and the app is idle again once it has ended. */
  async function countsAndEnds(app: RunningApp) {
    const lock = await hold(app.factory, app.name, ['entries'], 'readwrite');
    const read = track(app.db.entries.toArray());
    const idle = track(app.db.writes.whenIdle());
    await drain();
    expect(idle.state, 'an open read is counted').toBe('pending');
    await lock.release();
    await until(() => read.state === 'resolved' && idle.state === 'resolved', 'idle again, so nothing was left over');
  }

  test('N-07.78 creating a transaction throws: the read fails and whenIdle() still resolves', async () => {
    // Put in place before the app opens: Dexie binds the connection's transaction() then.
    let broken = false;
    let thrown = 0;
    const real = FakeDatabase.prototype.transaction;
    vi.spyOn(FakeDatabase.prototype, 'transaction').mockImplementation(function (this: InstanceType<typeof FakeDatabase>, ...args: Parameters<typeof real>) {
      if (!broken) return real.apply(this, args);
      thrown += 1;
      throw new DOMException('synthetic', 'UnknownError');
    });
    const app = await runningApp();

    broken = true;
    expect(await failure(app.db.entries.toArray())).toBeDefined();
    expect(await failure(app.db.transaction('r', app.db.entries, () => app.db.entries.toArray()))).toBeDefined();
    broken = false;
    expect(thrown).toBe(2);
    const idle = track(app.db.writes.whenIdle());
    await until(() => idle.state === 'resolved', 'no hold is left');

    await countsAndEnds(app);
  });

  test('N-07.78 a reopen is refused and onReopenFailed throws: whenIdle() still resolves', async () => {
    // The listener's error may come out as an unhandled rejection or be swallowed; the design does not say which.
    const others = process.listeners('unhandledRejection');
    const stray: unknown[] = [];
    process.removeAllListeners('unhandledRejection');
    process.on('unhandledRejection', (e) => void stray.push(e));
    onTestFinished(() => {
      process.removeAllListeners('unhandledRejection');
      for (const listener of others) process.on('unhandledRejection', listener);
    });
    const broken = new Error('synthetic listener failure');
    const onReopenFailed = vi.fn(() => {
      throw broken;
    });
    const app = await runningApp({ onReopenFailed });
    await app.closedByBrowser();
    const upgrade = heldUpgrade(app.factory, app.name, NEWER);
    await until(upgrade.running, "the other tab's upgrade runs");
    const opens = app.s.opens().length;

    const read = track(app.db.entries.toArray());
    await until(() => app.s.opens().length > opens, 'the read starts reopening');
    const idle = track(app.db.writes.whenIdle());
    await drain();
    expect(idle.state, 'an open in progress is counted').toBe('pending');

    await upgrade.finish('commit');
    await until(() => read.state === 'rejected' && idle.state === 'resolved', 'the reopen is refused and no hold is left');
    await drain();
    expect(onReopenFailed).toHaveBeenCalledTimes(1);
    expect(stray.filter((e) => e !== broken)).toEqual([]);
  });
});

// ---------------------------------------------------------------- N-07.79

describe('N-07.79 the browser closes the connection while a read is held', () => {
  // A browser that drops a connection also aborts its open transactions. fake-indexeddb only waits for them to finish, so
  // the test aborts them itself, as the browser would.
  test("N-07.79 D-07 the read's hold is released and whenIdle() resolves", async () => {
    // Put in place before the app opens: Dexie binds the connection's transaction() then.
    const made: IDBTransaction[] = [];
    let recording = false;
    const real = FakeDatabase.prototype.transaction;
    vi.spyOn(FakeDatabase.prototype, 'transaction').mockImplementation(function (this: InstanceType<typeof FakeDatabase>, ...args: Parameters<typeof real>) {
      const tx = real.apply(this, args);
      if (recording) made.push(tx as unknown as IDBTransaction);
      return tx;
    });
    const app = await runningApp();
    const lock = await hold(app.factory, app.name, ['entries'], 'readwrite');
    recording = true;
    const read = track(app.db.entries.toArray());
    recording = false;
    const idle = track(app.db.writes.whenIdle());
    await drain();
    expect(idle.state, 'the read is open').toBe('pending');
    expect(read.state).toBe('pending');
    expect(made).toHaveLength(1);

    forceCloseDatabase(app.db.backendDB() as never);
    made[0]!.abort();
    await until(() => read.state !== 'pending' && idle.state === 'resolved', 'the hold is released while the lock is still there');

    expect(read.state).toBe('rejected');
    await lock.release();
  });
});
