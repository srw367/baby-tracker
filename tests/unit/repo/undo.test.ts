// #11 (docs/design/timeline.md 3.3, 4.4; ADR 0028): undoLast(token), the stale check, joinUndo, forgetUndo and the import hook.
// Cases N-09.6 to N-09.19. `undoLast` always takes the token of the write it undoes (PM ruling, decision 181).
// Refusals are ConflictError with reason 'undo-stale' | 'undo-changed' | 'timer-running'.
// Times (hand-calculated): NOW = 2027-01-16T03:00Z (10:00 PM EST on 15 Jan). The clock moves only when a test advances it.
import { describe, expect, test } from 'vitest';
import { checkImportText } from '../../../src/io/import-check';
import { createBackupRepository } from '../../../src/repo/backup';
import { createEntryRepository } from '../../../src/repo/entries';
import type { UndoToken } from '../../../src/repo/entries';
import { ConflictError } from '../../../src/repo/errors';
import { rawGet, rawPut } from '../../fixtures/backup-harness';
import { HOUR, MIN, NOW } from '../../fixtures/builders';
import { fDiaper, fHomeZone, fHome, makeFile, text, tomb } from '../../fixtures/export-builders';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

type Undoable = { undoLast(token: UndoToken): Promise<{ entry: Record<string, unknown> } | null>; forgetUndo(): void };
const undoer = (h: Harness): Undoable => h.entries as unknown as Undoable;
const undo = (h: Harness, token: UndoToken) => undoer(h).undoLast(token);
const stored1 = async (h: Harness, id: string) => (await rawGet(h.factory, h.name, 'entries', id))!;
const reasonOf = async (p: Promise<unknown>): Promise<unknown> => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ConflictError);
    return (e as ConflictError & { reason?: string }).reason;
  }
  return 'did-not-throw';
};
const diaper = (h: Harness, start = NOW - 10 * MIN) => h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start });
const nightSleep = { type: 'night' as const, rating: null, settleMinutes: null };

describe('N-09.6 undo of a create', () => {
  test('N-09.6 undoLast(token) after create soft-deletes the entry; a second call returns null (slot emptied, no redo)', async () => {
    const h = await openHarness({ now: NOW });
    const r = await diaper(h);
    const undone = await undo(h, r.undo);
    expect(undone).not.toBeNull();
    expect((await stored1(h, r.entry.id)).deleted).toBe(1);
    expect(await h.entries.get(r.entry.id)).toBeUndefined();
    expect(await undo(h, r.undo)).toBeNull();
    expect(await h.db.entries.count()).toBe(1); // never a hard delete (D-05)
  });

  test('N-09.6 after a restart the slot is gone (memory only): undoLast returns null', async () => {
    const h = await openHarness({ now: NOW });
    const r = await diaper(h);
    const again = await h.reopen(); // the slot lives in memory only: a restart loses it
    expect(await undo(again, r.undo)).toBeNull();
  });
});

describe('N-09.7 undo of an update writes the before copy back', () => {
  test('N-09.7 every synced field equals before except updatedAt; rev unchanged; dirty 1; localSeq + 1', async () => {
    const h = await openHarness({ now: NOW });
    const c = await diaper(h);
    await rawPut(h.factory, h.name, 'entries', { ...(await stored1(h, c.entry.id)), rev: 7 }); // a synced record
    h.clock.advance(MIN);
    const r = await h.entries.update(c.entry.id, { comment: 'rash', details: { type: 'dirty' } });
    const seqAfterUpdate = (await stored1(h, c.entry.id)).localSeq as number;
    h.clock.advance(MIN);
    const undone = await undo(h, r.undo);
    const s = await stored1(h, c.entry.id);
    const { updatedAt: _u, ...beforeRest } = r.undo.before as unknown as Record<string, unknown>;
    expect(s).toMatchObject(beforeRest);
    expect(s.updatedAt).toBe(NOW + 2 * MIN);
    expect(s.rev).toBe(7);
    expect(s.dirty).toBe(1);
    expect(s.localSeq).toBe(seqAfterUpdate + 1);
    expect(undone!.entry.comment).toBe('');
    expect((undone!.entry.details as { type: string }).type).toBe('wet');
  });
});

