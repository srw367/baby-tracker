// The 24-hour pattern: one row per day, newest first, midnight to midnight by the home clock (S-04; design
// stats-and-charts.md 4.5 and 6.1, ADR 0084). Gets finished rows and text; works out positions only.
// Sleep is a thick bar, a feed a dot above it: filled for breast and bottle, open for solids. No bar: a dashed line.
import type { DayKey } from '../../domain/types';
import type { CardKind, CardVm, LegendItem } from './frame';
import { s } from './svg';

export interface PatternRow {
  day: DayKey;
  label: string;
  /** Clock minutes, 0 to 1440. */
  bars: { from: number; to: number }[];
  feeds: { at: number; solids: boolean }[];
  /** The clock minute of now, on today's row only. */
  now: number | null;
  /** The line of the chosen day. */
  text: string;
}

export interface PatternVm extends CardVm {
  rows: PatternRow[];
}

/** The hour labels stand above the rows. */
const TOP = 18;
const DAY_MIN = 1440;
const HOURS = ['12 AM', '6 AM', '12 PM', '6 PM'];
/** A short sleep stays visible. */
const LEAST_BAR = 1.5;
/** The open ring of solids is wider than a dot by this, so a dot at or near the same time shows inside it. */
const RING = 2;

/** The width behind "no sleep logged" that the dashed line and the grid don't cross; it starts 3 px before the words. */
const WORDS = 94;

/** `gutter` holds the day's label and the mark of the chosen day, `pad` is the band's room around a row. */
const sizeOf = (rows: number) =>
  rows > 7 ? { pitch: 18, bar: 8, dot: 2.5, gutter: 56, pad: 2 } : { pitch: 27, bar: 12, dot: 3, gutter: 44, pad: 3 };

function legend(vm: PatternVm): LegendItem[] {
  const feeds = vm.rows.flatMap((r) => r.feeds);
  const items: (LegendItem | false)[] = [
    vm.rows.some((r) => r.bars.length > 0) && { look: 'p0', text: 'asleep' },
    feeds.some((f) => !f.solids) && { look: 'dot', text: 'breast or bottle' },
    feeds.some((f) => f.solids) && { look: 'ring', text: 'solids' },
  ];
  return items.filter((i): i is LegendItem => i !== false);
}

/** `row` is the place in the drawing, from the top. */
function markRow(svg: SVGSVGElement, rows: number, row: number): void {
  const { pitch, bar, dot, pad } = sizeOf(rows);
  const top = TOP + row * pitch;
  const band = svg.querySelector('rect.chosen')!;
  // A row's marks reach from 1 px under its top to the foot of the bar.
  band.setAttribute('y', String(top + 1 - pad));
  band.setAttribute('height', String(2 * dot + 2 + bar + 2 * pad));
  const line = svg.querySelector('rect.chosen-line')!;
  line.setAttribute('y', String(top + 1));
  line.setAttribute('height', String(2 * dot + 2 + bar));
  svg.querySelectorAll('g.row').forEach((g, i) => {
    g.classList.toggle('chosen-row', i === row);
    g.querySelector('text.row-label')!.classList.toggle('chosen-day', i === row);
  });
}

function draw(vm: PatternVm, width: number, chosen: number): SVGSVGElement {
  const count = vm.rows.length;
  const { pitch, bar, dot, gutter } = sizeOf(count);
  const right = width - dot - RING - 1; // a ring just before midnight stays whole
  const x = (minute: number) => gutter + (minute / DAY_MIN) * (right - gutter);
  const bottom = TOP + count * pitch;
  const svg = s('svg', { class: 'pattern', width, height: bottom, role: 'img', 'aria-label': vm.title });

  // Behind everything else.
  svg.append(s('rect', { class: 'chosen', x: 0, width, rx: 6 }));
  for (let i = 0; i <= 4; i++) {
    const at = x((i * DAY_MIN) / 4);
    svg.append(s('line', { class: 'grid', x1: at, x2: at, y1: TOP - 3, y2: bottom }));
    if (i < HOURS.length) svg.append(s('text', { x: at, y: 11, 'text-anchor': 'middle' }, HOURS[i]!));
  }

  vm.rows.forEach((r, i) => {
    const top = TOP + i * pitch;
    const barTop = top + 2 * dot + 3;
    const middle = barTop + bar / 2;
    const g = s('g', { class: 'row', 'data-day': r.day });
    g.append(s('text', { class: 'row-label', x: gutter - 8, y: middle + 4, 'text-anchor': 'end' }, r.label));
    const nowX = r.now === null ? null : x(r.now);
    // Where "no sleep logged" starts. On today's row it is left of the line of now; early in the day right of "now";
    // and where neither has room, right of the line, with "now" on the other side of it.
    let from = gutter + 8;
    let nowLeft = false;
    if (r.bars.length === 0) {
      if (nowX !== null && nowX < from - 3 + WORDS + 1) {
        nowLeft = nowX + 34 - 3 + WORDS > right;
        from = nowX + (nowLeft ? 6 : 34);
      }
      g.append(s('line', { class: 'no-sleep', x1: gutter, x2: nowLeft ? nowX! - 30 : (nowX ?? right), y1: middle, y2: middle }));
      // Before the feeds, so that it cuts none of them.
      g.append(s('rect', { class: 'behind', x: from - 3, y: middle - 7, width: WORDS, height: 14 }));
    }
    for (const b of r.bars) {
      g.append(s('rect', { class: 'sleep', x: x(b.from), y: barTop, width: Math.max(LEAST_BAR, x(b.to) - x(b.from)), height: bar, rx: 2 }));
    }
    for (const f of r.feeds) {
      const size = f.solids ? dot + RING : dot;
      g.append(s('circle', { class: f.solids ? 'feed solids' : 'feed', cx: x(f.at), cy: top + dot + 1, r: size }));
    }
    if (nowX !== null) {
      g.append(s('line', { class: 'now', x1: nowX, x2: nowX, y1: top, y2: barTop + bar + 1 }));
      // Right of the line there is nothing logged yet. Near midnight there is no room for the word there, and left of
      // the line it would be on the day's sleep: it goes up beside the hours (today is the top row).
      const after = nowX + 30 <= width;
      const at: Record<string, string | number> = nowLeft
        ? { x: nowX - 4, y: middle + 4, 'text-anchor': 'end' }
        : after
          ? { x: nowX + 4, y: middle + 4 }
          : { x: width, y: top - TOP + 11, 'text-anchor': 'end' };
      g.append(s('text', at, 'now'));
    }
    if (r.bars.length === 0) g.append(s('text', { x: from, y: middle + 4 }, 'no sleep logged'));
    svg.append(g);
  });

  svg.append(s('rect', { class: 'chosen-line', x: gutter - 5, width: 3 }));
  // `chosen` counts from the oldest day, the drawing from the newest.
  markRow(svg, count, count - 1 - chosen);
  return svg;
}

export const patternCard: CardKind<PatternVm> = {
  box: 'chart-box rows',
  table: 'lines',
  fold: false, // it is on the averages card
  days: (vm) => [...vm.rows].reverse(),
  legend,
  draw,
  mark: (svg, vm, chosen) => markRow(svg, vm.rows.length, vm.rows.length - 1 - chosen),
  at(vm, _x, y) {
    const row = Math.floor((y - TOP) / sizeOf(vm.rows.length).pitch);
    return vm.rows.length - 1 - Math.min(Math.max(row, 0), vm.rows.length - 1);
  },
};
