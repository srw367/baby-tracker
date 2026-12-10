// checkImportText: the dry-run check of an import file (design export-import 5.2). Pure; never throws.
// Order: parse, envelope gate, version gate (before any record is read), list caps, then per record: its own version,
// migration from that version, rebuild, validation in 'import' mode. Any problem refuses the whole file.
// No text from the file ever leaves this module: problems carry app codes and fixed field paths only, and the message
// of any error is dropped.
import { migrateRecord } from '../db/migrations';
import { EARLIEST_TIME_MS, LATEST_TIME_MS } from '../domain/limits';
import { own, rebuildEntry, rebuildPlace, rebuildSetting } from '../domain/rebuild';
import { SCHEMA_VERSION } from '../domain/schema-version';
import type { Entry } from '../domain/types';
import { validateEntry, validatePlace, validateSharedSetting } from '../domain/validate';
import type { Issue } from '../domain/validate';
import { EXPORT_FORMAT, KNOWN_KINDS, refuse } from './envelope';
import type { CheckedFile, CheckResult, FileMeta, PlaceExport, RecordProblem, SettingExport, Table } from './envelope';
import { resolveLimits } from './limits';
import type { ImportLimits } from './limits';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const APP_VERSION = /^[0-9A-Za-z.+-]{1,40}$/;
const TABLES: readonly Table[] = ['entries', 'places', 'sharedSettings'];
const VALIDATE_CTX = { now: 0, mode: 'import' } as const; // import mode has no clock

/** Every CheckedFile this module made. applyImport accepts only these (a copy or a hand-built object is refused). */
const made = new WeakSet<object>();
export const isCheckedFile = (x: unknown): x is CheckedFile => typeof x === 'object' && x !== null && made.has(x);

const isPlain = (v: unknown): v is object => typeof v === 'object' && v !== null && !Array.isArray(v);
const isVersion = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1;
const isInRange = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= EARLIEST_TIME_MS && v <= LATEST_TIME_MS;

/** The record's kind when it is a kind this app knows, else null: file text never becomes a problem value. */
function knownKind(table: Table, raw: unknown): RecordProblem['kind'] {
  if (table !== 'entries') return null;
  const k = own(raw, 'kind');
  return KNOWN_KINDS.find((x) => x === k) ?? null;
}

function readMeta(top: object, schemaVersion: number): FileMeta {
  const at = own(top, 'exportedAt');
  const by = own(top, 'exportedBy');
  const app = own(top, 'appVersion');
  return {
    schemaVersion,
    exportedAt: isInRange(at) ? at : null,
    exportedBy: typeof by === 'string' && UUID_V4.test(by) ? by : null,
    appVersion: typeof app === 'string' && APP_VERSION.test(app) ? app : null,
  };
}

