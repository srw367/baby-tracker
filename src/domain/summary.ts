// Time since last (F-05) and today's totals (S-13). Pure; design data-model-and-storage.md 5.2 and 5.3.
import type { Entry, UtcMs } from './types';
import { OZ_TO_ML } from './units';
import type { Bounds } from '../time/days';
import { overlapMs } from '../time/days';

export type TimeSince = null | { state: 'running'; since: UtcMs } | { state: 'ago'; since: UtcMs; ms: number };

/**
 * Anchor per kind: feed and diaper start; sleep end (time awake); a running entry is 'running' since its start.
 * The caller passes the latest entry of the kind (latestByKind, which skips deleted ones).
 */
export function timeSinceLast(latest: Entry | undefined, now: UtcMs): TimeSince {
  if (!latest) return null;
  if (latest.running === 1) return { state: 'running', since: latest.start };
  const since = latest.kind === 'sleep' ? (latest.end ?? latest.start) : latest.start;
  return { state: 'ago', since, ms: now - since };
}

export interface DaySummary {
  sleepMs: number;
  napSleepMs: number;
  nightSleepMs: number;
  feedCount: number;
  bottleVolume: { value: number; unit: 'oz' | 'ml' };
  breastMs: { left: number; right: number };
  diapers: { total: number; wet: number; dirty: number };
}

/** Rounds once, half away from zero, to 2 decimals (decimal-exponent shift avoids binary noise). */
function round2(x: number): number {
  const r = Number(Math.round(Number(`${Math.abs(x)}e2`)) + 'e-2');
  return x < 0 && r !== 0 ? -r : r;
}

/**
 * Totals for one home-zone day. Deleted entries and solids are ignored by every field.
 * Sleep and breast segments count their overlap with the day (running ones up to `now`);
 * feeds, bottle volume and diapers count by start in the day. The bottle sum is converted
 * unrounded and rounded once.
 */
export function summarizeDay(entries: Entry[], day: Bounds, now: UtcMs, unit: 'us' | 'metric'): DaySummary {
  const out: DaySummary = {
    sleepMs: 0,
    napSleepMs: 0,
    nightSleepMs: 0,
    feedCount: 0,
    bottleVolume: { value: 0, unit: unit === 'us' ? 'oz' : 'ml' },
    breastMs: { left: 0, right: 0 },
    diapers: { total: 0, wet: 0, dirty: 0 },
  };
  let volume = 0;
  const startsInDay = (t: UtcMs) => t >= day.start && t < day.end;
  for (const e of entries) {
    if (e.deleted === 1) continue;
    if (typeof e.details !== 'object' || e.details === null) continue; // a damaged record must not stop Home
    if (e.kind === 'sleep') {
      const ms = overlapMs(day, { start: e.start, end: e.end ?? now });
      out.sleepMs += ms;
      if (e.details.type === 'nap') out.napSleepMs += ms;
      else out.nightSleepMs += ms;
    } else if (e.kind === 'diaper') {
      if (!startsInDay(e.start)) continue;
      out.diapers.total += 1;
      if (e.details.type !== 'dirty') out.diapers.wet += 1;
      if (e.details.type !== 'wet') out.diapers.dirty += 1;
    } else if (e.kind === 'feed') {
      if (startsInDay(e.start)) {
        out.feedCount += 1;
        if (e.details.method === 'bottle' && Number.isFinite(e.details.amount?.value)) {
          const { value, unit: from } = e.details.amount;
          volume += out.bottleVolume.unit === from ? value : out.bottleVolume.unit === 'ml' ? value * OZ_TO_ML : value / OZ_TO_ML;
        }
      }
      if (e.details.method === 'breast' && Array.isArray(e.details.segments)) {
        for (const s of e.details.segments) out.breastMs[s.side] += overlapMs(day, { start: s.start, end: s.end ?? now });
      }
    }
  }
  out.bottleVolume.value = round2(volume);
  return out;
}
