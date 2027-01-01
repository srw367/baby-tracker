// What the Stats tabs share (design stats-and-charts.md 5 and 6): chart cards drawn from what the screen has read.
// A tab reads nothing itself. The first chart is the one with the chooser of the day; the day holds for every card
// (6.1, ADR 0088).
import { statsDays } from '../../../domain/stats/days';
import type { StatsData, StatsDay } from '../../../domain/stats/days';
import type { DayKey, IanaZone, PlaceRecord } from '../../../domain/types';
import type { BarsVm } from '../../charts/bars';
import { chartFrame } from '../../charts/frame';
import { shownDay } from '../../view/stats/shared';

export interface Read {
  data: StatsData;
  from: DayKey;
  to: DayKey;
  homeZone: IanaZone;
  units: 'us' | 'metric';
  /** The saved places. */
  places: PlaceRecord[];
}

/** The chosen day of the open screen, in memory only. */
export interface DayChoice {
  /** What the parent chose, or null. The day that is shown follows from it (`shownDay`). */
  picked: DayKey | null;
  /** The Naps button of the Sleep tab is pressed; else Nights. Kept and forgotten with the day. */
  naps: boolean;
  open(day: DayKey): void;
}

export interface StatsTab {
  cards: HTMLElement[];
  /** Draws in place, and nothing if it would say the same as now. */
  show(read: Read): void;
  dispose(): void;
}

/** Cards of a tab that are not columns over days alone. They are told the chosen day, as the charts are. */
export interface TabPart {
  cards: HTMLElement[];
  /** Draws in place, and nothing if it would say the same as now. `first`: the view model of the tab's first card. */
  show(read: Read, days: StatsDay[], day: DayKey, first: BarsVm): void;
  mark(day: DayKey): void;
  dispose(): void;
}

/** `charts` gives `size` view models, in the order of the cards. `below` follows the last card. */
export function chartTab(
  choice: DayChoice,
  size: number,
  charts: (read: Read, days: StatsDay[]) => BarsVm[],
  ...below: (HTMLElement | TabPart)[]
): StatsTab {
  const parts = below.filter((b): b is TabPart => 'cards' in b);
  const chooser = {
    choose(day: DayKey) {
      choice.picked = day;
      for (const f of [...frames, ...parts]) f.mark(day);
    },
    open: (day: DayKey) => choice.open(day),
  };
  const frames = Array.from({ length: size }, (_, i) => chartFrame(i === 0 ? chooser : undefined));
  let shown = '';
  return {
    cards: [...frames.map((f) => f.el), ...below.flatMap((b) => ('cards' in b ? b.cards : [b]))],
    show(read) {
      const days = statsDays(read.from, read.to, read.homeZone);
      const vms = charts(read, days);
      const day = shownDay({ from: read.from, to: read.to, today: read.to }, choice.picked); // a range ends today
      const next = JSON.stringify(vms);
      if (next !== shown) {
        shown = next;
        frames.forEach((f, i) => f.show(vms[i]!, day, i === 0 ? undefined : vms[0]));
      }
      for (const p of parts) p.show(read, days, day, vms[0]!);
    },
    dispose() {
      for (const f of [...frames, ...parts]) f.dispose();
    },
  };
}
