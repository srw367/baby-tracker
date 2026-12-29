// Shapes of the export file and of what the check and the plan return (design export-import 2.1, 5.2, 5.6). Types and
// two constants only; no code that touches data.
import type { Entry, EntryKind, PlaceRecord, SharedSettingRecord, UtcMs, Uuid } from '../domain/types';

export const EXPORT_FORMAT = 'baby-tracker-export';

export type PlaceExport = Omit<PlaceRecord, 'dirty' | 'localSeq'>;
export type SettingExport = Omit<SharedSettingRecord, 'dirty' | 'localSeq'>;
export type Table = 'entries' | 'places' | 'sharedSettings';

export interface UnreadableRecord {
  table: Table;
  /** A JSON-safe copy of the stored record without dirty/localSeq (design 2.3). */
  record: unknown;
}

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  schemaVersion: number;
  exportedAt: UtcMs;
  exportedBy: Uuid;
  appVersion: string;
  entries: Entry[];
  places: PlaceExport[];
  sharedSettings: SettingExport[];
  unreadable?: UnreadableRecord[];
}

/** Raw stored records, as backupRepo.readSnapshot() returns them. */
export interface Snapshot {
  entries: unknown[];
  places: unknown[];
  sharedSettings: unknown[];
}

/** Kinds added after version 2: a count is there only when the kind occurs. */
type LaterKind = 'medicine' | 'temperature' | 'growth' | 'outing';
export type EntryCounts<T> = Record<Exclude<EntryKind, LaterKind>, T> & Partial<Record<LaterKind, T>>;

export interface ExportCounts {
  entries: EntryCounts<number>;
  deleted: number;
  running: number;
  places: number;
  settings: number;
  unreadable: number;
  /** How many of the unreadable records have a time that is too late (a clock or date problem). Part of `unreadable`. */
  futureTime: number;
}

export type RefusalReason =
  | 'empty'
  | 'too-big'
  | 'read-failed'
  | 'test-file'
  | 'not-json'
  | 'not-export'
  | 'newer'
  | 'bad-version'
  | 'bad-envelope'
  | 'too-many-records'
  | 'bad-records'
  | 'future-time'
  | 'running-conflict'
  | 'storage-limit'
  | 'over-budget'
  | 'changed'
  | 'write-failed';

/** App values only: never text from the file (design 5.2). */
export interface RecordProblem {
  table: Table;
  index: number;
  kind: EntryKind | null;
  field: string;
  code: string;
}

export interface Refusal {
  reason: RefusalReason;
  problems: RecordProblem[];
  problemCount: number;
}

export interface FileMeta {
  schemaVersion: number;
  exportedAt: UtcMs | null;
  exportedBy: Uuid | null;
  appVersion: string | null;
}

declare const checkedBrand: unique symbol;
/** Made only by checkImportText (tracked at run time too: isCheckedFile). */
export interface CheckedFile {
  readonly [checkedBrand]: true;
  meta: FileMeta;
  entries: Entry[];
  places: PlaceExport[];
  sharedSettings: SettingExport[];
  unreadableInFile: number;
}

export type CheckResult = { ok: true; checked: CheckedFile } | { ok: false; refusal: Refusal };

export { ENTRY_KINDS as KNOWN_KINDS } from '../domain/types';
export const refuse = (reason: RefusalReason, problems: RecordProblem[] = [], problemCount = problems.length): Refusal => ({
  reason,
  problems,
  problemCount,
});
