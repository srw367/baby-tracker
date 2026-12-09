// Entry-level derived time values (design 2.4, 2.4.1). Pure: the clock is passed in.
import type { BreastSegment, Entry, FeedEntry, Side, UtcMs } from './types';

export function effectiveEnd(e: Entry, now: UtcMs): UtcMs {
  return e.running === 1 ? now : (e.end ?? e.start);
}

/** Pure UTC subtraction (D-10). */
export function durationMs(e: Entry, now: UtcMs): number {
  return effectiveEnd(e, now) - e.start;
}

/** Design 3.2: does the entry overlap the half-open day [start, end)? A point entry
 *  (zero length) belongs to the day containing its start. */
export function overlapsDay(e: Entry, day: { start: UtcMs; end: UtcMs }, now: UtcMs): boolean {
  const end = effectiveEnd(e, now);
  if (end <= e.start) return day.start <= e.start && e.start < day.end;
  return e.start < day.end && end > day.start;
}

export function segmentMs(s: BreastSegment, now: UtcMs): number {
  return (s.end ?? now) - s.start;
}

function segmentsOf(e: FeedEntry): BreastSegment[] {
  return e.details.method === 'breast' ? e.details.segments : [];
}

export function sideMs(e: FeedEntry, side: Side, now: UtcMs): number {
  let total = 0;
  for (const s of segmentsOf(e)) if (s.side === side) total += segmentMs(s, now);
  return total;
}

/** Time actually at the breast: the sum of the segments, gaps excluded. */
export function feedingMs(e: FeedEntry, now: UtcMs): number {
  let total = 0;
  for (const s of segmentsOf(e)) total += segmentMs(s, now);
  return total;
}

export function currentSide(e: FeedEntry): Side | null {
  if (e.running !== 1) return null;
  const segs = segmentsOf(e);
  const last = segs[segs.length - 1];
  return last ? last.side : null;
}
