// #230 point 2 (sync-and-server.md 5.2, #192, #46): every write raises localSeq by one from a whole number, and restarts it
// at 1 when the stored value is text, not a number, a fraction, negative or missing. New records start at 1.
import { describe, expect, test } from 'vitest';
import { checkImportText } from '../../../src/io/import-check';
import { openBackupHarness, rawGet, rawPut, type BackupHarness } from '../../fixtures/backup-harness';
import {
  CHI, HOUR, MIN, NOW, NY, PLACE_ID, eid, fDiaper, fHome, fHomeZone, fPlace, fRunningBreast, fRunningSleep,
  fSetting, makeFile, text, tomb, type Rec,
} from '../../fixtures/export-builders';
import { fBaby } from '../../fixtures/growth-outing';

const ID = eid(1);
const DEVICE = eid(900);
const BAD: Array<[string, unknown]> = [
  ['the text "5"', '5'],
  ['NaN', Number.NaN],
  ['the fraction 2.5', 2.5],
  ['-3', -3],
  ['missing', undefined],
];
type Table = 'entries' | 'places' | 'sharedSettings';
const withSeq = (rec: Rec, localSeq: unknown): Rec => {
  const out: Rec = { ...rec, dirty: 1 };
  if (localSeq !== undefined) out.localSeq = localSeq;
  return out;
};
const put = (h: BackupHarness, table: Table, rec: Rec, localSeq: unknown) => rawPut(h.factory, h.name, table, withSeq(rec, localSeq));
const seqOf = async (h: BackupHarness, table: Table, key: string) => ((await rawGet(h.factory, h.name, table, key)) as Rec).localSeq;

async function importOk(h: BackupHarness, file: Rec): Promise<void> {
  const res = checkImportText(text(file), { limits: 'none' });
  if (!res.ok) throw new Error(`fixture refused: ${res.refusal.reason}`);
  const plan = await h.backup.planImport(res.checked);
  if (!plan.ok) throw new Error(`plan refused: ${plan.refusal.reason}`);
  expect((await h.backup.applyImport(res.checked, plan.plan, text(file).length)).ok).toBe(true);
}

interface Path {
  name: string;
  table: Table;
  key: string;
  rec: Rec;
  write(h: BackupHarness): Promise<unknown>;
}
const entryPath = (name: string, rec: Rec, write: (h: BackupHarness) => Promise<unknown>): Path => ({ name, table: 'entries', key: ID, rec, write });
const PATHS: Path[] = [
  entryPath('edit', fDiaper(1), (h) => h.entries.update(ID, { comment: 'x' })),
  entryPath('sleep details', fRunningSleep(1), (h) => h.entries.updateSleepDetails(ID, { rating: 2 })),
  entryPath('Stop', fRunningSleep(1), (h) => h.entries.stopTimer(ID)),
  entryPath('Switch', fRunningBreast(1), (h) => h.entries.switchSide(ID)),
  entryPath('delete', fDiaper(1), (h) => h.entries.softDelete(ID)),
  entryPath('restore', tomb(fDiaper(1)), (h) => h.entries.restore(ID)),
  entryPath('import of a deletion', fDiaper(1), (h) => importOk(h, makeFile({ entries: [tomb(fDiaper(1))] }))),
  entryPath('import repairing a damaged entry', { ...fDiaper(1), details: null }, (h) => importOk(h, makeFile({ entries: [fDiaper(1)] }))),
  { name: 'place rename', table: 'places', key: PLACE_ID, rec: fPlace(PLACE_ID, 'Park'), write: (h) => h.settings.renamePlace(PLACE_ID, 'Garden') },
  { name: 'place remove', table: 'places', key: PLACE_ID, rec: fPlace(PLACE_ID, 'Park'), write: (h) => h.settings.removePlace(PLACE_ID) },
  { name: 'import removing a place', table: 'places', key: PLACE_ID, rec: fPlace(PLACE_ID, 'Park'), write: (h) => importOk(h, makeFile({ places: [fHome(), fPlace(PLACE_ID, 'Park', { deleted: 1 })] })) },
  { name: 'home time zone', table: 'sharedSettings', key: 'homeZone', rec: fHomeZone(NY), write: (h) => h.settings.setHomeZone(CHI) },
  { name: 'parent name', table: 'sharedSettings', key: `parentName:${DEVICE}`, rec: fSetting(`parentName:${DEVICE}`, 'Alex'), write: (h) => h.settings.setParentName(DEVICE, 'Robin') },
  { name: 'temporary place', table: 'sharedSettings', key: 'tempLocation', rec: fSetting('tempLocation', null), write: (h) => h.settings.setTempLocation({ placeId: 'home', name: 'Home' }) },
  { name: 'baby details', table: 'sharedSettings', key: 'baby', rec: fBaby(), write: (h) => h.settings.setBaby(null) },
  { name: 'import repairing a damaged setting', table: 'sharedSettings', key: 'homeZone', rec: fHomeZone('Nowhere/Nothing'), write: (h) => importOk(h, makeFile({ sharedSettings: [fHomeZone(CHI)] })) },
];

