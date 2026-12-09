// Reading the temporary default and resolving the default location (design entry-logging-ui 3.3).
// Stored values are never trusted: a bad tempLocation reads as Home, a bad place record is skipped.
// These functions never throw on bad data and never write.
import { PLACE_NAME_MAX } from '../domain/limits';
import { usablePlaces } from '../domain/places';
import { hasVisibleChar, normalizePlaceName } from '../domain/text';
import type { LocationRef } from '../domain/types';
import type { AppDb } from '../db/schema';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isValidPlaceName(name: unknown): name is string {
  return (
    typeof name === 'string' &&
    name === normalizePlaceName(name) &&
    name.length >= 1 &&
    name.length <= PLACE_NAME_MAX &&
    hasVisibleChar(name)
  );
}

/** A stored tempLocation value that is exactly { placeId, name } with valid parts, else null. */
export function parseTempLocation(value: unknown): LocationRef | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== 2 || !keys.includes('placeId') || !keys.includes('name')) return null;
  const { placeId, name } = value as { placeId: unknown; name: unknown };
  if (!(placeId === null || placeId === 'home' || (typeof placeId === 'string' && UUID_V4.test(placeId)))) return null;
  if (!isValidPlaceName(name)) return null;
  return { placeId: placeId as LocationRef['placeId'], name };
}

/** The temporary default with the current name of its place when that place is usable; null = Home. */
export async function readTempLocation(db: AppDb): Promise<LocationRef | null> {
  const rec = await db.sharedSettings.get('tempLocation');
  const parsed = parseTempLocation(rec?.value);
  if (!parsed) return null;
  if (parsed.placeId === null) return parsed;
  const place = usablePlaces([await db.places.get(parsed.placeId)])[0];
  return place ? { placeId: parsed.placeId, name: place.name } : parsed;
}

/** The temporary default, else Home with its current name ('Home' when the Home record is unusable). */
export async function resolveDefaultLocation(db: AppDb): Promise<LocationRef> {
  const temp = await readTempLocation(db);
  if (temp) return temp;
  const home = usablePlaces([await db.places.get('home')])[0];
  return { placeId: 'home', name: home?.name ?? 'Home' };
}
