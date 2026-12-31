// #312 piece A1: "Sleep per day" shows whole nights (S-01, S-19, S-22, D-10, D-11; design
// whole-nights-and-nap-warning.md 1, 2 and 6, ADR 0087). The bar of day D is the night sleeps that start from noon on
// D-1 to noon on D, plus the naps that start on D. Made-up data only. NOW = Fri 15 Jan 2027, 10 PM in New York.
//
//   nightBounds(days, homeZone) = [noon D-1, noon D) per day                                          (days.ts)
//   sleepFigures(data, days, homeZone) = { perDay: { days: NightDay[], average }, longest: { days, average },
//                                          tonight, napLike, longTimers }                              (sleep.ts)
//   napLike belongs to piece B4 and is not tested here.
import { describe, expect, test } from 'vitest';
import { nightBounds, statsDays } from '../../../src/domain/stats/days';
import { patternFigures } from '../../../src/domain/stats/pattern';
import { sleepFigures } from '../../../src/domain/stats/sleep';
import type { NightDay } from '../../../src/domain/stats/sleep';
import { summarizeDay, summarizeNight } from '../../../src/domain/summary';
import type { Entry, EntryRecord } from '../../../src/domain/types';
import type { StatsData } from '../../../src/repo/stats-read';
import { dayBounds } from '../../../src/time/days';
import { DAY, HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';
import { bottle, diaper, dose, edt, est, night, nursing, outing, reading, sleep, solids, statsData } from '../../fixtures/stats';
import { Rng } from '../../sim/rng';

const jan = (wall: string) => est(`2027-01-${wall}`);
const figures = (entries: Entry[], from: string, to: string, now = NOW, zone: string = NY) =>
  sleepFigures(statsData(entries, { now }), statsDays(from, to, zone), zone);

/** [day of month, total, night before, naps] in minutes. */
const rows = (days: readonly NightDay[]) => days.map((d) => [Number(d.day.slice(8)), d.totalMs / MIN, d.nightMs / MIN, d.napMs / MIN]);
/** The bars of a range of January 2027. */
const bars = (entries: Entry[], from: number, to: number, now = NOW) =>
  rows(figures(entries, `2027-01-${String(from).padStart(2, '0')}`, `2027-01-${String(to).padStart(2, '0')}`, now).perDay.days);
const states = (days: readonly NightDay[]) => days.map((d) => d.state);

describe('S-01.30 the fixture week of whole nights', () => {
  // The first sleep is the night of Fri 8. Each line says which bar gets it.
  const WEEK: Entry[] = [
    night(1, jan('08 20:00'), jan('09 06:00')), // bar 9, night 600
    sleep(2, jan('09 12:00'), jan('09 13:30')), // bar 9, nap 90
    night(3, jan('09 20:00'), jan('10 01:00')), // bar 10, 300 ...
    night(4, jan('10 01:30'), jan('10 06:00')), // bar 10, ... and 270: one night in two pieces
    sleep(5, jan('10 09:00'), jan('10 10:00')), // bar 10, 60
    sleep(6, jan('10 14:00'), jan('10 15:15')), // bar 10, 75
    night(7, jan('10 19:00'), jan('11 05:00')), // bar 11, 600
    sleep(8, jan('12 11:00'), jan('12 12:00')), // bar 12, nap 60; no night before the 12th
    night(9, jan('12 21:00'), jan('13 07:00')), // bar 13, 600
    sleep(10, jan('13 16:00'), jan('13 16:45')), // bar 13, 45
    night(11, jan('13 20:00'), jan('14 06:00')), // bar 14, 600
    sleep(12, jan('14 10:00'), jan('14 11:30')), // bar 14, 90
    night(13, jan('14 19:30'), jan('15 05:30')), // bar 15, 600
    sleep(14, jan('15 13:00'), jan('15 14:00')), // bar 15, 60
    night(15, jan('15 20:00'), null), // tonight: bar 16, in no bar of this range
  ];

  test('S-01.30 night before, naps and total per day; a night in two pieces; bedtime on the last day is in no bar', () => {
    const got = figures(WEEK, '2027-01-09', '2027-01-15');
    expect(rows(got.perDay.days)).toEqual([
      // day, total, night before, naps
      [9, 690, 600, 90],
      [10, 705, 570, 135], // 300 + 270 night; 60 + 75 naps
      [11, 600, 600, 0],
      [12, 60, 0, 60],
      [13, 645, 600, 45],
      [14, 690, 600, 90],
      [15, 660, 600, 60],
    ]);
    expect(got.perDay.days.map((d) => d.day)).toEqual(['09', '10', '11', '12', '13', '14', '15'].map((d) => `2027-01-${d}`));
    expect(got.tonight).toBe(true);
  });

  test('S-01.30 S-19 the states and the average of that week', () => {
    const { perDay } = figures(WEEK, '2027-01-09', '2027-01-15');
    // 11: nothing logged in its evening. 12: no night.
    expect(states(perDay.days)).toEqual(['first', 'counted', 'partial', 'partial', 'counted', 'counted', 'today']);
    // 10, 13 and 14: (705 + 645 + 690) / 3 = 2040 / 3 = 680 min.
    expect(perDay.average).toEqual({ mean: 680 * MIN, days: 3, leftOut: { today: 1, first: 1, partial: 2 } });
  });

  test('S-01.30 an empty log: every bar is empty and nothing is tonight', () => {
    const got = figures([], '2027-01-09', '2027-01-15');
    expect(rows(got.perDay.days).map((r) => r.slice(1))).toEqual(Array.from({ length: 7 }, () => [0, 0, 0]));
    expect(got.perDay.average).toEqual({ mean: null, days: 0, leftOut: { today: 1, first: 0, partial: 0 } });
    expect([got.tonight, got.longTimers]).toEqual([false, 0]);
  });
});

// S-01.31 and S-01.32. The sets come from a seed, so a failure names a seed that repeats it. Nothing below uses the
// production code's days, merging or time zones: the minutes are counted one by one.
const SETS = 300;
const ZONES = [NY, 'Europe/London', 'Asia/Tokyo'];
/** First day of the range: an ordinary week, and weeks with a clock change in New York or in London. */
const BASES = ['2027-01-10', '2027-03-11', '2027-03-26', '2027-11-04'];
const dayKey = (base: string, offset: number) => new Date(Date.parse(`${base}T00:00:00Z`) + offset * DAY).toISOString().slice(0, 10);

interface Made {
  type: 'nap' | 'night';
  start: number;
  end: number;
}

function randomSet(seed: number) {
  const rng = new Rng(seed);
  const zone = ZONES[rng.int(ZONES.length)]!;
  const base = BASES[rng.int(BASES.length)]!;
  // From a day after 00:00 UTC of the first day, so that every start is in the range by any of the three clocks, and
  // for at most 5 days, so that no bar is after the range of 8 days.
  const origin = Date.parse(`${base}T00:00:00Z`) + DAY;
  const last = 5 * 1440;
  const made: Made[] = [];
  const count = 1 + rng.int(20);
  for (let i = 0; i < count; i++) {
    const prev = made[rng.int(made.length || 1)];
    let minute: number;
    if (prev && rng.chance(0.2)) minute = (prev.end - origin) / MIN; // touching
    else if (prev && rng.chance(0.25)) minute = (prev.start - origin) / MIN + rng.int(Math.max(1, (prev.end - prev.start) / MIN)); // overlapping
    else if (rng.chance(0.2)) minute = rng.int(6) * 720 + rng.int(3) * 60; // near the same hours
    else minute = rng.int(last);
    minute = Math.min(minute, last);
    const pick = rng.int(20);
    const length = pick === 0 ? 0 : pick === 1 ? 1440 : pick < 6 ? 600 + rng.int(600) : 1 + rng.int(300);
    const start = origin + minute * MIN;
    made.push({ type: rng.chance(0.5) ? 'night' : 'nap', start, end: start + length * MIN });
  }
  return {
    zone,
    base,
    origin,
    days: Array.from({ length: 8 }, (_, i) => dayKey(base, i)),
    made,
    entries: made.map((s, i) => sleep(i + 1, s.start, s.end, s.type)),
    now: origin + 20 * DAY,
  };
}
type Set_ = ReturnType<typeof randomSet>;

const barsOf = (set: Set_) =>
  figures(set.entries, set.days[0]!, set.days.at(-1)!, set.now, set.zone).perDay.days.map((d) => ({
    day: d.day,
    night: d.nightMs / MIN,
    nap: d.napMs / MIN,
    total: d.totalMs / MIN,
  }));

const formats = new Map<string, Intl.DateTimeFormat>();
/** The home clock of an instant: its day and hour. */
function wall(instant: number, zone: string) {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
    formats.set(zone, format);
  }
  const part = Object.fromEntries(format.formatToParts(instant).map((p) => [p.type, p.value]));
  return { day: `${part.year}-${part.month}-${part.day}`, hour: Number(part.hour) };
}

