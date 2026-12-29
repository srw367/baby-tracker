// Rebuild: the one module that turns a raw record (a stored one, a user write, a line of an import file) into a fresh
// object with exactly the fixed fields of data-model 2.2 and 2.5, in canonical order (design export-import 5.4).
// Pure. Every field is read with own(), at every level, so a key such as "__proto__", "constructor" or "prototype" in a
// file never reaches a prototype or the store, and an inherited property is never mistaken for data.
// Nothing is normalised and nothing is filled in: a missing field stays undefined and fails validation instead.
// A value that is not a plain object where one is expected is passed through unchanged, so validation reports it.

/** An own property of `o`, or undefined (also for anything that is not an object). */
export function own(o: unknown, key: string): unknown {
  if (typeof o !== 'object' || o === null) return undefined;
  return Object.hasOwn(o, key) ? (o as Record<string, unknown>)[key] : undefined;
}

const isPlain = (v: unknown): v is object => typeof v === 'object' && v !== null && !Array.isArray(v);
const cleanQuantity = (v: unknown): unknown => isPlain(v) ? { value: own(v, 'value'), unit: own(v, 'unit') } : v;

function rebuildSegment(raw: unknown): unknown {
  if (!isPlain(raw)) return raw;
  return {
    side: own(raw, 'side'),
    start: own(raw, 'start'),
    startZone: own(raw, 'startZone'),
    end: own(raw, 'end'),
    endZone: own(raw, 'endZone'),
  };
}

/** Rebuilds details to exactly the per-kind shape of design 2.2; unrecognised shapes pass through for validation. */
export function cleanDetails(kind: unknown, d: unknown): unknown {
  if (!isPlain(d)) return d;
  if (kind === 'diaper') return { type: own(d, 'type') };
  if (kind === 'growth') return { weight: cleanQuantity(own(d, 'weight')), height: cleanQuantity(own(d, 'height')) };
  if (kind === 'outing') return { type: own(d, 'type') };
  if (kind === 'sleep') {
    return { type: own(d, 'type'), rating: own(d, 'rating'), settleMinutes: own(d, 'settleMinutes') };
  }
  if (kind === 'medicine') return {
    medicineName: own(d, 'medicineName'),
    medicineProductId: own(d, 'medicineProductId'),
    dose: cleanQuantity(own(d, 'dose')),
    temperatureEntryId: own(d, 'temperatureEntryId'),
  };
  if (kind === 'temperature') return { reading: cleanQuantity(own(d, 'reading')), method: own(d, 'method') };
  if (kind === 'solids') {
    const a = own(d, 'amount');
    return {
      food: own(d, 'food'),
      liking: own(d, 'liking'),
      reaction: own(d, 'reaction'),
      amount: isPlain(a) ? { value: own(a, 'value'), unit: own(a, 'unit') } : a,
      mixedWith: own(d, 'mixedWith'),
    };
  }
  if (kind === 'feed') {
    const method = own(d, 'method');
    if (method === 'bottle') {
      const a = own(d, 'amount');
      return {
        method: 'bottle',
        milk: own(d, 'milk'),
        amount: isPlain(a) ? { value: own(a, 'value'), unit: own(a, 'unit') } : a,
      };
    }
    if (method === 'breast') {
      const segments = own(d, 'segments');
      return { method: 'breast', segments: Array.isArray(segments) ? segments.map(rebuildSegment) : segments };
    }
  }
  return d;
}

/** The fixed field list of an entry (data-model 2.2), in canonical order. Not-an-object input is returned as it is. */
export function rebuildEntry(raw: unknown): unknown {
  if (!isPlain(raw)) return raw;
  const kind = own(raw, 'kind');
  const location = own(raw, 'location');
  return {
    id: own(raw, 'id'),
    kind,
    schemaVersion: own(raw, 'schemaVersion'),
    createdBy: own(raw, 'createdBy'),
    createdAt: own(raw, 'createdAt'),
    updatedAt: own(raw, 'updatedAt'),
    rev: own(raw, 'rev'),
    deleted: own(raw, 'deleted'),
    start: own(raw, 'start'),
    startZone: own(raw, 'startZone'),
    end: own(raw, 'end'),
    endZone: own(raw, 'endZone'),
    running: own(raw, 'running'),
    location: isPlain(location) ? { placeId: own(location, 'placeId'), name: own(location, 'name') } : location,
    comment: own(raw, 'comment'),
    details: cleanDetails(kind, own(raw, 'details')),
  };
}

/** The fixed field list of a place (data-model 2.5). */
export function rebuildPlace(raw: unknown): unknown {
  if (!isPlain(raw)) return raw;
  return {
    id: own(raw, 'id'),
    name: own(raw, 'name'),
    schemaVersion: own(raw, 'schemaVersion'),
    createdBy: own(raw, 'createdBy'),
    createdAt: own(raw, 'createdAt'),
    updatedAt: own(raw, 'updatedAt'),
    rev: own(raw, 'rev'),
    deleted: own(raw, 'deleted'),
  };
}

/** The fixed field list of a shared setting. A tempLocation value is rebuilt to { placeId, name } and a baby value to
 *  { birthDate, sex }; other values stay as they are. */
export function rebuildSetting(raw: unknown): unknown {
  if (!isPlain(raw)) return raw;
  const key = own(raw, 'key');
  let value = own(raw, 'value');
  if (key === 'tempLocation' && isPlain(value)) value = { placeId: own(value, 'placeId'), name: own(value, 'name') };
  if (key === 'baby' && isPlain(value)) value = { birthDate: own(value, 'birthDate'), sex: own(value, 'sex') };
  return {
    key,
    value,
    schemaVersion: own(raw, 'schemaVersion'),
    updatedAt: own(raw, 'updatedAt'),
    rev: own(raw, 'rev'),
  };
}
