// What every chart card shares (design stats-and-charts.md 6): title, average, chart, legend, the line of the
// chosen day, the notes, "What is a full day?" and "Show as a table". What is drawn is the card's `CardKind`: columns
// over days (bars.ts) or rows of days (pattern.ts). It knows nothing of what they mean.
// The chosen day is the tab's: a card is told it, and only the card with the chooser asks for another one (6.1).
import type { DayKey } from '../../domain/types';
import { h } from '../dom';
import { barsChart, columnSlots, dayText, GUTTER, isHollow, markColumn, nearestColumn } from './bars';
import type { BarsVm } from './bars';

export interface LegendItem {
  look: 'p0' | 'p1' | 'hollow' | 'gap' | 'dot' | 'ring' | 'away';
  text: string;
}

/** A line may not break inside a duration such as '3 h 20 min'. */
export const unbroken = (text: string): string => text.replace(/\d+ h \d+ min|\d+ min/g, (d) => d.replaceAll(' ', '\u00a0'));

const filled = new WeakMap<Element, string>();
/** New children only if `data` differs: what stays the same is not replaced under a screen reader. */
export function refill(el: Element, data: unknown, make: () => Node[]): void {
  const key = JSON.stringify(data);
  if (filled.get(el) === key) return;
  filled.set(el, key);
  el.replaceChildren(...make());
}

