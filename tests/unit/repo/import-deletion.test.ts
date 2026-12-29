// #202 (docs/design/export-import.md 6, row 5): a file that deletes an entry this phone has live. The entry is deleted
// (D-05), but the stored record is this phone's own, so a correction made here is not lost; the medicine entries among
// the deletions are listed in summary.deletedMedicine (F-21). Synthetic data only.
import { describe, expect, test } from 'vitest';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import type { ImportSummary } from '../../../src/io/merge';
import {
  HOUR,
  MIN,
  NOW,
  PLACE_ID,
  eid,
  fBottle,
  fBreast,
  fDiaper,
  fHome,
  fPlace,
  fRunningSleep,
  fSleep,
  fSolids,
  makeFile,
  stored,
  text,
  tomb,
  type Rec,
} from '../../fixtures/export-builders';
import { openBackupHarness, rawDump, rawGet, rawPut } from '../../fixtures/backup-harness';
import type { BackupHarness } from '../../fixtures/backup-harness';
import { PRODUCT, PRODUCT_LABEL, medicine, product, temperature } from '../../fixtures/phase-1b';
import { fGrowth, fOuting, fRunningOuting } from '../../fixtures/growth-outing';
import { deletionBreakdown, deletionWarning, doneText, importLabel } from '../../../src/ui/view/import-vm';

function checkedOf(file: Rec) {
  const res = checkImportText(text(file), { limits: 'none' });
  if (!res.ok) throw new Error(`fixture refused: ${res.refusal.reason} ${JSON.stringify(res.refusal.problems)}`);
  return res.checked;
}
async function planOf(h: BackupHarness, file: Rec) {
  const checked = checkedOf(file);
  const res = await h.backup.planImport(checked);
  return { checked, res, size: text(file).length };
}
async function importOk(h: BackupHarness, file: Rec) {
  const { checked, res, size } = await planOf(h, file);
  if (!res.ok) throw new Error(`plan refused: ${res.refusal.reason}`);
  const done = await h.backup.applyImport(checked, res.plan, size);
  expect(done.ok).toBe(true);
  return res.plan;
}
const putEntry = (h: BackupHarness, rec: unknown) => rawPut(h.factory, h.name, 'entries', rec);
const getEntry = (h: BackupHarness, id: string) => rawGet(h.factory, h.name, 'entries', id);
const dump = (h: BackupHarness) => rawDump(h.factory, h.name);
const named = (s: ImportSummary) => (s.deletedMedicine as unknown as Rec[]).map((e) => e.id);
/** This phone's own record, now deleted: what row 5 stores. */
const deletedHere = (local: Rec, localSeq: number): Rec => ({ ...local, deleted: 1, rev: null, dirty: 1, localSeq });
const backupOf = async (h: BackupHarness) =>
  buildExport(await h.backup.readSnapshot(), { now: h.deps.now(), deviceId: h.deviceId, appVersion: '0.4.0' }).file as unknown as Rec;

const LINK = eid(712);
/** As logged, and as this phone's parent corrected it afterwards. */
const CORRECTIONS: Array<[string, Rec, Rec]> = [
  ['diaper', fDiaper(1), fDiaper(1, { details: { type: 'both' }, comment: 'corrected', updatedAt: NOW })],
  ['bottle', fBottle(2), fBottle(2, { details: { method: 'bottle', milk: 'breast_milk', amount: { value: 2.5, unit: 'oz' } }, updatedAt: NOW })],
  ['breast feed', fBreast(3), fBreast(3, { comment: 'left was longer', updatedAt: NOW })],
  ['sleep', fSleep(4), fSleep(4, { start: NOW - 4 * HOUR, details: { type: 'night', rating: 5, settleMinutes: 25 }, updatedAt: NOW })],
  ['solids', fSolids(5), fSolids(5, { details: { food: 'Pear', liking: 2, reaction: 's', amount: { value: 1, unit: 'scale' }, mixedWith: 'nothing' }, updatedAt: NOW })],
  ['medicine', medicine(711), medicine(711, { dose: { value: 3, unit: 'ml' }, temperatureEntryId: LINK }, { start: NOW - HOUR, comment: 'was 3', updatedAt: NOW })],
  ['temperature', temperature(712), temperature(712, { reading: { value: 38.5, unit: 'c' }, method: 'rectal' }, { updatedAt: NOW })],
  ['weight and height', fGrowth(6), fGrowth(6, { weight: { value: 13, unit: 'lb' }, height: null }, { comment: 'weighed again', updatedAt: NOW })],
  ['outing', fOuting(7), fOuting(7, 'outing', { start: NOW - 3 * HOUR, comment: 'was the shop', updatedAt: NOW })],
];