describe('D-04.3 every write raises localSeq by one', () => {
  for (const p of PATHS) {
    test(`D-04.3 ${p.name}: 7 becomes 8`, async () => {
      const h = await openBackupHarness({ now: NOW });
      await put(h, p.table, p.rec, 7);
      await p.write(h);
      expect(await seqOf(h, p.table, p.key)).toBe(8);
    });
  }
});

describe('D-04.4 a localSeq that is not a whole number restarts at 1', () => {
  for (const p of PATHS) {
    for (const [what, value] of BAD) {
      test(`D-04.4 D-07 ${p.name}: ${what} becomes 1`, async () => {
        const h = await openBackupHarness({ now: NOW });
        await put(h, p.table, p.rec, value);
        await p.write(h);
        expect(await seqOf(h, p.table, p.key)).toBe(1);
      });
    }
  }

  test('D-04.4 N-09 after an edit of a damaged row, Undo still works and raises it to 2', async () => {
    const h = await openBackupHarness({ now: NOW });
    await put(h, 'entries', fDiaper(1), '5');
    const { undo } = await h.entries.update(ID, { comment: 'x' });
    await h.entries.undoLast(undo);
    expect(await rawGet(h.factory, h.name, 'entries', ID)).toMatchObject({ comment: '', localSeq: 2 });
  });
});

describe('D-04.5 new records start at 1, and Undo counts on', () => {
  test('D-04.5 new entry, past batch, import of a new record, new place and new medicine label start at 1', async () => {
    const h = await openBackupHarness({ now: NOW });
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    const batch = await h.entries.createBatch([{ kind: 'diaper', details: { type: 'wet' }, start: NOW - MIN }], { expectedZone: NY });
    await importOk(h, makeFile({ entries: [fDiaper(1, { start: NOW - HOUR })] }));
    const found = await h.settings.findOrAddPlace('Park');
    const added = await h.settings.addPlace('Garden');
    const product = await h.entries.addProduct('Sample drops 5 mg');
    for (const id of [entry.id, batch.entries[0]!.id, ID]) expect(await seqOf(h, 'entries', id)).toBe(1);
    for (const id of [found.place.id, added.id]) expect(await seqOf(h, 'places', id as string)).toBe(1);
    expect(await seqOf(h, 'sharedSettings', `medicineProduct:${product.id}`)).toBe(1);
  });

  test('D-04.5 N-09 Undo of a create and of a batch raise 1 to 2', async () => {
    const h = await openBackupHarness({ now: NOW });
    const one = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    await h.entries.undoLast(one.undo);
    expect(await seqOf(h, 'entries', one.entry.id)).toBe(2);
    const batch = await h.entries.createBatch([{ kind: 'diaper', details: { type: 'wet' }, start: NOW - MIN }], { expectedZone: NY });
    await h.entries.undoLast(batch.undo);
    expect(await seqOf(h, 'entries', batch.entries[0]!.id)).toBe(2);
  });
});
