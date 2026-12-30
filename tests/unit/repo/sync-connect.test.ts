// Piece 6 (#253): what an answer to a notice or an Undo does once a phone is connected, and when the older questions
// are searched for again. The server's answers are written by hand. Made-up data only.
import { describe, expect, test, vi } from 'vitest';
import { checkImportText } from '../../../src/io/import-check';
import { createBackupRepository } from '../../../src/repo/backup';
import { createSyncRepository } from '../../../src/repo/sync';
import { noticeVm } from '../../../src/ui/view/sync-vm';
import { MIN, NOW } from '../../fixtures/builders';
import { eid, fDiaper, fSleep, makeFile, text, type Rec } from '../../fixtures/export-builders';
import { medicine } from '../../fixtures/phase-1b';
import { connectedPhone, dump, fetched, noticesOf, openPhone, prepare, pull, put, putSynced, R, reply, result, row, SERVER, TOKEN, type Phone } from '../../fixtures/sync';

const dose = (n: number, ml: number, over: Rec = {}): Rec =>
  medicine(n, { medicineName: 'Tylenol', medicineProductId: null, dose: { value: ml, unit: 'ml' }, temperatureEntryId: null }, over);
const entries = async (h: Phone) => (await dump(h)).entries;

/** A medicine entry the other phone deleted, and its notice. */
async function deletedOne(h: Phone) {
  await putSynced(h, dose(1, 2.5), R(1));
  await pull(h, [{ rev: R(2), record: dose(1, 2.5, { deleted: 1 }) }]);
  return (await noticesOf(h, 'deleted'))[0]!;
}
/** A connected phone whose entry the other phone has changed too, and the notice. */
async function changedOne(h: Phone) {
  await putSynced(h, fDiaper(1, { comment: 'kept here' }), R(1));
  const sent = await prepare(h);
  await h.sync.apply(sent, fetched(sent, [], { beaten: [{ table: 'entries', id: eid(1), rev: R(2), record: fDiaper(1, { comment: 'the other' }) }] }));
  return (await noticesOf(h, 'changed'))[0]!;
}

describe('D-12 an answer names the version it was shown', () => {
  test('D-12 D-07 the entry changed since: refused, nothing is written and the notice stays', async () => {
    const h = await connectedPhone();
    const shown = await changedOne(h);
    await h.entries.update(eid(1), { comment: 'edited meanwhile' });
    const before = await dump(h);
    for (const answer of ['keep', 'use-other'] as const) {
      await expect(h.sync.answer(shown.key, answer, shown.version)).rejects.toMatchObject({ reason: 'entry-changed' });
    }
    expect(await dump(h)).toEqual(before);
    const [again] = await noticesOf(h, 'changed');
    expect(again!.current).toMatchObject({ comment: 'edited meanwhile' });
    await h.sync.answer(again!.key, 'use-other', again!.version);
    expect(await row(h, eid(1))).toMatchObject({ comment: 'the other', dirty: 1 });
    expect(await h.sync.notices()).toEqual([]);
  });

  // What the screen words is what the repository hands over: a version off the wire and a row without its sync fields.
  test('D-12 D-04 both versions of a notice can be read on the screen', async () => {
    const h = await connectedPhone();
    const n = await changedOne(h);
    const vm = noticeVm(n, { homeZone: 'America/New_York', now: NOW, deviceId: h.deviceId, names: new Map(), units: 'us' }, n.current!);
    const lines = vm.lines.map((parts) => parts.map((p) => (typeof p === 'string' ? p : p.user)).join(''));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('kept here');
    expect(lines[1]).toContain('the other');
  });

  test('D-12 D-05 Bring back is not offered while a copy is live, so a dose is not doubled', async () => {
    const h = await connectedPhone();
    const shown = await deletedOne(h);
    expect(shown.answers).toEqual(['ok', 'bring-back']);
    await h.sync.answer(shown.key, 'bring-back', shown.version);
    expect((await entries(h)).filter((e) => e.deleted === 0)).toHaveLength(1);
    // The same dose, told a second time as changed: no second copy.
    const sent = await prepare(h);
    await h.sync.apply(sent, fetched(sent, [], { beaten: [{ table: 'entries', id: eid(1), rev: R(9), record: dose(1, 5) }] }));
    const [changed] = await noticesOf(h, 'changed');
    expect(changed!.answers).toEqual(['keep']);
    await expect(h.sync.answer(changed!.key, 'bring-back')).rejects.toMatchObject({ reason: 'entry-changed' });
    expect((await entries(h)).filter((e) => e.deleted === 0)).toHaveLength(1);
  });
});

