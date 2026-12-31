// planMerge: the dry-run plan of an import (design export-import 5.6) and the merge rule for ids that already exist
// (design 6). Pure; never throws. Nothing here uses a clock or `rev` to decide which copy wins (D-04): only facts that
// do not depend on either. The plan also holds the exact records to write; applyImport takes them from a plan it made
// again inside the write transaction, never from the one the screen showed.
import { isBaby } from '../domain/baby';
import { own, rebuildEntry, rebuildPlace, rebuildSetting } from '../domain/rebuild';
import { isDistinctMedicineLabel, medicineLabelKey, MEDICINE_PRODUCT_PREFIX } from '../domain/medicine-label';
import { parseTempLocation } from '../domain/temp-location';
import type { Baby, Entry, EntryKind, MedicineEntry, UtcMs, Uuid } from '../domain/types';
import { PAIR_PREFIX, validateEntry, validatePlace, validateSharedSetting } from '../domain/validate';
import type { Issue } from '../domain/validate';
import { isUntouchedDefault, nextSeq } from '../domain/write-rules';
import { KNOWN_KINDS, refuse } from './envelope';
import type { CheckedFile, EntryCounts, FileMeta, PlaceExport, RecordProblem, Refusal, SettingExport, Table } from './envelope';
import { resolveLimits, RUNNING_PER_DEVICE_MAX } from './limits';
import type { ImportLimits } from './limits';
import { firstTimeAfter } from './time-bounds';

export type Outcome = 'new' | 'updated' | 'unchanged' | 'skipped';
export type Reason =
  | 'tombstone'
  | 'seed'
  | 'local-unreadable' // why 'updated'
  | 'local-differs'
  | 'local-deleted'
  | 'local-damaged'
  | 'temp-default'
  | 'pair-limit'; // why 'skipped'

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
  | { what: 'baby'; to: Baby | null } // null: an unreadable value on the phone is removed
  | { what: 'parentNames'; count: number }
  | { what: 'pairAnswers'; count: number };

export interface ImportSummary {
  file: FileMeta & { fromThisPhone: boolean };
  entries: EntryCounts<Counts>;
  places: Counts;
  settings: Counts;
  newDeleted: number;
  willDelete: { entries: EntryCounts<number>; places: number; total: number };
  settingChanges: SettingChange[];
  /** The medicine entries among willDelete, with this phone's values (a damaged one: the file's), newest first (F-21). */
  deletedMedicine: MedicineEntry[];
  keptLocal: number;
  unreadableInFile: number;
  changesExisting: boolean;
  nothingToDo: boolean;
  ambiguousMedicineChoices?: boolean;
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
  medicineProducts?: unknown[];
  /** Connected to the home server: a damaged row with a `rev` is left for the server's copy (D-09, sync 5.2). */
  connected?: boolean;
  /** `sharedSettings` counts the settings other than `pair:` records; `pairSettings` those records (missing means 0). */
  counts: { entries: number; places: number; sharedSettings: number; pairSettings?: number };
}

export type PlanResult = { ok: true; plan: ImportPlan } | { ok: false; refusal: Refusal };

/** One record to store: `add` for a new id (an id that appeared meanwhile fails), `put` for a replacement. */
export interface PlannedWrite {
  table: Table;
  mode: 'add' | 'put';
  record: Record<string, unknown>;
}

const planWrites = new WeakMap<object, PlannedWrite[]>();
const previewState = new WeakMap<ImportPlan, string>();
/** The records a plan made by planMerge would write; undefined for any other object. */
export const writesOf = (plan: unknown): PlannedWrite[] | undefined =>
  typeof plan === 'object' && plan !== null ? planWrites.get(plan) : undefined;

export function matchesPreview(preview: ImportPlan, current: ImportPlan): boolean {
  const before = previewState.get(preview);
  return before !== undefined && before === previewState.get(current);
}

