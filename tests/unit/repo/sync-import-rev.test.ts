// #230 point 3 (sync-and-server.md 5.2, D-09, D-04): an import of a record the phone has keeps the phone's rev, and only
// when the phone's row is valid. A damaged row and a new record get null. What an import takes from the file is unchanged.
// rev is always null in real use before sync, so it is seeded here with the raw IndexedDB API.
import { describe, expect, test } from 'vitest';
import { checkImportText } from '../../../src/io/import-check';
import { openBackupHarness, rawGet, rawPut, type BackupHarness } from '../../fixtures/backup-harness';
import {
  CHI, NOW, NY, PLACE_ID, eid, fDiaper, fHome, fHomeZone, fPlace, fSetting, makeFile, stored, text, tomb, type Rec,
} from '../../fixtures/export-builders';
import { fBaby } from '../../fixtures/growth-outing';

const ID = eid(1);
type Table = 'entries' | 'places' | 'sharedSettings';
const get = async (h: BackupHarness, table: Table, key: string) => (await rawGet(h.factory, h.name, table, key)) as Rec;
const put = (h: BackupHarness, table: Table, rec: Rec, seq = 3) => rawPut(h.factory, h.name, table, stored(rec, seq));

async function importOk(h: BackupHarness, file: Rec): Promise<void> {
  const res = checkImportText(text(file), { limits: 'none' });
  if (!res.ok) throw new Error(`fixture refused: ${res.refusal.reason}`);
  const plan = await h.backup.planImport(res.checked);
  if (!plan.ok) throw new Error(`plan refused: ${plan.refusal.reason}`);
  expect((await h.backup.applyImport(res.checked, plan.plan, text(file).length)).ok).toBe(true);
}
const fresh = () => openBackupHarness({ now: NOW });

describe('D-09.107 a record the phone has keeps its rev', () => {
  test('D-09.107 D-04 a deletion from the file over a synced entry: deleted, rev 7 kept, the file\'s rev 99 not taken', async () => {
    const h = await fresh();
    await put(h, 'entries', fDiaper(1, { rev: 7, comment: 'phone' }));
    await importOk(h, makeFile({ entries: [{ ...tomb(fDiaper(1)), rev: 99 }] }));
    expect(await get(h, 'entries', ID)).toMatchObject({ deleted: 1, comment: 'phone', rev: 7, dirty: 1, localSeq: 4 });
  });

  test('D-09.107 D-04 a removed place from the file over a synced place keeps rev 7', async () => {
    const h = await fresh();
    await put(h, 'places', fPlace(PLACE_ID, 'Park', { rev: 7 }));
    await importOk(h, makeFile({ places: [fHome(), fPlace(PLACE_ID, 'Park', { deleted: 1 })] }));
    expect(await get(h, 'places', PLACE_ID)).toMatchObject({ deleted: 1, rev: 7, localSeq: 4 });
  });

  test('D-09.108 a phone row with no rev stays null, whatever the file says', async () => {
    const h = await fresh();
    await put(h, 'entries', fDiaper(1));
    await importOk(h, makeFile({ entries: [{ ...tomb(fDiaper(1)), rev: 9 }] }));
    expect(await get(h, 'entries', ID)).toMatchObject({ deleted: 1, rev: null });
  });

  test('D-09.109 content rules are unchanged for synced rows: an unchanged and a differing copy leave the row byte for byte', async () => {
    const h = await fresh();
    await put(h, 'entries', fDiaper(1, { rev: 7, comment: 'phone' }));
    await put(h, 'entries', fDiaper(2, { rev: 8 }));
    await put(h, 'sharedSettings', fHomeZone(NY, { rev: 3 }), 1);
    const before = [await get(h, 'entries', ID), await get(h, 'entries', eid(2)), await get(h, 'sharedSettings', 'homeZone')];
    await importOk(h, makeFile({ entries: [fDiaper(1, { comment: 'file', rev: 99 }), fDiaper(2)], sharedSettings: [fHomeZone(CHI)] }));
    expect([await get(h, 'entries', ID), await get(h, 'entries', eid(2)), await get(h, 'sharedSettings', 'homeZone')]).toEqual(before);
  });
});

