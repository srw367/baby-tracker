// The 24-hour pattern: sleep and feeds by the home clock (S-04, D-10, D-11; design stats-and-charts.md 4.5; ADR 0079,
// 0084). Pure. No length or sum is read from the places on the clock.
import { clockSpans } from '../../time/days';
import type { Bounds, ClockSpan } from '../../time/days';
import { clip, merge } from '../intervals';
import type { DayKey, Entry, IanaZone, UtcMs } from '../types';
import { byDay, dayStates, isNapOrNight, KINDS_OF, takesPart } from './days';
import type { DayState, StatsData, StatsDay } from './days';

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

export interface PatternDay {
  day: DayKey;
  sleepState: DayState;
  feedState: DayState;
  /** Merged sleep by the home clock, minutes 0 to 1440, in true order; cut at midnight, now and a clock change. */
  bars: { from: number; to: number }[];
  /** The same sleep in true time, cut at midnight and now only. */
  sleeps: Bounds[];
  /** The feeds that start on the day, by start. */
  feeds: { at: number; start: UtcMs; solids: boolean }[];
  /** The clock minute of now, on today's row only. */
  now: number | null;
  clockChange: 'forward' | 'back' | null;
}

const clockMinute = (t: UtcMs, span: ClockSpan): number => (t - span.zero) / MIN_MS;

/** The clock minute of an instant of the day. */
const placeOf = (t: UtcMs, spans: readonly ClockSpan[]): number => clockMinute(t, spans.find((s) => t < s.end)!);

/** `days` follow each other without a gap, and `homeZone` is theirs. */
export function patternFigures(data: StatsData, days: readonly StatsDay[], homeZone: IanaZone): { days: PatternDay[] } {
  const live = data.entries.filter((e) => takesPart(e, data.now));
  const sleepEnd = (e: Entry): UtcMs => Math.min(e.end ?? data.now, data.now);
  const sleeps = byDay(days, live.filter(isNapOrNight), sleepEnd);
  const feeds = byDay(days, live.filter((e) => KINDS_OF.feeds.includes(e.kind)));
  const sleepStates = dayStates(days, data, 'sleep');
  const feedStates = dayStates(days, data, 'feeds');

  const rows = days.map((d, i): PatternDay => {
    const spans = clockSpans(d.day, d, homeZone);
    // clip drops a sleep of no length and one that ends before it starts.
    const asleep = merge(clip(sleeps[i]!.map((e) => ({ start: e.start, end: sleepEnd(e) })), d));
    const bars = asleep.flatMap((piece) =>
      spans.flatMap((span) => clip([piece], span).map((p) => ({ from: clockMinute(p.start, span), to: clockMinute(p.end, span) }))),
    );
    const length = d.end - d.start;
    return {
      day: d.day,
      sleepState: sleepStates[i]!,
      feedState: feedStates[i]!,
      bars,
      sleeps: asleep,
      feeds: feeds[i]!
        .sort((a, b) => a.start - b.start)
        .map((e) => ({ at: placeOf(e.start, spans), start: e.start, solids: e.kind === 'solids' })),
      now: data.now >= d.start && data.now < d.end ? placeOf(data.now, spans) : null,
      clockChange: length === DAY_MS ? null : length < DAY_MS ? 'forward' : 'back',
    };
  });
  return { days: rows };
}