/** Design 1.1, minute by minute: a night minute goes to the earliest night that has it, else to the earliest nap day. */
function slowCount(set: Set_) {
  const size = 7 * 1440;
  const NONE = 99;
  const nightBar = new Int32Array(size).fill(NONE);
  const napBar = new Int32Array(size).fill(NONE);
  for (const s of set.made) {
    const clock = wall(s.start, set.zone);
    const index = set.days.indexOf(clock.day) + (s.type === 'night' && clock.hour >= 12 ? 1 : 0);
    if (index < 0 || index >= set.days.length) throw new Error(`the generator left the range: ${clock.day}`);
    const into = s.type === 'night' ? nightBar : napBar;
    for (let m = (s.start - set.origin) / MIN; m < (s.end - set.origin) / MIN; m++) into[m] = Math.min(into[m]!, index);
  }
  const out = set.days.map((day) => ({ day, night: 0, nap: 0, total: 0 }));
  for (let m = 0; m < size; m++) {
    if (nightBar[m]! !== NONE) out[nightBar[m]!]!.night += 1;
    else if (napBar[m]! !== NONE) out[napBar[m]!]!.nap += 1;
  }
  for (const d of out) d.total = d.night + d.nap;
  return out;
}

describe('S-01.31 S-01.32 each minute of sleep is in one bar', () => {
  test(`S-01.31 ${SETS} random sets of overlapping, touching and separate sleeps: the bars add up to all sleep merged`, () => {
    for (let seed = 1; seed <= SETS; seed++) {
      const set = randomSet(seed);
      const covered = new Set<number>();
      for (const s of set.made) for (let t = s.start; t < s.end; t += MIN) covered.add(t);
      const got = barsOf(set);
      expect({ seed, sum: got.reduce((a, d) => a + d.total, 0) }).toEqual({ seed, sum: covered.size });
      for (const d of got) expect({ seed, day: d.day, total: d.total }).toEqual({ seed, day: d.day, total: d.night + d.nap });
    }
  });

  test(`S-01.32 the same ${SETS} sets agree with a slow count, minute by minute, by the two rules of 1.1`, () => {
    for (let seed = 1; seed <= SETS; seed++) {
      const set = randomSet(seed);
      expect({ seed, zone: set.zone, bars: barsOf(set) }).toEqual({ seed, zone: set.zone, bars: slowCount(set) });
    }
  });

  test('S-01.31 S-01.32 the sets hold what they are meant to hold', () => {
    const sets = Array.from({ length: SETS }, (_, i) => randomSet(i + 1));
    const pairs = sets.flatMap((s) => s.made.flatMap((a, i) => s.made.slice(i + 1).map((b) => [a, b] as const)));
    expect(pairs.some(([a, b]) => a.type !== b.type && a.start < b.end && b.start < a.end)).toBe(true); // overlapping
    expect(pairs.some(([a, b]) => a.end === b.start || b.end === a.start)).toBe(true); // touching
    expect(new Set(sets.map((s) => s.zone)).size).toBe(ZONES.length);
    expect(new Set(sets.map((s) => s.base)).size).toBe(BASES.length);
  });
});

