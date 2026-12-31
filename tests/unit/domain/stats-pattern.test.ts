// #291 piece 5a: the figures behind the 24-hour pattern (S-04, D-05, D-10, D-11; design stats-and-charts.md 3, 4.1,
// 4.5; ADR 0079, 0080, 0084).
//
//   patternFigures(data, days, homeZone) = {
//     days: { day,                              in the order given
//             sleepState, feedState,            as dayStates() of days.ts
//             bars: { from, to }[],             merged sleep by the home clock, minutes 0 to 1440; cut at midnight,
//                                               at now and at a clock change; by true time
//             sleeps: { start, end }[],         the same sleep in true time, cut at midnight and now only
//             feeds: { at, start, solids }[],   the feeds that start on the day: clock minutes and true time
//             now: number | null,               clock minutes of now, on today's row only
//             clockChange: 'forward' | 'back' | null }[]
//   }
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import type { DayState } from '../../../src/domain/stats/days';
import { patternFigures } from '../../../src/domain/stats/pattern';
import type { DayKey, Entry, IanaZone } from '../../../src/domain/types';
import { CHI, DAY, feedFromSegments, HOUR, MIN, NOW, NY, seg } from '../../fixtures/builders';
import { bottle, diaper, dose, edt, est, night, nursing, outing, reading, sleep, solids, statsData, uid, type Group } from '../../fixtures/stats';

interface PatternDay {
  day: DayKey;
  sleepState: DayState;
  feedState: DayState;
  bars: { from: number; to: number }[];
  sleeps: { start: number; end: number }[];
  feeds: { at: number; start: number; solids: boolean }[];
  now: number | null;
  clockChange: 'forward' | 'back' | null;
}

type Opts = { now?: number; zone?: IanaZone; first?: Partial<Record<Group, number | null>> };

/** The rows of `from` to `to`. By default NOW (Fri 15 January 2027, 10 PM) in New York. */
const rows = (entries: Entry[], from = '2027-01-09', to = '2027-01-15', opts: Opts = {}): PatternDay[] => {
  const zone = opts.zone ?? NY;
  const data = statsData(entries, { now: opts.now ?? NOW, ...(opts.first ? { first: opts.first } : {}) });
  const got: { days: PatternDay[] } = patternFigures(data, statsDays(from, to, zone), zone);
  return got.days;
};
const rowOf = (got: PatternDay[], day: DayKey): PatternDay => got.find((d) => d.day === day)!;
const oneDay = (day: DayKey, entries: Entry[], opts: Opts = {}): PatternDay => rows(entries, day, day, opts)[0]!;

/** [from, to] in clock minutes. */
const bars = (d: PatternDay): number[][] => d.bars.map((b) => [b.from, b.to]);
/** [start, end] in true time. */
const times = (d: PatternDay): number[][] => d.sleeps.map((s) => [s.start, s.end]);
/** [clock minute, solids, true time]. */
const dots = (d: PatternDay) => d.feeds.map((f) => [f.at, f.solids, f.start]);
/** The clock time h:m as minutes from 0. */
const hm = (h: number, m = 0): number => h * 60 + m;
/** `at('2027-10-03 01:00', '+10:30')`: a wall clock time with its offset. */
const at = (wall: string, offset: string): number => Date.parse(`${wall.replace(' ', 'T')}:00${offset}`);
/** `z('2027-01-15 00:30')`: UTC. */
const z = (wall: string): number => at(wall, 'Z');

/** Well after every clock change of 2027 used below. */
const LATER = z('2028-01-10 12:00');

