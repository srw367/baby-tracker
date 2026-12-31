// #283 piece 2: sleep per day and longest stretch (S-01, D-05, D-10, D-11; design stats-and-charts.md 3, 4.1, 4.2;
// ADR 0079, 0080, 0081).
//
//   sleepFigures(data, days) = {
//     days: { day, state, totalMs, nightMs, napMs, naps: { count, ms }, longestMs | null }[],
//     averages: { total, night, nap, longest },   each as average() of days.ts, in ms
//     longTimers,                                 running sleep timers over 24 h, left out
//   }
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { sleepFigures } from '../../../src/domain/stats/sleep';
import type { SleepDay } from '../../../src/domain/stats/sleep';
import type { Entry } from '../../../src/domain/types';
import { DAY, HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { edt, est, night, nursing, sleep, statsData } from '../../fixtures/stats';

const figures = (entries: Entry[], from = '2027-01-09', to = '2027-01-15', now = NOW) =>
  sleepFigures(statsData(entries, { now }), statsDays(from, to, NY));

/** [day of month, total, night, nap, longest] in minutes. */
const minutes = (days: SleepDay[]): (number | null)[][] =>
  days.map((d) => [Number(d.day.slice(8)), d.totalMs / MIN, d.nightMs / MIN, d.napMs / MIN, d.longestMs === null ? null : d.longestMs / MIN]);
const dayOf = (days: SleepDay[], day: string): SleepDay => days.find((d) => d.day === day)!;
const mean = (totalMinutes: number, days: number) => (totalMinutes * MIN) / days;

// The week. The first sleep ever is on the 9th. Each line says which day gets what.
const WEEK: Entry[] = [
  night(1, est('2027-01-09 20:00'), est('2027-01-10 06:00')), // 4 h on the 9th, 6 h on the 10th, stretch 10 h on the 10th
  sleep(2, est('2027-01-10 09:00'), est('2027-01-10 10:30')), // 90
  sleep(3, est('2027-01-10 13:00'), est('2027-01-10 15:00')), // 120
  night(4, est('2027-01-10 19:30'), est('2027-01-11 05:30')), // 270 + 330
  sleep(5, est('2027-01-11 10:00'), est('2027-01-11 11:00')), // 60
  sleep(6, est('2027-01-11 14:00'), est('2027-01-11 16:00'), 'dream'), // neither nap nor night: in nothing
  night(7, est('2027-01-11 21:00'), est('2027-01-12 07:00')), // 180 + 420
  sleep(8, est('2027-01-12 12:00'), est('2027-01-12 14:00')), // 120
  sleep(9, est('2027-01-12 14:00'), est('2027-01-12 18:00'), 'night', { deleted: 1 }), // deleted
  sleep(10, est('2027-01-12 23:00'), est('2027-01-13 01:00')), // nap across midnight ...
  night(11, est('2027-01-13 00:30'), est('2027-01-13 06:00')), // ... into a night that starts on the 13th
  sleep(12, est('2027-01-13 15:00'), est('2027-01-13 16:00')), // 60
  night(13, est('2027-01-13 20:00'), est('2027-01-14 04:00')), // 240 + 240, stretch 8 h on the 14th
  sleep(14, est('2027-01-14 11:00'), est('2027-01-14 12:00')), // 60; no sleep in the evening
  night(15, est('2027-01-15 00:30'), est('2027-01-15 06:30')), // 360
  sleep(16, est('2027-01-15 08:00'), est('2027-01-15 09:00')), // 60
  night(17, est('2027-01-15 20:00'), null), // running: 120 at 10 PM
];

describe('S-01.1 the fixture week', () => {
  test('S-01.1 total, night, nap and longest stretch per day, with sleeps across midnight', () => {
    expect(minutes(figures(WEEK).days)).toEqual([
      // day, total, night, nap, longest
      [9, 240, 240, 0, null], // nothing ended on the 9th
      [10, 840, 630, 210, 600], // 360 + 270 night; 90 + 120 naps
      [11, 570, 510, 60, 600], // 330 + 180 night; 60 nap
      [12, 600, 420, 180, 600], // 420 night; 120 + 60 (23:00 to midnight)
      [13, 660, 570, 90, 420], // 330 + 240 night; 30 (00:00 to 00:30) + 60 nap; stretch 23:00 to 06:00
      [14, 300, 240, 60, 480],
      [15, 540, 480, 60, 360], // 360 + 120 night; the running one is shorter than the morning's
    ]);
  });

  test('S-01.1 the state of each day of the week', () => {
    expect(figures(WEEK).days.map((d: SleepDay) => d.state)).toEqual([
      'first', 'counted', 'counted', 'counted', 'counted', 'partial', 'today',
    ]);
  });

  test('S-01.1 naps that start in the day, without their night minutes', () => {
    expect(figures(WEEK).days.map((d: SleepDay) => [d.naps.count, d.naps.ms / MIN])).toEqual([
      [0, 0],
      [2, 210],
      [1, 60],
      [2, 210], // 120, and 23:00 to 01:00 less the 30 minutes that are night on the 13th
      [1, 60],
      [1, 60],
      [1, 60],
    ]);
  });

  test('S-01.1 a nap on the last day of a range sees the night that starts the next day', () => {
    const d = dayOf(figures(WEEK, '2027-01-12', '2027-01-12').days, '2027-01-12');
    expect(d.naps).toEqual({ count: 2, ms: 210 * MIN });
    expect(d.napMs).toBe(180 * MIN);
  });

  test('S-01.1 the first day of a range gets the part and the stretch of a sleep that began before it', () => {
    expect(minutes(figures(WEEK, '2027-01-10', '2027-01-10').days)).toEqual([[10, 840, 630, 210, 600]]);
  });

  test('S-01.1 nap plus night is the total on every day of the week', () => {
    for (const d of figures(WEEK).days as SleepDay[]) expect(d.napMs + d.nightMs, d.day).toBe(d.totalMs);
  });

  test('S-01.5 the averages use the four counted days, the 10th to the 13th', () => {
    const { averages } = figures(WEEK);
    const leftOut = { today: 1, first: 1, partial: 1 };
    expect(averages.total).toEqual({ mean: mean(840 + 570 + 600 + 660, 4), days: 4, leftOut }); // 667.5 min
    expect(averages.night).toEqual({ mean: mean(630 + 510 + 420 + 570, 4), days: 4, leftOut }); // 532.5 min
    expect(averages.nap).toEqual({ mean: mean(210 + 60 + 180 + 90, 4), days: 4, leftOut }); // 135 min
    expect(averages.longest).toEqual({ mean: mean(600 + 600 + 600 + 420, 4), days: 4, leftOut }); // 555 min
  });
});

describe('S-01.2 the longest stretch is at full length on the day it ended', () => {
  test('S-01.2 8 PM to 6 AM is 10 h on the morning day and not on the evening day', () => {
    const [evening, morning] = figures([night(1, est('2027-01-11 20:00'), est('2027-01-12 06:00'))], '2027-01-11', '2027-01-12').days;
    expect(evening!.longestMs).toBeNull();
    expect(evening!.totalMs).toBe(4 * HOUR);
    expect(morning!.longestMs).toBe(10 * HOUR);
    expect(morning!.totalMs).toBe(6 * HOUR);
  });

  test.each([
    ['overlapping', '01:00', '00:00'],
    ['touching', '00:00', '00:00'],
  ])('S-01.2 the same 10 h from two %s entries', (_label, firstEnd, secondStart) => {
    const { days } = figures(
      [night(1, est('2027-01-11 20:00'), est(`2027-01-12 ${firstEnd}`)), night(2, est(`2027-01-12 ${secondStart}`), est('2027-01-12 06:00'))],
      '2027-01-11',
      '2027-01-12',
    );
    expect(days[1]!.longestMs).toBe(10 * HOUR);
    expect(days[1]!.totalMs).toBe(6 * HOUR);
  });

  test('S-01.2 a gap of one minute keeps two stretches', () => {
    const { days } = figures([night(1, est('2027-01-11 20:00'), est('2027-01-12 01:00')), night(2, est('2027-01-12 01:01'), est('2027-01-12 06:00'))]);
    expect(dayOf(days, '2027-01-12').longestMs).toBe(5 * HOUR); // 20:00 to 01:00
  });

  test('S-01.2 a sleep ending one minute before or after midnight', () => {
    const early = figures([night(1, est('2027-01-11 20:00'), est('2027-01-11 23:59'))], '2027-01-11', '2027-01-12').days;
    expect([early[0]!.longestMs, early[1]!.longestMs]).toEqual([239 * MIN, null]);
    const late = figures([night(1, est('2027-01-11 20:00'), est('2027-01-12 00:01'))], '2027-01-11', '2027-01-12').days;
    expect([late[0]!.longestMs, late[1]!.longestMs]).toEqual([null, 241 * MIN]);
  });

  test('S-01.2 a sleep ending exactly at midnight is the stretch of one of the two days, once, at full length', () => {
    const { days } = figures([night(1, est('2027-01-11 20:00'), est('2027-01-12 00:00'))], '2027-01-11', '2027-01-12');
    expect(days.map((d: SleepDay) => d.longestMs).filter((ms: number | null) => ms !== null)).toEqual([4 * HOUR]);
    expect(days.map((d: SleepDay) => d.totalMs)).toEqual([4 * HOUR, 0]);
  });

  test('S-01.2 a sleep ending exactly at 00:00 counts on the day that is ending', () => {
    const { days } = figures([night(1, est('2027-01-11 20:00'), est('2027-01-12 00:00'))], '2027-01-11', '2027-01-12');
    expect(days.map((d: SleepDay) => d.longestMs)).toEqual([4 * HOUR, null]);
  });

  test('S-01.2 a counted day on which no stretch ended has none and is not in that average', () => {
    // Merged 12 Jan 20:00 to 14 Jan 02:00: nothing ends on the 13th, which is full of sleep.
    const got = figures(
      [night(1, est('2027-01-12 20:00'), est('2027-01-13 14:00')), sleep(2, est('2027-01-13 14:00'), est('2027-01-14 02:00'))],
      '2027-01-12',
      '2027-01-14',
    );
    expect(dayOf(got.days, '2027-01-13').state).toBe('counted');
    expect(dayOf(got.days, '2027-01-13').longestMs).toBeNull();
    expect(dayOf(got.days, '2027-01-14').longestMs).toBe(30 * HOUR);
    expect(got.averages.longest).toMatchObject({ mean: null, days: 0 });
    expect(got.averages.total).toMatchObject({ mean: 24 * HOUR, days: 1 });
  });
});

describe('S-01.5 a sleep of no length', () => {
  const at = (wall: string) => sleep(9, est(wall), est(wall));

  test('S-01.5 makes no day full, is no stretch and puts no 0 in an average; the naps stay counted', () => {
    const got = figures(
      [
        sleep(1, est('2027-01-09 10:00'), est('2027-01-09 11:00')),
        at('2027-01-10 03:00'), // alone on the 10th
        sleep(2, est('2027-01-11 10:00'), est('2027-01-11 11:00')),
        sleep(3, est('2027-01-11 03:00'), est('2027-01-11 03:00')), // no night half
        sleep(4, est('2027-01-11 20:00'), est('2027-01-11 20:00')), // no evening half
      ],
      '2027-01-10',
      '2027-01-11',
    );
    expect(got.days.map((d: SleepDay) => [d.state, d.totalMs, d.naps.count, d.longestMs])).toEqual([
      ['none', 0, 1, null],
      ['partial', HOUR, 3, HOUR],
    ]);
    for (const a of [got.averages.total, got.averages.longest]) expect(a).toMatchObject({ mean: null, days: 0 });
  });

  test('S-01.5 a first sleep of no length makes its day none, not first', () => {
    const got = figures([at('2027-01-12 10:00')], '2027-01-12', '2027-01-12');
    expect(got.days.map((d: SleepDay) => [d.state, d.longestMs])).toEqual([['none', null]]);
  });

  test('S-01.5 a sleep just started is no stretch', () => {
    const [today] = figures([night(1, NOW, null)], '2027-01-15', '2027-01-15').days;
    expect([today!.totalMs, today!.longestMs]).toEqual([0, null]);
  });
});

describe('S-01.3 / TZ-04 daylight saving nights', () => {
  test('S-01.3 / TZ-04 spring forward: 10 PM to 6 AM is 7 h, 2 h on the 13th and 5 h on the 14th', () => {
    const { days } = figures([night(1, est('2027-03-13 22:00'), edt('2027-03-14 06:00'))], '2027-03-13', '2027-03-14', Date.parse('2027-03-20T12:00:00Z'));
    expect(days.map((d: SleepDay) => d.totalMs)).toEqual([2 * HOUR, 5 * HOUR]);
    expect(days[1]!.longestMs).toBe(7 * HOUR);
  });

  test('S-01.3 / TZ-04 fall back: 10 PM to 6 AM is 9 h, 2 h on the 6th and 7 h on the 7th', () => {
    const { days } = figures([night(1, edt('2027-11-06 22:00'), est('2027-11-07 06:00'))], '2027-11-06', '2027-11-07', Date.parse('2027-11-20T12:00:00Z'));
    expect(days.map((d: SleepDay) => d.totalMs)).toEqual([2 * HOUR, 7 * HOUR]);
    expect(days[1]!.longestMs).toBe(9 * HOUR);
  });

  test.each([
    // label, from, to, night start, night end = nap overlap, nap end, night hours, nap hours
    ['23', '2027-03-14', '2027-03-20T12:00:00Z', est('2027-03-13 22:00'), edt('2027-03-14 12:00'), edt('2027-03-14 11:00'), edt('2027-03-15 00:00'), 11, 12],
    ['24', '2027-01-12', '2027-01-20T12:00:00Z', est('2027-01-11 22:00'), est('2027-01-12 12:00'), est('2027-01-12 11:00'), est('2027-01-13 00:00'), 12, 12],
    ['25', '2027-11-07', '2027-11-20T12:00:00Z', edt('2027-11-06 22:00'), est('2027-11-07 12:00'), est('2027-11-07 11:00'), est('2027-11-08 00:00'), 13, 12],
  ])('S-01.3 / TZ-04 a %s h day full of sleep: nap plus night is exactly the day', (hours, day, now, nightStart, nightEnd, napStart, napEnd, nightH, napH) => {
    const [d] = figures([night(1, nightStart, nightEnd), sleep(2, napStart, napEnd)], day, day, Date.parse(now)).days;
    expect([d!.totalMs, d!.nightMs, d!.napMs]).toEqual([Number(hours) * HOUR, nightH * HOUR, napH * HOUR]);
  });
});

describe('S-01.6 running sleep, long timers, deleted entries', () => {
  test('S-01.6 a running night counts up to now, in the total and as the stretch so far', () => {
    const [today] = figures([night(1, NOW - 2 * HOUR, null)], '2027-01-15', '2027-01-15').days;
    expect([today!.totalMs, today!.nightMs, today!.longestMs]).toEqual([2 * HOUR, 2 * HOUR, 2 * HOUR]);
  });

  test('S-01.6 a running sleep across midnight is split, and the stretch so far belongs to today', () => {
    const { days } = figures([night(1, est('2027-01-14 23:00'), null)], '2027-01-14', '2027-01-15', est('2027-01-15 00:30'));
    expect(days.map((d: SleepDay) => d.totalMs)).toEqual([60 * MIN, 30 * MIN]);
    expect(days.map((d: SleepDay) => d.longestMs)).toEqual([null, 90 * MIN]);
  });

  test('S-01.6 a timer running exactly 24 h still counts', () => {
    const got = figures([sleep(1, NOW - DAY, null)], '2027-01-14', '2027-01-15');
    expect(got.days.map((d: SleepDay) => d.totalMs)).toEqual([2 * HOUR, 22 * HOUR]);
    expect(got.days[1]!.longestMs).toBe(DAY);
    expect(got.longTimers).toBe(0);
  });

  test('S-01.6 a timer running longer than 24 h is left out of every figure and reported', () => {
    const earlier = sleep(2, est('2026-12-01 10:00'), est('2026-12-01 11:00')); // the log is older than the timer
    const got = figures([earlier, sleep(1, NOW - DAY - 1, null)], '2027-01-14', '2027-01-15');
    expect(got.days.map((d: SleepDay) => [d.totalMs, d.napMs, d.nightMs, d.naps.count, d.longestMs])).toEqual([
      [0, 0, 0, 0, null],
      [0, 0, 0, 0, null],
    ]);
    expect(got.days[0]!.state).toBe('none'); // not a logged day because of a forgotten timer
    expect(got.longTimers).toBe(1);
  });

  test('S-01.6 a long nursing timer is not reported as a sleep timer', () => {
    expect(figures([nursing(1, NOW - 2 * DAY, null)]).longTimers).toBe(0);
  });

  test('S-01.6 deleted entries are ignored, running and forgotten ones too (D-05)', () => {
    const got = figures([
      sleep(1, est('2027-01-12 10:00'), est('2027-01-12 11:00'), 'nap', { deleted: 1 }),
      night(2, NOW - HOUR, null, { deleted: 1 }),
      sleep(3, NOW - 3 * DAY, null, 'nap', { deleted: 1 }),
    ]);
    expect(got.days.every((d: SleepDay) => d.totalMs === 0 && d.longestMs === null && d.naps.count === 0)).toBe(true);
    expect(got.longTimers).toBe(0);
  });

  test('S-01.6 an entry that starts after now is left out until its time comes', () => {
    const got = figures(
      [sleep(1, NOW + 2 * MIN, NOW + 4 * MIN), night(2, NOW + 3 * MIN, null)],
      '2027-01-15',
      '2027-01-15',
    );
    const [today] = got.days;
    expect([today!.totalMs, today!.naps.count, today!.longestMs]).toEqual([0, 0, null]);
  });

  test('S-01.6 a sleep that is neither nap nor night is in no figure', () => {
    const got = figures([sleep(1, est('2027-01-12 10:00'), est('2027-01-12 14:00'), 'dream'), sleep(2, est('2027-01-09 10:00'), est('2027-01-09 11:00'))]);
    const d = dayOf(got.days, '2027-01-12');
    expect([d.totalMs, d.naps.count, d.longestMs, d.state]).toEqual([0, 0, null, 'none']);
  });

  test('S-01.5 an empty log: every figure is empty and every average is null', () => {
    const got = figures([]);
    expect(got.days.map((d: SleepDay) => d.state)).toEqual(['before', 'before', 'before', 'before', 'before', 'before', 'today']);
    expect(minutes(got.days).every((row) => row[1] === 0 && row[4] === null)).toBe(true);
    for (const a of [got.averages.total, got.averages.night, got.averages.nap, got.averages.longest]) {
      expect(a).toMatchObject({ mean: null, days: 0 });
    }
    expect(got.longTimers).toBe(0);
  });
});

describe('S-01.7 entries logged in another zone fall on their home-zone day', () => {
  test('S-01.7 sleeps logged in Tokyo and Los Angeles are cut at New York midnight (D-10, D-11)', () => {
    const { days } = figures(
      [
        // 23:00 to 23:30 on the 11th in New York, the 12th in Tokyo.
        sleep(1, est('2027-01-11 23:00'), est('2027-01-11 23:30'), 'nap', { startZone: 'Asia/Tokyo', endZone: 'Asia/Tokyo' }),
        // 00:30 to 01:30 on the 12th in New York, the 11th in Los Angeles.
        sleep(2, est('2027-01-12 00:30'), est('2027-01-12 01:30'), 'nap', { startZone: 'America/Los_Angeles', endZone: 'America/Los_Angeles' }),
      ],
      '2027-01-11',
      '2027-01-12',
    );
    expect(days.map((d: SleepDay) => [d.totalMs / MIN, d.naps.count, d.longestMs! / MIN])).toEqual([
      [30, 1, 30],
      [60, 1, 60],
    ]);
  });
});
