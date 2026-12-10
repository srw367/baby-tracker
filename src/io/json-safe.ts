// toJsonSafe: a JSON-safe copy of a stored record the phone cannot read, for the `unreadable` list of an export
// (design export-import 2.3). Never throws. Limits: depth 16, 200 keys per object, 1,000 items per array; beyond that a
// value becomes the string "[truncated]". A cycle becomes "[cycle]", a value IndexedDB can hold but JSON cannot becomes
// "[unsupported]", a Date its epoch ms (null when invalid), a number that is not finite null.
const MAX_DEPTH = 16;
const MAX_KEYS = 200;
const MAX_ITEMS = 1000;
const TRUNCATED = '[truncated]';

function copy(value: unknown, depth: number, ancestors: Set<object>): unknown {
  if (value === null || value === undefined) return null;
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value;
    case 'number':
      return Number.isFinite(value) ? value : null;
    case 'object':
      break;
    default:
      return '[unsupported]'; // bigint, symbol, function
  }
  const obj = value as object;
  if (obj instanceof Date) {
    const t = obj.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (
    obj instanceof Map ||
    obj instanceof Set ||
    obj instanceof ArrayBuffer ||
    ArrayBuffer.isView(obj) ||
    (typeof Blob !== 'undefined' && obj instanceof Blob)
  ) {
    return '[unsupported]';
  }
  if (ancestors.has(obj)) return '[cycle]';
  if (depth >= MAX_DEPTH) return TRUNCATED;
  ancestors.add(obj);
  try {
    if (Array.isArray(obj)) {
      if (obj.length > MAX_ITEMS) return TRUNCATED;
      const out: unknown[] = [];
      for (let i = 0; i < obj.length; i++) out.push(safely(() => obj[i], depth, ancestors));
      return out;
    }
    const keys = Object.keys(obj);
    if (keys.length > MAX_KEYS) return TRUNCATED;
    const out: Record<string, unknown> = {};
    for (const k of keys) {
      // defineProperty, not assignment: an own "__proto__" key must stay a plain own key of the copy.
      Object.defineProperty(out, k, {
        value: safely(() => (obj as Record<string, unknown>)[k], depth, ancestors),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return out;
  } finally {
    ancestors.delete(obj);
  }
}

/** One child value: a getter that throws gives "[unsupported]". */
function safely(read: () => unknown, depth: number, ancestors: Set<object>): unknown {
  try {
    return copy(read(), depth + 1, ancestors);
  } catch {
    return '[unsupported]';
  }
}

export function toJsonSafe(value: unknown): unknown {
  try {
    return copy(value, 0, new Set());
  } catch {
    return '[unsupported]';
  }
}
