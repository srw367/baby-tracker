// #12 (docs/design/export-import.md 5.1, 5.7, 11): src/repo/backup.ts, createBackupRepository(db, deps) with
// readSnapshot, planImport, applyImport, getLastExportAt, setLastExportAt. Fake IndexedDB, injected now/estimate.
// Cases D-09.1 (snapshot), D-09.2 (round trip), D-09.3 (stored side), D-09.4 (database untouched by a refusal),
// D-09.10 (dry run writes nothing; apply writes the plan; re-check), D-09.15 (lastExportAt), D-09.28 (written fields).
// All data synthetic. `rawDump` reads the four tables with the raw IndexedDB API.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import {
  CHI,
  DAY,
  DEVICE_ID,
  NOW,
  NY,
  PLACE_ID,
  eid,
  fBottle,
  fDiaper,
  fHome,
  fHomeZone,
  fPlace,
  fSetting,
  fSleep,
  makeFile,
  stored,
  text,
  tomb,
  type Rec,
} from '../../fixtures/export-builders';
import { openBackupHarness, rawDump, rawPut, stripLocal } from '../../fixtures/backup-harness';
import type { BackupHarness } from '../../fixtures/backup-harness';

const byKey = (rows: Rec[]) => [...rows].sort((a, b) => String((a.id ?? a.key) as string).localeCompare(String((b.id ?? b.key) as string)));
const ck = (r: Rec) => r.id ?? r.key;
function checkedOf(file: Rec) {
  const res = checkImportText(text(file), { limits: 'none' });
  if (!res.ok) throw new Error(`fixture refused: ${res.refusal.reason} ${JSON.stringify(res.refusal.problems)}`);
  return res.checked;
}
async function plan(h: BackupHarness, file: Rec) {
  const checked = checkedOf(file);
  const res = await h.backup.planImport(checked);
  if (!res.ok) throw new Error(`plan refused: ${res.refusal.reason} ${JSON.stringify(res.refusal.problems)}`);
  return { checked, plan: res.plan, size: text(file).length };
}
async function importFile(h: BackupHarness, file: Rec) {
  const p = await plan(h, file);
  return h.backup.applyImport(p.checked, p.plan, p.size);
}

describe('D-09.1 readSnapshot gives the raw stored records, in one read', () => {
  test('D-09.1 it returns every entry (live, tombstone, running), place (removed too) and setting, with dirty and localSeq', async () => {
    const h = await openBackupHarness();
    for (const e of [fDiaper(1), tomb(fSleep(2)), { ...fSleep(3), running: 1, end: null, endZone: null }]) await rawPut(h.factory, h.name, 'entries', stored(e, 4));
    await rawPut(h.factory, h.name, 'places', stored(fPlace(PLACE_ID, 'Park', { deleted: 1 })));
    await rawPut(h.factory, h.name, 'sharedSettings', stored(fSetting('tempLocation', null)));
    const s = await h.backup.readSnapshot();
    expect(s.entries).toHaveLength(3);
    expect((s.entries as Rec[]).every((e) => e.dirty === 1 && e.localSeq === 4)).toBe(true);
    expect((s.entries as Rec[]).filter((e) => e.deleted === 1)).toHaveLength(1);
    expect(s.places).toHaveLength(2); // Home (seeded) and the removed Park
    expect((s.places as Rec[]).find((p) => p.id === PLACE_ID)!.deleted).toBe(1);
    expect(s.sharedSettings).toHaveLength(2); // homeZone (seeded) and tempLocation
  });

  test('D-09.1 it also returns a damaged record as it is (the export decides what is readable) and writes nothing', async () => {
    const h = await openBackupHarness();
    await rawPut(h.factory, h.name, 'entries', stored({ ...fDiaper(1), details: null }));
    const before = await rawDump(h.factory, h.name);
    const s = await h.backup.readSnapshot();
    expect((s.entries[0] as Rec).details).toBeNull();
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });

  test('D-09.1 an export built from the snapshot has the envelope and no deviceMeta (units, persisted, ratingSkipped, lastExportAt)', async () => {
    const h = await openBackupHarness();
    await h.settings.setUnits('metric');
    await h.settings.markRatingSkipped(eid(9));
    await h.backup.setLastExportAt(NOW - DAY);
    const { file } = buildExport(await h.backup.readSnapshot(), { now: NOW, deviceId: h.deviceId, appVersion: '0.4.0' });
    const json = JSON.stringify(file);
    for (const k of ['"units"', '"persisted"', '"ratingSkipped"', '"lastExportAt"']) expect(json, k).not.toContain(k);
    expect(file.exportedBy).toBe(h.deviceId);
  });
});

