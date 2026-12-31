// statsRange(): the only read of the stats (design stats-and-charts.md 3.3, 7.1; ADR 0082). It writes nothing.
import type { AppDb } from '../db/schema';
import { isNapOrNight, KINDS_OF, takesPart } from '../domain/stats/days';
import type { Group, StatsData } from '../domain/stats/days';
import type { DayKey, Entry, EntryKind, EntryRecord, IanaZone, UtcMs } from '../domain/types';
import { validateEntry } from '../domain/validate';
import { addDays, dayBounds } from '../time/days';

export type { StatsData };

const DAY_MS = 86_400_000;

/** The stored record as an entry, by the Timeline's own rule; null if it can't be read. */
function readable(rec: EntryRecord, now: UtcMs): Entry | null {
  const { dirty: _dirty, localSeq: _localSeq, doseHistoryConfirmed: _confirmed, ...rest } = rec as EntryRecord & { doseHistoryConfirmed?: unknown };
  const entry = rest as Entry;
  try {
    return validateEntry(entry, { now, mode: 'import' }).length === 0 ? entry : null;
  } catch {
    return null;
  }
}

export function statsRange(db: AppDb, from: DayKey, to: DayKey, homeZone: IanaZone, now: UtcMs): Promise<StatsData> {
  const end = dayBounds(to, homeZone).end;
  // 2 days back: sleeps that began earlier, and the feed before the first one.
  const begin = dayBounds(from, homeZone).start - 2 * DAY_MS;
  // Weekly figures of outings need the whole first week, from its Monday.
  const monday = addDays(from, -((new Date(`${from}T00:00:00Z`).getUTCDay() + 6) % 7));
  const outingBegin = dayBounds(monday, homeZone).start - 2 * DAY_MS;

  return db.transaction('r', db.entries, async () => {
    const byStart = (a: UtcMs, b: UtcMs) => db.entries.where('start').between(a, b, true, false).toArray();
    const byKind = (kind: EntryKind, a: number, b: number) => db.entries.where('[kind+start]').between([kind, a], [kind, b], true, false);
    const [inRange, running, outings, after] = await Promise.all([
      byStart(begin, end),
      db.entries.where('running').equals(1).toArray(),
      byKind('outing', outingBegin, begin).toArray(),
      byStart(end, end + DAY_MS),
    ]);

    const entries: Entry[] = [];
    let unreadable = 0;
    const seen = new Map([...inRange, ...running, ...outings].map((r) => [r.id, r]));
    for (const r of seen.values()) {
      if (r.deleted === 1) continue;
      const entry = readable(r, now);
      if (entry) entries.push(entry);
      else unreadable += 1;
    }
    // The day after the range: only naps and nights. A night takes its minutes from a nap at the range's end, and either can
    // carry on a stretch that reaches it (design 7.1).
    for (const r of after) {
      if (seen.has(r.id) || r.deleted === 1 || r.kind !== 'sleep') continue;
      const entry = readable(r, now);
      if (entry && isNapOrNight(entry)) entries.push(entry);
    }
    entries.sort((a, b) => a.start - b.start || a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const earliest = async (kind: EntryKind): Promise<UtcMs | null> => {
      const r = await byKind(kind, -Infinity, Infinity)
        .filter((rec) => takesPart(rec as Entry, now) && readable(rec, now) !== null)
        .first();
      return r?.start ?? null;
    };
    const first = {} as StatsData['first'];
    for (const [group, kinds] of Object.entries(KINDS_OF) as [Group, readonly EntryKind[]][]) {
      const found = (await Promise.all(kinds.map(earliest))).filter((t) => t !== null);
      first[group] = found.length > 0 ? Math.min(...found) : null;
    }
    return { now, entries, unreadable, first };
  });
}
