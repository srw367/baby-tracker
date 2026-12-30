// Weight and height (design outings-and-growth.md 2 and 3, ADR 0051, F-10, F-13): which quantities can be stored, and how
// they read. Pure. A value is stored as entered; only the text is converted and rounded.
import type { Height, Weight } from './types';
import { LB_TO_KG } from './units';

export const CM_PER_IN = 2.54;
/** A pound is 16 ounces and an ounce is shown to 0.1: 160 steps. */
const TENTHS_PER_LB = 160;

const isPositive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const pounds = (w: Weight): number => (w.unit === 'lb' ? w.value : w.value / LB_TO_KG);

/** lb or kg and above 0, and still finite when converted: 1.7e308 lb would read as "Infinity lb NaN oz" (F-10.11). */
export function isWeight(q: unknown): q is Weight {
  if (typeof q !== 'object' || q === null || Array.isArray(q)) return false;
  const w = q as Weight;
  return (w.unit === 'lb' || w.unit === 'kg') && isPositive(w.value) && Number.isFinite(pounds(w) * TENTHS_PER_LB);
}

/** in or cm and above 0, and still finite in the other unit. */
export function isHeight(q: unknown): q is Height {
  if (typeof q !== 'object' || q === null || Array.isArray(q)) return false;
  const h = q as Height;
  return (h.unit === 'in' || h.unit === 'cm') && isPositive(h.value) && Number.isFinite(h.unit === 'in' ? h.value * CM_PER_IN : h.value / CM_PER_IN);
}

/** At most `decimals`, trailing zeros dropped. toFixed, because scaling a very large value would overflow. */
const decimal = (x: number, decimals: number): string => String(Number(x.toFixed(decimals)));

/** A weight as pounds and ounces to 0.1. Rounded to tenths of an ounce first and split after, so there is never "16 oz". */
export function poundsOunces(w: Weight): { lb: number; oz: number } {
  const tenths = Math.round(pounds(w) * TENTHS_PER_LB);
  return { lb: Math.floor(tenths / TENTHS_PER_LB), oz: (tenths % TENTHS_PER_LB) / 10 };
}

/** "12 lb 8 oz" or "5.67 kg"; null for a weight that can't be shown. */
export function weightText(q: unknown, units: 'us' | 'metric'): string | null {
  if (!isWeight(q)) return null;
  if (units === 'metric') return `${decimal(q.unit === 'kg' ? q.value : q.value * LB_TO_KG, 2)} kg`;
  const { lb, oz } = poundsOunces(q);
  return `${lb} lb ${oz} oz`;
}

/** "23.5 in" or "59.7 cm"; null for a height that can't be shown. */
export function heightText(q: unknown, units: 'us' | 'metric'): string | null {
  if (!isHeight(q)) return null;
  if (units === 'metric') return `${decimal(q.unit === 'cm' ? q.value : q.value * CM_PER_IN, 1)} cm`;
  return `${decimal(q.unit === 'in' ? q.value : q.value / CM_PER_IN, 2)} in`;
}
