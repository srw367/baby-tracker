// #156b, version 4 backups and the spreadsheet (outings-and-growth.md 7.3, 9.5; export-import.md): CSV columns, JSON round
// trip, the import preview, older backups in this app, and the reserved `baby` setting. Synthetic data only; the birth
// date and sex are made up.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { buildCsv } from '../../../src/io/export-csv';
import { buildExport, countsOf, splitSnapshot } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import type { ImportPlan } from '../../../src/io/merge';
import { detailLine, prepareExport } from '../../../src/ui/view/export-vm';
import {
  deletionBreakdown, deletionWarning, problemParts, settingChangeParts, summaryRows,
} from '../../../src/ui/view/import-vm';
import { openBackupHarness, rawDump, stripLocal } from '../../fixtures/backup-harness';
import type { BackupHarness } from '../../fixtures/backup-harness';
import { csvRecords, LEGACY_CSV_COLUMNS, PHASE_1B_CSV_COLUMNS } from '../../fixtures/csv-parse';
import {
  DEVICE_ID, HOUR, NOW, NY, eid, fDiaper, fRunningBreast, fRunningSleep, makeFile, text, tomb, type Rec,
} from '../../fixtures/export-builders';
import { BABY, fBaby, fGrowth, fOuting, fRunningOuting } from '../../fixtures/growth-outing';
import { v1Sample } from '../../fixtures/schema/v1';
import { v2Sample } from '../../fixtures/schema/v2';
import { createV3Database, v3Sample } from '../../fixtures/schema/v3';

afterEach(() => vi.unstubAllEnvs());

const snap = (entries: Rec[] = [], sharedSettings: Rec[] = []) => ({ entries, places: [], sharedSettings });
const csv = (entries: Rec[], settings: Rec[] = []) => buildCsv(snap(entries, settings), { homeZone: NY, now: NOW });

