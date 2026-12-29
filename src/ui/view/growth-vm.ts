// The weight and height form (design outings-and-growth.md 3, F-10, F-13): its boxes, what Save refuses and the
// "last reading" lines. Pure. No text here says what a value means.
import { heightText, poundsOunces, weightText } from '../../domain/growth';
import type { GrowthDetails, GrowthEntry, Height, IanaZone, UtcMs, Weight } from '../../domain/types';
import { careAgedTimeText } from './care-time-vm';
import { decimal, numberHint } from './number-text';

export type GrowthUnits = { weight: Weight['unit']; height: Height['unit'] };
/** `weight` is the lb or the kg box; `ounces` stays '' with kg. */
export type GrowthBoxes = { weight: string; ounces: string; height: string };
type Setting = 'us' | 'metric';

/** A stored value keeps its unit; a new or missing one takes the Settings unit. */
export function growthUnits(setting: Setting, stored?: GrowthDetails): GrowthUnits {
  return {
    weight: stored?.weight?.unit ?? (setting === 'metric' ? 'kg' : 'lb'),
    height: stored?.height?.unit ?? (setting === 'metric' ? 'cm' : 'in'),
  };
}

/** The number of a formatted value, without its unit. */
const numberOf = (text: string | null): string => text?.split(' ')[0] ?? '';

/** The box texts of an edit, rounded as the value reads; '' for a missing one. */
export function growthBoxes({ weight, height }: GrowthDetails): GrowthBoxes {
  const pounds = weight?.unit === 'lb' ? poundsOunces(weight) : undefined;
  return {
    weight: pounds ? String(pounds.lb) : numberOf(weightText(weight, 'metric')),
    ounces: pounds ? String(pounds.oz) : '',
    height: numberOf(heightText(height, height?.unit === 'cm' ? 'metric' : 'us')),
  };
}

type Unit = Weight['unit'] | Height['unit'];
/** What the form accepts for a new or changed value, limits included (F-10). Stored and imported values are not limited. */
const RANGE: Record<Unit, readonly [number, number]> = { lb: [2, 60], kg: [1, 27], in: [10, 48], cm: [25, 122] };
const OTHER: Record<Unit, Unit> = { lb: 'kg', kg: 'lb', in: 'cm', cm: 'in' };
const inRange = (value: number, unit: Unit): boolean => value >= RANGE[unit][0] && value <= RANGE[unit][1];

/** `typed` is the number in the box, which the unit question is about: with ounces, the pounds alone. */
function rangeRefusal(what: 'weight' | 'height', value: number, typed: number, unit: Unit): string {
  if (inRange(value, unit)) return '';
  const [low, high] = RANGE[unit];
  const text = `Check the ${what}. It must be between ${low} and ${high} ${unit}.`;
  return inRange(typed, OTHER[unit]) ? `${text} Is the unit right?` : text;
}

type Read<T> = { value: T | null } | { error: string };

function readWeight(boxes: GrowthBoxes, unit: Weight['unit']): Read<Weight> {
  const { weight, ounces } = boxes;
  if (weight === '') return ounces === '' ? { value: null } : { error: 'Enter the pounds.' };
  const typed = decimal(weight);
  if (Number.isNaN(typed)) return { error: numberHint(weight) };
  if (ounces !== '' && !Number.isInteger(typed)) return { error: 'With ounces, enter whole pounds.' };
  let value = typed;
  if (ounces !== '') {
    const oz = decimal(ounces);
    if (Number.isNaN(oz)) return { error: numberHint(ounces) };
    if (oz < 0 || oz >= 16) return { error: 'Ounces must be less than 16.' };
    value += oz / 16;
  }
  const error = rangeRefusal('weight', value, typed, unit);
  return error ? { error } : { value: { value, unit } };
}

function readHeight(text: string, unit: Height['unit']): Read<Height> {
  if (text === '') return { value: null };
  const value = decimal(text);
  if (Number.isNaN(value)) return { error: numberHint(text) };
  const error = rangeRefusal('height', value, value, unit);
  return error ? { error } : { value: { value, unit } };
}

/**
 * The details to save, or the first thing wrong in the order pounds, ounces (or kg), height. With `stored` (an edit), a
 * measurement whose boxes are as growthBoxes gave them keeps its stored number and is not range-checked.
 */
export function checkGrowth(boxes: GrowthBoxes, units: GrowthUnits, stored?: GrowthDetails): { details: GrowthDetails } | { error: string } {
  const shown = stored && growthBoxes(stored);
  const weight: Read<Weight> = stored?.weight && boxes.weight === shown!.weight && boxes.ounces === shown!.ounces
    ? { value: stored.weight } : readWeight(boxes, units.weight);
  if ('error' in weight) return weight;
  const height: Read<Height> = stored?.height && boxes.height === shown!.height ? { value: stored.height } : readHeight(boxes.height, units.height);
  if ('error' in height) return height;
  if (weight.value === null && height.value === null) return { error: 'Enter a weight, a height, or both.' };
  return { details: { weight: weight.value, height: height.value } };
}

/** "Last weight · Dec 3, 10:00 AM · 20 days ago · 12 lb 8 oz", with the age rule of the temperature form. */
export function lastGrowthText(measure: 'weight' | 'height', entry: GrowthEntry, setting: Setting, homeZone: IanaZone, now: UtcMs, phoneZone?: IanaZone): string {
  const value = measure === 'weight' ? weightText(entry.details.weight, setting) : heightText(entry.details.height, setting);
  return [`Last ${measure}`, careAgedTimeText(entry, homeZone, now, phoneZone), value].filter(Boolean).join(' · ');
}
