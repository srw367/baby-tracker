// The temperature form's check for typing and unit mistakes (#123, PO 2026-12-23). The range is wide on purpose.
// Form entry only: never part of record validation, import or export. It says nothing about what a reading means.
import type { TemperatureReading } from '../../domain/types';

type Unit = TemperatureReading['unit'];
const RANGE: Record<Unit, readonly [number, number]> = { f: [86, 113], c: [30, 45] };
const inRange = (value: number, unit: Unit): boolean => value >= RANGE[unit][0] && value <= RANGE[unit][1];

/** '' when the reading may be saved. It is judged in its own unit, unrounded, and the message is in that unit. */
export function readingRefusal({ value, unit }: TemperatureReading): string {
  if (inRange(value, unit)) return '';
  const [low, high] = RANGE[unit];
  const text = `Check the reading. It must be between ${low} and ${high} °${unit.toUpperCase()}.`;
  return inRange(value, unit === 'f' ? 'c' : 'f') ? `${text} Is the unit right?` : text;
}
