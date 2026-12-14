// N-07.9 an app refuses a database newer than itself (design 7.3, 7.3.1; ADR 0014; issue #38).
// Dexie catches VersionError and silently reopens at the installed version when the stores
// are compatible, so a build at SCHEMA_VERSION 1 would open (and write into) a later
// version's data. openDb must refuse it with the error the db-too-new screen maps from.
//
// "Newer" database: one major version past the current schema, with the same stores
// as v1, created through a raw Dexie so no app code touches it.
import Dexie from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { openDb } from '../../../src/db/open';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { classifyBootError } from '../../../src/ui/boot-error';
import { V1_STORES, createV1Database } from '../../fixtures/schema/v1';

const TABLES = Object.keys(V1_STORES);
const NEWER_VERSION = SCHEMA_VERSION + 1;

function raw(factory: IDBFactory, name: string, version: number): Dexie {
  const db = new Dexie(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
  db.version(version).stores(V1_STORES);
  return db;
}

/** Native IndexedDB version of the database on disk. */
async function nativeVersion(factory: IDBFactory, name: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = factory.open(name);
    req.onsuccess = () => {
      const v = req.result.version;
      req.result.close();
      resolve(v);
    };
    req.onerror = () => reject(req.error);
  });
}

async function dump(factory: IDBFactory, name: string): Promise<Record<string, unknown[]>> {
  const db = raw(factory, name, NEWER_VERSION);
  await db.open();
  const out: Record<string, unknown[]> = {};
  for (const t of TABLES) out[t] = await db.table(t).toArray();
  db.close();
  return out;
}

/** A database at the next Dexie version holding only the given rows. */
async function createNewerDatabase(factory: IDBFactory, name: string, rows: Record<string, object[]>): Promise<void> {
  const db = raw(factory, name, NEWER_VERSION);
  await db.open();
  for (const [t, list] of Object.entries(rows)) await db.table(t).bulkPut(list);
  db.close();
}

function newerRows(): Record<string, object[]> {
  return {
    entries: [
      { id: 'e-v2-1', schemaVersion: 2, kind: 'feed', start: 1_700_000_000_000, running: 0, deleted: 0, dirty: 1, localSeq: 1 },
    ],
    places: [{ id: 'cafe', name: 'Cafe', schemaVersion: 2, deleted: 0, dirty: 0, localSeq: 1 }],
    sharedSettings: [{ key: 'homeZone', value: 'America/Chicago', schemaVersion: 2, dirty: 0, localSeq: 1 }],
    deviceMeta: [{ key: 'deviceId', value: 'device-from-v2' }],
  };
}

