// Sleep per day and longest stretch, from figures to columns, words and table rows (S-01; design
// stats-and-charts.md 3.2, 3.3, 4.2, 6; ADR 0080). Pure.
import type { DayState } from '../../../domain/stats/days';
import type { SleepDay, sleepFigures } from '../../../domain/stats/sleep';
import { dayText } from '../../charts/bars';
import type { BarsVm } from '../../charts/bars';

type Figures = ReturnType<typeof sleepFigures>;
type Average = Figures['averages']['total'];

const minutes = (ms: number): number => Math.round(ms / 60_000);
const duration = (min: number): string => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);
const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** What a column that is not an ordinary full day is called. */
const MARK: Partial<Record<DayState, string>> = { today: 'so far', first: 'first day', partial: 'partly logged' };

const nothing = (state: DayState): string => (state === 'today' ? 'nothing logged yet' : 'nothing logged');
/** Today with nothing logged yet is a gap, not a zero. */
const logged = (d: SleepDay): boolean => d.state !== 'before' && d.state !== 'none' && (d.state !== 'today' || d.totalMs > 0);

function averaged(a: Average): Pick<BarsVm, 'average' | 'notes'> {
  const { today, first, partial } = a.leftOut;
  const out = [
    today ? 'today' : '',
    first ? 'the first day' : '',
    partial ? count(partial, 'partly logged day', 'partly logged days') : '',
  ].filter(Boolean);
  const notes = out.length ? [`Not in the average: ${out.join(', ')}.`] : [];
  if (a.mean === null) return { average: null, notes: [...notes, 'No full day yet'] };
  const text = `Average ${duration(minutes(a.mean))} · ${count(a.days, 'full day', 'full days')}`;
  return { average: { value: a.mean, text }, notes };
}

function chart(
  title: string,
  days: readonly SleepDay[],
  average: Average,
  series: string[],
  head: string[],
  cell: (d: SleepDay) => { parts: number[] | null; text: string; cells: string[] },
): BarsVm {
  const made = days.map((d) => {
    const { parts, text, cells } = cell(d);
    const mark = logged(d) ? MARK[d.state] : undefined;
    return {
      column: { day: d.day, state: d.state, parts, text: mark ? `${text}, ${mark}` : text },
      // In a narrow table the day may break after the weekday, never between month and number.
      row: [`${dayText(d.day).replace(/ (?=\d+$)/, '\u00a0')}${mark ? `\n${mark}` : ''}`, ...cells],
    };
  });
  return {
    title,
    unit: 'time',
    columns: made.map((m) => m.column),
    series,
    ...averaged(average),
    table: { head: ['Day', ...head], rows: made.map((m) => m.row) },
  };
}

/** `unreadable` is the read's count of entries left out. */
export function sleepVm({ days, averages, longTimers }: Figures, unreadable: number): { perDay: BarsVm; longest: BarsVm } {
  const perDay = chart('Sleep per day', days, averages.total, ['night', 'nap'], ['Total', 'Night', 'Nap'], (d) => {
    if (!logged(d)) {
      const text = nothing(d.state);
      return { parts: null, text, cells: [text, text, text] };
    }
    // The total and the night are rounded and the nap is their difference, so the three add up.
    const total = minutes(d.totalMs);
    const night = minutes(d.nightMs);
    const cells = [total, night, total - night].map(duration);
    return { parts: [d.nightMs, d.napMs], text: `${cells[0]}: night ${cells[1]}, nap ${cells[2]}`, cells };
  });
  const longest = chart('Longest stretch', days, averages.longest, [], ['Longest stretch'], (d) => {
    if (d.longestMs === null) {
      const text = logged(d) ? 'no sleep ended' : nothing(d.state);
      return { parts: null, text, cells: [text] };
    }
    const text = duration(minutes(d.longestMs));
    return { parts: [d.longestMs], text, cells: [text] };
  });
  longest.gapText = 'nothing logged, or no sleep ended';

  // What is left out of everything is said once, under the first chart.
  if (unreadable) {
    perDay.notes.push(count(unreadable, "entry can't be read and is left out.", "entries can't be read and are left out."));
  }
  if (longTimers) {
    perDay.notes.push(
      longTimers === 1
        ? 'A sleep timer has run for more than 24 hours and is left out.'
        : `${longTimers} sleep timers have run for more than 24 hours and are left out.`,
    );
  }
  return { perDay, longest };
}
