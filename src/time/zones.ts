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

/** Legacy backups may hold fixed offsets even when the receiving Intl does not support them. */
export function fixedOffsetMinutes(zone: string): number | null {
  const match = /^([+\-\u2212])([01][0-9]|2[0-3])(?::?([0-5][0-9]))?$/u.exec(zone);
  if (!match || match[0] !== zone) return null;
  const minutes = Number(match[2]) * 60 + Number(match[3] ?? 0);
  return match[1] === '+' || minutes === 0 ? minutes : -minutes;
}

// Reading many entries asks about the same few names, and each question builds a formatter.
const namedZones = new Map<string, boolean>();
const NAMED_ZONES_MAX = 200;

export function isNamedZone(zone: string): boolean {
  if (typeof zone !== 'string' || zone.length === 0 || /^[+\-\u2212]/u.test(zone)) return false;
  let named = namedZones.get(zone);
  if (named === undefined) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: zone });
      named = true;
    } catch {
      named = false;
    }
    if (namedZones.size >= NAMED_ZONES_MAX) namedZones.clear();
    namedZones.set(zone, named);
  }
  return named;
}

export function isValidZone(zone: string): boolean {
  return typeof zone === 'string' && (fixedOffsetMinutes(zone) !== null || isNamedZone(zone));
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
  const fixed = fixedOffsetMinutes(zone);
  const formatterZone = fixed === null ? zone : 'UTC';
  const wallInstant = fixed === null ? instant : instant + fixed * MIN_MS;
  const out: Record<string, number> = {};
  for (const p of partsFormatter(formatterZone).formatToParts(wallInstant)) {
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
  const fixed = fixedOffsetMinutes(zone);
  if (fixed !== null) return fixed;
  const p = toLocalParts(instant, zone);
  const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const wholeSeconds = Math.floor(instant / 1000) * 1000;
  return Math.round((wallAsUtc - wholeSeconds) / MIN_MS);
}

/** A wall-clock time with no zone. */
export type LocalWall = Omit<LocalParts, 'weekday' | 'second'> & { second?: number };

/** Both instants of a repeated wall time, earliest first, else the one fromLocal gives (a skipped time moves forward). */
export function instantsAt(p: LocalWall, zone: IanaZone): UtcMs[] {
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second ?? 0);
  const fixed = fixedOffsetMinutes(zone);
  if (fixed !== null) return [wall - fixed * MIN_MS];
  // The offsets in force a day before and a day after bracket any transition near `wall`.
  const before = offsetMinutes(wall - DAY_MS, zone);
  const after = offsetMinutes(wall + DAY_MS, zone);
  const candidates = [...new Set([before, after])]
    .map((o) => ({ o, t: wall - o * MIN_MS }))
    .filter(({ o, t }) => offsetMinutes(t, zone) === o)
    .map(({ t }) => t)
    .sort((a, b) => a - b);
  if (candidates.length > 0) return candidates;
  return [wall - before * MIN_MS]; // gap: the pre-transition offset moves the time forward
}

/**
 * Typed local time to UTC with "compatible" disambiguation (design 3.1 rule 8):
 * a time inside a spring-forward gap moves forward by the gap length; a time inside
 * a fall-back overlap resolves to the earlier instant.
 */
export function fromLocal(p: LocalWall, zone: IanaZone): UtcMs {
  return instantsAt(p, zone)[0]!;
}

/** True when this wall-clock face also happens at another instant of the same zone (a fall-back overlap). */
export function isAmbiguous(t: UtcMs, zone: IanaZone): boolean {
  const off = offsetMinutes(t, zone);
  const wall = t + off * MIN_MS;
  for (const other of new Set([offsetMinutes(t - DAY_MS, zone), offsetMinutes(t + DAY_MS, zone)])) {
    if (other === off) continue;
    const u = wall - other * MIN_MS;
    if (offsetMinutes(u, zone) === other) return true;
  }
  return false;
}
