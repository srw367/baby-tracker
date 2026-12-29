// #230 point 1 (sync-and-server.md 4.2): an entry written by a phone whose clock is ahead starts, or was created, in this
// phone's future. It can still be edited, stopped, switched, deleted and undone, and nothing else changes.
//
// Hand-calculated times (UTC): NOW = 2027-01-16T03:00Z (10:00 PM EST on 15 Jan), this phone's clock.
// AHEAD = NOW + 40 min = 03:40Z, stamped by the other phone. PAST = NOW - 2 h = 01:00Z.
import { describe, expect, test } from 'vitest';
import { ValidationError } from '../../../src/repo/errors';
import { rawGet, rawPut } from '../../fixtures/backup-harness';
import {
  HOUR, MIN, NOW, NY, fBottle, fDiaper, fPlace, fRunningSleep, fSleep, fSolids, stored, type Rec, eid, PLACE_ID,
} from '../../fixtures/export-builders';
import { fGrowth, fOuting, fRunningOuting } from '../../fixtures/growth-outing';
import { openHarness, type Harness } from '../../fixtures/harness';
import { medicine, temperature } from '../../fixtures/phase-1b';

const AHEAD = NOW + 40 * MIN;
const ID = eid(1);
const stamped = (at: number) => ({ start: at, createdAt: at, updatedAt: at });

async function seeded(rec: Rec, now = NOW): Promise<Harness> {
  const h = await openHarness({ now });
  await rawPut(h.factory, h.name, 'entries', stored(rec));
  return h;
}
const row = async (h: Harness, id = ID) => (await rawGet(h.factory, h.name, 'entries', id)) as Rec;

const seg = (side: 'left' | 'right', start: number, end: number | null) => ({ side, start, startZone: NY, end, endZone: end === null ? null : NY });
const segs = (r: Rec) => (r.details as { segments: unknown[] }).segments;
/** A running breast feed on the left, started AHEAD on the other phone. */
const aheadFeed = (): Rec =>
  fDiaper(1, { kind: 'feed', running: 1, ...stamped(AHEAD), details: { method: 'breast', segments: [seg('left', AHEAD, null)] } });
/** Started on this phone's past (PAST); the other phone switched to the right AHEAD. */
const switchedAhead = (): Rec =>
  fDiaper(1, {
    kind: 'feed',
    running: 1,
    start: NOW - 10 * MIN,
    details: { method: 'breast', segments: [seg('left', NOW - 10 * MIN, AHEAD), seg('right', AHEAD, null)] },
  });

describe('F-04.61 Stop never ends a timer before it started', () => {
  const kinds: Array<[string, Rec]> = [
    ['sleep', fRunningSleep(1, stamped(AHEAD))],
    ['walk', fRunningOuting(1, 'walk', stamped(AHEAD))],
  ];
  for (const [name, rec] of kinds) {
    for (const [how, at] of [['with no time (Home card)', undefined], ['with the tap time (running screen)', NOW]] as const) {
      test(`F-04.61 D-04 a ${name} that started 40 min ahead of this clock stops ${how}: end = start`, async () => {
        const h = await seeded(rec);
        const { entry } = await h.entries.stopTimer(ID, at);
        expect(entry).toMatchObject({ running: 0, start: AHEAD, end: AHEAD, endZone: NY, createdAt: AHEAD, updatedAt: AHEAD });
        expect(await row(h)).toMatchObject({ running: 0, end: AHEAD, updatedAt: AHEAD, localSeq: 2 });
      });
    }
  }

  test('F-04.61 a start only 3 min ahead (inside the 5 min allowance) also stops, at the start', async () => {
    const h = await seeded(fRunningSleep(1, stamped(NOW + 3 * MIN)));
    const { entry } = await h.entries.stopTimer(ID, NOW);
    expect(entry).toMatchObject({ end: NOW + 3 * MIN, running: 0 });
  });

  test('F-04.62 a breast feed that started ahead: Stop closes the open side at its start, and the entry mirrors it', async () => {
    const h = await seeded(aheadFeed());
    const { entry } = await h.entries.stopTimer(ID);
    expect(entry).toMatchObject({ running: 0, start: AHEAD, end: AHEAD, updatedAt: AHEAD });
    expect(segs(await row(h))).toEqual([seg('left', AHEAD, AHEAD)]);
  });

  test('F-04.62 only the current side started ahead: Stop ends that side at its start, and the earlier side is kept', async () => {
    const h = await seeded(switchedAhead());
    const { entry } = await h.entries.stopTimer(ID, NOW);
    expect(entry).toMatchObject({ start: NOW - 10 * MIN, end: AHEAD, running: 0 });
    expect(segs(await row(h))).toEqual([seg('left', NOW - 10 * MIN, AHEAD), seg('right', AHEAD, AHEAD)]);
  });
});

