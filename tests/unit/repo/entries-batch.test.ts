// #87 part B / F-22 catch-up: EntryRepository.createBatch and newBatchIds, and the batch Undo
// (docs/design/catch-up.md 6.1, 7, 10.2; ADR 0044). Cases F-22.20 to F-22.30, F-22.54 to F-22.56, F-22.60.
// Fake IndexedDB through the shared harness. Times (hand-calculated): NOW = 2027-01-16T03:00Z = 10:00 PM EST Fri 15 Jan.
// Signatures these tests pin down (the sw-engineer implements exactly these):
//   createBatch(inputs, { expectedZone, ids? }): Promise<{ entries: Entry[]; undo: UndoToken }>
//   newBatchIds(n): string[]            (mints with deps.uuid(); synchronous)
//   UndoToken gains optional `batch?: readonly Uuid[]`; undoLast(token) undoes a batch all or nothing.
//   ConflictError reason 'zone-changed' is new; ValidationError issues use field `batch[i].<field>` / `batch` (code `count`, `ids`).
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/domain/schema-version';
import { buildExport } from '../../../src/io/export-json';
import { checkImportText } from '../../../src/io/import-check';
import type { Entry } from '../../../src/domain/types';
import type { NewEntryInput, UndoToken } from '../../../src/repo/entries';
import { ConflictError, ValidationError } from '../../../src/repo/errors';
import { openBackupHarness, rawGet, rawPut } from '../../fixtures/backup-harness';
import { CHI, HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { UUID_V4, openHarness } from '../../fixtures/harness';
import type { Harness, UuidSource } from '../../fixtures/harness';

type BatchResult = { entries: Entry[]; undo: UndoToken & { batch?: readonly string[] } };
type BatchOpts = { expectedZone: string; ids?: readonly string[] };
type Batcher = {
  createBatch(inputs: readonly NewEntryInput[], opts: BatchOpts): Promise<BatchResult>;
  newBatchIds(n: number): string[];
  undoLast(token: UndoToken): Promise<{ entry: Entry } | null>;
  forgetUndo(): void;
};
const repo = (h: Harness): Batcher => h.entries as unknown as Batcher;
const batch = (h: Harness, inputs: readonly NewEntryInput[], over: Partial<BatchOpts> = {}) => repo(h).createBatch(inputs, { expectedZone: h.zone.current, ...over });
const undo = (h: Harness, t: UndoToken) => repo(h).undoLast(t);

const diaperIn = (over: Partial<NewEntryInput> = {}): NewEntryInput => ({ kind: 'diaper', details: { type: 'wet' }, start: NOW - 60 * MIN, ...over });
const bottleIn = (over: Partial<NewEntryInput> = {}): NewEntryInput => ({
  kind: 'feed',
  details: { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } },
  start: NOW - 50 * MIN,
  ...over,
});
const sleepIn = (over: Partial<NewEntryInput> = {}): NewEntryInput => ({
  kind: 'sleep',
  details: { type: 'night', rating: 4, settleMinutes: null },
  start: NOW - 4 * HOUR,
  end: NOW - 3 * HOUR,
  ...over,
});
const breastIn = (): NewEntryInput => ({
  kind: 'feed',
  details: {
    method: 'breast',
    segments: [
      { side: 'left', start: NOW - 2 * HOUR, end: NOW - 2 * HOUR + 12 * MIN },
      { side: 'right', start: NOW - 2 * HOUR + 15 * MIN, end: NOW - 2 * HOUR + 25 * MIN },
    ],
  },
});
const four = () => [diaperIn(), bottleIn(), sleepIn(), breastIn()];

const rawEntries = (h: Harness) => h.db.entries.toArray();
const reasonOf = async (p: Promise<unknown>): Promise<unknown> => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ConflictError);
    return (e as ConflictError & { reason?: string }).reason;
  }
  return 'did-not-throw';
};
const issuesOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ValidationError);
    return (e as ValidationError).issues;
  }
  throw new Error('did not throw');
};
const cycling = (ids: string[]): UuidSource => {
  let i = 0;
  const issued: string[] = [];
  return { issued, next: () => (issued.push(ids[i % ids.length]!), ids[i++ % ids.length]!) };
};