describe('N-07.9 refuse a database newer than the app', () => {
  test('N-07.9 refuses a newer database with the same stores: rejects with a VersionError that classifies as db-too-new', async () => {
    const factory = new IDBFactory();
    const name = 'newer-1';
    await createNewerDatabase(factory, name, newerRows());
    expect(await nativeVersion(factory, name)).toBe(NEWER_VERSION * 10);

    const err = await openDb({ name, indexedDB: factory, IDBKeyRange, awaitPersistence: false }).then(
      () => undefined,
      (e: unknown) => e ?? new Error('rejected with nothing'),
    );

    expect(err, 'openDb resolved: the newer database was silently opened').toBeDefined();
    expect((err as { name?: string }).name).toBe('VersionError');
    expect(classifyBootError(err)).toBe('db-too-new');
  });

  test('N-07.9 nothing is written: entries, places, sharedSettings and deviceMeta are exactly as before (rows from the newer app, unchanged)', async () => {
    const factory = new IDBFactory();
    const name = 'newer-2';
    await createNewerDatabase(factory, name, newerRows());
    const before = await dump(factory, name);

    await openDb({ name, indexedDB: factory, IDBKeyRange, awaitPersistence: true }).catch(() => undefined);

    expect(await dump(factory, name)).toEqual(before);
    expect(await nativeVersion(factory, name)).toBe(NEWER_VERSION * 10);
  });

  test('N-07.9 no seeding on refusal: a newer database with empty settings tables stays empty (no deviceId, no Home place, no homeZone, no persisted flag)', async () => {
    const factory = new IDBFactory();
    const name = 'newer-3';
    // Only one entry; the three tables that seed() and requestPersistence() write to are empty.
    await createNewerDatabase(factory, name, { entries: newerRows().entries! });
    const before = await dump(factory, name);
    expect(before.deviceMeta).toEqual([]);
    expect(before.places).toEqual([]);
    expect(before.sharedSettings).toEqual([]);

    await openDb({ name, indexedDB: factory, IDBKeyRange, awaitPersistence: true }).catch(() => undefined);

    const after = await dump(factory, name);
    expect(after.deviceMeta).toEqual([]);
    expect(after.places).toEqual([]);
    expect(after.sharedSettings).toEqual([]);
    expect(after.entries).toEqual(before.entries);
  });

  test('N-07.9 storage.persist() is not requested for a refused database', async () => {
    const factory = new IDBFactory();
    const name = 'newer-4';
    await createNewerDatabase(factory, name, newerRows());
    let calls = 0;
    const storage = {
      persist: async () => {
        calls++;
        return true;
      },
    };

    await openDb({ name, indexedDB: factory, IDBKeyRange, storage }).catch(() => undefined);

    expect(calls).toBe(0);
  });

  test('N-07.9 the refusal closes its own connection: no connection opened by openDb is still open when it rejects (fails if the guard omits db.close())', async () => {
    // The app's versionchange handler also closes the connection, but only when another
    // connection asks for an upgrade, so it would mask a missing close() in an upgrade-based
    // check. Look at the connections directly instead.
    const base = new IDBFactory();
    const name = 'newer-5';
    await createNewerDatabase(base, name, newerRows());

    const opened: { db: IDBDatabase; closed: boolean }[] = [];
    const tracking = new Proxy(base, {
      get(target, prop) {
        if (prop !== 'open') return Reflect.get(target, prop, target);
        return (n: string, v?: number) => {
          const req = target.open(n, v);
          req.addEventListener('success', () => {
            const rec = { db: req.result as unknown as IDBDatabase, closed: false };
            const orig = req.result.close.bind(req.result);
            req.result.close = () => {
              rec.closed = true;
              orig();
            };
            opened.push(rec);
          });
          return req;
        };
      },
    }) as unknown as IDBFactory;

    await openDb({ name, indexedDB: tracking, IDBKeyRange, awaitPersistence: false }).catch(() => undefined);

    expect(opened.length, 'openDb never opened a connection: the test is not observing anything').toBeGreaterThan(0);
    expect(opened.filter((c) => !c.closed).length, 'connections left open by the refused openDb').toBe(0);
  });

  test('N-07.9 after a refusal the newer app can still upgrade the database straight away', async () => {
    const factory = new IDBFactory();
    const name = 'newer-6';
    await createNewerDatabase(factory, name, newerRows());
    await openDb({ name, indexedDB: factory, IDBKeyRange, awaitPersistence: false }).catch(() => undefined);

    const next = raw(factory, name, NEWER_VERSION);
    await next.open();
    expect(next.verno).toBe(NEWER_VERSION);
    next.close();
    expect(await nativeVersion(factory, name)).toBe(NEWER_VERSION * 10);
  });

  test('N-07.9 a patched current-version database (Dexie schema-patch missing the running index) opens normally and keeps its rows', async () => {
    // Dexie bumps a database to a higher native version within the same major version when the declared stores differ
    // from the ones on disk (here: a current-version database created without the `running` index). That is the app's
    // own data, not a newer app's, so it must not be refused.
    const factory = new IDBFactory();
    const name = 'patched-1';
    const old = new Dexie(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
    old.version(SCHEMA_VERSION).stores({ ...V1_STORES, entries: 'id, start, [kind+start], dirty' });
    await old.table('entries').bulkPut([
      { id: 'e-old-1', schemaVersion: SCHEMA_VERSION, kind: 'feed', start: 1_700_000_000_000, running: 0, deleted: 0, dirty: 1, localSeq: 1 },
    ]);
    await old.table('deviceMeta').bulkPut([{ key: 'deviceId', value: 'device-old' }]);
    old.close();
    expect(await nativeVersion(factory, name)).toBe(SCHEMA_VERSION * 10);

    const db = await openDb({ name, indexedDB: factory, IDBKeyRange, awaitPersistence: false });

    expect(await nativeVersion(factory, name), 'premise: Dexie patched the schema within the current major version').toBeGreaterThan(SCHEMA_VERSION * 10);
    expect(await nativeVersion(factory, name)).toBeLessThan(NEWER_VERSION * 10);
    expect(db.isOpen()).toBe(true);
    expect((await db.entries.get('e-old-1'))?.id).toBe('e-old-1');
    expect((await db.deviceMeta.get('deviceId'))?.value).toBe('device-old');
    db.close();
  });

  test('N-07.9 control: a frozen v1 database still opens and keeps its rows', async () => {
    const factory = new IDBFactory();
    const name = 'same-1';
    await createV1Database(factory, name);
    expect(await nativeVersion(factory, name)).toBe(10);

    const db = await openDb({ name, indexedDB: factory, IDBKeyRange, awaitPersistence: false });

    expect(db.verno).toBe(SCHEMA_VERSION);
    expect((await db.deviceMeta.get('units'))?.value).toBe('metric');
    expect(await db.entries.count()).toBeGreaterThan(0);
    db.close();
  });

  test('N-07.9 control: a brand-new database opens at the current version and is seeded', async () => {
    const factory = new IDBFactory();
    const name = 'fresh-1';

    const db = await openDb({ name, indexedDB: factory, IDBKeyRange, awaitPersistence: false });

    expect(await db.places.get('home')).toBeDefined();
    expect(await db.sharedSettings.get('homeZone')).toBeDefined();
    db.close();
    expect(await nativeVersion(factory, name)).toBe(SCHEMA_VERSION * 10);
  });
});