describe('N-09.8 undo of a delete', () => {
  test('N-09.8 after softDelete the entry is back (deleted 0) and listed again', async () => {
    const h = await openHarness({ now: NOW });
    const c = await diaper(h);
    const del = await h.entries.softDelete(c.entry.id);
    expect(await h.entries.get(c.entry.id)).toBeUndefined();
    await undo(h, del.undo);
    expect((await h.entries.get(c.entry.id))?.deleted).toBe(0);
    expect((await stored1(h, c.entry.id)).dirty).toBe(1);
  });

  test('N-09.8 after the delete of a running sleep, Undo makes it a running timer again with the same start', async () => {
    const h = await openHarness({ now: NOW });
    const s = await h.entries.startSleep(nightSleep);
    h.clock.advance(20 * MIN);
    const del = await h.entries.softDelete(s.entry.id);
    expect(await h.entries.listRunning()).toEqual([]);
    await undo(h, del.undo);
    const running = await h.entries.listRunning();
    expect(running.map((e) => e.id)).toEqual([s.entry.id]);
    expect(running[0]!.start).toBe(NOW);
    expect(running[0]!.end).toBeNull();
  });
});

describe('N-09.9 two running timers of one kind are refused', () => {
  test('N-09.9 delete of a running sleep, another tab starts a new sleep: undo is refused with timer-running, nothing written, slot kept', async () => {
    const h = await openHarness({ now: NOW });
    const s = await h.entries.startSleep(nightSleep);
    const del = await h.entries.softDelete(s.entry.id);
    const otherTab = createEntryRepository(h.db, h.deps);
    const second = await otherTab.startSleep(nightSleep);
    const before = await stored1(h, s.entry.id);
    expect(await reasonOf(undo(h, del.undo))).toBe('timer-running');
    expect(await stored1(h, s.entry.id)).toEqual(before);
    expect((await h.entries.listRunning()).map((e) => e.id)).toEqual([second.entry.id]);
    // The slot was kept: the same refusal again, not null.
    expect(await reasonOf(undo(h, del.undo))).toBe('timer-running');
  });

  test('N-09.9 stop of a feed, another tab starts a new feed: undo of the stop is refused with timer-running', async () => {
    const h = await openHarness({ now: NOW });
    const f = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    const stop = await h.entries.stopTimer(f.entry.id);
    await createEntryRepository(h.db, h.deps).startBreastFeed('right');
    expect(await reasonOf(undo(h, stop.undo))).toBe('timer-running');
    expect((await stored1(h, f.entry.id)).running).toBe(0);
  });

  test('N-09.9 a running timer of the OTHER kind does not block the undo', async () => {
    const h = await openHarness({ now: NOW });
    const s = await h.entries.startSleep(nightSleep);
    const del = await h.entries.softDelete(s.entry.id);
    await createEntryRepository(h.db, h.deps).startBreastFeed('left');
    await expect(undo(h, del.undo)).resolves.not.toBeNull();
    expect((await stored1(h, s.entry.id)).running).toBe(1);
  });
});

describe('N-09.10 and N-09.11 undo of timer actions', () => {
  test('N-09.10 after stopTimer of a breast feed: running again, the open segment is back, end is null', async () => {
    const h = await openHarness({ now: NOW });
    const f = await h.entries.startBreastFeed('left');
    h.clock.advance(12 * MIN);
    const stop = await h.entries.stopTimer(f.entry.id);
    expect(stop.entry.running).toBe(0);
    await undo(h, stop.undo);
    const s = await stored1(h, f.entry.id);
    expect(s.running).toBe(1);
    expect(s.end).toBeNull();
    expect(s.endZone).toBeNull();
    expect((s.details as { segments: Array<{ end: number | null }> }).segments).toEqual([
      { side: 'left', start: NOW, startZone: 'America/New_York', end: null, endZone: null },
    ]);
  });

  test('N-09.11 after switchSide: the previous segment is open again and the new one is gone', async () => {
    const h = await openHarness({ now: NOW });
    const f = await h.entries.startBreastFeed('left');
    h.clock.advance(8 * MIN);
    const sw = await h.entries.switchSide(f.entry.id);
    expect((sw.entry.details as { segments: unknown[] }).segments).toHaveLength(2);
    await undo(h, sw.undo);
    const segs = (await stored1(h, f.entry.id)).details as { segments: Array<{ side: string; end: number | null }> };
    expect(segs.segments).toHaveLength(1);
    expect(segs.segments[0]).toMatchObject({ side: 'left', end: null });
  });
});

