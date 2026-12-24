// #112 part 2 (design data-model-and-storage.md 7.4.2, 7.4.5, 7.4.6; ADR 0049): the upgrade says that it is running and how
// far it has got, writes each record once however many versions are pending, and loses nothing when it is interrupted.
// Until version 4 exists the upgrade under test ends at version 3. Synthetic data only.
//
// INTERFACE ASSUMED (design 7.4.2): openDb takes onProgress(recordsDone) and reports the step 'upgrade' with no blocker too.
import Dexie from 'dexie';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { migrateRecord, type MigrationTable } from '../../../src/db/migrations';
import { AppDb, SCHEMA_VERSION } from '../../../src/db/schema';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { CURRENT, database, failure, freshName, openApp as open, snapshot } from '../../fixtures/newer-database';
import { VERSIONED, diapers, oldDatabase, patchNative, recordKeys, stamped, watchUpgradeWrites } from '../../fixtures/old-database';
import { openRaw, track, until } from '../../fixtures/second-context';
import { V1_STORES, v1Sample } from '../../fixtures/schema/v1';
import { V2_STORES, v2Sample } from '../../fixtures/schema/v2';
import { V3_STORES } from '../../fixtures/schema/v3';

afterEach(() => vi.restoreAllMocks());

async function steps(factory: IDBFactory, name: string) {
  const seen: string[] = [];
  const db = await open(factory, name, { onStep: (s: string) => seen.push(s) });
  db.close();
  return seen;
}

describe('N-07.16 the upgrade step is reported', () => {
  test.each([1, 2] as const)('N-07.16 with no other tab, a version %i database gives open, upgrade, check, with one upgrade', async (from) => {
    const { factory, name } = await oldDatabase(from);
    expect(await steps(factory, name)).toEqual(['open', 'upgrade', 'check']);
  });

  test('N-07.16 an older database with no records at all still reports upgrade, once', async () => {
    const factory = new IDBFactory();
    const name = freshName();
    const req = factory.open(name, 10);
    req.onupgradeneeded = () => {
      const db = req.result as unknown as IDBDatabase;
      for (const [store, spec] of Object.entries(V1_STORES)) {
        const [keyPath, ...indexes] = spec.split(', ');
        const os = db.createObjectStore(store, { keyPath: keyPath! });
        for (const i of indexes) os.createIndex(i, i.startsWith('[') ? i.slice(1, -1).split('+') : i);
      }
    };
    await new Promise<void>((resolve) => (req.onsuccess = () => (req.result.close(), resolve())));

    expect(await steps(factory, name)).toEqual(['open', 'upgrade', 'check', 'seed']);
  });

  test('N-07.16 control: a new database and a patched current one report no upgrade', async () => {
    expect(await steps(new IDBFactory(), freshName())).toEqual(['open', 'check', 'seed']);
    const current = await database(CURRENT);
    await patchNative(current.factory, current.name, CURRENT + 1);
    expect(await steps(current.factory, current.name)).not.toContain('upgrade');
  });
});

describe('N-07.27 one pass over all pending versions', () => {
  test.each([
    { what: 'a version 1 database', from: 1 as const, native: 10 },
    { what: 'a version 1 database patched to native version 11', from: 1 as const, native: 11 },
    { what: 'control: a version 2 database', from: 2 as const, native: 20 },
  ])('N-07.27 $what: each record is written once, and ends as the steps one version at a time would leave it', async ({ from, native }) => {
    const { factory, name } = await oldDatabase(from, { entries: diapers(250, from) });
    if (native !== from * 10) await patchNative(factory, name, native);
    const before = await snapshot(factory, name);
    const written = watchUpgradeWrites();

    (await open(factory, name)).close();

    expect([...written].sort(), 'each record once').toEqual(recordKeys(before));
    const after = await snapshot(factory, name);
    expect(after).toEqual(stamped(before, SCHEMA_VERSION));
    for (const table of VERSIONED) {
      let rows = before.stores[table]!.rows;
      for (let v = from + 1; v <= SCHEMA_VERSION; v += 1) rows = rows.map((r) => migrateRecord(r, table as MigrationTable, v - 1, v));
      expect(after.stores[table]!.rows).toEqual(rows);
    }
  });
});

describe('N-07.19 an upgrade interrupted halfway', () => {
  test('N-07.19 control: 5,000 version 2 records: aborted halfway nothing changes; opened again each is upgraded exactly once', async () => {
    const extra = diapers(5000 - v2Sample.entries.length, 2);
    Object.assign(extra[0]!, { addedByAnotherBuild: { nested: [1, 2] }, details: { type: 'wet', unknownDetail: 'kept' } });
    const { factory, name } = await oldDatabase(2, { entries: extra });
    const before = await snapshot(factory, name);
    expect(before.stores.entries!.rows).toHaveLength(5000);
    expect(v2Sample.entries.some((e) => e.deleted === 1) && v2Sample.entries.some((e) => e.running === 1), 'a tombstone and a running timer').toBe(true);
    watchUpgradeWrites((n) => (n === 2500 ? (tx) => tx.abort() : undefined));

    expect(await failure(open(factory, name))).toBeDefined();
    expect(await snapshot(factory, name)).toEqual(before);

    vi.restoreAllMocks();
    const written = watchUpgradeWrites();
    (await open(factory, name)).close();
    expect([...written].sort()).toEqual(recordKeys(before));
    expect(await snapshot(factory, name)).toEqual(stamped(before, SCHEMA_VERSION));
  });
});

