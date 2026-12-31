// What every chart card shares (design stats-and-charts.md 6): title, average, chart, legend, the line of the
// chosen day, the notes and "Show as a table". It knows nothing of what the columns mean.
import type { DayKey } from '../../domain/types';
import { h } from '../dom';
import { barsChart, columnSlots, dayText, GUTTER, isHollow, nearestColumn } from './bars';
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
  /** Draws in place: the chosen day, the open table and the focus stay. `first`: see `legendItems`. */
  show(vm: BarsVm, first?: BarsVm): void;
  /** Stops watching the width. */
  dispose(): void;
}

/** With `openDay` a day can be chosen (a tap, ‹ and ›) and opened; without it the chart is lower and only drawn. */
export function chartFrame({ openDay }: { openDay?: (day: DayKey) => void } = {}): ChartFrame {
  let vm: BarsVm | null = null;
  let picked: DayKey | null = null; // null: the newest day before today
  let drawn = 0;

  const title = h('h2', { class: 'chart-title' });
  const average = h('p', { class: 'chart-average muted' });
  const about = h('p', { class: 'chart-average muted' });
  const chart = h('div', { class: openDay ? 'chart-box' : 'chart-box low' });
  const legend = h('ul', { class: 'chart-legend' });
  const notes = h('div', { class: 'chart-notes muted' });
  const table = h('table');
  const details = h('details', { class: 'chart-table' }, h('summary', {}, 'Show as a table'), table);

  const button = (label: string, text: string, onTap: () => void) => {
    const b = h('button', { type: 'button', class: 'btn', 'aria-label': label }, text);
    b.addEventListener('click', onTap);
    return b;
  };
  const prev = button('Earlier day', '‹', () => choose(index() - 1));
  const next = button('Later day', '›', () => choose(index() + 1));
  const open = button('Open day', 'Open day', () => openDay!(vm!.columns[index()]!.day));
  const dayName = h('span', { class: 'day-name' });
  const line = h('p', { class: 'day-line' });
  const spoken = h('p', { class: 'sr-only', 'aria-live': 'polite' }); // filled only when the parent chooses
  const chooser = openDay ? [h('div', { class: 'day-pick' }, prev, dayName, next, open), line, spoken] : [];

  const el = h('section', { class: 'chart-card' }, title, average, about, chart, legend, ...chooser, notes, details);

  function index(): number {
    const columns = vm!.columns;
    const found = columns.findIndex((c) => c.day === picked);
    if (found >= 0) return found;
    // Today is the last column of a range that has it, so this is the day before.
    const last = columns.length - 1;
    return last > 0 && columns[last]!.state === 'today' ? last - 1 : last;
  }

  function draw(): void {
    drawn = chart.clientWidth;
    if (!vm || drawn === 0) return; // not on the page yet: the observer calls again
    chart.replaceChildren(barsChart(vm, drawn, openDay ? { chosen: index() } : { plot: 84 }));
  }

  function showDay(): void {
    const i = index();
    dayName.textContent = dayText(vm!.columns[i]!.day);
    line.textContent = unbroken(vm!.columns[i]!.text);
    // aria-disabled keeps the focus on a button that reached the end.
    prev.setAttribute('aria-disabled', String(i === 0));
    next.setAttribute('aria-disabled', String(i === vm!.columns.length - 1));
  }

  function choose(i: number): void {
    const column = vm?.columns[i];
    if (!column) return;
    picked = column.day;
    draw();
    showDay();
    spoken.textContent = `${dayText(column.day)}: ${column.text}`;
  }

  if (openDay) {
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
    show(model, first) {
      vm = model;
      title.textContent = vm.title;
      average.textContent = vm.average?.text ?? '';
      average.hidden = !vm.average;
      about.textContent = vm.about ?? '';
      about.hidden = !vm.about;
      const items = legendItems(vm, first);
      legend.replaceChildren(...items.map((i) => h('li', {}, h('span', { class: `swatch ${i.look}` }), i.text)));
      legend.hidden = items.length === 0;
      notes.replaceChildren(...vm.notes.map((n) => h('p', {}, n)));
      table.classList.toggle('wide', vm.table.head.length > 4);
      table.replaceChildren(
        h('caption', { class: 'sr-only' }, vm.title),
        h('thead', {}, h('tr', {}, ...vm.table.head.map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, ...vm.table.rows.map(([first, ...rest]) => h('tr', {}, h('th', { scope: 'row' }, first), ...rest.map((c) => h('td', {}, c))))),
      );
      spoken.textContent = '';
      if (openDay) showDay();
      draw();
    },
    dispose: () => sized.disconnect(),
  };
}
