// #290 piece 4a: the feed figures (S-02, F-05, D-05, D-10, D-11; design stats-and-charts.md 3, 4.3; ADR 0080, 0085).
//
//   feedFigures(data, days, homeZone, unit) = {     homeZone: for the day before the range (the pair into its first day)
//     days: { day, state, feedCount, breastCount, bottleCount, solidsCount,
//             bottleVolume: { value, unit },     known amounts, in the phone's unit, rounded once
//             bottlesWithoutAmount,              above 0: the day reads "at least"
//             breastMs: { left, right },         cut to the day
//             breastWithoutLength,               above 0: the day reads "at least"; a running timer never counts
//             betweenMs | null }[],              pairs whose later feed is on the day, hollow days too (decision 431)
//     averages: { feeds, bottleVolume, nursing },  each as average() of days.ts; nursing is left + right in ms
//     between: { meanMs | null, pairs },           from the start of one feed to the start of the next; counted days only
//     longTimers,                                  running nursing timers over 24 h, left out
//   }
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import type { Average, DayState } from '../../../src/domain/stats/days';
import { feedFigures } from '../../../src/domain/stats/feeds';
import { summarizeDay } from '../../../src/domain/summary';
import type { DayKey, Entry, IanaZone } from '../../../src/domain/types';
import { DAY, feedFromSegments, HOUR, MIN, NOW, NY, seg } from '../../fixtures/builders';
import { bottle, diaper, edt, est, night, nursing, solids, statsData, uid } from '../../fixtures/stats';

interface FeedDay {
  day: DayKey;
  state: DayState;
  feedCount: number;
  breastCount: number;
  bottleCount: number;
  solidsCount: number;
  bottleVolume: { value: number; unit: 'oz' | 'ml' };
  bottlesWithoutAmount: number;
  breastMs: { left: number; right: number };
  breastWithoutLength: number;
  betweenMs: number | null;
}
interface FeedFigures {
  days: FeedDay[];
  averages: { feeds: Average; bottleVolume: Average; nursing: Average };
  between: { meanMs: number | null; pairs: number };
  longTimers: number;
}
type Unit = 'us' | 'metric';

const figures = (entries: Entry[], from = '2027-01-09', to = '2027-01-15', now = NOW, unit: Unit = 'us', zone: IanaZone = NY): FeedFigures =>
  feedFigures(statsData(entries, { now }), statsDays(from, to, zone), zone, unit);

const dayOf = (got: FeedFigures, day: string): FeedDay => got.days.find((d) => d.day === day)!;
/** [total, breast, bottle, solids]. */
const counts = (d: FeedDay) => [d.feedCount, d.breastCount, d.bottleCount, d.solidsCount];
const nursed = (d: FeedDay) => [d.breastMs.left / MIN, d.breastMs.right / MIN];
/** The time between feeds of each day, in minutes. */
const perDay = (got: FeedFigures) => got.days.map((d) => (d.betweenMs === null ? null : d.betweenMs / MIN));
/** The time between feeds, from a hand-added sum of minutes. */
const between = (totalMinutes: number, pairs: number) => ({ meanMs: (totalMinutes * MIN) / pairs, pairs });
const expectBetween = (got: FeedFigures, totalMinutes: number, pairs: number) => {
  expect(got.between.pairs).toBe(pairs);
  expect(got.between.meanMs).toBeCloseTo(between(totalMinutes, pairs).meanMs, 3);
};

const oz = (n: number, at: number, value: number, over: Record<string, unknown> = {}) =>
  bottle(n, at, { details: { method: 'bottle', milk: 'formula', amount: { value, unit: 'oz' } }, ...over });
const ml = (n: number, at: number, value: number) =>
  bottle(n, at, { details: { method: 'bottle', milk: 'breast_milk', amount: { value, unit: 'ml' } } });
/** A bottle without an amount. It can't be stored today (design section 10); the figures are ready for it. */
const unmeasured = (n: number, at: number) => bottle(n, at, { details: { method: 'bottle', milk: 'formula' } as never });

// The week. The first feed ever is on the 9th. The 12th has none, the 14th has none after noon's stretch.
const WEEK: Entry[] = [
  oz(1, est('2027-01-09 07:00'), 3),
  oz(2, est('2027-01-09 13:00'), 3),
  oz(3, est('2027-01-09 20:00'), 3),

  oz(10, est('2027-01-10 02:00'), 4),
  feedFromSegments(
    [seg('left', est('2027-01-10 07:00'), est('2027-01-10 07:10')), seg('right', est('2027-01-10 07:10'), est('2027-01-10 07:20'))],
    { id: uid(11) },
  ),
  oz(12, est('2027-01-10 11:00'), 3),
  solids(13, est('2027-01-10 14:00')),
  nursing(14, est('2027-01-10 17:00'), est('2027-01-10 17:15')),
  oz(15, est('2027-01-10 21:00'), 5),

  oz(20, est('2027-01-11 03:00'), 4),
  oz(21, est('2027-01-11 08:00'), 4),
  feedFromSegments([seg('right', est('2027-01-11 12:30'), est('2027-01-11 12:50'))], { id: uid(22) }),
  oz(23, est('2027-01-11 16:00'), 3.5),
  solids(24, est('2027-01-11 19:00')),

  oz(40, est('2027-01-13 06:30'), 4),
  nursing(41, est('2027-01-13 10:00'), est('2027-01-13 10:12')),
  oz(42, est('2027-01-13 15:00'), 4),
  oz(43, est('2027-01-13 22:00'), 4),

  oz(50, est('2027-01-14 07:00'), 5),
  oz(51, est('2027-01-14 13:00'), 5),

  oz(60, est('2027-01-15 06:00'), 4),
  feedFromSegments([seg('right', est('2027-01-15 09:00'), est('2027-01-15 09:08'))], { id: uid(61) }),
];

