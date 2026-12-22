// #75 (design pwa-shell.md 9.5, ADR 0047): no update or version change reloads the app while a write is waiting.
// The update client gets the database's pending-write counter as `writes: { pending(), whenIdle() }`.
// Fake service worker container; real openDb, repositories and a second raw connection for the held cases.
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { createUpdateClient } from '../../../src/sw/client';
import { decideUpdate } from '../../../src/sw/update-policy';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { createWriteQueue } from '../../../src/ui/components/write-queue';
import { resolveLocation } from '../../../src/ui/view/entry-form-vm';
import { rawDump } from '../../fixtures/backup-harness';
import { openHarness } from '../../fixtures/harness';
import { drain, dumpThrough, hold, openRaw, track, until } from '../../fixtures/second-context';

const SKIP = { type: 'SKIP_WAITING' };
const HELD = ['entries', 'places', 'sharedSettings'];

afterEach(() => vi.unstubAllGlobals());

/** An update client on a fake container that has a waiting worker, on Home, with a clean form. */
function updateClient(writes: unknown) {
  const posted: unknown[] = [];
  const onControllerChange: Array<() => void> = [];
  const registration = {
    waiting: { postMessage: (m: unknown) => void posted.push(m) },
    update: async () => {},
    addEventListener: () => {},
  };
  const reload = vi.fn();
  const client = createUpdateClient({
    container: {
      controller: {},
      getRegistration: async () => registration,
      addEventListener: (_t: string, cb: () => void) => void onControllerChange.push(cb),
      removeEventListener: () => {},
    },
    session: { getItem: () => null, setItem: () => {} },
    reload,
    now: () => 1_000_000,
    forms: { register: () => () => {}, anyDirty: () => false },
    screen: () => 'main',
    writes,
  } as never);
  return { client, posted, reload, controllerChange: () => onControllerChange.forEach((cb) => cb()) };
}

/** A pending-write counter the test drives by hand. */
function fakeWrites() {
  let pending = 0;
  let idle: Array<() => void> = [];
  return {
    pending: () => pending,
    whenIdle: () => (pending === 0 ? Promise.resolve() : new Promise<void>((r) => void idle.push(r))),
    start() {
      pending += 1;
    },
    settle() {
      pending -= 1;
      if (pending === 0) idle.splice(0).forEach((r) => r());
    },
  };
}

describe('F-04.U7 an update waits for pending writes', () => {
  const running = { phase: 'running', waiting: true, hadController: true, screen: 'main', formDirty: false, userAsked: true, recentAutoApply: false } as const;

  test('F-04.U7 decideUpdate: a pending write turns the running apply into offer', () => {
    expect(decideUpdate({ ...running, writePending: false })).toBe('apply');
    expect(decideUpdate({ ...running, writePending: true })).toBe('offer');
  });

  test('F-04.U7 apply() with a write pending posts nothing, and posts once the write has settled', async () => {
    const writes = fakeWrites();
    const s = updateClient(writes);
    await s.client.refresh();
    writes.start();
    await s.client.apply();
    expect(s.posted).toEqual([]);
    expect(s.client.state(), 'the banner stays').toBe('ready');

    writes.settle();
    await s.client.apply();
    expect(s.posted).toEqual([SKIP]);
  });

  test('F-04.U7 a write started after SKIP_WAITING delays the controllerchange reload until it settles, then one reload happens', async () => {
    const writes = fakeWrites();
    const s = updateClient(writes);
    await s.client.refresh();
    await s.client.apply();
    expect(s.posted).toEqual([SKIP]);

    writes.start();
    s.controllerChange();
    await drain();
    expect(s.reload, 'no reload while the write is pending').not.toHaveBeenCalled();

    writes.settle();
    await until(() => s.reload.mock.calls.length > 0, 'the reload');
    await drain();
    expect(s.reload).toHaveBeenCalledTimes(1);
  });
});

/** The app's database, a second tab holding a read transaction, and an update that has already sent SKIP_WAITING. */
async function updateUnderWay() {
  const h = await openHarness();
  onTestFinished(() => h.db.close());
  const s = updateClient(h.db.writes);
  await s.client.refresh();
  await s.client.apply();
  expect(s.posted).toEqual([SKIP]);
  return { h, s };
}

