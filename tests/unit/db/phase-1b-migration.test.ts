import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { expect, test, vi } from 'vitest';
import { openDb } from '../../../src/db/open';
import { AppDb } from '../../../src/db/schema';
import { classifyBootError } from '../../../src/ui/boot-error';
import { rawDump, rawPut } from '../../fixtures/backup-harness';
import { createV1Database } from '../../fixtures/schema/v1';
import { createV2Database } from '../../fixtures/schema/v2';
import { stampCurrent } from '../../fixtures/phase-1b';
import { SCHEMA_VERSION } from '../../../src/domain/schema-version';

const fault = vi.hoisted(() => ({ attempted: 0, failAt: 0 }));
vi.mock('../../../src/db/migrations/v003', async (importOriginal) => {
  const actual = await importOriginal<{ migrateV3(record: Record<string, unknown>, table: string): Record<string, unknown> }>();
  return {
    ...actual,
    migrateV3(record: Record<string, unknown>, table: string) {
      fault.attempted += 1;
      if (fault.attempted === fault.failAt) throw new Error('Synthetic v3 migration failure');
      return actual.migrateV3(record, table);
    },
  };
});

const open = (factory: IDBFactory, name: string) =>
  openDb({ name, indexedDB: factory as never, IDBKeyRange, awaitPersistence: false });

async function nativeVersion(factory: IDBFactory, name: string) {
  return new Promise<number>((resolve, reject) => {
    const req = factory.open(name);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const version = req.result.version;
      req.result.close();
      resolve(version);
    };
  });
}

test.each([
  { version: 1, create: createV1Database },
  { version: 2, create: createV2Database },
])('N-07 D-07 upgrades the frozen v$version database to the current version with a stamp-only change', async ({ create }) => {
  fault.failAt = 0;
  const factory = new IDBFactory();
  const name = 'upgrade-to-current';
  await create(factory, name);
  const starter = await rawDump(factory, name);
  await rawPut(factory, name, 'entries', { ...starter.entries[0], extraSyntheticData: { preserved: true } });
  const before = await rawDump(factory, name);

  const db = new AppDb(name, { indexedDB: factory as unknown as globalThis.IDBFactory, IDBKeyRange });
  await db.open();
  db.close();
  expect(await nativeVersion(factory, name)).toBe(SCHEMA_VERSION * 10);
  expect(await rawDump(factory, name)).toEqual({
    entries: before.entries.map(stampCurrent),
    places: before.places.map(stampCurrent),
    sharedSettings: before.sharedSettings.map(stampCurrent),
    deviceMeta: before.deviceMeta,
  });
});

test('N-07 rolls back the v3 database version and every table after a mid-upgrade exception', async () => {
  const factory = new IDBFactory();
  const name = 'v3-rollback';
  await createV2Database(factory, name);
  const before = await rawDump(factory, name);
  fault.attempted = 0;
  fault.failAt = 3;
  try {
    const failure = await open(factory, name).then((db) => { db.close(); return undefined; }, (error: unknown) => error);
    expect(fault.attempted).toBeGreaterThanOrEqual(3);
    expect(classifyBootError(failure)).toBe('db-upgrade-failed');
    expect(await nativeVersion(factory, name)).toBe(20);
    expect(await rawDump(factory, name)).toEqual(before);
  } finally {
    fault.failAt = 0;
  }
});