function checkOf(file: unknown) {
  const result = checkImportText(text(file));
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.refusal)}`);
  return result.checked;
}
async function planOf(h: BackupHarness, file: unknown): Promise<ImportPlan> {
  const preview = await h.backup.planImport(checkOf(file));
  if (!preview.ok) throw new Error(preview.refusal.reason);
  return preview.plan;
}
async function restore(h: BackupHarness, file: unknown): Promise<ImportPlan> {
  const checked = checkOf(file);
  const preview = await h.backup.planImport(checked);
  if (!preview.ok) throw new Error(preview.refusal.reason);
  const done = await h.backup.applyImport(checked, preview.plan, text(file).length);
  if (!done.ok) throw new Error(done.refusal.reason);
  return preview.plan;
}
const put = (h: BackupHarness, table: 'entries' | 'sharedSettings', rec: Rec) =>
  h.db[table].put({ ...rec, dirty: 1, localSeq: 2 } as never);
const storedBaby = async (h: BackupHarness) => (await h.db.sharedSettings.get('baby')) as unknown as Rec | undefined;
const stored = async (h: BackupHarness) => stripLocal((await rawDump(h.factory, h.name)).entries);
const byId = (rows: Rec[]) => [...rows].sort((a, b) => String(a.id).localeCompare(String(b.id)));
const babyLines = (plan: ImportPlan) =>
  plan.summary.settingChanges
    .map((c) => settingChangeParts(c))
    .map((p) => p.label + (p.value ?? ''))
    .filter((line) => /baby/i.test(line));

/** One of everything the new kinds can be: live, deleted and running. */
const KINDS = [
  fGrowth(1),
  tomb(fGrowth(2, { height: null })),
  fOuting(3, 'walk'),
  tomb(fOuting(4, 'outing')),
  fRunningOuting(5, 'outing'),
];

describe('D-09.61 the CSV gets four new columns at the end', () => {
  const NEW = ['weight_value', 'weight_unit', 'height_value', 'height_unit'];

  test('D-09.61 the old columns are unchanged and in place, then weight and height', () => {
    expect(csvRecords(csv([fDiaper(1)]).text).header).toEqual([...LEGACY_CSV_COLUMNS, ...PHASE_1B_CSV_COLUMNS, ...NEW]);
  });

  test('D-09.61 growth rows carry the stored numbers and units, pounds as a decimal', () => {
    const { rows, cells } = csvRecords(csv([
      fGrowth(1),
      fGrowth(2, { weight: { value: 5.5, unit: 'kg' }, height: null }),
      fGrowth(3, { weight: null, height: { value: 63.5, unit: 'cm' } }),
    ]).text);
    const row = (n: number) => rows.find((r) => r.id === eid(n));
    expect(row(1)).toMatchObject({
      kind: 'growth', subtype: '', weight_value: '12.5', weight_unit: 'lb', height_value: '23.5', height_unit: 'in',
      duration_min: '', end_utc: '', running: 'false', temperature_value: '',
    });
    expect(row(2)).toMatchObject({ weight_value: '5.5', weight_unit: 'kg', height_value: '', height_unit: '' });
    expect(row(3)).toMatchObject({ weight_value: '', weight_unit: '', height_value: '63.5', height_unit: 'cm' });
    expect(cells.flat().every((c) => c.quoted)).toBe(true);
  });

  test('D-09.61 an outing row uses subtype and duration_min; a running one has no duration; other rows leave the new cells blank', () => {
    const { rows } = csvRecords(csv([fOuting(1, 'walk'), fOuting(2, 'outing'), fRunningOuting(3), fDiaper(4)]).text);
    const row = (n: number) => rows.find((r) => r.id === eid(n));
    expect(row(1)).toMatchObject({ kind: 'outing', subtype: 'walk', duration_min: '45', weight_value: '', height_value: '' });
    expect(row(2)).toMatchObject({ kind: 'outing', subtype: 'outing', duration_min: '45' });
    expect(row(3)).toMatchObject({ kind: 'outing', subtype: 'walk', duration_min: '', running: 'true', end_utc: '' });
    expect(row(4)).toMatchObject({ weight_value: '', weight_unit: '', height_value: '', height_unit: '' });
    expect(rows).toHaveLength(4);
  });
});

describe('D-09.62 JSON round trip of both kinds', () => {
  test('D-09.62 growth, outings, tombstones and a running outing go out and come back exactly, then nothing is new', async () => {
    const source = await openBackupHarness({ now: NOW });
    await restore(source, makeFile({ entries: KINDS }));
    const { file, counts } = buildExport(await source.backup.readSnapshot(), { now: NOW, deviceId: source.deviceId, appVersion: '0.0.0-test' });
    expect(counts.unreadable).toBe(0);
    expect(byId(file.entries as unknown as Rec[])).toStrictEqual(byId(KINDS));

    const h = await openBackupHarness({ now: NOW });
    await restore(h, file);
    expect(byId(await stored(h))).toStrictEqual(byId(KINDS));
    expect((await planOf(h, file)).summary.nothingToDo).toBe(true);
  });

  test('D-09.62 the import preview counts and names them as Growth and Outings', async () => {
    const h = await openBackupHarness({ now: NOW });
    const plan = await planOf(h, makeFile({ entries: KINDS }));
    const rows = summaryRows(plan.summary);
    expect(rows).toContainEqual({ label: 'Growth', cells: [2, 0, 0, 0] });
    expect(rows).toContainEqual({ label: 'Outings', cells: [3, 0, 0, 0] });
    expect(plan.summary.newDeleted).toBe(2);
  });

  test('D-09.62 the deletion warning names both kinds', async () => {
    const h = await openBackupHarness({ now: NOW });
    await restore(h, makeFile({ entries: [fGrowth(1), fOuting(2)] }));
    const plan = await planOf(h, makeFile({ entries: [tomb(fGrowth(1)), tomb(fOuting(2))] }));
    expect(plan.summary.willDelete.total).toBe(2);
    expect(deletionBreakdown(plan.summary).split(' \u00b7 ').sort()).toEqual(['Growth 1', 'Outings 1']);
    expect(deletionWarning(plan.summary)).toBe('2 entries on this phone will be deleted, as in the file:');
  });

  test.each([
    ['Growth', fGrowth(1, { weight: null, height: null })],
    ['Outing', fOuting(1, 'hike')],
  ])('D-09.62 a problem with a %s record is named by its kind and carries no value from the file', (label, rec) => {
    const result = checkImportText(text(makeFile({ entries: [rec] })));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(problemParts(result.refusal.problems[0]!).kind).toBe(label);
    expect(JSON.stringify(result.refusal)).not.toContain('hike');
  });

  test('D-09.62 the export panel counts them as entries and the file passes its own check', async () => {
    const snapshot = snap(KINDS);
    const counts = countsOf(splitSnapshot(snapshot, NOW));
    expect(counts).toMatchObject({ entries: { growth: 2, outing: 3 }, deleted: 2, running: 1, unreadable: 0 });
    const result = prepareExport('json', snapshot, { now: NOW, deviceId: DEVICE_ID, homeZone: NY, appVersion: '0.0.0-test', platform: 'apple' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.prepared.counts.unreadable).toBe(0);
    expect(detailLine(result.prepared)).toContain('5 entries (2 deleted)');
  });
});

describe('F-14.5 running outings in a backup (D-09, ADR 0078)', () => {
  const outings = (...ns: number[]) => ns.map((n) => fRunningOuting(n, n % 2 ? 'walk' : 'outing'));

  test('F-14.5 D-09 a file with 5 running outings of one phone is accepted; a 6th is refused at its record', () => {
    expect(checkImportText(text(makeFile({ entries: outings(1, 2, 3, 4, 5) }))).ok).toBe(true);
    const result = checkImportText(text(makeFile({ entries: outings(1, 2, 3, 4, 5, 6) })));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.refusal.problems).toEqual([{ table: 'entries', index: 5, kind: 'outing', field: 'running', code: 'duplicate-timer' }]);
  });

  test('F-14.5 D-09 a running outing in a file comes in beside one on the phone; a 6th is refused', async () => {
    const h = await openBackupHarness({ now: NOW });
    await restore(h, makeFile({ entries: outings(1) }));
    await restore(h, makeFile({ entries: outings(2, 3, 4, 5) }));
    const preview = await h.backup.planImport(checkOf(makeFile({ entries: outings(6) })));
    expect(preview).toMatchObject({ ok: false, refusal: { reason: 'running-conflict' } });
    expect((await stored(h)).map((e) => e.id).sort()).toEqual([1, 2, 3, 4, 5].map(eid));
  });

  test('F-14.5 a running outing comes in beside a running sleep and a running feed', async () => {
    const h = await openBackupHarness({ now: NOW });
    await restore(h, makeFile({ entries: [fRunningSleep(1), fRunningBreast(2)] }));
    await restore(h, makeFile({ entries: [fRunningOuting(3)] }));
    expect((await h.entries.listRunning()).map((e) => e.id).sort()).toEqual([eid(1), eid(2), eid(3)]);
  });
});

describe('N-07.52 backups of versions 1 to 3 import into this app', () => {
  const at4 = <T extends object>(r: T) => ({ ...r, schemaVersion: 4 });
  test.each([
    [1, v1Sample],
    [2, v2Sample],
    [3, v3Sample],
  ])('N-07.52 a version %i backup: every record is stored at version 4 and otherwise as in the file', async (version, sample) => {
    expect(sample.schemaVersion).toBe(version);
    const h = await openBackupHarness({ now: sample.exportedAt + HOUR });
    await restore(h, sample);
    const dump = await rawDump(h.factory, h.name);
    for (const table of ['entries', 'places', 'sharedSettings'] as const) {
      const key = table === 'sharedSettings' ? 'key' : 'id';
      const got = new Map(stripLocal(dump[table]).map((r) => [r[key], r]));
      for (const r of sample[table] as unknown as Rec[]) expect(got.get(r[key])).toStrictEqual(at4(r));
      expect(got.size).toBeGreaterThanOrEqual(sample[table].length);
    }
  });

  test('N-07.52 the backup made before the update holds nothing new for the updated phone', async () => {
    const factory = new IDBFactory();
    const name = 'v3-then-its-own-backup';
    await createV3Database(factory, name);
    const h = await openBackupHarness({ factory, name, now: v3Sample.exportedAt + HOUR });
    expect((await rawDump(factory, name)).entries.every((e) => e.schemaVersion === 4)).toBe(true);
    const plan = await planOf(h, v3Sample);
    expect(plan.summary.nothingToDo).toBe(true);
    expect(plan.summary.settingChanges).toEqual([]);
  });
});

describe('S-07.3 the baby setting in a backup', () => {
  const ADDED = "Baby's birth date and sex will be added: Mar 4, 2026, female";
  const withBaby = (value: unknown = BABY) => makeFile({ sharedSettings: [fBaby(value)] });

  test('S-07.3 the JSON round trip keeps it', async () => {
    const source = await openBackupHarness({ now: NOW });
    await put(source, 'sharedSettings', fBaby());
    const { file, counts } = buildExport(await source.backup.readSnapshot(), { now: NOW, deviceId: source.deviceId, appVersion: '0.0.0-test' });
    expect(counts.unreadable).toBe(0);
    expect(file.sharedSettings).toContainEqual(fBaby());

    const h = await openBackupHarness({ now: NOW });
    await restore(h, file);
    expect((await storedBaby(h))!.value).toStrictEqual({ birthDate: '2026-03-04', sex: 'female' });
  });

  test('S-07.3 control: the CSV holds neither the birth date nor the sex', () => {
    const { text: out } = csv([fDiaper(1)], [fBaby()]);
    expect(out).not.toMatch(/2026-03-04|Mar 4|female/);
  });

  test('S-07.3 the preview says what will be added, with both values', async () => {
    const h = await openBackupHarness({ now: NOW });
    expect(babyLines(await planOf(h, withBaby()))).toEqual([ADDED]);
    const male = await planOf(h, withBaby({ birthDate: '2025-12-31', sex: 'male' }));
    expect(babyLines(male)).toEqual(["Baby's birth date and sex will be added: Dec 31, 2025, male"]);
  });

  test.each(['Pacific/Honolulu', 'America/Los_Angeles', 'Pacific/Kiritimati'])(
    'S-07.3 the date is written from the text, not through a time zone (phone in %s)',
    async (zone) => {
      vi.stubEnv('TZ', zone);
      const h = await openBackupHarness({ now: NOW });
      expect(babyLines(await planOf(h, withBaby({ birthDate: '2026-01-01', sex: 'female' })))).toEqual([
        "Baby's birth date and sex will be added: Jan 1, 2026, female",
      ]);
    },
  );

  test('S-07.3 an unreadable value on the phone is replaced, and the preview says so', async () => {
    const h = await openBackupHarness({ now: NOW });
    await put(h, 'sharedSettings', fBaby({ birthDate: '2026-02-30', sex: 'female' }));
    const plan = await restore(h, withBaby());
    expect(babyLines(plan)).toEqual([ADDED]);
    expect((await storedBaby(h))!.value).toStrictEqual(BABY);
  });

  test('S-07.3 a null record from the file gets no line', async () => {
    const h = await openBackupHarness({ now: NOW });
    const plan = await restore(h, withBaby(null));
    expect(babyLines(plan)).toEqual([]);
    expect((await storedBaby(h))!.value).toBeNull();
  });

  test.each([
    ['a value that is no date', fBaby({ birthDate: '2026-02-30', sex: 'female' })],
    ['a damaged record', { ...fBaby(), updatedAt: 'yesterday' }],
  ])('S-07.3 %s on the phone replaced by the file\'s "none" is said, without the values', async (_label, local) => {
    const h = await openBackupHarness({ now: NOW });
    await put(h, 'sharedSettings', local);
    const plan = await restore(h, withBaby(null));
    expect(babyLines(plan)).toEqual(["Baby's birth date and sex that can't be read will be removed"]);
    expect((await storedBaby(h))!.value).toBeNull();
  });

  test.each([
    ['its own value', BABY, { birthDate: '2026-03-05', sex: 'male' }],
    ['its clearing', null, BABY],
    ['its own value against a cleared file', BABY, null],
  ])('S-07.3 the phone keeps %s, with no line', async (_label, local, fromFile) => {
    const h = await openBackupHarness({ now: NOW });
    await put(h, 'sharedSettings', fBaby(local));
    const before = await storedBaby(h);
    const plan = await restore(h, withBaby(fromFile));
    expect(babyLines(plan)).toEqual([]);
    expect(plan.summary.keptLocal).toBe(1);
    expect(await storedBaby(h)).toStrictEqual(before);
  });

  test('S-07.3 the same value again changes nothing and gets no line', async () => {
    const h = await openBackupHarness({ now: NOW });
    await restore(h, withBaby());
    const plan = await planOf(h, withBaby());
    expect(plan.summary.nothingToDo).toBe(true);
    expect(babyLines(plan)).toEqual([]);
  });

  test('S-07.2 an extra key in the file is dropped, not stored and not refused', async () => {
    const h = await openBackupHarness({ now: NOW });
    await restore(h, withBaby({ ...BABY, name: 'x' }));
    expect((await storedBaby(h))!.value).toStrictEqual(BABY);
  });

  test.each([
    ['30 February', { birthDate: '2026-02-30', sex: 'female' }],
    ['another sex', { birthDate: '2026-03-04', sex: 'zzz' }],
    ['a string', '2026-03-04'],
  ])('S-07.1 P-09 a file with %s is refused, and no problem repeats the value', (_label, value) => {
    const result = checkImportText(text(withBaby(value)));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.refusal.problems).toEqual([{ table: 'sharedSettings', index: 0, kind: null, field: 'value', code: expect.any(String) }]);
    expect(JSON.stringify(result.refusal)).not.toMatch(/2026|female|zzz/);
  });

});
