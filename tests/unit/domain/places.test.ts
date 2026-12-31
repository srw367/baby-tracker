// #5 locations: placeKey and usablePlaces (design entry-logging-ui 3.2, 3.3). Pure functions.
// #292 isHome (S-16, decision 433; design stats-and-charts.md 4.7).
import { describe, expect, test } from 'vitest';
import { isHome, placeKey, usablePlaces } from '../../../src/domain/places';
import type { LocationRef, PlaceRecord } from '../../../src/domain/types';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { DEVICE_ID, NOW, PLACE_ID } from '../../fixtures/builders';

const place = (over: Record<string, unknown> = {}) => ({
  id: PLACE_ID,
  name: 'Park',
  schemaVersion: SCHEMA_VERSION,
  createdBy: DEVICE_ID,
  createdAt: NOW,
  updatedAt: NOW,
  rev: null,
  deleted: 0,
  dirty: 1,
  localSeq: 1,
  ...over,
});

describe('F-16.5 placeKey', () => {
  test('F-16.5 case and space variants share a key', () => {
    expect(placeKey("Grandma's  HOUSE")).toBe(placeKey("grandma's house"));
    expect(placeKey('  Park\t')).toBe(placeKey('park'));
    expect(placeKey('Pa\u200brk')).toBe(placeKey('PARK'));
  });

  test('F-16.5 different names have different keys', () => {
    expect(placeKey('Park')).not.toBe(placeKey('Parks'));
    expect(placeKey('Daycare')).not.toBe(placeKey('Day care'));
  });

  test('F-16.5 fullwidth letters fold to the plain letters (NFKC)', () => {
    expect(placeKey('Ｐａｒｋ')).toBe(placeKey('park'));
  });

  test('F-16.5 the typographic and straight apostrophes stay different (documented, design 3.2)', () => {
    expect(placeKey('Grandma’s')).not.toBe(placeKey("Grandma's"));
  });
});

describe('F-16.16 usablePlaces skips bad records and keeps the good ones', () => {
  test('F-16.16 records that fail validatePlace are dropped, in input order', () => {
    const good1 = place({ name: 'Park' });
    const good2 = place({ id: 'home', name: 'Home' });
    const noDeleted = place();
    delete (noDeleted as Record<string, unknown>).deleted;
    const bad = [
      place({ name: 42 }),
      place({ name: '' }),
      place({ name: 'A\nB' }),
      place({ id: 'not-a-uuid' }),
      noDeleted,
      null,
      'x',
    ];
    expect(usablePlaces([bad[0], good1, ...bad.slice(1), good2])).toEqual([good1, good2]);
  });

  test('F-16.16 a deleted place is not usable', () => {
    expect(usablePlaces([place({ deleted: 1 })])).toEqual([]);
  });

  test('F-16.16 usablePlaces does not throw on any junk and does not mutate its input', () => {
    const input: unknown[] = [undefined, null, 1, 'a', [], {}, { name: {} }];
    const copy = structuredClone(input);
    expect(() => usablePlaces(input)).not.toThrow();
    expect(input).toEqual(copy);
  });
});

describe('S-16 isHome: what counts as Home', () => {
  const OTHER_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const saved = (id: string, name: string, deleted: 0 | 1 = 0) => place({ id, name, deleted }) as PlaceRecord;
  const HOME = saved('home', 'Home');
  /** Only the location fields, which is all isHome needs. */
  const at = (placeId: LocationRef['placeId'], name: string) => ({ location: { placeId, name } });

  test('S-16 placeId home is Home, whatever name the entry carries', () => {
    expect(isHome(at('home', 'Home'), [HOME])).toBe(true);
    expect(isHome(at('home', 'Cabin'), [HOME])).toBe(true);
    expect(isHome(at('home', 'Home'), [saved('home', 'Our flat')])).toBe(true);
  });

  test('S-16 a typed place with Home’s name in other case and spacing is Home', () => {
    expect(isHome(at(null, 'home'), [HOME])).toBe(true);
    expect(isHome(at(null, '  HOME '), [HOME])).toBe(true);
    expect(isHome(at(null, 'Ｈｏｍｅ'), [HOME])).toBe(true);
    expect(isHome(at(null, 'our   flat'), [saved('home', 'Our Flat')])).toBe(true);
  });

  test('S-16 a typed place with another name is away', () => {
    expect(isHome(at(null, 'Cabin'), [HOME])).toBe(false);
    expect(isHome(at(null, 'Homes'), [HOME])).toBe(false);
    expect(isHome(at(null, 'Ho me'), [HOME])).toBe(false);
  });

  test('S-16 a saved place with another name is away', () => {
    expect(isHome(at(PLACE_ID, 'Cabin'), [HOME, saved(PLACE_ID, 'Cabin')])).toBe(false);
  });

  test('S-16 a saved place whose present name is Home’s is Home', () => {
    expect(isHome(at(PLACE_ID, 'home'), [HOME, saved(PLACE_ID, 'HOME')])).toBe(true);
  });

  test('S-16 a removed place goes by the name on the entry, not by the removed record’s', () => {
    expect(isHome(at(PLACE_ID, 'Cabin'), [HOME, saved(PLACE_ID, 'Home', 1)])).toBe(false);
    expect(isHome(at(PLACE_ID, 'Home'), [HOME, saved(PLACE_ID, 'Cabin', 1)])).toBe(true);
  });

  test('S-16 a placeId that is not in the list goes by the name on the entry', () => {
    const places = [HOME, saved(OTHER_ID, 'Cabin')];
    expect(isHome(at(PLACE_ID, 'Cabin'), places)).toBe(false);
    expect(isHome(at(PLACE_ID, 'home'), places)).toBe(true);
  });

  test('S-16 an entry with an old name of a renamed place goes by the present name', () => {
    expect(isHome(at(PLACE_ID, 'Home'), [HOME, saved(PLACE_ID, 'Cabin')])).toBe(false);
    expect(isHome(at(PLACE_ID, 'Cabin'), [HOME, saved(PLACE_ID, 'Home')])).toBe(true);
  });

  test('S-16 after Home is renamed a typed "Home" is away and the new name is Home', () => {
    const places = [saved('home', 'Our flat')];
    expect(isHome(at(null, 'Home'), places)).toBe(false);
    expect(isHome(at(PLACE_ID, 'Home'), places)).toBe(false);
    expect(isHome(at(null, 'Our flat'), places)).toBe(true);
  });

  test('S-16 with no Home record in the list only placeId home is Home', () => {
    for (const places of [[], [saved(PLACE_ID, 'Home')]]) {
      expect(isHome(at('home', 'Home'), places)).toBe(true);
      expect(isHome(at(null, 'Home'), places)).toBe(false);
      expect(isHome(at(PLACE_ID, 'Home'), places)).toBe(false);
    }
  });
});
