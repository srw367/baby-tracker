// The days of a stats range, which entries take part, the state of each day and the average over the days
// (design stats-and-charts.md 3; ADR 0080). Pure: `now` comes with the data and the home zone is an argument.
import type { Bounds } from '../../time/days';
import { addDays, dayBounds } from '../../time/days';
import { fromLocal } from '../../time/zones';
import { clip, merge, total } from '../intervals';
import { MAX_INTERVAL_MS } from '../limits';
import { NIGHT_START_HOUR } from '../summary';
import type { DayKey, Entry, EntryKind, IanaZone, UtcMs } from '../types';

export type Group = 'sleep' | 'feeds' | 'diapers' | 'outings' | 'medicine' | 'temperature';

export const KINDS_OF: Record<Group, readonly EntryKind[]> = {
  sleep: ['sleep'],
  feeds: ['feed', 'solids'],
  diapers: ['diaper'],
  outings: ['outing'],
  medicine: ['medicine'],
  temperature: ['temperature'],
};

/** What statsRange reads (design 7.1). */
export interface StatsData {
  now: UtcMs;
  /** Live and readable, all kinds, by start. */
  entries: Entry[];
  unreadable: number;
  /** The start of the earliest entry of each group, however old. */
  first: Record<Group, UtcMs | null>;
}

export interface StatsDay extends Bounds {
  day: DayKey;
  at6: UtcMs;
  at12: UtcMs;
  at18: UtcMs;
  /** The start of the evening for sleep: from here a night can start, as on Home (NIGHT_START_HOUR, #285). */
  atNight: UtcMs;
}

/** The home-zone days from `from` to `to`, both included, oldest first. */
export function statsDays(from: DayKey, to: DayKey, homeZone: IanaZone): StatsDay[] {
  const out: StatsDay[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const [year, month, date] = day.split('-').map(Number) as [number, number, number];
    const at = (hour: number) => fromLocal({ year, month, day: date, hour, minute: 0 }, homeZone);
    out.push({ day, ...dayBounds(day, homeZone), at6: at(6), at12: at(12), at18: at(18), atNight: at(NIGHT_START_HOUR) });
  }
  return out;
}

/**
 * The night of each day, from noon the day before to noon of the day (ADR 0081, 0087). `days` follow each other without
 * a gap, and `homeZone` is theirs: it gives noon of the day before the first.
 */
export function nightBounds(days: readonly StatsDay[], homeZone: IanaZone): Bounds[] {
  const eve = addDays(days[0]!.day, -1);
  const noons = [...statsDays(eve, eve, homeZone), ...days].map((d) => d.at12);
  return days.map((_, i) => ({ start: noons[i]!, end: noons[i + 1]! }));
}

/** The index of the day holding the instant, else -1. No time zone call. */
export function dayIndex(days: readonly Bounds[], instant: UtcMs): number {
  let low = 0;
  let high = days.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (instant < days[mid]!.start) high = mid - 1;
    else if (instant >= days[mid]!.end) low = mid + 1;
    else return mid;
  }
  return -1;
}

/** A timer this old was probably forgotten (design 3.3). */
export function isForgotten(e: Entry, now: UtcMs): boolean {
  return e.running === 1 && now - e.start > MAX_INTERVAL_MS;
}

/** Its time has not come by this phone's clock: saving allows a little ahead (design 3.3). */
export function isAhead(e: Entry, now: UtcMs): boolean {
  return e.start > now;
}

/** Not deleted, not ahead of the clock and not a forgotten timer (design 3.3). */
export function takesPart(e: Entry, now: UtcMs): boolean {
  return e.deleted !== 1 && !isAhead(e, now) && !isForgotten(e, now);
}

/** Running timers over 24 h among these entries: left out of the figures, and the screen says so. */
export function longTimers(entries: readonly Entry[], now: UtcMs): number {
  return entries.filter((e) => e.deleted !== 1 && isForgotten(e, now)).length;
}

