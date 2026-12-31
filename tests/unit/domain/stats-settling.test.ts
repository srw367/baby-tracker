// #292 piece 6a: the settling figures (S-15, D-05, D-10, D-11; design stats-and-charts.md 3.3, 4.6; ADR 0081).
//
//   settlingFigures(data, days, homeZone, places) = {
//                                                 homeZone: for noon of the day before the range (its first night);
//                                                 places: the saved places, for Home (isHome, places.ts)
//     days: { day,                                in the order given; a night is named after its morning
//             night: { mean | null, ratings, away },  night sleeps that start from noon the day before to noon of `day`;
//                                                 away: any of them, rated or not, was not at Home (isHome)
//             nap: { mean | null, ratings } }[],  naps that start in the day
//     averages: { night, nap },                   each { mean | null, ratings, days }: over all ratings of the rows,
//   }                                             each weighing the same; days = the rows that have one. Exactly the
//                                                 ratings behind the rows: this evening's night sleep is tomorrow's
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { settlingFigures } from '../../../src/domain/stats/settling';
import type { DayKey, Entry, IanaZone, PlaceRecord } from '../../../src/domain/types';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { CHI, DAY, DEVICE_ID, MIN, NOW, NY, PLACE_ID } from '../../fixtures/builders';
import { bottle, diaper, edt, est, sleep, statsData, type Group } from '../../fixtures/stats';

interface SettlingDay {
  day: DayKey;
  night: { mean: number | null; ratings: number; away: boolean };
  nap: { mean: number | null; ratings: number };
}
interface RangeRating {
  mean: number | null;
  ratings: number;
  days: number;
}
interface SettlingFigures {
  days: SettlingDay[];
  averages: { night: RangeRating; nap: RangeRating };
}

type Opts = { now?: number; zone?: IanaZone; first?: Partial<Record<Group, number | null>>; places?: PlaceRecord[] };
type Type = 'nap' | 'night';

const place = (id: PlaceRecord['id'], name: string): PlaceRecord => ({
  id,
  name,
  schemaVersion: SCHEMA_VERSION,
  createdBy: DEVICE_ID,
  createdAt: NOW,
  updatedAt: NOW,
  rev: null,
  deleted: 0,
  dirty: 1,
  localSeq: 1,
});
const PLACES: PlaceRecord[] = [place('home', 'Home'), place(PLACE_ID, 'Cabin')];

/** The figures of `from` to `to`. By default NOW (Fri 15 January 2027, 10 PM) in New York. */
const figures = (entries: Entry[], from = '2027-01-09', to = '2027-01-15', opts: Opts = {}): SettlingFigures => {
  const zone = opts.zone ?? NY;
  const data = statsData(entries, { now: opts.now ?? NOW, ...(opts.first ? { first: opts.first } : {}) });
  return settlingFigures(data, statsDays(from, to, zone), zone, opts.places ?? PLACES);
};

const rowOf = (got: SettlingFigures, day: DayKey): SettlingDay => got.days.find((d) => d.day === day)!;
/** Three decimals, so that 13/3 is written 4.333. */
const short = (mean: number | null): number | null => (mean === null ? null : Math.round(mean * 1000) / 1000);
/** [rating, number of ratings] of each night. */
const nights = (got: SettlingFigures) => got.days.map((d) => [short(d.night.mean), d.night.ratings]);
/** [rating, number of ratings] of each day's naps. */
const naps = (got: SettlingFigures) => got.days.map((d) => [short(d.nap.mean), d.nap.ratings]);
const away = (got: SettlingFigures) => got.days.map((d) => d.night.away);

const NO_RATING: RangeRating = { mean: null, ratings: 0, days: 0 };

/** A sleep of 30 minutes with a rating (null = not rated). */
const rated = (type: Type, n: number, start: number, rating: number | null, over: Record<string, unknown> = {}): Entry =>
  sleep(n, start, start + 30 * MIN, type, { details: { type, rating, settleMinutes: null }, ...over });
