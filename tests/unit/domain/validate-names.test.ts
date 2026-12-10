// #5 locations: validation of normalised names and comments, both modes (design entry-logging-ui 3.2).
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { validateEntry, validatePlace } from '../../../src/domain/validate';
import { buildDiaper, DEVICE_ID, NOW, PLACE_ID } from '../../fixtures/builders';

const MODES = ['user', 'import'] as const;

const placeRec = (name: unknown) => ({
  id: PLACE_ID,
  name,
  schemaVersion: SCHEMA_VERSION,
  createdBy: DEVICE_ID,
  createdAt: NOW,
  updatedAt: NOW,
  rev: null,
  deleted: 0 as const,
});

const NOT_NORMALIZED: Array<[string, string]> = [
  ['a line break', 'Park\nB'],
  ['a double space', 'Park  B'],
  ['a bidi control', 'Park\u202eB'],
  ['a zero-width space', 'Park\u200bB'],
  ['a leading space', ' Park'],
];

describe('F-16.19 validatePlace and validateEntry reject names that are not normalised', () => {
  for (const mode of MODES) {
    test.each(NOT_NORMALIZED)(`F-16.19 [${mode}] validatePlace: name with %s -> name/not-normalized`, (_l, raw) => {
      const issues = validatePlace(placeRec(raw) as never, { now: NOW, mode });
      expect(issues).toContainEqual({ field: 'name', code: 'not-normalized' });
    });

    test.each(NOT_NORMALIZED)(`F-16.19 [${mode}] validateEntry: location name with %s -> location/not-normalized`, (_l, raw) => {
      const e = buildDiaper({ location: { placeId: null, name: raw } });
      expect(validateEntry(e, { now: NOW, mode })).toContainEqual({ field: 'location', code: 'not-normalized' });
    });

    test(`F-16.19 [${mode}] a name with no visible character -> no-visible (place and entry)`, () => {
      // A lone combining mark is already normalised, so only no-visible applies.
      const mark = '\u0301';
      expect(validatePlace(placeRec(mark) as never, { now: NOW, mode })).toContainEqual({ field: 'name', code: 'no-visible' });
      const e = buildDiaper({ location: { placeId: null, name: mark } });
      expect(validateEntry(e, { now: NOW, mode })).toContainEqual({ field: 'location', code: 'no-visible' });
    });

    test(`F-16.19 [${mode}] a zero-width-only name is rejected`, () => {
      const issues = validatePlace(placeRec('\u200b\u200b') as never, { now: NOW, mode });
      expect(issues.some((i) => i.field === 'name' && (i.code === 'no-visible' || i.code === 'not-normalized'))).toBe(true);
    });

    test(`F-16.19 [${mode}] a normalised name validates and the old not-trimmed code is gone`, () => {
      expect(validatePlace(placeRec("Grandma's house") as never, { now: NOW, mode })).toEqual([]);
      const issues = validatePlace(placeRec(' Park') as never, { now: NOW, mode });
      expect(issues.some((i) => i.code === 'not-trimmed')).toBe(false);
    });

    test(`F-16.19 [${mode}] a comment with CR is rejected as comment/not-normalized`, () => {
      const e = buildDiaper({ comment: 'line one\r\nline two' });
      expect(validateEntry(e, { now: NOW, mode })).toContainEqual({ field: 'comment', code: 'not-normalized' });
    });

    test(`F-16.19 [${mode}] a comment with LF and tab is valid`, () => {
      const e = buildDiaper({ comment: 'line one\n\tline two' });
      expect(validateEntry(e, { now: NOW, mode })).toEqual([]);
    });
  }
});
