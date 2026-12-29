// The frozen v4 fixtures (tests/fixtures/schema/v4.ts and exports/v4-sample.json), made before version 5 (#226,
// data-model-and-storage.md 7.4.5 rule 6): what 0.3.0 holds. These must keep passing with every later version's code.
// Synthetic data only.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Dexie from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { validateEntry, validatePlace, validateSharedSetting } from '../../../src/domain/validate';
import type { Entry } from '../../../src/domain/types';
import { checkImportText } from '../../../src/io/import-check';
import { rawDump } from '../../fixtures/backup-harness';
import { openHarness } from '../../fixtures/harness';
import { V4_STORES, V4_VERSION, createV4Database, v4Sample } from '../../fixtures/schema/v4';

const IMPORT = { now: 0, mode: 'import' } as const;
const atCurrentVersion = <T extends object>(record: T) => ({ ...record, schemaVersion: SCHEMA_VERSION });
const entries = v4Sample.entries as unknown as Entry[];
const schemaOf = (db: Dexie) => Object.fromEntries(db.tables.map((t) =>
  [t.name, [t.schema.primKey.src, ...t.schema.indexes.map((i) => i.src)]]));

// SHA-256 with CRLF read as LF. A change here means a frozen file was edited: restore the file, don't update the hash.
const FROZEN = [
  ['schema/v4.ts', 'cac41c0c3b78c20bb391dad2aebc7cb178d052aec0dbfe244be47efc98ad26e7'],
  ['exports/v4-sample.json', '5d7e69e850b80db622660a4b3b169be385e735aaa8fbd6dfe7ed0ba6b45e253c'],
] as const;

describe('N-07.123 the frozen version 4 files are unchanged', () => {
  test.each(FROZEN)('N-07.123 control: %s has its frozen hash', (path, hash) => {
    const text = readFileSync(join(__dirname, '..', '..', 'fixtures', path), 'utf8').replace(/\r\n/g, '\n');
    expect(createHash('sha256').update(text).digest('hex')).toBe(hash);
  });
});

describe('N-07.123 the frozen version 4 data', () => {
  test('N-07.123 control: it holds every kind, each old mixedWith value, deleted solids, running timers, baby and pair settings', () => {
    expect(v4Sample.schemaVersion).toBe(4);
    expect([v4Sample.entries.length, v4Sample.places.length, v4Sample.sharedSettings.length]).toEqual([38, 3, 9]);
    expect(new Set(entries.map((e) => e.kind)))
      .toEqual(new Set(['diaper', 'feed', 'sleep', 'solids', 'medicine', 'temperature', 'growth', 'outing']));
    const mixed = (deleted: 0 | 1) => entries.filter((e) => e.kind === 'solids' && e.deleted === deleted)
      .map((e) => (e.details as unknown as { mixedWith: unknown }).mixedWith);
    expect(new Set(mixed(0))).toEqual(new Set([null, 'nothing', 'formula', 'breast_milk', 'other']));
    expect(new Set(mixed(1))).toEqual(new Set(['nothing', 'other']));
    expect(entries.filter((e) => e.running === 1 && e.deleted === 0).map((e) => e.kind).sort()).toEqual(['feed', 'outing', 'sleep']);
    const keys = v4Sample.sharedSettings.map((s) => s.key.split(':')[0]);
    expect(keys).toContain('baby');
    expect(keys).toContain('pair');
  });

  test('N-07.123 control: the current app keeps the tables of the snapshot', async () => {
    const h = await openHarness();
    const snapshot = new Dexie('v4-snapshot', { indexedDB: new IDBFactory() as unknown as globalThis.IDBFactory, IDBKeyRange });
    snapshot.version(V4_VERSION).stores(V4_STORES);
    await snapshot.open();
    expect(schemaOf(h.db)).toEqual(schemaOf(snapshot));
    snapshot.close();
    h.db.close();
  });

  test('N-07.123 control: the current app opens a stored v4 database with every record and local field kept', async () => {
    const factory = new IDBFactory();
    await createV4Database(factory, 'v4-fixture');
    const before = await rawDump(factory, 'v4-fixture');
    const h = await openHarness({ factory, name: 'v4-fixture', now: v4Sample.exportedAt + 60_000 });
    h.db.close();
    const after = await rawDump(factory, 'v4-fixture');
    for (const table of ['entries', 'places', 'sharedSettings'] as const) {
      expect(JSON.stringify(after[table])).toBe(JSON.stringify(before[table].map(atCurrentVersion)));
    }
    expect(after.deviceMeta).toEqual(before.deviceMeta);
  });

  test('N-07.123 control: every record of the sample is valid and the import check accepts the file', () => {
    for (const e of entries) expect(validateEntry(atCurrentVersion(e), IMPORT), e.id).toEqual([]);
    for (const p of v4Sample.places) expect(validatePlace(atCurrentVersion(p) as never, IMPORT)).toEqual([]);
    for (const s of v4Sample.sharedSettings) expect(validateSharedSetting(atCurrentVersion(s) as never, IMPORT)).toEqual([]);
    const res = checkImportText(JSON.stringify(v4Sample));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.checked.entries).toEqual(entries.map(atCurrentVersion));
    expect(res.checked.unreadableInFile).toBe(0);
  });
});