const night = (n: number, start: number, rating: number | null, over: Record<string, unknown> = {}): Entry =>
  rated('night', n, start, rating, over);
const nap = (n: number, start: number, rating: number | null, over: Record<string, unknown> = {}): Entry =>
  rated('nap', n, start, rating, over);
/** A sleep whose timer still runs. */
const running = (type: Type, n: number, start: number, rating: number | null, over: Record<string, unknown> = {}): Entry =>
  sleep(n, start, null, type, { details: { type, rating, settleMinutes: null }, ...over });

const CABIN = { location: { placeId: PLACE_ID, name: 'Cabin' } };
const TYPED = { location: { placeId: null, name: 'Cabin' } };

/** `tyo('2027-01-11 12:00')`: Tokyo (+09:00). */
const tyo = (wall: string): number => Date.parse(`${wall.replace(' ', 'T')}:00+09:00`);
/** `cst('2027-01-11 11:30')`: Chicago standard time (-06:00). */
const cst = (wall: string): number => Date.parse(`${wall.replace(' ', 'T')}:00-06:00`);
/** Well after every clock change of 2027 used below. */
const LATER = Date.parse('2028-01-10T12:00:00Z');

// The week, Sat 9 to Fri 15 January 2027. By hand:
//   night  9: 2 (the evening of the 8th), 4          = 3      (2 ratings)
//   night 10: 3, one not rated                       = 3      (1)
//   night 11: one not rated, in the Cabin            = none   (0), away
//   night 12: nothing                                = none   (0)
//   night 13: 5 (in the Cabin), 4, 4                 = 13/3   (3), away
//   night 14: 1                                      = 1      (1)
//   night 15: 2                                      = 2      (1)
//   all night ratings: 2+4+3+5+4+4+1+2 = 25, 8 ratings in 5 nights
//   naps   9: 1, one not rated                       = 1      (1)
//   naps  11: 5 (in the Cabin), 2                    = 3.5    (2)
//   naps  12: one not rated                          = none   (0)
//   naps  13: 2                                      = 2      (1)
//   naps  15: 4, 4                                   = 4      (2)
//   all nap ratings: 1+5+2+2+4+4 = 18, 6 ratings on 4 days
const WEEK: Entry[] = [
  night(1, est('2027-01-08 20:00'), 2),
  night(2, est('2027-01-09 02:30'), 4),
  nap(3, est('2027-01-09 09:00'), 1),
  nap(4, est('2027-01-09 14:00'), null),

  night(10, est('2027-01-09 19:30'), 3),
  night(11, est('2027-01-10 05:20'), null),

  night(20, est('2027-01-10 20:00'), null, CABIN),
  nap(21, est('2027-01-11 13:00'), 5, CABIN),
  nap(22, est('2027-01-11 16:00'), 2),

  nap(30, est('2027-01-12 10:00'), null),

  night(40, est('2027-01-12 21:00'), 5, CABIN),
  night(41, est('2027-01-13 01:00'), 4),
  night(42, est('2027-01-13 04:00'), 4),
  nap(43, est('2027-01-13 12:30'), 2),

  night(50, est('2027-01-13 20:00'), 1),

  night(60, est('2027-01-14 19:00'), 2),
  nap(61, est('2027-01-15 09:00'), 4),
  nap(62, est('2027-01-15 15:00'), 4),
];

