// listByDay: the timeline query of a home-zone day (design 4.2, 6.2; F-11 data side,
// D-11 home zone, D-05.2 deleted hidden, ADR 0007: the day is computed at read time).
//
// Home zone is America/New_York (the seeded default) unless a test changes it.
// Hand-calculated reference instants (EST = UTC-5):
//   home day 2027-01-15 = [2027-01-15T05:00Z, 2027-01-16T05:00Z)   (00:00 EST to 00:00 EST)
//   home day 2027-01-14 = [2027-01-14T05:00Z, 2027-01-15T05:00Z)
// Tests call listDay(), which passes the current homeZone setting both as the
// second argument (design 6.2) and, if the repository reads it itself, from settings.
import { describe, expect, test } from 'vitest';
import { CHI, HOUR, ID1, ID2 } from '../../fixtures/builders';
import { listDay, openHarness, synced } from '../../fixtures/harness';
import type { UuidSource } from '../../fixtures/harness';

const at = (iso: string): number => Date.parse(iso);
const NY = 'America/New_York';
const LA = 'America/Los_Angeles';
const IST = 'Asia/Kolkata';
const nap = { type: 'nap' as const, rating: null, settleMinutes: null };
const night = { type: 'night' as const, rating: null, settleMinutes: null };
const wet = { type: 'wet' as const };

// "Now" for tests that only look at completed entries: well after every instant used.
const LATER = at('2027-01-16T12:00:00Z');

const ids = (es: Array<{ id: string }>): string[] => es.map((e) => e.id);

