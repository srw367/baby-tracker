// Columns over days: up to 92, each with one or two parts, 3 grid lines and the average
// (design stats-and-charts.md 6, ADR 0083). Gets finished columns and text; works out positions only.
// Solid: in the average. Outline: shown but not in it. Dashed band: nothing logged. Short mark: a real zero, outlined if not in the average.
import type { DayState } from '../../domain/stats/days';
import type { DayKey } from '../../domain/types';
import { s } from './svg';

export type BarUnit = 'time' | 'count' | 'volume' | 'scale'; // scale: a value of 1 to 5

export interface BarsVm {
  title: string;
  unit: BarUnit; // time: parts and average are milliseconds
  // parts bottom up; null is a gap. away: a sign above the column (a night away from Home).
  columns: { day: DayKey; state: DayState; parts: number[] | null; text: string; away?: boolean }[];
  tone?: 'p1'; // the colour of the bars, if not that of their part
  series: string[]; // the name of each part, for the legend; none: no legend but for `marks` or a gap with `gapText`
  marks?: boolean; // without series names: the legend still explains the hollow bar and the dashed box
  about?: string; // a line under the average that says what is counted
  fullDay?: string[]; // the paragraphs of "What is a full day?"; only the first card of a tab has them
  gapText?: string; // what the legend calls the dashed box, if not 'nothing logged'
  average: { value?: number; text: string } | null; // without a value: words only, no line
  notes: string[];
  table: { head: string[]; rows: string[][] };
}

/** A `none` day has a bar only for what runs into it from the day before, which is in no average. */
export const isHollow = (state: DayState): boolean =>
  state === 'today' || state === 'first' || state === 'partial' || state === 'none';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// A day key is a calendar day, so it is read and written in UTC whatever the phone's zone.
