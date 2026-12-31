// Synthetic two-year data set for N-10 (storage budget). Deterministic (seeded PRNG), synthetic text only.
// Shapes follow src/domain/types.ts. Per day: 8 feeds (bottle oz/ml or breast with 2-4 segments), 1-2 solids, 7 diapers,
// 3 naps, 1 night and 1 outing, about 22.8 entries a day, so 730 days is about 16,700 entries. About 20% carry a comment of up to
// 200 characters. Zones are mostly America/New_York, some America/Chicago. Not a spec or test file.
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import type { EntryRecord, PlaceRecord, SharedSettingRecord } from '../../src/domain/types';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** mulberry32: a small seeded PRNG, returns [0, 1). */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = ['calm', 'fussy', 'sleepy', 'happy', 'hungry', 'gassy', 'cuddly', 'quiet', 'busy', 'sunny', 'rainy', 'long', 'short', 'smooth', 'early', 'late', 'good', 'slow', 'quick', 'warm'];
const FOODS = ['Banana', 'Pear', 'Oatmeal', 'Peas', 'Carrot', 'Apple sauce', 'Avocado', 'Sweet potato'];
const PLACE_NAMES = ['Grandma house', 'Park', 'Daycare', 'Cousin house', 'Car'];

export const SYNTH_DEVICE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const hex = (n: number, len: number) => n.toString(16).padStart(len, '0');
/** A valid lowercase v4 UUID from a counter (unique, deterministic). */
export const synthId = (n: number) => `${hex(n, 8)}-0000-4000-8000-${hex(n, 12)}`;
const placeId = (i: number) => `eeeeeeee-0000-4000-8000-${hex(i + 1, 12)}`;

export interface SyntheticData {
  entries: EntryRecord[];
  places: PlaceRecord[];
  sharedSettings: SharedSettingRecord[];
}

