// Writing `pair:` records, the shared answers about two look-alikes (same-event.md 6) and about a replaced version
// (sync-and-server.md 4.5).
import { SCHEMA_VERSION } from '../db/schema';
import type { AppDb } from '../db/schema';
import type { UtcMs } from '../domain/types';
import { PAIR_PREFIX } from '../domain/validate';
import { nextSeq } from '../domain/write-rules';
import { PAIR_SETTINGS_MAX } from '../io/limits';

/** Inside a rw transaction over sharedSettings. Sets them to true. New ones count against the limit (6.4). null: no room. */
export async function writePairs(db: AppDb, keys: string[], t: UtcMs): Promise<{ key: string; seq: number }[] | null> {
  const old = await db.sharedSettings.bulkGet(keys);
  const fresh = old.filter((r) => !r).length;
  if (fresh > 0 && (await db.sharedSettings.where('key').startsWith(PAIR_PREFIX).count()) + fresh > PAIR_SETTINGS_MAX) return null;
  const out: { key: string; seq: number }[] = [];
  for (const [i, key] of keys.entries()) {
    const rec = old[i];
    if (rec?.value === true) continue;
    const seq = nextSeq(rec?.localSeq);
    const next = { ...(rec ?? { key, rev: null }), value: true, schemaVersion: SCHEMA_VERSION, updatedAt: t, dirty: 1 as const, localSeq: seq };
    if (rec) await db.sharedSettings.put(next);
    else await db.sharedSettings.add(next);
    out.push({ key, seq });
  }
  return out;
}
