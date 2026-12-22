// #75: another tab or window holds the database (design pwa-shell.md 9.5, 11 "Another tab holds the database"; ADR 0047).
// One shared fake IDBFactory, the app's openDb and a second raw connection to the same name (tests/fixtures/second-context).
// Synthetic data only.
import Dexie from 'dexie';
import { IDBDatabase as FakeDatabase, IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { openDb } from '../../../src/db/open';
import { AppDb, SCHEMA_VERSION } from '../../../src/db/schema';
import { classifyBootError, withWatchdog } from '../../../src/ui/boot-error';
import { rawDump, rawPut } from '../../fixtures/backup-harness';
import { NOW, NY, CHI } from '../../fixtures/builders';
import { UUID_V4, openHarness } from '../../fixtures/harness';
import { V1_STORES } from '../../fixtures/schema/v1';
import { createV2Database } from '../../fixtures/schema/v2';
import { drain, dumpThrough, hold, openRaw, rawDelete, track, until } from '../../fixtures/second-context';

const ALL_STORES = ['entries', 'places', 'sharedSettings', 'deviceMeta'];
const SEED_STORES = ['deviceMeta', 'places', 'sharedSettings'];

let n = 0;
const freshName = () => `second-context-${++n}`;

// Every openDb a test starts. One that is still waiting closes when the hold is released at the end of the test.
let opened: Promise<AppDb>[] = [];

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const p of opened) p.then((db) => db.close(), () => {});
  opened = [];
});

const open = (factory: IDBFactory, name: string, extra: Record<string, unknown> = {}) => {
  const opening = openDb({ name, indexedDB: factory, IDBKeyRange, ...extra });
  opened.push(opening);
  return opening;
};

/** A database that has been opened once by the app and closed. */
async function seeded(): Promise<{ factory: IDBFactory; name: string }> {
  const factory = new IDBFactory();
  const name = freshName();
  (await openDb({ name, indexedDB: factory, IDBKeyRange })).close();
  return { factory, name };
}

describe('N-04 an ordinary boot takes no write lock', () => {
  test('N-04.15 openDb resolves on a seeded database while another connection holds a read-only transaction on all four tables', async () => {
    const { factory, name } = await seeded();
    await hold(factory, name, ALL_STORES, 'readonly');

    const opening = track(open(factory, name));
    await drain();
    await until(() => opening.state !== 'pending', 'openDb settles while the other tab holds its read transaction');

    expect(opening.state).toBe('resolved');
    opening.value!.close();
  });

  test.each([
    { answer: 'true', persist: async () => true, oldRow: false },
    { answer: 'false', persist: async () => false, oldRow: true },
    { answer: 'a rejection', persist: () => Promise.reject(new Error('denied')), oldRow: true },
  ])('N-04.16 a second open of a seeded database starts no readwrite transaction, persist() answering $answer: it is still asked once and the old persisted row is left as it was', async ({ persist, oldRow }) => {
    const { factory, name } = await seeded();
    await rawPut(factory, name, 'deviceMeta', { key: 'persisted', value: oldRow });
    const asked = vi.fn(persist);

    const modes: string[] = [];
    const real = FakeDatabase.prototype.transaction;
    const spy = vi.spyOn(FakeDatabase.prototype, 'transaction').mockImplementation(function (this: InstanceType<typeof FakeDatabase>, ...args: Parameters<typeof real>) {
      modes.push(args[1] ?? 'readonly');
      return real.apply(this, args);
    });
    const db = await openDb({ name, indexedDB: factory, IDBKeyRange, storage: { persist: asked } });
    await drain();
    spy.mockRestore();
    db.close();

    expect(modes.length, 'the transactions of this open were observed').toBeGreaterThan(0);
    expect(modes.filter((m) => m === 'readwrite')).toEqual([]);
    expect(asked).toHaveBeenCalledTimes(1);
    const meta = (await rawDump(factory, name)).deviceMeta;
    expect(meta.find((r) => r.key === 'persisted')).toEqual({ key: 'persisted', value: oldRow });
  });
});

