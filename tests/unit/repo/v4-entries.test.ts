// #156b, version 4: the entry repository stores, edits, stops and undoes `growth` and `outing` records
// (outings-and-growth.md 2 and 9). Starting an outing from the screen (startOuting) is #157, so a running outing is put
// into the store directly, as an import or a second tab would leave it. Synthetic data only.
//
// Casts through `never` keep the file type-checking before the new kinds exist.
import { describe, expect, test } from 'vitest';
import { summarizeDay } from '../../../src/domain/summary';
import { buildCsv } from '../../../src/io/export-csv';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { ValidationError, ConflictError } from '../../../src/repo/errors';
import { undoFailureText } from '../../../src/ui/view/undo-vm';
import { dayBounds } from '../../../src/time/days';
import { openBackupHarness, rawDump, stripLocal } from '../../fixtures/backup-harness';
import type { BackupHarness } from '../../fixtures/backup-harness';
import { CHI, HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { csvRecords } from '../../fixtures/csv-parse';
import { eid, makeFile, text, type Rec } from '../../fixtures/export-builders';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';
import { fGrowth, fOuting, fRunningOuting, GROWTH } from '../../fixtures/growth-outing';

const raw = async (h: Harness, id: string) => (await h.db.entries.get(id)) as unknown as Rec;
const put = (h: Harness, rec: Rec, localSeq = 1) => h.db.entries.put({ ...rec, dirty: 1, localSeq } as never);
const create = (h: Harness, input: Rec) => h.entries.create(input as never);
const update = (h: Harness, id: string, patch: Rec) => h.entries.update(id, patch as never);
const growth = (h: Harness, details: unknown = GROWTH) => create(h, { kind: 'growth', details });

/** A refusal that is about the values, not about a kind the app does not know. */
async function expectDetailsRefusal(write: Promise<unknown>): Promise<void> {
  const error = await write.then(() => undefined, (e: unknown) => e);
  expect(error).toBeInstanceOf(ValidationError);
  const issues = (error as ValidationError).issues;
  expect(issues.map((i) => i.field)).not.toContain('kind');
  expect(issues.some((i) => i.field.startsWith('details'))).toBe(true);
}

async function restore(h: BackupHarness, file: unknown) {
  const body = text(file);
  const checked = checkImportText(body);
  if (!checked.ok) throw new Error(`refused: ${JSON.stringify(checked.refusal)}`);
  const preview = await h.backup.planImport(checked.checked);
  if (!preview.ok) throw new Error(preview.refusal.reason);
  const done = await h.backup.applyImport(checked.checked, preview.plan, body.length);
  if (!done.ok) throw new Error(done.refusal.reason);
  return preview.plan;
}
const exportOf = async (h: BackupHarness) =>
  buildExport(await h.backup.readSnapshot(), { now: h.clock.t, deviceId: h.deviceId, appVersion: '0.0.0-test' });

describe('F-10.10 create, update and import rebuild a growth entry field by field', () => {
  test('F-10.10 create stores exactly value and unit, and a point in time', async () => {
    const h = await openHarness({ now: NOW });
    const { entry } = await growth(h, { weight: { value: 12.5, unit: 'lb', stray: 1 }, height: null, stray: 1 });
    expect(await raw(h, entry.id)).toStrictEqual({
      id: entry.id, kind: 'growth', schemaVersion: SCHEMA_VERSION, createdBy: h.deviceId, createdAt: NOW, updatedAt: NOW,
      rev: null, deleted: 0, start: NOW, startZone: NY, end: null, endZone: null, running: 0,
      location: { placeId: 'home', name: 'Home' }, comment: '',
      details: { weight: { value: 12.5, unit: 'lb' }, height: null }, dirty: 1, localSeq: 1,
    });
  });

  test('F-10.10 create does not take inherited properties as data', async () => {
    const h = await openHarness({ now: NOW });
    const weight = Object.assign(Object.create({ unit: 'lb' }) as Rec, { value: 12.5 });
    await expectDetailsRefusal(growth(h, { weight, height: null }));
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-10.10 update replaces the details with exactly value and unit', async () => {
    const h = await openHarness({ now: NOW });
    const { entry } = await growth(h);
    await update(h, entry.id, { details: { weight: null, height: { value: 24, unit: 'in', x: 1 }, y: 2 } });
    expect((await raw(h, entry.id)).details).toStrictEqual({ weight: null, height: { value: 24, unit: 'in' } });
    expect((await raw(h, entry.id)).localSeq).toBe(2);
  });

  test('F-10.10 create with a missing weight or height is refused and stores nothing', async () => {
    const h = await openHarness({ now: NOW });
    await expectDetailsRefusal(growth(h, { weight: { value: 12.5, unit: 'lb' } }));
    await expectDetailsRefusal(growth(h, { height: { value: 23.5, unit: 'in' } }));
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-10.1 clearing both values of a stored entry is refused and leaves it as it was', async () => {
    const h = await openHarness({ now: NOW });
    const { entry } = await growth(h);
    const before = await raw(h, entry.id);
    await expectDetailsRefusal(update(h, entry.id, { details: { weight: null, height: null } }));
    expect(await raw(h, entry.id)).toStrictEqual(before);
  });

  test('F-10.10 import stores exactly value and unit, whatever else the file holds', async () => {
    const h = await openBackupHarness({ now: NOW });
    const dirty = fGrowth(1, {
      weight: { value: 12.5, unit: 'lb', ounces: 8, constructor: 1 },
      height: { value: 23.5, unit: 'in', x: 1 },
      head: { value: 40, unit: 'cm' },
    });
    const body = text(makeFile({ entries: [dirty] })).replaceAll('"ounces":8', '"ounces":8,"__proto__":{"polluted":1}');
    await restore(h, JSON.parse(body));
    const stored = await raw(h, eid(1));
    expect(stored.details).toStrictEqual({ weight: { value: 12.5, unit: 'lb' }, height: { value: 23.5, unit: 'in' } });
    expect(({} as { polluted?: number }).polluted).toBeUndefined();
  });

  test('F-10.10 import refuses a file whose growth entry lacks a height key', async () => {
    const result = checkImportText(text(makeFile({ entries: [{ ...fGrowth(1), details: { weight: GROWTH.weight } }] })));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.refusal.problems[0]).toMatchObject({ table: 'entries', kind: 'growth' });
    expect(result.refusal.problems.every((p) => p.field.startsWith('details'))).toBe(true);
  });

  test('F-10.10 export rebuilds a stored growth entry that holds more', async () => {
    const h = await openBackupHarness({ now: NOW });
    await put(h, fGrowth(1, { weight: { value: 12.5, unit: 'lb', x: 1 }, y: 2 }));
    const { file, counts } = await exportOf(h);
    expect(counts.unreadable).toBe(0);
    expect(file.entries).toStrictEqual([fGrowth(1)]);
  });
});

