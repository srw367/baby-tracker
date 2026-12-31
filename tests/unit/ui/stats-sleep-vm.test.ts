// #288 piece 3a: the sleep view model (S-01.10; design stats-and-charts.md 3.2, 3.3, 4.2, 6; ADR 0080, 0083;
// wireframe charts/2-sleep-light.png).
//
//   sleepVm(sleepFigures(data, days), data.unreadable) = { perDay: BarsVm, longest: BarsVm }
//   parts are milliseconds, bottom up: perDay [night, nap], longest [stretch]; null is a gap.
//   notes hold the days left out, "No full day yet" and the entries left out.
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { sleepFigures } from '../../../src/domain/stats/sleep';
import type { Entry } from '../../../src/domain/types';
import { sleepVm } from '../../../src/ui/view/stats/sleep-vm';
import { HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { edt, est, night, sleep, statsData } from '../../fixtures/stats';

const vm = (entries: Entry[], from = '2027-01-09', to = '2027-01-15', now = NOW, unreadable = 0) => {
  const data = { ...statsData(entries, { now }), unreadable };
  return sleepVm(sleepFigures(data, statsDays(from, to, NY)), data.unreadable);
};
const h = (hours: number, minutes = 0) => hours * HOUR + minutes * MIN;
const jan = (wall: string) => est(`2027-01-${wall}`);

// Sat 9 (first day) to Fri 15 (today, 10 PM).        total   night  nap    longest
const WEEK: Entry[] = [
  night(1, jan('09 20:00'), jan('10 06:00')), //   9:   4h     4h     0      none ended
  sleep(2, jan('10 12:00'), jan('10 15:00')), //  10:   13h    10h    3h     10h
  night(3, jan('10 20:00'), jan('11 06:00')), //  11:   9h50   8h30   1h20   10h
  sleep(4, jan('11 13:00'), jan('11 14:20')), //  12:   nothing logged
  night(5, jan('11 21:00'), jan('11 23:30')), //  13:   1h     0      1h     1h, partly logged
  sleep(6, jan('13 10:00'), jan('13 11:00')), //  14:   11h    9h     2h     6h
  night(7, jan('14 00:00'), jan('14 06:00')), //  15:   6h     6h     0      6h, today
  sleep(8, jan('14 12:00'), jan('14 14:00')),
  night(9, jan('14 19:00'), jan('14 22:00')),
  night(10, jan('15 00:30'), jan('15 06:30')),
];
// Full days: 10, 11, 14. Totals 780 + 590 + 660 = 2030 min / 3 = 676.7 -> 11 h 17 min.
// Stretches 10h + 10h + 6h = 26h / 3 -> 8 h 40 min.

/** Nights of 6 h and 3 h on every day from the 9th to the 15th: 9 h a day; 10 to 14 are full. */
const EVEN: Entry[] = [9, 10, 11, 12, 13, 14, 15].flatMap((d, i) => {
  const day = String(d).padStart(2, '0');
  return [night(20 + 2 * i, jan(`${day} 00:00`), jan(`${day} 06:00`)), night(21 + 2 * i, jan(`${day} 18:00`), jan(`${day} 21:00`))];
});

const all = (notes: string[]) => notes.join('\n');

describe('S-01.10 columns', () => {
  test('S-01.10 two charts of time with one column per day, in order, with its state', () => {
    const { perDay, longest } = vm(WEEK);
    expect([perDay.title, perDay.unit, longest.title, longest.unit]).toEqual(['Sleep per day', 'time', 'Longest stretch', 'time']);
    const days = [9, 10, 11, 12, 13, 14, 15].map((d) => `2027-01-${String(d).padStart(2, '0')}`);
    for (const chart of [perDay, longest]) {
      expect(chart.columns.map((c) => c.day)).toEqual(days);
      expect(chart.columns.map((c) => c.state)).toEqual(['first', 'counted', 'counted', 'none', 'partial', 'counted', 'today']);
    }
  });

  test('S-01.10 sleep per day is night then nap; a day without data is null and a real zero is 0', () => {
    expect(vm(WEEK).perDay.columns.map((c) => c.parts)).toEqual([
      [h(4), 0],
      [h(10), h(3)],
      [h(8, 30), h(1, 20)],
      null,
      [0, h(1)],
      [h(9), h(2)],
      [h(6), 0],
    ]);
  });

  test('S-01.10 longest stretch is one part; a day on which no sleep ended is a gap, not 0', () => {
    expect(vm(WEEK).longest.columns.map((c) => c.parts)).toEqual([null, [h(10)], [h(10)], null, [h(1)], [h(6)], [h(6)]]);
  });

  test('S-01.10 an empty log: every column is a gap, today too, and there is no average', () => {
    const { perDay, longest } = vm([]);
    for (const chart of [perDay, longest]) {
      expect(chart.columns).toHaveLength(7);
      expect(chart.columns.map((c) => c.parts)).toEqual([null, null, null, null, null, null, null]);
      expect(chart.average).toBeNull();
      expect(all(chart.notes)).toContain('No full day yet');
    }
  });

  test('S-01.10 thirty days give thirty columns and thirty rows', () => {
    const { perDay, longest } = vm(WEEK, '2026-12-17', '2027-01-15');
    for (const chart of [perDay, longest]) {
      expect(chart.columns).toHaveLength(30);
      expect(chart.table.rows).toHaveLength(30);
    }
    expect(perDay.columns.slice(0, 23).every((c) => c.parts === null && c.state === 'before')).toBe(true);
  });
});

describe('S-01.10 averages and notes', () => {
  test('S-01.10 the average is over the full days, shown with their number', () => {
    const { perDay, longest } = vm(EVEN);
    expect(perDay.average).toEqual({ value: h(9), text: 'Average 9 h 0 min · 5 full days' });
    expect(longest.average).toEqual({ value: h(6), text: 'Average 6 h 0 min · 5 full days' });
  });

  test('S-01.10 the fixture week: 11 h 17 min and 8 h 40 min over 3 full days', () => {
    const { perDay, longest } = vm(WEEK);
    expect(perDay.average!.value).toBeCloseTo((2030 * MIN) / 3, 3);
    expect(perDay.average!.text).toBe('Average 11 h 17 min · 3 full days');
    expect(longest.average!.text).toBe('Average 8 h 40 min · 3 full days');
  });

  test('S-01.10 one full day is "1 full day"', () => {
    expect(vm(EVEN, '2027-01-09', '2027-01-10').perDay.average!.text).toBe('Average 9 h 0 min · 1 full day');
  });

  test('S-01.10 the note names the days left out: today, the first day, the partly logged ones', () => {
    for (const chart of Object.values(vm(WEEK))) {
      const note = chart.notes.find((n) => n.startsWith('Not in the average:'));
      expect(note).toContain('today');
      expect(note).toMatch(/first/i);
      expect(note).toContain('1 partly logged day');
      expect(all(chart.notes)).not.toContain('No full day yet');
    }
  });

  test('S-01.10 no note about days when none is left out', () => {
    const { perDay } = vm(EVEN, '2027-01-10', '2027-01-14');
    expect(perDay.notes).toEqual([]);
  });

  test('S-01.10 no full day: no average, and the words say so', () => {
    for (const chart of Object.values(vm(EVEN, '2027-01-15', '2027-01-15'))) {
      expect(chart.average).toBeNull();
      expect(all(chart.notes)).toContain('No full day yet');
    }
  });

  test('S-01.10 entries that cannot be read give a line with their number', () => {
    expect(all(vm(EVEN, '2027-01-09', '2027-01-15', NOW, 2).perDay.notes)).toMatch(/2 entries can.t be read and are left out\./);
    expect(all(vm(EVEN, '2027-01-09', '2027-01-15', NOW, 1).perDay.notes)).toMatch(/1 entry can.t be read and is left out\./);
    expect(all(vm(EVEN).perDay.notes)).not.toMatch(/can.t be read/);
  });

  test('S-01.10 a sleep timer running for more than 24 hours gives its line', () => {
    const line = 'A sleep timer has run for more than 24 hours and is left out.';
    expect(all(vm([...EVEN, night(90, jan('14 20:00'), null)]).perDay.notes)).toContain(line);
    expect(all(vm([...EVEN, night(90, jan('14 22:00'), null)]).perDay.notes)).not.toContain(line); // exactly 24 h
  });
});

describe('S-01.10 words', () => {
  test('S-01.10 a day with night and nap reads as total, night and nap', () => {
    const { perDay } = vm(WEEK);
    expect(perDay.columns[1]!.text).toContain('13 h 0 min: night 10 h 0 min, nap 3 h 0 min');
    expect(perDay.columns[2]!.text).toContain('9 h 50 min: night 8 h 30 min, nap 1 h 20 min');
  });

  test('S-01.10 the total and the night are rounded and the nap is their difference', () => {
    // night 360 min 20 s, nap 60 min 20 s: total 420.67 -> 421, night 360, nap 61
    const entries = [night(1, jan('10 00:00'), jan('10 06:00') + 20_000), sleep(2, jan('10 12:00'), jan('10 13:00') + 20_000)];
    expect(vm(entries, '2027-01-10', '2027-01-10').perDay.columns[0]!.text).toContain('7 h 1 min: night 6 h 0 min, nap 1 h 1 min');
  });

  test('S-01.10 every column of both charts has words; gaps, partly logged days and today say what they are', () => {
    const { perDay, longest } = vm(WEEK);
    for (const c of [...perDay.columns, ...longest.columns]) expect(c.text.trim(), c.day).not.toBe('');
    for (const chart of [perDay, longest]) {
      expect(chart.columns[3]!.text).toContain('nothing logged');
      expect(chart.columns[4]!.text).toContain('partly logged');
      expect(chart.columns[6]!.text).toContain('so far');
    }
    expect(longest.columns[1]!.text).toContain('10 h 0 min');
  });

  test('S-01.10 the table rows are the columns, with the values in words', () => {
    const { perDay, longest } = vm(WEEK);
    for (const chart of [perDay, longest]) {
      expect(chart.table.rows).toHaveLength(chart.columns.length);
      chart.table.rows.forEach((row, i) => {
        expect(row).toHaveLength(chart.table.head.length);
        expect(row[0]).toMatch(new RegExp(`\\b${9 + i}\\b`));
      });
      expect(chart.table.rows[3]!.join(' | ')).toContain('nothing logged');
      expect(chart.table.rows[4]!.join(' | ')).toContain('partly logged');
      expect(chart.table.rows[6]!.join(' | ')).toContain('so far');
    }
    expect(perDay.table.head.join(' | ')).toMatch(/night/i);
    expect(perDay.table.head.join(' | ')).toMatch(/nap/i);
    for (const words of ['13 h 0 min', '10 h 0 min', '3 h 0 min']) expect(perDay.table.rows[1]!.join(' | ')).toContain(words);
    expect(longest.table.rows[5]!.join(' | ')).toContain('6 h 0 min');
  });

  test('S-01.10 under an hour is said in minutes', () => {
    const entries = [sleep(1, jan('10 12:00'), jan('10 12:45'))];
    const { longest } = vm(entries, '2027-01-10', '2027-01-10');
    expect(longest.columns[0]!.text).toContain('45 min');
    expect(longest.columns[0]!.text).not.toContain('0 h');
  });
});

describe('S-01.10 daylight saving nights (TZ-04)', () => {
  test('S-01.10 the night the clock goes back is 11 h, 7 h of them on the 25-hour day', () => {
    const entries = [night(1, edt('2026-10-31 20:00'), est('2026-11-01 06:00'))];
    const { perDay, longest } = vm(entries, '2026-10-31', '2026-11-01', est('2026-11-02 12:00'));
    expect(perDay.columns.map((c) => c.parts)).toEqual([[h(4), 0], [h(7), 0]]);
    expect(longest.columns[1]!.parts).toEqual([h(11)]);
    expect(longest.columns[1]!.text).toContain('11 h 0 min');
  });

  test('S-01.10 the night the clock goes forward is 9 h, 5 h of them on the 23-hour day', () => {
    const entries = [night(1, est('2027-03-13 20:00'), edt('2027-03-14 06:00'))];
    const { perDay, longest } = vm(entries, '2027-03-13', '2027-03-14', edt('2027-03-15 12:00'));
    expect(perDay.columns.map((c) => c.parts)).toEqual([[h(4), 0], [h(5), 0]]);
    expect(longest.columns[1]!.parts).toEqual([h(9)]);
    expect(longest.columns[1]!.text).toContain('9 h 0 min');
  });
});
