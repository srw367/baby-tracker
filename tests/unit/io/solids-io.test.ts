// #33 solids in export and import, following the MERGED #12 design (docs/design/export-import.md 3.2, 5.2, 5.4), not solids.md 8
// where they differ: CSV neutralises with a leading apostrophe (csvCell), columns 28 to 31 already exist, the CSV holds live
// entries only. Cases D-09.6, D-09.7, D-09.8, and "a v1 file imports into the v2 app". Synthetic data only.
import { SCHEMA_VERSION } from '../../../src/domain/schema-version';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildExport } from '../../../src/io/export-json';
import { buildCsv } from '../../../src/io/export-csv';
import { checkImportText } from '../../../src/io/import-check';
import { byId, openBackupHarness, rawDump, stripLocal } from '../../fixtures/backup-harness';
import { csvRecords } from '../../fixtures/csv-parse';
import {
  EXPORTED_AT, NOW, NY, DEVICE_ID, eid, fDiaper, fHome, fHomeZone, fSolids, makeFile, stored, text, tomb, type Rec,
} from '../../fixtures/export-builders';

const snap = (entries: Rec[]) => ({ entries: entries.map((e) => stored(e)), places: [stored(fHome())], sharedSettings: [stored(fHomeZone())] });
const details = (over: Rec) => ({ food: 'Banana', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: 'formula', ...over });
const solidsRec = (n: number, d: Rec) => fSolids(n, { details: d });
const check = (entries: Rec[]) => checkImportText(text(makeFile({ entries })));

describe('D-09.6 JSON export and import of solids', () => {
  test('D-09.6 the export holds solids entries with details exactly as stored, tombstone included', () => {
    const rec = fSolids(1);
    const gone = tomb(solidsRec(2, details({ food: 'Pear', amount: { value: 1.5, unit: 'oz' } })));
    const { file } = buildExport(snap([rec, gone]), { now: EXPORTED_AT, deviceId: DEVICE_ID, appVersion: '0.4.0' });
    expect(file.schemaVersion).toBe(SCHEMA_VERSION);
    expect(file.entries).toHaveLength(2);
    const out = file.entries as unknown as Rec[];
    expect(out.find((e) => e.id === eid(1))!.details).toEqual(rec.details);
    expect(out.find((e) => e.id === eid(2))).toMatchObject({ deleted: 1, details: { food: 'Pear', amount: { value: 1.5, unit: 'oz' } } });
    expect(file).not.toHaveProperty('unreadable');
  });

  test('D-09.6 export, wipe (a new database), import: solids of both amount types and a tombstone deep-equal the originals', async () => {
    const T = Math.max(NOW, Date.now());
    const a = await openBackupHarness({ now: T, zone: NY });
    const mk = (food: string, amount: unknown) => ({ kind: 'solids', details: { food, liking: 5, reaction: 's', amount, mixedWith: 'breast_milk' }, start: NOW - 3_600_000 }) as never;
    await a.entries.create(mk('Banana', { value: 3, unit: 'scale' }));
    await a.entries.create(mk('Pear', { value: 1.5, unit: 'oz' }));
    const doomed = await a.entries.create(mk('Peas', { value: 30, unit: 'ml' }));
    await a.entries.softDelete(doomed.entry.id);
    const original = await rawDump(a.factory, a.name);

    const { file } = buildExport(await a.backup.readSnapshot(), { now: T, deviceId: a.deviceId, appVersion: '0.4.0' });
    const body = JSON.stringify(file);
    const b = await openBackupHarness({ now: T });
    const checked = checkImportText(body);
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const planned = await b.backup.planImport(checked.checked);
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect((await b.backup.applyImport(checked.checked, planned.plan, body.length)).ok).toBe(true);
    const restored = await rawDump(b.factory, b.name);
    expect([...byId(stripLocal(restored.entries)).values()]).toEqual([...byId(stripLocal(original.entries)).values()]);
    expect(restored.entries).toHaveLength(3);
  });

  test('D-09.6 a v1 file (the frozen sample) imports into the current app: every record has the current schema version', () => {
    const body = readFileSync(join(__dirname, '..', '..', 'fixtures', 'exports', 'v1-sample.json'), 'utf8');
    const res = checkImportText(body);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    for (const r of [...res.checked.entries, ...res.checked.places, ...res.checked.sharedSettings]) expect(r.schemaVersion).toBe(SCHEMA_VERSION);
  });

  test('D-09.6 unknown keys inside solids details and amount are dropped on import (decision 32), not refused', () => {
    const res = check([solidsRec(1, details({ extra: 'x', amount: { value: 3, unit: 'scale', oz: 2 } }))]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.checked.entries[0]!.details).toEqual(details({}));
  });
});

