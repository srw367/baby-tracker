// planMerge: the dry-run plan of an import (design export-import 5.6) and the merge rule for ids that already exist
// (design 6). Pure; never throws. Nothing here uses a clock or `rev` to decide which copy wins (D-04): only facts that
// do not depend on either. The plan also holds the exact records to write; applyImport takes them from a plan it made
// again inside the write transaction, never from the one the screen showed.
import { own, rebuildEntry, rebuildPlace, rebuildSetting } from '../domain/rebuild';
import { parseTempLocation } from '../domain/temp-location';
import type { Entry, EntryKind, UtcMs, Uuid } from '../domain/types';
import { validateEntry, validatePlace, validateSharedSetting } from '../domain/validate';
import type { Issue } from '../domain/validate';
import { KNOWN_KINDS, refuse } from './envelope';
import type { CheckedFile, FileMeta, PlaceExport, RecordProblem, Refusal, SettingExport, Table } from './envelope';
import { resolveLimits } from './limits';
import type { ImportLimits } from './limits';
import { firstTimeAfter } from './time-bounds';

export type Outcome = 'new' | 'updated' | 'unchanged' | 'skipped';
export type Reason =
  | 'tombstone'
  | 'seed'
  | 'local-unreadable' // why 'updated'
  | 'local-differs'
  | 'local-deleted'
  | 'temp-default'; // why 'skipped'

export interface PlannedOutcome {
  table: Table;
  id: string;
  outcome: Outcome;
  reason?: Reason;
}

export interface Counts {
  new: number;
  updated: number;
  unchanged: number;
  skipped: number;
}

export type SettingChange =
  | { what: 'homeZone'; to: string }
  | { what: 'homeName'; to: string }
  | { what: 'tempLocation'; to: string | null }
  | { what: 'parentNames'; count: number };

export interface ImportSummary {
  file: FileMeta & { fromThisPhone: boolean };
  entries: Record<EntryKind, Counts>;
  places: Counts;
  settings: Counts;
  newDeleted: number;
  willDelete: { entries: Record<EntryKind, number>; places: number; total: number };
  settingChanges: SettingChange[];
  keptLocal: number;
  unreadableInFile: number;
  changesExisting: boolean;
  nothingToDo: boolean;
}

export interface ImportPlan {
  outcomes: PlannedOutcome[];
  summary: ImportSummary;
}

/** What the repository read, in one read-only transaction: the stored records with the file's ids and keys (raw, with
 *  dirty and localSeq), plus 'tempLocation', the running entries and the counts. */
export interface LocalSnapshot {
  entries: Map<Uuid, unknown>;
  places: Map<string, unknown>;
  sharedSettings: Map<string, unknown>;
  runningLocal: unknown[];
  counts: { entries: number; places: number; sharedSettings: number };
}

export type PlanResult = { ok: true; plan: ImportPlan } | { ok: false; refusal: Refusal };

/** One record to store: `add` for a new id (an id that appeared meanwhile fails), `put` for a replacement. */
export interface PlannedWrite {
  table: Table;
  mode: 'add' | 'put';
  record: Record<string, unknown>;
}

const planWrites = new WeakMap<object, PlannedWrite[]>();
/** The records a plan made by planMerge would write; undefined for any other object. */
export const writesOf = (plan: unknown): PlannedWrite[] | undefined =>
  typeof plan === 'object' && plan !== null ? planWrites.get(plan) : undefined;

type Rec = Record<string, unknown>;
const zeroCounts = (): Counts => ({ new: 0, updated: 0, unchanged: 0, skipped: 0 });
const zeroKinds = <T>(v: () => T): Record<EntryKind, T> => ({ diaper: v(), feed: v(), sleep: v(), solids: v() });
const VALIDATE_CTX = { now: 0, mode: 'import' } as const;

interface Local {
  valid: boolean;
  raw: unknown;
  rebuilt: Rec | null; // set when valid
}

function readLocal(table: Table, raw: unknown): Local {
  const rebuilt = table === 'entries' ? rebuildEntry(raw) : table === 'places' ? rebuildPlace(raw) : rebuildSetting(raw);
  if (typeof rebuilt !== 'object' || rebuilt === null || Array.isArray(rebuilt) || rebuilt === raw) return { valid: false, raw, rebuilt: null };
  const issues: Issue[] =
    table === 'entries'
      ? validateEntry(rebuilt as Entry, VALIDATE_CTX)
      : table === 'places'
        ? validatePlace(rebuilt as PlaceExport, VALIDATE_CTX)
        : validateSharedSetting(rebuilt as SettingExport, VALIDATE_CTX);
  return issues.length === 0 ? { valid: true, raw, rebuilt: rebuilt as Rec } : { valid: false, raw, rebuilt: null };
}

