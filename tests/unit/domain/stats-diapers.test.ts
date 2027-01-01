// #290 piece 4a: the diaper figures (S-03, D-05, D-10, D-11; design stats-and-charts.md 3, 4.4; ADR 0080).
//
//   diaperFigures(data, days) = {
//     days: { day, state, total, wet, dirty }[],   by start; "both" counts in wet and in dirty, once in total (#329)
//     averages: { total, wet, dirty },             each as average() of days.ts
//   }
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import type { Average, DayState } from '../../../src/domain/stats/days';
import { diaperFigures } from '../../../src/domain/stats/diapers';
import { summarizeDay } from '../../../src/domain/summary';
import type { DayKey, Entry, IanaZone } from '../../../src/domain/types';
import { MIN, NOW, NY } from '../../fixtures/builders';
import { bottle, diaper, edt, est, statsData } from '../../fixtures/stats';

interface DiaperDay {
  day: DayKey;
  state: DayState;
  total: number;
  wet: number;
  dirty: number;
}
interface DiaperFigures {
  days: DiaperDay[];
  averages: { total: Average; wet: Average; dirty: Average };
}

const figures = (entries: Entry[], from = '2027-01-09', to = '2027-01-15', now = NOW, zone: IanaZone = NY): DiaperFigures =>
  diaperFigures(statsData(entries, { now }), statsDays(from, to, zone));

const rows = (got: DiaperFigures) => got.days.map((d) => [d.wet, d.dirty]);
const type = (t: 'wet' | 'dirty' | 'both') => ({ details: { type: t } });
const wet = (n: number, at: number) => diaper(n, at, type('wet'));
const dirty = (n: number, at: number) => diaper(n, at, type('dirty'));
const both = (n: number, at: number) => diaper(n, at, type('both'));

// The week. The first diaper ever is on the 9th. The 12th has none, the 14th none in the afternoon.
const WEEK: Entry[] = [
  wet(1, est('2027-01-09 08:00')),
  wet(10, est('2027-01-10 07:00')),
  both(11, est('2027-01-10 11:00')),
  dirty(12, est('2027-01-10 15:00')),
  wet(13, est('2027-01-10 21:00')),
  wet(20, est('2027-01-11 06:00')),
  wet(21, est('2027-01-11 13:00')),
  wet(22, est('2027-01-11 19:00')),
  both(40, est('2027-01-13 08:00')),
  both(41, est('2027-01-13 12:00')),
  both(42, est('2027-01-13 18:00')),
  wet(43, est('2027-01-13 23:00')),
  wet(50, est('2027-01-14 07:00')),
  dirty(51, est('2027-01-14 19:00')),
  both(60, est('2027-01-15 08:00')),
];