describe('S-04.1 merged sleep on its rows', () => {
  test('S-04.1 a night across midnight is on two rows: up to 1440 and from 0', () => {
    const got = rows([night(1, est('2027-01-10 20:00'), est('2027-01-11 06:00'))]);
    expect(bars(rowOf(got, '2027-01-10'))).toEqual([[hm(20), 1440]]);
    expect(times(rowOf(got, '2027-01-10'))).toEqual([[est('2027-01-10 20:00'), est('2027-01-11 00:00')]]);
    expect(bars(rowOf(got, '2027-01-11'))).toEqual([[0, hm(6)]]);
    expect(times(rowOf(got, '2027-01-11'))).toEqual([[est('2027-01-11 00:00'), est('2027-01-11 06:00')]]);
    expect(got.filter((d) => d.bars.length > 0).map((d) => d.day)).toEqual(['2027-01-10', '2027-01-11']);
  });

  test('S-04.1 one row is exactly the day, its states, bars, sleeps, feeds, now and clock change', () => {
    const got = oneDay('2027-01-11', [
      night(1, est('2027-01-11 01:00'), est('2027-01-11 05:00')),
      bottle(2, est('2027-01-11 07:00')),
    ]);
    expect(got).toEqual({
      day: '2027-01-11',
      sleepState: 'first',
      feedState: 'first',
      bars: [{ from: 60, to: 300 }],
      sleeps: [{ start: est('2027-01-11 01:00'), end: est('2027-01-11 05:00') }],
      feeds: [{ at: 420, start: est('2027-01-11 07:00'), solids: false }],
      now: null,
      clockChange: null,
    });
  });

  test('S-04.1 overlapping sleeps, nap and night alike, are one piece', () => {
    const got = oneDay('2027-01-11', [
      night(1, est('2027-01-11 01:00'), est('2027-01-11 03:00')),
      sleep(2, est('2027-01-11 02:00'), est('2027-01-11 04:00')),
      sleep(3, est('2027-01-11 01:30'), est('2027-01-11 02:00')), // wholly inside
      night(4, est('2027-01-11 01:00'), est('2027-01-11 03:00')), // the same night from the other phone
    ]);
    expect(bars(got)).toEqual([[hm(1), hm(4)]]);
    expect(times(got)).toEqual([[est('2027-01-11 01:00'), est('2027-01-11 04:00')]]);
  });

  test('S-04.1 sleeps that touch are one piece; one minute apart they are two, in time order', () => {
    const got = oneDay('2027-01-11', [
      sleep(1, est('2027-01-11 13:00'), est('2027-01-11 14:00')),
      sleep(2, est('2027-01-11 14:00'), est('2027-01-11 15:00')),
      sleep(3, est('2027-01-11 09:00'), est('2027-01-11 10:00')),
      sleep(4, est('2027-01-11 10:01'), est('2027-01-11 11:00')),
    ]);
    expect(bars(got)).toEqual([
      [hm(9), hm(10)],
      [hm(10, 1), hm(11)],
      [hm(13), hm(15)],
    ]);
    expect(got.sleeps).toHaveLength(3);
  });

  test('S-04.1 sleeps that overlap across midnight are one piece on each row', () => {
    const got = rows([
      sleep(1, est('2027-01-10 23:00'), est('2027-01-11 00:30')),
      night(2, est('2027-01-10 23:30'), est('2027-01-11 02:00')),
    ]);
    expect(bars(rowOf(got, '2027-01-10'))).toEqual([[hm(23), 1440]]);
    expect(bars(rowOf(got, '2027-01-11'))).toEqual([[0, hm(2)]]);
  });

  test('S-04.1 a sleep that ends exactly at midnight reaches 1440 and leaves nothing on the next row', () => {
    const got = rows([night(1, est('2027-01-10 22:00'), est('2027-01-11 00:00'))]);
    expect(bars(rowOf(got, '2027-01-10'))).toEqual([[hm(22), 1440]]);
    expect(bars(rowOf(got, '2027-01-11'))).toEqual([]);
    expect(times(rowOf(got, '2027-01-11'))).toEqual([]);
  });

  test('S-04.1 a sleep that starts exactly at midnight is from 0 and leaves nothing on the row before', () => {
    const got = rows([night(1, est('2027-01-13 00:00'), est('2027-01-13 02:00'))]);
    expect(bars(rowOf(got, '2027-01-12'))).toEqual([]);
    expect(times(rowOf(got, '2027-01-12'))).toEqual([]);
    expect(bars(rowOf(got, '2027-01-13'))).toEqual([[0, hm(2)]]);
  });

  test('S-04.1 a sleep from before the range gives the first row its part; one wholly before gives nothing', () => {
    const got = rows([
      sleep(1, est('2027-01-08 13:00'), est('2027-01-08 14:00')),
      night(2, est('2027-01-08 20:00'), est('2027-01-09 06:00')),
    ]);
    expect(bars(rowOf(got, '2027-01-09'))).toEqual([[0, hm(6)]]);
    expect(times(rowOf(got, '2027-01-09'))).toEqual([[est('2027-01-09 00:00'), est('2027-01-09 06:00')]]);
    expect(got.flatMap((d) => d.bars)).toHaveLength(1);
  });

  test('S-04.1 a range that ends before today is cut at its last midnight and has no now', () => {
    const got = rows(
      [
        night(1, est('2027-01-10 23:00'), est('2027-01-11 02:00')),
        sleep(2, est('2027-01-12 13:00'), est('2027-01-12 14:00')),
      ],
      '2027-01-09',
      '2027-01-10',
    );
    expect(got.map((d) => d.day)).toEqual(['2027-01-09', '2027-01-10']);
    expect(got.map(bars)).toEqual([[], [[hm(23), 1440]]]);
    expect(got.map((d) => d.now)).toEqual([null, null]);
  });

  test('S-04.1 the rows come in the order of the days given, and only today has a now', () => {
    const got = rows([]);
    expect(got.map((d) => d.day)).toEqual(['2027-01-09', '2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15']);
    expect(got.map((d) => d.now)).toEqual([null, null, null, null, null, null, hm(22)]);
  });

  test('S-04.1 with no entries every row is empty', () => {
    const got = rows([]);
    expect(got).toHaveLength(7);
    expect(got.every((d) => d.bars.length === 0 && d.sleeps.length === 0 && d.feeds.length === 0)).toBe(true);
    expect(got.every((d) => d.clockChange === null)).toBe(true);
    expect(got.map((d) => d.sleepState)).toEqual(['before', 'before', 'before', 'before', 'before', 'before', 'today']);
    expect(got.map((d) => d.feedState)).toEqual(['before', 'before', 'before', 'before', 'before', 'before', 'today']);
  });

  test('S-04.1 a running timer ends at now', () => {
    const today = rowOf(rows([night(1, est('2027-01-15 20:00'), null)]), '2027-01-15');
    expect(bars(today)).toEqual([[hm(20), hm(22)]]);
    expect(times(today)).toEqual([[est('2027-01-15 20:00'), NOW]]);
    expect(today.now).toBe(hm(22));
  });

  test('S-04.1 a running timer across midnight is on two rows', () => {
    const got = rows([night(1, est('2027-01-14 23:00'), null)]);
    expect(bars(rowOf(got, '2027-01-14'))).toEqual([[hm(23), 1440]]);
    expect(bars(rowOf(got, '2027-01-15'))).toEqual([[0, hm(22)]]);
    expect(times(rowOf(got, '2027-01-15'))).toEqual([[est('2027-01-15 00:00'), NOW]]);
  });

  test('S-04.1 a timer running exactly 24 h is drawn', () => {
    const got = rows([night(1, NOW - DAY, null)]); // since the 14th at 10 PM
    expect(bars(rowOf(got, '2027-01-14'))).toEqual([[hm(22), 1440]]);
    expect(bars(rowOf(got, '2027-01-15'))).toEqual([[0, hm(22)]]);
  });

  test('S-04.1 a forgotten timer, over 24 h, is left out and hides nothing else', () => {
    const got = rows([night(1, NOW - DAY - MIN, null), sleep(2, est('2027-01-15 13:00'), est('2027-01-15 14:00'))]);
    expect(bars(rowOf(got, '2027-01-14'))).toEqual([]);
    expect(times(rowOf(got, '2027-01-14'))).toEqual([]);
    expect(bars(rowOf(got, '2027-01-15'))).toEqual([[hm(13), hm(14)]]);
  });

  test('S-04.1 a finished sleep that ends a few minutes ahead of the clock is cut at now', () => {
    const today = oneDay('2027-01-15', [sleep(1, est('2027-01-15 21:30'), NOW + 3 * MIN)]);
    expect(bars(today)).toEqual([[hm(21, 30), hm(22)]]);
    expect(times(today)).toEqual([[est('2027-01-15 21:30'), NOW]]);
  });

  test('S-04.1 an entry that starts after now is left out until its time comes', () => {
    const today = oneDay('2027-01-15', [sleep(1, NOW + MIN, NOW + 4 * MIN), bottle(2, NOW + MIN)]);
    expect(bars(today)).toEqual([]);
    expect(times(today)).toEqual([]);
    expect(dots(today)).toEqual([]);
  });

  test('S-04.1 D-05 deleted sleeps are not drawn and join nothing', () => {
    const got = oneDay('2027-01-11', [
      sleep(1, est('2027-01-11 13:00'), est('2027-01-11 14:00')),
      sleep(2, est('2027-01-11 13:30'), est('2027-01-11 15:30'), 'nap', { deleted: 1 }),
      sleep(3, est('2027-01-11 15:00'), est('2027-01-11 16:00')),
    ]);
    expect(bars(got)).toEqual([
      [hm(13), hm(14)],
      [hm(15), hm(16)],
    ]);
    expect(got.sleeps).toHaveLength(2);
  });

  test('S-04.1 a sleep of no length, finished or just started, gives no piece', () => {
    const got = rows([sleep(1, est('2027-01-11 10:00'), est('2027-01-11 10:00')), night(2, NOW, null)]);
    for (const day of ['2027-01-11', '2027-01-15']) {
      expect(bars(rowOf(got, day))).toEqual([]);
      expect(times(rowOf(got, day))).toEqual([]);
    }
    expect(rowOf(got, '2027-01-11').sleepState).toBe('none');
  });

  test('S-04.1 a sleep of another type, or one that ends before it starts, is not drawn', () => {
    const got = oneDay('2027-01-11', [
      sleep(1, est('2027-01-11 01:00'), est('2027-01-11 02:00'), 'rest'),
      sleep(2, est('2027-01-11 04:00'), est('2027-01-11 03:00')),
    ]);
    expect(bars(got)).toEqual([]);
    expect(times(got)).toEqual([]);
  });

  test('S-04.1 at exactly midnight today starts at 0 and the running sleep is all on the row before', () => {
    const got = rows([night(1, est('2027-01-14 23:00'), null), bottle(2, est('2027-01-15 00:00'))], '2027-01-14', '2027-01-15', {
      now: est('2027-01-15 00:00'),
    });
    expect(got.map((d) => d.now)).toEqual([null, 0]);
    expect(got.map(bars)).toEqual([[[hm(23), 1440]], []]);
    expect(dots(got[1]!)).toEqual([[0, false, est('2027-01-15 00:00')]]);
  });

  test('S-04.1 a timer with seconds is placed within its minute and keeps its true times', () => {
    const start = est('2027-01-11 02:30') + 30_000;
    const end = est('2027-01-11 03:15') + 45_500;
    const got = oneDay('2027-01-11', [night(1, start, end)]);
    expect(got.bars).toHaveLength(1);
    expect(got.bars[0]!.from).toBeGreaterThanOrEqual(150);
    expect(got.bars[0]!.from).toBeLessThanOrEqual(151);
    expect(got.bars[0]!.to).toBeGreaterThanOrEqual(195);
    expect(got.bars[0]!.to).toBeLessThanOrEqual(196);
    expect(times(got)).toEqual([[start, end]]);
  });
});

