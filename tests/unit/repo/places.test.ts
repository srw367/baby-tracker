// #5 locations: typed places, duplicates, bad records, temporary default (design entry-logging-ui 3.3, 3.6, 10).
// Synthetic names only.
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { resolveDefaultLocation } from '../../../src/repo/locations';
import { ConflictError, NotFoundError, ValidationError } from '../../../src/repo/errors';
import { DAY, DEVICE_ID, HOME_LOCATION, MIN, NOW, PLACE_ID } from '../../fixtures/builders';
import { UUID_V4, openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

const diaper = { kind: 'diaper' as const, details: { type: 'wet' as const } };
const ID_A = 'aaaaaaaa-1111-4111-8111-111111111111';
const ID_B = 'bbbbbbbb-2222-4222-8222-222222222222';
const SENTINEL = 'ZZSENTINEL';

function rawPlace(over: Record<string, unknown> = {}) {
  return {
    id: PLACE_ID,
    name: 'Park',
    schemaVersion: SCHEMA_VERSION,
    createdBy: DEVICE_ID,
    createdAt: NOW - DAY,
    updatedAt: NOW - DAY,
    rev: null,
    deleted: 0,
    dirty: 0,
    localSeq: 1,
    ...over,
  };
}

/** Writes through Dexie directly, bypassing the repository (as an import or hand edit would). */
async function putRaw(h: Harness, rec: Record<string, unknown>) {
  await h.db.places.put(rec as never);
}

async function snapshotTable(h: Harness) {
  return structuredClone(await h.db.places.toArray());
}

async function rejects(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e;
  }
  throw new Error('expected a rejection');
}

describe('F-16.6 findOrAddPlace matches an existing place', () => {
  test('F-16.6 a case and space variant returns the existing place, created false, nothing written, casing kept', async () => {
    const h = await openHarness();
    const { place: park } = await h.settings.findOrAddPlace("Grandma's House");
    h.clock.advance(MIN);
    const before = await snapshotTable(h);
    const r = await h.settings.findOrAddPlace("  grandma's   HOUSE ");
    expect(r.created).toBe(false);
    expect(r.place.id).toBe(park.id);
    expect(r.place.name).toBe("Grandma's House");
    expect(await snapshotTable(h)).toEqual(before); // count, dirty, localSeq, updatedAt unchanged
  });
});

describe('F-16.7 findOrAddPlace and Home', () => {
  test('F-16.7 Home\'s current name in any case returns place home', async () => {
    const h = await openHarness();
    const r = await h.settings.findOrAddPlace('hOmE');
    expect(r.place.id).toBe('home');
    expect(r.created).toBe(false);
    await h.settings.renamePlace('home', 'Our house');
    expect((await h.settings.findOrAddPlace('OUR HOUSE')).place.id).toBe('home');
  });
});

describe('F-16.8 findOrAddPlace adds a new place', () => {
  test('F-16.8 a new name adds one place with a uuid id, normalised name, dirty 1, localSeq 1, rev null', async () => {
    const h = await openHarness();
    const before = (await h.db.places.count());
    const r = await h.settings.findOrAddPlace('  Daycare\u200b  ');
    expect(r.created).toBe(true);
    expect(r.place.id).toMatch(UUID_V4);
    expect(r.place).toMatchObject({ name: 'Daycare', dirty: 1, localSeq: 1, rev: null, deleted: 0, createdBy: h.deviceId });
    expect(await h.db.places.count()).toBe(before + 1);
    expect(await h.db.places.get(r.place.id)).toEqual(r.place);
  });

  test.each([
    ['empty', ''],
    ['81 chars', 'x'.repeat(81)],
  ])('F-16.8 a %s name is a ValidationError and nothing is written', async (_l, name) => {
    const h = await openHarness();
    const before = await snapshotTable(h);
    expect(await rejects(h.settings.findOrAddPlace(name))).toBeInstanceOf(ValidationError);
    expect(await snapshotTable(h)).toEqual(before);
  });
});

