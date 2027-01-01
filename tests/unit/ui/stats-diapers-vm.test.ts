// #290 piece 4b: the diapers view model (S-03.3; design stats-and-charts.md 3, 4.4, 5, 6; wireframe
// charts/5-diapers-light.png).
//
//   diapersVm(diaperFigures(data, days), data.unreadable) = { total: BarsVm, wet: BarsVm, dirty: BarsVm }
//   One part per column, a count; null is a gap. Each chart says its own count (#315): "7 diapers", "6 wet", "3 dirty".
//   "total" is the first card (#329).
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { diaperFigures } from '../../../src/domain/stats/diapers';
import type { Entry } from '../../../src/domain/types';
import type { BarsVm } from '../../../src/ui/charts/bars';
import { diapersVm } from '../../../src/ui/view/stats/diapers-vm';
import { NOW, NY } from '../../fixtures/builders';
import { diaper, edt, est, statsData } from '../../fixtures/stats';

const vm = (entries: Entry[], from = '2027-01-09', to = '2027-01-15', now = NOW, unreadable = 0): { total: BarsVm; wet: BarsVm; dirty: BarsVm } => {
  const data = { ...statsData(entries, { now }), unreadable };
  return diapersVm(diaperFigures(data, statsDays(from, to, NY)), data.unreadable);
};
const jan = (wall: string) => est(`2027-01-${wall}`);
const day = (d: number) => `2027-01-${String(d).padStart(2, '0')}`;
const made = (n: number, at: number, type: 'wet' | 'dirty' | 'both', over: Record<string, unknown> = {}) =>
  diaper(n, at, { details: { type }, ...over });

// Sat 9 (first day) to Fri 15 (today).      wet dirty
//   9  first     wet 19:00                   1    0
//   10 counted   wet 07, both 13, wet 19     3    1
//   11 counted   wet 07, 13, 19, 22          4    0   a real zero
//   12 nothing
//   13 partial   dirty 09                    0    1
//   14 counted   both 08, both 14, dirty 20  2    3
//   15 today     wet 07                      1    0
// Averages over 10, 11, 14: wet 9 / 3 = 3.0, dirty 4 / 3 = 1.3.
const WEEK: Entry[] = [
  made(1, jan('09 19:00'), 'wet'),
  made(2, jan('10 07:00'), 'wet'),
  made(3, jan('10 13:00'), 'both'),
  made(4, jan('10 19:00'), 'wet'),
  made(5, jan('11 07:00'), 'wet'),
  made(6, jan('11 13:00'), 'wet'),
  made(7, jan('11 19:00'), 'wet'),
  made(8, jan('11 22:00'), 'wet'),
  made(9, jan('13 09:00'), 'dirty'),
  made(10, jan('14 08:00'), 'both'),
  made(11, jan('14 14:00'), 'both'),
  made(12, jan('14 20:00'), 'dirty'),
  made(13, jan('15 07:00'), 'wet'),
];

const parts = (c: BarsVm) => c.columns.map((x) => x.parts);
const cells = (c: BarsVm) => c.table.rows.map((r) => r.slice(1));
const all = (notes: string[]) => notes.join('\n');