describe('D-09.2 export, wipe (a new database), import: the data is identical', () => {
  test('D-09.2 entries of every kind (one deleted, one running sleep), a renamed Home, home zone Chicago, a temporary default and a parent name deep-equal the originals', async () => {
    // The harness database seeds Home with the REAL clock (openDb), so the fake clock is never earlier than the real one:
    // otherwise a seeded record would look "too far in the future" to the plan once the real date passes 17 Jan 2027.
    const T = Math.max(NOW, Date.now());
    const a = await openBackupHarness({ now: T, zone: NY });
    const past = (kind: 'diaper' | 'sleep', details: unknown, start: number, end?: number) => ({ kind, details, start, ...(end !== undefined ? { end } : {}) }) as never;
    await a.entries.create(past('diaper', { type: 'both' }, NOW - 10 * 60_000));
    await a.entries.create(past('sleep', { type: 'nap', rating: 4, settleMinutes: 12 }, Date.UTC(2027, 0, 16, 0, 0), Date.UTC(2027, 0, 16, 2, 0)));
    await a.entries.create({ kind: 'feed', details: { method: 'bottle', milk: 'breast_milk', amount: { value: 120, unit: 'ml' } }, start: NOW - 3_600_000 } as never);
    await a.entries.create({
      kind: 'feed',
      details: { method: 'breast', segments: [{ side: 'left', start: NOW - 7_200_000, end: NOW - 6_600_000 }, { side: 'right', start: NOW - 6_500_000, end: NOW - 5_900_000 }] },
    } as never);
    const doomed = await a.entries.create(past('diaper', { type: 'wet' }, NOW - 20 * 60_000));
    await a.entries.softDelete(doomed.entry.id);
    a.zone.current = CHI; // the phone travelled; this timer's zone is Chicago
    await a.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    await a.settings.setHomeZone(CHI);
    await a.settings.renamePlace('home', 'Casa');
    const park = await a.settings.addPlace('Park');
    await a.settings.setTempLocation({ placeId: park.id, name: 'Park' });
    await a.settings.setParentName(a.deviceId, 'Mom');
    const original = await rawDump(a.factory, a.name);

    const { file } = buildExport(await a.backup.readSnapshot(), { now: T, deviceId: a.deviceId, appVersion: '0.4.0' });
    const body = JSON.stringify(file);

    const b = await openBackupHarness({ now: T }); // a wiped phone: openDb has seeded Home and New York
    const checked = checkImportText(body);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const planned = await b.backup.planImport(checked.checked);
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    const done = await b.backup.applyImport(checked.checked, planned.plan, body.length);
    expect(done.ok).toBe(true);

    const restored = await rawDump(b.factory, b.name);
    expect(byKey(stripLocal(restored.entries))).toEqual(byKey(stripLocal(original.entries)));
    expect(byKey(stripLocal(restored.places))).toEqual(byKey(stripLocal(original.places)));
    expect(byKey(stripLocal(restored.sharedSettings))).toEqual(byKey(stripLocal(original.sharedSettings)));
    expect(restored.entries).toHaveLength(6);
    expect(await b.settings.getHomeZone()).toBe(CHI);
    expect((await b.settings.listPlaces()).map((p) => p.name).sort()).toEqual(['Casa', 'Park']);
    expect((await b.entries.listRunning()).map((e) => e.kind)).toEqual(['sleep']);
  });

  test('D-09.2 the frozen tests/fixtures/exports/v1-sample.json imports onto a fresh phone and the data equals the file', async () => {
    const body = readFileSync(join(__dirname, '..', '..', 'fixtures', 'exports', 'v1-sample.json'), 'utf8');
    const file = JSON.parse(body) as Record<string, Rec[]>;
    const h = await openBackupHarness({ now: NOW });
    const checked = checkImportText(body);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const planned = await h.backup.planImport(checked.checked);
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect((await h.backup.applyImport(checked.checked, planned.plan, body.length)).ok).toBe(true);
    const dump = await rawDump(h.factory, h.name);
    // Version 1 records retain their data with the current schema version on import.
    const current = (rs: Rec[]) => rs.map((r) => ({ ...r, schemaVersion: SCHEMA_VERSION }));
    expect(byKey(stripLocal(dump.entries))).toEqual(byKey(current(file.entries!)));
    expect(byKey(stripLocal(dump.places))).toEqual(byKey(current(file.places!)));
    expect(byKey(stripLocal(dump.sharedSettings))).toEqual(byKey(current(file.sharedSettings!)));
    expect(dump.entries).toHaveLength(7);
    expect(await h.settings.getHomeZone()).toBe(CHI);
  });

  test('D-09.2 the backup gate: a fresh export of this phone checks as "everything is already here" (all unchanged)', async () => {
    const T0 = Math.max(NOW, Date.now()); // see the note in the round-trip test: seeded records carry the real clock
    const a = await openBackupHarness({ now: T0 });
    await a.entries.create({ kind: 'diaper', details: { type: 'wet' } } as never);
    await a.settings.setHomeZone(CHI);
    const { file } = buildExport(await a.backup.readSnapshot(), { now: T0, deviceId: a.deviceId, appVersion: '0.4.0' });
    const p = await plan(a, file as unknown as Rec);
    expect(p.plan.summary.nothingToDo).toBe(true);
    expect(p.plan.summary.changesExisting).toBe(false);
    expect(p.plan.summary.file.fromThisPhone).toBe(true);
    expect(p.plan.outcomes.every((o) => o.outcome === 'unchanged')).toBe(true);
  });
});

