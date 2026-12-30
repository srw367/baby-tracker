// Backup repository (design export-import 5.1, 5.7): reads for export and for the dry run, the all-or-nothing import,
// and the "last exported" time. Dexie only here; the rules live in io/merge.ts and domain/validate.ts.
// Rules this file keeps (and a unit test scans for):
//  - nothing in an import deletes: no delete, clear or bulkDelete call;
//  - no try/catch inside the transaction callback (catching a BulkError there would let Dexie commit the part that worked);
//  - errors are mapped once, outside the transaction, and their messages are dropped;
//  - awaiting something that is not a Dexie call (the storage estimate) happens before the transaction opens.
import type { AppDb } from '../db/schema';
import { MEDICINE_PRODUCT_PREFIX } from '../domain/medicine-label';
import { rebuildEntry, rebuildPlace, rebuildSetting } from '../domain/rebuild';
import type { Entry, UtcMs } from '../domain/types';
import { PAIR_PREFIX, validateEntry, validatePlace, validateSharedSetting } from '../domain/validate';
import { refuse } from '../io/envelope';
import type { CheckedFile, Refusal, Snapshot, Table } from '../io/envelope';
import { isCheckedFile } from '../io/import-check';
import { STORAGE_BUDGET_BYTES } from '../io/limits';
import { matchesPreview, planMerge, writesOf } from '../io/merge';
import type { ImportPlan, ImportSummary, LocalSnapshot, PlanResult } from '../io/merge';
import { EARLIEST_TIME_MS, LATEST_TIME_MS } from '../domain/limits';
import type { Deps } from './deps';
import { isConnected, noteImported, startFullRound } from './sync-flag';

export type ApplyResult = { ok: true; summary: ImportSummary } | { ok: false; refusal: Refusal };

class ImportChangedError extends Error {}
class RefusedError extends Error {
  constructor(readonly refusal: Refusal) {
    super('refused');
  }
}

const VALIDATE_CTX = { now: 0, mode: 'import' } as const;

/** `onImported` runs after a committed import (even one that changed nothing), never after a refused one (#11, N-09). */
export interface BackupHooks {
  onImported?: () => void;
}