describe('S-01.33 the edges of a night are noon by the home clock', () => {
  test.each([
    ['11:59 AM', '11:59', 12],
    ['noon sharp', '12:00', 13],
    ['3:59 PM', '15:59', 13],
    ['4 PM', '16:00', 13],
  ])('S-01.33 a night sleep from %s on the 12th is in the bar of the %s', (_label, time, bar) => {
    const start = jan(`12 ${time}`);
    expect(bars([night(1, start, start + 30 * MIN)], 12, 13)).toEqual(
      [12, 13].map((d) => (d === bar ? [d, 30, 30, 0] : [d, 0, 0, 0])),
    );
  });

  test('S-01.33 noon to noon is 24 h, all in one bar; so is 24 h from a minute before noon', () => {
    expect(bars([night(1, jan('11 12:00'), jan('12 12:00'))], 11, 13)).toEqual([[11, 0, 0, 0], [12, 1440, 1440, 0], [13, 0, 0, 0]]);
    expect(bars([night(1, jan('11 11:59'), jan('12 11:59'))], 11, 13)).toEqual([[11, 1440, 1440, 0], [12, 0, 0, 0], [13, 0, 0, 0]]);
  });

  test.each([
    ['11 PM to 1 AM', '11 23:00', '12 01:00', [[11, 120, 0, 120], [12, 0, 0, 0]]],
    ['11:59 PM', '11 23:59', '12 00:29', [[11, 30, 0, 30], [12, 0, 0, 0]]],
    ['midnight sharp', '12 00:00', '12 00:30', [[11, 0, 0, 0], [12, 30, 0, 30]]],
  ])('S-01.33 a nap from %s is in the bar of the day it starts, at full length', (_label, from, to, expected) => {
    expect(bars([sleep(1, jan(from), jan(to))], 11, 12)).toEqual(expected);
  });

  test('S-01.33 nightBounds gives noon of the day before to noon, in the home zone', () => {
    expect(nightBounds(statsDays('2027-01-12', '2027-01-13', NY), NY)).toEqual([
      { start: jan('11 12:00'), end: jan('12 12:00') },
      { start: jan('12 12:00'), end: jan('13 12:00') },
    ]);
    const tokyo = (w: string) => Date.parse(`2027-01-${w.replace(' ', 'T')}:00+09:00`);
    expect(nightBounds(statsDays('2027-01-12', '2027-01-12', 'Asia/Tokyo'), 'Asia/Tokyo')).toEqual([{ start: tokyo('11 12:00'), end: tokyo('12 12:00') }]);
  });

  test('S-01.33 / TZ-04 nightBounds finds noon by the clock over both clock changes', () => {
    expect(nightBounds(statsDays('2027-03-14', '2027-03-15', NY), NY)).toEqual([
      { start: est('2027-03-13 12:00'), end: edt('2027-03-14 12:00') }, // 23 h
      { start: edt('2027-03-14 12:00'), end: edt('2027-03-15 12:00') },
    ]);
    expect(nightBounds(statsDays('2027-11-07', '2027-11-07', NY), NY)).toEqual([
      { start: edt('2027-11-06 12:00'), end: est('2027-11-07 12:00') }, // 25 h
    ]);
  });
});

describe('S-01.34 overlaps across two bars count once', () => {
  test('S-01.34 night and night: the night that runs past noon keeps the shared minutes', () => {
    const got = bars([night(1, jan('11 20:00'), jan('12 13:00')), night(2, jan('12 12:30'), jan('12 14:00'))], 12, 13);
    expect(got).toEqual([[12, 1020, 1020, 0], [13, 60, 60, 0]]); // 17 h; 90 min less the 30 shared
  });

  test('S-01.34 nap and nap: the earlier day keeps the shared minutes', () => {
    const got = bars([sleep(1, jan('11 23:00'), jan('12 01:00')), sleep(2, jan('12 00:30'), jan('12 02:00'))], 11, 12);
    expect(got).toEqual([[11, 120, 0, 120], [12, 60, 0, 60]]);
  });

  test('S-01.34 a nap and the next night: the shared minutes are night, in the next bar', () => {
    const got = bars([sleep(1, jan('11 17:00'), jan('11 20:00')), night(2, jan('11 19:00'), jan('12 06:00'))], 11, 12);
    expect(got).toEqual([[11, 120, 0, 120], [12, 660, 660, 0]]);
  });

  test('S-01.34 a nap over midnight into a night that starts after it', () => {
    const got = bars([sleep(1, jan('11 23:00'), jan('12 01:00')), night(2, jan('12 00:30'), jan('12 06:00'))], 11, 12);
    expect(got).toEqual([[11, 90, 0, 90], [12, 330, 330, 0]]);
  });

  test('S-01.34 a night and a nap that starts inside it', () => {
    const got = bars([night(1, jan('11 20:00'), jan('12 08:00')), sleep(2, jan('12 07:00'), jan('12 09:00'))], 12, 12);
    expect(got).toEqual([[12, 780, 720, 60]]);
  });

  test('S-01.34 the same night from two phones counts once', () => {
    const got = bars([night(1, jan('11 20:00'), jan('12 06:00')), night(2, jan('11 20:00'), jan('12 06:00'))], 12, 12);
    expect(got).toEqual([[12, 600, 600, 0]]);
  });
});

