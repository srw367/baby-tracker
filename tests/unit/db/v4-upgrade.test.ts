// #156b, then #226: the phones' version 3 data, and that of versions 1 and 2 (outings-and-growth.md 2.1,
// data-model-and-storage.md 7.4), becomes the current version, 5, with only the version changed, in one pass, and stays as it was when the upgrade
// fails. The version is written out as a number here: it is the requirement. Synthetic data only.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/domain/schema-version';
import { validateEntry } from '../../../src/domain/validate';
import type { Entry } from '../../../src/domain/types';
import { buildExport } from '../../../src/io/export-json';
import { classifyBootError } from '../../../src/ui/boot-error';
import { openBackupHarness, rawDump } from '../../fixtures/backup-harness';
import { failure, openApp as open, snapshot } from '../../fixtures/newer-database';
import { VERSIONED, diapers, oldDatabase, patchNative, recordKeys, stamped, watchUpgradeWrites } from '../../fixtures/old-database';
import { v1Sample } from '../../fixtures/schema/v1';
import { v2Sample } from '../../fixtures/schema/v2';
import { V3_CONFIRMED_DOSE_IDS, createV3Database, v3Sample } from '../../fixtures/schema/v3';
import { IDBFactory } from 'fake-indexeddb';
import { BABY, fGrowth, fRunningOuting } from '../../fixtures/growth-outing';

afterEach(() => vi.restoreAllMocks());

const SAMPLES = { 1: v1Sample, 2: v2Sample, 3: v3Sample };
type From = keyof typeof SAMPLES;
const FROM: From[] = [1, 2, 3];
const id = (n: number) => `ffffffff-ffff-4fff-8fff-${String(n).padStart(12, '0')}`;

/** Records an upgrade must keep as they are: unknown fields at every level, and records the app cannot read. */
function awkward(version: From) {
  const [diaper] = diapers(1, version);
  return {
    entries: [
      {
        ...diaper!,
        id: id(1),
        addedByAnotherBuild: { nested: [1, 2] },
        details: { type: 'wet', unknownDetail: 'kept' },
        location: { placeId: 'home', name: 'Home', unknownPlaceField: 1 },
      },
      { id: id(2), schemaVersion: version, kind: 'unknown-kind', start: 'not a time', deleted: 1, dirty: 0, localSeq: 3 },
    ],
    places: [{ id: id(3), name: 'Sample porch', schemaVersion: version, deleted: 1, unknownField: 'kept', dirty: 1, localSeq: 4 }],
    sharedSettings: [{ key: 'someFutureSetting', value: { a: [1] }, schemaVersion: version, unknownField: 'kept', dirty: 1, localSeq: 5 }],
  };
}

