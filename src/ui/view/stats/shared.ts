// What the view models of the Stats tabs share: durations, counts, the marks of the days, the average line, one
// chart with its table, the chosen day and the words about a full day (design stats-and-charts.md 3 and 6). Pure.
import type { DayState } from '../../../domain/stats/days';
import type { DayKey } from '../../../domain/types';
import { addDays } from '../../../time/days';
import { dayText } from '../../charts/bars';
import type { BarsVm, BarUnit } from '../../charts/bars';

export const minutes = (ms: number): number => Math.round(ms / 60_000);
export const duration = (min: number): string => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);
export const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** What a column that is not an ordinary full day is called. `none`: shown only where something runs into the day. */
const MARK: Partial<Record<DayState, string>> = {
  today: 'so far',
  first: 'first day',
  partial: 'partly logged',
  none: 'not in the average',
};

export const nothing = (state: DayState): string => (state === 'today' ? 'nothing logged yet' : 'nothing logged');

/**
 * The day a tab shows as chosen (S-20, ADR 0088): the one the parent chose if the range has it, else the newest day
 * before today, else the last day of the range.
 */
export function shownDay({ from, to, today }: { from: DayKey; to: DayKey; today: DayKey }, picked: DayKey | null): DayKey {
  if (picked !== null && picked >= from && picked <= to) return picked;
  const before = addDays(today, -1);
  return before >= from && before < to ? before : to;
}

/** "What is a full day?" (S-19): what holds for every tab, around the paragraphs of the tab's own rule. */
export const fullDayText = (...own: string[]): string[] => [
  "Averages use full days only, so that missing entries don't change them. Today, the first day and days with nothing logged are never full.",
  ...own,
  'Other days are partly logged. Their bars are hollow.',
];

interface Day {
  day: DayKey;
  state: DayState;
}

export interface Average {
  mean: number | null;
  days: number;
  leftOut: { today: number; first: number; partial: number };
}

export const NO_FULL_DAY = 'No full day yet';
export const fullDays = (n: number): string => count(n, 'full day', 'full days');

/** "Not in the average: …", or no line when nothing is left out. */
export function notInAverage({ today, first, partial }: Average['leftOut'], alsoOut: string[] = []): string[] {
  const out = [
    today ? 'today' : '',
    first ? 'the first day' : '',
    partial ? count(partial, 'partly logged day', 'partly logged days') : '',
    ...alsoOut,
  ].filter(Boolean);
  return out.length ? [`Not in the average: ${out.join(', ')}.`] : [];
}

function averaged(a: Average, format: (mean: number) => string, alsoOut: string[]): Pick<BarsVm, 'average' | 'notes'> {
  const notes = notInAverage(a.leftOut, alsoOut);
  if (a.mean === null) return { average: null, notes: [...notes, NO_FULL_DAY] };
  return { average: { value: a.mean, text: `Average ${format(a.mean)} · ${fullDays(a.days)}` }, notes };
}

/** One chart. `logged`: something is shown for the day, so it gets the mark of its state. */
export function chart<D extends Day>(of: {
  title: string;
  unit: BarUnit;
  days: readonly D[];
  logged: (d: D) => boolean;
  average: Average;
  format: (mean: number) => string;
  head: string[];
  cell: (d: D) => { parts: number[] | null; text: string; cells: string[] };
  series?: string[];
  /** What else has a bar and is not in the average, as the note says it. */
  alsoOut?: string[];
}): BarsVm {
  const made = of.days.map((d) => {
    const { parts, text, cells } = of.cell(d);
    const mark = of.logged(d) ? MARK[d.state] : undefined;
    return {
      column: { day: d.day, state: d.state, parts, text: mark ? `${text}, ${mark}` : text },
      // In a narrow table the day may break after the weekday, never between month and number.
      row: [`${dayText(d.day).replace(/ (?=\d+$)/, '\u00a0')}${mark ? `\n${mark}` : ''}`, ...cells],
    };
  });
  return {
    title: of.title,
    unit: of.unit,
    columns: made.map((m) => m.column),
    series: of.series ?? [],
    ...averaged(of.average, of.format, of.alsoOut ?? []),
    table: { head: ['Day', ...of.head], rows: made.map((m) => m.row) },
  };
}

/** What is left out of everything on a tab, said once under its first chart. `kind`: whose timer. */
export function leftOutNotes(unreadable: number, longTimers: number, kind: 'sleep' | 'nursing'): string[] {
  const notes: string[] = [];
  if (unreadable) notes.push(count(unreadable, "entry can't be read and is left out.", "entries can't be read and are left out."));
  if (longTimers) {
    notes.push(
      longTimers === 1
        ? `A ${kind} timer has run for more than 24 hours and is left out.`
        : `${longTimers} ${kind} timers have run for more than 24 hours and are left out.`,
    );
  }
  return notes;
}