describe('D-09.110 a damaged row and a new record get rev null', () => {
  const damaged: Array<[string, Table, string, Rec, Rec]> = [
    ['an entry with damaged details and rev 7', 'entries', ID, { ...fDiaper(1, { rev: 7 }), details: null }, makeFile({ entries: [{ ...fDiaper(1), rev: 99 }] })],
    ['an entry whose rev is text', 'entries', ID, { ...fDiaper(1), rev: '7' }, makeFile({ entries: [fDiaper(1)] })],
    ['an entry whose rev is 1.5', 'entries', ID, { ...fDiaper(1), rev: 1.5 }, makeFile({ entries: [fDiaper(1)] })],
    ['an entry whose rev is 0', 'entries', ID, { ...fDiaper(1), rev: 0 }, makeFile({ entries: [fDiaper(1)] })],
    ['a damaged entry and a deletion in the file', 'entries', ID, { ...fDiaper(1, { rev: 7 }), details: null }, makeFile({ entries: [tomb(fDiaper(1))] })],
    ['a place with an empty name and rev 7', 'places', PLACE_ID, fPlace(PLACE_ID, '', { rev: 7 }), makeFile({ places: [fHome(), fPlace(PLACE_ID, 'Park')] })],
    ['an unreadable home time zone with rev 7', 'sharedSettings', 'homeZone', fHomeZone('Nowhere/Nothing', { rev: 7 }), makeFile({ sharedSettings: [fHomeZone(CHI)] })],
    ['unreadable baby details with rev 7', 'sharedSettings', 'baby', fSetting('baby', 'x', { rev: 7 }), makeFile({ sharedSettings: [fHomeZone(), fBaby()] })],
  ];
  for (const [name, table, key, local, file] of damaged) {
    test(`D-09.110 ${name}: repaired from the file with rev null`, async () => {
      const h = await fresh();
      await put(h, table, local);
      await importOk(h, file);
      expect(await get(h, table, key)).toMatchObject({ rev: null, dirty: 1, localSeq: 4 });
    });
  }

  test('D-09.111 new entries, places and settings from a file with rev 7 are stored with rev null', async () => {
    const h = await fresh();
    await importOk(h, makeFile({ entries: [{ ...fDiaper(1), rev: 7 }], places: [fHome(), fPlace(PLACE_ID, 'Park', { rev: 7 })], sharedSettings: [fHomeZone(), fBaby(undefined, { rev: 7 })] }));
    expect((await get(h, 'entries', ID)).rev).toBeNull();
    expect((await get(h, 'places', PLACE_ID)).rev).toBeNull();
    expect((await get(h, 'sharedSettings', 'baby')).rev).toBeNull();
  });
});

describe('D-09 D-04 on a connected phone a damaged row with a rev is left for the server\'s copy (sync 5.2)', () => {
  /** Only that the phone is connected matters here (deviceMeta 'sync'). */
  async function connected(): Promise<BackupHarness> {
    const h = await fresh();
    await rawPut(h.factory, h.name, 'deviceMeta', { key: 'sync', value: { since: 500, seen: 500, offerFrom: null } });
    return h;
  }
  const syncState = async (h: BackupHarness) => ((await rawGet(h.factory, h.name, 'deviceMeta', 'sync')) as Rec).value;

  test('D-09 D-04 it is skipped, byte for byte, and a full round starts; the rest of the file is imported', async () => {
    const h = await connected();
    await put(h, 'entries', { ...fDiaper(1, { rev: 7 }), details: null });
    const before = await get(h, 'entries', ID);
    await importOk(h, makeFile({ entries: [fDiaper(1), fDiaper(2)] }));
    expect(await get(h, 'entries', ID)).toEqual(before);
    expect(await get(h, 'entries', eid(2))).toMatchObject({ rev: null, dirty: 1 });
    expect(await syncState(h)).toEqual({ since: 0, seen: 500, offerFrom: { table: 0, after: null } });
  });

  test('D-09.110 a damaged row without a rev is still repaired from the file, and no full round starts', async () => {
    const h = await connected();
    await put(h, 'entries', { ...fDiaper(1), details: null });
    await importOk(h, makeFile({ entries: [fDiaper(1)] }));
    expect(await get(h, 'entries', ID)).toMatchObject({ details: { type: 'wet' }, rev: null, dirty: 1 });
    expect(await syncState(h)).toMatchObject({ since: 500, offerFrom: null });
  });
});
