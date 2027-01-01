// Sleep per day and longest stretch (S-01). Pure. A bar of sleep per day is the night that ended that morning plus the
// day's naps (design whole-nights-and-nap-warning.md 1 and 2; ADR 0087); the longest stretch is as design
// stats-and-charts.md 4.2 has it.
import type { Bounds } from '../../time/days';
import { addDays, dayKeyOf } from '../../time/days';
import { merge, subtract, total } from '../intervals';
import { isNapLike } from '../nap-like';
import type { DayKey, IanaZone, SleepEntry } from '../types';
import { averageOf, dayIndex, dayStates, isNapOrNight, longTimers, nightBounds, statsDays, takesPart, isAhead } from './days';
import type { DayState, StatsData, StatsDay } from './days';

export interface NightDay {
  day: DayKey;
  state: DayState;
  totalMs: number;
  nightMs: number;
  napMs: number;
}

export interface StretchDay {
  day: DayKey;
  state: DayState;
  /** The longest merged sleep that ended on the day, at full length; a running one so far. null if none ended or none has a length. */
  longestMs: number | null;
  /** An entry of any kind starts on the day, or its bar of sleep per day has sleep (decision 464). */
  somethingLogged: boolean;
}

/**
 * The length of each bar: the sleeps of `list` that start in it, merged, without the time that `taken` has or that a
 * sleep of `list` from before the bar has. So a shared minute is in the earliest bar only.
 */
export function lengths(bars: readonly Bounds[], list: readonly Bounds[], taken: readonly Bounds[]): number[] {
  return bars.map((bar) => {
    const own = list.filter((s) => s.start >= bar.start && s.start < bar.end);
    const earlier = list.filter((s) => s.start < bar.start);
    return total(subtract(merge(own), merge([...taken, ...earlier])));
  });
}

export function sleepFigures(data: StatsData, days: readonly StatsDay[], homeZone: IanaZone) {
  const all = data.entries.filter(isNapOrNight);
  const sleeps = all.filter((e) => takesPart(e, data.now)) as SleepEntry[];
  const spans = (list: readonly SleepEntry[]): Bounds[] => list.map((e) => ({ start: e.start, end: e.end ?? data.now }));
  const slept = spans(sleeps);
  const nights = spans(sleeps.filter((e) => e.details.type === 'night'));
  const naps = spans(sleeps.filter((e) => e.details.type === 'nap'));

  // The day before the range too: its bar may be the first of the log, and its evening is the first day's.
  const eve = addDays(days[0]!.day, -1);
  const withEve = [...statsDays(eve, eve, homeZone), ...days];
  const nightMs = lengths(nightBounds(withEve, homeZone), nights, []);
  const napMs = lengths(withEve, naps, nights);

  // The day of the first bar of the log that has minutes. A first sleep from before `eve` has its bar before the range.
  // With no such bar yet, the day after the first sleep, so that its own day is still before.
  let first: DayKey | null = null;
  if (data.first.sleep !== null) {
    const day = dayKeyOf(data.first.sleep, homeZone);
    first = day < eve ? day : (withEve.find((_, i) => nightMs[i]! + napMs[i]! > 0)?.day ?? addDays(day, 1));
  }

  const live = data.entries.filter((e) => takesPart(e, data.now));
  const sleptIn = (from: number, to: number) => slept.some((s) => s.end > s.start && s.start < to && s.end > from);
  /** A nap of the day that runs past its end may be a whole night logged as a nap. One that ends at midnight is fine. */
  const napPast = (d: StatsDay) => naps.some((s) => s.start >= d.start && s.start < d.end && s.end > d.end);
  /** A night, logged from its evening to its morning, logging that went on to the evening of the day, and no such nap. */
  const isFull = (d: StatsDay, before: StatsDay, night: number) =>
    night > 0 &&
    sleptIn(before.atNight, before.end) &&
    sleptIn(d.start, d.at6) &&
    (sleptIn(d.atNight, d.end) || live.some((e) => e.start >= d.atNight && e.start < d.end)) &&
    !napPast(d);

  const bars = days.map((d, i): NightDay => {
    const night = nightMs[i + 1]!;
    const nap = napMs[i + 1]!;
    let state: DayState;
    if (data.now < d.end) state = 'today';
    else if (first === null || d.day < first) state = 'before';
    else if (night + nap === 0) state = 'none';
    else if (d.day === first) state = 'first';
    else state = isFull(d, withEve[i]!, night) ? 'counted' : 'partial';
    return { day: d.day, state, totalMs: night + nap, nightMs: night, napMs: nap };
  });

  const longest: (number | null)[] = days.map(() => null);
  // All sleeps read, those after the range too: a day's stretch must not depend on the range (design 7.1).
  for (const s of merge(slept)) {
    if (s.end === s.start) continue; // no length: no stretch
    const i = dayIndex(days, Math.max(s.start, s.end - 1)); // one that ends at 00:00 belongs to the day that ends there
    if (i >= 0) longest[i] = Math.max(longest[i] ?? 0, s.end - s.start);
  }
  const states = dayStates(days, data, 'sleep');
  // Unlike `live`, with a timer running over 24 h: left out of the figures, and still logged (decision 464).
  const logged = data.entries.filter((e) => e.deleted !== 1 && !isAhead(e, data.now));
  const stretches = days.map((d, i): StretchDay => ({
    day: d.day,
    state: states[i]!,
    longestMs: longest[i]!,
    somethingLogged: bars[i]!.totalMs > 0 || logged.some((e) => e.start >= d.start && e.start < d.end),
  }));

  const today = dayKeyOf(data.now, homeZone);
  const noon = statsDays(today, today, homeZone)[0]!.at12;

  // Nights that look like naps (design whole-nights-and-nap-warning.md 5): the home day each starts on, when that day or
  // the day of its bar is shown.
  const inRange = new Set(days.map((d) => d.day));
  const napLike = new Set<DayKey>();
  let napLikeNextMorning = true;
  for (const e of sleeps) {
    if (!isNapLike(e.details.type, e.start, e.startZone)) continue;
    const day = dayKeyOf(e.start, homeZone);
    const next = e.start >= statsDays(day, day, homeZone)[0]!.at12;
    if (!inRange.has(day) && !(next && inRange.has(addDays(day, 1)))) continue;
    napLike.add(day);
    if (!next) napLikeNextMorning = false;
  }

  return {
    perDay: { days: bars, average: averageOf(bars, (d) => d.totalMs) },
    longest: { days: stretches, average: averageOf(stretches, (d) => d.longestMs) },
    /** A night sleep has started from noon today on: it is in tomorrow's bar. */
    tonight: nights.some((s) => s.start >= noon),
    /** Days, oldest first, with a night that looks like a nap. */
    napLike: [...napLike].sort(),
    /** Every one of those is in the bar of the day after. */
    napLikeNextMorning,
    /** Running sleep timers over 24 h, left out. */
    longTimers: longTimers(all, data.now),
  };
}