describe('F-16.9 a removed place is never revived', () => {
  test('F-16.9 a name matching only a removed place creates a new place with a new id; the tombstone is unchanged', async () => {
    const h = await openHarness();
    const old = await h.settings.addPlace('Park');
    await h.settings.removePlace(old.id);
    const tomb = structuredClone(await h.db.places.get(old.id));
    expect(tomb?.deleted).toBe(1);
    h.clock.advance(MIN);
    const r = await h.settings.findOrAddPlace('park');
    expect(r.created).toBe(true);
    expect(r.place.id).not.toBe(old.id);
    expect(await h.db.places.get(old.id)).toEqual(tomb);
    expect((await h.settings.listPlaces()).map((p) => p.id)).toEqual(['home', r.place.id]);
  });

  test('F-16.9 addPlace of the name of a removed place is allowed', async () => {
    const h = await openHarness();
    const old = await h.settings.addPlace('Park');
    await h.settings.removePlace(old.id);
    const again = await h.settings.addPlace('Park');
    expect(again.id).not.toBe(old.id);
  });
});

describe('F-16.10 duplicates in addPlace and renamePlace', () => {
  test('F-16.10 addPlace of a duplicate (case variant) -> ValidationError name/duplicate, nothing written', async () => {
    const h = await openHarness();
    await h.settings.addPlace('Park');
    const before = await snapshotTable(h);
    const e = await rejects(h.settings.addPlace('  PARK '));
    expect(e).toBeInstanceOf(ValidationError);
    expect((e as ValidationError).issues).toEqual([{ field: 'name', code: 'duplicate' }]);
    expect(await snapshotTable(h)).toEqual(before);
  });

  test('F-16.10 addPlace with the name of Home is a duplicate', async () => {
    const h = await openHarness();
    const e = await rejects(h.settings.addPlace('home'));
    expect((e as ValidationError).issues).toEqual([{ field: 'name', code: 'duplicate' }]);
  });

  test('F-16.10 renamePlace to another place\'s name -> duplicate, nothing written', async () => {
    const h = await openHarness();
    const a = await h.settings.addPlace('Park');
    await h.settings.addPlace('Daycare');
    const before = await snapshotTable(h);
    const e = await rejects(h.settings.renamePlace(a.id, 'DAYCARE'));
    expect((e as ValidationError).issues).toEqual([{ field: 'name', code: 'duplicate' }]);
    expect(await snapshotTable(h)).toEqual(before);
  });

  test('F-16.10 renaming a place to a case variant of its own name is allowed', async () => {
    const h = await openHarness();
    const a = await h.settings.addPlace('park');
    await h.settings.renamePlace(a.id, 'Park');
    expect((await h.db.places.get(a.id))?.name).toBe('Park');
  });
});

describe('F-16.21 names with no visible character are rejected by every place write', () => {
  const ZERO = '\u200b\u200d\u200b';
  test.each([
    ['findOrAddPlace', (h: Harness) => h.settings.findOrAddPlace(ZERO)],
    ['addPlace', (h: Harness) => h.settings.addPlace(ZERO)],
    ['renamePlace', async (h: Harness) => h.settings.renamePlace(await h.settings.addPlace('Park').then((p) => p.id), ZERO)],
  ])('F-16.21 %s with only zero-width characters -> ValidationError no-visible', async (_n, run) => {
    const h = await openHarness();
    const before = await snapshotTable(h);
    const e = await rejects(run(h));
    expect(e).toBeInstanceOf(ValidationError);
    expect((e as ValidationError).issues).toContainEqual({ field: 'name', code: 'no-visible' });
    if (_n !== 'renamePlace') expect(await snapshotTable(h)).toEqual(before);
    else expect((await h.db.places.toArray()).some((p) => p.name === ZERO)).toBe(false);
  });
});

describe('F-16.22 length is measured after normalising', () => {
  test('F-16.22 80 visible chars plus 10 zero-width chars is accepted and stored as 80', async () => {
    const h = await openHarness();
    const raw = 'a'.repeat(40) + '\u200b'.repeat(10) + 'b'.repeat(40);
    const p = await h.settings.addPlace(raw);
    expect(p.name).toBe('a'.repeat(40) + 'b'.repeat(40));
    expect(p.name.length).toBe(80);
  });

  test('F-16.22 81 visible chars is rejected even with zero-width padding', async () => {
    const h = await openHarness();
    expect(await rejects(h.settings.addPlace('a'.repeat(81) + '\u200b'))).toBeInstanceOf(ValidationError);
  });

  test('F-16.22 findOrAddPlace and renamePlace agree with addPlace on the same input', async () => {
    const h = await openHarness();
    const raw = 'c'.repeat(80) + '\u200b'.repeat(10);
    const viaFind = await h.settings.findOrAddPlace(raw);
    expect(viaFind.place.name).toBe('c'.repeat(80));
    const other = await h.settings.addPlace('Other');
    await h.settings.renamePlace(other.id, 'd'.repeat(80) + '\u200b'.repeat(10));
    expect((await h.db.places.get(other.id))?.name).toBe('d'.repeat(80));
  });
});

