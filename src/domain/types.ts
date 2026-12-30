// Shapes of the sync-ready data model (design section 2). Types only.

export type UtcMs = number; // integer ms since 1970-01-01T00:00:00Z (Number.isSafeInteger)
export type IanaZone = string; // e.g. 'America/New_York'
export type DayKey = string; // 'YYYY-MM-DD', a calendar day in the HOME zone
export type Flag = 0 | 1; // IndexedDB cannot index booleans
export type Uuid = string; // lowercase RFC 4122 v4

export const ENTRY_KINDS = ['diaper', 'feed', 'sleep', 'solids', 'medicine', 'temperature', 'growth', 'outing'] as const;
export type EntryKind = typeof ENTRY_KINDS[number];
export type Side = 'left' | 'right';

export interface LocationRef {
  placeId: 'home' | Uuid | null; // saved place id; null = typed, not saved
  name: string; // snapshot of the name at logging time, 1-80 chars
}

export interface EntryCommon {
  id: Uuid;
  kind: EntryKind;
  schemaVersion: number;
  createdBy: Uuid;
  createdAt: UtcMs;
  updatedAt: UtcMs; // display only, never used to order or resolve conflicts
  rev: number | null; // server revision; null until synced; Phase 1 never changes it
  deleted: Flag;
  start: UtcMs;
  startZone: IanaZone;
  end: UtcMs | null;
  endZone: IanaZone | null; // null iff end is null
  running: Flag;
  location: LocationRef;
  comment: string;
}

export interface DiaperEntry extends EntryCommon {
  kind: 'diaper';
  details: { type: 'wet' | 'dirty' | 'both' };
}

// A type alias, not an interface, so a segment is assignable to Record<string, unknown>
// (the repository takes segment input that may omit the zones).
export type BreastSegment = {
  side: Side;
  start: UtcMs;
  startZone: IanaZone;
  end: UtcMs | null; // null only for the last segment of a running feed
  endZone: IanaZone | null; // null iff end is null
};

export interface BreastFeed {
  method: 'breast';
  segments: BreastSegment[];
}

export interface BottleFeed {
  method: 'bottle';
  milk: 'breast_milk' | 'formula';
  amount: { value: number; unit: 'oz' | 'ml' };
}

export interface FeedEntry extends EntryCommon {
  kind: 'feed';
  details: BreastFeed | BottleFeed;
}

export interface SleepDetails {
  type: 'nap' | 'night';
  // 1-5 or null. Typed as number so out-of-range input (a UI slip, an import)
  // can be built and then rejected by validateEntry (F-15.1).
  rating: number | null;
  settleMinutes: number | null;
}

export interface SleepEntry extends EntryCommon {
  kind: 'sleep';
  details: SleepDetails;
}

// Solids (#33, ADR 0024): a point in time, never a timer. liking is typed number | null for the same reason as the sleep rating.
export type SolidsAmount =
  | { value: number; unit: 'oz' | 'ml' } // volume, as entered (ADR 0008)
  | { value: number; unit: 'scale' }; // whole number 1-5

export interface SolidsDetails {
  food: string; // normalised one-line name, 1-80 chars
  liking: number | null; // 1-5 whole number; null = not recorded
  reaction: 'none' | 's' | 'm' | 'l';
  amount: SolidsAmount | null; // null = not recorded
  mixedWith: 'nothing' | 'formula' | 'breast_milk' | 'other' | null; // null = not recorded
}

export interface SolidsEntry extends EntryCommon {
  kind: 'solids';
  details: SolidsDetails;
}

export type Dose = { value: number; unit: 'ml' | 'mg' };
export type MedicineDetails = { medicineName: string; medicineProductId: Uuid | null; dose: Dose; temperatureEntryId: Uuid | null };
export interface MedicineEntry extends EntryCommon {
  kind: 'medicine';
  details: MedicineDetails;
}

export const TEMPERATURE_METHODS = ['rectal', 'forehead', 'ear', 'armpit'] as const;
export type TemperatureReading = { value: number; unit: 'f' | 'c' };
export type TemperatureDetails = { reading: TemperatureReading; method: typeof TEMPERATURE_METHODS[number] | null };
export interface TemperatureEntry extends EntryCommon {
  kind: 'temperature';
  details: TemperatureDetails;
}

// Weight and height (ADR 0051): a point in time; one entry holds a weight, a height or both.
export type Weight = { value: number; unit: 'lb' | 'kg' }; // 12 lb 8 oz is { value: 12.5, unit: 'lb' }
export type Height = { value: number; unit: 'in' | 'cm' };
export type GrowthDetails = { weight: Weight | null; height: Height | null }; // at least one
export interface GrowthEntry extends EntryCommon {
  kind: 'growth';
  details: GrowthDetails;
}

// Outings (ADR 0052): an interval with a timer, like sleep.
export type OutingType = 'outing' | 'walk'; // 'walk' covers hikes
export type OutingDetails = { type: OutingType };
export interface OutingEntry extends EntryCommon {
  kind: 'outing';
  details: OutingDetails;
}

/** The shared setting 'baby' (design outings-and-growth.md 2.3), reserved for Phase 4. The date is 'YYYY-MM-DD'. */
export type Baby = { birthDate: string; sex: 'female' | 'male' };

export type Entry = DiaperEntry | FeedEntry | SleepEntry | SolidsEntry | MedicineEntry | TemperatureEntry | GrowthEntry | OutingEntry;

// Stored record = synced shape + local-only state (design 2.3, ADR 0009).
export interface LocalState {
  dirty: Flag;
  localSeq: number;
}
export type EntryRecord = Entry & LocalState & { doseHistoryConfirmed?: Flag };

// Settings and meta (design 2.5).
export type DeviceMeta =
  | { key: 'deviceId'; value: Uuid }
  | { key: 'units'; value: 'us' | 'metric' }
  | { key: 'persisted'; value: boolean }
  | { key: 'lastExportAt'; value: UtcMs } // when a JSON backup was last saved on this phone (D-09.15); never synced, never exported
  | { key: 'ratingSkipped'; value: Uuid[] } // ids of sleeps whose start prompt was skipped, newest last, bounded (decision 100)
  // Sync state and what a parent is to be told (sync-and-server.md 3.5). Never exported: the token is in the first.
  | { key: 'sync' | 'syncNotices' | 'takenId'; value: unknown }
  // D-12 (same-event.md 3): what the last full search found older than 7 days, and when it ran. Local, never exported.
  | { key: 'olderToCheck'; value: { medicine: number; other: number } }
  | { key: 'olderSearch'; value: { at: UtcMs; deleted: number } };

export interface SharedSetting<K extends string = string, V = unknown> extends LocalState {
  key: K;
  value: V;
  schemaVersion: number;
  updatedAt: UtcMs;
  rev: number | null;
}
export type SharedSettingRecord = SharedSetting<string, unknown>;

export interface PlaceRecord extends LocalState {
  id: 'home' | Uuid;
  name: string;
  schemaVersion: number;
  createdBy: Uuid;
  createdAt: UtcMs;
  updatedAt: UtcMs;
  rev: number | null;
  deleted: Flag;
}
