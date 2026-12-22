// Database schema, opening and seeding (design 4.1, 4.3, 2.5, 7). Unit level.
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { openDb } from '../../../src/db/open';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { NY } from '../../fixtures/builders';
import { UUID_V4, openHarness } from '../../fixtures/harness';

let n = 0;
const freshName = () => `schema-test-${++n}`;

describe('N-07 schema version', () => {
  test('N-07.1 SCHEMA_VERSION is a positive integer', () => {
    expect(Number.isInteger(SCHEMA_VERSION)).toBe(true);
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(1);
  });

  test('N-07.1 a freshly opened db is at the Dexie version equal to SCHEMA_VERSION', async () => {
    const db = await openDb({ name: freshName(), indexedDB: new IDBFactory(), IDBKeyRange });
    expect(db.verno).toBe(SCHEMA_VERSION);
    db.close();
  });

  test('N-07.1 after a restart the db is still at SCHEMA_VERSION', async () => {
    const factory = new IDBFactory();
    const name = freshName();
    const first = await openDb({ name, indexedDB: factory, IDBKeyRange });
    first.close();
    const second = await openDb({ name, indexedDB: factory, IDBKeyRange });
    expect(second.verno).toBe(SCHEMA_VERSION);
    second.close();
  });

  test('N-07.1 every record written by the app carries schemaVersion = SCHEMA_VERSION', async () => {
    const h = await openHarness();
    await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    await h.settings.setTempLocation({ placeId: null, name: 'Park' });
    await h.settings.addPlace('Grandma');
    for (const rec of [
      ...(await h.db.entries.toArray()),
      ...(await h.db.places.toArray()),
      ...(await h.db.sharedSettings.toArray()),
    ]) {
      expect(rec.schemaVersion).toBe(SCHEMA_VERSION);
    }
    h.db.close();
  });
});

describe('N-07 / D-07 v1 table and index layout (ADR 0008)', () => {
  test('N-07 the four tables exist', async () => {
    const db = await openDb({ name: freshName(), indexedDB: new IDBFactory(), IDBKeyRange });
    expect(db.tables.map((t) => t.name).sort()).toEqual(['deviceMeta', 'entries', 'places', 'sharedSettings']);
    db.close();
  });

  test('N-07 entries is keyed by id with indexes start, [kind+start], running and dirty', async () => {
    const db = await openDb({ name: freshName(), indexedDB: new IDBFactory(), IDBKeyRange });
    expect(db.entries.schema.primKey.name).toBe('id');
    const names = db.entries.schema.indexes.map((i) => i.name).sort();
    expect(names).toEqual(['[kind+start]', 'dirty', 'running', 'start']);
    db.close();
  });

  test('N-07 places and sharedSettings are indexed by dirty; keys are id and key; deviceMeta is keyed by key', async () => {
    const db = await openDb({ name: freshName(), indexedDB: new IDBFactory(), IDBKeyRange });
    expect(db.places.schema.primKey.name).toBe('id');
    expect(db.places.schema.indexes.map((i) => i.name)).toEqual(['dirty']);
    expect(db.sharedSettings.schema.primKey.name).toBe('key');
    expect(db.sharedSettings.schema.indexes.map((i) => i.name)).toEqual(['dirty']);
    expect(db.deviceMeta.schema.primKey.name).toBe('key');
    expect(db.deviceMeta.schema.indexes).toEqual([]);
    db.close();
  });
});

describe('D-07 first open seeds the database (design 4.3)', () => {
  test('F-09.2 first open creates a deviceId (lowercase UUID v4) in deviceMeta', async () => {
    const db = await openDb({ name: freshName(), indexedDB: new IDBFactory(), IDBKeyRange });
    const rec = await db.deviceMeta.get('deviceId');
    expect(rec?.value).toMatch(UUID_V4);
    db.close();
  });

  test("F-16.3 first open seeds place 'home' named Home", async () => {
    const db = await openDb({ name: freshName(), indexedDB: new IDBFactory(), IDBKeyRange });
    const home = await db.places.get('home');
    expect(home).toBeDefined();
    expect(home!.name).toBe('Home');
    expect(home!.deleted).toBe(0);
    db.close();
  });

  test('D-11.4 first open seeds sharedSettings homeZone = America/New_York', async () => {
    const db = await openDb({ name: freshName(), indexedDB: new IDBFactory(), IDBKeyRange });
    const hz = await db.sharedSettings.get('homeZone');
    expect(hz?.value).toBe(NY);
    db.close();
  });

  test('D-07 seeding is idempotent: reopening keeps one deviceId, one home place, one homeZone', async () => {
    const factory = new IDBFactory();
    const name = freshName();
    const first = await openDb({ name, indexedDB: factory, IDBKeyRange });
    const deviceId = (await first.deviceMeta.get('deviceId'))!.value;
    const placeCount = await first.places.count();
    const settingCount = await first.sharedSettings.count();
    const metaCount = await first.deviceMeta.count();
    first.close();

    const second = await openDb({ name, indexedDB: factory, IDBKeyRange });
    expect((await second.deviceMeta.get('deviceId'))!.value).toBe(deviceId);
    expect(await second.places.count()).toBe(placeCount);
    expect(await second.sharedSettings.count()).toBe(settingCount);
    expect(await second.deviceMeta.count()).toBe(metaCount);
    second.close();
  });

  test('D-07 two databases on separate factories get different deviceIds', async () => {
    const a = await openDb({ name: freshName(), indexedDB: new IDBFactory(), IDBKeyRange });
    const b = await openDb({ name: freshName(), indexedDB: new IDBFactory(), IDBKeyRange });
    expect((await a.deviceMeta.get('deviceId'))!.value).not.toBe((await b.deviceMeta.get('deviceId'))!.value);
    a.close();
    b.close();
  });

  test('D-06 deviceMeta records are device-local: no dirty or localSeq fields', async () => {
    const db = await openDb({ name: freshName(), indexedDB: new IDBFactory(), IDBKeyRange });
    for (const rec of await db.deviceMeta.toArray()) {
      expect(rec).not.toHaveProperty('dirty');
      expect(rec).not.toHaveProperty('localSeq');
    }
    db.close();
  });
});