describe('S-02.1 the fixture week', () => {
  test('S-02.1 the days and their states', () => {
    const got = figures(WEEK);
    expect(got.days.map((d) => d.day)).toEqual(['2027-01-09', '2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15']);
    expect(got.days.map((d) => d.state)).toEqual(['first', 'counted', 'counted', 'none', 'counted', 'partial', 'today']);
  });

  test('S-02.1 feeds per day with the split into breast, bottle and solids (F-05)', () => {
    expect(figures(WEEK).days.map(counts)).toEqual([
      [3, 0, 3, 0],
      [6, 2, 3, 1],
      [5, 1, 3, 1],
      [0, 0, 0, 0],
      [4, 1, 3, 0],
      [2, 0, 2, 0],
      [2, 1, 1, 0],
    ]);
  });

  test('S-02.1 bottle volume per day, in oz', () => {
    const got = figures(WEEK);
    expect(got.days.map((d) => d.bottleVolume.value)).toEqual([9, 12, 11.5, 0, 12, 10, 4]);
    expect(got.days.every((d) => d.bottleVolume.unit === 'oz' && d.bottlesWithoutAmount === 0)).toBe(true);
  });

  test('S-02.1 nursing time per day, left and right', () => {
    const got = figures(WEEK);
    expect(got.days.map(nursed)).toEqual([[0, 0], [25, 10], [0, 20], [0, 0], [12, 0], [0, 0], [0, 8]]);
    expect(got.days.every((d) => d.breastWithoutLength === 0)).toBe(true);
  });

  test('S-02.1 the averages use the counted days, the 10th, 11th and 13th', () => {
    const { averages } = figures(WEEK);
    const leftOut = { today: 1, first: 1, partial: 1 };
    expect(averages.feeds).toEqual({ mean: 5, days: 3, leftOut }); // (6 + 5 + 4) / 3
    expect(averages.bottleVolume).toMatchObject({ days: 3, leftOut });
    expect(averages.bottleVolume.mean).toBeCloseTo(35.5 / 3, 6); // 12 + 11.5 + 12
    expect(averages.nursing).toMatchObject({ days: 3, leftOut });
    expect(averages.nursing.mean).toBeCloseTo((67 * MIN) / 3, 3); // 35 + 20 + 12
  });

  test('S-02.1 the average time between feeds, with the number of pairs', () => {
    // Into the 10th: 360 (from the 9th, the first day), 300, 240, 180, 180, 240 = 1500 in 6 pairs
    // Into the 11th: 360 (from the 10th), 300, 270, 210, 180 = 1320 in 5 pairs
    // Into the 13th: nothing from the 11th; 210, 300, 420 = 930 in 3 pairs
    // Nothing into the 14th (partial) or the 15th (today).
    expectBetween(figures(WEEK), 3750, 14);
  });

  test('S-02.1 the time between feeds of each day, hollow days too', () => {
    // 9th (first): 360, 420. 10th: 1500 / 6. 11th: 1320 / 5. 12th: no feed. 13th: 930 / 3, nothing over the gap.
    // 14th (partial): 540 (from the 13th) and 360. 15th (today): 180; the pair from the partial 14th does not count.
    expect(perDay(figures(WEEK))).toEqual([390, 250, 264, null, 310, 450, 180]);
  });

  test('S-02.1 the range average is over all pairs of counted days, not over the days averages', () => {
    const got = figures(WEEK);
    const counted = got.days.filter((d) => d.state === 'counted').map((d) => d.betweenMs!);
    const ofDays = counted.reduce((a, b) => a + b, 0) / counted.length; // (250 + 264 + 310) / 3 = 274.67 min
    expect(ofDays).toBeCloseTo((824 * MIN) / 3, 3);
    expectBetween(got, 3750, 14); // 267.86 min
  });

  test('S-02.1 an empty log: zeros, null averages and no pair', () => {
    const got = figures([]);
    expect(got.days.map((d) => d.state)).toEqual(['before', 'before', 'before', 'before', 'before', 'before', 'today']);
    expect(got.days.every((d) => d.feedCount === 0 && d.bottleVolume.value === 0 && d.breastMs.left + d.breastMs.right === 0)).toBe(true);
    for (const a of Object.values(got.averages)) expect(a).toMatchObject({ mean: null, days: 0 });
    expect(got.between).toEqual({ meanMs: null, pairs: 0 });
    expect(got.days.every((d) => d.betweenMs === null)).toBe(true);
    expect(got.longTimers).toBe(0);
  });

  test('S-02.1 other kinds of entries are no feeds', () => {
    const got = figures([diaper(1, est('2027-01-12 10:00'))], '2027-01-12', '2027-01-12');
    expect(got.days[0]).toMatchObject({ feedCount: 0, state: 'before' });
  });
});

/** Feeds in all three stretches of the day, so the day looks fully logged. 08:00, 14:00 and 20:00: 360 apart. */
const fullDay = (n: number, day: string): Entry[] => [oz(n, est(`${day} 08:00`), 4), oz(n + 1, est(`${day} 14:00`), 4), oz(n + 2, est(`${day} 20:00`), 4)];

