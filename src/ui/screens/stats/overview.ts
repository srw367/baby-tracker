// The Overview tab (S-04; design stats-and-charts.md 5): the averages card, then the 24-hour pattern. The pattern has
// the chooser of the day; the averages are of the whole range and don't follow it (6.1).
import { statsDays } from '../../../domain/stats/days';
import type { DayKey } from '../../../domain/types';
import { cardFrame, refill, unbroken } from '../../charts/frame';
import { patternCard } from '../../charts/pattern';
import { h } from '../../dom';
import { overviewVm } from '../../view/stats/overview-vm';
import { shownDay } from '../../view/stats/shared';
import type { DayChoice, StatsTab } from './tab';

/** A value that does not fit on a line keeps a duration and "a day" whole. */
const value = (text: string): string => unbroken(text).replace(/ a day$/, '\u00a0a\u00a0day');
/** The line of wet and dirty breaks between the two, not between a word and its number. */
const detail = (text: string): string => text.replace(/(Wet|Dirty) /g, '$1\u00a0');

export function overviewTab(choice: DayChoice): StatsTab {
  const pattern = cardFrame(patternCard, {
    choose(day: DayKey) {
      choice.picked = day;
      pattern.mark(day);
    },
    open: (day) => choice.open(day),
  });
  const rows = h('div');
  const notes = h('div', { class: 'chart-notes muted' });
  const fullDay = h('div', { class: 'muted' });
  const averages = h(
    'section',
    { class: 'chart-card averages' },
    rows,
    notes,
    h('details', { class: 'chart-fold' }, h('summary', {}, 'What is a full day?'), fullDay),
  );
  const paragraphs = (texts: string[]) => texts.map((t) => h('p', {}, t));

  let shown = '';
  return {
    cards: [averages, pattern.el],
    show(read) {
      const vm = overviewVm(read.data, statsDays(read.from, read.to, read.homeZone), read.homeZone);
      const next = JSON.stringify(vm);
      if (next === shown) return;
      shown = next;
      refill(rows, vm.averages.rows, () =>
        vm.averages.rows.map((r) =>
          h(
            'div',
            { class: 'average-row' },
            h('p', { class: 'average-value' }, h('span', {}, r.label), ' ', h('strong', {}, value(r.value))),
            ...r.detail.map((d) => h('p', { class: 'muted' }, detail(d))),
          ),
        ),
      );
      refill(notes, vm.averages.notes, () => paragraphs(vm.averages.notes));
      refill(fullDay, vm.averages.fullDay, () => paragraphs(vm.averages.fullDay));
      pattern.show(vm.pattern, shownDay({ from: read.from, to: read.to, today: read.to }, choice.picked)); // a range ends today
    },
    dispose: () => pattern.dispose(),
  };
}