describe('D-09.94 a deletion in the file keeps this phone\'s own values [D-05]', () => {
  test.each(CORRECTIONS)('D-09.94 a corrected %s deleted by a file is stored with this phone\'s values and deleted 1; a second import writes nothing', async (_kind, original, corrected) => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(corrected, 3));
    const file = makeFile({ entries: [tomb(original)], sharedSettings: [product()] });
    await rawPut(h.factory, h.name, 'sharedSettings', stored(product()));
    const plan = await importOk(h, file);
    expect(plan.outcomes.find((o) => o.id === original.id)).toMatchObject({ outcome: 'updated', reason: 'tombstone' });
    expect(plan.summary.willDelete.total).toBe(1);
    expect(await getEntry(h, original.id as string)).toEqual(deletedHere(corrected, 4));
    expect(await h.entries.get(original.id as string)).toBeUndefined();

    const after = await dump(h);
    const again = await importOk(h, file);
    expect(again.summary.nothingToDo).toBe(true);
    expect(again.summary.willDelete.total).toBe(0);
    expect(again.summary.deletedMedicine).toEqual([]);
    expect(await dump(h)).toEqual(after);
  });

  test('D-09.94 the local-only dose confirmation stays with the deleted record, as with a delete on this phone', async () => {
    const h = await openBackupHarness({ now: NOW });
    const local = medicine(711, {}, { doseHistoryConfirmed: 1 });
    await putEntry(h, stored(local, 2));
    await importOk(h, makeFile({ entries: [tomb(medicine(711))] }));
    expect(await getEntry(h, eid(711))).toEqual(deletedHere(local, 3));
  });

  for (const sequential of [true, false]) {
    test(`D-09.94 both directions settle and then write nothing (${sequential ? 'one backup after the other import' : 'both backups made first'})`, async () => {
      const a = await openBackupHarness({ now: NOW, name: `a-${sequential}` });
      const b = await openBackupHarness({ now: NOW, name: `b-${sequential}` });
      const dose = medicine(711, {}, { start: NOW - HOUR });
      const sleep = fSleep(2);
      for (const h of [a, b]) {
        await rawPut(h.factory, h.name, 'sharedSettings', stored(product()));
        for (const e of [dose, sleep]) await putEntry(h, stored(e));
      }
      // A corrects the dose and deletes the sleep; B corrects the sleep and deletes the dose.
      await a.entries.update(eid(711), { details: { medicineName: PRODUCT_LABEL, medicineProductId: PRODUCT, dose: { value: 3, unit: 'ml' }, temperatureEntryId: null } });
      await a.entries.softDelete(eid(2));
      await b.entries.update(eid(2), { comment: 'B fixed this' });
      await b.entries.softDelete(eid(711));

      const fromB = await backupOf(b);
      const early = await backupOf(a);
      await importOk(a, fromB);
      await importOk(b, sequential ? await backupOf(a) : early);

      expect(await getEntry(a, eid(711))).toMatchObject({ deleted: 1, details: { dose: { value: 3, unit: 'ml' } } });
      expect(await getEntry(b, eid(2))).toMatchObject({ deleted: 1, comment: 'B fixed this' });
      for (const h of [a, b]) for (const id of [eid(711), eid(2)]) expect((await getEntry(h, id))!.deleted).toBe(1);

      const [doneA, doneB] = [await dump(a), await dump(b)];
      for (let i = 0; i < 2; i++) {
        expect((await importOk(a, await backupOf(b))).summary.nothingToDo).toBe(true);
        expect((await importOk(b, await backupOf(a))).summary.nothingToDo).toBe(true);
      }
      expect(await dump(a)).toEqual(doneA);
      expect(await dump(b)).toEqual(doneB);
    });
  }

  test('D-09.94 F-21 a file that deletes only the linked temperature: the reading keeps this phone\'s value and the dose is untouched', async () => {
    const h = await openBackupHarness({ now: NOW });
    const dose = medicine(711, { temperatureEntryId: LINK });
    const reading = temperature(712, { reading: { value: 39, unit: 'c' } });
    await putEntry(h, stored(dose, 2));
    await putEntry(h, stored(reading, 2));
    const plan = await importOk(h, makeFile({ entries: [dose, tomb(temperature(712))] }));
    expect(await getEntry(h, eid(712))).toEqual(deletedHere(reading, 3));
    expect(await getEntry(h, eid(711))).toEqual({ ...dose, dirty: 1, localSeq: 2 });
    expect(plan.summary.deletedMedicine).toEqual([]);
  });

  test('D-09.94 F-21 a file that deletes only the dose: it keeps its link to the reading, which is untouched', async () => {
    const h = await openBackupHarness({ now: NOW });
    // The link was added here after the file's copy was made.
    const dose = medicine(711, { temperatureEntryId: LINK });
    const reading = temperature(712);
    await putEntry(h, stored(dose, 2));
    await putEntry(h, stored(reading, 2));
    const plan = await importOk(h, makeFile({ entries: [tomb(medicine(711)), reading] }));
    expect(await getEntry(h, eid(711))).toEqual(deletedHere(dose, 3));
    expect(await getEntry(h, eid(712))).toEqual({ ...reading, dirty: 1, localSeq: 2 });
    expect(named(plan.summary)).toEqual([eid(711)]);
  });

  test('D-09.94 an entry already deleted here stays byte-equal and is neither counted nor named', async () => {
    const h = await openBackupHarness({ now: NOW });
    const local = tomb(medicine(711, { dose: { value: 3, unit: 'ml' } }));
    await putEntry(h, stored(local, 5));
    const before = await dump(h);
    const plan = await importOk(h, makeFile({ entries: [tomb(medicine(711))] }));
    expect(plan.summary.willDelete.total).toBe(0);
    expect(plan.summary.deletedMedicine).toEqual([]);
    expect((await dump(h)).entries).toEqual(before.entries);
  });

  test('D-09.94 F-04 a file that deletes a running entry is still refused and nothing is written', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(fRunningSleep(1)));
    await putEntry(h, stored(medicine(711, { dose: { value: 3, unit: 'ml' } })));
    const before = await dump(h);
    const { res } = await planOf(h, makeFile({ entries: [tomb(medicine(711)), tomb(fRunningSleep(1))] }));
    expect(res).toMatchObject({ ok: false, refusal: { reason: 'running-conflict' } });
    expect(await dump(h)).toEqual(before);
  });

  test('D-09.94 a correction after the preview refuses the import; a new preview applies and keeps the correction', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(medicine(711), 1));
    const file = makeFile({ entries: [tomb(medicine(711))] });
    const preview = await planOf(h, file);
    if (!preview.res.ok) throw new Error('refused');
    const corrected = medicine(711, { dose: { value: 4, unit: 'ml' } });
    await putEntry(h, stored(corrected, 2));
    const before = await dump(h);
    expect(await h.backup.applyImport(preview.checked, preview.res.plan, preview.size)).toMatchObject({ ok: false, refusal: { reason: 'changed' } });
    expect(await dump(h)).toEqual(before);

    const fresh = await planOf(h, file);
    if (!fresh.res.ok) throw new Error('refused');
    expect(fresh.res.plan.summary.deletedMedicine).toMatchObject([{ details: { dose: { value: 4 } } }]);
    const done = await h.backup.applyImport(fresh.checked, fresh.res.plan, fresh.size);
    expect(done).toMatchObject({ ok: true, summary: { deletedMedicine: [{ details: { dose: { value: 4 } } }] } });
    expect(await getEntry(h, eid(711))).toEqual(deletedHere(corrected, 3));
  });

  test('D-09.94 a place deleted by the file takes the file\'s record, as before', async () => {
    const h = await openBackupHarness({ now: NOW });
    await rawPut(h.factory, h.name, 'places', stored(fPlace(PLACE_ID, 'Park, renamed here'), 2));
    await importOk(h, makeFile({ places: [fHome(), fPlace(PLACE_ID, 'Park', { deleted: 1 })] }));
    expect(await rawGet(h.factory, h.name, 'places', PLACE_ID)).toMatchObject({ name: 'Park', deleted: 1, localSeq: 3 });
  });

  test('D-09.95 F-21 a damaged medicine entry on this phone takes the file\'s record and is named with the file\'s values', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored({ ...medicine(711), details: null }, 2));
    await putEntry(h, stored({ ...medicine(713), details: null, deleted: 1 }, 2));
    const file = tomb(medicine(711));
    const plan = await importOk(h, makeFile({ entries: [file, tomb(medicine(713))] }));
    expect(plan.summary.deletedMedicine).toEqual([file]);
    expect(await getEntry(h, eid(711))).toEqual({ ...file, rev: null, dirty: 1, localSeq: 3 });
  });

  test('D-09.95 F-21 deletedMedicine holds only the medicine entries being deleted, with this phone\'s values, newest first', async () => {
    const h = await openBackupHarness({ now: NOW });
    const entries: Rec[] = [];
    // Stored and listed in an order that is not newest first.
    for (const n of [3, 1, 4, 2]) {
      const local = medicine(800 + n, { dose: { value: n + 0.5, unit: 'ml' } }, { start: NOW - (10 - n) * MIN });
      await putEntry(h, stored(local));
      entries.push(tomb(medicine(800 + n, {}, { start: NOW - n * HOUR })));
    }
    await putEntry(h, stored(fDiaper(1)));
    entries.push(tomb(fDiaper(1)), tomb(medicine(899))); // the last is unknown here: added deleted, not named
    const plan = await importOk(h, makeFile({ entries }));
    expect(named(plan.summary)).toEqual([eid(804), eid(803), eid(802), eid(801)]);
    expect((plan.summary.deletedMedicine as unknown as Rec[]).map((e) => (e.details as { dose: { value: number } }).dose.value)).toEqual([4.5, 3.5, 2.5, 1.5]);
    expect(plan.summary.willDelete).toMatchObject({ total: 5, entries: { medicine: 4, diaper: 1 } });
    expect(plan.summary.newDeleted).toBe(1);
  });
});

