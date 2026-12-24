// The frozen v3 fixtures (tests/fixtures/schema/v3.ts and exports/v3-sample.json), made before version 4
// (outings-and-growth.md 2.1 condition 9). When a later schema version ships, these must still pass with that version's
// code: a migration from v3 must keep every field. Only N-07.47 names the current schema, and it also pins the frozen
// files themselves by hash. Synthetic data only.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Dexie from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { ENTRY_KINDS } from '../../../src/domain/types';
import type { Entry } from '../../../src/domain/types';
import { validateEntry, validatePlace, validateSharedSetting } from '../../../src/domain/validate';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import { openBackupHarness, rawDump, stripLocal } from '../../fixtures/backup-harness';
import type { Dump } from '../../fixtures/backup-harness';
import { openHarness } from '../../fixtures/harness';
import tempCleared from '../../fixtures/exports/v3-temp-cleared.json';
import tempTyped from '../../fixtures/exports/v3-temp-typed.json';
import {
  V3_CONFIRMED_DOSE_IDS, V3_DEVICE_ID, V3_STORES, V3_VERSION, createV3Database, v3Sample,
} from '../../fixtures/schema/v3';

const IMPORT = { now: 0, mode: 'import' } as const;
const AFTER = v3Sample.exportedAt + 60_000;
const entries = v3Sample.entries as unknown as Entry[];
const atCurrentVersion = <T extends object>(record: T) => ({ ...record, schemaVersion: SCHEMA_VERSION });
const byKey = (rows: object[]) => [...rows].sort((a, b) => {
  const key = (r: object) => String((r as { id?: string; key?: string }).id ?? (r as { key?: string }).key);
  return key(a) < key(b) ? -1 : 1;
});
const schemaOf = (db: Dexie) => Object.fromEntries(db.tables.map((t) =>
  [t.name, [t.schema.primKey.src, ...t.schema.indexes.map((i) => i.src)]]));