/**
 * The entries of each day, in one pass. An entry is on each day that its time from start to `endOf` touches; without
 * `endOf`, on the day it starts. The days must follow each other without a gap.
 */
export function byDay(days: readonly Bounds[], entries: readonly Entry[], endOf: (e: Entry) => UtcMs = (e) => e.start): Entry[][] {
  const out = days.map((): Entry[] => []);
  if (days.length === 0) return out;
  const from = days[0]!.start;
  const to = days[days.length - 1]!.end - 1;
  for (const e of entries) {
    const end = Math.max(e.start, endOf(e));
    if (end < from || e.start > to) continue;
    const last = dayIndex(days, Math.min(end, to));
    for (let i = dayIndex(days, Math.max(e.start, from)); i <= last; i++) out[i]!.push(e);
  }
  return out;
}

/** A sleep of another type is in no sleep figure (design 4.1). */
export function isNapOrNight(e: Entry): boolean {
  return e.kind === 'sleep' && (e.details.type === 'nap' || e.details.type === 'night');
}

/** For feeds and diapers: a part of the day with less than this awake needs no entry (#328). */
const AWAKE_NEEDS_ENTRY_MS = 2 * 3_600_000;

export type DayState = 'today' | 'before' | 'first' | 'none' | 'partial' | 'counted';

export function dayStates(days: readonly StatsDay[], data: StatsData, group: Group): DayState[] {
  const live = data.entries.filter((e) => takesPart(e, data.now));
  // A sleep covers its time, so one of no length covers nothing; everything else counts at its start.
  const spans = live
    .filter((e) => KINDS_OF[group].includes(e.kind) && (e.kind !== 'sleep' || (isNapOrNight(e) && (e.end ?? data.now) > e.start)))
    .map((e) => ({ start: e.start, end: e.kind === 'sleep' ? (e.end ?? data.now) : e.start }));
  const has = (from: UtcMs, to: UtcMs) => spans.some((s) => s.start < to && (s.end > from || s.start >= from));
  const first = data.first[group];
  const sleeps = byDay(days, live.filter(isNapOrNight), (e) => e.end ?? data.now);
  return days.map((d, i) => {
    if (data.now < d.end) return 'today';
    if (first === null || first >= d.end) return 'before';
    // Outings and care need not happen: a day on which anything was logged is a real zero.
    if (group === 'outings' || group === 'medicine' || group === 'temperature') {
      return live.some((e) => e.start >= d.start && e.start < d.end) ? 'counted' : 'none';
    }
    if (!has(d.start, d.end)) return 'none';
    if (first >= d.start) return 'first';
    if (group === 'sleep') return has(d.start, d.at6) && has(d.atNight, d.end) ? 'counted' : 'partial';
    const asleep = merge(sleeps[i]!.map((e) => ({ start: e.start, end: e.end ?? data.now })));
    const done = (start: UtcMs, end: UtcMs) => has(start, end) || end - start - total(clip(asleep, { start, end })) < AWAKE_NEEDS_ENTRY_MS;
    return done(d.at6, d.at12) && done(d.at12, d.at18) && done(d.at18, d.end) ? 'counted' : 'partial';
  });
}

export interface Average {
  /** null when no day counts. */
  mean: number | null;
  /** The days in the mean. */
  days: number;
  leftOut: { today: number; first: number; partial: number };
}

/** Counted days with a value only. */
export function average(rows: readonly { state: DayState; value: number | null }[]): Average {
  const leftOut = { today: 0, first: 0, partial: 0 };
  let sum = 0;
  let days = 0;
  for (const { state, value } of rows) {
    if (state === 'today' || state === 'first' || state === 'partial') leftOut[state] += 1;
    else if (state === 'counted' && value !== null) {
      sum += value;
      days += 1;
    }
  }
  return { mean: days === 0 ? null : sum / days, days, leftOut };
}

/** The average of one figure of the days' rows. */
export function averageOf<Row extends { state: DayState }>(rows: readonly Row[], value: (row: Row) => number | null): Average {
  return average(rows.map((r) => ({ state: r.state, value: value(r) })));
}
