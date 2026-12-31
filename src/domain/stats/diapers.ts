// Wet and dirty diapers per day (S-03; design stats-and-charts.md 4.4; ADR 0080). Pure.
// The day's counts are summarizeDay's, so Home and Stats agree.
import { summarizeDay } from '../summary';
import type { DayKey } from '../types';
import { averageOf, byDay, dayStates, KINDS_OF, takesPart } from './days';
import type { DayState, StatsData, StatsDay } from './days';

export interface DiaperDay {
  day: DayKey;
  state: DayState;
  /** "both" counts in wet and in dirty. */
  wet: number;
  dirty: number;
}

export function diaperFigures(data: StatsData, days: readonly StatsDay[]) {
  const diapers = data.entries.filter((e) => KINDS_OF.diapers.includes(e.kind) && takesPart(e, data.now));
  const perDay = byDay(days, diapers);
  const states = dayStates(days, data, 'diapers');
  const rows: DiaperDay[] = days.map((d, i) => {
    const { wet, dirty } = summarizeDay(perDay[i]!, d, data.now, 'us').diapers; // the unit is for bottles only
    return { day: d.day, state: states[i]!, wet, dirty };
  });
  return {
    days: rows,
    averages: { wet: averageOf(rows, (d) => d.wet), dirty: averageOf(rows, (d) => d.dirty) },
  };
}