describe('F-04.63 Switch never ends a side before it started', () => {
  const ways: Array<[string, (h: Harness) => Promise<unknown>]> = [
    ['switchSide()', (h) => h.entries.switchSide(ID)],
    ['switchSide(tap time)', (h) => h.entries.switchSide(ID, NOW)],
    ['switchSideTo(right, tap time)', (h) => h.entries.switchSideTo(ID, 'right', NOW)],
  ];
  for (const [name, act] of ways) {
    test(`F-04.63 a feed that started ahead: ${name} ends the left side and starts the right at the left's start`, async () => {
      const h = await seeded(aheadFeed());
      await act(h);
      const r = await row(h);
      expect(segs(r)).toEqual([seg('left', AHEAD, AHEAD), seg('right', AHEAD, null)]);
      expect(r).toMatchObject({ running: 1, end: null, updatedAt: AHEAD, localSeq: 2 });
    });
  }

  test('F-04.63 only the current side started ahead: a switch ends it at its start', async () => {
    const h = await seeded(switchedAhead());
    await h.entries.switchSideTo(ID, 'left', NOW);
    expect(segs(await row(h))).toEqual([seg('left', NOW - 10 * MIN, AHEAD), seg('right', AHEAD, AHEAD), seg('left', AHEAD, null)]);
  });

  test('F-04.63 switch, switch again and Stop on a feed that started ahead: every side has zero length, nothing is refused', async () => {
    const h = await seeded(aheadFeed());
    await h.entries.switchSide(ID);
    await h.entries.switchSide(ID);
    const { entry } = await h.entries.stopTimer(ID);
    expect(entry).toMatchObject({ start: AHEAD, end: AHEAD, running: 0 });
    expect(segs(await row(h))).toEqual([seg('left', AHEAD, AHEAD), seg('right', AHEAD, AHEAD), seg('left', AHEAD, AHEAD)]);
  });
});

describe('F-04.64 ordinary timers behave exactly as before', () => {
  test('F-04.64 D-10 a sleep over the spring-forward night (11 PM EST to 7 AM EDT) stops at now: 7 h', async () => {
    const start = Date.UTC(2027, 2, 14, 4, 0); // 11 PM EST on 13 Mar
    const h = await openHarness({ now: start });
    const { entry } = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    h.clock.set(Date.UTC(2027, 2, 14, 11, 0)); // 7 AM EDT
    const done = await h.entries.stopTimer(entry.id);
    expect(done.entry.end! - done.entry.start).toBe(7 * HOUR);
    expect(done.entry.updatedAt).toBe(Date.UTC(2027, 2, 14, 11, 0));
  });

  test('F-04.64 a switch and a Stop use the tap time and updatedAt is now', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    await h.entries.switchSideTo(entry.id, 'right', NOW + 8 * MIN);
    const done = await h.entries.stopTimer(entry.id, NOW + 9 * MIN);
    expect(segs(await row(h, entry.id))).toEqual([seg('left', NOW, NOW + 8 * MIN), seg('right', NOW + 8 * MIN, NOW + 9 * MIN)]);
    expect(done.entry.updatedAt).toBe(NOW + 10 * MIN);
  });
});

// ---------------------------------------------------------------- edits and deletes

const AHEAD_ENTRIES: Array<[string, () => Rec]> = [
  ['diaper', () => fDiaper(1, stamped(AHEAD))],
  ['bottle', () => fBottle(1, stamped(AHEAD))],
  ['solids', () => fSolids(1, stamped(AHEAD))],
  ['stopped sleep', () => fSleep(1, { ...stamped(AHEAD), end: AHEAD + HOUR })],
  ['stopped breast feed', () => fDiaper(1, { kind: 'feed', ...stamped(AHEAD), end: AHEAD + 10 * MIN, endZone: NY, details: { method: 'breast', segments: [seg('left', AHEAD, AHEAD + 10 * MIN)] } })],
  ['weight and height', () => fGrowth(1, {}, stamped(AHEAD))],
  ['stopped walk', () => fOuting(1, 'walk', stamped(AHEAD))],
  ['medicine', () => medicine(1, { medicineName: 'Tylenol', medicineProductId: null }, stamped(AHEAD))],
  ['temperature', () => temperature(1, {}, stamped(AHEAD))],
  ['running sleep', () => fRunningSleep(1, stamped(AHEAD))],
  ['running breast feed', aheadFeed],
];

