// #283 piece 2: sleep per day and longest stretch (S-01, D-05, D-10, D-11; design stats-and-charts.md 3, 4.1, 4.2;
// ADR 0079, 0080, 0081). #312 (ADR 0087, design whole-nights-and-nap-warning.md): a bar of sleep per day is the night
// that ended that morning plus that day's naps. The longest stretch keeps its rule and its values. The new rules
// themselves (S-01.30 to S-01.42) are in stats-whole-nights.test.ts.
//
//   sleepFigures(data, days, homeZone) = {
//     perDay:  { days: { day, state, totalMs, nightMs, napMs }[], average },
//     longest: { days: { day, state, longestMs | null }[], average },   each average as average() of days.ts, in ms
//     tonight, napLike,
//     longTimers,                                                       running sleep timers over 24 h, left out
//   }
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { patternFigures } from '../../../src/domain/stats/pattern';
import { sleepFigures } from '../../../src/domain/stats/sleep';
import type { NightDay } from '../../../src/domain/stats/sleep';
import type { Entry } from '../../../src/domain/types';
import { DAY, HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { edt, est, night, nursing, sleep, statsData } from '../../fixtures/stats';

const figures = (entries: Entry[], from = '2027-01-09', to = '2027-01-15', now = NOW) =>
  sleepFigures(statsData(entries, { now }), statsDays(from, to, NY), NY);
type Figures = ReturnType<typeof figures>;

/** [day of month, total, night, nap, longest] in minutes. */
const minutes = ({ perDay, longest }: Figures): (number | null)[][] =>
  perDay.days.map((d: NightDay, i) => {
    const stretch = longest.days[i]!.longestMs;
    return [Number(d.day.slice(8)), d.totalMs / MIN, d.nightMs / MIN, d.napMs / MIN, stretch === null ? null : stretch / MIN];
  });
const dayOf = <Row extends { day: string }>(days: readonly Row[], day: string): Row => days.find((d) => d.day === day)!;
const totals = (got: Figures) => got.perDay.days.map((d) => d.totalMs);
const stretches = (got: Figures) => got.longest.days.map((d) => d.longestMs);
const mean = (totalMinutes: number, days: number) => (totalMinutes * MIN) / days;

// The week. The first sleep ever is on the 9th. Each line says which day gets what.
const WEEK: Entry[] = [
  night(1, est('2027-01-09 20:00'), est('2027-01-10 06:00')), // 600 in the bar of the 10th, stretch 10 h on the 10th
  sleep(2, est('2027-01-10 09:00'), est('2027-01-10 10:30')), // 90
  sleep(3, est('2027-01-10 13:00'), est('2027-01-10 15:00')), // 120
  night(4, est('2027-01-10 19:30'), est('2027-01-11 05:30')), // 600, bar of the 11th
  sleep(5, est('2027-01-11 10:00'), est('2027-01-11 11:00')), // 60
  sleep(6, est('2027-01-11 14:00'), est('2027-01-11 16:00'), 'dream'), // neither nap nor night: in nothing
  night(7, est('2027-01-11 21:00'), est('2027-01-12 07:00')), // 600, bar of the 12th
  sleep(8, est('2027-01-12 12:00'), est('2027-01-12 14:00')), // 120
  sleep(9, est('2027-01-12 14:00'), est('2027-01-12 18:00'), 'night', { deleted: 1 }), // deleted
  sleep(10, est('2027-01-12 23:00'), est('2027-01-13 01:00')), // nap across midnight ...
  night(11, est('2027-01-13 00:30'), est('2027-01-13 06:00')), // ... into a night that starts on the 13th, which takes 30 min
  sleep(12, est('2027-01-13 15:00'), est('2027-01-13 16:00')), // 60
  night(13, est('2027-01-13 20:00'), est('2027-01-14 04:00')), // 480, bar of the 14th, stretch 8 h on the 14th
  sleep(14, est('2027-01-14 11:00'), est('2027-01-14 12:00')), // 60; no sleep in the evening
  night(15, est('2027-01-15 00:30'), est('2027-01-15 06:30')), // 360
  sleep(16, est('2027-01-15 08:00'), est('2027-01-15 09:00')), // 60
  night(17, est('2027-01-15 20:00'), null), // running, tonight: the bar of the 16th
];

describe('S-01.1 the fixture week', () => {
  test('S-01.1 total, night before, naps and longest stretch per day, with sleeps across midnight', () => {
    expect(minutes(figures(WEEK))).toEqual([
      // day, total, night before, naps, longest
      [9, 0, 0, 0, null], // nothing ended on the 9th, and the first night is the 10th's
      [10, 810, 600, 210, 600], // 600 night; 90 + 120 naps
      [11, 660, 600, 60, 600],
      [12, 810, 600, 210, 600], // naps: 120, and 23:00 to 00:30
      [13, 390, 330, 60, 420], // stretch 23:00 to 06:00
      [14, 540, 480, 60, 480],
      [15, 420, 360, 60, 360],
    ]);
  });

  test('S-01.1 S-19 the state of each day of the week, in each chart', () => {
    const got = figures(WEEK);
    // The 12th: its nap from 11 PM runs past midnight. The 14th: nothing was logged in its evening.
    expect(got.perDay.days.map((d) => d.state)).toEqual(['before', 'first', 'counted', 'partial', 'counted', 'partial', 'today']);
    expect(got.longest.days.map((d) => d.state)).toEqual(['first', 'counted', 'counted', 'counted', 'counted', 'partial', 'today']);
  });

  test('S-01.1 the naps of each day, without their night minutes', () => {
    // The 12th: 120, and 23:00 to 01:00 less the 30 minutes that are night on the 13th.
    expect(figures(WEEK).perDay.days.map((d) => d.napMs / MIN)).toEqual([0, 210, 60, 210, 60, 60, 60]);
  });

  test('S-01.1 a nap on the last day of a range sees the night that starts the next day', () => {
    expect(dayOf(figures(WEEK, '2027-01-12', '2027-01-12').perDay.days, '2027-01-12').napMs).toBe(210 * MIN);
  });

  test('S-01.1 the first day of a range gets the whole night that began before it, and its stretch', () => {
    expect(minutes(figures(WEEK, '2027-01-10', '2027-01-10'))).toEqual([[10, 810, 600, 210, 600]]);
  });

  test('S-01.1 nap plus night is the total on every day of the week', () => {
    for (const d of figures(WEEK).perDay.days) expect(d.napMs + d.nightMs, d.day).toBe(d.totalMs);
  });

  test('S-01.5 the averages: sleep per day over the full days 11 and 13, the longest stretch over 10 to 13', () => {
    const got = figures(WEEK);
    const leftOut = { today: 1, first: 1, partial: 1 };
    expect(got.perDay.average).toEqual({ mean: mean(660 + 390, 2), days: 2, leftOut: { today: 1, first: 1, partial: 2 } }); // 525 min
    expect(got.longest.average).toEqual({ mean: mean(600 + 600 + 600 + 420, 4), days: 4, leftOut }); // 555 min
  });
});

describe('S-01.40 the longest stretch and the 24-hour pattern do not change with the new bars', () => {
  test('S-01.40 the longest stretches and their average of the fixture week are as before', () => {
    const { longest } = figures(WEEK);
    expect(longest.days.map((d) => (d.longestMs === null ? null : d.longestMs / MIN))).toEqual([null, 600, 600, 600, 420, 480, 360]);
    expect(longest.average).toEqual({ mean: 555 * MIN, days: 4, leftOut: { today: 1, first: 1, partial: 1 } });
  });

  test('S-01.40 the 24-hour pattern of the fixture week still cuts at midnight', () => {
    const days = statsDays('2027-01-09', '2027-01-10', NY);
    const got = patternFigures(statsData(WEEK), days, NY);
    const bars = Object.fromEntries(got.days.map((d) => [d.day, d.bars.map((b) => [b.from, b.to])]));
    // Minutes of the home clock: 20:00 to 24:00 on the 9th; to 06:00, two naps and the evening on the 10th.
    expect(bars['2027-01-09']).toEqual([[1200, 1440]]);
    expect(bars['2027-01-10']).toEqual([[0, 360], [540, 630], [780, 900], [1170, 1440]]);
  });
});

describe('S-01.2 the longest stretch is at full length on the day it ended', () => {
  test('S-01.2 8 PM to 6 AM is 10 h on the morning day and not on the evening day', () => {
    const got = figures([night(1, est('2027-01-11 20:00'), est('2027-01-12 06:00'))], '2027-01-11', '2027-01-12');
    expect(stretches(got)).toEqual([null, 10 * HOUR]);
    expect(totals(got)).toEqual([0, 10 * HOUR]);
  });

  test.each([
    ['overlapping', '01:00', '00:00'],
    ['touching', '00:00', '00:00'],
  ])('S-01.2 the same 10 h from two %s entries', (_label, firstEnd, secondStart) => {
    const got = figures(
      [night(1, est('2027-01-11 20:00'), est(`2027-01-12 ${firstEnd}`)), night(2, est(`2027-01-12 ${secondStart}`), est('2027-01-12 06:00'))],
      '2027-01-11',
      '2027-01-12',
    );
    expect(stretches(got)[1]).toBe(10 * HOUR);
    expect(totals(got)).toEqual([0, 10 * HOUR]);
  });

  test('S-01.2 a gap of one minute keeps two stretches', () => {
    const { longest } = figures([night(1, est('2027-01-11 20:00'), est('2027-01-12 01:00')), night(2, est('2027-01-12 01:01'), est('2027-01-12 06:00'))]);
    expect(dayOf(longest.days, '2027-01-12').longestMs).toBe(5 * HOUR); // 20:00 to 01:00
  });

  test('S-01.2 a sleep ending one minute before or after midnight', () => {
    const early = figures([night(1, est('2027-01-11 20:00'), est('2027-01-11 23:59'))], '2027-01-11', '2027-01-12');
    expect(stretches(early)).toEqual([239 * MIN, null]);
    const late = figures([night(1, est('2027-01-11 20:00'), est('2027-01-12 00:01'))], '2027-01-11', '2027-01-12');
    expect(stretches(late)).toEqual([null, 241 * MIN]);
  });

  test('S-01.2 a sleep ending exactly at midnight is the stretch of one of the two days, once, at full length', () => {
    const got = figures([night(1, est('2027-01-11 20:00'), est('2027-01-12 00:00'))], '2027-01-11', '2027-01-12');
    expect(stretches(got).filter((ms) => ms !== null)).toEqual([4 * HOUR]);
    expect(totals(got)).toEqual([0, 4 * HOUR]); // the night is the 12th's
  });

  test('S-01.2 a sleep ending exactly at 00:00 counts on the day that is ending', () => {
    const got = figures([night(1, est('2027-01-11 20:00'), est('2027-01-12 00:00'))], '2027-01-11', '2027-01-12');
    expect(stretches(got)).toEqual([4 * HOUR, null]);
  });

  test('S-01.2 a counted day on which no stretch ended has none and is not in that average; its bar can pass 24 h', () => {
    // Merged 12 Jan 20:00 to 14 Jan 02:00: nothing ends on the 13th, which is full of sleep.
    const got = figures(
      [
        night(9, est('2027-01-05 20:00'), est('2027-01-06 06:00')), // the log is older
        night(1, est('2027-01-12 20:00'), est('2027-01-13 14:00')),
        sleep(2, est('2027-01-13 14:00'), est('2027-01-14 02:00')),
      ],
      '2027-01-12',
      '2027-01-14',
    );
    expect(dayOf(got.longest.days, '2027-01-13').state).toBe('counted');
    expect(dayOf(got.longest.days, '2027-01-13').longestMs).toBeNull();
    expect(dayOf(got.longest.days, '2027-01-14').longestMs).toBe(30 * HOUR);
    expect(got.longest.average).toMatchObject({ mean: null, days: 0 });
    // The bar of the 13th: 18 h of night and the 12 h nap that started on it. The nap runs past midnight, so not in the average.
    expect(dayOf(got.perDay.days, '2027-01-13')).toMatchObject({ totalMs: 30 * HOUR, state: 'partial' });
    expect(got.perDay.average).toMatchObject({ mean: null, days: 0 });
  });
});

describe('S-01.5 a sleep of no length', () => {
  const at = (wall: string) => sleep(9, est(wall), est(wall));

  test('S-01.5 makes no day full, is no stretch, adds no minute and puts no 0 in an average', () => {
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
    expect(got.perDay.days.map((d) => [d.state, d.totalMs])).toEqual([['none', 0], ['partial', HOUR]]);
    expect(got.longest.days.map((d) => [d.state, d.longestMs])).toEqual([['none', null], ['partial', HOUR]]);
    for (const a of [got.perDay.average, got.longest.average]) expect(a).toMatchObject({ mean: null, days: 0 });
  });

  test('S-01.5 a first sleep of no length makes its day neither first nor full', () => {
    const got = figures([at('2027-01-12 10:00')], '2027-01-12', '2027-01-12');
    // Sleep per day: the day has no bar and no bar came before it (design 2). The longest stretch: as before.
    expect(got.perDay.days.map((d) => [d.state, d.totalMs])).toEqual([['before', 0]]);
    expect(got.longest.days.map((d) => [d.state, d.longestMs])).toEqual([['none', null]]);
  });

  test('S-01.5 a sleep just started is no stretch', () => {
    const got = figures([night(1, NOW, null)], '2027-01-15', '2027-01-15');
    expect([totals(got), stretches(got)]).toEqual([[0], [null]]);
  });
});

describe('S-01.3 / TZ-04 daylight saving nights', () => {
  test('S-01.3 / TZ-04 spring forward: 10 PM to 6 AM is 7 h, all in the bar of the 14th', () => {
    const got = figures([night(1, est('2027-03-13 22:00'), edt('2027-03-14 06:00'))], '2027-03-13', '2027-03-14', Date.parse('2027-03-20T12:00:00Z'));
    expect(totals(got)).toEqual([0, 7 * HOUR]);
    expect(stretches(got)[1]).toBe(7 * HOUR);
  });

  test('S-01.3 / TZ-04 fall back: 10 PM to 6 AM is 9 h, all in the bar of the 7th', () => {
    const got = figures([night(1, edt('2027-11-06 22:00'), est('2027-11-07 06:00'))], '2027-11-06', '2027-11-07', Date.parse('2027-11-20T12:00:00Z'));
    expect(totals(got)).toEqual([0, 9 * HOUR]);
    expect(stretches(got)[1]).toBe(9 * HOUR);
  });

  test.each([
    // label, day, now, night start, night end, nap start, nap end, night hours. The nap runs to midnight: 13 h, 1 of them night.
    ['23', '2027-03-14', '2027-03-20T12:00:00Z', est('2027-03-13 22:00'), edt('2027-03-14 12:00'), edt('2027-03-14 11:00'), edt('2027-03-15 00:00'), 13],
    ['24', '2027-01-12', '2027-01-20T12:00:00Z', est('2027-01-11 22:00'), est('2027-01-12 12:00'), est('2027-01-12 11:00'), est('2027-01-13 00:00'), 14],
    ['25', '2027-11-07', '2027-11-20T12:00:00Z', edt('2027-11-06 22:00'), est('2027-11-07 12:00'), est('2027-11-07 11:00'), est('2027-11-08 00:00'), 15],
  ])('S-01.3 / TZ-04 a %s h day: the night at its full length, and 12 h of naps without the night minutes', (_hours, day, now, nightStart, nightEnd, napStart, napEnd, nightH) => {
    const [d] = figures([night(1, nightStart, nightEnd), sleep(2, napStart, napEnd)], day, day, Date.parse(now)).perDay.days;
    expect([d!.totalMs, d!.nightMs, d!.napMs]).toEqual([(nightH + 12) * HOUR, nightH * HOUR, 12 * HOUR]);
  });
});

describe('S-01.6 running sleep, long timers, deleted entries', () => {
  test('S-01.6 a night running since this evening is the stretch so far; it is tonight, not in the bar of today', () => {
    const got = figures([night(1, NOW - 2 * HOUR, null)], '2027-01-15', '2027-01-15');
    expect([totals(got), stretches(got), got.tonight]).toEqual([[0], [2 * HOUR], true]);
  });

  test('S-01.6 a running night across midnight is whole in the bar of today, as is the stretch so far', () => {
    const got = figures([night(1, est('2027-01-14 23:00'), null)], '2027-01-14', '2027-01-15', est('2027-01-15 00:30'));
    expect(totals(got)).toEqual([0, 90 * MIN]);
    expect(stretches(got)).toEqual([null, 90 * MIN]);
  });

  test('S-01.6 a timer running exactly 24 h still counts', () => {
    const got = figures([sleep(1, NOW - DAY, null)], '2027-01-14', '2027-01-15');
    expect(totals(got)).toEqual([DAY, 0]); // a nap, so it is whole in the day it started
    expect(stretches(got)[1]).toBe(DAY);
    expect(got.longTimers).toBe(0);
  });

  test('S-01.6 a timer running longer than 24 h is left out of every figure and reported', () => {
    const earlier = sleep(2, est('2026-12-01 10:00'), est('2026-12-01 11:00')); // the log is older than the timer
    const got = figures([earlier, sleep(1, NOW - DAY - 1, null)], '2027-01-14', '2027-01-15');
    expect(got.perDay.days.map((d) => [d.totalMs, d.napMs, d.nightMs])).toEqual([[0, 0, 0], [0, 0, 0]]);
    expect(stretches(got)).toEqual([null, null]);
    expect(got.perDay.days[0]!.state).toBe('none'); // not a logged day because of a forgotten timer
    expect(got.longest.days[0]!.state).toBe('none');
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
    expect(totals(got)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(stretches(got)).toEqual([null, null, null, null, null, null, null]);
    expect([got.longTimers, got.tonight]).toEqual([0, false]);
  });

  test('S-01.6 an entry that starts after now is left out until its time comes', () => {
    const got = figures(
      [sleep(1, NOW + 2 * MIN, NOW + 4 * MIN), night(2, NOW + 3 * MIN, null)],
      '2027-01-15',
      '2027-01-15',
    );
    expect([totals(got), stretches(got), got.tonight]).toEqual([[0], [null], false]);
  });

  test('S-01.6 a sleep that is neither nap nor night is in no figure', () => {
    const got = figures([sleep(1, est('2027-01-12 10:00'), est('2027-01-12 14:00'), 'dream'), sleep(2, est('2027-01-09 10:00'), est('2027-01-09 11:00'))]);
    const d = dayOf(got.perDay.days, '2027-01-12');
    expect([d.totalMs, d.state]).toEqual([0, 'none']);
    expect(dayOf(got.longest.days, '2027-01-12').longestMs).toBeNull();
  });

  test('S-01.5 an empty log: every figure is empty and every average is null', () => {
    const got = figures([]);
    for (const chart of [got.perDay, got.longest]) {
      expect(chart.days.map((d) => d.state)).toEqual(['before', 'before', 'before', 'before', 'before', 'before', 'today']);
      expect(chart.average).toMatchObject({ mean: null, days: 0 });
    }
    expect(totals(got)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(stretches(got)).toEqual([null, null, null, null, null, null, null]);
    expect(got.longTimers).toBe(0);
  });
});

describe('S-01.7 entries logged in another zone fall on their home-zone day', () => {
  test('S-01.7 naps logged in Tokyo and Los Angeles fall on the day of the New York clock (D-10, D-11)', () => {
    const got = figures(
      [
        // 23:00 to 23:30 on the 11th in New York, the 12th in Tokyo.
        sleep(1, est('2027-01-11 23:00'), est('2027-01-11 23:30'), 'nap', { startZone: 'Asia/Tokyo', endZone: 'Asia/Tokyo' }),
        // 00:30 to 01:30 on the 12th in New York, the 11th in Los Angeles.
        sleep(2, est('2027-01-12 00:30'), est('2027-01-12 01:30'), 'nap', { startZone: 'America/Los_Angeles', endZone: 'America/Los_Angeles' }),
      ],
      '2027-01-11',
      '2027-01-12',
    );
    expect(totals(got)).toEqual([30 * MIN, 60 * MIN]);
    expect(stretches(got)).toEqual([30 * MIN, 60 * MIN]);
  });
});
