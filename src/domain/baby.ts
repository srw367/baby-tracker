// The reserved shared setting `baby` (design outings-and-growth.md 2.3, S-07): what a readable value is. Pure. The values are
// asked for in Phase 4. Neither of them ever goes into a message or a log (P-09).
import type { Baby } from './types';

/** A calendar date that exists, written YYYY-MM-DD. No time zone and no clock: a future date is for the Phase 4 form. */
function isCalendarDate(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day); // unlike Date.UTC, keeps a year under 100 as it is
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/** A plain object with exactly the own keys `birthDate` and `sex`, both readable. */
export function isBaby(v: unknown): v is Baby {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  if (Object.keys(v).length !== 2 || !Object.hasOwn(v, 'birthDate') || !Object.hasOwn(v, 'sex')) return false;
  const { birthDate, sex } = v as Record<string, unknown>;
  return isCalendarDate(birthDate) && (sex === 'female' || sex === 'male');
}
