// #290 piece 4b: the feeds view model (S-02.8 to S-02.10; design stats-and-charts.md 3, 4.3, 5, 6; wireframe
// charts/3-feeds-light.png).
//
//   feedsVm(feedFigures(data, days, homeZone, units), units, data.unreadable) = { perDay, bottle, nursing, between }
//   perDay: feeds (count). bottle: the phone's unit (volume). nursing and between: milliseconds (time).
//   One part per column; null is a gap. Table head and cells follow the Sleep tab: the total first, then the split.
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { feedFigures } from '../../../src/domain/stats/feeds';
import type { Entry } from '../../../src/domain/types';
import { isHollow } from '../../../src/ui/charts/bars';
import type { BarsVm } from '../../../src/ui/charts/bars';
import { legendItems } from '../../../src/ui/charts/frame';
import { feedsVm } from '../../../src/ui/view/stats/feeds-vm';
import { HOUR, MIN, NOW, NY, seg, feedFromSegments } from '../../fixtures/builders';
import { bottle, edt, est, nursing, sleep, solids, statsData, uid } from '../../fixtures/stats';

type Units = 'us' | 'metric';
interface Opts {
  units?: Units;
  from?: string;
  to?: string;
  now?: number;
  unreadable?: number;
}
type FeedsVm = { perDay: BarsVm; bottle: BarsVm; nursing: BarsVm; between: BarsVm };
const vm = (entries: Entry[], o: Opts = {}): FeedsVm => {
  const { units = 'us', from = '2027-01-09', to = '2027-01-15', now = NOW, unreadable = 0 } = o;
  const data = { ...statsData(entries, { now }), unreadable };
  return feedsVm(feedFigures(data, statsDays(from, to, NY), NY, units), units, data.unreadable);
};
const jan = (wall: string) => est(`2027-01-${wall}`);
const h = (hours: number, minutes = 0) => hours * HOUR + minutes * MIN;
const day = (d: number) => `2027-01-${String(d).padStart(2, '0')}`;
const oz = (n: number, at: number, value: number) =>
  bottle(n, at, { details: { method: 'bottle', milk: 'formula', amount: { value, unit: 'oz' } } });
const ml = (n: number, at: number, value: number) =>
  bottle(n, at, { details: { method: 'bottle', milk: 'formula', amount: { value, unit: 'ml' } } });

// Sat 9 (first day) to Fri 15 (today, 10 PM). Counted: 10, 11, 14 (a start in each of 6-12, 12-18, 18-24).
//           feeds (breast, bottle, solids)   oz   nursing (L, R)   time between, pairs whose later feed is that day
//   9  first     1 (0, 1, 0)                  4    0              none (no earlier feed)
//   10 counted   3 (1, 2, 0)                  7    30 (20, 10)    12 h, 6 h, 6 h        = 24 h / 3 = 8 h
//   11 counted   4 (1, 2, 1)                 10    40 (0, 40)     13 h, 4 h, 4 h, 4 h   = 25 h / 4 = 6 h 15
//   12 nothing
//   13 partial   1 (0, 1, 0)                  2    0              none (the day before is a gap)
//   14 counted   3 (1, 2, 0)                 12    50 (50, 0)     6 h, 5 h (13 is partly logged) = 5 h 30
//   15 today     1 (0, 1, 0)                  3    0              12 h
const WEEK: Entry[] = [
  oz(1, jan('09 19:00'), 4),
  oz(2, jan('10 07:00'), 4),
  feedFromSegments([seg('left', jan('10 13:00'), jan('10 13:20')), seg('right', jan('10 13:20'), jan('10 13:30'))], { id: uid(3) }),
  oz(4, jan('10 19:00'), 3),
  oz(5, jan('11 08:00'), 5),
  solids(6, jan('11 12:00')),
  oz(7, jan('11 16:00'), 5),
  feedFromSegments([seg('right', jan('11 20:00'), jan('11 20:40'))], { id: uid(8) }),
  oz(9, jan('13 09:00'), 2),
  oz(10, jan('14 08:00'), 6),
  oz(11, jan('14 14:00'), 6),
  nursing(12, jan('14 19:00'), jan('14 19:50')),
  oz(13, jan('15 07:00'), 3),
];
// Averages over 10, 11, 14: feeds 10 / 3 = 3.3. Bottle 29 / 3 = 9.67 oz. Nursing 120 / 3 = 40 min.
// Between, over all 9 pairs of those days: 60 h / 9 = 6 h 40 (the mean of the three day means would be 6 h 35).

