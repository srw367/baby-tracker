// The Diapers tab (S-03; design stats-and-charts.md 5): all diapers, wet and dirty per day.
import { diaperFigures } from '../../../domain/stats/diapers';
import { h } from '../../dom';
import { diapersVm } from '../../view/stats/diapers-vm';
import { chartTab } from './tab';
import type { DayChoice } from './tab';

export const diapersTab = (choice: DayChoice) =>
  chartTab(
    choice,
    3,
    ({ data }, days) => {
      const vm = diapersVm(diaperFigures(data, days), data.unreadable);
      return [vm.total, vm.wet, vm.dirty];
    },
    h('p', { class: 'muted stats-note' }, 'A diaper that is wet and dirty counts once in the total, once in wet and once in dirty.'),
  );
