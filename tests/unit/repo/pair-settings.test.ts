// D-12 reservation in storage version 4 (docs/design/same-event.md 6.1 to 6.4, 6.6; ADR 0060; #184): pair records in the
// backup, their own limit, how an import merges them and the one line in the preview. Synthetic data only.
//
// Every count here is worked out by hand. A new harness holds exactly one shared setting, the seeded homeZone, so "949
// others" is homeZone and 948 parent names.
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { buildCsv } from '../../../src/io/export-csv';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import type { ImportPlan, SettingChange } from '../../../src/io/merge';
import { addProduct } from '../../../src/repo/care-history';
import { keptLocalText, settingChangeParts } from '../../../src/ui/view/import-vm';
import { openBackupHarness, rawDump, rawGet, rawPut, stripLocal } from '../../fixtures/backup-harness';
import type { BackupHarness } from '../../fixtures/backup-harness';
import {
  DAY, DEVICE_ID, JAN1, NOW, NY, eid, fDiaper, fHomeZone, fPairs, fSetting, fSleep, makeFile, pairKey, stored, text, tomb,
  type Rec,
} from '../../fixtures/export-builders';
import { BABY, fBaby, fGrowth, fOuting } from '../../fixtures/growth-outing';
import { createV3Database, v3Sample } from '../../fixtures/schema/v3';

// ---------------------------------------------------------------- helpers

/** Parent names of other phones: ordinary settings, numbered from `from`. */
const names = (n: number, from = 0): Rec[] => Array.from({ length: n }, (_, i) => fSetting(`parentName:${eid(1000 + from + i)}`, `P${from + i}`));
const file = (sharedSettings: Rec[], entries: Rec[] = []) => makeFile({ entries, places: [], sharedSettings });
const seed = (h: BackupHarness, rows: Rec[], localSeq = 1) =>
  h.db.sharedSettings.bulkPut(rows.map((r) => stored(r, localSeq)) as never);
const settingRows = async (h: BackupHarness) => (await rawDump(h.factory, h.name)).sharedSettings;
const row = (h: BackupHarness, key: string) => rawGet(h.factory, h.name, 'sharedSettings', key);
const isPair = (r: Rec) => String(r.key).startsWith('pair:');
async function held(h: BackupHarness) {
  const rows = await settingRows(h);
  const pair = rows.filter(isPair).length;
  return { pair, other: rows.length - pair };
}

function checkedOf(f: Rec) {
  const res = checkImportText(text(f));
  if (!res.ok) throw new Error(`file refused: ${res.refusal.reason} ${JSON.stringify(res.refusal.problems.slice(0, 3))}`);
  return res.checked;
}
async function planOf(h: BackupHarness, f: Rec) {
  const checked = checkedOf(f);
  const res = await h.backup.planImport(checked);
  if (!res.ok) throw new Error(`plan refused: ${res.refusal.reason}`);
  return { checked, plan: res.plan, size: text(f).length };
}
async function importOk(h: BackupHarness, f: Rec): Promise<ImportPlan> {
  const { checked, plan, size } = await planOf(h, f);
  const done = await h.backup.applyImport(checked, plan, size);
  if (!done.ok) throw new Error(`import refused: ${done.refusal.reason}`);
  expect(done.summary.settingChanges).toEqual(plan.summary.settingChanges);
  return plan;
}
/** The reason the check or the dry run gives, or 'accepted'. */
async function verdict(h: BackupHarness, f: Rec): Promise<string> {
  const checked = checkImportText(text(f));
  if (!checked.ok) return checked.refusal.reason;
  const res = await h.backup.planImport(checked.checked);
  return res.ok ? 'accepted' : res.refusal.reason;
}
const outcomeOf = (plan: ImportPlan, key: string) => {
  const { table: _t, id: _i, ...rest } = plan.outcomes.find((o) => o.table === 'sharedSettings' && o.id === key)!;
  return rest;
};
const backupOf = async (h: BackupHarness) =>
  buildExport(await h.backup.readSnapshot(), { now: h.deps.now(), deviceId: h.deviceId, appVersion: '0.4.0' }).file as unknown as Rec & {
    sharedSettings: Rec[];
    unreadable?: unknown[];
  };