describe('S-02.2 which pairs count', () => {
  test('S-02.2 a pair across a day without feeds does not count', () => {
    // 10th counted (its earlier day, the 9th, is before the log): 360 + 360. 12th: 360 + 360. No pair over the 11th.
    const got = figures([oz(1, est('2027-01-08 09:00'), 4), ...fullDay(10, '2027-01-10'), ...fullDay(20, '2027-01-12')], '2027-01-08', '2027-01-12');
    expectBetween(got, 1440, 4);
    expect(perDay(got)).toEqual([null, null, 360, null, 360]); // the 8th is the first day, with one feed
  });

  test('S-02.2 a day with one feed after a gap has no time between feeds, not 0', () => {
    const got = figures([oz(1, est('2027-01-09 09:00'), 4), oz(2, est('2027-01-12 09:00'), 4)], '2027-01-09', '2027-01-12');
    expect(got.days.map((d) => d.state)).toEqual(['first', 'none', 'none', 'partial']);
    expect(got.days.map((d) => d.betweenMs)).toEqual([null, null, null, null]);
  });

  test('S-02.2 a pair across midnight between counted days counts', () => {
    // As above but on neighbouring days: the 20:00 to 08:00 pair of 720 is added.
    const got = figures([oz(1, est('2027-01-08 09:00'), 4), ...fullDay(10, '2027-01-10'), ...fullDay(20, '2027-01-11')], '2027-01-08', '2027-01-11');
    expectBetween(got, 2160, 5);
    expect(perDay(got)).toEqual([null, null, 360, 480]); // the 11th: 720 across midnight, 360, 360
  });

  test('S-02.2 a pair from a partly logged day does not count', () => {
    // The 10th has no evening feed. Only the two pairs inside the 11th count.
    const got = figures(
      [oz(1, est('2027-01-09 09:00'), 4), oz(2, est('2027-01-10 08:00'), 4), oz(3, est('2027-01-10 14:00'), 4), ...fullDay(10, '2027-01-11')],
      '2027-01-09',
      '2027-01-11',
    );
    expectBetween(got, 720, 2);
  });

  test('S-02.2 the day before the range counts for the pair into its first day', () => {
    const entries = [oz(1, est('2027-01-09 09:00'), 4), ...fullDay(10, '2027-01-10'), ...fullDay(20, '2027-01-11')];
    const got = figures(entries, '2027-01-11', '2027-01-11');
    expectBetween(got, 1440, 3); // 720 from the 10th, 360, 360
    expect(perDay(got)).toEqual([480]);
    expect(got.days).toHaveLength(1);
    expect(got.days[0]!.feedCount).toBe(3);
  });

  test('S-02.2 D-11 the day before the range is a day of the home zone', () => {
    const tokyo = (wall: string) => Date.parse(`${wall.replace(' ', 'T')}:00+09:00`);
    const day = (n: number, d: string) => [oz(n, tokyo(`${d} 08:00`), 4), oz(n + 1, tokyo(`${d} 14:00`), 4), oz(n + 2, tokyo(`${d} 20:00`), 4)];
    const got = figures([oz(1, tokyo('2027-01-10 09:00'), 4), ...day(10, '2027-01-11'), ...day(20, '2027-01-12')], '2027-01-12', '2027-01-12', NOW, 'us', 'Asia/Tokyo');
    expectBetween(got, 1440, 3); // 720 from the 11th, 360, 360
  });

  test('S-02.2 a partly logged day before the range gives no pair', () => {
    const got = figures(
      [oz(1, est('2027-01-09 09:00'), 4), oz(2, est('2027-01-10 20:00'), 4), ...fullDay(10, '2027-01-11')],
      '2027-01-11',
      '2027-01-11',
    );
    expectBetween(got, 720, 2);
  });

  test('S-02.2 the first day, a partly logged day and today have a value but no pair in the range average', () => {
    const got = figures(
      [...fullDay(1, '2027-01-13'), oz(10, est('2027-01-14 08:00'), 4), oz(11, est('2027-01-15 08:00'), 4), oz(12, est('2027-01-15 14:00'), 4)],
      '2027-01-13',
      '2027-01-15',
    );
    expect(got.days.map((d) => d.state)).toEqual(['first', 'partial', 'today']);
    expect(got.between).toEqual({ meanMs: null, pairs: 0 });
    // 13th: 360, 360. 14th: 720 from the first day. 15th: 360 only, the pair from the partial 14th does not count.
    expect(perDay(got)).toEqual([360, 720, 360]);
  });

  test('S-02.2 today takes the pair across midnight from a counted day', () => {
    const got = figures([oz(1, est('2027-01-13 09:00'), 4), ...fullDay(10, '2027-01-14'), oz(20, est('2027-01-15 08:00'), 4)]);
    expect(dayOf(got, '2027-01-15').state).toBe('today');
    expect(dayOf(got, '2027-01-15').betweenMs).toBe(720 * MIN);
    expectBetween(got, 1380 + 360 + 360, 3); // into the 14th: 23 h from the first day, 360, 360; today's 720 is not in it
  });

  test('S-02.2 D-05 a deleted feed is in no figure and its neighbours make the pair', () => {
    const got = figures(
      [oz(1, est('2027-01-09 09:00'), 4), ...fullDay(10, '2027-01-11'), oz(2, est('2027-01-11 10:00'), 8, { deleted: 1 })],
      '2027-01-11',
      '2027-01-11',
    );
    expect(got.days[0]).toMatchObject({ feedCount: 3, bottleCount: 3 });
    expect(got.days[0]!.bottleVolume.value).toBe(12);
    expectBetween(got, 720, 2);
  });

  test('S-02.2 an entry that starts after now is left out until its time comes', () => {
    const got = figures([oz(1, NOW - HOUR, 4), oz(2, NOW + 2 * MIN, 4), solids(3, NOW + 3 * MIN)], '2027-01-15', '2027-01-15');
    expect(counts(got.days[0]!)).toEqual([1, 0, 1, 0]);
    expect(got.days[0]!.bottleVolume.value).toBe(4);
  });
});

