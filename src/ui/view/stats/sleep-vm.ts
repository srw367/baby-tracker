// Sleep per day and longest stretch, from figures to columns, words and table rows (S-01; design
// stats-and-charts.md 3.2, 3.3, 4.2, 6 and whole-nights-and-nap-warning.md 3; ADR 0080, 0087). Pure.
import type { DayState } from '../../../domain/stats/days';
import type { sleepFigures } from '../../../domain/stats/sleep';
import { dayText } from '../../charts/bars';
import type { BarsVm } from '../../charts/bars';
import { chart, duration, fullDayText, leftOutNotes, minutes, nothing } from './shared';

type Figures = ReturnType<typeof sleepFigures>;

/** Today with nothing to show yet is a gap, not a zero. */
const logged = (state: DayState, ms: number | null): boolean => state !== 'before' && state !== 'none' && (state !== 'today' || !!ms);
/** Sleep per day only: a day with nothing in its bar may well have sleep logged, such as its bedtime. */
const NO_SLEEP = 'no sleep counted';
const noSleep = (state: DayState): string => (state === 'today' ? `${NO_SLEEP} yet` : NO_SLEEP);
const format = (mean: number): string => duration(minutes(mean));
export const SLEEP_FULL_DAY =
  'Sleep per day: a day is full when its night is logged, with sleep between 4 PM and midnight the evening before and between midnight and 6 AM, and something is logged after 4 PM on the day itself. A nap that runs past midnight makes the day partly logged, because it may be a night.';
/** As Home counts them. */
const wholeMinutes = (ms: number): number => Math.floor(ms / 60_000);

/** Names the days with a night that looks like a nap (F-23, S-22); the days hold commas, so "; " parts them. */
function napLikeLine(days: Figures['napLike'], nextMorning: boolean): string {
  const many = days.length > 1;
  const counts = nextMorning ? ` ${many ? 'They count' : 'It counts'} for the next morning.` : '';
  return `Logged as night, but looks like a nap: ${days.map(dayText).join('; ')}.${counts} Open ${many ? 'a day to change them' : 'the day to change it'}.`;
}

/** `unreadable` is the read's count of entries left out. */
export function sleepVm({ perDay: bars, longest: stretches, tonight, napLike, napLikeNextMorning, longTimers }: Figures, unreadable: number): { perDay: BarsVm; longest: BarsVm } {
  const shared = { unit: 'time' as const, format };
  const perDay = chart({
    ...shared,
    title: 'Sleep per day',
    days: bars.days,
    logged: (d) => logged(d.state, d.totalMs),
    average: bars.average,
    series: ['night before', 'naps'],
    head: ['Total', 'Night before', 'Naps'],
    cell: (d) => {
      if (!logged(d.state, d.totalMs)) {
        const text = noSleep(d.state);
        return { parts: null, text, cells: [text, text, text] };
      }
      // The total is the sum of the two rounded parts, so the three add up.
      const night = wholeMinutes(d.nightMs);
      const nap = wholeMinutes(d.napMs);
      const [total, before, naps] = [night + nap, night, nap].map(duration) as [string, string, string];
      const none = d.nightMs === 0;
      return {
        parts: [d.nightMs, d.napMs],
        text: `${total}: ${none ? 'no night logged' : `night before ${before}`}, naps ${naps}`,
        cells: [total, none ? 'none logged' : before, naps],
      };
    },
  });
  const longest = chart({
    ...shared,
    title: 'Longest stretch',
    days: stretches.days,
    logged: (d) => logged(d.state, d.longestMs),
    average: stretches.average,
    head: ['Longest stretch'],
    cell: (d) => {
      if (d.longestMs === null) {
        const text = !d.somethingLogged ? nothing(d.state) : d.state === 'today' ? 'no sleep ended yet' : 'no sleep ended';
        return { parts: null, text, cells: [text] };
      }
      const text = duration(minutes(d.longestMs));
      return { parts: [d.longestMs], text, cells: [text] };
    },
  });
  longest.gapText = 'nothing logged, or no sleep ended';
  perDay.gapText = NO_SLEEP;
  perDay.about = "Each bar is the night that ended that morning plus that day's naps.";
  perDay.fullDay = fullDayText(
    SLEEP_FULL_DAY,
    'Longest stretch: a day is full with sleep between midnight and 6 AM and between 4 PM and midnight.',
  );
  if (tonight) perDay.notes.push("Night sleep that started after noon today counts for tomorrow.");
  if (napLike.length > 0) perDay.notes.push(napLikeLine(napLike, napLikeNextMorning));
  perDay.notes.push(...leftOutNotes(unreadable, longTimers, 'sleep'));
  return { perDay, longest };
}
