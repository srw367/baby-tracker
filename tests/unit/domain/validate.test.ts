// Domain-level validation (design 5.1, 2.4, 2.4.1). Pure: no db, no clock.
// Issue codes are not specified by the design, so most checks assert only that
// an issue is reported; top-level fields are checked by name where the design
// names them (e.g. F-04.6 "a validation issue on `end`").
import { describe, expect, test } from 'vitest';
import { validateEntry } from '../../../src/domain/validate';
import type { Entry } from '../../../src/domain/types';
import {
  CHI,
  HOUR,
  ID1,
  MIN,
  NOW,
  NY,
  S0,
  buildBottle,
  buildBreast,
  buildDiaper,
  buildRunningBreast,
  buildRunningSleep,
  buildSleep,
  feedFromSegments,
  manySegments,
  seg,
} from '../../fixtures/builders';

const user = { now: NOW, mode: 'user' as const };
const imported = { now: NOW, mode: 'import' as const };
const DAY = 24 * HOUR;

/** Cast helper: tests deliberately build invalid records. */
const bad = (e: unknown) => e as Entry;
const issues = (e: unknown, ctx: { now: number; mode: 'user' | 'import' } = user) => validateEntry(bad(e), ctx);
const fields = (e: unknown, ctx: { now: number; mode: 'user' | 'import' } = user) => issues(e, ctx).map((i) => i.field);