// 2027 in New York: clocks go from 2:00 to 3:00 on 14 March (07:00Z) and from 2:00 back to 1:00 on 7 November (06:00Z).
describe('S-04.2 D-10 the day the clocks go forward', () => {
  const spring = (entries: Entry[]): PatternDay => oneDay('2027-03-14', entries, { now: LATER });

  test('S-04.2 D-10 a sleep over the change is cut there, the skipped hour stays empty and the table has one sleep', () => {
    const got = spring([night(1, est('2027-03-14 01:00'), edt('2027-03-14 04:00'))]); // 2 real hours
    expect(bars(got)).toEqual([
      [hm(1), hm(2)],
      [hm(3), hm(4)],
    ]);
    expect(times(got)).toEqual([[est('2027-03-14 01:00'), edt('2027-03-14 04:00')]]);
    expect(got.clockChange).toBe('forward');
  });

  test('S-04.2 D-10 a sleep that ends exactly at the change ends at 2:00, with no second piece', () => {
    expect(bars(spring([night(1, est('2027-03-14 01:00'), z('2027-03-14 07:00'))]))).toEqual([[hm(1), hm(2)]]);
  });

  test('S-04.2 D-10 a sleep that starts exactly at the change starts at 3:00', () => {
    expect(bars(spring([night(1, z('2027-03-14 07:00'), edt('2027-03-14 04:00'))]))).toEqual([[hm(3), hm(4)]]);
  });

  test('S-04.2 D-10 feeds are placed by the clock, not by the time since midnight', () => {
    const got = spring([
      bottle(1, est('2027-03-14 01:59')),
      solids(2, z('2027-03-14 07:00')), // the change itself: 3:00
      bottle(3, edt('2027-03-14 23:00')), // 22 h after midnight
    ]);
    expect(dots(got)).toEqual([
      [hm(1, 59), false, est('2027-03-14 01:59')],
      [hm(3), true, z('2027-03-14 07:00')],
      [hm(23), false, edt('2027-03-14 23:00')],
    ]);
  });

  test('S-04.2 D-10 a night from the evening before lines up on both rows', () => {
    const got = rows([night(1, est('2027-03-13 22:00'), edt('2027-03-14 05:00'))], '2027-03-13', '2027-03-15', { now: LATER });
    expect(got.map(bars)).toEqual([
      [[hm(22), 1440]],
      [
        [0, hm(2)],
        [hm(3), hm(5)],
      ],
      [],
    ]);
    expect(got.map((d) => d.clockChange)).toEqual([null, 'forward', null]);
  });

  test('S-04.2 D-10 now after the change is placed by the clock', () => {
    const got = oneDay('2027-03-14', [night(1, est('2027-03-14 01:00'), null)], { now: z('2027-03-14 07:30') });
    expect(got.now).toBe(hm(3, 30));
    expect(bars(got)).toEqual([
      [hm(1), hm(2)],
      [hm(3), hm(3, 30)],
    ]);
  });

  test('S-04.2 the change is named on today also before it has happened', () => {
    const got = oneDay('2027-03-14', [], { now: est('2027-03-14 00:30') });
    expect(got.clockChange).toBe('forward');
    expect(got.now).toBe(30);
  });
});

