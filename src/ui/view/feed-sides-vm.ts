// What a typed switch time can mean, and the texts of the side list (#57, design outings-and-growth.md 8.3, 8.4). Pure.
import { addSwitch, noLength, switchLimits } from '../../domain/feed-sides';
import type { Sides } from '../../domain/feed-sides';
import { MAX_INTERVAL_MS, SEGMENTS_MAX } from '../../domain/limits';
import { segmentMs } from '../../domain/time-rules';
import type { IanaZone, Side, UtcMs } from '../../domain/types';
import { formatClock, needsLocalTime, zoneAbbrev } from '../../time/format';
import { instantsAt, toLocalParts } from '../../time/zones';
import { formatElapsed } from '../dom';
import { nextDay } from './catch-up-vm';
import type { Half } from './catch-up-vm';
import { issueText } from './issue-text';
import { localDay } from './time-vm';
import type { LocalDay, TypedTime } from './time-vm';
import { NO_LENGTH_TEXT, clockLabel } from './timeline-vm';
import { sideText } from './timer-vm';

const HOUR_MS = 3_600_000;
const sameMinute = (a: UtcMs, b: UtcMs): boolean => Math.floor(a / 60_000) === Math.floor(b / 60_000);
const dayNumber = (d: LocalDay): number => Date.UTC(d.year, d.month - 1, d.day);

/**
 * The typed clock on each local day from `from` to `to`: the instants that read it, and, for a time the clocks skipped,
 * where it would have moved to.
 */
function readings(typed: TypedTime, half: Half | null, from: UtcMs, to: UtcMs, zone: IanaZone): { at: UtcMs[]; skipped: UtcMs[] } {
  const h12 = typed.hour % 12;
  const hours = typed.h24 ? [typed.hour] : half === 'AM' ? [h12] : half === 'PM' ? [h12 + 12] : [h12, h12 + 12];
  const at: UtcMs[] = [];
  const skipped: UtcMs[] = [];
  const last = dayNumber(localDay(to, zone));
  for (let day = localDay(from, zone); dayNumber(day) <= last; day = nextDay(day)) {
    for (const hour of hours) {
      for (const t of instantsAt({ ...day, hour, minute: typed.minute }, zone)) {
        const p = toLocalParts(t, zone);
        (p.hour === hour && p.minute === typed.minute ? at : skipped).push(t);
      }
    }
  }
  return { at, skipped };
}

/**
 * Every instant strictly between the limits whose clock in `zone` reads the typed time, earliest first. half null = AM
 * and PM; a 24-hour form ignores half. A candidate in the same UTC minute as `current` is replaced by `current`, before
 * the limits are applied.
 */
export function fittingTimes(typed: TypedTime, half: Half | null, after: UtcMs, before: UtcMs, zone: IanaZone, current?: UtcMs): UtcMs[] {
  return readings(typed, half, after, before, zone)
    .at.map((t) => (current !== undefined && sameMinute(t, current) ? current : t))
    .filter((t) => t > after && t < before)
    .sort((a, b) => a - b);
}

export type Refusal =
  | { reason: 'outside'; after: UtcMs; before: UtcMs }
  | { reason: 'on-switch' | 'in-break' | 'too-many' | 'skipped' | 'too-long' };
/** `times`: one is applied at once, two or more are asked. `onSwitch`: another reading is a switch, so even one is asked. */
export type Reading = { times: UtcMs[]; onSwitch?: true } | Refusal;

/** Start and End over 24 hours apart (a wrong day or year): no times are listed until they are corrected. */
export function tooLong(sides: Sides): boolean {
  const all = sides.flatMap((s) => [s.start, s.end!]);
  return Math.max(...all) - Math.min(...all) > MAX_INTERVAL_MS;
}

const wasSkipped = (typed: TypedTime, half: Half | null, after: UtcMs, before: UtcMs, zone: IanaZone): boolean =>
  readings(typed, half, after, before, zone).skipped.some((t) => t > after - HOUR_MS && t < before + HOUR_MS);

