// What a parent does on a connected phone while records are unsent or a request is under way: Undo (sync-and-server.md
// 4.4), export and import (5.2), running timers (4.2), and the app closed in the middle of a step (3.3).
import { afterEach, describe, expect, test, vi } from 'vitest';
import { buildExport } from '../../../src/io/export-json';
import { buildCsv } from '../../../src/io/export-csv';
import { checkImportText } from '../../../src/io/import-check';
import { createBackupRepository } from '../../../src/repo/backup';
import { ConflictError } from '../../../src/repo/errors';
import { HOUR, MIN, NOW, NY, CHI, OTHER_DEVICE_ID } from '../../fixtures/builders';
import {
  eid, fDiaper, fHome, fHomeZone, fRunningSleep, fSleep, makeFile, text, tomb, type Rec,
} from '../../fixtures/export-builders';
import {
  APP, R, SERVER, TOKEN, connectedPhone, dump, exportSnapshot, failWrite, fetched, ids, item, prepare, pull, put,
  putSynced, reply, result, row, stored, type Phone,
} from '../../fixtures/sync';

afterEach(() => vi.restoreAllMocks());

const ID = eid(1);
const stamp = (p: Promise<unknown>) => p.then(() => 'done', (e: unknown) => e);

async function sync(h: Phone) {
  const sent = await prepare(h);
  await h.sync.apply(sent, reply(sent));
  return sent;
}
const diaper = (h: Phone) => h.entries.create({ kind: 'diaper', details: { type: 'wet' }, comment: 'first' });

/** A file with entries only, so that the phone's own Home and time zone stay untouched. */
const only = (entries: Rec[]) => makeFile({ entries, places: [], sharedSettings: [] });

async function importFile(h: Phone, file: Rec) {
  const backup = createBackupRepository(h.db, h.deps);
  const checked = checkImportText(text(file), { limits: 'none' });
  if (!checked.ok) throw new Error(`fixture refused: ${checked.refusal.reason}`);
  const plan = await backup.planImport(checked.checked);
  if (!plan.ok) throw new Error(`plan refused: ${plan.refusal.reason}`);
  const applied = await backup.applyImport(checked.checked, plan.plan, text(file).length);
  expect(applied.ok).toBe(true);
}

