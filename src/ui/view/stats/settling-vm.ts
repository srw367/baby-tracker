// "How it went": the put-down rating per night or per day of naps, from figures to columns, words and table rows
// (S-15; design stats-and-charts.md 4.6; decision 443: never "rating" on screen). Pure.
import type { settlingFigures } from '../../../domain/stats/settling';
import { dayText } from '../../charts/bars';
import type { BarsVm } from '../../charts/bars';
import { count } from './shared';

type Figures = ReturnType<typeof settlingFigures>;
export type Which = 'night' | 'nap';

const TITLE = 'How it went';
const SCALE = '1 went down easily, 5 very hard';
const NONE = 'no put-down logged';
const AWAY = 'away from Home';

/** A mean has one decimal, without ".0". */
export const score = (mean: number): string => String(Math.round(mean * 10) / 10);
/** A number stays on the line of its word. */
export const held = (text: string): string => text.replaceAll(' ', '\u00a0');

export function settlingVm({ days, averages }: Figures, which: Which): BarsVm {
  const naps = which === 'nap';
  const columns = days.map((d) => {
    const { mean } = d[which];
    const away = !naps && d.night.away;
    const text = mean === null ? NONE : `${score(mean)} of 5`;
    return {
      day: d.day,
      state: 'counted' as const, // every bar is solid, today's too
      parts: mean === null ? null : [mean],
      text: away ? `${text}, ${AWAY}` : text,
      away,
    };
  });

  const { mean, ratings, days: rated } = averages[which];
  const label = naps ? 'Put-down per day of naps' : 'Put-down per night';
  const behind = () => `${held(count(ratings, 'entry', 'entries'))} in ${held(count(rated, naps ? 'day' : 'night', naps ? 'days' : 'nights'))}`;
  return {
    title: TITLE,
    unit: 'scale',
    ...(naps ? { tone: 'p1' as const } : {}),
    columns,
    series: [],
    about: SCALE,
    gapText: NONE,
    average: { text: mean === null ? `${label}: none logged` : `${label}: ${held(`${score(mean)} of 5`)} · ${behind()}` },
    notes: [],
    table: {
      head: ['Day', 'Put-down'],
      rows: columns.map((c) => [dayText(c.day).replace(/ (?=\d+$)/, '\u00a0'), c.text]),
    },
  };
}