describe('F-22.20 createBatch stores every entry as an ordinary create', () => {
  test('F-22.20 a diaper, a bottle, a sleep and a two-side breast feed give 4 records with the full sync-ready shape', async () => {
    const h = await openHarness({ now: NOW, zone: NY });
    const r = await batch(h, four());
    expect(r.entries).toHaveLength(4);
    const rows = await rawEntries(h);
    expect(rows).toHaveLength(4);
    for (const e of rows) {
      expect(e.id).toMatch(UUID_V4);
      expect(e).toMatchObject({ createdBy: h.deviceId, rev: null, deleted: 0, running: 0, dirty: 1, localSeq: 1, schemaVersion: SCHEMA_VERSION, startZone: NY, createdAt: NOW, updatedAt: NOW });
    }
    expect(r.entries.map((e) => e.kind)).toEqual(['diaper', 'feed', 'sleep', 'feed']);
    const sleep = rows.find((e) => e.kind === 'sleep')!;
    expect(sleep).toMatchObject({ endZone: NY, start: NOW - 4 * HOUR, end: NOW - 3 * HOUR });
    const breast = rows.find((e) => e.kind === 'feed' && (e.details as { method: string }).method === 'breast')!;
    const segs = (breast.details as { segments: Array<{ startZone: string; endZone: string }> }).segments;
    expect(segs).toHaveLength(2);
    for (const s of segs) expect(s).toMatchObject({ startZone: NY, endZone: NY });
    expect(breast.start).toBe(NOW - 2 * HOUR); // mirrored from the segments (design 2.4.1 rule 6)
    expect(breast.end).toBe(NOW - 2 * HOUR + 25 * MIN);
    h.db.close();
  });

  test('F-22.20 the zones come from deps.zone() at the write: a phone in Chicago stores Chicago', async () => {
    const h = await openHarness({ now: NOW, zone: CHI });
    await batch(h, [diaperIn()]);
    expect((await rawEntries(h))[0]).toMatchObject({ startZone: CHI });
    h.db.close();
  });

  test('F-22.65 breast segment zones are the batch zone; a caller-supplied zone is ignored (design 6.1 rule 1)', async () => {
    const h = await openHarness({ now: NOW, zone: NY });
    const input = breastIn();
    const segs = (input.details as { segments: Array<Record<string, unknown>> }).segments;
    for (const sg of segs) {
      sg.startZone = CHI;
      sg.endZone = 'Asia/Tokyo';
    }
    await batch(h, [input]);
    const rec = (await rawEntries(h))[0]!;
    const saved = (rec.details as { segments: Array<{ startZone: string; endZone: string }> }).segments;
    expect(saved.map((x) => [x.startZone, x.endZone])).toEqual([[NY, NY], [NY, NY]]);
    expect(rec.startZone).toBe(NY);
    h.db.close();
  });

  test('F-22.66 createBatch runs prepareDetails/cleanDetails like create: stored details are identical for the same diaper, bottle, sleep and breast inputs', async () => {
    const viaCreate = await openHarness({ now: NOW });
    const viaBatch = await openHarness({ now: NOW });
    const created = [];
    for (const input of four()) created.push(await viaCreate.entries.create(input));
    const r = await batch(viaBatch, four());
    expect(r.entries.map((e) => e.details)).toEqual(created.map((c) => c.entry.details));
    const stored = (h: Harness) => rawEntries(h).then((rows) => rows.sort((a, b) => a.kind.localeCompare(b.kind) || a.start - b.start).map((x) => x.details));
    expect(await stored(viaBatch)).toEqual(await stored(viaCreate));
    viaCreate.db.close();
    viaBatch.db.close();
  });

  test('F-22.20 ids passed in opts.ids are the stored ids, in order; newBatchIds mints UUIDv4 ids with deps.uuid()', async () => {
    const h = await openHarness({ now: NOW });
    const ids = repo(h).newBatchIds(3);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(id).toMatch(UUID_V4);
    expect(h.uuids.issued).toEqual(ids);
    const r = await batch(h, [diaperIn(), bottleIn(), sleepIn()], { ids });
    expect(r.entries.map((e) => e.id)).toEqual(ids);
    h.db.close();
  });
});