const answersLines = (plan: ImportPlan) =>
  plan.summary.settingChanges.filter((c) => c.what === 'pairAnswers');
const answers = (count: number): SettingChange => ({ what: 'pairAnswers', count });
const rejectedForSpace = { issues: [{ field: 'medicineName', code: 'storage-limit' }] };
const addMedicine = (h: BackupHarness, name: string, n: number) => addProduct(h.db, name, eid(n), NOW);

// ---------------------------------------------------------------- N-07.122 backup, CSV, older data

/** Four kinds with true, the same four kinds with null. None of their ids is an entry. */
const EIGHT = [...fPairs(4, 0, true), ...fPairs(4, 4, null)];

describe('N-07.122 the four records in a backup and the spreadsheet', () => {
  test('N-07.122 JSON export and import on an empty phone keep all four kinds, null ones too', async () => {
    const source = await openBackupHarness({ now: NOW });
    await seed(source, EIGHT);
    const out = await backupOf(source);
    expect(out.unreadable).toBeUndefined();
    expect(out.sharedSettings.filter(isPair)).toEqual([...EIGHT].sort((a, b) => (String(a.key) < String(b.key) ? -1 : 1)));

    const target = await openBackupHarness({ now: NOW });
    await importOk(target, out);
    for (const rec of EIGHT) expect(await row(target, rec.key as string)).toEqual(stored(rec));
  });

  test('N-07.122 the spreadsheet has no trace of them: the same text, and nothing counted as unreadable', () => {
    const snapshot = (sharedSettings: Rec[]) => ({ entries: [fDiaper(1)], places: [], sharedSettings });
    const without = buildCsv(snapshot([fHomeZone()]), { homeZone: NY, now: NOW });
    const withPairs = buildCsv(snapshot([fHomeZone(), ...EIGHT]), { homeZone: NY, now: NOW });
    expect(withPairs.text).toBe(without.text);
    expect(withPairs.text).not.toContain('pair:');
    expect(withPairs.counts.unreadable).toBe(0);
  });
});

describe('N-07.122 older data and this version', () => {
  test('N-07.122 the version 3 to 4 upgrade writes no pair record', async () => {
    const factory = new IDBFactory();
    await createV3Database(factory, 'pair-upgrade');
    const h = await openBackupHarness({ factory, name: 'pair-upgrade', now: v3Sample.exportedAt + 60_000 });
    expect((await held(h)).pair).toBe(0);
    expect((await backupOf(h)).sharedSettings.filter(isPair)).toEqual([]);
  });

  test('N-07.122 an upgraded phone takes a file with pair records and backs them up', async () => {
    const factory = new IDBFactory();
    await createV3Database(factory, 'pair-upgraded');
    const h = await openBackupHarness({ factory, name: 'pair-upgraded', now: v3Sample.exportedAt + 60_000 });
    await importOk(h, file(fPairs(4)));
    expect((await backupOf(h)).sharedSettings.filter(isPair)).toHaveLength(4);
  });

  test('N-07.122 a version 3 backup (0.2.0) imports as before onto a phone with pair records: they are untouched and no answers line shows', async () => {
    const h = await openBackupHarness({ now: v3Sample.exportedAt + 60_000 });
    await seed(h, EIGHT, 3);
    const plan = await importOk(h, v3Sample as unknown as Rec);
    expect(plan.summary.entries.diaper!.new).toBeGreaterThan(0);
    expect(answersLines(plan)).toEqual([]);
    for (const rec of EIGHT) expect(await row(h, rec.key as string)).toEqual(stored(rec, 3));
  });

  test('N-07.122 a version 3 file that holds pair records is accepted and migrated, like a version 3 file that holds growth, outing or baby records', async () => {
    const asV3 = (r: Rec): Rec => ({ ...r, schemaVersion: 3 });
    const f = makeFile({
      schemaVersion: 3,
      entries: [fGrowth(1), fOuting(2)].map(asV3),
      places: [],
      sharedSettings: [fBaby(), ...fPairs(4)].map(asV3),
    });
    const h = await openBackupHarness({ now: NOW });
    const plan = await importOk(h, f);
    expect(plan.summary.settings.new).toBe(5);
    expect(answersLines(plan)).toEqual([answers(4)]);
    expect((await rawDump(h.factory, h.name)).entries.map((e) => [e.kind, e.schemaVersion])).toEqual([['growth', 5], ['outing', 5]]);
    for (const rec of fPairs(4)) expect(await row(h, rec.key as string)).toEqual(stored(rec));
  });

  test('N-07.122 nothing in version 4 writes a pair record: logging, deleting, undoing, settings and an import leave none', async () => {
    const h = await openBackupHarness({ now: NOW });
    const a = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } } as never);
    await h.entries.create({ kind: 'diaper', details: { type: 'wet' } } as never);
    const removed = await h.entries.softDelete(a.entry.id);
    await h.entries.undoLast(removed.undo);
    await h.entries.softDelete(a.entry.id);
    await h.settings.setParentName(h.deviceId, 'Sample parent');
    await h.settings.setUnits('metric');
    await h.settings.setHomeZone('America/Chicago');
    await h.settings.setBaby({ ...BABY });
    await addMedicine(h, 'Sample drops', 900);
    await importOk(h, makeFile({ entries: [fDiaper(1), tomb(fSleep(2))] }));
    expect((await held(h)).pair).toBe(0);
  });
});