describe('F-16.20 the repository normalises user input instead of rejecting it', () => {
  const raw = 'Park\u200b  B';
  test('F-16.20 create stores "Park B"', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({ ...diaper, location: { placeId: null, name: raw } });
    expect(entry.location.name).toBe('Park B');
    expect((await h.db.entries.get(entry.id))?.location.name).toBe('Park B');
  });

  test('F-16.20 update stores "Park B"', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper);
    const r = await h.entries.update(entry.id, { location: { placeId: null, name: raw } });
    expect(r.entry.location.name).toBe('Park B');
  });

  test('F-16.20 startSleep stores "Park B"', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null }, { location: { placeId: null, name: raw } });
    expect(entry.location.name).toBe('Park B');
  });

  test('F-16.20 setTempLocation stores the normalised name', async () => {
    const h = await openHarness();
    await h.settings.setTempLocation({ placeId: null, name: raw });
    expect((await h.db.sharedSettings.get('tempLocation'))?.value).toEqual({ placeId: null, name: 'Park B' });
  });

  test('F-16.20 a comment with CRLF is stored with LF (normalizeComment)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({ ...diaper, comment: ' one\r\ntwo\u202e ' });
    expect(entry.comment).toBe('one\ntwo');
  });
});

describe('F-16.16 bad place records are skipped, not fatal', () => {
  async function withBadRecords() {
    const h = await openHarness();
    await putRaw(h, rawPlace({ id: ID_A, name: 42 }));
    await putRaw(h, rawPlace({ id: ID_B, name: '' }));
    await putRaw(h, rawPlace({ id: 'dddddddd-4444-4444-8444-444444444444', name: 'A\nB' }));
    await putRaw(h, rawPlace({ id: 'not-a-uuid', name: 'Bad id' }));
    const noDeleted = rawPlace({ id: 'eeeeeeee-5555-4555-8555-555555555555', name: 'No flag' });
    delete (noDeleted as Record<string, unknown>).deleted;
    await putRaw(h, noDeleted);
    return h;
  }

  test('F-16.16 listPlaces ignores them and leaves them unchanged', async () => {
    const h = await withBadRecords();
    const before = await snapshotTable(h);
    expect((await h.settings.listPlaces()).map((p) => p.id)).toEqual(['home']);
    expect(await snapshotTable(h)).toEqual(before);
  });

  test('F-16.16 findOrAddPlace does not throw, ignores them (a bad name never matches) and leaves them unchanged', async () => {
    const h = await withBadRecords();
    const bad = (await snapshotTable(h)).filter((p) => p.id !== 'home');
    const r = await h.settings.findOrAddPlace('Bad id');
    expect(r.created).toBe(true);
    expect(r.place.id).toMatch(UUID_V4);
    const after = await snapshotTable(h);
    expect(after.filter((p) => p.id !== 'home' && p.id !== r.place.id)).toEqual(bad);
  });

  test('F-16.16 addPlace and renamePlace duplicate checks ignore them', async () => {
    const h = await withBadRecords();
    const a = await h.settings.addPlace('No flag');
    expect(a.name).toBe('No flag');
    await h.settings.renamePlace(a.id, 'No flag 2');
  });

  test('F-16.16 resolveDefaultLocation does not throw: Home, or Home\'s default when the Home record is bad', async () => {
    const h = await withBadRecords();
    expect(await resolveDefaultLocation(h.db)).toEqual(HOME_LOCATION);
    await putRaw(h, rawPlace({ id: 'home', name: 'A\nB' }));
    expect(await resolveDefaultLocation(h.db)).toEqual({ placeId: 'home', name: 'Home' });
    expect(await h.settings.getDefaultLocation()).toEqual({ placeId: 'home', name: 'Home' });
  });

  test('F-16.16 a temp default pointing at a bad place record returns the stored snapshot, without throwing', async () => {
    const h = await withBadRecords();
    // written directly, as an import would: setTempLocation itself refuses a place that is not usable (#27 item 1)
    await h.db.sharedSettings.put({ key: 'tempLocation', value: { placeId: ID_A, name: 'Snapshot' }, schemaVersion: SCHEMA_VERSION, updatedAt: NOW, rev: null, dirty: 0, localSeq: 1 } as never);
    expect(await h.settings.getTempLocation()).toEqual({ placeId: ID_A, name: 'Snapshot' });
  });
});