/** Refuse repairs of damaged rows if this comparison cannot represent their full stored state. */
function snapshotForReplacement(value: unknown): string {
  const seen = new WeakSet<object>();
  function serialize(node: unknown, depth: number): string {
    if (typeof node === 'string') return JSON.stringify(node);
    if (typeof node === 'bigint') return `${node}n`;
    if (typeof node === 'number') return Object.is(node, -0) ? '-0' : String(node);
    if (node == null || typeof node === 'boolean') return String(node);
    if (typeof node !== 'object' || depth > 32 || seen.has(node)) throw new Error('Unsupported stored value');
    seen.add(node);
    const prototype = Object.getPrototypeOf(node);
    const descriptors = Object.getOwnPropertyDescriptors(node);
    if (Array.isArray(node)) {
      if (prototype !== Array.prototype || Reflect.ownKeys(descriptors).length !== node.length + 1) throw new Error('Unsupported stored array');
      const items: string[] = [];
      for (let i = 0; i < node.length; i++) {
        const desc = descriptors[String(i)];
        if (!desc || !('value' in desc) || !desc.enumerable) throw new Error('Unsupported stored array item');
        items.push(serialize(desc.value, depth + 1));
      }
      return `[${items.join(',')}]`;
    }
    // Only own data participates in matching or repair. IndexedDB does not persist custom prototypes.
    const hasPlainInheritedFields = prototype !== null && Object.getPrototypeOf(prototype) === Object.prototype && !Object.hasOwn(prototype, 'constructor');
    if (prototype !== Object.prototype && prototype !== null && !hasPlainInheritedFields) throw new Error('Unsupported stored object');
    const fields: string[] = [];
    for (const key of Reflect.ownKeys(descriptors)) {
      const desc = typeof key === 'string' ? descriptors[key] : undefined;
      if (!desc || !('value' in desc) || !desc.enumerable) throw new Error('Unsupported stored field');
      fields.push(`${JSON.stringify(key)}:${serialize(desc.value, depth + 1)}`);
    }
    return `${prototype === null ? 'null' : ''}{${fields.join(',')}}`;
  }
  return serialize(value, 0);
}

type Rec = Record<string, unknown>;
const zeroCounts = (): Counts => ({ new: 0, updated: 0, unchanged: 0, skipped: 0 });
const zeroKinds = <T>(v: () => T): EntryCounts<T> => ({ diaper: v(), feed: v(), sleep: v(), solids: v() });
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
const isPair = (table: Table, id: string): boolean => table === 'sharedSettings' && id.startsWith(PAIR_PREFIX);
const isLiveRunning = (rec: Rec): boolean => rec.running === 1 && rec.deleted === 0;
/** Row 5 for an entry: deleted as in the file (D-05), but with this phone's own values, so a correction made here is
 *  not lost. The local-only dose confirmation stays with it, as with a delete on this phone. */
