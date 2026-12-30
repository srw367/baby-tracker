// The import's steps for one record after its migration: rebuild from the fixed field list, then validate in import mode.
// The import check and sync (every record from the server, and every row it sends) use these.
import { rebuildEntry, rebuildPlace, rebuildSetting } from './rebuild';
import type { Entry } from './types';
import { validateEntry, validatePlace, validateSharedSetting } from './validate';
import type { Issue } from './validate';

export type RecordTable = 'entries' | 'places' | 'sharedSettings';

const IMPORT_CTX = { now: 0, mode: 'import' } as const; // import mode has no clock

export function rebuildRecord(table: RecordTable, raw: unknown): unknown {
  return table === 'entries' ? rebuildEntry(raw) : table === 'places' ? rebuildPlace(raw) : rebuildSetting(raw);
}

export function recordIssues(table: RecordTable, rebuilt: unknown): Issue[] {
  return table === 'entries'
    ? validateEntry(rebuilt as Entry, IMPORT_CTX)
    : table === 'places'
      ? validatePlace(rebuilt as never, IMPORT_CTX)
      : validateSharedSetting(rebuilt as never, IMPORT_CTX);
}