describe('S-02.3 every feed counts separately, solids too', () => {
  // The first feed is two days back, so no pair comes from the day before the 12th.
  const older = oz(1, est('2027-01-10 09:00'), 4);

  test('S-02.3 nursing 2:00 to 2:20 and a bottle at 2:25 are 2 feeds, 25 min apart', () => {
    const got = figures(
      [older, oz(2, est('2027-01-12 08:00'), 4), nursing(3, est('2027-01-12 14:00'), est('2027-01-12 14:20')), oz(4, est('2027-01-12 14:25'), 2), oz(5, est('2027-01-12 20:00'), 4)],
      '2027-01-12',
      '2027-01-12',
    );
    expect(counts(got.days[0]!)).toEqual([4, 1, 3, 0]);
    expectBetween(got, 720, 3); // 360, 25 (start to start), 335
  });

  test('S-02.3 two feeds at the same time are 2 feeds with 0 between them', () => {
    const got = figures([older, ...fullDay(2, '2027-01-12'), solids(9, est('2027-01-12 14:00'))], '2027-01-12', '2027-01-12');
    expect(got.days[0]!.feedCount).toBe(4);
    expectBetween(got, 720, 3); // 360, 0, 360
    expect(perDay(got)).toEqual([240]);
  });

  test('S-02.3 two feeds at the same moment and no other give a real 0, not null', () => {
    const at = est('2027-01-12 14:00');
    const got = figures([oz(1, at, 4), solids(2, at)], '2027-01-12', '2027-01-12');
    expect([got.days[0]!.state, got.days[0]!.betweenMs]).toEqual(['first', 0]);
  });

  test('S-02.3 F-05 solids take part in the pairs', () => {
    const got = figures(
      [older, oz(2, est('2027-01-12 08:00'), 4), solids(3, est('2027-01-12 11:00')), solids(4, est('2027-01-12 14:00')), oz(5, est('2027-01-12 20:00'), 4)],
      '2027-01-12',
      '2027-01-12',
    );
    expect(counts(got.days[0]!)).toEqual([4, 0, 2, 2]);
    expectBetween(got, 720, 3); // 180, 180, 360
  });

  test('S-02.3 F-05 a day of solids alone is a logged feed day', () => {
    const got = figures(
      [older, solids(2, est('2027-01-12 08:00')), solids(3, est('2027-01-12 13:00')), solids(4, est('2027-01-12 18:00'))],
      '2027-01-12',
      '2027-01-12',
    );
    expect(got.days[0]).toMatchObject({ state: 'counted', feedCount: 3, solidsCount: 3 });
    expectBetween(got, 600, 2);
  });
});

describe('S-02.4 bottles without an amount and days without bottles', () => {
  // 9th first. 10th: 12 oz and one bottle without an amount. 11th: 15 oz. 12th: solids only.
  const entries = [
    oz(1, est('2027-01-09 09:00'), 4),
    ...fullDay(10, '2027-01-10'),
    unmeasured(13, est('2027-01-10 22:00')),
    oz(20, est('2027-01-11 08:00'), 5),
    oz(21, est('2027-01-11 14:00'), 5),
    oz(22, est('2027-01-11 20:00'), 5),
    solids(30, est('2027-01-12 08:00')),
    solids(31, est('2027-01-12 14:00')),
    solids(32, est('2027-01-12 20:00')),
  ];
  const got = () => figures(entries, '2027-01-10', '2027-01-12');

  test('S-02.4 the day has the known amounts and says how many bottles lack one', () => {
    const d = dayOf(got(), '2027-01-10');
    expect([d.bottleVolume.value, d.bottlesWithoutAmount, d.bottleCount, d.feedCount]).toEqual([12, 1, 4, 4]);
  });

  test('S-02.4 that day is not in the volume average, and is in the feeds average', () => {
    const { averages } = got();
    expect(averages.bottleVolume).toMatchObject({ mean: 7.5, days: 2 }); // (15 + 0) / 2
    expect(averages.feeds.days).toBe(3);
    expect(averages.feeds.mean).toBeCloseTo(10 / 3, 6); // 4, 3, 3
  });

  test('S-02.4 a counted day without a bottle is a real 0', () => {
    const d = dayOf(got(), '2027-01-12');
    expect([d.state, d.bottleVolume.value, d.bottlesWithoutAmount]).toEqual(['counted', 0, 0]);
  });

  test('S-02.4 a day whose only bottle has no amount is at least 0 and gives no volume average', () => {
    const one = figures([unmeasured(1, est('2027-01-12 10:00'))], '2027-01-12', '2027-01-12');
    expect([one.days[0]!.bottleVolume.value, one.days[0]!.bottlesWithoutAmount]).toEqual([0, 1]);
    expect(one.averages.bottleVolume).toMatchObject({ mean: null, days: 0 });
  });
});