describe('S-04.2 D-10 the day the clocks go back', () => {
  const fall = (entries: Entry[]): PatternDay => oneDay('2027-11-07', entries, { now: LATER });

  test('S-04.2 D-10 a sleep over the change is cut there and both parts are placed by the clock', () => {
    const got = fall([night(1, edt('2027-11-07 00:30'), est('2027-11-07 03:00'))]); // 3.5 real hours
    expect(bars(got)).toEqual([
      [hm(0, 30), hm(2)], // daylight time, up to the change
      [hm(1), hm(3)], // standard time, from the change
    ]);
    expect(times(got)).toEqual([[edt('2027-11-07 00:30'), est('2027-11-07 03:00')]]);
    expect(got.clockChange).toBe('back');
  });

  test('S-04.2 D-10 1:30 AM twice is at the same place twice, with both true times', () => {
    const got = fall([
      sleep(1, edt('2027-11-07 01:30'), edt('2027-11-07 01:45')),
      sleep(2, est('2027-11-07 01:30'), est('2027-11-07 01:45')),
      bottle(3, edt('2027-11-07 01:30')),
      bottle(4, est('2027-11-07 01:30')),
    ]);
    expect(bars(got)).toEqual([
      [hm(1, 30), hm(1, 45)],
      [hm(1, 30), hm(1, 45)],
    ]);
    expect(times(got)).toEqual([
      [z('2027-11-07 05:30'), z('2027-11-07 05:45')],
      [z('2027-11-07 06:30'), z('2027-11-07 06:45')],
    ]);
    expect(dots(got)).toEqual([
      [hm(1, 30), false, z('2027-11-07 05:30')],
      [hm(1, 30), false, z('2027-11-07 06:30')],
    ]);
  });

  test('S-04.2 D-10 a waking hidden by the other pass of the hour is still two sleeps for the table', () => {
    const got = fall([
      night(1, edt('2027-11-07 00:00'), edt('2027-11-07 01:10')),
      night(2, edt('2027-11-07 01:20'), est('2027-11-07 01:30')),
    ]);
    expect(bars(got)).toEqual([
      [0, hm(1, 10)],
      [hm(1, 20), hm(2)],
      [hm(1), hm(1, 30)],
    ]);
    expect(times(got)).toEqual([
      [edt('2027-11-07 00:00'), edt('2027-11-07 01:10')],
      [edt('2027-11-07 01:20'), est('2027-11-07 01:30')],
    ]);
  });

  test('S-04.2 D-10 a sleep that ends exactly at the change ends at 2:00', () => {
    // 06:00Z reads 1:00 on the new clock; the sleep ran from 0:30 for 90 minutes on the old one.
    expect(bars(fall([night(1, edt('2027-11-07 00:30'), z('2027-11-07 06:00'))]))).toEqual([[hm(0, 30), hm(2)]]);
  });

  test('S-04.2 D-10 a sleep that starts exactly at the change starts at 1:00', () => {
    expect(bars(fall([night(1, z('2027-11-07 06:00'), est('2027-11-07 02:30'))]))).toEqual([[hm(1), hm(2, 30)]]);
  });

  test('S-04.2 D-10 a feed late in the 25-hour day is at its clock time', () => {
    expect(dots(fall([solids(1, est('2027-11-07 23:00'))]))).toEqual([[hm(23), true, est('2027-11-07 23:00')]]);
  });

  test('S-04.2 D-10 now in the first and in the second pass of the hour is at the same place', () => {
    const first = oneDay('2027-11-07', [night(1, edt('2027-11-07 01:00'), null)], { now: z('2027-11-07 05:30') });
    expect(first.now).toBe(hm(1, 30));
    expect(bars(first)).toEqual([[hm(1), hm(1, 30)]]);

    const second = oneDay('2027-11-07', [night(1, edt('2027-11-07 01:00'), null)], { now: z('2027-11-07 06:30') });
    expect(second.now).toBe(hm(1, 30));
    expect(bars(second)).toEqual([
      [hm(1), hm(2)],
      [hm(1), hm(1, 30)],
    ]);
  });
});

