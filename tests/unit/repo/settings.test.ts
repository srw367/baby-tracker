// Settings, device meta and places storage (design 2.5, 6.3). Units (#9),
// home-zone bucketing (#2) and undo (#11) are not covered here.
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { ValidationError } from '../../../src/repo/errors';
import { HOME_LOCATION, HOUR, MIN, NOW, NY, DAY } from '../../fixtures/builders';
import { UUID_V4, openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

const diaper = { kind: 'diaper' as const, details: { type: 'wet' as const } };
const GRANDMA = { placeId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Grandma' };
const PARK = { placeId: null, name: 'Park' };

// #27 item 1: setTempLocation now refuses a saved place that is missing or deleted, so a test that sets GRANDMA
// as the default first has to have that place in the table.
async function addGrandma(h: Harness) {
  await h.db.places.put({
    id: GRANDMA.placeId,
    name: GRANDMA.name,
    schemaVersion: SCHEMA_VERSION,
    createdBy: h.deviceId,
    createdAt: NOW,
    updatedAt: NOW,
    rev: null,
    deleted: 0,
    dirty: 0,
    localSeq: 1,
  });
}

describe('F-09.2 deviceId', () => {
  test('F-09.2 deviceId is a lowercase UUID v4 stored in deviceMeta and returned by getDeviceId()', async () => {
    const h = await openHarness();
    const rec = await h.db.deviceMeta.get('deviceId');
    expect(rec).toEqual({ key: 'deviceId', value: h.deviceId });
    expect(h.deviceId).toMatch(UUID_V4);
    expect(await h.settings.getDeviceId()).toBe(h.deviceId);
  });

  test('F-09.2 deviceId is created once and is the same after a restart (twice)', async () => {
    const h = await openHarness();
    const h2 = await h.reopen();
    const h3 = await h2.reopen();
    expect(h2.deviceId).toBe(h.deviceId);
    expect(await h3.settings.getDeviceId()).toBe(h.deviceId);
  });
});

describe('F-09.1 parent names', () => {
  test('F-09.1 getParentName is null until a name is set', async () => {
    const h = await openHarness();
    expect(await h.settings.getParentName(h.deviceId)).toBeNull();
  });

  test('F-09.1 getParentName(createdBy) returns the name set for that device, also for another phone id, and after a restart', async () => {
    const h = await openHarness();
    const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    await h.settings.setParentName(h.deviceId, 'Parent A');
    await h.settings.setParentName(other, 'Parent B');
    const { entry } = await h.entries.create(diaper);
    const h2 = await h.reopen();
    expect(await h2.settings.getParentName(entry.createdBy)).toBe('Parent A');
    expect(await h2.settings.getParentName(other)).toBe('Parent B');
  });

  test('F-09.1 the name is stored as a shared setting keyed parentName:<deviceId>; setting it again overwrites', async () => {
    const h = await openHarness();
    await h.settings.setParentName(h.deviceId, 'Parent A');
    await h.settings.setParentName(h.deviceId, 'Parent A2');
    const rec = await h.db.sharedSettings.get(`parentName:${h.deviceId}`);
    expect(rec).toMatchObject({ key: `parentName:${h.deviceId}`, value: 'Parent A2', schemaVersion: SCHEMA_VERSION, rev: null, dirty: 1 });
    expect(await h.settings.getParentName(h.deviceId)).toBe('Parent A2');
  });
});

describe('F-16.3 Home place', () => {
  test("F-16.3 place 'home' named Home exists after first open (seeded), is listed first, and is not deleted", async () => {
    const h = await openHarness();
    const home = await h.db.places.get('home');
    expect(home).toMatchObject({ id: 'home', name: 'Home', deleted: 0, schemaVersion: SCHEMA_VERSION, rev: null });
    const places = await h.settings.listPlaces();
    expect(places[0]).toMatchObject({ id: 'home', name: 'Home' });
  });

  test('F-16.3 Home is seeded once: still a single Home place after restarts', async () => {
    const h = await openHarness();
    const h3 = await (await h.reopen()).reopen();
    expect((await h3.db.places.toArray()).filter((p) => p.id === 'home')).toHaveLength(1);
    expect((await h3.settings.listPlaces()).filter((p) => p.id === 'home')).toHaveLength(1);
  });

  test('F-16.3 removePlace(home) is rejected and Home stays listed and undeleted', async () => {
    const h = await openHarness();
    await expect(h.settings.removePlace('home')).rejects.toThrow();
    expect((await h.settings.listPlaces()).map((p) => p.id)).toContain('home');
    expect((await h.db.places.get('home'))!.deleted).toBe(0);
  });
});

describe('F-16.2 saved places', () => {
  test('F-16.2 addPlace creates a place with a uuid() id, trimmed name, createdBy, rev null, dirty 1, localSeq 1', async () => {
    const h = await openHarness();
    const place = await h.settings.addPlace('  Grandma  ');
    expect(h.uuids.issued).toContain(place.id);
    expect(place).toMatchObject({ name: 'Grandma', createdBy: h.deviceId, createdAt: NOW, updatedAt: NOW, rev: null, deleted: 0 });
    expect(await h.db.places.get(place.id)).toMatchObject({
      name: 'Grandma',
      schemaVersion: SCHEMA_VERSION,
      dirty: 1,
      localSeq: 1,
    });
  });

  test('F-16.2 listPlaces has Home first, then the added places; they survive a restart', async () => {
    const h = await openHarness();
    const a = await h.settings.addPlace('Grandma');
    const b = await h.settings.addPlace('Daycare');
    const h2 = await h.reopen();
    const places = await h2.settings.listPlaces();
    expect(places[0]!.id).toBe('home');
    expect(places.slice(1).map((p) => p.id).sort()).toEqual([a.id, b.id].sort());
  });

  const badNames = [['empty', ''], ['blank', '   '], ['81 chars', 'n'.repeat(81)]] as const;
  test.each(badNames)('F-16.2 addPlace with a %s name is rejected and nothing is written', async (_n, name) => {
    const h = await openHarness();
    const before = await h.db.places.count();
    await expect(h.settings.addPlace(name)).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.places.count()).toBe(before);
  });

  test('F-16.2 a place name of exactly 80 chars is accepted', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('n'.repeat(80));
    expect(p.name).toHaveLength(80);
  });

  test('F-16.2 renamePlace changes the name (dirty, localSeq + 1) but old entries keep their name snapshot and placeId', async () => {
    const h = await openHarness();
    const place = await h.settings.addPlace('Grandma');
    const { entry } = await h.entries.create({ ...diaper, location: { placeId: place.id, name: 'Grandma' } });
    h.clock.advance(MIN);
    await h.settings.renamePlace(place.id, 'Nana');
    expect(await h.db.places.get(place.id)).toMatchObject({ name: 'Nana', dirty: 1, localSeq: 2, updatedAt: NOW + MIN });
    expect((await h.db.entries.get(entry.id))!.location).toEqual({ placeId: place.id, name: 'Grandma' });
  });

  test('F-16.2 removePlace is a soft delete: record kept with deleted = 1, hidden from listPlaces, entries keep their location', async () => {
    const h = await openHarness();
    const place = await h.settings.addPlace('Grandma');
    const { entry } = await h.entries.create({ ...diaper, location: { placeId: place.id, name: 'Grandma' } });
    const count = await h.db.places.count();
    await h.settings.removePlace(place.id);
    expect(await h.db.places.count()).toBe(count);
    expect(await h.db.places.get(place.id)).toMatchObject({ deleted: 1, dirty: 1, localSeq: 2 });
    expect((await h.settings.listPlaces()).map((p) => p.id)).not.toContain(place.id);
    expect((await h.db.entries.get(entry.id))!.location).toEqual({ placeId: place.id, name: 'Grandma' });
  });
});