describe('F-11.1 listByDay returns the entries of a home-zone day', () => {
  test('F-11.1 an empty day (and a day with no data at all) returns []', async () => {
    const h = await openHarness({ now: LATER });
    expect(await listDay(h, '2027-01-15')).toEqual([]);
    await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T15:00:00Z') });
    expect(await listDay(h, '2027-01-14')).toEqual([]);
    expect(await listDay(h, '2027-01-16')).toEqual([]);
  });

  test('F-11.1 point entries of the day come back sorted by start (created out of order)', async () => {
    const h = await openHarness({ now: LATER });
    // 15:00Z = 10:00 AM EST, 10:00Z = 5:00 AM EST, 23:00Z = 6:00 PM EST: all on 15 Jan
    const c = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T23:00:00Z') });
    const a = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T10:00:00Z') });
    const b = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T15:00:00Z') });
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([a.entry.id, b.entry.id, c.entry.id]);
  });

  test('F-11.1 the day is half-open: its first ms is in, the last ms of the day before is out, the first ms of the next day is out', async () => {
    const h = await openHarness({ now: LATER });
    // 14 Jan ends / 15 Jan starts at 05:00:00.000Z; 15 Jan ends / 16 Jan starts at 2027-01-16T05:00:00.000Z
    const lastOf14 = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T04:59:59.999Z') });
    const firstOf15 = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T05:00:00.000Z') });
    const lastOf15 = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-16T04:59:59.999Z') });
    const firstOf16 = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-16T05:00:00.000Z') });
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([lastOf14.entry.id]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([firstOf15.entry.id, lastOf15.entry.id]);
    expect(ids(await listDay(h, '2027-01-16'))).toEqual([firstOf16.entry.id]);
  });

  test('F-11.1 equal starts sort by createdAt, then by id', async () => {
    const issued = [ID2, ID1, '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];
    let n = 0;
    const uuids: UuidSource = { issued: [], next: () => issued[n++]! };
    const h = await openHarness({ now: LATER, uuids });
    const start = at('2027-01-15T15:00:00Z');
    // 1st: id ID2 at t0; 2nd: id ID1 at t0 (same createdAt, smaller id); 3rd: at t0 + 1 s; 4th: at t0 + 2 s
    const first = await h.entries.create({ kind: 'diaper', details: wet, start });
    const second = await h.entries.create({ kind: 'diaper', details: wet, start });
    h.clock.advance(1000);
    const third = await h.entries.create({ kind: 'diaper', details: wet, start });
    h.clock.advance(1000);
    const fourth = await h.entries.create({ kind: 'diaper', details: wet, start });
    expect(first.entry.id).toBe(ID2);
    expect(second.entry.id).toBe(ID1);
    // same start, same createdAt: ID1 < ID2 so ID1 first; then later createdAt in order
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([ID1, ID2, third.entry.id, fourth.entry.id]);
  });

  test('F-11.1 every kind of entry is listed: diaper, bottle, breast feed and sleep', async () => {
    const h = await openHarness({ now: LATER });
    const d = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T13:00:00Z') });
    const bo = await h.entries.create({
      kind: 'feed',
      details: { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } },
      start: at('2027-01-15T14:00:00Z'),
    });
    const br = await h.entries.create({
      kind: 'feed',
      details: {
        method: 'breast',
        segments: [{ side: 'left', start: at('2027-01-15T15:00:00Z'), end: at('2027-01-15T15:10:00Z') }],
      },
    });
    const s = await h.entries.create({ kind: 'sleep', details: nap, start: at('2027-01-15T16:00:00Z'), end: at('2027-01-15T17:00:00Z') });
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([d.entry.id, bo.entry.id, br.entry.id, s.entry.id]);
  });

  test('F-11.1 the returned entries are the synced shape, equal to get() (no dirty or localSeq)', async () => {
    const h = await openHarness({ now: LATER });
    const { entry } = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T15:00:00Z') });
    const [listed] = await listDay(h, '2027-01-15');
    expect(listed).toEqual(await h.entries.get(entry.id));
    expect(listed).not.toHaveProperty('dirty');
    expect(listed).not.toHaveProperty('localSeq');
  });

  test('F-11.1 the same list comes back after an app restart', async () => {
    const h0 = await openHarness({ now: LATER });
    const a = await h0.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T15:00:00Z') });
    const b = await h0.entries.create({ kind: 'sleep', details: nap, start: at('2027-01-15T16:00:00Z'), end: at('2027-01-15T17:00:00Z') });
    const h = await h0.reopen();
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([a.entry.id, b.entry.id]);
  });

  test('D-11 / F-11.1 an entry logged in Chicago is placed by the HOME zone: 05:30Z (11:30 PM CST on the 14th) is on 2027-01-15', async () => {
    const h = await openHarness({ now: LATER, zone: CHI });
    const { entry } = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T05:30:00Z') });
    expect(entry.startZone).toBe(CHI);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
    expect(await listDay(h, '2027-01-14')).toEqual([]);
  });

  test('D-10 / F-11.1 the 23 h spring-forward day 2027-03-14 ends at 2027-03-15T04:00Z: 03:30Z is in, 04:00Z is out', async () => {
    const h = await openHarness({ now: at('2027-03-16T00:00:00Z') });
    const inside = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-03-15T03:30:00Z') }); // 11:30 PM EDT on the 14th
    const outside = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-03-15T04:00:00Z') }); // 12:00 AM EDT on the 15th
    const gapDay = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-03-14T07:30:00Z') }); // 3:30 AM EDT
    expect(ids(await listDay(h, '2027-03-14'))).toEqual([gapDay.entry.id, inside.entry.id]);
    expect(ids(await listDay(h, '2027-03-15'))).toEqual([outside.entry.id]);
  });

  test('D-10 / F-11.1 the 25 h fall-back day 2027-11-07 ends at 2027-11-08T05:00Z: 04:30Z (11:30 PM EST on the 7th) is in, 05:00Z (12:00 AM on the 8th) is out', async () => {
    const h = await openHarness({ now: at('2027-11-09T00:00:00Z') });
    const lateOn7 = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-11-08T04:30:00Z') }); // 11:30 PM EST on the 7th
    const earlyOn8 = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-11-08T05:00:00Z') }); // 12:00 AM EST on the 8th
    const earlyOn7 = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-11-07T04:00:00Z') }); // 12:00 AM EDT on the 7th
    const lateOn6 = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-11-07T03:59:00Z') }); // 11:59 PM EDT on the 6th
    expect(ids(await listDay(h, '2027-11-07'))).toEqual([earlyOn7.entry.id, lateOn7.entry.id]);
    expect(ids(await listDay(h, '2027-11-08'))).toEqual([earlyOn8.entry.id]);
    expect(ids(await listDay(h, '2027-11-06'))).toEqual([lateOn6.entry.id]);
  });
});

describe('F-11.2 intervals that cross midnight appear on both days', () => {
  test('F-11.2 a sleep from 9 PM to 6 AM (02:00Z-11:00Z on 15 Jan = 9 PM EST on the 14th to 6 AM EST on the 15th) is on both days', async () => {
    const h = await openHarness({ now: LATER });
    const { entry } = await h.entries.create({ kind: 'sleep', details: night, start: at('2027-01-15T02:00:00Z'), end: at('2027-01-15T11:00:00Z') });
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
    expect(await listDay(h, '2027-01-13')).toEqual([]);
    expect(await listDay(h, '2027-01-16')).toEqual([]);
  });

  test('F-11.2 it appears once per day, not twice, and sorts among that day\'s other entries by its start', async () => {
    const h = await openHarness({ now: LATER });
    const s = await h.entries.create({ kind: 'sleep', details: night, start: at('2027-01-15T02:00:00Z'), end: at('2027-01-15T11:00:00Z') });
    const d1 = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T07:00:00Z') }); // 2:00 AM on the 15th
    const d0 = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T01:00:00Z') }); // 8:00 PM on the 14th
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([d0.entry.id, s.entry.id]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([s.entry.id, d1.entry.id]);
  });

  test('F-11.2 a sleep that ends exactly at midnight (21:00-24:00 EST) is on that day only', async () => {
    const h = await openHarness({ now: LATER });
    const { entry } = await h.entries.create({ kind: 'sleep', details: nap, start: at('2027-01-15T02:00:00Z'), end: at('2027-01-15T05:00:00Z') });
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
  });

  test('F-11.2 a sleep that starts exactly at midnight (00:00-02:00 EST) is on the new day only', async () => {
    const h = await openHarness({ now: LATER });
    const { entry } = await h.entries.create({ kind: 'sleep', details: nap, start: at('2027-01-15T05:00:00Z'), end: at('2027-01-15T07:00:00Z') });
    expect(await listDay(h, '2027-01-14')).toEqual([]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
  });

  test('F-11.2 a zero-length sleep at exactly midnight is a point: on the new day only', async () => {
    const h = await openHarness({ now: LATER });
    const t = at('2027-01-15T05:00:00Z');
    const { entry } = await h.entries.create({ kind: 'sleep', details: nap, start: t, end: t });
    expect(await listDay(h, '2027-01-14')).toEqual([]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
  });

  test('F-11.2 a sleep of exactly 24 h that overlaps the day by 1 ms is found (the widened start range reaches 24 h back)', async () => {
    const h = await openHarness({ now: LATER });
    // 2027-01-14T05:00:00.001Z to 2027-01-15T05:00:00.001Z; day 15 Jan starts at 05:00:00.000Z, so 1 ms overlaps it.
    const { entry } = await h.entries.create({
      kind: 'sleep',
      details: night,
      start: at('2027-01-14T05:00:00.001Z'),
      end: at('2027-01-15T05:00:00.001Z'),
    });
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(await listDay(h, '2027-01-16')).toEqual([]);
  });

  test('F-11.2 a sleep of exactly 24 h that ends exactly when the day starts is not on that day', async () => {
    const h = await openHarness({ now: LATER });
    const { entry } = await h.entries.create({
      kind: 'sleep',
      details: night,
      start: at('2027-01-14T05:00:00.000Z'),
      end: at('2027-01-15T05:00:00.000Z'),
    });
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
  });

  test('F-11.2 a breast feed that crosses midnight (left 11:50-12:00 PM, right 12:05-12:20 AM EST) is one entry on both days', async () => {
    const h = await openHarness({ now: LATER });
    const { entry } = await h.entries.create({
      kind: 'feed',
      details: {
        method: 'breast',
        segments: [
          { side: 'left', start: at('2027-01-15T04:50:00Z'), end: at('2027-01-15T05:00:00Z') },
          { side: 'right', start: at('2027-01-15T05:05:00Z'), end: at('2027-01-15T05:20:00Z') },
        ],
      },
    });
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
  });

  test('F-11.2 / D-10 the TZ-04 spring night (22:00 EST to 06:00 EDT) is on 2027-03-13 and 2027-03-14 only', async () => {
    const h = await openHarness({ now: at('2027-03-16T00:00:00Z') });
    const { entry } = await h.entries.create({ kind: 'sleep', details: night, start: at('2027-03-14T03:00:00Z'), end: at('2027-03-14T10:00:00Z') });
    expect(ids(await listDay(h, '2027-03-13'))).toEqual([entry.id]);
    expect(ids(await listDay(h, '2027-03-14'))).toEqual([entry.id]);
    expect(await listDay(h, '2027-03-12')).toEqual([]);
    expect(await listDay(h, '2027-03-15')).toEqual([]);
  });
});

describe('F-11.3 running timers are included', () => {
  test('F-11.3 a sleep timer started two days ago appears today (and on every day in between)', async () => {
    // started 2027-01-13T20:00Z = 3:00 PM EST on the 13th; now = 2027-01-15T14:00Z = 9:00 AM EST on the 15th
    const h = await openHarness({ now: at('2027-01-13T20:00:00Z') });
    const { entry } = await h.entries.startSleep(night);
    h.clock.set(at('2027-01-15T14:00:00Z'));
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]); // today
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(ids(await listDay(h, '2027-01-13'))).toEqual([entry.id]);
    expect(await listDay(h, '2027-01-12')).toEqual([]); // before it started
    expect(await listDay(h, '2027-01-16')).toEqual([]); // not yet reached
  });

  test('F-11.3 a running breast-feed timer started last night (9:00 PM EST) shows on both days', async () => {
    const h = await openHarness({ now: at('2027-01-15T02:00:00Z') });
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.set(at('2027-01-15T14:00:00Z'));
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
  });

  test('F-11.3 a timer follows the clock past home midnight: not on the next day at 10 PM, on it at 12:30 AM', async () => {
    // started 2027-01-15T23:00Z = 6:00 PM EST on the 15th
    const h = await openHarness({ now: at('2027-01-15T23:00:00Z') });
    const { entry } = await h.entries.startSleep(night);
    h.clock.set(at('2027-01-16T03:00:00Z')); // 10:00 PM EST
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
    expect(await listDay(h, '2027-01-16')).toEqual([]);
    h.clock.set(at('2027-01-16T05:30:00Z')); // 12:30 AM EST on the 16th
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
    expect(ids(await listDay(h, '2027-01-16'))).toEqual([entry.id]);
  });

  test('F-11.3 a timer that has not reached midnight is not on a future day', async () => {
    const h = await openHarness({ now: at('2027-01-15T14:00:00Z') });
    await h.entries.startSleep(night);
    h.clock.advance(HOUR);
    expect(await listDay(h, '2027-01-16')).toEqual([]);
  });

  test('F-11.3 a running timer survives an app restart in the list', async () => {
    const h0 = await openHarness({ now: at('2027-01-14T20:00:00Z') });
    const { entry } = await h0.entries.startSleep(nap);
    h0.clock.set(at('2027-01-15T14:00:00Z'));
    const h = await h0.reopen();
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
  });

  test('F-11.3 once stopped, the timer is listed by its end, not by now: stopped at 3:00 PM EST on the 13th it leaves the 15th', async () => {
    const h = await openHarness({ now: at('2027-01-13T20:00:00Z') });
    const { entry } = await h.entries.startSleep(nap);
    h.clock.set(at('2027-01-15T14:00:00Z'));
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
    // correct the end to 2 h after the start (stopTimer(id, at))
    await h.entries.stopTimer(entry.id, at('2027-01-13T22:00:00Z'));
    expect(await listDay(h, '2027-01-15')).toEqual([]);
    expect(await listDay(h, '2027-01-14')).toEqual([]);
    expect(ids(await listDay(h, '2027-01-13'))).toEqual([entry.id]);
  });

  test('F-11.3 a running sleep and completed entries sort together by start', async () => {
    const h = await openHarness({ now: at('2027-01-15T14:00:00Z') });
    const before = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T10:00:00Z') });
    h.clock.set(at('2027-01-15T12:00:00Z'));
    const { entry: timer } = await h.entries.startSleep(nap);
    h.clock.set(at('2027-01-15T14:00:00Z'));
    const after = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T13:00:00Z') });
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([before.entry.id, timer.id, after.entry.id]);
  });
});

describe('D-05.2 deleted entries are hidden from listByDay', () => {
  test('D-05.2 a soft-deleted point entry is not listed, and is listed again after restore', async () => {
    const h = await openHarness({ now: LATER });
    const keep = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T14:00:00Z') });
    const gone = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T15:00:00Z') });
    await h.entries.softDelete(gone.entry.id);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([keep.entry.id]);
    await h.entries.restore(gone.entry.id);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([keep.entry.id, gone.entry.id]);
  });

  test('D-05.2 a soft-deleted sleep that crosses midnight is hidden on both days', async () => {
    const h = await openHarness({ now: LATER });
    const { entry } = await h.entries.create({ kind: 'sleep', details: night, start: at('2027-01-15T02:00:00Z'), end: at('2027-01-15T11:00:00Z') });
    await h.entries.softDelete(entry.id);
    expect(await listDay(h, '2027-01-14')).toEqual([]);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
  });

  test('D-05.2 a soft-deleted running timer is hidden on every day', async () => {
    const h = await openHarness({ now: at('2027-01-13T20:00:00Z') });
    const { entry } = await h.entries.startSleep(night);
    h.clock.set(at('2027-01-15T14:00:00Z'));
    await h.entries.softDelete(entry.id);
    for (const day of ['2027-01-13', '2027-01-14', '2027-01-15']) expect(await listDay(h, day), day).toEqual([]);
  });

  test('D-05.2 a deleted entry is still in the table (tombstone) while hidden from the list', async () => {
    const h = await openHarness({ now: LATER });
    const { entry } = await h.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T15:00:00Z') });
    await h.entries.softDelete(entry.id);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
    expect((await h.db.entries.get(entry.id))?.deleted).toBe(1);
  });

  test('D-05.2 a deleted entry stays hidden after a restart', async () => {
    const h0 = await openHarness({ now: LATER });
    const { entry } = await h0.entries.create({ kind: 'diaper', details: wet, start: at('2027-01-15T15:00:00Z') });
    await h0.entries.softDelete(entry.id);
    const h = await h0.reopen();
    expect(await listDay(h, '2027-01-15')).toEqual([]);
  });
});

describe('D-11.2 changing the home zone re-buckets entries with no rewrite (ADR 0007)', () => {
  // 2027-01-15T04:30Z = 11:30 PM EST (14th) = 8:30 PM PST (14th) = 10:00 AM IST (15th)
  // 2027-01-15T06:30Z =  1:30 AM EST (15th) = 10:30 PM PST (14th) = 12:00 PM IST (15th)
  const E1 = at('2027-01-15T04:30:00Z');
  const E2 = at('2027-01-15T06:30:00Z');

  test('D-11.4 with no setting written the default home zone America/New_York is used: E1 on the 14th, E2 on the 15th', async () => {
    const h = await openHarness({ now: LATER });
    const a = await h.entries.create({ kind: 'diaper', details: wet, start: E1 });
    const b = await h.entries.create({ kind: 'diaper', details: wet, start: E2 });
    expect(await h.settings.getHomeZone()).toBe(NY);
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([a.entry.id]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([b.entry.id]);
  });

  test('D-11.2 after setHomeZone(Los Angeles) both entries are on the 14th and the 15th is empty', async () => {
    const h = await openHarness({ now: LATER });
    const a = await h.entries.create({ kind: 'diaper', details: wet, start: E1 });
    const b = await h.entries.create({ kind: 'diaper', details: wet, start: E2 });
    await h.settings.setHomeZone(LA);
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([a.entry.id, b.entry.id]);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
  });

  test('D-11.2 after setHomeZone(Kolkata) both entries are on the 15th and the 14th is empty', async () => {
    const h = await openHarness({ now: LATER });
    const a = await h.entries.create({ kind: 'diaper', details: wet, start: E1 });
    const b = await h.entries.create({ kind: 'diaper', details: wet, start: E2 });
    await h.settings.setHomeZone(IST);
    expect(await listDay(h, '2027-01-14')).toEqual([]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([a.entry.id, b.entry.id]);
  });

  test('D-11.2 no stored entry changes when the home zone changes (every field, including dirty, localSeq and updatedAt)', async () => {
    const h = await openHarness({ now: LATER });
    await h.entries.create({ kind: 'diaper', details: wet, start: E1 });
    await h.entries.create({ kind: 'diaper', details: wet, start: E2 });
    await h.entries.create({ kind: 'sleep', details: nap, start: E1, end: E2 });
    const before = await h.db.entries.orderBy('id').toArray();
    h.clock.advance(HOUR); // so a rewrite would show in updatedAt
    await h.settings.setHomeZone(LA);
    await listDay(h, '2027-01-14');
    await h.settings.setHomeZone(IST);
    await listDay(h, '2027-01-15');
    await h.settings.setHomeZone(NY);
    expect(await h.db.entries.orderBy('id').toArray()).toEqual(before);
  });

  test('D-11.2 a sleep from 04:30Z to 06:30Z is on both days in New York, on the 14th only in Los Angeles, on the 15th only in Kolkata', async () => {
    const h = await openHarness({ now: LATER });
    const { entry } = await h.entries.create({ kind: 'sleep', details: nap, start: E1, end: E2 });
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
    await h.settings.setHomeZone(LA);
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
    await h.settings.setHomeZone(IST);
    expect(await listDay(h, '2027-01-14')).toEqual([]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
  });

  test('D-11.2 changing the zone back restores the original buckets', async () => {
    const h = await openHarness({ now: LATER });
    const a = await h.entries.create({ kind: 'diaper', details: wet, start: E1 });
    const b = await h.entries.create({ kind: 'diaper', details: wet, start: E2 });
    await h.settings.setHomeZone(LA);
    await h.settings.setHomeZone(NY);
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([a.entry.id]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([b.entry.id]);
  });

  test('D-11.2 the new home zone is still in force after a restart', async () => {
    const h0 = await openHarness({ now: LATER });
    const a = await h0.entries.create({ kind: 'diaper', details: wet, start: E1 });
    const b = await h0.entries.create({ kind: 'diaper', details: wet, start: E2 });
    await h0.settings.setHomeZone(LA);
    const h = await h0.reopen();
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([a.entry.id, b.entry.id]);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
  });

  test('D-11.2 the phone\'s own zone does not matter: the phone in Kolkata still lists by the New York home day', async () => {
    const h = await openHarness({ now: LATER, zone: IST });
    const { entry } = await h.entries.create({ kind: 'diaper', details: wet, start: E1 });
    expect(entry.startZone).toBe(IST);
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
  });

  test('D-11.2 a running timer is re-bucketed too: started 04:30Z, now 06:30Z; on both days in New York, on the 14th only in Los Angeles', async () => {
    const h = await openHarness({ now: E1 });
    const { entry } = await h.entries.startSleep(night);
    h.clock.set(E2);
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(ids(await listDay(h, '2027-01-15'))).toEqual([entry.id]);
    await h.settings.setHomeZone(LA);
    expect(ids(await listDay(h, '2027-01-14'))).toEqual([entry.id]);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
  });

  test('D-11.2 the entries read back from the list have the same stored zones as before the change', async () => {
    const h = await openHarness({ now: LATER, zone: CHI });
    const { entry } = await h.entries.create({ kind: 'diaper', details: wet, start: E2 });
    await h.settings.setHomeZone(LA);
    const [listed] = await listDay(h, '2027-01-14');
    expect(listed).toEqual(synced((await h.db.entries.get(entry.id))!));
    expect(listed!.startZone).toBe(CHI);
  });
});