describe('S-03.1 the fixture week', () => {
  test('S-03.1 wet and dirty per day, "both" in each', () => {
    const got = figures(WEEK);
    expect(got.days.map((d) => d.day)).toEqual(['2027-01-09', '2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15']);
    expect(rows(got)).toEqual([[1, 0], [3, 2], [3, 0], [0, 0], [4, 3], [1, 1], [1, 1]]);
  });

  test('S-03.1 the state of each day', () => {
    expect(figures(WEEK).days.map((d) => d.state)).toEqual(['first', 'counted', 'counted', 'none', 'counted', 'partial', 'today']);
  });

  test('S-03.1 the averages use the counted days; a day with wet only has a real 0 for dirty', () => {
    const { averages } = figures(WEEK);
    const leftOut = { today: 1, first: 1, partial: 1 };
    expect(averages.wet).toMatchObject({ days: 3, leftOut });
    expect(averages.wet.mean).toBeCloseTo(10 / 3, 6); // 3 + 3 + 4
    expect(averages.dirty).toMatchObject({ days: 3, leftOut });
    expect(averages.dirty.mean).toBeCloseTo(5 / 3, 6); // 2 + 0 + 3
  });

  test('S-03.1 counted days with wet only give an average of 0 dirty, not none', () => {
    const got = figures([wet(1, est('2027-01-10 09:00')), wet(2, est('2027-01-11 08:00')), wet(3, est('2027-01-11 14:00')), wet(4, est('2027-01-11 20:00'))], '2027-01-11', '2027-01-11');
    expect(got.averages.dirty).toMatchObject({ mean: 0, days: 1 });
  });

  test('S-03.1 an empty log: zeros and null averages', () => {
    const got = figures([]);
    expect(got.days.map((d) => d.state)).toEqual(['before', 'before', 'before', 'before', 'before', 'before', 'today']);
    expect(rows(got).every(([w, d]) => w === 0 && d === 0)).toBe(true);
    for (const a of [got.averages.wet, got.averages.dirty]) expect(a).toMatchObject({ mean: null, days: 0 });
  });

  test('S-03.1 other kinds of entries are no diapers', () => {
    const got = figures([bottle(1, est('2027-01-12 10:00'))], '2027-01-12', '2027-01-12');
    expect(got.days[0]).toMatchObject({ wet: 0, dirty: 0, state: 'before' });
  });

  test('S-03.1 D-05 deleted diapers are ignored', () => {
    const got = figures([diaper(1, est('2027-01-12 10:00'), { deleted: 1, details: { type: 'both' } })], '2027-01-12', '2027-01-12');
    expect(got.days[0]).toMatchObject({ wet: 0, dirty: 0, state: 'before' });
  });

  test('S-03.1 a diaper that is ahead of the clock waits until its time', () => {
    const got = figures([wet(1, NOW), both(2, NOW + 2 * MIN)], '2027-01-15', '2027-01-15');
    expect(rows(got)).toEqual([[1, 0]]);
  });
});

describe('S-03.1 D-10 D-11 midnight, clock changes and the home zone', () => {
  test('S-03.1 one minute before midnight and midnight itself are on two days', () => {
    expect(rows(figures([wet(1, est('2027-01-11 23:59')), dirty(2, est('2027-01-12 00:00'))], '2027-01-11', '2027-01-12'))).toEqual([[1, 0], [0, 1]]);
  });

  test('S-03.1 D-10 the last millisecond of the range is on its last day, the next one is outside', () => {
    const midnight = est('2027-01-13 00:00');
    expect(rows(figures([wet(1, midnight - 1), dirty(2, midnight)], '2027-01-11', '2027-01-12'))).toEqual([[0, 0], [1, 0]]);
  });

  test.each([
    ['23', '2027-03-14', '2027-03-15', est('2027-03-14 00:00'), edt('2027-03-14 23:59'), edt('2027-03-15 00:00'), '2027-03-20T12:00:00Z'],
    ['25', '2027-11-07', '2027-11-08', edt('2027-11-07 00:00'), est('2027-11-07 23:59'), est('2027-11-08 00:00'), '2027-11-20T12:00:00Z'],
  ])('S-03.1 TZ-04 the %s h day holds its first and last minute', (_hours, day, next, first, last, after, now) => {
    expect(rows(figures([wet(1, first), wet(2, last), dirty(3, after)], day, next, Date.parse(now)))).toEqual([[2, 0], [0, 1]]);
  });

  test('S-03.1 D-11 the days are those of the home zone', () => {
    // 10:00 UTC and 23:00 UTC on the 12th: the second is the 13th in Tokyo.
    const entries = [
      diaper(1, Date.parse('2027-01-12T10:00:00Z'), { startZone: 'America/Los_Angeles' }),
      dirty(2, Date.parse('2027-01-12T23:00:00Z')),
    ];
    expect(rows(figures(entries, '2027-01-12', '2027-01-13', NOW, 'Asia/Tokyo'))).toEqual([[1, 0], [0, 1]]);
    expect(rows(figures(entries, '2027-01-12', '2027-01-13'))).toEqual([[1, 1], [0, 0]]);
  });
});

