// #283 piece 2: the days of a range and their state (S-01, D-10, D-11; design stats-and-charts.md 3.1, 3.2; ADR 0080).
//
//   statsDays(from, to, homeZone)    both ends included; { day, start, end, at6, at12, at18, atNight }
//   dayIndex(days, instant)          index of the day holding the instant, else -1
//   dayStates(days, data, group)     one DayState per day
//   average(rows)                    { mean, days, leftOut: { today, first, partial } } over { state, value } rows
import { describe, expect, test } from 'vitest';
import { average, dayIndex, dayStates, statsDays } from '../../../src/domain/stats/days';
import type { DayState, StatsDay } from '../../../src/domain/stats/days';
import type { Entry } from '../../../src/domain/types';
import { HOUR, NOW, NY } from '../../fixtures/builders';
import { bottle, diaper, dose, edt, est, night, nursing, outing, reading, sleep, solids, statsData, type Group } from '../../fixtures/stats';

const WEEK = () => statsDays('2027-01-09', '2027-01-15', NY);
const LONG_AGO = est('2026-12-01 12:00');
const utc = (iso: string): number => Date.parse(iso);

const statesOf = (group: Group, entries: Entry[], first?: number | null): DayState[] =>
  dayStates(WEEK(), statsData(entries, first === undefined ? {} : { first: { [group]: first } }), group);

/** The state of one finished day, with the group's first entry long before it. */
const stateOn = (day: string, group: Group, entries: Entry[]): DayState =>
  dayStates(statsDays(day, day, NY), statsData(entries, { now: utc('2027-12-01T12:00:00Z'), first: { [group]: LONG_AGO } }), group)[0]!;

describe('S-01.3 / TZ-04 the days of a range in the home zone', () => {
  test('S-01.3 the week is seven contiguous days, oldest first, from 05:00Z to 05:00Z (D-11)', () => {
    const days = WEEK();
    expect(days.map((d: StatsDay) => d.day)).toEqual([
      '2027-01-09', '2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15',
    ]);
    expect(days[0]).toMatchObject({
      start: utc('2027-01-09T05:00:00Z'),
      at6: utc('2027-01-09T11:00:00Z'),
      at12: utc('2027-01-09T17:00:00Z'),
      at18: utc('2027-01-09T23:00:00Z'),
      atNight: utc('2027-01-09T21:00:00Z'),
      end: utc('2027-01-10T05:00:00Z'),
    });
    for (let i = 1; i < days.length; i++) expect(days[i]!.start).toBe(days[i - 1]!.end);
  });

  test('S-01.3 / TZ-04 the spring-forward day is 23 h and keeps 6, 12 and 18 by the clock', () => {
    const [before, day, after] = statsDays('2027-03-13', '2027-03-15', NY) as [StatsDay, StatsDay, StatsDay];
    expect(before.end - before.start).toBe(24 * HOUR);
    expect(day).toMatchObject({
      start: utc('2027-03-14T05:00:00Z'),
      at6: utc('2027-03-14T10:00:00Z'),
      at12: utc('2027-03-14T16:00:00Z'),
      at18: utc('2027-03-14T22:00:00Z'),
      atNight: utc('2027-03-14T20:00:00Z'),
      end: utc('2027-03-15T04:00:00Z'),
    });
    expect(day.end - day.start).toBe(23 * HOUR);
    expect(after.start).toBe(day.end);
  });

  test('S-01.3 / TZ-04 the fall-back day is 25 h and keeps 6, 12 and 18 by the clock', () => {
    const [day, after] = statsDays('2027-11-07', '2027-11-08', NY) as [StatsDay, StatsDay];
    expect(day).toMatchObject({
      start: utc('2027-11-07T04:00:00Z'),
      at6: utc('2027-11-07T11:00:00Z'),
      at12: utc('2027-11-07T17:00:00Z'),
      at18: utc('2027-11-07T23:00:00Z'),
      atNight: utc('2027-11-07T21:00:00Z'),
      end: utc('2027-11-08T05:00:00Z'),
    });
    expect(day.end - day.start).toBe(25 * HOUR);
    expect(after.start).toBe(day.end);
  });

  test('S-01.3 one day, a year boundary, a leap day and 30 days', () => {
    const keys = (a: string, b: string): string[] => statsDays(a, b, NY).map((d: StatsDay) => d.day);
    expect(keys('2027-01-15', '2027-01-15')).toEqual(['2027-01-15']);
    expect(keys('2026-12-31', '2027-01-01')).toEqual(['2026-12-31', '2027-01-01']);
    expect(keys('2028-02-28', '2028-03-01')).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']);
    expect(keys('2026-12-17', '2027-01-15')).toHaveLength(30);
  });
});

