// The Diapers tab (S-03; design stats-and-charts.md 5): wet and dirty per day.
import { diaperFigures } from '../../../domain/stats/diapers';
import type { DayKey } from '../../../domain/types';
import { h } from '../../dom';
import { diapersVm } from '../../view/stats/diapers-vm';
import { chartTab } from './tab';

export const diapersTab = (openDay: (day: DayKey) => void) =>
  chartTab(
    openDay,
    2,
    ({ data }, days) => {
      const vm = diapersVm(diaperFigures(data, days), data.unreadable);
      return [vm.wet, vm.dirty];
    },
    h('p', { class: 'muted stats-note' }, 'A diaper that is wet and dirty counts in both charts.'),
  );