describe('D-09.4 a refused file leaves the database as it was', () => {
  test('D-09.4 a file with one invalid record is refused by the check; no CheckedFile exists; a raw dump is unchanged', async () => {
    const h = await openBackupHarness();
    const before = await rawDump(h.factory, h.name);
    const res = checkImportText(text(makeFile({ entries: [fDiaper(1), { ...fDiaper(2), details: { type: 'sideways' } }] })));
    expect(res.ok).toBe(false);
    expect(await rawDump(h.factory, h.name)).toEqual(before);
  });
});

describe('D-09.10 the dry run writes nothing; apply writes exactly the plan', () => {
  // The mixed fixture of merge.test.ts (hand-calculated there), now against a real database.
  const L = [fDiaper(1), fSleep(2), fBottle(3, { comment: 'phone' })];
  const mixed = (deviceId: string) =>
    makeFile({
      exportedBy: deviceId,
      unreadable: [{ table: 'entries', record: { a: 1 } }, { table: 'places', record: 5 }],
      entries: [fDiaper(1), tomb(fSleep(2)), fBottle(3, { comment: 'file' }), fDiaper(4), fSleep(5), tomb(fBottle(6))],
      places: [fHome({ name: 'Casa' }), fPlace(PLACE_ID, 'Park')],
      sharedSettings: [fHomeZone(CHI), fSetting('tempLocation', { placeId: PLACE_ID, name: 'Park' }), fSetting(`parentName:${DEVICE_ID}`, 'Mom')],
    });
  async function setup() {
    const h = await openBackupHarness({ now: NOW });
    for (const e of L) await rawPut(h.factory, h.name, 'entries', stored(e, 1));
    return h;
  }

  test('D-09.10 a raw dump of all four tables before and after check + planImport is deep-equal', async () => {
    const h = await setup();
    const before = await rawDump(h.factory, h.name);
    const checked = checkedOf(mixed(h.deviceId));
    const res = await h.backup.planImport(checked);
    expect(res.ok).toBe(true);
    expect(await rawDump(h.factory, h.name)).toEqual(before);
    expect(h.estimateCalls).toBe(0); // the dry run does not even look at storage
  });

  test('D-09.10 the summary read from the real tables is right (counts, newDeleted, willDelete, settingChanges, keptLocal, unreadable, fromThisPhone)', async () => {
    const h = await setup();
    const { plan: p } = await plan(h, mixed(h.deviceId));
    const s = p.summary;
    expect(s.entries.diaper).toEqual({ new: 1, updated: 0, unchanged: 1, skipped: 0 });
    expect(s.entries.sleep).toEqual({ new: 1, updated: 1, unchanged: 0, skipped: 0 });
    expect(s.entries.feed).toEqual({ new: 1, updated: 0, unchanged: 0, skipped: 1 });
    expect(s.places).toEqual({ new: 1, updated: 1, unchanged: 0, skipped: 0 });
    expect(s.settings).toEqual({ new: 2, updated: 1, unchanged: 0, skipped: 0 });
    expect(s.newDeleted).toBe(1);
    expect(s.willDelete).toEqual({ entries: { diaper: 0, sleep: 1, feed: 0, solids: 0 }, places: 0, total: 1 });
    expect(s.keptLocal).toBe(1);
    expect(s.unreadableInFile).toBe(2);
    expect(s.changesExisting).toBe(true);
    expect(s.file.fromThisPhone).toBe(true);
    expect(s.settingChanges).toHaveLength(4);
  });

  test('D-09.10 applyImport writes exactly the planned outcomes and nothing else', async () => {
    const h = await setup();
    const before = await rawDump(h.factory, h.name);
    const file = mixed(h.deviceId);
    const p = await plan(h, file);
    const res = await h.backup.applyImport(p.checked, p.plan, p.size);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.summary).toEqual(p.plan.summary);
    const after = await rawDump(h.factory, h.name);

    const was = (id: string) => before.entries.find((e) => e.id === id)!;
    const now = (id: string) => after.entries.find((e) => e.id === id)!;
    // unchanged and skipped: byte-equal, including updatedAt, dirty and localSeq
    expect(JSON.stringify(now(eid(1)))).toBe(JSON.stringify(was(eid(1))));
    expect(JSON.stringify(now(eid(3)))).toBe(JSON.stringify(was(eid(3))));
    expect(now(eid(3)).comment).toBe('phone');
    // updated: deleted as in the file, with this phone's values (design 6 row 5, #202); rev null, dirty 1, localSeq + 1
    expect(now(eid(2))).toEqual({ ...fSleep(2), deleted: 1, rev: null, dirty: 1, localSeq: 2 });
    // new: as in the file (a tombstone stays a tombstone), rev null, dirty 1, localSeq 1
    expect(now(eid(4))).toEqual({ ...fDiaper(4), rev: null, dirty: 1, localSeq: 1 });
    expect(now(eid(5))).toEqual({ ...fSleep(5), rev: null, dirty: 1, localSeq: 1 });
    expect(now(eid(6))).toEqual({ ...tomb(fBottle(6)), rev: null, dirty: 1, localSeq: 1 });
    expect(after.entries).toHaveLength(6);
    // places: Home takes the seed update (localSeq 1 -> 2); Park is new
    expect(after.places.find((r) => r.id === 'home')).toEqual({ ...fHome({ name: 'Casa' }), rev: null, dirty: 1, localSeq: 2 });
    expect(after.places.find((r) => r.id === PLACE_ID)).toEqual({ ...fPlace(PLACE_ID, 'Park'), rev: null, dirty: 1, localSeq: 1 });
    // settings
    expect(after.sharedSettings.find((r) => r.key === 'homeZone')).toEqual({ ...fHomeZone(CHI), rev: null, dirty: 1, localSeq: 2 });
    expect(after.sharedSettings.map((r) => r.key).sort()).toEqual(['homeZone', `parentName:${DEVICE_ID}`, 'tempLocation']);
    // the tombstoned sleep is out of the day list
    expect(await h.entries.get(eid(2))).toBeUndefined();
    expect(await h.entries.get(eid(2), { includeDeleted: true })).toBeDefined();
  });

  test('D-09.10 importing the same file again: nothing is new or updated, nothingToDo is true', async () => {
    const h = await setup();
    const file = mixed(h.deviceId);
    expect((await importFile(h, file)).ok).toBe(true);
    const again = await plan(h, file);
    expect(again.plan.outcomes.some((o) => o.outcome === 'new' || o.outcome === 'updated')).toBe(false);
    expect(again.plan.outcomes.filter((o) => o.outcome === 'skipped')).toHaveLength(1); // the bottle that differs
    expect(again.plan.summary.nothingToDo).toBe(true);
    expect(again.plan.summary.changesExisting).toBe(false);
  });
});

