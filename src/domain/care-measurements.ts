import type { Dose, Entry, TemperatureReading } from './types';
import { cToF, fToC } from './units';

export const doseText = (dose: Dose): string => `${dose.value} ${dose.unit === 'ml' ? 'mL' : 'mg'}`;

export function readingValue(reading: TemperatureReading, unit: TemperatureReading['unit']): number {
  if (reading.unit === unit) return reading.value;
  return unit === 'f' ? cToF(reading.value) : fToC(reading.value);
}

export function readingText(reading: TemperatureReading, unit = reading.unit): string {
  return `${readingValue(reading, unit)} °${unit.toUpperCase()}`;
}

type Ordered = Pick<Entry, 'start' | 'id' | 'createdAt'>;

/** Whether `a` comes after `b` in the history lookup's order: event time, then creation time, then ID. */
export function isNewerCare(a: Ordered, b: Ordered): boolean {
  if (a.start !== b.start) return a.start > b.start;
  return a.createdAt !== b.createdAt ? a.createdAt > b.createdAt : a.id > b.id;
}