const deletedHere = (local: Local): Rec => ({
  ...local.rebuilt,
  deleted: 1,
  ...(own(local.raw, 'doseHistoryConfirmed') === 1 ? { doseHistoryConfirmed: 1 } : {}),
});
const newestFirst = (a: Entry, b: Entry): number => b.start - a.start || b.createdAt - a.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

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
  const replacements: string[] = [];
  const conflicts: RecordProblem[] = [];
  let conflictCount = 0;
  let pairCount = locals.counts.pairSettings ?? 0; // on the phone, plus those accepted from this file
  const written: Array<{ table: Table; index: number; rec: Rec; local: Local | null; outcome: Outcome; reason?: Reason }> = [];

  for (const [table, list] of lists) {
    const idField = table === 'sharedSettings' ? 'key' : 'id';
    list.forEach((rec, index) => {
      const id = rec[idField] as string;
      const decide = (): { outcome: Outcome; reason?: Reason; deleted?: 1; local: Local | null } => {
        if (!maps[table].has(id)) {
          if (!isPair(table, id)) return { outcome: 'new', local: null };
          if (pairCount >= limits.PAIR_SETTINGS_MAX) return { outcome: 'skipped', reason: 'pair-limit', local: null };
          pairCount += 1;
          return { outcome: 'new', local: null };
        }
        const local = readLocal(table, maps[table].get(id));
        if (!local.valid) {
          const rev = own(local.raw, 'rev');
          if (locals.connected && rev !== null && rev !== undefined) return { outcome: 'skipped', reason: 'local-damaged', local };
          // Row 3: a damaged local record takes the file's copy, and stays deleted if it was deleted (D-05).
          const wasDeleted = table !== 'sharedSettings' && own(local.raw, 'deleted') === 1;
          if (wasDeleted && table === 'places' && id === 'home') return { outcome: 'skipped', reason: 'local-deleted', local };
          return { outcome: 'updated', reason: 'local-unreadable', ...(wasDeleted ? { deleted: 1 as const } : {}), local };
        }
        const lrec = local.rebuilt!;
        // An answer is its value: when it was given doesn't matter, and this phone's stays.
        if (isPair(table, id)) return lrec.value === rec.value ? { outcome: 'unchanged', local } : { outcome: 'skipped', reason: 'local-differs', local };
        const wrongKind = table === 'entries' && lrec.kind !== rec.kind;
        const wrongProduct = table === 'sharedSettings' && id.startsWith(MEDICINE_PRODUCT_PREFIX) && lrec.value !== rec.value;
        if (wrongKind || wrongProduct) {
          conflictCount += 1;
          if (conflicts.length < limits.PROBLEMS_SHOWN_MAX) {
            conflicts.push({ table, index, kind: table === 'entries' ? rec.kind as EntryKind : null, field: wrongKind ? 'kind' : 'value', code: 'identity-conflict' });
          }
          return { outcome: 'skipped', local };
        }
        if (canon(rec) === canon(lrec)) return { outcome: 'unchanged', local };
        const localDel = isDeleted(table, lrec);
        const fileDel = isDeleted(table, rec);
        if (localDel && !fileDel) return { outcome: 'skipped', reason: 'local-deleted', local };
        if (!localDel && fileDel) {
          if (table === 'places' && tempLocal !== null && tempLocal.placeId === id) return { outcome: 'skipped', reason: 'temp-default', local };
          return { outcome: 'updated', reason: 'tombstone', local };
        }
        if (localDel && fileDel) return { outcome: 'unchanged', local };
        if (isUntouchedDefault(table, id, local.raw)) return { outcome: 'updated', reason: 'seed', local };
        return { outcome: 'skipped', reason: 'local-differs', local };
      };
      const d = decide();
      outcomes.push({ table, id, outcome: d.outcome, ...(d.reason ? { reason: d.reason } : {}) });
      if (d.outcome === 'new') {
        writes.push({ table, mode: 'add', record: { ...rec, rev: null, dirty: 1, localSeq: 1 } });
      } else if (d.outcome === 'updated') {
        replacements.push(snapshotForReplacement(d.local?.raw));
        const next = table === 'entries' && d.reason === 'tombstone' ? deletedHere(d.local!) : { ...rec, ...(d.deleted ? { deleted: 1 } : {}) };
        // The phone's rev stays, so a server can tell what this phone had seen; a damaged row's is not trusted (#230).
        const rev = d.local?.valid ? d.local.rebuilt!.rev : null;
        writes.push({ table, mode: 'put', record: { ...next, rev, dirty: 1, localSeq: nextSeq(own(d.local?.raw, 'localSeq')) } });
      }
      written.push({ table, index, rec, local: d.local, outcome: d.outcome, ...(d.reason ? { reason: d.reason } : {}) });
    });
  }

  if (conflictCount > 0) return { ok: false, refusal: refuse('bad-records', conflicts, conflictCount) };
  const affectedLabels = checked.sharedSettings.filter((s) => s.key.startsWith(MEDICINE_PRODUCT_PREFIX));
  const labelsById = new Map<string, string>();
  for (const raw of locals.medicineProducts ?? []) {
    const local = readLocal('sharedSettings', raw);
    if (local.valid && typeof local.rebuilt?.key === 'string' && typeof local.rebuilt.value === 'string') {
      labelsById.set(local.rebuilt.key, medicineLabelKey(local.rebuilt.value));
    }
  }
  for (const write of writes) {
    const { key, value } = write.record;
    if (write.table === 'sharedSettings' && typeof key === 'string' && key.startsWith(MEDICINE_PRODUCT_PREFIX) && typeof value === 'string') {
      labelsById.set(key, medicineLabelKey(value));
    }
  }
  const labelCounts = new Map<string, number>();
  for (const label of labelsById.values()) labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
  const ambiguousMedicineChoices = affectedLabels.some((s) => {
    const label = labelsById.get(s.key);
    return label !== undefined && (!isDistinctMedicineLabel(label) || (labelCounts.get(label) ?? 0) > 1);
  });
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

  // Check 2: a running timer on this phone is never changed, and an import leaves at most
  // RUNNING_PER_DEVICE_MAX of a kind from one device (ADR 0078). Another device's may run beside this phone's, as after a
  // sync (ADR 0076).
  const running = new Map<string, Set<string>>(); // kind and creating device -> ids
  const timersLike = (rec: Rec): Set<string> => {
    const key = `${String(rec.kind)} ${String(rec.createdBy)}`;
    const ids = running.get(key) ?? new Set<string>();
    running.set(key, ids);
    return ids;
  };
  for (const raw of Array.isArray(locals.runningLocal) ? locals.runningLocal : []) {
    const l = readLocal('entries', raw);
    if (l.valid && isLiveRunning(l.rebuilt!)) timersLike(l.rebuilt!).add(String(l.rebuilt!.id));
  }
  const incoming: Rec[] = [];
  for (const w of written) {
    if (w.table !== 'entries') continue;
    const lrec = w.local?.valid ? w.local.rebuilt! : null;
    if (w.outcome === 'updated' && lrec !== null && isLiveRunning(lrec)) return { ok: false, refusal: refuse('running-conflict') };
    if (lrec !== null && isLiveRunning(lrec)) timersLike(lrec).add(String(lrec.id));
    if ((w.outcome === 'new' || w.outcome === 'updated') && isLiveRunning(w.rec)) incoming.push(w.rec);
  }
  for (const rec of incoming) {
    const ids = timersLike(rec).add(String(rec.id));
    if (ids.size > RUNNING_PER_DEVICE_MAX) return { ok: false, refusal: refuse('running-conflict') };
  }
  // What runs here beside a timer the file brings. A change between the preview and the confirmation is asked again.
  const kinds = new Set(incoming.map((r) => String(r.kind)));
  const beside = [...running].filter(([key]) => kinds.has(key.split(' ')[0]!)).flatMap(([, ids]) => [...ids]).sort();

  // Check 3: totals on the phone after the merge (N-10).
  const added = (t: Table) => outcomes.filter((o) => o.table === t && o.outcome === 'new' && !isPair(t, o.id)).length;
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
  const deletedMedicine: MedicineEntry[] = [];
  let newDeleted = 0;
  let keptLocal = 0;
  let parentNames = 0;
  let pairAnswers = 0;
  const settingChanges: SettingChange[] = [];
  const homeZoneChange: SettingChange[] = [];
  const homeNameChange: SettingChange[] = [];
  const tempChange: SettingChange[] = [];
  const babyChange: SettingChange[] = [];
  for (const w of written) {
    const kind = kindOf(w.rec) ?? 'diaper';
    const counts = w.table === 'entries' ? (entries[kind] ??= zeroCounts()) : w.table === 'places' ? places : settings;
    counts[w.outcome] += 1;
    if (w.reason === 'local-differs') keptLocal += 1;
    if (w.outcome === 'new' && isDeleted(w.table, w.rec)) newDeleted += 1;
    if (w.outcome === 'updated' && isDeleted(w.table, w.rec) && own(w.local?.raw, 'deleted') !== 1) {
      if (w.table === 'entries') {
        willEntries[kind] = (willEntries[kind] ?? 0) + 1;
        if (kind === 'medicine') deletedMedicine.push((w.local?.valid ? w.local.rebuilt : w.rec) as unknown as MedicineEntry);
      } else willPlaces += 1;
    }
    if (w.outcome !== 'new' && w.outcome !== 'updated') continue;
    if (w.table === 'places' && w.rec.id === 'home') {
      if (w.local === null || !w.local.valid || w.local.rebuilt!.name !== w.rec.name) homeNameChange.push({ what: 'homeName', to: String(w.rec.name) });
    } else if (w.table === 'sharedSettings') {
      if (w.rec.key === 'homeZone') homeZoneChange.push({ what: 'homeZone', to: String(w.rec.value) });
      else if (w.rec.key === 'tempLocation') tempChange.push({ what: 'tempLocation', to: w.rec.value === null ? null : String(own(w.rec.value, 'name')) });
      // Added, or replacing one that can't be read: both values are shown, so a wrong file is noticed (decision 324).
      else if (w.rec.key === 'baby' && isBaby(w.rec.value)) babyChange.push({ what: 'baby', to: w.rec.value });
      else if (w.rec.key === 'baby' && w.local !== null && !w.local.valid) babyChange.push({ what: 'baby', to: null });
      else if (String(w.rec.key).startsWith('parentName:')) parentNames += 1;
      else if (String(w.rec.key).startsWith(PAIR_PREFIX) && w.rec.value === true) pairAnswers += 1;
    }
  }
  settingChanges.push(...homeZoneChange, ...homeNameChange, ...tempChange, ...babyChange);
  if (parentNames > 0) settingChanges.push({ what: 'parentNames', count: parentNames });
  if (pairAnswers > 0) settingChanges.push({ what: 'pairAnswers', count: pairAnswers });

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
      willDelete: { entries: willEntries, places: willPlaces, total: KNOWN_KINDS.reduce((total, kind) => total + (willEntries[kind] ?? 0), willPlaces) },
      settingChanges,
      deletedMedicine: deletedMedicine.sort(newestFirst),
      keptLocal,
      unreadableInFile: checked.unreadableInFile,
      changesExisting: outcomes.some((o) => o.outcome === 'updated'),
      nothingToDo: outcomes.every((o) => o.outcome === 'unchanged' || o.outcome === 'skipped'),
      ...(ambiguousMedicineChoices && { ambiguousMedicineChoices: true }),
    },
  };
  planWrites.set(result, writes);
  previewState.set(result, JSON.stringify({ outcomes, replacements, writes, beside, willDelete: result.summary.willDelete, ambiguousMedicineChoices }));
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
