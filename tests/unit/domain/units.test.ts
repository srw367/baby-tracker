// #9 units (F-13): oz<->ml, lb<->kg, F<->C, correct to 2 decimals (V&V plan F-13). Pure module src/domain/units.ts.
// Every expected value below is hand-calculated from the exact factors:
//   1 oz = 29.5735295625 ml   1 lb = 0.45359237 kg   C = (F - 32) / 1.8
// Each function takes one number and returns it rounded to 2 decimals, half away from zero. Non-finite input
// throws RangeError. convertVolume({ value, unit }, to) is the identity when the unit already matches.
import { describe, expect, test } from 'vitest';
import { OZ_TO_ML, LB_TO_KG, ozToMl, mlToOz, lbToKg, kgToLb, fToC, cToF, convertVolume } from '../../../src/domain/units';

const twoDecimals = (x: number) => Math.abs(x * 100 - Math.round(x * 100)) < 1e-9;

describe('F-13.1 volume: oz <-> ml', () => {
  test('F-13.1 the exact factors', () => {
    expect(OZ_TO_ML).toBe(29.5735295625);
    expect(LB_TO_KG).toBe(0.45359237);
  });
  test.each([
    [1, 29.57], // 29.5735
    [8, 236.59], // 236.5882
    [4, 118.29], // 118.2941
    [0.5, 14.79], // 14.7868
    [32, 946.35], // 946.3529
    [0, 0],
  ])('F-13.1 ozToMl(%s) = %s', (oz, ml) => {
    expect(ozToMl(oz)).toBe(ml);
  });
  test.each([
    [100, 3.38], // 3.3814
    [120, 4.06], // 4.0577
    [1000, 33.81], // 33.8140
    [29.57, 1], // 0.99988
    [0, 0],
  ])('F-13.1 mlToOz(%s) = %s', (ml, oz) => {
    expect(mlToOz(ml)).toBe(oz);
  });
});

describe('F-13.4 weight: lb <-> kg', () => {
  test.each([
    [1, 0.45], // 0.4536
    [7.5, 3.4], // 3.4019
    [10, 4.54], // 4.5359
    [0, 0],
  ])('F-13.4 lbToKg(%s) = %s', (lb, kg) => {
    expect(lbToKg(lb)).toBe(kg);
  });
  test.each([
    [3.2, 7.05], // 7.0548
    [1, 2.2], // 2.2046
    [4.54, 10.01], // 10.0089
    [0, 0],
  ])('F-13.4 kgToLb(%s) = %s', (kg, lb) => {
    expect(kgToLb(kg)).toBe(lb);
  });
});

describe('F-13.5 temperature: F <-> C', () => {
  test.each([
    [98.6, 37],
    [100.4, 38],
    [32, 0],
    [212, 100],
    [-40, -40],
    [99.5, 37.5],
    [101, 38.33], // 69 / 1.8 = 38.3333
    [0, -17.78], // -32 / 1.8 = -17.7778
  ])('F-13.5 fToC(%s) = %s', (f, c) => {
    expect(fToC(f)).toBe(c);
  });
  test.each([
    [37.5, 99.5],
    [37, 98.6],
    [0, 32],
    [100, 212],
    [-40, -40],
    [38.3, 100.94], // 38.3 * 1.8 + 32 = 100.94
  ])('F-13.5 cToF(%s) = %s', (c, f) => {
    expect(cToF(c)).toBe(f);
  });
});

