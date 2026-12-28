// Sleep view model (design entry-logging-ui 4.5, 6.4, decision 100). Pure: no DOM, no clock, no db.
import { FUTURE_TOLERANCE_MS, MAX_INTERVAL_MS, SETTLE_MAX_MINUTES } from '../../domain/limits';
import { normalizeComment } from '../../domain/text';
import type { LocationRef, SleepDetails, UtcMs } from '../../domain/types';
import type { Issue } from '../../domain/validate';
import type { NewEntryInput } from '../../repo/entries';
import type { FormState } from './entry-form-vm';
import { resolveTime } from './time-vm';
import type { TimeChoice } from './time-vm';

export type SleepType = SleepDetails['type'];
export type Rating = 1 | 2 | 3 | 4 | 5;
export const RATINGS: readonly Rating[] = [1, 2, 3, 4, 5];
export const SETTLE_STEP = 5;

const LABELS: Partial<Record<Rating, string>> = { 1: 'Went down easily', 5: 'Very hard' };

/** Only the two ends carry words (wireframe); 2 to 4 show their number only. */
export const ratingLabel = (r: Rating): string | null => LABELS[r] ?? null;

export type RatingView = 'prompt' | 'collapsed' | 'selected';

/** F-15, decision 100: a night sleep with no rating prompts until it is rated or skipped; a nap never prompts. */
export function ratingView(i: { type: SleepType; rating: Rating | null; skipped: boolean }): RatingView {
  if (i.rating !== null) return 'selected';
  return i.type === 'night' && !i.skipped ? 'prompt' : 'collapsed';
}

/** One tap on a number: it selects it; the selected number again clears it. */
export const tapRating = (current: Rating | null, tapped: Rating): Rating | null => (current === tapped ? null : tapped);

/** Decision 100: a night sleep that has no rating when it is stopped is asked once more. Stored data only. */
export const askRatingAtStop = (d: { type: SleepType; rating: Rating | null }): boolean => d.type === 'night' && d.rating === null;

/** The stored rating as a Rating, or null for anything else. */
export const toRating = (v: number | null): Rating | null => (v !== null && Number.isInteger(v) && v >= 1 && v <= 5 ? (v as Rating) : null);

const SETTLE_DIGITS = /^[0-9]+$/;

/** Blank is no value; otherwise plain ASCII digits, 0 to 240. Never echoes the text. */
export function parseSettle(text: string): { minutes: number | null } | { issue: Issue } {
  const t = text.trim();
  if (t === '') return { minutes: null };
  if (t.length > 3 || !SETTLE_DIGITS.test(t)) return { issue: { field: 'details.settleMinutes', code: 'bad-value' } };
  const n = Number(t);
  return n > SETTLE_MAX_MINUTES ? { issue: { field: 'details.settleMinutes', code: 'bad-value' } } : { minutes: n };
}

/** One stepper tap: blank or unreadable text counts as 0, so + gives 5; it moves to the next multiple of 5, clamped to 0..240. */
export function stepSettle(text: string, dir: 1 | -1): string {
  const parsed = parseSettle(text);
  const base = 'minutes' in parsed && parsed.minutes !== null ? parsed.minutes : 0;
  const next = dir > 0 ? (Math.floor(base / SETTLE_STEP) + 1) * SETTLE_STEP : Math.ceil(base / SETTLE_STEP) * SETTLE_STEP - SETTLE_STEP;
  return String(Math.min(SETTLE_MAX_MINUTES, Math.max(0, next)));
}

/** A timer may start in the past, but not before the 24 h limit: older sleeps go through "Past sleep". */
export function checkSleepStart(at: UtcMs | undefined, now: UtcMs, code: 'too-old-sleep' | 'too-old-outing' = 'too-old-sleep'): Issue[] {
  return at !== undefined && at < now - MAX_INTERVAL_MS ? [{ field: 'start', code }] : [];
}

function endIssues(end: UtcMs, start: UtcMs, now: UtcMs): Issue[] {
  if (end < start) return [{ field: 'end', code: 'before-start' }];
  if (end - start > MAX_INTERVAL_MS) return [{ field: 'end', code: 'too-long' }];
  if (end > now + FUTURE_TOLERANCE_MS) return [{ field: 'end', code: 'future' }];
  return [];
}

/** The Ended field on the running screen; undefined is the stop tap (now). */
export const checkSleepEnd = (end: UtcMs | undefined, start: UtcMs, now: UtcMs): Issue[] => endIssues(end ?? now, start, now);

/** The checks the parent can fix on the past-sleep form. validateEntry stays the authority. */
export function checkPastSleep(i: { type: SleepType | null; start: UtcMs | undefined; end: UtcMs | undefined }, now: UtcMs): Issue[] {
  return checkPastInterval({ hasType: i.type === 'nap' || i.type === 'night', start: i.start, end: i.end }, now);
}

/** The same for any past timer entry (a sleep, an outing); an undefined end is the save moment. */
export function checkPastInterval(i: { hasType: boolean; start: UtcMs | undefined; end: UtcMs | undefined }, now: UtcMs): Issue[] {
  const issues: Issue[] = [];
  if (!i.hasType) issues.push({ field: 'details.type', code: 'bad-value' });
  if (i.start === undefined) {
    issues.push({ field: 'start', code: 'required' });
    const end = i.end ?? now;
    if (end > now + FUTURE_TOLERANCE_MS) issues.push({ field: 'end', code: 'future' });
    return issues;
  }
  if (i.start > now + FUTURE_TOLERANCE_MS) issues.push({ field: 'start', code: 'future' });
  issues.push(...endIssues(i.end ?? now, i.start, now));
  return issues;
}

export function buildPastSleepInput(
  d: { type: SleepType; rating: Rating | null; settleMinutes: number | null },
  state: FormState,
  end: TimeChoice,
  now: UtcMs,
  location: LocationRef,
): NewEntryInput {
  return buildPastInput('sleep', { type: d.type, rating: d.rating, settleMinutes: d.settleMinutes }, state, end, now, location);
}

/** The input of any past timer entry; `state.time` is the start, and an End on "Now" is the save moment. */
export function buildPastInput(
  kind: 'sleep' | 'outing',
  details: NewEntryInput['details'],
  state: FormState,
  end: TimeChoice,
  now: UtcMs,
  location: LocationRef,
): NewEntryInput {
  const start = resolveTime(state.time);
  if (start === undefined) throw new Error(`A past ${kind} needs a start time`);
  return { kind, details, start, end: resolveTime(end) ?? now, location, comment: normalizeComment(state.comment) };
}
