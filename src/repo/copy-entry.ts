// Bringing a deleted entry back (same-event.md 5.2): a live copy with a new id and its pair:back record. The deletion
// stays (D-05). Used by Undo of a delete on a connected phone (sync-and-server.md 4.4) and by a sync notice (4.3).
import { SCHEMA_VERSION } from '../db/schema';
import type { AppDb } from '../db/schema';
import type { Entry, EntryRecord, Uuid } from '../domain/types';
import type { Deps } from './deps';

/** Inside a rw transaction over entries and sharedSettings. `values` is the entry as the copy is to hold it. */
export async function addCopy(db: AppDb, deps: Deps, original: Uuid, values: Entry, doseConfirmed = false): Promise<Entry> {
  const copy = { ...values, id: deps.uuid(), deleted: 0 as const, rev: null };
  const stored: EntryRecord = { ...copy, dirty: 1, localSeq: 1, ...(doseConfirmed ? { doseHistoryConfirmed: 1 as const } : {}) };
  await db.entries.add(stored);
  await db.sharedSettings.add({
    key: `pair:back:${original}:${copy.id}`,
    value: true,
    schemaVersion: SCHEMA_VERSION,
    updatedAt: deps.now(),
    rev: null,
    dirty: 1,
    localSeq: 1,
  });
  return copy;
}