describe('F-13.6 rounding to 2 decimals and round trips', () => {
  test('F-13.6 results never have more than 2 decimals, over a sweep of inputs', () => {
    for (let i = 0; i <= 2000; i++) {
      const n = i / 7; // 0 .. 285.7 in awkward steps
      for (const f of [ozToMl, mlToOz, lbToKg, kgToLb, fToC, cToF]) {
        expect(twoDecimals(f(n)), `${f.name}(${n}) = ${f(n)}`).toBe(true);
      }
    }
  });
  test('F-13.6 negatives round half away from zero, so they mirror the positives', () => {
    for (const n of [1, 8, 4.5, 0.5, 33.333, 98.6]) {
      expect(ozToMl(-n)).toBe(-ozToMl(n));
      expect(lbToKg(-n)).toBe(-lbToKg(n));
      expect(mlToOz(-n)).toBe(-mlToOz(n));
    }
    expect(fToC(31)).toBe(-fToC(33)); // -0.5556 and 0.5556 around freezing
  });
  test('F-13.6 a tiny negative result is 0, not -0', () => {
    expect(Object.is(ozToMl(-0.0001), 0)).toBe(true);
    expect(Object.is(fToC(32), 0)).toBe(true);
  });
  // Tolerance: each leg rounds to 0.005 of its result unit. Going out and back, that error is multiplied by the
  // size ratio of the two units and then rounded again (another 0.005), so the bounds are:
  //   oz -> ml -> oz: 0.005 / 29.57 + 0.005 <= 0.01 oz        ml -> oz -> ml: 0.005 * 29.57 + 0.005 <= 0.15 ml
  //   lb -> kg -> lb: 0.005 / 0.4536 + 0.005 <= 0.02 lb       kg -> lb -> kg: 0.005 * 0.4536 + 0.005 <= 0.01 kg
  //   F -> C -> F: 0.005 * 1.8 + 0.005 <= 0.015 F             C -> F -> C: 0.005 / 1.8 + 0.005 <= 0.01 C
  test('F-13.6 round trips stay within the rounding tolerance', () => {
    for (let i = 1; i <= 640; i++) {
      const oz = i / 20; // 0.05 .. 32
      expect(Math.abs(mlToOz(ozToMl(oz)) - oz)).toBeLessThanOrEqual(0.01 + 1e-9);
      const ml = i * 1.5; // 1.5 .. 960
      expect(Math.abs(ozToMl(mlToOz(ml)) - ml)).toBeLessThanOrEqual(0.15 + 1e-9);
      const lb = i / 10;
      expect(Math.abs(kgToLb(lbToKg(lb)) - lb)).toBeLessThanOrEqual(0.02 + 1e-9);
      const kg = i / 10;
      expect(Math.abs(lbToKg(kgToLb(kg)) - kg)).toBeLessThanOrEqual(0.01 + 1e-9);
      const f = 90 + i / 20;
      expect(Math.abs(cToF(fToC(f)) - f)).toBeLessThanOrEqual(0.015 + 1e-9);
      const c = 30 + i / 40;
      expect(Math.abs(fToC(cToF(c)) - c)).toBeLessThanOrEqual(0.01 + 1e-9);
    }
  });
  test('F-13.6 a round trip of 4 oz comes back as 4 (data-model design F-13.1)', () => {
    expect(mlToOz(ozToMl(4))).toBe(4);
  });
});

describe('F-13.7 non-finite input is refused', () => {
  const fns = { ozToMl, mlToOz, lbToKg, kgToLb, fToC, cToF };
  for (const [name, f] of Object.entries(fns)) {
    test.each([NaN, Infinity, -Infinity])(`F-13.7 ${name}(%s) throws RangeError`, (bad) => {
      expect(() => f(bad)).toThrow(RangeError);
    });
  }
  test('F-13.7 convertVolume with a non-finite value throws RangeError, even for the same unit', () => {
    expect(() => convertVolume({ value: NaN, unit: 'oz' }, 'ml')).toThrow(RangeError);
    expect(() => convertVolume({ value: Infinity, unit: 'ml' }, 'oz')).toThrow(RangeError);
  });
});

describe('F-13.8 convertVolume', () => {
  test('F-13.8 oz to ml and ml to oz carry the new unit', () => {
    expect(convertVolume({ value: 4, unit: 'oz' }, 'ml')).toEqual({ value: 118.29, unit: 'ml' });
    expect(convertVolume({ value: 120, unit: 'ml' }, 'oz')).toEqual({ value: 4.06, unit: 'oz' });
  });
  test('F-13.8 the same unit is the identity: the value is not rounded or changed', () => {
    expect(convertVolume({ value: 4.123, unit: 'oz' }, 'oz')).toEqual({ value: 4.123, unit: 'oz' });
    expect(convertVolume({ value: 125, unit: 'ml' }, 'ml')).toEqual({ value: 125, unit: 'ml' });
  });
  test('F-13.8 it does not change its argument', () => {
    const a = { value: 4, unit: 'oz' as const };
    convertVolume(a, 'ml');
    expect(a).toEqual({ value: 4, unit: 'oz' });
  });
});

// #50 item 1: numbers below 1e-6 or from 1e21 print in exponent form, which must never turn into NaN.
describe('F-13.23 numbers that print in exponent form', () => {
  test.each([
    ['fToC(32.0000001)', fToC, 32.0000001, 0], // 0.0000001 / 1.8 = 5.6e-8
    ['fToC(31.9999999)', fToC, 31.9999999, 0],
    ['ozToMl(1e-8)', ozToMl, 1e-8, 0], // 3.0e-7
    ['ozToMl(-1e-8)', ozToMl, -1e-8, 0],
    ['mlToOz(1e-8)', mlToOz, 1e-8, 0],
    ['lbToKg(1e-8)', lbToKg, 1e-8, 0],
    ['kgToLb(-1e-8)', kgToLb, -1e-8, 0],
  ] as const)('F-13.23 %s is 0, not NaN and not -0', (_name, f, input, expected) => {
    expect(Object.is(f(input), expected)).toBe(true);
  });
  test('F-13.23 lbToKg(1e22) and lbToKg(-1e22) keep their size', () => {
    expect(lbToKg(1e22) / 4.5359237e21).toBeCloseTo(1, 12); // 1e22 * 0.45359237
    expect(lbToKg(-1e22) / -4.5359237e21).toBeCloseTo(1, 12);
  });
  test('F-13.23 the other conversions are finite for 1e22 too', () => {
    for (const f of [ozToMl, mlToOz, lbToKg, kgToLb, fToC, cToF]) {
      for (const n of [1e22, -1e22]) expect(Number.isFinite(f(n)), `${f.name}(${n})`).toBe(true);
    }
  });
});