const parts = (c: BarsVm) => c.columns.map((x) => x.parts);
const cells = (c: BarsVm) => c.table.rows.map((r) => r.slice(1));
const texts = (c: BarsVm) => c.columns.map((x) => x.text);
const charts = (v: FeedsVm) => [v.perDay, v.bottle, v.nursing, v.between];
const all = (notes: string[]) => notes.join('\n');

describe('S-02.8 columns, words, table and averages', () => {
  test('S-02.8 four charts with their titles and units, one column per day in order with its state', () => {
    const v = vm(WEEK);
    expect(charts(v).map((c) => [c.title, c.unit])).toEqual([
      ['Feeds per day', 'count'],
      ['Bottle per day', 'volume'],
      ['Nursing time per day', 'time'],
      ['Average time between feeds', 'time'],
    ]);
    for (const c of charts(v)) {
      expect(c.columns.map((x) => x.day)).toEqual([9, 10, 11, 12, 13, 14, 15].map(day));
      expect(c.columns.map((x) => x.state)).toEqual(['first', 'counted', 'counted', 'none', 'partial', 'counted', 'today']);
    }
  });

  test('S-02.8 feeds, bottle and nursing per day; a day without a feed is a gap, a day without a bottle or nursing a 0', () => {
    const v = vm(WEEK);
    expect(parts(v.perDay)).toEqual([[1], [3], [4], null, [1], [3], [1]]);
    expect(parts(v.bottle)).toEqual([[4], [7], [10], null, [2], [12], [3]]);
    expect(parts(v.nursing)).toEqual([[0], [h(0, 30)], [h(0, 40)], null, [0], [h(0, 50)], [0]]);
  });

  test('S-02.8 time between feeds per day: a day without a pair of feeds is a gap, not 0', () => {
    const v = vm(WEEK);
    expect(parts(v.between)).toEqual([null, [h(8)], [h(6, 15)], null, null, [h(5, 30)], [h(12)]]);
    for (const i of [0, 4]) {
      expect(v.between.columns[i]!.text).not.toMatch(/\d/); // no time, and no "0 min"
      expect(v.between.columns[i]!.text).not.toMatch(/^nothing logged/);
      expect(cells(v.between)[i]![0]).not.toMatch(/\d/);
    }
    expect(texts(v.between)[3]).toBe('nothing logged');
    expect(texts(v.between)[1]).toContain('8 h 0 min');
  });

  test('S-02.8 the chosen day says the split of the feeds, and marks days that are not in the average', () => {
    const t = texts(vm(WEEK).perDay);
    expect(t[2]).toMatch(/^4 feeds\b/);
    expect(t[2]).toMatch(/\b1 breast\b/);
    expect(t[2]).toMatch(/\b2 bottle\b/);
    expect(t[2]).toMatch(/\b1 solids?\b/);
    expect(t[0]).toMatch(/^1 feed\b(?!s)/);
    expect(t[0]).toMatch(/, first day$/);
    expect(t[3]).toBe('nothing logged');
    expect(t[4]).toMatch(/, partly logged$/);
    expect(t[6]).toMatch(/, so far$/);
    expect(t[1]).not.toMatch(/first day|partly|so far/);
  });

  test('S-02.8 F-13 bottle and nursing in words, with left and right', () => {
    const v = vm(WEEK);
    expect(texts(v.bottle).slice(1, 4)).toEqual(['7.0 oz', '10.0 oz', 'nothing logged']);
    expect(texts(v.nursing)[1]).toBe('30 min: left 20 min, right 10 min');
    expect(texts(v.nursing)[2]).toBe('40 min: left 0 min, right 40 min');
    expect(texts(v.nursing)[5]).toBe('50 min: left 50 min, right 0 min');
    expect(texts(v.nursing)[4]).toBe('0 min: left 0 min, right 0 min, partly logged');
  });

  test('S-02.8 the table rows are the columns, with the split of feeds and of nursing', () => {
    const v = vm(WEEK);
    expect(v.perDay.table.head).toEqual(['Day', 'Total', 'Breast', 'Bottle', 'Solids']);
    expect(v.nursing.table.head).toEqual(['Day', 'Total', 'Left', 'Right']);
    for (const c of charts(v)) {
      expect(c.table.rows).toHaveLength(7);
      expect(c.table.rows[0]![0]).toMatch(/^Sat, Jan\s9\nfirst day$/);
      expect(c.table.rows[1]![0]).toMatch(/^Sun, Jan\s10$/);
      expect(c.table.rows[3]!.slice(1).every((x) => x === 'nothing logged')).toBe(true);
    }
    expect(cells(v.perDay)[1]).toEqual(['3', '1', '2', '0']);
    expect(cells(v.perDay)[2]).toEqual(['4', '1', '2', '1']);
    expect(cells(v.bottle).map((r) => r[0])).toEqual(['4.0 oz', '7.0 oz', '10.0 oz', 'nothing logged', '2.0 oz', '12.0 oz', '3.0 oz']);
    expect(cells(v.nursing)[1]).toEqual(['30 min', '20 min', '10 min']);
    expect(cells(v.between)[2]).toEqual(['6 h 15 min']);
    expect(cells(v.between)[6]).toEqual(['12 h 0 min']);
  });

  test('S-02.8 averages over the full days; between feeds over all their pairs', () => {
    const v = vm(WEEK);
    expect(v.perDay.average!.text).toBe('Average 3.3 · 3 full days');
    expect(v.perDay.average!.value).toBeCloseTo(10 / 3, 6);
    expect(v.bottle.average!.text).toBe('Average 9.7 oz · 3 full days');
    expect(v.bottle.average!.value).toBeCloseTo(29 / 3, 2);
    expect(v.nursing.average).toEqual({ value: h(0, 40), text: 'Average 40 min · 3 full days' });
    expect(v.between.average!.value).toBeCloseTo(h(60) / 9, 3);
    expect(v.between.average!.text).toBe('Average 6 h 40 min · 3 full days');
    for (const c of charts(v)) expect(c.notes).toContain('Not in the average: today, the first day, 1 partly logged day.');
  });
});

