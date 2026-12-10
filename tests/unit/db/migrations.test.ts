// N-07 migrations (design 7, 7.2; ADR 0010). With only v1 released these tests
// cover: the chain runner, the guard that every step has a migration file, and
// "open an existing v1 database with the current code and keep every record".
// This file is the template for the v1 -> v2 test when v2 exists (design 7.2).
//
// ASSUMED API (not named in the design, reported to the PM):
//   src/db/migrations/index.ts exports
//     migrateRecord(record: unknown, table: 'entries'|'places'|'sharedSettings',
//                   fromVersion: number): unknown
//   which runs every step from `fromVersion` up to SCHEMA_VERSION.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { migrateRecord } from '../../../src/db/migrations';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { MIN, S0 } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';
import { V1_DEVICE_ID, createV1Database, v1LocalState, v1Sample } from '../../fixtures/schema/v1';

const migrationsDir = fileURLToPath(new URL('../../../src/db/migrations', import.meta.url));

describe('N-07 migration chain runner', () => {
  test('N-07.1 a record already at the current version passes through unchanged', () => {
    const rec = { ...v1Sample.entries[0]!, schemaVersion: SCHEMA_VERSION };
    expect(migrateRecord(structuredClone(rec), 'entries', SCHEMA_VERSION)).toEqual(rec);
  });

  test('N-07.2 a v1 record (every table) migrates to the current version with all v1 fields intact', () => {
    // With SCHEMA_VERSION = 1 this is the identity. When v2 lands, the v2 test
    // asserts the changed fields and that every other field equals the input.
    const cases = [
      ['entries', v1Sample.entries[0]!],
      ['places', v1Sample.places[1]!],
      ['sharedSettings', v1Sample.sharedSettings[0]!],
    ] as const;
    for (const [table, rec] of cases) {
      const out = migrateRecord(structuredClone(rec), table, 1) as Record<string, unknown>;
      expect(out.schemaVersion).toBe(SCHEMA_VERSION);
      for (const [k, v] of Object.entries(rec)) {
        if (k !== 'schemaVersion') expect(out[k]).toEqual(v);
      }
    }
  });

  test('N-07.2 the runner does not mutate its input record', () => {
    const rec = structuredClone(v1Sample.entries[1]!);
    const copy = structuredClone(rec);
    migrateRecord(rec, 'entries', 1);
    expect(rec).toEqual(copy);
  });

  test('N-07.3 a record from a newer version than the app is refused', () => {
    expect(() => migrateRecord({ schemaVersion: SCHEMA_VERSION + 1 }, 'entries', SCHEMA_VERSION + 1)).toThrow();
  });

  test('N-07.3 a record from version 0 (before the first release) is refused', () => {
    expect(() => migrateRecord({ schemaVersion: 0 }, 'entries', 0)).toThrow();
  });

  test('N-07.4 a migration file exists for every step 2..SCHEMA_VERSION and the runner module exists', () => {
    expect(existsSync(resolve(migrationsDir, 'index.ts'))).toBe(true);
    for (let v = 2; v <= SCHEMA_VERSION; v += 1) {
      const file = resolve(migrationsDir, `v${String(v).padStart(3, '0')}.ts`);
      expect(existsSync(file), `missing ${file}`).toBe(true);
    }
  });
});

