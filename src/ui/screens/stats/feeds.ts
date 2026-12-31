// The Feeds tab (S-02; design stats-and-charts.md 5): feeds, bottle volume, nursing time and time between feeds.
import { feedFigures } from '../../../domain/stats/feeds';
import type { DayKey } from '../../../domain/types';
import { feedsVm } from '../../view/stats/feeds-vm';
import { chartTab } from './tab';

export const feedsTab = (openDay: (day: DayKey) => void) =>
  chartTab(openDay, 4, ({ data, homeZone, units }, days) => {
    const vm = feedsVm(feedFigures(data, days, homeZone, units), units, data.unreadable);
    return [vm.perDay, vm.bottle, vm.nursing, vm.between];
  });