describe('D-07 a save of several transactions is stored whole before a reload', () => {
  test('D-07.12 a diaper with a new place is saving and the controllerchange reload is waiting: after release the place and the diaper are both stored, then exactly one reload', async () => {
    const { h, s } = await updateUnderWay();
    const lock = await hold(h.factory, h.name, HELD, 'readonly');
    let saved = false;
    const savedAtReload: boolean[] = [];
    s.reload.mockImplementation(() => void savedAtReload.push(saved));

    // The same two transactions as the diaper form: findOrAddPlace, then create.
    const save = track(
      (async () => {
        const location = await resolveLocation({ kind: 'new', name: 'Clinic' }, h.settings);
        await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, location });
        saved = true;
      })(),
    );
    await drain();
    s.controllerChange();
    await drain();
    expect(s.reload, 'no reload while the save waits').not.toHaveBeenCalled();
    expect(save.state).toBe('pending');

    await lock.release();
    await until(() => savedAtReload.length > 0, 'the reload');
    await drain();

    expect(savedAtReload, 'one reload, after the whole save').toEqual([true]);
    const dump = await rawDump(h.factory, h.name);
    expect(dump.places.filter((p) => p.name === 'Clinic')).toHaveLength(1);
    expect(dump.entries).toHaveLength(1);
  });

  test('D-07.13 two queued running-screen writes, reload already waiting: after release both are stored, then exactly one reload', async () => {
    const { h, s } = await updateUnderWay();
    const { entry } = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    const lock = await hold(h.factory, h.name, HELD, 'readonly');
    const done: string[] = [];
    const doneAtReload: string[][] = [];
    s.reload.mockImplementation(() => void doneAtReload.push([...done]));

    const queue = createWriteQueue();
    const rating = track(
      queue.run(async () => {
        await h.entries.updateSleepDetails(entry.id, { rating: 4 });
        done.push('rating');
      }),
    );
    const settle = track(
      queue.run(async () => {
        await h.entries.updateSleepDetails(entry.id, { settleMinutes: 20 });
        done.push('settle');
      }),
    );
    await drain();
    s.controllerChange();
    await drain();
    expect(s.reload, 'no reload while the writes wait').not.toHaveBeenCalled();
    expect([rating.state, settle.state]).toEqual(['pending', 'pending']);

    await lock.release();
    await until(() => doneAtReload.length > 0, 'the reload');
    await drain();

    expect(doneAtReload, 'one reload, after both writes').toEqual([['rating', 'settle']]);
    expect((await rawDump(h.factory, h.name)).entries[0]!.details).toMatchObject({ rating: 4, settleMinutes: 20 });
  });

  test('D-07.14 versionchange during a held write: no close and no reload while it waits; after release the entry is stored, then exactly one reload', async () => {
    let saved = false;
    const savedAtReload: boolean[] = [];
    const reload = vi.fn(() => void savedAtReload.push(saved));
    vi.stubGlobal('location', { reload });
    const h = await openHarness();
    onTestFinished(() => h.db.close());
    const lock = await hold(h.factory, h.name, HELD, 'readonly');

    const save = track(h.entries.create({ kind: 'diaper', details: { type: 'wet' } }).then(() => void (saved = true)));
    await drain();
    const newer = track(openRaw(h.factory, h.name, (SCHEMA_VERSION + 1) * 10));
    await drain();
    expect(reload, 'no reload while the write waits').not.toHaveBeenCalled();
    expect(h.db.isOpen(), 'the connection stays open while the write waits').toBe(true);
    expect(save.state).toBe('pending');

    await lock.release();
    await until(() => savedAtReload.length > 0, 'the reload');
    await lock.close();
    await until(() => newer.state !== 'pending', 'the newer version opens');
    await drain();

    expect(savedAtReload, 'one reload, after the write').toEqual([true]);
    expect(h.db.isOpen()).toBe(false);
    expect((await dumpThrough(newer.value!)).entries).toHaveLength(1);
  });
});
