// #35 the screens never build fields from an entry they cannot render (design entry-logging-ui 6.5): F-04.29.
//
// API (design 6.5), src/ui/view/entry-form-vm.ts:
//   canEdit(e: unknown, routeKind: EntryKind): boolean
//   editBlock(e: unknown, routeKind: EntryKind): 'ok' | 'wrong-kind' | 'unreadable'
//   canEdit(e, k) === (editBlock(e, k) === 'ok')
//   canEdit is true only when e is a record, e.kind === routeKind and validateEntry(e, { mode: 'import' }) is empty
//   (structure only, no "not in the future" check). A kind mismatch is reported as 'wrong-kind' BEFORE the validation part.
import { describe, expect, test } from 'vitest';
import type { Entry, EntryKind } from '../../../src/domain/types';
import { validateEntry } from '../../../src/domain/validate';
import { canEdit, editBlock } from '../../../src/ui/view/entry-form-vm';
import {
  HOUR,
  MIN,
  NOW,
  NY,
  buildBottle,
  buildBreast,
  buildDiaper,
  buildRunningBreast,
  buildRunningSleep,
  buildSleep,
  feedFromSegments,
  seg,
  S0,
} from '../../fixtures/builders';

const KINDS: EntryKind[] = ['diaper', 'feed', 'sleep'];
const bad = (e: Entry, over: Record<string, unknown>): unknown => ({ ...e, ...over });

const VALID: Array<[string, Entry, EntryKind]> = [
  ['a stopped diaper', buildDiaper(), 'diaper'],
  ['a stopped sleep', buildSleep(), 'sleep'],
  ['a running sleep', buildRunningSleep(), 'sleep'],
  ['a bottle', buildBottle(), 'feed'],
  ['a stopped breast feed', buildBreast(), 'feed'],
  ['a running breast feed (one open segment)', feedFromSegments([seg('left', S0, null)]), 'feed'],
  ['a running breast feed (closed then open segment)', buildRunningBreast(), 'feed'],
];

describe('F-04.29 editBlock / canEdit: ok for every valid entry of each kind', () => {
  for (const [label, e, kind] of VALID) {
    test(`F-04.29 ${label} is ok on its own kind route`, () => {
      expect(editBlock(e, kind)).toBe('ok');
      expect(canEdit(e, kind)).toBe(true);
    });
  }
  test('F-04.29 a valid entry with a start in the future is still ok: structure only, no "not in the future" check', () => {
    const future = buildDiaper({ start: NOW + HOUR });
    expect(validateEntry(future, { now: NOW, mode: 'user' }).length).toBeGreaterThan(0); // the user-mode check would refuse it
    expect(editBlock(future, 'diaper')).toBe('ok');
    expect(canEdit(future, 'diaper')).toBe(true);
  });
  test('F-04.29 a running timer that has run 25 h is ok (a forgotten timer must stay editable)', () => {
    const long = buildRunningSleep({ start: NOW - 25 * HOUR });
    expect(canEdit(long, 'sleep')).toBe(true);
  });
});

describe('F-04.29 editBlock: wrong-kind for a valid entry of another kind', () => {
  for (const [label, e, kind] of VALID) {
    for (const route of KINDS.filter((k) => k !== kind)) {
      test(`F-04.29 ${label} on the ${route} route is wrong-kind`, () => {
        expect(editBlock(e, route)).toBe('wrong-kind');
        expect(canEdit(e, route)).toBe(false);
      });
    }
  }
  test('F-04.29 the kind mismatch is reported before the validation: an INVALID diaper on the sleep route is wrong-kind, not unreadable', () => {
    const broken = bad(buildDiaper(), { details: null, startZone: 'Mars/Base' });
    expect(editBlock(broken, 'sleep')).toBe('wrong-kind');
    expect(editBlock(broken, 'diaper')).toBe('unreadable');
  });
});