describe('F-16.18 tie-break among usable places sharing a key', () => {
  test('F-16.18 home wins over an older place with the same key; no write', async () => {
    const h = await openHarness();
    await putRaw(h, rawPlace({ id: ID_A, name: 'Home', createdAt: NOW - 10 * DAY }));
    const before = await snapshotTable(h);
    const r = await h.settings.findOrAddPlace('HOME');
    expect(r.place.id).toBe('home');
    expect(r.created).toBe(false);
    expect(await snapshotTable(h)).toEqual(before);
  });

  test('F-16.18 otherwise the oldest createdAt wins, whatever the id order', async () => {
    const h = await openHarness();
    await putRaw(h, rawPlace({ id: ID_A, name: 'Park', createdAt: NOW - DAY })); // newer, smaller id
    await putRaw(h, rawPlace({ id: ID_B, name: 'PARK', createdAt: NOW - 3 * DAY })); // oldest
    const before = await snapshotTable(h);
    const r = await h.settings.findOrAddPlace('park');
    expect(r.place.id).toBe(ID_B);
    expect(r.created).toBe(false);
    expect(await snapshotTable(h)).toEqual(before);
  });

  test('F-16.18 then the smallest id wins when createdAt is equal', async () => {
    const h = await openHarness();
    await putRaw(h, rawPlace({ id: ID_B, name: 'Park', createdAt: NOW - DAY }));
    await putRaw(h, rawPlace({ id: ID_A, name: 'park', createdAt: NOW - DAY }));
    expect((await h.settings.findOrAddPlace('PARK')).place.id).toBe(ID_A);
  });

  test('F-16.18 addPlace\'s duplicate check still rejects, and listPlaces still lists every usable place', async () => {
    const h = await openHarness();
    await putRaw(h, rawPlace({ id: ID_A, name: 'Park' }));
    await putRaw(h, rawPlace({ id: ID_B, name: 'park' }));
    const e = await rejects(h.settings.addPlace('PARK'));
    expect((e as ValidationError).issues).toEqual([{ field: 'name', code: 'duplicate' }]);
    expect((await h.settings.listPlaces()).map((p) => p.id)).toEqual(['home', ID_A, ID_B]);
  });
});

describe('F-19.4 the temporary default shows the current name of its place', () => {
  test('F-19.4 after a rename getTempLocation and getDefaultLocation return the new name', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('Grandma');
    await h.settings.setTempLocation({ placeId: p.id, name: 'Grandma' });
    await h.settings.renamePlace(p.id, "Grandma's house");
    expect(await h.settings.getTempLocation()).toEqual({ placeId: p.id, name: "Grandma's house" });
    expect(await h.settings.getDefaultLocation()).toEqual({ placeId: p.id, name: "Grandma's house" });
    // the stored snapshot is not rewritten
    expect((await h.db.sharedSettings.get('tempLocation'))?.value).toEqual({ placeId: p.id, name: 'Grandma' });
  });

  test('F-19.4 a removed temp place returns the stored snapshot', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('Grandma');
    await h.settings.setTempLocation({ placeId: p.id, name: 'Grandma' });
    await h.db.places.update(p.id, { deleted: 1 }); // tombstoned behind the repository's back (e.g. sync)
    await h.db.places.update(p.id, { name: 'Renamed later' });
    expect(await h.settings.getTempLocation()).toEqual({ placeId: p.id, name: 'Grandma' });
    expect(await h.settings.getDefaultLocation()).toEqual({ placeId: p.id, name: 'Grandma' });
  });

  test('F-19.4 a placeId null temp returns the stored snapshot', async () => {
    const h = await openHarness();
    await h.settings.setTempLocation({ placeId: null, name: 'Beach' });
    expect(await h.settings.getTempLocation()).toEqual({ placeId: null, name: 'Beach' });
    expect(await h.settings.getDefaultLocation()).toEqual({ placeId: null, name: 'Beach' });
  });
});