/** Every mark the chart has, with its words. */
function marksOf(vm: BarsVm): LegendItem[] {
  const items: LegendItem[] = [];
  vm.series.forEach((text, i) => {
    if (vm.columns.some((c) => (c.parts?.[i] ?? 0) > 0)) items.push({ look: `p${i as 0 | 1}`, text });
  });
  if (vm.columns.some((c) => c.parts !== null && isHollow(c.state))) items.push({ look: 'hollow', text: 'not in the average' });
  if (vm.columns.some((c) => c.parts === null)) items.push({ look: 'gap', text: vm.gapText ?? 'nothing logged' });
  if (vm.columns.some((c) => c.away)) items.push({ look: 'away', text: 'away from Home' });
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

export interface ChartFrame<V = BarsVm> {
  el: HTMLElement;
  /** Draws in place: the open folds and the focus stay. `day`: the chosen one. `first`: see `legendItems`. */
  show(vm: V, day: DayKey, first?: V): void;
  /** Moves the mark and changes the lines, from the view model it already has. */
  mark(day: DayKey): void;
  /** Stops watching the width. */
  dispose(): void;
}

/** What a card says around its drawing. */
export interface CardVm {
  title: string;
  average: { text: string } | null;
  about?: string;
  notes: string[];
  fullDay?: string[];
  table: { head: string[]; rows: string[][] };
}

/** What a card draws. A day is named by its place in `days`, oldest first. */
export interface CardKind<V extends CardVm> {
  /** The classes of the chart's box and of its table. */
  box: string;
  table: string;
  /** "What is a full day?" has its place on this card. */
  fold: boolean;
  /** What the card has besides: under its title, and after its table. With `top`, the line about comes before the average. */
  top?: Node[];
  tail?: Node[];
  days(vm: V): readonly { day: DayKey; text: string }[];
  legend(vm: V, first?: V): LegendItem[];
  draw(vm: V, width: number, chosen: number): SVGSVGElement;
  /** Moves the mark of the chosen day in a drawing of `vm`. */
  mark(svg: SVGSVGElement, vm: V, chosen: number): void;
  /** The day under a tap at `x`, `y` of the chart's box. */
  at(vm: V, x: number, y: number, width: number): number;
}

/**
 * With a `chooser` (the first card of a tab) a day can be chosen (a tap, ‹ and ›) and opened; without it a tap does
 * nothing.
 */
export function cardFrame<V extends CardVm>(
  kind: CardKind<V>,
  chooser?: { choose(day: DayKey): void; open(day: DayKey): void },
): ChartFrame<V> {
  let vm: V | null = null;
  let chosen: DayKey | null = null;
  let svg: SVGSVGElement | null = null;
  let drawn = 0;

  const title = h('h2', { class: 'chart-title' });
  const average = h('p', { class: 'chart-average muted' });
  const about = h('p', { class: 'chart-average muted' });
  const chart = h('div', { class: kind.box });
  const legend = h('ul', { class: 'chart-legend' });
  const notes = h('div', { class: 'chart-notes muted' });
  const fullDay = h('div', { class: 'muted' });
  const fold = h('details', { class: 'chart-fold' }, h('summary', {}, 'What is a full day?'), fullDay);
  const table = h('table', { class: kind.table });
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

  const words = kind.top ? [...kind.top, about, average] : [average, about];
  const el = h('section', { class: 'chart-card' }, title, ...words, chart, legend, ...dayPart, notes, ...(chooser && kind.fold ? [fold] : []), details, ...(kind.tail ?? []));

  const index = (): number => kind.days(vm!).findIndex((c) => c.day === chosen);

  function draw(): void {
    drawn = chart.clientWidth;
    if (!vm || drawn === 0) return; // not on the page yet: the observer calls again
    svg = kind.draw(vm, drawn, index());
    chart.replaceChildren(svg);
  }

  function showDay(): void {
    const i = index();
    const days = kind.days(vm!);
    const column = days[i]!;
    if (!chooser) {
      line.textContent = unbroken(`${dayText(column.day)}: ${column.text}`);
      return;
    }
    dayName.textContent = dayText(column.day);
    line.textContent = unbroken(column.text);
    // aria-disabled keeps the focus on a button that reached the end.
    prev.setAttribute('aria-disabled', String(i === 0));
    next.setAttribute('aria-disabled', String(i === days.length - 1));
  }

  function choose(i: number): void {
    const column = vm ? kind.days(vm)[i] : undefined;
    if (!column) return;
    chooser!.choose(column.day); // marks every card of the tab, this one too
    spoken.textContent = `${dayText(column.day)}: ${column.text}`;
  }

  if (chooser) {
    chart.addEventListener('click', (e) => {
      if (!vm) return;
      const box = chart.getBoundingClientRect();
      choose(kind.at(vm, e.clientX - box.left, e.clientY - box.top, drawn));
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
      const items = kind.legend(vm, first);
      legend.replaceChildren(...items.map((i) => h('li', {}, h('span', { class: `swatch ${i.look}` }), i.text)));
      legend.hidden = items.length === 0;
      notes.replaceChildren(...vm.notes.map((n) => h('p', {}, n)));
      fullDay.replaceChildren(...(vm.fullDay ?? []).map((p) => h('p', {}, p)));
      fold.hidden = !vm.fullDay;
      table.classList.toggle('wide', vm.table.head.length > 4);
      refill(table, [model.title, model.table], () => [
        h('caption', { class: 'sr-only' }, model.title),
        h('thead', {}, h('tr', {}, ...model.table.head.map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', {}, ...model.table.rows.map(([first, ...rest]) => h('tr', {}, h('th', { scope: 'row' }, first), ...rest.map((c) => h('td', {}, c))))),
      ]);
      spoken.textContent = '';
      showDay();
      draw();
    },
    mark(day) {
      chosen = day;
      if (!vm) return;
      showDay();
      if (svg) kind.mark(svg, vm, index());
    },
    dispose: () => sized.disconnect(),
  };
}

/** Columns over days. The first card of a tab has the higher plot. */
export function chartFrame(
  chooser?: { choose(day: DayKey): void; open(day: DayKey): void },
  more?: Pick<CardKind<BarsVm>, 'top' | 'tail'>,
): ChartFrame {
  const bars: CardKind<BarsVm> = {
    ...more,
    box: chooser ? 'chart-box' : 'chart-box low',
    table: '',
    fold: true,
    days: (vm) => vm.columns,
    legend: legendItems,
    draw: (vm, width, chosen) => barsChart(vm, width, { chosen, plot: chooser ? 110 : 84 }),
    mark: (svg, vm, chosen) => markColumn(svg, vm.columns.length, chosen),
    at: (vm, x, _y, width) => nearestColumn(columnSlots(vm.columns.length, width - GUTTER), x - GUTTER),
  };
  return cardFrame(bars, chooser);
}
