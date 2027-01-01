// The Overview: the averages of the Sleep, Feeds and Diapers tabs, and the rows, words and table of the 24-hour
// pattern (S-04, S-19, S-22; design stats-and-charts.md 4.5 and 5; ADR 0080, 0084). Pure. No figure is worked out here.
import { average } from '../../../domain/stats/days';
import type { DayState, StatsData, StatsDay } from '../../../domain/stats/days';
import { diaperFigures } from '../../../domain/stats/diapers';
import { feedFigures } from '../../../domain/stats/feeds';
import { patternFigures } from '../../../domain/stats/pattern';
import type { PatternDay } from '../../../domain/stats/pattern';
import { sleepFigures } from '../../../domain/stats/sleep';
import type { DayKey, IanaZone, UtcMs } from '../../../domain/types';
import { formatClock } from '../../../time/format';
import { dayText, weekday } from '../../charts/bars';
import type { PatternVm } from '../../charts/pattern';
import { clockLabel } from '../timeline-vm';
import { DIAPERS_FULL_DAY } from './diapers-vm';
import { FEEDS_FULL_DAY } from './feeds-vm';
import { SLEEP_FULL_DAY } from './sleep-vm';
import { count, duration, fullDays, fullDayText, leftOutNotes, minutes, NO_FULL_DAY, notInAverage } from './shared';

export interface AveragesVm {
  rows: { label: string; value: string; detail: string[] }[];
  notes: string[];
  fullDay: string[];
}

type Average = ReturnType<typeof average>;

/** One line of the card. `a` gives the days and what is left out; `value` and `first`, the detail line above them, are asked only when there is a full day. */
function row(label: string, a: Average, value: () => string, first?: () => string): AveragesVm['rows'][number] {
  const none = a.mean === null;
  return {
    label,
    value: none ? NO_FULL_DAY : value(),
    detail: [...(none ? [] : [...(first ? [first()] : []), fullDays(a.days)]), ...notInAverage(a.leftOut)],
  };
}

function averagesVm(data: StatsData, days: readonly StatsDay[], homeZone: IanaZone): AveragesVm {
  const sleep = sleepFigures(data, days, homeZone);
  const feeds = feedFigures(data, days, homeZone, 'us'); // the unit changes amounts only, and none is shown
  const diapers = diaperFigures(data, days).averages;
  const { perDay } = sleep;
  return {
    rows: [
      row('Sleep', perDay.average, () => `${duration(minutes(perDay.average.mean!))} a day`),
      row('Feeds', feeds.averages.feeds, () => `${feeds.averages.feeds.mean!.toFixed(1)} a day`),
      // Total, wet and dirty have the same days.
      row(
        'Diapers',
        diapers.total,
        () => `${diapers.total.mean!.toFixed(1)} a day`,
        () => `Wet ${diapers.wet.mean!.toFixed(1)} · Dirty ${diapers.dirty.mean!.toFixed(1)}`,
      ),
    ],
    notes: [...leftOutNotes(data.unreadable, sleep.longTimers, 'sleep'), ...leftOutNotes(0, feeds.longTimers, 'nursing')],
    fullDay: fullDayText(SLEEP_FULL_DAY, FEEDS_FULL_DAY, DIAPERS_FULL_DAY),
  };
}

/** The mark under a day, and after its line. */
function markOf(d: PatternDay): string | null {
  const is = (state: DayState) => d.sleepState === state || d.feedState === state;
  if (is('today')) return 'so far';
  if (is('first')) return 'first day';
  const sleep = d.sleepState === 'partial';
  const feeds = d.feedState === 'partial';
  if (sleep && feeds) return 'partly logged';
  if (sleep) return 'sleep partly logged';
  return feeds ? 'feeds partly logged' : null;
}

const NO_SLEEP = 'no sleep logged';

function patternVm(data: StatsData, days: readonly StatsDay[], homeZone: IanaZone): PatternVm {
  const figures = patternFigures(data, days, homeZone).days;
  const many = days.length > 7;
  const label = (day: DayKey) => (many ? `${weekday(day)} ${Number(day.slice(8))}` : weekday(day));
  const newest = [...figures].reverse();

  const table = newest.map((d) => {
    // Only when the clocks go back can a clock time be one of two.
    const clock = (t: UtcMs) => (d.clockChange === 'back' ? clockLabel(t, homeZone) : formatClock(t, homeZone)).replace(/ (?=[AP]M)/, '\u00a0');
    // A sleep cut at now is running, or ends later.
    // A narrow column breaks before "to", so the second line is seen to belong to the first.
    const sleeps = d.sleeps.map((p) => `${clock(p.start)} to\u00a0${p.end === data.now ? 'now' : clock(p.end)}`);
    const feeds = d.feeds.map((f) => `${clock(f.start)}${f.solids ? ' solids' : ''}`);
    const mark = markOf(d);
    return [
      // In a narrow table the day may break after the weekday, never between month and number.
      `${dayText(d.day).replace(/ (?=\d+$)/, '\u00a0')}${mark ? `\n${mark}` : ''}`,
      sleeps.join('\n') || NO_SLEEP,
      feeds.join('\n') || 'none logged',
    ];
  });

  return {
    title: '24 hours',
    average: null,
    rows: newest.map((d) => {
      const mark = markOf(d);
      const sleeps = d.sleeps.length ? count(d.sleeps.length, 'sleep', 'sleeps') : NO_SLEEP;
      const feeds = d.feeds.length ? count(d.feeds.length, 'feed', 'feeds') : 'no feeds logged';
      return {
        day: d.day,
        label: label(d.day),
        bars: d.bars,
        feeds: d.feeds.map(({ at, solids }) => ({ at, solids })),
        now: d.now,
        text: `${sleeps}, ${feeds}${mark ? `, ${mark}` : ''}`,
      };
    }),
    notes: newest
      .filter((d) => d.clockChange !== null)
      .map((d) => `${dayText(d.day)}: the clocks went ${d.clockChange}`),
    table: { head: ['Day', 'Asleep', 'Feeds'], rows: table },
  };
}

export function overviewVm(data: StatsData, days: readonly StatsDay[], homeZone: IanaZone): { averages: AveragesVm; pattern: PatternVm } {
  return { averages: averagesVm(data, days, homeZone), pattern: patternVm(data, days, homeZone) };
}
