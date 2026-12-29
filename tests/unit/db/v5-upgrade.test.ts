// #226 version 5 (docs/design/solids.md 17.4, ADR 0064): what the phones hold at version 4, and versions 1 to 3, becomes
// version 5 with only the version changed, and older backups import with mixedWith unchanged. N-07.123, N-07.124.
// Version 5 is written out as a number here: it is the requirement. Synthetic data only.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/domain/schema-version';
import { checkImportText } from '../../../src/io/import-check';
import { classifyBootError } from '../../../src/ui/boot-error';
import { openBackupHarness, rawDump, stripLocal } from '../../fixtures/backup-harness';
import { HOUR, type Rec } from '../../fixtures/export-builders';
import { failure, openApp as open, snapshot } from '../../fixtures/newer-database';
import { diapers, oldDatabase, recordKeys, stamped, watchUpgradeWrites } from '../../fixtures/old-database';
import { v1Sample } from '../../fixtures/schema/v1';
import { v2Sample } from '../../fixtures/schema/v2';
import { v3Sample } from '../../fixtures/schema/v3';
import { createV4Database, v4Sample } from '../../fixtures/schema/v4';

afterEach(() => vi.restoreAllMocks());

const solidsOf = (rows: unknown[]) =>
  (rows as Array<{ kind: string; id: string; deleted: number; details: { food: string; mixedWith: unknown } }>)
    .filter((e) => e.kind === 'solids')
    .map((e) => [e.id.slice(-4), e.id.slice(0, 8), e.details.food, e.details.mixedWith, e.deleted])
    .sort();
/** The solids of the frozen v4 sample, written out. */
const V4_SOLIDS = [
  ['0004', '00000005', 'Deleted pear', 'nothing', 1],
  ['0005', '00000005', 'Deleted oats', 'other', 1],
  ['0006', '00000005', 'Sample rice', 'formula', 0],
  ['0011', '00000003', 'Banana', 'formula', 0],
  ['0012', '00000003', 'Pear', 'nothing', 0],
  ['0013', '00000003', 'Peas', 'breast_milk', 0],
  ['0014', '00000003', 'Carrot', 'other', 0],
  ['0015', '00000003', 'Oatmeal', null, 0],
];

describe('N-07.123 the upgrade to version 5 changes only the version', () => {
  test('N-07.123 SCHEMA_VERSION is 5', () => {
    expect(SCHEMA_VERSION).toBe(5);
  });

  test('N-07.123 the phone\'s version 4 data: same counts and contents, every record written once, local data untouched', async () => {
    const factory = new IDBFactory();
    await createV4Database(factory, 'v4-to-v5');
    const before = await snapshot(factory, 'v4-to-v5');
    expect(before.version).toBe(40);
    const written = watchUpgradeWrites();

    (await open(factory, 'v4-to-v5')).close();

    const after = await snapshot(factory, 'v4-to-v5');
    expect(after).toStrictEqual(stamped(before, 5));
    expect([after.stores.entries!.rows.length, after.stores.places!.rows.length, after.stores.sharedSettings!.rows.length]).toEqual([38, 3, 9]);
    expect(solidsOf(after.stores.entries!.rows)).toEqual(V4_SOLIDS);
    const running = (after.stores.entries!.rows as Array<{ running: number; deleted: number }>).filter((e) => e.running === 1 && e.deleted === 0);
    expect(running).toHaveLength(3);
    expect([...written].sort()).toEqual(recordKeys(before));
  });

  test.each([1, 2, 3] as const)('N-07.123 from version %i: every record, tombstones and running timers included, ends at 5 unchanged otherwise', async (from) => {
    const { factory, name } = await oldDatabase(from, { entries: diapers(250, from) });
    const before = await snapshot(factory, name);
    const all = before.stores.entries!.rows as Array<{ deleted: number; running: number }>;
    expect(all.some((e) => e.deleted === 1) && all.some((e) => e.running === 1 && e.deleted === 0)).toBe(true);

    (await open(factory, name)).close();

    expect(await snapshot(factory, name)).toStrictEqual(stamped(before, 5));
  });

  test.each([
    ['the transaction aborted halfway', 'db-upgrade-failed', (n: number) => (n === 20 ? (tx: { abort(): void }) => tx.abort() : undefined)],
    ['storage full on a write', 'quota', (n: number) => { if (n === 20) throw new DOMException('synthetic', 'QuotaExceededError'); }],
  ] as const)('N-07.123 %s: everything stays at version 4, then it upgrades', async (_what, kind, at) => {
    const factory = new IDBFactory();
    await createV4Database(factory, 'v4-fails');
    const before = await snapshot(factory, 'v4-fails');
    watchUpgradeWrites(at);

    const error = await failure(open(factory, 'v4-fails'));

    expect(error, 'openDb rejects').toBeDefined();
    expect(classifyBootError(error)).toBe(kind);
    expect(await snapshot(factory, 'v4-fails')).toStrictEqual(before);
    vi.restoreAllMocks();
    (await open(factory, 'v4-fails')).close();
    expect(await snapshot(factory, 'v4-fails')).toStrictEqual(stamped(before, 5));
  });
});

describe('N-07.124 backups of versions 1 to 4 import into version 5', () => {
  test.each([
    [1, v1Sample],
    [2, v2Sample],
    [3, v3Sample],
    [4, v4Sample],
  ] as const)('N-07.124 a version %i backup: every record is stored at version 5 with its contents, mixedWith included', async (version, sample) => {
    expect(sample.schemaVersion).toBe(version);
    const h = await openBackupHarness({ now: sample.exportedAt + HOUR });
    const body = JSON.stringify(sample);
    const res = checkImportText(body);
    if (!res.ok) throw new Error(JSON.stringify(res.refusal));
    const preview = await h.backup.planImport(res.checked);
    if (!preview.ok) throw new Error(preview.refusal.reason);
    expect(await h.backup.applyImport(res.checked, preview.plan, body.length)).toMatchObject({ ok: true });
    const dump = await rawDump(h.factory, h.name);
    for (const table of ['entries', 'places', 'sharedSettings'] as const) {
      const key = table === 'sharedSettings' ? 'key' : 'id';
      const got = new Map(stripLocal(dump[table]).map((r) => [r[key], r]));
      for (const r of sample[table] as unknown as Rec[]) expect(got.get(r[key])).toStrictEqual({ ...r, schemaVersion: 5 });
    }
    expect(dump.entries).toHaveLength(sample.entries.length);
    h.db.close();
  });

  test('N-07.124 an upgraded phone finds its own version 4 backup unchanged: nothing new, nothing duplicated', async () => {
    const factory = new IDBFactory();
    await createV4Database(factory, 'v4-own-backup');
    const h = await openBackupHarness({ factory, name: 'v4-own-backup', now: v4Sample.exportedAt + HOUR });
    expect((await rawDump(factory, 'v4-own-backup')).entries.every((e) => e.schemaVersion === 5)).toBe(true);
    const res = checkImportText(JSON.stringify(v4Sample));
    if (!res.ok) throw new Error('refused');
    const preview = await h.backup.planImport(res.checked);
    if (!preview.ok) throw new Error(preview.refusal.reason);
    expect(preview.plan.summary.nothingToDo).toBe(true);
    h.db.close();
  });
});
