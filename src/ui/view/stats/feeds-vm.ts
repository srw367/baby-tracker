// Feeds, bottle volume, nursing time and the time between feeds, from figures to columns, words and table rows
// (S-02, F-13; design stats-and-charts.md 3, 4.3, 5 and 6). Pure.
import type { FeedDay, feedFigures } from '../../../domain/stats/feeds';
import { dayText } from '../../charts/bars';
import type { BarsVm } from '../../charts/bars';
import { chart, count, duration, fullDayText, leftOutNotes, minutes, nothing } from './shared';

type Figures = ReturnType<typeof feedFigures>;

/** A feed started on the day. Today without one yet is a gap. */
const logged = (d: FeedDay): boolean => d.state !== 'before' && d.state !== 'none' && (d.state !== 'today' || d.feedCount > 0);
const nursed = (d: FeedDay): number => d.breastMs.left + d.breastMs.right;
/** Also a day without a feed start of its own, into which a feed begun the day before runs. */
const loggedNursing = (d: FeedDay): boolean => logged(d) || nursed(d) > 0;
const time = (ms: number): string => duration(minutes(ms));

const gap = (d: FeedDay, cells: number) => {
  const text = nothing(d.state);
  return { parts: null, text, cells: Array<string>(cells).fill(text) };
};

export const FEEDS_FULL_DAY =
  'A day is full when a feed starts in each of these: 6 AM to noon, noon to 6 PM, and 6 PM to midnight. Breast, bottle and solids all count. A part with less than 2 hours awake needs none.';

/** Names the full days that "at least" keeps out of a chart's average. */
function nameAtLeast(vm: BarsVm, days: readonly FeedDay[], atLeast: (d: FeedDay) => boolean, why: string): void {
  const named = days.filter((d) => d.state === 'counted' && atLeast(d)).map((d) => dayText(d.day));
  if (named.length === 0) return;
  // With every full day named here there are full days, only none for this average.
  if (!vm.average) vm.notes = vm.notes.filter((n) => n !== 'No full day yet');
  vm.notes.push(`Not in this average, ${why}: ${named.join('; ')}.`);
}

/** The days with a bar only for nursing that ran over midnight into them: no feed started, so in no average. */
function carriedOver(days: readonly FeedDay[]): string[] {
  const named = days.filter((d) => d.state === 'none' && nursed(d) > 0).map((d) => dayText(d.day));
  if (named.length === 0) return [];
  const last = named.pop()!;
  return [`nursing carried over into ${named.length ? `${named.join(', ')} and ` : ''}${last}`];
}

/** `unreadable` is the read's count of entries left out. */
export function feedsVm(
  { days, averages, between, longTimers }: Figures,
  units: 'us' | 'metric',
  unreadable: number,
): { perDay: BarsVm; bottle: BarsVm; nursing: BarsVm; between: BarsVm } {
  // The figures give a day's amount converted and summed, unrounded. This is its one rounding.
  const volume = (v: number): string => (units === 'us' ? `${(Math.round(v * 10 + 1e-9) / 10).toFixed(1)} oz` : `${Math.round(v)} ml`);

  const perDay = chart<FeedDay>({
    title: 'Feeds per day',
    unit: 'count',
    days,
    logged,
    average: averages.feeds,
    format: (mean) => mean.toFixed(1),
    head: ['Total', 'Breast', 'Bottle', 'Solids'],
    cell: (d) => {
      if (!logged(d)) return gap(d, 4);
      const split = `${d.breastCount} breast, ${d.bottleCount} bottle, ${d.solidsCount} solids`;
      return {
        parts: [d.feedCount],
        text: `${count(d.feedCount, 'feed', 'feeds')}: ${split}`,
        cells: [d.feedCount, d.breastCount, d.bottleCount, d.solidsCount].map(String),
      };
    },
  });
  perDay.about = 'Breast, bottle and solids, each on its own';
  perDay.marks = true;
  perDay.fullDay = fullDayText(FEEDS_FULL_DAY);
  perDay.notes.push(...leftOutNotes(unreadable, longTimers, 'nursing'));

  const bottle = chart<FeedDay>({
    title: 'Bottle per day',
    unit: 'volume',
    days,
    logged,
    average: averages.bottleVolume,
    format: volume,
    head: ['Bottle'],
    cell: (d) => {
      if (!logged(d)) return gap(d, 1);
      const without = d.bottlesWithoutAmount;
      const amount = `${without ? 'at least ' : ''}${volume(d.bottleSum)}`;
      const why = without ? `, ${count(without, 'bottle', 'bottles')} without an amount` : '';
      return { parts: [d.bottleSum], text: `${amount}${why}`, cells: [amount] };
    },
  });
  nameAtLeast(bottle, days, (d) => d.bottlesWithoutAmount > 0, 'with a bottle without an amount');

  const nursing = chart<FeedDay>({
    title: 'Nursing time per day',
    unit: 'time',
    days,
    logged: loggedNursing,
    average: averages.nursing,
    format: time,
    head: ['Total', 'Left', 'Right'],
    alsoOut: carriedOver(days),
    cell: (d) => {
      if (!loggedNursing(d)) return gap(d, 3);
      // The total and the left are rounded and the right is their difference, so the three add up.
      const total = minutes(nursed(d));
      const left = minutes(d.breastMs.left);
      const without = d.breastWithoutLength;
      const [sum, l, r] = [total, left, total - left].map(duration) as [string, string, string];
      const all = `${without ? 'at least ' : ''}${sum}`;
      const why = without ? `, ${count(without, 'feed', 'feeds')} without a length` : '';
      return { parts: [nursed(d)], text: `${all}: left ${l}, right ${r}${why}`, cells: [all, l, r] };
    },
  });
  nameAtLeast(nursing, days, (d) => d.breastWithoutLength > 0, 'with a feed without a length');

  const apart = chart<FeedDay>({
    title: 'Average time between feeds',
    unit: 'time',
    days,
    logged,
    // The mean is over the pairs, so the full days beside it are those with a pair (S-19).
    average: { ...averages.feeds, mean: between.meanMs, days: days.filter((d) => d.state === 'counted' && d.betweenMs !== null).length },
    format: time,
    head: ['Between feeds'],
    cell: (d) => {
      if (!logged(d)) return gap(d, 1);
      if (d.betweenMs === null) {
        const text = 'no time between feeds to show';
        return { parts: null, text, cells: [text] };
      }
      const text = time(d.betweenMs);
      return { parts: [d.betweenMs], text, cells: [text] };
    },
  });

  apart.gapText = 'no time between feeds to show';
  // Full days, each with one feed and none before it to pair with.
  if (between.meanMs === null && averages.feeds.days > 0) {
    apart.notes = apart.notes.map((n) => (n === 'No full day yet' ? 'No time between feeds to show' : n));
  }

  return { perDay, bottle, nursing, between: apart };
}