describe('N-04 a held write lock is named on the boot screen', () => {
  test('N-04.17 with a read-write transaction held on places, the watchdog rejects with BootTimeoutError at step check (db-timeout); after release a new openDb resolves', async () => {
    const { factory, name } = await seeded();
    const other = await hold(factory, name, ['places'], 'readwrite');
    const steps: string[] = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const booting = track(withWatchdog(open(factory, name, { onStep: (s: string) => steps.push(s) }), 4000, () => steps.at(-1) as never));
    await until(() => steps.includes('check'), 'openDb reports the check step');
    await drain();
    expect(booting.state).toBe('pending');
    await vi.advanceTimersByTimeAsync(4000);
    await until(() => booting.state !== 'pending', 'the watchdog fires');

    expect(booting.state).toBe('rejected');
    expect(booting.error).toMatchObject({ name: 'BootTimeoutError', step: 'check' });
    expect(classifyBootError(booting.error)).toBe('db-timeout');
    expect(steps).toEqual(['open', 'check']);

    vi.useRealTimers();
    await other.release();
    const again = track(open(factory, name));
    await until(() => again.state !== 'pending', 'the next open settles');
    expect(again.state).toBe('resolved');
    again.value!.close();
  });

  /** A v2 database with a second connection that ignores versionchange, as a frozen older build would. */
  async function olderTab() {
    const factory = new IDBFactory();
    const name = freshName();
    await createV2Database(factory, name);
    const old = await openRaw(factory, name);
    return { factory, name, old };
  }

  test('N-04.18 an older-version connection that ignores versionchange: openDb reports blocked, the watchdog gives db-blocked and every record is unchanged', async () => {
    const { factory, name, old } = await olderTab();
    const before = await dumpThrough(old);
    expect(before.entries!.length).toBeGreaterThan(0);
    const steps: string[] = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const booting = track(withWatchdog(open(factory, name, { onStep: (s: string) => steps.push(s) }), 4000, () => steps.at(-1) as never));
    await until(() => steps.includes('blocked'), 'openDb reports the blocked step');
    await drain();
    await vi.advanceTimersByTimeAsync(4000);
    await until(() => booting.state !== 'pending', 'the watchdog fires');

    expect(booting.error).toMatchObject({ name: 'BootTimeoutError', step: 'blocked' });
    expect(classifyBootError(booting.error)).toBe('db-blocked');
    expect(steps).toEqual(['open', 'blocked']);
    expect(await dumpThrough(old)).toEqual(before);
    vi.useRealTimers();
    old.close();
  });

  test('N-04.18 an older-version connection that closes before the deadline: the steps are blocked, upgrade, check and openDb resolves with no error', async () => {
    const { factory, name, old } = await olderTab();
    const steps: string[] = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const booting = track(withWatchdog(open(factory, name, { onStep: (s: string) => steps.push(s) }), 4000, () => steps.at(-1) as never));
    await until(() => steps.includes('blocked'), 'openDb reports the blocked step');
    old.close();
    await until(() => booting.state !== 'pending', 'openDb settles once the older tab has gone');

    expect(booting.state).toBe('resolved');
    expect(steps).toEqual(['open', 'blocked', 'upgrade', 'check']);
    expect(booting.value!.verno).toBe(SCHEMA_VERSION);
    vi.useRealTimers();
    booting.value!.close();
  });
});

