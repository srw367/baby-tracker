// Settings repository (design 2.5, 6.3): device meta, shared settings and places.
// Shared settings and places follow the entry write rules (domain/write-rules.ts): updatedAt,
// dirty = 1, the next localSeq, `rev` untouched, never a hard delete.
import { isBaby } from '../domain/baby';
import { DEFAULT_HOME_ZONE, PLACE_NAME_MAX } from '../domain/limits';
import { own, rebuildSetting } from '../domain/rebuild';
import type { Baby, IanaZone, LocationRef, PlaceRecord, SharedSettingRecord, Uuid } from '../domain/types';
import { pickMatch, placeKey, usablePlaces } from '../domain/places';
import { hasVisibleChar, normalizePlaceName } from '../domain/text';
import { validatePlace, validateSharedSetting } from '../domain/validate';
import type { Issue } from '../domain/validate';
import { nextSeq, updatedAtFor } from '../domain/write-rules';
import { SCHEMA_VERSION } from '../db/schema';
import type { AppDb } from '../db/schema';
import { isValidZone } from '../time/zones';
import type { Deps } from './deps';
import { parseTempLocation, readTempLocation, resolveDefaultLocation } from './locations';
import { ConflictError, NotFoundError, ValidationError } from './errors';

/** What is stored under 'baby': nothing (or cleared), a readable value, or one the app can't read. */
export type BabyState = 'none' | 'saved' | 'unreadable';

export interface SettingsRepository {
  getDeviceId(): Promise<Uuid>;
  getHomeZone(): Promise<IanaZone>;
  setHomeZone(zone: IanaZone): Promise<void>;
  /** The baby's birth date and sex (design outings-and-growth.md 2.3); null when not stored, cleared or unreadable. */
  getBaby(): Promise<Baby | null>;
  /** Says whether something is stored without handing out either value: Settings offers Clear for both kinds. */
  getBabyState(): Promise<BabyState>;
  /** `null` clears: stored as a null value, the record is kept (D-05). */
  setBaby(value: Baby | null): Promise<void>;
  getUnits(): Promise<'us' | 'metric'>;
  setUnits(units: 'us' | 'metric'): Promise<void>;
  getTempLocation(): Promise<LocationRef | null>;
  setTempLocation(location: LocationRef | null): Promise<void>;
  getDefaultLocation(): Promise<LocationRef>;
  listPlaces(): Promise<PlaceRecord[]>;
  /** A usable place with this name (case and space insensitive), or a new one. A match is not written. */
  findOrAddPlace(name: string): Promise<{ place: PlaceRecord; created: boolean }>;
  addPlace(name: string): Promise<PlaceRecord>;
  renamePlace(id: PlaceRecord['id'], name: string): Promise<void>;
  removePlace(id: PlaceRecord['id']): Promise<void>;
  getParentName(deviceId: Uuid): Promise<string | null>;
  /** `null` clears the name: stored as a null value, a normal synced write (never a hard delete). */
  setParentName(deviceId: Uuid, name: string | null): Promise<void>;
  /** True when the put-down question was skipped on the running screen of this sleep (device-local, decision 100). */
  wasRatingSkipped(id: Uuid): Promise<boolean>;
  /** Remembers that skip. Keeps only the last RATING_SKIPPED_MAX ids, so old records do not pile up. */
  markRatingSkipped(id: Uuid): Promise<void>;
}

/** How many skipped sleeps are remembered. Only a running sleep can need its skip, so a few is plenty. */
export const RATING_SKIPPED_MAX = 20;

const skippedIds = (value: unknown): Uuid[] =>
  Array.isArray(value) ? value.filter((x): x is Uuid => typeof x === 'string' && UUID_V4.test(x)) : [];

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function fail(field: string, code: string): never {
  throw new ValidationError([{ field, code }]);
}

/** A normalised place name of 1..max visible chars, or a ValidationError on `field`. Never echoes the text. */
function cleanPlaceName(field: string, name: unknown): string {
  if (typeof name !== 'string') fail(field, 'not-string');
  const clean = normalizePlaceName(name);
  if (clean.length < 1 || clean.length > PLACE_NAME_MAX) fail(field, 'length');
  if (!hasVisibleChar(clean)) fail(field, 'no-visible');
  return clean;
}