// ---------------------------------------------------------------- N-10.10 adding a medicine

describe('N-10.10 a new medicine is refused at 950 settings other than pair records', () => {
  test('N-10.10 949 others and 5,000 pair records: the medicine is added', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, [...names(948), ...fPairs(5000)]);
    await expect(addMedicine(h, 'Sample drops', 900)).resolves.toMatchObject({ label: 'Sample drops' });
    expect(await held(h)).toEqual({ pair: 5000, other: 950 });
  });

  test('N-10.10 950 others and 5,000 pair records: storage-limit, nothing added', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, [...names(949), ...fPairs(5000)]);
    await expect(addMedicine(h, 'Sample drops', 900)).rejects.toMatchObject(rejectedForSpace);
    expect(await held(h)).toEqual({ pair: 5000, other: 950 });
  });

  test('N-10.10 the boundary without pair records: with 949 it is added, and then with 950 the next is refused', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, names(948));
    await addMedicine(h, 'Sample drops', 900);
    await expect(addMedicine(h, 'Sample syrup', 901)).rejects.toMatchObject(rejectedForSpace);
    expect(await held(h)).toEqual({ pair: 0, other: 950 });
  });

  test('N-10.10 949 others, one medicine, then a parent name and units: the phone\'s own backup still imports', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, [...names(948), ...fPairs(5000)]);
    await addMedicine(h, 'Sample drops', 900);
    await h.settings.setParentName(h.deviceId, 'Sample parent');
    await h.settings.setUnits('metric'); // on this phone only, not a shared setting
    const out = await backupOf(h);
    expect(out.sharedSettings).toHaveLength(5951);
    const target = await openBackupHarness({ now: NOW });
    await importOk(target, out);
    expect(await held(target)).toEqual({ pair: 5000, other: 951 });
  });
});

// ---------------------------------------------------------------- N-10.11 a phone's own backup

/** 5,000 pair records (every fifth one null) and, with the seeded homeZone, 1,000 others of every kind. */
function fullPhoneRows(): Rec[] {
  const pairs = Array.from({ length: 5000 }, (_, i) => fSetting(pairKey(i), i % 5 === 0 ? null : true));
  const medicines = Array.from({ length: 10 }, (_, i) => fSetting(`medicineProduct:${eid(2000 + i)}`, `Sample product ${i}`));
  return [...pairs, fSetting('tempLocation', null), fBaby(), ...medicines, ...names(987)];
}