describe('S-02.9 at least, left out and empty', () => {
  // A bottle without an amount on the 11th (it cannot be saved today, design 10) and a nursing feed of length 0 on the 14th.
  const AT_LEAST: Entry[] = [
    ...WEEK,
    bottle(20, jan('11 10:00'), { details: { method: 'bottle', milk: 'formula' } }),
    nursing(21, jan('14 11:00'), jan('14 11:00')),
  ];

  test('S-02.9 a bottle without an amount: "at least" in words and table, not in the volume average, the day named', () => {
    const { bottle: b, perDay } = vm(AT_LEAST);
    expect(b.columns[2]!.parts).toEqual([10]);
    expect(b.columns[2]!.text).toMatch(/^at least 10\.0 oz, 1 bottle without an amount/);
    expect(cells(b)[2]![0]).toMatch(/^at least 10\.0 oz/);
    expect(b.average!.text).toBe('Average 9.5 oz · 2 full days'); // 7 and 12
    expect(all(b.notes)).toMatch(/Jan\s11/);
    expect(all(b.notes)).not.toMatch(/Jan\s14/);
    expect(perDay.average!.text).toContain('3 full days');
    expect(all(perDay.notes)).not.toMatch(/Jan\s1[14]|at least/);
  });

  test('S-02.9 a feed without a length: "at least" in words and table, not in the nursing average, the day named', () => {
    const { nursing: n } = vm(AT_LEAST);
    expect(n.columns[5]!.parts).toEqual([h(0, 50)]);
    expect(n.columns[5]!.text).toMatch(/^at least 50 min/);
    expect(n.columns[5]!.text).toMatch(/without a length/);
    expect(cells(n)[5]![0]).toMatch(/^at least 50 min/);
    expect(n.average!.text).toBe('Average 35 min · 2 full days'); // 30 and 40
    expect(all(n.notes)).toMatch(/Jan\s14/);
    expect(all(n.notes)).not.toMatch(/Jan\s11/);
  });

  test('S-02.9 entries that cannot be read are said once on the tab, under the first chart', () => {
    const v = vm(WEEK, { unreadable: 2 });
    expect(v.perDay.notes.filter((n) => n === "2 entries can't be read and are left out.")).toHaveLength(1);
    for (const c of [v.bottle, v.nursing, v.between]) expect(all(c.notes)).not.toMatch(/can.t be read/);
    expect(vm(WEEK, { unreadable: 1 }).perDay.notes).toContain("1 entry can't be read and is left out.");
    expect(all(vm(WEEK).perDay.notes)).not.toMatch(/can.t be read/);
  });

  test('S-02.9 a nursing timer over 24 hours is left out and said once, in the singular and the plural', () => {
    const one = vm([...WEEK, nursing(30, jan('13 06:00'), null)]);
    expect(one.perDay.notes.filter((n) => n === 'A nursing timer has run for more than 24 hours and is left out.')).toHaveLength(1);
    for (const c of [one.bottle, one.nursing, one.between]) expect(all(c.notes)).not.toMatch(/nursing timer/);
    expect(parts(one.perDay)).toEqual(parts(vm(WEEK).perDay));
    const two = vm([...WEEK, nursing(30, jan('13 06:00'), null), nursing(31, jan('13 07:00'), null)]);
    expect(two.perDay.notes).toContain('2 nursing timers have run for more than 24 hours and are left out.');
    expect(all(vm(WEEK).perDay.notes)).not.toMatch(/nursing timer/);
  });

  test('S-02.9 an empty log: every column a gap, no average, "No full day yet"', () => {
    for (const c of charts(vm([]))) {
      expect(parts(c)).toEqual([null, null, null, null, null, null, null]);
      expect(c.average).toBeNull();
      expect(c.notes).toContain('No full day yet');
      expect(c.columns[6]!.text).toBe('nothing logged yet');
      expect(c.columns[0]!.text).toBe('nothing logged');
    }
  });

  test('S-02.9 thirty days give thirty columns and rows, and the days before the first feed are gaps', () => {
    for (const c of charts(vm(WEEK, { from: '2026-12-17' }))) {
      expect(c.columns).toHaveLength(30);
      expect(c.table.rows).toHaveLength(30);
      expect(c.columns.slice(0, 23).every((x) => x.parts === null && x.state === 'before')).toBe(true);
    }
  });
});

