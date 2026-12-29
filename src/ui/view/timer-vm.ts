// Running-timer card view model (design entry-logging-ui 6.5). Pure: every value comes from the stored UTC
// times and the `now` passed in, never from a wall clock or from memory (D-10, TZ-02, TZ-04).
import { MAX_INTERVAL_MS } from '../../domain/limits';
import { durationMs } from '../../domain/time-rules';
import type { BreastSegment, Entry, OutingType, Side, UtcMs, Uuid } from '../../domain/types';
import { validateEntry } from '../../domain/validate';

export interface TimerCardVm {
  id: Uuid;
  kind: 'sleep' | 'feed' | 'outing';
  title: string; // 'Night sleep', 'Nap', 'Breast · Right', 'Walk'
  elapsedMs: number; // now - start, never negative
  sides?: { left: number; right: number; current: Side }; // breast only
  switchLabel?: string; // 'Switch to Left'
  overLimit: boolean; // elapsedMs > MAX_INTERVAL_MS
}

const SIDE_TEXT: Record<Side, string> = { left: 'Left', right: 'Right' };
export const otherSide = (s: Side): Side => (s === 'left' ? 'right' : 'left');
export const sideText = (s: Side): string => SIDE_TEXT[s];
export const outingWord = (t: OutingType): string => (t === 'walk' ? 'Walk' : 'Outing');

/** A running, not deleted entry that passes validateEntry (structure only). A tampered or damaged record is not a timer:
 *  no screen draws it, so it cannot crash one (#30, F-04.23). */
export function isUsableTimer(e: Entry | undefined): e is Entry {
  if (e === undefined || e === null || e.running !== 1 || e.deleted !== 0) return false;
  try {
    return validateEntry(e, { now: 0, mode: 'import' }).length === 0;
  } catch {
    return false; // a record validateEntry cannot even read is not a timer
  }
}

/** Time on one side: closed segments plus the open one up to `now`, each clamped at 0. */
function sideTotals(segments: BreastSegment[], now: UtcMs): { left: number; right: number } {
  const t = { left: 0, right: 0 };
  if (!Array.isArray(segments)) return t;
  for (const s of segments) t[s.side] += Math.max(0, (s.end ?? now) - s.start);
  return t;
}

export function buildTimerCard(e: Entry, now: UtcMs): TimerCardVm {
  const elapsedMs = Math.max(0, durationMs(e, now));
  const base = { id: e.id, elapsedMs, overLimit: elapsedMs > MAX_INTERVAL_MS };
  if (e.kind === 'feed' && e.details.method === 'breast') {
    const segments = Array.isArray(e.details.segments) ? e.details.segments : [];
    const current = segments[segments.length - 1]?.side ?? 'left';
    return {
      ...base,
      kind: 'feed',
      title: `Breast · ${SIDE_TEXT[current]}`,
      sides: { ...sideTotals(segments, now), current },
      switchLabel: `Switch to ${SIDE_TEXT[otherSide(current)]}`,
    };
  }
  if (e.kind === 'sleep') {
    return { ...base, kind: 'sleep', title: e.details.type === 'night' ? 'Night sleep' : 'Nap' };
  }
  if (e.kind === 'outing') return { ...base, kind: 'outing', title: outingWord(e.details.type) };
  return { ...base, kind: 'feed', title: 'Bottle' };
}