describe('N-10.11 a phone at both limits can always import its own backup', () => {
  test('N-10.11 on an empty phone: all 6,000 settings arrive as they were', async () => {
    const source = await openBackupHarness({ now: NOW });
    await seed(source, fullPhoneRows());
    expect(await held(source)).toEqual({ pair: 5000, other: 1000 });
    const out = await backupOf(source);
    expect(out.sharedSettings).toHaveLength(6000);
    expect(out.unreadable).toBeUndefined();

    const target = await openBackupHarness({ now: NOW });
    await importOk(target, out);
    expect(stripLocal(await settingRows(target))).toEqual(stripLocal(await settingRows(source)));
  });

  test('N-10.11 on itself: everything is unchanged and nothing is written', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fullPhoneRows(), 4);
    const out = await backupOf(h);
    const before = await rawDump(h.factory, h.name);
    const plan = await importOk(h, out);
    expect(plan.summary.settings).toEqual({ new: 0, updated: 0, unchanged: 6000, skipped: 0 });
    expect(plan.summary.nothingToDo).toBe(true);
    expect(plan.summary.settingChanges).toEqual([]);
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });
});

// ---------------------------------------------------------------- N-10.12 the limit on pair records

describe('N-10.12 at most 5,000 pair records on a phone', () => {
  const [K0, K1, K2] = [pairKey(9000), pairKey(9001), pairKey(9002)];
  const three = (value: true | null = true) => [fSetting(K0, value), fSetting(K1, value), fSetting(K2, value)];

  test('N-10.12 4,999 on the phone, 3 new in the file with an entry: 1 new, 2 pair-limit, the entry is stored, nothing is "kept"', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fPairs(4999));
    const plan = await importOk(h, file(three(), [fDiaper(1)]));
    expect(outcomeOf(plan, K0)).toEqual({ outcome: 'new' });
    expect(outcomeOf(plan, K1)).toEqual({ outcome: 'skipped', reason: 'pair-limit' });
    expect(outcomeOf(plan, K2)).toEqual({ outcome: 'skipped', reason: 'pair-limit' });
    expect(plan.summary.settings).toEqual({ new: 1, updated: 0, unchanged: 0, skipped: 2 });
    expect(plan.summary.keptLocal).toBe(0);
    expect(keptLocalText(plan.summary)).toBeNull();
    expect(await h.entries.get(eid(1))).toBeDefined();
    expect((await held(h)).pair).toBe(5000);
    expect(await row(h, K1)).toBeUndefined();
  });

  test('N-10.12 file order decides which ones fit', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fPairs(4999));
    await importOk(h, file(three().reverse()));
    expect(await row(h, K2)).toBeDefined();
    expect(await row(h, K1)).toBeUndefined();
    expect(await row(h, K0)).toBeUndefined();
  });

  test.each([
    [4998, 'new', 4999],
    [4999, 'new', 5000],
    [5000, 'skipped', 5000],
  ])('N-10.12 the boundary: %i on the phone and one more in the file is %s, leaving %i', async (onPhone, outcome, after) => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fPairs(onPhone));
    const plan = await importOk(h, file([fSetting(K0, true)]));
    expect(outcomeOf(plan, K0).outcome).toBe(outcome);
    expect((await held(h)).pair).toBe(after);
  });

  test('N-10.12 null records on the phone count: 5,000 of them leave no room', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fPairs(5000, 0, null));
    const plan = await importOk(h, file([fSetting(K0, true)]));
    expect(outcomeOf(plan, K0)).toEqual({ outcome: 'skipped', reason: 'pair-limit' });
  });

  test('N-10.12 a null record from the file takes the last place like any other', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fPairs(4999));
    const plan = await importOk(h, file([fSetting(K0, null), fSetting(K1, true)]));
    expect(outcomeOf(plan, K0)).toEqual({ outcome: 'new' });
    expect(outcomeOf(plan, K1)).toEqual({ outcome: 'skipped', reason: 'pair-limit' });
  });

  test('N-10.12 records the phone already has use up no room', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fPairs(4999));
    const plan = await importOk(h, file([...fPairs(2), fSetting(K0, true)]));
    expect(plan.summary.settings).toEqual({ new: 1, updated: 0, unchanged: 2, skipped: 0 });
    expect((await held(h)).pair).toBe(5000);
  });

  test.each([
    [5001, 1],
    [6000, 1000],
  ])('N-10.12 a file of %i pair records alone passes the limit and still brings in its entries (%i skipped)', async (inFile, skipped) => {
    const h = await openBackupHarness({ now: NOW });
    const plan = await importOk(h, file(fPairs(inFile), [fDiaper(1), fSleep(2)]));
    expect(plan.summary.settings).toEqual({ new: 5000, updated: 0, unchanged: 0, skipped });
    expect(await held(h)).toEqual({ pair: 5000, other: 1 });
    expect(await row(h, pairKey(4999))).toBeDefined();
    expect(await row(h, pairKey(5000))).toBeUndefined();
    expect(await h.entries.get(eid(1))).toBeDefined();
    expect(await h.entries.get(eid(2))).toBeDefined();
  });

  test('N-10.12 the phone changed between preview and import: refused as changed, nothing written; a new preview applies', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fPairs(4998));
    const f = file(three(), [fDiaper(1)]);
    const first = await planOf(h, f);
    expect(first.plan.summary.settings).toMatchObject({ new: 2, skipped: 1 });
    await seed(h, fPairs(1, 8000));
    const before = await rawDump(h.factory, h.name);
    const done = await h.backup.applyImport(first.checked, first.plan, first.size);
    expect(done).toMatchObject({ ok: false, refusal: { reason: 'changed' } });
    expect(await rawDump(h.factory, h.name)).toEqual(before);
    const second = await importOk(h, f);
    expect(second.summary.settings).toMatchObject({ new: 1, skipped: 2 });
    expect((await held(h)).pair).toBe(5000);
  });

  test('N-10.12 one of the file\'s own records arriving between preview and import: refused as changed', async () => {
    const h = await openBackupHarness({ now: NOW });
    const first = await planOf(h, file(three()));
    await seed(h, [fSetting(K1, true)]);
    const done = await h.backup.applyImport(first.checked, first.plan, first.size);
    expect(done).toMatchObject({ ok: false, refusal: { reason: 'changed' } });
    expect((await held(h)).pair).toBe(1);
  });

  test('N-10.12 an unrelated pair record far below the limit does not make the preview stale', async () => {
    const h = await openBackupHarness({ now: NOW });
    const first = await planOf(h, file(three()));
    await seed(h, fPairs(1, 8000));
    const done = await h.backup.applyImport(first.checked, first.plan, first.size);
    expect(done.ok).toBe(true);
    expect((await held(h)).pair).toBe(4);
  });
});