describe('S-02.5 F-13 oz and mL mixed, rounded once', () => {
  // us:     80 mL is 2.705122 oz. 2 + 3 x 2.705122 = 10.115365, shown 10.12. Rounding each bottle gives 10.13.
  // metric: 1 oz is 29.57353 mL. 100 + 3 x 29.57353 = 188.72059, shown 188.72. Rounding each bottle gives 188.71.
  const us = [oz(1, est('2027-01-12 08:00'), 2), ml(2, est('2027-01-12 11:00'), 80), ml(3, est('2027-01-12 14:00'), 80), ml(4, est('2027-01-12 20:00'), 80)];
  const metric = [ml(1, est('2027-01-12 08:00'), 100), oz(2, est('2027-01-12 11:00'), 1), oz(3, est('2027-01-12 14:00'), 1), oz(4, est('2027-01-12 20:00'), 1)];
  const older = oz(9, est('2027-01-09 09:00'), 4);

  test.each([
    ['us', us, 10.12, 'oz'],
    ['metric', metric, 188.72, 'ml'],
  ] as const)('S-02.5 the %s setting converts, then rounds the sum once', (unit, entries, value, shown) => {
    const got = figures([older, ...entries], '2027-01-12', '2027-01-12', NOW, unit);
    expect(got.days[0]!.bottleVolume).toEqual({ value, unit: shown });
    expect(got.averages.bottleVolume.days).toBe(1);
    expect(got.averages.bottleVolume.mean).toBeCloseTo(value, 2);
  });

  test('S-02.5 the same entries in the other unit', () => {
    // 2 oz = 59.147059 mL, plus 240 mL = 299.147059. 100 mL = 3.381402 oz, plus 3 oz = 6.381402.
    expect(figures(us, '2027-01-12', '2027-01-12', NOW, 'metric').days[0]!.bottleVolume).toEqual({ value: 299.15, unit: 'ml' });
    expect(figures(metric, '2027-01-12', '2027-01-12', NOW, 'us').days[0]!.bottleVolume).toEqual({ value: 6.38, unit: 'oz' });
  });

  test('S-02.5 a day without bottles carries the unit of the setting', () => {
    expect(figures([], '2027-01-12', '2027-01-12', NOW, 'metric').days[0]!.bottleVolume).toEqual({ value: 0, unit: 'ml' });
  });
});

