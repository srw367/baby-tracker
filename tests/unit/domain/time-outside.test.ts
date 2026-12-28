// #158, time outside so far today: `outsideMs` of summarizeDay (S-13, D-10, D-11; design outings-and-growth.md 6 and 9.4).
// Written before the code. Every expected number is worked out by hand in the test. Synthetic data only.
//
// CONTRACT (design 6): summarizeDay(entries, day, now, unit) also returns `outsideMs`: the day's live outings, both types,
// each cut to the home-zone day and to `now` (a running one ends now), overlaps merged, then added up.
//
// Reference day: 15 Jan 2027 in New York = [2027-01-15T05:00Z, 2027-01-16T05:00Z) (EST, UTC-5). NOW = 16 Jan 03:00Z = 10 PM EST.
import { describe, expect, test } from 'vitest';
import { summarizeDay } from '../../../src/domain/summary';
import type { Entry, OutingEntry, OutingType } from '../../../src/domain/types';
import { dayBounds } from '../../../src/time/days';
import { buildDiaper, buildSleep, CHI, HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { listDay, openHarness } from '../../fixtures/harness';

const at = (iso: string): number => Date.parse(iso);
const uid = (n: number): string => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const JAN14 = dayBounds('2027-01-14', NY);
const JAN15 = dayBounds('2027-01-15', NY);
const JAN16 = dayBounds('2027-01-16', NY);

/** A stopped outing, or a running one when `end` is null. */
function outing(n: number, start: string, end: string | null, type: OutingType = 'walk', zone: string = NY): OutingEntry {
  return {
    ...buildDiaper({ id: uid(n) }),
    kind: 'outing',
    details: { type },
    start: at(start),
    startZone: zone,
    end: end === null ? null : at(end),
    endZone: end === null ? null : zone,
    running: end === null ? 1 : 0,
  };
}
/** A time on 15 Jan, given in UTC (14:00Z = 9 AM EST). */
const jan15 = (n: number, from: string, to: string, type: OutingType = 'walk') => outing(n, `2027-01-15T${from}:00Z`, `2027-01-15T${to}:00Z`, type);
const outside = (entries: Entry[], day = JAN15, now = NOW) => (summarizeDay(entries, day, now, 'us') as unknown as { outsideMs: number }).outsideMs;

describe('S-13.20 time outside is the sum of the outings, overlaps counted once', () => {
  test('S-13.20 no entries: 0', () => {
    expect(outside([])).toBe(0);
  });
  test('S-13.20 an outing of 40 min and a walk of 25 min make 65 min', () => {
    expect(outside([jan15(1, '14:00', '14:40', 'outing'), jan15(2, '17:00', '17:25', 'walk')])).toBe(65 * MIN);
  });
  test('S-13.20 two overlapping, 14:00-15:00 and 14:30-15:30, make 90 min, not 120', () => {
    expect(outside([jan15(1, '14:00', '15:00'), jan15(2, '14:30', '15:30', 'outing')])).toBe(90 * MIN);
  });
  test('S-13.20 one inside another, 14:30-15:00 inside 14:00-16:00, makes 120 min', () => {
    expect(outside([jan15(1, '14:00', '16:00', 'outing'), jan15(2, '14:30', '15:00')])).toBe(120 * MIN);
  });
  test('S-13.20 two that touch at 14:30 make 60 min', () => {
    expect(outside([jan15(1, '14:00', '14:30'), jan15(2, '14:30', '15:00')])).toBe(60 * MIN);
  });
  test('S-13.20 the same hour logged on both phones counts once: 60 min', () => {
    expect(outside([jan15(1, '14:00', '15:00'), jan15(2, '14:00', '15:00')])).toBe(60 * MIN);
  });
  test('S-13.20 a long one covering a short one and reaching a later one: 14:00-18:00, 15:00-15:30, 17:00-19:00 make 300 min', () => {
    expect(outside([jan15(1, '14:00', '18:00'), jan15(2, '15:00', '15:30'), jan15(3, '17:00', '19:00')])).toBe(300 * MIN);
  });
  test('S-13.20 a chain given out of order, 16:00-17:00, 14:00-14:45, 14:30-16:15, is one stretch 14:00-17:00 = 180 min', () => {
    expect(outside([jan15(1, '16:00', '17:00'), jan15(2, '14:00', '14:45'), jan15(3, '14:30', '16:15')])).toBe(180 * MIN);
  });
  test('S-13.20 sleeps and diapers add nothing to time outside, and an outing changes no other total', () => {
    const others = [buildSleep({ id: uid(5) }), buildDiaper({ id: uid(6) })];
    expect(outside(others)).toBe(0);
    const without = summarizeDay(others, JAN15, NOW, 'us');
    const withOne = summarizeDay([...others, jan15(1, '14:00', '15:00')], JAN15, NOW, 'us');
    expect(withOne).toEqual({ ...without, outsideMs: 60 * MIN });
  });
});

describe('S-13.21 across home midnight, and a running outing', () => {
  // 11:30 PM EST on the 14th = 15T04:30Z; 12:30 AM on the 15th = 15T05:30Z.
  const overMidnight = outing(1, '2027-01-15T04:30:00Z', '2027-01-15T05:30:00Z');
  test('S-13.21 a walk from 11:30 PM to 12:30 AM gives 30 min to the first day', () => {
    expect(outside([overMidnight], JAN14)).toBe(30 * MIN);
  });
  test('S-13.21 and 30 min to the second day', () => {
    expect(outside([overMidnight], JAN15)).toBe(30 * MIN);
  });
  test('S-13.21 two overlapping across midnight, 11:30-12:30 and 11:45-12:15, still give 30 min to each day', () => {
    const both = [overMidnight, outing(2, '2027-01-15T04:45:00Z', '2027-01-15T05:15:00Z', 'outing')];
    expect(outside(both, JAN14)).toBe(30 * MIN);
    expect(outside(both, JAN15)).toBe(30 * MIN);
  });
  test('S-13.21 one that ends exactly at midnight gives the next day nothing', () => {
    expect(outside([outing(1, '2027-01-15T04:00:00Z', '2027-01-15T05:00:00Z')], JAN15)).toBe(0);
  });
  test('S-13.21 a running outing counts to now: started 9:30 PM, at 10:00 PM it is 30 min, at 10:15 PM 45 min', () => {
    const running = outing(1, '2027-01-16T02:30:00Z', null);
    expect(outside([running], JAN15, NOW)).toBe(30 * MIN);
    expect(outside([running], JAN15, NOW + 15 * MIN)).toBe(45 * MIN);
  });
  test('S-13.21 a running outing from 11 PM yesterday gives today only its part: 00:00 to 1:00 AM = 60 min', () => {
    expect(outside([outing(1, '2027-01-15T04:00:00Z', null)], JAN15, at('2027-01-15T06:00:00Z'))).toBe(60 * MIN);
  });
  test('S-13.21 the same running outing gives yesterday its hour only, however late it is now', () => {
    expect(outside([outing(1, '2027-01-15T04:00:00Z', null)], JAN14, at('2027-01-15T06:00:00Z'))).toBe(60 * MIN);
  });
  test('S-13.21 a running outing and a stopped one that overlap count once: 8:00-9:30 PM and running since 9:00 PM, at 10 PM = 120 min', () => {
    expect(outside([outing(1, '2027-01-16T01:00:00Z', '2027-01-16T02:30:00Z'), outing(2, '2027-01-16T02:00:00Z', null, 'outing')])).toBe(120 * MIN);
  });
  test('S-13.21 an outing is cut to now: one stored as ending 30 min after now counts only to now (60 min)', () => {
    expect(outside([outing(1, '2027-01-16T02:00:00Z', '2027-01-16T03:30:00Z')])).toBe(60 * MIN);
  });
  test('S-13.21 an outing wholly after now adds nothing, and never a negative amount', () => {
    expect(outside([outing(1, '2027-01-16T04:00:00Z', '2027-01-16T04:30:00Z'), jan15(2, '14:00', '14:20')])).toBe(20 * MIN);
  });
  test('S-13.21 an outing that lies wholly on the day before or the day after is not counted', () => {
    const others = [outing(1, '2027-01-14T15:00:00Z', '2027-01-14T16:00:00Z'), outing(2, '2027-01-16T15:00:00Z', '2027-01-16T16:00:00Z')];
    expect(outside(others, JAN15, JAN16.end)).toBe(0);
  });
});

describe('S-13.22 home-zone day, other zones, daylight saving, deleted and damaged entries', () => {
  test('S-13.22 D-11 outings logged in Chicago are placed by the home day: 10:30-11:30 PM CST on the 14th is 30 min on each day', () => {
    // 15T04:30Z-05:30Z is 10:30-11:30 PM CST, all on the 14th by the phone, but 11:30 PM-12:30 AM in New York.
    const o = outing(1, '2027-01-15T04:30:00Z', '2027-01-15T05:30:00Z', 'walk', CHI);
    expect(outside([o], JAN14)).toBe(30 * MIN);
    expect(outside([o], JAN15)).toBe(30 * MIN);
  });
  test('S-13.22 D-11 with a Kolkata home day [14T18:30Z, 15T18:30Z), an outing logged in New York at 18:00Z-19:00Z counts 30 min', () => {
    expect(outside([jan15(1, '18:00', '19:00')], dayBounds('2027-01-15', 'Asia/Kolkata'), NOW)).toBe(30 * MIN);
  });
  test('S-13.22 D-10 start in New York, stop in Chicago: the length is from UTC, 60 min', () => {
    const o = { ...jan15(1, '20:00', '21:00'), endZone: CHI };
    expect(outside([o])).toBe(60 * MIN);
  });
  test('S-13.22 D-10 spring forward (23 h day, 14 Mar 2027): 1:30 AM EST to 3:30 AM EDT (06:30Z-07:30Z) is 60 min', () => {
    const day = dayBounds('2027-03-14', NY);
    expect(day.end - day.start).toBe(23 * HOUR);
    expect(outside([outing(1, '2027-03-14T06:30:00Z', '2027-03-14T07:30:00Z')], day, day.end)).toBe(60 * MIN);
  });
  test('S-13.22 D-10 the 23 h day ends at 04:00Z: a walk 03:30Z-04:30Z (11:30 PM-12:30 AM EDT) gives 30 min to each side', () => {
    const o = outing(1, '2027-03-15T03:30:00Z', '2027-03-15T04:30:00Z');
    const now = at('2027-03-15T12:00:00Z');
    expect(outside([o], dayBounds('2027-03-14', NY), now)).toBe(30 * MIN);
    expect(outside([o], dayBounds('2027-03-15', NY), now)).toBe(30 * MIN);
  });
  test('S-13.22 D-10 a running outing over the whole 23 h day counts 23 h', () => {
    expect(outside([outing(1, '2027-03-14T04:00:00Z', null)], dayBounds('2027-03-14', NY), at('2027-03-15T10:00:00Z'))).toBe(23 * HOUR);
  });
  test('S-13.22 D-10 fall back (25 h day, 7 Nov 2027): 1:30 AM EDT to 1:30 AM EST (05:30Z-06:30Z) is 60 min', () => {
    const day = dayBounds('2027-11-07', NY);
    expect(day.end - day.start).toBe(25 * HOUR);
    expect(outside([outing(1, '2027-11-07T05:30:00Z', '2027-11-07T06:30:00Z')], day, day.end)).toBe(60 * MIN);
  });
  test('S-13.22 D-10 the 25 h day ends at 05:00Z: a walk 04:30Z-05:30Z (11:30 PM-12:30 AM EST) gives 30 min to each side', () => {
    const o = outing(1, '2027-11-08T04:30:00Z', '2027-11-08T05:30:00Z');
    const now = at('2027-11-08T12:00:00Z');
    expect(outside([o], dayBounds('2027-11-07', NY), now)).toBe(30 * MIN);
    expect(outside([o], dayBounds('2027-11-08', NY), now)).toBe(30 * MIN);
  });
  test('S-13.22 D-10 a running outing over the whole 25 h day counts 25 h', () => {
    expect(outside([outing(1, '2027-11-07T04:00:00Z', null)], dayBounds('2027-11-07', NY), at('2027-11-08T05:00:00Z'))).toBe(25 * HOUR);
  });
  test('S-13.22 deleted outings, stopped or running, are ignored, also where they would widen a live one', () => {
    const entries = [
      jan15(1, '14:00', '14:20'),
      { ...jan15(2, '14:10', '16:00'), deleted: 1 as const },
      { ...outing(3, '2027-01-16T01:00:00Z', null), deleted: 1 as const },
    ];
    expect(outside(entries)).toBe(20 * MIN);
  });
  test('S-13.22 an outing whose details are damaged is left out and does not stop the totals', () => {
    const entries = [jan15(1, '14:00', '14:20'), { ...jan15(2, '17:00', '18:00'), details: null } as unknown as Entry];
    expect(outside(entries)).toBe(20 * MIN);
  });
});

describe('S-13.21 / S-13.22 over the stored day (listByDay, no new query)', () => {
  test('S-13.21 a walk that started 11:30 PM yesterday and a running one are both found for today: 30 + 30 = 60 min', async () => {
    const h = await openHarness({ now: NOW });
    await h.entries.create({ kind: 'outing', details: { type: 'walk' }, start: at('2027-01-15T04:30:00Z'), end: at('2027-01-15T05:30:00Z') } as never);
    await h.entries.startOuting('outing', { start: NOW - 30 * MIN });
    expect(outside(await listDay(h, '2027-01-15'), JAN15, h.clock.t)).toBe(60 * MIN);
  });
  test('S-13.22 in the stored day a deleted outing, one with an unknown type and a stopped one without an end are left out', async () => {
    const h = await openHarness({ now: NOW });
    const add = async (from: string, to: string) =>
      (await h.entries.create({ kind: 'outing', details: { type: 'walk' }, start: at(`2027-01-15T${from}:00Z`), end: at(`2027-01-15T${to}:00Z`) } as never)).entry;
    await add('14:00', '14:20');
    const gone = await add('15:00', '16:00');
    const badType = await add('17:00', '18:00');
    const noEnd = await add('19:00', '20:00');
    await h.entries.softDelete(gone.id);
    await h.db.entries.update(badType.id, { details: { type: 'run' } } as never);
    await h.db.entries.update(noEnd.id, { end: null, endZone: null } as never);
    expect(outside(await listDay(h, '2027-01-15'), JAN15, h.clock.t)).toBe(20 * MIN);
  });
});