describe('N-07.35 progress', () => {
  test.each([1, 2] as const)('N-07.35 from version %i the count rises to the number of records, each counted once', async (from) => {
    const { factory, name } = await oldDatabase(from, { entries: diapers(600, from) });
    const total = recordKeys(await snapshot(factory, name)).length;
    const counts: number[] = [];

    (await open(factory, name, { onProgress: (n: number) => counts.push(n) })).close();

    expect(counts.length, 'onProgress was called').toBeGreaterThan(1);
    expect(counts).toEqual([...new Set(counts)].sort((a, b) => a - b));
    expect(counts.at(-1)).toBe(total);
  });
});

describe('N-07.31 reports cannot abort the upgrade', () => {
  test('N-07.31 an onStep that throws at upgrade and an onProgress that throws every time: the database is upgraded', async () => {
    const { factory, name } = await oldDatabase(2, { entries: diapers(250, 2) });
    const before = await snapshot(factory, name);
    const thrown = { step: 0, progress: 0 };

    const db = await open(factory, name, {
      onStep: (s: string) => {
        if (s !== 'upgrade') return;
        thrown.step += 1;
        throw new Error('synthetic screen failure');
      },
      onProgress: () => {
        thrown.progress += 1;
        throw new Error('synthetic progress failure');
      },
    });
    db.close();

    expect(thrown.step).toBe(1);
    expect(thrown.progress).toBeGreaterThan(0);
    expect(await snapshot(factory, name)).toEqual(stamped(before, SCHEMA_VERSION));
  });
});

describe('N-07.31 the screen is not part of the upgrade transaction', () => {
  // A throw out of an upgradeneeded listener aborts the upgrade, and with a blocker the step is told from such a listener.
  test('N-07.31 an onStep that throws at upgrade when the blocking connection closes does not abort it', async () => {
    const { factory, name } = await oldDatabase(2, { entries: diapers(250, 2) });
    const before = await snapshot(factory, name);
    const blocker = await openRaw(factory, name);
    const seen: string[] = [];

    const opening = track(
      open(factory, name, {
        onStep: (s: string) => {
          seen.push(s);
          if (s === 'upgrade') throw new Error('synthetic screen failure');
        },
      }),
    );
    await until(() => seen.includes('blocked'), 'the upgrade is blocked');
    blocker.close();
    await until(() => opening.state !== 'pending', 'openDb settles');

    expect(opening.state).toBe('resolved');
    opening.value!.close();
    expect(seen).toEqual(['open', 'blocked', 'upgrade', 'check']);
    expect(await snapshot(factory, name)).toEqual(stamped(before, SCHEMA_VERSION));
  });

  // What the listener starts, a Dexie query or a promise, must not join the transaction and be waited for by it.
  test('N-07.31 with no other tab, the listener is told of the upgrade outside its transaction', async () => {
    const { factory, name } = await oldDatabase(2);
    const current: unknown[] = [];

    (await open(factory, name, { onStep: (s: string) => s === 'upgrade' && current.push(Dexie.currentTransaction) })).close();

    expect(current).toEqual([null]);
  });
});

// ---------------------------------------------------------------- the rules the one pass relies on

const definitions = (spec: Record<string, string>) => Object.entries(spec).flatMap(([store, s]) => s.split(', ').map((part, i) => `${store} ${i === 0 ? 'key' : 'index'} ${part}`));

describe('N-07.20 released schemas only grow', () => {
  test('N-07.20 control: each frozen schema is contained in the next, and version 3 in the schema of the app', async () => {
    const app = new AppDb(freshName(), { indexedDB: new IDBFactory() as unknown as globalThis.IDBFactory, IDBKeyRange });
    await app.open();
    const live = Object.fromEntries(app.tables.map((t) => [t.name, [t.schema.primKey.src, ...t.schema.indexes.map((i) => i.src)].join(', ')]));
    app.close();

    const chain = [V1_STORES, V2_STORES, V3_STORES, live].map(definitions);
    for (let i = 1; i < chain.length; i += 1) expect(chain[i], `schema ${i} to ${i + 1}`).toEqual(expect.arrayContaining(chain[i - 1]!));
  });
});

describe('N-07.28 released steps keep their results', () => {
  // Steps 2 and 3 only stamp the version, so the expected bytes are the old record with that one value replaced.
  test.each([
    { to: 2, sample: v1Sample },
    { to: 3, sample: v2Sample },
  ])('N-07.28 control: step $to turns every record of the frozen version before it into the same bytes with that version', ({ to, sample }) => {
    for (const table of VERSIONED) {
      for (const record of sample[table]) {
        expect(JSON.stringify(migrateRecord(record, table, to - 1, to))).toBe(JSON.stringify({ ...record, schemaVersion: to }));
      }
    }
  });
});