describe('F-07.64 an entry that lies ahead of this clock can be edited and deleted', () => {
  for (const [name, make] of AHEAD_ENTRIES) {
    test(`F-07.64 F-08 ${name}: a comment is saved, updatedAt = createdAt, and no stored time moves`, async () => {
      const h = await seeded(make());
      const before = await row(h);
      await h.entries.update(ID, { comment: 'note' });
      expect(await row(h)).toEqual({ ...before, comment: 'note', updatedAt: AHEAD, localSeq: 2 });
    });

    test(`F-07.64 D-05 ${name}: Delete keeps the record, then restore brings it back; updatedAt = createdAt`, async () => {
      const h = await seeded(make());
      const before = await row(h);
      await h.entries.softDelete(ID);
      expect(await row(h)).toEqual({ ...before, deleted: 1, updatedAt: AHEAD, localSeq: 2 });
      await h.entries.restore(ID);
      expect(await row(h)).toEqual({ ...before, updatedAt: AHEAD, localSeq: 3 });
    });
  }

  test('F-07.65 F-16 the location and the details of an entry ahead are saved', async () => {
    const h = await seeded(fDiaper(1, stamped(AHEAD)));
    await h.entries.update(ID, { location: { placeId: null, name: 'Park' }, details: { type: 'both' } });
    expect(await row(h)).toMatchObject({ location: { placeId: null, name: 'Park' }, details: { type: 'both' }, start: AHEAD, updatedAt: AHEAD });
  });

  test('F-07.65 F-15 the put-down rating of a sleep ahead is saved (updateSleepDetails)', async () => {
    const h = await seeded(fRunningSleep(1, stamped(AHEAD)));
    await h.entries.updateSleepDetails(ID, { rating: 4 });
    expect(await row(h)).toMatchObject({ details: { rating: 4 }, start: AHEAD, updatedAt: AHEAD });
  });

  test('F-07.66 only createdAt is ahead (start in the past): edit and delete pass, updatedAt = createdAt', async () => {
    const h = await seeded(fDiaper(1, { start: NOW - HOUR, createdAt: AHEAD, updatedAt: AHEAD }));
    await h.entries.update(ID, { comment: 'note' });
    expect(await row(h)).toMatchObject({ comment: 'note', start: NOW - HOUR, createdAt: AHEAD, updatedAt: AHEAD });
    await h.entries.softDelete(ID);
    expect(await row(h)).toMatchObject({ deleted: 1, updatedAt: AHEAD });
  });

  test('F-07.66 only the start is ahead (created in the past): updatedAt is now', async () => {
    const h = await seeded(fDiaper(1, { start: AHEAD, createdAt: NOW - HOUR, updatedAt: NOW - HOUR }));
    await h.entries.update(ID, { comment: 'note' });
    expect(await row(h)).toMatchObject({ start: AHEAD, updatedAt: NOW });
  });

  test('F-07.67 a side of a stopped feed ahead can be changed: the unchanged times are not "in the future"', async () => {
    const make = AHEAD_ENTRIES.find(([n]) => n === 'stopped breast feed')![1];
    const h = await seeded(make());
    await h.entries.update(ID, { details: { method: 'breast', segments: [seg('right', AHEAD, AHEAD + 10 * MIN)] } });
    expect(await row(h)).toMatchObject({ start: AHEAD, end: AHEAD + 10 * MIN, updatedAt: AHEAD, details: { segments: [{ side: 'right' }] } });
  });

  test('F-07.67 a patch that repeats the stored start and end of a feed ahead, with a comment, is saved', async () => {
    const make = AHEAD_ENTRIES.find(([n]) => n === 'stopped breast feed')![1];
    const h = await seeded(make());
    await h.entries.update(ID, { start: AHEAD, end: AHEAD + 10 * MIN, comment: 'note' });
    expect(await row(h)).toMatchObject({ comment: 'note', start: AHEAD, end: AHEAD + 10 * MIN });
  });
});

