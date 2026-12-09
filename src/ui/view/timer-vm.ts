// Running-timer card view model (design entry-logging-ui 6.5). Pure: every value comes from the stored UTC
// times and the `now` passed in, never from a wall clock or from memory (D-10, TZ-02, TZ-04).
import { MAX_INTERVAL_MS } from '../../domain/limits';
import { durationMs } from '../../domain/time-rules';
import type { BreastSegment, Entry, Side, UtcMs, Uuid } from '../../domain/types';

export interface TimerCardVm {
  id: Uuid;
  kind: 'sleep' | 'feed';
  title: string; // 'Night sleep', 'Nap', 'Breast · Right'
  elapsedMs: number; // now - start, never negative
  sides?: { left: number; right: number; current: Side }; // breast only
  switchLabel?: string; // 'Switch to Left'
  overLimit: boolean; // elapsedMs > MAX_INTERVAL_MS
}

const SIDE_TEXT: Record<Side, string> = { left: 'Left', right: 'Right' };
export const otherSide = (s: Side): Side => (s === 'left' ? 'right' : 'left');
export const sideText = (s: Side): string => SIDE_TEXT[s];

/** Time on one side: closed segments plus the open one up to `now`, each clamped at 0. */
function sideTotals(segments: BreastSegment[], now: UtcMs): { left: number; right: number } {
  const t = { left: 0, right: 0 };
  for (const s of segments) t[s.side] += Math.max(0, (s.end ?? now) - s.start);
  return t;
}

export function buildTimerCard(e: Entry, now: UtcMs): TimerCardVm {
  const elapsedMs = Math.max(0, durationMs(e, now));
  const base = { id: e.id, elapsedMs, overLimit: elapsedMs > MAX_INTERVAL_MS };
  if (e.kind === 'feed' && e.details.method === 'breast') {
    const segments = e.details.segments;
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
  return { ...base, kind: 'feed', title: 'Bottle' };
}