describe('N-07.50 versions 1 to 3 upgrade to 5 with only the version changed', () => {
  test.each(FROM)('N-07.50 from version %i: every record and unknown field is kept, tombstones and running timers included, each written once', async (from) => {
    const extra = awkward(from);
    extra.entries.push(...(diapers(250, from) as never[]));
    const { factory, name } = await oldDatabase(from, extra);
    const before = await snapshot(factory, name);
    const all = before.stores.entries!.rows as Array<{ deleted: number; running: number }>;
    expect(all.some((e) => e.deleted === 1) && all.some((e) => e.running === 1 && e.deleted === 0), 'a tombstone and a running timer').toBe(true);
    const written = watchUpgradeWrites();

    (await open(factory, name)).close();

    expect(await snapshot(factory, name)).toStrictEqual(stamped(before, 5));
    expect([...written].sort(), 'each record once').toEqual(recordKeys(before));
  });

  // From 1 and 2 an upgrade runs today too, so only version 3 fails before version 4 exists.
  test.each([
    ['control: from version 1', 1],
    ['control: from version 2', 2],
    ['from version 3', 3],
  ] as const)('N-07.50 %s the upgrade is reported once, so the updating screen shows, and counts to the end', async (_label, from) => {
    const { factory, name } = await oldDatabase(from, { entries: diapers(600, from) });
    const total = recordKeys(await snapshot(factory, name)).length;
    const steps: string[] = [];
    const counts: number[] = [];

    (await open(factory, name, { onStep: (s: string) => steps.push(s), onProgress: (n: number) => counts.push(n) })).close();

    expect(steps).toEqual(['open', 'upgrade', 'check']);
    expect(counts.at(-1)).toBe(total);
  });

  test('N-07.50 a version 3 database at a patched native version 31 upgrades to 5 too', async () => {
    const { factory, name } = await oldDatabase(3);
    await patchNative(factory, name, 31);
    const before = await snapshot(factory, name);
    (await open(factory, name)).close();
    expect(await snapshot(factory, name)).toStrictEqual(stamped(before, 5));
  });

  test('N-07.50 in a version 3 database a record left at version 1 or 2 ends at 5, unchanged otherwise', async () => {
    const [one, two] = diapers(2, 3);
    const { factory, name } = await oldDatabase(3, { entries: [{ ...one!, schemaVersion: 1 }, { ...two!, schemaVersion: 2 }] });
    const before = await snapshot(factory, name);
    (await open(factory, name)).close();
    expect(await snapshot(factory, name)).toStrictEqual(stamped(before, 5));
  });

  test('N-07.50 the phone\'s version 3 data afterwards: confirmed doses, running timers, local settings, and an export equal to the old one', async () => {
    const factory = new IDBFactory();
    const name = 'v3-to-v4';
    await createV3Database(factory, name);
    const before = await rawDump(factory, name);
    const h = await openBackupHarness({ factory, name, now: v3Sample.exportedAt + 60_000 });

    const after = await rawDump(factory, name);
    expect(after.deviceMeta).toStrictEqual(before.deviceMeta);
    expect(after.entries.filter((e) => e.doseHistoryConfirmed === 1).map((e) => e.id)).toEqual(V3_CONFIRMED_DOSE_IDS);
    expect((await h.entries.listRunning()).length).toBe(2);
    for (const e of after.entries) expect(validateEntry(e as unknown as Entry, { now: 0, mode: 'import' }), String(e.id)).toEqual([]);
    const { file, counts } = buildExport(await h.backup.readSnapshot(), {
      now: v3Sample.exportedAt, deviceId: h.deviceId, appVersion: v3Sample.appVersion,
    });
    const at5 = <T extends object>(r: T) => ({ ...r, schemaVersion: 5 });
    expect(counts.unreadable).toBe(0);
    expect(file).toEqual({
      ...v3Sample,
      schemaVersion: 5,
      entries: v3Sample.entries.map(at5),
      places: v3Sample.places.map(at5),
      sharedSettings: v3Sample.sharedSettings.map(at5),
    });
    h.db.close();
  });

  test('N-07.50 after the upgrade the version 3 phone holds a growth entry, a running outing and the baby setting', async () => {
    const { factory, name } = await oldDatabase(3);
    const h = await openBackupHarness({ factory, name, now: v3Sample.exportedAt + 60_000 });
    await h.db.entries.put({ ...fGrowth(901), dirty: 1, localSeq: 1 } as never);
    await h.db.entries.put({ ...fRunningOuting(902), dirty: 1, localSeq: 1 } as never);
    await (h.settings as unknown as { setBaby(v: unknown): Promise<void> }).setBaby({ ...BABY });
    h.db.close();
    const after = await snapshot(factory, name);
    expect(after.version).toBe(50);
    expect(SCHEMA_VERSION).toBe(5);
    for (const table of VERSIONED) {
      for (const r of after.stores[table]!.rows) expect((r as { schemaVersion: number }).schemaVersion).toBe(5);
    }
  });
});

describe('N-07.51 an upgrade that fails in the middle leaves everything as it was', () => {
  const full = () => new DOMException('synthetic', 'QuotaExceededError');
  const CASES: Array<{ what: string; kind: string; arrange(records: number): void }> = [
    { what: 'the transaction aborted halfway', kind: 'db-upgrade-failed', arrange: () => void watchUpgradeWrites((n) => (n === 100 ? (tx) => tx.abort() : undefined)) },
    {
      what: 'a write that throws',
      kind: 'db-upgrade-failed',
      arrange: () =>
        void watchUpgradeWrites((n) => {
          if (n === 100) throw new Error('synthetic');
        }),
    },
    {
      what: 'storage full on a write',
      kind: 'quota',
      arrange: () =>
        void watchUpgradeWrites((n) => {
          if (n === 100) throw full();
        }),
    },
    { what: 'storage full at commit', kind: 'quota', arrange: (records) => void watchUpgradeWrites((n) => (n === records ? (tx) => tx._abort('QuotaExceededError') : undefined)) },
  ];

  test.each(CASES)('N-07.51 from version 3, $what: still version 3 with every record, then it upgrades', async ({ kind, arrange }) => {
    const { factory, name } = await oldDatabase(3, { entries: diapers(250, 3) });
    const before = await snapshot(factory, name);
    expect(before.version).toBe(30);
    arrange(recordKeys(before).length);

    const error = await failure(open(factory, name));

    expect(error, 'openDb rejects').toBeDefined();
    expect(classifyBootError(error)).toBe(kind);
    expect(await snapshot(factory, name)).toStrictEqual(before);

    vi.restoreAllMocks();
    (await open(factory, name)).close();
    expect(await snapshot(factory, name)).toStrictEqual(stamped(before, 5));
  });

  test.each([1, 2] as const)('N-07.51 from version %i, aborted halfway: still that version, then it upgrades to 5 in one go', async (from) => {
    const { factory, name } = await oldDatabase(from, { entries: diapers(250, from) });
    const before = await snapshot(factory, name);
    watchUpgradeWrites((n) => (n === 100 ? (tx) => tx.abort() : undefined));

    expect(await failure(open(factory, name))).toBeDefined();
    expect(await snapshot(factory, name)).toStrictEqual(before);

    vi.restoreAllMocks();
    (await open(factory, name)).close();
    expect(await snapshot(factory, name)).toStrictEqual(stamped(before, 5));
  });
});
