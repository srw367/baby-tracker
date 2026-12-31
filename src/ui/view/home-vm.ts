// Pure view model for the Home screen (design 10).
import type { DayKey, Entry, EntryKind, IanaZone, UtcMs, Uuid } from '../../domain/types';
import { lastFeed, summarizeDay, summarizeNight, timeSinceLast } from '../../domain/summary';
import type { DaySummary, NightSummary, TimeSince } from '../../domain/summary';
import { dayBounds, dayKeyOf } from '../../time/days';
import { formatInZone } from '../../time/format';

export interface TimerVm {
  id: Uuid;
  kind: EntryKind;
  label: string;
  start: UtcMs;
  elapsedMs: number;
}

export interface HomeVm {
  dayKey: DayKey;
  quick: Array<{ kind: EntryKind; label: string }>;
  timers: TimerVm[];
  since: { feed: TimeSince; sleep: TimeSince; diaper: TimeSince };
  totals: DaySummary;
  night: NightSummary | null;
}

const QUICK: HomeVm['quick'] = [
  { kind: 'feed', label: 'Feed' },
  { kind: 'solids', label: 'Solids' },
  { kind: 'sleep', label: 'Sleep' },
  { kind: 'diaper', label: 'Diaper' },
];
const label = (k: EntryKind) => QUICK.find((q) => q.kind === k)?.label ?? k;

export interface HomeInput {
  now: UtcMs;
  homeZone: IanaZone;
  unit?: 'us' | 'metric';
  running: Entry[];
  /** listByDay for the home day. */
  dayEntries?: Entry[];
  /** Entries spanning yesterday 16:00 to now (listByDay for yesterday and today) for the night card. */
  nightEntries?: Entry[];
  /** latestByKind per kind. */
  latest?: { feed?: Entry; solids?: Entry; sleep?: Entry; diaper?: Entry };
}

export function buildHomeVm(i: HomeInput): HomeVm {
  const dayKey = dayKeyOf(i.now, i.homeZone);
  const latest = i.latest ?? {};
  // A running feed wins over any newer finished one; latest.feed is only the newest by start (ADR 0085).
  const runningFeed = i.running.filter((e) => e.kind === 'feed').sort((a, b) => b.start - a.start)[0];
  return {
    dayKey,
    quick: QUICK.map((q) => ({ ...q })),
    timers: i.running.map((e) => ({
      id: e.id,
      kind: e.kind,
      label: label(e.kind),
      start: e.start,
      elapsedMs: Math.max(0, i.now - e.start),
    })),
    since: { feed: timeSinceLast(runningFeed ?? lastFeed(latest.feed, latest.solids), i.now), sleep: timeSinceLast(latest.sleep, i.now), diaper: timeSinceLast(latest.diaper, i.now) },
    totals: summarizeDay(i.dayEntries ?? [], dayBounds(dayKey, i.homeZone), i.now, i.unit ?? 'us'),
    night: summarizeNight(i.nightEntries ?? i.dayEntries ?? [], i.now, i.homeZone),
  };
}

const minutesText = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 60_000));
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return hh > 0 ? `${hh} h ${mm} min` : `${mm} min`;
};

/** "None yet", "Running" or "1 h 5 min ago" (hours only from 1 h). */
export function sinceText(t: TimeSince): string {
  if (t === null) return 'None yet';
  return t.state === 'running' ? 'Running' : `${minutesText(t.ms)} ago`;
}

/** "30 min", "2 h 5 min". */
export const sleepText = (ms: number): string => minutesText(ms);

/** Breast minutes round to the nearest, and any time at all is at least 1, as in the Timeline (#320). */
export const breastText = (ms: number): string => minutesText(ms > 0 ? Math.max(1, Math.round(ms / 60_000)) * 60_000 : 0);

/** "4 oz", "118.29 ml" (the total is already rounded to 2 decimals). */
export const volumeText = (v: DaySummary['bottleVolume']): string => `${v.value} ${v.unit}`;

/** "7 h 50 m", "45 m" (the night card). */
export function shortDurationText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 60_000));
  const hh = Math.floor(total / 60);
  return hh > 0 ? `${hh} h ${total % 60} m` : `${total} m`;
}

/** Clock time in the home zone, e.g. "8:00 PM". */
export function clockText(t: UtcMs, zone: IanaZone): string {
  return formatInZone(t, zone, { hour: 'numeric', minute: '2-digit' }, 'en-US');
}
