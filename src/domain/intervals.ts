// Interval sums for the day, night and outing figures (ADR 0079; design stats-and-charts.md 4.1). Pure.
import type { Bounds } from '../time/days';

/** Sorted by start; intervals that overlap or touch become one. A zero-length one that stands alone stays. */
export function merge(list: Bounds[]): Bounds[] {
  const out: Bounds[] = [];
  for (const iv of [...list].sort((a, b) => a.start - b.start)) {
    const top = out[out.length - 1];
    if (top && iv.start <= top.end) top.end = Math.max(top.end, iv.end);
    else out.push({ start: iv.start, end: iv.end });
  }
  return out;
}

/** The parts inside `to`; empty parts are dropped. */
export function clip(list: Bounds[], to: Bounds): Bounds[] {
  return list.map((iv) => ({ start: Math.max(iv.start, to.start), end: Math.min(iv.end, to.end) })).filter((iv) => iv.end > iv.start);
}

/** What is left of `list` without `cuts`; `cuts` must be merged. */
export function subtract(list: Bounds[], cuts: Bounds[]): Bounds[] {
  const out: Bounds[] = [];
  for (const iv of list) {
    let from = iv.start;
    for (const c of cuts) {
      if (c.end <= from || c.start >= iv.end) continue;
      if (c.start > from) out.push({ start: from, end: c.start });
      from = c.end;
    }
    if (from < iv.end) out.push({ start: from, end: iv.end });
  }
  return out;
}

/** Summed length; merge first if the intervals can overlap. */
export function total(list: Bounds[]): number {
  return list.reduce((sum, iv) => sum + (iv.end - iv.start), 0);
}