describe('S-02.7 nursing time per day', () => {
  test('S-02.7 is cut at midnight; the feed counts on the day it started', () => {
    const got = figures(
      [feedFromSegments([seg('left', est('2027-01-11 23:50'), est('2027-01-12 00:05')), seg('right', est('2027-01-12 00:05'), est('2027-01-12 00:15'))])],
      '2027-01-11',
      '2027-01-12',
    );
    expect(got.days.map(nursed)).toEqual([[10, 0], [5, 10]]);
    expect(got.days.map((d) => d.feedCount)).toEqual([1, 0]);
  });

  test('S-02.7 the first day of a range gets its part of a feed that began before it', () => {
    const got = figures([nursing(1, est('2027-01-11 23:50'), est('2027-01-12 00:10'))], '2027-01-12', '2027-01-12');
    expect(nursed(got.days[0]!)).toEqual([10, 0]);
    expect(got.days[0]!.feedCount).toBe(0);
  });

  test('S-02.7 a pause between two sides is not nursing time', () => {
    const got = figures(
      [feedFromSegments([seg('left', est('2027-01-12 10:00'), est('2027-01-12 10:12')), seg('right', est('2027-01-12 10:15'), est('2027-01-12 10:25'))])],
      '2027-01-12',
      '2027-01-12',
    );
    expect(nursed(got.days[0]!)).toEqual([12, 10]);
  });

  test('S-02.7 a feed of length 0 makes the day "at least" and leaves it out of the nursing average', () => {
    // 9th first. 10th: 10 min and a feed of length 0. 11th: 20 min. 12th: bottles only, a real 0.
    const zero = est('2027-01-10 14:00');
    const got = figures(
      [
        oz(1, est('2027-01-09 09:00'), 4),
        nursing(2, est('2027-01-10 08:00'), est('2027-01-10 08:10')),
        nursing(3, zero, zero),
        oz(4, est('2027-01-10 20:00'), 4),
        nursing(5, est('2027-01-11 08:00'), est('2027-01-11 08:20')),
        oz(6, est('2027-01-11 14:00'), 4),
        oz(7, est('2027-01-11 20:00'), 4),
        ...fullDay(10, '2027-01-12'),
      ],
      '2027-01-10',
      '2027-01-12',
    );
    expect(got.days.map((d) => [d.breastWithoutLength, d.breastMs.left / MIN, d.feedCount, d.breastCount])).toEqual([
      [1, 10, 3, 2],
      [0, 20, 3, 1],
      [0, 0, 3, 0],
    ]);
    expect(got.averages.nursing).toMatchObject({ mean: 10 * MIN, days: 2 }); // (20 + 0) / 2
    expect(got.averages.feeds.days).toBe(3);
    expect(got.averages.bottleVolume.days).toBe(3);
  });

  test('S-02.7 a stopped feed whose sides all have length 0, with a break between them, is "without a length"', () => {
    // 9th first. 10th: 10 min and the feed of length 0. 11th: 20 min.
    const at = est('2027-01-10 14:00');
    const got = figures(
      [
        oz(1, est('2027-01-09 09:00'), 4),
        nursing(2, est('2027-01-10 08:00'), est('2027-01-10 08:10')),
        feedFromSegments([seg('left', at, at), seg('right', at + 5 * MIN, at + 5 * MIN)], { id: uid(3) }),
        oz(4, est('2027-01-10 20:00'), 4),
        nursing(5, est('2027-01-11 08:00'), est('2027-01-11 08:20')),
        oz(6, est('2027-01-11 14:00'), 4),
        oz(7, est('2027-01-11 20:00'), 4),
      ],
      '2027-01-10',
      '2027-01-11',
    );
    expect(got.days.map((d) => [d.state, d.breastWithoutLength, ...nursed(d)])).toEqual([
      ['counted', 1, 10, 0],
      ['counted', 0, 20, 0],
    ]);
    expect(got.averages.nursing).toMatchObject({ mean: 20 * MIN, days: 1 });
  });

  test('S-02.7 a feed with one side of length 0 and one with a length has a length', () => {
    const at = est('2027-01-12 10:00');
    const got = figures([feedFromSegments([seg('left', at, at), seg('right', at, at + 10 * MIN)])], '2027-01-12', '2027-01-12');
    expect([got.days[0]!.breastWithoutLength, ...nursed(got.days[0]!)]).toEqual([0, 0, 10]);
  });

  test('S-02.7 a running nursing timer counts up to now', () => {
    const got = figures([nursing(1, NOW - 20 * MIN, null)], '2027-01-15', '2027-01-15');
    expect([got.days[0]!.feedCount, got.days[0]!.breastCount, ...nursed(got.days[0]!)]).toEqual([1, 1, 20, 0]);
  });

  test('S-02.7 a running timer across midnight is split', () => {
    const got = figures([nursing(1, est('2027-01-14 23:45'), null)], '2027-01-14', '2027-01-15', est('2027-01-15 00:05'));
    expect(got.days.map(nursed)).toEqual([[15, 0], [5, 0]]);
    expect(got.days.map((d) => d.feedCount)).toEqual([1, 0]);
  });

  test('S-02.7 a timer running exactly 24 h still counts; a longer one is left out', () => {
    const exact = figures([nursing(1, NOW - DAY, null)], '2027-01-14', '2027-01-15');
    expect(exact.days.map(nursed)).toEqual([[2 * 60, 0], [22 * 60, 0]]);
    const over = figures([nursing(1, NOW - DAY - 1, null)], '2027-01-14', '2027-01-15');
    expect(over.days.map((d) => [d.feedCount, ...nursed(d)])).toEqual([[0, 0, 0], [0, 0, 0]]);
    expect([exact.longTimers, over.longTimers]).toEqual([0, 1]);
  });

  test('S-02.7 a nursing timer over 24 h is in no figure and no day state, and is reported', () => {
    // An older feed, so that the log does not start with the timer. It started 14 Jan 21:59.
    const older = oz(1, est('2027-01-09 09:00'), 4);
    const got = figures([older, nursing(2, NOW - DAY - 1, null)], '2027-01-14', '2027-01-15');
    expect(got.days.map((d) => [d.state, d.feedCount, d.breastCount, d.breastWithoutLength, d.betweenMs, ...nursed(d)])).toEqual([
      ['none', 0, 0, 0, null, 0, 0],
      ['today', 0, 0, 0, null, 0, 0],
    ]);
    expect(got.between).toEqual({ meanMs: null, pairs: 0 });
    expect(got.longTimers).toBe(1);
  });

  test('S-02.7 a nursing timer over 24 h makes no pair with the feeds around it', () => {
    // The timer started on the 13th at 10:00, between the feeds of a counted day.
    const got = figures(
      [oz(1, est('2027-01-12 09:00'), 4), ...fullDay(10, '2027-01-13'), nursing(2, est('2027-01-13 10:00'), null)],
      '2027-01-13',
      '2027-01-13',
    );
    expect([got.days[0]!.state, got.days[0]!.feedCount, ...nursed(got.days[0]!)]).toEqual(['counted', 3, 0, 0]);
    expectBetween(got, 2100, 3); // 23 h from the 12th, 360, 360
    expect(got.averages.nursing).toMatchObject({ mean: 0, days: 1 });
    expect(got.longTimers).toBe(1);
  });

  test('S-02.7 D-05 a deleted or a stopped long feed and a long sleep timer are not reported', () => {
    const got = figures([
      feedFromSegments([seg('left', NOW - 2 * DAY, null)], { id: uid(1), deleted: 1 }),
      nursing(2, NOW - 3 * DAY, NOW - 3 * DAY + HOUR),
      night(3, NOW - 2 * DAY, null),
    ]);
    expect(got.longTimers).toBe(0);
  });

  test.each([
    ['one side', [seg('left', NOW, null)]],
    ['a side of length 0 and the running one', [seg('left', NOW, NOW), seg('right', NOW, null)]],
  ])('S-02.7 a running nursing timer of length 0 is not "without a length": %s', (_label, segments) => {
    const got = figures([feedFromSegments(segments)], '2027-01-15', '2027-01-15');
    expect([got.days[0]!.feedCount, got.days[0]!.breastWithoutLength, ...nursed(got.days[0]!)]).toEqual([1, 0, 0, 0]);
  });

  test('S-02.7 a stopped feed of length 0 today is "without a length"', () => {
    const got = figures([nursing(1, NOW, NOW)], '2027-01-15', '2027-01-15');
    expect(got.days[0]!.breastWithoutLength).toBe(1);
  });

  test('S-02.7 D-05 a deleted nursing feed adds no time', () => {
    const gone = feedFromSegments([seg('left', est('2027-01-12 10:00'), est('2027-01-12 10:30'))], { deleted: 1 });
    expect(nursed(figures([gone], '2027-01-12', '2027-01-12').days[0]!)).toEqual([0, 0]);
  });
});

