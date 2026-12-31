// #283 piece 2: isNamedZone keeps a small cache by zone name (S-01, D-10; design stats-and-charts.md 3.3).
// The same answers as before, no second formatter for a name just checked, at most 200 names.
import { describe, expect, test } from 'vitest';
import { isNamedZone, isValidZone } from '../../../src/time/zones';

/** Runs `run` and counts the Intl.DateTimeFormat objects built meanwhile. */
function formattersBuilt(run: () => void): number {
  const Real = Intl.DateTimeFormat;
  let built = 0;
  function Counting(...args: ConstructorParameters<typeof Intl.DateTimeFormat>) {
    built += 1;
    return new Real(...args);
  }
  Intl.DateTimeFormat = Counting as unknown as typeof Intl.DateTimeFormat;
  try {
    run();
  } finally {
    Intl.DateTimeFormat = Real;
  }
  return built;
}

describe('S-01.9 the zone cache', () => {
  test.each(['America/New_York', 'america/new_york', 'Asia/Kolkata', 'Europe/London', 'UTC'])('S-01.9 %s is a zone, asked twice', (zone) => {
    expect([isNamedZone(zone), isNamedZone(zone)]).toEqual([true, true]);
    expect(isValidZone(zone)).toBe(true);
  });

  test.each(['Mars/Olympus', 'America/Nowhere', '', ' America/New_York', 'constructor', '__proto__', 'toString', 'hasOwnProperty'])(
    'S-01.9 "%s" is no zone, asked twice',
    (zone) => {
      expect([isNamedZone(zone), isNamedZone(zone)]).toEqual([false, false]);
      expect(isValidZone(zone)).toBe(false);
    },
  );

  test('S-01.9 offsets are still no named zone but a valid one, and other values are neither', () => {
    for (const zone of ['+05:45', '-0330']) {
      expect([isNamedZone(zone), isNamedZone(zone), isValidZone(zone)]).toEqual([false, false, true]);
    }
    for (const value of [undefined, null, 42, {}, ['UTC']]) {
      expect(isNamedZone(value as string)).toBe(false);
    }
  });

  test('S-01.9 a name checked before builds no formatter, for a right and a wrong name', () => {
    isNamedZone('America/Denver');
    isNamedZone('Nowhere/Twice');
    let answers: boolean[] = [];
    const built = formattersBuilt(() => {
      answers = [isNamedZone('America/Denver'), isNamedZone('Nowhere/Twice')];
    });
    expect(answers).toEqual([true, false]);
    expect(built).toBe(0);
  });

  test('S-01.9 the cache holds at most 200 names and still answers right', () => {
    isNamedZone('America/Chicago');
    expect(formattersBuilt(() => isNamedZone('America/Chicago'))).toBe(0);

    const names = Array.from({ length: 201 }, (_, i) => `No/Zone${i}`);
    for (const name of names) isNamedZone(name);
    let wrong = 0;
    const built = formattersBuilt(() => {
      for (const name of names) if (isNamedZone(name)) wrong += 1;
    });
    expect(wrong).toBe(0);
    expect(built).toBeGreaterThan(0); // 201 names can't all be held
    expect(isNamedZone('America/Chicago')).toBe(true);
  });
});