describe('F-22.21 location default (F-16, F-19)', () => {
  test('F-22.21 no temporary default: Home on every record', async () => {
    const h = await openHarness({ now: NOW });
    await batch(h, four());
    for (const e of await rawEntries(h)) expect(e.location).toEqual({ placeId: 'home', name: 'Home' });
    h.db.close();
  });
  test('F-22.21 a temporary default place: that place on every record', async () => {
    const h = await openHarness({ now: NOW });
    const park = await h.settings.addPlace('Park');
    await h.settings.setTempLocation({ placeId: park.id, name: 'Park' });
    await batch(h, four());
    const rows = await rawEntries(h);
    expect(rows).toHaveLength(4);
    for (const e of rows) expect(e.location).toEqual({ placeId: park.id, name: 'Park' });
    h.db.close();
  });
});

describe('F-22.22 all or nothing: validation', () => {
  test('F-22.22 input 2 invalid: ValidationError with a batch[2] field, table unchanged, undo slot unchanged', async () => {
    const h = await openHarness({ now: NOW });
    const first = await h.entries.create({ kind: 'diaper', details: { type: 'dirty' }, start: NOW - 3 * HOUR });
    const before = await rawEntries(h);
    const bad = bottleIn({ details: { method: 'bottle', milk: 'formula', amount: { value: 33, unit: 'oz' } } });
    const issues = await issuesOf(batch(h, [diaperIn(), diaperIn({ start: NOW - 30 * MIN }), bad, sleepIn()]));
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((i) => i.field.startsWith('batch[2]'))).toBe(true);
    expect(await rawEntries(h)).toEqual(before);
    const undone = await undo(h, first.undo); // the earlier write's Undo is still the slot
    expect(undone).not.toBeNull();
    h.db.close();
  });

  test('F-22.22 issues of several inputs are all reported, each with its own index', async () => {
    const h = await openHarness({ now: NOW });
    const issues = await issuesOf(batch(h, [diaperIn({ details: { type: 'bad' } as never }), diaperIn(), sleepIn({ details: { type: 'x', rating: null, settleMinutes: null } as never })]));
    const idx = new Set(issues.map((i) => /^batch\[(\d+)\]/.exec(i.field)?.[1]));
    expect(idx).toEqual(new Set(['0', '2']));
    expect(await h.db.entries.count()).toBe(0);
    h.db.close();
  });
});

describe('F-22.23 all or nothing: a write failure', () => {
  test('F-22.23 deps.uuid returns an existing id for the 3rd entry: the add throws, table unchanged, slot unchanged', async () => {
    const EXISTING = '12345678-1234-4234-8234-123456789abc';
    const A = '00000000-0000-4000-8000-0000000000a1';
    const B = '00000000-0000-4000-8000-0000000000b2';
    const C = '00000000-0000-4000-8000-0000000000c3';
    const h = await openHarness({ now: NOW, uuids: cycling([EXISTING, A, B, EXISTING, C]) });
    const first = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: NOW - 5 * HOUR }); // takes EXISTING
    expect(first.entry.id).toBe(EXISTING);
    const before = await rawEntries(h);
    await expect(batch(h, [diaperIn(), bottleIn(), sleepIn(), diaperIn({ start: NOW - 20 * MIN })])).rejects.toBeDefined();
    const after = await rawEntries(h);
    expect(after).toHaveLength(1);
    expect(after).toEqual(before);
    expect(await undo(h, first.undo)).not.toBeNull(); // the slot still names the earlier create
    h.db.close();
  });
});

