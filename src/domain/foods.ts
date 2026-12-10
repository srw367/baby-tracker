// Solids food names (#33, solids.md 5.1, 11). Pure.
import { validateEntry } from './validate';
import { normalizeFoodName } from './text';
import type { Entry } from './types';

/** Compares food names ignoring case, width and spacing: normalise, NFKC, lower case. */
export function foodKey(name: string): string {
  return normalizeFoodName(name).normalize('NFKC').toLowerCase();
}

/**
 * Recent foods from records given newest first: distinct by foodKey, newest spelling kept, at most `limit`.
 * Anything that is not a usable, non-deleted solids record is skipped; never throws.
 */
export function pickRecentFoods(records: unknown[], limit: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of records) {
    if (out.length >= limit) break;
    try {
      if (typeof r !== 'object' || r === null || Array.isArray(r)) continue;
      const rec = r as { kind?: unknown; deleted?: unknown; details?: { food?: unknown } };
      if (rec.kind !== 'solids' || rec.deleted !== 0) continue;
      if (validateEntry(rec as unknown as Entry, { now: 0, mode: 'import' }).length > 0) continue;
      const food = rec.details!.food as string;
      const key = foodKey(food);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(food);
    } catch {
      // a damaged record is skipped
    }
  }
  return out;
}
