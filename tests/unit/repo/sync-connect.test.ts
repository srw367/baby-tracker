// Piece 6 (#253): what an answer to a notice or an Undo does once a phone is connected, and when the older questions
// are searched for again. The server's answers are written by hand. Made-up data only.
import { describe, expect, test, vi } from 'vitest';
import { createSyncRepository } from '../../../src/repo/sync';
import { noticeVm } from '../../../src/ui/view/sync-vm';
import { MIN, NOW } from '../../fixtures/builders';
import { eid, fDiaper, type Rec } from '../../fixtures/export-builders';
import { medicine } from '../../fixtures/phase-1b';
import { connectedPhone, dump, fetched, noticesOf, openPhone, prepare, pull, put, putSynced, R, row, type Phone } from '../../fixtures/sync';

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
