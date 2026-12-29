// #226 (docs/design/solids.md 17.3 to 17.5): the CSV cell, the JSON round trip, a second import and a faulty list.
// D-09.103, D-09.104. Version 5 is written out as a number: it is the requirement. Synthetic data only.
import { describe, expect, test } from 'vitest';
import { buildCsv } from '../../../src/io/export-csv';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import { byId, openBackupHarness, rawDump, stripLocal } from '../../fixtures/backup-harness';
import type { BackupHarness } from '../../fixtures/backup-harness';
import { CSV_COLUMNS, csvRecords } from '../../fixtures/csv-parse';
import { HOUR, NOW, NY, eid, fHome, fHomeZone, fSolids, makeFile, stored, text, type Rec } from '../../fixtures/export-builders';

const solids = (n: number, mixedWith: unknown, over: Rec = {}) =>
  fSolids(n, { details: { food: 'Banana', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith }, ...over });
const mixedOf = (r: Rec) => (r.details as Rec).mixedWith;

const CELLS: Array<[unknown, string]> = [
  [null, ''],
  ['cereal', 'cereal'],
  ['formula', 'formula'],
  [['formula', 'cereal'], 'formula; cereal'],
  [['formula', 'breast_milk'], 'formula; breast_milk'],
  [['formula', 'breast_milk', 'cereal'], 'formula; breast_milk; cereal'],
  ['nothing', 'nothing'],
  ['other', 'other'],
];

describe('D-09.103 CSV mixed_with', () => {
  test.each(CELLS)('D-09.103 %j gives the cell "%s" and keeps the columns', (mixedWith, cell) => {
    const snap = { entries: [stored(solids(1, mixedWith))], places: [stored(fHome())], sharedSettings: [stored(fHomeZone())] };
    const { header, rows } = csvRecords(buildCsv(snap, { homeZone: NY, now: NOW }).text);
    expect(header).toEqual(CSV_COLUMNS);
    expect(rows.map((r) => r.mixed_with)).toEqual([cell]);
  });
});

async function restore(h: BackupHarness, body: string) {
  const res = checkImportText(body);
  if (!res.ok) throw new Error(`refused: ${JSON.stringify(res.refusal)}`);
  const preview = await h.backup.planImport(res.checked);
  if (!preview.ok) throw new Error(preview.refusal.reason);
  const done = await h.backup.applyImport(res.checked, preview.plan, body.length);
  if (!done.ok) throw new Error(done.refusal.reason);
  return preview.plan;
}
const T = NOW + HOUR;
const create = (h: BackupHarness, mixedWith: unknown, food: string) =>
  h.entries.create({ kind: 'solids', details: { food, liking: 3, reaction: 'none', amount: null, mixedWith }, start: NOW - HOUR } as never);

describe('D-09.104 JSON round trip', () => {
  test('D-09.104 lists and single choices survive export, wipe and import; the same file again changes nothing', async () => {
    const a = await openBackupHarness({ now: T });
    await create(a, ['formula', 'cereal'], 'Rice');
    await create(a, ['formula', 'breast_milk', 'cereal'], 'Oats');
    await create(a, 'cereal', 'Pear');
    const doomed = await create(a, ['breast_milk', 'cereal'], 'Peas');
    await a.entries.softDelete(doomed.entry.id);

    const { file, counts } = buildExport(await a.backup.readSnapshot(), { now: T, deviceId: a.deviceId, appVersion: '0.4.0' });
    expect(file.schemaVersion).toBe(5);
    expect(counts.unreadable).toBe(0);
    const body = JSON.stringify(file);

    const b = await openBackupHarness({ now: T });
    await restore(b, body);
    const restored = [...byId(stripLocal((await rawDump(b.factory, b.name)).entries)).values()];
    expect(restored).toEqual([...byId(stripLocal((await rawDump(a.factory, a.name)).entries)).values()]);
    expect(restored.map(mixedOf)).toEqual(expect.arrayContaining([
      ['formula', 'cereal'], ['formula', 'breast_milk', 'cereal'], 'cereal', ['breast_milk', 'cereal'],
    ]));

    const before = await rawDump(b.factory, b.name);
    const again = await restore(b, body);
    expect(again.summary.nothingToDo).toBe(true);
    expect(again.summary.entries.solids).toMatchObject({ new: 0, updated: 0 });
    expect(await rawDump(b.factory, b.name)).toEqual(before);
    a.db.close();
    b.db.close();
  });

  test("D-09.104 a file whose copy has other choices keeps this phone's entry and adds no duplicate", async () => {
    const h = await openBackupHarness({ now: T });
    await restore(h, text(makeFile({ entries: [solids(1, 'nothing')] })));
    const other = solids(1, ['formula', 'cereal'], { updatedAt: NOW });
    const plan = await restore(h, text(makeFile({ entries: [other] })));
    expect(plan.summary.entries.solids).toMatchObject({ new: 0, updated: 0, skipped: 1 });
    const rows = (await rawDump(h.factory, h.name)).entries;
    expect(rows.map((r) => [r.id, mixedOf(r)])).toEqual([[eid(1), 'nothing']]);
    h.db.close();
  });

  test.each([[['cereal', 'formula']], [['cereal']], [['nothing', 'cereal']]])('D-09.104 control: a file with the faulty list %j is refused whole and nothing is written', async (bad) => {
    const h = await openBackupHarness({ now: T });
    const before = await rawDump(h.factory, h.name);
    const res = checkImportText(text(makeFile({ entries: [solids(1, 'formula'), solids(2, bad)] })));
    expect(res.ok).toBe(false);
    expect(await rawDump(h.factory, h.name)).toEqual(before);
    h.db.close();
  });
});