// ---------------------------------------------------------------- N-10.13 other settings, and the file cap

describe('N-10.13 other settings stay limited to 1,000, a file to 6,000', () => {
  test('N-10.13 1,000 other settings in a file are accepted on an empty phone', async () => {
    const h = await openBackupHarness({ now: NOW });
    await importOk(h, file([fHomeZone(), ...names(999), ...fPairs(3)]));
    expect(await held(h)).toEqual({ pair: 3, other: 1000 });
  });

  test('N-10.13 1,001 other settings in a file: storage-limit, nothing written', async () => {
    const h = await openBackupHarness({ now: NOW });
    const before = await rawDump(h.factory, h.name);
    expect(await verdict(h, file([fHomeZone(), ...names(1000)], [fDiaper(1)]))).toBe('storage-limit');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('N-10.13 a file of 6,000 settings (5,000 pair records and 1,000 others) is read and planned', async () => {
    const h = await openBackupHarness({ now: NOW });
    expect(await verdict(h, file([fHomeZone(), ...names(999), ...fPairs(5000)]))).toBe('accepted');
  });

  test.each([
    ['5,000 pair records and 1,001 others', () => [fHomeZone(), ...names(1000), ...fPairs(5000)]],
    ['6,001 pair records', () => fPairs(6001)],
    ['6,001 pair records, all null', () => fPairs(6001, 0, null)],
  ])('N-10.13 %s: too-many-records, nothing written', async (_name, rows) => {
    const h = await openBackupHarness({ now: NOW });
    const before = await rawDump(h.factory, h.name);
    expect(await verdict(h, file(rows(), [fDiaper(1)]))).toBe('too-many-records');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('N-10.13 pair records on the phone take no room from other settings: at 5,000 of them one more setting comes in', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fPairs(5000));
    await importOk(h, file(names(1)));
    expect(await held(h)).toEqual({ pair: 5000, other: 2 });
  });

  test('N-10.13 other settings take no room from pair records: at 1,000 others a pair record comes in', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, names(999));
    await importOk(h, file(fPairs(2)));
    expect(await held(h)).toEqual({ pair: 2, other: 1000 });
  });

  test('N-10.13 a phone at 1,000 others refuses one more, pair records included in the same file or not', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, [...names(999), ...fPairs(10)]);
    const before = await rawDump(h.factory, h.name);
    expect(await verdict(h, file([...names(1, 5000), ...fPairs(1, 100)]))).toBe('storage-limit');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });
});