describe('F-06.42 a parent still cannot set a time in the future', () => {
  const cases: Array<[string, () => Rec, Record<string, unknown>]> = [
    ['start of a diaper ahead moved further ahead', () => fDiaper(1, stamped(AHEAD)), { start: AHEAD + HOUR }],
    ['start of an ordinary diaper moved ahead', () => fDiaper(1), { start: NOW + 6 * MIN }],
    ['end of a sleep ahead moved further ahead', () => fSleep(1, { ...stamped(AHEAD), end: AHEAD + HOUR }), { end: AHEAD + 2 * HOUR }],
    ['end of a feed ahead moved further ahead', AHEAD_ENTRIES.find(([n]) => n === 'stopped breast feed')![1], { end: AHEAD + 20 * MIN }],
    ['start of a running sleep ahead moved further ahead', () => fRunningSleep(1, stamped(AHEAD)), { start: AHEAD + HOUR }],
  ];
  for (const [name, make, patch] of cases) {
    test(`F-06.42 ${name} is refused as "future" and nothing is written`, async () => {
      const h = await seeded(make());
      const before = await row(h);
      const e = await h.entries.update(ID, patch).then(() => null, (x: unknown) => x);
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).issues.map((i) => i.code)).toContain('future');
      expect(await row(h)).toEqual(before);
    });
  }

  test('F-06.42 a start ahead can be moved to a past time', async () => {
    const h = await seeded(fRunningSleep(1, stamped(AHEAD)));
    await h.entries.update(ID, { start: NOW - HOUR });
    expect(await row(h)).toMatchObject({ start: NOW - HOUR, createdAt: AHEAD, updatedAt: AHEAD });
  });

  test('F-06.42 the start of a stopped sleep ahead moves to a past time; its untouched end stays ahead', async () => {
    const h = await seeded(fSleep(1, { ...stamped(AHEAD), end: AHEAD + HOUR }));
    await h.entries.update(ID, { start: NOW - HOUR });
    expect(await row(h)).toMatchObject({ start: NOW - HOUR, end: AHEAD + HOUR });
  });
});

describe('N-09.31 Undo works on an entry that lies ahead of this clock', () => {
  test('N-09.31 undo of an edit', async () => {
    const h = await seeded(fDiaper(1, stamped(AHEAD)));
    const before = await row(h);
    const { undo } = await h.entries.update(ID, { comment: 'note' });
    await h.entries.undoLast(undo);
    expect(await row(h)).toEqual({ ...before, localSeq: 3 });
  });

  test('N-09.31 undo of a delete', async () => {
    const h = await seeded(fDiaper(1, stamped(AHEAD)));
    const { undo } = await h.entries.softDelete(ID);
    await h.entries.undoLast(undo);
    expect(await row(h)).toMatchObject({ deleted: 0, updatedAt: AHEAD, localSeq: 3 });
  });

  test('N-09.31 undo of a Stop starts the timer again', async () => {
    const h = await seeded(fRunningSleep(1, stamped(AHEAD)));
    const { undo } = await h.entries.stopTimer(ID);
    await h.entries.undoLast(undo);
    expect(await row(h)).toMatchObject({ running: 1, end: null, start: AHEAD, updatedAt: AHEAD });
  });

  test('N-09.31 undo of a Switch', async () => {
    const h = await seeded(aheadFeed());
    const { undo } = await h.entries.switchSide(ID);
    await h.entries.undoLast(undo);
    expect(segs(await row(h))).toEqual([seg('left', AHEAD, null)]);
  });

  test('N-09.31 undo of a create made while this clock was later than now is now (clock moved back)', async () => {
    const h = await openHarness({ now: AHEAD });
    const { entry, undo } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    h.clock.set(NOW);
    await h.entries.undoLast(undo);
    expect(await row(h, entry.id)).toMatchObject({ deleted: 1, createdAt: AHEAD, updatedAt: AHEAD });
  });
});

describe('F-16.74 a place created by a clock ahead of this one', () => {
  const place = () => stored(fPlace(PLACE_ID, 'Park', { createdAt: AHEAD, updatedAt: AHEAD }));
  const read = async (h: Harness) => (await rawGet(h.factory, h.name, 'places', PLACE_ID)) as Rec;

  test('F-16.74 can be renamed; updatedAt = createdAt', async () => {
    const h = await openHarness();
    await rawPut(h.factory, h.name, 'places', place());
    await h.settings.renamePlace(PLACE_ID, 'Garden');
    expect(await read(h)).toMatchObject({ name: 'Garden', createdAt: AHEAD, updatedAt: AHEAD, localSeq: 2 });
  });

  test('F-16.74 D-05 can be removed; updatedAt = createdAt', async () => {
    const h = await openHarness();
    await rawPut(h.factory, h.name, 'places', place());
    await h.settings.removePlace(PLACE_ID);
    expect(await read(h)).toMatchObject({ deleted: 1, updatedAt: AHEAD });
  });
});