describe('D-07 seeding with a read-only check first', () => {
  test('D-07.3 two contexts that both see an empty database as missing the seeds still seed once: one deviceId, one Home, one homeZone, each localSeq 1', async () => {
    const factory = new IDBFactory();
    const name = freshName();
    // The current schema with no rows at all.
    const empty = new AppDb(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
    await empty.open();
    empty.close();
    const lock = await hold(factory, name, SEED_STORES, 'readonly');

    const one: string[] = [];
    const two: string[] = [];
    const first = track(open(factory, name, { onStep: (s: string) => one.push(s) }));
    const second = track(open(factory, name, { onStep: (s: string) => two.push(s) }));
    await until(() => one.includes('seed') && two.includes('seed'), 'both opens report seed');
    await drain();
    expect([first.state, second.state], 'neither seed can write yet').toEqual(['pending', 'pending']);

    await lock.release();
    await until(() => first.state !== 'pending' && second.state !== 'pending', 'both opens settle');
    expect([first.state, second.state]).toEqual(['resolved', 'resolved']);

    const dump = await rawDump(factory, name);
    expect(dump.deviceMeta.map((r) => r.key)).toEqual(['deviceId']);
    const deviceId = dump.deviceMeta[0]!.value as string;
    expect(deviceId).toMatch(UUID_V4);
    expect(dump.places).toHaveLength(1);
    expect(dump.places[0]).toMatchObject({ id: 'home', name: 'Home', createdBy: deviceId, localSeq: 1 });
    expect(dump.sharedSettings).toHaveLength(1);
    expect(dump.sharedSettings[0]).toMatchObject({ key: 'homeZone', value: NY, localSeq: 1 });
    first.value!.close();
    second.value!.close();
  });

  test.each([
    { missing: 'deviceId', store: 'deviceMeta' as const, key: 'deviceId' },
    { missing: 'home', store: 'places' as const, key: 'home' },
    { missing: 'homeZone', store: 'sharedSettings' as const, key: 'homeZone' },
  ])('D-07.4 partly seeded, only $missing missing: openDb adds that one and leaves the other records byte-equal', async ({ store, key }) => {
    const { factory, name } = await seeded();
    if (store !== 'places') {
      const home = (await rawDump(factory, name)).places[0]!;
      await rawPut(factory, name, 'places', { ...home, name: 'Casa', localSeq: 2 });
    }
    await rawDelete(factory, name, store, key);
    const before = await rawDump(factory, name);

    (await openDb({ name, indexedDB: factory, IDBKeyRange })).close();
    const after = await rawDump(factory, name);

    expect(after.entries).toEqual(before.entries);
    for (const other of ['deviceMeta', 'places', 'sharedSettings'] as const) {
      if (other !== store) expect(after[other]).toEqual(before[other]);
    }
    expect(after[store]).toHaveLength(before[store].length + 1);
    if (store === 'deviceMeta') expect(after.deviceMeta.find((r) => r.key === 'deviceId')!.value).toMatch(UUID_V4);
    if (store === 'places') expect(after.places[0]).toMatchObject({ id: 'home', name: 'Home', localSeq: 1 });
    if (store === 'sharedSettings') expect(after.sharedSettings[0]).toMatchObject({ key: 'homeZone', value: NY, localSeq: 1 });
  });

  test('D-07.7 an import that lands between the check and the seed is kept: the seed does not overwrite it', async () => {
    const { factory, name } = await seeded();
    await rawDelete(factory, name, 'sharedSettings', 'homeZone');
    const other = await openRaw(factory, name);
    const theirs = { key: 'homeZone', value: CHI, schemaVersion: SCHEMA_VERSION, updatedAt: NOW, rev: null, dirty: 1, localSeq: 5 };
    let wrote = 0;

    const db = await openDb({
      name,
      indexedDB: factory,
      IDBKeyRange,
      // Called synchronously before the seed's transaction exists, so this write is ordered ahead of it.
      onStep: (s: string) => {
        if (s !== 'seed') return;
        other.transaction('sharedSettings', 'readwrite').objectStore('sharedSettings').put(theirs);
        wrote += 1;
      },
    });
    db.close();

    expect(wrote, 'the seed step was reported').toBe(1);
    expect((await rawDump(factory, name)).sharedSettings).toEqual([theirs]);
  });
});

describe('N-07 a newer database is refused before the seed check', () => {
  test('N-07.12 onStep never reports check or seed, and all four tables are unchanged with the seeds missing', async () => {
    const factory = new IDBFactory();
    const name = freshName();
    const newer = new Dexie(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
    newer.version(SCHEMA_VERSION + 1).stores(V1_STORES);
    await newer.table('entries').bulkPut([{ id: 'e-newer-1', schemaVersion: SCHEMA_VERSION + 1, kind: 'feed', start: NOW, running: 0, deleted: 0, dirty: 1, localSeq: 1 }]);
    newer.close();
    const before = await rawDump(factory, name);
    const steps: string[] = [];

    await expect(openDb({ name, indexedDB: factory, IDBKeyRange, onStep: (s: string) => steps.push(s) })).rejects.toMatchObject({ name: 'VersionError' });

    expect(steps).toContain('open');
    expect(steps).not.toContain('check');
    expect(steps).not.toContain('seed');
    expect(await rawDump(factory, name)).toEqual(before);
  });
});

describe('D-07 a write that waits is reported (db.writes)', () => {
  const HELD = ['entries'];

  async function setup() {
    const h = await openHarness();
    onTestFinished(() => h.db.close());
    expect(h.db.writes, 'AppDb.writes').toBeDefined();
    const events: string[] = [];
    onTestFinished(h.db.writes.onSlow((e: string) => events.push(e)));
    return { h, events };
  }

  test('D-07.5 a create held by a read transaction: waiting comes once at 5 s, the write stays pending; after release clear comes and exactly one entry is stored', async () => {
    const { h, events } = await setup();
    const lock = await hold(h.factory, h.name, HELD, 'readonly');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const save = track(h.entries.create({ kind: 'diaper', details: { type: 'wet' } }));
    await until(() => h.db.writes.pending() === 1, 'the write is counted');
    await vi.advanceTimersByTimeAsync(4999);
    expect(events).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(events).toEqual(['waiting']);
    await vi.advanceTimersByTimeAsync(60_000);
    await drain();
    expect(events, 'once only').toEqual(['waiting']);
    expect(h.db.writes.pending()).toBe(1);
    expect(save.state, 'the write is neither aborted nor retried').toBe('pending');

    vi.useRealTimers();
    await lock.release();
    await until(() => save.state !== 'pending' && events.includes('clear'), 'the write lands and clear is sent');

    expect(save.state).toBe('resolved');
    expect(events).toEqual(['waiting', 'clear']);
    expect(h.db.writes.pending()).toBe(0);
    expect((await rawDump(h.factory, h.name)).entries).toHaveLength(1);
  });

  test('D-07.5 two slow writes give one waiting, and clear only when neither is left', async () => {
    const { h, events } = await setup();
    const lock = await hold(h.factory, h.name, HELD, 'readonly');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const one = track(h.entries.create({ kind: 'diaper', details: { type: 'wet' } }));
    const two = track(h.entries.create({ kind: 'diaper', details: { type: 'dirty' } }));
    await until(() => h.db.writes.pending() === 2, 'both writes are counted');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(events).toEqual(['waiting']);

    vi.useRealTimers();
    await lock.release();
    await until(() => one.state !== 'pending' && two.state !== 'pending' && events.includes('clear'), 'both writes land');
    await drain();
    expect(events).toEqual(['waiting', 'clear']);
    expect(h.db.writes.pending()).toBe(0);
  });

  test('D-07.5 a write that is slow and then aborts gives failed, then clear, and stores nothing', async () => {
    const { h, events } = await setup();
    const lock = await hold(h.factory, h.name, HELD, 'readonly');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const save = track(
      h.db.transaction('rw', h.db.entries, async () => {
        await h.db.entries.put({ id: 'aborted-write' } as never);
        throw new Error('synthetic abort');
      }),
    );
    await until(() => h.db.writes.pending() === 1, 'the write is counted');
    await vi.advanceTimersByTimeAsync(5000);
    expect(events).toEqual(['waiting']);

    vi.useRealTimers();
    await lock.release();
    await until(() => save.state !== 'pending' && events.includes('clear'), 'the write fails and clear is sent');

    expect(save.state).toBe('rejected');
    expect(events).toEqual(['waiting', 'failed', 'clear']);
    expect(h.db.writes.pending()).toBe(0);
    expect((await rawDump(h.factory, h.name)).entries).toEqual([]);
  });

  test('D-07.5 a normal save, and a write that fails at once, give no event', async () => {
    const { h, events } = await setup();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const save = track(h.entries.create({ kind: 'diaper', details: { type: 'wet' } }));
    const quick = track(
      h.db.transaction('rw', h.db.entries, async () => {
        throw new Error('synthetic failure');
      }),
    );
    await until(() => save.state !== 'pending' && quick.state !== 'pending', 'both writes settle');
    await vi.advanceTimersByTimeAsync(60_000);

    expect(save.state).toBe('resolved');
    expect(quick.state).toBe('rejected');
    expect(events).toEqual([]);
    expect(h.db.writes.pending()).toBe(0);
  });
});