describe('D-09.94 the rules of a deletion in the file hold for weight, height and outings [D-05]', () => {
  test('D-09.94 D-09.95 they are counted and said by kind, and none is listed as medicine', async () => {
    const h = await openBackupHarness({ now: NOW });
    for (const e of [fGrowth(1), fOuting(2), fOuting(3, 'outing')]) await putEntry(h, stored(e));
    const plan = await importOk(h, makeFile({ entries: [tomb(fGrowth(1)), tomb(fOuting(2)), tomb(fOuting(3, 'outing'))] }));
    expect(plan.summary.willDelete).toMatchObject({ total: 3, entries: { growth: 1, outing: 2 } });
    expect(deletionWarning(plan.summary)).toBe('3 entries on this phone will be deleted, as in the file:');
    expect(deletionBreakdown(plan.summary)).toBe('Outings 2 \u00b7 Growth 1');
    expect(importLabel(plan)).toBe('Import 0 new, delete 3');
    expect(doneText(plan.summary, 0)).toBe('Imported: 0 new, 3 deleted.');
    expect(plan.summary.deletedMedicine).toEqual([]);
  });

  test('D-09.94 F-04 a file that deletes a running outing is refused and nothing is written', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(fRunningOuting(1)));
    await putEntry(h, stored(fGrowth(2)));
    const before = await dump(h);
    const { res } = await planOf(h, makeFile({ entries: [tomb(fGrowth(2)), tomb(fRunningOuting(1))] }));
    expect(res).toMatchObject({ ok: false, refusal: { reason: 'running-conflict' } });
    expect(await dump(h)).toEqual(before);
  });

  test('D-09.94 N-07 a version 3 backup, as a 0.2.0 phone wrote it: its deletions keep this phone\'s values, and the new kinds stay as they are', async () => {
    const h = await openBackupHarness({ now: NOW });
    const v3 = (r: Rec): Rec => ({ ...r, schemaVersion: 3 });
    const corrected = fDiaper(1, { details: { type: 'both' }, updatedAt: NOW });
    const unchanged = fSleep(2);
    const growth = fGrowth(3);
    const outing = fOuting(4);
    for (const e of [corrected, unchanged, growth, outing]) await putEntry(h, stored(e, 2));
    const file = makeFile({
      schemaVersion: 3,
      places: [v3(fHome())],
      sharedSettings: [],
      entries: [v3(tomb(fDiaper(1))), v3(unchanged)],
    });
    const plan = await importOk(h, file);
    expect(plan.summary.willDelete).toMatchObject({ total: 1, entries: { diaper: 1 } });
    expect(await getEntry(h, eid(1))).toEqual(deletedHere(corrected, 3));
    expect(await getEntry(h, eid(2))).toEqual(stored(unchanged, 2));
    expect(await getEntry(h, eid(3))).toEqual(stored(growth, 2));
    expect(await getEntry(h, eid(4))).toEqual(stored(outing, 2));
    expect((await importOk(h, file)).summary.nothingToDo).toBe(true);
  });
});