describe('D-12.62 D-05 Undo of "Keep only" on a connected phone', () => {
  test.each([
    ['the removal is synced', true],
    ['the removal looks unsent', false],
  ])('D-12.62 %s: the removed entry comes back as a copy, the deletion stays', async (_n, synced) => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(1, { start: NOW - 5 * MIN }), R(1));
    await putSynced(h, fDiaper(2, { start: NOW - 3 * MIN, createdBy: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }), R(2));
    const [question] = await h.entries.questions();
    const { undo } = await h.entries.keepOne(question!, eid(1));
    if (synced) await h.db.entries.update(eid(2), { rev: R(3), dirty: 0 });
    await h.entries.undoLast(undo);
    const all = await entries(h);
    expect(all.find((e) => e.id === eid(2))).toMatchObject({ deleted: 1 });
    expect(all.filter((e) => e.deleted === 0).map((e) => e.start).sort()).toEqual([NOW - 5 * MIN, NOW - 3 * MIN]);
  });
});

describe('D-12 older questions after a sync (same-event.md 3)', () => {
  const DAY = 86_400_000;
  const asks = async (start: number) => {
    const h = await connectedPhone();
    const onOlderPulled = vi.fn();
    h.sync = createSyncRepository(h.db, h.deps, { onOlderPulled });
    await pull(h, [{ rev: R(1), record: fDiaper(1, { start }) }]);
    return onOlderPulled.mock.calls.length;
  };
  test('D-12 a sync that brought an entry older than 7 days asks for the full search; a newer one does not', async () => {
    expect(await asks(NOW - 8 * DAY)).toBe(1);
    expect(await asks(NOW - DAY)).toBe(0);
  });
});