describe('F-16.1 / F-19 default location', () => {
  test('F-16.1 with no temporary default, getTempLocation is null and getDefaultLocation is Home', async () => {
    const h = await openHarness();
    expect(await h.settings.getTempLocation()).toBeNull();
    expect(await h.settings.getDefaultLocation()).toEqual(HOME_LOCATION);
  });

  test('F-16.1 the Home default uses the CURRENT name of place home', async () => {
    const h = await openHarness();
    await h.settings.renamePlace('home', 'Our house');
    expect(await h.settings.getDefaultLocation()).toEqual({ placeId: 'home', name: 'Our house' });
    const { entry } = await h.entries.create(diaper);
    expect(entry.location).toEqual({ placeId: 'home', name: 'Our house' });
  });

  test('F-19.1 after setTempLocation(X), new entries of every kind default to X', async () => {
    const h = await openHarness();
    await addGrandma(h);
    await h.settings.setTempLocation(GRANDMA);
    expect(await h.settings.getTempLocation()).toEqual(GRANDMA);
    expect(await h.settings.getDefaultLocation()).toEqual(GRANDMA);
    const d = await h.entries.create(diaper);
    const s = await h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null });
    const f = await h.entries.startBreastFeed('left');
    for (const e of [d.entry, s.entry, f.entry]) expect(e.location).toEqual(GRANDMA);
  });

  test('F-19.1 a typed (unsaved) temporary location works too', async () => {
    const h = await openHarness();
    await h.settings.setTempLocation(PARK);
    const { entry } = await h.entries.create(diaper);
    expect(entry.location).toEqual(PARK);
  });

  test('F-19.1 the temporary default stays after a restart and after the clock passes home midnight (2 days later)', async () => {
    const h = await openHarness();
    await addGrandma(h);
    await h.settings.setTempLocation(GRANDMA);
    const h2 = await h.reopen();
    h2.clock.advance(2 * DAY + 3 * HOUR);
    expect(await h2.settings.getTempLocation()).toEqual(GRANDMA);
    const { entry } = await h2.entries.create(diaper);
    expect(entry.location).toEqual(GRANDMA);
  });

  test('F-19.1 an explicit location on the entry beats the temporary default', async () => {
    const h = await openHarness();
    await addGrandma(h);
    await h.settings.setTempLocation(GRANDMA);
    const { entry } = await h.entries.create({ ...diaper, location: HOME_LOCATION });
    expect(entry.location).toEqual(HOME_LOCATION);
  });

  test('F-19.1 setting the temporary default does not change entries already logged', async () => {
    const h = await openHarness();
    await addGrandma(h);
    const { entry } = await h.entries.create(diaper);
    await h.settings.setTempLocation(GRANDMA);
    expect((await h.db.entries.get(entry.id))!.location).toEqual(HOME_LOCATION);
  });

  test('F-19.2 after setTempLocation(null), new entries default to Home again', async () => {
    const h = await openHarness();
    await addGrandma(h);
    await h.settings.setTempLocation(GRANDMA);
    await h.settings.setTempLocation(null);
    expect(await h.settings.getTempLocation()).toBeNull();
    const { entry } = await h.entries.create(diaper);
    expect(entry.location).toEqual(HOME_LOCATION);
  });

  test('F-19.3 the setting is a sharedSettings record tempLocation with dirty = 1 and the shared-setting shape', async () => {
    const h = await openHarness();
    await addGrandma(h);
    const before = await h.db.sharedSettings.get('tempLocation');
    h.clock.advance(MIN);
    await h.settings.setTempLocation(GRANDMA);
    const rec = await h.db.sharedSettings.get('tempLocation');
    expect(rec).toEqual({
      key: 'tempLocation',
      value: GRANDMA,
      schemaVersion: SCHEMA_VERSION,
      updatedAt: NOW + MIN,
      rev: null,
      dirty: 1,
      localSeq: (before?.localSeq ?? 0) + 1,
    });
  });

  test('F-19.3 clearing keeps the record (a null register value, never a hard delete)', async () => {
    const h = await openHarness();
    await addGrandma(h);
    await h.settings.setTempLocation(GRANDMA);
    const seq = (await h.db.sharedSettings.get('tempLocation'))!.localSeq;
    await h.settings.setTempLocation(null);
    expect(await h.db.sharedSettings.get('tempLocation')).toMatchObject({ value: null, dirty: 1, localSeq: seq + 1 });
  });

  test('F-19.3 the temporary default is stored in sharedSettings, not in deviceMeta', async () => {
    const h = await openHarness();
    await addGrandma(h);
    await h.settings.setTempLocation(GRANDMA);
    expect(await h.db.deviceMeta.get('tempLocation')).toBeUndefined();
  });
});