describe('D-09.3 existing ids (stored side): identical stays byte-equal, a differing copy is kept', () => {
  test('D-09.3 an identical record and a record whose comment differs (even with a far later updatedAt) stay byte-equal after an import', async () => {
    const h = await openBackupHarness({ now: NOW });
    const same = stored(fDiaper(1), 7);
    const differs = stored(fDiaper(2, { comment: 'on this phone' }), 3);
    await rawPut(h.factory, h.name, 'entries', same);
    await rawPut(h.factory, h.name, 'entries', differs);
    const before = await rawDump(h.factory, h.name);
    const file = makeFile({
      places: [],
      sharedSettings: [],
      entries: [fDiaper(1), fDiaper(2, { comment: 'from the file', updatedAt: NOW + 3_600_000 }), fDiaper(3)],
    });
    const res = await importFile(h, file);
    expect(res.ok).toBe(true);
    const after = await rawDump(h.factory, h.name);
    for (const id of [eid(1), eid(2)]) {
      expect(JSON.stringify(after.entries.find((e) => e.id === id))).toBe(JSON.stringify(before.entries.find((e) => e.id === id)));
    }
    expect(after.entries).toHaveLength(3); // only the third was added
  });
});

describe('D-09.15 lastExportAt is device-local state in deviceMeta', () => {
  test('D-09.15 it is null before any export, stored by setLastExportAt, read back, and survives a restart', async () => {
    const h = await openBackupHarness();
    expect(await h.backup.getLastExportAt()).toBeNull();
    await h.backup.setLastExportAt(NOW);
    expect(await h.backup.getLastExportAt()).toBe(NOW);
    await h.backup.setLastExportAt(NOW + 60_000);
    expect(await h.backup.getLastExportAt()).toBe(NOW + 60_000);
    const reopened = await openBackupHarness({ factory: h.factory, name: h.name });
    expect(await reopened.backup.getLastExportAt()).toBe(NOW + 60_000);
  });

  test('D-09.15 it is stored as a deviceMeta row with no dirty or localSeq (never synced), and is not in an export', async () => {
    const h = await openBackupHarness();
    await h.backup.setLastExportAt(NOW);
    const dump = await rawDump(h.factory, h.name);
    expect(dump.deviceMeta.find((r) => r.key === 'lastExportAt')).toEqual({ key: 'lastExportAt', value: NOW });
    const { file } = buildExport(await h.backup.readSnapshot(), { now: NOW, deviceId: h.deviceId, appVersion: '0.4.0' });
    expect(JSON.stringify(file)).not.toContain('lastExportAt');
  });

  test('D-09.15 writing it does not touch entries, places or settings', async () => {
    const h = await openBackupHarness();
    const before = await rawDump(h.factory, h.name);
    await h.backup.setLastExportAt(NOW);
    const after = await rawDump(h.factory, h.name);
    expect(after.entries).toEqual(before.entries);
    expect(after.places).toEqual(before.places);
    expect(after.sharedSettings).toEqual(before.sharedSettings);
    expect(await h.entries.countPending()).toBe(2); // only the two seeds (Home, homeZone) are dirty
  });
});

