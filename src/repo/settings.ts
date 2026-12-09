// Settings repository (design 2.5, 6.3): device meta, shared settings and places.
// Shared settings and places follow the entry write rules: updatedAt = now(),
// dirty = 1, localSeq + 1, `rev` untouched, never a hard delete.
import { DEFAULT_HOME_ZONE, PARENT_NAME_MAX, PLACE_NAME_MAX } from '../domain/limits';
import type { IanaZone, LocationRef, PlaceRecord, SharedSettingRecord, Uuid } from '../domain/types';
import { validatePlace } from '../domain/validate';
import type { Issue } from '../domain/validate';
import { SCHEMA_VERSION } from '../db/schema';
import type { AppDb } from '../db/schema';
import { isValidZone } from '../time/zones';
import type { Deps } from './deps';
import { ConflictError, NotFoundError, ValidationError } from './errors';

export interface SettingsRepository {
  getDeviceId(): Promise<Uuid>;
  getHomeZone(): Promise<IanaZone>;
  setHomeZone(zone: IanaZone): Promise<void>;
  getUnits(): Promise<'us' | 'metric'>;
  setUnits(units: 'us' | 'metric'): Promise<void>;
  getTempLocation(): Promise<LocationRef | null>;
  setTempLocation(location: LocationRef | null): Promise<void>;
  getDefaultLocation(): Promise<LocationRef>;
  listPlaces(): Promise<PlaceRecord[]>;
  addPlace(name: string): Promise<PlaceRecord>;
  renamePlace(id: PlaceRecord['id'], name: string): Promise<void>;
  removePlace(id: PlaceRecord['id']): Promise<void>;
  getParentName(deviceId: Uuid): Promise<string | null>;
  setParentName(deviceId: Uuid, name: string): Promise<void>;
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function fail(field: string, code: string): never {
  throw new ValidationError([{ field, code }]);
}

/** A trimmed name of 1..max chars, or a ValidationError on `field`. */
function cleanName(field: string, name: unknown, max: number): string {
  if (typeof name !== 'string') fail(field, 'not-string');
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > max) fail(field, 'length');
  return trimmed;
}

function cleanLocation(loc: unknown): LocationRef {
  if (typeof loc !== 'object' || loc === null) fail('location', 'not-object');
  const { placeId, name } = loc as { placeId?: unknown; name?: unknown };
  const clean = cleanName('location', name, PLACE_NAME_MAX);
  if (!(placeId === null || placeId === 'home' || (typeof placeId === 'string' && UUID_V4.test(placeId)))) {
    fail('location', 'bad-place-id');
  }
  return { placeId: placeId as LocationRef['placeId'], name: clean };
}

export function createSettingsRepository(db: AppDb, deps: Deps): SettingsRepository {
  async function putSetting(key: string, value: unknown): Promise<void> {
    const t = deps.now();
    await db.transaction('rw', db.sharedSettings, async () => {
      const existing = await db.sharedSettings.get(key);
      const next: SharedSettingRecord = {
        key,
        value,
        schemaVersion: SCHEMA_VERSION,
        updatedAt: t,
        rev: existing?.rev ?? null,
        dirty: 1,
        localSeq: (existing?.localSeq ?? 0) + 1,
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

  return {
    async getDeviceId() {
      const rec = await db.deviceMeta.get('deviceId');
      if (!rec) throw new NotFoundError('deviceId');
      return rec.value as Uuid;
    },

    async getHomeZone() {
      const rec = await db.sharedSettings.get('homeZone');
      return typeof rec?.value === 'string' ? rec.value : DEFAULT_HOME_ZONE;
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
      await db.deviceMeta.put({ key: 'units', value: units });
    },

    async getTempLocation() {
      const rec = await db.sharedSettings.get('tempLocation');
      return rec && rec.value !== null && rec.value !== undefined ? (rec.value as LocationRef) : null;
    },

    async setTempLocation(location) {
      await putSetting('tempLocation', location === null ? null : cleanLocation(location));
    },

    async getDefaultLocation() {
      const temp = await this.getTempLocation();
      if (temp) return temp;
      const home = await db.places.get('home');
      return { placeId: 'home', name: home?.name ?? 'Home' };
    },

    async listPlaces() {
      const places = (await db.places.toArray()).filter((p) => p.deleted === 0);
      const rank = (p: PlaceRecord) => (p.id === 'home' ? 0 : 1);
      return places.sort(
        (a, b) => rank(a) - rank(b) || a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
    },

    async addPlace(name) {
      const t = deps.now();
      const clean = cleanName('name', name, PLACE_NAME_MAX);
      const place: PlaceRecord = {
        id: deps.uuid(),
        name: clean,
        schemaVersion: SCHEMA_VERSION,
        createdBy: deps.deviceId,
        createdAt: t,
        updatedAt: t,
        rev: null,
        deleted: 0,
        dirty: 1,
        localSeq: 1,
      };
      await db.transaction('rw', db.places, () => writePlace(place, true));
      return place;
    },

    async renamePlace(id, name) {
      const t = deps.now();
      const clean = cleanName('name', name, PLACE_NAME_MAX);
      await db.transaction('rw', db.places, async () => {
        const rec = await db.places.get(id);
        if (!rec || rec.deleted === 1) throw new NotFoundError(`place ${id}`);
        await writePlace({ ...rec, name: clean, updatedAt: t, dirty: 1, localSeq: rec.localSeq + 1 });
      });
    },

    async removePlace(id) {
      const t = deps.now();
      if (id === 'home') throw new ConflictError('The Home place cannot be removed');
      await db.transaction('rw', db.places, async () => {
        const rec = await db.places.get(id);
        if (!rec) throw new NotFoundError(`place ${id}`);
        if (rec.deleted === 1) return;
        await writePlace({ ...rec, deleted: 1, updatedAt: t, dirty: 1, localSeq: rec.localSeq + 1 });
      });
    },

    async getParentName(deviceId) {
      const rec = await db.sharedSettings.get(`parentName:${deviceId}`);
      return typeof rec?.value === 'string' ? rec.value : null;
    },

    async setParentName(deviceId, name) {
      if (!UUID_V4.test(deviceId)) fail('deviceId', 'bad-uuid');
      await putSetting(`parentName:${deviceId}`, cleanName('name', name, PARENT_NAME_MAX));
    },
  };
}
