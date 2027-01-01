// #291 piece 5b: the Overview view model (S-04.3, S-04.4, S-19, S-22, D-10, D-11; design stats-and-charts.md 4.5 and 5).
//
//   overviewVm(data, days, homeZone) = {
//     averages: { rows: { label, value, detail: string[] }[], notes: string[], fullDay: string[] },
//     pattern: { rows: { day, label, bars, feeds: { at, solids }[], now, text }[], notes: string[], table: { head, rows } },
//   }
// Pattern rows and table rows are newest first. `text` is the line of the chosen day without the day's name.
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { diaperFigures } from '../../../src/domain/stats/diapers';
import { feedFigures } from '../../../src/domain/stats/feeds';
import { sleepFigures } from '../../../src/domain/stats/sleep';
import type { Entry, IanaZone } from '../../../src/domain/types';
import { diapersVm } from '../../../src/ui/view/stats/diapers-vm';
import { feedsVm } from '../../../src/ui/view/stats/feeds-vm';
import { overviewVm } from '../../../src/ui/view/stats/overview-vm';
import { sleepVm } from '../../../src/ui/view/stats/sleep-vm';
import { NOW, NY } from '../../fixtures/builders';
import { bottle, diaper, edt, est, night, nursing, sleep, solids, statsData } from '../../fixtures/stats';