describe('S-01.35 / TZ-04 daylight saving nights', () => {
  const after = (day: string) => Date.parse(`${day}T12:00:00Z`) + 5 * DAY;
  const barsFor = (entries: Entry[], from: string, to: string) => rows(figures(entries, from, to, after(to)).perDay.days);

  test.each([
    ['forward', '9 h', est('2027-03-13 20:00'), edt('2027-03-14 06:00'), '2027-03-13', '2027-03-14', 540],
    ['back', '11 h', edt('2027-11-06 20:00'), est('2027-11-07 06:00'), '2027-11-06', '2027-11-07', 660],
  ])('S-01.35 / TZ-04 the night the clocks go %s: 8 PM to 6 AM is %s in one bar', (_way, _hours, start, end, from, to, mins) => {
    expect(barsFor([night(1, start, end)], from, to)).toEqual([
      [Number(from.slice(8)), 0, 0, 0],
      [Number(to.slice(8)), mins, mins, 0],
    ]);
  });

  test.each([
    ['forward', edt('2027-03-14 11:59'), edt('2027-03-14 12:00'), '2027-03-14', '2027-03-15'],
    ['back', est('2027-11-07 11:59'), est('2027-11-07 12:00'), '2027-11-07', '2027-11-08'],
  ])('S-01.35 / TZ-04 the clocks go %s: noon by the clock still parts the two nights', (_way, before, noon, from, to) => {
    expect(barsFor([night(1, before, before + MIN)], from, to).map((r) => r[2])).toEqual([1, 0]);
    expect(barsFor([night(1, noon, noon + MIN)], from, to).map((r) => r[2])).toEqual([0, 1]);
  });

  test('S-01.35 / TZ-04 noon to noon is 23 h when the clocks go forward', () => {
    expect(barsFor([night(1, est('2027-03-13 12:00'), edt('2027-03-14 12:00'))], '2027-03-14', '2027-03-14')).toEqual([[14, 1380, 1380, 0]]);
  });

  test('S-01.35 / TZ-04 the night and the naps of a changed day add up in real time', () => {
    const entries = [night(1, edt('2027-11-06 20:00'), est('2027-11-07 06:00')), sleep(2, est('2027-11-07 13:00'), est('2027-11-07 14:30'))];
    expect(barsFor(entries, '2027-11-07', '2027-11-07')).toEqual([[7, 750, 660, 90]]);
    // 1 AM EST to 4 AM EDT is 2 h.
    expect(barsFor([sleep(1, est('2027-03-14 01:00'), edt('2027-03-14 04:00'))], '2027-03-14', '2027-03-14')).toEqual([[14, 120, 0, 120]]);
  });
});

describe('S-01.36 D-11 entries logged in other zones land in the bar of the home clock', () => {
  const inZone = (zone: string) => ({ startZone: zone, endZone: zone });

  test('S-01.36 D-10 D-11 the zone of the phone that logged does not move a sleep to another bar', () => {
    const entries = [
      night(1, jan('11 20:00'), jan('12 06:00'), inZone('Europe/Paris')), // 2 AM of the 12th there
      sleep(2, jan('11 17:00'), jan('11 17:30'), 'nap', inZone('Asia/Tokyo')), // 7 AM of the 12th there
      night(3, jan('12 11:00'), jan('12 11:30'), inZone('America/Los_Angeles')), // 8 AM there
      night(4, jan('12 13:00'), jan('12 13:30'), inZone('America/Los_Angeles')), // 10 AM there, after noon at home
      sleep(5, jan('13 00:30'), jan('13 01:00'), 'nap', inZone('America/Los_Angeles')), // the 12th there
    ];
    expect(bars(entries, 11, 13)).toEqual([[11, 30, 0, 30], [12, 630, 630, 0], [13, 60, 30, 30]]);
  });

  test('S-01.36 D-11 another home zone moves the noon', () => {
    const entries = [night(1, jan('12 06:30'), jan('12 07:00'))]; // 12:30 PM in Paris
    expect(bars(entries, 12, 13).map((r) => r[2])).toEqual([30, 0]);
    expect(rows(figures(entries, '2027-01-12', '2027-01-13', NOW, 'Europe/Paris').perDay.days).map((r) => r[2])).toEqual([0, 30]);
  });
});

describe('S-01.37 running sleeps and long timers', () => {
  const older = night(90, jan('05 20:00'), jan('06 06:00'));
  const lastNight = night(1, jan('13 20:00'), jan('14 06:00'));
  const nap = sleep(2, jan('14 10:00'), jan('14 11:00'));

  test('S-01.37 before midnight a night running since 8 PM is in no bar of today, and today does not change', () => {
    const got = figures([older, lastNight, nap, night(3, jan('14 20:00'), null)], '2027-01-14', '2027-01-14', jan('14 23:30'));
    expect(rows(got.perDay.days)).toEqual([[14, 660, 600, 60]]);
    expect(states(got.perDay.days)).toEqual(['today']);
    expect(got.tonight).toBe(true);
  });

  test('S-01.37 S-19 after midnight it is in the new bar up to now, and yesterday is judged at once', () => {
    const got = figures([older, lastNight, nap, night(3, jan('14 20:00'), null)], '2027-01-14', '2027-01-15', jan('15 00:30'));
    expect(rows(got.perDay.days)).toEqual([[14, 660, 600, 60], [15, 270, 270, 0]]);
    expect(states(got.perDay.days)).toEqual(['counted', 'today']);
    expect(got.tonight).toBe(false); // it started before noon today
  });

  test('S-01.37 a night that started after midnight, and one still running after noon, stay in the bar of their start', () => {
    expect(bars([night(1, jan('15 01:00'), null)], 15, 15, jan('15 03:00'))).toEqual([[15, 120, 120, 0]]);
    expect(bars([night(1, jan('14 20:00'), null)], 15, 15, jan('15 13:00'))).toEqual([[15, 1020, 1020, 0]]);
  });

  test('S-01.37 a nap running over midnight stays in the bar of the day it started', () => {
    expect(bars([sleep(1, jan('14 23:00'), null)], 14, 15, jan('15 00:30'))).toEqual([[14, 90, 0, 90], [15, 0, 0, 0]]);
  });

  test('S-01.37 S-22 a timer over 24 h is left out and reported; one of exactly 24 h counts', () => {
    const over = figures([older, night(1, NOW - DAY - MIN, null)], '2027-01-14', '2027-01-15');
    expect(rows(over.perDay.days)).toEqual([[14, 0, 0, 0], [15, 0, 0, 0]]);
    expect(over.longTimers).toBe(1);
    const exactly = figures([older, night(1, NOW - DAY, null)], '2027-01-14', '2027-01-15'); // since 10 PM on the 14th
    expect(rows(exactly.perDay.days)).toEqual([[14, 0, 0, 0], [15, 1440, 1440, 0]]);
    expect(exactly.longTimers).toBe(0);
  });

  test.each([
    ['a night from noon sharp today', night(1, jan('15 12:00'), jan('15 13:00')), true],
    ['a night from this evening, already ended', night(1, jan('15 20:00'), jan('15 21:00')), true],
    ['a night from 11:59 AM today', night(1, jan('15 11:59'), jan('15 13:00')), false],
    ['last night', night(1, jan('14 20:00'), jan('15 06:00')), false],
    ['a nap this evening', sleep(1, jan('15 20:00'), jan('15 21:00')), false],
    ['a deleted night', night(1, jan('15 19:00'), null, { deleted: 1 }), false],
    ['a night that starts after now', night(1, NOW + 2 * MIN, null), false],
  ])('S-01.37 tonight: %s', (_label, entry, tonight) => {
    expect(figures([entry], '2027-01-09', '2027-01-15').tonight).toBe(tonight);
  });
});

