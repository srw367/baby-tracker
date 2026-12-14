// N-07.7 (docs/design/solids.md 10, 13): the frozen v2 fixtures (tests/fixtures/schema/v2.ts and exports/v2-sample.json) and
// "the current app reads them unchanged". The sample holds a diaper, a bottle, solids of the scale, oz and ml amount types,
// a solids tombstone with no liking, amount or mixed-with, and a running night sleep. When a later schema version ships,
// these tests must still pass with that version's code: a migration from v2 must keep every field. Synthetic data only.
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { migrateRecord } from '../../../src/db/migrations';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import type { Entry } from '../../../src/domain/types';
import { validateEntry, validatePlace, validateSharedSetting } from '../../../src/domain/validate';
import { checkImportText } from '../../../src/io/import-check';
import { openHarness, synced } from '../../fixtures/harness';
import { V2_DEVICE_ID, createV2Database, v2Sample } from '../../fixtures/schema/v2';

const IMPORT = { now: 0, mode: 'import' } as const;
const entries = v2Sample.entries as unknown as Entry[];
const atCurrentVersion = <T extends object>(record: T) => ({ ...record, schemaVersion: SCHEMA_VERSION });
const solids = entries.filter((e) => e.kind === 'solids');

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

describe('N-07.7 the frozen v2 fixtures are well formed', () => {
  test('N-07.7 the sample is a v2 export with solids of every amount type, a solids tombstone and a running sleep', () => {
    expect(v2Sample.schemaVersion).toBe(2);
    expect(solids.map((e) => (e.details as { amount: { unit: string } | null }).amount?.unit ?? null)).toEqual(['scale', 'oz', 'ml', null]);
    expect(solids.filter((e) => e.deleted === 1)).toHaveLength(1);
    expect(entries.filter((e) => e.running === 1).map((e) => e.kind)).toEqual(['sleep']);
    for (const r of [...v2Sample.entries, ...v2Sample.places, ...v2Sample.sharedSettings]) expect(r.schemaVersion).toBe(2);
  });

  test('N-07.7 every record of the sample passes validation with the current version stamp', () => {
    for (const e of entries) expect(validateEntry(atCurrentVersion(e), IMPORT), e.id).toEqual([]);
    for (const p of v2Sample.places) expect(validatePlace(atCurrentVersion(p) as never, IMPORT)).toEqual([]);
    for (const s of v2Sample.sharedSettings) expect(validateSharedSetting(atCurrentVersion(s) as never, IMPORT)).toEqual([]);
  });
});

describe('N-07.7 the current app reads the frozen v2 data unchanged', () => {
  test('N-07.7 opening the v2 database preserves every raw field and local state except the version stamp', async () => {
    const factory = new IDBFactory();
    const name = 'v2-fixture';
    await createV2Database(factory, name);
    const before = await rawDump(factory, name);
    expect(before.version).toBe(20);

    const h = await openHarness({ factory, name });
    h.db.close();
    const after = await rawDump(factory, name);

    expect(after.version).toBe(SCHEMA_VERSION * 10);
    for (const table of ['entries', 'places', 'sharedSettings'] as const) {
      const expected = before.rows[table]!.map((record) => atCurrentVersion(record as object));
      expect(after.rows[table]).toEqual(expected);
      expect(JSON.stringify(after.rows[table])).toBe(JSON.stringify(expected));
    }
    for (const m of before.rows.deviceMeta!) expect(after.rows.deviceMeta).toContainEqual(m);
  });

  test('N-07.7 the repository reads each v2 entry back equal to the fixture; the running sleep is still running; recent foods skip the tombstone', async () => {
    const factory = new IDBFactory();
    const name = 'v2-fixture-read';
    await createV2Database(factory, name);
    const h = await openHarness({ factory, name });

    for (const e of entries) expect(await h.entries.get(e.id, { includeDeleted: true }), e.id).toEqual(atCurrentVersion(e));
    expect((await h.entries.listRunning()).map((e) => e.id)).toEqual(entries.filter((e) => e.running === 1).map((e) => e.id));
    expect(await h.entries.recentFoods()).toEqual(['Peas', 'Pear', 'Banana']);
    expect((await h.entries.latestByKind('solids'))?.id).toBe(solids[2]!.id);
    expect(h.deviceId).toBe(V2_DEVICE_ID);
    // nothing became pending because the app opened the database
    const dirty = await h.db.entries.where('dirty').equals(1).count();
    expect(dirty).toBe(entries.length);
    expect(synced((await h.db.entries.get(entries[0]!.id))!)).toEqual(atCurrentVersion(entries[0]!));
  });

  test('N-07.7 the v2 sample passes the import check and every record comes out unchanged (migrating from v2 to the current version keeps every field)', () => {
    const res = checkImportText(JSON.stringify(v2Sample));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.checked.entries).toEqual(entries.map(atCurrentVersion));
    expect(res.checked.places).toEqual(v2Sample.places.map(atCurrentVersion));
    expect(res.checked.sharedSettings).toEqual(v2Sample.sharedSettings.map(atCurrentVersion));
  });

  test('N-07.7 migrateRecord from version 2 to the current version only stamps the version', () => {
    for (const e of v2Sample.entries) {
      const out = migrateRecord(structuredClone(e), 'entries', 2) as Record<string, unknown>;
      expect(out).toEqual({ ...e, schemaVersion: SCHEMA_VERSION });
    }
  });
});
