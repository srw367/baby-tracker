// What the Stats tabs share (design stats-and-charts.md 5 and 6): chart cards drawn from what the screen has read.
// A tab reads nothing itself. The first chart is the one with the chooser of the day; the day holds for every card
// (6.1, ADR 0088).
import { statsDays } from '../../../domain/stats/days';
import type { StatsData, StatsDay } from '../../../domain/stats/days';
import type { DayKey, IanaZone } from '../../../domain/types';
import type { BarsVm } from '../../charts/bars';
import { chartFrame } from '../../charts/frame';
import { shownDay } from '../../view/stats/shared';

export interface Read {
  data: StatsData;
  from: DayKey;
  to: DayKey;
  homeZone: IanaZone;
  units: 'us' | 'metric';
}

/** The chosen day of the open screen, in memory only. */
export interface DayChoice {
  /** What the parent chose, or null. The day that is shown follows from it (`shownDay`). */
  picked: DayKey | null;
  open(day: DayKey): void;
}

export interface StatsTab {
  cards: HTMLElement[];
  /** Draws in place, and nothing if it would say the same as now. */
  show(read: Read): void;
  dispose(): void;
}

/** `charts` gives `size` view models, in the order of the cards. `below` follows the last card. */
export function chartTab(
  choice: DayChoice,
  size: number,
  charts: (read: Read, days: StatsDay[]) => BarsVm[],
  ...below: HTMLElement[]
): StatsTab {
  const chooser = {
    choose(day: DayKey) {
      choice.picked = day;
      for (const f of frames) f.mark(day);
    },
    open: (day: DayKey) => choice.open(day),
  };
  const frames = Array.from({ length: size }, (_, i) => chartFrame(i === 0 ? chooser : undefined));
  let shown = '';
  return {
    cards: [...frames.map((f) => f.el), ...below],
    show(read) {
      const vms = charts(read, statsDays(read.from, read.to, read.homeZone));
      const day = shownDay({ from: read.from, to: read.to, today: read.to }, choice.picked); // a range ends today
      const next = JSON.stringify(vms);
      if (next === shown) return;
      shown = next;
      frames.forEach((f, i) => f.show(vms[i]!, day, i === 0 ? undefined : vms[0]));
    },
    dispose() {
      for (const f of frames) f.dispose();
    },
  };
}
