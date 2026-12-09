// Intl wrappers (ADR 0006; design 3.1 rules 8-9, 3.2). Intl only, no date library.
// Nothing here reads the host machine's zone: every function takes the zone as an
// argument, and Date is used only for UTC arithmetic (Date.UTC, getUTCDay).
import type { IanaZone, UtcMs } from '../domain/types';

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

/** The phone's current zone. The default for the injected zone() dependency. */
export function deviceZone(): IanaZone {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** True when Intl accepts the name as a time zone. */
export function isValidZone(zone: string): boolean {
  if (typeof zone !== 'string' || zone.length === 0) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export interface LocalParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
  second: number;
  weekday: number; // JS convention: Sunday = 0
}

// One formatter per zone: constructing them is the slow part.
const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(zone: IanaZone): Intl.DateTimeFormat {
  let f = partsFormatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    partsFormatters.set(zone, f);
  }
  return f;
}

/** Wall-clock fields of an instant in a zone (milliseconds ignored). */
export function toLocalParts(instant: UtcMs, zone: IanaZone): LocalParts {
  const out: Record<string, number> = {};
  for (const p of partsFormatter(zone).formatToParts(instant)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  const year = out.year!;
  const month = out.month!;
  const day = out.day!;
  return {
    year,
    month,
    day,
    hour: out.hour! % 24, // some ICU versions say 24 for midnight
    minute: out.minute!,
    second: out.second!,
    weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
  };
}

/** Minutes east of UTC at that instant, e.g. -300 for EST. */
export function offsetMinutes(instant: UtcMs, zone: IanaZone): number {
  const p = toLocalParts(instant, zone);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const wholeSeconds = Math.floor(instant / 1000) * 1000;
  return Math.round((wallAsUtc - wholeSeconds) / MIN_MS);
}

/**
 * Typed local time to UTC with "compatible" disambiguation (design 3.1 rule 8):
 * a time inside a spring-forward gap moves forward by the gap length; a time inside
 * a fall-back overlap resolves to the earlier instant.
 */
export function fromLocal(
  p: Omit<LocalParts, 'weekday' | 'second'> & { second?: number },
  zone: IanaZone,
): UtcMs {
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second ?? 0);
  // The offsets in force a day before and a day after bracket any transition near `wall`.
  const before = offsetMinutes(wall - DAY_MS, zone);
  const after = offsetMinutes(wall + DAY_MS, zone);
  const candidates = [...new Set([before, after])]
    .map((o) => ({ o, t: wall - o * MIN_MS }))
    .filter(({ o, t }) => offsetMinutes(t, zone) === o)
    .map(({ t }) => t);
  if (candidates.length > 0) return Math.min(...candidates); // overlap: the earlier one
  return wall - before * MIN_MS; // gap: the pre-transition offset moves the time forward
}