describe('D-09.7 a damaged solids record aborts the whole import', () => {
  test.each([
    ['an un-normalised food name', details({ food: ' Banana' })],
    ['reaction "x"', details({ reaction: 'x' })],
    ['a scale value 2.5', details({ amount: { value: 2.5, unit: 'scale' } })],
    ['a volume of 0', details({ amount: { value: 0, unit: 'oz' } })],
    ['no reaction (not filled with none)', (({ reaction: _r, ...rest }) => rest)(details({}))],
  ])('D-09.7 %s: refused as bad-records, nothing imported, even next to a good record', (_l, d) => {
    const res = check([fDiaper(1), solidsRec(2, d as Rec)]);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.refusal.reason).toBe('bad-records');
    expect(res.refusal.problems.some((p) => p.kind === 'solids')).toBe(true);
  });
});

describe('D-09.8 CSV rows for solids (columns 28 to 31 and amount_*)', () => {
  const csv = (entries: Rec[]) => csvRecords(buildCsv(snap(entries), { homeZone: NY, now: EXPORTED_AT }).text).rows;

  test('D-09.8 a solids row fills food, liking, reaction, amount_value, amount_unit, mixed_with with stored codes; subtype and bottle columns empty', () => {
    const [row] = csv([solidsRec(1, details({ reaction: 'm', amount: { value: 1.5, unit: 'oz' }, mixedWith: 'breast_milk' }))]);
    expect(row).toMatchObject({
      kind: 'solids', subtype: '', running: 'false', food: 'Banana', liking: '4', reaction: 'm',
      amount_value: '1.5', amount_unit: 'oz', mixed_with: 'breast_milk', milk: '', end_utc: '', duration_min: '',
    });
  });
  test('D-09.8 a scale amount gives amount_unit scale; null liking, amount and mixedWith give empty cells', () => {
    const [a, b] = csv([fSolids(1), solidsRec(2, details({ liking: null, amount: null, mixedWith: null }))]);
    expect(a).toMatchObject({ amount_value: '3', amount_unit: 'scale' });
    expect(b).toMatchObject({ liking: '', amount_value: '', amount_unit: '', mixed_with: '', reaction: 'none' });
  });
  test('D-09.8 a food, a location name and a comment starting with = + - or @ get a leading apostrophe (#12 csvCell rule)', () => {
    const rows = csv([
      fSolids(1, { details: details({ food: '=SUM(1)' }), location: { placeId: null, name: '+Park' }, comment: '=note' }),
      fSolids(2, { details: details({ food: '@x' }), comment: '-1' }),
    ]);
    expect(rows[0]).toMatchObject({ food: "'=SUM(1)", location_name: "'+Park", comment: "'=note" });
    expect(rows[1]).toMatchObject({ food: "'@x", comment: "'-1" });
  });
  test('D-09.8 a food with a double quote is escaped by doubling', () => {
    const out = buildCsv(snap([solidsRec(1, details({ food: 'Say "hi"' }))]), { homeZone: NY, now: EXPORTED_AT }).text;
    expect(out).toContain('"Say ""hi"""');
    expect(csvRecords(out).rows[0]!.food).toBe('Say "hi"');
  });
  test('D-09.8 a deleted solids entry is left out of the CSV (live entries only)', () => {
    expect(csv([tomb(fSolids(1))])).toHaveLength(0);
  });
});