describe('D-11.4 home zone seed (storage side)', () => {
  test('D-11.4 homeZone is stored in sharedSettings and defaults to America/New_York', async () => {
    const h = await openHarness();
    expect(await h.settings.getHomeZone()).toBe(NY);
    expect(await h.db.sharedSettings.get('homeZone')).toMatchObject({ key: 'homeZone', value: NY, schemaVersion: SCHEMA_VERSION });
  });
});

describe('D-06 every settings and place write is dirty, +1 localSeq, updatedAt = now()', () => {
  test('D-06.1 setTempLocation (twice), setParentName, addPlace, renamePlace and removePlace', async () => {
    const h = await openHarness();
    await addGrandma(h);
    const seq = async (key: string) => (await h.db.sharedSettings.get(key))?.localSeq ?? 0;

    const t0 = await seq('tempLocation');
    await h.settings.setTempLocation(PARK);
    await h.settings.setTempLocation(GRANDMA);
    expect(await seq('tempLocation')).toBe(t0 + 2);

    h.clock.advance(MIN);
    await h.settings.setParentName(h.deviceId, 'Parent A');
    expect(await h.db.sharedSettings.get(`parentName:${h.deviceId}`)).toMatchObject({ dirty: 1, localSeq: 1, updatedAt: NOW + MIN });

    const place = await h.settings.addPlace('Daycare');
    await h.settings.renamePlace(place.id, 'Daycare 2');
    await h.settings.removePlace(place.id);
    expect(await h.db.places.get(place.id)).toMatchObject({ dirty: 1, localSeq: 3 });
  });

  test('D-04.1 no settings or place write changes rev', async () => {
    const h = await openHarness();
    await h.settings.setTempLocation(PARK);
    await h.settings.setParentName(h.deviceId, 'A');
    const p = await h.settings.addPlace('X');
    await h.settings.renamePlace(p.id, 'Y');
    await h.settings.removePlace(p.id);
    for (const rec of [...(await h.db.places.toArray()), ...(await h.db.sharedSettings.toArray())]) {
      expect(rec.rev).toBeNull();
    }
  });

  test('D-06.1 a rejected place write does not change dirty or localSeq', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('X');
    const before = await h.db.places.get(p.id);
    await expect(h.settings.renamePlace(p.id, '')).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.places.get(p.id)).toEqual(before);
  });

  test('D-05 settings and places are never hard-deleted: removing a place keeps its record', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('X');
    await h.settings.removePlace(p.id);
    expect(await h.db.places.get(p.id)).toBeDefined();
  });

  test('D-07 settings survive a restart with their dirty state', async () => {
    const h = await openHarness();
    await addGrandma(h);
    await h.settings.setTempLocation(GRANDMA);
    const place = await h.settings.addPlace('Daycare');
    const h2 = await h.reopen();
    expect(await h2.db.sharedSettings.get('tempLocation')).toMatchObject({ value: GRANDMA, dirty: 1 });
    expect(await h2.db.places.get(place.id)).toMatchObject({ name: 'Daycare', dirty: 1 });
  });
});
