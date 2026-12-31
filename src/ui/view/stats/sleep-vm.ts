// Sleep per day and longest stretch, from figures to columns, words and table rows (S-01; design
// stats-and-charts.md 3.2, 3.3, 4.2, 6; ADR 0080). Pure.
import type { SleepDay, sleepFigures } from '../../../domain/stats/sleep';
import type { BarsVm } from '../../charts/bars';
import { chart, duration, leftOutNotes, minutes, nothing } from './shared';

type Figures = ReturnType<typeof sleepFigures>;

/** Today with nothing logged yet is a gap, not a zero. */
const logged = (d: SleepDay): boolean => d.state !== 'before' && d.state !== 'none' && (d.state !== 'today' || d.totalMs > 0);
const format = (mean: number): string => duration(minutes(mean));

/** `unreadable` is the read's count of entries left out. */
export function sleepVm({ days, averages, longTimers }: Figures, unreadable: number): { perDay: BarsVm; longest: BarsVm } {
  const shared = { unit: 'time' as const, days, logged, format };
  const perDay = chart({
    ...shared,
    title: 'Sleep per day',
    average: averages.total,
    series: ['night', 'nap'],
    head: ['Total', 'Night', 'Nap'],
    cell: (d) => {
      if (!logged(d)) {
        const text = nothing(d.state);
        return { parts: null, text, cells: [text, text, text] };
      }
      // The total and the night are rounded and the nap is their difference, so the three add up.
      const total = minutes(d.totalMs);
      const night = minutes(d.nightMs);
      const cells = [total, night, total - night].map(duration);
      return { parts: [d.nightMs, d.napMs], text: `${cells[0]}: night ${cells[1]}, nap ${cells[2]}`, cells };
    },
  });
  const longest = chart({
    ...shared,
    title: 'Longest stretch',
    average: averages.longest,
    head: ['Longest stretch'],
    cell: (d) => {
      if (d.longestMs === null) {
        const text = logged(d) ? 'no sleep ended' : nothing(d.state);
        return { parts: null, text, cells: [text] };
      }
      const text = duration(minutes(d.longestMs));
      return { parts: [d.longestMs], text, cells: [text] };
    },
  });
  longest.gapText = 'nothing logged, or no sleep ended';
  perDay.notes.push(...leftOutNotes(unreadable, longTimers, 'sleep'));
  return { perDay, longest };
}
