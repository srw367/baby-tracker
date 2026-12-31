// The Sleep tab (S-01; design stats-and-charts.md 5): sleep per day and the longest stretch, drawn from what the
// screen has read. It reads nothing itself.
import { statsDays } from '../../../domain/stats/days';
import type { StatsData } from '../../../domain/stats/days';
import { sleepFigures } from '../../../domain/stats/sleep';
import type { DayKey, IanaZone } from '../../../domain/types';
import { chartFrame } from '../../charts/frame';
import { sleepVm } from '../../view/stats/sleep-vm';

export function sleepTab(openDay: (day: DayKey) => void) {
  const perDay = chartFrame({ openDay });
  const longest = chartFrame();
  let shown = '';
  return {
    cards: [perDay.el, longest.el],
    /** Draws in place, and nothing if it would say the same as now. */
    show(data: StatsData, from: DayKey, to: DayKey, homeZone: IanaZone): void {
      const vm = sleepVm(sleepFigures(data, statsDays(from, to, homeZone)), data.unreadable);
      const next = JSON.stringify(vm);
      if (next === shown) return;
      shown = next;
      perDay.show(vm.perDay);
      longest.show(vm.longest);
    },
    dispose(): void {
      perDay.dispose();
      longest.dispose();
    },
  };
}
