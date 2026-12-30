// Builders for the D-12 tests (docs/design/same-event.md). Synthetic data only. Times are hand-calculated:
// T0 = 2027-01-15T07:20Z = 2:20 AM EST on 15 Jan 2027, the time of the design's wireframes. NOW = 10:00 PM that day.
import { eid, fBottle, fBreast, fDiaper, fSetting, fSleep, fSolids, DEVICE_ID, NOW, OTHER_DEVICE, type Rec } from './export-builders';
import { medicine, temperature } from './phase-1b';
import { fGrowth, fOuting } from './growth-outing';
import type { Question, Shown } from '../../src/domain/same-event';
import type { Entry } from '../../src/domain/types';

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
export const NY = 'America/New_York';
export const CHI = 'America/Chicago';
export const T0 = Date.parse('2027-01-15T07:20:00Z');

/** Three phones. A is DEVICE_ID. */
export const A = DEVICE_ID;
export const B = OTHER_DEVICE;
export const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

type Over = Rec;
const at = (by: string, start: number, over: Over): Over => ({ createdBy: by, start, ...over });
export const asEntry = (r: Rec): Entry => r as unknown as Entry;
export const shown = (r: Rec, localSeq = 1): Shown => ({ entry: asEntry(r), localSeq });
export const gone = (r: Rec): Rec => ({ ...r, deleted: 1 });

export const diaper = (n: number, by: string, start: number, type = 'wet', over: Over = {}): Rec =>
  fDiaper(n, { details: { type }, ...at(by, start, over) });
export const bottle = (n: number, by: string, start: number, milk = 'formula', oz = 4, over: Over = {}): Rec =>
  fBottle(n, { details: { method: 'bottle', milk, amount: { value: oz, unit: 'oz' } }, ...at(by, start, over) });
export const solids = (n: number, by: string, start: number, food = 'Banana', over: Over = {}): Rec =>
  fSolids(n, { details: { food, liking: null, reaction: 'none', amount: null, mixedWith: null }, ...at(by, start, over) });
/** A stopped breast feed of one side from `start` to `end`. */
export const breast = (n: number, by: string, start: number, end: number, side = 'left', over: Over = {}): Rec =>
  fBreast(n, { details: { method: 'breast', segments: [{ side, start, startZone: NY, end, endZone: NY }] }, end, ...at(by, start, over) });
export const sleep = (n: number, by: string, start: number, end: number, type = 'nap', over: Over = {}): Rec =>
  fSleep(n, { details: { type, rating: null, settleMinutes: null }, end, ...at(by, start, over) });
export const outing = (n: number, by: string, start: number, end: number, type = 'walk', over: Over = {}): Rec =>
  fOuting(n, type, { end, ...at(by, start, over) });
export const med = (n: number, by: string, start: number, ml = 2.5, name = 'Tylenol', over: Over = {}): Rec =>
  medicine(n, { medicineName: name, medicineProductId: null, dose: { value: ml, unit: 'ml' } }, at(by, start, over));
export const temp = (n: number, by: string, start: number, value = 100.4, unit = 'f', method: string | null = null, over: Over = {}): Rec =>
  temperature(n, { reading: { value, unit }, method }, at(by, start, over));
export const growth = (n: number, by: string, start: number, weight: Rec | null, height: Rec | null, over: Over = {}): Rec =>
  fGrowth(n, { weight, height }, at(by, start, over));

export const id = (r: Rec): string => r.id as string;
export const lowHigh = (x: Rec, y: Rec): [string, string] => (id(x) < id(y) ? [id(x), id(y)] : [id(y), id(x)]);
export const kTwo = (x: Rec, y: Rec): string => `pair:two:${lowHigh(x, y).join(':')}`;
export const kOne = (removed: Rec, kept: Rec): string => `pair:one:${id(removed)}:${id(kept)}`;
export const kBack = (original: Rec, copy: Rec): string => `pair:back:${id(original)}:${id(copy)}`;
export const kGone = (x: Rec): string => `pair:gone:${id(x)}`;
export const answers = (...keys: string[]): ReadonlySet<string> => new Set(keys);
export const pairSetting = (key: string, value: true | null = true): Rec => fSetting(key, value);

/** A question as [ask, ids sorted], so that a test does not depend on which card is called 1. */
export const brief = (q: Question): [string, string[]] => [q.ask, [q.a.entry.id, ...(q.b ? [q.b.entry.id] : [])].sort()];
export const asked = (ask: string, ...rs: Rec[]): [string, string[]] => [ask, rs.map(id).sort()];
export { eid, NOW };
export type { Rec };
