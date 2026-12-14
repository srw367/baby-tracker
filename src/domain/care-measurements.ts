import type { Dose, TemperatureReading } from './types';
import { cToF, fToC } from './units';

export const doseText = (dose: Dose): string => `${dose.value} ${dose.unit === 'ml' ? 'mL' : 'mg'}`;

export function readingValue(reading: TemperatureReading, unit: TemperatureReading['unit']): number {
  if (reading.unit === unit) return reading.value;
  return unit === 'f' ? cToF(reading.value) : fToC(reading.value);
}

export function readingText(reading: TemperatureReading, unit = reading.unit): string {
  return `${readingValue(reading, unit)} °${unit.toUpperCase()}`;
}