const detail = (e: Entry, key: string): unknown => (e.details as unknown as Record<string, unknown>)[key];
const id = (n: number, phone = 3) => `0000000${phone}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NY = 'America/New_York';
const CHICAGO = 'America/Chicago';
const OTHER_PHONE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

/**
 * Values written out here, so that an edit of the sample is noticed: the other tests take their expected values from it.
 * `get` reads one record by id from wherever the sample went.
 */
async function expectLiterals(get: (id: string) => Promise<Entry | undefined> | Entry | undefined): Promise<void> {
  const at = async (n: number, phone?: number) => (await get(id(n, phone)))!;
  expect((await at(26)).details).toEqual({
    medicineName: 'Sample drops 100 mg/5 mL', medicineProductId: id(25), dose: { value: 1.375, unit: 'ml' }, temperatureEntryId: id(19),
  });
  expect(detail(await at(29), 'dose')).toEqual({ value: 1.5, unit: 'ml' });
  expect(detail(await at(3, 4), 'dose')).toEqual({ value: 2.5, unit: 'ml' });
  expect((await at(3, 4)).createdBy).toBe(OTHER_PHONE);
  expect((await at(19)).details).toEqual({ reading: { value: 100.4, unit: 'f' }, method: 'rectal' });
  expect(detail(await at(20), 'reading')).toEqual({ value: 37.0625, unit: 'c' });
  expect(await at(24)).toMatchObject({ kind: 'temperature', deleted: 1 });
  expect(detail(await at(27), 'temperatureEntryId')).toBe(id(24));
  // zones that differ: a nap, and a breast feed with a side that crosses
  expect(await at(16)).toMatchObject({ startZone: NY, endZone: CHICAGO, start: 1799611200000, end: 1799613900000 });
  expect(await at(10)).toMatchObject({ startZone: NY, endZone: CHICAGO });
  expect(detail(await at(10), 'segments')).toEqual([
    { side: 'right', start: 1799602800000, startZone: NY, end: 1799603400000, endZone: CHICAGO },
    { side: 'left', start: 1799603400000, startZone: CHICAGO, end: 1799603880000, endZone: CHICAGO },
  ]);
  expect((await at(6)).startZone).toBe('+05:45');
  expect(await at(33)).toMatchObject({ kind: 'feed', running: 1, deleted: 0, end: null, endZone: null });
  expect(detail(await at(33), 'segments')).toEqual([
    { side: 'left', start: 1799685000000, startZone: NY, end: 1799685600000, endZone: NY },
    { side: 'right', start: 1799685600000, startZone: NY, end: null, endZone: null },
  ]);
  expect(await at(31)).toMatchObject({ kind: 'sleep', running: 1, deleted: 1, end: null });
  expect((await at(14)).details).toMatchObject({ reaction: 'l', mixedWith: 'other' });
  expect((await at(17)).details).toEqual({ type: 'nap', rating: 2, settleMinutes: 0 });
  expect((await at(5)).comment).toBe('M\u00fcde, caf\u00e9\nzweite Zeile \u00b7 \u5348\u7761');
}

// SHA-256 of each frozen version 3 file, with CRLF read as LF so that a Windows checkout gives the same hash. A change here
// means a frozen file was edited: restore the file, don't update the hash (data-model-and-storage.md 7.4.5 rule 6).
const FROZEN = [
  ['schema/v3.ts', '0159c1389100336724175a515b276241012a45f34d1bd33ff9502acff17fb2ff'],
  ['exports/v3-sample.json', '5f5cfc5328804f626b8ccb9b50084c97b6ddf6c9be700f6ab37c4207f88b2c35'],
  ['exports/v3-temp-cleared.json', '26ffb9784031dfd45688f974757438ce94e6d3f333d2f4f182837ffd63eef535'],
  ['exports/v3-temp-typed.json', '0dc5916d84db05f0c443b43e378ca9520e6b6bfd1b5fe1e4694775ac315f9486'],
] as const;

describe('N-07.47 the frozen version 3 files are unchanged', () => {
  test.each(FROZEN)('N-07.47 control: %s has its frozen hash', (path, hash) => {
    const text = readFileSync(join(__dirname, '..', '..', 'fixtures', path), 'utf8').replace(/\r\n/g, '\n');
    expect(createHash('sha256').update(text).digest('hex')).toBe(hash);
  });
});

describe('N-07.47 version 4 keeps the tables of the frozen v3 snapshot', () => {
  test('N-07.47 the version is 4, and tables, keys and indexes are those of the snapshot', async () => {
    const h = await openHarness();
    const snapshot = new Dexie('v3-snapshot', { indexedDB: new IDBFactory() as unknown as globalThis.IDBFactory, IDBKeyRange });
    snapshot.version(V3_VERSION).stores(V3_STORES);
    await snapshot.open();
    expect(SCHEMA_VERSION).toBe(4);
    expect(schemaOf(h.db)).toEqual(schemaOf(snapshot));
    snapshot.close();
    h.db.close();
  });
});

describe('N-07.48 the current app opens a stored v3 database unchanged', () => {
  test('N-07.48 every raw record and local-only field is as it was, the dose history flag included', async () => {
    const factory = new IDBFactory();
    const name = 'v3-fixture';
    await createV3Database(factory, name);
    const before = await rawDump(factory, name);

    const h = await openHarness({ factory, name, now: AFTER });
    h.db.close();
    const after = await rawDump(factory, name);

    for (const table of ['entries', 'places', 'sharedSettings'] as const) {
      const expected = before[table].map(atCurrentVersion);
      expect(after[table]).toEqual(expected);
      expect(JSON.stringify(after[table])).toBe(JSON.stringify(expected));
    }
    expect(after.deviceMeta).toEqual(before.deviceMeta);
    expect(after.entries.filter((e) => e.doseHistoryConfirmed === 1).map((e) => e.id)).toEqual(V3_CONFIRMED_DOSE_IDS);
    expect(after.deviceMeta).toContainEqual({ key: 'persisted', value: false });
  });

  test('N-07.48 the repository reads it: every entry, the running timers, the confirmed doses, and an export equal to the sample', async () => {
    const factory = new IDBFactory();
    const name = 'v3-fixture-read';
    await createV3Database(factory, name);
    const h = await openBackupHarness({ factory, name, now: AFTER });

    expect(h.deviceId).toBe(V3_DEVICE_ID);
    for (const e of entries) expect(await h.entries.get(e.id, { includeDeleted: true }), e.id).toEqual(atCurrentVersion(e));
    await expectLiterals((entryId) => h.entries.get(entryId, { includeDeleted: true }));
    expect((await h.entries.listRunning()).map((e) => e.id).sort()).toEqual([id(32), id(33)]);
    for (const dose of V3_CONFIRMED_DOSE_IDS) expect((await h.entries.getCare('medicine', dose))?.doseHistoryConfirmed).toBe(1);
    expect((await h.entries.getCare('medicine', id(3, 4)))?.doseHistoryConfirmed).toBeUndefined();
    expect((await h.entries.listProducts()).map((p) => p.label)).toEqual(['Sample drops 100 mg/5 mL', 'Sample syrup 50 mg/mL']);
    expect(await h.settings.getTempLocation()).toEqual({ placeId: '00000003-0000-4000-8000-000000000001', name: 'Sample park' });
    const { file, counts } = buildExport(await h.backup.readSnapshot(), {
      now: v3Sample.exportedAt, deviceId: h.deviceId, appVersion: v3Sample.appVersion,
    });
    expect(counts.unreadable).toBe(0);
    expect(file).toEqual({
      ...v3Sample,
      schemaVersion: SCHEMA_VERSION,
      entries: entries.map(atCurrentVersion),
      places: v3Sample.places.map(atCurrentVersion),
      sharedSettings: v3Sample.sharedSettings.map(atCurrentVersion),
    });
    h.db.close();
  });
});

describe('D-09.63 the frozen v3 export is what it claims to be', () => {
  test('D-09.63 every entry kind, linked medicines, tombstones, running timers, places and settings', () => {
    expect(v3Sample.schemaVersion).toBe(3);
    expect(new Set(entries.map((e) => e.kind))).toEqual(new Set(['diaper', 'feed', 'sleep', 'solids', 'medicine', 'temperature']));
    for (const kind of new Set(entries.map((e) => e.kind))) expect(ENTRY_KINDS).toContain(kind);
    const linked = entries.filter((e) => e.kind === 'medicine' && detail(e, 'temperatureEntryId') !== null);
    const readings = linked.map((m) => entries.find((e) => e.id === detail(m, 'temperatureEntryId'))!);
    expect(readings.map((r) => [r.kind, r.deleted])).toEqual([['temperature', 0], ['temperature', 1]]);
    expect(entries.filter((e) => e.deleted === 1).map((e) => [e.kind, e.running]))
      .toEqual([['temperature', 0], ['diaper', 0], ['sleep', 1]]);
    expect(entries.filter((e) => e.deleted === 0 && e.running === 1).map((e) => e.kind)).toEqual(['sleep', 'feed']);
    expect(new Set(entries.map((e) => e.createdBy))).toEqual(new Set([V3_DEVICE_ID, OTHER_PHONE]));
    expect(v3Sample.places.map((p) => p.deleted)).toEqual([0, 0, 1]);
    expect(new Set(v3Sample.sharedSettings.map((s) => s.key.split(':')[0])))
      .toEqual(new Set(['homeZone', 'medicineProduct', 'parentName', 'tempLocation']));
    for (const file of [v3Sample, tempCleared, tempTyped]) {
      expect(JSON.stringify(file)).not.toMatch(/"(doseHistoryConfirmed|dirty|localSeq|unreadable)":/);
      for (const r of [...file.entries, ...file.places, ...file.sharedSettings]) {
        expect((r as { schemaVersion: number }).schemaVersion).toBe(3);
      }
    }
  });

  test('D-09.63 the sample holds the values written out in this test', async () => {
    await expectLiterals((entryId) => entries.find((e) => e.id === entryId));
  });

  test('D-09.63 every record passes validation with the current version stamp', () => {
    for (const e of entries) expect(validateEntry(atCurrentVersion(e), IMPORT), e.id).toEqual([]);
    for (const p of v3Sample.places) expect(validatePlace(atCurrentVersion(p) as never, IMPORT)).toEqual([]);
    for (const s of v3Sample.sharedSettings) expect(validateSharedSetting(atCurrentVersion(s) as never, IMPORT)).toEqual([]);
  });
});

describe('D-09.64 the frozen v3 export imports with nothing lost or refused', () => {
  test('D-09.64 the check accepts every record unchanged', () => {
    const res = checkImportText(JSON.stringify(v3Sample));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.checked.entries).toEqual(entries.map(atCurrentVersion));
    expect(res.checked.places).toEqual(v3Sample.places.map(atCurrentVersion));
    expect(res.checked.sharedSettings).toEqual(v3Sample.sharedSettings.map(atCurrentVersion));
    expect(res.checked.unreadableInFile).toBe(0);
  });

  test('D-09.64 on a new phone every record is stored as in the file', async () => {
    const h = await openBackupHarness({ now: AFTER });
    const text = JSON.stringify(v3Sample);
    const res = checkImportText(text);
    if (!res.ok) throw new Error('refused');
    const preview = await h.backup.planImport(res.checked);
    if (!preview.ok) throw new Error(preview.refusal.reason);
    expect(await h.backup.applyImport(res.checked, preview.plan, text.length)).toMatchObject({ ok: true });
    const stored: Dump = await rawDump(h.factory, h.name);
    for (const table of ['entries', 'places', 'sharedSettings'] as const) {
      // The history flag is local to the phone that saved the dose: a restore does not bring it (ADR 0033).
      expect(byKey(stripLocal(stored[table]))).toEqual(byKey(v3Sample[table].map(atCurrentVersion)));
    }
    expect(stored.entries.filter((e) => 'doseHistoryConfirmed' in e)).toEqual([]);
    h.db.close();
  });
});

describe('N-07.48 / D-09.64 a cleared and a typed temporary location', () => {
  const cases = [
    ['cleared', tempCleared, null],
    ['typed', tempTyped, { placeId: null, name: 'Typed sample spot' }],
  ] as const;

  test.each(cases)('N-07.48 a stored v3 database with a %s temporary location opens unchanged', async (label, file, value) => {
    const factory = new IDBFactory();
    const name = `v3-temp-${label}`;
    await createV3Database(factory, name, file);
    const before = await rawDump(factory, name);
    const h = await openHarness({ factory, name, now: file.exportedAt });
    expect(await h.settings.getTempLocation()).toEqual(value);
    h.db.close();
    const after = await rawDump(factory, name);
    expect(after.sharedSettings).toEqual(before.sharedSettings.map(atCurrentVersion));
    expect(after.sharedSettings.find((s) => s.key === 'tempLocation')?.value).toEqual(value);
  });

  test.each(cases)('D-09.64 a %s temporary location imports onto a new phone', async (_label, file, value) => {
    const h = await openBackupHarness({ now: file.exportedAt + 60_000 });
    const text = JSON.stringify(file);
    const res = checkImportText(text);
    if (!res.ok) throw new Error('refused');
    const preview = await h.backup.planImport(res.checked);
    if (!preview.ok) throw new Error(preview.refusal.reason);
    expect(await h.backup.applyImport(res.checked, preview.plan, text.length)).toMatchObject({ ok: true });
    const stored = await rawDump(h.factory, h.name);
    expect(stripLocal(stored.sharedSettings).find((s) => s.key === 'tempLocation'))
      .toEqual(atCurrentVersion(file.sharedSettings.find((s) => s.key === 'tempLocation')!));
    expect(await h.settings.getTempLocation()).toEqual(value);
    h.db.close();
  });
});
