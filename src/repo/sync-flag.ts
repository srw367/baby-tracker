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