describe('S-15.1 the rating per night and per nap day', () => {
  test('S-15.1 the rows are the days of the range, in order', () => {
    expect(figures(WEEK).days.map((d) => d.day)).toEqual(['2027-01-09', '2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15']);
  });

  test('S-15.1 the fixture week: the rating per night and the number of ratings behind it', () => {
    expect(nights(figures(WEEK))).toEqual([
      [3, 2],
      [3, 1],
      [null, 0],
      [null, 0],
      [4.333, 3],
      [1, 1],
      [2, 1],
    ]);
  });

  test('S-15.1 the fixture week: the rating per nap day and the number of ratings behind it', () => {
    expect(naps(figures(WEEK))).toEqual([
      [1, 1],
      [null, 0],
      [3.5, 2],
      [null, 0],
      [2, 1],
      [null, 0],
      [4, 2],
    ]);
  });

  test('S-15.1 the fixture week: the nights with sleep away from Home', () => {
    expect(away(figures(WEEK))).toEqual([false, false, true, false, true, false, false]);
  });

  test('S-15.1 the result is exactly the days and the two range averages', () => {
    const got = figures([night(1, est('2027-01-10 20:00'), 2), nap(2, est('2027-01-11 13:00'), 5)], '2027-01-11', '2027-01-11');
    expect(got).toEqual({
      days: [{ day: '2027-01-11', night: { mean: 2, ratings: 1, away: false }, nap: { mean: 5, ratings: 1 } }],
      averages: { night: { mean: 2, ratings: 1, days: 1 }, nap: { mean: 5, ratings: 1, days: 1 } },
    });
  });

  test('S-15.1 a sleep without a rating is left out and is no 0', () => {
    const got = figures(
      [
        night(1, est('2027-01-10 20:00'), null),
        night(2, est('2027-01-11 01:00'), 4),
        nap(3, est('2027-01-11 09:00'), null),
        nap(4, est('2027-01-11 13:00'), 3),
      ],
      '2027-01-11',
      '2027-01-11',
    );
    expect(nights(got)).toEqual([[4, 1]]);
    expect(naps(got)).toEqual([[3, 1]]);
  });

  test('S-15.1 with no entries every night and day is null with no rating, and so are the averages', () => {
    const got = figures([]);
    expect(got.days).toHaveLength(7);
    expect(got.days.every((d) => d.night.mean === null && d.night.ratings === 0 && !d.night.away)).toBe(true);
    expect(got.days.every((d) => d.nap.mean === null && d.nap.ratings === 0)).toBe(true);
    expect(got.averages).toEqual({ night: NO_RATING, nap: NO_RATING });
  });

  test('S-15.1 a range with sleeps but no rating has null, not 0', () => {
    const got = figures([night(1, est('2027-01-10 20:00'), null), nap(2, est('2027-01-11 13:00'), null)]);
    expect(nights(got).every(([mean, n]) => mean === null && n === 0)).toBe(true);
    expect(naps(got).every(([mean, n]) => mean === null && n === 0)).toBe(true);
    expect(got.averages).toEqual({ night: NO_RATING, nap: NO_RATING });
  });

  test('S-15.1 nights and naps are never mixed, also at the same hours', () => {
    // A nap at 8 PM on the 10th is a nap of the 10th; the night sleep at 9 PM is of the night of the 11th.
    const got = figures([nap(1, est('2027-01-10 20:00'), 1), night(2, est('2027-01-10 21:00'), 5)], '2027-01-10', '2027-01-11');
    expect(naps(got)).toEqual([
      [1, 1],
      [null, 0],
    ]);
    expect(nights(got)).toEqual([
      [null, 0],
      [5, 1],
    ]);
    expect(got.averages).toEqual({ night: { mean: 5, ratings: 1, days: 1 }, nap: { mean: 1, ratings: 1, days: 1 } });
  });

  test('S-15.1 a nap that overlaps a night sleep keeps its rating with the naps', () => {
    const got = figures(
      [night(1, est('2027-01-11 05:00'), 2), nap(2, est('2027-01-11 05:10'), 4)],
      '2027-01-11',
      '2027-01-11',
    );
    expect(nights(got)).toEqual([[2, 1]]);
    expect(naps(got)).toEqual([[4, 1]]);
  });

  test('S-15.1 two rated night sleeps that overlap are two ratings', () => {
    const got = figures([night(1, est('2027-01-10 20:00'), 2), night(2, est('2027-01-10 20:05'), 5)], '2027-01-11', '2027-01-11');
    expect(nights(got)).toEqual([[3.5, 2]]); // (2 + 5) / 2
    expect(got.averages.night).toEqual({ mean: 3.5, ratings: 2, days: 1 });
  });

  test('S-15.1 a nap is on the day it starts, up to and from midnight', () => {
    const got = figures(
      [
        sleep(1, est('2027-01-10 23:59'), est('2027-01-11 01:00'), 'nap', { details: { type: 'nap', rating: 1, settleMinutes: null } }),
        nap(2, est('2027-01-11 00:00'), 5),
      ],
      '2027-01-10',
      '2027-01-11',
    );
    expect(naps(got)).toEqual([
      [1, 1],
      [5, 1],
    ]);
  });

  test('S-15.1 other kinds of entries and sleep of another type are in no figure', () => {
    const got = figures([
      sleep(1, est('2027-01-10 20:00'), est('2027-01-10 21:00'), 'other', {
        details: { type: 'other', rating: 5, settleMinutes: null },
        ...CABIN,
      }),
      bottle(2, est('2027-01-10 22:00'), CABIN),
      diaper(3, est('2027-01-11 09:00'), CABIN),
    ]);
    expect(got.days.every((d) => d.night.ratings === 0 && d.nap.ratings === 0 && !d.night.away)).toBe(true);
    expect(got.averages).toEqual({ night: NO_RATING, nap: NO_RATING });
  });

  test('S-15.1 S-16 one sleep away among sleeps at Home marks the night', () => {
    const got = figures(
      [night(1, est('2027-01-10 20:00'), 2), night(2, est('2027-01-11 01:00'), 2, CABIN), night(3, est('2027-01-11 04:00'), 2)],
      '2027-01-11',
      '2027-01-11',
    );
    expect(away(got)).toEqual([true]);
  });

  test('S-15.1 S-16 an away night without a rating is marked and has no rating', () => {
    const got = figures([night(1, est('2027-01-10 20:00'), null, CABIN)], '2027-01-11', '2027-01-11');
    expect(rowOf(got, '2027-01-11').night).toEqual({ mean: null, ratings: 0, away: true });
  });

  test('S-15.1 S-16 an away nap marks no night', () => {
    const got = figures([night(1, est('2027-01-10 20:00'), 2), nap(2, est('2027-01-10 19:00'), 3, CABIN), nap(3, est('2027-01-11 09:00'), 3, CABIN)]);
    expect(away(got)).toEqual([false, false, false, false, false, false, false]);
  });

  test('S-15.1 S-16 Home is the place with the id of Home, whatever name the entry kept', () => {
    const got = figures(
      [night(1, est('2027-01-10 20:00'), 2, { location: { placeId: 'home', name: 'Our flat' } })],
      '2027-01-11',
      '2027-01-11',
    );
    expect(away(got)).toEqual([false]);
  });

  test('S-15.1 S-16 a typed place with another name is away', () => {
    const got = figures([night(1, est('2027-01-10 20:00'), 2, TYPED)], '2027-01-11', '2027-01-11');
    expect(away(got)).toEqual([true]);
  });

  test('S-15.1 S-16 a night at a typed place named like Home is not marked as away', () => {
    // Home has been renamed, so only its present name, in any case and spacing, is Home.
    const got = figures(
      [night(1, est('2027-01-10 20:00'), 2, { location: { placeId: null, name: 'our  FLAT' } })],
      '2027-01-11',
      '2027-01-11',
      { places: [place('home', 'Our flat')] },
    );
    expect(rowOf(got, '2027-01-11').night).toEqual({ mean: 2, ratings: 1, away: false });
  });

  test('S-15.1 tonight after midnight: a running night sleep counts at once', () => {
    const got = figures([running('night', 1, est('2027-01-14 23:00'), 4, CABIN)], '2027-01-14', '2027-01-15', {
      now: est('2027-01-15 02:00'),
    });
    expect(nights(got)).toEqual([
      [null, 0],
      [4, 1],
    ]);
    expect(away(got)).toEqual([false, true]);
    expect(got.averages.night).toEqual({ mean: 4, ratings: 1, days: 1 });
  });

  test('S-15.1 a night sleep rated as it starts, of no length yet, counts at once', () => {
    const now = est('2027-01-15 02:00');
    const got = figures([running('night', 1, now, 3)], '2027-01-15', '2027-01-15', { now });
    expect(nights(got)).toEqual([[3, 1]]);
  });

  test('S-15.1 a stopped sleep of no length keeps its rating', () => {
    const at = est('2027-01-11 13:00');
    const got = figures(
      [sleep(1, at, at, 'nap', { details: { type: 'nap', rating: 2, settleMinutes: null } })],
      '2027-01-11',
      '2027-01-11',
    );
    expect(naps(got)).toEqual([[2, 1]]);
  });

  test('S-15.1 a running nap counts in today’s rating', () => {
    const got = figures([running('nap', 1, est('2027-01-15 21:00'), 5)], '2027-01-15', '2027-01-15');
    expect(naps(got)).toEqual([[5, 1]]);
    expect(got.averages.nap).toEqual({ mean: 5, ratings: 1, days: 1 });
  });

  test('S-15.1 the state of the day plays no part: the first day, partly logged days and today count', () => {
    // For sleep the 13th is the first day, the 14th is partly logged (no sleep from 6 PM) and the 15th is today.
    const got = figures(
      [nap(1, est('2027-01-13 13:00'), 1), nap(2, est('2027-01-14 13:00'), 2), nap(3, est('2027-01-15 13:00'), 3), night(4, est('2027-01-14 01:00'), 4)],
      '2027-01-13',
      '2027-01-15',
      { first: { sleep: est('2027-01-13 13:00') } },
    );
    expect(got.averages.nap).toEqual({ mean: 2, ratings: 3, days: 3 });
    expect(got.averages.night).toEqual({ mean: 4, ratings: 1, days: 1 });
  });

  test('S-15.1 a forgotten timer, over 24 h, gives no rating and marks no night', () => {
    const got = figures(
      [running('night', 1, NOW - DAY - MIN, 5, CABIN), night(2, est('2027-01-15 01:00'), 1)],
      '2027-01-14',
      '2027-01-15',
    );
    expect(nights(got)).toEqual([
      [null, 0],
      [1, 1],
    ]);
    expect(away(got)).toEqual([false, false]);
    expect(got.averages.night).toEqual({ mean: 1, ratings: 1, days: 1 });
  });

  test('S-15.1 a forgotten nap timer gives no rating', () => {
    const got = figures([running('nap', 1, NOW - DAY - MIN, 5)], '2027-01-14', '2027-01-15');
    expect(got.averages.nap).toEqual(NO_RATING);
  });

  test('S-15.1 a timer running exactly 24 h still counts', () => {
    const got = figures([running('night', 1, NOW - DAY, 5, CABIN)], '2027-01-15', '2027-01-15');
    expect(rowOf(got, '2027-01-15').night).toEqual({ mean: 5, ratings: 1, away: true });
  });

  test('S-15.1 D-05 a deleted sleep gives no rating and marks no night', () => {
    const got = figures(
      [
        night(1, est('2027-01-10 20:00'), 5, { ...CABIN, deleted: 1 }),
        night(2, est('2027-01-11 01:00'), 1),
        nap(3, est('2027-01-11 13:00'), 5, { deleted: 1 }),
      ],
      '2027-01-11',
      '2027-01-11',
    );
    expect(rowOf(got, '2027-01-11')).toEqual({ day: '2027-01-11', night: { mean: 1, ratings: 1, away: false }, nap: { mean: null, ratings: 0 } });
    expect(got.averages).toEqual({ night: { mean: 1, ratings: 1, days: 1 }, nap: NO_RATING });
  });

  test('S-15.1 a sleep that starts after now is left out until its time comes', () => {
    const entries = [night(1, est('2027-01-15 08:05'), 5, CABIN), nap(2, est('2027-01-15 08:05'), 4)];
    const before = figures(entries, '2027-01-15', '2027-01-15', { now: est('2027-01-15 08:00') });
    expect(rowOf(before, '2027-01-15')).toEqual({ day: '2027-01-15', night: { mean: null, ratings: 0, away: false }, nap: { mean: null, ratings: 0 } });
    const then = figures(entries, '2027-01-15', '2027-01-15', { now: est('2027-01-15 08:05') });
    expect(rowOf(then, '2027-01-15')).toEqual({ day: '2027-01-15', night: { mean: 5, ratings: 1, away: true }, nap: { mean: 4, ratings: 1 } });
  });
});