describe('S-01.38 on ordinary days the bar is what Home says', () => {
  // Odd seconds, so that the two are compared to the millisecond and not to the minute.
  const s = (wallTime: string) => Date.parse(`2027-01-${wallTime.replace(' ', 'T')}-05:00`);
  const LOG: Entry[] = [
    night(1, s('11 19:30:20'), s('12 01:10:05')),
    night(2, s('12 01:40:00'), s('12 06:15:45')),
    sleep(3, s('12 09:00:30'), s('12 10:05:00')),
    sleep(4, s('12 13:00:00'), s('12 14:20:10')),
    night(5, s('12 20:00:00'), s('13 06:00:00')),
    sleep(6, s('13 12:00:00'), s('13 13:30:00')),
    night(7, s('13 16:00:00'), s('14 05:00:00')), // the first minute of Home's window
    sleep(8, s('14 10:00:00'), s('14 11:00:00')),
    night(9, s('15 00:30:00'), s('15 07:00:00')), // bedtime after midnight
    sleep(10, s('15 07:00:00'), s('15 07:30:00')), // touching the night
  ];

  const barAndHome = (log: Entry[], day: string, now: number) => {
    const known = log.filter((e) => e.start <= now);
    const [bar] = figures(known, day, day, now).perDay.days;
    const home = summarizeNight(known, now, NY)!;
    const naps = summarizeDay(known, dayBounds(day, NY), now, 'us').naps.ms;
    return { bar: bar!, home: { label: home.label, nightMs: home.asleepMs, napMs: naps, totalMs: home.asleepMs + naps } };
  };
  const hms = (h: number, m: number, sec: number) => h * HOUR + m * MIN + sec * 1000;

  test.each([
    // night: 5:39:45 + 4:35:45; naps: 1:04:30 + 1:20:10
    ['12', hms(10, 15, 30), hms(2, 24, 40)],
    ['13', 10 * HOUR, 90 * MIN],
    ['14', 13 * HOUR, HOUR],
    ['15', hms(6, 30, 0), 30 * MIN],
  ])('S-01.38 the %sth at 3 PM and at 9 PM: the bar is "Last night" plus "Naps"', (day, nightMs, napMs) => {
    for (const time of ['15:00:00', '21:00:00']) {
      // The log without the bedtime of this evening, so that Home still says "Last night".
      const log = LOG.filter((e) => e.start < s(`${day} 16:00:00`) || e.start >= s(`${day} 23:59:59`));
      const { bar, home } = barAndHome(log, `2027-01-${day}`, s(`${day} ${time}`));
      expect(home, time).toEqual({ label: 'last', nightMs, napMs, totalMs: nightMs + napMs });
      expect([bar.nightMs, bar.napMs, bar.totalMs], time).toEqual([nightMs, napMs, nightMs + napMs]);
    }
  });

  test('S-01.38 once Home says "Tonight", the bar of today still says what Home said before the bedtime', () => {
    const log = [...LOG.filter((e) => e.start < s('12 16:00:00')), night(11, s('12 20:00:00'), null)];
    const { bar, home } = barAndHome(log, '2027-01-12', s('12 21:00:00'));
    expect(home.label).toBe('tonight');
    expect([bar.nightMs, bar.napMs]).toEqual([hms(10, 15, 30), hms(2, 24, 40)]);
  });
});

describe('S-01.39 a day has the same bar in every range that holds it', () => {
  interface Reader {
    statsRange(from: string, to: string, homeZone: string): Promise<StatsData>;
  }
  const LOG: Entry[] = [
    night(1, est('2027-01-01 20:00'), est('2027-01-02 06:00')), // the first sleep
    night(2, jan('11 12:30'), jan('11 13:00')), // after noon on the 11th: the bar of the 12th
    night(3, jan('11 20:00'), jan('12 06:00')),
    sleep(4, jan('12 23:00'), jan('13 01:00')),
    night(5, jan('13 00:30'), jan('13 06:00')), // takes 30 min of that nap from outside a range that ends on the 12th
    diaper(6, jan('12 19:00')),
  ];
  const later = Date.parse('2027-03-01T12:00:00Z');

  test.each([
    // The 12th: night 30 + 600; nap 23:00 to 00:30. The 2nd: the first bar of the log.
    ['12th', '2027-01-12', ['2027-01-06', '2027-01-18'], ['2026-12-14', '2027-02-10'], { totalMs: 720 * MIN, nightMs: 630 * MIN, napMs: 90 * MIN, state: 'partial' }],
    ['2nd', '2027-01-02', ['2026-12-27', '2027-01-08'], ['2026-12-04', '2027-01-31'], { totalMs: 600 * MIN, nightMs: 600 * MIN, napMs: 0, state: 'first' }],
  ])('S-01.39 the %s in ranges of 1, 7 and 30 days, as first and as last day', async (_label, day, [from7, to7], [from30, to30], expected) => {
    const h = await openHarness();
    for (const e of LOG) await h.db.entries.put({ ...e, dirty: 1, localSeq: 1 } as EntryRecord);
    const ranges = [[day, day], [from7!, day], [day, to7!], [from30!, day], [day, to30!]];
    for (const [from, to] of ranges) {
      const data = await (h.entries as typeof h.entries & Reader).statsRange(from!, to!, NY);
      const got = sleepFigures({ ...data, now: later }, statsDays(from!, to!, NY), NY);
      expect(got.perDay.days.find((d) => d.day === day), `${from} to ${to}`).toEqual({ day, ...expected });
    }
  });
});