describe('S-01.7 the day of an instant is its home-zone day', () => {
  test('S-01.7 midnight edges: the first instant belongs to the day, the end to the next one', () => {
    const days = WEEK();
    expect(dayIndex(days, est('2027-01-09 00:00'))).toBe(0);
    expect(dayIndex(days, est('2027-01-10 00:00') - 1)).toBe(0);
    expect(dayIndex(days, est('2027-01-10 00:00'))).toBe(1);
    expect(dayIndex(days, est('2027-01-15 23:59'))).toBe(6);
  });

  test('S-01.7 an instant before or after the range has no day', () => {
    const days = WEEK();
    expect(dayIndex(days, est('2027-01-09 00:00') - 1)).toBe(-1);
    expect(dayIndex(days, est('2027-01-16 00:00'))).toBe(-1);
    expect(dayIndex([], est('2027-01-12 00:00'))).toBe(-1);
  });

  test('S-01.7 another home zone moves the same instant to another day (D-11)', () => {
    // 23:30 on the 11th in New York is 13:30 on the 12th in Tokyo.
    const at = est('2027-01-11 23:30');
    expect(dayIndex(WEEK(), at)).toBe(2);
    expect(dayIndex(statsDays('2027-01-09', '2027-01-15', 'Asia/Tokyo'), at)).toBe(3);
  });
});