describe('S-02 D-10 D-11 clock changes and the home zone', () => {
  const SPRING = Date.parse('2027-03-20T12:00:00Z');
  const FALL = Date.parse('2027-11-20T12:00:00Z');

  test('S-02.2 TZ-04 spring forward: the time between feeds is the real time', () => {
    const got = figures(
      [
        oz(1, est('2027-03-12 20:00'), 4),
        oz(2, est('2027-03-13 07:00'), 4),
        oz(3, est('2027-03-13 13:00'), 4),
        oz(4, est('2027-03-13 21:00'), 4),
        oz(5, edt('2027-03-14 07:00'), 4),
        oz(6, edt('2027-03-14 13:00'), 4),
        oz(7, edt('2027-03-14 20:00'), 4),
      ],
      '2027-03-13',
      '2027-03-14',
      SPRING,
    );
    expectBetween(got, 2820, 6); // 660, 360, 480, 540 (9 h over the change), 360, 420
    expect(perDay(got)).toEqual([500, 440]);
  });

  test('S-02.2 TZ-04 fall back: the time between feeds is the real time', () => {
    const got = figures(
      [
        oz(1, edt('2027-11-05 20:00'), 4),
        oz(2, edt('2027-11-06 07:00'), 4),
        oz(3, edt('2027-11-06 13:00'), 4),
        oz(4, edt('2027-11-06 21:00'), 4),
        oz(5, est('2027-11-07 07:00'), 4),
        oz(6, est('2027-11-07 13:00'), 4),
        oz(7, est('2027-11-07 23:30'), 4),
      ],
      '2027-11-06',
      '2027-11-07',
      FALL,
    );
    expect(got.days.map((d) => d.feedCount)).toEqual([3, 3]); // 23:30 is still the 25-hour day
    expectBetween(got, 3150, 6); // 660, 360, 480, 660 (11 h over the change), 360, 630
    expect(perDay(got)).toEqual([500, 550]);
  });

  test.each([
    ['spring forward', est('2027-03-14 01:50'), edt('2027-03-14 03:10'), '2027-03-14', SPRING],
    ['fall back', edt('2027-11-07 01:50'), est('2027-11-07 01:10'), '2027-11-07', FALL],
  ])('S-02.7 TZ-04 nursing across the %s is 20 real minutes', (_label, start, end, day, now) => {
    expect(nursed(figures([nursing(1, start, end)], day, day, now).days[0]!)).toEqual([20, 0]);
  });

  test('S-02.1 D-11 the days are those of the home zone, not of the computer or of the entry', () => {
    // 10:00 and 16:00 UTC on the 12th, and 23:00 UTC: in Tokyo (+9) the last one is 08:00 on the 13th.
    const entries = [
      oz(1, Date.parse('2027-01-12T10:00:00Z'), 4, { startZone: 'America/Los_Angeles' }),
      solids(2, Date.parse('2027-01-12T14:00:00Z')),
      nursing(3, Date.parse('2027-01-12T23:00:00Z'), Date.parse('2027-01-12T23:10:00Z')),
    ];
    const at = (zone: string) => figures(entries, '2027-01-12', '2027-01-13', NOW, 'us', zone).days.map((d) => d.feedCount);
    expect(at('Asia/Tokyo')).toEqual([2, 1]);
    expect(at('America/New_York')).toEqual([3, 0]);
    expect(at('Pacific/Auckland')).toEqual([1, 2]); // +13: 23:00 on the 12th, 03:00 and 12:00 on the 13th
  });

  test('S-02.7 D-11 nursing time is cut at the midnight of another home zone', () => {
    // 14:50 to 15:10 UTC is 23:50 to 00:10 in Tokyo.
    const got = figures(
      [nursing(1, Date.parse('2027-01-12T14:50:00Z'), Date.parse('2027-01-12T15:10:00Z'))],
      '2027-01-12',
      '2027-01-13',
      NOW,
      'us',
      'Asia/Tokyo',
    );
    expect(got.days.map(nursed)).toEqual([[10, 0], [10, 0]]);
  });

  test('S-02.1 a feed at midnight belongs to the day that starts', () => {
    const got = figures([oz(1, est('2027-01-12 00:00'), 4)], '2027-01-11', '2027-01-12');
    expect(got.days.map((d) => d.feedCount)).toEqual([0, 1]);
  });
});

