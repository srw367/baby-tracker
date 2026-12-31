// What the Stats tabs share (design stats-and-charts.md 5 and 6): chart cards drawn from what the screen has read.
// A tab reads nothing itself. The first chart is the one with the chooser of the day.
import { statsDays } from '../../../domain/stats/days';
import type { StatsData, StatsDay } from '../../../domain/stats/days';
import type { DayKey, IanaZone } from '../../../domain/types';
import type { BarsVm } from '../../charts/bars';
import { chartFrame } from '../../charts/frame';

export interface Read {
  data: StatsData;
  from: DayKey;
  to: DayKey;
  homeZone: IanaZone;
  units: 'us' | 'metric';
}

export interface StatsTab {
  cards: HTMLElement[];
  /** Draws in place, and nothing if it would say the same as now. */
  show(read: Read): void;
  dispose(): void;
}

/** `charts` gives `size` view models, in the order of the cards. `below` follows the last card. */
export function chartTab(
  openDay: (day: DayKey) => void,
  size: number,
  charts: (read: Read, days: StatsDay[]) => BarsVm[],
  ...below: HTMLElement[]
): StatsTab {
  const frames = Array.from({ length: size }, (_, i) => chartFrame(i === 0 ? { openDay } : {}));
  let shown = '';
  return {
    cards: [...frames.map((f) => f.el), ...below],
    show(read) {
      const vms = charts(read, statsDays(read.from, read.to, read.homeZone));
      const next = JSON.stringify(vms);
      if (next === shown) return;
      shown = next;
      frames.forEach((f, i) => f.show(vms[i]!, i === 0 ? undefined : vms[0]));
    },
    dispose() {
      for (const f of frames) f.dispose();
    },
  };
}