/** `days` days ending at `endMs` (UTC), oldest first. Default 730 days (2 years). */
export function generateSynthetic(endMs: number, days = 730, seed = 20270116): SyntheticData {
  const rnd = prng(seed);
  const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const text = () => {
    const target = int(10, 200);
    let s = '';
    while (s.length < target) s += (s ? ' ' : '') + pick(WORDS);
    return s.slice(0, target).trimEnd();
  };
  const places: PlaceRecord[] = [
    { id: 'home', name: 'Home', schemaVersion: SCHEMA_VERSION, createdBy: SYNTH_DEVICE_ID, createdAt: endMs - days * DAY, updatedAt: endMs - days * DAY, rev: null, deleted: 0, dirty: 0, localSeq: 0 },
    ...PLACE_NAMES.map((name, i): PlaceRecord => ({ id: placeId(i), name, schemaVersion: SCHEMA_VERSION, createdBy: SYNTH_DEVICE_ID, createdAt: endMs - days * DAY, updatedAt: endMs - days * DAY, rev: null, deleted: 0, dirty: 0, localSeq: 0 })),
  ];
  const entries: EntryRecord[] = [];
  let n = 0;
  const common = (start: number, zone: string) => {
    n += 1;
    const home = rnd() < 0.85;
    const pi = int(0, PLACE_NAMES.length - 1);
    return {
      id: synthId(n),
      schemaVersion: SCHEMA_VERSION,
      createdBy: SYNTH_DEVICE_ID,
      createdAt: start,
      updatedAt: start,
      rev: null,
      deleted: 0 as const,
      start,
      startZone: zone,
      location: home ? { placeId: 'home' as const, name: 'Home' } : { placeId: placeId(pi), name: PLACE_NAMES[pi]! },
      comment: rnd() < 0.2 ? text() : '',
      dirty: 0 as const,
      localSeq: n,
    };
  };
  const PRODUCT = synthId(0xffffff);
  const sharedSettings: SharedSettingRecord[] = [
    { key: `medicineProduct:${PRODUCT}`, value: 'Synthetic medicine 100 mg/5 mL', schemaVersion: SCHEMA_VERSION, updatedAt: endMs - days * DAY, rev: null, dirty: 1, localSeq: 1 },
  ];
  for (let d = 0; d < days; d++) {
    const dayStart = endMs - (days - d) * DAY;
    const zone = rnd() < 0.9 ? 'America/New_York' : 'America/Chicago';
    // 8 feeds about every 3 hours
    for (let i = 0; i < 8; i++) {
      const start = dayStart + i * 3 * HOUR + int(0, 30) * MIN;
      const c = common(start, zone);
      if (rnd() < 0.5) {
        const unit: 'oz' | 'ml' = rnd() < 0.5 ? 'oz' : 'ml';
        const value = unit === 'oz' ? int(2, 8) : int(60, 240);
        const e = { ...c, kind: 'feed' as const, details: { method: 'bottle' as const, milk: rnd() < 0.5 ? ('formula' as const) : ('breast_milk' as const), amount: { value, unit } }, end: null, endZone: null, running: 0 as const };
        entries.push(e);
      } else {
        const segs = int(2, 4);
        let t = start;
        const segments = Array.from({ length: segs }, (_, k) => {
          const s = t;
          const e = s + int(3, 10) * MIN;
          t = e + int(1, 3) * MIN;
          return { side: k % 2 === 0 ? ('left' as const) : ('right' as const), start: s, startZone: zone, end: e, endZone: zone };
        });
        const last = segments[segs - 1]!;
        entries.push({ ...c, kind: 'feed', details: { method: 'breast', segments }, end: last.end, endZone: zone, running: 0 });
      }
    }
    for (let i = 0, k = int(1, 2); i < k; i++) {
      entries.push({ ...common(dayStart + (11 + i * 4) * HOUR, zone), kind: 'solids', details: { food: pick(FOODS), liking: int(1, 5), reaction: 'none', amount: { value: int(1, 5), unit: 'scale' }, mixedWith: 'nothing' }, end: null, endZone: null, running: 0 });
    }
    for (let i = 0; i < 7; i++) {
      entries.push({ ...common(dayStart + i * 3 * HOUR + 45 * MIN, zone), kind: 'diaper', details: { type: pick(['wet', 'dirty', 'both'] as const) }, end: null, endZone: null, running: 0 });
    }
    for (let i = 0; i < 3; i++) {
      const start = dayStart + (9 + i * 4) * HOUR + int(0, 30) * MIN;
      entries.push({ ...common(start, zone), kind: 'sleep', details: { type: 'nap', rating: rnd() < 0.5 ? int(1, 5) : null, settleMinutes: rnd() < 0.5 ? int(1, 30) : null }, end: start + int(30, 90) * MIN, endZone: zone, running: 0 });
    }
    // One dose a day, and a temperature every third day.
    entries.push({ ...common(dayStart + 14 * HOUR, zone), kind: 'medicine', details: { medicineName: 'Synthetic medicine 100 mg/5 mL', medicineProductId: PRODUCT, dose: { value: int(1, 5), unit: 'ml' }, temperatureEntryId: null }, doseHistoryConfirmed: 1, end: null, endZone: null, running: 0 });
    if (d % 3 === 0) {
      entries.push({ ...common(dayStart + 13 * HOUR, zone), kind: 'temperature', details: { reading: { value: int(970, 1000) / 10, unit: 'f' }, method: 'ear' }, end: null, endZone: null, running: 0 });
    }
    const out = dayStart + 16 * HOUR + int(0, 30) * MIN;
    entries.push({ ...common(out, zone), kind: 'outing', details: { type: pick(['outing', 'walk'] as const) }, end: out + int(15, 90) * MIN, endZone: zone, running: 0 });
    const ns = dayStart + 19 * HOUR + int(0, 60) * MIN;
    entries.push({ ...common(ns, zone), kind: 'sleep', details: { type: 'night', rating: int(1, 5), settleMinutes: int(1, 30) }, end: ns + int(8, 11) * HOUR, endZone: zone, running: 0 });
  }
  return { entries, places, sharedSettings };
}