describe('F-22.24 refusals', () => {
  test('F-22.24 an empty list and 51 inputs are refused with batch/count and nothing is stored', async () => {
    const h = await openHarness({ now: NOW });
    for (const n of [0, 51]) {
      const inputs = Array.from({ length: n }, (_, i) => diaperIn({ start: NOW - (i + 1) * 5 * MIN }));
      const issues = await issuesOf(batch(h, inputs));
      expect(issues).toContainEqual({ field: 'batch', code: 'count' });
    }
    expect(await h.db.entries.count()).toBe(0);
    h.db.close();
  });
  test('F-22.24 exactly 50 inputs are accepted (BATCH_MAX)', async () => {
    const h = await openHarness({ now: NOW });
    const inputs = Array.from({ length: 50 }, (_, i) => diaperIn({ start: NOW - (i + 1) * 5 * MIN }));
    await batch(h, inputs);
    expect(await h.db.entries.count()).toBe(50);
    h.db.close();
  });
  test('F-22.24 medicine, temperature and solids are refused with not-in-batch', async () => {
    const h = await openHarness({ now: NOW });
    const med: NewEntryInput = { kind: 'medicine', details: { medicineName: 'Syn', medicineProductId: null, dose: { value: 1, unit: 'ml' }, temperatureEntryId: null }, start: NOW - 10 * MIN };
    const temp: NewEntryInput = { kind: 'temperature', details: { reading: { value: 99, unit: 'f' }, method: null }, start: NOW - 10 * MIN };
    const solids: NewEntryInput = { kind: 'solids', details: { food: 'Pear' }, start: NOW - 10 * MIN };
    for (const input of [med, temp, solids]) {
      const issues = await issuesOf(batch(h, [diaperIn(), input]));
      expect(issues).toContainEqual({ field: 'batch[1].kind', code: 'not-in-batch' });
    }
    expect(await h.db.entries.count()).toBe(0);
    h.db.close();
  });
  test('F-22.24 a sleep without end and a breast segment without end are refused with end/required', async () => {
    const h = await openHarness({ now: NOW });
    const noEnd = await issuesOf(batch(h, [sleepIn({ end: null })]));
    expect(noEnd).toContainEqual({ field: 'batch[0].end', code: 'required' });
    const openSeg: NewEntryInput = { kind: 'feed', details: { method: 'breast', segments: [{ side: 'left', start: NOW - HOUR, end: null }] } };
    const open = await issuesOf(batch(h, [diaperIn(), openSeg]));
    expect(open.some((i) => i.field.startsWith('batch[1]') && i.code === 'required')).toBe(true);
    expect(await h.db.entries.count()).toBe(0);
    h.db.close();
  });
});

describe('F-22.25 one Undo soft-deletes the whole batch', () => {
  test('F-22.25 every entry gets deleted 1, dirty 1, localSeq 2, rev kept, nothing removed; a second Undo returns null', async () => {
    const h = await openHarness({ now: NOW });
    const r = await batch(h, four());
    for (const e of await rawEntries(h)) await rawPut(h.factory, h.name, 'entries', { ...e, rev: 9 }); // pretend synced
    h.clock.advance(MIN);
    const done = await undo(h, r.undo);
    expect(done).not.toBeNull();
    const rows = await rawEntries(h);
    expect(rows).toHaveLength(4);
    for (const e of rows) expect(e).toMatchObject({ deleted: 1, dirty: 1, localSeq: 2, rev: 9, updatedAt: NOW + MIN });
    expect(await undo(h, r.undo)).toBeNull();
    h.db.close();
  });
});

describe('F-22.26 / F-22.27 / F-22.28 Undo refusals', () => {
  test('F-22.26 a newer write after the batch: Undo is undo-stale and nothing is deleted', async () => {
    const h = await openHarness({ now: NOW });
    const r = await batch(h, four());
    await h.entries.create({ kind: 'diaper', details: { type: 'both' }, start: NOW - MIN });
    expect(await reasonOf(undo(h, r.undo))).toBe('undo-stale');
    expect((await rawEntries(h)).filter((e) => e.deleted === 1)).toHaveLength(0);
    h.db.close();
  });

  test('F-22.27 one batch entry changed underneath: undo-changed, none deleted, slot emptied; the next Undo is null', async () => {
    const h = await openHarness({ now: NOW });
    const r = await batch(h, four());
    const victim = r.entries[2]!.id;
    const rec = (await rawGet(h.factory, h.name, 'entries', victim))!;
    await rawPut(h.factory, h.name, 'entries', { ...rec, localSeq: 2 });
    expect(await reasonOf(undo(h, r.undo))).toBe('undo-changed');
    expect((await rawEntries(h)).filter((e) => e.deleted === 1)).toHaveLength(0);
    expect(await undo(h, r.undo)).toBeNull();
    h.db.close();
  });

  test('F-22.27 a missing batch record is undo-changed too, and after forgetUndo() Undo is null', async () => {
    const h = await openHarness({ now: NOW });
    const r = await batch(h, four());
    await h.db.entries.delete(r.entries[0]!.id);
    expect(await reasonOf(undo(h, r.undo))).toBe('undo-changed');
    const r2 = await batch(h, [diaperIn({ start: NOW - 7 * MIN })]);
    repo(h).forgetUndo();
    expect(await undo(h, r2.undo)).toBeNull();
    expect((await rawEntries(h)).filter((e) => e.deleted === 1)).toHaveLength(0);
    h.db.close();
  });

  test('F-22.28 update(batch[0], patch, { joinUndo: batchToken }) gets its own token; the batch Undo is then undo-stale', async () => {
    const h = await openHarness({ now: NOW });
    const r = await batch(h, four());
    const w = await h.entries.update(r.entries[0]!.id, { comment: 'x' }, { joinUndo: r.undo });
    expect((w.undo as { batch?: unknown }).batch).toBeUndefined();
    expect(w.undo).not.toBe(r.undo);
    expect(w.undo.before?.id).toBe(r.entries[0]!.id);
    expect(await reasonOf(undo(h, r.undo))).toBe('undo-stale');
    expect((await rawEntries(h)).filter((e) => e.deleted === 1)).toHaveLength(0);
    h.db.close();
  });
});