/** A typed time for the switch at the start of side i (i >= 1), read in that side's zone. */
export function readMove(sides: Sides, i: number, typed: TypedTime, half: Half | null): Reading {
  if (tooLong(sides)) return { reason: 'too-long' };
  const side = sides[i]!;
  const { after, before } = switchLimits(sides, i);
  // The switch's own time is always a fit, also where the limits exclude it (beside a stored 0-second side).
  const own = readings(typed, half, side.start, side.start, side.startZone).at.some((t) => sameMinute(t, side.start));
  const fitting = fittingTimes(typed, half, after, before, side.startZone, side.start);
  const times = own && !fitting.includes(side.start) ? [...fitting, side.start].sort((a, b) => a - b) : fitting;
  if (times.length > 0) return { times };
  if (wasSkipped(typed, half, after, before, side.startZone)) return { reason: 'skipped' };
  return { reason: 'outside', after, before };
}

/** A typed time for a new switch: every side is tried, each between its own start and end and in its own zone. */
export function readAdd(sides: Sides, typed: TypedTime, half: Half | null): Reading {
  if (sides.length >= SEGMENTS_MAX) return { reason: 'too-many' };
  if (tooLong(sides)) return { reason: 'too-long' };
  // Real switches have seconds: the minute of a switch or a break edge is that switch, not a new side of a few seconds.
  const edges = sides.slice(1).flatMap((s, i) => [sides[i]!.end!, s.start]);
  const onEdge = (t: UtcMs): boolean => edges.some((e) => sameMinute(t, e));
  const times = [...new Set(sides.flatMap((s) => fittingTimes(typed, half, s.start, s.end!, s.startZone)))]
    .filter((t) => !onEdge(t))
    .sort((a, b) => a - b);
  // Each side with the break before it, a minute wider so an edge's own minute is seen.
  const near = sides.flatMap((s, i) => readings(typed, half, (sides[i - 1]?.end ?? s.start) - 60_000, s.end! + 60_000, s.startZone).at);
  const onSwitch = near.some(onEdge);
  if (times.length > 0) return onSwitch ? { times, onSwitch } : { times };
  if (onSwitch) return { reason: 'on-switch' };

  const start = sides[0]!.start;
  const end = sides[sides.length - 1]!.end!;
  if (near.some((t) => { const r = addSwitch(sides, t); return !r.ok && r.reason === 'in-break'; })) return { reason: 'in-break' };
  if (wasSkipped(typed, half, start, end, sides[0]!.startZone)) return { reason: 'skipped' };
  return { reason: 'outside', after: start, before: end };
}

/** A time of a side, in its zone: like a Timeline time, with the abbreviation also where the offset differs from home. */
export function sideTimeLabel(t: UtcMs, zone: IanaZone, homeZone: IanaZone): string {
  return needsLocalTime(t, zone, homeZone) ? `${formatClock(t, zone)} ${zoneAbbrev(t, zone)}` : clockLabel(t, zone);
}

export function refusalText(r: Refusal, label: { after(t: UtcMs): string; before(t: UtcMs): string }): string {
  switch (r.reason) {
    case 'outside':
      return `Must be between ${label.after(r.after)} and ${label.before(r.before)}.`;
    case 'on-switch':
      return 'There is already a switch at that time.';
    case 'in-break':
      return 'That time is in a break between sides.';
    case 'too-many':
      return issueText({ field: 'details.segments', code: 'count' });
    case 'skipped':
      return 'The clocks skipped that time.';
    case 'too-long':
      return issueText({ field: 'end', code: 'too-long' });
  }
}

/** 'Left 21:00 · Right 10:00': the sides used, or both while the side list is open. */
export function totalsText(sides: Sides, both: boolean, none = noLength(sides)): string {
  if (none) {
    const used = (['left', 'right'] as const).filter((side) => sides.some((s) => s.side === side)).join(' and ');
    return `${used.charAt(0).toUpperCase()}${used.slice(1)}, ${NO_LENGTH_TEXT}`;
  }
  return (['left', 'right'] as const)
    .filter((side: Side) => both || sides.some((s) => s.side === side))
    .map((side) => {
      const ms = sides.reduce((n, s) => (s.side === side ? n + Math.max(0, segmentMs(s, s.start)) : n), 0);
      return `${sideText(side)} ${formatElapsed(ms)}`;
    })
    .join(' · ');
}
