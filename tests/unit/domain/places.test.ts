// #5 locations: placeKey and usablePlaces (design entry-logging-ui 3.2, 3.3). Pure functions.
import { describe, expect, test } from 'vitest';
import { placeKey, usablePlaces } from '../../../src/domain/places';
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
