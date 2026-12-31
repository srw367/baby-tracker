// Settling: the put-down rating per night and per day of naps (S-15; design stats-and-charts.md 3.3, 4.6; ADR 0081,
// decision 433). Pure. Every rated sleep counts, whatever the state of its day.
import { addDays } from '../../time/days';
import { isHome } from '../places';
import type { DayKey, IanaZone, PlaceRecord, SleepEntry } from '../types';
import { byDay, statsDays, takesPart } from './days';
import type { StatsData, StatsDay } from './days';

interface Ratings {
  sum: number;
  ratings: number;
}

function ratingsOf(sleeps: readonly SleepEntry[]): Ratings {
  const out = { sum: 0, ratings: 0 };
  for (const { details } of sleeps) {
    if (details.rating === null) continue;
    out.sum += details.rating;
    out.ratings += 1;
  }
  return out;
}

const meanOf = (r: Ratings): number | null => (r.ratings === 0 ? null : r.sum / r.ratings);

/** All ratings of the rows, each weighing the same; `days` are the rows that have one. */
function rangeOf(rows: readonly Ratings[]) {
  const all: Ratings = { sum: 0, ratings: 0 };
  for (const r of rows) {
    all.sum += r.sum;
    all.ratings += r.ratings;
  }
  return { mean: meanOf(all), ratings: all.ratings, days: rows.filter((r) => r.ratings > 0).length };
}

export interface SettlingDay {
  day: DayKey;
  /** The night named after this morning. `away`: one of its sleeps, rated or not, was not at Home. */
  night: { mean: number | null; ratings: number; away: boolean };
  /** The naps that start in the day. */
  nap: { mean: number | null; ratings: number };
}

/**
 * `days` follow each other without a gap, and `homeZone` is theirs: it gives noon of the day before the range, where
 * the first night begins. `places` are the saved places, for Home.
 */
export function settlingFigures(data: StatsData, days: readonly StatsDay[], homeZone: IanaZone, places: readonly PlaceRecord[]) {
  const sleeps = data.entries.filter((e): e is SleepEntry => e.kind === 'sleep' && takesPart(e, data.now));

  // A night runs from noon the day before to noon of its day.
  const eve = addDays(days[0]!.day, -1);
  const noons = [...statsDays(eve, eve, homeZone), ...days].map((d) => d.at12);
  const nightBounds = days.map((_, i) => ({ start: noons[i]!, end: noons[i + 1]! }));

  const nights = byDay(nightBounds, sleeps.filter((e) => e.details.type === 'night')) as SleepEntry[][];
  const naps = byDay(days, sleeps.filter((e) => e.details.type === 'nap')) as SleepEntry[][];
  const nightRatings = nights.map(ratingsOf);
  const napRatings = naps.map(ratingsOf);

  const rows = days.map((d, i): SettlingDay => ({
    day: d.day,
    night: { mean: meanOf(nightRatings[i]!), ratings: nightRatings[i]!.ratings, away: nights[i]!.some((e) => !isHome(e, places)) },
    nap: { mean: meanOf(napRatings[i]!), ratings: napRatings[i]!.ratings },
  }));

  return { days: rows, averages: { night: rangeOf(nightRatings), nap: rangeOf(napRatings) } };
}
