// #288 piece 3a: the series names of the view model and the legend made from them (S-01.10, N-02): it names only
// what the chart has. Made-up entries.
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { sleepFigures } from '../../../src/domain/stats/sleep';
import type { Entry } from '../../../src/domain/types';
import { legendItems } from '../../../src/ui/charts/frame';
import { sleepVm } from '../../../src/ui/view/stats/sleep-vm';
import { NY } from '../../fixtures/builders';
import { est, night, sleep, statsData } from '../../fixtures/stats';

const vm = (entries: Entry[], from: string, to: string) =>
  sleepVm(sleepFigures(statsData(entries), statsDays(from, to, NY), NY), 0);
const words = (entries: Entry[], from: string, to: string) => legendItems(vm(entries, from, to).perDay).map((i) => i.text);
const jan = (wall: string) => est(`2027-01-${wall}`);

// Nights only, from the evening of the 9th: the 10th is the first bar, the 11th is partly logged (nothing that evening).
const NIGHTS = [night(1, jan('09 20:00'), jan('10 06:00')), night(2, jan('10 20:00'), jan('11 06:00'))];

describe('S-01.10 legend', () => {
  test('S-01.10 sleep per day names its series; longest stretch has none, and without a gap no legend', () => {
    const { perDay, longest } = vm(NIGHTS, '2027-01-10', '2027-01-11');
    expect([perDay.series, longest.series]).toEqual([['night before', 'naps'], []]);
    expect(legendItems(longest)).toEqual([]);
  });

  test('S-01.10 N-02 longest stretch with a gap names only the dashed box, for both of its reasons', () => {
    // The 9th has sleep of which none ended; the 12th to the 15th have nothing logged.
    const { longest } = vm(NIGHTS, '2027-01-09', '2027-01-15');
    expect(legendItems(longest)).toEqual([{ look: 'gap', text: 'nothing logged, or no sleep ended' }]);
    expect(longest.columns[0]!.text).toBe('no sleep ended, first day');
    expect(longest.table.rows[4]![1]).toBe('nothing logged');
  });

  test('S-01.10 a full day of night sleep only: night before alone', () => {
    const entries = [...NIGHTS, night(4, jan('11 20:00'), jan('12 06:00'))];
    expect(words(entries, '2027-01-11', '2027-01-11')).toEqual(['night before']);
  });

  test('S-01.10 night, nap, a day left out and a gap: all four, in this order', () => {
    const entries = [...NIGHTS, sleep(3, jan('10 12:00'), jan('10 13:00'))];
    expect(words(entries, '2027-01-09', '2027-01-15')).toEqual(['night before', 'naps', 'not in the average', 'no sleep counted']);
  });

  test('S-01.10 nothing logged at all: only that', () => {
    expect(words([], '2027-01-09', '2027-01-15')).toEqual(['no sleep counted']);
  });
});