describe('S-01.41 S-19 when a day is full', () => {
  const older = night(90, jan('05 20:00'), jan('06 06:00'));
  const theNight = night(1, jan('11 20:00'), jan('12 06:00'));
  const evening = diaper(2, jan('12 19:00'));
  /** The state of the 12th, seen on the 15th. */
  const state = (...entries: Entry[]) => figures([older, ...entries], '2027-01-12', '2027-01-12').perDay.days[0]!.state;

  test('S-01.41 a night logged from its evening to its morning and something in the evening of the day: counted', () => {
    expect(state(theNight, evening)).toBe('counted');
  });

  test('S-01.41 condition 1: without night minutes in the bar the day is partly logged', () => {
    // Sleep touches both sides of midnight and the day has a nap.
    expect(state(sleep(1, jan('11 20:00'), jan('12 05:00')), sleep(3, jan('12 10:00'), jan('12 11:00')), evening)).toBe('partial');
  });

  test('S-01.41 a whole night logged as a nap is not full: it is a nap of the day before', () => {
    const got = figures([older, sleep(1, jan('11 20:00'), jan('12 06:00')), evening], '2027-01-11', '2027-01-12').perDay.days;
    expect(rows(got)).toEqual([[11, 600, 0, 600], [12, 0, 0, 0]]);
    expect(states(got)).toEqual(['partial', 'none']);
  });

  const fromMidnight = night(1, jan('12 00:00'), jan('12 06:00'));
  test.each([
    ['nothing in the evening before', [], 'partial'],
    ['a sleep that ends at 3:59 PM', [sleep(3, jan('11 15:00'), jan('11 15:59'))], 'partial'],
    ['a sleep that ends at 4 PM', [sleep(3, jan('11 15:00'), jan('11 16:00'))], 'partial'],
    ['a sleep that ends at 4:01 PM', [sleep(3, jan('11 15:00'), jan('11 16:01'))], 'counted'],
    ['a sleep that starts at 4 PM', [sleep(3, jan('11 16:00'), jan('11 16:01'))], 'counted'],
    ['a sleep of no length at 8 PM', [sleep(3, jan('11 20:00'), jan('11 20:00'))], 'partial'],
  ])('S-01.41 condition 2, the evening before: %s', (_label, extra, expected) => {
    expect(state(fromMidnight, ...extra, evening)).toBe(expected);
  });

  const toMidnight = night(1, jan('11 20:00'), jan('12 00:00'));
  test.each([
    ['nothing after midnight', [], 'partial'],
    ['a nap from 6 AM sharp', [sleep(3, jan('12 06:00'), jan('12 07:00'))], 'partial'],
    ['a night sleep from 5:59 AM', [night(3, jan('12 05:59'), jan('12 07:00'))], 'counted'],
  ])('S-01.41 condition 3, midnight to 6 AM: %s', (_label, extra, expected) => {
    expect(state(toMidnight, ...extra, evening)).toBe(expected);
  });

  test.each([
    ['nothing in the evening', [], 'partial'],
    ['a diaper at 3:59 PM', [diaper(3, jan('12 15:59'))], 'partial'],
    ['a diaper at 4 PM sharp', [diaper(3, jan('12 16:00'))], 'counted'],
    ['a diaper at 11:59 PM', [diaper(3, jan('12 23:59'))], 'counted'],
    ['a diaper at midnight', [diaper(3, jan('13 00:00'))], 'partial'],
    ['a deleted diaper', [diaper(3, jan('12 19:00'), { deleted: 1 })], 'partial'],
    ['a bottle', [bottle(3, jan('12 19:00'))], 'counted'],
    ['a breast feed', [nursing(3, jan('12 19:00'), jan('12 19:20'))], 'counted'],
    ['solids', [solids(3, jan('12 19:00'))], 'counted'],
    ['an outing', [outing(3, jan('12 19:00'))], 'counted'],
    ['a medicine', [dose(3, jan('12 19:00'))], 'counted'],
    ['a temperature', [reading(3, jan('12 19:00'))], 'counted'],
    ['a forgotten nursing timer', [nursing(3, jan('12 19:00'), null)], 'partial'],
    ['a nap that ends at 4 PM', [sleep(3, jan('12 15:00'), jan('12 16:00'))], 'partial'],
    ['a nap that ends at 4:01 PM', [sleep(3, jan('12 15:00'), jan('12 16:01'))], 'counted'],
    ['the next night from 8 PM', [night(3, jan('12 20:00'), jan('13 06:00'))], 'counted'],
    ['a sleep of no length at 8 PM', [sleep(3, jan('12 20:00'), jan('12 20:00'))], 'counted'],
  ])('S-01.41 condition 4, logging went on to the evening: %s', (_label, extra, expected) => {
    expect(state(theNight, ...extra)).toBe(expected);
  });

  test('S-01.41 the sleep of no length in the evening adds no minutes', () => {
    const got = figures([older, theNight, sleep(3, jan('12 20:00'), jan('12 20:00'))], '2027-01-12', '2027-01-12').perDay.days;
    expect(rows(got)).toEqual([[12, 600, 600, 0]]);
  });

  test('S-01.41 the current day is today, even when it is full', () => {
    expect(states(figures([older, theNight, evening], '2027-01-12', '2027-01-12', jan('12 23:00')).perDay.days)).toEqual(['today']);
  });

  test('S-01.41 a day whose only sleep is the bedtime has no bar: a gap, not a 0', () => {
    expect(state(night(1, jan('12 20:00'), jan('13 06:00')), evening)).toBe('none');
  });

  test('S-01.41 days before the first bar are before', () => {
    expect(states(figures([older], '2027-01-04', '2027-01-07').perDay.days)).toEqual(['before', 'before', 'first', 'none']);
  });

  test('S-01.41 yesterday just after midnight does not wait for the night now going on', () => {
    const got = figures([older, theNight, night(3, jan('12 20:00'), null)], '2027-01-12', '2027-01-13', jan('13 00:05'));
    expect(states(got.perDay.days)).toEqual(['counted', 'today']);
  });
});