describe('F-10.11 an overflowing value is never stored, imported or exported as readable', () => {
  test.each([
    ['1.7e308 lb', { weight: { value: 1.7e308, unit: 'lb' }, height: null }],
    ['5e307 kg', { weight: { value: 5e307, unit: 'kg' }, height: null }],
    ['1.7e308 in', { weight: null, height: { value: 1.7e308, unit: 'in' } }],
  ])('F-10.11 %s is refused by create, update and import, and nothing is written', async (_label, details) => {
    const h = await openBackupHarness({ now: NOW });
    await expectDetailsRefusal(growth(h, details));
    expect(await h.db.entries.count()).toBe(0);
    const { entry } = await growth(h);
    const before = await raw(h, entry.id);
    await expectDetailsRefusal(update(h, entry.id, { details }));
    expect(await raw(h, entry.id)).toStrictEqual(before);

    const result = checkImportText(text(makeFile({ entries: [fGrowth(1, details)] })));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.refusal.problems[0]).toMatchObject({ kind: 'growth' });
    expect(result.refusal.problems.every((p) => p.field.startsWith('details'))).toBe(true);
  });

  test('F-10.11 a number too large for JSON (1e400, read as Infinity) is refused on import', () => {
    const body = text(makeFile({ entries: [fGrowth(1)] })).replace('"value":12.5', '"value":1e400');
    const result = checkImportText(body);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.refusal.problems[0]).toMatchObject({ kind: 'growth' });
  });

  test('F-10.11 a stored overflowing record goes to "unreadable" in the backup; the others stay readable', async () => {
    const h = await openBackupHarness({ now: NOW });
    await put(h, fGrowth(1));
    await put(h, fGrowth(2, { weight: { value: 1.7e308, unit: 'lb' } }));
    const { file, counts } = await exportOf(h);
    expect(file.entries.map((e) => e.id)).toEqual([eid(1)]);
    expect(counts.unreadable).toBe(1);
    expect((file.unreadable![0]!.record as Rec).id).toBe(eid(2));
  });
});

