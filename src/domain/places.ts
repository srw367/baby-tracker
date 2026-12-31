// Place matching helpers (design entry-logging-ui 3.2, 3.3). Pure.
import type { LocationRef, PlaceRecord } from './types';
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

/**
 * Whether an entry was at Home (S-16, decision 433; design stats-and-charts.md 4.7). The place goes by the saved place's
 * present name, else, typed or removed, by the name on the entry. That name is Home if it has the key of Home's.
 */
export function isHome(entry: { location: LocationRef }, places: readonly PlaceRecord[]): boolean {
  const { placeId, name } = entry.location;
  if (placeId === 'home') return true;
  const saved = (id: PlaceRecord['id'] | null) => places.find((p) => p.id === id && p.deleted === 0);
  const home = saved('home');
  return home !== undefined && placeKey(saved(placeId)?.name ?? name) === placeKey(home.name);
}
