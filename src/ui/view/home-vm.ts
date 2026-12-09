// Pure view model for the Home screen (design 10).
import type { DayKey, Entry, EntryKind, IanaZone, UtcMs, Uuid } from '../../domain/types';
import { dayKeyOf } from '../../time/days';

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
  /** Indexable without undefined so callers (and tests) can read timers[0] directly. */
  timers: TimerVm[] & { 0: TimerVm };
}

const QUICK: HomeVm['quick'] = [
  { kind: 'feed', label: 'Feed' },
  { kind: 'sleep', label: 'Sleep' },
  { kind: 'diaper', label: 'Diaper' },
];
const label = (k: EntryKind) => QUICK.find((q) => q.kind === k)?.label ?? k;

export function buildHomeVm(i: { now: UtcMs; zone: IanaZone; running: Entry[] }): HomeVm {
  return {
    dayKey: dayKeyOf(i.now, i.zone),
    quick: QUICK.map((q) => ({ ...q })),
    timers: i.running.map((e) => ({
      id: e.id,
      kind: e.kind,
      label: label(e.kind),
      start: e.start,
      elapsedMs: Math.max(0, i.now - e.start),
    })) as HomeVm["timers"],
  };
}
