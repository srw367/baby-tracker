// Home-zone calendar days (design 3.1 rules 5-6, 3.2; ADR 0007; decision 12).
// Pure: the home zone is always an argument.
import type { DayKey, IanaZone, UtcMs } from '../domain/types';
import { fromLocal, offsetMinutes, toLocalParts } from './zones';

/** Half-open range [start, end). */
export interface Bounds {
  start: UtcMs;
  end: UtcMs;
}

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

const pad = (n: number, width: number): string => String(n).padStart(width, '0');

export function dayKeyOf(instant: UtcMs, homeZone: IanaZone): DayKey {
  const p = toLocalParts(instant, homeZone);
  return `${pad(p.year, 4)}-${pad(p.month, 2)}-${pad(p.day, 2)}`;
}

function parseDay(day: DayKey): { year: number; month: number; day: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) throw new RangeError(`Bad day key: ${String(day)}`);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

/** Calendar arithmetic, no zone. */
export function addDays(day: DayKey, n: number): DayKey {
  const d = parseDay(day);
  const t = new Date(Date.UTC(d.year, d.month - 1, d.day + n));
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1, 2)}-${pad(t.getUTCDate(), 2)}`;
}

/**
 * The first instant of the day (local 00:00, or the first instant after a gap when
 * 00:00 does not exist) up to the first instant of the next day.
 */
export function dayBounds(day: DayKey, homeZone: IanaZone): Bounds {
  const startOf = (key: DayKey): UtcMs => {
    const d = parseDay(key);
    return fromLocal({ ...d, hour: 0, minute: 0 }, homeZone);
  };
  return { start: startOf(day), end: startOf(addDays(day, 1)) };
}

export interface ClockSpan extends Bounds {
  /** The instant at which this span's clock reads 00:00 of the day: the time after it is the clock time. */
  zero: UtcMs;
}

/**
 * The parts of a day with one offset each, in order: two when the clocks change inside the day, else one. `bounds`
 * are dayBounds(day, homeZone). A day of 24 hours is not looked into.
 */
export function clockSpans(day: DayKey, bounds: Bounds, homeZone: IanaZone): ClockSpan[] {
  const { start, end } = bounds;
  if (end - start === DAY_MS) return [{ start, end, zero: start }];
  const span = (from: UtcMs, to: UtcMs): ClockSpan => ({
    start: from,
    end: to,
    zero: Date.parse(day) - offsetMinutes(from, homeZone) * MIN_MS, // Date.parse of a day key is 00:00 UTC
  });
  const before = offsetMinutes(start, homeZone);
  // The first instant with another offset; `end` if there is none, as when the day begins at the change.
  let low = start;
  let high = end;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (offsetMinutes(mid, homeZone) === before) low = mid + 1;
    else high = mid;
  }
  return low === end ? [span(start, end)] : [span(start, low), span(low, end)];
}

export function overlapMs(a: Bounds, b: Bounds): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

/**
 * Cuts an interval at home-zone midnights. The parts are contiguous and sum to the
 * interval length. A zero-length (or negative) interval returns [] (decision 36).
 */
export function splitByDay(
  interval: Bounds,
  homeZone: IanaZone,
): Array<{ day: DayKey; start: UtcMs; end: UtcMs }> {
  const parts: Array<{ day: DayKey; start: UtcMs; end: UtcMs }> = [];
  if (interval.end <= interval.start) return parts;
  let cursor = interval.start;
  let day = dayKeyOf(cursor, homeZone);
  while (cursor < interval.end) {
    const end = Math.min(dayBounds(day, homeZone).end, interval.end);
    if (end > cursor) {
      parts.push({ day, start: cursor, end });
      cursor = end;
    }
    day = addDays(day, 1);
  }
  return parts;
}
