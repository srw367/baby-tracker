// Medicine and temperature per day (S-11, S-12; design stats-and-charts.md 3, 4.9, 4.10; ADR 0032, decisions 219 and
// 434). Pure. No amount is added up or averaged, and nothing says what comes next (decision 219).
import { isNewerCare, readingValue } from '../care-measurements';
import type { DayKey, MedicineEntry, TemperatureDetails, TemperatureEntry, TemperatureReading, UtcMs } from '../types';
import { round2 } from '../units';
import { byDay, dayStates, isAhead, takesPart } from './days';
import type { DayState, StatsData, StatsDay } from './days';

export interface MedicineDay {
  day: DayKey;
  state: DayState;
  /** The doses that start on the day. */
  doses: number;
}

export interface Medicine {
  /** `id:` and the product id, or `name:` and the name for a dose with no product id, so that neither can be the other. */
  key: string;
  /** The name on the newest dose, as on Home. */
  label: string;
  /**
   * The start of the newest dose up to now among the entries given. For a past range the later doses are not read, so the
   * screen shows an age only when the range ends today (design 4.9).
   */
  lastStart: UtcMs;
  days: MedicineDay[];
}

export interface TemperatureDot {
  start: UtcMs;
  /** In the phone's unit. */
  reading: TemperatureReading;
  method: TemperatureDetails['method'];
  /** At or above the fever line. */
  atOrAbove: boolean;
}

export interface TemperatureDay {
  day: DayKey;
  state: DayState;
  /** By time. */
  readings: TemperatureDot[];
}

interface Doses {
  newest: MedicineEntry;
  all: MedicineEntry[];
}

/** By code unit, so that the order does not depend on the computer's language. */
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The medicines with a dose from the start of the range up to now: the newest dose first, then by name and key. */
function medicineRows(data: StatsData, days: readonly StatsDay[]): Medicine[] {
  // The product, else the name: never merged by a similar name (ADR 0032).
  const byKey = new Map<string, Doses>();
  for (const e of data.entries) {
    if (e.kind !== 'medicine' || !takesPart(e, data.now)) continue;
    const { medicineProductId: id, medicineName: name } = e.details;
    const key = id === null ? `name:${name}` : `id:${id}`;
    const found = byKey.get(key);
    if (!found) byKey.set(key, { newest: e, all: [e] });
    else {
      found.all.push(e);
      if (isNewerCare(e, found.newest)) found.newest = e;
    }
  }

  const states = dayStates(days, data, 'medicine');
  return [...byKey]
    .filter(([, m]) => m.newest.start >= days[0]!.start)
    .sort(
      ([keyA, a], [keyB, b]) =>
        b.newest.start - a.newest.start || compare(a.newest.details.medicineName, b.newest.details.medicineName) || compare(keyA, keyB),
    )
    .map(([key, m]) => {
      const perDay = byDay(days, m.all);
      return {
        key,
        label: m.newest.details.medicineName,
        lastStart: m.newest.start,
        days: days.map((d, i) => ({ day: d.day, state: states[i]!, doses: perDay[i]!.length })),
      };
    });
}

/** `unit` is the phone's. A value stored in it is not rounded, as on Home; the line is compared in °F (design 4.10). */
function temperatureRows(data: StatsData, days: readonly StatsDay[], unit: 'us' | 'metric', feverLine: TemperatureReading): TemperatureDay[] {
  const shownUnit = unit === 'metric' ? 'c' : 'f';
  const fahrenheit = (reading: TemperatureReading): number => round2(readingValue(reading, 'f'));
  const line = fahrenheit(feverLine);
  const readings = data.entries.filter((e): e is TemperatureEntry => e.kind === 'temperature' && takesPart(e, data.now));
  const perDay = byDay(days, readings) as TemperatureEntry[][];
  const states = dayStates(days, data, 'temperature');

  return days.map((d, i) => ({
    day: d.day,
    state: states[i]!,
    readings: perDay[i]!.map(({ start, details }) => ({
      start,
      reading: { value: readingValue(details.reading, shownUnit), unit: shownUnit },
      method: details.method,
      atOrAbove: fahrenheit(details.reading) >= line,
    })),
  }));
}

/** `unit` is the phone's, `feverLine` the line as set. `ahead`: the doses left out only until their time comes. */
export function careFigures(data: StatsData, days: readonly StatsDay[], unit: 'us' | 'metric', feverLine: TemperatureReading) {
  // A medicine entry is never a timer, so one that is not deleted and ahead is left out for that reason alone.
  const ahead = data.entries.filter((e) => e.kind === 'medicine' && e.deleted !== 1 && isAhead(e, data.now)).length;
  return { medicines: medicineRows(data, days), temperature: temperatureRows(data, days, unit, feverLine), ahead };
}