describe('S-15.2 the night borders and the range averages', () => {
  test('S-15.2 11:59 AM belongs to that morning’s night, noon to the next', () => {
    const got = figures([night(1, est('2027-01-11 11:59'), 1), night(2, est('2027-01-11 12:00'), 5, CABIN)], '2027-01-11', '2027-01-12');
    expect(nights(got)).toEqual([
      [1, 1],
      [5, 1],
    ]);
    expect(away(got)).toEqual([false, true]);
  });

  test('S-15.2 1 ms before noon belongs to that morning’s night, noon to the next', () => {
    const noon = est('2027-01-11 12:00');
    const got = figures([night(1, noon - 1, 1), night(2, noon, 5)], '2027-01-11', '2027-01-12');
    expect(nights(got)).toEqual([
      [1, 1],
      [5, 1],
    ]);
  });

  test('S-15.2 3 PM, 4 PM, 11:59 PM, midnight and the next morning are one night', () => {
    const got = figures(
      [
        night(1, est('2027-01-11 15:00'), 1),
        night(2, est('2027-01-11 16:00'), 2),
        night(3, est('2027-01-11 23:59'), 3),
        night(4, est('2027-01-12 00:00'), 4),
        night(5, est('2027-01-12 11:00'), 5),
      ],
      '2027-01-11',
      '2027-01-12',
    );
    expect(nights(got)).toEqual([
      [null, 0],
      [3, 5], // (1 + 2 + 3 + 4 + 5) / 5
    ]);
  });

  test('S-15.2 the first night of the range takes the night sleeps from noon of the day before', () => {
    const got = figures(
      [
        night(1, est('2027-01-08 11:59'), 5, CABIN), // the night of the 8th
        night(2, est('2027-01-08 12:00'), 1),
        night(3, est('2027-01-08 20:00'), 2),
      ],
      '2027-01-09',
      '2027-01-10',
    );
    expect(nights(got)).toEqual([
      [1.5, 2], // (1 + 2) / 2
      [null, 0],
    ]);
    expect(away(got)).toEqual([false, false]);
    expect(got.averages.night).toEqual({ mean: 1.5, ratings: 2, days: 1 });
  });

  test('S-15.2 the last night of a past range ends at noon of its last day', () => {
    const got = figures(
      [
        night(1, est('2027-01-10 11:59'), 2),
        night(2, est('2027-01-10 12:00'), 5, CABIN), // the night of the 11th
        night(3, est('2027-01-10 20:00'), 5, CABIN),
        night(4, est('2027-01-11 01:00'), 5),
      ],
      '2027-01-09',
      '2027-01-10',
    );
    expect(nights(got)).toEqual([
      [null, 0],
      [2, 1],
    ]);
    expect(away(got)).toEqual([false, false]);
    expect(got.averages.night).toEqual({ mean: 2, ratings: 1, days: 1 });
  });

  // This evening's night sleep (the 14th, 10 PM, in the Cabin, rated 5) belongs to the night of the 15th.
  const THIS_EVENING = [night(1, est('2027-01-13 20:00'), 1), running('night', 2, est('2027-01-14 22:00'), 5, CABIN)];

  test('S-15.2 up to midnight this evening’s rating is in no row and not in the range average', () => {
    const got = figures(THIS_EVENING, '2027-01-13', '2027-01-14', { now: est('2027-01-14 23:59') });
    expect(nights(got)).toEqual([
      [null, 0],
      [1, 1],
    ]);
    expect(away(got)).toEqual([false, false]);
    expect(got.averages.night).toEqual({ mean: 1, ratings: 1, days: 1 });
  });

  test('S-15.2 from midnight this evening’s rating is in the new day’s row and in the range average', () => {
    const got = figures(THIS_EVENING, '2027-01-14', '2027-01-15', { now: est('2027-01-15 00:00') });
    expect(nights(got)).toEqual([
      [1, 1],
      [5, 1],
    ]);
    expect(away(got)).toEqual([false, true]);
    expect(got.averages.night).toEqual({ mean: 3, ratings: 2, days: 2 }); // (1 + 5) / 2
  });

  test('S-15.2 naps of the day before and the day after the range are in no figure', () => {
    const got = figures(
      [nap(1, est('2027-01-08 23:00'), 5), nap(2, est('2027-01-09 13:00'), 2), nap(3, est('2027-01-11 00:00'), 5)],
      '2027-01-09',
      '2027-01-10',
    );
    expect(naps(got)).toEqual([
      [2, 1],
      [null, 0],
    ]);
    expect(got.averages.nap).toEqual({ mean: 2, ratings: 1, days: 1 });
  });

  test('S-15.2 the fixture week: the night average is over all 8 ratings, in 5 nights', () => {
    // 25 / 8. The mean of the five nights' means would be 2.667.
    expect(figures(WEEK).averages.night).toEqual({ mean: 3.125, ratings: 8, days: 5 });
  });

  test('S-15.2 the fixture week: the nap average is over all 6 ratings, on 4 days', () => {
    // 18 / 6. The mean of the four days' means would be 2.625.
    expect(figures(WEEK).averages.nap).toEqual({ mean: 3, ratings: 6, days: 4 });
  });

  test('S-15.2 a 30-day range takes its ratings from the first night to the last', () => {
    const got = figures(
      [
        night(1, est('2026-12-16 11:00'), 1), // the night of 16 December, before the range
        night(2, est('2026-12-16 20:00'), 5),
        night(3, est('2027-01-01 20:00'), 2),
        night(4, est('2027-01-14 20:00'), 2),
      ],
      '2026-12-17',
      '2027-01-15',
    );
    expect(got.days).toHaveLength(30);
    expect(rowOf(got, '2026-12-17').night.mean).toBe(5);
    expect(rowOf(got, '2027-01-02').night.mean).toBe(2);
    expect(rowOf(got, '2027-01-15').night.mean).toBe(2);
    expect(got.averages.night).toEqual({ mean: 3, ratings: 3, days: 3 });
  });

  test('S-15.2 D-10 TZ-04 spring forward: each night still ends at noon by the clock', () => {
    const got = figures(
      [
        night(1, est('2027-03-13 11:59'), 1),
        night(2, est('2027-03-13 12:00'), 2),
        night(3, edt('2027-03-14 11:59'), 4),
        night(4, edt('2027-03-14 12:00'), 5),
      ],
      '2027-03-13',
      '2027-03-15',
      { now: LATER },
    );
    expect(nights(got)).toEqual([
      [1, 1],
      [3, 2], // (2 + 4) / 2
      [5, 1],
    ]);
    expect(got.averages.night).toEqual({ mean: 3, ratings: 4, days: 3 });
  });

  test('S-15.2 D-10 TZ-04 spring forward on the day before the range: its noon starts the first night', () => {
    const got = figures([night(1, edt('2027-03-14 11:59'), 1), night(2, edt('2027-03-14 12:00'), 5)], '2027-03-15', '2027-03-15', {
      now: LATER,
    });
    expect(nights(got)).toEqual([[5, 1]]);
  });

  test('S-15.2 D-10 TZ-04 fall back: each night still ends at noon by the clock, both 1:30s in it', () => {
    const got = figures(
      [
        night(1, edt('2027-11-06 12:00'), 2),
        night(2, edt('2027-11-07 01:30'), 1),
        night(3, est('2027-11-07 01:30'), 1),
        night(4, est('2027-11-07 11:59'), 4),
        night(5, est('2027-11-07 12:00'), 5),
      ],
      '2027-11-06',
      '2027-11-08',
      { now: LATER },
    );
    expect(nights(got)).toEqual([
      [null, 0],
      [2, 4], // (2 + 1 + 1 + 4) / 4
      [5, 1],
    ]);
    expect(got.averages.night).toEqual({ mean: 2.6, ratings: 5, days: 2 }); // 13 / 5
  });

  test('S-15.2 D-10 TZ-04 fall back on the day before the range: its noon starts the first night', () => {
    const got = figures([night(1, est('2027-11-07 11:59'), 1), night(2, est('2027-11-07 12:00'), 5)], '2027-11-08', '2027-11-08', {
      now: LATER,
    });
    expect(nights(got)).toEqual([[5, 1]]);
  });

  test('S-15.2 D-10 TZ-04 a range starting on the spring forward day: its first night starts at noon the day before', () => {
    const got = figures([night(1, est('2027-03-13 11:59'), 1), night(2, est('2027-03-13 12:00'), 5)], '2027-03-14', '2027-03-14', {
      now: LATER,
    });
    expect(nights(got)).toEqual([[5, 1]]);
  });

  test('S-15.2 D-10 TZ-04 a range starting on the fall back day: its first night starts at noon the day before', () => {
    const got = figures([night(1, edt('2027-11-06 11:59'), 1), night(2, edt('2027-11-06 12:00'), 5)], '2027-11-07', '2027-11-07', {
      now: LATER,
    });
    expect(nights(got)).toEqual([[5, 1]]);
  });

  test('S-15.2 D-10 TZ-04 naps on the days the clocks change stay on their day', () => {
    const spring = figures(
      [nap(1, est('2027-03-14 00:00'), 1), nap(2, edt('2027-03-14 23:59'), 3), nap(3, edt('2027-03-15 00:00'), 5)],
      '2027-03-14',
      '2027-03-15',
      { now: LATER },
    );
    expect(naps(spring)).toEqual([
      [2, 2],
      [5, 1],
    ]);
    const autumn = figures(
      [nap(1, edt('2027-11-07 00:00'), 1), nap(2, est('2027-11-07 23:59'), 3), nap(3, est('2027-11-08 00:00'), 5)],
      '2027-11-07',
      '2027-11-08',
      { now: LATER },
    );
    expect(naps(autumn)).toEqual([
      [2, 2],
      [5, 1],
    ]);
  });

  test('S-15.2 D-11 noon and midnight are those of the home zone, not of New York or the computer', () => {
    const inTokyo = { startZone: 'Asia/Tokyo', endZone: 'Asia/Tokyo' };
    const got = figures(
      [
        night(5, tyo('2027-01-10 11:59'), 5, inTokyo), // the night of the 10th, before the range
        night(6, tyo('2027-01-10 12:00'), 3, inTokyo),
        nap(1, tyo('2027-01-11 00:30'), 2, inTokyo),
        night(2, tyo('2027-01-11 11:59'), 1, inTokyo),
        night(3, tyo('2027-01-11 12:00'), 5, inTokyo),
        nap(4, tyo('2027-01-12 08:00'), 4, inTokyo),
      ],
      '2027-01-11',
      '2027-01-12',
      { zone: 'Asia/Tokyo' },
    );
    expect(nights(got)).toEqual([
      [2, 2], // (3 + 1) / 2
      [5, 1],
    ]);
    expect(naps(got)).toEqual([
      [2, 1],
      [4, 1],
    ]);
  });

  test('S-15.2 D-11 a sleep logged in another zone goes by the home zone', () => {
    const inChicago = { startZone: CHI, endZone: CHI };
    // 11:30 AM in Chicago is 12:30 PM at home; 11:30 PM on the 10th is 12:30 AM on the 11th.
    const got = figures(
      [night(1, cst('2027-01-11 11:30'), 5, inChicago), nap(2, cst('2027-01-10 23:30'), 2, inChicago)],
      '2027-01-10',
      '2027-01-12',
    );
    expect(nights(got)).toEqual([
      [null, 0],
      [null, 0],
      [5, 1],
    ]);
    expect(naps(got)).toEqual([
      [null, 0],
      [2, 1],
      [null, 0],
    ]);
  });
});
