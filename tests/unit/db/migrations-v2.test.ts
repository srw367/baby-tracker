// #33 (docs/design/solids.md 10, 13): the v1 -> v2 step. N-07.5 (migrateV2), N-07.6 (open v1 at v2, nothing becomes pending),
// N-07.10 (everything but schemaVersion kept byte for byte), upgrade idempotent (a second open changes nothing).
// The frozen v1 database comes from tests/fixtures/schema/v1.ts; records are read with the raw IndexedDB API, not through
// Dexie or the repository, so a `modify` that returns instead of assigning ctx.value is caught. Synthetic data only.
import Dexie from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { migrateV2 } from '../../../src/db/migrations/v002';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { openHarness } from '../../fixtures/harness';
import { V1_STORES, createV1Database, v1Sample } from '../../fixtures/schema/v1';

const TABLES = ['entries', 'places', 'sharedSettings', 'deviceMeta'] as const;
type Dump = Record<(typeof TABLES)[number], Record<string, unknown>[]>;

/** Every record of every table, read with the raw IndexedDB API (no Dexie, no repository). */
async function rawDump(factory: IDBFactory, name: string): Promise<{ version: number; rows: Dump }> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = factory.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const rows = {} as Dump;
  for (const t of TABLES) {
    rows[t] = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const g = db.transaction(t, 'readonly').objectStore(t).getAll();
      g.onsuccess = () => resolve(g.result as Record<string, unknown>[]);
      g.onerror = () => reject(g.error);
    });
  }
  const version = db.version;
  db.close();
  return { version, rows };
}
const byId = (rows: Record<string, unknown>[]) => [...rows].sort((a, b) => String(a.id ?? a.key).localeCompare(String(b.id ?? b.key)));
const without = (r: Record<string, unknown>, k: string) => {
  const { [k]: _gone, ...rest } = r;
  return rest;
};

/** The frozen v1 database plus the awkward records of N-07.10: unknown keys at three levels and a record that fails validation. */
async function awkwardV1(factory: IDBFactory, name: string) {
  await createV1Database(factory, name);
  const db = new Dexie(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
  db.version(1).stores(V1_STORES);
  const base = v1Sample.entries[0]!;
  await db.table('entries').bulkPut([
    {
      ...base,
      id: '77777777-7777-4777-8777-777777777771',
      topLevelExtra: { nested: [1, 2] },
      details: { ...(base.details as object), detailsExtra: 'x' },
      location: { ...base.location, locationExtra: 1 },
      dirty: 0,
      localSeq: 90,
    },
    { ...base, id: '77777777-7777-4777-8777-777777777772', kind: 'mystery', details: null, start: -5, dirty: 1, localSeq: 91 },
  ]);
  db.close();
}

describe('N-07.5 migrateV2 is the identity apart from schemaVersion', () => {
  const cases = [
    ['an entry', 'entries', v1Sample.entries[0]!],
    ['a place', 'places', v1Sample.places[1]!],
    ['a shared setting', 'sharedSettings', v1Sample.sharedSettings[0]!],
  ] as const;
  test.each(cases)('N-07.5 %s: same record with schemaVersion 2, every other field equal, input not mutated', (_l, table, rec) => {
    const input = { ...structuredClone(rec), dirty: 1, localSeq: 7, updatedAt: 123 } as Record<string, unknown>;
    const copy = structuredClone(input);
    const out = migrateV2(input, table);
    expect(input).toEqual(copy);
    expect(out.schemaVersion).toBe(2);
    expect(without(out, 'schemaVersion')).toEqual(without(copy, 'schemaVersion'));
  });
});

describe('N-07.6 / N-07.10 opening the frozen v1 database at v2', () => {
  test('N-07.6 the app is at SCHEMA_VERSION 2', () => {
    expect(SCHEMA_VERSION).toBe(2);
  });

  test('N-07.10 every raw record equals its v1 original except schemaVersion 2; counts, tombstone and running timer kept', async () => {
    const factory = new IDBFactory();
    const name = 'v1-to-v2';
    await awkwardV1(factory, name);
    const before = await rawDump(factory, name);
    expect(before.version).toBe(10);

    const h = await openHarness({ factory, name });
    const pending = await h.entries.countPending();
    const running = (await h.entries.listRunning()).map((e) => e.id);
    h.db.close();

    const after = await rawDump(factory, name);
    expect(after.version).toBe(20);
    for (const t of ['entries', 'places', 'sharedSettings'] as const) {
      expect(after.rows[t], `${t} count`).toHaveLength(before.rows[t].length);
      const bs = byId(before.rows[t]);
      const as = byId(after.rows[t]);
      expect(as.map((r) => r.schemaVersion), t).toEqual(as.map(() => 2));
      // Compared after removing only schemaVersion: dirty, localSeq, updatedAt, unknown keys, tombstones, damaged records.
      expect(as.map((r) => without(r, 'schemaVersion'))).toEqual(bs.map((r) => without(r, 'schemaVersion')));
    }
    // deviceMeta is not versioned: each v1 record is kept as it was (the app may add its own flags)
    for (const m of before.rows.deviceMeta) expect(after.rows.deviceMeta).toContainEqual(m);
    const stillRunning = v1Sample.entries.filter((e) => e.running === 1 && e.deleted === 0).map((e) => e.id);
    expect(running.sort()).toEqual(stillRunning.sort());
    expect(pending).toBe(before.rows.entries.filter((e) => e.dirty === 1).length + before.rows.places.filter((p) => p.dirty === 1).length + before.rows.sharedSettings.filter((s) => s.dirty === 1).length);
  });

  test('N-07.6 the upgrade is idempotent: opening again (still v2) changes nothing', async () => {
    const factory = new IDBFactory();
    const name = 'v1-to-v2-twice';
    await awkwardV1(factory, name);
    (await openHarness({ factory, name })).db.close();
    const first = await rawDump(factory, name);

    (await openHarness({ factory, name })).db.close();
    const second = await rawDump(factory, name);

    expect(second).toEqual(first);
    expect(second.version).toBe(20);
  });
});