describe('F-19.5 new entries get the renamed name of the temp place', () => {
  test('F-19.5 create, startSleep and startBreastFeed all use the current name', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('Grandma');
    await h.settings.setTempLocation({ placeId: p.id, name: 'Grandma' });
    await h.settings.renamePlace(p.id, "Grandma's house");
    const want = { placeId: p.id, name: "Grandma's house" };
    expect((await h.entries.create(diaper)).entry.location).toEqual(want);
    expect((await h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null })).entry.location).toEqual(want);
    expect((await h.entries.startBreastFeed('left')).entry.location).toEqual(want);
  });
});

describe('F-19.6 the temp default place cannot be removed', () => {
  test('F-19.6 removePlace of the current temp default -> ConflictError, nothing written; after clearing it succeeds', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('Grandma');
    await h.settings.setTempLocation({ placeId: p.id, name: 'Grandma' });
    const before = await snapshotTable(h);
    expect(await rejects(h.settings.removePlace(p.id))).toBeInstanceOf(ConflictError);
    expect(await snapshotTable(h)).toEqual(before);
    await h.settings.setTempLocation(null);
    await h.settings.removePlace(p.id);
    expect((await h.db.places.get(p.id))?.deleted).toBe(1);
  });

  test('F-19.6 removing a place that is not the temp default is unaffected', async () => {
    const h = await openHarness();
    const a = await h.settings.addPlace('Grandma');
    const b = await h.settings.addPlace('Daycare');
    await h.settings.setTempLocation({ placeId: a.id, name: 'Grandma' });
    await h.settings.removePlace(b.id);
    expect((await h.db.places.get(b.id))?.deleted).toBe(1);
  });
});

describe('F-19.13 tempLocation is validated on read', () => {
  const BAD: Array<[string, unknown]> = [
    ['a string', 'Park'],
    ['a number', 42],
    ['an empty object', {}],
    ['a bad placeId', { placeId: 'x', name: 'A' }],
    ['an empty name', { placeId: null, name: '' }],
    ['a name with a line break', { placeId: null, name: 'A\nB' }],
    ['a numeric name', { placeId: null, name: 42 }],
    ['an extra key and a bad name', { placeId: null, name: 'A\nB', extra: 1 }],
    ['an array', [{ placeId: null, name: 'A' }]],
    ['a zero-width-only name', { placeId: null, name: '\u200b' }],
  ];

  test.each(BAD)('F-19.13 %s reads as Home everywhere, never throws, record unchanged', async (_l, value) => {
    const h = await openHarness();
    await h.db.sharedSettings.put({
      key: 'tempLocation',
      value,
      schemaVersion: SCHEMA_VERSION,
      updatedAt: NOW,
      rev: null,
      dirty: 0,
      localSeq: 1,
    } as never);
    const stored = structuredClone(await h.db.sharedSettings.get('tempLocation'));
    expect(await h.settings.getTempLocation()).toBeNull();
    expect(await h.settings.getDefaultLocation()).toEqual(HOME_LOCATION);
    expect((await h.entries.create(diaper)).entry.location).toEqual(HOME_LOCATION);
    expect((await h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null })).entry.location).toEqual(HOME_LOCATION);
    expect(await resolveDefaultLocation(h.db)).toEqual(HOME_LOCATION);
    expect(await h.db.sharedSettings.get('tempLocation')).toEqual(stored);
  });

  test('F-19.13 a valid stored value is still honoured (regression guard)', async () => {
    const h = await openHarness();
    await h.settings.setTempLocation({ placeId: null, name: 'Beach' });
    expect(await h.settings.getTempLocation()).toEqual({ placeId: null, name: 'Beach' });
    expect((await h.entries.create(diaper)).entry.location).toEqual({ placeId: null, name: 'Beach' });
  });
});

