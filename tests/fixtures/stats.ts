// Made-up entries for the stats tests (#283, design stats-and-charts.md 3 and 4). Public repo: nothing real.
// Times are written as New York wall clock with their offset, so every expected value can be checked by hand.
// NOW (builders) = 2027-01-15 22:00 EST, a Friday. "The week" is Sat 9 to Fri 15 January 2027.
import type { Entry } from '../../src/domain/types';
import type { StatsData } from '../../src/repo/stats-read';
import { buildBottle, buildDiaper, buildSleep, buildSolids, feedFromSegments, NOW, NY, seg } from './builders';
import { medicine, temperature } from './phase-1b';
import { fOuting } from './growth-outing';

/** `est('2027-01-09 20:00')`: New York standard time (-05:00). */
export const est = (wall: string): number => Date.parse(`${wall.replace(' ', 'T')}:00-05:00`);
/** New York daylight time (-04:00). */
export const edt = (wall: string): number => Date.parse(`${wall.replace(' ', 'T')}:00-04:00`);

export const uid = (n: number): string => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;

type Over = Record<string, unknown>;

export const sleep = (n: number, start: number, end: number | null, type: string = 'nap', over: Over = {}): Entry =>
  buildSleep({
    id: uid(n),
    details: { type: type as 'nap', rating: null, settleMinutes: null },
    start,
    end,
    endZone: end === null ? null : NY,
    running: end === null ? 1 : 0,
    ...over,
  });
export const night = (n: number, start: number, end: number | null, over: Over = {}): Entry => sleep(n, start, end, 'night', over);
export const bottle = (n: number, start: number, over: Over = {}): Entry => buildBottle({ id: uid(n), start, ...over });
export const nursing = (n: number, start: number, end: number | null): Entry => feedFromSegments([seg('left', start, end)], { id: uid(n) });
export const solids = (n: number, start: number, over: Over = {}): Entry => buildSolids({ id: uid(n), start, ...over });
export const diaper = (n: number, start: number, over: Over = {}): Entry => buildDiaper({ id: uid(n), start, ...over });
export const outing = (n: number, start: number): Entry => ({ ...fOuting(n, 'walk', { start }), id: uid(n) }) as unknown as Entry;
export const dose = (n: number, start: number, over: Over = {}): Entry =>
  ({ ...medicine(n, {}, { start, ...over }), id: uid(n) }) as unknown as Entry;
export const reading = (n: number, start: number, over: Over = {}): Entry =>
  ({ ...temperature(n, {}, { start, ...over }), id: uid(n) }) as unknown as Entry;

export type Group = 'sleep' | 'feeds' | 'diapers' | 'outings' | 'medicine' | 'temperature';
const GROUP_OF: Record<string, Group | undefined> = {
  sleep: 'sleep',
  feed: 'feeds',
  solids: 'feeds',
  diaper: 'diapers',
  outing: 'outings',
  medicine: 'medicine',
  temperature: 'temperature',
};

/** What statsRange would hand over. `first` is the earliest live start per group, unless `first` overrides it. */
export function statsData(entries: Entry[], opts: { now?: number; first?: Partial<Record<Group, number | null>> } = {}): StatsData {
  const first: Record<Group, number | null> = { sleep: null, feeds: null, diapers: null, outings: null, medicine: null, temperature: null };
  for (const e of entries) {
    const g = GROUP_OF[e.kind];
    if (!g || e.deleted === 1) continue;
    const seen = first[g];
    if (seen === null || e.start < seen) first[g] = e.start;
  }
  return {
    now: opts.now ?? NOW,
    entries: [...entries].sort((a, b) => a.start - b.start),
    unreadable: 0,
    first: { ...first, ...opts.first },
  };
}