// ---------------------------------------------------------------- D-09.90 merging a record the phone has

const KINDS = ['two', 'one', 'back', 'gone'].map((kind, i) => [kind, pairKey(i)] as const);

describe('D-09.90 a pair record both sides have is compared by its value only', () => {
  test.each(KINDS)('D-09.90 %s: the same value with another updatedAt is unchanged and the stored row is untouched', async (_kind, key) => {
    for (const value of [true, null]) {
      for (const fileAt of [JAN1 - DAY, JAN1 + DAY]) {
        const h = await openBackupHarness({ now: NOW });
        const here = stored(fSetting(key, value, { rev: 7 }), 5);
        await rawPut(h.factory, h.name, 'sharedSettings', here);
        const plan = await importOk(h, file([fSetting(key, value, { updatedAt: fileAt })]));
        expect(outcomeOf(plan, key)).toEqual({ outcome: 'unchanged' });
        expect(plan.summary.keptLocal).toBe(0);
        expect(await row(h, key)).toEqual(here);
      }
    }
  });

  test.each(KINDS)('D-09.90 %s: null here and true in the file, or the reverse: skipped, this phone\'s value stays', async (_kind, key) => {
    for (const [here, there] of [[null, true], [true, null]] as const) {
      const h = await openBackupHarness({ now: NOW });
      await seed(h, [fSetting(key, here)]);
      const plan = await importOk(h, file([fSetting(key, there, { updatedAt: JAN1 + DAY })]));
      expect(outcomeOf(plan, key)).toEqual({ outcome: 'skipped', reason: 'local-differs' });
      expect(plan.summary.keptLocal).toBe(1);
      expect(await row(h, key)).toEqual(stored(fSetting(key, here)));
    }
  });

  test('D-09.90 at 5,000 pair records a record the phone has is still unchanged, not pair-limit', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fPairs(5000));
    const plan = await importOk(h, file(fPairs(1, 4999)));
    expect(outcomeOf(plan, pairKey(4999))).toEqual({ outcome: 'unchanged' });
  });

  test.each([
    ['the same value', true, true],
    ['two values', true, null],
  ])('D-09.90 the same key twice in one file (%s) is refused as a duplicate', (_name, first, second) => {
    const res = checkImportText(text(file([fSetting(pairKey(0), first), fSetting(pairKey(0), second)])));
    expect(res).toMatchObject({
      ok: false,
      refusal: { reason: 'bad-records', problemCount: 1, problems: [{ table: 'sharedSettings', index: 1, field: 'key', code: 'duplicate' }] },
    });
  });

  test('D-09.90 one and back with the ids swapped are other keys, not duplicates', async () => {
    const [a, b] = [eid(1), eid(2)];
    const h = await openBackupHarness({ now: NOW });
    const plan = await importOk(h, file([`pair:one:${a}:${b}`, `pair:one:${b}:${a}`, `pair:back:${a}:${b}`, `pair:back:${b}:${a}`].map((k) => fSetting(k, true))));
    expect(plan.summary.settings.new).toBe(4);
  });
});

// ---------------------------------------------------------------- D-09.91 a damaged row on the phone

