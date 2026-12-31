// The sides of a stopped breast feed (#57, design outings-and-growth.md 8, ADR 0054). Pure: no database, no clock, and
// no input is changed. No time is ever counted as feeding unless the parent typed it.
import { FUTURE_TOLERANCE_MS, MAX_INTERVAL_MS, SEGMENTS_MAX } from './limits';
import type { BreastSegment, Side, UtcMs } from './types';
import type { Issue } from './validate';

export type Sides = BreastSegment[];
export type SidesResult =
  | { ok: true; sides: Sides }
  | { ok: false; reason: 'outside'; after: UtcMs; before: UtcMs }
  | { ok: false; reason: 'on-switch' | 'in-break' | 'too-many' };

/** What a save of the screen sends for the sides and the feed's times (design 8.5). */
export type SidesPatch = null | { start?: UtcMs; end?: UtcMs } | { details: { method: 'breast'; segments: Sides } };

export const setSide = (sides: Sides, i: number, side: Side): Sides => sides.map((s, j) => (j === i ? { ...s, side } : s));
/** "No length logged" (#318): every side is stopped and ends where it starts. A running feed never is. */
export const noLength = (sides: Sides): boolean => sides.every((s) => s && s.end === s.start);
/**
 * A new start of a stored list. A feed with no length logged moves as a whole (#318): every side by as much, so it gets no
 * length. The edit form moves its working list itself, by what was stored and entered (feed-sides-editor.ts).
 */
export const setStart = (sides: Sides, at: UtcMs): Sides => {
  if (!noLength(sides)) return sides.map((s, j) => (j === 0 ? { ...s, start: at } : s));
  const by = at - sides[0]!.start;
  return sides.map((s) => ({ ...s, start: s.start + by, end: s.end! + by }));
};
export const setEnd = (sides: Sides, at: UtcMs): Sides => sides.map((s, j) => (j === sides.length - 1 ? { ...s, end: at } : s));

/** Side i starts where the one before ends, to the millisecond; otherwise there is a break between them. */
export const touches = (sides: Sides, i: number): boolean => sides[i - 1]!.end === sides[i]!.start;

/** The switch at the start of side i (i >= 1) may move strictly between these two. */
export function switchLimits(sides: Sides, i: number): { after: UtcMs; before: UtcMs } {
  const prev = sides[i - 1]!;
  return { after: touches(sides, i) ? prev.start : prev.end!, before: sides[i]!.end! };
}

export function moveSwitch(sides: Sides, i: number, at: UtcMs): SidesResult {
  // Its own time is no move, also beside a stored 0-second side, where the limits exclude it.
  if (at === sides[i]!.start) return { ok: true, sides };
  const { after, before } = switchLimits(sides, i);
  if (!(at > after && at < before)) return { ok: false, reason: 'outside', after, before };
  const joined = touches(sides, i);
  return { ok: true, sides: sides.map((s, j) => (j === i ? { ...s, start: at } : joined && j === i - 1 ? { ...s, end: at } : s)) };
}

export function addSwitch(sides: Sides, at: UtcMs): SidesResult {
  if (sides.length >= SEGMENTS_MAX) return { ok: false, reason: 'too-many' };
  const i = sides.findIndex((s) => at > s.start && at < s.end!);
  const split = sides[i];
  if (split) {
    const zone = split.startZone;
    const first: BreastSegment = { ...split, end: at, endZone: zone };
    const second: BreastSegment = { ...split, side: split.side === 'left' ? 'right' : 'left', start: at, startZone: zone };
    return { ok: true, sides: [...sides.slice(0, i), first, second, ...sides.slice(i + 1)] };
  }
  const last = sides.length - 1;
  if (sides.some((s, j) => (j > 0 && s.start === at) || (j < last && s.end === at))) return { ok: false, reason: 'on-switch' };
  const after = sides[0]!.start;
  const before = sides[last]!.end!;
  if (at <= after || at >= before) return { ok: false, reason: 'outside', after, before };
  return { ok: false, reason: 'in-break' };
}

/** Removes the switch at the start of side i (i >= 1). After a break only that side goes: no other side changes. */
export function removeSwitch(sides: Sides, i: number): Sides {
  const gone = sides[i]!;
  const joined = touches(sides, i);
  return sides.flatMap((s, j) => (j === i ? [] : joined && j === i - 1 ? [{ ...s, end: gone.end, endZone: gone.endZone }] : [s]));
}

/** The rules of a working list against the stored one, used by the screen and the repository (design 8.2). */
export function checkSides(sides: Sides, stored: Sides, now: UtcMs): Issue[] {
  const issues: Issue[] = [];
  if (sides.length < 1 || sides.length > SEGMENTS_MAX) issues.push({ field: 'details.segments', code: 'count' });
  // Where the sides of a feed with no length logged are when it has moved as a whole (#318): one copy of each.
  const by = sides[0] && stored[0] && noLength(stored) ? sides[0].start - stored[0].start : null;
  const copies = by === null ? [] : stored.map((o) => o.start + by);
  sides.forEach((s, i) => {
    if (s.end === null || s.end > s.start) return;
    // A 0-second side that is already stored never blocks a save.
    if (stored.some((o) => o?.start === s.start && o.end === s.end)) return;
    const copy = s.end === s.start ? copies.indexOf(s.start) : -1;
    if (copy >= 0) {
      copies.splice(copy, 1);
      return;
    }
    if (i === 0) issues.push({ field: 'start', code: 'after-first-switch' });
    else if (i === sides.length - 1) issues.push({ field: 'end', code: 'after-last-switch' });
    else issues.push({ field: 'details.segments', code: 'zero-length' });
  });
  const start = sides[0]?.start;
  const end = sides[sides.length - 1]?.end ?? undefined;
  // Only a time this save changes: the stored ones may lie ahead of this clock (#230).
  const future = (at: UtcMs) => at > now + FUTURE_TOLERANCE_MS && !stored.some((o) => o?.start === at || o?.end === at);
  if (start !== undefined && future(start)) issues.push({ field: 'start', code: 'future' });
  if (end !== undefined && future(end)) issues.push({ field: 'end', code: 'future' });
  if (start !== undefined && end !== undefined && end - start > MAX_INTERVAL_MS) issues.push({ field: 'end', code: 'too-long' });
  return issues;
}

const same = (a: BreastSegment, b: BreastSegment): boolean =>
  a.side === b.side && a.start === b.start && a.startZone === b.startZone && a.end === b.end && a.endZone === b.endZone;

/** null = nothing changed; start/end when only the outer times did; else the whole list, with no start or end. */
export function sidesPatch(stored: Sides, sides: Sides): SidesPatch {
  const last = sides.length - 1;
  const outerOnly =
    sides.length === stored.length &&
    sides.every((s, i) => same({ ...s, start: i === 0 ? stored[i]!.start : s.start, end: i === last ? stored[i]!.end : s.end }, stored[i]!));
  if (!outerOnly) return { details: { method: 'breast', segments: sides } };
  const patch: { start?: UtcMs; end?: UtcMs } = {};
  if (sides[0]!.start !== stored[0]!.start) patch.start = sides[0]!.start;
  // With no length stored, a new start alone moves the whole feed, so the end is always named with it (#318): an End
  // typed back to the stored time still counts.
  if (sides[last]!.end !== stored[last]!.end || (patch.start !== undefined && noLength(stored))) patch.end = sides[last]!.end!;
  return Object.keys(patch).length > 0 ? patch : null;
}
