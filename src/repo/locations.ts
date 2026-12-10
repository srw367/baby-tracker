// Reading the temporary default and resolving the default location (design entry-logging-ui 3.3).
// Stored values are never trusted: a bad tempLocation reads as Home, a bad place record is skipped.
// These functions never throw on bad data and never write.
import { usablePlaces } from '../domain/places';
import { isValidPlaceName, parseTempLocation } from '../domain/temp-location';
import type { LocationRef } from '../domain/types';
import type { AppDb } from '../db/schema';

export { isValidPlaceName, parseTempLocation };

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