describe('N-09 Undo while records are unsent or being sent', () => {
  test('N-09 a sync does not empty Undo: after "stored" the last entry can still be undone', async () => {
    const h = await connectedPhone();
    const { entry, undo } = await diaper(h);
    await sync(h);
    await h.entries.undoLast(undo);
    expect(await row(h, entry.id)).toMatchObject({ deleted: 1, dirty: 1 });
  });

  test('N-09 D-05 Undo of a create while it is being sent: the deletion is not marked sent and goes next', async () => {
    const h = await connectedPhone();
    const { entry, undo } = await diaper(h);
    const sent = await prepare(h);
    await h.entries.undoLast(undo);
    await h.sync.apply(sent, reply(sent, { results: [result(sent.request.push[0]!, 0, { rev: R(7) })] }));
    expect(item(await prepare(h), entry.id)).toMatchObject({ base: R(7), record: { deleted: 1 } });
  });

  test('N-09 D-07 Undo of an edit while it is being sent: the old values stay and go next', async () => {
    const h = await connectedPhone();
    const { entry } = await diaper(h);
    await sync(h);
    const { undo } = await h.entries.update(entry.id, { comment: 'second' });
    const sent = await prepare(h);
    await h.entries.undoLast(undo);
    await h.sync.apply(sent, reply(sent, { results: [result(sent.request.push[0]!, 0, { rev: R(2000) })] }));
    expect(item(await prepare(h), entry.id)).toMatchObject({ base: R(2000), record: { comment: 'first' } });
  });

  test('N-09 D-04 Undo is refused after a sync replaced the entry', async () => {
    const h = await connectedPhone();
    const { entry, undo } = await diaper(h);
    await sync(h);
    await pull(h, [{ rev: R(2000), record: { ...(await h.entries.get(entry.id))!, rev: undefined, comment: 'theirs' } as unknown as Rec }]);
    const failure = await stamp(h.entries.undoLast(undo));
    expect(failure).toBeInstanceOf(ConflictError);
    expect((failure as ConflictError).reason).toBe('undo-changed');
    expect(await row(h, entry.id)).toMatchObject({ comment: 'theirs', deleted: 0 });
  });

  test('N-09 once connected, Undo of a delete makes a copy also when nothing of it was ever sent', async () => {
    const h = await connectedPhone();
    const { entry } = await diaper(h);
    const { undo } = await h.entries.softDelete(entry.id);
    const undone = await h.entries.undoLast(undo);
    expect(undone!.entry.id).not.toBe(entry.id);
    expect(await row(h, entry.id)).toMatchObject({ deleted: 1 });
  });

  test.each([
    ['before anything was sent', async (_h: Phone) => {}],
    ['while the deletion is being sent', async (h: Phone) => void (await prepare(h))],
    ['after the deletion was stored', async (h: Phone) => void (await sync(h))],
  ])('N-09 SYNC-04 once connected, Undo of a delete makes a copy, %s', async (_name, meanwhile) => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1, { comment: 'kept', location: { placeId: null, name: 'Park' }, createdBy: OTHER_DEVICE_ID }), R(1));
    h.clock.advance(MIN);
    const { undo } = await h.entries.softDelete(ID);
    await meanwhile(h);
    const undone = await h.entries.undoLast(undo);
    const copy = undone!.entry;
    expect(copy.id).not.toBe(ID);
    const { id: _a, ...values } = copy as unknown as Rec;
    const { id: _b, updatedAt: _u, ...original } = fDiaper(1, { comment: 'kept', location: { placeId: null, name: 'Park' }, createdBy: OTHER_DEVICE_ID });
    expect(values).toMatchObject({ ...original, rev: null, deleted: 0 });
    expect(await row(h, ID)).toMatchObject({ deleted: 1 });
    expect(await row(h, `pair:back:${ID}:${copy.id}`, 'sharedSettings')).toMatchObject({ value: true, dirty: 1 });
    expect(await h.entries.undoLast(undo)).toBeNull();
  });

  test('N-09 F-04 once connected, Undo of a delete is refused when the copy would be a second running timer', async () => {
    const h = await connectedPhone();
    await putSynced(h, fRunningSleep(1), R(1));
    const { undo } = await h.entries.softDelete(ID);
    await pull(h, [{ rev: R(2), record: fRunningSleep(2) }]);
    const before = await dump(h);
    const failure = await stamp(h.entries.undoLast(undo));
    expect((failure as ConflictError).reason).toBe('timer-running');
    expect(await dump(h)).toEqual(before);
  });
});

describe('D-09 export and import on a connected phone', () => {
  test('D-09 an export holds unsent and sent records alike and changes no send state', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1), R(1));
    await put(h, fDiaper(2));
    await prepare(h);
    const before = await dump(h);
    const { file } = buildExport(await exportSnapshot(h), { now: NOW, deviceId: h.deviceId, appVersion: APP });
    expect(file.entries.map((e) => e.id)).toEqual([ID, eid(2)]);
    expect(await dump(h)).toEqual(before);
  });

  test('P-09 the token is in neither export', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1));
    await prepare(h);
    const snapshot = await exportSnapshot(h);
    const json = JSON.stringify(buildExport(snapshot, { now: NOW, deviceId: h.deviceId, appVersion: APP }).file);
    const csv = buildCsv(snapshot, { homeZone: NY, now: NOW }).text;
    for (const out of [json, csv, JSON.stringify(snapshot)]) expect(out).not.toContain(TOKEN);
  });

  test('D-09 P-05 an import leaves the sync state as it is', async () => {
    const h = await connectedPhone();
    await prepare(h);
    const before = await stored(h);
    await importFile(h, only([fDiaper(3)]));
    expect(await stored(h)).toEqual(before);
    expect(ids(await prepare(h))).toEqual([eid(3)]);
  });

  test('D-09 D-05 a deletion imported while the entry is being sent is not lost', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1), { localSeq: 1 });
    const sent = await prepare(h);
    await importFile(h, only([tomb(fDiaper(1))]));
    await h.sync.apply(sent, reply(sent, { results: [result(sent.request.push[0]!, 0, { rev: R(9) })] }));
    expect(item(await prepare(h), ID)).toMatchObject({ base: R(9), seq: 2, record: { deleted: 1 } });
  });

  test('D-09 records imported while a request is under way are not marked sent by its reply', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1));
    const sent = await prepare(h);
    await importFile(h, only([fDiaper(3)]));
    await h.sync.apply(sent, reply(sent));
    expect(await row(h, eid(3))).toMatchObject({ dirty: 1, rev: null });
  });

  test('D-09 D-04 an import skips a damaged row that has a rev and starts a full round', async () => {
    const h = await connectedPhone();
    await putSynced(h, { ...fDiaper(1), details: null }, R(1));
    await setSince(h);
    const before = await row(h, ID);
    await importFile(h, only([fDiaper(1), fDiaper(2)]));
    expect(await row(h, ID)).toEqual(before);
    expect(await row(h, eid(2))).toMatchObject({ rev: null, dirty: 1 });
    const state = await stored(h);
    expect(state.since).toBe(0);
    expect(state.seen).toBe(R(5));
    expect(state.offerFrom).not.toBeNull();
  });

  test('D-09 an import repairs a damaged row without a rev from the file', async () => {
    const h = await connectedPhone();
    await put(h, { ...fDiaper(1), details: null });
    await setSince(h);
    await importFile(h, only([fDiaper(1)]));
    expect(await row(h, ID)).toMatchObject({ details: { type: 'wet' }, rev: null, dirty: 1 });
    expect((await stored(h)).since).toBe(R(5));
  });
});

