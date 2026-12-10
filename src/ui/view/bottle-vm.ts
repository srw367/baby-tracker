// Bottle view model (design entry-logging-ui 4.5, 6.3). Pure. A bottle is a point in time with a required amount
// and a milk type; the amount is stored as typed, in its own unit (conversion only for the prefill, F-13.9).
import { BOTTLE_MAX } from '../../domain/limits';
import type { BottleFeed, FeedEntry } from '../../domain/types';
import type { Issue } from '../../domain/validate';
import type { NewEntryInput } from '../../repo/entries';
import { normalizeComment } from '../../domain/text';
import { convertVolume } from '../../domain/units';
import { resolveTime } from './time-vm';
import type { FormState } from './entry-form-vm';
import type { LocationRef } from '../../domain/types';

export type Milk = BottleFeed['milk'];
export type VolumeUnit = BottleFeed['amount']['unit'];
export type VolumeInput = { unit: 'oz'; step: 0.5; min: 0.5; max: 32 } | { unit: 'ml'; step: 10; min: 5; max: 1000 };

export const MILK_TEXT: Record<Milk, string> = { breast_milk: 'breast milk', formula: 'formula' };

export function volumeInput(units: 'us' | 'metric'): VolumeInput {
  return units === 'metric' ? { unit: 'ml', step: 10, min: 5, max: BOTTLE_MAX.ml } : { unit: 'oz', step: 0.5, min: 0.5, max: BOTTLE_MAX.oz };
}
const spec = (unit: VolumeUnit): VolumeInput => volumeInput(unit === 'ml' ? 'metric' : 'us');

const NUMBER = /^-?(\d+\.?\d*|\.\d+)$/;

/** "4", "4.5" and "4,5" are numbers; blank is "required"; anything else is an issue. Never echoes the text. */
export function parseAmount(text: string, unit: VolumeUnit): { value: number } | { issue: Issue } {
  const s = spec(unit);
  return parseVolumeText(text, s.min, s.max);
}

/** The shared parser: bottles and solids differ only in their limits (solids.md 3). */
export function parseVolumeText(text: string, min: number, max: number): { value: number } | { issue: Issue } {
  const t = text.trim();
  if (t === '') return { issue: { field: 'details.amount', code: 'required' } };
  const norm = t.replace(',', '.');
  if (!NUMBER.test(norm)) return { issue: { field: 'details.amount', code: 'bad-value' } };
  const value = Number(norm);
  if (!Number.isFinite(value) || value < min || value > max) {
    return { issue: { field: 'details.amount.value', code: 'out-of-range' } };
  }
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-7) {
    return { issue: { field: 'details.amount.value', code: 'too-many-decimals' } };
  }
  return { value };
}

export function checkBottle(d: { milk: Milk | null; amountText: string }, unit: VolumeUnit): Issue[] {
  const issues: Issue[] = [];
  const a = parseAmount(d.amountText, unit);
  if ('issue' in a) issues.push(a.issue);
  if (d.milk !== 'breast_milk' && d.milk !== 'formula') issues.push({ field: 'details.milk', code: 'bad-value' });
  return issues;
}

/** One stepper tap on the amount text: blank or unreadable text starts at 4 oz / 90 ml, then it moves by the unit's step, clamped. */
export function stepAmount(text: string, dir: 1 | -1, unit: VolumeUnit): string {
  const s = spec(unit);
  const a = parseAmount(text, unit);
  const start = unit === 'ml' ? 90 : 4;
  const value = 'value' in a ? a.value + dir * s.step : dir > 0 ? start : s.min;
  return String(Math.min(s.max, Math.max(s.min, Math.round(value * 100) / 100)));
}

function bottleInput(details: BottleFeed, state: FormState, location: LocationRef): NewEntryInput {
  const start = resolveTime(state.time);
  return {
    kind: 'feed',
    details: { method: 'bottle', milk: details.milk, amount: { value: details.amount.value, unit: details.amount.unit } },
    ...(start !== undefined ? { start } : {}),
    location,
    comment: normalizeComment(state.comment),
  };
}

export function buildBottleInput(d: { milk: Milk; amount: BottleFeed['amount'] }, state: FormState, location: LocationRef): NewEntryInput {
  return bottleInput({ method: 'bottle', milk: d.milk, amount: d.amount }, state, location);
}

function bottleOf(last: FeedEntry): BottleFeed {
  if (last.details.method !== 'bottle') throw new Error('not a bottle');
  return last.details;
}

/** Milk and amount copied exactly; the time, location and comment are the chooser's. */
export function buildRepeatBottleInput(last: FeedEntry, state: FormState, location: LocationRef): NewEntryInput {
  return bottleInput(bottleOf(last), state, location);
}

export function repeatBottleLabel(last: FeedEntry): string {
  const b = bottleOf(last);
  return `Repeat last bottle · ${b.amount.value} ${b.amount.unit} ${MILK_TEXT[b.milk]}`;
}

/**
 * The Bottle... form starts from the last bottle. Same unit: the amount is copied exactly. Other unit (F-13.9):
 * converted, rounded to the form's step (half up) and clamped to its min/max.
 */
export function prefillBottle(last: FeedEntry | undefined, unit: VolumeUnit): { milk: Milk | null; amountText: string } {
  if (!last || last.details.method !== 'bottle') return { milk: null, amountText: '' };
  const b = last.details;
  if (b.amount.unit === unit) return { milk: b.milk, amountText: String(b.amount.value) };
  const s = spec(unit);
  const v = convertVolume(b.amount, unit).value;
  const stepped = Math.floor(v / s.step + 0.5) * s.step;
  return { milk: b.milk, amountText: String(Math.min(s.max, Math.max(s.min, Math.round(stepped * 100) / 100))) };
}