describe('S-02.10 units, days and text', () => {
  test('S-02.10 F-13 metric: ml in columns, words, table and average, with no decimals', () => {
    const { bottle: b } = vm(WEEK, { units: 'metric' });
    expect(b.columns[1]!.parts![0]).toBeCloseTo(207.01, 1); // 7 oz
    expect(b.columns[1]!.text).toMatch(/^207 m[lL]$/);
    expect(cells(b).map((r) => r[0]!.replace(/ ml$/i, ''))).toEqual(['118', '207', '296', 'nothing logged', '59', '355', '89']);
    expect(b.average!.text).toMatch(/^Average 286 m[lL] · 3 full days$/); // 857.63 / 3
  });

  test('S-02.10 F-13 a day is rounded once, not bottle by bottle', () => {
    const at = (w: string) => jan(`10 ${w}`);
    const inMl = vm([oz(1, at('07:00'), 1), oz(2, at('08:00'), 1), oz(3, at('09:00'), 1)], { units: 'metric' });
    expect(inMl.bottle.columns[1]!.text).toMatch(/^89 m[lL]\b/); // 88.72; three times 30 would be 90
    const inOz = vm([ml(1, at('07:00'), 100), ml(2, at('08:00'), 100), ml(3, at('09:00'), 100)]);
    expect(inOz.bottle.columns[1]!.text).toMatch(/^10\.1 oz\b/); // 10.14; three times 3.4 would be 10.2
  });

  test('S-02.10 nursing across midnight is split between the two days', () => {
    const v = vm([oz(1, jan('10 07:00'), 4), nursing(2, jan('10 23:50'), jan('11 00:10')), oz(3, jan('11 07:00'), 4)]);
    expect(v.nursing.columns[1]!.parts).toEqual([h(0, 10)]);
    expect(v.nursing.columns[2]!.parts).toEqual([h(0, 10)]);
  });

  test('S-02.10 TZ-04 fall back: 00:30 and 01:30 standard time are 2 h apart, on seven distinct days', () => {
    const v = vm([oz(1, edt('2027-11-07 00:30'), 4), oz(2, est('2027-11-07 01:30'), 4)], {
      from: '2027-11-01',
      to: '2027-11-07',
      now: est('2027-11-07 22:00'),
    });
    expect(new Set(v.between.columns.map((c) => c.day)).size).toBe(7);
    expect(v.between.columns[6]!.parts).toEqual([h(2)]);
    expect(v.between.columns[6]!.text).toContain('2 h 0 min');
  });

  test('S-02.10 text from entries is in no title, column, note or table', () => {
    const typed = { comment: 'Zzcomment', location: { placeId: null, name: 'Zzplace' } };
    const v = vm([
      ...WEEK,
      solids(40, jan('14 10:00'), {
        ...typed,
        details: { food: '<img src=x>Zzfood', liking: null, reaction: 'none', amount: { value: 1, unit: 'scale' }, mixedWith: null },
      }),
      bottle(41, jan('14 11:00'), typed),
    ]);
    expect(JSON.stringify(v)).not.toMatch(/Zz|<img/);
  });
});