describe('S-01.41 S-19 condition 5: no nap of the day runs past its end', () => {
  const older = night(90, jan('05 20:00'), jan('06 06:00'));
  const theNight = night(1, jan('11 20:00'), jan('12 06:00'));
  const evening = diaper(2, jan('12 19:00'));
  const state = (...entries: Entry[]) => figures([older, theNight, evening, ...entries], '2027-01-12', '2027-01-12').perDay.days[0]!.state;

  test('S-01.41 condition 5: a whole night logged as a nap the next evening: 20 h, partly logged and not in the average', () => {
    const got = figures([older, theNight, sleep(3, jan('12 20:00'), jan('13 06:00'))], '2027-01-12', '2027-01-12').perDay;
    expect(rows(got.days)).toEqual([[12, 1200, 600, 600]]);
    expect(states(got.days)).toEqual(['partial']);
    expect(got.average).toEqual({ mean: null, days: 0, leftOut: { today: 0, first: 0, partial: 1 } });
  });

  test.each([
    ['ends at 11:59 PM', sleep(3, jan('12 23:00'), jan('12 23:59')), 'counted'],
    ['ends at midnight sharp', sleep(3, jan('12 23:00'), jan('13 00:00')), 'counted'],
    ['ends a minute after midnight', sleep(3, jan('12 23:00'), jan('13 00:01')), 'partial'],
    ['started the day before and ran past its midnight', sleep(3, jan('11 23:00'), jan('12 01:00')), 'counted'],
    ['starts at the midnight that ends the day', sleep(3, jan('13 00:00'), jan('13 01:00')), 'counted'],
  ])('S-01.41 condition 5: a nap that %s', (_label, nap, expected) => {
    expect(state(nap)).toBe(expected);
  });

  test('S-01.41 condition 5: just after midnight, a nap still running since 11 PM', () => {
    const log = [older, theNight, evening, sleep(3, jan('12 23:00'), null)];
    expect(states(figures(log, '2027-01-12', '2027-01-12', jan('13 00:05')).perDay.days)).toEqual(['partial']);
  });

  test('S-01.41 condition 5: a night sleep that runs past the midnight is fine', () => {
    expect(state(night(3, jan('12 20:00'), jan('13 06:00')))).toBe('counted');
  });

  // Midnight is the home clock's, also after the 25-hour and the 23-hour day.
  test.each([
    ['back', 'ends at 11:30 PM', '2026-11-01', edt('2026-10-31 20:00'), est('2026-11-01 06:00'), est('2026-11-01 22:00'), est('2026-11-01 23:30'), 'counted'],
    ['back', 'ends at midnight sharp', '2026-11-01', edt('2026-10-31 20:00'), est('2026-11-01 06:00'), est('2026-11-01 22:00'), est('2026-11-02 00:00'), 'counted'],
    ['back', 'ends at 12:30 AM', '2026-11-01', edt('2026-10-31 20:00'), est('2026-11-01 06:00'), est('2026-11-01 22:00'), est('2026-11-02 00:30'), 'partial'],
    ['forward', 'ends at midnight sharp', '2027-03-14', est('2027-03-13 20:00'), edt('2027-03-14 06:00'), edt('2027-03-14 22:00'), edt('2027-03-15 00:00'), 'counted'],
    ['forward', 'ends at 12:30 AM', '2027-03-14', est('2027-03-13 20:00'), edt('2027-03-14 06:00'), edt('2027-03-14 22:00'), edt('2027-03-15 00:30'), 'partial'],
  ])('S-01.41 / TZ-04 condition 5, the clocks go %s: a nap that %s', (_way, _label, day, nightStart, nightEnd, napStart, napEnd, expected) => {
    const log = [night(90, edt('2026-10-05 20:00'), edt('2026-10-06 06:00')), night(1, nightStart, nightEnd), sleep(3, napStart, napEnd)];
    expect(figures(log, day, day, edt('2027-04-01 12:00')).perDay.days[0]!.state).toBe(expected);
  });
});

describe('S-01.41 S-19 the evening of sleep starts at 4 PM, as the night on Home does', () => {
  const older = night(90, jan('05 20:00'), jan('06 06:00'));
  /** The state of the 12th in sleep per day, the longest stretch and the pattern. */
  const states3 = (entries: Entry[], day = '2027-01-12', now = NOW) => {
    const data = statsData(entries, { now });
    const days = statsDays(day, day, NY);
    const got = sleepFigures(data, days, NY);
    return [got.perDay.days[0]!.state, got.longest.days[0]!.state, patternFigures(data, days, NY).days[0]!.sleepState];
  };

  test.each([
    ['ends at 3:59 PM', '15:00', '15:59', 'partial'],
    ['ends at 4 PM', '15:00', '16:00', 'partial'],
    ['starts at 3:59 PM and reaches past 4 PM', '15:59', '16:01', 'counted'],
    ['starts at 4 PM', '16:00', '16:01', 'counted'],
  ])('S-01.41 S-04 in all three figures, the last nap of both days %s', (_label, from, to, expected) => {
    const log = [older, sleep(1, jan(`11 ${from}`), jan(`11 ${to}`)), night(2, jan('12 00:30'), jan('12 06:30')), sleep(3, jan(`12 ${from}`), jan(`12 ${to}`))];
    expect(states3(log)).toEqual([expected, expected, expected]);
  });

  test('S-01.41 bedtime at 12:30 AM and a last nap ending 5:45 PM, everything logged: a full day', () => {
    const log = [
      older,
      sleep(1, jan('11 09:00'), jan('11 11:00')),
      sleep(2, jan('11 15:30'), jan('11 17:45')),
      night(3, jan('12 00:30'), jan('12 07:30')),
      sleep(4, jan('12 10:00'), jan('12 11:30')),
      sleep(5, jan('12 15:30'), jan('12 17:45')),
      night(6, jan('13 00:30'), jan('13 07:30')),
    ];
    expect(states3(log)).toEqual(['counted', 'counted', 'counted']);
  });

  test.each([
    ['back', '2026-11-01', est],
    ['forward', '2027-03-14', edt],
  ])('S-01.41 / TZ-04 the clocks go %s: 4 PM by the clock', (_way, day, wall) => {
    const morning = night(2, wall(`${day} 03:30`), wall(`${day} 06:00`));
    const at = (from: string, to: string) => [night(90, edt('2026-10-05 20:00'), edt('2026-10-06 06:00')), morning, sleep(3, wall(`${day} ${from}`), wall(`${day} ${to}`))];
    const now = edt('2027-04-01 12:00');
    expect(states3(at('15:00', '16:00'), day, now)[1]).toBe('partial');
    expect(states3(at('16:00', '16:01'), day, now)[1]).toBe('counted');
    expect(statsDays(day, day, NY)[0]!.atNight).toBe(wall(`${day} 16:00`));
  });
});