const DAMAGE: Array<[string, Rec]> = [
  ['a value that is not true or null', { value: 'yes' }],
  ['no schemaVersion', { schemaVersion: undefined }],
  ['a time that is text', { updatedAt: 'yesterday' }],
  ['a negative rev', { rev: -1 }],
];

describe('D-09.91 a damaged pair row on the phone is replaced by the file\'s', () => {
  test.each(DAMAGE)('D-09.91 %s', async (_name, damage) => {
    const h = await openBackupHarness({ now: NOW });
    const rec = fSetting(pairKey(0), true);
    await rawPut(h.factory, h.name, 'sharedSettings', { ...stored(rec, 6), ...damage });
    const plan = await importOk(h, file([rec]));
    expect(outcomeOf(plan, pairKey(0))).toEqual({ outcome: 'updated', reason: 'local-unreadable' });
    expect(await row(h, pairKey(0))).toEqual(stored(rec, 7));
  });

  test('D-09.91 also at 5,000 pair records', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fPairs(5000));
    await rawPut(h.factory, h.name, 'sharedSettings', stored(fSetting(pairKey(0), 'yes')));
    const plan = await importOk(h, file(fPairs(1)));
    expect(outcomeOf(plan, pairKey(0))).toEqual({ outcome: 'updated', reason: 'local-unreadable' });
    expect(await row(h, pairKey(0))).toEqual(stored(fSetting(pairKey(0), true), 2));
  });
});

// ---------------------------------------------------------------- D-09.92 the line in the preview

describe('D-09.92 the preview says how many answers are added', () => {
  test.each([
    [1, '1 answer about an event logged twice is added'],
    [2, '2 answers about events logged twice are added'],
    [12, '12 answers about events logged twice are added'],
  ])('D-09.92 the text for %i', (count, label) => {
    expect(settingChangeParts(answers(count))).toEqual({ label, value: null });
  });

  test('D-09.92 counted: new and repaired records with true. Not counted: null, unchanged and kept ones', async () => {
    const h = await openBackupHarness({ now: NOW });
    // On the phone: 100 as in the file, 101 null (the file says true), 102 damaged (the file says true), 103 damaged
    // (the file says null).
    await seed(h, [fSetting(pairKey(100), true), fSetting(pairKey(101), null), fSetting(pairKey(102), 'x'), fSetting(pairKey(103), 'x')]);
    const plan = await importOk(h, file([
      ...fPairs(3), // new, true: 3
      ...fPairs(2, 10, null), // new, null
      fSetting(pairKey(100), true), // unchanged
      fSetting(pairKey(101), true), // skipped
      fSetting(pairKey(102), true), // updated, true: 1
      fSetting(pairKey(103), null), // updated, null
    ]));
    expect(answersLines(plan)).toEqual([answers(4)]);
  });

  test('D-09.92 records skipped at the limit are not counted', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, fPairs(4999));
    const plan = await importOk(h, file(fPairs(3, 9000)));
    expect(answersLines(plan)).toEqual([answers(1)]);
  });

  test('D-09.92 the line comes last in the settings that will change', async () => {
    const h = await openBackupHarness({ now: NOW });
    const plan = await importOk(h, makeFile({
      sharedSettings: [...fPairs(1), fHomeZone('America/Chicago'), fSetting(`parentName:${DEVICE_ID}`, 'Sample parent'), ...fPairs(1, 1)],
    }));
    expect(plan.summary.settingChanges).toEqual([
      { what: 'homeZone', to: 'America/Chicago' },
      { what: 'parentNames', count: 1 },
      answers(2),
    ]);
  });

  test('D-09.92 no line at 0: only null, unchanged and kept records', async () => {
    const h = await openBackupHarness({ now: NOW });
    await seed(h, [fSetting(pairKey(0), true), fSetting(pairKey(1), null)]);
    const plan = await importOk(h, file([fSetting(pairKey(0), true), fSetting(pairKey(1), true), ...fPairs(2, 10, null)]));
    expect(plan.summary.settingChanges).toEqual([]);
  });
});