async function setSince(h: Phone): Promise<void> {
  await pull(h, [{ table: 'places', rev: R(5), record: fHome() }]);
}

describe('F-04 running timers from two phones (4.2)', () => {
  const theirs = () => fRunningSleep(2, { createdBy: OTHER_DEVICE_ID });

  test('F-04 the other phone timer runs here, with whose it is', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: theirs() }]);
    expect((await h.entries.listRunning()).map((e) => [e.id, e.createdBy])).toEqual([[eid(2), OTHER_DEVICE_ID]]);
  });

  test('F-04 either phone can stop it, and the stop is sent based on what was fetched', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: theirs() }]);
    await h.entries.stopTimer(eid(2));
    expect(item(await prepare(h), eid(2))).toMatchObject({ base: R(1), record: { running: 0, end: NOW } });
  });

  test('F-04 each started one while apart: both run, none is stopped, and no third can start', async () => {
    const h = await connectedPhone();
    await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    await pull(h, [{ rev: R(1), record: theirs() }]);
    expect(await h.entries.listRunning()).toHaveLength(2);
    const failure = await stamp(h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null }));
    expect((failure as ConflictError).reason).toBe('timer-running');
  });

  test('F-04 both stopped it: the later arrival is shown and this phone version is listed', async () => {
    const h = await connectedPhone();
    await putSynced(h, fRunningSleep(1), R(1));
    await h.entries.stopTimer(ID);
    const sent = await prepare(h);
    const winner = { ...fRunningSleep(1), running: 0, end: NOW - 10 * MIN, endZone: NY };
    await h.sync.apply(sent, reply(sent, { results: [result(sent.request.push[0]!, 0, { outcome: 'kept', record: winner, lost: sent.request.push[0]!.record })] }));
    expect(await row(h, ID)).toMatchObject({ running: 0, end: NOW - 10 * MIN });
    expect((await h.sync.notices()).map((n) => n.other?.end)).toEqual([NOW]);
  });

  test('TZ-02 F-04 a sleep started on Eastern on the other phone and stopped here on Central lasts 2 h', async () => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: theirs() }]); // started NOW - 2 h, Eastern
    h.zone.current = CHI;
    await h.entries.stopTimer(eid(2));
    const sent = await prepare(h);
    const record = item(sent, eid(2))!.record as { start: number; end: number; startZone: string; endZone: string };
    expect([record.end - record.start, record.startZone, record.endZone]).toEqual([2 * HOUR, NY, CHI]);
  });

  test.each([
    ['spring forward: 11 PM EST to 7 AM EDT', Date.UTC(2027, 2, 14, 4, 0), Date.UTC(2027, 2, 14, 11, 0), 7],
    ['fall back: 11 PM EDT to 7 AM EST', Date.UTC(2027, 10, 7, 3, 0), Date.UTC(2027, 10, 7, 12, 0), 9],
  ])('TZ-04 a night sleep over %s is fetched with its UTC times', async (_name, start, end, hours) => {
    const h = await connectedPhone();
    await pull(h, [{ rev: R(1), record: fSleep(1, { start, end }) }]);
    const entry = await h.entries.get(ID);
    expect([entry!.start, entry!.end, (entry!.end! - entry!.start) / HOUR]).toEqual([start, end, hours]);
  });
});