describe('D-09.28 written fields', () => {
  test('D-09.28 inserts have rev null, dirty 1, localSeq 1 and the file\'s createdBy, createdAt and updatedAt; countPending rises by the records written', async () => {
    const h = await openBackupHarness({ now: NOW });
    const pendingBefore = await h.entries.countPending();
    const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const file = makeFile({
      places: [fPlace(PLACE_ID, 'Park', { createdBy: other, createdAt: NOW - 5 * DAY, updatedAt: NOW - 4 * DAY, rev: 9 })],
      sharedSettings: [fSetting('tempLocation', { placeId: PLACE_ID, name: 'Park' }, { rev: 3 })],
      entries: [
        fDiaper(1, { createdBy: other, createdAt: NOW - 3 * DAY, updatedAt: NOW - 2 * DAY, rev: 7 }),
        fSleep(2),
        fBottle(3),
        tomb(fDiaper(4)),
      ],
    });
    expect((await importFile(h, file)).ok).toBe(true);
    const dump = await rawDump(h.factory, h.name);
    const e1 = dump.entries.find((e) => e.id === eid(1))!;
    expect(e1).toMatchObject({ rev: null, dirty: 1, localSeq: 1, createdBy: other, createdAt: NOW - 3 * DAY, updatedAt: NOW - 2 * DAY });
    for (const rec of [...dump.entries, dump.places.find((p) => p.id === PLACE_ID)!, dump.sharedSettings.find((s) => s.key === 'tempLocation')!]) {
      expect(rec.rev, String(ck(rec))).toBeNull();
      expect(rec.dirty).toBe(1);
      expect(rec.localSeq).toBe(1);
    }
    expect(dump.places.find((p) => p.id === PLACE_ID)).toMatchObject({ createdBy: other, createdAt: NOW - 5 * DAY, updatedAt: NOW - 4 * DAY });
    expect(await h.entries.countPending()).toBe(pendingBefore + 6); // 4 entries + 1 place + 1 setting
  });

  test('D-09.28 deviceMeta (deviceId, units, persisted, ratingSkipped, lastExportAt) is unchanged by an import', async () => {
    const h = await openBackupHarness({ now: NOW });
    // A row an older build left behind: opening the app no longer writes it (#75), an import still leaves it alone.
    await h.db.deviceMeta.put({ key: 'persisted', value: true });
    await h.settings.setUnits('metric');
    await h.settings.markRatingSkipped(eid(9));
    await h.backup.setLastExportAt(NOW - DAY);
    const before = (await rawDump(h.factory, h.name)).deviceMeta;
    expect(before.map((r) => r.key).sort()).toEqual(['deviceId', 'lastExportAt', 'persisted', 'ratingSkipped', 'units']);
    expect((await importFile(h, makeFile({ entries: [fDiaper(1)], places: [fHome({ name: 'Casa' })], sharedSettings: [fHomeZone(CHI)] }))).ok).toBe(true);
    expect((await rawDump(h.factory, h.name)).deviceMeta).toEqual(before);
  });

  test('D-09.28 records written by an import pass the repository\'s own validation: the stored copy is readable again', async () => {
    const h = await openBackupHarness({ now: NOW });
    await importFile(h, makeFile({ entries: [fSleep(1), fDiaper(2)] }));
    const fresh = await openBackupHarness({ factory: h.factory, name: h.name });
    expect(await fresh.entries.get(eid(1))).toMatchObject({ kind: 'sleep', schemaVersion: SCHEMA_VERSION });
  });
});
