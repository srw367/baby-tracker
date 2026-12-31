// Import limits (design export-import 5.3). Why these numbers: data-model 4.4 budgets about 1 KB per stored entry, so
// 60,000 entries is about 60 MB, inside N-10's 100 MB with room for places, settings and the app shell cache. Two years
// of data (S-08, about 15,000 entries) is about 7 MB as JSON, so the 25 MiB file cap is far above real use.

export const IMPORT_MAX_BYTES = 25 * 1024 * 1024; // 25 MiB
export const IMPORT_MAX_ENTRIES = 60_000; // in the file; 4 x the 2-year estimate (S-08)
export const IMPORT_MAX_PLACES = 1_000;
export const IMPORT_MAX_SETTINGS = 6_000; // all settings in a file: TOTAL_SETTINGS_MAX + PAIR_SETTINGS_MAX
export const IMPORT_MAX_UNREADABLE = 10_000;
export const TOTAL_ENTRIES_MAX = 60_000; // on the phone after the merge
export const TOTAL_PLACES_MAX = 1_000;
export const TOTAL_SETTINGS_MAX = 1_000; // all settings except `pair:` records
export const PAIR_SETTINGS_MAX = 5_000; // `pair:` records on the phone, null ones included (same-event.md 6.2)
export const STORAGE_BUDGET_BYTES = 100 * 1000 * 1000; // N-10
export const IMPORT_FUTURE_MAX_MS = 24 * 3_600_000; // plan-time "not after now + 1 day" (design 5.6)
export const PROBLEMS_SHOWN_MAX = 50;
/** Running timers of one kind from one creating device, in a file and after a merge (ADR 0078). */
export const RUNNING_PER_DEVICE_MAX = 5;

/**
 * The limits as one object, so tests can inject small ones. Keyed by the constant names above (decision: the test
 * builders in tests/fixtures/export-builders.ts pass exactly this shape).
 */
export interface ImportLimits {
  IMPORT_MAX_BYTES: number;
  IMPORT_MAX_ENTRIES: number;
  IMPORT_MAX_PLACES: number;
  IMPORT_MAX_SETTINGS: number;
  IMPORT_MAX_UNREADABLE: number;
  TOTAL_ENTRIES_MAX: number;
  TOTAL_PLACES_MAX: number;
  TOTAL_SETTINGS_MAX: number;
  PAIR_SETTINGS_MAX: number;
  STORAGE_BUDGET_BYTES: number;
  IMPORT_FUTURE_MAX_MS: number;
  PROBLEMS_SHOWN_MAX: number;
}

export const DEFAULT_LIMITS: ImportLimits = {
  IMPORT_MAX_BYTES,
  IMPORT_MAX_ENTRIES,
  IMPORT_MAX_PLACES,
  IMPORT_MAX_SETTINGS,
  IMPORT_MAX_UNREADABLE,
  TOTAL_ENTRIES_MAX,
  TOTAL_PLACES_MAX,
  TOTAL_SETTINGS_MAX,
  PAIR_SETTINGS_MAX,
  STORAGE_BUDGET_BYTES,
  IMPORT_FUTURE_MAX_MS,
  PROBLEMS_SHOWN_MAX,
};

/** Caps that are never reached: the export's own self-check does not limit its file. */
export const NO_LIMITS: ImportLimits = {
  ...DEFAULT_LIMITS,
  IMPORT_MAX_BYTES: Infinity,
  IMPORT_MAX_ENTRIES: Infinity,
  IMPORT_MAX_PLACES: Infinity,
  IMPORT_MAX_SETTINGS: Infinity,
  IMPORT_MAX_UNREADABLE: Infinity,
};

/** A caller's limits (a full or partial object, 'none' or nothing) as a full object. */
export function resolveLimits(l: Partial<ImportLimits> | 'none' | undefined): ImportLimits {
  if (l === 'none') return NO_LIMITS;
  return l && typeof l === 'object' ? { ...DEFAULT_LIMITS, ...l } : DEFAULT_LIMITS;
}