describe('S-01.4 day states', () => {
  // Sleep: first entry on the 10th; 11th logged at night and in the evening; 12th nothing; 13th early only;
  // 14th evening only; 15th is today.
  const SLEEPS = [
    sleep(1, est('2027-01-10 10:00'), est('2027-01-10 11:00')),
    night(2, est('2027-01-11 01:00'), est('2027-01-11 05:00')),
    night(3, est('2027-01-11 19:00'), est('2027-01-11 20:00')),
    night(4, est('2027-01-13 02:00'), est('2027-01-13 06:00')),
    night(5, est('2027-01-14 19:00'), est('2027-01-14 23:00')),
  ];

  test('S-01.4 sleep: before, first, counted, none, partial, partial, today', () => {
    expect(statesOf('sleep', SLEEPS)).toEqual(['before', 'first', 'counted', 'none', 'partial', 'partial', 'today']);
  });

  test.each(['feeds', 'diapers'] as const)('S-01.4 %s: before, first, counted, none, partial, partial, today', (group) => {
    const at = (n: number, wall: string): Entry => (group === 'feeds' ? bottle(n, est(wall)) : diaper(n, est(wall)));
    const full = (n: number, day: string): Entry[] => [at(n, `${day} 07:00`), at(n + 1, `${day} 13:00`), at(n + 2, `${day} 19:00`)];
    const entries = [
      ...full(10, '2027-01-10'),
      ...full(20, '2027-01-11'),
      at(30, '2027-01-13 03:00'), // only in the night: not nothing, not a full day
      at(31, '2027-01-14 07:00'),
      at(32, '2027-01-14 13:00'), // no start in the evening
      at(33, '2027-01-15 07:00'),
    ];
    expect(statesOf(group, entries)).toEqual(['before', 'first', 'counted', 'none', 'partial', 'partial', 'today']);
  });

  test.each([
    ['outings', (n: number, t: number) => outing(n, t)],
    ['medicine', (n: number, t: number) => dose(n, t)],
    ['temperature', (n: number, t: number) => reading(n, t)],
  ] as const)('S-01.4 %s: a day with any entry is a real zero; no entry of any kind is none; no first or partial', (group, make) => {
    const entries = [
      make(1, est('2027-01-10 10:00')),
      diaper(2, est('2027-01-11 22:00')), // only another kind: nobody forgot, a real zero
      night(3, est('2027-01-11 22:30'), est('2027-01-12 06:00')), // reaches into the 12th, where nothing STARTS
      make(4, est('2027-01-13 03:00')),
      make(5, est('2027-01-14 09:00')),
    ];
    expect(statesOf(group, entries)).toEqual(['before', 'counted', 'counted', 'none', 'counted', 'counted', 'today']);
  });

  test('S-01.4 a week with feeds and no sleep is none for sleep and counted for feeds', () => {
    const entries: Entry[] = [sleep(1, LONG_AGO, LONG_AGO + HOUR), bottle(2, LONG_AGO)];
    for (let d = 9; d <= 14; d++) {
      const day = `2027-01-${String(d).padStart(2, '0')}`;
      // One of each kind of feed: bottle, breast and solids all count.
      entries.push(bottle(d * 10, est(`${day} 07:00`)), nursing(d * 10 + 1, est(`${day} 13:00`), est(`${day} 13:20`)), solids(d * 10 + 2, est(`${day} 19:00`)));
    }
    expect(statesOf('sleep', entries)).toEqual(['none', 'none', 'none', 'none', 'none', 'none', 'today']);
    expect(statesOf('feeds', entries)).toEqual(['counted', 'counted', 'counted', 'counted', 'counted', 'counted', 'today']);
    expect(statesOf('diapers', entries)).toEqual(['before', 'before', 'before', 'before', 'before', 'before', 'today']);
  });

  test.each(['sleep', 'feeds', 'diapers', 'outings', 'medicine', 'temperature'] as const)(
    'S-01.4 an empty log: %s is before on every finished day, and today is today',
    (group) => {
      expect(statesOf(group, [])).toEqual(['before', 'before', 'before', 'before', 'before', 'before', 'today']);
    },
  );

  test('S-01.4 today stays today when the first entry is today', () => {
    expect(statesOf('sleep', [sleep(1, est('2027-01-15 08:00'), est('2027-01-15 09:00'))])[6]).toBe('today');
  });

  test('S-01.4 deleted entries make no state (D-05)', () => {
    const gone = sleep(9, est('2027-01-12 01:00'), est('2027-01-12 23:00'), 'nap', { deleted: 1 });
    expect(statesOf('sleep', [gone], LONG_AGO)).toEqual(['none', 'none', 'none', 'none', 'none', 'none', 'today']);
  });

  test.each([
    ['ends just before 4 PM', '15:00', '15:59', 'partial'],
    ['ends at 4 PM', '15:00', '16:00', 'partial'],
    ['starts at 4 PM', '16:00', '16:01', 'counted'],
    ['reaches past 4 PM', '15:00', '16:01', 'counted'],
  ])('S-01.4 sleep, evening half: a sleep that %s', (_label, from, to, state) => {
    const entries = [
      night(1, est('2027-01-12 00:00'), est('2027-01-12 01:00')),
      sleep(2, est(`2027-01-12 ${from}`), est(`2027-01-12 ${to}`)),
    ];
    expect(stateOn('2027-01-12', 'sleep', entries)).toBe(state);
  });

  test.each([
    ['starts at 5:59', '05:59', 'counted'],
    ['starts at 6 AM', '06:00', 'partial'],
  ])('S-01.4 sleep, night half: a sleep that %s', (_label, from, state) => {
    const entries = [
      sleep(1, est(`2027-01-12 ${from}`), est('2027-01-12 07:00')),
      sleep(2, est('2027-01-12 19:00'), est('2027-01-12 20:00')),
    ];
    expect(stateOn('2027-01-12', 'sleep', entries)).toBe(state);
  });

  test.each([
    ['06:00, 12:00 and 18:00 are each in their stretch', ['06:00', '12:00', '18:00'], 'counted'],
    ['05:59 is not in the morning', ['05:59', '12:00', '18:00'], 'partial'],
    ['11:59 is not in the afternoon', ['06:00', '11:59', '18:00'], 'partial'],
    ['17:59 is not in the evening', ['06:00', '12:00', '17:59'], 'partial'],
  ])('S-01.4 feeds and diapers: %s', (_label, times, state) => {
    expect(stateOn('2027-01-12', 'feeds', times.map((t, i) => solids(i + 1, est(`2027-01-12 ${t}`))))).toBe(state);
    expect(stateOn('2027-01-12', 'diapers', times.map((t, i) => diaper(i + 1, est(`2027-01-12 ${t}`))))).toBe(state);
  });

  test('S-01.4 / TZ-04 on the spring-forward day the evening of sleep starts at 4 PM by the clock', () => {
    const entries = [
      night(1, est('2027-03-14 00:00'), est('2027-03-14 01:00')),
      sleep(2, edt('2027-03-14 16:00'), edt('2027-03-14 16:30')),
    ];
    expect(stateOn('2027-03-14', 'sleep', entries)).toBe('counted');
  });

  test('S-01.4 / TZ-04 on the fall-back day noon and 6 PM are by the clock', () => {
    const feeds = (times: string[]) => times.map((t, i) => bottle(i + 1, est(`2027-11-07 ${t}`)));
    expect(stateOn('2027-11-07', 'feeds', feeds(['06:00', '11:30', '18:00']))).toBe('partial');
    expect(stateOn('2027-11-07', 'feeds', feeds(['07:00', '12:00', '17:30']))).toBe('partial');
    expect(stateOn('2027-11-07', 'feeds', feeds(['07:00', '12:00', '18:00']))).toBe('counted');
  });
});