interface Opts {
  from?: string;
  to?: string;
  now?: number;
  zone?: IanaZone;
  unreadable?: number;
}
const read = (entries: Entry[], { from = '2027-01-09', to = '2027-01-15', now = NOW, zone = NY, unreadable = 0 }: Opts = {}) => ({
  data: { ...statsData(entries, { now }), unreadable },
  days: statsDays(from, to, zone),
  zone,
});
const vm = (entries: Entry[], opts: Opts = {}) => {
  const { data, days, zone } = read(entries, opts);
  return overviewVm(data, days, zone);
};
/** No-break spaces read as spaces; line breaks stay. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v).replace(/[\u00a0\u202f]/g, ' ')) as T;
const jan = (wall: string) => est(`2027-01-${wall}`);
const row = (v: ReturnType<typeof vm>, day: string) => plain(v.pattern.rows.find((r) => r.day === day)!);
const tableRow = (v: ReturnType<typeof vm>, day: string) => plain(v.pattern.table.rows[v.pattern.rows.findIndex((r) => r.day === day)]!);
const nap = (n: number, from: string, to: string) => sleep(n, jan(from), jan(to));
const nightOf = (n: number, from: string, to: string) => night(n, jan(from), jan(to));

// Sat 9 (first day of all three) to Fri 15 (today, 22:00). Hand calculation:
//
// Sleep per day (night before + naps of the day)       Feeds                        Diapers (wet, dirty)
//   9  first                                           19:00            first       wet 19                      first
//   10 10 h + 2 h = 12 h   first bar                    7 13 19 21       4           wet 07, both 13, wet 19     3 1
//   11 10 h + 1 h = 11 h   counted                     7 13 19          3           wet 07 13 19                3 0
//   12 10 h + 3 h = 13 h   counted                     7 13 19          3           both 07 13 19               3 3
//   13 10 h         10 h   counted                     19:00            partial     dirty 09                    partial
//   14 nap 1 h             partial (no night before)   7 10s 13 19      4           none                        gap
//   15 10 h                today                       07:00            today       wet 07                      today
// Sleep per day counts from its first bar (ADR 0087): (11 + 13 + 10) / 3 = 11 h 20 min. Feeds (4 + 3 + 3 + 4) / 4 = 3.5. Diapers 9 / 3 = 3.0 in total (both once), wet 9 / 3 = 3.0, dirty 4 / 3 = 1.3.
const SLEEPS = [
  nightOf(1, '09 20:00', '10 06:00'),
  nightOf(2, '10 20:00', '11 06:00'),
  nightOf(3, '11 20:00', '12 06:00'),
  nightOf(4, '12 20:00', '13 06:00'),
  nightOf(5, '14 20:00', '15 06:00'),
  nap(6, '10 12:00', '10 14:00'),
  nap(7, '11 12:00', '11 13:00'),
  nap(8, '12 12:00', '12 15:00'),
  nap(9, '14 10:00', '14 11:00'),
];
const FEED_TIMES = ['09 19:00', '10 07:00', '10 13:00', '10 19:00', '10 21:00', '11 07:00', '11 13:00', '11 19:00', '12 07:00', '12 13:00', '12 19:00', '13 19:00', '14 07:00', '14 13:00', '14 19:00', '15 07:00'];
const FEEDS = [...FEED_TIMES.map((t, i) => bottle(100 + i, jan(t))), solids(150, jan('14 10:00'))];
const diapersAt = (n: number, type: 'wet' | 'dirty' | 'both', ...times: string[]) => times.map((t, i) => diaper(n + i, jan(t), { details: { type } }));
const DIAPERS = [
  ...diapersAt(200, 'wet', '09 19:00', '10 07:00', '10 19:00', '11 07:00', '11 13:00', '11 19:00', '15 07:00'),
  ...diapersAt(220, 'both', '10 13:00', '12 07:00', '12 13:00', '12 19:00'),
  ...diapersAt(240, 'dirty', '13 09:00'),
];
const WEEK = [...SLEEPS, ...FEEDS, ...DIAPERS];

describe('S-04 S-19 the averages on the Overview', () => {
  const NOT = (partial: string) => `Not in the average: today, the first day, ${partial}.`;

  test('S-19 three rows: sleep, feeds, diapers in total with wet and dirty, each with its full days and what is left out', () => {
    expect(plain(vm(WEEK).averages.rows)).toEqual([
      { label: 'Sleep', value: '11 h 20 min a day', detail: ['3 full days', NOT('1 partly logged day')] },
      { label: 'Feeds', value: '3.5 a day', detail: ['4 full days', NOT('1 partly logged day')] },
      { label: 'Diapers', value: '3.0 a day', detail: ['Wet 3.0 · Dirty 1.3', '3 full days', NOT('1 partly logged day')] },
    ]);
  });

  test('S-19 S-01 S-02 S-03 the figures, counts and left-out lines are those of the other tabs', () => {
    const { data, days } = read(WEEK);
    const tabs = [
      sleepVm(sleepFigures(data, days, NY), 0).perDay,
      feedsVm(feedFigures(data, days, NY, 'us'), 'us', 0).perDay,
      diapersVm(diaperFigures(data, days), 0).total,
      diapersVm(diaperFigures(data, days), 0).wet,
      diapersVm(diaperFigures(data, days), 0).dirty,
    ];
    const [sl, fe, total, wet, dirty] = tabs.map((t) => /^Average (.+) · (.+)$/.exec(plain(t.average!.text))!);
    const rows = plain(vm(WEEK).averages.rows);
    expect(rows.map((r) => r.value)).toEqual([`${sl![1]} a day`, `${fe![1]} a day`, `${total![1]} a day`]);
    expect(rows[2]!.detail[0]).toBe(`Wet ${wet![1]} · Dirty ${dirty![1]}`);
    expect([rows[0]!.detail[0], rows[1]!.detail[0], rows[2]!.detail[1]]).toEqual([sl![2], fe![2], total![2]]);
    expect([rows[0]!.detail[1], rows[1]!.detail[1], rows[2]!.detail[2]]).toEqual(tabs.slice(0, 3).map((t) => t.notes.find((n) => n.startsWith('Not in the average'))));
  });

  test('S-19 one full day is "1 full day"', () => {
    const rows = plain(vm(WEEK, { from: '2027-01-09', to: '2027-01-12', now: jan('12 22:00') }).averages.rows);
    expect([rows[0]!.detail[0], rows[1]!.detail[0], rows[2]!.detail[1]]).toEqual(['1 full day', '2 full days', '2 full days']);
  });

  test('S-03 S-19 the Diapers value counts each diaper once: one that is both is once in the total and in wet and dirty', () => {
    // One more dirty on the 11th: total 3, 4, 3 = 10 / 3 = 3.3; wet 9 / 3 = 3.0; dirty 1, 1, 3 = 5 / 3 = 1.7.
    const diapers = plain(vm([...WEEK, ...diapersAt(260, 'dirty', '11 21:00')]).averages.rows[2]!);
    expect(diapers.value).toBe('3.3 a day');
    expect(diapers.detail.slice(0, 2)).toEqual(['Wet 3.0 · Dirty 1.7', '3 full days']);
  });

  test('S-19 diapers with no full day: no figure and no wet and dirty line, only what is left out', () => {
    const row = plain(vm(diapersAt(270, 'both', '09 07:00', '15 07:00')).averages.rows[2]!);
    expect(row.value).toBe('No full day yet');
    expect(row.detail).toEqual([expect.stringMatching(/^Not in the average: today, the first day/)]);
  });

  test('S-19 an empty log: every row says no full day yet', () => {
    const rows = plain(vm([]).averages.rows);
    expect(rows.map((r) => [r.label, r.value])).toEqual([['Sleep', 'No full day yet'], ['Feeds', 'No full day yet'], ['Diapers', 'No full day yet']]);
    expect(vm([]).averages.notes).toEqual([]);
  });

  test('S-22 entries that can\'t be read are said once for the card', () => {
    expect(vm(WEEK, { unreadable: 2 }).averages.notes).toEqual(["2 entries can't be read and are left out."]);
    expect(vm(WEEK).averages.notes).toEqual([]);
  });

  test('S-22 forgotten sleep and nursing timers are each said, and not drawn', () => {
    const v = vm([nap(1, '13 08:00', '13 09:00'), night(2, jan('13 12:00'), null), nursing(3, jan('13 13:00'), null)]);
    expect(v.averages.notes).toEqual([
      'A sleep timer has run for more than 24 hours and is left out.',
      'A nursing timer has run for more than 24 hours and is left out.',
    ]);
    expect(row(v, '2027-01-13').bars).toEqual([{ from: 480, to: 540 }]);
    expect(row(v, '2027-01-14').bars).toEqual([]);
  });

  test('S-19 the words about a full day: the rules of sleep per day, feeds and diapers', () => {
    const { data, days } = read(WEEK);
    const sleepWords = sleepVm(sleepFigures(data, days, NY), 0).perDay.fullDay!;
    const feedWords = feedsVm(feedFigures(data, days, NY, 'us'), 'us', 0).perDay.fullDay!;
    const diaperWords = diapersVm(diaperFigures(data, days), 0).total.fullDay!;
    expect(vm(WEEK).averages.fullDay).toEqual([sleepWords[0], sleepWords[1], feedWords[1], diaperWords[1], sleepWords.at(-1)]);
  });
});

describe('S-04 the rows of the pattern', () => {
  test('S-04.4 one row per day, newest first, with bars, feeds by the clock and now on today only', () => {
    const v = vm(WEEK);
    expect(v.pattern.rows.map((r) => r.day)).toEqual([15, 14, 13, 12, 11, 10, 9].map((d) => `2027-01-${String(d).padStart(2, '0')}`));
    expect(row(v, '2027-01-14').bars).toEqual([{ from: 600, to: 660 }, { from: 1200, to: 1440 }]);
    expect(row(v, '2027-01-14').feeds).toEqual([
      { at: 420, solids: false },
      { at: 600, solids: true },
      { at: 780, solids: false },
      { at: 1140, solids: false },
    ]);
    expect(v.pattern.rows.map((r) => r.now)).toEqual([1320, null, null, null, null, null, null]);
  });

  test('S-04.4 7 days label a row with the weekday, 30 days with weekday and day of the month', () => {
    expect(vm(WEEK).pattern.rows.map((r) => r.label)).toEqual(['Fri', 'Thu', 'Wed', 'Tue', 'Mon', 'Sun', 'Sat']);
    const month = vm(WEEK, { from: '2026-12-17' });
    expect(month.pattern.rows).toHaveLength(30);
    expect(month.pattern.table.rows).toHaveLength(30);
    expect(month.pattern.rows[0]!.label).toBe('Fri 15');
    expect(month.pattern.rows[29]!.label).toBe('Thu 17');
  });

  test('S-04.3 the words of each row: counts of sleeps and feeds, with the mark of the day', () => {
    const v = vm(WEEK);
    expect(v.pattern.rows.map((r) => plain(r.text))).toEqual([
      '1 sleep, 1 feed, so far',
      '2 sleeps, 4 feeds, sleep partly logged',
      '1 sleep, 1 feed, partly logged',
      '3 sleeps, 3 feeds',
      '3 sleeps, 3 feeds',
      '3 sleeps, 4 feeds',
      '1 sleep, 1 feed, first day',
    ]);
  });

  test('S-04.3 feeds partly logged beside full sleep is said as such', () => {
    const v = vm([nap(1, '09 12:00', '09 13:00'), bottle(2, jan('09 12:00')), nap(3, '10 01:00', '10 05:00'), nap(4, '10 17:00', '10 18:00'), bottle(5, jan('10 08:00'))]);
    expect(row(v, '2027-01-10').text).toBe('2 sleeps, 1 feed, feeds partly logged');
  });

  test('S-04.3 feeds without sleep: "no sleep logged" and the feeds are kept', () => {
    const v = vm([bottle(1, jan('09 07:00')), bottle(2, jan('12 07:00')), bottle(3, jan('12 13:00')), bottle(4, jan('12 19:00'))]);
    expect(row(v, '2027-01-12')).toMatchObject({ bars: [], text: 'no sleep logged, 3 feeds' });
    expect(row(v, '2027-01-12').feeds.map((f) => f.at)).toEqual([420, 780, 1140]);
    expect(tableRow(v, '2027-01-12').slice(1)).toEqual(['no sleep logged', '7:00 AM\n1:00 PM\n7:00 PM']);
  });

  test('S-04.3 an empty log: every row has no sleep and no feeds, today too', () => {
    const v = vm([]);
    expect(v.pattern.rows).toHaveLength(7);
    for (const r of v.pattern.rows) expect(plain(r.text)).toMatch(/^no sleep logged, no feeds logged(, so far)?$/);
    expect(v.pattern.table.rows.map((r) => r.slice(1))).toEqual(Array(7).fill(['no sleep logged', 'none logged']));
    expect(v.pattern.notes).toEqual([]);
  });
});

describe('S-04 the table of the pattern', () => {
  test('S-04.4 day with its mark, every sleep with start and end, every feed with its time', () => {
    const v = vm(WEEK);
    expect(plain(v.pattern.table.head)).toEqual(['Day', 'Asleep', 'Feeds']);
    expect(tableRow(v, '2027-01-14')).toEqual(['Thu, Jan 14\nsleep partly logged', '10:00 AM to 11:00 AM\n8:00 PM to 12:00 AM', '7:00 AM\n10:00 AM solids\n1:00 PM\n7:00 PM']);
    expect(tableRow(v, '2027-01-12')).toEqual(['Tue, Jan 12', '12:00 AM to 6:00 AM\n12:00 PM to 3:00 PM\n8:00 PM to 12:00 AM', '7:00 AM\n1:00 PM\n7:00 PM']);
    expect(tableRow(v, '2027-01-15')[0]).toBe('Fri, Jan 15\nso far');
    expect(tableRow(v, '2027-01-13')[0]).toBe('Wed, Jan 13\npartly logged');
  });

  test('S-04.4 a running sleep ends "now"', () => {
    const v = vm([night(1, jan('15 21:00'), null)]);
    expect(tableRow(v, '2027-01-15')[1]).toBe('9:00 PM to now');
    expect(row(v, '2027-01-15').bars).toEqual([{ from: 1260, to: 1320 }]);
  });

  test('S-04.4 a finished sleep whose logged end is still to come ends "now"', () => {
    const v = vm([sleep(1, jan('15 21:30'), jan('15 22:03'))]);
    expect(tableRow(v, '2027-01-15')[1]).toBe('9:30 PM to now');
  });

  test('S-04.4 midnight: a sleep up to it and a feed at it', () => {
    const v = vm([nap(1, '11 23:00', '12 00:00'), bottle(2, jan('12 00:00'))]);
    expect(row(v, '2027-01-11').bars).toEqual([{ from: 1380, to: 1440 }]);
    expect(row(v, '2027-01-12').bars).toEqual([]);
    expect(row(v, '2027-01-12').feeds).toEqual([{ at: 0, solids: false }]);
    expect(tableRow(v, '2027-01-12').slice(1)).toEqual(['no sleep logged', '12:00 AM']);
  });
});

describe('S-04 D-10 D-11 zones and clock changes', () => {
  test('S-04.2 D-11 rows and times follow the home zone, not the zone of the phone that logged', () => {
    const feed = bottle(1, jan('12 07:00'), { startZone: 'Europe/London' });
    expect(row(vm([feed]), '2027-01-12').feeds).toEqual([{ at: 420, solids: false }]);
    const la = vm([feed], { zone: 'America/Los_Angeles' });
    expect(row(la, '2027-01-12').feeds).toEqual([{ at: 240, solids: false }]);
    expect(tableRow(la, '2027-01-12')[2]).toBe('4:00 AM');
  });

  const spring = () =>
    vm([night(1, est('2027-03-13 23:00'), edt('2027-03-14 07:00'))], { from: '2027-03-10', to: '2027-03-16', now: edt('2027-03-16 12:00') });

  test('S-04.2 D-10 spring: the skipped hour is empty, it is still one sleep, and a line names the day', () => {
    const v = spring();
    expect(row(v, '2027-03-14').bars).toEqual([{ from: 0, to: 120 }, { from: 180, to: 420 }]);
    expect(row(v, '2027-03-14').text).toMatch(/^1 sleep, /);
    expect(tableRow(v, '2027-03-14')[1]).toBe('12:00 AM to 7:00 AM');
    expect(plain(v.pattern.notes)).toEqual(['Sun, Mar 14: the clocks went forward']);
  });

  test('S-04.2 D-10 fall: 1:30 twice is one place; the table and only it says EDT and EST', () => {
    const v = vm(
      [sleep(1, edt('2027-11-07 01:10'), edt('2027-11-07 01:40')), bottle(2, edt('2027-11-07 01:30')), bottle(3, est('2027-11-07 01:30')), bottle(4, est('2027-11-07 07:00'))],
      { from: '2027-11-03', to: '2027-11-09', now: est('2027-11-09 12:00') },
    );
    expect(row(v, '2027-11-07').feeds.map((f) => f.at)).toEqual([90, 90, 420]);
    expect(row(v, '2027-11-07').bars).toEqual([{ from: 70, to: 100 }]);
    expect(tableRow(v, '2027-11-07').slice(1)).toEqual(['1:10 AM EDT to 1:40 AM EDT', '1:30 AM EDT\n1:30 AM EST\n7:00 AM']);
    expect(plain(v.pattern.notes)).toEqual(['Sun, Nov 7: the clocks went back']);
  });
});
