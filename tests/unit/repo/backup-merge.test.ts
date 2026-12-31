// #12 (docs/design/export-import.md 5.7, 6): what applyImport leaves in the stored tables for each merge row.
// Cases D-09.21, D-09.22, D-09.23, D-09.24, D-09.25, D-09.36, D-09.38 and N-10.2 (stored side, nothing written when refused).
// Local data is written with the raw IndexedDB API so each starting state is exact. The pure plan rules are in
// tests/unit/io/merge.test.ts; this file checks the repository reads the right locals and writes the right bytes.
import { describe, expect, test } from 'vitest';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import {
  CHI,
  DAY,
  HOUR,
  NOW,
  NY,
  PLACE_ID,
  eid,
  fBottle,
  fDiaper,
  fHome,
  fHomeZone,
  fPlace,
  fRunningSleep,
  fSetting,
  fSleep,
  makeFile,
  stored,
  text,
  tomb,
  type Rec,
} from '../../fixtures/export-builders';
import { openBackupHarness, rawDump, rawGet, rawPut } from '../../fixtures/backup-harness';
import type { BackupHarness } from '../../fixtures/backup-harness';
import { listDay } from '../../fixtures/harness';

function checkedOf(file: Rec) {
  const res = checkImportText(text(file), { limits: 'none' });
  if (!res.ok) throw new Error(`fixture refused: ${res.refusal.reason} ${JSON.stringify(res.refusal.problems)}`);
  return res.checked;
}
async function planOf(h: BackupHarness, file: Rec) {
  const checked = checkedOf(file);
  return { checked, res: await h.backup.planImport(checked), size: text(file).length };
}
async function importOk(h: BackupHarness, file: Rec) {
  const { checked, res, size } = await planOf(h, file);
  if (!res.ok) throw new Error(`plan refused: ${res.refusal.reason}`);
  const done = await h.backup.applyImport(checked, res.plan, size);
  expect(done.ok).toBe(true);
  return res.plan;
}
const putEntry = (h: BackupHarness, rec: unknown) => rawPut(h.factory, h.name, 'entries', rec);
const putPlace = (h: BackupHarness, rec: unknown) => rawPut(h.factory, h.name, 'places', rec);
const putSetting = (h: BackupHarness, rec: unknown) => rawPut(h.factory, h.name, 'sharedSettings', rec);
const getEntry = (h: BackupHarness, id: string) => rawGet(h.factory, h.name, 'entries', id);
const bytes = (r: unknown) => JSON.stringify(r);
const DAY_OF_SLEEP = '2027-01-15'; // fSleep(...) is 7-9 PM EST on 15 Jan 2027

