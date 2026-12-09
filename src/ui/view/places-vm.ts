// Pure view models for locations (design entry-logging-ui 3.4, 3.6). Takes raw records and filters
// them with usablePlaces itself, so a bad record cannot throw here or in rendering.
import { pickMatch, placeKey, usablePlaces } from '../../domain/places';
import type { LocationRef, PlaceRecord, Uuid } from '../../domain/types';

export interface PlaceChip {
  placeId: 'home' | Uuid | null;
  name: string;
  selected: boolean;
}

const idKey = (placeId: string | null, name: string) => (placeId === null ? `null:${name}` : `id:${placeId}`);

/** Chip order: the selected location, the current default, Home, then every other usable place by key. */
export function buildPlaceChips(input: {
  places: unknown[];
  selected: LocationRef;
  defaultLocation: LocationRef;
}): PlaceChip[] {
  const usable = usablePlaces(input.places);
  const byId = new Map(usable.map((p) => [p.id as string, p]));
  const chips: PlaceChip[] = [];
  const seen = new Set<string>();
  const push = (placeId: PlaceChip['placeId'], name: string, selected: boolean) => {
    const k = idKey(placeId, name);
    if (seen.has(k)) return;
    seen.add(k);
    chips.push({ placeId, name, selected });
  };
  const nameOf = (ref: LocationRef) => (ref.placeId !== null ? byId.get(ref.placeId)?.name : undefined) ?? ref.name;

  push(input.selected.placeId, nameOf(input.selected), true);
  push(input.defaultLocation.placeId, nameOf(input.defaultLocation), false);
  const home = byId.get('home');
  if (home) push('home', home.name, false);
  const rest = usable
    .filter((p) => !seen.has(idKey(p.id, p.name)))
    .sort((a, b) => {
      const ka = placeKey(a.name);
      const kb = placeKey(b.name);
      return ka < kb ? -1 : ka > kb ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  for (const p of rest) push(p.id, p.name, false);
  return chips;
}

/** The usable place a typed name matches (home, then oldest, then smallest id), if any. */
export function matchPlace(places: unknown[], name: string): PlaceRecord | undefined {
  return pickMatch(usablePlaces(places), name);
}

export interface TempBannerVm {
  hidden: boolean;
  /** The whole sentence; the DOM shows `name` in its own bdi between `before` and `after`. */
  text: string;
  before: string;
  name: string;
  after: string;
}

export function buildTempBannerVm(temp: LocationRef | null): TempBannerVm {
  const before = 'At: ';
  const after = ' — default for new entries until cleared';
  if (!temp) return { hidden: true, text: '', before, name: '', after };
  return { hidden: false, text: `${before}${temp.name}${after}`, before, name: temp.name, after };
}
