// #12 (docs/design/export-import.md 5.5, 13): fixed time bounds, safe-integer rev, validateSharedSetting and the
// "Home cannot be a tombstone" rule. Cases D-09.35 (validators) and D-09.29 (validators).
// Hand-calculated: LATEST_TIME_MS = 2100-01-01T00:00:00Z. 2099-12-31T23:59:59.999Z is LATEST - 1 ms.
import { describe, expect, test } from 'vitest';
import { LATEST_TIME_MS } from '../../../src/domain/limits';
import { validateEntry, validatePlace, validateSharedSetting } from '../../../src/domain/validate';
import type { Entry, PlaceRecord } from '../../../src/domain/types';
import { buildBreast, buildDiaper, buildSleep, DEVICE_ID, NOW } from '../../fixtures/builders';
import { fHome, fPlace, fSetting, eid, NY } from '../../fixtures/export-builders';

const LATEST = Date.UTC(2100, 0, 1);
const LAST_OK = LATEST - 1; // 2099-12-31T23:59:59.999Z
const modes = ['user', 'import'] as const;

const codes = (issues: { field: string; code: string }[]) => issues.map((i) => `${i.field}/${i.code}`);
const ctx = (mode: 'user' | 'import') => ({ now: NOW, mode });

describe('D-09.35 the upper time bound constant', () => {
  test('D-09.35 LATEST_TIME_MS is 2100-01-01T00:00:00Z', () => {
    expect(LATEST_TIME_MS).toBe(LATEST);
    expect(new Date(LATEST_TIME_MS).toISOString()).toBe('2100-01-01T00:00:00.000Z');
  });
});