describe('D-09.21 tombstones [D-05]', () => {
  test('D-09.21 a file tombstone over a live local entry: stored = this phone\'s record with deleted 1, rev null, dirty 1, localSeq + 1; it leaves listByDay', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(fSleep(1), 4));
    expect((await listDay(h, DAY_OF_SLEEP)).map((e) => e.id)).toEqual([eid(1)]);
    await importOk(h, makeFile({ entries: [tomb(fSleep(1))] }));
    expect(await getEntry(h, eid(1))).toEqual({ ...fSleep(1), deleted: 1, rev: null, dirty: 1, localSeq: 5 });
    expect(await listDay(h, DAY_OF_SLEEP)).toEqual([]);
    expect(await h.entries.get(eid(1))).toBeUndefined();
  });

  test('D-09.21 a local tombstone against a live file copy: skipped, still deleted, bytes unchanged', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(tomb(fSleep(1)), 3));
    const before = bytes(await getEntry(h, eid(1)));
    const plan = await importOk(h, makeFile({ entries: [fSleep(1), fDiaper(2)] }));
    expect(plan.outcomes.find((o) => o.id === eid(1))).toMatchObject({ outcome: 'skipped', reason: 'local-deleted' });
    expect(bytes(await getEntry(h, eid(1)))).toBe(before);
    expect((await listDay(h, DAY_OF_SLEEP)).map((e) => e.id), 'the deleted sleep does not show; the file\'s new diaper does').toEqual([eid(2)]);
  });

  test('D-09.21 both deleted (other fields differ): unchanged, local bytes stay', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(tomb(fDiaper(1, { comment: 'phone' })), 6));
    const before = bytes(await getEntry(h, eid(1)));
    await importOk(h, makeFile({ entries: [tomb(fDiaper(1, { comment: 'file' }))] }));
    expect(bytes(await getEntry(h, eid(1)))).toBe(before);
  });

  test('D-09.21 a new tombstone is inserted deleted, and does not show in the day list', async () => {
    const h = await openBackupHarness({ now: NOW });
    await importOk(h, makeFile({ entries: [tomb(fSleep(1))] }));
    expect(await getEntry(h, eid(1))).toMatchObject({ deleted: 1, rev: null, dirty: 1, localSeq: 1 });
    expect(await listDay(h, DAY_OF_SLEEP)).toEqual([]);
  });

  test('D-09.21 a file tombstone for the place that is this phone\'s temporary default is skipped (temp-default): the place stays live', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putPlace(h, stored(fPlace(PLACE_ID, 'Park')));
    await putSetting(h, stored(fSetting('tempLocation', { placeId: PLACE_ID, name: 'Park' })));
    const plan = await importOk(h, makeFile({ places: [fHome(), fPlace(PLACE_ID, 'Park', { deleted: 1 })] }));
    expect(plan.outcomes.find((o) => o.id === PLACE_ID)).toMatchObject({ outcome: 'skipped', reason: 'temp-default' });
    expect((await rawGet(h.factory, h.name, 'places', PLACE_ID))!.deleted).toBe(0);
    expect((await h.settings.listPlaces()).map((p) => p.id)).toContain(PLACE_ID);
  });

  test('D-09.21 a file tombstone for an ordinary place removes it from the list (soft: the record stays)', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putPlace(h, stored(fPlace(PLACE_ID, 'Park'), 2));
    await importOk(h, makeFile({ places: [fHome(), fPlace(PLACE_ID, 'Park', { deleted: 1 })] }));
    expect(await rawGet(h.factory, h.name, 'places', PLACE_ID)).toMatchObject({ deleted: 1, dirty: 1, localSeq: 3, rev: null });
    expect((await h.settings.listPlaces()).map((p) => p.id)).not.toContain(PLACE_ID);
  });
});

describe("D-09.22 the file's rev is never kept [D-04]", () => {
  test('D-09.22 a crafted tombstone with rev 5 over a live entry is stored with rev null, and restore(id) then succeeds', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(fSleep(1)));
    const plan = await importOk(h, makeFile({ entries: [{ ...tomb(fSleep(1)), rev: 5 }] }));
    expect(plan.outcomes.find((o) => o.id === eid(1))).toMatchObject({ outcome: 'updated', reason: 'tombstone' });
    expect((await getEntry(h, eid(1)))!.rev).toBeNull();
    const back = await h.entries.restore(eid(1));
    expect(back.entry.deleted).toBe(0);
    expect(await listDay(h, DAY_OF_SLEEP)).toHaveLength(1);
  });

  test('D-09.22 new records with rev 7 are stored with rev null (entries, places, settings)', async () => {
    const h = await openBackupHarness({ now: NOW });
    await importOk(
      h,
      makeFile({
        entries: [{ ...fDiaper(1), rev: 7 }],
        places: [fHome(), { ...fPlace(PLACE_ID, 'Park'), rev: 7 }],
        sharedSettings: [fHomeZone(), { ...fSetting('tempLocation', null), rev: 7 }],
      }),
    );
    expect((await getEntry(h, eid(1)))!.rev).toBeNull();
    expect((await rawGet(h.factory, h.name, 'places', PLACE_ID))!.rev).toBeNull();
    expect((await rawGet(h.factory, h.name, 'sharedSettings', 'tempLocation'))!.rev).toBeNull();
  });

  test('D-09.22 a file copy that differs from the local one only in rev is unchanged: local bytes stay', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(fDiaper(1), 3));
    const before = bytes(await getEntry(h, eid(1)));
    await importOk(h, makeFile({ entries: [{ ...fDiaper(1), rev: 5 }, fDiaper(2)] }));
    expect(bytes(await getEntry(h, eid(1)))).toBe(before);
  });

  test('D-09.22 file rev 5 vs local rev null with a different comment: skipped, this phone\'s copy stays', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(fDiaper(1, { comment: 'phone' })));
    const before = bytes(await getEntry(h, eid(1)));
    await importOk(h, makeFile({ entries: [{ ...fDiaper(1, { comment: 'file' }), rev: 5 }, fDiaper(2)] }));
    expect(bytes(await getEntry(h, eid(1)))).toBe(before);
  });
});