describe('F-22.29 no schema change (N-07, D-09)', () => {
  test('F-22.29 SCHEMA_VERSION is still 3; a batch record has exactly the keys of a plain create; the JSON export of a batch imports cleanly', async () => {
    expect(SCHEMA_VERSION).toBe(3);
    const h = await openBackupHarness({ now: NOW, zone: NY });
    const plain = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: NOW - 2 * HOUR });
    const plainKeys = Object.keys((await h.db.entries.get(plain.entry.id))!).sort();
    await batch(h, [diaperIn()]);
    const batchRow = (await rawEntries(h)).find((e) => e.id !== plain.entry.id)!;
    expect(Object.keys(batchRow).sort()).toEqual(plainKeys);
    await batch(h, [bottleIn(), sleepIn(), breastIn()]);
    const { file } = buildExport(await h.backup.readSnapshot(), { now: NOW, deviceId: h.deviceId, appVersion: '0.4.0' });
    const body = JSON.stringify(file);
    const checked = checkImportText(body);
    expect(checked.ok).toBe(true);
    h.db.close();
  });
});

describe('F-22.30 no personal text in errors (P-09)', () => {
  test('F-22.30 ValidationError and ConflictError messages carry no comment, place name or amount', async () => {
    const h = await openHarness({ now: NOW });
    const park = await h.settings.addPlace('Zebra Park');
    await h.settings.setTempLocation({ placeId: park.id, name: 'Zebra Park' });
    let msg = '';
    try {
      await batch(h, [diaperIn({ comment: 'SECRET-COMMENT-7' }), bottleIn({ details: { method: 'bottle', milk: 'formula', amount: { value: 33.25, unit: 'oz' } } })]);
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      msg = String((e as Error).message);
    }
    expect(msg).not.toBe('');
    for (const s of ['SECRET-COMMENT-7', 'Zebra Park', '33.25']) expect(msg).not.toContain(s);
    h.zone.current = CHI;
    let zmsg = '';
    try {
      await repo(h).createBatch([diaperIn({ comment: 'SECRET-COMMENT-7' })], { expectedZone: NY });
    } catch (e) {
      expect(e).toBeInstanceOf(ConflictError);
      zmsg = String((e as Error).message);
    }
    expect(zmsg).not.toBe('');
    expect(zmsg).not.toContain('SECRET-COMMENT-7');
    h.db.close();
  });
});

describe('F-22.54 the undo slot keeps a private frozen copy of the ids', () => {
  test('F-22.54 changing or replacing the array the caller holds, or a token with another id in batch, does not change what Undo deletes', async () => {
    const h = await openHarness({ now: NOW });
    const other = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: NOW - 9 * HOUR });
    const r = await batch(h, four());
    expect(Object.isFrozen(r.undo.batch)).toBe(true);
    expect(() => (r.undo.batch as string[]).push(other.entry.id)).toThrow();
    const original = [...r.undo.batch!];
    expect(original).toEqual(r.entries.map((e) => e.id));
    // a caller that casts away readonly and replaces the field
    const forged = { ...r.undo, batch: [other.entry.id] } as UndoToken;
    (r.undo as { batch?: readonly string[] }).batch = [other.entry.id];
    // the identity check is on the slot's token object, so only the original token object is accepted
    const outcome = await undo(h, r.undo);
    expect(outcome).not.toBeNull();
    const rows = await rawEntries(h);
    expect(rows.find((e) => e.id === other.entry.id)!.deleted).toBe(0);
    for (const id of original) expect(rows.find((e) => e.id === id)!.deleted).toBe(1);
    expect(forged.batch).toEqual([other.entry.id]);
    h.db.close();
  });

  test('F-22.54 a different token object (a forged copy) is refused as undo-stale and deletes nothing', async () => {
    const h = await openHarness({ now: NOW });
    const other = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: NOW - 9 * HOUR });
    const r = await batch(h, four());
    const forged = { ...r.undo, batch: [other.entry.id] } as UndoToken;
    expect(await reasonOf(undo(h, forged))).toBe('undo-stale');
    expect((await rawEntries(h)).filter((e) => e.deleted === 1)).toHaveLength(0);
    h.db.close();
  });

  test('F-22.54 BatchResult.undo.batch and the entries list the same ids, and the two copies are both frozen', async () => {
    const h = await openHarness({ now: NOW });
    const r = await batch(h, four());
    expect(r.undo.batch).toEqual(r.entries.map((e) => e.id));
    expect(r.undo.id).toBe(r.entries[0]!.id);
    expect(r.undo.before).toBeNull();
    expect(Object.isFrozen(r.undo.batch)).toBe(true);
    h.db.close();
  });
});