describe('N-07.2 opening an existing v1 database with the current code', () => {
  async function openMigrated() {
    const factory = new IDBFactory();
    const name = 'migrate-v1';
    await createV1Database(factory, name);
    const h = await openHarness({ factory, name });
    return h;
  }

  test('N-07.2 every table keeps the same record ids and counts (7 entries, 2 places, 2 settings)', async () => {
    const h = await openMigrated();
    expect((await h.db.entries.toArray()).map((e) => e.id).sort()).toEqual(v1Sample.entries.map((e) => e.id).sort());
    expect(await h.db.entries.count()).toBe(7);
    expect((await h.db.places.toArray()).map((p) => p.id).sort()).toEqual(v1Sample.places.map((p) => p.id).sort());
    expect((await h.db.sharedSettings.toArray()).map((s) => s.key).sort()).toEqual(
      v1Sample.sharedSettings.map((s) => s.key).sort(),
    );
    h.db.close();
  });

  test('N-07.2 every record is carried over field for field (v1 -> current)', async () => {
    const h = await openMigrated();
    for (const [i, e] of v1Sample.entries.entries()) {
      const stored = await h.db.entries.get(e.id);
      expect(stored, e.id).toMatchObject({ ...e, schemaVersion: SCHEMA_VERSION });
      expect(stored!.dirty).toBe(v1LocalState(i).dirty);
      expect(stored!.localSeq).toBe(v1LocalState(i).localSeq);
    }
    h.db.close();
  });

  test('N-07.2 every record now carries schemaVersion = SCHEMA_VERSION', async () => {
    const h = await openMigrated();
    for (const rec of [
      ...(await h.db.entries.toArray()),
      ...(await h.db.places.toArray()),
      ...(await h.db.sharedSettings.toArray()),
    ]) {
      expect(rec.schemaVersion).toBe(SCHEMA_VERSION);
    }
    h.db.close();
  });

  test('D-05 / N-07.2 the tombstone is still deleted and still hidden from normal reads', async () => {
    const h = await openMigrated();
    const tombstone = v1Sample.entries.find((e) => e.deleted === 1)!;
    expect((await h.db.entries.get(tombstone.id))!.deleted).toBe(1);
    expect(await h.entries.get(tombstone.id)).toBeUndefined();
    expect((await h.entries.get(tombstone.id, { includeDeleted: true }))?.id).toBe(tombstone.id);
    h.db.close();
  });

  test('D-07 / N-07.2 the running timer is still found by listRunning()', async () => {
    const h = await openMigrated();
    const ids = v1Sample.entries.filter((e) => e.running === 1).map((e) => e.id).sort();
    expect((await h.entries.listRunning()).map((e) => e.id).sort()).toEqual(ids);
    h.db.close();
  });

  test('D-07 / N-07.2 the running timer can still be stopped after migration', async () => {
    const h = await openMigrated();
    const running = v1Sample.entries.find((e) => e.running === 1)!;
    h.clock.set(running.start + 90 * MIN);
    const res = await h.entries.stopTimer(running.id);
    expect(res.entry.end).toBe(running.start + 90 * MIN);
    expect(res.entry.running).toBe(0);
    h.db.close();
  });

  test('N-07.2 indexed queries still work on migrated data: latestByKind(feed) is the bottle', async () => {
    const h = await openMigrated();
    const latest = await h.entries.latestByKind('feed');
    expect(latest?.id).toBe(v1Sample.entries[5]!.id); // bottle at 04:30Z beats the breast feed at 02:00Z
    h.db.close();
  });

  test('F-09.2 / N-07.2 the existing deviceId is kept (not regenerated)', async () => {
    const h = await openMigrated();
    expect(h.deviceId).toBe(V1_DEVICE_ID);
    h.db.close();
  });

  test('N-07.2 seeding does not overwrite existing seed-type records: homeZone stays America/Chicago, Home keeps its createdAt', async () => {
    const h = await openMigrated();
    expect((await h.db.sharedSettings.get('homeZone'))!.value).toBe('America/Chicago');
    const home = await h.db.places.get('home');
    expect(home!.createdAt).toBe(v1Sample.places[0]!.createdAt);
    expect(await h.db.places.count()).toBe(2);
    h.db.close();
  });

  test('N-07.2 unrelated deviceMeta from v1 (units) is kept', async () => {
    const h = await openMigrated();
    expect((await h.db.deviceMeta.get('units'))!.value).toBe('metric');
    h.db.close();
  });

  test('N-07.2 the temporary default location survives migration and is still applied to new entries', async () => {
    const h = await openMigrated();
    h.clock.set(S0 + 5 * MIN);
    expect(await h.settings.getTempLocation()).toEqual(v1Sample.sharedSettings[1]!.value);
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    expect(entry.location).toEqual(v1Sample.sharedSettings[1]!.value);
    h.db.close();
  });
});