describe('D-09.23 seeds', () => {
  test('D-09.23 a fresh database and a file with Home "Casa" and Chicago: both replaced; the app now reads Chicago and Casa', async () => {
    const h = await openBackupHarness({ now: NOW });
    const plan = await importOk(h, makeFile({ places: [fHome({ name: 'Casa' })], sharedSettings: [fHomeZone(CHI)] }));
    expect(plan.summary.settingChanges).toContainEqual({ what: 'homeZone', to: CHI });
    expect(plan.summary.settingChanges).toContainEqual({ what: 'homeName', to: 'Casa' });
    expect(await h.settings.getHomeZone()).toBe(CHI);
    expect((await h.settings.listPlaces()).find((p) => p.id === 'home')!.name).toBe('Casa');
    expect(await rawGet(h.factory, h.name, 'places', 'home')).toEqual({ ...fHome({ name: 'Casa' }), rev: null, dirty: 1, localSeq: 2 });
  });

  test('D-09.23 after the parent renamed Home on the phone (localSeq 2) the phone\'s name stays', async () => {
    const h = await openBackupHarness({ now: NOW });
    await h.settings.renamePlace('home', 'Nest');
    await h.settings.setHomeZone(NY); // a parent's own choice: localSeq 2
    await importOk(h, makeFile({ entries: [fDiaper(1)], places: [fHome({ name: 'Casa' })], sharedSettings: [fHomeZone(CHI)] }));
    expect((await h.settings.listPlaces()).find((p) => p.id === 'home')!.name).toBe('Nest');
    expect(await h.settings.getHomeZone()).toBe(NY);
    expect(await getEntry(h, eid(1))).toBeDefined(); // the rest of the file still came in
  });
});

describe('D-09.24 a local record that cannot be read is replaced by the file\'s copy', () => {
  test('D-09.24 a stored entry with the file\'s id but details null becomes the file\'s valid record (rev null, dirty 1, localSeq + 1)', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored({ ...fDiaper(1), details: null }, 2));
    const plan = await importOk(h, makeFile({ entries: [fDiaper(1)] }));
    expect(plan.outcomes.find((o) => o.id === eid(1))).toMatchObject({ outcome: 'updated', reason: 'local-unreadable' });
    expect(await getEntry(h, eid(1))).toEqual({ ...fDiaper(1), rev: null, dirty: 1, localSeq: 3 });
    expect(await h.entries.get(eid(1))).toMatchObject({ kind: 'diaper', details: { type: 'wet' } });
  });

  test('D-09.24 a local record whose localSeq is not a safe integer restarts at 1', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, { ...stored({ ...fDiaper(1), details: null }), localSeq: Number.MAX_SAFE_INTEGER });
    await importOk(h, makeFile({ entries: [fDiaper(1)] }));
    expect((await getEntry(h, eid(1)))!.localSeq).toBe(1);
  });
});

describe('D-09.38 a damaged local tombstone stays deleted [D-05]', () => {
  test('D-09.38 a stored entry with the file\'s id, details null and own deleted 1, against a valid live file copy: stored deleted, not in the day list', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored({ ...fSleep(1), details: null, deleted: 1 }, 2));
    const plan = await importOk(h, makeFile({ entries: [fSleep(1)] }));
    expect(plan.outcomes.find((o) => o.id === eid(1))).toMatchObject({ outcome: 'updated', reason: 'local-unreadable' });
    expect(await getEntry(h, eid(1))).toEqual({ ...fSleep(1), deleted: 1, rev: null, dirty: 1, localSeq: 3 });
    expect(await listDay(h, DAY_OF_SLEEP)).toEqual([]);
    expect(await h.entries.get(eid(1))).toBeUndefined();
  });

  test('D-09.38 with `deleted` only on the prototype (not an own property) the result is stored live', async () => {
    // IndexedDB cannot hold a prototype property, so the damaged record is handed to the repository by a stubbed read.
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored({ ...fSleep(1), details: null }, 2));
    const damaged = Object.assign(Object.create({ deleted: 1 }), stored({ ...fSleep(1), details: null }, 2));
    delete (damaged as Rec).deleted;
    const real = h.db.entries.bulkGet.bind(h.db.entries);
    (h.db.entries as unknown as { bulkGet: unknown }).bulkGet = async (keys: string[]) => {
      const got = await real(keys);
      return got.map((r, i) => (keys[i] === eid(1) ? damaged : r));
    };
    await importOk(h, makeFile({ entries: [fSleep(1)] }));
    (h.db.entries as unknown as { bulkGet: unknown }).bulkGet = real;
    expect(await getEntry(h, eid(1))).toEqual({ ...fSleep(1), deleted: 0, rev: null, dirty: 1, localSeq: 3 });
    expect(await listDay(h, DAY_OF_SLEEP)).toHaveLength(1);
  });

  test('D-09.38 a damaged `home` place with own deleted 1: skipped (local-deleted), stored unchanged', async () => {
    const h = await openBackupHarness({ now: NOW });
    const damaged = stored({ ...fHome(), name: '', deleted: 1 }, 2);
    await putPlace(h, damaged);
    const plan = await importOk(h, makeFile({ places: [fHome({ name: 'Casa' })], entries: [fDiaper(1)] }));
    expect(plan.outcomes.find((o) => o.id === 'home')).toMatchObject({ outcome: 'skipped', reason: 'local-deleted' });
    expect(bytes(await rawGet(h.factory, h.name, 'places', 'home'))).toBe(bytes(damaged));
  });
});