const totals = (got: DiaperFigures) => got.days.map((d) => d.total);

describe('S-03.5 diapers in total (#329)', () => {
  test('S-03.5 each diaper once; one that is both also counts once, and once in wet and in dirty', () => {
    const got = figures(WEEK);
    expect(totals(got)).toEqual([1, 4, 3, 0, 4, 2, 1]);
    expect([got.days[6]!.total, got.days[6]!.wet, got.days[6]!.dirty]).toEqual([1, 1, 1]); // one "both"
  });

  test('S-03.5 the average of the total uses the counted days', () => {
    const { total } = figures(WEEK).averages;
    expect(total).toMatchObject({ days: 3, leftOut: { today: 1, first: 1, partial: 1 } });
    expect(total.mean).toBeCloseTo(11 / 3, 6); // 4 + 3 + 4
  });

  test('S-03.5 an empty log: zeros and a null average', () => {
    const got = figures([]);
    expect(totals(got)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(got.averages.total).toMatchObject({ mean: null, days: 0 });
  });

  test('S-03.5 D-05 deleted diapers, other kinds and one ahead of the clock are not counted', () => {
    const entries = [wet(1, NOW), both(2, NOW + 2 * MIN), diaper(3, est('2027-01-15 08:00'), { deleted: 1 }), bottle(4, est('2027-01-15 09:00'))];
    expect(totals(figures(entries, '2027-01-15', '2027-01-15'))).toEqual([1]);
  });

  test('S-03.5 D-10 D-11 midnight, and the days of the home zone', () => {
    const entries = [both(1, est('2027-01-11 23:59')), both(2, est('2027-01-12 00:00')), wet(3, est('2027-01-12 18:00'))];
    expect(totals(figures(entries, '2027-01-11', '2027-01-12'))).toEqual([1, 2]);
    // 6 PM in New York on the 12th is 8 AM on the 13th in Tokyo.
    expect(totals(figures(entries, '2027-01-12', '2027-01-13', NOW, 'Asia/Tokyo'))).toEqual([2, 1]);
  });

  test.each([
    ['23', '2027-03-14', '2027-03-15', est('2027-03-14 00:00'), edt('2027-03-14 23:59'), edt('2027-03-15 00:00'), '2027-03-20T12:00:00Z'],
    ['25', '2027-11-07', '2027-11-08', edt('2027-11-07 00:00'), est('2027-11-07 23:59'), est('2027-11-08 00:00'), '2027-11-20T12:00:00Z'],
  ])('S-03.5 TZ-04 the %s h day holds its first and last minute', (_hours, day, next, first, last, after, now) => {
    expect(totals(figures([both(1, first), both(2, last), both(3, after)], day, next, Date.parse(now)))).toEqual([2, 1]);
  });

  test('S-03.5 S-13 the total of every day is the one Home shows', () => {
    const data = statsData(WEEK);
    const days = statsDays('2027-01-09', '2027-01-15', NY);
    const got: DiaperFigures = diaperFigures(data, days);
    expect(totals(got)).toEqual(days.map((d) => summarizeDay(data.entries, d, data.now, 'us').diapers.total));
  });
});

describe('S-03.1 S-13 the figures of a day are those Home shows', () => {
  test('S-03.1 S-13 every day of the week equals summarizeDay', () => {
    const data = statsData([...WEEK, diaper(90, est('2027-01-13 09:00'), { deleted: 1 })]);
    const days = statsDays('2027-01-09', '2027-01-15', NY);
    const got: DiaperFigures = diaperFigures(data, days);
    days.forEach((d, i) => {
      const home = summarizeDay(data.entries, d, data.now, 'us').diapers;
      expect([got.days[i]!.wet, got.days[i]!.dirty], d.day).toEqual([home.wet, home.dirty]);
    });
  });
});