describe('S-02.9 days without a feed start or without a pair', () => {
  test('S-02.9 minutes carried into a day with no feed of its own are a hollow bar, not in the average', () => {
    const v = vm([...WEEK, nursing(50, jan('11 23:50'), jan('12 00:10'))]);
    const n = v.nursing.columns[3]!;
    expect([n.state, n.parts, isHollow(n.state)]).toEqual(['none', [h(0, 10)], true]);
    expect(n.text).toBe('10 min: left 10 min, right 0 min, not in the average');
    expect(cells(v.nursing)[3]).toEqual(['10 min', '10 min', '0 min']);
    expect(v.nursing.table.rows[3]![0]).toMatch(/\nnot in the average$/);
    expect(v.nursing.average!.text).toContain('3 full days');
    expect(texts(v.perDay)[3]).toBe('nothing logged'); // no feed started on it
  });

  test('S-02.8 a logged day without a pair says "no time between feeds to show", with no bar and no zero', () => {
    const { between } = vm(WEEK);
    expect(texts(between)[4]).toBe('no time between feeds to show, partly logged');
    expect(cells(between)[4]).toEqual(['no time between feeds to show']);
    expect(between.columns[4]!.parts).toBeNull();
  });
});

describe('S-02.9 every mark drawn on the tab is explained', () => {
  test('S-02.9 a dashed day of the time between feeds has its own key, which says what the box means', () => {
    const v = vm(WEEK);
    expect(legendItems(v.between, v.perDay)).toEqual([{ look: 'gap', text: 'no time between feeds to show' }]);
    // No dashed day, no key: feeds on the eve and on every day of the range.
    const threes = [10, 11].flatMap((d, i) => ['07:00', '13:00', '19:00'].map((t, j) => oz(10 + i * 3 + j, jan(`${d} ${t}`), 4)));
    const full = vm([oz(1, jan('09 19:00'), 4), ...threes], { from: '2027-01-10', to: '2027-01-11' });
    expect(legendItems(full.between, full.perDay)).toEqual([]);
  });

  test('S-02.9 a hollow bar that the first card does not have gets a key on its own card', () => {
    // The 10th to the 14th are full days, a nursing feed runs over midnight into today, and nothing has started today.
    const days = [10, 11, 12, 13, 14].flatMap((d, i) =>
      ['07:00', '13:00', '19:00'].map((t, j) => oz(100 + i * 3 + j, jan(`${d} ${t}`), 4)),
    );
    const v = vm([oz(1, jan('09 19:00'), 4), ...days, nursing(2, jan('14 23:40'), jan('15 00:20'))], { from: '2027-01-10' });
    expect(legendItems(v.perDay).map((i) => i.look)).toEqual(['gap']);
    expect(legendItems(v.nursing, v.perDay)).toEqual([{ look: 'hollow', text: 'not in the average' }]);
    expect(legendItems(v.bottle, v.perDay)).toEqual([]); // nothing the first card does not say
  });

  test('S-02.9 a day with only nursing carried over midnight is named among those not in the average', () => {
    const { nursing: n, perDay, between } = vm([...WEEK, nursing(50, jan('11 23:50'), jan('12 00:10'))]);
    expect(n.notes).toContain('Not in the average: today, the first day, 1 partly logged day, nursing carried over into Tue, Jan 12.');
    for (const c of [perDay, between]) expect(all(c.notes)).not.toMatch(/carried/);
    expect(all(vm(WEEK).nursing.notes)).not.toMatch(/carried/);
  });

  test('S-02.9 two carried-over days are both named', () => {
    const { nursing: n } = vm(
      [oz(1, jan('09 07:00'), 4), nursing(2, jan('09 23:50'), jan('10 00:10')), nursing(3, jan('11 23:50'), jan('12 00:10'))],
      { from: '2027-01-10', to: '2027-01-12' },
    );
    expect(all(n.notes)).toContain('nursing carried over into Sun, Jan 10 and Tue, Jan 12.');
  });
});