describe('D-09 F-04 a phone with two running sleeps can read its own backup (ADR 0078)', () => {
  /** A phone holding two running sleeps it created itself (as after an Undo across two phones), and its JSON backup. */
  async function phoneAndBackup() {
    const h = await openBackupHarness({ now: NOW });
    for (const n of [1, 2]) await putEntry(h, stored(fRunningSleep(n, { createdBy: h.deviceId })));
    const { file } = buildExport(await h.backup.readSnapshot(), { now: NOW, deviceId: h.deviceId, appVersion: '0.0.0-test' });
    return { h, file: file as unknown as Rec };
  }
  const running = async (h: BackupHarness) => (await h.entries.listRunning()).map((e) => e.id).sort();

  test('D-09 F-04 the backup is imported on an empty phone: both sleeps run', async () => {
    const { file } = await phoneAndBackup();
    const other = await openBackupHarness({ now: NOW });
    await importOk(other, file);
    expect(await running(other)).toEqual([eid(1), eid(2)]);
  });

  test('D-09 F-04 the backup is imported on the same phone: nothing new, both sleeps still run', async () => {
    const { h, file } = await phoneAndBackup();
    const before = await rawDump(h.factory, h.name);
    const { res } = await planOf(h, file);
    if (!res.ok) throw new Error(`plan refused: ${res.refusal.reason}`);
    expect(res.plan.summary.nothingToDo).toBe(true);
    expect(await rawDump(h.factory, h.name)).toEqual(before);
    expect(await running(h)).toEqual([eid(1), eid(2)]);
  });
});

describe('D-09.25 running timers are never changed by an import [F-04]', () => {
  test('D-09.25 F-04 a 6th running sleep of one phone, here and in the file together: refused (running-conflict), nothing written', async () => {
    const h = await openBackupHarness({ now: NOW });
    for (const n of [1, 2, 3]) await putEntry(h, stored(fRunningSleep(n)));
    const before = await rawDump(h.factory, h.name);
    const { res } = await planOf(h, makeFile({ entries: [fRunningSleep(4), fRunningSleep(5), fRunningSleep(6), fDiaper(7)] }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.refusal.reason).toBe('running-conflict');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
    expect((await h.entries.listRunning()).map((e) => e.id).sort()).toEqual([eid(1), eid(2), eid(3)]);
  });

  test('D-09.25 a file tombstone for running sleep A is refused (running-conflict); the timer keeps running', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(fRunningSleep(1)));
    const before = await rawDump(h.factory, h.name);
    const { res } = await planOf(h, makeFile({ entries: [tomb(fRunningSleep(1))] }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.refusal.reason).toBe('running-conflict');
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('D-09.25 a file copy of A with another comment is skipped: the timer is untouched and the import goes ahead', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(fRunningSleep(1)));
    const before = bytes(await getEntry(h, eid(1)));
    await importOk(h, makeFile({ entries: [{ ...fRunningSleep(1), comment: 'file' }, fDiaper(2)] }));
    expect(bytes(await getEntry(h, eid(1)))).toBe(before);
    expect((await h.entries.listRunning()).map((e) => e.id)).toEqual([eid(1)]);
    expect(await getEntry(h, eid(2))).toBeDefined();
  });

  test('D-09.25 a running feed in the file while a sleep runs here is imported', async () => {
    const h = await openBackupHarness({ now: NOW });
    await putEntry(h, stored(fRunningSleep(1)));
    const feed = {
      ...fBottle(2),
      kind: 'feed',
      running: 1,
      end: null,
      endZone: null,
      start: NOW - HOUR,
      details: { method: 'breast', segments: [{ side: 'left', start: NOW - HOUR, startZone: NY, end: null, endZone: null }] },
    };
    await importOk(h, makeFile({ entries: [feed] }));
    expect((await h.entries.listRunning()).map((e) => e.id).sort()).toEqual([eid(1), eid(2)]);
  });
});