describe('S-01.5 the average uses counted days only', () => {
  const row = (state: DayState, value: number | null) => ({ state, value });

  test('S-01.5 only counted days are in the mean, and the days left out are counted', () => {
    const got = average([
      row('before', 1000),
      row('first', 1000),
      row('counted', 10),
      row('none', 1000),
      row('partial', 1000),
      row('partial', 1000),
      row('counted', 25),
      row('today', 1000),
    ]);
    expect(got).toEqual({ mean: 17.5, days: 2, leftOut: { today: 1, first: 1, partial: 2 } });
  });

  test('S-01.5 a counted 0 is a real value', () => {
    expect(average([row('counted', 0), row('counted', 0)])).toMatchObject({ mean: 0, days: 2 });
  });

  test('S-01.5 a counted day without a value is not in the mean', () => {
    expect(average([row('counted', 10), row('counted', null)])).toMatchObject({ mean: 10, days: 1 });
  });

  test('S-01.5 no counted day gives null, never 0', () => {
    expect(average([row('today', 5), row('partial', 5), row('none', 0)])).toEqual({
      mean: null,
      days: 0,
      leftOut: { today: 1, first: 0, partial: 1 },
    });
    expect(average([])).toEqual({ mean: null, days: 0, leftOut: { today: 0, first: 0, partial: 0 } });
  });
});

describe('S-01.4 the edges at 00:00', () => {
  const states = (first: number, now: number) =>
    dayStates(statsDays('2027-01-11', '2027-01-12', NY), statsData([diaper(1, first)], { now }), 'diapers');

  test('S-01.4 at exactly midnight the day that ended is over and the new one is today', () => {
    expect(states(est('2027-01-09 09:00'), est('2027-01-12 00:00'))).toEqual(['none', 'today']);
  });

  test('S-01.4 a first entry at exactly 00:00 makes its day first and the day before it before', () => {
    expect(states(est('2027-01-12 00:00'), NOW)).toEqual(['before', 'first']);
    expect(states(est('2027-01-11 00:00'), NOW)).toEqual(['first', 'none']);
  });
});
