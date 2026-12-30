// What code outside sync needs to know of deviceMeta 'sync' (sync-and-server.md sections 3.5, 4.4 and 5.2): whether this
// phone is connected, and how a full round is started. Every function goes inside the caller's transaction.
import type { AppDb } from '../db/schema';

export const SYNC_KEY = 'sync';
/** The start of the offers (section 5.3): the first table, before its first key. */
export const OFFER_START = { table: 0, after: null } as const;

export async function isConnected(db: AppDb): Promise<boolean> {
  return (await db.deviceMeta.get(SYNC_KEY)) !== undefined;
}

/** `since = 0` and offers (section 3.4); `seen` stays. */
export async function startFullRound(db: AppDb): Promise<void> {
  const row = await db.deviceMeta.get(SYNC_KEY);
  if (row) await db.deviceMeta.put({ key: SYNC_KEY, value: { ...(row.value as object), since: 0, offerFrom: OFFER_START } });
}

/**
 * deviceMeta, set by a "same phone" Yes and never exported: the id that was taken, and the entries that did not start on
 * this phone (there when it was taken, or imported since). A new id later gets the others (D-12). By id, not by time, so
 * that a clock set back changes nothing.
 */
export const TAKEN_KEY = 'takenId';
export interface Taken {
  id: string;
  others: string[];
}

/** Inside a rw transaction over deviceMeta, for entries an import has added. */
export async function noteImported(db: AppDb, ids: string[]): Promise<void> {
  const taken = (await db.deviceMeta.get(TAKEN_KEY))?.value as Taken | null | undefined; // null: emptied by a new id
  if (taken && ids.length > 0) await db.deviceMeta.put({ key: TAKEN_KEY, value: { ...taken, others: [...taken.others, ...ids] } });
}