describe('S-03.3 diapers', () => {
  test('S-03.3 two charts of counts with one column per day, in order, with its state', () => {
    const { wet, dirty } = vm(WEEK);
    expect([wet.title, wet.unit, dirty.title, dirty.unit]).toEqual(['Wet per day', 'count', 'Dirty per day', 'count']);
    for (const c of [wet, dirty]) {
      expect(c.columns.map((x) => x.day)).toEqual([9, 10, 11, 12, 13, 14, 15].map(day));
      expect(c.columns.map((x) => x.state)).toEqual(['first', 'counted', 'counted', 'none', 'partial', 'counted', 'today']);
    }
  });

  test('S-03.3 a full day with wet only is a real 0 for dirty, a day with nothing logged is a gap', () => {
    const { wet, dirty } = vm(WEEK);
    expect(parts(wet)).toEqual([[1], [3], [4], null, [0], [2], [1]]);
    expect(parts(dirty)).toEqual([[0], [1], [0], null, [1], [3], [0]]);
    expect(dirty.columns[2]!.text).toMatch(/\b0\b/);
    expect(dirty.columns[2]!.text).not.toMatch(/nothing logged/);
    expect(dirty.columns[3]!.text).toBe('nothing logged');
  });

  test('S-20.2 each chart says its own count for the chosen day, and marks days that are not in the average', () => {
    const { wet, dirty } = vm(WEEK);
    expect(wet.columns.map((c) => c.text)).toEqual([
      '1 wet, first day',
      '3 wet',
      '4 wet',
      'nothing logged',
      '0 wet, partly logged',
      '2 wet',
      '1 wet, so far',
    ]);
    expect(dirty.columns.map((c) => c.text)).toEqual([
      '0 dirty, first day',
      '1 dirty',
      '0 dirty',
      'nothing logged',
      '1 dirty, partly logged',
      '3 dirty',
      '0 dirty, so far',
    ]);
  });

  test('S-03.3 each table has the values of its bars, with gaps named', () => {
    const { wet, dirty } = vm(WEEK);
    expect(wet.table.head).toEqual(['Day', 'Wet']);
    expect(dirty.table.head).toEqual(['Day', 'Dirty']);
    expect(cells(wet)).toEqual([['1'], ['3'], ['4'], ['nothing logged'], ['0'], ['2'], ['1']]);
    expect(cells(dirty)).toEqual([['0'], ['1'], ['0'], ['nothing logged'], ['1'], ['3'], ['0']]);
    for (const c of [wet, dirty]) {
      expect(c.table.rows[0]![0]).toMatch(/^Sat, Jan\s9\nfirst day$/);
      expect(c.table.rows[2]![0]).toMatch(/^Mon, Jan\s11$/);
    }
  });

  test('S-03.3 averages over the full days, and the days left out under each chart', () => {
    const { wet, dirty } = vm(WEEK);
    expect(wet.average).toEqual({ value: 3, text: 'Average 3.0 · 3 full days' });
    expect(dirty.average!.value).toBeCloseTo(4 / 3, 6);
    expect(dirty.average!.text).toBe('Average 1.3 · 3 full days');
    for (const c of [wet, dirty]) expect(c.notes).toContain('Not in the average: today, the first day, 1 partly logged day.');
  });

  test('S-03.3 an empty log: gaps, no average, "No full day yet"', () => {
    for (const c of Object.values(vm([]))) {
      expect(parts(c)).toEqual([null, null, null, null, null, null, null]);
      expect(c.average).toBeNull();
      expect(c.notes).toContain('No full day yet');
      expect(c.columns[6]!.text).toBe('nothing logged yet');
      expect(c.table.rows[0]!.slice(1)).toEqual(['nothing logged']);
    }
  });

  test('S-03.3 thirty days give thirty columns and thirty rows', () => {
    for (const c of Object.values(vm(WEEK, '2026-12-17'))) {
      expect(c.columns).toHaveLength(30);
      expect(c.table.rows).toHaveLength(30);
    }
  });

  test('S-03.3 entries that cannot be read are said once on the tab', () => {
    const { total, wet, dirty } = vm(WEEK, '2027-01-09', '2027-01-15', NOW, 2);
    expect(total.notes.filter((n) => n === "2 entries can't be read and are left out.")).toHaveLength(1);
    expect(all(wet.notes)).not.toMatch(/can.t be read/);
    expect(all(dirty.notes)).not.toMatch(/can.t be read/);
    expect(all(vm(WEEK).total.notes)).not.toMatch(/can.t be read/);
  });

  test('S-03.3 TZ-04 spring forward: a diaper before and one after the skipped hour are on the 23-hour day', () => {
    const { wet } = vm(
      [made(1, est('2027-03-13 23:59'), 'wet'), made(2, est('2027-03-14 01:59'), 'wet'), made(3, edt('2027-03-14 03:01'), 'wet')],
      '2027-03-08',
      '2027-03-14',
      edt('2027-03-14 22:00'),
    );
    expect(parts(wet).slice(5)).toEqual([[1], [2]]);
  });

  test('S-03.3 text from entries is in no title, column, note or table', () => {
    const typed = { comment: '<img src=x>Zzcomment', location: { placeId: null, name: 'Zzplace' } };
    expect(JSON.stringify(vm([...WEEK, made(30, jan('14 10:00'), 'wet', typed)]))).not.toMatch(/Zz|<img/);
  });
});

