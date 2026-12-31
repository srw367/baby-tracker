// The Sleep tab (S-01; design stats-and-charts.md 5): sleep per day and the longest stretch.
import { sleepFigures } from '../../../domain/stats/sleep';
import type { DayKey } from '../../../domain/types';
import { sleepVm } from '../../view/stats/sleep-vm';
import { chartTab } from './tab';

export const sleepTab = (openDay: (day: DayKey) => void) =>
  chartTab(openDay, 2, ({ data, homeZone }, days) => {
    const vm = sleepVm(sleepFigures(data, days, homeZone), data.unreadable);
    return [vm.perDay, vm.longest];
  });