describe('F-10.5 a stored value outside the form limits is kept and usable', () => {
  const OUT = { weight: { value: 500, unit: 'lb' }, height: { value: 3, unit: 'in' } };

  test('F-10.5 it loads, lists, exports and imports unchanged, and takes a comment edit', async () => {
    const source = await openBackupHarness({ now: NOW });
    await put(source, fGrowth(1, OUT));
    expect(((await source.entries.get(eid(1))) as unknown as Rec).details).toStrictEqual(OUT);
    expect((await source.entries.listByDay('2027-01-15', NY)).map((e) => e.id)).toEqual([eid(1)]);
    const { file, counts } = await exportOf(source);
    expect(counts.unreadable).toBe(0);

    const h = await openBackupHarness({ now: NOW });
    await restore(h, file);
    await update(h, eid(1), { comment: 'checked again' });
    expect(await raw(h, eid(1))).toMatchObject({ comment: 'checked again', details: OUT });
  });
});

describe('F-14.1 the repository stores a past outing', () => {
  test('F-14.1 create stores only the type, with both ends and zones', async () => {
    const h = await openHarness({ now: NOW });
    const { entry } = await create(h, { kind: 'outing', details: { type: 'walk', gps: 1 }, start: NOW - HOUR, end: NOW - 15 * MIN });
    expect(await raw(h, entry.id)).toMatchObject({
      kind: 'outing', start: NOW - HOUR, startZone: NY, end: NOW - 15 * MIN, endZone: NY, running: 0,
    });
    expect((await raw(h, entry.id)).details).toStrictEqual({ type: 'walk' });
  });

  test('F-14.1 create refuses a stopped outing without an end and one over 24 h', async () => {
    const h = await openHarness({ now: NOW });
    const fieldsOf = async (input: Rec) =>
      create(h, input).then(
        () => [],
        (e: unknown) => (e as ValidationError).issues,
      );
    expect(await fieldsOf({ kind: 'outing', details: { type: 'outing' }, start: NOW - HOUR })).toEqual([{ field: 'end', code: 'required' }]);
    expect(await fieldsOf({ kind: 'outing', details: { type: 'outing' }, start: NOW - 25 * HOUR, end: NOW })).toEqual([{ field: 'end', code: 'too-long' }]);
    expect(await h.db.entries.count()).toBe(0);
  });
});

describe('D-10.30 each end of an outing keeps its zone and the length is from UTC', () => {
  async function stopIn(zone: string, start: number, stop: number) {
    const h = await openBackupHarness({ now: stop, zone: NY });
    await put(h, fRunningOuting(1, 'walk', { start }));
    h.zone.current = zone;
    await h.entries.stopTimer(eid(1));
    return h;
  }
  const minutes = async (h: BackupHarness) => {
    const { text: csv } = buildCsv(await h.backup.readSnapshot(), { homeZone: NY, now: h.clock.t });
    return csvRecords(csv).rows[0]!.duration_min;
  };

  test.each([
    // 1:00 PM EST in New York, stopped 2 h later, at 2:00 PM CST in Chicago.
    ['travel: start in New York, stop in Chicago', CHI, Date.UTC(2027, 0, 15, 18, 0), Date.UTC(2027, 0, 15, 20, 0)],
    // Spring forward 14 March 2027: 1:30 AM EST (06:30Z) to 3:30 AM EDT (07:30Z) is one hour.
    ['the spring-forward night', NY, Date.UTC(2027, 2, 14, 6, 30), Date.UTC(2027, 2, 14, 7, 30)],
    // Fall back 7 November 2027: 0:30 AM EDT (04:30Z) to 1:30 AM EST (06:30Z) is two hours.
    ['the fall-back night', NY, Date.UTC(2027, 10, 7, 4, 30), Date.UTC(2027, 10, 7, 6, 30)],
  ])('D-10.30 %s', async (_label, stopZone, start, stop) => {
    const h = await stopIn(stopZone, start, stop);
    expect(await raw(h, eid(1))).toMatchObject({ start, startZone: NY, end: stop, endZone: stopZone, running: 0 });
    expect(await minutes(h)).toBe(String((stop - start) / MIN));
  });
});