describe('D-03 common fields', () => {
  test.each([
    ['diaper', buildDiaper()],
    ['stopped sleep', buildSleep()],
    ['running sleep', buildRunningSleep()],
    ['bottle feed', buildBottle()],
    ['stopped breast feed', buildBreast()],
    ['running breast feed', buildRunningBreast()],
  ])('D-03 a valid %s has no issues', (_n, entry) => {
    expect(issues(entry)).toEqual([]);
  });

  test.each([
    ['uppercase', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'.toUpperCase()],
    ['version 1 uuid', '11111111-1111-1111-8111-111111111111'],
    ['wrong variant', '11111111-1111-4111-c111-111111111111'],
    ['not a uuid', 'abc'],
    ['empty', ''],
  ])('D-03 id must be a lowercase UUID v4 (%s rejected)', (_n, id) => {
    expect(fields(buildDiaper({ id }))).toContain('id');
  });

  test('D-03 createdBy must be a UUID', () => {
    expect(fields(buildDiaper({ createdBy: 'phone-1' }))).toContain('createdBy');
  });

  test('D-03 updatedAt before createdAt is rejected', () => {
    const e = buildDiaper({ createdAt: NOW - MIN, updatedAt: NOW - 2 * MIN });
    expect(fields(e)).toContain('updatedAt');
  });

  test('D-03 createdAt in seconds instead of ms (before 2020) is rejected', () => {
    const e = buildDiaper({ createdAt: Math.floor(NOW / 1000), updatedAt: Math.floor(NOW / 1000) });
    expect(fields(e)).toContain('createdAt');
  });

  test.each([0, -1, 1.5, '3'])('D-04 rev %j is rejected (null or a positive integer only)', (rev) => {
    expect(fields(buildDiaper({ rev: rev as never }))).toContain('rev');
  });

  test.each([null, 1, 42])('D-04 rev %j is accepted', (rev) => {
    expect(issues(buildDiaper({ rev }))).toEqual([]);
  });

  test.each([2, -1, true, '1'])('D-05 deleted %j is rejected (0 or 1 only)', (deleted) => {
    expect(fields(buildDiaper({ deleted: deleted as never }))).toContain('deleted');
  });

  test('D-05 a tombstone (deleted = 1) is a valid entry', () => {
    expect(issues(buildDiaper({ deleted: 1 }))).toEqual([]);
  });

  test('N-07 schemaVersion must equal the current SCHEMA_VERSION', () => {
    expect(fields(buildDiaper({ schemaVersion: 999 }))).toContain('schemaVersion');
  });

  test('F-01 unknown kinds (including Phase 3 kinds) are rejected', () => {
    expect(fields({ ...buildDiaper(), kind: 'unsupported' })).toContain('kind');
    expect(fields({ ...buildDiaper(), kind: 'pumping' })).toContain('kind');
    const medicineFields = fields({ ...buildDiaper(), kind: 'medicine' });
    expect(medicineFields).not.toContain('kind');
    expect(medicineFields).toContain('details.dose');
  });
});

describe('F-06 / D-10 time fields', () => {
  test('F-06 start in seconds instead of ms (before 2020) is rejected', () => {
    expect(fields(buildDiaper({ start: Math.floor(NOW / 1000) }))).toContain('start');
  });

  test.each([1.5, Number.NaN, Number.POSITIVE_INFINITY])('D-10 start %j (not a safe integer) is rejected', (start) => {
    expect(fields(buildDiaper({ start }))).toContain('start');
  });

  test('F-06.3 start exactly 5 min ahead is accepted in user mode', () => {
    expect(issues(buildDiaper({ start: NOW + 5 * MIN }))).toEqual([]);
  });

  test('F-06.3 start 5 min + 1 ms ahead is rejected in user mode', () => {
    expect(fields(buildDiaper({ start: NOW + 5 * MIN + 1 }))).toContain('start');
  });

  test('F-06.3 start 1 h ahead is accepted in import mode', () => {
    expect(issues(buildDiaper({ start: NOW + HOUR }), imported)).toEqual([]);
  });

  test('F-06.3 end more than 5 min ahead is rejected in user mode, accepted in import mode', () => {
    const e = buildSleep({ start: NOW, end: NOW + 6 * MIN });
    expect(fields(e)).toContain('end');
    expect(issues(e, imported)).toEqual([]);
  });

  test.each(['Mars/Phobos', 'not a zone', ''])('D-10 startZone %j is rejected', (z) => {
    expect(fields(buildDiaper({ startZone: z }))).toContain('startZone');
  });

  test('D-10 endZone is required when end is set', () => {
    expect(fields(buildSleep({ endZone: null }))).toContain('endZone');
  });

  test('D-10 endZone must be null when end is null', () => {
    expect(fields(buildBottle({ end: null, endZone: NY }))).toContain('endZone');
  });

  test('D-10 an invalid endZone is rejected', () => {
    expect(fields(buildSleep({ endZone: 'Nowhere/Land' }))).toContain('endZone');
  });

  test('D-10 each end can carry a different valid zone (travel)', () => {
    expect(issues(buildSleep({ startZone: NY, endZone: CHI }))).toEqual([]);
  });

  test('D-10 end before start is rejected', () => {
    expect(fields(buildSleep({ start: S0, end: S0 - 1 }))).toContain('end');
  });
});

describe('F-02 sleep', () => {
  test('F-02.1 a stopped sleep needs an end', () => {
    expect(fields(buildSleep({ end: null, endZone: null, running: 0 }))).toContain('end');
  });

  test('F-02.1 nap and night both validate', () => {
    expect(issues(buildSleep({ details: { type: 'nap', rating: null, settleMinutes: null } }))).toEqual([]);
    expect(issues(buildSleep({ details: { type: 'night', rating: null, settleMinutes: null } }))).toEqual([]);
  });

  test('F-02 an unknown sleep type is rejected', () => {
    expect(issues(buildSleep({ details: { type: 'doze', rating: null, settleMinutes: null } as never })).length).toBeGreaterThan(0);
  });

  test('F-02.2 an interval of exactly 24 h is accepted', () => {
    expect(issues(buildSleep({ start: NOW - DAY, end: NOW }))).toEqual([]);
  });

  test('F-02.2 an interval of 24 h + 1 ms is rejected', () => {
    expect(fields(buildSleep({ start: NOW - DAY - 1, end: NOW }))).toContain('end');
  });

  test('F-04 a running sleep must have end null', () => {
    expect(fields(buildRunningSleep({ end: NOW, endZone: NY }))).toContain('end');
  });

  test('F-04 a running sleep with end null validates', () => {
    expect(issues(buildRunningSleep())).toEqual([]);
  });
});

describe('F-03 diaper', () => {
  test.each(['wet', 'dirty', 'both'] as const)('F-03.1 diaper type %s validates', (type) => {
    expect(issues(buildDiaper({ details: { type } }))).toEqual([]);
  });

  test('F-03 an unknown diaper type is rejected', () => {
    expect(issues(buildDiaper({ details: { type: 'messy' } as never })).length).toBeGreaterThan(0);
  });

  test('F-03.1 a diaper with an end is rejected', () => {
    expect(fields(buildDiaper({ end: NOW - MIN, endZone: NY }))).toContain('end');
  });

  test('F-03.1 / F-04.5 a diaper with running = 1 is rejected', () => {
    expect(fields(buildDiaper({ running: 1 }))).toContain('running');
  });
});

describe('F-01 bottle feed', () => {
  test.each([
    [{ value: 4, unit: 'oz' as const }],
    [{ value: 120, unit: 'ml' as const }],
    [{ value: 2.25, unit: 'oz' as const }],
    [{ value: 32, unit: 'oz' as const }],
    [{ value: 1000, unit: 'ml' as const }],
  ])('F-01.2 bottle amount %j is accepted', (amount) => {
    expect(issues(buildBottle({ details: { method: 'bottle', milk: 'formula', amount } }))).toEqual([]);
  });

  test.each([
    ['zero', { value: 0, unit: 'oz' }],
    ['negative', { value: -1, unit: 'oz' }],
    ['over 32 oz', { value: 32.01, unit: 'oz' }],
    ['over 1000 ml', { value: 1000.01, unit: 'ml' }],
    ['3 decimals', { value: 1.234, unit: 'oz' }],
    ['NaN', { value: Number.NaN, unit: 'oz' }],
    ['Infinity', { value: Number.POSITIVE_INFINITY, unit: 'ml' }],
    ['unknown unit', { value: 4, unit: 'cups' }],
  ])('F-01.2 bottle amount %s is rejected', (_n, amount) => {
    const e = buildBottle({ details: { method: 'bottle', milk: 'formula', amount } as never });
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test.each(['breast_milk', 'formula'] as const)('F-01 milk %s validates', (milk) => {
    expect(issues(buildBottle({ details: { method: 'bottle', milk, amount: { value: 3, unit: 'oz' } } }))).toEqual([]);
  });

  test('F-01 an unknown milk type is rejected', () => {
    const e = buildBottle({ details: { method: 'bottle', milk: 'juice', amount: { value: 3, unit: 'oz' } } as never });
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-01 a bottle amount is required', () => {
    const e = buildBottle({ details: { method: 'bottle', milk: 'formula' } as never });
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-01 a bottle may carry an end (optional) with its zone', () => {
    expect(issues(buildBottle({ end: NOW - 40 * MIN, endZone: NY }))).toEqual([]);
  });

  test('F-04.5 a bottle feed with running = 1 is rejected', () => {
    expect(fields(buildBottle({ running: 1 }))).toContain('running');
  });

  test('F-01.3 method solids is rejected in Phase 1', () => {
    const e = buildBottle({ details: { method: 'solids' } as never });
    expect(issues(e).length).toBeGreaterThan(0);
  });
});

describe('F-01.5 breast-feed segments', () => {
  test('F-01.5 a valid stopped feed (with a gap between segments) is accepted', () => {
    expect(issues(buildBreast())).toEqual([]);
  });

  test('F-01.5 segments that touch (end = next start) are accepted', () => {
    const e = feedFromSegments([seg('left', S0, S0 + 5 * MIN), seg('right', S0 + 5 * MIN, S0 + 10 * MIN)]);
    expect(issues(e)).toEqual([]);
  });

  test('F-01.5 two segments in a row on the same side are accepted', () => {
    const e = feedFromSegments([seg('left', S0, S0 + 5 * MIN), seg('left', S0 + 8 * MIN, S0 + 12 * MIN)]);
    expect(issues(e)).toEqual([]);
  });

  test('F-01.5 exactly 20 segments are accepted', () => {
    expect(issues(feedFromSegments(manySegments(20)))).toEqual([]);
  });

  test('F-01.5 21 segments are rejected', () => {
    expect(issues(feedFromSegments(manySegments(21))).length).toBeGreaterThan(0);
  });

  test('F-01.5 no segments is rejected', () => {
    const e = buildBreast({ details: { method: 'breast', segments: [] } });
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-01.5 a side other than left or right is rejected', () => {
    const e = feedFromSegments([seg('middle' as never, S0, S0 + 5 * MIN)]);
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-01.5 a segment with end before start is rejected', () => {
    const e = feedFromSegments([seg('left', S0 + 10 * MIN, S0 + 5 * MIN)], { start: S0 + 10 * MIN, end: S0 + 5 * MIN });
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-01.5 segments out of order are rejected', () => {
    const e = feedFromSegments([seg('left', S0 + 10 * MIN, S0 + 12 * MIN), seg('right', S0, S0 + 5 * MIN)], {
      start: S0 + 10 * MIN,
      end: S0 + 5 * MIN,
    });
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-01.5 overlapping segments are rejected', () => {
    const e = feedFromSegments([seg('left', S0, S0 + 10 * MIN), seg('right', S0 + 9 * MIN, S0 + 15 * MIN)]);
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-01.5 an open segment that is not the last is rejected', () => {
    const e = feedFromSegments([seg('left', S0, null), seg('right', S0 + 5 * MIN, S0 + 9 * MIN)], {
      end: S0 + 9 * MIN,
      endZone: NY,
      running: 0,
    });
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-01.5 an open last segment on a stopped entry is rejected', () => {
    const e = buildRunningBreast({ running: 0 });
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-01.5 a closed last segment on a running entry is rejected', () => {
    const e = buildBreast({ running: 1, end: null, endZone: null });
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-01.5 a stopped breast feed without an entry end is rejected', () => {
    expect(fields(buildBreast({ end: null, endZone: null }))).toContain('end');
  });

  test('F-01.5 entry start that differs from the first segment is rejected', () => {
    expect(fields(buildBreast({ start: S0 + MIN }))).toContain('start');
  });

  test('F-01.5 entry end that differs from the last segment is rejected', () => {
    expect(fields(buildBreast({ end: S0 + 26 * MIN }))).toContain('end');
  });

  test('F-01.5 entry startZone that differs from the first segment is rejected', () => {
    expect(fields(buildBreast({ startZone: CHI }))).toContain('startZone');
  });

  test('F-01.5 entry endZone that differs from the last segment is rejected', () => {
    expect(fields(buildBreast({ endZone: CHI }))).toContain('endZone');
  });

  test('F-01.5 a running feed with a closed segment then an open one is accepted', () => {
    expect(issues(buildRunningBreast())).toEqual([]);
  });

  test('F-01.5 a running feed must have entry end null', () => {
    expect(fields(buildRunningBreast({ end: S0 + 20 * MIN, endZone: NY }))).toContain('end');
  });

  test('D-10 a segment endpoint with an invalid zone is rejected', () => {
    const e = feedFromSegments([seg('left', S0, S0 + 5 * MIN, 'Mars/Phobos', NY)]);
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('D-10 a closed segment with endZone null is rejected', () => {
    const e = feedFromSegments([seg('left', S0, S0 + 5 * MIN, NY, null)]);
    expect(issues(e).length).toBeGreaterThan(0);
  });

  // The bad segment is in the MIDDLE of three, so a check that only looks at the
  // first or last segment would miss it.
  test('F-01.5 a middle segment with end before start is rejected (L 0-5, R 10-8, L 12-20)', () => {
    const e = feedFromSegments([
      seg('left', S0, S0 + 5 * MIN),
      seg('right', S0 + 10 * MIN, S0 + 8 * MIN),
      seg('left', S0 + 12 * MIN, S0 + 20 * MIN),
    ]);
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('D-10 a middle segment with an invalid start zone is rejected', () => {
    const e = feedFromSegments([
      seg('left', S0, S0 + 5 * MIN),
      seg('right', S0 + 6 * MIN, S0 + 8 * MIN, 'Mars/Phobos', NY),
      seg('left', S0 + 12 * MIN, S0 + 20 * MIN),
    ]);
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('D-10 a middle segment with an invalid end zone is rejected', () => {
    const e = feedFromSegments([
      seg('left', S0, S0 + 5 * MIN),
      seg('right', S0 + 6 * MIN, S0 + 8 * MIN, NY, 'Mars/Phobos'),
      seg('left', S0 + 12 * MIN, S0 + 20 * MIN),
    ]);
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('D-10 a closed middle segment with endZone null is rejected', () => {
    const e = feedFromSegments([
      seg('left', S0, S0 + 5 * MIN),
      seg('right', S0 + 6 * MIN, S0 + 8 * MIN, NY, null),
      seg('left', S0 + 12 * MIN, S0 + 20 * MIN),
    ]);
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('D-10 segment zones may differ between segments and endpoints (travel mid-feed)', () => {
    const e = feedFromSegments([seg('left', S0, S0 + 10 * MIN, NY, CHI), seg('right', S0 + 10 * MIN, S0 + 25 * MIN, CHI, CHI)]);
    expect(e.startZone).toBe(NY);
    expect(e.endZone).toBe(CHI);
    expect(issues(e)).toEqual([]);
  });

  test('F-06 a segment start before 2020 is rejected', () => {
    const e = feedFromSegments([seg('left', 1_000, 2_000)]);
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-06 a segment end more than 5 min in the future is rejected in user mode only', () => {
    const e = feedFromSegments([seg('left', NOW, NOW + 6 * MIN)]);
    expect(issues(e).length).toBeGreaterThan(0);
    expect(issues(e, imported)).toEqual([]);
  });

  test('F-01 / F-02.2 a whole feed longer than 24 h is rejected', () => {
    const e = feedFromSegments([seg('left', NOW - DAY - 1, NOW - DAY + MIN), seg('right', NOW - MIN, NOW)]);
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-01 a breast feed with an unknown method is rejected', () => {
    const e = buildBreast({ details: { method: 'cup', segments: [] } as never });
    expect(issues(e).length).toBeGreaterThan(0);
  });
});

describe('F-08 comment', () => {
  test('F-08.1 a comment of exactly 1000 chars is accepted, 1001 is rejected', () => {
    expect(issues(buildDiaper({ comment: 'x'.repeat(1000) }))).toEqual([]);
    expect(fields(buildDiaper({ comment: 'x'.repeat(1001) }))).toContain('comment');
  });

  test('F-08.1 a non-string comment is rejected', () => {
    expect(fields(buildDiaper({ comment: 5 as never }))).toContain('comment');
  });

  test.each([
    ['diaper', () => buildDiaper({ comment: 'ok' })],
    ['sleep', () => buildSleep({ comment: 'ok' })],
    ['bottle', () => buildBottle({ comment: 'ok' })],
    ['breast', () => buildBreast({ comment: 'ok' })],
  ])('F-08.1 a comment validates on a %s entry', (_n, make) => {
    expect(issues(make())).toEqual([]);
  });
});

describe('F-16 location', () => {
  test('F-16 location with the Home place id validates', () => {
    expect(issues(buildDiaper({ location: { placeId: 'home', name: 'Home' } }))).toEqual([]);
  });

  test('F-16.2 a saved place (uuid) and a typed place (null id) both validate', () => {
    const saved = { placeId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Grandma' };
    expect(issues(buildDiaper({ location: saved }))).toEqual([]);
    expect(issues(buildDiaper({ location: { placeId: null, name: 'Park' } }))).toEqual([]);
  });

  test('F-16 a location name of 80 chars is accepted, 81 is rejected', () => {
    expect(issues(buildDiaper({ location: { placeId: null, name: 'n'.repeat(80) } }))).toEqual([]);
    expect(fields(buildDiaper({ location: { placeId: null, name: 'n'.repeat(81) } }))).toContain('location');
  });

  test.each(['', '   '])('F-16 an empty or blank location name %j is rejected', (name) => {
    expect(fields(buildDiaper({ location: { placeId: null, name } }))).toContain('location');
  });

  test('F-16 a placeId that is neither home, a uuid nor null is rejected', () => {
    expect(fields(buildDiaper({ location: { placeId: 'garage', name: 'Garage' } }))).toContain('location');
  });
});

describe('F-15 put-down rating', () => {
  test.each([1, 2, 3, 4, 5, null])('F-15.1 rating %j validates on nap and night', (rating) => {
    for (const type of ['nap', 'night'] as const) {
      expect(issues(buildSleep({ details: { type, rating, settleMinutes: null } }))).toEqual([]);
    }
  });

  test.each([0, 6, 2.5, -1, '3'])('F-15.1 rating %j is rejected', (rating) => {
    const e = buildSleep({ details: { type: 'night', rating: rating as never, settleMinutes: null } });
    expect(issues(e).length).toBeGreaterThan(0);
  });

  test('F-15.2 a running sleep may carry a rating', () => {
    expect(issues(buildRunningSleep({ details: { type: 'night', rating: 4, settleMinutes: null } }))).toEqual([]);
  });
});

describe('F-17 time to put down', () => {
  test.each([null, 0, 1, 15, 240])('F-17.1 settleMinutes %j validates', (settleMinutes) => {
    expect(issues(buildSleep({ details: { type: 'nap', rating: null, settleMinutes } }))).toEqual([]);
  });

  test.each([-1, 241, 2.5, Number.NaN])('F-17.1 settleMinutes %j is rejected', (settleMinutes) => {
    const e = buildSleep({ details: { type: 'nap', rating: null, settleMinutes } });
    expect(issues(e).length).toBeGreaterThan(0);
  });
});
