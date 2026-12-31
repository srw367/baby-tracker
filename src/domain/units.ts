// Unit conversions (F-13). Pure. Every result is rounded to 2 decimals, half away from zero, and never -0.
// Non-finite input throws RangeError.
export const OZ_TO_ML = 29.5735295625;
export const LB_TO_KG = 0.45359237;

export function round2(x: number): number {
  if (!Number.isFinite(x)) throw new RangeError('not a finite number');
  const abs = Math.abs(x);
  if (abs < 0.005) return 0;
  if (abs >= 1e15) return x;
  // Decimal-exponent shift avoids binary noise such as 1.005 * 100 = 100.49999.
  const r = Number(Math.round(Number(`${abs}e2`)) + 'e-2');
  const out = x < 0 ? -r : r;
  return out === 0 ? 0 : out;
}

export const ozToMl = (oz: number): number => round2(oz * OZ_TO_ML);
export const mlToOz = (ml: number): number => round2(ml / OZ_TO_ML);
export const lbToKg = (lb: number): number => round2(lb * LB_TO_KG);
export const kgToLb = (kg: number): number => round2(kg / LB_TO_KG);
export const fToC = (f: number): number => round2((f - 32) / 1.8);
export const cToF = (c: number): number => round2(c * 1.8 + 32);

export type VolumeUnit = 'oz' | 'ml';

/** Same unit: the identity (not rounded). Otherwise converted and rounded to 2 decimals. */
export function convertVolume(a: { value: number; unit: VolumeUnit }, to: VolumeUnit): { value: number; unit: VolumeUnit } {
  if (!Number.isFinite(a.value)) throw new RangeError('not a finite number');
  if (a.unit === to) return { value: a.value, unit: to };
  return { value: to === 'ml' ? ozToMl(a.value) : mlToOz(a.value), unit: to };
}