describe('N-09.30 Undo for an outing and a growth entry', () => {
  test('N-09.30 Undo of Stop makes the outing run again', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, fRunningOuting(1));
    const stopped = await h.entries.stopTimer(eid(1));
    await h.entries.undoLast(stopped.undo);
    expect(await raw(h, eid(1))).toMatchObject({ running: 1, end: null, endZone: null, deleted: 0 });
  });

  test('N-09.30 Undo of a type change and of a delete', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, fOuting(1, 'walk'));
    const changed = await update(h, eid(1), { details: { type: 'outing' } });
    await h.entries.undoLast(changed.undo);
    expect((await raw(h, eid(1))).details).toStrictEqual({ type: 'walk' });
    const gone = await h.entries.softDelete(eid(1));
    expect(await raw(h, eid(1))).toMatchObject({ deleted: 1 });
    await h.entries.undoLast(gone.undo);
    expect(await raw(h, eid(1))).toMatchObject({ deleted: 0, details: { type: 'walk' } });
  });

  test('N-09.30 Undo of a new growth entry and of a new past outing deletes it, keeping the record', async () => {
    const h = await openHarness({ now: NOW });
    for (const input of [{ kind: 'growth', details: GROWTH }, { kind: 'outing', details: { type: 'walk' }, start: NOW - HOUR, end: NOW }]) {
      const made = await create(h, input);
      await h.entries.undoLast(made.undo);
      expect(await raw(h, made.entry.id)).toMatchObject({ deleted: 1, details: input.details });
    }
  });
});

describe('F-14.9 an Undo refused because another outing is running', () => {
  test('F-14.5 F-14.9 the stopped outing stays stopped and the text names the outing timer', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, fRunningOuting(1));
    const stopped = await h.entries.stopTimer(eid(1));
    await put(h, fRunningOuting(2)); // started on the other tab meanwhile
    const error = await h.entries.undoLast(stopped.undo).then(() => undefined, (e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).reason).toBe('timer-running');
    expect(undoFailureText(error)).toBe('Another outing timer is running, so Undo was not applied.');
    expect(await raw(h, eid(1))).toMatchObject({ running: 0 });
  });
});

describe('F-22 S-13 catch-up and the daily totals are not extended to the new kinds', () => {
  test.each([
    { kind: 'growth', details: GROWTH, start: NOW - HOUR },
    { kind: 'outing', details: { type: 'walk' }, start: NOW - HOUR, end: NOW },
  ])('F-22 control: a catch-up batch refuses the kind $kind', async (row) => {
    const h = await openHarness({ now: NOW });
    const error = await h.entries.createBatch([row as never], { expectedZone: NY }).then(() => undefined, (e: unknown) => e);
    expect((error as ValidationError).issues).toContainEqual({ field: 'batch[0].kind', code: 'not-in-batch' });
    expect(await h.db.entries.count()).toBe(0);
  });

  test('S-13 control: growth and outing entries count as no sleep, feed or diaper', () => {
    const day = dayBounds('2027-01-15', NY);
    const totals = summarizeDay([fGrowth(1), fOuting(2), fRunningOuting(3)] as never, day, NOW, 'us');
    // Time outside is the one total they add to (#158): the stopped outing's 45 min and the running one's 30 min.
    expect(totals).toEqual({ ...summarizeDay([], day, NOW, 'us'), outsideMs: 75 * MIN });
  });
});

describe('D-09.62 the stored records of a restored version 4 backup', () => {
  test('D-09.62 what the repository wrote comes back the same on another phone', async () => {
    const source = await openBackupHarness({ now: NOW });
    await growth(source);
    await create(source, { kind: 'outing', details: { type: 'outing' }, start: NOW - HOUR, end: NOW });
    const { file, counts } = await exportOf(source);
    expect(counts.unreadable).toBe(0);
    expect(file.schemaVersion).toBe(4);

    const h = await openBackupHarness({ now: NOW });
    await restore(h, file);
    const stored = stripLocal((await rawDump(h.factory, h.name)).entries);
    expect(stored).toStrictEqual(stripLocal((await rawDump(source.factory, source.name)).entries));
  });
});

// As latestCare (history.ts): equal start times are broken by createdAt, then by id.
test('F-10.7 of two readings at the same time, the one created later is the last, then the larger id', async () => {
  const h = await openHarness({ now: NOW });
  const at = (createdAt: number) => ({ start: NOW - HOUR, createdAt, updatedAt: createdAt });
  await put(h, fGrowth(1, {}, at(NOW - MIN)), 1);
  await put(h, fGrowth(2, {}, at(NOW - 2 * MIN)), 2); // the larger id, created earlier
  expect((await h.entries.latestGrowth('weight', NOW))?.id).toBe(eid(1));
  await put(h, fGrowth(3, {}, at(NOW - MIN)), 3);
  expect((await h.entries.latestGrowth('weight', NOW))?.id).toBe(eid(3));
});
