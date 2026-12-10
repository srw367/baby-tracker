// Breast-feed view model (design entry-logging-ui 4.1, 6.2). Pure.
import { FUTURE_TOLERANCE_MS, MAX_INTERVAL_MS, SEGMENTS_MAX } from '../../domain/limits';
import type { BreastSegment, LocationRef, Side } from '../../domain/types';
import type { Issue } from '../../domain/validate';
import type { NewEntryInput, SegmentInput } from '../../repo/entries';
import { normalizeComment } from '../../domain/text';
import { otherSide } from './timer-vm';
import { resolveTime } from './time-vm';
import type { FormState } from './entry-form-vm';

export interface PastRow {
  side: Side;
  minutes: number;
}

export const PAST_MINUTES = { min: 1, max: 120, step: 5, first: 10 } as const;

/** A timer may start in the past, but not before the 24 h limit: older feeds go through "Past feed". */
export function checkTimerStart(at: number | undefined, now: number): Issue[] {
  return at !== undefined && at < now - MAX_INTERVAL_MS ? [{ field: 'start', code: 'too-old' }] : [];
}

/** A running feed's Started cannot move to or past the first side switch (design 4.5, #35). */
export function checkRunningFeedStart(at: number, segments: BreastSegment[]): Issue[] {
  const firstEnd = segments[0]?.end ?? null;
  return firstEnd !== null && at >= firstEnd ? [{ field: 'start', code: 'after-first-switch' }] : [];
}

/** A new past-feed row for the other side than the last row. */
export function addSide(rows: PastRow[]): PastRow[] {
  const last = rows[rows.length - 1];
  return [...rows, { side: last ? otherSide(last.side) : 'left', minutes: PAST_MINUTES.first }];
}

const totalMs = (rows: PastRow[]): number => rows.reduce((sum, r) => sum + r.minutes * 60_000, 0);

/** The checks the parent can fix on the past-feed form. validateEntry stays the authority. */
export function checkPastFeed(rows: PastRow[], state: FormState, now: number): Issue[] {
  const issues: Issue[] = [];
  const start = resolveTime(state.time);
  if (start === undefined) issues.push({ field: 'start', code: 'not-set' });
  else if (start > now + FUTURE_TOLERANCE_MS) issues.push({ field: 'start', code: 'future' });
  if (rows.length < 1) issues.push({ field: 'details.segments', code: 'required' });
  else if (rows.length > SEGMENTS_MAX) issues.push({ field: 'details.segments', code: 'count' });
  if (rows.some((r) => !Number.isInteger(r.minutes) || r.minutes < PAST_MINUTES.min || r.minutes > PAST_MINUTES.max)) {
    issues.push({ field: 'details.segments.minutes', code: 'out-of-range' });
  }
  if (issues.length > 0) return issues;
  const end = (start as number) + totalMs(rows);
  if (totalMs(rows) > MAX_INTERVAL_MS) issues.push({ field: 'end', code: 'too-long' });
  else if (end > now + FUTURE_TOLERANCE_MS) issues.push({ field: 'end', code: 'future' });
  return issues;
}

/** Contiguous segments from the start; the repository derives the entry's start and end from them. */
export function buildPastFeedInput(rows: PastRow[], state: FormState, location: LocationRef): NewEntryInput {
  const start = resolveTime(state.time);
  if (start === undefined) throw new Error('A past feed needs a start time');
  let at = start;
  const segments: SegmentInput[] = rows.map((r) => {
    const seg: SegmentInput = { side: r.side, start: at, end: at + r.minutes * 60_000 };
    at = seg.end as number;
    return seg;
  });
  return { kind: 'feed', details: { method: 'breast', segments }, location, comment: normalizeComment(state.comment) };
}

/** The issue to show under the "Ended" field after a refused stop or switch, or undefined when none is about the end. */
export function endIssue(issues: Issue[]): Issue | undefined {
  const i = issues.find((x) => x.field === 'end' || x.field.startsWith('details.segments'));
  if (!i) return undefined;
  const known = i.code === 'before-start' || i.code === 'too-long' || i.code === 'future';
  return { field: 'end', code: known ? i.code : 'invalid' };
}