describe('N-09.12 a newer write makes an older Undo stale', () => {
  test('N-09.12 two creates: undo of the first is refused with undo-stale, nothing written, and the slot still undoes the second', async () => {
    const h = await openHarness({ now: NOW });
    const a = await diaper(h);
    const b = await diaper(h, NOW - 5 * MIN);
    const dumpA = await stored1(h, a.entry.id);
    expect(await reasonOf(undo(h, a.undo))).toBe('undo-stale');
    expect(await stored1(h, a.entry.id)).toEqual(dumpA);
    await expect(undo(h, b.undo)).resolves.not.toBeNull();
    expect((await stored1(h, b.entry.id)).deleted).toBe(1);
    expect((await stored1(h, a.entry.id)).deleted).toBe(0);
  });

  test('N-09.12 an autosave (an update of the same entry) after a create replaces the slot: the create Undo is stale', async () => {
    const h = await openHarness({ now: NOW });
    const s = await h.entries.startSleep(nightSleep);
    await h.entries.updateSleepDetails(s.entry.id, { rating: 4 });
    expect(await reasonOf(undo(h, s.undo))).toBe('undo-stale');
    expect((await stored1(h, s.entry.id)).deleted).toBe(0);
  });

  test('N-09.12 a token object that was never issued by this repository is refused as undo-stale', async () => {
    const h = await openHarness({ now: NOW });
    const a = await diaper(h);
    const copy = { id: a.undo.id, before: a.undo.before }; // equal in value, not the issued object
    expect(await reasonOf(undo(h, copy))).toBe('undo-stale');
    await expect(undo(h, a.undo)).resolves.not.toBeNull();
  });
});

describe('N-09.13 a record changed in between makes Undo refuse and empties the slot', () => {
  test('N-09.13 another tab edits the same entry: undo-changed, the other tab change stays, the slot is emptied', async () => {
    const h = await openHarness({ now: NOW });
    const c = await diaper(h);
    const mine = await h.entries.update(c.entry.id, { comment: 'mine' });
    await createEntryRepository(h.db, h.deps).update(c.entry.id, { comment: 'theirs' });
    expect(await reasonOf(undo(h, mine.undo))).toBe('undo-changed');
    expect((await stored1(h, c.entry.id)).comment).toBe('theirs');
    expect(await undo(h, mine.undo)).toBeNull();
  });

  test('N-09.13 the record is gone from the store (raw delete): undo-changed, nothing is re-created', async () => {
    const h = await openHarness({ now: NOW });
    const c = await diaper(h);
    await h.db.entries.delete(c.entry.id);
    expect(await reasonOf(undo(h, c.undo))).toBe('undo-changed');
    expect(await h.db.entries.count()).toBe(0);
  });

  test('N-09.13 a raw change with a bumped localSeq (as a sync pull or import would leave it) is not overwritten', async () => {
    const h = await openHarness({ now: NOW });
    const c = await diaper(h);
    const mine = await h.entries.update(c.entry.id, { comment: 'mine' });
    const s = await stored1(h, c.entry.id);
    await rawPut(h.factory, h.name, 'entries', { ...s, comment: 'raw', localSeq: (s.localSeq as number) + 1 });
    expect(await reasonOf(undo(h, mine.undo))).toBe('undo-changed');
    expect((await stored1(h, c.entry.id)).comment).toBe('raw');
  });
});

/** A backup repository with the import hook wired as main.ts must wire it (design 4.4). */
function backupWithHook(h: Harness, onImported: () => void, usage = 1_000_000) {
  const deps = { ...h.deps, estimate: async () => ({ usage }) };
  return createBackupRepository(h.db, deps as never, { onImported } as never);
}
async function importFile(backup: ReturnType<typeof createBackupRepository>, file: Record<string, unknown>) {
  const body = text(file);
  const res = checkImportText(body, { limits: 'none' });
  if (!res.ok) throw new Error('fixture refused');
  const planned = await backup.planImport(res.checked);
  if (!planned.ok) throw new Error('plan refused');
  return backup.applyImport(res.checked, planned.plan, body.length);
}