/** The synced fields as canonical JSON, `rev` ignored (D-04). Only called for validated records. */
const canon = (rec: Rec): string => JSON.stringify({ ...rec, rev: null });
const isDeleted = (table: Table, rec: Rec): boolean => table !== 'sharedSettings' && rec.deleted === 1;
const isLiveRunning = (rec: Rec): boolean => rec.running === 1 && rec.deleted === 0;
const nextSeq = (raw: unknown): number => {
  const seq = own(raw, 'localSeq');
  return typeof seq === 'number' && Number.isSafeInteger(seq) && Number.isSafeInteger(seq + 1) ? seq + 1 : 1;
};

function plan(checked: CheckedFile, locals: LocalSnapshot, ctx: { now: UtcMs; deviceId: Uuid; limits?: Partial<ImportLimits> }): PlanResult {
  const limits = resolveLimits(ctx.limits);
  const lists: Array<[Table, Rec[]]> = [
    ['entries', checked.entries as unknown as Rec[]],
    ['places', checked.places as unknown as Rec[]],
    ['sharedSettings', checked.sharedSettings as unknown as Rec[]],
  ];
  const maps: Record<Table, Map<string, unknown>> = { entries: locals.entries, places: locals.places, sharedSettings: locals.sharedSettings };
  const tempLocal = parseTempLocation(own(maps.sharedSettings.get('tempLocation'), 'value'));

  const outcomes: PlannedOutcome[] = [];
  const writes: PlannedWrite[] = [];
  const written: Array<{ table: Table; index: number; rec: Rec; local: Local | null; outcome: Outcome; reason?: Reason }> = [];

  for (const [table, list] of lists) {
    const idField = table === 'sharedSettings' ? 'key' : 'id';
    list.forEach((rec, index) => {
      const id = rec[idField] as string;
      const decide = (): { outcome: Outcome; reason?: Reason; deleted?: 1; local: Local | null } => {
        if (!maps[table].has(id)) return { outcome: 'new', local: null };
        const local = readLocal(table, maps[table].get(id));
        if (!local.valid) {
          // Row 3: a damaged local record takes the file's copy, and stays deleted if it was deleted (D-05).
          const wasDeleted = table !== 'sharedSettings' && own(local.raw, 'deleted') === 1;
          if (wasDeleted && table === 'places' && id === 'home') return { outcome: 'skipped', reason: 'local-deleted', local };
          return { outcome: 'updated', reason: 'local-unreadable', ...(wasDeleted ? { deleted: 1 as const } : {}), local };
        }
        const lrec = local.rebuilt!;
        if (canon(rec) === canon(lrec)) return { outcome: 'unchanged', local };
        const localDel = isDeleted(table, lrec);
        const fileDel = isDeleted(table, rec);
        if (localDel && !fileDel) return { outcome: 'skipped', reason: 'local-deleted', local };
        if (!localDel && fileDel) {
          if (table === 'places' && tempLocal !== null && tempLocal.placeId === id) return { outcome: 'skipped', reason: 'temp-default', local };
          return { outcome: 'updated', reason: 'tombstone', local };
        }
        if (localDel && fileDel) return { outcome: 'unchanged', local };
        const isSeed = (table === 'places' && id === 'home') || (table === 'sharedSettings' && id === 'homeZone');
        if (isSeed && own(local.raw, 'localSeq') === 1 && own(local.raw, 'rev') === null) return { outcome: 'updated', reason: 'seed', local };
        return { outcome: 'skipped', reason: 'local-differs', local };
      };
      const d = decide();
      outcomes.push({ table, id, outcome: d.outcome, ...(d.reason ? { reason: d.reason } : {}) });
      if (d.outcome === 'new') {
        writes.push({ table, mode: 'add', record: { ...rec, rev: null, dirty: 1, localSeq: 1 } });
      } else if (d.outcome === 'updated') {
        writes.push({ table, mode: 'put', record: { ...rec, ...(d.deleted ? { deleted: 1 } : {}), rev: null, dirty: 1, localSeq: nextSeq(d.local?.raw) } });
      }
      written.push({ table, index, rec, local: d.local, outcome: d.outcome, ...(d.reason ? { reason: d.reason } : {}) });
    });
  }

  const kindOf = (rec: Rec): EntryKind | null => KNOWN_KINDS.find((k) => k === rec.kind) ?? null;
  const problemAt = (w: (typeof written)[number], field: string, code: string): RecordProblem => ({
    table: w.table,
    index: w.index,
    kind: w.table === 'entries' ? kindOf(w.rec) : null,
    field,
    code,
  });

  // Check 1: no time to be written more than a day after this phone's now (design 5.6). One problem per record.
  const limit = ctx.now + limits.IMPORT_FUTURE_MAX_MS;
  const future: RecordProblem[] = [];
  let futureCount = 0;
  for (const w of written) {
    if (w.outcome !== 'new' && w.outcome !== 'updated') continue;
    const field = firstTimeAfter(w.table, w.rec, limit);
    if (field === null) continue;
    futureCount += 1;
    if (future.length < limits.PROBLEMS_SHOWN_MAX) future.push(problemAt(w, field, 'too-far-future'));
  }
  if (futureCount > 0) return { ok: false, refusal: refuse('future-time', future, futureCount) };

  // Check 2: a running timer on this phone is never changed, and no kind may end up with two (F-04).
  const runningAfter = new Map<string, Set<string>>();
  const addRunning = (rec: Rec) => {
    const kind = String(rec.kind);
    const set = runningAfter.get(kind) ?? new Set<string>();
    set.add(String(rec.id));
    runningAfter.set(kind, set);
  };
  for (const raw of Array.isArray(locals.runningLocal) ? locals.runningLocal : []) {
    const l = readLocal('entries', raw);
    if (l.valid && isLiveRunning(l.rebuilt!)) addRunning(l.rebuilt!);
  }
  for (const w of written) {
    if (w.table !== 'entries') continue;
    const lrec = w.local?.valid ? w.local.rebuilt! : null;
    if (w.outcome === 'updated' && lrec !== null && isLiveRunning(lrec)) return { ok: false, refusal: refuse('running-conflict') };
    if (lrec !== null && isLiveRunning(lrec)) addRunning(lrec);
    if ((w.outcome === 'new' || w.outcome === 'updated') && isLiveRunning(w.rec)) addRunning(w.rec);
  }
  for (const ids of runningAfter.values()) if (ids.size > 1) return { ok: false, refusal: refuse('running-conflict') };

  // Check 3: totals on the phone after the merge (N-10).
  const added = (t: Table) => outcomes.filter((o) => o.table === t && o.outcome === 'new').length;
  if (
    locals.counts.entries + added('entries') > limits.TOTAL_ENTRIES_MAX ||
    locals.counts.places + added('places') > limits.TOTAL_PLACES_MAX ||
    locals.counts.sharedSettings + added('sharedSettings') > limits.TOTAL_SETTINGS_MAX
  ) {
    return { ok: false, refusal: refuse('storage-limit') };
  }

  // The summary.
  const entries = zeroKinds(zeroCounts);
  const places = zeroCounts();
  const settings = zeroCounts();
  const willEntries = zeroKinds(() => 0);
  let willPlaces = 0;
  let newDeleted = 0;
  let keptLocal = 0;
  let parentNames = 0;
  const settingChanges: SettingChange[] = [];
  const homeZoneChange: SettingChange[] = [];
  const homeNameChange: SettingChange[] = [];
  const tempChange: SettingChange[] = [];
  for (const w of written) {
    const counts = w.table === 'entries' ? entries[kindOf(w.rec) ?? 'diaper'] : w.table === 'places' ? places : settings;
    counts[w.outcome] += 1;
    if (w.reason === 'local-differs') keptLocal += 1;
    if (w.outcome === 'new' && isDeleted(w.table, w.rec)) newDeleted += 1;
    if (w.outcome === 'updated' && w.reason === 'tombstone') {
      if (w.table === 'entries') willEntries[kindOf(w.rec) ?? 'diaper'] += 1;
      else willPlaces += 1;
    }
    if (w.outcome !== 'new' && w.outcome !== 'updated') continue;
    if (w.table === 'places' && w.rec.id === 'home') {
      if (w.local === null || !w.local.valid || w.local.rebuilt!.name !== w.rec.name) homeNameChange.push({ what: 'homeName', to: String(w.rec.name) });
    } else if (w.table === 'sharedSettings') {
      if (w.rec.key === 'homeZone') homeZoneChange.push({ what: 'homeZone', to: String(w.rec.value) });
      else if (w.rec.key === 'tempLocation') tempChange.push({ what: 'tempLocation', to: w.rec.value === null ? null : String(own(w.rec.value, 'name')) });
      else parentNames += 1;
    }
  }
  settingChanges.push(...homeZoneChange, ...homeNameChange, ...tempChange);
  if (parentNames > 0) settingChanges.push({ what: 'parentNames', count: parentNames });

  const meta = checked.meta;
  const result: ImportPlan = {
    outcomes,
    summary: {
      file: {
        ...meta,
        exportedAt: meta.exportedAt !== null && meta.exportedAt > limit ? null : meta.exportedAt,
        fromThisPhone: meta.exportedBy !== null && meta.exportedBy === ctx.deviceId,
      },
      entries,
      places,
      settings,
      newDeleted,
      willDelete: { entries: willEntries, places: willPlaces, total: willEntries.diaper + willEntries.feed + willEntries.sleep + willEntries.solids + willPlaces },
      settingChanges,
      keptLocal,
      unreadableInFile: checked.unreadableInFile,
      changesExisting: outcomes.some((o) => o.outcome === 'updated'),
      nothingToDo: outcomes.every((o) => o.outcome === 'unchanged' || o.outcome === 'skipped'),
    },
  };
  planWrites.set(result, writes);
  return { ok: true, plan: result };
}

/** Never throws: anything unexpected becomes a refusal. */
export function planMerge(
  checked: CheckedFile,
  locals: LocalSnapshot,
  ctx: { now: UtcMs; deviceId: Uuid; limits?: Partial<ImportLimits> },
): PlanResult {
  try {
    return plan(checked, locals, ctx);
  } catch {
    return { ok: false, refusal: refuse('bad-envelope') };
  }
}