describe('D-07 SYNC-07 each step is one transaction', () => {
  /** A phone with something of every kind for one reply to change. */
  async function busy() {
    const h = await connectedPhone();
    await put(h, fDiaper(1), { localSeq: 1 });
    await put(h, fDiaper(2), { localSeq: 1 });
    await putSynced(h, fDiaper(3), R(3));
    const sent = await prepare(h);
    const answer = fetched(sent, [{ rev: R(20), record: fDiaper(3, { comment: 'theirs' }) }, { rev: R(21), record: fDiaper(4) }], {
      results: [result(sent.request.push[0]!, 0), result(sent.request.push[1]!, 1, { outcome: 'kept', record: fDiaper(2, { comment: 'theirs' }), lost: sent.request.push[1]!.record })],
    });
    return { h, sent, answer };
  }

  test('D-07 SYNC-07 applying a reply: a failure at any write leaves everything as it was', async () => {
    const count = await busy();
    const all = failWrite(0);
    await count.h.sync.apply(count.sent, count.answer);
    vi.restoreAllMocks();
    expect(all.writes).toBeGreaterThanOrEqual(5);
    for (let n = 1; n <= all.writes; n++) {
      const { h, sent, answer } = await busy();
      const before = await dump(h);
      failWrite(n);
      expect(await stamp(h.sync.apply(sent, answer)), `write ${n}`).not.toBe('done');
      vi.restoreAllMocks();
      expect(await dump(h), `write ${n}`).toEqual(before);
    }
  });

  test('D-07 an id that cannot be saved means no request', async () => {
    const h = await connectedPhone();
    const before = await dump(h);
    failWrite(1);
    await expect(h.sync.prepare({ appVersion: APP })).rejects.toThrow();
    vi.restoreAllMocks();
    expect(await dump(h)).toEqual(before);
  });

  test('D-07 an answer to a notice: a failure at any write leaves entry and list as they were', async () => {
    const make = async () => {
      const h = await connectedPhone();
      await putSynced(h, tomb(fDiaper(1)), R(5));
      const sent = await prepare(h);
      await h.sync.apply(sent, reply(sent, { beaten: [{ table: 'entries', id: ID, rev: R(3), record: fDiaper(1, { comment: 'theirs' }) }] }));
      return { h, key: (await h.sync.notices())[0]!.key };
    };
    const count = await make();
    const all = failWrite(0);
    await count.h.sync.answer(count.key, 'bring-back');
    vi.restoreAllMocks();
    expect(all.writes).toBeGreaterThanOrEqual(3); // the copy, its pair:back, the list
    for (let n = 1; n <= all.writes; n++) {
      const { h, key } = await make();
      const before = await dump(h);
      failWrite(n);
      expect(await stamp(h.sync.answer(key, 'bring-back')), `write ${n}`).not.toBe('done');
      vi.restoreAllMocks();
      expect(await dump(h), `write ${n}`).toEqual(before);
    }
  });

  test('D-07 connecting: a failure at any write leaves the phone as it was', async () => {
    const pair = { token: TOKEN, server: SERVER, deviceId: OTHER_DEVICE_ID };
    for (const n of [1, 2]) {
      const h = await connectedPhone();
      const before = await dump(h);
      failWrite(n);
      expect(await stamp(h.sync.connect(pair)), `write ${n}`).not.toBe('done');
      vi.restoreAllMocks();
      expect(await dump(h), `write ${n}`).toEqual(before);
    }
  });

  test('D-07 the other phone home zone and places arrive in the same step as its entries', async () => {
    const h = await connectedPhone();
    const sent = await prepare(h);
    failWrite(3);
    await stamp(h.sync.apply(sent, fetched(sent, [
      { table: 'sharedSettings', rev: R(1), record: fHomeZone(CHI) },
      { rev: R(2), record: fDiaper(1) },
      { rev: R(3), record: fDiaper(2) },
    ])));
    vi.restoreAllMocks();
    expect([await h.settings.getHomeZone(), await h.db.entries.count(), (await stored(h)).since]).toEqual([NY, 0, 0]);
  });
});
