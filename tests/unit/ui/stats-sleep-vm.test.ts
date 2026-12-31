// #288 piece 3a: the sleep view model (S-01.10; design stats-and-charts.md 3.2, 3.3, 4.2, 6; ADR 0080, 0083;
// wireframe charts/2-sleep-light.png). #312 (ADR 0087, design whole-nights-and-nap-warning.md 3): sleep per day shows the
// night before and the naps, with its own words (S-01.43).
//
//   sleepVm(sleepFigures(data, days, homeZone), data.unreadable) = { perDay: BarsVm, longest: BarsVm }
//   parts are milliseconds, bottom up: perDay [night before, naps], longest [stretch]; null is a gap.
//   notes hold the days left out, "No full day yet" and the entries left out.
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { sleepFigures } from '../../../src/domain/stats/sleep';
import type { Entry } from '../../../src/domain/types';
import { legendItems } from '../../../src/ui/charts/frame';
import { sleepVm } from '../../../src/ui/view/stats/sleep-vm';
import { HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { bottle, diaper, dose, edt, est, night, outing, reading, sleep, solids, statsData } from '../../fixtures/stats';

const vm = (entries: Entry[], from = '2027-01-09', to = '2027-01-15', now = NOW, unreadable = 0) => {
  const data = { ...statsData(entries, { now }), unreadable };
  return sleepVm(sleepFigures(data, statsDays(from, to, NY), NY), data.unreadable);
};
const h = (hours: number, minutes = 0) => hours * HOUR + minutes * MIN;
const jan = (wall: string) => est(`2027-01-${wall}`);

// Sat 9 to Fri 15 (today, 10 PM). Each line says which bar of sleep per day gets it. The longest stretch of a day is
// the sleep that ended on it: none, 10h, 10h, no sleep ended (its bar has the night of the 11th), 1h, 6h, 6h.
const WEEK: Entry[] = [
  night(1, jan('09 20:00'), jan('10 06:00')), //   bar 10, night 600
  sleep(2, jan('10 12:00'), jan('10 15:00')), //   bar 10, nap 180
  night(3, jan('10 20:00'), jan('11 06:00')), //   bar 11, night 600
  sleep(4, jan('11 13:00'), jan('11 14:20')), //   bar 11, nap 80
  night(5, jan('11 21:00'), jan('11 23:30')), //   bar 12, night 150
  sleep(6, jan('13 10:00'), jan('13 11:00')), //   bar 13, nap 60
  night(7, jan('14 00:00'), jan('14 06:00')), //   bar 14, night 360
  sleep(8, jan('14 12:00'), jan('14 14:00')), //   bar 14, nap 120
  night(9, jan('14 19:00'), jan('14 22:00')), //   bar 15, night 180 ...
  night(10, jan('15 00:30'), jan('15 06:30')), //  bar 15, ... and 360
];
// Sleep per day: 9 is before the first bar, 10 the first, 11 counted (680 min), 12 to 14 partly logged (no sleep after
// midnight, no night, nothing in the evening of the 13th), 15 today.
// Longest stretch, as before: full days 10, 11, 14: 10h + 10h + 6h = 26h / 3 -> 8 h 40 min.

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
    }
    expect(perDay.columns.map((c) => c.state)).toEqual(['before', 'first', 'counted', 'partial', 'partial', 'partial', 'today']);
    expect(longest.columns.map((c) => c.state)).toEqual(['first', 'counted', 'counted', 'none', 'partial', 'counted', 'today']);
  });

  test('S-01.10 sleep per day is the night before, then the naps; a day without data is null and a real zero is 0', () => {
    expect(vm(WEEK).perDay.columns.map((c) => c.parts)).toEqual([
      null,
      [h(10), h(3)],
      [h(10), h(1, 20)],
      [h(2, 30), 0],
      [0, h(1)],
      [h(6), h(2)],
      [h(9), 0],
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

  test('S-01.10 the fixture week: 11 h 20 min over 1 full day, and a longest stretch of 8 h 40 min over 3', () => {
    const { perDay, longest } = vm(WEEK);
    expect(perDay.average!.value).toBe(680 * MIN);
    expect(perDay.average!.text).toBe('Average 11 h 20 min · 1 full day');
    expect(longest.average!.text).toBe('Average 8 h 40 min · 3 full days');
  });

  test('S-01.10 one full day is "1 full day"', () => {
    expect(vm(EVEN, '2027-01-09', '2027-01-10').perDay.average!.text).toBe('Average 9 h 0 min · 1 full day');
  });

  test('S-01.10 the note names the days left out: today, the first day, the partly logged ones', () => {
    expect(all(vm(WEEK).perDay.notes)).toContain('Not in the average: today, the first day, 3 partly logged days.');
    expect(all(vm(WEEK).longest.notes)).toContain('Not in the average: today, the first day, 1 partly logged day.');
    for (const chart of Object.values(vm(WEEK))) {
      const note = chart.notes.find((n) => n.startsWith('Not in the average:'));
      expect(note).toContain('today');
      expect(note).toMatch(/first/i);
      expect(note).toMatch(/\d partly logged days?/);
      expect(all(chart.notes)).not.toContain('No full day yet');
    }
  });

  test('S-01.10 no note about days when none is left out', () => {
    // At noon, so that no night has started for tomorrow: that note is S-01.43.
    const { perDay } = vm(EVEN, '2027-01-10', '2027-01-14', jan('15 12:00'));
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
  test('S-01.10 a day with night and nap reads as total, night before and naps', () => {
    const { perDay } = vm(WEEK);
    expect(perDay.columns[1]!.text).toContain('13 h 0 min: night before 10 h 0 min, naps 3 h 0 min');
    expect(perDay.columns[2]!.text).toContain('11 h 20 min: night before 10 h 0 min, naps 1 h 20 min');
  });

  test('S-01.10 every column of both charts has words; gaps, partly logged days and today say what they are', () => {
    const { perDay, longest } = vm(WEEK);
    for (const c of [...perDay.columns, ...longest.columns]) expect(c.text.trim(), c.day).not.toBe('');
    for (const chart of [perDay, longest]) {
      expect(chart.columns[4]!.text).toContain('partly logged');
      expect(chart.columns[6]!.text).toContain('so far');
    }
    expect(perDay.columns[0]!.text).toContain('no sleep counted');
    expect(longest.columns[3]!.text).toBe('no sleep ended');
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
      expect(chart.table.rows[4]!.join(' | ')).toContain('partly logged');
      expect(chart.table.rows[6]!.join(' | ')).toContain('so far');
    }
    expect(perDay.table.rows[0]!.join(' | ')).toContain('no sleep counted');
    expect(longest.table.rows[3]!.slice(1)).toEqual(['no sleep ended']);
    expect(perDay.table.rows[1]!.slice(1)).toEqual(['13 h 0 min', '10 h 0 min', '3 h 0 min']);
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
  test('S-01.10 the night the clock goes back is 11 h, all in the bar of the 25-hour day', () => {
    const entries = [night(1, edt('2026-10-31 20:00'), est('2026-11-01 06:00'))];
    const { perDay, longest } = vm(entries, '2026-10-31', '2026-11-01', est('2026-11-02 12:00'));
    expect(perDay.columns.map((c) => c.parts)).toEqual([null, [h(11), 0]]);
    expect(longest.columns[1]!.parts).toEqual([h(11)]);
    expect(longest.columns[1]!.text).toContain('11 h 0 min');
  });

  test('S-01.10 the night the clock goes forward is 9 h, all in the bar of the 23-hour day', () => {
    const entries = [night(1, est('2027-03-13 20:00'), edt('2027-03-14 06:00'))];
    const { perDay, longest } = vm(entries, '2027-03-13', '2027-03-14', edt('2027-03-15 12:00'));
    expect(perDay.columns.map((c) => c.parts)).toEqual([null, [h(9), 0]]);
    expect(longest.columns[1]!.parts).toEqual([h(9)]);
    expect(longest.columns[1]!.text).toContain('9 h 0 min');
  });
});

describe('S-01.43 S-20 the words of sleep per day', () => {
  const TONIGHT = "Night sleep that started after noon today counts for tomorrow.";
  const older = night(90, jan('05 20:00'), jan('06 06:00'));
  const evening = diaper(91, jan('12 19:00'));
  /** Night 10 h before the 12th and a nap of 2 h 45 min on it. */
  const FULL = [older, night(1, jan('11 20:00'), jan('12 06:00')), sleep(2, jan('12 10:00'), jan('12 12:45')), evening];
  /** Today, the 15th at noon: a night of 10 h and a nap of 1 h 30 min. */
  const TODAY = [older, night(1, jan('14 20:00'), jan('15 06:00')), sleep(2, jan('15 09:00'), jan('15 10:30'))];
  const NAP_ONLY = [older, sleep(2, jan('12 10:00'), jan('12 12:00'))];
  const one = (entries: Entry[], day = '12', now = NOW) => vm(entries, `2027-01-${day}`, `2027-01-${day}`, now).perDay;

  test('S-01.43 the title, the line under the average, the key and the head of the table', () => {
    const perDay = one(FULL);
    expect(perDay.title).toBe('Sleep per day');
    expect(perDay.about).toBe("Each bar is the night that ended that morning plus that day's naps.");
    expect(perDay.series).toEqual(['night before', 'naps']);
    expect(legendItems(perDay).map((i) => i.text)).toEqual(['night before', 'naps']);
    expect(perDay.table.head).toEqual(['Day', 'Total', 'Night before', 'Naps']);
  });

  test('S-01.43 a chosen day and its row', () => {
    const perDay = one(FULL);
    expect(perDay.columns[0]!.text).toBe('12 h 45 min: night before 10 h 0 min, naps 2 h 45 min');
    expect(perDay.table.rows[0]!.slice(1)).toEqual(['12 h 45 min', '10 h 0 min', '2 h 45 min']);
    expect(perDay.average).toEqual({ value: h(12, 45), text: 'Average 12 h 45 min · 1 full day' });
  });

  test('S-01.43 today ends with "so far"', () => {
    const perDay = one(TODAY, '15', jan('15 12:00'));
    expect(perDay.columns[0]!.text).toBe('11 h 30 min: night before 10 h 0 min, naps 1 h 30 min, so far');
    expect(perDay.table.rows[0]!.slice(1)).toEqual(['11 h 30 min', '10 h 0 min', '1 h 30 min']);
  });

  test('S-01.43 a day without a night says so, in words and in the table', () => {
    const perDay = one(NAP_ONLY);
    expect(perDay.columns[0]!.text).toBe('2 h 0 min: no night logged, naps 2 h 0 min, partly logged');
    expect(perDay.table.rows[0]!.slice(1)).toEqual(['2 h 0 min', 'none logged', '2 h 0 min']);
    expect(perDay.columns[0]!.parts).toEqual([0, h(2)]);
    const today = one([older, sleep(2, jan('15 09:00'), jan('15 10:30'))], '15', jan('15 12:00'));
    expect(today.columns[0]!.text).toBe('1 h 30 min: no night logged, naps 1 h 30 min, so far');
  });

  test('S-01.43 a night without naps says 0 min of naps, and today with nothing is not a 0', () => {
    const night12 = one([older, night(1, jan('11 20:00'), jan('12 06:00')), evening]);
    expect(night12.columns[0]!.text).toBe('10 h 0 min: night before 10 h 0 min, naps 0 min');
    expect(night12.table.rows[0]!.slice(1)).toEqual(['10 h 0 min', '10 h 0 min', '0 min']);
    const empty = one([older], '15', jan('15 12:00'));
    expect(empty.columns[0]!.parts).toBeNull();
    expect(empty.columns[0]!.text).toContain('no sleep counted yet');
  });

  test('S-01.43 a day with sleep logged but none in its bar says "no sleep counted", everywhere in this chart only', () => {
    // The only sleep of the 12th is its bedtime, which is in the bar of the 13th.
    const { perDay, longest } = vm([older, night(1, jan('12 20:00'), jan('13 06:00'))], '2027-01-12', '2027-01-12');
    expect(perDay.columns[0]!.text).toBe('no sleep counted');
    expect(perDay.table.rows[0]!.slice(1)).toEqual(['no sleep counted', 'no sleep counted', 'no sleep counted']);
    expect(legendItems(perDay).map((i) => i.text)).toEqual(['no sleep counted']);
    expect(longest.columns[0]!.text).toBe('no sleep ended, partly logged');
    // A day with nothing at all: this chart says its own words, the longest stretch keeps "nothing logged".
    const empty = vm([older], '2027-01-08', '2027-01-08');
    expect(empty.perDay.columns[0]!.text).toBe('no sleep counted');
    expect(empty.longest.columns[0]!.text).toBe('nothing logged');
    expect(empty.longest.table.rows[0]![1]).toBe('nothing logged');
    expect(legendItems(empty.longest).map((i) => i.text)).toEqual(['nothing logged, or no sleep ended']);
  });

  test('S-01.43 today with nothing in its bar says "no sleep counted yet"', () => {
    const { perDay, longest } = vm([older], '2027-01-15', '2027-01-15', jan('15 12:00'));
    expect(perDay.columns[0]!.text).toBe('no sleep counted yet');
    expect(perDay.table.rows[0]!.slice(1)).toEqual(['no sleep counted yet', 'no sleep counted yet', 'no sleep counted yet']);
    expect(longest.columns[0]!.text).toBe('nothing logged yet');
  });

  test('S-01.43 a night of under a minute is a night: the words go by the exact time, not the rounded one', () => {
    const perDay = one([older, night(1, jan('11 20:00'), jan('11 20:00') + 30_000), sleep(2, jan('12 10:00'), jan('12 12:00')), evening]);
    expect(perDay.columns[0]!.parts).toEqual([30_000, h(2)]);
    expect(perDay.columns[0]!.text).toContain('2 h 0 min: night before 0 min, naps 2 h 0 min');
    expect(perDay.columns[0]!.text).not.toContain('no night logged');
    expect(perDay.table.rows[0]!.slice(1)).toEqual(['2 h 0 min', '0 min', '2 h 0 min']);
  });

  test('S-01.43 night and naps are rounded down, as on Home, and add up to the total; the average keeps the exact times', () => {
    const s = 1000;
    const got = vm(
      [
        older,
        night(1, jan('11 20:00'), jan('12 06:00') + 40 * s),
        sleep(2, jan('12 10:00'), jan('12 11:00') + 40 * s),
        night(3, jan('12 20:00'), jan('13 06:00') + 40 * s),
        sleep(4, jan('13 10:00'), jan('13 11:00') + 40 * s),
        diaper(5, jan('13 19:00')),
      ],
      '2027-01-12',
      '2027-01-13',
    ).perDay;
    // Each day: 600 min 40 s of night and 60 min 40 s of naps, 661 min 20 s in all.
    for (const column of got.columns) expect(column.text).toBe('11 h 0 min: night before 10 h 0 min, naps 1 h 0 min');
    for (const row of got.table.rows) expect(row.slice(1)).toEqual(['11 h 0 min', '10 h 0 min', '1 h 0 min']);
    expect(got.average!.text).toBe('Average 11 h 1 min · 2 full days');
    expect(got.columns[0]!.parts).toEqual([h(10) + 40 * s, h(1) + 40 * s]);
  });

  test.each([
    ['running since 7 PM', night(1, jan('15 19:00'), null)],
    ['from noon sharp', night(1, jan('15 12:00'), jan('15 13:00'))],
  ])('S-01.43 while a night sleep from noon today on exists, a note says it counts for tomorrow: %s', (_label, entry) => {
    const got = vm([...TODAY, entry]);
    expect(got.perDay.notes).toContain(TONIGHT);
    expect(got.longest.notes).not.toContain(TONIGHT);
  });

  test.each([
    ['only last night', night(1, jan('14 20:00'), jan('15 06:00'))],
    ['a night from 11:59 AM', night(1, jan('15 11:59'), jan('15 13:00'))],
    ['a nap this evening', sleep(1, jan('15 19:00'), jan('15 20:00'))],
  ])('S-01.43 no such note with %s', (_label, entry) => {
    const { perDay } = vm([older, entry]);
    expect(perDay.about).toBeDefined();
    expect(perDay.notes).not.toContain(TONIGHT);
  });
});

// #315: design stats-and-charts.md 6.2, the words as the PO approved them.
describe('S-19.1 "What is a full day?" on the Sleep tab', () => {
  const FULL_DAY = [
    "Averages use full days only, so that missing entries don't change them. Today, the first day and days with nothing logged are never full.",
    'Sleep per day: a day is full when its night is logged, with sleep between 4 PM and midnight the evening before and between midnight and 6 AM, and something is logged after 4 PM on the day itself. A nap that runs past midnight makes the day partly logged, because it may be a night.',
    'Longest stretch: a day is full with sleep between midnight and 6 AM and between 4 PM and midnight.',
    'Other days are partly logged. Their bars are hollow.',
  ];

  test('S-19.1 the first card has the four paragraphs, with an empty log too; Longest stretch has none', () => {
    const data = { ...statsData([], { now: Date.parse('2027-01-15T22:00:00-05:00') }), unreadable: 0 };
    const zone = 'America/New_York';
    const made = sleepVm(sleepFigures(data, statsDays('2027-01-09', '2027-01-15', zone), zone), 0);
    expect(made.perDay.fullDay).toEqual(FULL_DAY);
    expect(made.longest.fullDay).toBeUndefined();
  });
});

// #323, decision 464: "nothing logged" only if no entry starts on the day and sleep per day has no sleep for it.
describe('S-01.47 longest stretch: "no sleep ended" or "nothing logged"', () => {
  const later = sleep(40, jan('14 12:00'), jan('14 13:00')); // the only sleep: the days before it are before the sleep log
  const onDay = (entries: Entry[], d: string, now = NOW) => {
    const { longest } = vm(entries, `2027-${d}`, `2027-${d}`, now);
    return { text: longest.columns[0]!.text, cell: longest.table.rows[0]![1] };
  };
  const NONE = { text: 'no sleep ended', cell: 'no sleep ended' };
  const NOTHING = { text: 'nothing logged', cell: 'nothing logged' };

  test.each([
    ['a diaper', diaper(41, jan('12 09:00'))],
    ['a bottle', bottle(41, jan('12 09:00'))],
    ['solids', solids(41, jan('12 09:00'))],
    ['an outing', outing(41, jan('12 09:00'))],
    ['a medicine dose', dose(41, jan('12 09:00'))],
    ['a temperature', reading(41, jan('12 09:00'))],
  ])('S-01.47 a day with only %s and no sleep ended, after the first sleep', (_what, entry) => {
    const first = sleep(39, jan('10 12:00'), jan('10 13:00'));
    expect(onDay([first, entry, later], '01-12')).toEqual(NONE);
    expect(onDay([first, entry, later], '01-11')).toEqual(NOTHING);
  });

  test('S-01.47 the same before the first sleep of the log', () => {
    expect(onDay([diaper(41, jan('12 09:00')), later], '01-12')).toEqual(NONE);
    expect(onDay([diaper(41, jan('12 09:00')), later], '01-11')).toEqual(NOTHING);
  });

  test('S-01.47 an empty log says "nothing logged"', () => {
    expect(onDay([], '01-12')).toEqual(NOTHING);
  });

  test('S-01.48 D-11 midnight: 00:00 is the new day, the millisecond before is the old one', () => {
    const at = jan('12 00:00');
    expect(onDay([diaper(41, at), later], '01-12')).toEqual(NONE);
    expect(onDay([diaper(41, at), later], '01-11')).toEqual(NOTHING);
    expect(onDay([diaper(41, at - 1), later], '01-11')).toEqual(NONE);
    expect(onDay([diaper(41, at - 1), later], '01-12')).toEqual(NOTHING);
  });

  test('S-01.48 D-10 D-11 a diaper logged at 10 PM in Los Angeles counts on the next day of the home zone', () => {
    const entry = diaper(41, Date.parse('2027-01-11T22:00:00-08:00'), { startZone: 'America/Los_Angeles' });
    expect(onDay([entry, later], '01-12')).toEqual(NONE);
    expect(onDay([entry, later], '01-11')).toEqual(NOTHING);
  });

  test('S-01.48 the 23 hour day of 14 March 2027: 12:30 AM on the 15th is not on the 14th', () => {
    const now = edt('2027-03-20 12:00');
    const entry = diaper(41, edt('2027-03-15 00:30'));
    expect(onDay([entry], '03-15', now)).toEqual(NONE);
    expect(onDay([entry], '03-14', now)).toEqual(NOTHING);
  });

  test('S-01.49 D-05 a deleted entry is not something logged', () => {
    expect(onDay([diaper(41, jan('12 09:00'), { deleted: 1 }), later], '01-12')).toEqual(NOTHING);
  });

  test('S-01.53 a sleep timer running over 24 h is left out, and the day it started on says "no sleep ended"', () => {
    const timer = sleep(41, jan('12 09:00'), null);
    expect(onDay([timer], '01-12')).toEqual(NONE);
    expect(onDay([timer], '01-11')).toEqual(NOTHING);
    expect(onDay([sleep(41, jan('12 09:00'), null, 'nap', { deleted: 1 })], '01-12')).toEqual(NOTHING);
  });

  test('S-01.49 an entry ahead of the clock is not something logged yet', () => {
    expect(onDay([diaper(41, jan('15 23:00')), later], '01-15').text).toBe('nothing logged yet');
  });

  test('S-01.50 today with something logged and no sleep ended says "no sleep ended", not "nothing logged"', () => {
    const got = onDay([diaper(41, jan('15 09:00')), later], '01-15');
    expect(got).toEqual({ text: 'no sleep ended yet', cell: 'no sleep ended yet' });
  });

  test('S-01.52 a day with sleep in its bar and no entry of its own says "no sleep ended", not "nothing logged"', () => {
    const bedtime = night(39, jan('11 21:00'), jan('11 23:30')); // in the bar of the 12th, ended on the 11th
    const { perDay, longest } = vm([bedtime, later], '2027-01-12', '2027-01-12');
    expect(perDay.columns[0]!.text).toBe('2 h 30 min: night before 2 h 30 min, naps 0 min, first day');
    expect([longest.columns[0]!.text, longest.table.rows[0]![1]]).toEqual(['no sleep ended', 'no sleep ended']);
  });

  test('S-01.52 the same today: a bedtime of last evening is sleep the card shows', () => {
    const bedtime = night(39, jan('14 21:00'), jan('14 23:30'));
    expect(onDay([bedtime], '01-15')).toEqual({ text: 'no sleep ended yet', cell: 'no sleep ended yet' });
  });

  test('S-01.51 sleep per day keeps its own words on such a day, and the key is unchanged', () => {
    const { perDay, longest } = vm([diaper(41, jan('12 09:00')), later], '2027-01-12', '2027-01-12');
    expect(perDay.columns[0]!.text).toBe('no sleep counted');
    expect(legendItems(longest).map((i) => i.text)).toEqual(['nothing logged, or no sleep ended']);
  });
});