describe('F-04.29 editBlock: unreadable for anything the screens cannot render', () => {
  const runningFeedBase = buildRunningBreast();
  const UNREADABLE: Array<[string, unknown, EntryKind]> = [
    ['a running breast feed with details null', bad(runningFeedBase, { details: null }), 'feed'],
    ['a running breast feed with details {}', bad(runningFeedBase, { details: {} }), 'feed'],
    ['a running breast feed with segments not an array', bad(runningFeedBase, { details: { method: 'breast', segments: {} } }), 'feed'],
    ['a running breast feed with segments a string', bad(runningFeedBase, { details: { method: 'breast', segments: 'x' } }), 'feed'],
    ['a running breast feed with a segment in a bad zone', bad(runningFeedBase, { details: { method: 'breast', segments: [seg('left', S0, null, 'Nowhere/Land')] } }), 'feed'],
    ['a running sleep with details null', bad(buildRunningSleep(), { details: null }), 'sleep'],
    ['a running sleep with details {}', bad(buildRunningSleep(), { details: {} }), 'sleep'],
    ['a stopped sleep whose type is not nap or night', bad(buildSleep(), { details: { type: 'bogus', rating: 3, settleMinutes: 10 } }), 'sleep'],
    ['a stopped sleep with rating 9', bad(buildSleep(), { details: { type: 'nap', rating: 9, settleMinutes: 10 } }), 'sleep'],
    ['a stopped sleep with details null', bad(buildSleep(), { details: null }), 'sleep'],
    ['a stopped diaper whose type is not wet, dirty or both', bad(buildDiaper(), { details: { type: 'x' } }), 'diaper'],
    ['a stopped diaper with details null', bad(buildDiaper(), { details: null }), 'diaper'],
    ['a bottle with no amount', bad(buildBottle(), { details: { method: 'bottle', milk: 'formula' } }), 'feed'],
    ['a feed whose method is neither breast nor bottle', bad(buildBottle(), { details: { method: 'solids' } }), 'feed'],
    ['a sleep with a startZone that is not a time zone ("Mars/Base")', bad(buildSleep(), { startZone: 'Mars/Base' }), 'sleep'],
    ['a diaper with a startZone that is not a time zone ("Mars/Base")', bad(buildDiaper(), { startZone: 'Mars/Base' }), 'diaper'],
    ['a diaper with location null', bad(buildDiaper(), { location: null }), 'diaper'],
    ['a sleep with location null', bad(buildSleep(), { location: null }), 'sleep'],
    ['a diaper with location a string', bad(buildDiaper(), { location: 'Home' }), 'diaper'],
    ['a diaper whose comment is a number (42)', bad(buildDiaper(), { comment: 42 }), 'diaper'],
    ['a sleep whose comment is null', bad(buildSleep(), { comment: null }), 'sleep'],
    ['a bottle whose comment is an object', bad(buildBottle(), { comment: {} }), 'feed'],
    ['a diaper with a non-numeric start', bad(buildDiaper(), { start: 'now' }), 'diaper'],
    ['a diaper with start NaN', bad(buildDiaper(), { start: Number.NaN }), 'diaper'],
    ['a stopped sleep with no end', bad(buildSleep(), { end: null, endZone: null }), 'sleep'],
    ['a running sleep with an end set', bad(buildRunningSleep(), { end: NOW - 10 * MIN, endZone: NY }), 'sleep'],
    ['a running bottle (a bottle has no timer)', bad(buildBottle(), { running: 1 }), 'feed'],
    ['a diaper with deleted 5', bad(buildDiaper(), { deleted: 5 }), 'diaper'],
    ['a diaper with an id that is not a UUID', bad(buildDiaper(), { id: 'abc' }), 'diaper'],
    ['a diaper with no createdBy', bad(buildDiaper(), { createdBy: undefined }), 'diaper'],
  ];
  for (const [label, e, route] of UNREADABLE) {
    test(`F-04.29 ${label} is unreadable on its own route; canEdit is false`, () => {
      expect(editBlock(e, route)).toBe('unreadable');
      expect(canEdit(e, route)).toBe(false);
    });
  }

  const NOT_RECORDS: Array<[string, unknown]> = [
    ['undefined', undefined],
    ['null', null],
    ['a string', 'entry'],
    ['a number', 7],
    ['true', true],
    ['an array', []],
    ['an empty object', {}],
  ];
  for (const [label, e] of NOT_RECORDS) {
    for (const route of KINDS) {
      test(`F-04.29 ${label} on the ${route} route is unreadable (never throws)`, () => {
        expect(() => editBlock(e, route)).not.toThrow();
        expect(editBlock(e, route)).toBe('unreadable');
        expect(canEdit(e, route)).toBe(false);
      });
    }
  }
});

describe('F-04.29 the result equals "validateEntry (import mode) is empty and the kind matches"', () => {
  const samples: unknown[] = [
    ...VALID.map(([, e]) => e),
    bad(buildDiaper(), { startZone: 'Mars/Base' }),
    bad(buildDiaper(), { location: null }),
    bad(buildDiaper(), { comment: 42 }),
    bad(buildSleep(), { details: null }),
    bad(buildRunningBreast(), { details: null }),
    bad(buildRunningBreast(), { details: { method: 'breast', segments: {} } }),
    buildDiaper({ start: NOW + HOUR }),
    null,
    'x',
  ];
  test('F-04.29 for every sample and every route kind: canEdit === (kind matches && validateEntry import is empty), and canEdit === (editBlock === ok)', () => {
    for (const e of samples) {
      for (const route of KINDS) {
        const isRecord = typeof e === 'object' && e !== null && !Array.isArray(e);
        let expected = false;
        if (isRecord && (e as { kind?: unknown }).kind === route) {
          try {
            expected = validateEntry(e as Entry, { now: NOW, mode: 'import' }).length === 0;
          } catch {
            expected = false;
          }
        }
        expect(canEdit(e, route), `${JSON.stringify(e)?.slice(0, 60)} on ${route}`).toBe(expected);
        expect(canEdit(e, route)).toBe(editBlock(e, route) === 'ok');
      }
    }
  });

  test('F-04.29 the guard does not write or change its input', () => {
    const e = buildRunningBreast();
    const copy = structuredClone(e);
    canEdit(e, 'feed');
    editBlock(e, 'sleep');
    expect(e).toEqual(copy);
  });
});