describe('S-04.2 D-10 no piece lies outside 0 to 1440', () => {
  // Sleeps of 8 h, end to end, over three days, and a feed on every full UTC hour. The change day is then asleep from
  // its first to its last instant, so its pieces add up to its true length. Lengths and feed counts are by hand.
  test.each<[string, IanaZone, DayKey, number, number]>([
    ['New York, forward', NY, '2027-03-14', 1380, 23],
    ['New York, back', NY, '2027-11-07', 1500, 25],
    ['Lord Howe, 30 minutes forward', 'Australia/Lord_Howe', '2027-10-03', 1410, 23],
    ['Lord Howe, 30 minutes back', 'Australia/Lord_Howe', '2027-04-04', 1470, 25],
    ['Havana, forward at midnight', 'America/Havana', '2027-03-14', 1380, 23],
    ['Havana, back to midnight', 'America/Havana', '2027-11-07', 1500, 25],
    ['Santiago, back at midnight', 'America/Santiago', '2027-04-03', 1500, 25],
  ])('S-04.2 D-10 %s: every piece and feed lies within the row', (_name, zone, day, minutes, feedsOnDay) => {
    const from = z(`${day} 00:00`) - DAY;
    const entries: Entry[] = [];
    for (let i = 0; i < 9; i++) entries.push(night(i + 1, from + i * 8 * HOUR, from + (i + 1) * 8 * HOUR));
    for (let i = 0; i < 72; i++) entries.push(bottle(100 + i, from + i * HOUR));
    const got = oneDay(day, entries, { now: LATER, zone });

    for (const b of got.bars) {
      expect(b.from).toBeGreaterThanOrEqual(0);
      expect(b.to).toBeLessThanOrEqual(1440);
      expect(b.to).toBeGreaterThan(b.from);
    }
    expect(got.bars.reduce((sum, b) => sum + (b.to - b.from), 0)).toBe(minutes);
    expect(got.sleeps).toHaveLength(1);
    expect(got.sleeps[0]!.end - got.sleeps[0]!.start).toBe(minutes * MIN);
    expect(got.feeds).toHaveLength(feedsOnDay);
    expect(got.feeds.every((f) => f.at >= 0 && f.at < 1440)).toBe(true);
  });
});

