// Time since last (F-05) and today's totals (S-13). Pure; design data-model-and-storage.md 5.2 and 5.3.
import type { Entry, IanaZone, UtcMs } from './types';
import { OZ_TO_ML } from './units';
import { validateEntry } from './validate';
import type { Bounds } from '../time/days';
import { addDays, dayKeyOf, overlapMs } from '../time/days';
import { fromLocal } from '../time/zones';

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
  /** Breast + bottle + solids starting in the day. */
  feedCount: number;
  breastCount: number;
  bottleCount: number;
  solids: { count: number; lastStart: UtcMs | null };
  /** Naps that START in the day, full length, running to now. */
  naps: { count: number; ms: number };
  bottleVolume: { value: number; unit: 'oz' | 'ml' };
  breastMs: { left: number; right: number };
  diapers: { total: number; wet: number; dirty: number };
  /** Time in outings and walks within the day, up to now; overlaps count once. */
  outsideMs: number;
}

/** Rounds once, half away from zero, to 2 decimals (decimal-exponent shift avoids binary noise). */
function round2(x: number): number {
  const r = Number(Math.round(Number(`${Math.abs(x)}e2`)) + 'e-2');
  return x < 0 && r !== 0 ? -r : r;
}

// Home asks again every second with the same entries, and validating one costs time zone look-ups. So an outing is judged
// once per object: every data load makes new objects, and an entry is never changed in place. Import mode reads no clock.
const judged = new WeakMap<Entry, boolean>();
function isValidOuting(e: Entry, now: UtcMs): boolean {
  let valid = judged.get(e);
  if (valid === undefined) judged.set(e, (valid = validateEntry(e, { now, mode: 'import' }).length === 0));
  return valid;
}

/**
 * Totals for one home-zone day. Deleted entries are ignored by every field; solids count as feeds but add no volume or breast time.
 * Sleep and breast segments count their overlap with the day (running ones up to `now`);
 * feeds, bottle volume and diapers count by start in the day. The bottle sum is converted
 * unrounded and rounded once. Outings are cut to the day and to `now`, and merged; invalid ones are left out.
 */
export function summarizeDay(entries: Entry[], day: Bounds, now: UtcMs, unit: 'us' | 'metric'): DaySummary {
  const out: DaySummary = {
    sleepMs: 0,
    napSleepMs: 0,
    nightSleepMs: 0,
    feedCount: 0,
    breastCount: 0,
    bottleCount: 0,
    solids: { count: 0, lastStart: null },
    naps: { count: 0, ms: 0 },
    bottleVolume: { value: 0, unit: unit === 'us' ? 'oz' : 'ml' },
    breastMs: { left: 0, right: 0 },
    diapers: { total: 0, wet: 0, dirty: 0 },
    outsideMs: 0,
  };
  let volume = 0;
  const outings: Bounds[] = [];
  const startsInDay = (t: UtcMs) => t >= day.start && t < day.end;
  for (const e of entries) {
    if (e.deleted === 1) continue;
    if (typeof e.details !== 'object' || e.details === null) continue; // a damaged record must not stop Home
    if (e.kind === 'sleep') {
      const ms = overlapMs(day, { start: e.start, end: e.end ?? now });
      out.sleepMs += ms;
      if (e.details.type === 'nap' && startsInDay(e.start)) {
        out.naps.count += 1;
        out.naps.ms += Math.max(0, (e.end ?? now) - e.start);
      }
      if (e.details.type === 'nap') out.napSleepMs += ms;
      else out.nightSleepMs += ms;
    } else if (e.kind === 'diaper') {
      if (!startsInDay(e.start)) continue;
      out.diapers.total += 1;
      if (e.details.type !== 'dirty') out.diapers.wet += 1;
      if (e.details.type !== 'wet') out.diapers.dirty += 1;
    } else if (e.kind === 'solids') {
      if (!startsInDay(e.start)) continue;
      out.feedCount += 1;
      out.solids.count += 1;
      if (out.solids.lastStart === null || e.start > out.solids.lastStart) out.solids.lastStart = e.start;
    } else if (e.kind === 'outing') {
      if (isValidOuting(e, now)) outings.push({ start: e.start, end: Math.min(e.end ?? now, now) });
    } else if (e.kind === 'feed') {
      if (startsInDay(e.start)) {
        out.feedCount += 1;
        if (e.details.method === 'bottle') out.bottleCount += 1;
        else if (e.details.method === 'breast') out.breastCount += 1;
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
  let counted = day.start; // time outside is added up to here
  for (const o of outings.sort((a, b) => a.start - b.start)) {
    out.outsideMs += overlapMs(day, { start: Math.max(o.start, counted), end: o.end });
    counted = Math.max(counted, o.end);
  }
  return out;
}

export interface NightSummary {
  label: 'last' | 'tonight';
  asleepMs: number;
  wakeCount: number;
  longestMs: number;
  segments: { start: UtcMs; end: UtcMs; running: boolean }[];
  firstStart: UtcMs;
  /** null while the last sleep runs. */
  lastEnd: UtcMs | null;
}

/** W(D) = [18:00 on D-1, 12:00 on D) in the home zone (wall-clock ends, DST-safe). ADR 0030. */
function nightWindow(dayKey: string, zone: IanaZone): Bounds {
  const at = (key: string, hour: number): UtcMs => {
    const [year, month, day] = key.split('-').map(Number) as [number, number, number];
    return fromLocal({ year, month, day, hour, minute: 0 }, zone);
  };
  return { start: at(addDays(dayKey, -1), 18), end: at(dayKey, 12) };
}

/** Night sleeps that START in the window, by UTC; "tonight" once one has started in tomorrow's window. */
export function summarizeNight(entries: Entry[], now: UtcMs, homeZone: IanaZone): NightSummary | null {
  const nights = entries.filter((e) => e.deleted !== 1 && e.kind === 'sleep' && typeof e.details === 'object' && e.details !== null && e.details.type === 'night');
  const today = dayKeyOf(now, homeZone);
  const pick = (w: Bounds) => nights.filter((e) => e.start >= w.start && e.start < w.end).sort((a, b) => a.start - b.start);
  let label: NightSummary['label'] = 'last';
  let chosen = pick(nightWindow(today, homeZone));
  if (now >= fromLocal({ ...partsOf(today), hour: 18, minute: 0 }, homeZone)) {
    const tonight = pick(nightWindow(addDays(today, 1), homeZone));
    if (tonight.length > 0) {
      label = 'tonight';
      chosen = tonight;
    }
  }
  if (chosen.length === 0) return null;
  const ivs = chosen
    .map((e) => ({ start: e.start, end: Math.max(e.start, e.end ?? now), running: e.end == null }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const segments: { start: UtcMs; end: UtcMs; running: boolean }[] = [];
  for (const iv of ivs) {
    const top = segments[segments.length - 1];
    if (top && iv.start <= top.end) {
      if (iv.end > top.end) top.end = iv.end;
      top.running = top.running || iv.running;
    } else segments.push({ ...iv });
  }
  const lens = segments.map((s) => s.end - s.start);
  const last = segments[segments.length - 1]!;
  return {
    label,
    asleepMs: lens.reduce((a, b) => a + b, 0),
    wakeCount: segments.length - 1,
    longestMs: Math.max(...lens),
    segments,
    firstStart: segments[0]!.start,
    lastEnd: last.running ? null : last.end,
  };
}

function partsOf(key: string): { year: number; month: number; day: number } {
  const [year, month, day] = key.split('-').map(Number) as [number, number, number];
  return { year, month, day };
}
