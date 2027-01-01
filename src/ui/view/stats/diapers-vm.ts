// Diapers per day, in total and wet and dirty, from figures to columns, words and table rows (S-03; design stats-and-charts.md 3,
// 4.4, 5 and 6). Pure.
import type { DiaperDay, diaperFigures } from '../../../domain/stats/diapers';
import type { BarsVm } from '../../charts/bars';
import { chart, count, fullDayText, leftOutNotes, nothing } from './shared';

type Figures = ReturnType<typeof diaperFigures>;

const logged = (d: DiaperDay): boolean =>
  d.state !== 'before' && d.state !== 'none' && (d.state !== 'today' || d.total > 0);

export const DIAPERS_FULL_DAY =
  'A day is full when a diaper is logged in each of these: 6 AM to noon, noon to 6 PM, and 6 PM to midnight. A part with less than 2 hours awake needs none.';

/** `unreadable` is the read's count of entries left out. */
export function diapersVm({ days, averages }: Figures, unreadable: number): { total: BarsVm; wet: BarsVm; dirty: BarsVm } {
  const of = (title: string, head: string, kind: 'total' | 'wet' | 'dirty'): BarsVm =>
    chart<DiaperDay>({
      title,
      unit: 'count',
      days,
      logged,
      average: averages[kind],
      format: (mean) => mean.toFixed(1),
      head: [head],
      cell: (d) => {
        if (!logged(d)) return { parts: null, text: nothing(d.state), cells: [nothing(d.state)] };
        return { parts: [d[kind]], text: kind === 'total' ? count(d.total, 'diaper', 'diapers') : `${d[kind]} ${kind}`, cells: [String(d[kind])] };
      },
    });
  const total = of('Diapers per day', 'Diapers', 'total');
  total.marks = true;
  total.fullDay = fullDayText(DIAPERS_FULL_DAY);
  total.notes.push(...leftOutNotes(unreadable, 0, 'nursing'));
  return { total, wet: of('Wet per day', 'Wet', 'wet'), dirty: of('Dirty per day', 'Dirty', 'dirty') };
}