// Lord Howe: 2:00 becomes 2:30 on 3 October 2027 (+10:30 to +11:00), and 2:00 becomes 1:30 on 4 April (back).
describe('S-04.2 D-10 a clock change of 30 minutes', () => {
  const zone = 'Australia/Lord_Howe';

  test('S-04.2 D-10 forward: the skipped half hour is empty', () => {
    const got = oneDay('2027-10-03', [night(1, at('2027-10-03 01:00', '+10:30'), at('2027-10-03 04:00', '+11:00')), bottle(2, at('2027-10-03 12:00', '+11:00'))], {
      now: LATER,
      zone,
    });
    expect(bars(got)).toEqual([
      [hm(1), hm(2)],
      [hm(2, 30), hm(4)],
    ]);
    expect(got.feeds.map((f) => f.at)).toEqual([hm(12)]);
    expect(got.clockChange).toBe('forward');
  });

  test('S-04.2 D-10 back: the repeated half hour is drawn in the same place', () => {
    const got = oneDay(
      '2027-04-04',
      [
        night(1, at('2027-04-04 01:00', '+11:00'), at('2027-04-04 03:00', '+10:30')),
        bottle(2, at('2027-04-04 01:45', '+11:00')),
        bottle(3, at('2027-04-04 01:45', '+10:30')),
      ],
      { now: LATER, zone },
    );
    expect(bars(got)).toEqual([
      [hm(1), hm(2)],
      [hm(1, 30), hm(3)],
    ]);
    expect(got.feeds.map((f) => f.at)).toEqual([hm(1, 45), hm(1, 45)]);
    expect(got.clockChange).toBe('back');
  });
});

describe('S-04.2 D-10 a clock change at midnight', () => {
  // Havana, 14 March 2027: 00:00 (-05:00) becomes 01:00 (-04:00), so the day starts at 1:00.
  test('S-04.2 D-10 forward at midnight: the evening runs to 1440 and the next row starts after the empty hour', () => {
    const got = rows([night(1, at('2027-03-13 23:00', '-05:00'), at('2027-03-14 03:00', '-04:00'))], '2027-03-13', '2027-03-15', {
      now: LATER,
      zone: 'America/Havana',
    });
    expect(got.map(bars)).toEqual([[[hm(23), 1440]], [[hm(1), hm(3)]], []]);
    expect(got.map((d) => d.clockChange)).toEqual([null, 'forward', null]);
  });

  // Havana, 7 November 2027: 01:00 (-04:00) becomes 00:00 (-05:00): the first hour of the day comes twice.
  test('S-04.2 D-10 back to midnight: the first hour is drawn twice on the day that starts', () => {
    const got = rows(
      [
        night(1, at('2027-11-06 23:00', '-04:00'), at('2027-11-07 02:00', '-05:00')),
        bottle(2, at('2027-11-07 00:30', '-04:00')),
        bottle(3, at('2027-11-07 00:30', '-05:00')),
      ],
      '2027-11-06',
      '2027-11-08',
      { now: LATER, zone: 'America/Havana' },
    );
    expect(got.map(bars)).toEqual([
      [[hm(23), 1440]],
      [
        [0, hm(1)],
        [0, hm(2)],
      ],
      [],
    ]);
    expect(times(got[1]!)).toEqual([[z('2027-11-07 04:00'), z('2027-11-07 07:00')]]);
    expect(got[1]!.feeds.map((f) => f.at)).toEqual([30, 30]);
    expect(got.map((d) => d.clockChange)).toEqual([null, 'back', null]);
  });

  // Santiago, 3 April 2027: 24:00 (-03:00) becomes 23:00 (-04:00): the last hour of the day comes twice.
  test('S-04.2 D-10 back at the end of a day: the last hour is drawn twice and that day is named', () => {
    const got = rows(
      [
        night(1, at('2027-04-03 22:00', '-03:00'), at('2027-04-04 01:00', '-04:00')),
        bottle(2, at('2027-04-03 23:30', '-03:00')),
        bottle(3, at('2027-04-03 23:30', '-04:00')),
      ],
      '2027-04-02',
      '2027-04-04',
      { now: LATER, zone: 'America/Santiago' },
    );
    expect(got.map(bars)).toEqual([
      [],
      [
        [hm(22), 1440],
        [hm(23), 1440],
      ],
      [[0, hm(1)]],
    ]);
    expect(got[1]!.feeds.map((f) => f.at)).toEqual([hm(23, 30), hm(23, 30)]);
    expect(got.map((d) => d.clockChange)).toEqual([null, 'back', null]);
  });
});