describe('S-02.9 the days that "at least" leaves out', () => {
  const noAmount = (n: number, at: number) => bottle(n, at, { details: { method: 'bottle', milk: 'formula' } });

  test('S-02.9 every full day left out by "at least": no average, and not "No full day yet"', () => {
    const { bottle: b, nursing: n } = vm(
      [...WEEK, noAmount(60, jan('10 09:00')), noAmount(61, jan('11 09:00')), noAmount(62, jan('14 09:00')),
        nursing(63, jan('10 09:30'), jan('10 09:30')), nursing(64, jan('11 09:30'), jan('11 09:30')), nursing(65, jan('14 09:30'), jan('14 09:30'))],
    );
    for (const c of [b, n]) {
      expect(c.average).toBeNull();
      expect(c.notes).not.toContain('No full day yet');
      expect(all(c.notes)).toMatch(/Not in this average, .*Jan 10; .*Jan 11; .*Jan 14\./);
    }
  });

  test('S-02.9 only full days are named: not the first day, a partly logged day or today', () => {
    const { bottle: b, nursing: n } = vm(
      [...WEEK, noAmount(70, jan('09 20:00')), noAmount(71, jan('13 10:00')), noAmount(72, jan('15 08:00')),
        nursing(73, jan('09 21:00'), jan('09 21:00')), nursing(74, jan('13 11:00'), jan('13 11:00')), nursing(75, jan('15 09:00'), jan('15 09:00'))],
    );
    for (const c of [b, n]) {
      expect(all(c.notes)).not.toMatch(/Not in this average/);
      expect(c.average!.text).toContain('3 full days');
    }
  });
});

