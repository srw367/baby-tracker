// Pure checks for place names and the stored temporary default (design entry-logging-ui 3.3, export-import 5.5).
// They live in the domain so the validators can use them; repo/locations.ts re-exports them.
import { PLACE_NAME_MAX } from './limits';
import { hasVisibleChar, normalizePlaceName } from './text';
import type { LocationRef } from './types';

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