export const weekday = (day: DayKey): string => WEEKDAYS[new Date(`${day}T00:00Z`).getUTCDay()]!;
const monthDay = (day: DayKey): string => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8))}`;
/** 'Tue, Dec 29'. */
export const dayText = (day: DayKey): string => `${weekday(day)}, ${monthDay(day)}`;

const HOUR = 3_600_000;
const SCALE = [0, 1, 3, 5];
const STEPS: Record<Exclude<BarUnit, 'scale'>, number[]> = {
  time: [0.25, 0.5, 1, 2, 4, 5, 8, 10, 20, 50, 100].map((h) => h * HOUR),
  count: [1, 2, 4, 5, 10, 20, 50, 100, 200, 500, 1000],
  volume: [0.5, 1, 2, 4, 5, 10, 20, 50, 100, 200, 500, 1000, 2000],
};

/** The labelled values from 0 up to at least `max`: 2 or 3 even steps. */
export function axisSteps(max: number, unit: BarUnit): number[] {
  if (unit === 'scale') return [...SCALE];
  const top = max > 0 ? max : unit === 'time' ? 2 * HOUR : 2;
  const step = STEPS[unit].find((v) => Math.ceil(top / v) <= 3) ?? STEPS[unit].at(-1)!;
  return Array.from({ length: Math.max(2, Math.ceil(top / step)) + 1 }, (_, i) => i * step);
}

const SPACE = 1.5; // between night and nap
const ZERO_MARK = 3;
const SIGN = 7; // the height of the sign of a column away from Home

/** A zero that is in no average: an outlined box, higher than the mark, so that it has a hole. */
const ZERO_BOX = 4;

/** An outlined part of a minute or two is all outline: this high it has a hole and is higher than the box of a zero. */
const LEAST_OUTLINED = 6;

/**
 * The place of each part, bottom up, on an axis from 0 to `top` that is `height` px high. A part above 0 is at least
 * `least` px high; the parts on it move up.
 */
export function stack(parts: readonly number[], top: number, height: number, least = 0): { y: number; height: number }[] {
  const zero = parts.every((p) => p <= 0);
  let below = 0;
  let lift = 0;
  return parts.map((p, i) => {
    if (zero && i === 0) return { y: height - ZERO_MARK, height: ZERO_MARK };
    const bottom = height - (below / top) * height - (below > 0 && p > 0 ? SPACE : 0) - lift;
    below += Math.max(0, p);
    const y = height - (below / top) * height - lift;
    if (p <= 0) return { y, height: 0 };
    const more = Math.max(0, least - (bottom - y));
    lift += more;
    return { y: y - more, height: Math.max(1, bottom - y + more) };
  });
}

export interface Slot {
  x: number;
  width: number;
}

export function columnSlots(count: number, width: number): Slot[] {
  const step = width / count;
  const bar = Math.min(24, step * (count > 10 ? 0.7 : 0.52));
  return Array.from({ length: count }, (_, i) => ({ x: step * i + (step - bar) / 2, width: bar }));
}

export function nearestColumn(slots: readonly Slot[], x: number): number {
  const off = (slot: Slot) => Math.abs(slot.x + slot.width / 2 - x);
  return slots.reduce((best, slot, i) => (off(slot) < off(slots[best]!) ? i : best), 0);
}

/** The room left of the plot for the axis labels. */
export const GUTTER = 30;
const TOP = 16;
const BOTTOM = 24;
/** The line under the axis that marks the chosen day: never narrower, also with 92 columns. */
const LEAST_LINE = 8;

/** The columns of a chart that is `width` px wide, right of the axis labels. */
const slotsIn = (count: number, width: number): Slot[] =>
  columnSlots(count, width - GUTTER).map((slot) => ({ x: slot.x + GUTTER, width: slot.width }));

/**
 * Puts the mark of the chosen day on column `chosen` of a chart drawn with one: the band behind it, the line under the
 * axis and the bold label where it has one. The line carries the mark; the band alone is too faint (S-20, N-02).
 */
export function markColumn(svg: SVGSVGElement, count: number, chosen: number): void {
  const width = Number(svg.getAttribute('width'));
  const picked = slotsIn(count, width)[chosen];
  if (!picked) return;
  const centre = picked.x + picked.width / 2;
  const band = Math.max(picked.width + 4, (width - GUTTER) / count - 5);
  const line = Math.max(LEAST_LINE, band);
  const place = (cls: string, x: number, w: number) => {
    const rect = svg.querySelector(`rect.${cls}`)!;
    rect.setAttribute('x', String(x));
    rect.setAttribute('width', String(w));
  };
  place('chosen', centre - band / 2, band);
  place('chosen-line', Math.min(Math.max(centre - line / 2, GUTTER), width - line), line);
  svg.querySelector('text.chosen-day')?.removeAttribute('class');
  svg.querySelector(`text[data-column="${chosen}"]`)?.setAttribute('class', 'chosen-day');
}

/** A box with rounded top corners; radius 0 gives square ones. */
function box(x: number, y: number, w: number, h: number, radius: number): string {
  const r = Math.min(radius, w / 2, h);
  return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
}

const axisText = (v: number, unit: BarUnit): string =>
  unit !== 'time' ? String(v) : v % HOUR === 0 ? `${v / HOUR}h` : `${v / 60_000}m`;

/** `chosen` is the column to mark, `plot` the height of the axis in px. */
export function barsChart(vm: BarsVm, width: number, { chosen = -1, plot = 110 } = {}): SVGSVGElement {
  const base = TOP + plot;
  const slots = slotsIn(vm.columns.length, width);
  const totals = vm.columns.map((c) => (c.parts ?? []).reduce((a, b) => a + b, 0));
  const steps = axisSteps(Math.max(0, vm.average?.value ?? 0, ...totals), vm.unit);
  const top = steps.at(-1)!;
  const y = (v: number) => base - (v / top) * plot;
  const name = vm.average ? `${vm.title}. ${vm.average.text.replaceAll('\u00a0', ' ')}` : vm.title;
  const svg = s('svg', { class: 'bars', width, height: base + BOTTOM, role: 'img', 'aria-label': name });
  const text = (content: string, x: number, at: number, anchor: string, attrs: Record<string, number> = {}) =>
    svg.append(s('text', { x, y: at, 'text-anchor': anchor, ...attrs }, content));

  const marked = slots[chosen] !== undefined;
  // Behind everything else.
  if (marked) svg.append(s('rect', { class: 'chosen', y: 0, height: base + BOTTOM - 1, rx: 6 }));
  for (const v of steps) {
    svg.append(s('line', { class: 'grid', x1: GUTTER, x2: width, y1: y(v), y2: y(v) }));
    text(axisText(v, vm.unit), GUTTER - 6, y(v) + 4, 'end');
  }

  let lastLabel = -Infinity;
  vm.columns.forEach((c, i) => {
    const { x, width: w } = slots[i]!;
    const centre = x + w / 2;
    let highestY = TOP - 7; // the top of what is drawn in the column: a gap's box
    if (c.parts === null) {
      // One box from the first to the last day of a run of gaps, drawn at its first day.
      if (i === 0 || vm.columns[i - 1]!.parts !== null) {
        let last = i;
        while (vm.columns[last + 1]?.parts === null) last += 1;
        const to = slots[last]!;
        svg.append(s('rect', { class: 'gap', x, y: TOP - 7, width: to.x + to.width - x, height: plot + 7 }));
      }
    } else {
      const hollow = isHollow(c.state);
      const zeroBox = hollow && totals[i] === 0;
      const marks = zeroBox ? [{ y: plot - ZERO_BOX, height: ZERO_BOX }] : stack(c.parts, top, plot, hollow ? LEAST_OUTLINED : 0);
      const highest = marks.reduce((found, m, p) => (m.height > 0 ? p : found), 0);
      marks.forEach((m, p) => {
        if (m.height === 0) return;
        const inset = zeroBox ? 0.5 : hollow ? 0.75 : 0; // half the line, so the outline stays inside the column
        const radius = zeroBox ? 1 : p === highest ? 4 : 0;
        const d = box(x + inset, TOP + m.y + inset, w - 2 * inset, Math.max(0.5, m.height - 2 * inset), radius);
        svg.append(s('path', { class: `bar ${vm.tone ?? `p${p}`}${hollow ? ' hollow' : ''}${zeroBox ? ' zero' : ''}`, d }));
      });
      highestY = TOP + Math.min(...marks.map((m) => m.y));
      if (totals[i] === 0 && w >= 16) text('0', centre, base - 7, 'middle');
    }
    if (c.away) {
      // A triangle just above, narrow enough that two neighbours of 30 stay apart.
      const half = Math.max(6, Math.min(9, (width - GUTTER) / slots.length - 1.5)) / 2;
      const foot = highestY - 2;
      svg.append(s('path', { class: 'away', d: `M${centre} ${foot - SIGN}L${centre + half} ${foot}H${centre - half}Z` }));
    }
    const week = slots.length <= 10;
    if ((week || weekday(c.day) === 'Mon') && (week || centre - lastLabel >= 44)) {
      lastLabel = centre;
      const atEnd = !week && centre + 22 > width; // a date near the edge ends there
      text(week ? weekday(c.day) : monthDay(c.day), atEnd ? width : centre, base + 17, atEnd ? 'end' : 'middle', { 'data-column': i });
    }
  });

  if (vm.average?.value !== undefined) {
    svg.append(s('line', { class: 'average', x1: GUTTER, x2: width, y1: y(vm.average.value), y2: y(vm.average.value) }));
  }
  if (marked) {
    svg.append(s('rect', { class: 'chosen-line', y: base + 2, height: 3 }));
    markColumn(svg, slots.length, chosen);
  }
  return svg;
}
