// Wet and dirty diapers per day, from figures to columns, words and table rows (S-03; design stats-and-charts.md 3,
// 4.4, 5 and 6). Pure.
import type { DiaperDay, diaperFigures } from '../../../domain/stats/diapers';
import type { BarsVm } from '../../charts/bars';
import { chart, fullDayText, leftOutNotes, nothing } from './shared';

type Figures = ReturnType<typeof diaperFigures>;

const logged = (d: DiaperDay): boolean =>
  d.state !== 'before' && d.state !== 'none' && (d.state !== 'today' || d.wet + d.dirty > 0);

/** `unreadable` is the read's count of entries left out. */
export function diapersVm({ days, averages }: Figures, unreadable: number): { wet: BarsVm; dirty: BarsVm } {
  const of = (title: string, head: string, kind: 'wet' | 'dirty'): BarsVm =>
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
        return { parts: [d[kind]], text: `${d[kind]} ${kind}`, cells: [String(d[kind])] };
      },
    });
  const wet = of('Wet per day', 'Wet', 'wet');
  wet.marks = true;
  wet.fullDay = fullDayText('A day is full when a diaper is logged in each of these: 6 AM to noon, noon to 6 PM, and 6 PM to midnight.');
  wet.notes.push(...leftOutNotes(unreadable, 0, 'nursing'));
  return { wet, dirty: of('Dirty per day', 'Dirty', 'dirty') };
}
