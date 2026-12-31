// What every chart card shares (design stats-and-charts.md 6): title, average, chart, legend, the line of the
// chosen day, the notes, "What is a full day?" and "Show as a table". It knows nothing of what the columns mean.
// The chosen day is the tab's: a card is told it, and only the card with the chooser asks for another one (6.1).
import type { DayKey } from '../../domain/types';
import { h } from '../dom';
import { barsChart, columnSlots, dayText, GUTTER, isHollow, markColumn, nearestColumn } from './bars';
import type { BarsVm } from './bars';

export interface LegendItem {
  look: 'p0' | 'p1' | 'hollow' | 'gap';
  text: string;
}

/** A line may not break inside a duration such as '3 h 20 min'. */
const unbroken = (text: string): string => text.replace(/\d+ h \d+ min|\d+ min/g, (d) => d.replaceAll(' ', '\u00a0'));

/** Every mark the chart has, with its words. */
function marksOf(vm: BarsVm): LegendItem[] {
  const items: LegendItem[] = [];
  vm.series.forEach((text, i) => {
    if (vm.columns.some((c) => (c.parts?.[i] ?? 0) > 0)) items.push({ look: `p${i as 0 | 1}`, text });
  });
  if (vm.columns.some((c) => c.parts !== null && isHollow(c.state))) items.push({ look: 'hollow', text: 'not in the average' });
  if (vm.columns.some((c) => c.parts === null)) items.push({ look: 'gap', text: vm.gapText ?? 'nothing logged' });
  return items;
}

/**
 * The key of a card. On a later card of a tab (`first` is the first card's chart): the marks that the first card's key
 * does not have. Else only what the chart shows: without series names and `marks`, a gap it has words for.
 */
export function legendItems(vm: BarsVm, first?: BarsVm): LegendItem[] {
  if (first) {
    const said = legendItems(first);
    return marksOf(vm).filter((i) => !said.some((s) => s.look === i.look && s.text === i.text));
  }
  if (vm.series.length > 0 || vm.marks) return marksOf(vm);
  return vm.gapText ? marksOf(vm).filter((i) => i.look === 'gap') : [];
}

export interface ChartFrame {
  el: HTMLElement;
  /** Draws in place: the open folds and the focus stay. `day`: the chosen one. `first`: see `legendItems`. */
  show(vm: BarsVm, day: DayKey, first?: BarsVm): void;
  /** Moves the mark and changes the lines, from the view model it already has. */
  mark(day: DayKey): void;
  /** Stops watching the width. */
  dispose(): void;
}

/**
 * With a `chooser` (the first card of a tab) a day can be chosen (a tap, ‹ and ›) and opened; without it the chart is
 * lower and a tap does nothing.
 */
export function chartFrame(chooser?: { choose(day: DayKey): void; open(day: DayKey): void }): ChartFrame {
  let vm: BarsVm | null = null;
  let chosen: DayKey | null = null;
  let svg: SVGSVGElement | null = null;
  let drawn = 0;

  const title = h('h2', { class: 'chart-title' });
  const average = h('p', { class: 'chart-average muted' });
  const about = h('p', { class: 'chart-average muted' });
  const chart = h('div', { class: chooser ? 'chart-box' : 'chart-box low' });
  const legend = h('ul', { class: 'chart-legend' });
  const notes = h('div', { class: 'chart-notes muted' });
  const fullDay = h('div', { class: 'muted' });
  const fold = h('details', { class: 'chart-fold' }, h('summary', {}, 'What is a full day?'), fullDay);
  const table = h('table');
  const details = h('details', { class: 'chart-table' }, h('summary', {}, 'Show as a table'), table);

  const button = (label: string, text: string, onTap: () => void) => {
    const b = h('button', { type: 'button', class: 'btn', 'aria-label': label }, text);
    b.addEventListener('click', onTap);
    return b;
  };
  const prev = button('Earlier day', '‹', () => choose(index() - 1));
  const next = button('Later day', '›', () => choose(index() + 1));
  const open = button('Open day', 'Open day', () => chooser!.open(chosen!));
  const dayName = h('span', { class: 'day-name' });
  const line = h('p', { class: 'day-line' });
  const spoken = h('p', { class: 'sr-only', 'aria-live': 'polite' }); // filled only when the parent chooses
  const dayPart = chooser ? [h('div', { class: 'day-pick' }, prev, dayName, next, open), line, spoken] : [line];

  const el = h('section', { class: 'chart-card' }, title, average, about, chart, legend, ...dayPart, notes, ...(chooser ? [fold] : []), details);

  const index = (): number => vm!.columns.findIndex((c) => c.day === chosen);

  function draw(): void {
    drawn = chart.clientWidth;
    if (!vm || drawn === 0) return; // not on the page yet: the observer calls again
    svg = barsChart(vm, drawn, { chosen: index(), plot: chooser ? 110 : 84 });
    chart.replaceChildren(svg);
  }

  function showDay(): void {
    const i = index();
    const column = vm!.columns[i]!;
    if (!chooser) {
      line.textContent = unbroken(`${dayText(column.day)}: ${column.text}`);
      return;
    }
    dayName.textContent = dayText(column.day);
    line.textContent = unbroken(column.text);
    // aria-disabled keeps the focus on a button that reached the end.
    prev.setAttribute('aria-disabled', String(i === 0));
    next.setAttribute('aria-disabled', String(i === vm!.columns.length - 1));
  }

  function choose(i: number): void {
    const column = vm?.columns[i];
    if (!column) return;
    chooser!.choose(column.day); // marks every card of the tab, this one too
    spoken.textContent = `${dayText(column.day)}: ${column.text}`;
  }

  if (chooser) {
    chart.addEventListener('click', (e) => {
      if (!vm) return;
      const x = e.clientX - chart.getBoundingClientRect().left - GUTTER;
      choose(nearestColumn(columnSlots(vm.columns.length, drawn - GUTTER), x));
    });
  }
  const sized = new ResizeObserver(() => {
    if (chart.clientWidth !== drawn) draw();
  });
  sized.observe(chart);

  return {
    el,
    show(model, day, first) {
      vm = model;
      chosen = day;
      title.textContent = vm.title;
      average.textContent = vm.average?.text ?? '';
      average.hidden = !vm.average;
      about.textContent = vm.about ?? '';
      about.hidden = !vm.about;
      const items = legendItems(vm, first);
      legend.replaceChildren(...items.map((i) => h('li', {}, h('span', { class: `swatch ${i.look}` }), i.text)));
      legend.hidden = items.length === 0;
      notes.replaceChildren(...vm.notes.map((n) => h('p', {}, n)));
      fullDay.replaceChildren(...(vm.fullDay ?? []).map((p) => h('p', {}, p)));
      fold.hidden = !vm.fullDay;
      table.classList.toggle('wide', vm.table.head.length > 4);
      table.replaceChildren(
        h('caption', { class: 'sr-only' }, vm.title),
        h('thead', {}, h('tr', {}, ...vm.table.head.map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, ...vm.table.rows.map(([first, ...rest]) => h('tr', {}, h('th', { scope: 'row' }, first), ...rest.map((c) => h('td', {}, c))))),
      );
      spoken.textContent = '';
      showDay();
      draw();
    },
    mark(day) {
      chosen = day;
      if (!vm) return;
      showDay();
      if (svg) markColumn(svg, vm.columns.length, index());
    },
    dispose: () => sized.disconnect(),
  };
}