describe('S-04.2 D-11 rows and places are by the home zone', () => {
  // Asia/Kolkata is +05:30 all year. NOW (16 January 03:00Z) is 8:30 AM there on the 16th.
  test('S-04.2 D-11 another home zone moves sleep, feeds, midnight and now', () => {
    const got = rows(
      [night(1, z('2027-01-14 18:00'), z('2027-01-15 00:00')), solids(2, z('2027-01-15 00:30'))],
      '2027-01-14',
      '2027-01-16',
      { zone: 'Asia/Kolkata' },
    );
    expect(got.map(bars)).toEqual([[[hm(23, 30), 1440]], [[0, hm(5, 30)]], []]);
    expect(dots(got[1]!)).toEqual([[hm(6), true, z('2027-01-15 00:30')]]);
    expect(got.map((d) => d.now)).toEqual([null, null, hm(8, 30)]);
    expect(got.every((d) => d.clockChange === null)).toBe(true);
  });

  test('S-04.2 D-11 an entry logged in another zone is placed by the home clock', () => {
    // 11 PM to midnight in Chicago is midnight to 1 AM on the 12th in New York.
    const got = rows([
      night(1, est('2027-01-12 00:00'), est('2027-01-12 01:00'), { startZone: CHI, endZone: CHI }),
      bottle(2, est('2027-01-12 00:30'), { startZone: CHI }),
    ]);
    expect(bars(rowOf(got, '2027-01-11'))).toEqual([]);
    expect(rowOf(got, '2027-01-11').feeds).toEqual([]);
    expect(bars(rowOf(got, '2027-01-12'))).toEqual([[0, hm(1)]]);
    expect(rowOf(got, '2027-01-12').feeds.map((f) => f.at)).toEqual([30]);
  });
});