describe('F-22.55 createBatch never defaults a time to now', () => {
  test('F-22.55 a diaper, a bottle and a sleep (with end) without start are refused with batch[i].start / required; nothing stored', async () => {
    const h = await openHarness({ now: NOW });
    const noStart = (i: NewEntryInput): NewEntryInput => {
      const { start: _s, ...rest } = i;
      return rest;
    };
    const issues = await issuesOf(batch(h, [noStart(diaperIn()), noStart(bottleIn()), noStart(sleepIn())]));
    for (const i of [0, 1, 2]) expect(issues).toContainEqual({ field: `batch[${i}].start`, code: 'required' });
    expect(await h.db.entries.count()).toBe(0);
    h.db.close();
  });
});

describe('F-22.56 expectedZone (D-10)', () => {
  test('F-22.56 equal to deps.zone(): stores', async () => {
    const h = await openHarness({ now: NOW, zone: CHI });
    await repo(h).createBatch([diaperIn()], { expectedZone: CHI });
    expect(await h.db.entries.count()).toBe(1);
    h.db.close();
  });
  test('F-22.56 deps.zone() changed after the screen read it: ConflictError zone-changed, table and slot unchanged', async () => {
    const h = await openHarness({ now: NOW, zone: NY });
    const first = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: NOW - 5 * HOUR });
    const before = await rawEntries(h);
    h.zone.current = CHI;
    expect(await reasonOf(repo(h).createBatch([diaperIn(), bottleIn()], { expectedZone: NY }))).toBe('zone-changed');
    expect(await rawEntries(h)).toEqual(before);
    h.zone.current = NY;
    expect(await undo(h, first.undo)).not.toBeNull(); // the earlier slot survived
    h.db.close();
  });
});

describe('F-22.60 no dose confirmation, running timers, ids', () => {
  test('F-22.60 no record has doseHistoryConfirmed; with a running sleep in the table, the batch Undo succeeds and the timer is unchanged', async () => {
    const h = await openHarness({ now: NOW });
    const timer = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    const timerBefore = await rawGet(h.factory, h.name, 'entries', timer.entry.id);
    h.clock.advance(MIN);
    const r = await batch(h, four());
    for (const e of await rawEntries(h)) {
      if (e.id === timer.entry.id) continue;
      expect((e as { doseHistoryConfirmed?: unknown }).doseHistoryConfirmed ?? 0).toBeFalsy();
    }
    expect(await undo(h, r.undo)).not.toBeNull();
    expect(await rawGet(h.factory, h.name, 'entries', timer.entry.id)).toEqual(timerBefore);
    expect((await h.entries.listRunning()).map((e) => e.id)).toEqual([timer.entry.id]);
    h.db.close();
  });

  test('F-22.60 opts.ids of the wrong length, a non-UUIDv4 or a repeated id is refused with batch/ids; nothing stored', async () => {
    const h = await openHarness({ now: NOW });
    const good = repo(h).newBatchIds(2);
    const cases: string[][] = [[good[0]!], [good[0]!, 'not-a-uuid'], [good[0]!, good[0]!], [good[0]!, '00000000-0000-1000-8000-000000000009']];
    for (const ids of cases) {
      const issues = await issuesOf(batch(h, [diaperIn(), bottleIn()], { ids }));
      expect(issues).toContainEqual({ field: 'batch', code: 'ids' });
    }
    expect(await h.db.entries.count()).toBe(0);
    h.db.close();
  });
});
