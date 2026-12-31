// Feeds per day and the time between feeds (S-02, F-05; design stats-and-charts.md 4.3; ADR 0080, 0085). Pure.
// The day's counts, bottle volume and time per side are summarizeDay's, so Home and Stats agree.
import { addDays } from '../../time/days';
import { noLength } from '../feed-sides';
import { summarizeDay } from '../summary';
import { round2 } from '../units';
import type { DayKey, Entry, IanaZone, UtcMs } from '../types';
import { averageOf, byDay, dayIndex, dayStates, KINDS_OF, longTimers, statsDays, takesPart } from './days';
import type { DayState, StatsData, StatsDay } from './days';

export interface FeedDay {
  day: DayKey;
  state: DayState;
  feedCount: number;
  breastCount: number;
  bottleCount: number;
  solidsCount: number;
  /** The known amounts, in the unit of the setting, rounded as Home shows them. */
  bottleVolume: { value: number; unit: 'oz' | 'ml' };
  /** The same amounts unrounded, for the charts, which round once at the screen. */
  bottleSum: number;
  /** Above 0, the volume is "at least". */
  bottlesWithoutAmount: number;
  breastMs: { left: number; right: number };
  /** Stopped breast feeds of length 0 that started on the day. Above 0, the nursing time is "at least". */
  breastWithoutLength: number;
  /** The mean of the pairs whose later feed is on the day, also for a day that is in no average. null if none. */
  betweenMs: number | null;
}

/** The end of a breast feed, a running one up to `now`; other feeds and solids are a moment. */
function feedEnd(e: Entry, now: UtcMs): UtcMs {
  if (e.kind !== 'feed' || e.details.method !== 'breast') return e.start;
  return Math.max(...e.details.segments.map((s) => s.end ?? now));
}

function hasNoLength(e: Entry): boolean {
  return e.kind === 'feed' && e.details.method === 'breast' && e.running !== 1 && noLength(e.details.segments);
}

const hasNoAmount = (e: Entry): boolean => e.kind === 'feed' && e.details.method === 'bottle' && !Number.isFinite(e.details.amount?.value);

interface Gaps {
  sum: number;
  pairs: number;
}
const meanOf = (g: Gaps): number | null => (g.pairs === 0 ? null : g.sum / g.pairs);

/**
 * The times from the start of one feed to the start of the next, by the day of the later one. The earlier one is on
 * that day, or on the day before if that day was logged. `days` begins with the day before the range.
 */
function gapsByDay(feeds: readonly Entry[], days: readonly StatsDay[], states: readonly DayState[]): Gaps[] {
  const out = days.map((): Gaps => ({ sum: 0, pairs: 0 }));
  // Solids with the very same start are the foods of one meal: one moment here, in whatever order they were stored
  // (decision 463). Each is still a feed in the counts.
  const meals = new Set(feeds.filter((e) => e.kind === 'solids').map((e) => e.start));
  const starts = [...feeds.filter((e) => e.kind !== 'solids').map((e) => e.start), ...meals].sort((a, b) => a - b);
  for (let n = 1; n < starts.length; n++) {
    const later = dayIndex(days, starts[n]!);
    if (later < 1) continue; // outside the range
    const earlier = dayIndex(days, starts[n - 1]!);
    const logged = earlier === later - 1 && (states[earlier] === 'counted' || states[earlier] === 'first');
    if (earlier !== later && !logged) continue;
    out[later]!.sum += starts[n]! - starts[n - 1]!;
    out[later]!.pairs += 1;
  }
  return out;
}

/** `homeZone` is that of `days`: it gives the day before the range, for the pair into its first day. */
export function feedFigures(data: StatsData, days: readonly StatsDay[], homeZone: IanaZone, unit: 'us' | 'metric') {
  const all = data.entries.filter((e) => KINDS_OF.feeds.includes(e.kind));
  const feeds = all.filter((e) => takesPart(e, data.now));

  const eve = addDays(days[0]!.day, -1);
  const withEve = [...statsDays(eve, eve, homeZone), ...days];
  const states = dayStates(withEve, data, 'feeds');
  const gaps = gapsByDay(feeds, withEve, states);
  const perDay = byDay(days, feeds, (e) => feedEnd(e, data.now));

  const rows: FeedDay[] = days.map((d, i) => {
    const sum = summarizeDay(perDay[i]!, d, data.now, unit, (v) => v); // the volume unrounded
    const started = perDay[i]!.filter((e) => e.start >= d.start);
    return {
      day: d.day,
      state: states[i + 1]!,
      feedCount: sum.feedCount,
      breastCount: sum.breastCount,
      bottleCount: sum.bottleCount,
      solidsCount: sum.solids.count,
      bottleVolume: { ...sum.bottleVolume, value: round2(sum.bottleVolume.value) },
      bottleSum: sum.bottleVolume.value,
      bottlesWithoutAmount: started.filter(hasNoAmount).length,
      breastMs: sum.breastMs,
      breastWithoutLength: started.filter(hasNoLength).length,
      betweenMs: meanOf(gaps[i + 1]!),
    };
  });

  // The range's mean is over all pairs of the counted days, not over the days' means.
  const counted: Gaps = { sum: 0, pairs: 0 };
  rows.forEach((row, i) => {
    if (row.state !== 'counted') return;
    counted.sum += gaps[i + 1]!.sum;
    counted.pairs += gaps[i + 1]!.pairs;
  });

  return {
    days: rows,
    averages: {
      feeds: averageOf(rows, (d) => d.feedCount),
      bottleVolume: averageOf(rows, (d) => (d.bottlesWithoutAmount > 0 ? null : d.bottleSum)),
      nursing: averageOf(rows, (d) => (d.breastWithoutLength > 0 ? null : d.breastMs.left + d.breastMs.right)),
    },
    between: { meanMs: meanOf(counted), pairs: counted.pairs },
    /** Running nursing timers over 24 h, left out. */
    longTimers: longTimers(all, data.now),
  };
}