describe('N-09.14 and N-09.15 the import hook', () => {
  test('N-09.14 a committed import calls onImported; undoLast then returns null and the imported tombstone stays deleted', async () => {
    const T = Math.max(NOW, Date.now()); // openDb seeds Home with the real clock
    const h = await openHarness({ now: T });
    const c = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: NOW - 10 * MIN });
    const backup = backupWithHook(h, () => undoer(h).forgetUndo());
    const file = makeFile({ entries: [tomb({ ...fDiaper(1), id: c.entry.id, start: c.entry.start, createdAt: c.entry.createdAt, updatedAt: c.entry.updatedAt })], places: [fHome()], sharedSettings: [fHomeZone()] });
    const res = await importFile(backup, file);
    expect(res.ok).toBe(true);
    expect(await undo(h, c.undo)).toBeNull();
    expect((await stored1(h, c.entry.id)).deleted).toBe(1);
  });

  test('N-09.14 onImported runs after every committed import, also when 0 records changed (the same file twice)', async () => {
    const T = Math.max(NOW, Date.now());
    const h = await openHarness({ now: T });
    let calls = 0;
    const backup = backupWithHook(h, () => void (calls += 1));
    const file = makeFile({ entries: [fDiaper(1)] });
    expect((await importFile(backup, file)).ok).toBe(true);
    expect(calls).toBe(1);
    expect((await importFile(backup, file)).ok).toBe(true);
    expect(calls).toBe(2);
  });

  test('N-09.15 a refused import (over budget) does not call onImported and keeps the slot: undoLast still works', async () => {
    const T = Math.max(NOW, Date.now());
    const h = await openHarness({ now: T });
    const c = await diaper(h);
    let calls = 0;
    const backup = backupWithHook(h, () => void (calls += 1), 10 ** 12);
    const res = await importFile(backup, makeFile({ entries: [fDiaper(2)] }));
    expect(res.ok).toBe(false);
    expect(calls).toBe(0);
    await expect(undo(h, c.undo)).resolves.not.toBeNull();
    expect((await stored1(h, c.entry.id)).deleted).toBe(1);
  });

  test('N-09.15 forgetUndo empties the slot by itself: undoLast then returns null', async () => {
    const h = await openHarness({ now: NOW });
    const c = await diaper(h);
    undoer(h).forgetUndo();
    expect(await undo(h, c.undo)).toBeNull();
    expect((await stored1(h, c.entry.id)).deleted).toBe(0);
  });
});