describe('S-02.10 one rounding', () => {
  test.each([
    [31, '1.0'],
    [34, '1.1'],
    [96, '3.2'],
    [99, '3.3'],
    [102, '3.4'],
  ])('S-02.10 F-13 one bottle of %i ml reads %s oz', (amount, shown) => {
    const { bottle: b } = vm([ml(1, jan('10 07:00'), amount)]);
    expect(b.columns[1]!.text).toBe(`${shown} oz, first day`);
    expect(cells(b)[1]).toEqual([`${shown} oz`]);
  });
});

// #315: design stats-and-charts.md 6.1 (the line of each card) and 6.2 (the fold).
describe('S-20.2 the text of each card for the chosen day', () => {
  test('S-20.2 a full, a partly logged, an empty day and today on each card', () => {
    const v = vm(WEEK);
    const of = (c: BarsVm) => [1, 3, 4, 6].map((i) => c.columns[i]!.text);
    expect(of(v.perDay)).toEqual(['3 feeds: 1 breast, 2 bottle, 0 solids', 'nothing logged', '1 feed: 0 breast, 1 bottle, 0 solids, partly logged', '1 feed: 0 breast, 1 bottle, 0 solids, so far']);
    expect(of(v.bottle)).toEqual(['7.0 oz', 'nothing logged', '2.0 oz, partly logged', '3.0 oz, so far']);
    expect(of(v.nursing)).toEqual(['30 min: left 20 min, right 10 min', 'nothing logged', '0 min: left 0 min, right 0 min, partly logged', '0 min: left 0 min, right 0 min, so far']);
    expect(of(v.between)).toEqual(['8 h 0 min', 'nothing logged', 'no time between feeds to show, partly logged', '12 h 0 min, so far']);
  });

  test('S-20.2 today with nothing logged says so on every card', () => {
    const v = vm(WEEK.slice(0, -1));
    for (const c of charts(v)) expect(c.columns[6]!.text).toBe('nothing logged yet');
  });

  test('S-20.2 no bottle that day, and a bottle without an amount', () => {
    const none = bottle(20, jan('10 13:00'), { details: { method: 'bottle', milk: 'formula' } as never });
    const v = vm([...WEEK, none]);
    expect(v.bottle.columns[1]!.text).toBe('at least 7.0 oz, 1 bottle without an amount');
    const without = vm([nursing(1, jan('09 12:00'), jan('09 12:10')), nursing(2, jan('10 07:00'), jan('10 07:10'))]);
    expect(without.bottle.columns[1]!.text).toContain('0.0 oz');
  });

  test('S-20.2 a feed without a length, and nursing carried over midnight', () => {
    const zero = nursing(21, jan('10 08:00'), jan('10 08:00'));
    expect(vm([...WEEK, zero]).nursing.columns[1]!.text).toBe('at least 30 min: left 20 min, right 10 min, 1 feed without a length');
    // Begun at 11:50 PM on the 11th; nothing starts on the 12th.
    const late = nursing(22, jan('11 23:50'), jan('12 00:05'));
    expect(vm([...WEEK, late]).nursing.columns[3]!.text).toBe('5 min: left 5 min, right 0 min, not in the average');
  });
});

describe('S-02.12 F-13 one rounding of the bottle volume', () => {
  // 1 + 1.15 + 3.3 = 5.45 oz, which doubles add up to 5.449999999999999: without the 1e-9 in volume() it reads 5.4.
  const DAY = [oz(1, jan('09 19:00'), 4), oz(2, jan('10 07:00'), 1), oz(3, jan('10 13:00'), 1.15), oz(4, jan('10 19:00'), 3.3)];

  test('S-02.12 F-13 a sum that lands just below a half tenth is rounded up', () => {
    expect((1 + 1.15 + 3.3) * 10).toBeLessThan(54.5); // the fixture does what it says
    const { bottle: chart } = vm(DAY);
    expect(chart.columns[1]!.text).toBe('5.5 oz');
    expect(chart.table.rows[1]![1]).toBe('5.5 oz');
    expect(chart.average!.text).toBe('Average 5.5 oz · 1 full day');
  });
});

