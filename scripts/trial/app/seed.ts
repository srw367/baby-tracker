// Made-up data for the TEST app (scripts/trial). Never part of the real app: tests/unit/trial checks that.
// Pure and self-contained, so that a unit test can validate every record.

export const TEST_DB_NAME = 'baby-tracker-TEST';
export const SIZES = [300, 5000, 15700] as const;
/** The stores of database version 3, as src/db/schema.ts declares them (a unit test compares). */
export const V3_STORES = {
  entries: 'id, start, [kind+start], running, dirty',
  places: 'id, dirty',
  sharedSettings: 'key, dirty',
  deviceMeta: 'key',
};

type Rec = Record<string, unknown>;
export interface TestData {
  deviceId: string;
  entries: Rec[];
  places: Rec[];
  sharedSettings: Rec[];
}

const ZONE = 'America/New_York';
const MINUTE = 60_000;
/** About 21 entries a day, so 15,700 is a little over two years. */
const STEP = Math.round((24 * 60 * MINUTE) / 21);
const KINDS = [
  'diaper', 'breast', 'sleep', 'bottle', 'diaper', 'breast', 'medicine', 'bottle', 'diaper', 'sleep',
  'diaper', 'breast', 'solids', 'bottle', 'diaper', 'sleep', 'temperature', 'breast', 'diaper', 'bottle',
];
const PLACES = ["TEST Grandma's", 'TEST Park', 'TEST Daycare', 'TEST Car'];
const PRODUCT = 'Pretend medicine (TEST)';

/** `total` records in all (entries, places and settings), in the shape of database version 3. */
export function makeTestData(total: number, now: number, uuid: () => string): TestData {
  const deviceId = uuid();
  const productId = uuid();
  const stamp = (at: number) => ({ schemaVersion: 3, createdBy: deviceId, createdAt: at, updatedAt: at });
  const local = { rev: null, dirty: 1, localSeq: 1 };

  const places: Rec[] = ['Home', ...PLACES].map((name, i) => ({
    id: i === 0 ? 'home' : uuid(), name, ...stamp(now), deleted: 0, ...local,
  }));
  const setting = (key: string, value: unknown) => ({ key, value, schemaVersion: 3, updatedAt: now, ...local });
  const sharedSettings = [
    setting('homeZone', ZONE),
    setting('tempLocation', { placeId: places[1]!.id, name: PLACES[0] }),
    setting(`parentName:${deviceId}`, 'TEST parent'),
    setting(`medicineProduct:${productId}`, PRODUCT),
  ];

  const count = total - places.length - sharedSettings.length;
  const entries: Rec[] = [];
  for (let i = 0; i < count; i++) {
    // The newest entry is a sleep timer that is still running.
    const running = i === 0;
    const what = running ? 'sleep' : KINDS[i % KINDS.length]!;
    const start = now - (running ? 25 * MINUTE : (i + 1) * STEP);
    const end = start + (10 + (i % 5) * 8) * MINUTE;
    const place = places[i % 9 < 5 ? 0 : i % 5]!;
    let kind = what;
    let finished: number | null = null;
    let details: Rec;
    switch (what) {
      case 'diaper':
        details = { type: ['wet', 'dirty', 'both'][i % 3] };
        break;
      case 'breast': {
        kind = 'feed';
        const middle = start + 8 * MINUTE;
        finished = middle + 7 * MINUTE;
        details = {
          method: 'breast',
          segments: [
            { side: 'left', start, startZone: ZONE, end: middle, endZone: ZONE },
            { side: 'right', start: middle, startZone: ZONE, end: finished, endZone: ZONE },
          ],
        };
        break;
      }
      case 'bottle':
        kind = 'feed';
        details = { method: 'bottle', milk: i % 2 ? 'formula' : 'breast_milk', amount: { value: 2 + (i % 4), unit: 'oz' } };
        break;
      case 'sleep':
        finished = running ? null : end;
        details = { type: i % 4 ? 'nap' : 'night', rating: running ? null : 1 + (i % 5), settleMinutes: i % 3 ? null : 10 };
        break;
      case 'solids':
        details = { food: 'TEST banana', liking: 1 + (i % 5), reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: 'nothing' };
        break;
      case 'medicine':
        details = { medicineName: PRODUCT, medicineProductId: productId, dose: { value: 1, unit: 'ml' }, temperatureEntryId: null };
        break;
      default:
        details = { reading: { value: 98 + (i % 3), unit: 'f' }, method: 'ear' };
    }
    entries.push({
      id: uuid(),
      kind,
      ...stamp(start),
      deleted: i % 50 === 7 ? 1 : 0,
      start,
      startZone: ZONE,
      end: finished,
      endZone: finished === null ? null : ZONE,
      running: running ? 1 : 0,
      location: { placeId: place.id, name: place.name },
      comment: i % 5 === 0 ? 'made-up TEST entry' : '',
      details,
      ...local,
    });
  }
  return { deviceId, entries, places, sharedSettings };
}