describe('N-09.16 to N-09.19 joinUndo and no-op writes', () => {
  const nap = { type: 'nap' as const, rating: 2, settleMinutes: 5 };
  const makeNap = (h: Harness) => h.entries.create({ kind: 'sleep', details: nap, start: NOW - 3 * HOUR, end: NOW - 2 * HOUR });

  test('N-09.16 updateSleepDetails then update with joinUndo: one Undo restores the original details and the original comment', async () => {
    const h = await openHarness({ now: NOW });
    const c = await makeNap(h);
    const first = await h.entries.updateSleepDetails(c.entry.id, { rating: 4 });
    const second = await (h.entries as unknown as { update(id: string, p: object, o: object): Promise<{ undo: UndoToken }> }).update(c.entry.id, { comment: 'cried' }, { joinUndo: first.undo });
    expect(second.undo).toBe(first.undo); // the slot keeps the first token
    expect(second.undo.before).toEqual(c.entry);
    await undo(h, second.undo);
    const s = await stored1(h, c.entry.id);
    expect(s.details).toEqual(nap);
    expect(s.comment).toBe('');
    expect(await undo(h, first.undo)).toBeNull(); // used up
  });

  test('N-09.16 updateSleepDetails also accepts joinUndo (the rating ask after a stop)', async () => {
    const h = await openHarness({ now: NOW });
    const c = await makeNap(h);
    const first = await h.entries.update(c.entry.id, { comment: 'a' });
    const second = await (h.entries as unknown as { updateSleepDetails(id: string, p: object, o: object): Promise<{ undo: UndoToken }> }).updateSleepDetails(c.entry.id, { settleMinutes: 20 }, { joinUndo: first.undo });
    expect(second.undo).toBe(first.undo);
    await undo(h, first.undo);
    expect((await stored1(h, c.entry.id)).details).toEqual(nap);
  });

  test('N-09.17 joinUndo with a stale token is a normal write with its own token (the old Undo stays stale)', async () => {
    const h = await openHarness({ now: NOW });
    const c = await diaper(h);
    const one = await h.entries.update(c.entry.id, { comment: 'a' });
    const two = await h.entries.update(c.entry.id, { comment: 'b' });
    const three = await (h.entries as unknown as { update(id: string, p: object, o: object): Promise<{ undo: UndoToken }> }).update(c.entry.id, { comment: 'c' }, { joinUndo: one.undo });
    expect(three.undo).not.toBe(one.undo);
    expect(three.undo.before!.comment).toBe('b');
    expect(await reasonOf(undo(h, one.undo))).toBe('undo-stale');
    void two;
    await undo(h, three.undo);
    expect((await stored1(h, c.entry.id)).comment).toBe('b');
  });

  test('N-09.17 joinUndo when the entry was changed elsewhere in between is a normal write', async () => {
    const h = await openHarness({ now: NOW });
    const c = await diaper(h);
    const one = await h.entries.update(c.entry.id, { comment: 'a' });
    await createEntryRepository(h.db, h.deps).update(c.entry.id, { comment: 'theirs' });
    const two = await (h.entries as unknown as { update(id: string, p: object, o: object): Promise<{ undo: UndoToken }> }).update(c.entry.id, { comment: 'b' }, { joinUndo: one.undo });
    expect(two.undo).not.toBe(one.undo);
    expect(two.undo.before!.comment).toBe('theirs');
  });

  test('N-09.18 softDelete of a tombstone is a no-op for the slot: the earlier Undo still works', async () => {
    const h = await openHarness({ now: NOW });
    const c = await diaper(h);
    const del = await h.entries.softDelete(c.entry.id);
    const seq = (await stored1(h, c.entry.id)).localSeq;
    await h.entries.softDelete(c.entry.id);
    expect((await stored1(h, c.entry.id)).localSeq).toBe(seq);
    await expect(undo(h, del.undo)).resolves.not.toBeNull();
    expect((await stored1(h, c.entry.id)).deleted).toBe(0);
  });

  test('N-09.18 restore of a live entry is a no-op for the slot', async () => {
    const h = await openHarness({ now: NOW });
    const c = await diaper(h);
    await h.entries.restore(c.entry.id);
    await expect(undo(h, c.undo)).resolves.not.toBeNull();
    expect((await stored1(h, c.entry.id)).deleted).toBe(1);
  });

  test('N-09.18 updateSleepDetails that changes nothing leaves the slot alone', async () => {
    const h = await openHarness({ now: NOW });
    const c = await makeNap(h);
    const real = await h.entries.update(c.entry.id, { comment: 'x' });
    await h.entries.updateSleepDetails(c.entry.id, { rating: 2 }); // already 2
    await expect(undo(h, real.undo)).resolves.not.toBeNull();
    expect((await stored1(h, c.entry.id)).comment).toBe('');
  });

  test('N-09.19 the rating ask after a stop joins the stop token: Undo gives a running night sleep with no rating', async () => {
    const h = await openHarness({ now: NOW });
    const s = await h.entries.startSleep(nightSleep);
    h.clock.advance(9 * HOUR);
    const stop = await h.entries.stopTimer(s.entry.id);
    const rated = await (h.entries as unknown as { updateSleepDetails(id: string, p: object, o: object): Promise<{ undo: UndoToken }> }).updateSleepDetails(s.entry.id, { rating: 4 }, { joinUndo: stop.undo });
    expect(rated.undo).toBe(stop.undo);
    await undo(h, stop.undo);
    const rec = await stored1(h, s.entry.id);
    expect(rec.running).toBe(1);
    expect(rec.end).toBeNull();
    expect((rec.details as { rating: number | null }).rating).toBeNull();
  });
});