// Totals: 9th 1, 10th 3, 11th 4, 12th nothing, 13th 1, 14th 3, 15th 1. Average over 10, 11, 14: 10 / 3 = 3.3.
describe('S-03.5 "Diapers per day", the first card (#329)', () => {
  test('S-03.5 a chart of counts like the others, each diaper once', () => {
    const { total } = vm(WEEK);
    expect([total.title, total.unit]).toEqual(['Diapers per day', 'count']);
    expect(total.columns.map((x) => x.day)).toEqual([9, 10, 11, 12, 13, 14, 15].map(day));
    expect(total.columns.map((x) => x.state)).toEqual(['first', 'counted', 'counted', 'none', 'partial', 'counted', 'today']);
    expect(parts(total)).toEqual([[1], [3], [4], null, [1], [3], [1]]);
    expect(total.marks).toBe(true);
  });

  test('S-03.5 S-20.2 the line of the chosen day: "1 diaper", "3 diapers", with the mark of the day', () => {
    expect(vm(WEEK).total.columns.map((c) => c.text)).toEqual([
      '1 diaper, first day',
      '3 diapers',
      '4 diapers',
      'nothing logged',
      '1 diaper, partly logged',
      '3 diapers',
      '1 diaper, so far',
    ]);
  });

  test('S-03.5 the table is headed "Diapers" and has the values of the bars', () => {
    const { total } = vm(WEEK);
    expect(total.table.head).toEqual(['Day', 'Diapers']);
    expect(cells(total)).toEqual([['1'], ['3'], ['4'], ['nothing logged'], ['1'], ['3'], ['1']]);
    expect(total.table.rows[0]![0]).toMatch(/^Sat, Jan\s9\nfirst day$/);
  });

  test('S-03.5 the average, and the days left out', () => {
    const { total } = vm(WEEK);
    expect(total.average!.value).toBeCloseTo(10 / 3, 6);
    expect(total.average!.text).toBe('Average 3.3 · 3 full days');
    expect(total.notes).toContain('Not in the average: today, the first day, 1 partly logged day.');
  });

  test('S-03.5 an empty log: gaps, no average, "No full day yet"', () => {
    const { total } = vm([]);
    expect(parts(total)).toEqual([null, null, null, null, null, null, null]);
    expect(total.average).toBeNull();
    expect(total.notes).toContain('No full day yet');
    expect(total.columns[6]!.text).toBe('nothing logged yet');
  });
});

// #315: design stats-and-charts.md 6.2, the words as the PO approved them.
const FIRST = 'Averages use full days only, so that missing entries don\'t change them. Today, the first day and days with nothing logged are never full.';
const LAST = 'Other days are partly logged. Their bars are hollow.';

describe('S-19.1 "What is a full day?" on the Diapers tab', () => {
  test('S-19.1 the first card has the three paragraphs, with or without entries; the later cards none', () => {
    for (const entries of [WEEK, []]) {
      const { total, wet, dirty } = vm(entries);
      expect(total.fullDay).toEqual([FIRST, 'A day is full when a diaper is logged in each of these: 6 AM to noon, noon to 6 PM, and 6 PM to midnight. A part with less than 2 hours awake needs none.', LAST]);
      expect(wet.fullDay).toBeUndefined();
      expect(dirty.fullDay).toBeUndefined();
    }
  });
});
