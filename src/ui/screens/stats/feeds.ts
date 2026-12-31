// The Feeds tab (S-02; design stats-and-charts.md 5): feeds, bottle volume, nursing time and time between feeds.
import { feedFigures } from '../../../domain/stats/feeds';
import { feedsVm } from '../../view/stats/feeds-vm';
import { chartTab } from './tab';
import type { DayChoice } from './tab';

export const feedsTab = (choice: DayChoice) =>
  chartTab(choice, 4, ({ data, homeZone, units }, days) => {
    const vm = feedsVm(feedFigures(data, days, homeZone, units), units, data.unreadable);
    return [vm.perDay, vm.bottle, vm.nursing, vm.between];
  });
