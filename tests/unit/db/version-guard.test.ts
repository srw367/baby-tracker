// N-07.9 an app refuses a database newer than itself (design 7.3, 7.3.1; ADR 0014; issue #38).
// Dexie catches VersionError and silently reopens at the installed version when the stores
// are compatible, so a build at SCHEMA_VERSION 1 would open (and write into) a later
// version's data. openDb must refuse it with the error the db-too-new screen maps from.
//
// "Newer" database: native IndexedDB version 20 (Dexie version 2 x 10) with the same stores
// as v1, created through a raw Dexie so no app code touches it.
import Dexie from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { openDb } from '../../../src/db/open';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { classifyBootError } from '../../../src/ui/boot-error';
import { V1_STORES, createV1Database } from '../../fixtures/schema/v1';

const TABLES = Object.keys(V1_STORES);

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
  const db = raw(factory, name, 2);
  await db.open();
  const out: Record<string, unknown[]> = {};
  for (const t of TABLES) out[t] = await db.table(t).toArray();
  db.close();
  return out;
}

/** A database at Dexie version 2 (native 20) holding only the given rows. */
async function createNewerDatabase(factory: IDBFactory, name: string, rows: Record<string, object[]>): Promise<void> {
  const db = raw(factory, name, 2);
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
  test('N-07.9 the app under test is at SCHEMA_VERSION 1 (the premise of the other cases)', () => {
    expect(SCHEMA_VERSION).toBe(1);
  });

  test('N-07.9 refuses a native-version-20 database with the same stores: rejects with a VersionError that classifies as db-too-new', async () => {
    const factory = new IDBFactory();
    const name = 'newer-1';
    await createNewerDatabase(factory, name, newerRows());
    expect(await nativeVersion(factory, name)).toBe(20);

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
    expect(await nativeVersion(factory, name)).toBe(20);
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

  test('N-07.9 the refusal leaves the connection closed: the newer app can still upgrade the database straight away', async () => {
    const factory = new IDBFactory();
    const name = 'newer-5';
    await createNewerDatabase(factory, name, newerRows());
    await openDb({ name, indexedDB: factory, IDBKeyRange, awaitPersistence: false }).catch(() => undefined);

    const next = raw(factory, name, 3);
    await next.open(); // would hang if the refused connection were still open and ignoring versionchange
    expect(next.verno).toBe(3);
    next.close();
    expect(await nativeVersion(factory, name)).toBe(30);
  });

  test('N-07.9 control: a database at the same version (native 10) still opens and keeps its rows', async () => {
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

  test('N-07.9 control: a brand-new database opens at native version 10 and is seeded', async () => {
    const factory = new IDBFactory();
    const name = 'fresh-1';

    const db = await openDb({ name, indexedDB: factory, IDBKeyRange, awaitPersistence: false });

    expect(await db.places.get('home')).toBeDefined();
    expect(await db.sharedSettings.get('homeZone')).toBeDefined();
    db.close();
    expect(await nativeVersion(factory, name)).toBe(SCHEMA_VERSION * 10);
  });
});