describe('S-02.1 S-13 the figures of a day are those Home shows', () => {
  const extra = [
    nursing(90, est('2027-01-11 23:50'), est('2027-01-12 00:10')),
    ml(91, est('2027-01-13 23:00'), 80),
    oz(92, est('2027-01-13 23:30'), 9, { deleted: 1 }),
    nursing(93, NOW - 20 * MIN, null),
  ];

  test.each(['us', 'metric'] as const)('S-02.1 S-13 every day of the week equals summarizeDay (%s)', (unit) => {
    const data = statsData([...WEEK, ...extra]);
    const days = statsDays('2027-01-09', '2027-01-15', NY);
    const got: FeedFigures = feedFigures(data, days, NY, unit);
    days.forEach((d, i) => {
      const home = summarizeDay(data.entries, d, data.now, unit);
      const stats = got.days[i]!;
      expect(counts(stats), d.day).toEqual([home.feedCount, home.breastCount, home.bottleCount, home.solids.count]);
      expect(stats.bottleVolume, d.day).toEqual(home.bottleVolume);
      expect(stats.breastMs, d.day).toEqual(home.breastMs);
    });
  });
});

// #323, decision 463 (ADR 0085 amendment 1): a pair of two solids with the very same start is not a time between feeds.
describe('S-02.13 the foods of one meal are no pair of their own', () => {
  const at = (hhmm: string) => est(`2027-01-12 ${hhmm}`);
  const older = oz(1, est('2027-01-10 09:00'), 4); // two days back: no pair comes from the day before the 12th
  const one = (entries: Entry[]) => figures(entries, '2027-01-12', '2027-01-12');

  test('S-02.13 feeds at 8, 11, 11 (two foods) and 2 PM are 4 feeds, 3 h apart', () => {
    const got = one([older, oz(2, at('08:00'), 4), solids(3, at('11:00')), solids(4, at('11:00')), oz(5, at('14:00'), 4)]);
    expect(counts(got.days[0]!)).toEqual([4, 0, 2, 2]);
    expect(perDay(got)).toEqual([180]);
  });

  test('S-02.13 the range average and the pairs count follow the same rule on a full day', () => {
    // 8:00, 11:00 (two foods), 2 PM, 8 PM: pairs 180, 180, 360 = 720 min / 3 = 4 h. With the meal as a pair: 3 h.
    const got = one([older, oz(2, at('08:00'), 4), solids(3, at('11:00')), solids(4, at('11:00')), oz(5, at('14:00'), 4), oz(6, at('20:00'), 4)]);
    expect([got.days[0]!.state, got.days[0]!.feedCount]).toEqual(['counted', 5]);
    expectBetween(got, 720, 3);
    expect(perDay(got)).toEqual([240]);
  });

  test('S-02.14 two solids 1 minute apart are a pair, as before', () => {
    // 180 + 1 + 179 = 360 min / 3 = 2 h.
    const got = one([older, oz(2, at('08:00'), 4), solids(3, at('11:00')), solids(4, at('11:01')), oz(5, at('14:00'), 4)]);
    expect(perDay(got)).toEqual([120]);
  });

  test('S-02.15 a breast feed and a solid at the same start count as 0, as before; so do two bottles', () => {
    for (const milk of [nursing(3, at('11:00'), at('11:15')), oz(3, at('11:00'), 2)]) {
      const other = milk.kind === 'feed' && milk.details.method === 'bottle' ? oz(4, at('11:00'), 2) : solids(4, at('11:00'));
      // 180 + 0 + 180 = 360 min / 3 = 2 h.
      expect(perDay(one([older, oz(2, at('08:00'), 4), milk, other, oz(5, at('14:00'), 4)]))).toEqual([120]);
    }
  });

  test('S-02.16 three foods at one time are one moment: 8, 11 (three foods) and 2 PM average 3 h', () => {
    const got = one([older, oz(2, at('08:00'), 4), solids(3, at('11:00')), solids(4, at('11:00')), solids(5, at('11:00')), oz(6, at('14:00'), 4)]);
    expect(got.days[0]!.feedCount).toBe(5);
    expect(perDay(got)).toEqual([180]);
  });

  test('S-02.17 a bottle and two foods at one time give one 0, whichever was stored first', () => {
    // 8:00, then bottle and two foods at 11:00, then 2 PM: pairs 180, 0 (the bottle and the meal), 180 = 2 h.
    const milk = oz(3, at('11:00'), 2);
    const a = solids(4, at('11:00'));
    const b = solids(5, at('11:00'));
    for (const atEleven of [[milk, a, b], [a, milk, b], [a, b, milk]]) {
      const got = one([older, oz(2, at('08:00'), 4), ...atEleven, oz(6, at('14:00'), 4)]);
      expect(perDay(got), atEleven.map((e) => e.kind).join()).toEqual([120]);
    }
  });

  test('S-02.18 a meal alone on the first day has no time between feeds: null, not 0', () => {
    const got = one([solids(2, at('11:00')), solids(3, at('11:00'))]);
    expect([got.days[0]!.feedCount, got.days[0]!.betweenMs, got.between.pairs]).toEqual([2, null, 0]);
  });

  test('S-02.18 a meal at midnight pairs once with the last feed of the logged day before (D-11)', () => {
    const got = one([oz(1, est('2027-01-11 23:00'), 4), solids(2, at('00:00')), solids(3, at('00:00'))]);
    expect(perDay(got)).toEqual([60]);
  });

  test('S-02.18 D-10 a meal is one time also when the two foods were logged in different zones', () => {
    const got = one([older, oz(2, at('08:00'), 4), solids(3, at('11:00')), solids(4, at('11:00'), { startZone: 'America/Los_Angeles' }), oz(5, at('14:00'), 4)]);
    expect(perDay(got)).toEqual([180]);
  });
});
