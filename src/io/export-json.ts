// buildExport: the JSON backup (design export-import 2, 4). Pure; never throws.
// Every readable record is rebuilt in canonical field order. A record the phone cannot read (it fails its validator in
// 'import' mode, or one of its times is more than a day after `now`, so the plan would refuse it) goes into `unreadable`
// as a JSON-safe copy and is never imported. One bad record never stops an export.
import { SCHEMA_VERSION } from '../domain/schema-version';
import { rebuildEntry, rebuildPlace, rebuildSetting } from '../domain/rebuild';
import type { Entry, UtcMs, Uuid } from '../domain/types';
import { validateEntry, validatePlace, validateSharedSetting } from '../domain/validate';
import type { Issue } from '../domain/validate';
import { EXPORT_FORMAT } from './envelope';
import type { ExportCounts, ExportFile, PlaceExport, SettingExport, Snapshot, Table, UnreadableRecord } from './envelope';
import { IMPORT_FUTURE_MAX_MS } from './limits';
import { toJsonSafe } from './json-safe';
import { firstTimeAfter } from './time-bounds';

export interface Split {
  entries: Entry[];
  places: PlaceExport[];
  sharedSettings: SettingExport[];
  unreadable: UnreadableRecord[];
  /** Unreadable records that are unreadable because a time is too late (a date or clock problem). */
  futureTime: number;
}

const VALIDATE_CTX = { now: 0, mode: 'import' } as const;
const cmp = (a: unknown, b: unknown): number => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);

/** Rebuilds one stored record and says whether it is readable. Returns the rebuilt record, or null plus why. */
function classify(table: Table, raw: unknown, limit: number): { rec: unknown; future: boolean } | { rec: null; future: boolean } {
  try {
    const rebuilt = table === 'entries' ? rebuildEntry(raw) : table === 'places' ? rebuildPlace(raw) : rebuildSetting(raw);
    if (typeof rebuilt !== 'object' || rebuilt === null || Array.isArray(rebuilt)) return { rec: null, future: false };
    const issues: Issue[] =
      table === 'entries'
        ? validateEntry(rebuilt as Entry, VALIDATE_CTX)
        : table === 'places'
          ? validatePlace(rebuilt as PlaceExport, VALIDATE_CTX)
          : validateSharedSetting(rebuilt as SettingExport, VALIDATE_CTX);
    if (issues.length > 0) return { rec: null, future: issues.some((i) => i.code === 'too-late') };
    if (firstTimeAfter(table, rebuilt, limit) !== null) return { rec: null, future: true };
    return { rec: rebuilt, future: false };
  } catch {
    return { rec: null, future: false };
  }
}

/** The shared readable / unreadable split of the JSON and the CSV export (design 3.1). Never throws. */
export function splitSnapshot(snapshot: Snapshot, now: UtcMs): Split {
  const limit = now + IMPORT_FUTURE_MAX_MS;
  const out: Split = { entries: [], places: [], sharedSettings: [], unreadable: [], futureTime: 0 };
  const tables: Array<[Table, unknown]> = [
    ['entries', snapshot?.entries],
    ['places', snapshot?.places],
    ['sharedSettings', snapshot?.sharedSettings],
  ];
  for (const [table, list] of tables) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const c = classify(table, raw, limit);
      if (c.rec !== null) {
        (out[table] as unknown[]).push(c.rec);
        continue;
      }
      if (c.future) out.futureTime += 1;
      const safe = toJsonSafe(raw);
      if (typeof safe === 'object' && safe !== null && !Array.isArray(safe)) {
        delete (safe as Record<string, unknown>).dirty;
        delete (safe as Record<string, unknown>).localSeq;
        delete (safe as Record<string, unknown>).doseHistoryConfirmed;
      }
      out.unreadable.push({ table, record: safe });
    }
  }
  out.entries.sort((a, b) => a.start - b.start || cmp(a.id, b.id));
  out.places.sort((a, b) => (a.id === 'home' ? 0 : 1) - (b.id === 'home' ? 0 : 1) || cmp(a.id, b.id));
  out.sharedSettings.sort((a, b) => cmp(a.key, b.key));
  return out;
}

export function countsOf(s: Split): ExportCounts {
  const kinds: ExportCounts['entries'] = { diaper: 0, feed: 0, sleep: 0, solids: 0 };
  let deleted = 0;
  let running = 0;
  for (const e of s.entries) {
    kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
    if (e.deleted === 1) deleted += 1;
    else if (e.running === 1) running += 1;
  }
  return {
    entries: kinds,
    deleted,
    running,
    places: s.places.length,
    settings: s.sharedSettings.length,
    unreadable: s.unreadable.length,
    futureTime: s.futureTime,
  };
}

export function buildExport(
  snapshot: Snapshot,
  meta: { now: UtcMs; deviceId: Uuid; appVersion: string },
): { file: ExportFile; counts: ExportCounts } {
  const s = splitSnapshot(snapshot, meta.now);
  const file: ExportFile = {
    format: EXPORT_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: meta.now,
    exportedBy: meta.deviceId,
    appVersion: meta.appVersion,
    entries: s.entries,
    places: s.places,
    sharedSettings: s.sharedSettings,
    ...(s.unreadable.length > 0 ? { unreadable: s.unreadable } : {}),
  };
  return { file, counts: countsOf(s) };
}
