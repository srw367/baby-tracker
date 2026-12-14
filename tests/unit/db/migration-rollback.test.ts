// N-07.8 (docs/design/solids.md 10, 13): a failing step rolls the upgrade back. A frozen v1 database is opened by the
// current code with migrateV2 mocked to throw on the third record, after two records were already changed inside the
// upgrade transaction. openDb() must reject, the error must classify as db-upgrade-failed (the boot error screen kind,
// with its own text), the native version must still be 10 and every raw record of every table must equal what it was
// before the attempt, so no data is lost. A second attempt with the mock still in place fails the same way.
// Records are read with the raw IndexedDB API, not through Dexie or the repository. Synthetic data only.
import { SCHEMA_VERSION } from '../../../src/domain/schema-version';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { openDb } from '../../../src/db/open';
import { BOOT_ERROR_TEXT, classifyBootError } from '../../../src/ui/boot-error';
import { createV1Database, v1Sample } from '../../fixtures/schema/v1';

const state = vi.hoisted(() => ({ calls: 0, throwAt: 3 }));
vi.mock('../../../src/db/migrations/v002', () => ({
  migrateV2: (record: Record<string, unknown>) => {
    state.calls += 1;
    if (state.calls === state.throwAt) throw new Error('synthetic failure in the middle of the upgrade');
    return { ...record, schemaVersion: 2 };
  },
}));

const TABLES = ['entries', 'places', 'sharedSettings', 'deviceMeta'] as const;

async function rawDump(factory: IDBFactory, name: string): Promise<{ version: number; rows: Record<string, unknown[]> }> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = factory.open(name);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const rows: Record<string, unknown[]> = {};
  for (const t of TABLES) {
    rows[t] = await new Promise<unknown[]>((resolve, reject) => {
      const g = db.transaction(t, 'readonly').objectStore(t).getAll();
      g.onsuccess = () => resolve(g.result as unknown[]);
      g.onerror = () => reject(g.error);
    });
  }
  const version = db.version;
  db.close();
  return { version, rows };
}

const open = (factory: IDBFactory, name: string) => openDb({ name, indexedDB: factory as never, IDBKeyRange, awaitPersistence: false });

describe('N-07.8 a failing migration step rolls back and loses nothing', () => {
  beforeEach(() => {
    state.calls = 0;
    state.throwAt = 3;
  });

  test('N-07.8 openDb rejects, classifies as db-upgrade-failed, the native version stays 10 and every raw record is byte-for-byte as before', async () => {
    const factory = new IDBFactory();
    const name = 'rollback-1';
    await createV1Database(factory, name);
    const before = await rawDump(factory, name);
    expect(before.version).toBe(10);
    expect(before.rows.entries).toHaveLength(v1Sample.entries.length);

    const err = await open(factory, name).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(err, 'the upgrade failure must reject openDb').toBeDefined();
    expect(state.calls, 'the step ran for two records before it threw on the third').toBe(3);
    expect(classifyBootError(err)).toBe('db-upgrade-failed');
    expect(BOOT_ERROR_TEXT['db-upgrade-failed'].title.length).toBeGreaterThan(0);
    expect(BOOT_ERROR_TEXT['db-upgrade-failed'].help).toMatch(/entries are safe/i);

    const after = await rawDump(factory, name);
    expect(after.version).toBe(10);
    expect(JSON.stringify(after.rows)).toBe(JSON.stringify(before.rows)); // byte for byte, field order included
    expect(after.rows).toEqual(before.rows);
    for (const rec of after.rows.entries as Array<{ schemaVersion: number }>) expect(rec.schemaVersion).toBe(1);
  });

  test('N-07.8 a second attempt with the failure still in place fails the same way and changes nothing', async () => {
    const factory = new IDBFactory();
    const name = 'rollback-2';
    await createV1Database(factory, name);
    const before = await rawDump(factory, name);

    const first = await open(factory, name).then(() => undefined, (e: unknown) => e);
    state.calls = 0; // "Try again" reloads the page: the same upgrade runs again from the start
    const second = await open(factory, name).then(() => undefined, (e: unknown) => e);

    expect(classifyBootError(first)).toBe('db-upgrade-failed');
    expect(classifyBootError(second)).toBe('db-upgrade-failed');
    const after = await rawDump(factory, name);
    expect(after.version).toBe(10);
    expect(after.rows).toEqual(before.rows);
  });

  test('N-07.8 once the cause is gone the same data upgrades: v1 records come out at the current version, nothing lost', async () => {
    const factory = new IDBFactory();
    const name = 'rollback-3';
    await createV1Database(factory, name);
    const before = await rawDump(factory, name);
    await open(factory, name).catch(() => undefined);
    state.throwAt = -1; // the failure is fixed

    const db = await open(factory, name);
    db.close();
    const after = await rawDump(factory, name);
    expect(after.version).toBe(SCHEMA_VERSION * 10);
    for (const t of ['entries', 'places', 'sharedSettings'] as const) {
      expect(after.rows[t]).toHaveLength(before.rows[t]!.length);
      for (const rec of after.rows[t] as Array<{ schemaVersion: number }>) expect(rec.schemaVersion).toBe(SCHEMA_VERSION);
    }
  });
});