describe('D-09.36 times too far ahead: nothing is written', () => {
  test('D-09.36 start = now + 1 day + 1 ms is refused (future-time), a raw dump is unchanged; now + 1 day exactly is imported', async () => {
    const h = await openBackupHarness({ now: NOW });
    const before = await rawDump(h.factory, h.name);
    const bad = fDiaper(1, { start: NOW + DAY + 1, createdAt: NOW, updatedAt: NOW });
    const { res } = await planOf(h, makeFile({ entries: [bad, fDiaper(2)] }));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.refusal.reason).toBe('future-time');
      expect(res.refusal.problems).toContainEqual({ table: 'entries', index: 0, kind: 'diaper', field: 'start', code: 'too-far-future' });
    }
    expect(await rawDump(h.factory, h.name)).toEqual(before);

    await importOk(h, makeFile({ entries: [fDiaper(1, { start: NOW + DAY, createdAt: NOW, updatedAt: NOW })] }));
    expect(await getEntry(h, eid(1))).toBeDefined();
  });

  test('D-09.36 the plan uses the injected clock, not the real one: the phone\'s now decides', async () => {
    const h = await openBackupHarness({ now: NOW + 3 * DAY });
    const file = makeFile({ entries: [fDiaper(1, { start: NOW + 2 * DAY, createdAt: NOW, updatedAt: NOW })] });
    expect((await planOf(h, file)).res.ok).toBe(true); // 2 days ahead of NOW is in the past for a phone at NOW + 3 days
  });
});

describe('N-10.2 totals after the merge at the real default limits (stored side)', () => {
  const places = (n: number, from = 1000) => Array.from({ length: n }, (_, i) => fPlace(eid(from + i), `Place ${from + i}`));
  const settings = (n: number) => Array.from({ length: n }, (_, i) => fSetting(`parentName:${eid(1000 + i)}`, `P${i}`));

  test('N-10.2 TOTAL_PLACES_MAX 1,000: Home + 1,000 new places is storage-limit and nothing is written; Home + 999 is imported', async () => {
    const h = await openBackupHarness({ now: NOW });
    const before = await rawDump(h.factory, h.name);
    const refused = await planOf(h, makeFile({ places: places(1000), sharedSettings: [] }));
    expect(refused.res.ok).toBe(false);
    if (!refused.res.ok) expect(refused.res.refusal.reason).toBe('storage-limit');
    expect(await rawDump(h.factory, h.name)).toEqual(before);

    await importOk(h, makeFile({ places: places(999), sharedSettings: [] }));
    expect((await rawDump(h.factory, h.name)).places).toHaveLength(1000);
  });

  test('N-10.2 TOTAL_SETTINGS_MAX 1,000: homeZone + 1,000 new settings is storage-limit; homeZone + 999 is imported', async () => {
    const h = await openBackupHarness({ now: NOW });
    const before = await rawDump(h.factory, h.name);
    const refused = await planOf(h, makeFile({ places: [], sharedSettings: settings(1000) }));
    expect(refused.res.ok).toBe(false);
    if (!refused.res.ok) expect(refused.res.refusal.reason).toBe('storage-limit');
    expect(await rawDump(h.factory, h.name)).toEqual(before);

    await importOk(h, makeFile({ places: [], sharedSettings: settings(999) }));
    expect((await rawDump(h.factory, h.name)).sharedSettings).toHaveLength(1000);
  });

  test('N-10.2 the same places already on the phone do not count twice: re-importing 999 places after importing them is fine', async () => {
    const h = await openBackupHarness({ now: NOW });
    const file = makeFile({ places: places(999), sharedSettings: [] });
    await importOk(h, file);
    const again = await planOf(h, file);
    expect(again.res.ok).toBe(true);
    if (again.res.ok) expect(again.res.plan.summary.nothingToDo).toBe(true);
  });
});

