// Builders for #12 export/import tests (docs/design/export-import.md). Synthetic data only (public repo):
// ids are the design's aaaaaaaa-... / 0000000N-0000-4000-8000-00000000000N pattern, names are generic.
// Hostile and damaged files are built here in code; none is committed as a file (design 11, 14).
//
// Records here are the SYNCED shape (what an export file holds): no dirty, no localSeq, rev null.
// Key order is the canonical export order of data-model 2.2 / 2.5.
import { SCHEMA_VERSION } from '../../src/db/schema';
import { CHI, DEVICE_ID, HOUR, MIN, NOW, NY, PLACE_ID, S0 } from './builders';

export { CHI, DEVICE_ID, HOUR, MIN, NOW, NY, PLACE_ID, S0 };
export const DAY = 24 * HOUR;

/** 2027-01-01T00:00:00Z, a fixed creation time for places and settings. */
export const JAN1 = Date.UTC(2027, 0, 1);
/** Exports in these tests are "taken" at NOW (2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027). */
export const EXPORTED_AT = NOW;

/** Synthetic id in the design's counter form: eid(3) = 00000003-0000-4000-8000-000000000003. */
export const eid = (n: number): string =>
  `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** A second synthetic device that is not the one under test. */
export const OTHER_DEVICE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

export type Rec = Record<string, unknown>;

// ---------------------------------------------------------------- file records (synced shape, canonical key order)

interface EntryOver extends Rec {
  start?: number;
  end?: number | null;
  endZone?: string | null;
  startZone?: string;
  comment?: string;
  deleted?: 0 | 1;
  running?: 0 | 1;
  rev?: number | null;
  location?: { placeId: string | null; name: string };
  details?: Rec;
  createdAt?: number;
  updatedAt?: number;
  createdBy?: string;
}

function entry(id: string, kind: string, d: Rec, over: EntryOver): Rec {
  const start = (over.start ?? NOW - 10 * MIN) as number;
  const base: Rec = {
    id,
    kind,
    schemaVersion: SCHEMA_VERSION,
    createdBy: DEVICE_ID,
    createdAt: start,
    updatedAt: start,
    rev: null,
    deleted: 0,
    start,
    startZone: NY,
    end: null,
    endZone: null,
    running: 0,
    location: { placeId: 'home', name: 'Home' },
    comment: '',
    details: d,
  };
  return { ...base, ...over };
}

/** Wet diaper at NOW - 10 min (9:50 PM EST on 15 Jan 2027). */
export function fDiaper(n: number, over: EntryOver = {}): Rec {
  return entry(eid(n), 'diaper', { type: 'wet' }, over);
}
/** Stopped nap 7:00-9:00 PM EST (00:00Z-02:00Z on 16 Jan 2027), rating 3, settled in 10 min. */
export function fSleep(n: number, over: EntryOver = {}): Rec {
  const start = (over.start ?? Date.UTC(2027, 0, 16, 0, 0)) as number;
  return entry(
    eid(n),
    'sleep',
    { type: 'nap', rating: 3, settleMinutes: 10 },
    { start, end: start + 2 * HOUR, endZone: NY, ...over },
  );
}
/** Running night sleep that started at NOW - 2 h. */
export function fRunningSleep(n: number, over: EntryOver = {}): Rec {
  return entry(
    eid(n),
    'sleep',
    { type: 'night', rating: null, settleMinutes: null },
    { start: NOW - 2 * HOUR, running: 1, ...over },
  );
}
/** Formula bottle, 4 oz, at NOW - 1 h. */
export function fBottle(n: number, over: EntryOver = {}): Rec {
  return entry(
    eid(n),
    'feed',
    { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } },
    { start: NOW - HOUR, ...over },
  );
}
/** Data-model 2.4.1 example: left 9:00-9:12 PM, pause, right 9:15-9:25 PM EST (S0 = 02:00Z). */
export function fBreast(n: number, over: EntryOver = {}): Rec {
  const seg = (side: string, s: number, e: number) => ({ side, start: s, startZone: NY, end: e, endZone: NY });
  return entry(
    eid(n),
    'feed',
    { method: 'breast', segments: [seg('left', S0, S0 + 12 * MIN), seg('right', S0 + 15 * MIN, S0 + 25 * MIN)] },
    { start: S0, end: S0 + 25 * MIN, endZone: NY, ...over },
  );
}
/** Running breast feed: left closed 9:00-9:12 PM, right open since 9:15 PM EST. */
export function fRunningBreast(n: number, over: EntryOver = {}): Rec {
  return entry(
    eid(n),
    'feed',
    {
      method: 'breast',
      segments: [
        { side: 'left', start: S0, startZone: NY, end: S0 + 12 * MIN, endZone: NY },
        { side: 'right', start: S0 + 15 * MIN, startZone: NY, end: null, endZone: null },
      ],
    },
    { start: S0, running: 1, ...over },
  );
}
/** Banana at NOW - 30 min (9:30 PM EST), liking 4, scale 3, with formula (#33). */
export function fSolids(n: number, over: EntryOver = {}): Rec {
  return entry(
    eid(n),
    'solids',
    { food: 'Banana', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: 'formula' },
    { start: NOW - 30 * MIN, ...over },
  );
}
/** The same record as a tombstone. */
export function tomb(rec: Rec, updatedAt = (rec.updatedAt as number) + HOUR): Rec {
  return { ...rec, deleted: 1, updatedAt };
}

export function fHome(over: Rec = {}): Rec {
  return {
    id: 'home',
    name: 'Home',
    schemaVersion: SCHEMA_VERSION,
    createdBy: DEVICE_ID,
    createdAt: JAN1,
    updatedAt: JAN1,
    rev: null,
    deleted: 0,
    ...over,
  };
}
export function fPlace(id: string, name: string, over: Rec = {}): Rec {
  return fHome({ id, name, createdAt: JAN1 + DAY, updatedAt: JAN1 + DAY, ...over });
}
export function fSetting(key: string, value: unknown, over: Rec = {}): Rec {
  return { key, value, schemaVersion: SCHEMA_VERSION, updatedAt: JAN1, rev: null, ...over };
}
export const fHomeZone = (zone: string = NY, over: Rec = {}): Rec => fSetting('homeZone', zone, over);

/**
 * D-12 pair records (same-event.md 6.1). pairKey(i) walks the four kinds: i % 4 = two, one, back, gone. The two ids are
 * eid(500000 + 2i) and the next one, so the first sorts before the second. They belong to no entry.
 */
export function pairKey(i: number): string {
  const a = eid(500_000 + 2 * i);
  const b = eid(500_001 + 2 * i);
  return [`pair:two:${a}:${b}`, `pair:one:${a}:${b}`, `pair:back:${a}:${b}`, `pair:gone:${a}`][i % 4]!;
}
/** `n` pair records, numbered from `from`. */
export const fPairs = (n: number, from = 0, value: true | null = true): Rec[] =>
  Array.from({ length: n }, (_, i) => fSetting(pairKey(from + i), value));

export interface FileOver {
  [k: string]: unknown;
}
/** A valid export file object (envelope + records). Pass overrides to replace any envelope key. */
export function makeFile(over: FileOver = {}): Rec {
  return {
    format: 'baby-tracker-export',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: EXPORTED_AT,
    exportedBy: DEVICE_ID,
    appVersion: '0.4.0',
    entries: [],
    places: [fHome()],
    sharedSettings: [fHomeZone()],
    ...over,
  };
}
export const text = (file: unknown): string => JSON.stringify(file);

// ---------------------------------------------------------------- stored records (what is in IndexedDB)

/** Adds the local-only fields: a stored record as the repository writes it. */
export function stored(rec: Rec, localSeq = 1): Rec {
  return { ...rec, dirty: 1, localSeq };
}

// ---------------------------------------------------------------- limits (see the ambiguity note in the report)

/**
 * The design (5.3) names the constants in src/io/limits.ts; `ImportLimits` is not spelled out. These tests pass limits as
 * an object keyed by the constant names, filled from the design's default values. If the real `ImportLimits` is keyed
 * differently, change THIS function (and the pin test in tests/unit/io/limits.test.ts) once.
 */
export const DEFAULT_LIMITS = {
  IMPORT_MAX_BYTES: 25 * 1024 * 1024,
  IMPORT_MAX_ENTRIES: 60_000,
  IMPORT_MAX_PLACES: 1_000,
  IMPORT_MAX_SETTINGS: 6_000,
  IMPORT_MAX_UNREADABLE: 10_000,
  TOTAL_ENTRIES_MAX: 60_000,
  TOTAL_PLACES_MAX: 1_000,
  TOTAL_SETTINGS_MAX: 1_000,
  PAIR_SETTINGS_MAX: 5_000,
  STORAGE_BUDGET_BYTES: 100 * 1000 * 1000,
  IMPORT_FUTURE_MAX_MS: 24 * HOUR,
  PROBLEMS_SHOWN_MAX: 50,
};
export const limits = (over: Partial<typeof DEFAULT_LIMITS> = {}) => ({ ...DEFAULT_LIMITS, ...over });

/**
 * The shape of every RecordProblem.field: a path the validators build from FIXED names (design 5.2, 8.3), never from a
 * key in the file. Top-level names are the record fields of data-model 2.2 and 2.5; below `details` only the fixed
 * detail names and segment indexes are allowed.
 */
export const FIELD_PATH =
  /^(?:entry|record|place|setting|id|key|name|value|kind|schemaVersion|createdBy|createdAt|updatedAt|rev|deleted|running|start|startZone|end|endZone|location|comment|details(?:\.(?:type|method|milk|rating|settleMinutes|amount(?:\.(?:value|unit))?|segments(?:\[\d{1,2}\](?:\.(?:side|start|startZone|end|endZone))?)?))?)$/;

/** Problem objects have exactly these keys (design 5.2 RecordProblem). */
export const PROBLEM_KEYS = ['code', 'field', 'index', 'kind', 'table'];