describe.each(modes)('D-09.35 validateEntry reports too-late in %s mode', (mode) => {
  test('D-09.35 start = 8.7e15 (a safe integer Date and Intl cannot format) is too-late', () => {
    const e = buildDiaper({ start: 8.7e15, createdAt: NOW, updatedAt: NOW });
    expect(codes(validateEntry(e, ctx(mode)))).toContain('start/too-late');
  });

  test('D-09.35 start in the year 2200 is too-late', () => {
    const e = buildDiaper({ start: Date.UTC(2200, 0, 1), createdAt: NOW, updatedAt: NOW });
    expect(codes(validateEntry(e, ctx(mode)))).toContain('start/too-late');
  });

  test('D-09.35 an end after LATEST_TIME_MS is too-late (start 2099-12-31T23:00Z, end 2100-01-01T01:00Z, a 2 h interval)', () => {
    const e = buildSleep({
      start: Date.UTC(2099, 11, 31, 23, 0),
      end: Date.UTC(2100, 0, 1, 1, 0),
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(codes(validateEntry(e, ctx(mode)))).toContain('end/too-late');
  });

  test('D-09.35 a breast-segment time after LATEST_TIME_MS is too-late', () => {
    const s = Date.UTC(2099, 11, 31, 23, 50);
    const e = Date.UTC(2100, 0, 1, 0, 5);
    const feed = buildBreast({
      start: s,
      end: e,
      createdAt: NOW,
      updatedAt: NOW,
      details: { method: 'breast', segments: [{ side: 'left', start: s, startZone: NY, end: e, endZone: NY }] },
    });
    expect(codes(validateEntry(feed, ctx(mode)))).toContain('details.segments[0].end/too-late');
  });

  test('D-09.35 createdAt and updatedAt after LATEST_TIME_MS are too-late', () => {
    const e = buildDiaper({ createdAt: LATEST + 1, updatedAt: LATEST + 2 });
    const got = codes(validateEntry(e, ctx(mode)));
    expect(got).toContain('createdAt/too-late');
    expect(got).toContain('updatedAt/too-late');
  });

  test('D-09.35 a start of exactly LATEST_TIME_MS is not too-late and LATEST + 1 ms is', () => {
    const at = codes(validateEntry(buildDiaper({ start: LATEST, createdAt: NOW, updatedAt: NOW }), ctx(mode)));
    expect(at).not.toContain('start/too-late');
    const after = codes(validateEntry(buildDiaper({ start: LATEST + 1, createdAt: NOW, updatedAt: NOW }), ctx(mode)));
    expect(after).toContain('start/too-late');
  });
});

describe('D-09.35 validateEntry accepts the last millisecond before LATEST_TIME_MS in import mode', () => {
  test('D-09.35 2099-12-31T23:59:59.999Z as start, createdAt and updatedAt is valid in import mode', () => {
    const e = buildDiaper({ start: LAST_OK, createdAt: LAST_OK, updatedAt: LAST_OK });
    expect(validateEntry(e, ctx('import'))).toEqual([]);
  });
});

describe('D-09.35 validatePlace and validateSharedSetting apply the same bound', () => {
  test.each(modes)('D-09.35 a place with createdAt and updatedAt after LATEST is too-late (%s mode)', (mode) => {
    const p = fPlace(eid(9), 'Park', { createdAt: LATEST + 1, updatedAt: LATEST + 2 });
    const got = codes(validatePlace(p as unknown as PlaceRecord, ctx(mode)));
    expect(got).toContain('createdAt/too-late');
    expect(got).toContain('updatedAt/too-late');
  });

  test('D-09.35 a place at 2099-12-31T23:59:59.999Z is valid', () => {
    const p = fPlace(eid(9), 'Park', { createdAt: LAST_OK, updatedAt: LAST_OK });
    expect(validatePlace(p as unknown as PlaceRecord, ctx('import'))).toEqual([]);
  });

  test.each(modes)('D-09.35 a shared setting with updatedAt after LATEST is too-late (%s mode)', (mode) => {
    const s = fSetting('homeZone', NY, { updatedAt: LATEST + 1 });
    expect(codes(validateSharedSetting(s, ctx(mode)))).toContain('updatedAt/too-late');
  });

  test('D-09.35 a shared setting at 2099-12-31T23:59:59.999Z is valid', () => {
    expect(validateSharedSetting(fSetting('homeZone', NY, { updatedAt: LAST_OK }), ctx('import'))).toEqual([]);
  });

  test('D-09.35 a shared setting with updatedAt 0 is too-early and 1.5 is not-integer', () => {
    expect(codes(validateSharedSetting(fSetting('homeZone', NY, { updatedAt: 0 }), ctx('import')))).toContain('updatedAt/too-early');
    expect(codes(validateSharedSetting(fSetting('homeZone', NY, { updatedAt: 1.5 }), ctx('import')))).toContain('updatedAt/not-integer');
  });
});

describe('D-09.29 rev is null or a positive SAFE integer (bad-rev) for entries, places and settings', () => {
  const bad = [1.5, -1, 0, 2 ** 53, Number.MAX_VALUE, '1', NaN];
  const good = [null, 1, 7, Number.MAX_SAFE_INTEGER];

  test.each(bad.map((v) => [String(v), v] as const))('D-09.29 entry rev %s is bad-rev', (_n, rev) => {
    const e = buildDiaper({ rev } as never);
    expect(codes(validateEntry(e, ctx('import')))).toContain('rev/bad-rev');
  });
  test.each(bad.map((v) => [String(v), v] as const))('D-09.29 place rev %s is bad-rev', (_n, rev) => {
    expect(codes(validatePlace(fPlace(eid(9), 'Park', { rev }) as unknown as PlaceRecord, ctx('import')))).toContain('rev/bad-rev');
  });
  test.each(bad.map((v) => [String(v), v] as const))('D-09.29 setting rev %s is bad-rev', (_n, rev) => {
    expect(codes(validateSharedSetting(fSetting('homeZone', NY, { rev }), ctx('import')))).toContain('rev/bad-rev');
  });
  test.each(good.map((v) => [String(v), v] as const))('D-09.29 rev %s is accepted on an entry, a place and a setting', (_n, rev) => {
    expect(validateEntry(buildDiaper({ rev } as never), ctx('import'))).toEqual([]);
    expect(validatePlace(fPlace(eid(9), 'Park', { rev }) as unknown as PlaceRecord, ctx('import'))).toEqual([]);
    expect(validateSharedSetting(fSetting('homeZone', NY, { rev }), ctx('import'))).toEqual([]);
  });
});

describe('D-09.29 validateSharedSetting (design 5.5)', () => {
  const uuid = eid(7);
  const v = (s: Record<string, unknown>) => codes(validateSharedSetting(s as never, ctx('import')));

  test('D-09.29 accepts the three key forms with good values', () => {
    expect(v(fSetting('homeZone', 'America/Chicago'))).toEqual([]);
    expect(v(fSetting('tempLocation', null))).toEqual([]);
    expect(v(fSetting('tempLocation', { placeId: 'home', name: 'Home' }))).toEqual([]);
    expect(v(fSetting('tempLocation', { placeId: null, name: 'Park' }))).toEqual([]);
    expect(v(fSetting('tempLocation', { placeId: eid(2), name: 'Grandma' }))).toEqual([]);
    expect(v(fSetting(`parentName:${uuid}`, 'Mom'))).toEqual([]);
  });

  test.each(['foo', 'parentName:', 'parentName:not-a-uuid', `parentName:${DEVICE_ID.toUpperCase()}`, `PARENTNAME:${uuid}`, '__proto__', 'constructor', 'hasOwnProperty', 'deviceId', 'units', ''])(
    'D-09.29 key %j is key/unknown-key',
    (key) => {
      expect(v(fSetting(key, 'x'))).toContain('key/unknown-key');
    },
  );

  test('D-09.29 homeZone with a bad zone is value/bad-zone', () => {
    expect(v(fSetting('homeZone', 'Not/AZone'))).toContain('value/bad-zone');
    expect(v(fSetting('homeZone', 5))).toContain('value/bad-zone');
    expect(v(fSetting('homeZone', null))).toContain('value/bad-zone');
  });

  test.each([
    ['a string', 'Park'],
    ['an object with an extra key', { placeId: null, name: 'Park', extra: 1 }],
    ['an object without a name', { placeId: null }],
    ['a bad place id', { placeId: 'nope', name: 'Park' }],
    ['an un-normalised name', { placeId: null, name: ' Park ' }],
    ['an array', [null, 'Park']],
  ])('D-09.29 tempLocation %s is value/bad-value', (_n, value) => {
    expect(v(fSetting('tempLocation', value))).toContain('value/bad-value');
  });

  test('D-09.29 parentName follows the place-name rule: not-normalized, length, no-visible', () => {
    expect(v(fSetting(`parentName:${uuid}`, ' Mom '))).toContain('value/not-normalized');
    expect(v(fSetting(`parentName:${uuid}`, 'x'.repeat(81)))).toContain('value/length');
    expect(v(fSetting(`parentName:${uuid}`, ''))).toContain('value/length');
    expect(v(fSetting(`parentName:${uuid}`, '\u3164'))).toContain('value/no-visible');
    expect(v(fSetting(`parentName:${uuid}`, 'x'.repeat(80)))).toEqual([]);
  });

  test('D-09.29 schemaVersion other than SCHEMA_VERSION after migration is schemaVersion/mismatch', () => {
    expect(v(fSetting('homeZone', NY, { schemaVersion: 99 }))).toContain('schemaVersion/mismatch');
    expect(v(fSetting('homeZone', NY, { schemaVersion: 0 }))).toContain('schemaVersion/mismatch');
  });

  test('D-09.29 never throws on odd input and returns issues', () => {
    for (const bad of [null, 5, 'x', [], {}, { key: {} }, { key: 'homeZone' }]) {
      expect(() => validateSharedSetting(bad as never, ctx('import'))).not.toThrow();
      expect(validateSharedSetting(bad as never, ctx('import')).length).toBeGreaterThan(0);
    }
  });
});

describe('D-09.29 validatePlace: the home place cannot be a tombstone (deleted/home-permanent)', () => {
  test.each(modes)('D-09.29 home with deleted = 1 is deleted/home-permanent in %s mode', (mode) => {
    const p = fHome({ deleted: 1 }) as unknown as PlaceRecord;
    expect(codes(validatePlace(p, ctx(mode)))).toContain('deleted/home-permanent');
  });
  test('D-09.29 a live home and a removed ordinary place are valid', () => {
    expect(validatePlace(fHome() as unknown as PlaceRecord, ctx('import'))).toEqual([]);
    expect(validatePlace(fPlace(eid(9), 'Park', { deleted: 1 }) as unknown as PlaceRecord, ctx('import'))).toEqual([]);
  });
});