// D-07: ask the browser not to evict our data. openDb takes the storage manager as an injected option. The answer is not
// stored: nothing reads it, and writing it would take a write lock on every boot (#75, design 9.5, ADR 0047).
describe('D-07 storage persistence is requested at open', () => {
  const openWith = async (storage: unknown) => {
    const opts = { name: freshName(), indexedDB: new IDBFactory(), IDBKeyRange, storage };
    return openDb(opts as Parameters<typeof openDb>[0]);
  };

  test('D-07 opening the db calls persist() once and writes no persisted row when it resolves true', async () => {
    let calls = 0;
    const db = await openWith({
      persist: async () => {
        calls += 1;
        return true;
      },
    });
    expect(calls).toBe(1);
    expect(await db.deviceMeta.get('persisted')).toBeUndefined();
    db.close();
  });

  test('D-07 persist() is requested and no persisted row is written when it resolves false', async () => {
    let calls = 0;
    const db = await openWith({
      persist: async () => {
        calls += 1;
        return false;
      },
    });
    expect(calls).toBe(1);
    expect(await db.deviceMeta.get('persisted')).toBeUndefined();
    db.close();
  });

  test('D-07 openDb resolves and writes no persisted row when storage persistence is not available', async () => {
    const db = await openWith({});
    expect(await db.deviceMeta.get('persisted')).toBeUndefined();
    db.close();
  });

  test('D-07 openDb requests persist(), resolves and writes no persisted row when it rejects', async () => {
    let calls = 0;
    const db = await openWith({
      persist: () => {
        calls += 1;
        return Promise.reject(new Error('denied'));
      },
    });
    expect(calls).toBe(1);
    expect(await db.deviceMeta.get('persisted')).toBeUndefined();
    db.close();
  });

  test('D-07 openDb requests persist(), still resolves within persistTimeoutMs and writes no persisted row when persist() never resolves', async () => {
    let calls = 0;
    const opts = {
      name: freshName(),
      indexedDB: new IDBFactory(),
      IDBKeyRange,
      storage: {
        persist: () => {
          calls += 1;
          return new Promise<boolean>(() => {});
        },
      },
      persistTimeoutMs: 50,
    };
    const started = Date.now();
    const db = await openDb(opts as Parameters<typeof openDb>[0]);
    expect(Date.now() - started).toBeLessThan(900);
    expect(calls).toBe(1);
    expect(await db.deviceMeta.get('persisted')).toBeUndefined();
    db.close();
  }, 3000);

  test('N-04.7 awaitPersistence:false resolves without waiting for a persist() that never settles', async () => {
    const opts = {
      name: freshName(),
      indexedDB: new IDBFactory(),
      IDBKeyRange,
      storage: { persist: () => new Promise<boolean>(() => {}) },
      persistTimeoutMs: 1500,
      awaitPersistence: false,
    };
    const started = Date.now();
    const db = await openDb(opts as Parameters<typeof openDb>[0]);
    expect(Date.now() - started).toBeLessThan(1000);
    db.close();
  }, 5000);

  test('N-04.7 default awaitPersistence (true) waits up to persistTimeoutMs, then resolves', async () => {
    let calls = 0;
    const opts = {
      name: freshName(),
      indexedDB: new IDBFactory(),
      IDBKeyRange,
      storage: {
        persist: () => {
          calls += 1;
          return new Promise<boolean>(() => {});
        },
      },
      persistTimeoutMs: 300,
    };
    const started = Date.now();
    const db = await openDb(opts as Parameters<typeof openDb>[0]);
    expect(Date.now() - started).toBeGreaterThanOrEqual(250);
    expect(calls).toBe(1);
    expect(await db.deviceMeta.get('persisted')).toBeUndefined();
    db.close();
  }, 5000);
});