describe('S-01.42 S-19 the first day of the log', () => {
  const first = (entries: Entry[], from = '2027-01-10', to = '2027-01-12') => states(figures(entries, from, to).perDay.days);

  test.each([
    ['a night at 8 PM', night(1, jan('10 20:00'), jan('11 06:00')), ['before', 'first', 'none']],
    ['a nap at 1 PM', sleep(1, jan('10 13:00'), jan('10 14:00')), ['first', 'none', 'none']],
    ['a night from 1 AM', night(1, jan('10 01:00'), jan('10 06:00')), ['first', 'none', 'none']],
    ['a nap at 1 AM', sleep(1, jan('10 01:00'), jan('10 02:00')), ['first', 'none', 'none']],
    ['a night from 11:59 AM', night(1, jan('10 11:59'), jan('10 12:59')), ['first', 'none', 'none']],
    ['a night from noon sharp', night(1, jan('10 12:00'), jan('10 13:00')), ['before', 'first', 'none']],
  ])('S-01.42 the first sleep is %s', (_label, entry, expected) => {
    expect(first([entry])).toEqual(expected);
  });

  test('S-01.42 a first night after noon makes its own day first when a nap gives that day a bar', () => {
    const entries = [night(1, jan('10 13:00'), jan('10 14:00')), sleep(2, jan('10 15:00'), jan('10 16:00'))];
    expect(first(entries, '2027-01-10', '2027-01-11')).toEqual(['first', 'partial']);
  });

  test('S-01.42 and not when that nap is wholly inside the night, which is in the next bar', () => {
    const entries = [night(1, jan('10 13:00'), jan('10 18:00')), sleep(2, jan('10 15:00'), jan('10 16:00'))];
    expect(first(entries)).toEqual(['before', 'first', 'none']);
  });

  test('S-01.42 the first bar at, before and after the start of a range', () => {
    const entries = [night(1, jan('10 20:00'), jan('11 06:00')), night(2, jan('11 20:00'), jan('12 06:00')), diaper(3, jan('12 19:00'))];
    expect(first(entries, '2027-01-10', '2027-01-10')).toEqual(['before']);
    expect(first(entries, '2027-01-11', '2027-01-11')).toEqual(['first']);
    expect(first(entries, '2027-01-11', '2027-01-12')).toEqual(['first', 'counted']);
    expect(first(entries, '2027-01-12', '2027-01-12')).toEqual(['counted']);
  });

  test('S-01.42 the first sleep was the evening before the range: the first day of the range is the first bar', () => {
    expect(first([night(1, jan('11 20:00'), jan('12 06:00'))], '2027-01-12', '2027-01-12')).toEqual(['first']);
  });

  test('S-01.42 a first nap on the day before the range does not make the first day of the range first', () => {
    const entries = [sleep(1, jan('11 13:00'), jan('11 14:00')), night(2, jan('11 20:00'), jan('12 06:00')), diaper(3, jan('12 19:00'))];
    expect(first(entries, '2027-01-12', '2027-01-12')).toEqual(['counted']);
  });

  test('S-01.42 a log that began long ago has no first day in the range', () => {
    const data = statsData([night(1, jan('11 20:00'), jan('12 06:00')), diaper(2, jan('12 19:00'))], {
      first: { sleep: est('2026-06-01 20:00') },
    });
    expect(states(sleepFigures(data, statsDays('2027-01-12', '2027-01-13', NY), NY).perDay.days)).toEqual(['counted', 'none']);
  });

  test('S-01.42 the first night ended this morning: today, and before it nothing', () => {
    expect(first([night(1, jan('14 20:00'), jan('15 06:00'))], '2027-01-14', '2027-01-15')).toEqual(['before', 'today']);
  });

  test('S-01.42 a first sleep of no length gives its own day no bar', () => {
    expect(first([sleep(1, jan('10 13:00'), jan('10 13:00'))], '2027-01-10', '2027-01-10')).toEqual(['before']);
  });

  test('S-01.42 when the only sleep so far has no length, its day is before and the later days are none', () => {
    expect(first([sleep(1, jan('10 13:00'), jan('10 13:00'))])).toEqual(['before', 'none', 'none']);
  });

  test('S-01.42 first is the first bar that has minutes, also after a sleep of no length', () => {
    const entries = [sleep(1, jan('10 13:00'), jan('10 13:00')), sleep(2, jan('12 13:00'), jan('12 14:00'))];
    expect(first(entries)).toEqual(['before', 'before', 'first']);
  });
});

// #315: design stats-and-charts.md piece 4b. `napPast` looks only at the naps that start on the day itself.
describe('S-01.46 S-19 TZ-04 a nap of 24 hours or more over the spring-forward night', () => {
  // 13 March 2027 is the day before the clocks go forward in New York; the 14th has 23 hours.
  // Night 11 is the first sleep. The 13th has its night and its evening, so only the long nap can make it partial.
  const before: Entry[] = [
    night(1, est('2027-03-11 20:00'), est('2027-03-12 06:00')),
    night(2, est('2027-03-12 20:00'), est('2027-03-13 06:00')),
    night(3, est('2027-03-13 20:00'), est('2027-03-13 23:00')), // the night of the 14th's bar
  ];
  const run = (nap: Entry) => {
    const got = figures([...before, nap], '2027-03-12', '2027-03-15', edt('2027-03-16 22:00'));
    return got.perDay.days.map((d) => [d.day.slice(8), d.state]);
  };
  const from = est('2027-03-13 23:30');

  test('S-01.46 TZ-04 the control: a nap that ends at midnight leaves the day it started full', () => {
    expect(run(sleep(4, from, est('2027-03-14 00:00')))[1]).toEqual(['13', 'counted']);
  });

  test.each([
    ['exactly 24 hours, to 12:30 AM two days on', 24],
    ['a made-up 30 hours, which cannot be stored', 30],
  ])('S-01.46 TZ-04 %s: the day it started is partly logged, the 23-hour day goes by its other rules', (_name, hours) => {
    const end = from + hours * HOUR;
    if (hours === 24) expect(end).toBe(edt('2027-03-15 00:30'));
    const got = run(sleep(4, from, end));
    expect(got[1]).toEqual(['13', 'partial']);
    expect(got[2]).toEqual(['14', 'counted']);
  });
});