describe('S-04.3 sleep and feeds, each with its own state', () => {
  const FEEDS_ONLY: Entry[] = [
    bottle(1, est('2027-01-11 07:00')),
    nursing(2, est('2027-01-11 13:00'), est('2027-01-11 13:15')),
    solids(3, est('2027-01-11 19:00')),
  ];

  test('S-04.3 feeds but no sleep: sleep state none, feeds kept', () => {
    const got = oneDay('2027-01-11', FEEDS_ONLY, { first: { sleep: est('2027-01-01 12:00'), feeds: est('2027-01-01 12:00') } });
    expect(got.sleepState).toBe('none');
    expect(got.feedState).toBe('counted');
    expect(bars(got)).toEqual([]);
    expect(times(got)).toEqual([]);
    expect(dots(got)).toEqual([
      [hm(7), false, est('2027-01-11 07:00')],
      [hm(13), false, est('2027-01-11 13:00')],
      [hm(19), true, est('2027-01-11 19:00')],
    ]);
  });

  test('S-04.3 feeds when no sleep was ever logged: sleep state before, feeds kept', () => {
    const got = oneDay('2027-01-11', FEEDS_ONLY);
    expect(got.sleepState).toBe('before');
    expect(got.feedState).toBe('first');
    expect(got.feeds).toHaveLength(3);
  });

  test('S-04.3 sleep but no feeds: feed state none, sleep kept', () => {
    const got = oneDay('2027-01-11', [night(1, est('2027-01-11 01:00'), est('2027-01-11 05:00'))], {
      first: { sleep: est('2027-01-01 12:00'), feeds: est('2027-01-01 12:00') },
    });
    expect(got.feedState).toBe('none');
    expect(got.feeds).toEqual([]);
    expect(bars(got)).toEqual([[hm(1), hm(5)]]);
  });

  test('S-04.3 a week: each row has both states, and a partly logged day is drawn as it is', () => {
    const got = rows([
      night(1, est('2027-01-09 20:00'), est('2027-01-10 06:00')),
      night(2, est('2027-01-10 20:00'), est('2027-01-11 06:00')),
      sleep(3, est('2027-01-12 13:00'), est('2027-01-12 14:00')),
      night(4, est('2027-01-14 01:00'), est('2027-01-14 05:00')),
      night(5, est('2027-01-14 19:00'), est('2027-01-14 21:00')),
      ...['09', '10', '11', '13'].flatMap((d, i) => [
        bottle(10 + 3 * i, est(`2027-01-${d} 07:00`)),
        bottle(11 + 3 * i, est(`2027-01-${d} 13:00`)),
        bottle(12 + 3 * i, est(`2027-01-${d} 19:00`)),
      ]),
      bottle(30, est('2027-01-14 07:00')),
      bottle(31, est('2027-01-14 13:00')),
    ]);
    expect(got.map((d) => d.sleepState)).toEqual(['first', 'counted', 'partial', 'partial', 'none', 'counted', 'today']);
    expect(got.map((d) => d.feedState)).toEqual(['first', 'counted', 'counted', 'none', 'counted', 'partial', 'today']);
    expect(got.map((d) => d.feeds.length)).toEqual([3, 3, 3, 0, 3, 2, 0]);
    expect(bars(rowOf(got, '2027-01-11'))).toEqual([[0, hm(6)]]); // partly logged
    expect(bars(rowOf(got, '2027-01-12'))).toEqual([[hm(13), hm(14)]]); // partly logged
  });

  test('S-04.3 every feed is kept, in time order, also two at one time', () => {
    const got = oneDay('2027-01-11', [
      solids(1, est('2027-01-11 23:59')),
      bottle(2, est('2027-01-11 10:00')),
      nursing(3, est('2027-01-11 10:00'), est('2027-01-11 10:20')),
      bottle(4, est('2027-01-11 00:00')),
    ]);
    expect(got.feeds.map((f) => f.at)).toEqual([0, hm(10), hm(10), hm(23, 59)]);
    expect(got.feeds.map((f) => f.solids)).toEqual([false, false, false, true]);
  });

  test('S-04.3 a feed is on the day it starts, at midnight on the day that begins', () => {
    const got = rows([
      nursing(1, est('2027-01-10 23:50'), est('2027-01-11 00:10')),
      bottle(2, est('2027-01-13 00:00')),
      nursing(3, est('2027-01-08 23:50'), est('2027-01-09 00:10')), // started before the range
    ]);
    expect(got.map((d) => d.feeds.map((f) => f.at))).toEqual([[], [hm(23, 50)], [], [], [0], [], []]);
  });

  test('S-04.3 a running nursing timer and a feed at now have their dots', () => {
    const running = feedFromSegments([seg('left', est('2027-01-15 21:00'), null)], { id: uid(1) });
    const today = oneDay('2027-01-15', [running, solids(2, NOW)]);
    expect(dots(today)).toEqual([
      [hm(21), false, est('2027-01-15 21:00')],
      [hm(22), true, NOW],
    ]);
  });

  test('S-04.3 a nursing timer running exactly 24 h has its dot, a forgotten one has none', () => {
    const since = (ms: number) => feedFromSegments([seg('left', ms, null)], { id: uid(1) });
    expect(rowOf(rows([since(NOW - DAY)]), '2027-01-14').feeds.map((f) => f.at)).toEqual([hm(22)]);
    const forgotten = rowOf(rows([since(NOW - DAY - MIN)]), '2027-01-14');
    expect(forgotten.feeds).toEqual([]);
    expect(forgotten.feedState).toBe('none');
  });

  test('S-04.3 D-05 deleted feeds have no dot', () => {
    const got = oneDay('2027-01-11', [bottle(1, est('2027-01-11 07:00'), { deleted: 1 }), solids(2, est('2027-01-11 08:00'), { deleted: 1 })]);
    expect(got.feeds).toEqual([]);
  });

  test('S-04.3 diapers, outings, medicine and temperature are neither sleep nor feeds', () => {
    const t = est('2027-01-11 10:00');
    const got = oneDay('2027-01-11', [diaper(1, t), outing(2, t), dose(3, t), reading(4, t)]);
    expect(bars(got)).toEqual([]);
    expect(got.feeds).toEqual([]);
  });
});