describe('P-09.S12 no user text in errors', () => {
  test('P-09.S12 ValidationError, ConflictError and NotFoundError messages from place writes omit the sentinel', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace(SENTINEL);
    await h.settings.setTempLocation({ placeId: p.id, name: SENTINEL });
    const errors = [
      await rejects(h.settings.addPlace(SENTINEL.toLowerCase())), // duplicate
      await rejects(h.settings.findOrAddPlace(SENTINEL + 'x'.repeat(80))), // length
      await rejects(h.settings.removePlace(p.id)), // temp-default conflict
      await rejects(h.settings.renamePlace('dddddddd-4444-4444-8444-444444444444', SENTINEL)), // not found
      await rejects(h.settings.setTempLocation({ placeId: 'nope', name: SENTINEL } as never)),
    ];
    for (const e of errors) {
      expect((e as Error).message).not.toContain(SENTINEL);
      expect((e as Error).message).not.toContain(SENTINEL.toLowerCase());
      expect(JSON.stringify((e as ValidationError).issues ?? [])).not.toContain(SENTINEL);
    }
    expect(errors[0]).toBeInstanceOf(ValidationError);
    expect(errors[2]).toBeInstanceOf(ConflictError);
    expect(errors[3]).toBeInstanceOf(Error);
    expect((errors[3] as Error).name).toBe(new NotFoundError('x').name);
  });

  test('P-09.S12 entry writes with a sentinel place name and comment raise errors without it', async () => {
    const h = await openHarness();
    const errs = [
      await rejects(h.entries.create({ ...diaper, location: { placeId: 'bad', name: SENTINEL } as never })),
      await rejects(h.entries.create({ ...diaper, comment: SENTINEL + 'y'.repeat(1000) })),
      await rejects(h.entries.create({ ...diaper, location: { placeId: null, name: SENTINEL + 'z'.repeat(80) } })),
    ];
    for (const e of errs) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as Error).message).not.toContain(SENTINEL);
      expect(JSON.stringify((e as ValidationError).issues)).not.toContain(SENTINEL);
    }
  });
});

// #27 item 1 (security review of #6): the temporary default may only point at a place that exists and is not
// removed. The kind of error is not fixed by the design, so these tests only require a rejection (an Error)
// and that nothing was written.
describe('F-19.15 setTempLocation refuses a place that is missing or deleted', () => {
  const storedTemp = async (h: Harness) => structuredClone(await h.db.sharedSettings.get('tempLocation'));

  test('F-19.15 a saved placeId that is not in the places table is refused; nothing is written', async () => {
    const h = await openHarness();
    const before = await storedTemp(h);
    const e = await rejects(h.settings.setTempLocation({ placeId: ID_A, name: 'Ghost' }));
    expect(e).toBeInstanceOf(Error);
    expect(await storedTemp(h)).toEqual(before);
    expect(await h.settings.getTempLocation()).toBeNull();
    expect(await h.settings.getDefaultLocation()).toEqual(HOME_LOCATION);
  });

  test('F-19.15 a place that was removed (soft-deleted) is refused; nothing is written', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('Grandma');
    await h.settings.removePlace(p.id);
    const before = await storedTemp(h);
    const e = await rejects(h.settings.setTempLocation({ placeId: p.id, name: 'Grandma' }));
    expect(e).toBeInstanceOf(Error);
    expect(await storedTemp(h)).toEqual(before);
    expect(await h.settings.getTempLocation()).toBeNull();
  });

  test('F-19.15 a refused call leaves the previous default in place', async () => {
    const h = await openHarness();
    const a = await h.settings.addPlace('Grandma');
    const b = await h.settings.addPlace('Daycare');
    await h.settings.removePlace(b.id);
    await h.settings.setTempLocation({ placeId: a.id, name: 'Grandma' });
    const before = await storedTemp(h);
    await rejects(h.settings.setTempLocation({ placeId: b.id, name: 'Daycare' }));
    expect(await storedTemp(h)).toEqual(before);
    expect(await h.settings.getTempLocation()).toEqual({ placeId: a.id, name: 'Grandma' });
  });

  test('F-19.15 an existing saved place, a typed (null) place, place home and null are still accepted', async () => {
    const h = await openHarness();
    const p = await h.settings.addPlace('Grandma');
    await h.settings.setTempLocation({ placeId: p.id, name: 'Grandma' });
    expect(await h.settings.getTempLocation()).toEqual({ placeId: p.id, name: 'Grandma' });
    await h.settings.setTempLocation({ placeId: null, name: 'Beach' });
    expect(await h.settings.getTempLocation()).toEqual({ placeId: null, name: 'Beach' });
    await h.settings.setTempLocation({ placeId: 'home', name: 'Home' });
    await h.settings.setTempLocation(null);
    expect(await h.settings.getTempLocation()).toBeNull();
  });

  test('F-19.15 the refusal message carries no user text (P-09.S12)', async () => {
    const h = await openHarness();
    const e = await rejects(h.settings.setTempLocation({ placeId: ID_A, name: SENTINEL }));
    expect((e as Error).message).not.toContain(SENTINEL);
    expect(JSON.stringify((e as ValidationError).issues ?? [])).not.toContain(SENTINEL);
  });
});
