// Sleep per day and longest stretch (S-01; design stats-and-charts.md 4.1, 4.2; ADR 0079, 0081). Pure.
// The day's sums are summarizeDay's, so Home and Stats agree.
import { merge } from '../intervals';
import { summarizeDay } from '../summary';
import type { DayKey } from '../types';
import { average, dayIndex, dayStates, isForgotten, isNapOrNight, takesPart } from './days';
import type { DayState, StatsData, StatsDay } from './days';

export interface SleepDay {
  day: DayKey;
  state: DayState;
  totalMs: number;
  nightMs: number;
  napMs: number;
  naps: { count: number; ms: number };
  /** The longest merged sleep that ended on the day, at full length; a running one so far. null if none ended or none has a length. */
  longestMs: number | null;
}

export function sleepFigures(data: StatsData, days: readonly StatsDay[]) {
  const all = data.entries.filter(isNapOrNight);
  const sleeps = all.filter((e) => takesPart(e, data.now));

  const longest: (number | null)[] = days.map(() => null);
  // All sleeps read, those after the range too: a day's stretch must not depend on the range (design 7.1).
  for (const s of merge(sleeps.map((e) => ({ start: e.start, end: e.end ?? data.now })))) {
    if (s.end === s.start) continue; // no length: no stretch
    const i = dayIndex(days, Math.max(s.start, s.end - 1)); // one that ends at 00:00 belongs to the day that ends there
    if (i >= 0) longest[i] = Math.max(longest[i] ?? 0, s.end - s.start);
  }

  const states = dayStates(days, data, 'sleep');
  const rows: SleepDay[] = days.map((d, i) => {
    const sum = summarizeDay(sleeps, d, data.now, 'us'); // the unit is for bottles only
    return {
      day: d.day,
      state: states[i]!,
      totalMs: sum.sleepMs,
      nightMs: sum.nightSleepMs,
      napMs: sum.napSleepMs,
      naps: sum.naps,
      longestMs: longest[i]!,
    };
  });

  const mean = (value: (d: SleepDay) => number | null) => average(rows.map((d) => ({ state: d.state, value: value(d) })));
  return {
    days: rows,
    averages: {
      total: mean((d) => d.totalMs),
      night: mean((d) => d.nightMs),
      nap: mean((d) => d.napMs),
      longest: mean((d) => d.longestMs),
    },
    /** Running sleep timers over 24 h, left out. */
    longTimers: all.filter((e) => e.deleted !== 1 && isForgotten(e, data.now)).length,
  };
}
