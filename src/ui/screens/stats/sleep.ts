// The Sleep tab (S-01, S-15, S-16; design stats-and-charts.md 5): sleep per day, the longest stretch, how it went and
// sleep by place.
import { placeFigures } from '../../../domain/stats/places';
import { settlingFigures } from '../../../domain/stats/settling';
import { sleepFigures } from '../../../domain/stats/sleep';
import type { DayKey } from '../../../domain/types';
import type { BarsVm } from '../../charts/bars';
import { chartFrame, refill } from '../../charts/frame';
import { h } from '../../dom';
import { settlingVm } from '../../view/stats/settling-vm';
import { sleepPlacesVm } from '../../view/stats/sleep-places-vm';
import type { PlaceTable } from '../../view/stats/sleep-places-vm';
import { sleepVm } from '../../view/stats/sleep-vm';
import { chartTab } from './tab';
import type { DayChoice, Read, TabPart } from './tab';

/**
 * A table of places and figures. The roles are named because a narrow card lays the rows out otherwise (stats.css),
 * and a table that is not displayed as one loses them in Safari.
 */
function placeTable(cls: string, caption: string): { el: HTMLElement; show(t: PlaceTable): void } {
  const table = h('table', { class: `place-table ${cls}`, role: 'table' });
  return {
    el: h('div', { class: 'place-box' }, table),
    show(t) {
      refill(table, t, () => [
        h('caption', { class: 'sr-only' }, caption),
        h('thead', { role: 'rowgroup' }, h('tr', { role: 'row' }, ...t.head.map((c) => h('th', { scope: 'col', role: 'columnheader' }, c)))),
        h(
          'tbody',
          { role: 'rowgroup' },
          ...t.rows.map((r) =>
            h(
              'tr',
              { role: 'row' },
              h('th', { scope: 'row', role: 'rowheader' }, r.place), // a place name is the parent's text: text only
              ...r.cells.map((c) => h('td', { role: 'cell' }, c.value, ...(c.behind ? [h('span', { class: 'behind muted' }, c.behind)] : []))),
            ),
          ),
        ),
      ]);
    },
  };
}

/** "How it went", with Home and away under its chart, and "By place". */
function howItWent(choice: DayChoice): TabPart {
  const buttons = (['Nights', 'Naps'] as const).map((text) => {
    const b = h('button', { type: 'button', class: 'btn' }, text);
    b.addEventListener('click', () => {
      b.focus({ preventScroll: true }); // WebKit does not focus a tapped button
      choice.naps = text === 'Naps';
      draw();
    });
    return b;
  });
  const compare = placeTable('home-away', 'How it went');
  const sentence = h('div'); // empty with nothing to compare
  const notes = h('div', { class: 'chart-notes muted' });
  const frame = chartFrame(undefined, {
    top: [h('div', { class: 'settle-switch', role: 'group', 'aria-label': 'How it went' }, ...buttons)],
    tail: [compare.el, sentence, notes],
  });
  const byPlace = placeTable('by-place', 'By place');
  const placeCard = h('section', { class: 'chart-card' }, h('h2', { class: 'chart-title' }, 'By place'), byPlace.el);

  let read: { settling: ReturnType<typeof settlingFigures>; places: ReturnType<typeof placeFigures>; day: DayKey; first: BarsVm } | null = null;
  let shown = '';

  function draw(): void {
    if (!read) return;
    const which = choice.naps ? 'nap' : 'night';
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 1) === choice.naps)));
    const vm = settlingVm(read.settling, which);
    const places = sleepPlacesVm(read.places, which);
    const next = JSON.stringify([vm, places]);
    if (next === shown) return;
    shown = next;
    frame.show(vm, read.day, read.first);
    compare.show(places.compare);
    refill(sentence, places.sentence, () => (places.sentence === null ? [] : [h('p', { class: 'compare' }, places.sentence)]));
    refill(notes, places.notes, () => places.notes.map((n) => h('p', {}, n)));
    byPlace.show(places.byPlace);
    placeCard.hidden = places.byPlace.rows.length === 0;
  }

  return {
    cards: [frame.el, placeCard],
    show({ data, homeZone, places }: Read, days, day, first) {
      read = { settling: settlingFigures(data, days, homeZone, places), places: placeFigures(data, days, homeZone, places), day, first };
      draw();
    },
    mark(day) {
      if (read) read.day = day;
      frame.mark(day);
    },
    dispose: () => frame.dispose(),
  };
}

export const sleepTab = (choice: DayChoice) =>
  chartTab(
    choice,
    2,
    ({ data, homeZone }, days) => {
      const vm = sleepVm(sleepFigures(data, days, homeZone), data.unreadable);
      return [vm.perDay, vm.longest];
    },
    howItWent(choice),
  );