export function createBackupRepository(db: AppDb, deps: Deps, hooks: BackupHooks = {}) {
  /** Reads what planMerge needs. Call inside a transaction that covers the three tables. */
  async function readLocals(checked: CheckedFile): Promise<LocalSnapshot> {
    const [entries, places, settings, running, nEntries, nPlaces, nSettings, nPairs, medicineProducts, connected] = await Promise.all([
      db.entries.bulkGet(checked.entries.map((e) => e.id)),
      db.places.bulkGet(checked.places.map((p) => p.id)),
      db.sharedSettings.bulkGet([...checked.sharedSettings.map((s) => s.key), 'tempLocation']),
      db.entries.where('running').equals(1).toArray(),
      db.entries.count(),
      db.places.count(),
      db.sharedSettings.count(),
      db.sharedSettings.where('key').startsWith(PAIR_PREFIX).count(),
      checked.sharedSettings.some((s) => s.key.startsWith(MEDICINE_PRODUCT_PREFIX))
        ? db.sharedSettings.where('key').startsWith(MEDICINE_PRODUCT_PREFIX).toArray() : [],
      isConnected(db),
    ]);
    const map = (keys: string[], rows: unknown[]) => {
      const m = new Map<string, unknown>();
      keys.forEach((k, i) => {
        if (rows[i] !== undefined) m.set(k, rows[i]);
      });
      return m;
    };
    return {
      entries: map(checked.entries.map((e) => e.id), entries),
      places: map(checked.places.map((p) => p.id), places),
      sharedSettings: map([...checked.sharedSettings.map((s) => s.key), 'tempLocation'], settings),
      runningLocal: running,
      medicineProducts,
      connected,
      counts: { entries: nEntries, places: nPlaces, sharedSettings: nSettings - nPairs, pairSettings: nPairs },
    };
  }

  const planFrom = (checked: CheckedFile, locals: LocalSnapshot): PlanResult =>
    planMerge(checked, locals, { now: deps.now(), deviceId: deps.deviceId });

  /** Defence in depth: the repository never writes a record it has not validated. */
  function isValidToWrite(table: Table, rec: Record<string, unknown>): boolean {
    const rebuilt = table === 'entries' ? rebuildEntry(rec) : table === 'places' ? rebuildPlace(rec) : rebuildSetting(rec);
    const issues =
      table === 'entries'
        ? validateEntry(rebuilt as Entry, VALIDATE_CTX)
        : table === 'places'
          ? validatePlace(rebuilt as never, VALIDATE_CTX)
          : validateSharedSetting(rebuilt as never, VALIDATE_CTX);
    return issues.length === 0;
  }

  return {
    /** Raw stored records of the three shared tables, from one read-only transaction (a consistent snapshot). */
    async readSnapshot(): Promise<Snapshot> {
      return db.transaction('r', db.entries, db.places, db.sharedSettings, async () => ({
        entries: await db.entries.toArray(),
        places: await db.places.toArray(),
        sharedSettings: await db.sharedSettings.toArray(),
      }));
    },

    /** The dry run: reads, plans, writes nothing. Never rejects. */
    async planImport(checked: CheckedFile): Promise<PlanResult> {
      try {
        if (!isCheckedFile(checked)) return { ok: false, refusal: refuse('bad-envelope') };
        const locals = await db.transaction('r', db.entries, db.places, db.sharedSettings, db.deviceMeta, () => readLocals(checked));
        return planFrom(checked, locals);
      } catch {
        return { ok: false, refusal: refuse('write-failed') };
      }
    },

    /** The write: all or nothing. Never rejects; every failure is a Refusal value. */
    async applyImport(checked: CheckedFile, plan: ImportPlan, fileSize: number, within?: () => Promise<() => void>): Promise<ApplyResult> {
      try {
        if (!isCheckedFile(checked) || writesOf(plan) === undefined) return { ok: false, refusal: refuse('changed') };

        // N-10: before and outside the transaction. No estimate, or no usage in it: the check is skipped.
        let usage: unknown;
        try {
          usage = (await deps.estimate?.())?.usage;
        } catch {
          usage = undefined;
        }
        if (typeof usage === 'number' && Number.isFinite(usage) && usage + fileSize > STORAGE_BUDGET_BYTES) {
          return { ok: false, refusal: refuse('over-budget') };
        }

        let committed: (() => void) | undefined;
        const summary = await db.transaction('rw', db.entries, db.places, db.sharedSettings, db.deviceMeta, async () => {
          const again = planFrom(checked, await readLocals(checked));
          if (!again.ok) throw new RefusedError(again.refusal);
          if (!matchesPreview(plan, again.plan)) throw new ImportChangedError();
          committed = await within?.(); // part of the same write (the "same phone" answer), before any record
          const writes = writesOf(again.plan) ?? [];
          for (const w of writes) if (!isValidToWrite(w.table, w.record)) throw new ImportChangedError();
          const rows = (table: Table, mode: 'add' | 'put') => writes.filter((w) => w.table === table && w.mode === mode).map((w) => w.record);
          // add, not put, for new records: an id that appeared meanwhile fails instead of being overwritten.
          await db.places.bulkAdd(rows('places', 'add') as never[]);
          await db.places.bulkPut(rows('places', 'put') as never[]);
          await db.sharedSettings.bulkAdd(rows('sharedSettings', 'add') as never[]);
          await db.sharedSettings.bulkPut(rows('sharedSettings', 'put') as never[]);
          await db.entries.bulkAdd(rows('entries', 'add') as never[]);
          await db.entries.bulkPut(rows('entries', 'put') as never[]);
          await noteImported(db, (rows('entries', 'add') as unknown as { id: string }[]).map((r) => r.id));
          if (again.plan.outcomes.some((o) => o.reason === 'local-damaged')) await startFullRound(db);
          return again.plan.summary;
        });
        committed?.();
        try {
          hooks.onImported?.();
        } catch {
          // a hook failure must not turn a committed import into a refusal
        }
        return { ok: true, summary };
      } catch (e) {
        if (e instanceof RefusedError) return { ok: false, refusal: e.refusal };
        if (e instanceof ImportChangedError) return { ok: false, refusal: refuse('changed') };
        return { ok: false, refusal: refuse('write-failed') }; // the message is dropped
      }
    },

    /** When a JSON backup was last saved here; null when never or when the stored value is not a plausible time. */
    async getLastExportAt(): Promise<UtcMs | null> {
      const row = await db.deviceMeta.get('lastExportAt');
      const v = row?.value;
      return typeof v === 'number' && Number.isSafeInteger(v) && v >= EARLIEST_TIME_MS && v <= LATEST_TIME_MS ? v : null;
    },

    async setLastExportAt(at: UtcMs): Promise<void> {
      await db.transaction('rw', db.deviceMeta, () => db.deviceMeta.put({ key: 'lastExportAt', value: at }));
    },
  };
}

export type BackupRepository = ReturnType<typeof createBackupRepository>;
