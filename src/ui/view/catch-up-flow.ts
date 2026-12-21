// Catch-up save flow over the repository interface (F-22, docs/design/catch-up.md 5.2, 6.2; ADR 0044). No DOM.
// check -> block / warn -> mint ids -> one createBatch -> on an unknown failure, look for the ids (reconcile).
import type { DayKey, IanaZone, UtcMs, Uuid } from '../../domain/types';
import type { BatchResult, EntryRepository } from '../../repo/entries';
import { ConflictError, ValidationError } from '../../repo/errors';
import { dayKeyOf } from '../../time/days';
import { checkCatchUp, resolveRow } from './catch-up-vm';
import type { CatchUpRow, RowIssue, RowWarning } from './catch-up-vm';
import type { LocalDay } from './time-vm';

export interface CatchUpDraft {
  rows: CatchUpRow[];
  day: LocalDay;
  /** The phone zone the typed times were read in. */
  zone: IanaZone;
  /** Minted once per attempt with newBatchIds and kept for a retry (a late commit then hits a repeated id). */
  ids: Uuid[] | null;
  /** warningSig of the warnings the parent was shown. */
  confirmedSig: string | null;
}

export interface CatchUpEnv {
  now(): UtcMs;
  zone(): IanaZone;
  homeZone: IanaZone;
  unit: 'us' | 'metric';
}

export type CatchUpRepo = Pick<EntryRepository, 'listByDay' | 'newBatchIds' | 'createBatch'>;

export type Outcome =
  | { kind: 'blocked'; issues: RowIssue[] }
  | { kind: 'warned'; warnings: RowWarning[] }
  | { kind: 'zone-changed' }
  | { kind: 'saved'; result: BatchResult; day: DayKey; count: number }
  | { kind: 'saved-reconciled'; day: DayKey; count: number }
  | { kind: 'failed' }
  | { kind: 'unknown'; day: DayKey };

/** Order-independent: sorted "key:code" joined by "|". */
export const warningSig = (warnings: readonly RowWarning[]): string => warnings.map((w) => `${w.key}:${w.code}`).sort().join('|');

/** Any row change: the confirmation and the ids of the attempt are void. */
export function clearConfirmation(draft: Pick<CatchUpDraft, 'confirmedSig' | 'ids'>): void {
  draft.confirmedSig = null;
  draft.ids = null;
}

const TEN_MIN = 10 * 60_000;

/** The home days the rows touch (start and end, with a margin for the duplicate window). */
function homeDays(draft: CatchUpDraft, env: CatchUpEnv, now: UtcMs): DayKey[] {
  const days = new Set<DayKey>();
  for (const row of draft.rows) {
    const r = resolveRow(row, { day: draft.day, zone: draft.zone, now });
    for (const t of [r.start, r.end]) {
      if (t === null) continue;
      for (const at of [t - TEN_MIN, t, t + TEN_MIN]) days.add(dayKeyOf(at, env.homeZone));
    }
  }
  return [...days];
}

async function readDays(repo: CatchUpRepo, days: readonly DayKey[], homeZone: IanaZone) {
  const seen = new Map<string, Awaited<ReturnType<CatchUpRepo['listByDay']>>[number]>();
  for (const d of days) for (const e of await repo.listByDay(d, homeZone)) seen.set(e.id, e);
  return [...seen.values()];
}

function rowIssuesFrom(err: ValidationError, rowsOf: readonly (readonly string[])[]): RowIssue[] {
  const out: RowIssue[] = [];
  for (const i of err.issues) {
    const m = /^batch\[(\d+)\]\.?(.*)$/.exec(i.field);
    if (!m) continue;
    const rest = m[2] ?? '';
    const field: RowIssue['field'] = rest.startsWith('start') ? 'start' : rest.startsWith('end') ? 'end' : 'details';
    for (const key of rowsOf[Number(m[1])] ?? []) out.push({ key, field, code: `${rest}/${i.code}` });
  }
  return out;
}

export async function saveCatchUp(repo: CatchUpRepo, env: CatchUpEnv, draft: CatchUpDraft): Promise<Outcome> {
  const zone = env.zone();
  if (zone !== draft.zone) {
    // The times were typed in another zone: re-read them in the new one and stop once (D-10).
    draft.zone = zone;
    clearConfirmation(draft);
    return { kind: 'zone-changed' };
  }
  const now = env.now();
  const days = homeDays(draft, env, now);
  let existing;
  try {
    existing = await readDays(repo, days, env.homeZone);
  } catch {
    return { kind: 'failed' };
  }
  const { issues, warnings, plan } = checkCatchUp(draft.rows, { day: draft.day, zone: draft.zone, now, unit: env.unit, existing });
  if (issues.length > 0) return { kind: 'blocked', issues };
  const sig = warningSig(warnings);
  if (warnings.length > 0 && sig !== draft.confirmedSig) {
    draft.confirmedSig = sig;
    return { kind: 'warned', warnings };
  }
  const firstStart = Math.min(...plan.inputs.map((i) => i.start ?? (i.details as { segments: Array<{ start: number }> }).segments[0]!.start));
  const day = dayKeyOf(firstStart, env.homeZone);
  const count = plan.inputs.length;
  if (draft.ids === null || draft.ids.length !== count) draft.ids = repo.newBatchIds(count);
  const ids = draft.ids;
  try {
    const result = await repo.createBatch(plan.inputs, { expectedZone: draft.zone, ids });
    return { kind: 'saved', result, day, count };
  } catch (err) {
    if (err instanceof ValidationError) {
      draft.ids = null;
      const mapped = rowIssuesFrom(err, plan.rowsOf);
      return { kind: 'blocked', issues: mapped.length > 0 ? mapped : plan.rowsOf.flat().map((key) => ({ key, field: 'details' as const, code: 'batch/refused' })) };
    }
    if (err instanceof ConflictError && err.reason === 'zone-changed') {
      draft.zone = env.zone();
      clearConfirmation(draft);
      return { kind: 'zone-changed' };
    }
  }
  // Any other failure: the transaction may still have committed (e.g. a timeout after commit). Look for the ids.
  try {
    const found = await readDays(repo, days, env.homeZone);
    return found.some((e) => ids.includes(e.id)) ? { kind: 'saved-reconciled', day, count } : { kind: 'failed' };
  } catch {
    return { kind: 'unknown', day };
  }
}