const FIRST = "Averages use full days only, so that missing entries don't change them. Today, the first day and days with nothing logged are never full.";

describe('S-19.1 "What is a full day?" on the Feeds tab', () => {
  test('S-19.1 the first card has the three paragraphs, with or without entries; the later cards none', () => {
    for (const entries of [WEEK, []]) {
      const v = vm(entries);
      expect(v.perDay.fullDay).toEqual([
        FIRST,
        'A day is full when a feed starts in each of these: 6 AM to noon, noon to 6 PM, and 6 PM to midnight. Breast, bottle and solids all count. A part with less than 2 hours awake needs none.',
        'Other days are partly logged. Their bars are hollow.',
      ]);
      for (const c of [v.bottle, v.nursing, v.between]) expect(c.fullDay).toBeUndefined();
    }
  });
});

describe('S-02.19 the meal rule reaches the words, the table and the average (#323, decision 463)', () => {
  test('S-02.19 8, 11 (two foods), 2 PM and 8 PM: the bar, the line, the table and the average all say 4 h', () => {
    const v = vm([oz(1, jan('10 09:00'), 4), oz(2, jan('12 08:00'), 4), solids(3, jan('12 11:00')), solids(4, jan('12 11:00')), oz(5, jan('12 14:00'), 4), oz(6, jan('12 20:00'), 4)], {
      from: day(12),
      to: day(12),
    });
    expect(parts(v.between)).toEqual([[h(4)]]);
    expect(texts(v.between)).toEqual(['4 h 0 min']);
    expect(cells(v.between)[0]![0]).toBe('4 h 0 min');
    expect(v.between.average?.text).toBe('Average 4 h 0 min · 1 full day');
    expect(texts(v.perDay)).toEqual(['5 feeds: 0 breast, 3 bottle, 2 solids']);
  });
});

describe('S-19.5 the full days beside the time between feeds are those with a pair (#328)', () => {
  const NONE = 'No time between feeds to show';
  // One feed at 7 AM on Jan 10 and 11, and asleep from 11 AM on Jan 11: that day is full with one feed.
  const TWO = [oz(1, jan('10 07:00'), 4), oz(2, jan('11 07:00'), 4), sleep(3, jan('11 11:00'), jan('11 23:59'))];
  const ORDINARY = oz(4, jan('09 07:00'), 4);

  test('S-19.5 a full day without a pair: no "No full day yet", no full day counted, and not called partly logged', () => {
    const v = vm([ORDINARY, ...TWO], { from: day(9), to: day(11) });
    expect(v.perDay.average?.text).toBe('Average 1.0 · 1 full day');
    expect(v.between.average).toBeNull();
    expect(v.between.notes).toEqual(['Not in the average: the first day, 1 partly logged day.', NONE]);
  });

  test('S-19.5 the day before is the first day, so the full day has a pair and counts', () => {
    const v = vm(TWO, { from: day(10), to: day(11) });
    expect(v.between.average?.text).toBe('Average 24 h 0 min · 1 full day');
    expect(v.between.notes).toEqual(['Not in the average: the first day.']);
  });

  test('S-19.5 of two full days only the one with a pair is counted, and the mean is over the pairs', () => {
    // Jan 13 is full with three feeds, Jan 11 without a pair (Jan 10 is partly logged).
    const more = [oz(5, jan('13 07:00'), 4), oz(6, jan('13 13:00'), 4), oz(7, jan('13 19:00'), 4)];
    const v = vm([ORDINARY, ...TWO, ...more], { from: day(9), to: day(13) });
    expect(v.perDay.average?.text).toBe('Average 2.0 · 2 full days');
    expect(v.between.average?.text).toBe('Average 6 h 0 min · 1 full day');
  });

  test('S-19.5 with no full day at all the card keeps "No full day yet"', () => {
    const v = vm([ORDINARY, oz(1, jan('10 07:00'), 4)], { from: day(9), to: day(10) });
    expect(v.between.notes).toContain('No full day yet');
    expect(v.between.notes).not.toContain(NONE);
  });
});