function run(text: string, opts: { limits?: Partial<ImportLimits> | 'none' } | undefined): CheckResult {
  const limits = resolveLimits(opts?.limits);

  // 2. One leading BOM is allowed. The parser's message is never kept: WebKit's can quote the file.
  let top: unknown;
  try {
    top = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    return { ok: false, refusal: refuse('not-json') };
  }
  // 3. The envelope.
  if (!isPlain(top) || own(top, 'format') !== EXPORT_FORMAT) return { ok: false, refusal: refuse('not-export') };

  // 4. The version gate, before any record is read.
  const envVersion = own(top, 'schemaVersion');
  if (!isVersion(envVersion)) return { ok: false, refusal: refuse('bad-version') };
  if (envVersion > SCHEMA_VERSION) return { ok: false, refusal: refuse('newer') };

  // 5. The lists and their caps.
  const lists = TABLES.map((t) => own(top, t));
  const unreadable = own(top, 'unreadable');
  if (!lists.every(Array.isArray) || (Object.hasOwn(top, 'unreadable') && !Array.isArray(unreadable))) {
    return { ok: false, refusal: refuse('bad-envelope') };
  }
  const [entries, places, settings] = lists as unknown[][];
  if (
    entries!.length > limits.IMPORT_MAX_ENTRIES ||
    places!.length > limits.IMPORT_MAX_PLACES ||
    settings!.length > limits.IMPORT_MAX_SETTINGS ||
    (Array.isArray(unreadable) && unreadable.length > limits.IMPORT_MAX_UNREADABLE)
  ) {
    return { ok: false, refusal: refuse('too-many-records') };
  }

  // 6. Metadata is informational and never refuses a file.
  const meta = readMeta(top, envVersion);

  // 7. Every record of every table, so the problem list is complete.
  const problems: RecordProblem[] = [];
  let problemCount = 0;
  const add = (p: RecordProblem) => {
    problemCount += 1;
    if (problems.length < limits.PROBLEMS_SHOWN_MAX) problems.push(p);
  };
  const out: { entries: Entry[]; places: PlaceExport[]; sharedSettings: SettingExport[] } = { entries: [], places: [], sharedSettings: [] };
  const seen: Record<Table, Set<string>> = { entries: new Set(), places: new Set(), sharedSettings: new Set() };
  const running = new Map<string, number>(); // kind -> live running entries so far

  TABLES.forEach((table, t) => {
    const list = lists[t] as unknown[];
    list.forEach((raw, index) => {
      const problem = (field: string, code: string) => add({ table, index, kind: knownKind(table, raw), field, code });
      if (!isPlain(raw)) return problem('record', 'not-object');
      const version = own(raw, 'schemaVersion');
      if (!isVersion(version)) return problem('schemaVersion', 'bad-version');
      if (version > envVersion) return problem('schemaVersion', 'newer-record');

      let migrated: unknown;
      try {
        migrated = migrateRecord(raw, table, version);
      } catch {
        return problem('record', 'migrate-failed');
      }
      const rebuilt = table === 'entries' ? rebuildEntry(migrated) : table === 'places' ? rebuildPlace(migrated) : rebuildSetting(migrated);
      const issues: Issue[] =
        table === 'entries'
          ? validateEntry(rebuilt as Entry, VALIDATE_CTX)
          : table === 'places'
            ? validatePlace(rebuilt as PlaceExport, VALIDATE_CTX)
            : validateSharedSetting(rebuilt as SettingExport, VALIDATE_CTX);
      for (const i of issues) problem(i.field, i.code);

      // File-level rules, for records whose id or key passed validation (a bad one is not also a "duplicate").
      const idField = table === 'sharedSettings' ? 'key' : 'id';
      const id = own(rebuilt, idField);
      if (typeof id === 'string' && !issues.some((i) => i.field === idField)) {
        if (seen[table].has(id)) problem(idField, 'duplicate');
        else seen[table].add(id);
      }
      if (issues.length > 0) return;
      if (table === 'entries') {
        const e = rebuilt as Entry;
        if (e.running === 1 && e.deleted === 0) {
          const n = (running.get(e.kind) ?? 0) + 1;
          running.set(e.kind, n);
          if (n > 1) problem('running', 'duplicate-timer');
        }
        out.entries.push(e);
      } else if (table === 'places') out.places.push(rebuilt as PlaceExport);
      else out.sharedSettings.push(rebuilt as SettingExport);
    });
  });

  // 10. Any problem refuses the whole file.
  if (problemCount > 0) return { ok: false, refusal: refuse('bad-records', problems, problemCount) };

  // 8. `unreadable` items are only counted: never read further, never imported.
  const checked = { meta, ...out, unreadableInFile: Array.isArray(unreadable) ? unreadable.length : 0 } as unknown as CheckedFile;
  made.add(checked);
  return { ok: true, checked };
}

/** Never throws: any unexpected error becomes a refusal and its message is dropped. */
export function checkImportText(text: string, opts?: { limits?: Partial<ImportLimits> | 'none' }): CheckResult {
  try {
    return run(text, opts);
  } catch {
    return { ok: false, refusal: refuse('bad-envelope') };
  }
}
