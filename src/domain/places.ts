// Place matching helpers (design entry-logging-ui 3.2, 3.3). Pure.
import type { PlaceRecord } from './types';
import { normalizePlaceName } from './text';
import { validatePlace } from './validate';

/** Equality key for duplicates. Never stored. */
export function placeKey(name: string): string {
  return normalizePlaceName(name).normalize('NFKC').toLowerCase();
}

/** Records that pass validatePlace and are not removed. Bad records are skipped, never thrown on. */
export function usablePlaces(records: unknown[]): PlaceRecord[] {
  const out: PlaceRecord[] = [];
  for (const r of records) {
    if (typeof r !== 'object' || r === null) continue;
    if (validatePlace(r as PlaceRecord, { now: 0, mode: 'import' }).length > 0) continue;
    if ((r as PlaceRecord).deleted !== 0) continue;
    out.push(r as PlaceRecord);
  }
  return out;
}

/** The place that wins when several usable places share a key: home, then oldest createdAt, then smallest id. */
export function pickMatch(places: PlaceRecord[], name: string): PlaceRecord | undefined {
  const key = placeKey(name);
  let best: PlaceRecord | undefined;
  for (const p of places) {
    if (placeKey(p.name) !== key) continue;
    if (!best || beats(p, best)) best = p;
  }
  return best;
}

function beats(a: PlaceRecord, b: PlaceRecord): boolean {
  if ((a.id === 'home') !== (b.id === 'home')) return a.id === 'home';
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt;
  return a.id < b.id;
}