function cleanLocation(loc: unknown): LocationRef {
  if (typeof loc !== 'object' || loc === null) fail('location', 'not-object');
  const { placeId, name } = loc as { placeId?: unknown; name?: unknown };
  const clean = cleanPlaceName('location', name);
  if (!(placeId === null || placeId === 'home' || (typeof placeId === 'string' && UUID_V4.test(placeId)))) {
    fail('location', 'bad-place-id');
  }
  return { placeId: placeId as LocationRef['placeId'], name: clean };
}

export function createSettingsRepository(db: AppDb, deps: Deps): SettingsRepository {
  /** `rev` is kept as it is; `dropRev` answers for a stored one that is no server revision, which is not carried on. */
  async function putSetting(key: string, value: unknown, dropRev?: (rev: unknown) => boolean): Promise<void> {
    const t = deps.now();
    await db.transaction('rw', db.sharedSettings, async () => {
      const existing = await db.sharedSettings.get(key);
      const next: SharedSettingRecord = {
        key,
        value,
        schemaVersion: SCHEMA_VERSION,
        updatedAt: t,
        rev: dropRev?.(existing?.rev) ? null : (existing?.rev ?? null),
        dirty: 1,
        localSeq: nextSeq(existing?.localSeq),
      };
      await db.sharedSettings.put(next);
    });
  }

  async function writePlace(place: PlaceRecord, isNew = false): Promise<void> {
    const issues: Issue[] = validatePlace(place, { now: deps.now(), mode: 'user' });
    if (issues.length > 0) throw new ValidationError(issues);
    if (isNew) await db.places.add(place);
    else await db.places.put(place);
  }

  function newPlace(name: string): PlaceRecord {
    const t = deps.now();
    return {
      id: deps.uuid(),
      name,
      schemaVersion: SCHEMA_VERSION,
      createdBy: deps.deviceId,
      createdAt: t,
      updatedAt: t,
      rev: null,
      deleted: 0,
      dirty: 1,
      localSeq: 1,
    };
  }

  /** The stored 'baby' record, read and checked whole as the export and the import do (extra keys dropped). */
  async function storedBaby(): Promise<{ state: 'none' } | { state: 'unreadable' } | { state: 'saved'; value: Baby }> {
    const rec = await db.sharedSettings.get('baby');
    if (!rec) return { state: 'none' };
    const clean = rebuildSetting(rec) as Record<string, unknown>;
    if (validateSharedSetting(clean, { now: 0, mode: 'import' }).length > 0) return { state: 'unreadable' };
    const value = own(clean, 'value');
    return isBaby(value) ? { state: 'saved', value } : { state: 'none' };
  }

  return {
    async getBaby() {
      const stored = await storedBaby();
      return stored.state === 'saved' ? stored.value : null;
    },

    async getBabyState() {
      return (await storedBaby()).state;
    },

    async setBaby(value) {
      if (value !== null && !isBaby(value)) fail('value', 'bad-value');
      // Clear has to work on a damaged record too: a rev that is no server revision would keep it unreadable.
      const badRev = (rev: unknown) => !(Number.isSafeInteger(rev) && (rev as number) > 0);
      await putSetting('baby', value === null ? null : { birthDate: value.birthDate, sex: value.sex }, badRev);
    },

    async getDeviceId() {
      const rec = await db.deviceMeta.get('deviceId');
      if (!rec) throw new NotFoundError('deviceId');
      return rec.value as Uuid;
    },

    async getHomeZone() {
      const rec = await db.sharedSettings.get('homeZone');
      // A zone this phone doesn't know (from another phone's newer list) would stop every screen: the value stays stored.
      return typeof rec?.value === 'string' && isValidZone(rec.value) ? rec.value : DEFAULT_HOME_ZONE;
    },

    async setHomeZone(zone) {
      if (!isValidZone(zone)) fail('homeZone', 'bad-zone');
      await putSetting('homeZone', zone);
    },

    async getUnits() {
      const rec = await db.deviceMeta.get('units');
      return rec?.value === 'metric' ? 'metric' : 'us';
    },

    async setUnits(units) {
      if (units !== 'us' && units !== 'metric') fail('units', 'bad-value');
      // A transaction, so db.writes counts it and a reload waits for it (design 7.4.2).
      await db.transaction('rw', db.deviceMeta, () => db.deviceMeta.put({ key: 'units', value: units }));
    },

    async getTempLocation() {
      return readTempLocation(db);
    },

    async setTempLocation(location) {
      const clean = location === null ? null : cleanLocation(location);
      await db.transaction('rw', db.places, db.sharedSettings, async () => {
        // A saved place must exist and not be removed (F-19.15). Home is permanent; a typed place (null) has no record.
        if (clean !== null && clean.placeId !== null && clean.placeId !== 'home') {
          if (usablePlaces([await db.places.get(clean.placeId)]).length === 0) fail('location', 'place-unavailable');
        }
        await putSetting('tempLocation', clean);
      });
    },

    async getDefaultLocation() {
      return resolveDefaultLocation(db);
    },

    async listPlaces() {
      const places = usablePlaces(await db.places.toArray());
      const rank = (p: PlaceRecord) => (p.id === 'home' ? 0 : 1);
      return places.sort(
        (a, b) => rank(a) - rank(b) || a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
    },

    async findOrAddPlace(name) {
      const clean = cleanPlaceName('name', name);
      return db.transaction('rw', db.places, async () => {
        const match = pickMatch(usablePlaces(await db.places.toArray()), clean);
        if (match) return { place: match, created: false };
        const place = newPlace(clean);
        await writePlace(place, true);
        return { place, created: true };
      });
    },

    async addPlace(name) {
      const clean = cleanPlaceName('name', name);
      return db.transaction('rw', db.places, async () => {
        if (pickMatch(usablePlaces(await db.places.toArray()), clean)) fail('name', 'duplicate');
        const place = newPlace(clean);
        await writePlace(place, true);
        return place;
      });
    },

    async renamePlace(id, name) {
      const t = deps.now();
      const clean = cleanPlaceName('name', name);
      await db.transaction('rw', db.places, async () => {
        const rec = await db.places.get(id);
        if (!rec || rec.deleted === 1) throw new NotFoundError(`place ${id}`);
        const key = placeKey(clean);
        if (usablePlaces(await db.places.toArray()).some((p) => p.id !== id && placeKey(p.name) === key)) {
          fail('name', 'duplicate');
        }
        await writePlace({ ...rec, name: clean, updatedAt: updatedAtFor(rec.createdAt, t), dirty: 1, localSeq: nextSeq(rec.localSeq) });
      });
    },

    async removePlace(id) {
      const t = deps.now();
      if (id === 'home') throw new ConflictError('The Home place cannot be removed');
      await db.transaction('rw', db.places, db.sharedSettings, async () => {
        const rec = await db.places.get(id);
        if (!rec) throw new NotFoundError(`place ${id}`);
        if (rec.deleted === 1) return;
        const temp = parseTempLocation((await db.sharedSettings.get('tempLocation'))?.value);
        if (temp?.placeId === id) throw new ConflictError('temp-default');
        await writePlace({ ...rec, deleted: 1, updatedAt: updatedAtFor(rec.createdAt, t), dirty: 1, localSeq: nextSeq(rec.localSeq) });
      });
    },

    async getParentName(deviceId) {
      const rec = await db.sharedSettings.get(`parentName:${deviceId}`);
      return typeof rec?.value === 'string' ? rec.value : null;
    },

    async wasRatingSkipped(id) {
      return skippedIds((await db.deviceMeta.get('ratingSkipped'))?.value).includes(id);
    },

    async markRatingSkipped(id) {
      if (!UUID_V4.test(id)) fail('id', 'bad-uuid');
      await db.transaction('rw', db.deviceMeta, async () => {
        const ids = skippedIds((await db.deviceMeta.get('ratingSkipped'))?.value).filter((x) => x !== id);
        ids.push(id);
        await db.deviceMeta.put({ key: 'ratingSkipped', value: ids.slice(-RATING_SKIPPED_MAX) });
      });
    },

    async setParentName(deviceId, name) {
      if (!UUID_V4.test(deviceId)) fail('deviceId', 'bad-uuid');
      await putSetting(`parentName:${deviceId}`, name === null ? null : cleanPlaceName('name', name));
    },
  };
}