describe('F-09 D-09 the old id is taken over only before connecting', () => {
  test('F-09 a phone with no entries of its own says so', async () => {
    const h = await openPhone();
    await put(h, fDiaper(1, { createdBy: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' }));
    expect(await h.sync.samePhoneFacts()).toEqual({ connected: false, ownEntries: 0, deviceId: h.deviceId });
  });
});

/** The same dose on both phones, corrected from 2.5 to 5 mL here; the other phone connected first. */
async function correctedHere() {
  const h = await connectedPhone();
  await put(h, dose(1, 5), { dirty: 1, localSeq: 2 });
  const sent = await prepare(h);
  await h.sync.apply(sent, reply(sent, { results: [result(sent.request.push[0]!, 0, { outcome: 'kept', rev: R(1), record: dose(1, 2.5), lost: dose(1, 5) })] }));
  return { h, notice: (await noticesOf(h, 'changed'))[0]! };
}
const ml = async (h: Phone, id = eid(1)) => ((await row(h, id))!.details as { dose: { value: number } }).dose.value;
/** A sync in which the server takes whatever is unsent and brings nothing. */
async function sync(h: Phone) {
  const sent = await prepare(h);
  await h.sync.apply(sent, reply(sent));
}

describe('D-07 N-09 Undo of an answer to a notice', () => {
  test.each([
    ['at once', false],
    ['after a sync', true],
  ])('D-07 N-09 "Keep as it is" undone %s: the 5 mL is offered again', async (_n, synced) => {
    const { h, notice } = await correctedHere();
    expect(await ml(h)).toBe(2.5);
    const undo = await h.sync.answer(notice.key, 'keep', notice.version);
    expect(await h.sync.notices()).toEqual([]);
    if (synced) await sync(h);
    await undo!();
    const [again] = await noticesOf(h, 'changed');
    expect(again).toMatchObject({ key: notice.key, other: notice.other, answers: ['keep', 'use-other'] });
    await h.sync.answer(again!.key, 'use-other', again!.version);
    expect(await ml(h)).toBe(5);
  });

  test.each([
    ['at once', false],
    ['after a sync', true],
  ])('D-07 N-09 "Use the other version" undone %s: the entry and the notice are back', async (_n, synced) => {
    const { h, notice } = await correctedHere();
    const undo = await h.sync.answer(notice.key, 'use-other', notice.version);
    expect(await ml(h)).toBe(5);
    if (synced) await sync(h);
    await undo!();
    expect(await ml(h)).toBe(2.5);
    expect(await row(h, eid(1))).toMatchObject({ dirty: 1 });
    expect((await noticesOf(h, 'changed'))[0]).toMatchObject({ key: notice.key, other: notice.other });
    await undo!(); // a second tap adds nothing
    expect(await h.sync.notices()).toHaveLength(1);
  });

  test.each([
    ['at once', false],
    ['after a sync', true],
  ])('D-07 D-05 "Bring back" undone %s: the copy is deleted and the notice is back', async (_n, synced) => {
    const h = await connectedPhone();
    const notice = await deletedOne(h);
    const undo = await h.sync.answer(notice.key, 'bring-back', notice.version);
    const copy = (await entries(h)).find((e) => e.deleted === 0)!;
    if (synced) await sync(h);
    await undo!();
    expect((await entries(h)).map((e) => [e.id === copy.id ? 'copy' : 'first', e.deleted]).sort()).toEqual([['copy', 1], ['first', 1]]);
    const [again] = await noticesOf(h, 'deleted');
    expect(again!.answers).toEqual(['ok', 'bring-back']);
  });

  test('D-07 an OK undone: the notice is back, and it is listed once when the server says it again', async () => {
    const h = await connectedPhone();
    const notice = await deletedOne(h);
    const undo = await h.sync.answer(notice.key, 'ok', notice.version);
    await undo!();
    await pull(h, [{ rev: R(2), record: dose(1, 2.5, { deleted: 1 }) }]);
    expect(await noticesOf(h, 'deleted')).toHaveLength(1);
  });

  /** A sync brings a newer version of the entry. */
  const newer = (h: Phone, over: Rec) => pull(h, [{ rev: R(2000), record: dose(1, 3, over) }]);

  test.each([
    ['changed', {}, ['keep', 'use-other']],
    ['deleted', { deleted: 1 }, ['keep', 'bring-back']],
  ])('D-07 N-09 "Keep as it is", then a sync %s the entry: Undo brings the other version back', async (_n, over, answers) => {
    const { h, notice } = await correctedHere();
    const undo = await h.sync.answer(notice.key, 'keep', notice.version);
    await newer(h, over);
    const entry = await row(h, eid(1));
    await undo!();
    expect(await row(h, eid(1))).toEqual(entry);
    const [again] = await noticesOf(h, 'changed');
    expect(again).toMatchObject({ key: notice.key, other: notice.other, answers });
    expect(again!.current).toMatchObject({ details: { dose: { value: 3 } } });
  });

  test('D-07 "Use the other version", then a sync changes the entry: it is left, and both earlier versions are listed', async () => {
    const { h, notice } = await correctedHere();
    const undo = await h.sync.answer(notice.key, 'use-other', notice.version);
    await sync(h);
    await newer(h, {});
    const entry = await row(h, eid(1));
    await expect(undo!()).rejects.toMatchObject({ reason: 'undo-changed' });
    expect(await row(h, eid(1))).toEqual(entry);
    const listed = await noticesOf(h, 'changed');
    const doses = listed.map((n) => (n.other!.details as { dose: { value: number } }).dose.value);
    expect(doses.sort()).toEqual([2.5, 5]); // the other version, and the one the answer wrote over
    const [first] = listed.filter((n) => n.key === notice.key);
    expect(first!.answers).toEqual(['keep', 'use-other']);
    await expect(undo!()).resolves.toBeUndefined(); // a second tap adds nothing
    expect(await noticesOf(h, 'changed')).toHaveLength(2);
  });

  test('D-07 the copy changed since "Bring back": it stays, and the notice is listed again', async () => {
    const h = await connectedPhone();
    const notice = await deletedOne(h);
    const undo = await h.sync.answer(notice.key, 'bring-back', notice.version);
    const copy = (await entries(h)).find((e) => e.deleted === 0)!;
    await h.entries.update(String(copy.id), { comment: 'edited since' });
    const before = await entries(h);
    await expect(undo!()).rejects.toMatchObject({ reason: 'undo-changed' });
    expect(await entries(h)).toEqual(before);
    const [again] = await noticesOf(h, 'deleted');
    expect(again).toMatchObject({ key: notice.key, answers: ['ok'] }); // no second dose while the copy is live
  });
});

describe('F-04 a second timer', () => {
  const sleeping = (over: Rec = {}) => fSleep(1, { start: NOW - 60 * MIN, end: null, endZone: null, running: 1, ...over });
  const stopped = () => fSleep(1, { start: NOW - 60 * MIN, end: NOW - 30 * MIN, running: 0 });
  /** Running here; the other version is stopped. */
  async function stoppedElsewhere() {
    const h = await connectedPhone();
    await putSynced(h, sleeping(), R(1));
    const sent = await prepare(h);
    await h.sync.apply(sent, fetched(sent, [], { beaten: [{ table: 'entries', id: eid(1), rev: R(2), record: stopped() }] }));
    return { h, notice: (await noticesOf(h, 'changed'))[0]! };
  }
  test('F-04 D-07 Undo would set a timer going beside another: refused, nothing written', async () => {
    const { h, notice } = await stoppedElsewhere();
    const undo = await h.sync.answer(notice.key, 'use-other', notice.version);
    await put(h, fSleep(2, { start: NOW - MIN, end: null, endZone: null, running: 1 }));
    const before = await dump(h);
    await expect(undo!()).rejects.toMatchObject({ reason: 'timer-running' });
    expect(await dump(h)).toEqual(before);
  });

  test('F-04 "Bring back" of a running timer is refused while another runs', async () => {
    const h = await connectedPhone();
    await putSynced(h, fDiaper(3), R(1));
    await h.db.deviceMeta.put({
      key: 'syncNotices',
      value: { list: [{ key: 'n', keys: ['n'], type: 'changed', table: 'entries', id: eid(1), medicine: false, other: sleeping() }], answered: [] },
    });
    await putSynced(h, sleeping({ deleted: 1 }), R(2));
    await put(h, fSleep(2, { start: NOW - MIN, end: null, endZone: null, running: 1 }));
    const before = await dump(h);
    await expect(h.sync.answer('n', 'bring-back')).rejects.toMatchObject({ reason: 'timer-running' });
    expect(await dump(h)).toEqual(before);
  });
});

describe('D-05 Bring back while a copy is live, and Undo of a delete never synced', () => {
  test('D-05 a deleted notice offers no Bring back while a copy is live', async () => {
    const h = await connectedPhone();
    await deletedOne(h);
    await put(h, dose(2, 2.5));
    await h.db.sharedSettings.add({ key: `pair:back:${eid(1)}:${eid(2)}`, value: true, schemaVersion: 4, updatedAt: NOW, rev: null, dirty: 1, localSeq: 1 } as never);
    const [notice] = await noticesOf(h, 'deleted');
    expect(notice!.answers).toEqual(['ok']);
    await expect(h.sync.answer(notice!.key, 'bring-back')).rejects.toMatchObject({ reason: 'entry-changed' });
  });

  test('D-05 SYNC-04 a connected phone undoes the delete of an entry with rev null with a copy', async () => {
    const h = await connectedPhone();
    await put(h, fDiaper(1));
    const { undo } = await h.entries.softDelete(eid(1));
    await h.entries.undoLast(undo);
    const all = await entries(h);
    expect(all.find((e) => e.id === eid(1))).toMatchObject({ deleted: 1, rev: null });
    expect(all.filter((e) => e.deleted === 0)).toHaveLength(1);
  });
});

describe('F-09 the way back to an id of its own', () => {
  const OTHER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  test('F-09 a new id before connecting: every entry stays, what was logged here gets the new id, and it is still sent', async () => {
    const h = await openPhone();
    await h.sync.takeDeviceId(OTHER_ID);
    await h.entries.create({ kind: 'diaper', details: { type: 'wet' } } as never);
    const before = (await dump(h)).entries;
    await h.sync.newDeviceId();
    const id = h.deps.deviceId;
    expect(id).not.toBe(OTHER_ID);
    expect((await h.db.deviceMeta.get('deviceId'))!.value).toBe(id);
    // Only the author changes, as an ordinary edit (D-12, below).
    expect((await dump(h)).entries).toEqual(
      before.map((e) => ({ ...e, createdBy: id, dirty: 1, localSeq: (e.localSeq as number) + 1, updatedAt: expect.any(Number) })),
    );
    await h.sync.connect({ token: TOKEN, deviceId: id, server: SERVER });
    expect((await prepare(h)).request.push.map((i) => i.table)).toContain('entries');
  });

  test('F-09 refused once the phone has been connected', async () => {
    const h = await connectedPhone();
    const id = h.deviceId;
    await expect(h.sync.newDeviceId()).rejects.toThrow();
    expect(h.deps.deviceId).toBe(id);
  });
});

describe('D-12 a wrong "Yes", then a new id: what was logged here is this phone\'s again', () => {
  const OTHER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  /** A backup of the other phone, imported with Yes (`take`) or later, without the question. */
  async function importOthers(h: Phone, n: number, take: boolean) {
    const file = makeFile({ entries: [fDiaper(n, { createdBy: OTHER_ID })], places: [], sharedSettings: [] });
    const checked = checkImportText(text(file), { limits: 'none' });
    if (!checked.ok) throw new Error('fixture refused');
    const backup = createBackupRepository(h.db, h.deps);
    const plan = await backup.planImport(checked.checked);
    if (!plan.ok) throw new Error('plan refused');
    const within = take ? () => h.sync.takeDeviceIdWithin(OTHER_ID) : undefined;
    expect((await backup.applyImport(checked.checked, plan.plan, text(file).length, within)).ok).toBe(true);
  }
  const DOSE = { medicineName: 'Tylenol', medicineProductId: null, dose: { value: 2.5, unit: 'ml' }, temperatureEntryId: null };
  const logDose = async (h: Phone) => (await h.entries.create({ kind: 'medicine', details: DOSE } as never)).entry;

  test.each([
    ['', 0],
    [', the clock set back in between', -3_600_000],
  ])('D-12 the same dose from the other phone is asked about%s', async (_n, shift) => {
    const h = await openPhone();
    await importOthers(h, 1, true);
    h.clock.advance(shift);
    const here = await logDose(h);
    await h.sync.newDeviceId();
    const own = h.deps.deviceId;
    expect(await row(h, here.id)).toMatchObject({ createdBy: own, rev: null, dirty: 1 });
    await h.sync.connect({ token: TOKEN, deviceId: own, server: SERVER });
    await pull(h, [{ rev: R(1), record: dose(2, 2.5, { createdBy: OTHER_ID, start: here.start + 2 * MIN, createdAt: here.start + 2 * MIN, updatedAt: here.start + 2 * MIN }) }]);
    const asked = await h.entries.questions();
    expect(asked.map((q) => [q.ask, q.a.entry.kind])).toEqual([['twice', 'medicine']]);
  });

  test('D-12 F-09 what came in by import keeps its author, also from a later import', async () => {
    const h = await openPhone();
    await importOthers(h, 1, true);
    await importOthers(h, 3, false);
    const here = await logDose(h);
    await h.sync.newDeviceId();
    for (const id of [eid(1), eid(3)]) expect(await row(h, id)).toMatchObject({ createdBy: OTHER_ID });
    expect(await row(h, here.id)).toMatchObject({ createdBy: h.deps.deviceId });
    expect((await h.db.deviceMeta.get('takenId'))!.value).toBeNull();
  });

  test('D-12 F-09 an import after a new id works and notes nothing as taken', async () => {
    const h = await openPhone();
    await importOthers(h, 1, true);
    await h.sync.newDeviceId();
    await importOthers(h, 3, false);
    expect(await row(h, eid(3))).toMatchObject({ createdBy: OTHER_ID });
    expect((await h.db.deviceMeta.get('takenId'))!.value).toBeNull();
  });
});

describe('D-06 the number waiting, above 500', () => {
  test('D-06 the app\'s own untouched Home and time zone are not counted', async () => {
    const h = await connectedPhone();
    for (let n = 1; n <= 501; n++) await put(h, fDiaper(n));
    expect((await h.db.places.get('home'))!.dirty).toBe(1); // the harness has them, unsent
    expect((await h.db.sharedSettings.get('homeZone'))!.dirty).toBe(1);
    expect(await h.sync.waiting()).toBe(501);
  });
});

describe('D-07 an Undo forgets that the notice was answered', () => {
  test('D-07 the server\'s next word of the same version is not dropped as answered', async () => {
    const { h, notice } = await correctedHere();
    const undo = await h.sync.answer(notice.key, 'keep', notice.version);
    const said = async () => ((await h.db.deviceMeta.get('syncNotices'))!.value as { answered: string[] }).answered;
    expect(await said()).toContain(notice.key);
    await undo!();
    expect(await said()).not.toContain(notice.key);
  });
});
