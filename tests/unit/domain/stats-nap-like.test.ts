// #313 piece B4: the days the Sleep tab names because a night looks like a nap (F-23, S-22; design
// whole-nights-and-nap-warning.md 5). The words are in tests/unit/ui/stats-sleep-nap-like.test.ts.
//
// INTERFACE (two fields of the pure sleepFigures; design 2.2 has the first):
//
//   sleepFigures(data, days, homeZone).napLike: DayKey[]
//       The home-zone day of the START of each entry that takes part, is nap-like by isNapLike (its own zone), and whose
//       start day OR the day of its bar is in `days`. Each day once, oldest first. Empty when there is none.
//   sleepFigures(data, days, homeZone).napLikeNextMorning: boolean
//       True when every entry behind `napLike` is in the bar of the day after its start day, so the sentence about the
//       next morning is true. Not read when `napLike` is empty.
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { sleepFigures } from '../../../src/domain/stats/sleep';
import type { Entry } from '../../../src/domain/types';
import { MIN, NOW, NY } from '../../fixtures/builders';
import { est, night, sleep, statsData } from '../../fixtures/stats';

// Sat 9 to Fri 15 January 2027. NOW is Fri 15, 10 PM.
const figures = (entries: Entry[], now = NOW, from = '2027-01-09', to = '2027-01-15') =>
  sleepFigures(statsData(entries, { now }), statsDays(from, to, NY), NY);
const jan = (wall: string): number => est(`2027-01-${wall}`);
/** A night of one hour from the wall clock of New York. */
const hour = (n: number, wall: string): Entry => night(n, jan(wall), jan(wall) + 60 * MIN);
/** A night of one hour logged in another zone, from its UTC start. */
const away = (n: number, iso: string, zone: string): Entry =>
  night(n, Date.parse(iso), Date.parse(iso) + 60 * MIN, { startZone: zone, endZone: zone });

describe('F-23.8 which days are named', () => {
  test('F-23.8 S-22 the start day, for an entry that counts for the next morning', () => {
    const got = figures([night(1, jan('11 13:00'), jan('11 14:30'))]);
    expect(got.napLike).toEqual(['2027-01-11']);
    expect(got.napLikeNextMorning).toBe(true);
    expect(got.perDay.days[3]).toMatchObject({ day: '2027-01-12', nightMs: 90 * MIN }); // it still counts there
  });

  test('F-23.8 noon and 3:59 PM are named, 11:59 AM and 4 PM are not', () => {
    const got = figures([hour(1, '10 11:59'), hour(2, '11 12:00'), hour(3, '12 15:59'), hour(4, '13 16:00')]);
    expect(got.napLike).toEqual(['2027-01-11', '2027-01-12']);
  });

  test('F-23.8 two entries on one day name it once, and the days come oldest first', () => {
    const got = figures([hour(1, '13 14:00'), hour(2, '11 15:00'), hour(3, '11 12:30')]);
    expect(got.napLike).toEqual(['2027-01-11', '2027-01-13']);
  });

  test('F-23.8 at the start of the range: the day before is named, its bar is the first day; two days before is not', () => {
    const got = figures([hour(1, '07 13:00'), hour(2, '08 13:00')]);
    expect(got.napLike).toEqual(['2027-01-08']);
    expect(got.napLikeNextMorning).toBe(true);
  });

  test('F-23.8 at the end of the range: the last day is named although its bar is the day after', () => {
    expect(figures([hour(1, '15 13:00')]).napLike).toEqual(['2027-01-15']);
    // Read on the 17th: an afternoon after the range is neither on a day of it nor in one of its bars.
    expect(figures([hour(1, '16 13:00')], jan('17 12:00')).napLike).toEqual([]);
  });

  test('F-23.8 a range of one day names the day before, whose bar it is, and the day itself', () => {
    const got = figures([hour(1, '10 13:00'), hour(2, '11 13:00'), hour(3, '12 13:00'), hour(4, '13 13:00')], NOW, '2027-01-12', '2027-01-12');
    expect(got.napLike).toEqual(['2027-01-11', '2027-01-12']);
  });

  test('F-23.8 S-22 a running night that began this afternoon is named', () => {
    expect(figures([night(1, jan('15 13:00'), null)]).napLike).toEqual(['2027-01-15']);
  });

  test.each([
    ['no entries', []],
    ['nights from 8 PM', [hour(1, '11 20:00'), hour(2, '12 20:00')]],
    ['a nap at 1 PM', [sleep(1, jan('11 13:00'), jan('11 14:00'))]],
    ['a deleted night', [night(1, jan('11 13:00'), jan('11 14:00'), { deleted: 1 })]],
    ['a sleep of another type', [sleep(1, jan('11 13:00'), jan('11 14:00'), 'dream')]],
    ['a timer running over 24 hours', [night(1, jan('13 13:00'), null)]],
    ['a night ahead of the clock', [hour(1, '16 13:00')]],
  ])('F-23.8 S-22 nothing is named for %s', (_label, entries) => {
    expect(figures(entries as Entry[]).napLike).toEqual([]);
  });

  test('F-23.8 S-19 a full day with such a night stays in the average', () => {
    const got = figures([
      hour(1, '09 20:00'), // the log starts before the day looked at
      hour(2, '11 13:00'), // looks like a nap; bar of the 12th
      hour(3, '11 20:00'), // the evening before
      hour(4, '12 01:00'), // that morning
      sleep(5, jan('12 17:00'), jan('12 18:00')), // something in its own evening
    ]);
    expect(got.napLike).toEqual(['2027-01-11']);
    expect(got.perDay.days[3]).toMatchObject({ day: '2027-01-12', state: 'counted', nightMs: 180 * MIN });
  });
});

describe('F-23.8 D-10 D-11 entries logged in other zones', () => {
  test('F-23.8 D-11 8 PM in Paris, 2 PM at home, is not named', () => {
    expect(figures([away(1, '2027-01-11T19:00:00Z', 'Europe/Paris')]).napLike).toEqual([]);
  });

  test('F-23.8 D-11 1 PM in Paris is 7 AM at home: named, and it does not count for the next morning', () => {
    const got = figures([away(1, '2027-01-11T12:00:00Z', 'Europe/Paris')]);
    expect(got.napLike).toEqual(['2027-01-11']);
    expect(got.napLikeNextMorning).toBe(false);
  });

  test('F-23.8 D-11 one such entry is enough to leave the sentence about the next morning out', () => {
    const got = figures([hour(1, '12 13:00'), away(2, '2027-01-11T12:00:00Z', 'Europe/Paris')]);
    expect(got.napLike).toEqual(['2027-01-11', '2027-01-12']);
    expect(got.napLikeNextMorning).toBe(false);
  });

  test('F-23.8 D-11 1 PM in Tokyo is 11 PM the day before at home: the home day is named, and it counts for the next', () => {
    const got = figures([away(1, '2027-01-12T04:00:00Z', 'Asia/Tokyo')]); // 13:00 on the 12th in Tokyo
    expect(got.napLike).toEqual(['2027-01-11']);
    expect(got.napLikeNextMorning).toBe(true);
  });

  test('F-23.8 D-11 at the edges the bar goes by the home clock: 7 AM on the day before the range is in no bar of it', () => {
    expect(figures([away(1, '2027-01-08T12:00:00Z', 'Europe/Paris')]).napLike).toEqual([]);
    expect(figures([away(1, '2027-01-09T12:00:00Z', 'Europe/Paris')]).napLike).toEqual(['2027-01-09']);
  });
});
